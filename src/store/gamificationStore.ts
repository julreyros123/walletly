import { create } from 'zustand';
import { AppState } from 'react-native';
import { storage } from '@/utils/storage';
import { supabase } from '@/utils/supabase';
import { syncQueue } from '@/utils/syncQueue';
import {
  applyRemoteRows,
  clearLocalUserData,
  deleteLocalAppState,
  getLocalRows,
  getPendingLocalIds,
  saveLocalAppState,
  loadLocalAppState,
  saveLocalRecommendation,
  saveLocalRecurringSchedules,
} from '@/db/localRepository';
import { safeHaptic } from '@/utils/haptics';
import { getTrustedTime, updateHighWaterMark } from '@/utils/timeService';
import { computeInvestmentAllocation, evaluateBudget } from '@/utils/decisionEngine';
import { useExchangeRateStore } from './exchangeRateStore';
import type { StoredAssessmentResult } from '@/features/learn/assessment';

export const CURRENT_GAMIFICATION_VERSION = 2;
const BASE_GAMIFICATION_KEY = 'cbudget_gamification_state';
export const TRADE_SPREAD_PCT = 0.0025;
export const SHARE_EPSILON = 1e-6;
export const DUST_THRESHOLD = 1e-6;
export const CASH_EPSILON = 0.01;

// Track the current authenticated user ID for state scoping
let currentActiveUserId: string | null = null;
let lastHydratedTarget: string | null | undefined = undefined;
let hydrationGeneration = 0;
let isHydrationComplete = false;
let activeHydrationPromise: Promise<void> | null = null;
let activeHydratingUserId: string | null | undefined = undefined;

export function setActiveGamificationUser(userId: string | null) {
  currentActiveUserId = userId;
  lastHydratedTarget = undefined;
  cloudReadyUserId = null;
}

export function getUserStorageKey(userId?: string | null): string {
  if (userId && userId !== 'guest') {
    return `${BASE_GAMIFICATION_KEY}_${userId}`;
  }
  return `${BASE_GAMIFICATION_KEY}_guest`;
}

// ── Cloud snapshot backup (public.user_app_state) ─────────────────────
// Only transactions / budgets / saving goals have dedicated tables. Everything else
// (XP, level, budget type, savings vault, lessons, portfolio...) lived only on-device,
// so a reinstall / new device looked like a full account reset. We mirror the full
// persisted state to a single JSONB row per user.
const CLOUD_STATE_TABLE = 'user_app_state';
const CLOUD_SNAPSHOT_DEBOUNCE_MS = 1500;
let cloudSnapshotTimer: ReturnType<typeof setTimeout> | null = null;
let pendingCloudSnapshot: { userId: string; data: Record<string, unknown> } | null = null;
let cloudSnapshotDisabled = false;
// Uploads are blocked until the user's cloud state has been read, so a fresh/empty
// device can never overwrite the real cloud backup with default values.
let cloudReadyUserId: string | null = null;

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    Boolean(error.message?.includes('does not exist')) ||
    Boolean(error.message?.includes('schema cache'))
  );
}

async function uploadCloudSnapshot(userId: string, data: Record<string, unknown>): Promise<void> {
  if (cloudSnapshotDisabled) return;
  try {
    const { error } = await supabase.from(CLOUD_STATE_TABLE).upsert({
      user_id: userId,
      state: data,
      updated_at: new Date().toISOString(),
    });
    if (error) {
      if (isMissingTableError(error)) {
        cloudSnapshotDisabled = true;
        console.warn('[GamificationStore] user_app_state table missing. Run supabase/user_app_state.sql to enable cloud backup.');
      } else {
        console.warn('[GamificationStore] Cloud snapshot upload failed:', error.message);
      }
    }
  } catch (e) {
    console.warn('[GamificationStore] Cloud snapshot upload error:', e);
  }
}

function scheduleCloudSnapshot(userId: string, data: Record<string, unknown>): void {
  if (cloudSnapshotDisabled || cloudReadyUserId !== userId) return;
  pendingCloudSnapshot = { userId, data };
  if (cloudSnapshotTimer) clearTimeout(cloudSnapshotTimer);
  cloudSnapshotTimer = setTimeout(() => {
    flushCloudSnapshot().catch((err) => console.warn('[GamificationStore] Snapshot flush error:', err));
  }, CLOUD_SNAPSHOT_DEBOUNCE_MS);
}

/** Immediately uploads any pending cloud snapshot (call before sign-out / on background). */
export async function flushCloudSnapshot(): Promise<void> {
  if (cloudSnapshotTimer) {
    clearTimeout(cloudSnapshotTimer);
    cloudSnapshotTimer = null;
  }
  const pending = pendingCloudSnapshot;
  pendingCloudSnapshot = null;
  if (pending) await uploadCloudSnapshot(pending.userId, pending.data);
}

/** Drops any pending snapshot without uploading (used on account deletion). */
export function cancelCloudSnapshot(): void {
  if (cloudSnapshotTimer) {
    clearTimeout(cloudSnapshotTimer);
    cloudSnapshotTimer = null;
  }
  pendingCloudSnapshot = null;
  cloudReadyUserId = null;
}

/**
 * Standard RFC4122 v4 UUID generator compatible with PostgreSQL UUID primary keys
 */
export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch (e) {
      console.warn('[UUID] crypto.randomUUID fallback:', e);
    }
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Normalizes input date strings (e.g. "Sep 25", "Sep 25, 2026", or undefined)
 * into a strict YYYY-MM-DD format accepted by PostgreSQL DATE columns.
 */
export function toISODate(dateStr?: string): string {
  if (!dateStr) return getLocalDateString();
  const trimmed = dateStr.trim();
  // Preserve YYYY-MM-DD and full ISO-8601 timestamps directly
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  // Only append currentYear when the input does not already contain a 4-digit year
  const currentYear = new Date().getFullYear();
  const withYear = /\b\d{4}\b/.test(trimmed) ? trimmed : `${trimmed}, ${currentYear}`;
  const parsed = new Date(withYear);
  if (!isNaN(parsed.getTime())) {
    return getLocalDateString(parsed);
  }
  return getLocalDateString();
}

/**
 * Returns the current date in local device timezone formatted as YYYY-MM-DD.
 * Prevents timezone mismatches between UTC and local calendar days.
 */
export function getLocalDateString(d: Date = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Safely computes calendar day difference between two date strings (YYYY-MM-DD or ISO strings).
 * Uses Date.UTC to eliminate daylight saving time (DST) shifts and timezone offsets.
 */
export function getDaysDifference(dateA?: string | null, dateB?: string | null): number | null {
  if (!dateA || !dateB) return null;
  const cleanA = dateA.slice(0, 10);
  const cleanB = dateB.slice(0, 10);
  const partsA = cleanA.split('-');
  const partsB = cleanB.split('-');
  if (partsA.length !== 3 || partsB.length !== 3) return null;
  const [y1, m1, d1] = partsA.map(Number);
  const [y2, m2, d2] = partsB.map(Number);
  if (
    !Number.isFinite(y1) ||
    !Number.isFinite(m1) ||
    !Number.isFinite(d1) ||
    !Number.isFinite(y2) ||
    !Number.isFinite(m2) ||
    !Number.isFinite(d2)
  ) {
    return null;
  }
  const utc1 = Date.UTC(y1, m1 - 1, d1);
  const utc2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24));
}

/**
 * Shifts a YYYY-MM-DD date string by deltaDays using UTC to eliminate DST shifts.
 */
export function shiftISODate(dateStr: string, deltaDays: number): string {
  const clean = dateStr.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (isNaN(y) || isNaN(m) || isNaN(d)) {
    return getLocalDateString();
  }
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface DailyRewardTier {
  day: number;
  xp: number;
  title: string;
  tag: string;
}

export const DAILY_LOGIN_REWARDS: DailyRewardTier[] = [
  { day: 1, xp: 10, title: 'Starter XP', tag: 'DAY 1' },
  { day: 2, xp: 20, title: 'Momentum XP', tag: 'DAY 2' },
  { day: 3, xp: 40, title: 'Midweek Boost', tag: 'DAY 3' },
  { day: 4, xp: 45, title: 'Focus XP', tag: 'DAY 4' },
  { day: 5, xp: 55, title: 'Rising XP', tag: 'DAY 5' },
  { day: 6, xp: 65, title: 'Crown XP', tag: 'DAY 6' },
  { day: 7, xp: 100, title: 'Weekly Bonus XP', tag: 'DAY 7' },
];

export const DAILY_LOGIN_CYCLE_LENGTH = DAILY_LOGIN_REWARDS.length;

export interface DailyLoginStatus {
  cycleStartDate: string;
  currentDayInCycle: number;
  nextDayInCycle: number;
  claimedDays: number[];
  skippedDays: number[];
  isClaimedToday: boolean;
  isNewCycle: boolean;
  isBackwardDate: boolean;
}

/**
 * Computes the 7-day Daily Check-In board independently of streakDays.
 * Missed calendar days inside an active 7-day cycle are marked as skipped and the cycle
 * advances to today's slot instead of resetting to Day 1.
 * Once 7 calendar days have elapsed since cycleStartDate, a fresh 7-day cycle starts at Day 1.
 */
export function getDailyLoginStatus(
  state: {
    dailyLoginCycleStartDate?: string | null;
    dailyLoginClaimedDays?: number[];
    lastClaimedRewardDate?: string | null;
    lastClaimedDay?: number;
  },
  todayISO: string
): DailyLoginStatus {
  const cleanToday = todayISO.slice(0, 10);
  const cleanLastClaim = state.lastClaimedRewardDate?.slice(0, 10) || null;

  if (cleanLastClaim) {
    const diffFromLast = getDaysDifference(cleanLastClaim, cleanToday);
    if (diffFromLast === null || diffFromLast < 0) {
      const fallbackDay = Math.min(DAILY_LOGIN_CYCLE_LENGTH, Math.max(1, state.lastClaimedDay || 1));
      const startDate =
        state.dailyLoginCycleStartDate?.slice(0, 10) || shiftISODate(cleanLastClaim, -(fallbackDay - 1));
      const claimed =
        Array.isArray(state.dailyLoginClaimedDays) && state.dailyLoginClaimedDays.length > 0
          ? state.dailyLoginClaimedDays
          : [fallbackDay];
      return {
        cycleStartDate: startDate,
        currentDayInCycle: fallbackDay,
        nextDayInCycle: (fallbackDay % DAILY_LOGIN_CYCLE_LENGTH) + 1,
        claimedDays: claimed,
        skippedDays: [],
        isClaimedToday: false,
        isNewCycle: false,
        isBackwardDate: true,
      };
    }
  }

  let resolvedStart: string | null = state.dailyLoginCycleStartDate?.slice(0, 10) || null;
  let resolvedClaimed: number[] = Array.isArray(state.dailyLoginClaimedDays)
    ? state.dailyLoginClaimedDays.filter((d) => d >= 1 && d <= DAILY_LOGIN_CYCLE_LENGTH)
    : [];

  if (!resolvedStart && cleanLastClaim) {
    const prevDay = Math.min(DAILY_LOGIN_CYCLE_LENGTH, Math.max(1, state.lastClaimedDay || 1));
    resolvedStart = shiftISODate(cleanLastClaim, -(prevDay - 1));
    if (resolvedClaimed.length === 0) {
      resolvedClaimed = Array.from({ length: prevDay }, (_, idx) => idx + 1);
    }
  }

  if (!resolvedStart) {
    return {
      cycleStartDate: cleanToday,
      currentDayInCycle: 1,
      nextDayInCycle: 2,
      claimedDays: [],
      skippedDays: [],
      isClaimedToday: false,
      isNewCycle: true,
      isBackwardDate: false,
    };
  }

  const daysSinceStart = getDaysDifference(resolvedStart, cleanToday);

  if (daysSinceStart === null || daysSinceStart < 0) {
    const fallbackDay = Math.min(DAILY_LOGIN_CYCLE_LENGTH, Math.max(1, state.lastClaimedDay || 1));
    return {
      cycleStartDate: resolvedStart,
      currentDayInCycle: fallbackDay,
      nextDayInCycle: (fallbackDay % DAILY_LOGIN_CYCLE_LENGTH) + 1,
      claimedDays: resolvedClaimed,
      skippedDays: [],
      isClaimedToday: false,
      isNewCycle: false,
      isBackwardDate: true,
    };
  }

  if (daysSinceStart >= DAILY_LOGIN_CYCLE_LENGTH) {
    return {
      cycleStartDate: cleanToday,
      currentDayInCycle: 1,
      nextDayInCycle: 2,
      claimedDays: [],
      skippedDays: [],
      isClaimedToday: false,
      isNewCycle: true,
      isBackwardDate: false,
    };
  }

  const currentDayInCycle = daysSinceStart + 1;
  const claimedSet = new Set(resolvedClaimed);
  if (cleanLastClaim === cleanToday) {
    claimedSet.add(currentDayInCycle);
  }
  const isClaimedToday = cleanLastClaim === cleanToday || claimedSet.has(currentDayInCycle);

  const skippedDays: number[] = [];
  for (let d = 1; d < currentDayInCycle; d++) {
    if (!claimedSet.has(d)) {
      skippedDays.push(d);
    }
  }

  return {
    cycleStartDate: resolvedStart,
    currentDayInCycle,
    nextDayInCycle: (currentDayInCycle % DAILY_LOGIN_CYCLE_LENGTH) + 1,
    claimedDays: Array.from(claimedSet).sort((a, b) => a - b),
    skippedDays,
    isClaimedToday,
    isNewCycle: false,
    isBackwardDate: false,
  };
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  unlockedAt?: string;
}

export interface Expense {
  id: string;
  name: string;
  category: string;
  amount: number;
  date: string;
  time?: string; // 12-hour format e.g. "02:30 PM"
  notes?: string;
  type?: 'expense' | 'income';
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentSavings: number;
  targetDate: string;
  category: string; // Emergency Fund, New Laptop, School Tuition, etc.
}

export interface SavingsRecord {
  id: string;
  amount: number;
  date: string; // e.g., "Sep 25, 2026"
  time: string; // 12-hour format e.g., "09:15 PM"
  note: string;
  cycle: 'daily' | 'weekly' | 'monthly';
  source?: 'logged_expense' | 'rollover' | 'allocation' | 'withdrawal';
  transactionId?: string;
  createdAtISO: string;
}

export interface InvestmentOrder {
  id: string;
  ticker: string;
  side: 'buy' | 'sell';
  shares: number;
  price: number;
  totalAmount: number;
  realizedPnl?: number;
  executedAt: string;
}

export interface RecurringSchedule {
  id: string;
  name: string;
  category: string;
  amount: number;
  type: 'income' | 'expense';
  frequency: 'daily' | 'weekly' | 'monthly';
  nextDueDate: string; // YYYY-MM-DD
  isActive: boolean;
  notes?: string;
  createdAt: string;
}

/**
 * Advances a YYYY-MM-DD schedule date by one cycle ('daily' | 'weekly' | 'monthly'),
 * safely clamping month-end dates (e.g. Jan 31 -> Feb 28).
 */
export function advanceRecurringDate(
  dateISO: string,
  frequency: 'daily' | 'weekly' | 'monthly'
): string {
  const clean = (dateISO || getLocalDateString()).slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (isNaN(y) || isNaN(m) || isNaN(d)) {
    return getLocalDateString();
  }

  if (frequency === 'daily') {
    const next = new Date(y, m - 1, d + 1);
    return getLocalDateString(next);
  }
  if (frequency === 'weekly') {
    const next = new Date(y, m - 1, d + 7);
    return getLocalDateString(next);
  }

  // Monthly: advance month by 1 and clamp day to days in target month
  const targetMonthIndex = m; // 0-indexed next month
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = targetMonthIndex % 12;
  const maxDayInTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(d, maxDayInTargetMonth);
  return getLocalDateString(new Date(targetYear, normalizedMonth, clampedDay));
}

export function format12HourTime(d: Date = new Date()): string {
  let hours = d.getHours();
  const minutes = d.getMinutes();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12;
  const minutesStr = String(minutes).padStart(2, '0');
  const hoursStr = String(hours).padStart(2, '0');
  return `${hoursStr}:${minutesStr} ${ampm}`;
}

const SAVINGS_EXPENSE_CATEGORY = 'savings';

function isSavingsExpenseCategory(category?: string): boolean {
  return (category || '').trim().toLowerCase() === SAVINGS_EXPENSE_CATEGORY;
}

function buildSavingsRecordNote(name: string, notes?: string): string {
  const trimmedName = name.trim();
  const trimmedNotes = notes?.trim();
  if (trimmedNotes) {
    return trimmedName ? `${trimmedName} - ${trimmedNotes}` : trimmedNotes;
  }
  return trimmedName || 'Savings Deposit';
}

export function formatShortDate(d: Date = new Date()): string {
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function parseExpenseDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const cleanDate = trimmed.slice(0, 10);
    const [y, m, d] = cleanDate.split('-').map(Number);
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
      return new Date(y, m - 1, d);
    }
  }
  const parsed = Date.parse(trimmed);
  if (!isNaN(parsed)) {
    const d = new Date(parsed);
    if (d.getFullYear() < 2000) {
      d.setFullYear(new Date().getFullYear());
    }
    return d;
  }
  return new Date();
}

export function isTodayDate(dateStr: string): boolean {
  if (!dateStr) return true;
  const todayISO = getLocalDateString();
  const todayStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (dateStr === todayISO || dateStr === todayStr || dateStr.startsWith(todayISO)) return true;
  const d = parseExpenseDate(dateStr);
  const now = new Date();
  return (
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear()
  );
}

export function isThisWeekDate(dateStr: string): boolean {
  if (isTodayDate(dateStr)) return true;
  const d = parseExpenseDate(dateStr);
  const now = new Date();
  const diffTime = now.getTime() - d.getTime();
  const diffDays = diffTime / (1000 * 3600 * 24);
  return diffDays >= 0 && diffDays <= 7;
}

export function isThisMonthDate(dateStr: string): boolean {
  if (isTodayDate(dateStr)) return true;
  const d = parseExpenseDate(dateStr);
  const now = new Date();
  return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
}

/**
 * Deterministically derives budgeting discipline score (20-95) from current-cycle utilization
 * so repeated add/delete actions cannot farm score.
 */
export function computeBudgetingScore(limit: number, spent: number): number {
  if (!Number.isFinite(limit) || limit <= 0) return 75;
  const safeSpent = Number.isFinite(spent) && spent > 0 ? spent : 0;
  const ratio = safeSpent / limit;
  if (ratio <= 0.5) return 95;
  if (ratio <= 0.8) return 90;
  if (ratio <= 1.0) return 80;
  return Math.max(20, Math.round(80 - (ratio - 1) * 60));
}

