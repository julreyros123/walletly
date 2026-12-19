import { create } from 'zustand';
import { storage } from '@/utils/storage';
import { supabase } from '@/utils/supabase';
import { syncScheduledNotificationsAsync } from '@/utils/notifications';

export const PREFERENCE_STORAGE_KEYS = {
  PREFERENCES: 'cbudget_user_preferences',
} as const;

export type SupportedCurrency = 'PHP' | 'USD' | 'EUR' | 'GBP';

export interface UserPreferences {
  soundEffectsEnabled: boolean;
  hapticsEnabled: boolean;
  notificationsEnabled: boolean;
  streakRemindersEnabled: boolean;
  weeklyReportEnabled: boolean;
  currency: SupportedCurrency;
  currencyMigratedToPhp?: boolean;
  language: string;
  guardianEmail: string;
  guardianLinked: boolean;
  /** Whether the user has accepted the mandatory financial disclaimer */
  disclaimerAccepted: boolean;
  /** Whether the user has completed or skipped the first-time app tutorial */
  tutorialCompleted: boolean;
  expoPushToken: string | null;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  soundEffectsEnabled: true,
  hapticsEnabled: true,
  notificationsEnabled: true,
  streakRemindersEnabled: true,
  weeklyReportEnabled: true,
  currency: 'PHP',
  currencyMigratedToPhp: true,
  language: 'English (US)',
  guardianEmail: '',
  guardianLinked: false,
  disclaimerAccepted: false,
  tutorialCompleted: false,
  expoPushToken: null,
};

let isPreferencesHydrated = false;

