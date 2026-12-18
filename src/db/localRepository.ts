import { getLocalDb, runInTransaction, type LocalDb } from './database';
import {
  BOOLEAN_COLUMNS,
  TABLE_COLUMNS,
  TABLE_PRIMARY_KEYS,
  type SyncedTable,
} from './schema';

type Row = Record<string, unknown>;
type SQLValue = string | number | null;

/** Natural unique keys used when a payload doesn't carry the primary key (budget upserts). */
const NATURAL_KEYS: Partial<Record<SyncedTable, string[]>> = {
  budgets: ['user_id', 'category', 'month'],
  user_investments: ['user_id', 'ticker'],
  user_lessons: ['user_id', 'lesson_id'],
  user_achievements: ['user_id', 'achievement_id'],
  daily_checkin_logs: ['user_id', 'checkin_date'],
};

export function isSyncedTable(name: string): name is SyncedTable {
  return Object.prototype.hasOwnProperty.call(TABLE_COLUMNS, name);
}

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function toSql(value: unknown): SQLValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function fromSql(table: SyncedTable, row: Row): Row {
  const out: Row = {};
  for (const col of TABLE_COLUMNS[table]) {
    let v = row[col];
    if (BOOLEAN_COLUMNS.has(col)) v = v === 1 || v === true;
    if (table === 'user_app_state' && col === 'state' && typeof v === 'string') {
      try {
        v = JSON.parse(v);
      } catch (e) {
        console.warn('[LocalRepo] Failed to parse user_app_state.state:', e);
        v = {};
      }
    }
    out[col] = v;
  }
  return out;
}

/** Keeps only columns that exist in the local mirror (drops legacy owner_id, limit_amount, ...). */
function pickColumns(table: SyncedTable, payload: Row): Row {
  const cols = TABLE_COLUMNS[table];
  const out: Row = {};
  for (const col of cols) {
    if (payload[col] !== undefined) out[col] = payload[col];
  }
  // Legacy -> canonical fallbacks so older payload shapes still land correctly.
  if (table === 'budgets') {
    if (out.allocated_amount === undefined && payload.limit_amount !== undefined) {
      out.allocated_amount = payload.limit_amount;
    }
    if (out.month === undefined && typeof payload.period === 'string') out.month = payload.period;
  }
  if (out.user_id === undefined && typeof payload.owner_id === 'string' && cols.includes('user_id')) {
    out.user_id = payload.owner_id;
  }
  return out;
}

async function findPk(db: LocalDb, table: SyncedTable, data: Row): Promise<string | null> {
  const pkCol = TABLE_PRIMARY_KEYS[table][0];
  if (typeof data[pkCol] === 'string') return data[pkCol] as string;
  const natural = NATURAL_KEYS[table];
  if (!natural || natural.some((c) => data[c] === undefined)) return null;
  const where = natural.map((c) => `${c} = ?`).join(' AND ');
  const existing = await db.getFirstAsync<Row>(
    `SELECT ${pkCol} AS pk FROM ${table} WHERE ${where}`,
    natural.map((c) => toSql(data[c]))
  );
  return existing ? String(existing.pk) : null;
}

async function upsertLocal(db: LocalDb, table: SyncedTable, data: Row, status: 'synced' | 'pending') {
  const pkCol = TABLE_PRIMARY_KEYS[table][0];
  const row = { ...data };
  if (row[pkCol] === undefined) row[pkCol] = (await findPk(db, table, row)) ?? newId();

  const cols = Object.keys(row);
  const placeholders = cols.map(() => '?').join(', ');
  const updates = cols
    .filter((c) => c !== pkCol)
    .map((c) => `${c} = excluded.${c}`)
    .concat(['sync_status = excluded.sync_status', 'local_updated_at = excluded.local_updated_at'])
    .join(', ');

  await db.runAsync(
    `INSERT INTO ${table} (${cols.join(', ')}, sync_status, local_updated_at)
     VALUES (${placeholders}, ?, ?)
     ON CONFLICT(${pkCol}) DO UPDATE SET ${updates}`,
    [...cols.map((c) => toSql(row[c])), status, Date.now()]
  );
}

