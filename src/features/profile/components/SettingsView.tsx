import React, { useState, useEffect } from 'react';
import {
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  Alert,
  Platform,
  View,
  Text,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, Href } from 'expo-router';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { useTheme } from '@/hooks/use-theme';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { useThemeStore } from '@/store/themeStore';
import { usePreferencesStore } from '@/store/preferencesStore';
import { useAuthStore, isGuestToken } from '@/store/authStore';
import {
  useGamificationStore,
  ALL_ACHIEVEMENTS,
  flushPersistState,
  flushCloudSnapshot,
} from '@/store/gamificationStore';
import { syncQueue, type SyncStatusSnapshot } from '@/utils/syncQueue';
import { PhosphorIcon, PhosphorIconName } from '@/components/ui/PhosphorIcon';
import { LegalPolicyModal } from '@/features/profile/components/LegalPolicyModal';
import { DataPrivacyModal } from '@/features/profile/components/DataPrivacyModal';
import { LegalTabId } from '@/constants/legalPolicies';
import { AvatarPickerModal } from '@/components/ui/AvatarPickerModal';
import { ChangePasswordModal } from '@/features/profile/components/ChangePasswordModal';
import { HelpSupportModal } from '@/features/profile/components/HelpSupportModal';
import {
  EditProfileModal,
  AchievementsModal,
  CurrencyModal,
  LanguageModal,
  AccentColorModal,
  getAccentLabel,
  getColorComboLabel,
} from '@/features/profile/components/SettingsModals';
import { safeHaptic } from '@/utils/haptics';
import { useCurrency } from '@/utils/currency';
import { shareFinancialReport } from '@/utils/exportReport';
import { Fonts } from '@/constants/theme';

const DEFAULT_AVATAR_EMOJI = '💼';
const DEFAULT_ACCENT_HEX = '#10B981';
const AMBER_HEX = '#F59E0B';
const DANGER_HEX = '#EF4444';
const FALLBACK_APP_VERSION = '1.0.27';

interface SettingsRowItem {
  id: string;
  title: string;
  subtitle?: string;
  icon: PhosphorIconName;
  iconBgColor?: string;
  detail?: string;
  type: 'navigation' | 'switch' | 'info';
  switchValue?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  onToggle?: (val: boolean) => void;
  isDestructive?: boolean;
  isWarning?: boolean;
}

interface SettingsSection {
  id: string;
  title: string;
  rows: SettingsRowItem[];
}

interface SettingsViewProps {
  showBackButton?: boolean;
}