export interface CycleMetrics {
  cycle: 'daily' | 'weekly' | 'monthly';
  cycleName: string;
  limit: number;
  effectiveBudget: number;
  spent: number;
  income: number;
  carryoverPocketMoney: number;
  netSpent: number;
  balance: number;
}

export function getCycleMetrics(
  state: {
    totalBudget: number;
    budgetType: 'daily' | 'weekly' | 'monthly' | null;
    loggedExpenses: Expense[];
  },
  _customCurrency?: string
): CycleMetrics {
  const cycle = state.budgetType || 'monthly';
  const limit = state.totalBudget && state.totalBudget > 0 ? state.totalBudget : 0;

  const cycleName =
    cycle === 'daily'
      ? "Today's Baon"
      : cycle === 'weekly'
      ? "This Week's Allowance"
      : "Current Balance";

  const todayISO = getLocalDateString();
  let expenses = 0;
  let allowanceIncome = 0;
  let extraIncome = 0;

  // Group transactions from earlier days (prior to the active cycle) so unspent
  // Pocket Money carries forward chronologically instead of disappearing at midnight.
  const priorDays = new Map<
    string,
    { extraIncome: number; normalExpenses: number; autoRollover: number }
  >();

  for (const item of state.loggedExpenses) {
    const isRelevant =
      cycle === 'daily'
        ? isTodayDate(item.date)
        : cycle === 'weekly'
        ? isThisWeekDate(item.date)
        : isThisMonthDate(item.date);

    if (isRelevant) {
      if (item.type === 'income') {
        const isAllowanceCategory = (item.category || '').trim().toLowerCase() === 'allowance';
        if (isAllowanceCategory) {
          allowanceIncome += item.amount;
        } else {
          extraIncome += item.amount;
        }
      } else {
        expenses += item.amount;
      }
    } else if (item.date) {
      const itemISO = getLocalDateString(parseExpenseDate(item.date));
      if (itemISO < todayISO) {
        const bucket = priorDays.get(itemISO) || {
          extraIncome: 0,
          normalExpenses: 0,
          autoRollover: 0,
        };
        if (item.type === 'income') {
          const isAllowanceCategory = (item.category || '').trim().toLowerCase() === 'allowance';
          if (!isAllowanceCategory) {
            bucket.extraIncome += item.amount;
          }
        } else if ((item.name || '').startsWith('Savings Rollover')) {
          bucket.autoRollover += item.amount;
        } else {
          bucket.normalExpenses += item.amount;
        }
        priorDays.set(itemISO, bucket);
      }
    }
  }

  let carryoverPocketMoney = 0;
  if (priorDays.size > 0) {
    const sortedPriorDays = Array.from(priorDays.keys()).sort();
    for (const dayKey of sortedPriorDays) {
      const day = priorDays.get(dayKey)!;
      // If end-of-day rollover swept that day's unspent base allowance into Savings,
      // only expenses exceeding the base allowance should reduce carried-over Pocket Money.
      const netExpenseAgainstPocketMoney =
        day.autoRollover > 0
          ? Math.max(0, day.normalExpenses + day.autoRollover - limit)
          : day.normalExpenses;
      carryoverPocketMoney = Math.max(
        0,
        carryoverPocketMoney + day.extraIncome - netExpenseAgainstPocketMoney
      );
    }
  }

  // Allowance income (such as Recurring Allowance) represents the cycle's allowance itself
  // rather than extra pocket money stacked on top of an existing budget limit.
  const effectiveAllowanceBase = Math.max(limit, allowanceIncome);
  const totalExtraIncome = extraIncome + carryoverPocketMoney;
  const effectiveBudget = effectiveAllowanceBase + totalExtraIncome;
  const income = allowanceIncome + totalExtraIncome;
  const netSpent = Math.max(0, expenses - totalExtraIncome);
  const balance = Math.max(0, effectiveBudget - expenses);

  return {
    cycle,
    cycleName,
    limit,
    effectiveBudget,
    spent: expenses,
    income,
    carryoverPocketMoney,
    netSpent,
    balance,
  };
}

interface GamificationState {
  xp: number;
  level: number;
  streakDays: number;
  lastActiveDate: string | null;
  lastClaimedRewardDate: string | null;
  lastClaimedDay?: number;
  dailyLoginCycleStartDate: string | null;
  dailyLoginClaimedDays: number[];
  achievements: Achievement[];

  // Educational Subscores (0 - 100)
  budgetingScore: number;
  learningScore: number;
  savingScore: number;
  investingScore: number;

  // Custom Avatar Mastery Title
  customAvatar: string;

  // Budget Setup State
  isBudgetSetupComplete: boolean;
  budgetType: 'daily' | 'weekly' | 'monthly' | null;
  totalBudget: number;
  selectedCategories: string[];
  categoryLimits: Record<string, number>;

  // Logged Expenses, Incomes, Recurring Schedules & Savings Goals
  loggedExpenses: Expense[];
  recurringSchedules: RecurringSchedule[];
  savingsGoals: SavingsGoal[];
  unspentSavingsVault: number;
  savingsRecords: SavingsRecord[];

  // Simulated Investing Cash Balance
  virtualBalance: number;
  portfolioAllocations: Record<string, number>;
  portfolioAverageBuyPrices?: Record<string, number>;
  investmentOrders: InvestmentOrder[];
  customCategories: string[];
  riskProfile: 'Conservative' | 'Moderate' | 'Aggressive' | null;
  spareChangeAccumulated: number;

  // Completed Lessons & Literacy Assessment Tracking (prevents duplicate XP exploits)
  completedLessonIds: string[];
  preAssessment: StoredAssessmentResult | null;
  postAssessment: StoredAssessmentResult | null;
  lastDividendClaimDates: Record<string, string>; // ticker -> YYYY-MM-DD
  lastRolloverCycleKey?: string | null;
  guestSessionDate?: string;
  currency?: string;
  pendingLevelUp: number | null;
  dismissLevelUp: () => void;

  // Core Actions
  addXP: (amount: number) => void;
  checkAndUpdateStreak: () => void;
  claimDailyReward: () => { success: boolean; xp: number; cash: number; day?: number; error?: string };
  debugSimulateNextDay: (days?: number) => void;
  convertAllMonetaryValues: (fromCurrency: string, toCurrency: string) => void;
  unlockAchievement: (achievementId: string) => void;

  // Budget & Expense Actions
  setupBudget: (
    type: 'daily' | 'weekly' | 'monthly',
    amount: number,
    categories: string[],
    limits: Record<string, number>
  ) => void;
  setBudgetType: (type: 'daily' | 'weekly' | 'monthly', amount?: number) => void;
  setCategoryLimit: (category: string, limit: number | null) => void;
  addExpense: (name: string, category: string, amount: number, date?: string, notes?: string, time?: string) => void;
  editExpense: (id: string, updated: Partial<Omit<Expense, 'id'>>) => void;
  deleteExpense: (id: string) => void;
  restoreExpense: (expense: Expense) => void;
  addIncome: (name: string, category: string, amount: number, date?: string, notes?: string, time?: string) => void;
  addRecurringSchedule: (
    schedule: Omit<RecurringSchedule, 'id' | 'isActive' | 'createdAt'>
  ) => RecurringSchedule;
  upsertPrimaryRecurringAllowance: (
    cycle: 'daily' | 'weekly' | 'monthly',
    amount: number,
    isActive: boolean
  ) => void;
  toggleRecurringSchedule: (id: string) => void;
  deleteRecurringSchedule: (id: string) => void;
  processDueRecurringTransactions: (referenceDateISO?: string) => number;
  addCustomCategory: (name: string) => boolean;
  removeCustomCategory: (name: string) => void;
  resetBudget: () => void;
  resetAllData: (defaultVirtualBalance?: number) => void;

  // Savings Actions
  addSavingsGoal: (name: string, targetAmount: number, targetDate: string, category: string) => void;
  updateSavingsGoal: (
    goalId: string,
    updates: { name?: string; targetAmount?: number; category?: string; targetDate?: string }
  ) => void;
  contributeToSavingsGoal: (goalId: string, amount: number) => boolean;
  withdrawSavingsGoal: (goalId: string, amount: number) => boolean;
  deleteSavingsGoal: (goalId: string) => void;
  allocateUnspentSavings: (
    amount: number,
    note?: string,
    cycleOverride?: 'daily' | 'weekly' | 'monthly'
  ) => boolean;
  withdrawUnspentSavings: (
    amount: number,
    cycleOverride?: 'daily' | 'weekly' | 'monthly'
  ) => boolean;

  // Simulator & Games Actions
  allocateToSimulation: (amount: number) => boolean;
  sweepSpareChange: () => void;
  tradeAssetSim: (ticker: string, type: 'buy' | 'sell', qty: number, price: number) => boolean;
  setRiskProfile: (profile: 'Conservative' | 'Moderate' | 'Aggressive' | null) => void;
  grantOnboardingCash: (amount: number) => void;
  addSimulationCash: (amount: number, xpReward?: number) => void;
  setSimulationCash: (amount: number) => void;
  deductBet: (amount: number) => boolean;
  creditGameReward: (xp: number, cashProfit: number) => void;
  claimDailyDividend: (ticker: string, amount: number) => boolean;

  // Learning & General
  completeLesson: (moduleName: string, lessonId?: string) => void;
  recordAssessmentResult: (
    kind: 'pre' | 'post',
    score: number,
    total: number,
    weakTopics: string[]
  ) => void;
  setCustomAvatar: (avatar: string) => void;
  getFinancialHealthScore: () => number;
  checkMidnightGuestReset: () => void;
  hydrate: (targetUserId?: string | null) => Promise<void>;
}

export const LEVEL_THRESHOLDS = [
  0,     // Level 1: 0 - 99 XP
  100,   // Level 2: 100 - 199 XP
  200,   // Level 3: 200 - 299 XP
  300,   // Level 4: 300 - 449 XP
  450,   // Level 5: 450 - 599 XP
  600,   // Level 6: 600 - 799 XP
  800,   // Level 7: 800 - 1099 XP
  1100,  // Level 8: 1100 - 1499 XP
  1500,  // Level 9: 1500 - 1999 XP
  2000,  // Level 10: 2000 - 2599 XP
  2600,  // Level 11: 2600 - 3299 XP
  3300,  // Level 12: 3300 - 4099 XP
  4100,  // Level 13: 4100 - 4999 XP
  5000,  // Level 14: 5000+ XP
];

export function calculateLevelFromXP(xp: number): number {
  let level = 1;
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= LEVEL_THRESHOLDS[i]) {
      level = i + 1;
      break;
    }
  }
  return level;
}

export function getLevelProgress(xp: number) {
  const level = calculateLevelFromXP(xp);
  const currentFloor = LEVEL_THRESHOLDS[level - 1] ?? 0;
  const nextCeil = LEVEL_THRESHOLDS[level] ?? currentFloor + 100;
  const xpInLevel = Math.max(0, xp - currentFloor);
  const xpNeeded = Math.max(1, nextCeil - currentFloor);
  const progressRatio = Math.min(1, Math.max(0, xpInLevel / xpNeeded));

  return {
    level,
    currentFloor,
    nextCeil,
    xpInLevel,
    xpNeeded,
    progressRatio,
  };
}

export function applyXpGain(
  state: { xp: number; level: number; pendingLevelUp?: number | null },
  xpGain: number
) {
  const newXp = state.xp + xpGain;
  const newLevel = calculateLevelFromXP(newXp);
  const leveledUp = newLevel > state.level;
  if (leveledUp) {
    safeHaptic('success');
  }
  return {
    xp: newXp,
    level: Math.max(state.level, newLevel),
    pendingLevelUp: leveledUp ? newLevel : (state.pendingLevelUp ?? null),
  };
}

export const ALL_ACHIEVEMENTS: Achievement[] = [
  {
    id: 'first_budget',
    title: 'First Budget Created',
    description: 'Defined your budgeting frequency, limit, and categories.',
    icon: 'CheckCircle',
    color: '#10B981',
  },
  {
    id: 'first_lesson',
    title: 'First Lesson Completed',
    description: 'Finished your first Cbudget Academy lesson module.',
    icon: 'GraduationCap',
    color: '#3B82F6',
  },
  {
    id: 'streak_7',
    title: '7 Day Learning Streak',
    description: 'Maintained a 7-day streak of active financial learning.',
    icon: 'Fire',
    color: '#F59E0B',
  },
  {
    id: 'invest_graduate',
    title: 'Investment Lab Graduate',
    description: 'Allocated simulation cash across assets in the Investment Lab.',
    icon: 'GraduationCap',
    color: '#8B5CF6',
  },
  {
    id: 'budget_master',
    title: 'Budget Master',
    description: 'Kept overall budgeting score above 90.',
    icon: 'ChartPie',
    color: '#06B6D4',
  },
  {
    id: 'financial_explorer',
    title: 'Financial Explorer',
    description: 'Unlocked 5 different lessons and completed 3 quizzes.',
    icon: 'Sparkle',
    color: '#EC4899',
  },
  {
    id: 'savings_strategist',
    title: 'Savings Strategist',
    description: 'Reached a simulated savings score of 85 or higher.',
    icon: 'HandCoins',
    color: '#10B981',
  },
  {
    id: 'emergency_fund_planner',
    title: 'Emergency Fund Planner',
    description: 'Completed the Emergency Funds saving strategy lesson.',
    icon: 'ShieldCheck',
    color: '#EF4444',
  },
  {
    id: 'compound_master',
    title: 'Time Compounding Guru',
    description: 'Simulated a long-term 20-year compound interest savings timeline.',
    icon: 'Hourglass',
    color: '#10B981',
  },
  // Arcade Trophies
  {
    id: 'alpha_guru',
    title: 'Alpha Guru',
    description: 'Predict 5/5 headlines in Headline Trader.',
    icon: 'Trophy',
    color: '#F59E0B',
  },
  {
    id: 'moon_shot_master',
    title: 'Moon Shot Master',
    description: 'Cash out Crypto Rocket at 3.00x or higher.',
    icon: 'Rocket',
    color: '#8B5CF6',
  },
  {
    id: 'streak_champion',
    title: 'Streak Champion',
    description: 'Activate 2x Fire Streak in any mini-game.',
    icon: 'Lightning',
    color: '#EC4899',
  },
];

let pendingPersistState: {
  state: GamificationState;
  targetUserId?: string | null;
  forceOverwrite?: boolean;
} | null = null;
let persistDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const PERSIST_DEBOUNCE_MS = 250;

/** Immediately flushes any pending debounced state write to SQLite & storage (call before backgrounding/signout) */
export async function flushPersistState(): Promise<void> {
  if (persistDebounceTimer) {
    clearTimeout(persistDebounceTimer);
    persistDebounceTimer = null;
  }
  const pending = pendingPersistState;
  pendingPersistState = null;
  if (pending) {
    await executePersistState(pending.state, pending.targetUserId, pending.forceOverwrite);
  }
}

async function persistState(
  state: GamificationState,
  specificUserId?: string | null,
  forceOverwrite = false
) {
  pendingPersistState = { state, targetUserId: specificUserId, forceOverwrite };
  if (persistDebounceTimer) clearTimeout(persistDebounceTimer);
  persistDebounceTimer = setTimeout(() => {
    flushPersistState().catch((err) => console.warn('[GamificationStore] Debounced persist error:', err));
  }, PERSIST_DEBOUNCE_MS);
}

async function executePersistState(
  state: GamificationState,
  specificUserId?: string | null,
  forceOverwrite = false
) {
  try {
    if (!isHydrationComplete && specificUserId === undefined && !forceOverwrite) {
      // Ignore premature persist calls while store is loading from cache
      return;
    }
    const targetUserId = specificUserId !== undefined ? specificUserId : currentActiveUserId;
    const storageKey = getUserStorageKey(targetUserId);

    // Guard against accidentally wiping populated user data with default zeroes (unless explicitly resetting)
    const isStateBlank =
      !state.isBudgetSetupComplete &&
      (state.completedLessonIds || []).length === 0 &&
      Object.keys(state.portfolioAllocations || {}).length === 0 &&
      (state.virtualBalance || 0) === 0 &&
      (state.xp || 0) <= 45;

    if (isStateBlank && !forceOverwrite) {
      const existingJson = (await loadLocalAppState(storageKey)) || (await storage.getItem(storageKey));
      if (existingJson) {
        try {
          const parsed = JSON.parse(existingJson);
          const hasExistingProgress =
            (parsed.completedLessonIds || []).length > 0 ||
            Object.keys(parsed.portfolioAllocations || {}).length > 0 ||
            (parsed.virtualBalance || 0) > 0 ||
            (parsed.xp || 0) > 45 ||
            (parsed.streakDays || 1) > 1;
          if (hasExistingProgress) {
            // Refuse to overwrite real user data with empty defaults
            return;
          }
        } catch {}
      }
    }

    const dataToSave = {
      _version: CURRENT_GAMIFICATION_VERSION,
      xp: state.xp,
      level: state.level,
      streakDays: state.streakDays,
      lastActiveDate: state.lastActiveDate,
      lastClaimedRewardDate: state.lastClaimedRewardDate,
      lastClaimedDay: state.lastClaimedDay,
      dailyLoginCycleStartDate: state.dailyLoginCycleStartDate,
      dailyLoginClaimedDays: state.dailyLoginClaimedDays,
      achievements: state.achievements,
      budgetingScore: state.budgetingScore,
      learningScore: state.learningScore,
      savingScore: state.savingScore,
      investingScore: state.investingScore,
      customAvatar: state.customAvatar,
      isBudgetSetupComplete: state.isBudgetSetupComplete,
      budgetType: state.budgetType,
      totalBudget: state.totalBudget,
      selectedCategories: state.selectedCategories,
      categoryLimits: state.categoryLimits,
      loggedExpenses: state.loggedExpenses,
      recurringSchedules: state.recurringSchedules || [],
      savingsGoals: state.savingsGoals,
      unspentSavingsVault: state.unspentSavingsVault,
      savingsRecords: state.savingsRecords,
      virtualBalance: state.virtualBalance,
      portfolioAllocations: state.portfolioAllocations,
      portfolioAverageBuyPrices: state.portfolioAverageBuyPrices || {},
      investmentOrders: (state.investmentOrders || []).slice(0, 100),
      customCategories: state.customCategories || [],
      riskProfile: state.riskProfile,
      spareChangeAccumulated: state.spareChangeAccumulated,
      completedLessonIds: state.completedLessonIds,
      preAssessment: state.preAssessment ?? null,
      postAssessment: state.postAssessment ?? null,
      lastDividendClaimDates: state.lastDividendClaimDates,
      lastRolloverCycleKey: state.lastRolloverCycleKey ?? null,
      guestSessionDate: state.guestSessionDate,
      currency: state.currency || 'PHP',
      _savedAt: Date.now(),
    };

    const json = JSON.stringify(dataToSave);

    // 1. Save directly into SQLite local_app_state table (guaranteed APK upgrade durability)
    await saveLocalAppState(storageKey, json);

    // 1b. Persist RB-PFDSE Recommendation & Recurring Schedules to dedicated SQLite tables (Algorithms 1 & 2)
    const ownerKey = targetUserId && targetUserId !== 'guest' ? targetUserId : 'guest';
    const cycleMetrics = getCycleMetrics(state, state.currency || 'PHP');
    const effectiveBudgetForEngine =
      state.isBudgetSetupComplete || cycleMetrics.spent > 0 || cycleMetrics.effectiveBudget > 0
        ? cycleMetrics.effectiveBudget
        : 0;
    const budgetEval = evaluateBudget(effectiveBudgetForEngine, cycleMetrics.spent);
    const investAlloc = computeInvestmentAllocation(
      budgetEval.status,
      budgetEval.remainingBudget
    );
    saveLocalRecommendation({
      user_id: ownerKey,
      period: cycleMetrics.cycle,
      budget_amount: budgetEval.budget,
      total_expenses: budgetEval.totalExpenses,
      remaining_budget: budgetEval.remainingBudget,
      budget_utilization: budgetEval.budgetUtilization,
      status: budgetEval.status,
      recommended_investment: investAlloc.recommendedAllocation,
      recommendation_type: investAlloc.recommendationType,
      message: investAlloc.message,
    }).catch((recErr) => console.warn('[GamificationStore] Recommendation SQLite write warning:', recErr));

    const nowISO = new Date().toISOString();
    saveLocalRecurringSchedules(
      ownerKey,
      (state.recurringSchedules || []).map((s) => ({
        id: s.id,
        user_id: ownerKey,
        name: s.name,
        category: s.category,
        amount: s.amount,
        type: s.type,
        frequency: s.frequency,
        next_due_date: s.nextDueDate,
        is_active: s.isActive,
        notes: s.notes,
        created_at: s.createdAt,
        updated_at: nowISO,
      }))
    ).catch((schedErr) => console.warn('[GamificationStore] Recurring SQLite write warning:', schedErr));

    // 2. Save into AsyncStorage & SecureStore chunked mirror
    await storage.setItem(storageKey, json);

    if (targetUserId && targetUserId !== 'guest') {
      scheduleCloudSnapshot(targetUserId, dataToSave);
    }
  } catch (e) {
    console.warn('[GamificationStore] Failed to persist state:', e);
  }
}