function whereFromMatch(table: SyncedTable, match: Row): { sql: string; params: SQLValue[] } | null {
  const cols = Object.keys(match).filter((c) => TABLE_COLUMNS[table].includes(c));
  if (cols.length === 0) return null;
  return {
    sql: cols.map((c) => `${c} = ?`).join(' AND '),
    params: cols.map((c) => toSql(match[c])),
  };
}

// ───────────────────────── Local mutations (mirrors of outbox operations) ─────────────────────────

/** Applies a queued Supabase operation to the local mirror so the UI and offline reads see it. */
export async function applyLocalMutation(
  table: string,
  action: 'insert' | 'upsert' | 'update' | 'delete',
  payload?: unknown,
  match?: Row
): Promise<void> {
  if (!isSyncedTable(table)) return;
  const db = await getLocalDb();
  if (!db) return;

  try {
    if (action === 'insert' || action === 'upsert') {
      const rows = Array.isArray(payload) ? payload : [payload];
      await runInTransaction(db, async (txn) => {
        for (const r of rows) {
          if (r && typeof r === 'object') {
            await upsertLocal(txn, table, pickColumns(table, r as Row), 'pending');
          }
        }
      });
    } else if (action === 'update' && match && payload && typeof payload === 'object') {
      const where = whereFromMatch(table, match);
      const data = pickColumns(table, payload as Row);
      const cols = Object.keys(data);
      if (!where || cols.length === 0) return;
      await db.runAsync(
        `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')}, sync_status = 'pending', local_updated_at = ?
         WHERE ${where.sql}`,
        [...cols.map((c) => toSql(data[c])), Date.now(), ...where.params]
      );
    } else if (action === 'delete' && match) {
      const where = whereFromMatch(table, match);
      if (!where) return;
      await db.runAsync(`DELETE FROM ${table} WHERE ${where.sql}`, where.params);
    }
  } catch (e) {
    console.warn(`[LocalRepo] applyLocalMutation failed for ${table}.${action}:`, e);
  }
}

/** Marks rows touched by a successfully-pushed operation as synced, unless more queued ops still target them. */
export async function markSynced(table: string, payload: unknown, match: Row | undefined, outboxId: number) {
  if (!isSyncedTable(table)) return;
  const db = await getLocalDb();
  if (!db) return;
  const pkCol = TABLE_PRIMARY_KEYS[table][0];

  try {
    const sources: Row[] = [];
    if (Array.isArray(payload)) sources.push(...(payload as Row[]));
    else if (payload && typeof payload === 'object') sources.push(payload as Row);
    if (match) sources.push(match);

    for (const src of sources) {
      const data = pickColumns(table, src);
      const pk = await findPk(db, table, data);
      if (!pk) continue;
      const stillQueued = await db.getFirstAsync<{ n: number }>(
        `SELECT COUNT(*) AS n FROM sync_outbox
         WHERE table_name = ? AND id != ? AND (IFNULL(payload, '') LIKE ? OR IFNULL(match, '') LIKE ?)`,
        [table, outboxId, `%"${pk}"%`, `%"${pk}"%`]
      );
      if ((stillQueued?.n ?? 0) > 0) continue;
      await db.runAsync(`UPDATE ${table} SET sync_status = 'synced' WHERE ${pkCol} = ?`, [pk]);
    }
  } catch (e) {
    console.warn(`[LocalRepo] markSynced failed for ${table}:`, e);
  }
}

// ───────────────────────── Pull: merge Supabase rows into SQLite ─────────────────────────

/**
 * Merges the authoritative remote rows for one user into the local table.
 * - Local rows with pending changes are never overwritten (local edit wins until pushed).
 * - Synced local rows missing from the remote set were deleted on another device -> removed.
 */
