import { AppState, Platform } from 'react-native';
import { supabase, isSupabaseConfigured } from '@/utils/supabase';
import { storage } from '@/utils/storage';
import {
  applyLocalMutation,
  markSynced,
  outboxClear,
  outboxList,
  outboxReplaceAll,
} from '@/db/localRepository';

export interface SyncQueueItem {
  id: string;
  table: string;
  action: 'insert' | 'upsert' | 'update' | 'delete';
  payload?: any;
  match?: Record<string, any>;
  options?: { onConflict?: string; ignoreDuplicates?: boolean };
  createdAt: number;
  retryCount: number;
  lastError?: string;
}

export type SyncStatusState = 'synced' | 'syncing' | 'pending' | 'failed' | 'offline';

export interface SyncStatusSnapshot {
  pendingCount: number;
  failedCount: number;
  isProcessing: boolean;
  isOnline: boolean;
  lastSyncedAt: number | null;
  state: SyncStatusState;
}

const SYNC_QUEUE_KEY = 'cbudget_offline_sync_queue';
const SYNC_FAILED_QUEUE_KEY = 'cbudget_offline_sync_failed_queue';
const MAX_RETRIES = 5;

let isProcessing = false;
let activeProcessPromise: Promise<void> | null = null;
let memoryQueue: SyncQueueItem[] = [];
let failedQueue: SyncQueueItem[] = [];
let queueLoaded = false;
let loadQueuePromise: Promise<SyncQueueItem[]> | null = null;
let isOnlineState =
  typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
    ? navigator.onLine
    : true;
let lastSyncedAt: number | null = null;
const listeners = new Set<(count: number) => void>();
const statusListeners = new Set<(status: SyncStatusSnapshot) => void>();
let heartbeatTimer: any = null;

function sanitizeSyncError(err: unknown): string {
  const raw =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : 'Sync error';
  // Never include sensitive financial payloads in stored or logged error strings
  return raw.replace(/\s+/g, ' ').trim().slice(0, 140) || 'Sync error';
}

function buildStatusSnapshot(): SyncStatusSnapshot {
  const pendingCount = memoryQueue.length;
  const failedCount = failedQueue.length;
  let state: SyncStatusState = 'synced';
  if (!isOnlineState) {
    state = 'offline';
  } else if (isProcessing) {
    state = 'syncing';
  } else if (failedCount > 0) {
    state = 'failed';
  } else if (pendingCount > 0) {
    state = 'pending';
  }
  return {
    pendingCount,
    failedCount,
    isProcessing,
    isOnline: isOnlineState,
    lastSyncedAt,
    state,
  };
}

function scheduleHeartbeat() {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(async () => {
    if (memoryQueue.length === 0) {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      return;
    }
    await syncQueue.process();
  }, 10000);
}

