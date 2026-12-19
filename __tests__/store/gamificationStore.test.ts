import {
  getUserStorageKey,
  generateUUID,
  toISODate,
  getLocalDateString,
  getDaysDifference,
  format12HourTime,
  parseExpenseDate,
  isTodayDate,
  isThisWeekDate,
  isThisMonthDate,
  calculateLevelFromXP,
  getLevelProgress,
  applyXpGain,
  getCycleMetrics,
  getDailyLoginStatus,
  DAILY_LOGIN_REWARDS,
  TRADE_SPREAD_PCT,
  useGamificationStore,
  LEVEL_THRESHOLDS,
} from '../../src/store/gamificationStore';

describe('gamificationStore and business logic', () => {
  describe('getUserStorageKey', () => {
    test('getUserStorageKey with null or undefined returns guest storage key', () => {
      expect(getUserStorageKey(null)).toBe('cbudget_gamification_state_guest');
      expect(getUserStorageKey(undefined)).toBe('cbudget_gamification_state_guest');
    });

    test('getUserStorageKey with guest string returns guest storage key', () => {
      expect(getUserStorageKey('guest')).toBe('cbudget_gamification_state_guest');
    });

    test('getUserStorageKey with authenticated user id returns user-specific storage key', () => {
      expect(getUserStorageKey('user_abc123')).toBe('cbudget_gamification_state_user_abc123');
    });
  });

  describe('generateUUID', () => {
    test('generateUUID returns standard RFC4122 v4 UUID format', () => {
      const uuid = generateUUID();
      expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    });
  });

  describe('toISODate and getLocalDateString', () => {
    test('toISODate with undefined returns today in YYYY-MM-DD format', () => {
      const today = getLocalDateString();
      expect(toISODate(undefined)).toBe(today);
    });

    test('toISODate with strict YYYY-MM-DD date preserves format', () => {
      expect(toISODate('2026-05-18')).toBe('2026-05-18');
    });

    test('toISODate with formatted string converts to YYYY-MM-DD', () => {
      const iso = toISODate('Dec 25, 2026');
      expect(iso).toBe('2026-12-25');
    });

    test('getLocalDateString custom date formats correctly with zero padding', () => {
      const testDate = new Date(2026, 3, 5); // April 5, 2026
      expect(getLocalDateString(testDate)).toBe('2026-04-05');
    });
  });

  describe('getDaysDifference', () => {
    test('getDaysDifference with missing date arguments returns null', () => {
      expect(getDaysDifference(null, '2026-04-10')).toBeNull();
      expect(getDaysDifference('2026-04-10', null)).toBeNull();
      expect(getDaysDifference(undefined, undefined)).toBeNull();
    });

    test('getDaysDifference with invalid date format returns null', () => {
      expect(getDaysDifference('invalid', '2026-04-10')).toBeNull();
    });

    test('getDaysDifference same dates returns 0', () => {
      expect(getDaysDifference('2026-04-10', '2026-04-10')).toBe(0);
    });

    test('getDaysDifference consecutive dates returns 1', () => {
      expect(getDaysDifference('2026-04-10', '2026-04-11')).toBe(1);
    });

    test('getDaysDifference month boundary returns correct difference', () => {
      expect(getDaysDifference('2026-04-30', '2026-05-01')).toBe(1);
    });
  });

  describe('format12HourTime', () => {
    test('format12HourTime morning time formats with AM and leading zeros', () => {
      const d = new Date(2026, 0, 1, 9, 5);
      expect(format12HourTime(d)).toBe('09:05 AM');
    });

    test('format12HourTime noon time formats to 12 PM', () => {
      const d = new Date(2026, 0, 1, 12, 0);
      expect(format12HourTime(d)).toBe('12:00 PM');
    });

    test('format12HourTime midnight time formats to 12 AM', () => {
      const d = new Date(2026, 0, 1, 0, 0);
      expect(format12HourTime(d)).toBe('12:00 AM');
    });

    test('format12HourTime afternoon time formats with PM', () => {
      const d = new Date(2026, 0, 1, 15, 30);
      expect(format12HourTime(d)).toBe('03:30 PM');
    });
  });

  describe('parseExpenseDate, isTodayDate, isThisWeekDate, isThisMonthDate', () => {
    test('parseExpenseDate ISO date parses correctly to local Date', () => {
      const d = parseExpenseDate('2026-08-15');
      expect(d.getFullYear()).toBe(2026);
      expect(d.getMonth()).toBe(7); // 0-indexed August
      expect(d.getDate()).toBe(15);
    });

    test('parseExpenseDate empty string returns current date', () => {
      const d = parseExpenseDate('');
      expect(d).toBeInstanceOf(Date);
    });

    test('isTodayDate today ISO string returns true', () => {
      const todayISO = getLocalDateString();
      expect(isTodayDate(todayISO)).toBe(true);
    });

    test('isTodayDate past date returns false', () => {
      expect(isTodayDate('2020-01-01')).toBe(false);
    });

    test('isThisWeekDate today returns true', () => {
      const todayISO = getLocalDateString();
      expect(isThisWeekDate(todayISO)).toBe(true);
    });

    test('isThisWeekDate date 30 days ago returns false', () => {
      expect(isThisWeekDate('2020-01-01')).toBe(false);
    });

    test('isThisMonthDate current month returns true', () => {
      const now = new Date();
      const thisMonth = getLocalDateString(now);
      expect(isThisMonthDate(thisMonth)).toBe(true);
    });

    test('isThisMonthDate past year returns false', () => {
      expect(isThisMonthDate('2020-01-01')).toBe(false);
    });
  });

  describe('calculateLevelFromXP', () => {
    test('calculateLevelFromXP boundary values across all 14 thresholds', () => {
      // Level 1: 0 - 99 XP
      expect(calculateLevelFromXP(-10)).toBe(1);
      expect(calculateLevelFromXP(0)).toBe(1);
      expect(calculateLevelFromXP(99)).toBe(1);

      // Level 2: 100 - 199 XP
      expect(calculateLevelFromXP(100)).toBe(2);
      expect(calculateLevelFromXP(199)).toBe(2);

      // Level 3: 200 - 299 XP
      expect(calculateLevelFromXP(200)).toBe(3);

      // Level 5: 450 XP
      expect(calculateLevelFromXP(450)).toBe(5);

      // Level 14: 5000+ XP
      expect(calculateLevelFromXP(5000)).toBe(14);
      expect(calculateLevelFromXP(50000)).toBe(14);
    });
  });

  describe('getLevelProgress', () => {
    test('getLevelProgress 0 XP returns level 1 with 0 progressRatio', () => {
      const progress = getLevelProgress(0);
      expect(progress.level).toBe(1);
      expect(progress.currentFloor).toBe(0);
      expect(progress.nextCeil).toBe(100);
      expect(progress.xpInLevel).toBe(0);
      expect(progress.progressRatio).toBe(0);
    });

    test('getLevelProgress 50 XP in level 1 returns 0.5 progressRatio', () => {
      const progress = getLevelProgress(50);
      expect(progress.level).toBe(1);
      expect(progress.xpInLevel).toBe(50);
      expect(progress.progressRatio).toBe(0.5);
    });

    test('getLevelProgress boundary at exact threshold returns 0 progressRatio for new level', () => {
      const progress = getLevelProgress(100);
      expect(progress.level).toBe(2);
      expect(progress.currentFloor).toBe(100);
      expect(progress.nextCeil).toBe(200);
      expect(progress.xpInLevel).toBe(0);
      expect(progress.progressRatio).toBe(0);
    });
  });

  describe('applyXpGain', () => {
    test('applyXpGain within same level increases XP without level up', () => {
      const state = { xp: 20, level: 1, pendingLevelUp: null };
      const next = applyXpGain(state, 30);
      expect(next.xp).toBe(50);
      expect(next.level).toBe(1);
      expect(next.pendingLevelUp).toBeNull();
    });

    test('applyXpGain crossing threshold triggers level up and sets pendingLevelUp', () => {
      const state = { xp: 80, level: 1, pendingLevelUp: null };
      const next = applyXpGain(state, 30); // 110 XP -> level 2
      expect(next.xp).toBe(110);
      expect(next.level).toBe(2);
      expect(next.pendingLevelUp).toBe(2);
    });
  });

  describe('getCycleMetrics', () => {
    test('getCycleMetrics computes netSpent and balance accurately for daily cycle', () => {
      const today = getLocalDateString();
      const state = {
        totalBudget: 500,
        budgetType: 'daily' as const,
        loggedExpenses: [
          { id: '1', name: 'Lunch', category: 'Food', amount: 150, date: today, type: 'expense' as const },
          { id: '2', name: 'Snack', category: 'Food', amount: 50, date: today, type: 'expense' as const },
          { id: '3', name: 'Side gig', category: 'Income', amount: 100, date: today, type: 'income' as const },
        ],
      };

      const metrics = getCycleMetrics(state, 'PHP');
      expect(metrics.cycle).toBe('daily');
      expect(metrics.limit).toBe(500);
      expect(metrics.spent).toBe(200); // 150 + 50
      expect(metrics.income).toBe(100);
      expect(metrics.netSpent).toBe(100); // 200 - 100
      expect(metrics.balance).toBe(400); // 500 - 200 + 100
    });

    test('getCycleMetrics empty expenses returns 0 spent and full limit balance', () => {
      const state = {
        totalBudget: 1000,
        budgetType: 'weekly' as const,
        loggedExpenses: [],
      };

      const metrics = getCycleMetrics(state, 'PHP');
      expect(metrics.spent).toBe(0);
      expect(metrics.income).toBe(0);
      expect(metrics.netSpent).toBe(0);
      expect(metrics.balance).toBe(1000);
    });

    test('getCycleMetrics overspending clamps balance to 0 and does not return negative balance', () => {
      const today = getLocalDateString();
      const state = {
        totalBudget: 200,
        budgetType: 'daily' as const,
        loggedExpenses: [
          { id: '1', name: 'Shopping', category: 'Shopping', amount: 350, date: today, type: 'expense' as const },
        ],
      };

      const metrics = getCycleMetrics(state, 'PHP');
      expect(metrics.spent).toBe(350);
      expect(metrics.balance).toBe(0);
      expect(metrics.netSpent).toBe(350);
    });

    test('getCycleMetrics with 0 totalBudget starts at 0 balance and 0 limit', () => {
      const monthlyState = {
        totalBudget: 0,
        budgetType: null,
        loggedExpenses: [],
      };
      const monthlyMetrics = getCycleMetrics(monthlyState, 'PHP');
      expect(monthlyMetrics.limit).toBe(0);
      expect(monthlyMetrics.balance).toBe(0);

      const dailyState = {
        totalBudget: 0,
        budgetType: 'daily' as const,
        loggedExpenses: [],
      };
      const dailyMetrics = getCycleMetrics(dailyState, 'PHP');
      expect(dailyMetrics.limit).toBe(0);
      expect(dailyMetrics.balance).toBe(0);
    });

    test('getCycleMetrics with 0 totalBudget reflects logged income in balance', () => {
      const today = getLocalDateString();
      const state = {
        totalBudget: 0,
        budgetType: 'monthly' as const,
        loggedExpenses: [
          { id: '1', name: 'Allowance', category: 'Income', amount: 750, date: today, type: 'income' as const },
        ],
      };

      const metrics = getCycleMetrics(state, 'PHP');
      expect(metrics.limit).toBe(0);
      expect(metrics.balance).toBe(750);
    });

    test('getCycleMetrics does not double-count recurring Allowance income on top of budget limit', () => {
      const today = getLocalDateString();
      const state = {
        totalBudget: 1000,
        budgetType: 'weekly' as const,
        loggedExpenses: [
          { id: '1', name: 'Weekly Allowance', category: 'Allowance', amount: 1000, date: today, type: 'income' as const },
          { id: '2', name: 'Transportation', category: 'Transportation', amount: 100, date: today, type: 'expense' as const },
        ],
      };

      const metrics = getCycleMetrics(state, 'PHP');
      expect(metrics.limit).toBe(1000);
      expect(metrics.effectiveBudget).toBe(1000);
      expect(metrics.spent).toBe(100);
      expect(metrics.balance).toBe(900);
    });

    test('getCycleMetrics expands effectiveBudget and balance when Pocket Money is logged', () => {
      const today = getLocalDateString();
      const state = {
        totalBudget: 1000,
        budgetType: 'weekly' as const,
        loggedExpenses: [
          { id: '1', name: 'Pocket Money', category: 'Pocket Money', amount: 500, date: today, type: 'income' as const },
          { id: '2', name: 'Lunch', category: 'Food', amount: 200, date: today, type: 'expense' as const },
        ],
      };

      const metrics = getCycleMetrics(state, 'PHP');
      expect(metrics.limit).toBe(1000);
      expect(metrics.effectiveBudget).toBe(1500);
      expect(metrics.spent).toBe(200);
      expect(metrics.balance).toBe(1300);
      // Recommended split 40/25/20/15 adjusts to effectiveBudget (1500)
      expect(Math.round(metrics.effectiveBudget * 0.4)).toBe(600);
      expect(Math.round(metrics.effectiveBudget * 0.25)).toBe(375);
      expect(Math.round(metrics.effectiveBudget * 0.2)).toBe(300);
      expect(Math.round(metrics.effectiveBudget * 0.15)).toBe(225);
    });

    test('getCycleMetrics carries unspent Pocket Money forward across days on daily cycle', () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayISO = getLocalDateString(yesterday);

      const state = {
        totalBudget: 1000,
        budgetType: 'daily' as const,
        loggedExpenses: [
          { id: '1', name: 'Weekly Allowance', category: 'Allowance', amount: 1000, date: yesterdayISO, type: 'income' as const },
          { id: '2', name: 'Pocket Money', category: 'Pocket Money', amount: 5000, date: yesterdayISO, type: 'income' as const },
          { id: '3', name: 'Transportation', category: 'Transportation', amount: 100, date: yesterdayISO, type: 'expense' as const },
        ],
      };

      const metrics = getCycleMetrics(state, 'PHP');
      expect(metrics.carryoverPocketMoney).toBe(4900);
      expect(metrics.effectiveBudget).toBe(5900);
      expect(metrics.spent).toBe(0);
      expect(metrics.balance).toBe(5900);
    });

    test('getCycleMetrics prior expenses before Pocket Money do not reduce future Pocket Money carryover', () => {
      const twoDaysAgo = new Date();
      twoDaysAgo.setDate(twoDaysAgo.getDate() - 2);
      const twoDaysAgoISO = getLocalDateString(twoDaysAgo);

      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayISO = getLocalDateString(yesterday);

      const state = {
        totalBudget: 1000,
        budgetType: 'daily' as const,
        loggedExpenses: [
          { id: 'old-exp', name: 'Old Lunch', category: 'Food', amount: 800, date: twoDaysAgoISO, type: 'expense' as const },
          { id: 'pm', name: 'Pocket Money', category: 'Pocket Money', amount: 5000, date: yesterdayISO, type: 'income' as const },
          { id: 'y-exp', name: 'Jeepney', category: 'Transportation', amount: 100, date: yesterdayISO, type: 'expense' as const },
        ],
      };

      const metrics = getCycleMetrics(state, 'PHP');
      expect(metrics.carryoverPocketMoney).toBe(4900);
      expect(metrics.balance).toBe(5900);
    });

    test('getCycleMetrics deducts manual Savings transfers from carried-over Pocket Money to prevent double-counting', () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayISO = getLocalDateString(yesterday);

      const state = {
        totalBudget: 1000,
        budgetType: 'daily' as const,
        loggedExpenses: [
          { id: 'pm', name: 'Pocket Money', category: 'Pocket Money', amount: 5000, date: yesterdayISO, type: 'income' as const },
          { id: 'sav', name: 'Saved to Vault', category: 'Savings', amount: 2000, date: yesterdayISO, type: 'expense' as const },
        ],
      };

      const metrics = getCycleMetrics(state, 'PHP');
      expect(metrics.carryoverPocketMoney).toBe(3000);
      expect(metrics.effectiveBudget).toBe(4000);
      expect(metrics.balance).toBe(4000);
    });
  });

  describe('Daily Login decoupled from Streak, skipped days, and XP-only rewards', () => {
    test('getDailyLoginStatus marks missed day as skipped and advances to current calendar day', () => {
      const status = getDailyLoginStatus(
        {
          dailyLoginCycleStartDate: '2026-12-01',
          dailyLoginClaimedDays: [1],
          lastClaimedRewardDate: '2026-12-01',
          lastClaimedDay: 1,
        },
        '2026-12-03'
      );

      expect(status.currentDayInCycle).toBe(3);
      expect(status.claimedDays).toEqual([1]);
      expect(status.skippedDays).toEqual([2]);
      expect(status.isClaimedToday).toBe(false);
      expect(status.isNewCycle).toBe(false);
    });

    test('getDailyLoginStatus starts a fresh cycle after 7 calendar days elapse', () => {
      const status = getDailyLoginStatus(
        {
          dailyLoginCycleStartDate: '2026-12-01',
          dailyLoginClaimedDays: [1, 3, 5],
          lastClaimedRewardDate: '2026-12-05',
          lastClaimedDay: 5,
        },
        '2026-12-08'
      );

      expect(status.currentDayInCycle).toBe(1);
      expect(status.claimedDays).toEqual([]);
      expect(status.skippedDays).toEqual([]);
      expect(status.isNewCycle).toBe(true);
    });

    test('claimDailyReward grants XP only (no cash) and does not modify streak or budget', () => {
      const today = getLocalDateString();
      const twoDaysAgoDate = new Date();
      twoDaysAgoDate.setDate(twoDaysAgoDate.getDate() - 2);
      const twoDaysAgo = getLocalDateString(twoDaysAgoDate);

      useGamificationStore.setState({
        xp: 100,
        level: 2,
        streakDays: 5,
        lastActiveDate: twoDaysAgo,
        dailyLoginCycleStartDate: twoDaysAgo,
        dailyLoginClaimedDays: [1],
        lastClaimedRewardDate: twoDaysAgo,
        lastClaimedDay: 1,
        virtualBalance: 0,
        loggedExpenses: [],
      });

      const res = useGamificationStore.getState().claimDailyReward();
      const state = useGamificationStore.getState();

      expect(res.success).toBe(true);
      expect(res.day).toBe(3); // Day 2 was skipped; today claims Day 3
      expect(res.xp).toBe(DAILY_LOGIN_REWARDS[2].xp);
      expect(res.cash).toBe(0);
      expect(state.virtualBalance).toBe(0);
      expect(state.loggedExpenses).toHaveLength(0);
      expect(state.dailyLoginClaimedDays).toEqual([1, 3]);
      expect(state.streakDays).toBe(5); // Streak is not altered by daily login claim
    });

    test('checkAndUpdateStreak resetting streak does not reset daily login cycle progress', async () => {
      await useGamificationStore.getState().hydrate('guest');

      const threeDaysAgoDate = new Date();
      threeDaysAgoDate.setDate(threeDaysAgoDate.getDate() - 3);
      const threeDaysAgo = getLocalDateString(threeDaysAgoDate);

      useGamificationStore.setState({
        streakDays: 6,
        lastActiveDate: threeDaysAgo,
        dailyLoginCycleStartDate: threeDaysAgo,
        dailyLoginClaimedDays: [1],
        lastClaimedRewardDate: threeDaysAgo,
        lastClaimedDay: 1,
      });

      useGamificationStore.getState().checkAndUpdateStreak();
      const state = useGamificationStore.getState();

      expect(state.streakDays).toBe(1); // Streak reset after missed days
      // Daily login progress must remain untouched so missed days are skipped instead of reset
      expect(state.dailyLoginCycleStartDate).toBe(threeDaysAgo);
      expect(state.dailyLoginClaimedDays).toEqual([1]);
      expect(state.lastClaimedDay).toBe(1);

      const status = getDailyLoginStatus(state, getLocalDateString());
      expect(status.currentDayInCycle).toBe(4);
      expect(status.skippedDays).toEqual([2, 3]);
    });
  });

  describe('Investment Sim cash input and Sell All precision', () => {
    beforeEach(() => {
      useGamificationStore.setState({
        xp: 100,
        level: 2,
        virtualBalance: 0,
        portfolioAllocations: {},
        loggedExpenses: [],
      });
    });

    test('addSimulationCash and setSimulationCash freely adjust virtualBalance without affecting budget', () => {
      useGamificationStore.getState().addSimulationCash(5000);
      expect(useGamificationStore.getState().virtualBalance).toBe(5000);
      expect(useGamificationStore.getState().loggedExpenses).toHaveLength(0);

      useGamificationStore.getState().setSimulationCash(25000);
      expect(useGamificationStore.getState().virtualBalance).toBe(25000);
      expect(useGamificationStore.getState().loggedExpenses).toHaveLength(0);
    });

    test('tradeAssetSim sells all fractional shares cleanly without rounding failure or leftover dust', () => {
      const price = 137.45;
      const initialCash = 1000;
      useGamificationStore.getState().setSimulationCash(initialCash);

      // Buy max possible shares accounting for spread
      const buyQty = initialCash / (price * (1 + TRADE_SPREAD_PCT));
      const buyOk = useGamificationStore.getState().tradeAssetSim('NOVA', 'buy', buyQty, price);
      expect(buyOk).toBe(true);

      const owned = useGamificationStore.getState().portfolioAllocations.NOVA;
      expect(owned).toBeGreaterThan(0);

      // Simulate tiny float overshoot (e.g., from .toFixed rounding) when selling all
      const sellOk = useGamificationStore.getState().tradeAssetSim('NOVA', 'sell', owned + 1e-7, price);
      expect(sellOk).toBe(true);
      expect(useGamificationStore.getState().portfolioAllocations.NOVA).toBeUndefined();
      expect(useGamificationStore.getState().virtualBalance).toBeGreaterThan(0);
    });

    test('tradeAssetSim clears sub-dust remainder on near-full sell', () => {
      useGamificationStore.setState({
        virtualBalance: 0,
        portfolioAllocations: { NOVA: 2.5 },
      });

      const sellOk = useGamificationStore.getState().tradeAssetSim('NOVA', 'sell', 2.4999999, 100);
      expect(sellOk).toBe(true);
      expect(useGamificationStore.getState().portfolioAllocations.NOVA).toBeUndefined();
    });
  });

  describe('useGamificationStore actions', () => {
    beforeEach(() => {
      useGamificationStore.setState({
        xp: 100,
        level: 2,
        totalBudget: 1000,
        loggedExpenses: [],
        savingsGoals: [],
        unspentSavingsVault: 0,
        savingsRecords: [],
        isBudgetSetupComplete: true,
        budgetingScore: 80,
        learningScore: 70,
        savingScore: 90,
        investingScore: 60,
      });
    });

    test('setupBudget updates budget parameters and marks setup complete', () => {
      useGamificationStore.getState().setupBudget(
        'weekly',
        2500,
        ['Food', 'Transport'],
        { Food: 1500, Transport: 1000 }
      );

      const state = useGamificationStore.getState();
      expect(state.budgetType).toBe('weekly');
      expect(state.totalBudget).toBe(2500);
      expect(state.selectedCategories).toEqual(['Food', 'Transport']);
      expect(state.isBudgetSetupComplete).toBe(true);
    });

    test('addExpense appends expense record to loggedExpenses', () => {
      useGamificationStore.getState().addExpense('Groceries', 'Food', 250);

      const state = useGamificationStore.getState();
      expect(state.loggedExpenses).toHaveLength(1);
      expect(state.loggedExpenses[0].name).toBe('Groceries');
      expect(state.loggedExpenses[0].amount).toBe(250);
      expect(state.loggedExpenses[0].type).toBe('expense');
    });

    test('addIncome appends income record to loggedExpenses', () => {
      useGamificationStore.getState().addIncome('Allowance', 'Income', 500);

      const state = useGamificationStore.getState();
      expect(state.loggedExpenses).toHaveLength(1);
      expect(state.loggedExpenses[0].name).toBe('Allowance');
      expect(state.loggedExpenses[0].amount).toBe(500);
      expect(state.loggedExpenses[0].type).toBe('income');
    });

    test('editExpense updates existing expense record', () => {
      useGamificationStore.getState().addExpense('Coffee', 'Food', 100);
      const expenseId = useGamificationStore.getState().loggedExpenses[0].id;

      useGamificationStore.getState().editExpense(expenseId, { amount: 120 });
      expect(useGamificationStore.getState().loggedExpenses[0].amount).toBe(120);
    });

    test('deleteExpense removes expense record from state', () => {
      useGamificationStore.getState().addExpense('Movie', 'Entertainment', 300);
      const expenseId = useGamificationStore.getState().loggedExpenses[0].id;

      useGamificationStore.getState().deleteExpense(expenseId);
      expect(useGamificationStore.getState().loggedExpenses).toHaveLength(0);
    });

    test('addSavingsGoal creates new savings goal in state', () => {
      useGamificationStore.getState().addSavingsGoal('Laptop', 30000, '2026-12-31', 'Tech');

      const goals = useGamificationStore.getState().savingsGoals;
      expect(goals).toHaveLength(1);
      expect(goals[0].name).toBe('Laptop');
      expect(goals[0].targetAmount).toBe(30000);
      expect(goals[0].currentSavings).toBe(0);
    });

    test('contributeToSavingsGoal adds amount and records savings transaction', () => {
      useGamificationStore.getState().addSavingsGoal('Emergency Fund', 10000, '2026-12-31', 'Safety');
      const goalId = useGamificationStore.getState().savingsGoals[0].id;

      const success = useGamificationStore.getState().contributeToSavingsGoal(goalId, 500);
      expect(success).toBe(true);

      const goal = useGamificationStore.getState().savingsGoals[0];
      expect(goal.currentSavings).toBe(500);
      expect(useGamificationStore.getState().loggedExpenses).toHaveLength(1);
      expect(useGamificationStore.getState().loggedExpenses[0].name).toBe('Savings: Emergency Fund');
    });

    test('contributeToSavingsGoal with non-existent goal returns false', () => {
      const success = useGamificationStore.getState().contributeToSavingsGoal('non_existent_id', 500);
      expect(success).toBe(false);
    });

    test('withdrawSavingsGoal removes amount from goal', () => {
      useGamificationStore.getState().addSavingsGoal('Trip', 5000, '2026-12-31', 'Travel');
      const goalId = useGamificationStore.getState().savingsGoals[0].id;
      useGamificationStore.getState().contributeToSavingsGoal(goalId, 500);

      const success = useGamificationStore.getState().withdrawSavingsGoal(goalId, 200);
      expect(success).toBe(true);
      expect(useGamificationStore.getState().savingsGoals[0].currentSavings).toBe(300);
    });

    test('withdrawSavingsGoal exceeding current amount fails and returns false', () => {
      useGamificationStore.getState().addSavingsGoal('Trip', 5000, '2026-12-31', 'Travel');
      const goalId = useGamificationStore.getState().savingsGoals[0].id;
      useGamificationStore.getState().contributeToSavingsGoal(goalId, 500);

      const success = useGamificationStore.getState().withdrawSavingsGoal(goalId, 1000);
      expect(success).toBe(false);
      expect(useGamificationStore.getState().savingsGoals[0].currentSavings).toBe(500);
    });

    test('getFinancialHealthScore calculates average of educational scores', () => {
      // (80 + 70 + 90 + 60) / 4 = 300 / 4 = 75
      const score = useGamificationStore.getState().getFinancialHealthScore();
      expect(score).toBe(75);
    });

    test('getFinancialHealthScore returns baseline when budget is not setup', () => {
      useGamificationStore.setState({ isBudgetSetupComplete: false });
      const score = useGamificationStore.getState().getFinancialHealthScore();
      expect(score).toBeGreaterThanOrEqual(25);
    });

    test('dismissLevelUp clears pendingLevelUp to null', () => {
      useGamificationStore.setState({ pendingLevelUp: 3 });
      useGamificationStore.getState().dismissLevelUp();
      expect(useGamificationStore.getState().pendingLevelUp).toBeNull();
    });

    test('addExpense with Savings category routes straight to savingsRecords and unspentSavingsVault', () => {
      useGamificationStore.setState({
        savingsRecords: [],
        unspentSavingsVault: 0,
        loggedExpenses: [],
      });

      useGamificationStore.getState().addExpense('Emergency stash', 'Savings', 350, '2026-12-06', 'Weekly baon');

      const state = useGamificationStore.getState();
      expect(state.unspentSavingsVault).toBe(350);
      expect(state.savingsRecords).toHaveLength(1);
      expect(state.savingsRecords[0].amount).toBe(350);
      expect(state.savingsRecords[0].note).toBe('Emergency stash - Weekly baon');
      expect(state.savingsRecords[0].id).toBe(state.loggedExpenses[0].id);
    });

    test('addExpense with non-Savings category does not add to savingsRecords or unspentSavingsVault', () => {
      useGamificationStore.setState({
        savingsRecords: [],
        unspentSavingsVault: 0,
        loggedExpenses: [],
      });

      useGamificationStore.getState().addExpense('Lunch', 'Food', 150);

      const state = useGamificationStore.getState();
      expect(state.unspentSavingsVault).toBe(0);
      expect(state.savingsRecords).toHaveLength(0);
    });

    test('editExpense and deleteExpense keep linked savingsRecords and unspentSavingsVault in sync', () => {
      useGamificationStore.setState({
        savingsRecords: [],
        unspentSavingsVault: 0,
        loggedExpenses: [],
      });

      useGamificationStore.getState().addExpense('Piggy bank', 'Savings', 200);
      const expenseId = useGamificationStore.getState().loggedExpenses[0].id;

      // Update amount and note
      useGamificationStore.getState().editExpense(expenseId, { amount: 500, name: 'Big piggy bank' });
      let state = useGamificationStore.getState();
      expect(state.unspentSavingsVault).toBe(500);
      expect(state.savingsRecords).toHaveLength(1);
      expect(state.savingsRecords[0].amount).toBe(500);
      expect(state.savingsRecords[0].note).toBe('Big piggy bank');

      // Delete the logged savings expense
      useGamificationStore.getState().deleteExpense(expenseId);
      state = useGamificationStore.getState();
      expect(state.unspentSavingsVault).toBe(0);
      expect(state.savingsRecords).toHaveLength(0);
    });
  });
});