export type GamificationDataState = {
  xp: number;
  level: number;
  pendingLevelUp: number | null;
  streakDays: number;
  lastActiveDate: string | null;
  lastClaimedRewardDate: string | null;
  lastClaimedDay?: number;
  dailyLoginCycleStartDate: string | null;
  dailyLoginClaimedDays: number[];
  achievements: Achievement[];
  budgetingScore: number;
  learningScore: number;
  savingScore: number;
  investingScore: number;
  customAvatar: string;
  isBudgetSetupComplete: boolean;
  budgetType: 'daily' | 'weekly' | 'monthly' | null;
  totalBudget: number;
  selectedCategories: string[];
  categoryLimits: Record<string, number>;
  loggedExpenses: Expense[];
  recurringSchedules: RecurringSchedule[];
  savingsGoals: SavingsGoal[];
  unspentSavingsVault: number;
  savingsRecords: SavingsRecord[];
  virtualBalance: number;
  portfolioAllocations: Record<string, number>;
  portfolioAverageBuyPrices?: Record<string, number>;
  investmentOrders: InvestmentOrder[];
  customCategories: string[];
  riskProfile: 'Conservative' | 'Moderate' | 'Aggressive' | null;
  spareChangeAccumulated: number;
  completedLessonIds: string[];
  preAssessment: StoredAssessmentResult | null;
  postAssessment: StoredAssessmentResult | null;
  lastDividendClaimDates: Record<string, string>;
  lastRolloverCycleKey?: string | null;
  guestSessionDate?: string;
  currency?: string;
};

export const DEFAULT_GAMIFICATION_DATA: GamificationDataState = {
  xp: 45,
  level: 1,
  streakDays: 1,
  lastActiveDate: null,
  lastClaimedRewardDate: null,
  lastClaimedDay: undefined,
  dailyLoginCycleStartDate: null,
  dailyLoginClaimedDays: [],
  achievements: [],
  budgetingScore: 0,
  learningScore: 0,
  savingScore: 0,
  investingScore: 0,
  customAvatar: 'Budget Beginner',
  isBudgetSetupComplete: false,
  budgetType: null,
  totalBudget: 0,
  selectedCategories: [],
  categoryLimits: {},
  loggedExpenses: [],
  recurringSchedules: [],
  savingsGoals: [],
  unspentSavingsVault: 0,
  savingsRecords: [],
  virtualBalance: 0,
  portfolioAllocations: {},
  portfolioAverageBuyPrices: {},
  investmentOrders: [],
  customCategories: [],
  riskProfile: null,
  spareChangeAccumulated: 0,
  completedLessonIds: [],
  preAssessment: null,
  postAssessment: null,
  lastDividendClaimDates: {},
  lastRolloverCycleKey: null,
  guestSessionDate: undefined,
  currency: 'PHP',
  pendingLevelUp: null,
};