export async function applyRemoteRows(table: SyncedTable, userId: string, remoteRows: Row[]): Promise<void> {
  const db = await getLocalDb();
  if (!db) return;
  const pkCol = TABLE_PRIMARY_KEYS[table][0];
  const ownerCol = table === 'profiles' ? 'id' : 'user_id';
  const natural = NATURAL_KEYS[table];

  try {
    await runInTransaction(db, async (txn) => {
      const remotePks = new Set<string>();

      for (const raw of remoteRows) {
        const data = pickColumns(table, raw);
        const pk = data[pkCol];
        if (typeof pk !== 'string') continue;
        remotePks.add(pk);

        const local = await txn.getFirstAsync<{ sync_status: string }>(
          `SELECT sync_status FROM ${table} WHERE ${pkCol} = ?`,
          [pk]
        );
        if (local?.sync_status === 'pending') continue;

        if (natural && natural.every((c) => data[c] !== undefined)) {
          // A row created offline gets a local id; Supabase assigns its own. Reconcile on the natural key.
          const where = natural.map((c) => `${c} = ?`).join(' AND ');
          const clash = await txn.getFirstAsync<{ pk: string; sync_status: string }>(
            `SELECT ${pkCol} AS pk, sync_status FROM ${table} WHERE ${where} AND ${pkCol} != ?`,
            [...natural.map((c) => toSql(data[c])), pk]
          );
          if (clash?.sync_status === 'pending') continue;
          if (clash) await txn.runAsync(`DELETE FROM ${table} WHERE ${pkCol} = ?`, [clash.pk]);
        }

        await upsertLocal(txn, table, data, 'synced');
      }

      const localSynced = await txn.getAllAsync<{ pk: string }>(
        `SELECT ${pkCol} AS pk FROM ${table} WHERE ${ownerCol} = ? AND sync_status = 'synced'`,
        [userId]
      );
      for (const { pk } of localSynced) {
        if (!remotePks.has(pk)) {
          await txn.runAsync(`DELETE FROM ${table} WHERE ${pkCol} = ?`, [pk]);
        }
      }
    });
  } catch (e) {
    console.warn(`[LocalRepo] applyRemoteRows failed for ${table}:`, e);
  }
}

// ───────────────────────── Reads ─────────────────────────

export async function getLocalRows(table: SyncedTable, userId?: string | null): Promise<Row[] | null> {
  const db = await getLocalDb();
  if (!db) return null;
  const ownerCol = table === 'profiles' ? 'id' : 'user_id';
  const order = table === 'transactions' ? ' ORDER BY transaction_date DESC, created_at DESC' : '';
  try {
    let rows: Row[];
    if (userId) {
      rows = await db.getAllAsync<Row>(`SELECT * FROM ${table} WHERE ${ownerCol} = ?${order}`, [userId]);
    } else {
      rows = await db.getAllAsync<Row>(`SELECT * FROM ${table}${order}`);
    }
    return rows.map((r) => fromSql(table, r));
  } catch (e) {
    console.warn(`[LocalRepo] getLocalRows failed for ${table}:`, e);
    return null;
  }
}

/** Returns primary keys of local rows that still have unpushed pending changes. */
export async function getPendingLocalIds(table: SyncedTable, userId: string): Promise<Set<string>> {
  const db = await getLocalDb();
  if (!db) return new Set();
  const pkCol = TABLE_PRIMARY_KEYS[table][0];
  const ownerCol = table === 'profiles' ? 'id' : 'user_id';
  try {
    const rows = await db.getAllAsync<{ pk: string }>(
      `SELECT ${pkCol} AS pk FROM ${table} WHERE ${ownerCol} = ? AND sync_status = 'pending'`,
      [userId]
    );
    return new Set((rows || []).map((r) => String(r.pk)));
  } catch (e) {
    console.warn(`[LocalRepo] getPendingLocalIds failed for ${table}:`, e);
    return new Set();
  }
}

