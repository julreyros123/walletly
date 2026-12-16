import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { storage } from '../src/utils/storage';
import { syncServerTime, getTrustedTime } from '../src/utils/timeService';
import { useMarketStore } from '../src/store/marketStore';
import { ASSET_DATA } from '../src/constants/assets';
import * as finnhubApi from '../src/services/finnhubApi';
import { syncQueue } from '../src/utils/syncQueue';
import { supabase } from '../src/utils/supabase';
import * as localRepo from '../src/db/localRepository';
import {
  DEFAULT_GAMIFICATION_DATA,
  getLocalDateString,
  toISODate,
  useGamificationStore,
} from '../src/store/gamificationStore';
import { useExchangeRateStore } from '../src/store/exchangeRateStore';
import {
  NOTIFICATION_CHANNELS,
  sendPhoneNotificationAsync,
} from '../src/utils/notifications';
import { usePreferencesStore } from '../src/store/preferencesStore';

describe('Medium Severity Bug Regression Suite (M-01 to M-13)', () => {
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
      currency: 'PHP',
      lastClaimedRewardDate: null,
      lastClaimedDay: undefined,
      streakDays: 1,
    });
  });

  test('M-01: device clock slightly slower than server does not trigger false clock_set_backwards', async () => {
    // Simulate server time 5 minutes ahead of local device clock
    const serverEpoch = Date.now() + 5 * 60 * 1000;
    const serverDateStr = new Date(serverEpoch).toUTCString();
    global.fetch = jest.fn().mockResolvedValue({
      headers: {
        get: (header: string) => (header.toLowerCase() === 'date' ? serverDateStr : null),
      },
    } as never);

    await syncServerTime();
    const check = getTrustedTime();
    expect(check.isValid).toBe(true);
    expect(check.isTampered).toBe(false);
    expect(check.tamperReason).toBeNull();
  });

  test('M-02: initMarket retains newly added assets like LITE and refreshAnchor keeps sparkline & high52 on scale', async () => {
    // Cached payload missing LITE
    const cached = {
      assets: {
        NOVA: { ...ASSET_DATA.NOVA, price: 500 },
      },
      lastSyncTimestamp: Date.now() - 1000,
    };
    jest.spyOn(storage, 'getItem').mockResolvedValueOnce(JSON.stringify(cached));
    jest.spyOn(finnhubApi, 'getFinnhubApiKey').mockReturnValue(null);

    await useMarketStore.getState().initMarket();
    expect(useMarketStore.getState().assets.LITE).toBeDefined();
    expect(useMarketStore.getState().assets.NOVA.price).toBe(500);

    // refreshAnchor must not inject raw USD quote.h/quote.l or raw PHP price into small-scale sparkline
    jest.spyOn(finnhubApi, 'getFinnhubApiKey').mockReturnValue('test-key');
    jest.spyOn(finnhubApi, 'fetchAllAssetQuotes').mockResolvedValue({
      NOVA: { c: 150, d: 3, dp: 2.0, h: 99999, l: 1, o: 147, pc: 147 },
    });

    await useMarketStore.getState().refreshAnchor(true);
    const nova = useMarketStore.getState().assets.NOVA;
    expect(nova.high52).toBeLessThan(1000);
    expect(nova.low52).toBeGreaterThan(100);
    expect(nova.sparkline[nova.sparkline.length - 1]).toBeLessThan(50);
  });

  test('M-03: syncQueue marks SQLite synced on idempotent 23505 duplicate error', async () => {
    await syncQueue.clear();
    const sessionSpy = jest.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: { user: { id: 'user-sync-1' } } as never },
      error: null,
    });
    const fromSpy = jest.spyOn(supabase, 'from').mockReturnValue({
      insert: jest.fn().mockResolvedValue({ error: { code: '23505', message: 'duplicate key' } }),
    } as never);
    const markSpy = jest.spyOn(localRepo, 'markSynced').mockResolvedValue();

    await syncQueue.enqueue({
      table: 'transactions',
      action: 'insert',
      payload: { transaction_id: 'tx-dup-1', amount: 100 },
    });
    await syncQueue.process();

    expect(markSpy).toHaveBeenCalledWith(
      'transactions',
      expect.objectContaining({ transaction_id: 'tx-dup-1' }),
      undefined,
      0
    );

    sessionSpy.mockRestore();
    fromSpy.mockRestore();
    markSpy.mockRestore();
  });

  test('M-04: toISODate preserves prior years and ISO timestamps instead of appending current year', () => {
    expect(toISODate('Dec 25, 2025')).toBe('2025-12-25');
    expect(toISODate('2024-03-14T18:30:00.000Z')).toBe('2024-03-14');
    expect(toISODate('2025-07-04')).toBe('2025-07-04');
  });

  test('M-05: editExpense preserves name when updating only notes and updateSavingsGoal syncs category & targetDate', async () => {
    const sessionSpy = jest.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: { user: { id: 'user-m05' } } as never },
      error: null,
    });
    const enqueueSpy = jest.spyOn(syncQueue, 'enqueue').mockResolvedValue();

    useGamificationStore.getState().addExpense('Lunch', 'Food', 150);
    const expId = useGamificationStore.getState().loggedExpenses[0].id;
    enqueueSpy.mockClear();

    useGamificationStore.getState().editExpense(expId, { notes: 'Extra rice' });
    await new Promise((r) => setTimeout(r, 25));

    expect(enqueueSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        table: 'transactions',
        action: 'update',
        payload: expect.objectContaining({
          description: 'Lunch - Extra rice',
        }),
      })
    );

    useGamificationStore.getState().addSavingsGoal('Laptop', 10000, '2027-01-15', 'Tech');
    const goalId = useGamificationStore.getState().savingsGoals[0].id;
    enqueueSpy.mockClear();

    useGamificationStore.getState().updateSavingsGoal(goalId, {
      category: 'Education',
      targetDate: '2027-06-30',
    });
    await new Promise((r) => setTimeout(r, 25));

    expect(enqueueSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        table: 'saving_challenges',
        action: 'update',
        payload: expect.objectContaining({
          icon: 'Education',
          end_date: '2027-06-30',
        }),
      })
    );

    sessionSpy.mockRestore();
    enqueueSpy.mockRestore();
  });

  test('M-06: immediate Android notifications preserve custom channelId in trigger', async () => {
    const originalOS = Platform.OS;
    try {
      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      usePreferencesStore.setState({ notificationsEnabled: true });
      (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ status: 'granted' });
      (Notifications.scheduleNotificationAsync as jest.Mock).mockResolvedValueOnce('notif-guard-1');

      await sendPhoneNotificationAsync({
        title: 'Limit Alert',
        body: 'Budget exceeded',
        channelId: NOTIFICATION_CHANNELS.BUDGET_GUARD,
      });

      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          trigger: { channelId: NOTIFICATION_CHANNELS.BUDGET_GUARD },
        })
      );
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    }
  });

  test('M-07: storage.setItem keeps sensitive auth tokens out of plaintext AsyncStorage', async () => {
    const originalOS = Platform.OS;
    try {
      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      await storage.setItem('cbudget_auth_token', 'jwt-secret-xyz');
      expect(SecureStore.setItemAsync).toHaveBeenCalledWith('cbudget_auth_token', 'jwt-secret-xyz');
      expect(AsyncStorage.setItem).not.toHaveBeenCalledWith('cbudget_auth_token', expect.anything());
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    }
  });

  test('M-12: claimDailyReward scales Day 3 and Day 7 cash bonuses to active currency', () => {
    useExchangeRateStore.setState({
      data: {
        ...useExchangeRateStore.getState().data,
        rates: { USD: 1, PHP: 50, EUR: 0.9, GBP: 0.8 },
      },
    });

    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = getLocalDateString(yesterdayDate);

    useGamificationStore.setState({
      currency: 'USD',
      lastClaimedRewardDate: yesterday,
      lastClaimedDay: 2,
      streakDays: 2,
      lastActiveDate: yesterday,
    });

    const res = useGamificationStore.getState().claimDailyReward();
    expect(res.success).toBe(true);
    expect(res.day).toBe(3);
    // 500 PHP / 50 = 10 USD (not 500 USD!)
    expect(res.cash).toBe(10);
  });
});