export const useGamificationStore = create<GamificationState>()((set, get) => ({
  ...DEFAULT_GAMIFICATION_DATA,

  dismissLevelUp: () => set({ pendingLevelUp: null }),

  addXP: (amount) => {
    set((state) => {
      const xpUpdate = applyXpGain(state, amount);
      const next = {
        ...xpUpdate,
      };
      persistState({ ...state, ...next });
      return next;
    });
  },

  checkAndUpdateStreak: () => {
    const timeInfo = getTrustedTime();
    // Guard against time travel manipulation (clock set backwards)
    if (timeInfo.isTampered && timeInfo.tamperReason === 'clock_set_backwards') {
      console.warn('[GamificationStore] Backward clock tampering detected, streak update blocked');
      return;
    }

    const today = timeInfo.todayISO;
    updateHighWaterMark(timeInfo.trustedTimestamp).catch(() => {});

    set((state) => {
      // Guard against running before stored cache has hydrated
      if (!isHydrationComplete) {
        return state;
      }

      if (!state.lastActiveDate) {
        const next = { streakDays: state.streakDays || 1, lastActiveDate: today };
        persistState({ ...state, ...next });
        return next;
      }

      const cleanLastActive = state.lastActiveDate.slice(0, 10);
      if (cleanLastActive === today) {
        return state;
      }

      const diffDays = getDaysDifference(cleanLastActive, today);

      // Disallow streak advance if date is invalid or clock was altered backwards
      if (diffDays === null || diffDays < 0) {
        console.warn('[GamificationStore] Date is invalid or behind last active date, streak change rejected');
        return state;
      }

      if (diffDays === 1) {
        // Consecutive calendar day: advance streak by 1 (independent of Daily Login)
        const nextStreak = (state.streakDays || 1) + 1;
        const updatedAchievements = [...state.achievements];
        if (nextStreak >= 7 && !updatedAchievements.some((a) => a.id === 'streak_7')) {
          const ach = ALL_ACHIEVEMENTS.find((a) => a.id === 'streak_7');
          if (ach) {
            updatedAchievements.push({ ...ach, unlockedAt: new Date().toISOString() });
          }
        }
        const next = {
          streakDays: nextStreak,
          lastActiveDate: today,
          savingScore: Math.min(100, state.savingScore + 2),
          achievements: updatedAchievements,
        };
        persistState({ ...state, ...next });
        return next;
      } else if (diffDays > 1) {
        // Missed one or more days: streak resets to 1 without resetting Daily Login progress
        const next = {
          streakDays: 1,
          lastActiveDate: today,
        };
        persistState({ ...state, ...next });
        return next;
      }
      return state;
    });
  },

  claimDailyReward: () => {
    let result: { success: boolean; xp: number; cash: number; day?: number; error?: string } = {
      success: false,
      xp: 0,
      cash: 0,
      day: 1,
    };

    const timeInfo = getTrustedTime();
    if (timeInfo.isTampered) {
      console.warn(`[GamificationStore] Clock tampering detected (${timeInfo.tamperReason}), daily reward claim blocked`);
      return { success: false, xp: 0, cash: 0, day: 1, error: 'clock_tampered' };
    }

    const today = timeInfo.todayISO;
    updateHighWaterMark(timeInfo.trustedTimestamp).catch((err) => {
      console.warn('[GamificationStore] High-water mark update warning:', err);
    });

    set((state) => {
      const loginStatus = getDailyLoginStatus(state, today);

      if (loginStatus.isBackwardDate) {
        console.warn('[GamificationStore] Attempted claim on past or invalid date, claim rejected');
        return state;
      }

      if (loginStatus.isClaimedToday) {
        return state;
      }

      const dayInCycle = loginStatus.currentDayInCycle;
      const tier = DAILY_LOGIN_REWARDS[dayInCycle - 1];
      const xpReward = tier ? tier.xp : dayInCycle * 10;
      const cashReward = 0;

      result = { success: true, xp: xpReward, cash: cashReward, day: dayInCycle };

      const xpUpdate = applyXpGain(state, xpReward);
      const nextClaimedDays = Array.from(new Set([...loginStatus.claimedDays, dayInCycle])).sort(
        (a, b) => a - b
      );

      // Daily login does not modify streakDays or add cash to real/sim balances
      const next = {
        dailyLoginCycleStartDate: loginStatus.cycleStartDate,
        dailyLoginClaimedDays: nextClaimedDays,
        lastClaimedDay: dayInCycle,
        lastClaimedRewardDate: today,
        ...xpUpdate,
        learningScore: Math.min(100, state.learningScore + dayInCycle * 2),
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            // Always log check-in entry for calendar streak heatmap & analytics (Days 1..7)
            await syncQueue.enqueue({
              table: 'daily_checkin_logs',
              action: 'upsert',
              payload: {
                user_id: session.user.id,
                checkin_date: toISODate(today),
                streak_count: state.streakDays || 1,
                day_in_cycle: dayInCycle,
                xp_reward: xpReward,
                cash_reward: cashReward,
                claimed_at: new Date().toISOString(),
              },
              options: { onConflict: 'user_id,checkin_date' },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] Daily reward sync enqueue error:', err);
        }
      })();

      return next;
    });
    return result;
  },

  debugSimulateNextDay: (days = 1) => {
    if (!__DEV__) return;
    const shiftAmount = Math.max(1, Math.floor(days));
    set((state) => {
      const todayISO = getLocalDateString();
      const baseActive = state.lastActiveDate?.slice(0, 10) || todayISO;
      const next = {
        lastActiveDate: shiftISODate(baseActive, -shiftAmount),
        lastClaimedRewardDate: state.lastClaimedRewardDate
          ? shiftISODate(state.lastClaimedRewardDate, -shiftAmount)
          : null,
        dailyLoginCycleStartDate: state.dailyLoginCycleStartDate
          ? shiftISODate(state.dailyLoginCycleStartDate, -shiftAmount)
          : null,
      };
      persistState({ ...state, ...next });
      return next;
    });
    get().checkAndUpdateStreak();
  },

  convertAllMonetaryValues: (fromCurrency: string, toCurrency: string) => {
    if (fromCurrency === toCurrency) return;
    const rateStore = useExchangeRateStore.getState();
    const convertFn = (val: number) => {
      if (!val || typeof val !== 'number' || isNaN(val)) return 0;
      return rateStore.convertExact(val, fromCurrency, toCurrency);
    };

    set((state) => {
      const nextTotalBudget = convertFn(state.totalBudget);
      const nextCategoryLimits: Record<string, number> = {};
      Object.entries(state.categoryLimits || {}).forEach(([cat, lim]) => {
        nextCategoryLimits[cat] = convertFn(lim);
      });

      const nextExpenses = (state.loggedExpenses || []).map((e) => ({
        ...e,
        amount: convertFn(e.amount),
      }));

      const nextGoals = (state.savingsGoals || []).map((g) => ({
        ...g,
        targetAmount: convertFn(g.targetAmount),
        currentSavings: convertFn(g.currentSavings),
      }));

      const nextRecords = (state.savingsRecords || []).map((r) => ({
        ...r,
        amount: convertFn(r.amount),
      }));

      const nextRecurringSchedules = (state.recurringSchedules || []).map((s) => ({
        ...s,
        amount: convertFn(s.amount),
      }));

      const nextAverageBuyPrices: Record<string, number> = {};
      Object.entries(state.portfolioAverageBuyPrices || {}).forEach(([ticker, avgPrice]) => {
        nextAverageBuyPrices[ticker] = convertFn(avgPrice);
      });

      const nextOrders = (state.investmentOrders || []).map((o) => ({
        ...o,
        price: convertFn(o.price),
        totalAmount: convertFn(o.totalAmount),
        realizedPnl: o.realizedPnl !== undefined ? convertFn(o.realizedPnl) : undefined,
      }));

      const nextUnspent = convertFn(state.unspentSavingsVault);
      const nextBalance = convertFn(state.virtualBalance);
      const nextSpare = convertFn(state.spareChangeAccumulated);

      const next = {
        totalBudget: nextTotalBudget,
        categoryLimits: nextCategoryLimits,
        loggedExpenses: nextExpenses,
        recurringSchedules: nextRecurringSchedules,
        savingsGoals: nextGoals,
        savingsRecords: nextRecords,
        unspentSavingsVault: nextUnspent,
        virtualBalance: nextBalance,
        portfolioAverageBuyPrices: nextAverageBuyPrices,
        investmentOrders: nextOrders,
        spareChangeAccumulated: nextSpare,
        currency: toCurrency,
      };
      persistState({ ...state, ...next });
      return next;
    });
  },

  unlockAchievement: (achievementId) => {
    set((state) => {
      if (state.achievements.some((a) => a.id === achievementId)) {
        return state;
      }
      const achievement = ALL_ACHIEVEMENTS.find((a) => a.id === achievementId);
      if (!achievement) return state;

      const next = {
        achievements: [
          ...state.achievements,
          { ...achievement, unlockedAt: new Date().toISOString() },
        ],
      };
      persistState({ ...state, ...next });
      return next;
    });
  },

  setupBudget: (type, amount, categories, limits) => {
    set((state) => {
      let updatedAchievements = [...state.achievements];
      if (!updatedAchievements.some((a) => a.id === 'first_budget')) {
        const ach = ALL_ACHIEVEMENTS.find((a) => a.id === 'first_budget');
        if (ach) updatedAchievements.push({ ...ach, unlockedAt: new Date().toISOString() });
      }

      const xpUpdate = applyXpGain(state, 30);
      const next = {
        isBudgetSetupComplete: true,
        budgetType: type,
        totalBudget: amount,
        selectedCategories: categories,
        categoryLimits: limits,
        budgetingScore: 80,
        achievements: updatedAchievements,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });

      // Enqueue sync for budgets with retry queue (atomic upsert per category & month)
      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            const currentMonth = getLocalDateString().slice(0, 7); // 'YYYY-MM' (local timezone)
            const rowsToUpsert = [
              {
                user_id: session.user.id,
                owner_id: session.user.id,
                category: '__total__',
                category_id: '__total__',
                allocated_amount: amount,
                limit_amount: amount,
                month: currentMonth,
                period: currentMonth,
                updated_at: new Date().toISOString(),
              },
              ...Object.entries(limits).map(([cat, limit]) => ({
                user_id: session.user.id,
                owner_id: session.user.id,
                category: cat,
                category_id: cat,
                allocated_amount: limit,
                limit_amount: limit,
                month: currentMonth,
                period: currentMonth,
                updated_at: new Date().toISOString(),
              })),
            ];
            await syncQueue.enqueue({
              table: 'budgets',
              action: 'upsert',
              payload: rowsToUpsert,
              options: { onConflict: 'user_id,category,month' },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] setupBudget sync enqueue error:', err);
        }
      })();

      return next;
    });
  },

  setBudgetType: (type, amount) => {
    set((state) => {
      const effectiveTotal = amount !== undefined ? amount : state.totalBudget;
      const next = {
        budgetType: type,
        totalBudget: effectiveTotal,
      };
      persistState({ ...state, ...next });

      if (amount !== undefined) {
        (async () => {
          try {
            const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
            if (session?.user?.id && session.user.id !== 'guest') {
              const currentMonth = getLocalDateString().slice(0, 7);
              await syncQueue.enqueue({
                table: 'budgets',
                action: 'upsert',
                payload: {
                  user_id: session.user.id,
                  owner_id: session.user.id,
                  category: '__total__',
                  category_id: '__total__',
                  allocated_amount: amount,
                  limit_amount: amount,
                  month: currentMonth,
                  period: currentMonth,
                  updated_at: new Date().toISOString(),
                },
                options: { onConflict: 'user_id,category,month' },
              });
            }
          } catch (err) {
            console.warn('[GamificationStore] Supabase setBudgetType error:', err);
          }
        })();
      }

      return next;
    });
  },

  setCategoryLimit: (category, limit) => {
    const cleanCat = (category || '').trim();
    if (!cleanCat) return;

    set((state) => {
      const nextLimits: Record<string, number> = { ...(state.categoryLimits || {}) };
      if (limit === null || !Number.isFinite(limit) || limit <= 0) {
        delete nextLimits[cleanCat];
      } else {
        nextLimits[cleanCat] = Math.round(limit * 100) / 100;
      }

      const next = { categoryLimits: nextLimits };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            const currentMonth = getLocalDateString().slice(0, 7);
            if (nextLimits[cleanCat] !== undefined) {
              await syncQueue.enqueue({
                table: 'budgets',
                action: 'upsert',
                payload: {
                  user_id: session.user.id,
                  owner_id: session.user.id,
                  category: cleanCat,
                  category_id: cleanCat,
                  allocated_amount: nextLimits[cleanCat],
                  limit_amount: nextLimits[cleanCat],
                  month: currentMonth,
                  period: currentMonth,
                  updated_at: new Date().toISOString(),
                },
                options: { onConflict: 'user_id,category,month' },
              });
            }
          }
        } catch (err) {
          console.warn('[GamificationStore] setCategoryLimit sync error:', err);
        }
      })();

      return next;
    });
  },

  addExpense: (name, category, amount, date, notes, time) => {
    if (!amount || !Number.isFinite(amount) || amount <= 0) {
      console.warn('[GamificationStore] addExpense ignored invalid or non-positive amount:', amount);
      return;
    }

    set((state) => {
      const expenseId = generateUUID();
      const effectiveDate = date || getLocalDateString();
      const effectiveTime = time || format12HourTime();
      const newExpense: Expense = {
        id: expenseId,
        name,
        category,
        amount,
        date: effectiveDate,
        time: effectiveTime,
        notes,
        type: 'expense',
      };
      const updatedExpenses = [newExpense, ...state.loggedExpenses];
      const prevCycleMetrics = getCycleMetrics(state, state.currency || 'PHP');
      const nextCycleMetrics = getCycleMetrics(
        { ...state, loggedExpenses: updatedExpenses },
        state.currency || 'PHP'
      );
      const nextBudgetingScore = computeBudgetingScore(
        nextCycleMetrics.effectiveBudget,
        nextCycleMetrics.spent
      );

      if (
        nextCycleMetrics.effectiveBudget > 0 &&
        nextCycleMetrics.spent > nextCycleMetrics.effectiveBudget &&
        prevCycleMetrics.spent <= prevCycleMetrics.effectiveBudget
      ) {
        try {
          const { sendPhoneNotificationAsync, NOTIFICATION_CHANNELS } = require('@/utils/notifications');
          const { usePreferencesStore } = require('@/store/preferencesStore');
          const curr = usePreferencesStore.getState().currency || 'PHP';
          const sym = curr === 'PHP' ? '₱' : curr === 'EUR' ? '€' : curr === 'GBP' ? '£' : '$';
          sendPhoneNotificationAsync({
            title: '⚠️ Smart Budget Alert: Spending Limit Exceeded',
            body: `Cycle expenses reached ${sym}${nextCycleMetrics.spent.toFixed(2)}, exceeding your ${sym}${nextCycleMetrics.effectiveBudget.toFixed(2)} ${nextCycleMetrics.cycle} budget limit.`,
            channelId: NOTIFICATION_CHANNELS.BUDGET_GUARD,
          }).catch((notifErr: unknown) => {
            console.warn('[GamificationStore] Budget alert notification failed:', notifErr);
          });
        } catch (err) {
          console.warn('[GamificationStore] Budget alert dispatch failed:', err);
        }
      }

      let updatedAchievements = [...state.achievements];
      if (nextBudgetingScore >= 90 && !updatedAchievements.some((a) => a.id === 'budget_master')) {
        const ach = ALL_ACHIEVEMENTS.find((a) => a.id === 'budget_master');
        if (ach) {
          updatedAchievements.push({ ...ach, unlockedAt: new Date().toISOString() });
          try {
            const { sendPhoneNotificationAsync } = require('@/utils/notifications');
            sendPhoneNotificationAsync({
              title: '🏆 Achievement Unlocked!',
              body: `You unlocked "${ach.title}"! High financial discipline score maintained.`,
            }).catch(() => {});
          } catch (_) {}
        }
      }

      const isSavingsEntry = isSavingsExpenseCategory(category);
      let nextSavingsRecords = state.savingsRecords || [];
      let nextUnspentSavingsVault = state.unspentSavingsVault || 0;
      let nextSavingScore = state.savingScore;

      if (isSavingsEntry) {
        const savingsRecord: SavingsRecord = {
          id: expenseId,
          amount,
          date: formatShortDate(parseExpenseDate(effectiveDate)),
          time: effectiveTime,
          note: buildSavingsRecordNote(name, notes),
          cycle: state.budgetType || 'monthly',
          createdAtISO: new Date().toISOString(),
        };
        nextSavingsRecords = [savingsRecord, ...nextSavingsRecords];
        nextUnspentSavingsVault += amount;
        nextSavingScore = Math.min(100, state.savingScore + 5);
      }

      const fractionalPart = Number((amount - Math.floor(amount)).toFixed(2));
      const roundUp = isSavingsEntry || fractionalPart <= 0 ? 0 : Number((1 - fractionalPart).toFixed(2));
      const nextSpareChange = Number((state.spareChangeAccumulated + roundUp).toFixed(2));
      const xpUpdate = applyXpGain(state, 10);

      const next = {
        loggedExpenses: updatedExpenses,
        budgetingScore: nextBudgetingScore,
        achievements: updatedAchievements,
        spareChangeAccumulated: nextSpareChange,
        savingsRecords: nextSavingsRecords,
        unspentSavingsVault: nextUnspentSavingsVault,
        savingScore: nextSavingScore,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });

      // Enqueue sync for transaction upsert (idempotent across retries)
      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'transactions',
              action: 'upsert',
              payload: {
                transaction_id: expenseId,
                user_id: session.user.id,
                owner_id: session.user.id,
                type: 'expense',
                category: category,
                category_id: category || 'Other',
                amount,
                description: notes ? `${name} - ${notes}` : name,
                transaction_date: toISODate(date),
                date: toISODate(date),
              },
              options: { onConflict: 'transaction_id' },
            });
            if (isSavingsEntry) {
              await syncQueue.enqueue({
                table: 'savings_vault_history',
                action: 'upsert',
                payload: {
                  id: expenseId,
                  user_id: session.user.id,
                  amount,
                  cycle: state.budgetType || 'monthly',
                  note: buildSavingsRecordNote(name, notes),
                  source: 'logged_expense',
                  transaction_id: expenseId,
                  rolled_over_at: new Date().toISOString(),
                },
                options: { onConflict: 'id' },
              });
            }
          }
        } catch (err) {
          console.warn('[GamificationStore] insert expense sync enqueue error:', err);
        }
      })();

      return next;
    });
  },

  editExpense: (id, updated) => {
    if (updated.amount !== undefined && (!Number.isFinite(updated.amount) || updated.amount <= 0)) {
      console.warn('[GamificationStore] editExpense ignored invalid or non-positive amount:', updated.amount);
      return;
    }

    set((state) => {
      const prevExpense = state.loggedExpenses.find((exp) => exp.id === id);
      let mergedExpense: Expense | undefined;
      const updatedExpenses = state.loggedExpenses.map((exp) => {
        if (exp.id === id) {
          mergedExpense = { ...exp, ...updated };
          return mergedExpense;
        }
        return exp;
      });

      let nextSavingsRecords = state.savingsRecords || [];
      let nextUnspentSavingsVault = state.unspentSavingsVault || 0;

      if (prevExpense && prevExpense.type !== 'income') {
        const nextExpense = { ...prevExpense, ...updated };
        const wasSavings = isSavingsExpenseCategory(prevExpense.category);
        const isNowSavings = isSavingsExpenseCategory(nextExpense.category);
        const existingRecord = nextSavingsRecords.find((r) => r.id === id);

        if (wasSavings && isNowSavings) {
          if (existingRecord) {
            const delta = nextExpense.amount - existingRecord.amount;
            nextUnspentSavingsVault = Math.max(0, nextUnspentSavingsVault + delta);
            nextSavingsRecords = nextSavingsRecords.map((r) =>
              r.id === id
                ? {
                    ...r,
                    amount: nextExpense.amount,
                    date: updated.date ? formatShortDate(parseExpenseDate(updated.date)) : r.date,
                    note: buildSavingsRecordNote(nextExpense.name, nextExpense.notes),
                  }
                : r
            );
          }
        } else if (wasSavings && !isNowSavings) {
          if (existingRecord) {
            nextSavingsRecords = nextSavingsRecords.filter((r) => r.id !== id);
            nextUnspentSavingsVault = Math.max(0, nextUnspentSavingsVault - existingRecord.amount);
          }
        } else if (!wasSavings && isNowSavings) {
          const newRecord: SavingsRecord = {
            id,
            amount: nextExpense.amount,
            date: formatShortDate(parseExpenseDate(nextExpense.date)),
            time: nextExpense.time || format12HourTime(),
            note: buildSavingsRecordNote(nextExpense.name, nextExpense.notes),
            cycle: state.budgetType || 'monthly',
            createdAtISO: new Date().toISOString(),
          };
          nextSavingsRecords = [newRecord, ...nextSavingsRecords];
          nextUnspentSavingsVault += nextExpense.amount;
        }
      }

      const nextCycleMetrics = getCycleMetrics(
        { ...state, loggedExpenses: updatedExpenses },
        state.currency || 'PHP'
      );
      const nextBudgetingScore = computeBudgetingScore(
        nextCycleMetrics.effectiveBudget,
        nextCycleMetrics.spent
      );

      const next = {
        loggedExpenses: updatedExpenses,
        budgetingScore: nextBudgetingScore,
        savingsRecords: nextSavingsRecords,
        unspentSavingsVault: nextUnspentSavingsVault,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            const updatePayload: Record<string, unknown> = {};
            if (updated.category) updatePayload.category = updated.category;
            if (updated.amount !== undefined) updatePayload.amount = updated.amount;
            if (updated.name !== undefined || updated.notes !== undefined) {
              const finalName = mergedExpense?.name ?? updated.name ?? '';
              const finalNotes = mergedExpense?.notes;
              updatePayload.description = finalNotes
                ? finalName
                  ? `${finalName} - ${finalNotes}`
                  : finalNotes
                : finalName;
            }
            if (updated.date) updatePayload.transaction_date = toISODate(updated.date);
            if (updated.type) updatePayload.type = updated.type;

            await syncQueue.enqueue({
              table: 'transactions',
              action: 'update',
              payload: updatePayload,
              match: { transaction_id: id, user_id: session.user.id },
            });

            if (prevExpense && prevExpense.type !== 'income') {
              const nextExpense = { ...prevExpense, ...updated };
              const wasSavings = isSavingsExpenseCategory(prevExpense.category);
              const isNowSavings = isSavingsExpenseCategory(nextExpense.category);

              if (wasSavings && isNowSavings) {
                await syncQueue.enqueue({
                  table: 'savings_vault_history',
                  action: 'update',
                  payload: {
                    amount: nextExpense.amount,
                    note: buildSavingsRecordNote(nextExpense.name, nextExpense.notes),
                  },
                  match: { id, user_id: session.user.id },
                });
              } else if (wasSavings && !isNowSavings) {
                await syncQueue.enqueue({
                  table: 'savings_vault_history',
                  action: 'delete',
                  match: { id, user_id: session.user.id },
                });
              } else if (!wasSavings && isNowSavings) {
                await syncQueue.enqueue({
                  table: 'savings_vault_history',
                  action: 'upsert',
                  payload: {
                    id,
                    user_id: session.user.id,
                    amount: nextExpense.amount,
                    cycle: state.budgetType || 'monthly',
                    note: buildSavingsRecordNote(nextExpense.name, nextExpense.notes),
                    source: 'logged_expense',
                    transaction_id: id,
                    rolled_over_at: new Date().toISOString(),
                  },
                  options: { onConflict: 'id' },
                });
              }
            }
          }
        } catch (err) {
          console.warn('[GamificationStore] edit expense sync enqueue error:', err);
        }
      })();

      return next;
    });
  },

  deleteExpense: (id) => {
    set((state) => {
      const deletedExpense = state.loggedExpenses.find((e) => e.id === id);
      const updatedExpenses = state.loggedExpenses.filter((e) => e.id !== id);
      const nextCycleMetrics = getCycleMetrics(
        { ...state, loggedExpenses: updatedExpenses },
        state.currency || 'PHP'
      );
      const nextBudgetingScore = computeBudgetingScore(
        nextCycleMetrics.effectiveBudget,
        nextCycleMetrics.spent
      );

      let nextSavingsRecords = state.savingsRecords || [];
      let nextUnspentSavingsVault = state.unspentSavingsVault || 0;
      let nextSavingsGoals = state.savingsGoals || [];
      let deletedLinkedRecordId: string | null = null;
      let updatedGoalForSync: SavingsGoal | null = null;

      if (deletedExpense && deletedExpense.type !== 'income' && isSavingsExpenseCategory(deletedExpense.category)) {
        const linkedRecord = nextSavingsRecords.find(
          (r) => r.id === id || r.transactionId === id
        );
        if (linkedRecord) {
          deletedLinkedRecordId = linkedRecord.id;
          nextSavingsRecords = nextSavingsRecords.filter(
            (r) => r.id !== linkedRecord.id
          );
          nextUnspentSavingsVault = Math.max(0, nextUnspentSavingsVault - linkedRecord.amount);
        } else if (deletedExpense.name?.startsWith('Savings: ')) {
          // Reconcile deleting an expense created by contributeToSavingsGoal
          const goalName = deletedExpense.name.slice('Savings: '.length).trim();
          nextSavingsGoals = nextSavingsGoals.map((g) =>
            g.name === goalName
              ? { ...g, currentSavings: Math.max(0, g.currentSavings - deletedExpense.amount) }
              : g
          );
          updatedGoalForSync = nextSavingsGoals.find((g) => g.name === goalName) ?? null;
        }
      }

      const next = {
        loggedExpenses: updatedExpenses,
        budgetingScore: nextBudgetingScore,
        savingsRecords: nextSavingsRecords,
        unspentSavingsVault: nextUnspentSavingsVault,
        savingsGoals: nextSavingsGoals,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'transactions',
              action: 'delete',
              match: { transaction_id: id, user_id: session.user.id },
            });
            if (deletedExpense && deletedExpense.type !== 'income' && isSavingsExpenseCategory(deletedExpense.category)) {
              if (deletedLinkedRecordId) {
                await syncQueue.enqueue({
                  table: 'savings_vault_history',
                  action: 'delete',
                  match: { id: deletedLinkedRecordId, user_id: session.user.id },
                });
              }
              if (updatedGoalForSync) {
                await syncQueue.enqueue({
                  table: 'saving_challenges',
                  action: 'update',
                  payload: {
                    current_amount: updatedGoalForSync.currentSavings,
                    is_completed: updatedGoalForSync.currentSavings >= updatedGoalForSync.targetAmount,
                    updated_at: new Date().toISOString(),
                  },
                  match: { challenge_id: updatedGoalForSync.id, user_id: session.user.id },
                });
              }
            }
          }
        } catch (err) {
          console.warn('[GamificationStore] delete expense sync enqueue error:', err);
        }
      })();

      return next;
    });
  },

  restoreExpense: (expense) => {
    if (!expense || !expense.id || !Number.isFinite(expense.amount) || expense.amount <= 0) {
      return;
    }

    set((state) => {
      if (state.loggedExpenses.some((e) => e.id === expense.id)) {
        return {};
      }

      const updatedExpenses = [expense, ...state.loggedExpenses];
      const nextCycleMetrics = getCycleMetrics(
        { ...state, loggedExpenses: updatedExpenses },
        state.currency || 'PHP'
      );
      const nextBudgetingScore = computeBudgetingScore(
        nextCycleMetrics.effectiveBudget,
        nextCycleMetrics.spent
      );

      let nextSavingsRecords = state.savingsRecords || [];
      let nextUnspentSavingsVault = state.unspentSavingsVault || 0;
      let nextSavingsGoals = state.savingsGoals || [];

      if (expense.type !== 'income' && isSavingsExpenseCategory(expense.category)) {
        if (expense.name?.startsWith('Savings: ')) {
          const goalName = expense.name.slice('Savings: '.length).trim();
          nextSavingsGoals = nextSavingsGoals.map((g) =>
            g.name === goalName
              ? { ...g, currentSavings: g.currentSavings + expense.amount }
              : g
          );
        } else {
          const restoredRecord: SavingsRecord = {
            id: expense.id,
            amount: expense.amount,
            date: formatShortDate(parseExpenseDate(expense.date)),
            time: expense.time || format12HourTime(),
            note: buildSavingsRecordNote(expense.name, expense.notes),
            cycle: (state.budgetType as 'daily' | 'weekly' | 'monthly') || 'monthly',
            source: 'logged_expense',
            transactionId: expense.id,
            createdAtISO: new Date().toISOString(),
          };
          nextSavingsRecords = [restoredRecord, ...nextSavingsRecords];
          nextUnspentSavingsVault = nextUnspentSavingsVault + expense.amount;
        }
      }

      const next = {
        loggedExpenses: updatedExpenses,
        budgetingScore: nextBudgetingScore,
        savingsRecords: nextSavingsRecords,
        unspentSavingsVault: nextUnspentSavingsVault,
        savingsGoals: nextSavingsGoals,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'transactions',
              action: 'upsert',
              payload: {
                transaction_id: expense.id,
                user_id: session.user.id,
                owner_id: session.user.id,
                type: expense.type === 'income' ? 'income' : 'expense',
                category: expense.category,
                category_id: expense.category || 'Other',
                amount: expense.amount,
                description: expense.notes ? `${expense.name} - ${expense.notes}` : expense.name,
                transaction_date: toISODate(expense.date),
                date: toISODate(expense.date),
              },
              options: { onConflict: 'transaction_id' },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] restore expense sync enqueue error:', err);
        }
      })();

      return next;
    });
  },

  addIncome: (name, category, amount, date, notes, time) => {
    if (!amount || !Number.isFinite(amount) || amount <= 0) {
      console.warn('[GamificationStore] addIncome ignored invalid or non-positive amount:', amount);
      return;
    }

    set((state) => {
      const incomeId = generateUUID();
      const resolvedCategory = category || 'Pocket Money';
      const newIncome: Expense = {
        id: incomeId,
        name,
        category: resolvedCategory,
        amount,
        date: date || getLocalDateString(),
        time: time || format12HourTime(),
        notes,
        type: 'income',
      };
      const updatedExpenses = [newIncome, ...state.loggedExpenses];
      const nextCycleMetrics = getCycleMetrics(
        { ...state, loggedExpenses: updatedExpenses },
        state.currency || 'PHP'
      );
      const nextBudgetingScore = computeBudgetingScore(
        nextCycleMetrics.effectiveBudget,
        nextCycleMetrics.spent
      );
      const xpUpdate = applyXpGain(state, 10);
      const next = {
        loggedExpenses: updatedExpenses,
        budgetingScore: nextBudgetingScore,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'transactions',
              action: 'upsert',
              payload: {
                transaction_id: incomeId,
                user_id: session.user.id,
                owner_id: session.user.id,
                type: 'income',
                category: resolvedCategory,
                category_id: resolvedCategory,
                amount,
                description: notes ? `${name} - ${notes}` : name,
                transaction_date: toISODate(date),
                date: toISODate(date),
              },
              options: { onConflict: 'transaction_id' },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] addIncome sync enqueue error:', err);
        }
      })();

      return next;
    });
  },

  addCustomCategory: (rawName) => {
    const cleaned = rawName.trim().replace(/\s+/g, ' ');
    if (cleaned.length < 2 || cleaned.length > 24) return false;
    const builtInLower = new Set([
      'food',
      'transportation',
      'miscellaneous',
      'entertainment',
      'savings',
      'emergency',
      'custom',
    ]);
    const lower = cleaned.toLowerCase();
    if (builtInLower.has(lower)) return false;

    let added = false;
    set((state) => {
      const existingCustom = state.customCategories || [];
      if (existingCustom.some((c) => c.toLowerCase() === lower)) {
        return state;
      }
      added = true;
      const nextCustom = [...existingCustom, cleaned];
      const nextSelected = state.selectedCategories.some((c) => c.toLowerCase() === lower)
        ? state.selectedCategories
        : [...state.selectedCategories, cleaned];
      const next = {
        customCategories: nextCustom,
        selectedCategories: nextSelected,
      };
      persistState({ ...state, ...next });
      return next;
    });
    return added;
  },

  removeCustomCategory: (name) => {
    const lower = name.trim().toLowerCase();
    set((state) => {
      const nextCustom = (state.customCategories || []).filter(
        (c) => c.toLowerCase() !== lower
      );
      const nextSelected = (state.selectedCategories || []).filter(
        (c) => c.toLowerCase() !== lower
      );
      const nextLimits = { ...(state.categoryLimits || {}) };
      Object.keys(nextLimits).forEach((k) => {
        if (k.toLowerCase() === lower) delete nextLimits[k];
      });
      const next = {
        customCategories: nextCustom,
        selectedCategories: nextSelected,
        categoryLimits: nextLimits,
      };
      persistState({ ...state, ...next });
      return next;
    });
  },

  resetBudget: () => {
    set((state) => {
      const next = {
        isBudgetSetupComplete: false,
        budgetType: null,
        totalBudget: 0,
        selectedCategories: [],
        categoryLimits: {},
        loggedExpenses: [],
        savingsGoals: [],
        virtualBalance: 0,
        portfolioAllocations: {},
        budgetingScore: 0,
        savingScore: 0,
        investingScore: 0,
        spareChangeAccumulated: 0,
        completedLessonIds: [],
        lastDividendClaimDates: {},
      };
      persistState({ ...state, ...next });
      return next;
    });
  },

  addRecurringSchedule: (scheduleInput) => {
    const newSchedule: RecurringSchedule = {
      id: generateUUID(),
      name: scheduleInput.name.trim(),
      category: scheduleInput.category,
      amount: scheduleInput.amount,
      type: scheduleInput.type,
      frequency: scheduleInput.frequency,
      nextDueDate: scheduleInput.nextDueDate.slice(0, 10),
      isActive: true,
      notes: scheduleInput.notes,
      createdAt: new Date().toISOString(),
    };

    set((state) => {
      const updated = [...(state.recurringSchedules || []), newSchedule];
      const next = { recurringSchedules: updated };
      persistState({ ...state, ...next });
      return next;
    });

    // Immediately materialize if scheduled for today or earlier
    get().processDueRecurringTransactions();
    return newSchedule;
  },

  upsertPrimaryRecurringAllowance: (cycle, amount, isActive) => {
    const today = getLocalDateString();
    const nextDue = advanceRecurringDate(today, cycle);
    const label =
      cycle === 'daily'
        ? 'Daily Baon Allowance'
        : cycle === 'weekly'
        ? 'Weekly Allowance'
        : 'Monthly Allowance';

    set((state) => {
      const existing = state.recurringSchedules || [];
      const primaryIdx = existing.findIndex(
        (s) => s.type === 'income' && (s.category || '').trim().toLowerCase() === 'allowance'
      );

      if (!isActive || !Number.isFinite(amount) || amount <= 0) {
        if (primaryIdx === -1) return state;
        const updated = existing.map((s, idx) => (idx === primaryIdx ? { ...s, isActive: false } : s));
        const next = { recurringSchedules: updated };
        persistState({ ...state, ...next });
        return next;
      }

      let updated: RecurringSchedule[];
      if (primaryIdx >= 0) {
        updated = existing.map((s, idx) =>
          idx === primaryIdx
            ? {
                ...s,
                name: label,
                category: 'Allowance',
                amount,
                frequency: cycle,
                nextDueDate: nextDue,
                isActive: true,
              }
            : s
        );
      } else {
        updated = [
          {
            id: generateUUID(),
            name: label,
            category: 'Allowance',
            amount,
            type: 'income',
            frequency: cycle,
            nextDueDate: nextDue,
            isActive: true,
            notes: `Auto-repeating ${cycle} allowance`,
            createdAt: new Date().toISOString(),
          },
          ...existing,
        ];
      }

      const next = { recurringSchedules: updated };
      persistState({ ...state, ...next });
      return next;
    });
  },

  toggleRecurringSchedule: (id) => {
    set((state) => {
      const updated = (state.recurringSchedules || []).map((item) =>
        item.id === id ? { ...item, isActive: !item.isActive } : item
      );
      const next = { recurringSchedules: updated };
      persistState({ ...state, ...next });
      return next;
    });
  },

  deleteRecurringSchedule: (id) => {
    set((state) => {
      const updated = (state.recurringSchedules || []).filter((item) => item.id !== id);
      const next = { recurringSchedules: updated };
      persistState({ ...state, ...next });
      return next;
    });
  },

  processDueRecurringTransactions: (referenceDateISO) => {
    const today = (referenceDateISO || getLocalDateString()).slice(0, 10);
    const generated: Expense[] = [];
    const MAX_CATCHUP_ITERATIONS = 24;

    set((state) => {
      const schedules = state.recurringSchedules || [];
      if (schedules.length === 0) return state;

      let didMutate = false;
      const updatedSchedules = schedules.map((sched) => {
        if (!sched.isActive || sched.amount <= 0) return sched;

        let due = (sched.nextDueDate || today).slice(0, 10);
        let guard = 0;
        while (due <= today && guard < MAX_CATCHUP_ITERATIONS) {
          didMutate = true;
          guard += 1;
          generated.push({
            id: generateUUID(),
            name: sched.name,
            category: sched.category,
            amount: sched.amount,
            date: due,
            time: format12HourTime(),
            notes: sched.notes || `Auto-logged recurring ${sched.type}`,
            type: sched.type,
          });
          due = advanceRecurringDate(due, sched.frequency);
        }

        return due !== sched.nextDueDate ? { ...sched, nextDueDate: due } : sched;
      });

      if (!didMutate || generated.length === 0) {
        return state;
      }

      const xpUpdate = applyXpGain(state, generated.length * 5);
      const next = {
        loggedExpenses: [...generated, ...state.loggedExpenses],
        recurringSchedules: updatedSchedules,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const {
            data: { session },
          } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            for (const tx of generated) {
              await syncQueue.enqueue({
                table: 'transactions',
                action: 'upsert',
                payload: {
                  transaction_id: tx.id,
                  user_id: session.user.id,
                  owner_id: session.user.id,
                  type: tx.type || 'expense',
                  category: tx.category,
                  amount: tx.amount,
                  description: tx.notes ? `${tx.name} — ${tx.notes}` : tx.name,
                  transaction_date: tx.date,
                },
                options: { onConflict: 'transaction_id' },
              });
            }
          }
        } catch (err) {
          console.warn('[GamificationStore] Recurring sync enqueue warning:', err);
        }
      })();

      return next;
    });

    return generated.length;
  },

  resetAllData: (defaultVirtualBalance = 10000) => {
    const uid = currentActiveUserId;
    const storageKey = getUserStorageKey(uid);

    set((state) => {
      const next = {
        ...DEFAULT_GAMIFICATION_DATA,
        virtualBalance: defaultVirtualBalance,
      };
      persistState({ ...state, ...next }, uid, true);
      return next;
    });

    if (uid && uid !== 'guest') {
      clearLocalUserData(uid).catch((err) =>
        console.warn('[GamificationStore] Local user SQLite reset warning:', err)
      );
      Promise.allSettled([
        supabase.from('transactions').delete().eq('user_id', uid),
        supabase.from('budgets').delete().eq('user_id', uid),
        supabase.from('saving_challenges').delete().eq('user_id', uid),
        supabase.from('user_investments').delete().eq('user_id', uid),
        supabase.from('user_lessons').delete().eq('user_id', uid),
        supabase.from('user_achievements').delete().eq('user_id', uid),
        supabase.from('daily_checkin_logs').delete().eq('user_id', uid),
        supabase.from('investment_orders').delete().eq('user_id', uid),
        supabase.from('arcade_scores').delete().eq('user_id', uid),
        supabase.from('quiz_attempts').delete().eq('user_id', uid),
        supabase.from('savings_vault_history').delete().eq('user_id', uid),
        supabase.from('guardian_reports').delete().eq('user_id', uid),
        supabase.from(CLOUD_STATE_TABLE).delete().eq('user_id', uid),
      ]).then((results) => {
        results.forEach((res, i) => {
          if (res.status === 'rejected') {
            console.warn(`[GamificationStore] Cloud reset warning for step ${i}:`, res.reason);
          }
        });
      });
    } else {
      clearLocalUserData('guest').catch((err) =>
        console.warn('[GamificationStore] Local guest SQLite reset warning:', err)
      );
      if (defaultVirtualBalance === 0) {
        deleteLocalAppState(storageKey).catch((err) =>
          console.warn('[GamificationStore] Guest snapshot delete warning:', err)
        );
      }
    }
  },

  addSavingsGoal: (name, targetAmount, targetDate, category) => {
    set((state) => {
      const goalId = generateUUID();
      const newGoal: SavingsGoal = {
        id: goalId,
        name,
        targetAmount,
        currentSavings: 0,
        targetDate,
        category,
      };
      const updatedGoals = [...state.savingsGoals, newGoal];
      const xpUpdate = applyXpGain(state, 15);
      const next = {
        savingsGoals: updatedGoals,
        savingScore: Math.min(100, state.savingScore + 5),
        ...xpUpdate,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'saving_challenges',
              action: 'upsert',
              payload: {
                challenge_id: goalId,
                user_id: session.user.id,
                title: name,
                icon: category,
                target_amount: targetAmount,
                current_amount: 0,
                end_date: targetDate.includes('-') ? targetDate : null,
                is_completed: false,
              },
              options: { onConflict: 'challenge_id' },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] insert saving_challenge sync enqueue error:', err);
        }
      })();

      return next;
    });
  },

  contributeToSavingsGoal: (goalId, amount) => {
    let success = false;
    set((state) => {
      const metrics = getCycleMetrics(state);
      if (amount <= 0 || amount > metrics.balance) {
        return state;
      }

      const targetGoal = state.savingsGoals.find((g) => g.id === goalId);
      if (!targetGoal) {
        return state;
      }

      const goalName = targetGoal.name || 'Savings Goal';
      if (targetGoal.targetAmount > 0 && targetGoal.currentSavings >= targetGoal.targetAmount) {
        return state;
      }
      const maxNeeded =
        targetGoal.targetAmount > 0
          ? Math.max(0, targetGoal.targetAmount - targetGoal.currentSavings)
          : amount;
      const actualContributed = Math.min(amount, maxNeeded);

      if (actualContributed <= 0) {
        return state;
      }

      success = true;
      let updatedSavingsVal = 0;
      let isGoalCompleted = false;

      const updatedGoals = state.savingsGoals.map((g) => {
        if (g.id === goalId) {
          const nextVal = g.currentSavings + actualContributed;
          updatedSavingsVal = targetGoal.targetAmount > 0 ? Math.min(g.targetAmount, nextVal) : nextVal;
          isGoalCompleted = targetGoal.targetAmount > 0 && updatedSavingsVal >= targetGoal.targetAmount;
          return { ...g, currentSavings: updatedSavingsVal };
        }
        return g;
      });

      const totalTarget = updatedGoals.reduce((sum, g) => sum + g.targetAmount, 0);
      const totalCurrent = updatedGoals.reduce((sum, g) => sum + g.currentSavings, 0);
      const savingsRatio = totalTarget > 0 ? totalCurrent / totalTarget : 0;
      const nextSavingScore = Math.round(40 + savingsRatio * 60);

      let updatedAchievements = [...state.achievements];
      if (nextSavingScore >= 85 && !updatedAchievements.some((a) => a.id === 'savings_strategist')) {
        const ach = ALL_ACHIEVEMENTS.find((a) => a.id === 'savings_strategist');
        if (ach) updatedAchievements.push({ ...ach, unlockedAt: new Date().toISOString() });
      }

      // Log transaction deducting from current cycle balance
      const expenseId = generateUUID();
      const savingsExpense: Expense = {
        id: expenseId,
        name: `Savings: ${goalName}`,
        category: 'Savings',
        amount: actualContributed,
        date: getLocalDateString(),
        time: format12HourTime(),
        notes: `Allocated to ${goalName}`,
        type: 'expense',
      };
      const updatedExpenses = [savingsExpense, ...state.loggedExpenses];
      const xpUpdate = applyXpGain(state, 15);

      const next = {
        savingsGoals: updatedGoals,
        loggedExpenses: updatedExpenses,
        savingScore: Math.min(100, nextSavingScore),
        achievements: updatedAchievements,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'saving_challenges',
              action: 'update',
              payload: {
                current_amount: updatedSavingsVal,
                is_completed: isGoalCompleted,
                updated_at: new Date().toISOString(),
              },
              match: { challenge_id: goalId, user_id: session.user.id },
            });

            await syncQueue.enqueue({
              table: 'transactions',
              action: 'upsert',
              payload: {
                transaction_id: expenseId,
                user_id: session.user.id,
                owner_id: session.user.id,
                type: 'expense',
                category: 'Savings',
                amount: actualContributed,
                description: `Allocated to ${goalName}`,
                transaction_date: getLocalDateString(),
              },
              options: { onConflict: 'transaction_id' },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] contribute saving_challenge sync enqueue error:', err);
        }
      })();

      return next;
    });
    return success;
  },

  withdrawSavingsGoal: (goalId, amount) => {
    let success = false;
    set((state) => {
      const targetGoal = state.savingsGoals.find((g) => g.id === goalId);
      if (!targetGoal || targetGoal.currentSavings < amount || amount <= 0) {
        return state;
      }

      success = true;
      let updatedSavingsVal = 0;

      const updatedGoals = state.savingsGoals.map((g) => {
        if (g.id === goalId) {
          updatedSavingsVal = Math.max(0, g.currentSavings - amount);
          return { ...g, currentSavings: updatedSavingsVal };
        }
        return g;
      });

      // Log income transaction restoring money to current balance
      const incomeId = generateUUID();
      const withdrawalIncome: Expense = {
        id: incomeId,
        name: `Withdrawal: ${targetGoal.name}`,
        category: 'Savings',
        amount,
        date: getLocalDateString(),
        time: format12HourTime(),
        notes: `Withdrawn from ${targetGoal.name}`,
        type: 'income',
      };
      const updatedExpenses = [withdrawalIncome, ...state.loggedExpenses];

      const next = {
        savingsGoals: updatedGoals,
        loggedExpenses: updatedExpenses,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'saving_challenges',
              action: 'update',
              payload: {
                current_amount: updatedSavingsVal,
                is_completed: false,
                updated_at: new Date().toISOString(),
              },
              match: { challenge_id: goalId, user_id: session.user.id },
            });

            await syncQueue.enqueue({
              table: 'transactions',
              action: 'upsert',
              payload: {
                transaction_id: incomeId,
                user_id: session.user.id,
                owner_id: session.user.id,
                type: 'income',
                category: 'Savings',
                amount,
                description: `Withdrawn from ${targetGoal.name}`,
                transaction_date: getLocalDateString(),
              },
              options: { onConflict: 'transaction_id' },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] withdraw saving_challenge sync enqueue error:', err);
        }
      })();

      return next;
    });
    return success;
  },

  updateSavingsGoal: (goalId, updates) => {
    set((state) => {
      let updatedGoal: SavingsGoal | undefined;
      const updatedGoals = state.savingsGoals.map((g) => {
        if (g.id === goalId) {
          const newTarget = updates.targetAmount !== undefined ? Math.max(0, updates.targetAmount) : g.targetAmount;
          updatedGoal = {
            ...g,
            name: updates.name !== undefined && updates.name.trim() ? updates.name.trim() : g.name,
            targetAmount: newTarget,
            category: updates.category !== undefined ? updates.category : g.category,
            targetDate: updates.targetDate !== undefined ? updates.targetDate : g.targetDate,
          };
          return updatedGoal;
        }
        return g;
      });

      const totalTarget = updatedGoals.reduce((sum, g) => sum + g.targetAmount, 0);
      const totalCurrent = updatedGoals.reduce((sum, g) => sum + g.currentSavings, 0);
      const savingsRatio = totalTarget > 0 ? totalCurrent / totalTarget : 0;
      const nextSavingScore = Math.round(40 + savingsRatio * 60);

      const next = {
        savingsGoals: updatedGoals,
        savingScore: Math.min(100, nextSavingScore),
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest' && updatedGoal) {
            await syncQueue.enqueue({
              table: 'saving_challenges',
              action: 'update',
              payload: {
                title: updatedGoal.name,
                target_amount: updatedGoal.targetAmount,
                icon: updatedGoal.category || 'PiggyBank',
                end_date: updatedGoal.targetDate && updatedGoal.targetDate.includes('-')
                  ? toISODate(updatedGoal.targetDate)
                  : null,
                updated_at: new Date().toISOString(),
              },
              match: { challenge_id: goalId, user_id: session.user.id },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] update saving_challenge sync enqueue error:', err);
        }
      })();

      return next;
    });
  },

  deleteSavingsGoal: (goalId) => {
    set((state) => {
      const targetGoal = state.savingsGoals.find((g) => g.id === goalId);
      const updatedGoals = state.savingsGoals.filter((g) => g.id !== goalId);

      let updatedExpenses = state.loggedExpenses;
      let refundTx: Expense | null = null;

      if (targetGoal && targetGoal.currentSavings > 0) {
        const refundId = generateUUID();
        const refundAmount = targetGoal.currentSavings;
        const formattedTime = format12HourTime();
        refundTx = {
          id: refundId,
          name: `Refund: ${targetGoal.name}`,
          category: 'Savings',
          amount: refundAmount,
          date: getLocalDateString(),
          time: formattedTime,
          notes: `Returned from deleted savings goal: ${targetGoal.name}`,
          type: 'income',
        };
        updatedExpenses = [refundTx, ...state.loggedExpenses];
      }

      const next = { savingsGoals: updatedGoals, loggedExpenses: updatedExpenses };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'saving_challenges',
              action: 'delete',
              match: { challenge_id: goalId, user_id: session.user.id },
            });
            if (refundTx) {
              await syncQueue.enqueue({
                table: 'transactions',
                action: 'upsert',
                payload: {
                  transaction_id: refundTx.id,
                  user_id: session.user.id,
                  owner_id: session.user.id,
                  type: 'income',
                  category: 'Savings',
                  amount: refundTx.amount,
                  description: refundTx.name,
                  transaction_date: refundTx.date,
                },
                options: { onConflict: 'transaction_id' },
              });
            }
          }
        } catch (err) {
          console.warn('[GamificationStore] delete saving_challenge sync enqueue error:', err);
        }
      })();

      return next;
    });
  },

  allocateUnspentSavings: (amount, note, cycleOverride) => {
    let success = false;
    set((state) => {
      const metrics = getCycleMetrics(state);
      if (amount <= 0 || amount > metrics.balance) {
        return state;
      }
      success = true;

      const now = new Date();
      const recordId = generateUUID();
      const expenseId = generateUUID();
      const formattedDate = formatShortDate(now);
      const formattedTime = format12HourTime(now);
      const targetCycle = cycleOverride || metrics.cycle;
      const defaultNote = note?.trim() || `Unspent ${metrics.cycleName.toLowerCase()} surplus`;

      const newRecord: SavingsRecord = {
        id: recordId,
        amount,
        date: formattedDate,
        time: formattedTime,
        note: defaultNote,
        cycle: targetCycle,
        source: 'allocation',
        transactionId: expenseId,
        createdAtISO: now.toISOString(),
      };

      const savingsExpense: Expense = {
        id: expenseId,
        name: `Savings Vault: ${defaultNote}`,
        category: 'Savings',
        amount,
        date: getLocalDateString(now),
        time: formattedTime,
        notes: `Allocated to Savings Vault at ${formattedTime}`,
        type: 'expense',
      };

      const updatedRecords = [newRecord, ...(state.savingsRecords || [])];
      const updatedExpenses = [savingsExpense, ...state.loggedExpenses];
      const nextVault = (state.unspentSavingsVault || 0) + amount;
      const xpUpdate = applyXpGain(state, 15);

      const next = {
        unspentSavingsVault: nextVault,
        savingsRecords: updatedRecords,
        loggedExpenses: updatedExpenses,
        savingScore: Math.min(100, state.savingScore + 5),
        ...xpUpdate,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'transactions',
              action: 'upsert',
              payload: {
                transaction_id: expenseId,
                user_id: session.user.id,
                owner_id: session.user.id,
                type: 'expense',
                category: 'Savings',
                amount,
                description: `Savings Vault: ${defaultNote}`,
                transaction_date: getLocalDateString(now),
              },
              options: { onConflict: 'transaction_id' },
            });
            await syncQueue.enqueue({
              table: 'savings_vault_history',
              action: 'upsert',
              payload: {
                id: recordId,
                user_id: session.user.id,
                amount,
                cycle: targetCycle,
                note: defaultNote,
                source: 'allocation',
                transaction_id: expenseId,
                rolled_over_at: now.toISOString(),
              },
              options: { onConflict: 'id' },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] allocate unspent sync enqueue error:', err);
        }
      })();

      return next;
    });
    return success;
  },

  withdrawUnspentSavings: (amount, cycleOverride) => {
    let success = false;
    set((state) => {
      const currentVault = state.unspentSavingsVault || 0;
      if (amount <= 0 || amount > currentVault) {
        return state;
      }
      success = true;
      const now = new Date();
      const recordId = generateUUID();
      const incomeId = generateUUID();
      const formattedDate = formatShortDate(now);
      const formattedTime = format12HourTime(now);
      const targetCycle = cycleOverride || state.budgetType || 'monthly';

      const withdrawalRecord: SavingsRecord = {
        id: recordId,
        amount,
        date: formattedDate,
        time: formattedTime,
        note: 'Withdrawn to spendable balance',
        cycle: targetCycle,
        source: 'withdrawal',
        transactionId: incomeId,
        createdAtISO: now.toISOString(),
      };

      const withdrawalIncome: Expense = {
        id: incomeId,
        name: 'Withdrawal from Savings Vault',
        category: 'Savings',
        amount,
        date: getLocalDateString(now),
        time: formattedTime,
        notes: `Withdrawn from Savings Vault at ${formattedTime}`,
        type: 'income',
      };

      const nextVault = Math.max(0, currentVault - amount);
      const updatedRecords = [withdrawalRecord, ...(state.savingsRecords || [])];
      const updatedExpenses = [withdrawalIncome, ...state.loggedExpenses];
      const next = {
        unspentSavingsVault: nextVault,
        savingsRecords: updatedRecords,
        loggedExpenses: updatedExpenses,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'transactions',
              action: 'upsert',
              payload: {
                transaction_id: incomeId,
                user_id: session.user.id,
                owner_id: session.user.id,
                type: 'income',
                category: 'Savings',
                amount,
                description: `Withdrawal from Savings Vault at ${formattedTime}`,
                transaction_date: getLocalDateString(now),
              },
              options: { onConflict: 'transaction_id' },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] withdraw unspent sync enqueue error:', err);
        }
      })();

      return next;
    });
    return success;
  },

  setRiskProfile: (profile) => {
    set((state) => {
      const next = { riskProfile: profile };
      persistState({ ...state, ...next });
      return next;
    });
  },

  sweepSpareChange: () => {
    set((state) => {
      const amount = state.spareChangeAccumulated;
      if (amount <= 0) return state;
      const xpUpdate = applyXpGain(state, 10);
      const next = {
        spareChangeAccumulated: 0,
        virtualBalance: state.virtualBalance + amount,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });
      return next;
    });
  },

  allocateToSimulation: (amount) => {
    let success = false;
    set((state) => {
      const metrics = getCycleMetrics(state);
      if (amount <= 0 || amount > metrics.balance) {
        return state;
      }

      success = true;
      const expenseId = generateUUID();
      const investExpense: Expense = {
        id: expenseId,
        name: 'Transfer to Investment Sandbox',
        category: 'Savings',
        amount,
        date: getLocalDateString(),
        time: format12HourTime(),
        notes: 'Transferred from allowance to investment cash',
        type: 'expense',
      };
      const updatedExpenses = [investExpense, ...state.loggedExpenses];
      const xpUpdate = applyXpGain(state, 10);

      const next = {
        loggedExpenses: updatedExpenses,
        virtualBalance: state.virtualBalance + amount,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });

      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'transactions',
              action: 'upsert',
              payload: {
                transaction_id: expenseId,
                user_id: session.user.id,
                owner_id: session.user.id,
                type: 'expense',
                category: 'Savings',
                amount,
                description: 'Transfer to Investment Sandbox',
                transaction_date: getLocalDateString(),
              },
              options: { onConflict: 'transaction_id' },
            });
          }
        } catch (err) {
          console.warn('[GamificationStore] transfer investment sync enqueue error:', err);
        }
      })();

      return next;
    });
    return success;
  },

  grantOnboardingCash: (amount) => {
    set((state) => {
      const xpUpdate = applyXpGain(state, 25);
      const next = {
        virtualBalance: state.virtualBalance + amount,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });
      return next;
    });
  },

  addSimulationCash: (amount, xpReward = 0) => {
    if (!Number.isFinite(amount) || amount <= 0) {
      console.warn('[GamificationStore] addSimulationCash ignored invalid amount:', amount);
      return;
    }
    set((state) => {
      const xpUpdate = xpReward > 0 ? applyXpGain(state, xpReward) : {};
      const next = {
        virtualBalance: state.virtualBalance + amount,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });
      return next;
    });
  },

  setSimulationCash: (amount) => {
    if (!Number.isFinite(amount) || amount < 0) {
      console.warn('[GamificationStore] setSimulationCash ignored invalid amount:', amount);
      return;
    }
    set((state) => {
      const next = {
        virtualBalance: amount,
      };
      persistState({ ...state, ...next });
      return next;
    });
  },

  deductBet: (amount) => {
    let success = false;
    set((state) => {
      if (amount > state.virtualBalance || amount <= 0) {
        return state;
      }
      success = true;
      const next = { virtualBalance: state.virtualBalance - amount };
      persistState({ ...state, ...next });
      return next;
    });
    return success;
  },

  creditGameReward: (xpEarned, cashProfit) => {
    set((state) => {
      const xpUpdate = applyXpGain(state, xpEarned);
      const nextBalance = Math.max(0, state.virtualBalance + cashProfit);
      const next = {
        virtualBalance: nextBalance,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });

      if (xpEarned > 0 || cashProfit > 0) {
        (async () => {
          try {
            const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
            if (session?.user?.id && session.user.id !== 'guest') {
              await syncQueue.enqueue({
                table: 'arcade_scores',
                action: 'insert',
                payload: {
                  user_id: session.user.id,
                  game_id: 'arcade_session',
                  score: xpEarned,
                  xp_earned: xpEarned,
                  cash_profit: cashProfit,
                  played_at: new Date().toISOString(),
                },
              });
            }
          } catch (e) {
            console.warn('[GamificationStore] Arcade score sync error:', e);
          }
        })();
      }

      return next;
    });
  },

  claimDailyDividend: (ticker, amount) => {
    let success = false;
    set((state) => {
      const today = getLocalDateString();
      if (state.lastDividendClaimDates[ticker] === today) {
        return state;
      }
      success = true;
      const xpUpdate = applyXpGain(state, 5);
      const next = {
        virtualBalance: state.virtualBalance + amount,
        lastDividendClaimDates: {
          ...state.lastDividendClaimDates,
          [ticker]: today,
        },
        ...xpUpdate,
      };
      persistState({ ...state, ...next });
      return next;
    });
    return success;
  },

  tradeAssetSim: (ticker, type, qty, price) => {
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) {
      console.warn('[GamificationStore] tradeAssetSim ignored invalid qty or price:', { ticker, type, qty, price });
      return false;
    }

    let success = false;
    set((state) => {
      // Simulated brokerage spread: 0.25% per trade (realistic bid-ask + fee friction)
      // Real brokerages charge 0.1-0.5% via spreads even on "commission-free" platforms
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price <= 0) {
        return state;
      }
      const effectivePrice = type === 'buy'
        ? price * (1 + TRADE_SPREAD_PCT)  // Buy at slightly higher ask price
        : price * (1 - TRADE_SPREAD_PCT); // Sell at slightly lower bid price

      const totalCost = qty * effectivePrice;
      const FLOAT_DUST_EPSILON = 1e-8;
      const currentOwned = state.portfolioAllocations[ticker] || 0;
      const currentAvgPrices = state.portfolioAverageBuyPrices || {};

      if (type === 'buy') {
        if (totalCost > state.virtualBalance + 0.001) {
          return state;
        }

        success = true;
        const nextQty = currentOwned + qty;
        const newAllocations = {
          ...state.portfolioAllocations,
          [ticker]: nextQty,
        };

        const prevAvg = currentAvgPrices[ticker] && currentAvgPrices[ticker] > 0
          ? currentAvgPrices[ticker]
          : effectivePrice;
        const weightedAvg =
          nextQty > 0
            ? (currentOwned * prevAvg + qty * effectivePrice) / nextQty
            : effectivePrice;
        const newAverageBuyPrices = {
          ...currentAvgPrices,
          [ticker]: Math.round(weightedAvg * 10000) / 10000,
        };

        const nextInvestingScore = Math.min(100, state.investingScore + 10);
        const updatedAchievements = [...state.achievements];
        if (!updatedAchievements.some((a) => a.id === 'invest_graduate')) {
          const ach = ALL_ACHIEVEMENTS.find((a) => a.id === 'invest_graduate');
          if (ach) updatedAchievements.push({ ...ach, unlockedAt: new Date().toISOString() });
        }

        const xpUpdate = applyXpGain(state, 15);
        const remainingCash = state.virtualBalance - totalCost;
        const buyOrder: InvestmentOrder = {
          id: generateUUID(),
          ticker,
          side: 'buy',
          shares: qty,
          price: effectivePrice,
          totalAmount: totalCost,
          executedAt: new Date().toISOString(),
        };
        const next = {
          virtualBalance: remainingCash <= 1e-6 ? 0 : remainingCash,
          portfolioAllocations: newAllocations,
          portfolioAverageBuyPrices: newAverageBuyPrices,
          investmentOrders: [buyOrder, ...(state.investmentOrders || [])].slice(0, 100),
          investingScore: nextInvestingScore,
          achievements: updatedAchievements,
          ...xpUpdate,
        };
        persistState({ ...state, ...next });
        return next;
      } else {
        if (qty > currentOwned + SHARE_EPSILON) {
          return state;
        }

        success = true;
        const executedQty = Math.min(qty, currentOwned);
        const remainingOwned = currentOwned - executedQty;
        const sellProceeds = executedQty * effectivePrice;
        const avgBuy = currentAvgPrices[ticker] && currentAvgPrices[ticker] > 0
          ? currentAvgPrices[ticker]
          : effectivePrice;
        const realizedPnl = Number(((effectivePrice - avgBuy) * executedQty).toFixed(2));
        const newAllocations = { ...state.portfolioAllocations };
        const newAverageBuyPrices = { ...currentAvgPrices };

        if (remainingOwned <= DUST_THRESHOLD) {
          delete newAllocations[ticker];
          delete newAverageBuyPrices[ticker];
        } else {
          newAllocations[ticker] = remainingOwned;
          // Preserve cost basis on partial sells
        }

        const sellOrder: InvestmentOrder = {
          id: generateUUID(),
          ticker,
          side: 'sell',
          shares: executedQty,
          price: effectivePrice,
          totalAmount: sellProceeds,
          realizedPnl,
          executedAt: new Date().toISOString(),
        };
        const xpUpdate = applyXpGain(state, 10);
        const next = {
          virtualBalance: state.virtualBalance + sellProceeds,
          portfolioAllocations: newAllocations,
          portfolioAverageBuyPrices: newAverageBuyPrices,
          investmentOrders: [sellOrder, ...(state.investmentOrders || [])].slice(0, 100),
          ...xpUpdate,
        };
        persistState({ ...state, ...next });
        return next;
      }
    });

    if (success) {
      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            const currentQty = get().portfolioAllocations[ticker] || 0;
            const trackedAvgPrice = get().portfolioAverageBuyPrices?.[ticker] ?? price;
            if (currentQty > 1e-8) {
              await syncQueue.enqueue({
                table: 'user_investments',
                action: 'upsert',
                payload: {
                  user_id: session.user.id,
                  ticker,
                  asset_class: ticker === 'BTC' || ticker === 'ETH' || ticker === 'SOL' ? 'crypto' : 'stock',
                  quantity: currentQty,
                  average_buy_price: trackedAvgPrice,
                  updated_at: new Date().toISOString(),
                },
                options: { onConflict: 'user_id,ticker' },
              });
            } else {
              await syncQueue.enqueue({
                table: 'user_investments',
                action: 'delete',
                match: { user_id: session.user.id, ticker },
              });
            }

            // Record trade in persistent investment_orders ledger
            const effectivePrice = type === 'buy' ? price * (1 + TRADE_SPREAD_PCT) : price * (1 - TRADE_SPREAD_PCT);
            const totalCost = qty * effectivePrice;
            await syncQueue.enqueue({
              table: 'investment_orders',
              action: 'insert',
              payload: {
                user_id: session.user.id,
                ticker,
                side: type,
                shares: qty,
                price: effectivePrice,
                total_amount: totalCost,
                executed_at: new Date().toISOString(),
              },
            });
          }
        } catch (tradeSyncErr) {
          console.warn('[GamificationStore] executeTrade investments sync error:', tradeSyncErr);
        }
      })();
    }

    return success;
  },

  recordAssessmentResult: (kind, score, total, weakTopics) => {
    const safeTotal = Math.max(1, Math.round(total));
    const safeScore = Math.max(0, Math.min(safeTotal, Math.round(score)));
    const pct = Math.round((safeScore / safeTotal) * 100);
    const result: StoredAssessmentResult = {
      score: safeScore,
      total: safeTotal,
      pct,
      weakTopics: Array.from(new Set(weakTopics)),
      completedAt: new Date().toISOString(),
    };

    set((state) => {
      const isFirstTime = kind === 'pre' ? !state.preAssessment : !state.postAssessment;
      const xpUpdate = applyXpGain(state, isFirstTime ? 30 : 10);
      const next =
        kind === 'pre'
          ? { preAssessment: result, ...xpUpdate }
          : { postAssessment: result, ...xpUpdate };
      persistState({ ...state, ...next });
      return next;
    });
  },

  completeLesson: (moduleName, lessonId) => {
    set((state) => {
      const id = lessonId || moduleName;
      const alreadyCompleted = state.completedLessonIds.includes(id);

      if (alreadyCompleted) {
        // Repeated practice: small XP bonus, no extra score unlock
        const xpUpdate = applyXpGain(state, 10);
        const next = { ...xpUpdate };
        persistState({ ...state, ...next });
        return next;
      }

      const nextLearningScore = Math.min(100, state.learningScore + 11);
      const nextCompleted = [...state.completedLessonIds, id];

      let updatedAchievements = [...state.achievements];
      if (!updatedAchievements.some((a) => a.id === 'first_lesson')) {
        const ach = ALL_ACHIEVEMENTS.find((a) => a.id === 'first_lesson');
        if (ach) updatedAchievements.push({ ...ach, unlockedAt: new Date().toISOString() });
      }

      if (
        moduleName.toLowerCase().includes('emergency') &&
        !updatedAchievements.some((a) => a.id === 'emergency_fund_planner')
      ) {
        const ach = ALL_ACHIEVEMENTS.find((a) => a.id === 'emergency_fund_planner');
        if (ach) updatedAchievements.push({ ...ach, unlockedAt: new Date().toISOString() });
      }

      if (nextLearningScore >= 80 && !updatedAchievements.some((a) => a.id === 'financial_explorer')) {
        const ach = ALL_ACHIEVEMENTS.find((a) => a.id === 'financial_explorer');
        if (ach) updatedAchievements.push({ ...ach, unlockedAt: new Date().toISOString() });
      }

      const xpUpdate = applyXpGain(state, 50);
      const next = {
        learningScore: nextLearningScore,
        completedLessonIds: nextCompleted,
        achievements: updatedAchievements,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });

      // Record lesson completion in relational database (Supabase + SQLite mirror)
      (async () => {
        try {
          const { data: { session } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
          if (session?.user?.id && session.user.id !== 'guest') {
            await syncQueue.enqueue({
              table: 'user_lessons',
              action: 'upsert',
              payload: {
                user_id: session.user.id,
                lesson_id: id,
                completed_at: new Date().toISOString(),
              },
              options: { onConflict: 'user_id,lesson_id' },
            });

            // Log quiz mastery attempt in relational table
            await syncQueue.enqueue({
              table: 'quiz_attempts',
              action: 'insert',
              payload: {
                user_id: session.user.id,
                lesson_id: id,
                score_percent: 100,
                passed: true,
                attempted_at: new Date().toISOString(),
              },
            });
          }
        } catch (lessonSyncErr) {
          console.warn('[GamificationStore] Lesson sync note:', lessonSyncErr);
        }
      })();

      return next;
    });
  },

  setCustomAvatar: (avatar) => {
    set((state) => {
      let updatedAchievements = [...state.achievements];
      if (avatar === 'Financial Strategist' && !updatedAchievements.some((a) => a.id === 'savings_strategist')) {
        const ach = ALL_ACHIEVEMENTS.find((a) => a.id === 'savings_strategist');
        if (ach) updatedAchievements.push({ ...ach, unlockedAt: new Date().toISOString() });
      }

      const xpUpdate = applyXpGain(state, 10);
      const next = {
        customAvatar: avatar,
        achievements: updatedAchievements,
        ...xpUpdate,
      };
      persistState({ ...state, ...next });
      return next;
    });
  },

  getFinancialHealthScore: () => {
    const state = get();
    if (!state.isBudgetSetupComplete) {
      // Meaningful baseline even before budget setup
      const base = Math.round((state.learningScore + state.savingScore + state.investingScore) / 4);
      return Math.max(25, base);
    }
    return Math.round(
      (state.budgetingScore + state.learningScore + state.savingScore + state.investingScore) / 4
    );
  },

  checkMidnightGuestReset: () => {
    const state = get();
    const today = getLocalDateString();

    // Auto-rollover unspent budget to savings only near end-of-day (>= 22:00) on the final day of the cycle,
    // and deduct via a linked Savings expense so spending balance is never duplicated into the vault.
    const cycle = state.budgetType || 'monthly';
    const d = new Date();
    const isEndOfDay = d.getHours() >= 22;
    const isCycleEnding =
      isEndOfDay &&
      (cycle === 'daily' ||
        (cycle === 'weekly' && d.getDay() === 0) ||
        (cycle === 'monthly' && new Date(d.getTime() + 86400000).getDate() === 1));

    const cycleKey =
      cycle === 'monthly'
        ? `monthly:${today.slice(0, 7)}`
        : `${cycle}:${today}`;

    if (
      state.isBudgetSetupComplete &&
      isCycleEnding &&
      state.totalBudget > 0 &&
      state.lastRolloverCycleKey !== cycleKey
    ) {
      const metrics = getCycleMetrics(state, state.currency || 'PHP');
      // Only auto-rollover unspent base cycle allowance; keep extra Pocket Money liquid
      const unspent = Math.max(0, Math.min(metrics.balance, metrics.limit - metrics.spent));
      if (unspent > 0) {
        const now = new Date();
        const recordId = generateUUID();
        const expenseId = generateUUID();
        const formattedTime = format12HourTime(now);
        const rolloverRecord: SavingsRecord = {
          id: recordId,
          amount: unspent,
          date: formatShortDate(now),
          time: formattedTime,
          note: `Rollover from unspent ${cycle} budget`,
          cycle,
          source: 'rollover',
          transactionId: expenseId,
          createdAtISO: now.toISOString(),
        };
        const rolloverExpense: Expense = {
          id: expenseId,
          name: `Savings Rollover (${cycle})`,
          category: 'Savings',
          amount: unspent,
          date: today,
          time: formattedTime,
          notes: `Auto-rolled over unspent ${cycle} surplus to Savings Vault`,
          type: 'expense',
        };
        const next = {
          unspentSavingsVault: (state.unspentSavingsVault || 0) + unspent,
          savingsRecords: [rolloverRecord, ...(state.savingsRecords || [])],
          loggedExpenses: [rolloverExpense, ...(state.loggedExpenses || [])],
          lastRolloverCycleKey: cycleKey,
        };
        set(next);
        persistState({ ...state, ...next });
      }
    }

    const isGuest = currentActiveUserId === null || currentActiveUserId === 'guest';
    if (!isGuest) return;
    const latestState = get();
    if (latestState.guestSessionDate && latestState.guestSessionDate !== today) {
      const next = {
        guestSessionDate: today,
      };
      set(next);
      persistState({ ...latestState, ...next }, 'guest');
    }
  },

  hydrate: async (targetUserId?: string | null) => {
    // 1. Concurrency deduplication: reuse active hydration if already running for this user
    if (activeHydrationPromise && activeHydratingUserId === targetUserId) {
      return activeHydrationPromise;
    }
    if (targetUserId !== undefined && targetUserId === lastHydratedTarget && isHydrationComplete) {
      return;
    }

    const runHydration = async () => {
      try {
        let resolvedUserId = targetUserId;
        if (resolvedUserId === undefined) {
          // Probe Supabase session
          const { data: { session } } = await supabase.auth.getSession().catch((err) => {
            console.warn('[GamificationStore] Probe session warning:', err);
            return { data: { session: null } };
          });
          resolvedUserId = session?.user?.id || null;
        }

        const generation = ++hydrationGeneration;
        currentActiveUserId = resolvedUserId;
        isHydrationComplete = false;

        const userKey = getUserStorageKey(resolvedUserId);
        const isGuestMode = resolvedUserId === null || resolvedUserId === 'guest';
        const todayISO = getLocalDateString();

        // 1. Read from local cache for instant offline load (strictly scoped to active user or guest)
        let stored = (await loadLocalAppState(userKey)) || (await storage.getItem(userKey));
        if (!stored && isGuestMode) {
          // Migration: check legacy un-scoped key ONLY for guest sessions (never read another user's key)
          stored =
            (await loadLocalAppState(BASE_GAMIFICATION_KEY)) ||
            (await storage.getItem(BASE_GAMIFICATION_KEY));
          if (stored) {
            await saveLocalAppState(userKey, stored);
            await storage.setItem(userKey, stored);
          }
        }
        // NOTE: Never copy guest data into an authenticated user's key before checking cloud backups,
        // otherwise recent guest timestamps overwrite existing users' cloud state and leak across accounts.

        if (generation !== hydrationGeneration) {
          return;
        }

        let localSavedAt = 0;
        let hasLocalCache = false;
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            localSavedAt = Number(parsed._savedAt) || 0;
            hasLocalCache = true;
            set(buildStateFromSnapshot(parsed, isGuestMode, todayISO));
          } catch (parseErr) {
            console.warn('[GamificationStore] Error parsing cached state:', parseErr);
          }
        } else {
          // Relational SQLite fallback: reconstruct state from local SQLite tables if JSON snapshot was missing
          try {
            const localLessons = (await getLocalRows('user_lessons', resolvedUserId || undefined)) || [];
            const localInvestments = (await getLocalRows('user_investments', resolvedUserId || undefined)) || [];
            const localTx = (await getLocalRows('transactions', resolvedUserId || undefined)) || [];

            const initialCompletedLessonIds = localLessons.map((r: any) => String(r.lesson_id));
            const initialPortfolio: Record<string, number> = {};
            for (const row of localInvestments) {
              const qty = Number(row.quantity) || 0;
              if (qty > 0 && row.ticker) {
                initialPortfolio[String(row.ticker)] = qty;
              }
            }
            const initialExpenses: Expense[] = localTx.map((r: any) => ({
              id: String(r.transaction_id || r.id),
              name: String(r.description || 'Transaction'),
              category: String(r.category || 'Other'),
              amount: Number(r.amount) || 0,
              date: String(r.transaction_date || todayISO),
              type: r.type === 'income' ? 'income' : 'expense',
            }));

            const calculatedXp = Math.max(45, 45 + initialCompletedLessonIds.length * 50);
            set({
              ...DEFAULT_GAMIFICATION_DATA,
              completedLessonIds: initialCompletedLessonIds,
              portfolioAllocations: initialPortfolio,
              loggedExpenses: initialExpenses,
              xp: calculatedXp,
              level: calculateLevelFromXP(calculatedXp),
            });
          } catch (e) {
            set({ ...DEFAULT_GAMIFICATION_DATA });
          }
        }

        isHydrationComplete = true;
        lastHydratedTarget = resolvedUserId;
        get().checkAndUpdateStreak();

      // 2. If authenticated with Supabase, pull cloud records and sync permanently
      if (resolvedUserId && resolvedUserId !== 'guest') {
        const userId = resolvedUserId;

        // Concurrent fetch of full-state backup, transactions, budgets, saving challenges, investments, and completed lessons
        const [snapshotRes, txRes, budgetRes, goalsRes, investRes, lessonsRes] = await Promise.allSettled([
          supabase
            .from(CLOUD_STATE_TABLE)
            .select('state, updated_at')
            .eq('user_id', userId)
            .maybeSingle(),
          supabase
            .from('transactions')
            .select('*')
            .eq('user_id', userId)
            .order('transaction_date', { ascending: false }),
          supabase
            .from('budgets')
            .select('*')
            .eq('user_id', userId),
          supabase
            .from('saving_challenges')
            .select('*')
            .eq('user_id', userId),
          supabase
            .from('user_investments')
            .select('*')
            .eq('user_id', userId),
          supabase
            .from('user_lessons')
            .select('*')
            .eq('user_id', userId),
        ]);

        if (generation !== hydrationGeneration) {
          return;
        }

        // Full-state backup: restore and merge safely with offline/current state
        let snapshotRead = false;
        let restoredFromSnapshot = false;
        if (snapshotRes.status === 'fulfilled') {
          const { data: snapRow, error: snapErr } = snapshotRes.value;
          if (!snapErr) {
            snapshotRead = true;
            const remoteState = snapRow?.state as Record<string, unknown> | undefined;
            if (remoteState && typeof remoteState === 'object') {
              const remoteSavedAt = Number(remoteState._savedAt) || 0;
              if (!hasLocalCache || remoteSavedAt > localSavedAt) {
                const builtRemote = buildStateFromSnapshot(remoteState, false, todayISO);
                const currentLocal = get();

                // Merge monotonic learning progress, but trust newer remote portfolio & cash
                // so shares sold or cash spent on another device are never resurrected.
                const mergedLessons = Array.from(
                  new Set([...(currentLocal.completedLessonIds || []), ...(builtRemote.completedLessonIds || [])])
                );
                const mergedXp = Math.max(builtRemote.xp || 45, currentLocal.xp || 45);
                const mergedStreak = Math.max(builtRemote.streakDays || 1, currentLocal.streakDays || 1);

                set({
                  ...builtRemote,
                  completedLessonIds: mergedLessons,
                  xp: mergedXp,
                  level: calculateLevelFromXP(mergedXp),
                  streakDays: mergedStreak,
                });
                restoredFromSnapshot = true;
                get().checkAndUpdateStreak();
              }
            }
          } else if (isMissingTableError(snapErr)) {
            cloudSnapshotDisabled = true;
            snapshotRead = true;
            console.warn('[GamificationStore] user_app_state table missing. Run complete_setup.sql in Supabase.');
          } else {
            console.warn('[GamificationStore] Cloud snapshot read failed:', snapErr.message);
          }
        }

        const nextUpdates: Partial<GamificationState> = {};

        // User Investments / Portfolio Holdings sync
        if (investRes.status === 'fulfilled' && investRes.value.data) {
          const investRows = investRes.value.data;
          applyRemoteRows('user_investments', userId, investRows).catch((e) => {
            console.warn('[GamificationStore] SQLite user_investments mirror error:', e);
          });
          if (investRows.length > 0) {
            const allocations: Record<string, number> = { ...(get().portfolioAllocations || {}) };
            const avgPrices: Record<string, number> = { ...(get().portfolioAverageBuyPrices || {}) };
            for (const row of investRows) {
              const qty = Number(row.quantity) || 0;
              if (qty > 1e-8 && row.ticker) {
                allocations[row.ticker] = qty;
                const avg = Number(row.average_buy_price);
                if (Number.isFinite(avg) && avg > 0) {
                  avgPrices[row.ticker] = avg;
                }
              }
            }
            nextUpdates.portfolioAllocations = allocations;
            nextUpdates.portfolioAverageBuyPrices = avgPrices;
          }
        } else {
          // Offline fallback: load portfolio from local SQLite mirror
          const localInvest = await getLocalRows('user_investments', userId);
          if (localInvest && localInvest.length > 0) {
            const allocations: Record<string, number> = { ...(get().portfolioAllocations || {}) };
            const avgPrices: Record<string, number> = { ...(get().portfolioAverageBuyPrices || {}) };
            for (const row of localInvest) {
              const qty = Number(row.quantity) || 0;
              if (qty > 1e-8 && row.ticker) {
                const key = String(row.ticker);
                allocations[key] = qty;
                const avg = Number(row.average_buy_price);
                if (Number.isFinite(avg) && avg > 0) {
                  avgPrices[key] = avg;
                }
              }
            }
            nextUpdates.portfolioAllocations = allocations;
            nextUpdates.portfolioAverageBuyPrices = avgPrices;
          }
        }

        // Completed Lessons sync
        if (lessonsRes.status === 'fulfilled' && lessonsRes.value.data) {
          const lessonRows = lessonsRes.value.data;
          applyRemoteRows('user_lessons', userId, lessonRows).catch((e) => {
            console.warn('[GamificationStore] SQLite user_lessons mirror error:', e);
          });
          if (lessonRows.length > 0) {
            const lessonIds = lessonRows.map((r: any) => String(r.lesson_id));
            const merged = Array.from(new Set([...(get().completedLessonIds || []), ...lessonIds]));
            nextUpdates.completedLessonIds = merged;
          }
        } else {
          // Offline fallback: load completed lessons from local SQLite mirror
          const localLessons = await getLocalRows('user_lessons', userId);
          if (localLessons && localLessons.length > 0) {
            const lessonIds = localLessons.map((r: any) => String(r.lesson_id));
            const merged = Array.from(new Set([...(get().completedLessonIds || []), ...lessonIds]));
            nextUpdates.completedLessonIds = merged;
          }
        }

        // Transactions / Activity history sync (honor remote deletions; preserve only pending local rows)
        // If full-state cloud snapshot already restored a non-PHP currency, preserve snapshot amounts for matching IDs
        // so unconverted PHP relational rows never mix PHP expenses with USD/EUR/GBP budgets.
        const preserveSnapshotCurrencyAmounts =
          restoredFromSnapshot && (get().currency || 'PHP') !== 'PHP';
        if (txRes.status === 'fulfilled' && txRes.value.data) {
          const remoteTxs = txRes.value.data;
          const pendingTxIds = await getPendingLocalIds('transactions', userId);
          applyRemoteRows('transactions', userId, remoteTxs).catch((e) => {
            console.warn('[GamificationStore] SQLite transactions mirror error:', e);
          });
          const localById = new Map((get().loggedExpenses || []).map((e) => [e.id, e]));
          const mappedExpenses: Expense[] = remoteTxs.map((t: any) => {
            const id = t.transaction_id || t.id;
            const local = localById.get(id);
            return {
              id,
              name: local?.name || t.description || t.category || t.category_id,
              category: t.category || t.category_id,
              amount:
                preserveSnapshotCurrencyAmounts && local
                  ? local.amount
                  : Number(t.amount) || 0,
              date: t.transaction_date || getLocalDateString(),
              time: local?.time || (t.created_at ? format12HourTime(new Date(t.created_at)) : undefined),
              notes: local?.notes,
              type: (t.type === 'income' ? 'income' : 'expense') as 'expense' | 'income',
            };
          });
          const remoteIds = new Set(mappedExpenses.map((e) => e.id));
          // Only retain local-only expenses that are still pending sync (prevents resurrecting remote deletions)
          const pendingLocalOnly = (get().loggedExpenses || []).filter(
            (e) => !remoteIds.has(e.id) && pendingTxIds.has(e.id)
          );
          if (remoteTxs.length > 0 || pendingLocalOnly.length > 0 || !restoredFromSnapshot) {
            nextUpdates.loggedExpenses = [...mappedExpenses, ...pendingLocalOnly];
          }
        } else {
          // Offline fallback: load from local SQLite mirror
          const localTxs = await getLocalRows('transactions', userId);
          if (localTxs && localTxs.length > 0) {
            nextUpdates.loggedExpenses = localTxs.map((t: any) => ({
              id: String(t.transaction_id),
              name: String(t.description || t.category || 'Transaction'),
              category: String(t.category || 'Other'),
              amount: Number(t.amount) || 0,
              date: String(t.transaction_date || getLocalDateString()),
              time: t.created_at ? format12HourTime(new Date(String(t.created_at))) : undefined,
              type: (t.type === 'income' ? 'income' : 'expense') as 'expense' | 'income',
            }));
          }
        }

        // Helper to filter multi-month budget rows to the active (current or latest) month without duplicates
        const extractLatestMonthBudget = (rows: any[]) => {
          const currentMonth = getLocalDateString().slice(0, 7);
          const months = rows
            .map((r) => String(r.month || r.period || '').slice(0, 7))
            .filter((m) => /^\d{4}-\d{2}$/.test(m));
          const targetMonth = months.includes(currentMonth)
            ? currentMonth
            : months.sort().pop() || null;

          const activeRows = targetMonth
            ? rows.filter((r) => String(r.month || r.period || '').slice(0, 7) === targetMonth)
            : rows;

          let total = 0;
          const categoryLimits: Record<string, number> = {};
          const categorySet = new Set<string>();
          const categories: string[] = [];

          for (const b of activeRows) {
            const cat = String(b.category || b.category_id || '__total__');
            const limit = Number(b.allocated_amount ?? b.limit_amount) || 0;
            if (cat === '__total__') {
              total = limit;
            } else {
              categoryLimits[cat] = limit;
              if (!categorySet.has(cat)) {
                categorySet.add(cat);
                categories.push(cat);
              }
            }
          }

          if (total === 0 && Object.keys(categoryLimits).length > 0) {
            total = Object.values(categoryLimits).reduce((a, b) => a + b, 0);
          }

          return { total, categoryLimits, categories };
        };

        // Budgets / Allocation sync (the full-state backup already carries budget data)
        if (!restoredFromSnapshot && budgetRes.status === 'fulfilled' && budgetRes.value.data) {
          const budgetRows = budgetRes.value.data;
          applyRemoteRows('budgets', userId, budgetRows).catch((e) => {
            console.warn('[GamificationStore] SQLite budgets mirror error:', e);
          });
          if (budgetRows.length > 0) {
            const { total, categoryLimits, categories } = extractLatestMonthBudget(budgetRows);
            nextUpdates.isBudgetSetupComplete = true;
            nextUpdates.totalBudget = total;
            nextUpdates.categoryLimits = categoryLimits;
            nextUpdates.selectedCategories = categories;
            if (!get().budgetType) nextUpdates.budgetType = 'monthly';
          }
        } else if (!restoredFromSnapshot) {
          // Offline fallback: read from local SQLite
          const localBudgets = await getLocalRows('budgets', userId);
          if (localBudgets && localBudgets.length > 0) {
            const { total, categoryLimits, categories } = extractLatestMonthBudget(localBudgets);
            nextUpdates.isBudgetSetupComplete = true;
            nextUpdates.totalBudget = total;
            nextUpdates.categoryLimits = categoryLimits;
            nextUpdates.selectedCategories = categories;
          }
        }

        // Savings Goals sync (honor remote deletions; preserve only pending local goals)
        if (goalsRes.status === 'fulfilled' && goalsRes.value.data) {
          const goalsRows = goalsRes.value.data;
          const pendingGoalIds = await getPendingLocalIds('saving_challenges', userId);
          applyRemoteRows('saving_challenges', userId, goalsRows).catch((e) => {
            console.warn('[GamificationStore] SQLite saving_challenges mirror error:', e);
          });
          const localGoalsById = new Map((get().savingsGoals || []).map((g) => [g.id, g]));
          const mappedGoals = goalsRows.map((g: any) => {
            const id = g.challenge_id || g.id;
            const local = localGoalsById.get(id);
            return {
              id,
              name: local?.name || g.title || 'Savings Goal',
              targetAmount:
                preserveSnapshotCurrencyAmounts && local
                  ? local.targetAmount
                  : Number(g.target_amount) || 0,
              currentSavings:
                preserveSnapshotCurrencyAmounts && local
                  ? local.currentSavings
                  : Number(g.current_amount) || 0,
              targetDate: local?.targetDate || g.end_date || g.deadline || '120',
              category: local?.category || g.icon || 'Emergency Fund',
            };
          });
          const remoteGoalIds = new Set(mappedGoals.map((g) => g.id));
          const pendingLocalOnlyGoals = (get().savingsGoals || []).filter(
            (g) => !remoteGoalIds.has(g.id) && pendingGoalIds.has(g.id)
          );
          if (goalsRows.length > 0 || pendingLocalOnlyGoals.length > 0 || !restoredFromSnapshot) {
            nextUpdates.savingsGoals = [...mappedGoals, ...pendingLocalOnlyGoals];
          }
        } else {
          // Offline fallback: read from local SQLite
          const localGoals = await getLocalRows('saving_challenges', userId);
          if (localGoals && localGoals.length > 0) {
            nextUpdates.savingsGoals = localGoals.map((g: any) => ({
              id: String(g.challenge_id),
              name: String(g.title || 'Savings Goal'),
              targetAmount: Number(g.target_amount) || 0,
              currentSavings: Number(g.current_amount) || 0,
              targetDate: String(g.end_date || '120'),
              category: String(g.icon || 'Emergency Fund'),
            }));
          }
        }

        if (Object.keys(nextUpdates).length > 0) {
          set(nextUpdates);
        }

        // Only allow cloud snapshot uploads after we actually confirmed a cloud snapshot read,
        // preventing offline/failed hydration on a fresh device from overwriting real cloud backups with blank defaults.
        if (snapshotRead) {
          cloudReadyUserId = userId;
        }

        if (restoredFromSnapshot || Object.keys(nextUpdates).length > 0 || (snapshotRead && hasLocalCache)) {
          persistState(get(), userId);
        }

        // Automatic currency alignment: ensure preferences are hydrated before comparing
        // so USD/EUR/GBP users never suffer a pre-hydration PHP conversion race.
        try {
          const { usePreferencesStore } = require('@/store/preferencesStore');
          const prefState = usePreferencesStore.getState();
          if (!prefState.isHydrated && typeof prefState.hydrate === 'function') {
            await prefState.hydrate();
          }
          const activeUserCurrency = usePreferencesStore.getState().currency || 'PHP';
          const storedCurrency = get().currency || 'PHP';
          if (storedCurrency !== activeUserCurrency) {
            get().convertAllMonetaryValues(storedCurrency, activeUserCurrency);
          }
        } catch (err) {
          console.warn('[GamificationStore] Currency alignment error post-hydration:', err);
        }

        // Process any queued offline actions now that connection & user are verified
        syncQueue.process().catch((err) => {
          console.warn('[GamificationStore] Error processing sync queue post-hydration:', err);
        });

        // Auto-populate Supabase relational tables if empty so all tables (transactions,
        // budgets, saving_challenges, user_investments, user_lessons, user_achievements,
        // daily_checkin_logs, savings_vault_history) contain active data in Supabase dashboard
        (async () => {
          // 1. Transactions: if remote is empty and we have local expenses, sync them
          try {
            const currentExpenses = get().loggedExpenses || [];
            if ((!txRes || (txRes.status === 'fulfilled' && (!txRes.value.data || txRes.value.data.length === 0))) && currentExpenses.length > 0) {
              const txRows = currentExpenses.map((e) => ({
                transaction_id: e.id,
                user_id: userId,
                owner_id: userId,
                type: e.type || 'expense',
                category: e.category || 'Other',
                category_id: e.category || 'Other',
                amount: Math.max(0.01, e.amount || 0),
                description: e.notes ? `${e.name} - ${e.notes}` : e.name,
                transaction_date: toISODate(e.date),
                date: toISODate(e.date),
              }));
              await supabase.from('transactions').upsert(txRows, { onConflict: 'transaction_id' });
            }
          } catch (e) {
            console.warn('[GamificationStore] Transactions auto-seed note:', e);
          }

          // 2. Budgets: if remote is empty and we have budget configured, sync them
          try {
            const currentTotal = get().totalBudget || 0;
            const currentLimits = get().categoryLimits || {};
            if (currentTotal > 0 || Object.keys(currentLimits).length > 0) {
              const currentMonth = getLocalDateString().slice(0, 7);
              const bRows = [
                {
                  user_id: userId,
                  owner_id: userId,
                  category: '__total__',
                  category_id: '__total__',
                  allocated_amount: currentTotal,
                  limit_amount: currentTotal,
                  month: currentMonth,
                  period: currentMonth,
                  updated_at: new Date().toISOString(),
                },
                ...Object.entries(currentLimits).map(([cat, limit]) => ({
                  user_id: userId,
                  owner_id: userId,
                  category: cat,
                  category_id: cat,
                  allocated_amount: limit,
                  limit_amount: limit,
                  month: currentMonth,
                  period: currentMonth,
                  updated_at: new Date().toISOString(),
                })),
              ];
              const { error: bErr } = await supabase.from('budgets').upsert(bRows, { onConflict: 'user_id,category,month' });
              if (bErr) {
                // Fallback if unique constraint has a different name: clean and insert
                await supabase.from('budgets').delete().eq('user_id', userId).eq('month', currentMonth);
                await supabase.from('budgets').insert(bRows);
              }
            }
          } catch (e) {
            console.warn('[GamificationStore] Budgets auto-seed note:', e);
          }

          // 3. Saving Challenges: if remote is empty and we have goals, sync them
          try {
            const currentGoals = get().savingsGoals || [];
            if ((!goalsRes || (goalsRes.status === 'fulfilled' && (!goalsRes.value.data || goalsRes.value.data.length === 0))) && currentGoals.length > 0) {
              const goalRows = currentGoals.map((g) => ({
                challenge_id: g.id,
                user_id: userId,
                title: g.name,
                target_amount: g.targetAmount,
                current_amount: g.currentSavings || 0,
                end_date: g.targetDate ? toISODate(g.targetDate) : null,
                icon: g.category || 'PiggyBank',
                color: '#10B981',
                is_completed: (g.currentSavings || 0) >= g.targetAmount,
                updated_at: new Date().toISOString(),
              }));
              await supabase.from('saving_challenges').upsert(goalRows, { onConflict: 'challenge_id' });
            }
          } catch (e) {
            console.warn('[GamificationStore] Saving challenges auto-seed note:', e);
          }

          // 4. User Investments: sync active portfolio allocations with tracked average buy prices
          try {
            const currentAllocations = get().portfolioAllocations || {};
            const avgPrices = get().portfolioAverageBuyPrices || {};
            const activeEntries = Object.entries(currentAllocations).filter(([, qty]) => Number(qty) > 1e-8);
            if (activeEntries.length > 0) {
              const investRows = activeEntries.map(([ticker, qty]) => ({
                user_id: userId,
                ticker,
                asset_class: ticker === 'BTC' || ticker === 'ETH' || ticker === 'SOL' ? 'crypto' : 'stock',
                quantity: qty,
                average_buy_price: avgPrices[ticker] ?? 0,
                updated_at: new Date().toISOString(),
              }));
              await supabase.from('user_investments').upsert(investRows, { onConflict: 'user_id,ticker' });
            }
          } catch (e) {
            console.warn('[GamificationStore] User investments auto-seed note:', e);
          }

          // 5. User Lessons: sync completed lessons
          try {
            const completedLessons = get().completedLessonIds || [];
            if (completedLessons.length > 0) {
              const lRows = completedLessons.map((lId) => ({
                user_id: userId,
                lesson_id: lId,
                completed_at: new Date().toISOString(),
              }));
              await supabase.from('user_lessons').upsert(lRows, { onConflict: 'user_id,lesson_id' });
            }
          } catch (e) {
            console.warn('[GamificationStore] User lessons auto-seed note:', e);
          }

          // 6. User Achievements: sync only genuinely unlocked badges (never fabricate starter badges)
          try {
            const achievements = get().achievements || [];
            const unlocked = achievements.filter((a) => Boolean(a.unlockedAt));
            if (unlocked.length > 0) {
              const achRows = unlocked.map((a) => ({
                user_id: userId,
                achievement_id: a.id,
                unlocked_at: a.unlockedAt || new Date().toISOString(),
              }));
              await supabase.from('user_achievements').upsert(achRows, { onConflict: 'user_id,achievement_id' });
            }
          } catch (e) {
            console.warn('[GamificationStore] User achievements auto-seed note:', e);
          }

          // 7. Daily Check-in Logs: sync ONLY if the user actually claimed a reward
          try {
            const lastClaim = get().lastClaimedRewardDate;
            if (lastClaim) {
              const streakCount = get().streakDays || 1;
              const dayInCycle = get().lastClaimedDay || ((streakCount - 1) % 7) + 1;
              const xpReward = dayInCycle * 10;
              const cashReward = dayInCycle === 7 ? 2000 : dayInCycle === 3 ? 500 : 0;
              await supabase.from('daily_checkin_logs').upsert(
                [
                  {
                    user_id: userId,
                    checkin_date: toISODate(lastClaim),
                    streak_count: streakCount,
                    day_in_cycle: dayInCycle,
                    xp_reward: xpReward,
                    cash_reward: cashReward,
                    claimed_at: new Date().toISOString(),
                  },
                ],
                { onConflict: 'user_id,checkin_date' }
              );
            }
          } catch (e) {
            console.warn('[GamificationStore] Daily checkin logs auto-seed note:', e);
          }

          // 8. Savings Vault History: idempotent upsert by record UUID (never duplicates on relaunch)
          try {
            const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
            const records = (get().savingsRecords || []).filter(
              (r) =>
                r.amount > 0 &&
                r.source !== 'withdrawal' &&
                typeof r.id === 'string' &&
                uuidRegex.test(r.id)
            );
            if (records.length > 0) {
              const vaultRows = records.map((r) => ({
                id: r.id,
                user_id: userId,
                amount: r.amount,
                cycle: r.cycle || 'monthly',
                note: r.note || 'Unspent allowance rollover',
                source: r.source || 'rollover',
                transaction_id:
                  r.transactionId && uuidRegex.test(r.transactionId) ? r.transactionId : null,
                rolled_over_at: r.createdAtISO || new Date().toISOString(),
              }));
              await supabase.from('savings_vault_history').upsert(vaultRows, { onConflict: 'id' });
            }
          } catch (e) {
            console.warn('[GamificationStore] Savings vault history auto-seed note:', e);
          }
        })();
      }
    } catch (e) {
      console.warn('[GamificationStore] Failed to hydrate gamification state:', e);
    }
  };

  activeHydratingUserId = targetUserId;
  activeHydrationPromise = runHydration();
  try {
    await activeHydrationPromise;
  } finally {
    activeHydrationPromise = null;
    activeHydratingUserId = undefined;
  }
},
}));