export function SettingsView({ showBackButton = false }: SettingsViewProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const theme = useTheme();
  const {
    mode,
    primaryColor,
    colorCombo,
    setMode,
    setPrimaryColor,
    applyColorCombination,
  } = useThemeStore();
  const { user, token, logout, deleteAccount, updateProfile } = useAuthStore();
  const {
    achievements: unlockedAchievements,
    getFinancialHealthScore,
    level,
    streakDays,
    resetAllData,
  } = useGamificationStore();
  const { symbol: currencySymbol } = useCurrency();

  const {
    currency,
    language,
    notificationsEnabled,
    streakRemindersEnabled,
    weeklyReportEnabled,
    soundEffectsEnabled,
    hapticsEnabled,
    setCurrency,
    setLanguage,
    setNotificationsEnabled,
    setStreakRemindersEnabled,
    setWeeklyReportEnabled,
    setSoundEffectsEnabled,
    setHapticsEnabled,
    openTutorialReplay,
  } = usePreferencesStore();

  const isDark = theme.mode === 'dark';
  const primaryAccent = theme.primary || DEFAULT_ACCENT_HEX;
  const isGuestUser = !user || user.id === 'guest' || isGuestToken(token);
  const appVersion = Constants.expoConfig?.version || FALLBACK_APP_VERSION;

  // Live Cloud Sync status (pending, failed, offline)
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>(() =>
    syncQueue.getSyncStatus()
  );
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const unsubscribe = syncQueue.subscribeStatus((nextStatus) => {
      setSyncStatus(nextStatus);
    });
    return () => {
      unsubscribe();
    };
  }, []);

  // Modals
  const [editProfileModalVisible, setEditProfileModalVisible] = useState(false);
  const [changePasswordModalVisible, setChangePasswordModalVisible] = useState(false);
  const [currencyModalVisible, setCurrencyModalVisible] = useState(false);
  const [languageModalVisible, setLanguageModalVisible] = useState(false);
  const [accentModalVisible, setAccentModalVisible] = useState(false);
  const [achievementsModalVisible, setAchievementsModalVisible] = useState(false);
  const [helpModalVisible, setHelpModalVisible] = useState(false);
  const [dataPrivacyModalVisible, setDataPrivacyModalVisible] = useState(false);
  const [legalModalVisible, setLegalModalVisible] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTabId>('terms');

  // Edit Profile form state
  const [nameInput, setNameInput] = useState(user?.name || '');
  const [emailInput, setEmailInput] = useState(user?.email || '');
  const [phoneInput, setPhoneInput] = useState(user?.phone || '');
  const [cityInput, setCityInput] = useState(user?.city || '');
  const [editAvatarUrl, setEditAvatarUrl] = useState<string | null>(user?.avatarUrl || null);
  const [editAvatarEmoji, setEditAvatarEmoji] = useState<string>(
    user?.avatarEmoji || DEFAULT_AVATAR_EMOJI
  );
  const [editAvatarColor, setEditAvatarColor] = useState<string>(
    user?.avatarColor || primaryAccent
  );
  const [avatarPickerVisible, setAvatarPickerVisible] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const unlockedCount = unlockedAchievements.length;
  const healthScore = getFinancialHealthScore ? getFinancialHealthScore() : 85;

  const handleOpenEditProfile = () => {
    safeHaptic('light');
    setNameInput(user?.name || '');
    setEmailInput(user?.email || '');
    setPhoneInput(user?.phone || '');
    setCityInput(user?.city || '');
    setEditAvatarUrl(user?.avatarUrl || null);
    setEditAvatarEmoji(user?.avatarEmoji || DEFAULT_AVATAR_EMOJI);
    setEditAvatarColor(user?.avatarColor || primaryAccent);
    setEditProfileModalVisible(true);
  };

  const handleSaveProfile = async () => {
    const cleanName = nameInput.trim();
    const cleanEmail = emailInput.trim();
    const cleanPhone = phoneInput.trim();
    const cleanCity = cityInput.trim();

    if (!cleanName) {
      Alert.alert('Required Field', 'Please enter your name.');
      return;
    }

    safeHaptic('medium');
    setIsSavingProfile(true);
    try {
      await updateProfile(
        cleanName,
        cleanEmail || user?.email || '',
        editAvatarColor,
        editAvatarEmoji,
        cleanPhone,
        cleanCity,
        user?.schoolGrade,
        user?.age,
        user?.isOnboarded,
        editAvatarUrl
      );
      setEditProfileModalVisible(false);
      Alert.alert('Profile Updated', 'Your profile details have been successfully updated.');
    } catch (err) {
      console.warn('[Settings] Failed to save profile:', err);
      Alert.alert('Update Failed', 'Could not save profile changes. Please try again.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleCloudSync = async () => {
    safeHaptic('light');
    if (isGuestUser) {
      Alert.alert(
        'Guest Mode (Local Only)',
        'Your data is currently stored only on this device. Sign in or create an account to enable automatic cloud backup across devices.'
      );
      return;
    }
    if (isSyncingNow) return;

    setIsSyncingNow(true);
    try {
      await flushPersistState();
      await flushCloudSnapshot();
      if (syncQueue.getFailedCount() > 0) {
        await syncQueue.retryFailed();
      } else {
        await syncQueue.process();
      }
      const nextStatus = syncQueue.getSyncStatus();
      if (nextStatus.failedCount > 0) {
        Alert.alert(
          'Sync Partially Failed',
          `${nextStatus.failedCount} change(s) could not sync yet. They are preserved safely in SQLite — tap Cloud Backup & Sync again to retry.`
        );
      } else if (nextStatus.pendingCount > 0 || !nextStatus.isOnline) {
        Alert.alert(
          'Offline / Sync Pending',
          `${nextStatus.pendingCount} change(s) are saved locally and waiting for a stable internet connection.`
        );
      } else {
        Alert.alert('Cloud Synced', 'Your account data is up to date and backed up to the cloud.');
      }
    } catch (err) {
      console.warn('[Settings] Manual cloud sync failed:', err);
      Alert.alert('Sync Failed', 'Could not reach the cloud right now. Please try again when online.');
    } finally {
      setIsSyncingNow(false);
    }
  };

  const handleExportReport = async () => {
    if (isExporting) return;
    safeHaptic('light');
    setIsExporting(true);
    try {
      const state = useGamificationStore.getState();
      await shareFinancialReport({
        userName: user?.name || 'Student',
        currencyCode: currency || 'PHP',
        currencySymbol,
        budgetCycle: state.budgetType || 'Monthly',
        totalBudget: state.totalBudget || 0,
        unspentSavingsVault: state.unspentSavingsVault || 0,
        loggedExpenses: state.loggedExpenses || [],
        recurringSchedules: state.recurringSchedules || [],
        savingsGoals: state.savingsGoals || [],
        savingsRecords: state.savingsRecords || [],
        investmentOrders: state.investmentOrders || [],
      });
    } catch (err) {
      console.warn('[Settings] Export report failed:', err);
      Alert.alert('Export Failed', 'Could not generate your financial report right now.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleResetAccount = () => {
    safeHaptic('medium');
    Alert.alert(
      'Reset Account Data',
      'This will erase your budget setup, logged expenses, recurring allowance schedules, savings goals & vault, Invest Lab holdings & simulator cash back to zero, and reset your XP, streak, and badges to a fresh start.\n\nYour login account and profile details will remain intact.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset to Zero',
          style: 'destructive',
          onPress: async () => {
            try {
              await syncQueue.clear();
              resetAllData(0);
              await flushPersistState();
              Alert.alert(
                'Account Reset Complete',
                'Your balances, budget, savings, Invest Lab portfolio, and progress have been reset to zero.'
              );
            } catch (err) {
              console.warn('[Settings] Reset account failed:', err);
              Alert.alert('Reset Failed', 'Something went wrong while resetting your account data.');
            }
          },
        },
      ]
    );
  };

  const handleDeleteAccount = () => {
    safeHaptic('medium');
    const title = isGuestUser ? 'Clear Guest Data & Exit' : 'Delete Account';
    const firstMessage = isGuestUser
      ? 'This will wipe all local guest data from this device and return you to the sign-in screen.'
      : 'This will permanently delete your CBudget account, profile, and all synced cloud and local data. This action cannot be undone.';

    Alert.alert(title, firstMessage, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Continue',
        style: 'destructive',
        onPress: () => {
          Alert.alert(
            'Are you absolutely sure?',
            isGuestUser
              ? 'All local guest progress will be permanently cleared.'
              : 'Your account and all financial records will be permanently removed.',
            [
              { text: 'Keep Account', style: 'cancel' },
              {
                text: isGuestUser ? 'Clear & Exit' : 'Delete Permanently',
                style: 'destructive',
                onPress: async () => {
                  try {
                    await deleteAccount();
                    router.replace('/(auth)' as Href);
                  } catch (err) {
                    console.warn('[Settings] Delete account failed:', err);
                    Alert.alert(
                      'Deletion Failed',
                      'Could not delete your account right now. Please check your connection and try again.'
                    );
                  }
                },
              },
            ]
          );
        },
      },
    ]);
  };

  const handleSignOut = () => {
    safeHaptic('medium');
    Alert.alert('Sign Out', 'Are you sure you want to sign out of your account?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          try {
            await logout();
            router.replace('/(auth)' as Href);
          } catch (err) {
            console.warn('[Settings] Logout error:', err);
            Alert.alert('Sign Out Error', 'Could not complete sign out. Please try again.');
          }
        },
      },
    ]);
  };

  const handleOpenLegal = (tab: LegalTabId) => {
    safeHaptic('light');
    setLegalTab(tab);
    setLegalModalVisible(true);
  };

  const currencyDetail =
    currency === 'PHP'
      ? '₱ PHP'
      : currency === 'USD'
      ? '$ USD'
      : currency === 'EUR'
      ? '€ EUR'
      : '£ GBP';

  const syncDetail = isGuestUser
    ? 'Local Only'
    : isSyncingNow || syncStatus.isProcessing
    ? 'Syncing...'
    : syncStatus.failedCount > 0
    ? `${syncStatus.failedCount} Failed · Retry`
    : !syncStatus.isOnline
    ? syncStatus.pendingCount > 0
      ? `Offline (${syncStatus.pendingCount})`
      : 'Offline'
    : syncStatus.pendingCount > 0
    ? `${syncStatus.pendingCount} Pending`
    : 'Synced';

  const accountRows: SettingsRowItem[] = [
    {
      id: 'edit-profile',
      title: 'Edit Profile',
      subtitle: 'Name, avatar, contact details',
      icon: 'User',
      iconBgColor: primaryAccent,
      type: 'navigation',
      onPress: handleOpenEditProfile,
    },
    ...(!isGuestUser
      ? [
          {
            id: 'change-password',
            title: 'Change Password',
            subtitle: 'Update your sign-in password',
            icon: 'Lock' as PhosphorIconName,
            iconBgColor: '#6366F1',
            type: 'navigation' as const,
            onPress: () => {
              safeHaptic('light');
              setChangePasswordModalVisible(true);
            },
          },
        ]
      : []),
    {
      id: 'cloud-sync',
      title: 'Cloud Backup & Sync',
      subtitle: isGuestUser ? 'Sign in to sync across devices' : 'Tap to sync now',
      icon: 'ShieldCheck',
      iconBgColor: '#0EA5E9',
      detail: syncDetail,
      type: 'navigation',
      onPress: handleCloudSync,
    },
    {
      id: 'export-data',
      title: 'Export Data (CSV / Summary)',
      subtitle: 'Share expenses, savings & trade history',
      icon: 'FileText',
      iconBgColor: '#10B981',
      detail: isExporting ? 'Exporting...' : 'CSV',
      type: 'navigation',
      onPress: handleExportReport,
    },
  ];

  const sections: SettingsSection[] = [
    {
      id: 'account',
      title: 'ACCOUNT & SECURITY',
      rows: accountRows,
    },
    {
      id: 'preferences',
      title: 'PREFERENCES',
      rows: [
        {
          id: 'dark-mode',
          title: 'Dark Mode',
          icon: 'Moon',
          iconBgColor: '#475569',
          type: 'switch',
          switchValue: mode === 'dark',
          onToggle: (val) => {
            safeHaptic('light');
            setMode(val ? 'dark' : 'light');
          },
        },
        {
          id: 'accent-color',
          title: 'Theme & Accent Colors',
          subtitle: 'Light/Dark color combos & accent',
          icon: 'Sparkle',
          iconBgColor: primaryAccent,
          detail: `${getColorComboLabel(colorCombo)} • ${getAccentLabel(primaryColor)}`,
          type: 'navigation',
          onPress: () => {
            safeHaptic('light');
            setAccentModalVisible(true);
          },
        },
        {
          id: 'currency',
          title: 'App Currency',
          icon: 'Coins',
          iconBgColor: '#10B981',
          detail: currencyDetail,
          type: 'navigation',
          onPress: () => {
            safeHaptic('light');
            setCurrencyModalVisible(true);
          },
        },
        {
          id: 'language',
          title: 'App Language',
          icon: 'Globe',
          iconBgColor: '#0EA5E9',
          detail: language || 'English (US)',
          type: 'navigation',
          onPress: () => {
            safeHaptic('light');
            setLanguageModalVisible(true);
          },
        },
        {
          id: 'sound-effects',
          title: 'Sound Effects',
          icon: 'SpeakerHigh',
          iconBgColor: '#8B5CF6',
          type: 'switch',
          switchValue: soundEffectsEnabled,
          onToggle: (val) => {
            safeHaptic('light');
            setSoundEffectsEnabled(val);
          },
        },
        {
          id: 'haptic-feedback',
          title: 'Haptic Feedback',
          icon: 'Vibrate',
          iconBgColor: '#14B8A6',
          type: 'switch',
          switchValue: hapticsEnabled,
          onToggle: (val) => {
            setHapticsEnabled(val);
            if (val) safeHaptic('light');
          },
        },
      ],
    },
    {
      id: 'notifications',
      title: 'NOTIFICATIONS & REMINDERS',
      rows: [
        {
          id: 'notifications',
          title: 'Push Notifications',
          icon: 'Bell',
          iconBgColor: '#F97316',
          type: 'switch',
          switchValue: notificationsEnabled,
          onToggle: (val) => {
            safeHaptic('light');
            setNotificationsEnabled(val);
          },
        },
        {
          id: 'streak-reminders',
          title: 'Daily Streak Reminders',
          subtitle: 'Nudge to keep your streak alive',
          icon: 'Fire',
          iconBgColor: '#EF4444',
          type: 'switch',
          switchValue: notificationsEnabled && streakRemindersEnabled,
          disabled: !notificationsEnabled,
          onToggle: (val) => {
            safeHaptic('light');
            setStreakRemindersEnabled(val);
          },
        },
        {
          id: 'weekly-report',
          title: 'Weekly Summary Report',
          subtitle: 'Recap of spending & savings',
          icon: 'ChartBar',
          iconBgColor: '#0EA5E9',
          type: 'switch',
          switchValue: notificationsEnabled && weeklyReportEnabled,
          disabled: !notificationsEnabled,
          onToggle: (val) => {
            safeHaptic('light');
            setWeeklyReportEnabled(val);
          },
        },
      ],
    },
    {
      id: 'shortcuts',
      title: 'PROGRESS & SHORTCUTS',
      rows: [
        {
          id: 'my-wallet',
          title: 'MyWallet & Budget',
          icon: 'Wallet',
          iconBgColor: primaryAccent,
          type: 'navigation',
          onPress: () => {
            safeHaptic('light');
            router.push('/(tabs)/budget' as Href);
          },
        },
        {
          id: 'invest-lab',
          title: 'Invest Lab Simulator',
          icon: 'ChartLineUp',
          iconBgColor: '#14B8A6',
          type: 'navigation',
          onPress: () => {
            safeHaptic('light');
            router.push('/(tabs)/invest' as Href);
          },
        },
        {
          id: 'achievements',
          title: 'Badges & Milestones',
          icon: 'Trophy',
          iconBgColor: '#F59E0B',
          detail: `${unlockedCount}/${ALL_ACHIEVEMENTS.length} Earned`,
          type: 'navigation',
          onPress: () => {
            safeHaptic('light');
            setAchievementsModalVisible(true);
          },
        },
      ],
    },
    {
      id: 'about',
      title: 'ABOUT & SUPPORT',
      rows: [
        {
          id: 'app-tutorial',
          title: 'App Tutorial',
          subtitle: 'Replay the 5-step beginner walkthrough',
          icon: 'GraduationCap',
          iconBgColor: primaryAccent,
          type: 'navigation',
          onPress: () => {
            safeHaptic('light');
            openTutorialReplay();
            if (showBackButton && router.canGoBack()) {
              router.back();
            }
          },
        },
        {
          id: 'help',
          title: 'Help & FAQ',
          icon: 'Question',
          iconBgColor: '#0EA5E9',
          type: 'navigation',
          onPress: () => {
            safeHaptic('light');
            setHelpModalVisible(true);
          },
        },
        {
          id: 'data-privacy',
          title: 'Data Storage & Privacy',
          subtitle: 'What stays in SQLite vs. syncs to cloud',
          icon: 'ShieldCheck',
          iconBgColor: '#10B981',
          type: 'navigation',
          onPress: () => {
            safeHaptic('light');
            setDataPrivacyModalVisible(true);
          },
        },
        {
          id: 'terms',
          title: 'Terms & Privacy Policy',
          icon: 'FileText',
          iconBgColor: '#64748B',
          type: 'navigation',
          onPress: () => handleOpenLegal('terms'),
        },
        {
          id: 'disclaimer',
          title: 'Simulator Disclaimer',
          icon: 'ShieldWarning',
          iconBgColor: '#F59E0B',
          type: 'navigation',
          onPress: () => handleOpenLegal('simulator'),
        },
        {
          id: 'licenses',
          title: 'Open Source Licenses',
          icon: 'Code',
          iconBgColor: '#6366F1',
          type: 'navigation',
          onPress: () => {
            safeHaptic('light');
            router.push('/licenses' as Href);
          },
        },
        {
          id: 'app-version',
          title: 'App Version',
          icon: 'Info',
          iconBgColor: '#475569',
          detail: `v${appVersion}`,
          type: 'info',
        },
      ],
    },
    {
      id: 'danger-zone',
      title: 'ACCOUNT ACTIONS',
      rows: [
        {
          id: 'reset-account',
          title: 'Reset Account',
          subtitle: 'Clear all balances, expenses & progress to 0',
          icon: 'ArrowClockwise',
          iconBgColor: AMBER_HEX,
          detail: 'Start Fresh',
          type: 'navigation',
          isWarning: true,
          onPress: handleResetAccount,
        },
        {
          id: 'delete-account',
          title: isGuestUser ? 'Clear Guest Data & Exit' : 'Delete Account',
          subtitle: isGuestUser
            ? 'Remove all local guest progress'
            : 'Permanently delete account & all data',
          icon: 'Trash',
          iconBgColor: DANGER_HEX,
          type: 'navigation',
          isDestructive: true,
          onPress: handleDeleteAccount,
        },
        {
          id: 'logout',
          title: 'Sign Out',
          icon: 'SignOut',
          iconBgColor: DANGER_HEX,
          type: 'navigation',
          isDestructive: true,
          onPress: handleSignOut,
        },
      ],
    },
  ];

  const cardBg = theme.surface;
  const cardBorder = theme.border;
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.06)' : theme.border;

  return (
    <SafeAreaView
      edges={['top']}
      style={[
        styles.container,
        { backgroundColor: theme.background },
      ]}
    >
      {/* Top Header */}
      <View style={styles.topHeader}>
        {showBackButton ? (
          <TouchableOpacity
            onPress={() => {
              safeHaptic('light');
              router.back();
            }}
            style={[
              styles.backCircleBtn,
              {
                backgroundColor: cardBg,
                borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E2E8F0',
              },
            ]}
          >
            <PhosphorIcon name="CaretLeft" size={18} color={theme.text} weight="bold" />
          </TouchableOpacity>
        ) : (
          <View style={styles.headerPlaceholder} />
        )}
        <Text style={[styles.headerTitle, { color: theme.text }]}>Settings</Text>
        <View style={styles.headerPlaceholder} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 24) + 40 + keyboardHeight },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {/* Profile Hero Header */}
        <View style={styles.profileHeroSection}>
          <TouchableOpacity
            onPress={handleOpenEditProfile}
            activeOpacity={0.8}
            style={[
              styles.avatarContainer,
              {
                backgroundColor: user?.avatarUrl
                  ? '#0F172A'
                  : user?.avatarColor || primaryAccent,
                borderColor: isDark ? '#1E293B' : '#FFFFFF',
                shadowColor: primaryAccent,
              },
            ]}
          >
            {user?.avatarUrl ? (
              <Image
                source={{ uri: user.avatarUrl }}
                style={styles.avatarImage}
                contentFit="cover"
                transition={200}
              />
            ) : user?.avatarEmoji ? (
              <Text style={styles.avatarEmoji}>{user.avatarEmoji}</Text>
            ) : (
              <Text style={styles.avatarInitials}>
                {(user?.name || 'U').slice(0, 2).toUpperCase()}
              </Text>
            )}
          </TouchableOpacity>

          <Text style={[styles.profileName, { color: theme.text }]}>
            {user?.name || 'CBudget Learner'}
          </Text>

          <Text style={[styles.profileEmail, { color: theme.textSecondary }]}>
            {user?.email || user?.phone || 'Guest Session (Local Only)'}
          </Text>

          {/* Compact Status Pill */}
          <View
            style={[
              styles.badgeSummaryPill,
              {
                backgroundColor: cardBg,
                borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E2E8F0',
              },
            ]}
          >
            <View style={styles.badgePillItem}>
              <Text style={[styles.badgePillLabel, { color: theme.textSecondary }]}>LEVEL</Text>
              <Text style={[styles.badgePillValue, { color: theme.text }]}>{level || 1}</Text>
            </View>
            <View
              style={[
                styles.badgePillDivider,
                { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0' },
              ]}
            />
            <View style={styles.badgePillItem}>
              <Text style={[styles.badgePillLabel, { color: theme.textSecondary }]}>STREAK</Text>
              <Text style={[styles.badgePillValue, { color: '#F59E0B' }]}>
                {streakDays ?? 0}d
              </Text>
            </View>
            <View
              style={[
                styles.badgePillDivider,
                { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0' },
              ]}
            />
            <View style={styles.badgePillItem}>
              <Text style={[styles.badgePillLabel, { color: theme.textSecondary }]}>SCORE</Text>
              <Text style={[styles.badgePillValue, { color: primaryAccent }]}>
                {healthScore}/100
              </Text>
            </View>
          </View>
        </View>

        {/* Organized Settings Sections */}
        {sections.map((section) => (
          <View key={section.id} style={styles.sectionWrapper}>
            <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
              {section.title}
            </Text>

            <View
              style={[
                styles.sectionCard,
                {
                  backgroundColor: cardBg,
                  borderColor: cardBorder,
                },
              ]}
            >
              {section.rows.map((item, index) => {
                const isLast = index === section.rows.length - 1;
                const rowTitleColor = item.isDestructive
                  ? DANGER_HEX
                  : item.isWarning
                  ? AMBER_HEX
                  : theme.text;

                return (
                  <View key={item.id} style={item.disabled ? styles.disabledRow : undefined}>
                    {item.type === 'switch' ? (
                      <View style={styles.rowItem}>
                        <View style={styles.rowLeftGroup}>
                          <View
                            style={[
                              styles.iconCircle,
                              { backgroundColor: item.iconBgColor || primaryAccent },
                            ]}
                          >
                            <PhosphorIcon name={item.icon} size={18} color="#FFFFFF" weight="bold" />
                          </View>
                          <View style={styles.rowTextGroup}>
                            <Text numberOfLines={1} style={[styles.rowTitle, { color: theme.text }]}>
                              {item.title}
                            </Text>
                            {item.subtitle && (
                              <Text
                                numberOfLines={1}
                                style={[styles.rowSubtitle, { color: theme.textSecondary }]}
                              >
                                {item.subtitle}
                              </Text>
                            )}
                          </View>
                        </View>

                        <View style={styles.switchRightGroup}>
                          <Text
                            style={[styles.switchStatusLabel, { color: theme.textSecondary }]}
                          >
                            {item.switchValue ? 'On' : 'Off'}
                          </Text>
                          <Switch
                            value={item.switchValue}
                            disabled={item.disabled}
                            onValueChange={item.onToggle}
                            trackColor={{
                              false: isDark ? '#334155' : '#CBD5E1',
                              true: primaryAccent,
                            }}
                            thumbColor="#FFFFFF"
                          />
                        </View>
                      </View>
                    ) : item.type === 'info' ? (
                      <View style={styles.rowItem}>
                        <View style={styles.rowLeftGroup}>
                          <View
                            style={[
                              styles.iconCircle,
                              { backgroundColor: item.iconBgColor || primaryAccent },
                            ]}
                          >
                            <PhosphorIcon name={item.icon} size={18} color="#FFFFFF" weight="bold" />
                          </View>
                          <Text numberOfLines={1} style={[styles.rowTitle, { color: theme.text }]}>
                            {item.title}
                          </Text>
                        </View>
                        {item.detail && (
                          <Text style={[styles.detailText, { color: theme.textSecondary }]}>
                            {item.detail}
                          </Text>
                        )}
                      </View>
                    ) : (
                      <TouchableOpacity
                        onPress={item.onPress}
                        style={styles.rowItem}
                        activeOpacity={0.65}
                      >
                        <View style={styles.rowLeftGroup}>
                          <View
                            style={[
                              styles.iconCircle,
                              { backgroundColor: item.iconBgColor || primaryAccent },
                            ]}
                          >
                            <PhosphorIcon name={item.icon} size={18} color="#FFFFFF" weight="bold" />
                          </View>
                          <View style={styles.rowTextGroup}>
                            <Text
                              numberOfLines={1}
                              style={[styles.rowTitle, { color: rowTitleColor }]}
                            >
                              {item.title}
                            </Text>
                            {item.subtitle && (
                              <Text
                                numberOfLines={1}
                                style={[styles.rowSubtitle, { color: theme.textSecondary }]}
                              >
                                {item.subtitle}
                              </Text>
                            )}
                          </View>
                        </View>

                        <View style={styles.rowRightGroup}>
                          {item.detail && (
                            <Text
                              numberOfLines={1}
                              style={[styles.detailText, { color: theme.textSecondary }]}
                            >
                              {item.detail}
                            </Text>
                          )}
                          <PhosphorIcon
                            name="CaretRight"
                            size={16}
                            color={theme.textSecondary}
                            weight="bold"
                          />
                        </View>
                      </TouchableOpacity>
                    )}

                    {!isLast && (
                      <View style={[styles.rowDivider, { backgroundColor: dividerColor }]} />
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>

      {/* Modals */}
      <EditProfileModal
        visible={editProfileModalVisible}
        onClose={() => setEditProfileModalVisible(false)}
        isDark={isDark}
        primaryAccent={primaryAccent}
        textColor={theme.text}
        textSecondaryColor={theme.textSecondary}
        nameInput={nameInput}
        onChangeName={setNameInput}
        emailInput={emailInput}
        onChangeEmail={setEmailInput}
        phoneInput={phoneInput}
        onChangePhone={setPhoneInput}
        cityInput={cityInput}
        onChangeCity={setCityInput}
        avatarUrl={editAvatarUrl}
        avatarEmoji={editAvatarEmoji}
        avatarColor={editAvatarColor}
        fallbackName={user?.name || 'U'}
        isSaving={isSavingProfile}
        onOpenAvatarPicker={() => {
          safeHaptic('light');
          setAvatarPickerVisible(true);
        }}
        onSave={handleSaveProfile}
      />

      <AvatarPickerModal
        visible={avatarPickerVisible}
        onClose={() => setAvatarPickerVisible(false)}
        initialAvatarUrl={editAvatarUrl}
        initialEmoji={editAvatarEmoji}
        initialColor={editAvatarColor}
        onSelectAvatar={(selection) => {
          setEditAvatarUrl(selection.avatarUrl);
          setEditAvatarEmoji(selection.avatarEmoji);
          setEditAvatarColor(selection.avatarColor);
        }}
      />

      <ChangePasswordModal
        visible={changePasswordModalVisible}
        onClose={() => setChangePasswordModalVisible(false)}
        isDark={isDark}
        primaryAccent={primaryAccent}
        textColor={theme.text}
        textSecondaryColor={theme.textSecondary}
      />

      <AchievementsModal
        visible={achievementsModalVisible}
        onClose={() => setAchievementsModalVisible(false)}
        unlockedAchievements={unlockedAchievements}
        isDark={isDark}
        primaryAccent={primaryAccent}
        textColor={theme.text}
        textSecondaryColor={theme.textSecondary}
      />

      <CurrencyModal
        visible={currencyModalVisible}
        onClose={() => setCurrencyModalVisible(false)}
        selectedCurrency={currency}
        onSelectCurrency={(next) => {
          setCurrency(next);
        }}
        isDark={isDark}
        primaryAccent={primaryAccent}
        textColor={theme.text}
        textSecondaryColor={theme.textSecondary}
      />

      <LanguageModal
        visible={languageModalVisible}
        onClose={() => setLanguageModalVisible(false)}
        selectedLanguage={language}
        onSelectLanguage={(next) => {
          setLanguage(next);
        }}
        isDark={isDark}
        primaryAccent={primaryAccent}
        textColor={theme.text}
        textSecondaryColor={theme.textSecondary}
      />

      <AccentColorModal
        visible={accentModalVisible}
        onClose={() => setAccentModalVisible(false)}
        selectedColor={primaryColor}
        onSelectColor={(next) => {
          setPrimaryColor(next);
        }}
        selectedCombo={colorCombo}
        onApplyCombination={(combo) => {
          applyColorCombination(combo);
        }}
        currentMode={mode}
        onSelectMode={(nextMode) => {
          setMode(nextMode);
        }}
        isDark={isDark}
        primaryAccent={primaryAccent}
        textColor={theme.text}
        textSecondaryColor={theme.textSecondary}
        surfaceBg={theme.surface}
        canvasBg={theme.background}
        borderColor={theme.border}
      />

      <HelpSupportModal
        visible={helpModalVisible}
        onClose={() => setHelpModalVisible(false)}
        onOpenDataRights={() => handleOpenLegal('rights')}
        isDark={isDark}
        primaryAccent={primaryAccent}
        textColor={theme.text}
        textSecondaryColor={theme.textSecondary}
      />

      <DataPrivacyModal
        visible={dataPrivacyModalVisible}
        isGuestUser={isGuestUser}
        onClose={() => setDataPrivacyModalVisible(false)}
      />

      <LegalPolicyModal
        visible={legalModalVisible}
        onClose={() => setLegalModalVisible(false)}
        initialTab={legalTab}
        theme={theme}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  backCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: Fonts.bold,
  },
  headerPlaceholder: {
    width: 38,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 6,
  },
  profileHeroSection: {
    alignItems: 'center',
    paddingVertical: 14,
    gap: 5,
  },
  avatarContainer: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    marginBottom: 4,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 10,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 26,
    fontFamily: Fonts.bold,
  },
  avatarEmoji: {
    fontSize: 34,
  },
  profileName: {
    fontSize: 20,
    fontFamily: Fonts.bold,
    letterSpacing: -0.3,
  },
  profileEmail: {
    fontSize: 13,
    fontFamily: Fonts.medium,
  },
  badgeSummaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    marginTop: 6,
    gap: 12,
  },
  badgePillItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  badgePillLabel: {
    fontSize: 10,
    fontFamily: Fonts.bold,
    letterSpacing: 0.5,
  },
  badgePillValue: {
    fontSize: 12,
    fontFamily: Fonts.bold,
  },
  badgePillDivider: {
    width: 1,
    height: 12,
  },
  sectionWrapper: {
    marginTop: 18,
  },
  sectionHeader: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    letterSpacing: 0.8,
    marginLeft: 10,
    marginBottom: 8,
  },
  sectionCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  disabledRow: {
    opacity: 0.45,
  },
  rowLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    marginRight: 8,
  },
  rowTextGroup: {
    flex: 1,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: 14,
    fontFamily: Fonts.bold,
    letterSpacing: -0.1,
  },
  rowSubtitle: {
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    marginTop: 1,
  },
  rowRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  detailText: {
    fontSize: 12.5,
    fontFamily: Fonts.medium,
  },
  switchRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  switchStatusLabel: {
    fontSize: 12.5,
    fontFamily: Fonts.medium,
  },
  rowDivider: {
    height: 1,
    marginLeft: 62,
  },
});
