import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { runInTransaction } from '../src/db/database';
import { usePreferencesStore } from '../src/store/preferencesStore';
import { useExchangeRateStore } from '../src/store/exchangeRateStore';
import {
  ALL_ACHIEVEMENTS,
  DEFAULT_GAMIFICATION_DATA,
  TRADE_SPREAD_PCT,
  computeBudgetingScore,
  getDaysDifference,
  getLocalDateString,
  isThisMonthDate,
  useGamificationStore,
} from '../src/store/gamificationStore';
import { sendGuardianReport } from '../src/utils/guardianReport';
import { useAuthStore } from '../src/store/authStore';
import { supabase } from '../src/utils/supabase';
import { syncQueue } from '../src/utils/syncQueue';

describe('High Severity Bug Regression Suite (H-01 to H-15)', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    useGamificationStore.setState({
      ...DEFAULT_GAMIFICATION_DATA,
      isBudgetSetupComplete: true,
      budgetType: 'daily',
      totalBudget: 1000,
      loggedExpenses: [],
      recurringSchedules: [],
      savingsGoals: [],
      unspentSavingsVault: 0,
      savingsRecords: [],
      virtualBalance: 5000,
      portfolioAllocations: {},
      portfolioAverageBuyPrices: {},
      achievements: [],
      completedLessonIds: [],
      streakDays: 1,
      lastActiveDate: null,
      lastClaimedRewardDate: null,
      lastClaimedDay: undefined,
      currency: 'PHP',
    });
  });

  test('H-01: runInTransaction passes txn handle on native and avoids withExclusiveTransactionAsync on web', async () => {
    const txnHandle = { execAsync: jest.fn(), runAsync: jest.fn() };
    const mockDb = {
      withExclusiveTransactionAsync: jest.fn(async (cb: (txn: unknown) => Promise<void>) => cb(txnHandle)),
      withTransactionAsync: jest.fn(async (cb: () => Promise<void>) => cb()),
    };

    const originalOS = Platform.OS;
    try {
      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      let receivedConn: unknown = null;
      await runInTransaction(mockDb as never, async (conn) => {
        receivedConn = conn;
      });
      expect(mockDb.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
      expect(receivedConn).toBe(txnHandle);

      Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
      let webConn: unknown = null;
      await runInTransaction(mockDb as never, async (conn) => {
        webConn = conn;
      });
      expect(mockDb.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
      expect(mockDb.withTransactionAsync).toHaveBeenCalledTimes(1);
      expect(webConn).toBe(mockDb);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    }
  });

  test('H-02: getDaysDifference returns null for invalid dates, blocks 1-day rollback, and avoids double streak increment', () => {
    expect(getDaysDifference(null, '2026-06-10')).toBeNull();
    expect(getDaysDifference('not-a-date', '2026-06-10')).toBeNull();
    expect(getDaysDifference('2026-06-11', '2026-06-10')).toBe(-1);

    const today = getLocalDateString();
    const tomorrowDate = new Date();
    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
    const tomorrow = getLocalDateString(tomorrowDate);

    // 1-day clock rollback: lastClaimedRewardDate is tomorrow -> claim must be rejected!
    useGamificationStore.setState({
      lastClaimedRewardDate: tomorrow,
      lastClaimedDay: 2,
      streakDays: 2,
    });
    const rollbackRes = useGamificationStore.getState().claimDailyReward();
    expect(rollbackRes.success).toBe(false);
    expect(useGamificationStore.getState().streakDays).toBe(2);

    // Consecutive day after checkAndUpdateStreak already updated today -> streak must not double-increment
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = getLocalDateString(yesterdayDate);
    useGamificationStore.setState({
      streakDays: 3, // already incremented from 2 -> 3 by checkAndUpdateStreak today
      lastActiveDate: today,
      lastClaimedRewardDate: yesterday,
      lastClaimedDay: 2,
    });
    const claimRes = useGamificationStore.getState().claimDailyReward();
    expect(claimRes.success).toBe(true);
    expect(claimRes.day).toBe(3);
    expect(useGamificationStore.getState().streakDays).toBe(3); // stays 3, not 4!
  });

  test('H-03: addExpense and deleteExpense use cycle-scoped spending and deterministic budgetingScore', () => {
    // Seed an old historical expense from last year that exceeds daily totalBudget (1000)
    useGamificationStore.setState({
      budgetType: 'daily',
      totalBudget: 1000,
      loggedExpenses: [
        {
          id: 'old-1',
          name: 'Last Year Tuition',
          category: 'School',
          amount: 5000,
          date: '2025-01-15',
          type: 'expense',
        },
      ],
      budgetingScore: 50,
    });

    // Adding a small expense today (200 / 1000 = 20% of daily cycle) should yield high score (95), not overspent!
    useGamificationStore.getState().addExpense('Coffee', 'Food', 200);
    expect(useGamificationStore.getState().budgetingScore).toBe(computeBudgetingScore(1000, 200));
    expect(useGamificationStore.getState().budgetingScore).toBe(95);

    // Deleting an expense repeatedly cannot farm score above deterministic utilization value
    const addedId = useGamificationStore.getState().loggedExpenses[0].id;
    useGamificationStore.getState().deleteExpense(addedId);
    expect(useGamificationStore.getState().budgetingScore).toBe(95);
  });

  test('H-04: isThisMonthDate excludes previous-month dates even within the past 7 days', () => {
    jest.useFakeTimers();
    try {
      // Simulate the 2nd day of May 2026
      jest.setSystemTime(new Date(2026, 4, 2, 10, 0, 0));
      expect(isThisMonthDate('2026-05-01')).toBe(true);
      expect(isThisMonthDate('2026-04-30')).toBe(false);
      expect(isThisMonthDate('2026-04-28')).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  test('H-05: preferencesStore exposes isHydrated and convertAllMonetaryValues converts recurringSchedules & avgBuyPrices', async () => {
    await usePreferencesStore.getState().hydrate();
    expect(usePreferencesStore.getState().isHydrated).toBe(true);

    useExchangeRateStore.setState({
      data: {
        ...useExchangeRateStore.getState().data,
        rates: { USD: 1, PHP: 50, EUR: 0.9, GBP: 0.8 },
      },
    });

    useGamificationStore.setState({
      currency: 'PHP',
      totalBudget: 5000,
      recurringSchedules: [
        {
          id: 'sched-1',
          name: 'Weekly Baon',
          category: 'Allowance',
          amount: 1000,
          type: 'income',
          frequency: 'weekly',
          nextDueDate: getLocalDateString(),
          isActive: true,
          createdAt: new Date().toISOString(),
        },
      ],
      portfolioAverageBuyPrices: { LITE: 100 },
    });

    useGamificationStore.getState().convertAllMonetaryValues('PHP', 'USD');

    const after = useGamificationStore.getState();
    expect(after.currency).toBe('USD');
    expect(after.totalBudget).toBeCloseTo(100, 1);
    expect(after.recurringSchedules[0].amount).toBeCloseTo(20, 1);
    expect(after.portfolioAverageBuyPrices?.LITE).toBeCloseTo(2, 1);
  });

  test('H-06: contributeToSavingsGoal rejects contributions to an already-completed goal without deducting budget', () => {
    useGamificationStore.getState().addSavingsGoal('Headphones', 500, '30', 'Tech');
    const goalId = useGamificationStore.getState().savingsGoals[0].id;

    expect(useGamificationStore.getState().contributeToSavingsGoal(goalId, 500)).toBe(true);
    expect(useGamificationStore.getState().savingsGoals[0].currentSavings).toBe(500);
    expect(useGamificationStore.getState().loggedExpenses).toHaveLength(1);

    // Second contribution to already-completed goal must fail and log NO extra expense
    expect(useGamificationStore.getState().contributeToSavingsGoal(goalId, 200)).toBe(false);
    expect(useGamificationStore.getState().savingsGoals[0].currentSavings).toBe(500);
    expect(useGamificationStore.getState().loggedExpenses).toHaveLength(1);
  });

  test('H-07: tradeAssetSim preserves weighted average buy price on partial sell and prunes float dust on exit', () => {
    // Buy 2 units at 100, then 2 units at 200
    expect(useGamificationStore.getState().tradeAssetSim('LITE', 'buy', 2, 100)).toBe(true);
    expect(useGamificationStore.getState().tradeAssetSim('LITE', 'buy', 2, 200)).toBe(true);

    const expectedAvg =
      Math.round((((2 * 100 * (1 + TRADE_SPREAD_PCT) + 2 * 200 * (1 + TRADE_SPREAD_PCT)) / 4) * 10000)) / 10000;
    expect(useGamificationStore.getState().portfolioAverageBuyPrices?.LITE).toBeCloseTo(expectedAvg, 3);

    // Partial sell of 1 unit at 300 must NOT clobber average_buy_price to 300
    expect(useGamificationStore.getState().tradeAssetSim('LITE', 'sell', 1, 300)).toBe(true);
    expect(useGamificationStore.getState().portfolioAllocations.LITE).toBeCloseTo(3, 6);
    expect(useGamificationStore.getState().portfolioAverageBuyPrices?.LITE).toBeCloseTo(expectedAvg, 3);

    // Selling 2.999999999 leaves < 1e-8 dust -> must prune the position completely
    expect(useGamificationStore.getState().tradeAssetSim('LITE', 'sell', 2.999999999, 300)).toBe(true);
    expect(useGamificationStore.getState().portfolioAllocations.LITE).toBeUndefined();
    expect(useGamificationStore.getState().portfolioAverageBuyPrices?.LITE).toBeUndefined();
  });

  test('H-08: sendGuardianReport counts achievements using unlockedAt instead of non-existent unlocked flag', async () => {
    const insertMock = jest.fn().mockResolvedValue({ error: null });
    const fromSpy = jest.spyOn(supabase, 'from').mockReturnValue({ insert: insertMock } as never);

    useAuthStore.setState({
      user: { id: 'user-report-1', email: 'student@test.com', name: 'Student' },
      isAuthenticated: true,
    });
    useGamificationStore.setState({
      achievements: [
        { ...ALL_ACHIEVEMENTS[0], unlockedAt: new Date().toISOString() },
        { ...ALL_ACHIEVEMENTS[1], unlockedAt: new Date().toISOString() },
      ],
    });

    await sendGuardianReport('parent@example.com');

    expect(insertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'user-report-1',
        badges_count: 2,
      })
    );
    fromSpy.mockRestore();
  });

  test('H-09: completeLesson enqueues quiz_attempts with boolean passed: true', async () => {
    const sessionSpy = jest.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: { user: { id: 'user-quiz-1' } } as never },
      error: null,
    });
    const enqueueSpy = jest.spyOn(syncQueue, 'enqueue').mockResolvedValue();

    useGamificationStore.getState().completeLesson('Budgeting Basics', 'lesson_budget_1');
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(enqueueSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        table: 'quiz_attempts',
        payload: expect.objectContaining({
          lesson_id: 'lesson_budget_1',
          passed: true,
        }),
      })
    );

    sessionSpy.mockRestore();
    enqueueSpy.mockRestore();
  });
});
