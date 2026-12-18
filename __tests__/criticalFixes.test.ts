import React from 'react';
import TestRenderer from 'react-test-renderer';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { storage } from '../src/utils/storage';
import { useBudgetStore } from '../src/store/budgetStore';
import { useSavingsStore } from '../src/store/savingsStore';
import {
  DEFAULT_GAMIFICATION_DATA,
  TRADE_SPREAD_PCT,
  flushPersistState,
  getCycleMetrics,
  getUserStorageKey,
  useGamificationStore,
} from '../src/store/gamificationStore';

describe('Critical Bug Regression Suite (C-01 to C-07)', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    useGamificationStore.setState({
      ...DEFAULT_GAMIFICATION_DATA,
      isBudgetSetupComplete: true,
      budgetType: 'daily',
      totalBudget: 1000,
      loggedExpenses: [],
      savingsGoals: [],
      unspentSavingsVault: 0,
      savingsRecords: [],
      lastRolloverCycleKey: null,
      virtualBalance: 1000,
      portfolioAllocations: {},
    });
  });

  test('C-01: hydrate in guest mode does not leak another user account local state', async () => {
    const otherUserKey = getUserStorageKey('user-alpha-secret');
    await AsyncStorage.setItem(
      otherUserKey,
      JSON.stringify({
        ...DEFAULT_GAMIFICATION_DATA,
        xp: 9999,
        virtualBalance: 50000,
        totalBudget: 25000,
        isBudgetSetupComplete: true,
        _savedAt: Date.now(),
      })
    );

    await useGamificationStore.getState().hydrate('guest');

    const guestState = useGamificationStore.getState();
    expect(guestState.xp).not.toBe(9999);
    expect(guestState.virtualBalance).not.toBe(50000);
    expect(guestState.totalBudget).not.toBe(25000);
  });

  test('C-04: resetAllData(0) forces persistence overwrite even when previous storage had user progress', async () => {
    const guestKey = getUserStorageKey('guest');
    await AsyncStorage.setItem(
      guestKey,
      JSON.stringify({
        ...DEFAULT_GAMIFICATION_DATA,
        xp: 750,
        virtualBalance: 4200,
        isBudgetSetupComplete: true,
        totalBudget: 3000,
        _savedAt: Date.now(),
      })
    );

    // Ensure store active user is guest and perform full reset
    await useGamificationStore.getState().hydrate('guest');
    useGamificationStore.getState().resetAllData(0);
    await flushPersistState();

    const rawAfterReset = await AsyncStorage.getItem(guestKey);
    expect(rawAfterReset).not.toBeNull();
    const parsed = JSON.parse(rawAfterReset as string);
    expect(parsed.xp).toBe(45);
    expect(parsed.virtualBalance).toBe(0);
    expect(parsed.totalBudget).toBe(0);
    expect(parsed.isBudgetSetupComplete).toBe(false);
  });

  test('C-02: deleting a sensitive key removes it from memoryCache so getItem returns null', async () => {
    await storage.setItem('cbudget_auth_token', 'secret-jwt-token');
    await storage.deleteItem('cbudget_auth_token');

    // Simulate SecureStore & AsyncStorage returning null after deletion
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);

    const retrieved = await storage.getItem('cbudget_auth_token');
    expect(retrieved).toBeNull();
  });

  test('C-03: useBudgetStore and useSavingsStore render cleanly without infinite loops under React 19 / Zustand v5', () => {
    let budgetRenderCount = 0;
    let savingsRenderCount = 0;

    function BudgetConsumer() {
      budgetRenderCount += 1;
      const budget = useBudgetStore();
      return React.createElement('View', null, String(budget.totalBudget));
    }

    function SavingsConsumer() {
      savingsRenderCount += 1;
      const savings = useSavingsStore();
      return React.createElement('View', null, String(savings.unspentSavingsVault));
    }

    TestRenderer.act(() => {
      TestRenderer.create(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(BudgetConsumer),
          React.createElement(SavingsConsumer)
        )
      );
    });

    expect(budgetRenderCount).toBeLessThanOrEqual(2);
    expect(savingsRenderCount).toBeLessThanOrEqual(2);
  });

  test('C-05: checkMidnightGuestReset rolls over unspent balance at most once per cycle using UUID', () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 18, 22, 30, 0));
    try {
      const store = useGamificationStore.getState();
      store.addExpense('Lunch', 'Food', 200);

      // Call checkMidnightGuestReset multiple times near end-of-day (simulating repeated foreground resumes)
      useGamificationStore.getState().checkMidnightGuestReset();
      useGamificationStore.getState().checkMidnightGuestReset();
      useGamificationStore.getState().checkMidnightGuestReset();

      const after = useGamificationStore.getState();
      expect(after.unspentSavingsVault).toBe(800);
      expect(after.savingsRecords).toHaveLength(1);
      expect(after.lastRolloverCycleKey).toMatch(/^daily:\d{4}-\d{2}-\d{2}$/);
      expect(after.savingsRecords[0].id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      );
    } finally {
      jest.useRealTimers();
    }
  });

  test('C-06: spread-adjusted MAX buy succeeds and invalid/non-positive trades are rejected', () => {
    const store = useGamificationStore.getState();
    const assetPrice = 50;
    const maxBuyableCash = Math.floor((1000 / (1 + TRADE_SPREAD_PCT)) * 100) / 100;
    const qty = maxBuyableCash / assetPrice;

    expect(store.tradeAssetSim('LITE', 'buy', qty, assetPrice)).toBe(true);
    expect(useGamificationStore.getState().portfolioAllocations.LITE).toBeCloseTo(qty, 4);
    expect(useGamificationStore.getState().virtualBalance).toBeGreaterThanOrEqual(0);

    // Reject negative / NaN / zero trades
    expect(useGamificationStore.getState().tradeAssetSim('LITE', 'buy', -5, 50)).toBe(false);
    expect(useGamificationStore.getState().tradeAssetSim('LITE', 'buy', NaN, 50)).toBe(false);
    expect(useGamificationStore.getState().tradeAssetSim('LITE', 'buy', 1, 0)).toBe(false);
  });

  test('C-07: deleteSavingsGoal refunds contributed savings back to cycle budget balance', () => {
    const store = useGamificationStore.getState();
    store.addSavingsGoal('New Laptop', 2000, '90', 'New Laptop');

    const goalId = useGamificationStore.getState().savingsGoals[0].id;
    const contributed = useGamificationStore.getState().contributeToSavingsGoal(goalId, 400);
    expect(contributed).toBe(true);

    const balanceBeforeDelete = getCycleMetrics(useGamificationStore.getState()).balance;
    expect(balanceBeforeDelete).toBe(600);

    useGamificationStore.getState().deleteSavingsGoal(goalId);

    const after = useGamificationStore.getState();
    expect(after.savingsGoals).toHaveLength(0);
    expect(getCycleMetrics(after).balance).toBe(1000);
    expect(after.loggedExpenses[0].type).toBe('income');
    expect(after.loggedExpenses[0].amount).toBe(400);
  });
});