interface PreferencesState extends UserPreferences {
  isHydrated: boolean;
  tutorialReplayOpen: boolean;
  setSoundEffectsEnabled: (enabled: boolean) => Promise<void>;
  setHapticsEnabled: (enabled: boolean) => Promise<void>;
  setNotificationsEnabled: (enabled: boolean) => Promise<void>;
  setStreakRemindersEnabled: (enabled: boolean) => Promise<void>;
  setWeeklyReportEnabled: (enabled: boolean) => Promise<void>;
  setCurrency: (currency: SupportedCurrency) => Promise<void>;
  setLanguage: (language: string) => Promise<void>;
  setGuardianInfo: (email: string, linked: boolean) => Promise<void>;
  setDisclaimerAccepted: () => Promise<void>;
  setTutorialCompleted: (completed: boolean) => Promise<void>;
  openTutorialReplay: () => void;
  closeTutorialReplay: () => void;
  setExpoPushToken: (token: string | null) => Promise<void>;
  hydrate: () => Promise<void>;
}

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  ...DEFAULT_PREFERENCES,
  isHydrated: false,
  tutorialReplayOpen: false,

  setSoundEffectsEnabled: async (enabled: boolean) => {
    set({ soundEffectsEnabled: enabled });
    await savePreferences(get());
  },

  setHapticsEnabled: async (enabled: boolean) => {
    set({ hapticsEnabled: enabled });
    await savePreferences(get());
  },

  setNotificationsEnabled: async (enabled: boolean) => {
    set({ notificationsEnabled: enabled });
    const current = get();
    await savePreferences(current);
    syncScheduledNotificationsAsync(current).catch(() => {});
  },

  setStreakRemindersEnabled: async (enabled: boolean) => {
    set({ streakRemindersEnabled: enabled });
    const current = get();
    await savePreferences(current);
    syncScheduledNotificationsAsync(current).catch(() => {});
  },

  setWeeklyReportEnabled: async (enabled: boolean) => {
    set({ weeklyReportEnabled: enabled });
    const current = get();
    await savePreferences(current);
    syncScheduledNotificationsAsync(current).catch(() => {});
  },

  setCurrency: async (currency: SupportedCurrency) => {
    const oldCurrency = get().currency;
    if (oldCurrency !== currency) {
      try {
        const { useGamificationStore } = require('@/store/gamificationStore');
        useGamificationStore.getState().convertAllMonetaryValues(oldCurrency, currency);
      } catch (err) {
        console.warn('[PreferencesStore] Failed to convert balances on currency change:', err);
      }
      set({ currency, currencyMigratedToPhp: true });
      await savePreferences(get());
    }
  },

  setLanguage: async (language: string) => {
    set({ language });
    const current = get();
    await savePreferences(current);
    syncScheduledNotificationsAsync(current).catch(() => {});
  },

  setGuardianInfo: async (email: string, linked: boolean) => {
    set({ guardianEmail: email, guardianLinked: linked });
    await savePreferences(get());

    // Best-effort cloud sync to user's Supabase profile
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user?.id) {
        await supabase
          .from('profiles')
          .update({
            guardian_email: email ? email.trim() : null,
            guardian_linked: linked,
            updated_at: new Date().toISOString(),
          })
          .eq('id', session.user.id);
      }
    } catch (err) {
      console.warn('[PreferencesStore] Failed to sync guardian details to Supabase:', err);
    }
  },

  setDisclaimerAccepted: async () => {
    set({ disclaimerAccepted: true });
    await savePreferences(get());
  },

  setTutorialCompleted: async (completed: boolean) => {
    set({ tutorialCompleted: completed, tutorialReplayOpen: false });
    await savePreferences(get());
  },

  openTutorialReplay: () => {
    set({ tutorialReplayOpen: true });
  },

  closeTutorialReplay: () => {
    set({ tutorialReplayOpen: false });
  },

  setExpoPushToken: async (token: string | null) => {
    if (!isPreferencesHydrated) {
      await get().hydrate();
    }
    set({ expoPushToken: token });
    await savePreferences(get());
  },

  hydrate: async () => {
    try {
      const stored = await storage.getItem(PREFERENCE_STORAGE_KEYS.PREFERENCES);
      if (stored) {
        const parsed = JSON.parse(stored) as Partial<UserPreferences>;
        // Ensure default is strictly PHP, fixing any legacy corrupted/stuck 'GBP'
        const isMigrated = parsed.currencyMigratedToPhp === true;
        const validCurrency: SupportedCurrency = 
          (!isMigrated || !parsed.currency || !['PHP', 'USD', 'EUR', 'GBP'].includes(parsed.currency))
            ? 'PHP'
            : (parsed.currency as SupportedCurrency);

        set({
          soundEffectsEnabled: parsed.soundEffectsEnabled ?? DEFAULT_PREFERENCES.soundEffectsEnabled,
          hapticsEnabled: parsed.hapticsEnabled ?? DEFAULT_PREFERENCES.hapticsEnabled,
          notificationsEnabled: parsed.notificationsEnabled ?? DEFAULT_PREFERENCES.notificationsEnabled,
          streakRemindersEnabled: parsed.streakRemindersEnabled ?? DEFAULT_PREFERENCES.streakRemindersEnabled,
          weeklyReportEnabled: parsed.weeklyReportEnabled ?? DEFAULT_PREFERENCES.weeklyReportEnabled,
          currency: validCurrency,
          currencyMigratedToPhp: true,
          language: parsed.language ?? DEFAULT_PREFERENCES.language,
          guardianEmail: parsed.guardianEmail ?? DEFAULT_PREFERENCES.guardianEmail,
          guardianLinked: parsed.guardianLinked ?? DEFAULT_PREFERENCES.guardianLinked,
          disclaimerAccepted: parsed.disclaimerAccepted ?? DEFAULT_PREFERENCES.disclaimerAccepted,
          tutorialCompleted: parsed.tutorialCompleted ?? DEFAULT_PREFERENCES.tutorialCompleted,
          expoPushToken: parsed.expoPushToken ?? DEFAULT_PREFERENCES.expoPushToken,
        });

        if (!isMigrated) {
          await savePreferences(get());
        }
      } else {
        set({ currency: 'PHP', currencyMigratedToPhp: true });
      }
      isPreferencesHydrated = true;
      set({ isHydrated: true });
      syncScheduledNotificationsAsync(get()).catch(() => {});
    } catch (e) {
      console.error('Failed to hydrate preferences store:', e);
      set({ currency: 'PHP', isHydrated: true });
      isPreferencesHydrated = true;
    }
  },
}));

async function savePreferences(state: PreferencesState) {
  try {
    const dataToSave: UserPreferences = {
      soundEffectsEnabled: state.soundEffectsEnabled,
      hapticsEnabled: state.hapticsEnabled,
      notificationsEnabled: state.notificationsEnabled,
      streakRemindersEnabled: state.streakRemindersEnabled,
      weeklyReportEnabled: state.weeklyReportEnabled,
      currency: state.currency,
      currencyMigratedToPhp: state.currencyMigratedToPhp,
      language: state.language,
      guardianEmail: state.guardianEmail,
      guardianLinked: state.guardianLinked,
      disclaimerAccepted: state.disclaimerAccepted,
      tutorialCompleted: state.tutorialCompleted,
      expoPushToken: state.expoPushToken,
    };
    await storage.setItem(PREFERENCE_STORAGE_KEYS.PREFERENCES, JSON.stringify(dataToSave));
  } catch (e) {
    console.error('Failed to persist user preferences:', e);
  }
}