/** Removes every local row belonging to a user (account deletion / full reset). */
export async function clearLocalUserData(userId: string): Promise<void> {
  const db = await getLocalDb();
  if (!db) return;
  try {
    await runInTransaction(db, async (txn) => {
      for (const table of Object.keys(TABLE_COLUMNS) as SyncedTable[]) {
        const ownerCol = table === 'profiles' ? 'id' : 'user_id';
        await txn.runAsync(`DELETE FROM ${table} WHERE ${ownerCol} = ?`, [userId]);
      }
      // Also clear v5 local-only user-scoped tables
      await txn.runAsync('DELETE FROM recommendations WHERE user_id = ?', [userId]);
      await txn.runAsync('DELETE FROM recurring_schedules WHERE user_id = ?', [userId]);
    });
  } catch (e) {
    console.warn('[LocalRepo] clearLocalUserData failed:', e);
  }
}

// ───────────────────────── Local snapshot cache (replaces AsyncStorage blob) ─────────────────────────

export async function saveLocalAppState(storageKey: string, json: string): Promise<boolean> {
  const db = await getLocalDb();
  if (!db) return false;
  try {
    await db.runAsync(
      `INSERT INTO local_app_state (storage_key, state, saved_at) VALUES (?, ?, ?)
       ON CONFLICT(storage_key) DO UPDATE SET state = excluded.state, saved_at = excluded.saved_at`,
      [storageKey, json, Date.now()]
    );
    return true;
  } catch (e) {
    console.warn('[LocalRepo] saveLocalAppState failed:', e);
    return false;
  }
}

export async function loadLocalAppState(storageKey: string): Promise<string | null> {
  const db = await getLocalDb();
  if (!db) return null;
  try {
    const row = await db.getFirstAsync<{ state: string }>(
      'SELECT state FROM local_app_state WHERE storage_key = ?',
      [storageKey]
    );
    return row?.state ?? null;
  } catch (e) {
    console.warn('[LocalRepo] loadLocalAppState failed:', e);
    return null;
  }
}

/**
 * Returns the latest legacy/guest gamification state snapshot stored in SQLite.
 * Strictly scoped to guest/unscoped keys so authenticated user snapshots can never
 * leak across accounts.
 */
export async function getLatestLocalAppState(): Promise<{ key: string; state: string } | null> {
  const db = await getLocalDb();
  if (!db) return null;
  try {
    const row = await db.getFirstAsync<{ storage_key: string; state: string }>(
      `SELECT storage_key, state FROM local_app_state 
       WHERE storage_key IN ('cbudget_gamification_state', 'cbudget_gamification_state_guest') 
       ORDER BY saved_at DESC LIMIT 1`
    );
    if (row && row.state) {
      return { key: row.storage_key, state: row.state };
    }
    return null;
  } catch (e) {
    console.warn('[LocalRepo] getLatestLocalAppState failed:', e);
    return null;
  }
}

export async function deleteLocalAppState(storageKey: string): Promise<void> {
  const db = await getLocalDb();
  if (!db) return;
  try {
    await db.runAsync('DELETE FROM local_app_state WHERE storage_key = ?', [storageKey]);
  } catch (e) {
    console.warn('[LocalRepo] deleteLocalAppState failed:', e);
  }
}

// ───────────────────────── Outbox ─────────────────────────

export interface OutboxRow {
  id: number;
  table_name: string;
  action: 'insert' | 'upsert' | 'update' | 'delete';
  payload: string | null;
  match: string | null;
  options: string | null;
  created_at: number;
  retry_count: number;
}