function stopHeartbeatIfEmpty() {
  if (memoryQueue.length === 0 && heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function notifyListeners() {
  const count = memoryQueue.length;
  listeners.forEach((listener) => {
    try {
      listener(count);
    } catch (e) {
      console.warn('[SyncQueue] Listener error:', e);
    }
  });
  const snapshot = buildStatusSnapshot();
  statusListeners.forEach((listener) => {
    try {
      listener(snapshot);
    } catch (e) {
      console.warn('[SyncQueue] Status listener error:', e);
    }
  });
}

async function loadQueue(): Promise<SyncQueueItem[]> {
  if (queueLoaded) return memoryQueue;
  if (loadQueuePromise) return loadQueuePromise;

  loadQueuePromise = (async () => {
    try {
      const [sqliteOutbox, stored, storedFailed] = await Promise.all([
        outboxList().catch(() => null),
        storage.getItem(SYNC_QUEUE_KEY),
        storage.getItem(SYNC_FAILED_QUEUE_KEY),
      ]);
      const hydratedItems: SyncQueueItem[] = [];
      if (sqliteOutbox && sqliteOutbox.length > 0) {
        for (const row of sqliteOutbox) {
          try {
            hydratedItems.push({
              id: `sql_${row.id}_${row.created_at}`,
              table: row.table_name,
              action: row.action,
              payload: row.payload ? JSON.parse(row.payload) : undefined,
              match: row.match ? JSON.parse(row.match) : undefined,
              options: row.options ? JSON.parse(row.options) : undefined,
              createdAt: row.created_at,
              retryCount: row.retry_count ?? 0,
            });
          } catch (parseErr) {
            console.warn('[SyncQueue] Skipped corrupt SQLite outbox row:', parseErr);
          }
        }
      } else if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          hydratedItems.push(...parsed);
        }
      }
      if (hydratedItems.length > 0) {
        // Merge with any items enqueued while load was in flight
        const existingIds = new Set(memoryQueue.map((i) => i.id));
        memoryQueue = [...hydratedItems.filter((i) => !existingIds.has(i.id)), ...memoryQueue];
        if (memoryQueue.length > 0) {
          scheduleHeartbeat();
        }
      }
      if (storedFailed) {
        const parsedFailed = JSON.parse(storedFailed);
        if (Array.isArray(parsedFailed)) {
          const existingFailedIds = new Set(failedQueue.map((i) => i.id));
          failedQueue = [
            ...parsedFailed.filter((i: SyncQueueItem) => !existingFailedIds.has(i.id)),
            ...failedQueue,
          ];
        }
      }
    } catch (err) {
      console.warn('[SyncQueue] Failed to load offline queue from storage:', err);
    } finally {
      queueLoaded = true;
      loadQueuePromise = null;
    }
    return memoryQueue;
  })();

  return loadQueuePromise;
}

async function persistQueue(): Promise<void> {
  try {
    await Promise.all([
      outboxReplaceAll(
        memoryQueue.map((item) => ({
          table: item.table,
          action: item.action,
          payload: item.payload,
          match: item.match,
          options: item.options,
          createdAt: item.createdAt,
          retryCount: item.retryCount,
          lastError: item.lastError,
        }))
      ),
      storage.setItem(SYNC_QUEUE_KEY, JSON.stringify(memoryQueue)),
      storage.setItem(SYNC_FAILED_QUEUE_KEY, JSON.stringify(failedQueue)),
    ]);
    notifyListeners();
  } catch (err) {
    console.warn('[SyncQueue] Failed to persist offline queue:', err);
  }
}