/**
 * Converts a persisted snapshot (local cache or cloud backup) into store data,
 * applying schema migrations and the guest midnight reset.
 */
function buildStateFromSnapshot(
  raw: Record<string, any>,
  isGuestMode: boolean,
  todayISO: string
): GamificationDataState {
  const parsed = { ...raw };
  const version = parsed._version || 1;

  // Schema migrations for older versions
  if (version < CURRENT_GAMIFICATION_VERSION) {
    if (!Array.isArray(parsed.loggedExpenses)) parsed.loggedExpenses = [];
    if (!Array.isArray(parsed.savingsGoals)) parsed.savingsGoals = [];
    if (!Array.isArray(parsed.savingsRecords)) parsed.savingsRecords = [];
    if (!Array.isArray(parsed.achievements)) parsed.achievements = [];
    if (!Array.isArray(parsed.completedLessonIds)) parsed.completedLessonIds = [];
    if (typeof parsed.unspentSavingsVault !== 'number') parsed.unspentSavingsVault = 0;
    if (typeof parsed.virtualBalance !== 'number') parsed.virtualBalance = 0;
    if (!parsed.portfolioAllocations || typeof parsed.portfolioAllocations !== 'object') {
      parsed.portfolioAllocations = {};
    }
    if (!parsed.categoryLimits || typeof parsed.categoryLimits !== 'object') {
      parsed.categoryLimits = {};
    }
  }

  let effectiveExpenses: Expense[] = parsed.loggedExpenses ?? [];
  let guestSessionDate = parsed.guestSessionDate || parsed.lastActiveDate || todayISO;

  if (isGuestMode) {
    if (guestSessionDate !== todayISO) {
      guestSessionDate = todayISO;
    }
  }

  const xpVal = parsed.xp ?? 45;
  const computedLevel = calculateLevelFromXP(xpVal);
  const storedLevel = parsed.level ?? 1;
  const effectiveLevel = Math.max(storedLevel, computedLevel);
  const pendingLevelUp = computedLevel > storedLevel ? computedLevel : null;

  const rawSelectedCategories: string[] = Array.isArray(parsed.selectedCategories)
    ? parsed.selectedCategories
    : [];
  const normalizedSelectedCategories = Array.from(
    new Set(
      rawSelectedCategories
        .filter((cat) => cat !== 'School' && cat !== 'Bills')
        .map((cat) => (cat === 'Shopping' ? 'Miscellaneous' : cat))
    )
  );
  const rawCategoryLimits: Record<string, number> =
    parsed.categoryLimits && typeof parsed.categoryLimits === 'object' ? parsed.categoryLimits : {};
  const normalizedCategoryLimits: Record<string, number> = {};
  Object.entries(rawCategoryLimits).forEach(([cat, lim]) => {
    if (cat === 'School' || cat === 'Bills') return;
    const mapped = cat === 'Shopping' ? 'Miscellaneous' : cat;
    normalizedCategoryLimits[mapped] = (normalizedCategoryLimits[mapped] || 0) + (Number(lim) || 0);
  });

  return {
    xp: xpVal,
    level: effectiveLevel,
    pendingLevelUp,
    streakDays: parsed.streakDays ?? 1,
    lastActiveDate: parsed.lastActiveDate ?? null,
    lastClaimedRewardDate: parsed.lastClaimedRewardDate ?? null,
    lastClaimedDay: parsed.lastClaimedDay !== undefined ? Number(parsed.lastClaimedDay) : undefined,
    dailyLoginCycleStartDate: parsed.dailyLoginCycleStartDate ?? null,
    dailyLoginClaimedDays: Array.isArray(parsed.dailyLoginClaimedDays)
      ? parsed.dailyLoginClaimedDays.map(Number).filter((d: number) => d >= 1 && d <= DAILY_LOGIN_CYCLE_LENGTH)
      : [],
    achievements: parsed.achievements ?? [],
    budgetingScore: parsed.budgetingScore ?? 0,
    learningScore: parsed.learningScore ?? 0,
    savingScore: parsed.savingScore ?? 0,
    investingScore: parsed.investingScore ?? 0,
    customAvatar: parsed.customAvatar ?? 'Budget Beginner',
    isBudgetSetupComplete: parsed.isBudgetSetupComplete ?? false,
    budgetType: parsed.budgetType ?? null,
    totalBudget: parsed.totalBudget ?? 0,
    selectedCategories: normalizedSelectedCategories,
    categoryLimits: normalizedCategoryLimits,
    loggedExpenses: effectiveExpenses,
    recurringSchedules: Array.isArray(parsed.recurringSchedules) ? parsed.recurringSchedules : [],
    savingsGoals: parsed.savingsGoals ?? [],
    unspentSavingsVault: parsed.unspentSavingsVault ?? 0,
    savingsRecords: parsed.savingsRecords ?? [],
    virtualBalance: parsed.virtualBalance ?? 0,
    portfolioAllocations: parsed.portfolioAllocations ?? {},
    portfolioAverageBuyPrices:
      parsed.portfolioAverageBuyPrices && typeof parsed.portfolioAverageBuyPrices === 'object'
        ? parsed.portfolioAverageBuyPrices
        : {},
    investmentOrders: Array.isArray(parsed.investmentOrders) ? parsed.investmentOrders : [],
    customCategories: Array.isArray(parsed.customCategories)
      ? parsed.customCategories.filter((c: unknown): c is string => typeof c === 'string' && c.trim().length > 0)
      : [],
    preAssessment:
      parsed.preAssessment && typeof parsed.preAssessment === 'object'
        ? parsed.preAssessment
        : null,
    postAssessment:
      parsed.postAssessment && typeof parsed.postAssessment === 'object'
        ? parsed.postAssessment
        : null,
    riskProfile: parsed.riskProfile ?? null,
    spareChangeAccumulated: parsed.spareChangeAccumulated ?? 0,
    completedLessonIds: parsed.completedLessonIds ?? [],
    lastDividendClaimDates: parsed.lastDividendClaimDates ?? {},
    lastRolloverCycleKey: parsed.lastRolloverCycleKey ?? null,
    guestSessionDate,
    currency: parsed.currency ?? 'PHP',
  };
}