export async function outboxAdd(item: {
  table: string;
  action: OutboxRow['action'];
  payload?: unknown;
  match?: Row;
  options?: Row;
}): Promise<boolean> {
  const db = await getLocalDb();
  if (!db) return false;
  try {
    await db.runAsync(
      `INSERT INTO sync_outbox (table_name, action, payload, match, options, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        item.table,
        item.action,
        item.payload === undefined ? null : JSON.stringify(item.payload),
        item.match ? JSON.stringify(item.match) : null,
        item.options ? JSON.stringify(item.options) : null,
        Date.now(),
      ]
    );
    return true;
  } catch (e) {
    console.warn('[LocalRepo] outboxAdd failed:', e);
    return false;
  }
}

export async function outboxList(): Promise<OutboxRow[] | null> {
  const db = await getLocalDb();
  if (!db) return null;
  try {
    return await db.getAllAsync<OutboxRow>('SELECT * FROM sync_outbox ORDER BY id ASC');
  } catch (e) {
    console.warn('[LocalRepo] outboxList failed:', e);
    return null;
  }
}

export async function outboxRemove(id: number): Promise<void> {
  const db = await getLocalDb();
  if (!db) return;
  try {
    await db.runAsync('DELETE FROM sync_outbox WHERE id = ?', [id]);
  } catch (e) {
    console.warn('[LocalRepo] outboxRemove failed:', e);
  }
}

export async function outboxRecordFailure(id: number, error: string): Promise<void> {
  const db = await getLocalDb();
  if (!db) return;
  try {
    await db.runAsync(
      'UPDATE sync_outbox SET retry_count = retry_count + 1, last_error = ? WHERE id = ?',
      [error, id]
    );
  } catch (e) {
    console.warn('[LocalRepo] outboxRecordFailure failed:', e);
  }
}

export async function outboxCount(): Promise<number | null> {
  const db = await getLocalDb();
  if (!db) return null;
  try {
    const row = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM sync_outbox');
    return row?.n ?? 0;
  } catch (e) {
    console.warn('[LocalRepo] outboxCount failed:', e);
    return null;
  }
}

export async function outboxReplaceAll(
  items: {
    table: string;
    action: OutboxRow['action'];
    payload?: unknown;
    match?: Row;
    options?: Row;
    createdAt?: number;
    retryCount?: number;
    lastError?: string;
  }[]
): Promise<boolean> {
  const db = await getLocalDb();
  if (!db) return false;
  try {
    await runInTransaction(db, async (txn) => {
      await txn.runAsync('DELETE FROM sync_outbox');
      for (const item of items) {
        await txn.runAsync(
          `INSERT INTO sync_outbox (table_name, action, payload, match, options, created_at, retry_count, last_error)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            item.table,
            item.action,
            item.payload === undefined ? null : JSON.stringify(item.payload),
            item.match ? JSON.stringify(item.match) : null,
            item.options ? JSON.stringify(item.options) : null,
            item.createdAt ?? Date.now(),
            item.retryCount ?? 0,
            item.lastError ?? null,
          ]
        );
      }
    });
    return true;
  } catch (e) {
    console.warn('[LocalRepo] outboxReplaceAll failed:', e);
    return false;
  }
}

export async function outboxClear(): Promise<void> {
  const db = await getLocalDb();
  if (!db) return;
  try {
    await runInTransaction(db, async (txn) => {
      await txn.runAsync('DELETE FROM sync_outbox');
      // Rows that were pending will never be pushed now; mark them synced so pulls can overwrite them.
      for (const table of Object.keys(TABLE_COLUMNS) as SyncedTable[]) {
        await txn.runAsync(`UPDATE ${table} SET sync_status = 'synced' WHERE sync_status = 'pending'`);
      }
    });
  } catch (e) {
    console.warn('[LocalRepo] outboxClear failed:', e);
  }
}

// ───────────────────────── RB-PFDSE Local Tables (v5) ─────────────────────────

export interface LocalRecommendationRow {
  id?: string;
  user_id: string;
  period: string;
  budget_amount: number;
  total_expenses: number;
  remaining_budget: number;
  budget_utilization: number;
  status: string;
  recommended_investment: number;
  recommendation_type: string;
  message: string;
  created_at?: string;
  updated_at?: string;
}