export const syncQueue = {
  subscribe: (callback: (pendingCount: number) => void) => {
    listeners.add(callback);
    callback(memoryQueue.length);
    return () => {
      listeners.delete(callback);
    };
  },

  subscribeStatus: (callback: (status: SyncStatusSnapshot) => void) => {
    statusListeners.add(callback);
    callback(buildStatusSnapshot());
    return () => {
      statusListeners.delete(callback);
    };
  },

  getPendingCount: (): number => memoryQueue.length,

  getFailedCount: (): number => failedQueue.length,

  getSyncStatus: (): SyncStatusSnapshot => buildStatusSnapshot(),

  setOnline: (online: boolean): void => {
    if (isOnlineState !== online) {
      isOnlineState = online;
      notifyListeners();
      if (online && memoryQueue.length > 0) {
        syncQueue.process().catch((err) => {
          console.warn('[SyncQueue] Online reconnect sync error:', sanitizeSyncError(err));
        });
      }
    }
  },

  retryFailed: async (): Promise<void> => {
    await loadQueue();
    if (failedQueue.length === 0) return;
    const restored = failedQueue.map((item) => ({
      ...item,
      retryCount: 0,
      lastError: undefined,
    }));
    const existingIds = new Set(memoryQueue.map((i) => i.id));
    memoryQueue = [...memoryQueue, ...restored.filter((i) => !existingIds.has(i.id))];
    failedQueue = [];
    isOnlineState = true;
    await persistQueue();
    scheduleHeartbeat();
    await syncQueue.process();
  },

  clear: async (): Promise<void> => {
    memoryQueue = [];
    failedQueue = [];
    isOnlineState =
      typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
        ? navigator.onLine
        : true;
    lastSyncedAt = null;
    queueLoaded = true;
    stopHeartbeatIfEmpty();
    await persistQueue();
    await outboxClear().catch((err) => {
      console.warn('[SyncQueue] Failed clearing SQLite pending markers:', err);
    });
  },

  enqueue: async (
    item: Omit<SyncQueueItem, 'id' | 'createdAt' | 'retryCount'>
  ): Promise<void> => {
    await loadQueue();

    const queueItem: SyncQueueItem = {
      ...item,
      id: `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      createdAt: Date.now(),
      retryCount: 0,
    };

    memoryQueue.push(queueItem);
    await persistQueue();
    scheduleHeartbeat();

    // Optimistically update local SQLite database
    applyLocalMutation(item.table, item.action, item.payload, item.match).catch((err) => {
      console.warn('[SyncQueue] SQLite local mutation error:', err);
    });

    // Process immediately in background
    syncQueue.process().catch((err) => {
      console.warn('[SyncQueue] Auto-process error:', err);
    });
  },

  process: async (): Promise<void> => {
    // If a batch is already in-flight (e.g. during logout flush), await its completion
    // instead of returning early while writes are still pending.
    if (isProcessing && activeProcessPromise) {
      return activeProcessPromise;
    }
    if (!isSupabaseConfigured) return;

    // Claim the lock before any await so concurrent callers can't run in parallel
    isProcessing = true;
    notifyListeners();

    const runProcess = async () => {
      try {
        await loadQueue();
        if (memoryQueue.length === 0) return;

        const {
          data: { session },
        } = await supabase.auth.getSession().catch((err) => {
          console.warn('[SyncQueue] Failed to read session:', sanitizeSyncError(err));
          return { data: { session: null } };
        });

        // Do not sync guest sessions to Supabase
        if (!session?.user?.id || session.user.id === 'guest') {
          console.log('[SyncQueue] No authenticated Supabase session found (user is guest or logged out). Pausing sync.');
          return;
        }

        console.log(`[SyncQueue] Processing ${memoryQueue.length} queued item(s)...`);

        // Work on a snapshot; items enqueued during processing stay in memoryQueue untouched
        const snapshot = [...memoryQueue];
        const completedIds = new Set<string>();
        const completedItems: SyncQueueItem[] = [];
        const newlyFailedItems: SyncQueueItem[] = [];
        const retriedItems = new Map<string, SyncQueueItem>();

        for (const item of snapshot) {
          try {
            let error = null;

            if (item.action === 'insert') {
              const res = await supabase.from(item.table).insert(item.payload);
              error = res.error;
            } else if (item.action === 'upsert') {
              const res = await supabase.from(item.table).upsert(item.payload, item.options);
              error = res.error;
            } else if (item.action === 'update' && item.match) {
              let query = supabase.from(item.table).update(item.payload);
              Object.entries(item.match).forEach(([k, v]) => {
                query = query.eq(k, v);
              });
              const res = await query;
              error = res.error;
            } else if (item.action === 'delete' && item.match) {
              let query = supabase.from(item.table).delete();
              Object.entries(item.match).forEach(([k, v]) => {
                query = query.eq(k, v);
              });
              const res = await query;
              error = res.error;
            }

            if (error) {
              // Idempotent duplicate check: if row already exists in database, mark complete AND mark local mirror synced
              if (error.code === '23505') {
                console.log(`[SyncQueue] Record in ${item.table} already exists (idempotent 23505), marking completed.`);
                isOnlineState = true;
                completedIds.add(item.id);
                completedItems.push(item);
                continue;
              }

              const cleanErr = sanitizeSyncError(error.message);
              console.warn(`[SyncQueue] Operation failed for ${item.table}.${item.action}: ${cleanErr}`);
              const errMsg = cleanErr.toLowerCase();
              const isTransientNetworkError =
                errMsg.includes('network') ||
                errMsg.includes('failed to fetch') ||
                errMsg.includes('fetch') ||
                errMsg.includes('load failed') ||
                errMsg.includes('timeout') ||
                errMsg.includes('offline') ||
                errMsg.includes('connection') ||
                errMsg.includes('abort') ||
                errMsg.includes('econn') ||
                errMsg.includes('502') ||
                errMsg.includes('503') ||
                errMsg.includes('504') ||
                errMsg.includes('too many requests') ||
                errMsg.includes('rate limit');

              if (isTransientNetworkError) {
                // Offline / transient transport error: preserve item without burning retries and pause batch
                isOnlineState = false;
                console.warn('[SyncQueue] Transient network failure, preserving queue until online.');
                break;
              }

              isOnlineState = true;
              const isSchemaMismatch =
                error.code === '42703' ||
                error.code === 'PGRST204' ||
                error.code === 'PGRST205' ||
                error.message?.includes('does not exist') ||
                error.message?.includes('schema cache');

              if (!isSchemaMismatch && item.retryCount < MAX_RETRIES) {
                retriedItems.set(item.id, {
                  ...item,
                  retryCount: item.retryCount + 1,
                  lastError: cleanErr,
                });
              } else {
                // Move to failedQueue so user can see failed state and manually retry without silent data loss
                console.warn(
                  `[SyncQueue] Moving item ${item.id} (${item.table}.${item.action}) to failed queue: ${cleanErr}`
                );
                newlyFailedItems.push({
                  ...item,
                  retryCount: item.retryCount + 1,
                  lastError: cleanErr,
                });
                completedIds.add(item.id);
              }
            } else {
              isOnlineState = true;
              lastSyncedAt = Date.now();
              completedIds.add(item.id);
              completedItems.push(item);
            }
          } catch (execErr) {
            isOnlineState = false;
            console.warn(
              '[SyncQueue] Network/execution error during sync, preserving queue:',
              sanitizeSyncError(execErr)
            );
            // Stop queue iteration on network drop without incrementing retryCount so offline periods never delete data.
            break;
          }
        }

        // Reconcile against the live queue so items enqueued mid-sync are never lost
        memoryQueue = memoryQueue
          .filter((q) => !completedIds.has(q.id))
          .map((q) => retriedItems.get(q.id) ?? q);
        if (newlyFailedItems.length > 0) {
          const existingFailedIds = new Set(failedQueue.map((f) => f.id));
          failedQueue = [
            ...failedQueue,
            ...newlyFailedItems.filter((f) => !existingFailedIds.has(f.id)),
          ].slice(-50);
        }
        await persistQueue();
        stopHeartbeatIfEmpty();

        // Mark completed items synced in SQLite only if no newer pending item in memoryQueue targets the same table
        for (const doneItem of completedItems) {
          const stillPendingInMemory = memoryQueue.some((q) => q.table === doneItem.table);
          if (!stillPendingInMemory) {
            markSynced(doneItem.table, doneItem.payload, doneItem.match, 0).catch((err) => {
              console.warn('[SyncQueue] markSynced error:', sanitizeSyncError(err));
            });
          }
        }
      } finally {
        isProcessing = false;
        activeProcessPromise = null;
        notifyListeners();
      }
    };

    activeProcessPromise = runProcess();
    return activeProcessPromise;
  },
};

// Auto-sync trigger on returning to app (e.g. after toggling Wi-Fi in Android status bar / settings)
const syncQueueAppStateSub = AppState.addEventListener('change', (nextState) => {
  if (nextState === 'active') {
    syncQueue.process().catch((err) => console.warn('[SyncQueue] Active resume sync error:', err));
  }
});

// Auto-sync trigger for Web platforms
const handleWebOnline = () => {
  syncQueue.setOnline(true);
};
const handleWebOffline = () => {
  syncQueue.setOnline(false);
};

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('online', handleWebOnline);
  window.addEventListener('offline', handleWebOffline);
}

/** Disposes module-level AppState/online listeners and heartbeat timers. */
export function disposeSyncQueueListeners(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  syncQueueAppStateSub?.remove?.();
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.removeEventListener('online', handleWebOnline);
    window.removeEventListener('offline', handleWebOffline);
  }
}