// ── Automatic 12 Midnight Guest Reset Scheduler ──────────────────────
let midnightTimer: ReturnType<typeof setTimeout> | null = null;
let gamificationAppStateSub: { remove: () => void } | null = null;

function scheduleMidnightCheck() {
  if (midnightTimer) {
    clearTimeout(midnightTimer);
    midnightTimer = null;
  }
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  const msUntilMidnight = Math.max(1000, nextMidnight.getTime() - now.getTime());

  midnightTimer = setTimeout(() => {
    useGamificationStore.getState().checkMidnightGuestReset();
    scheduleMidnightCheck();
  }, msUntilMidnight);
  // Allow Node/Jest processes to exit cleanly without keeping the event loop alive
  if (typeof (midnightTimer as unknown as { unref?: () => void }).unref === 'function') {
    (midnightTimer as unknown as { unref: () => void }).unref();
  }
}

scheduleMidnightCheck();

// Listen to foreground resume so if device slept through midnight, guest resets immediately,
// and any pending offline changes or cloud snapshot sync immediately upon reconnecting / returning to app.
// On background, push any pending cloud backup so it isn't lost if the app is killed.
gamificationAppStateSub = AppState.addEventListener('change', (nextAppState) => {
  if (nextAppState === 'active') {
    useGamificationStore.getState().checkMidnightGuestReset();
    useGamificationStore.getState().checkAndUpdateStreak();
    useGamificationStore.getState().processDueRecurringTransactions();
    flushCloudSnapshot().catch((err) => console.warn('[GamificationStore] Active snapshot flush error:', err));
    syncQueue.process().catch((err) => console.warn('[GamificationStore] Active syncQueue error:', err));
  } else if (nextAppState === 'background') {
    flushPersistState().catch((err) => console.warn('[GamificationStore] Background persist flush error:', err));
    flushCloudSnapshot().catch((err) => console.warn('[GamificationStore] Background snapshot flush error:', err));
  }
});

/** Disposes module-level timers and AppState listeners (useful for tests & clean teardown). */
export function disposeGamificationListeners(): void {
  if (midnightTimer) {
    clearTimeout(midnightTimer);
    midnightTimer = null;
  }
  if (gamificationAppStateSub) {
    gamificationAppStateSub.remove();
    gamificationAppStateSub = null;
  }
}