export async function saveLocalRecommendation(rec: LocalRecommendationRow): Promise<boolean> {
  const db = await getLocalDb();
  if (!db) return false;
  try {
    const nowISO = new Date().toISOString();
    const id = rec.id || `${rec.user_id}_${rec.period}`;
    await db.runAsync(
      `INSERT INTO recommendations (
         id, user_id, period, budget_amount, total_expenses, remaining_budget,
         budget_utilization, status, recommended_investment, recommendation_type,
         message, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, period) DO UPDATE SET
         budget_amount = excluded.budget_amount,
         total_expenses = excluded.total_expenses,
         remaining_budget = excluded.remaining_budget,
         budget_utilization = excluded.budget_utilization,
         status = excluded.status,
         recommended_investment = excluded.recommended_investment,
         recommendation_type = excluded.recommendation_type,
         message = excluded.message,
         updated_at = excluded.updated_at`,
      [
        id,
        rec.user_id,
        rec.period,
        rec.budget_amount,
        rec.total_expenses,
        rec.remaining_budget,
        rec.budget_utilization,
        rec.status,
        rec.recommended_investment,
        rec.recommendation_type,
        rec.message,
        rec.created_at || nowISO,
        nowISO,
      ]
    );
    return true;
  } catch (e) {
    console.warn('[LocalRepo] saveLocalRecommendation failed:', e);
    return false;
  }
}

export async function getLatestLocalRecommendation(
  userId: string,
  period?: string
): Promise<LocalRecommendationRow | null> {
  const db = await getLocalDb();
  if (!db) return null;
  try {
    if (period) {
      return await db.getFirstAsync<LocalRecommendationRow>(
        'SELECT * FROM recommendations WHERE user_id = ? AND period = ? LIMIT 1',
        [userId, period]
      );
    }
    return await db.getFirstAsync<LocalRecommendationRow>(
      'SELECT * FROM recommendations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1',
      [userId]
    );
  } catch (e) {
    console.warn('[LocalRepo] getLatestLocalRecommendation failed:', e);
    return null;
  }
}

export interface MarketHistoryPoint {
  dayIndex: number;
  tradeDate: string;
  closePrice: number;
  pctChange: number;
}

export async function saveMarketPriceHistory(
  ticker: string,
  points: readonly MarketHistoryPoint[]
): Promise<boolean> {
  const db = await getLocalDb();
  if (!db) return false;
  try {
    const nowISO = new Date().toISOString();
    await runInTransaction(db, async (txn) => {
      await txn.runAsync('DELETE FROM market_price_history WHERE ticker = ?', [ticker]);
      for (const pt of points) {
        await txn.runAsync(
          `INSERT INTO market_price_history (id, ticker, day_index, trade_date, close_price, pct_change, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [`${ticker}_${pt.dayIndex}`, ticker, pt.dayIndex, pt.tradeDate, pt.closePrice, pt.pctChange, nowISO]
        );
      }
    });
    return true;
  } catch (e) {
    console.warn('[LocalRepo] saveMarketPriceHistory failed:', e);
    return false;
  }
}

export async function loadMarketPriceHistory(ticker: string): Promise<MarketHistoryPoint[]> {
  const db = await getLocalDb();
  if (!db) return [];
  try {
    const rows = await db.getAllAsync<{
      day_index: number;
      trade_date: string;
      close_price: number;
      pct_change: number;
    }>(
      'SELECT day_index, trade_date, close_price, pct_change FROM market_price_history WHERE ticker = ? ORDER BY day_index ASC',
      [ticker]
    );
    return (rows || []).map((r) => ({
      dayIndex: Number(r.day_index),
      tradeDate: String(r.trade_date),
      closePrice: Number(r.close_price),
      pctChange: Number(r.pct_change),
    }));
  } catch (e) {
    console.warn('[LocalRepo] loadMarketPriceHistory failed:', e);
    return [];
  }
}

export async function saveLocalExchangeRate(
  baseCurrency: string,
  targetCurrency: string,
  rate: number,
  source: string
): Promise<boolean> {
  const db = await getLocalDb();
  if (!db) return false;
  try {
    await db.runAsync(
      `INSERT INTO exchange_rates (base_currency, target_currency, rate, source, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(base_currency, target_currency) DO UPDATE SET
         rate = excluded.rate,
         source = excluded.source,
         updated_at = excluded.updated_at`,
      [baseCurrency, targetCurrency, rate, source, new Date().toISOString()]
    );
    return true;
  } catch (e) {
    console.warn('[LocalRepo] saveLocalExchangeRate failed:', e);
    return false;
  }
}

export interface LocalRecurringRow {
  id: string;
  user_id: string;
  name: string;
  category: string;
  amount: number;
  type: 'income' | 'expense';
  frequency: 'daily' | 'weekly' | 'monthly';
  next_due_date: string;
  is_active: boolean;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export async function saveLocalRecurringSchedules(
  userId: string,
  schedules: readonly LocalRecurringRow[]
): Promise<boolean> {
  const db = await getLocalDb();
  if (!db) return false;
  try {
    const validSchedules = schedules.filter((s) => Number.isFinite(s.amount) && s.amount > 0);
    await runInTransaction(db, async (txn) => {
      await txn.runAsync('DELETE FROM recurring_schedules WHERE user_id = ?', [userId]);
      for (const s of validSchedules) {
        await txn.runAsync(
          `INSERT INTO recurring_schedules (
             id, user_id, name, category, amount, type, frequency, next_due_date, is_active, notes, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            s.id,
            userId,
            s.name,
            s.category,
            s.amount,
            s.type,
            s.frequency,
            s.next_due_date,
            s.is_active ? 1 : 0,
            s.notes || null,
            s.created_at,
            s.updated_at,
          ]
        );
      }
    });
    return true;
  } catch (e) {
    console.warn('[LocalRepo] saveLocalRecurringSchedules failed:', e);
    return false;
  }
}

export async function loadLocalRecurringSchedules(userId: string): Promise<LocalRecurringRow[]> {
  const db = await getLocalDb();
  if (!db) return [];
  try {
    const rows = await db.getAllAsync<{
      id: string;
      user_id: string;
      name: string;
      category: string;
      amount: number;
      type: 'income' | 'expense';
      frequency: 'daily' | 'weekly' | 'monthly';
      next_due_date: string;
      is_active: number;
      notes: string | null;
      created_at: string;
      updated_at: string;
    }>(
      'SELECT * FROM recurring_schedules WHERE user_id = ? ORDER BY next_due_date ASC',
      [userId]
    );
    return (rows || []).map((r) => ({
      ...r,
      is_active: r.is_active === 1,
      notes: r.notes || undefined,
    }));
  } catch (e) {
    console.warn('[LocalRepo] loadLocalRecurringSchedules failed:', e);
    return [];
  }
}

export async function getLocalSavingsHistoryByCycle(
  userId: string,
  cycle?: 'daily' | 'weekly' | 'monthly'
): Promise<Row[]> {
  const db = await getLocalDb();
  if (!db) return [];
  try {
    const rows = cycle
      ? await db.getAllAsync<Row>(
          `SELECT * FROM savings_vault_history
           WHERE user_id = ? AND cycle = ?
           ORDER BY rolled_over_at DESC`,
          [userId, cycle]
        )
      : await db.getAllAsync<Row>(
          `SELECT * FROM savings_vault_history
           WHERE user_id = ?
           ORDER BY rolled_over_at DESC`,
          [userId]
        );
    return (rows || []).map((r) => fromSql('savings_vault_history', r));
  } catch (e) {
    console.warn('[LocalRepo] getLocalSavingsHistoryByCycle failed:', e);
    return [];
  }
}
