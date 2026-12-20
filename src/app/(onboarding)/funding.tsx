import React, { useMemo, useState } from 'react';
import {
  Keyboard,
  StyleSheet,
  Platform,
  View,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { YStack, XStack } from 'tamagui';
import { useRouter, Href } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { Spacing, Fonts } from '@/constants/theme';
import { FormButton } from '@/components/ui/FormButton';
import { useAuthStore } from '@/store/authStore';
import { useGamificationStore } from '@/store/gamificationStore';
import { useCurrency } from '@/utils/currency';
import { safeHaptic } from '@/utils/haptics';

type AllowanceCycle = 'daily' | 'weekly' | 'monthly';

const DEFAULT_BUDGET_CATEGORIES = ['Food', 'Transportation', 'Miscellaneous', 'Entertainment'];

const PRESETS: Record<AllowanceCycle, number[]> = {
  daily: [100, 150, 200, 300, 500],
  weekly: [500, 1000, 1500, 2000, 3000],
  monthly: [3000, 5000, 8000, 10000, 15000],
};

export default function OnboardingAllowanceScreen() {
  const router = useRouter();
  const androidKeyboardHeight = useKeyboardHeight(Platform.OS === 'android');
  const { symbol: currencySymbol } = useCurrency();
  const user = useAuthStore((state) => state.user);
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const setupBudget = useGamificationStore((state) => state.setupBudget);
  const upsertPrimaryRecurringAllowance = useGamificationStore(
    (state) => state.upsertPrimaryRecurringAllowance
  );

  const [cycle, setCycle] = useState<AllowanceCycle>('weekly');
  const [amountInput, setAmountInput] = useState('1000');
  const [autoRepeat, setAutoRepeat] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<'allowance' | 'split'>('allowance');
  const [isFinishing, setIsFinishing] = useState(false);

  const parsedAmount = useMemo(() => {
    const cleaned = parseFloat(amountInput.replace(/,/g, ''));
    return Number.isFinite(cleaned) && cleaned > 0 ? cleaned : 0;
  }, [amountInput]);

  const markOnboardingComplete = async () => {
    if (!user || user.id === 'guest') return;
    try {
      await updateProfile(
        user.name || 'User',
        user.email || '',
        user.avatarColor,
        user.avatarEmoji,
        user.phone,
        user.city,
        user.schoolGrade,
        user.age,
        true,
        user.avatarUrl
      );
    } catch (err) {
      console.warn('[Onboarding] Failed to mark onboarding complete:', err);
    }
  };

  const handleSaveAndContinue = async () => {
    if (isFinishing) return;
    if (parsedAmount <= 0) {
      safeHaptic('error');
      return;
    }

    safeHaptic('success');
    setIsFinishing(true);
    try {
      const flexibleLimits: Record<string, number> = {};
      DEFAULT_BUDGET_CATEGORIES.forEach((cat) => {
        flexibleLimits[cat] = parsedAmount;
      });

      setupBudget(cycle, parsedAmount, DEFAULT_BUDGET_CATEGORIES, flexibleLimits);
      upsertPrimaryRecurringAllowance(cycle, parsedAmount, autoRepeat);
      await markOnboardingComplete();
      router.replace('/(tabs)' as Href);
    } finally {
      setIsFinishing(false);
    }
  };

  const handleSkip = async () => {
    if (isFinishing) return;
    safeHaptic('light');
    setIsFinishing(true);
    try {
      await markOnboardingComplete();
      router.replace('/(tabs)' as Href);
    } finally {
      setIsFinishing(false);
    }
  };

  return (
    <YStack flex={1} style={styles.screenRoot} minHeight={Platform.OS === 'web' ? '100vh' : '100%'}>
      <View style={styles.glowTop} pointerEvents="none" />

      <SafeAreaView style={styles.safeArea}>
        {/* Top Bar with Step Indicator & Always-Visible Skip Button */}
        <View style={styles.topBar}>
          <View style={styles.stepPill}>
            <Text style={styles.stepPillText}>STEP 2 OF 2</Text>
          </View>

          <TouchableOpacity
            onPress={handleSkip}
            disabled={isFinishing}
            activeOpacity={0.75}
            style={styles.topSkipBtn}
            accessibilityRole="button"
            accessibilityLabel="Skip recurring allowance setup"
          >
            <Text style={styles.topSkipText}>Skip</Text>
            <PhosphorIcon name="CaretRight" size={14} color="rgba(255, 255, 255, 0.78)" weight="bold" />
          </TouchableOpacity>
        </View>

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.flexOne}
        >
          <ScrollView
            contentContainerStyle={[
              styles.scrollContent,
              Platform.OS === 'android' && androidKeyboardHeight > 0
                ? { paddingBottom: androidKeyboardHeight + 24 }
                : null,
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
            <View style={{ width: '100%' }}>
            <Animated.View entering={FadeInDown.delay(80).duration(500)} style={styles.headerBlock}>
              <View style={styles.iconCircle}>
                <PhosphorIcon name="Wallet" size={30} color="#10B981" weight="duotone" />
              </View>
              <Text style={styles.heading}>Add Recurring Allowance</Text>
              <Text style={styles.subheading}>
                Choose how often you receive your allowance so Cbudget can automatically track and repeat it for you — or skip to start at {currencySymbol}0.
              </Text>
            </Animated.View>

            <Animated.View entering={FadeInDown.delay(160).duration(500)} style={styles.card}>
              {/* Sub-tab: Allowance vs Recommended Split */}
              <View style={styles.segmentTrack}>
                {(
                  [
                    { id: 'allowance', label: 'Recurring Allowance' },
                    { id: 'split', label: 'Recommended Split' },
                  ] as const
                ).map((tab) => {
                  const active = activeSubTab === tab.id;
                  return (
                    <TouchableOpacity
                      key={tab.id}
                      onPress={() => {
                        safeHaptic('light');
                        setActiveSubTab(tab.id);
                      }}
                      activeOpacity={0.8}
                      style={[styles.segmentBtn, active && styles.segmentBtnActiveDark]}
                    >
                      <Text
                        style={[
                          styles.segmentBtnText,
                          { color: active ? '#10B981' : 'rgba(255, 255, 255, 0.6)' },
                        ]}
                      >
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {activeSubTab === 'allowance' ? (
                <YStack gap={14}>
                  {/* Cycle Picker */}
                  <View style={styles.segmentTrack}>
                    {(['daily', 'weekly', 'monthly'] as AllowanceCycle[]).map((c) => {
                      const active = cycle === c;
                      const label = c.charAt(0).toUpperCase() + c.slice(1);
                      return (
                        <TouchableOpacity
                          key={c}
                          onPress={() => {
                            safeHaptic('light');
                            setCycle(c);
                            setAmountInput(String(PRESETS[c][1]));
                          }}
                          activeOpacity={0.8}
                          style={[styles.segmentBtn, active && styles.cycleBtnActive]}
                        >
                          <Text
                            style={[
                              styles.segmentBtnText,
                              { color: active ? '#FFFFFF' : 'rgba(255, 255, 255, 0.65)' },
                            ]}
                          >
                            {label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Amount Input */}
                  <YStack gap={6}>
                    <Text style={styles.inputLabel}>
                      {cycle.charAt(0).toUpperCase() + cycle.slice(1)} Allowance Amount
                    </Text>
                    <View style={styles.amountBox}>
                      <Text style={styles.currencyPrefix}>{currencySymbol}</Text>
                      <TextInput
                        value={amountInput}
                        onChangeText={(val) => setAmountInput(val.replace(/[^0-9.]/g, ''))}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor="rgba(255, 255, 255, 0.35)"
                        style={styles.amountInput}
                      />
                    </View>
                  </YStack>

                  {/* Quick Presets */}
                  <XStack flexWrap="wrap" gap={8}>
                    {PRESETS[cycle].map((val) => {
                      const selected = parsedAmount === val;
                      return (
                        <TouchableOpacity
                          key={val}
                          onPress={() => {
                            safeHaptic('light');
                            setAmountInput(String(val));
                          }}
                          activeOpacity={0.8}
                          style={[styles.presetChip, selected && styles.presetChipActive]}
                        >
                          <Text
                            style={[
                              styles.presetText,
                              { color: selected ? '#10B981' : 'rgba(255, 255, 255, 0.85)' },
                            ]}
                          >
                            {currencySymbol}
                            {val.toLocaleString()}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </XStack>

                  {/* Auto-Repeat Recurring Allowance Toggle */}
                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setAutoRepeat((prev) => !prev);
                    }}
                    activeOpacity={0.8}
                    style={[styles.autoRepeatBox, autoRepeat && styles.autoRepeatBoxActive]}
                  >
                    <PhosphorIcon
                      name={autoRepeat ? 'CheckCircle' : 'Clock'}
                      size={20}
                      color={autoRepeat ? '#10B981' : 'rgba(255, 255, 255, 0.5)'}
                      weight="fill"
                    />
                    <View style={styles.flexOne}>
                      <Text style={styles.autoRepeatTitle}>
                        Auto-Repeat {cycle.charAt(0).toUpperCase() + cycle.slice(1)} Allowance
                      </Text>
                      <Text style={styles.autoRepeatSub}>
                        {autoRepeat
                          ? `Automatically repeats ${
                              parsedAmount > 0
                                ? `${currencySymbol}${parsedAmount.toLocaleString()}`
                                : 'your allowance'
                            } every ${cycle === 'daily' ? 'day' : cycle === 'weekly' ? 'week' : 'month'}.`
                          : 'One-time budget only — you can turn on recurring allowance anytime in Budget.'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </YStack>
              ) : (
                <YStack gap={12}>
                  <XStack alignItems="center" justifyContent="space-between">
                    <XStack alignItems="center" gap={6}>
                      <PhosphorIcon name="Sparkle" size={16} color="#10B981" weight="fill" />
                      <Text style={styles.splitTitle}>Recommended Category Split</Text>
                    </XStack>
                    <Text style={styles.splitTotal}>
                      {currencySymbol}
                      {parsedAmount.toLocaleString()}
                    </Text>
                  </XStack>

                  {[
                    { label: '🍔 Food & Drinks (40%)', pct: 0.4 },
                    { label: '🚌 Transportation (25%)', pct: 0.25 },
                    { label: '📦 Miscellaneous (20%)', pct: 0.2 },
                    { label: '🎮 Entertainment (15%)', pct: 0.15 },
                  ].map((item) => (
                    <XStack
                      key={item.label}
                      justifyContent="space-between"
                      alignItems="center"
                      paddingVertical={4}
                    >
                      <Text style={styles.splitRowLabel}>{item.label}</Text>
                      <Text style={styles.splitRowVal}>
                        {currencySymbol}
                        {Math.round(parsedAmount * item.pct).toLocaleString()}
                      </Text>
                    </XStack>
                  ))}

                  <Text style={styles.splitNote}>
                    Guide only — no hard per-category caps as long as your total spending fits your{' '}
                    {currencySymbol}
                    {parsedAmount.toLocaleString()} allowance.
                  </Text>
                </YStack>
              )}
            </Animated.View>

            <Animated.View entering={FadeInDown.delay(240).duration(500)} style={styles.actionsBlock}>
              <FormButton
                variant="primary"
                height={52}
                glow
                loading={isFinishing}
                onPress={handleSaveAndContinue}
                disabled={parsedAmount <= 0 || isFinishing}
              >
                Save Recurring Allowance & Start
              </FormButton>

              <TouchableOpacity
                onPress={handleSkip}
                disabled={isFinishing}
                activeOpacity={0.75}
                style={styles.skipOutlineBtn}
                accessibilityRole="button"
                accessibilityLabel="Skip for now and start at zero balance"
              >
                <Text style={styles.skipOutlineText}>
                  Skip for Now (Start at {currencySymbol}0)
                </Text>
              </TouchableOpacity>
            </Animated.View>
            </View>
            </TouchableWithoutFeedback>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </YStack>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    backgroundColor: '#020F1E',
  },
  flexOne: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  glowTop: {
    position: 'absolute',
    top: -120,
    left: '50%',
    marginLeft: -180,
    width: 360,
    height: 360,
    borderRadius: 180,
    backgroundColor: '#10B981',
    opacity: 0.08,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing[24],
    paddingTop: 10,
    paddingBottom: 6,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  stepPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  stepPillText: {
    color: '#10B981',
    fontSize: 10.5,
    fontFamily: Fonts.bold,
    letterSpacing: 0.8,
  },
  topSkipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  topSkipText: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 12.5,
    fontFamily: Fonts.bold,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing[24],
    paddingVertical: 14,
    gap: 18,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  headerBlock: {
    alignItems: 'center',
    gap: 8,
  },
  iconCircle: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    color: '#FFFFFF',
    fontSize: 24,
    fontFamily: Fonts.extraBold,
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  subheading: {
    color: 'rgba(255, 255, 255, 0.65)',
    fontSize: 13,
    fontFamily: Fonts.medium,
    textAlign: 'center',
    lineHeight: 19,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderColor: 'rgba(255, 255, 255, 0.09)',
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentBtnActiveDark: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
  },
  cycleBtnActive: {
    backgroundColor: '#10B981',
  },
  segmentBtnText: {
    fontSize: 12,
    fontFamily: Fonts.bold,
  },
  inputLabel: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 12,
    fontFamily: Fonts.semiBold,
  },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderColor: '#10B981',
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    height: 54,
    gap: 8,
  },
  currencyPrefix: {
    fontSize: 22,
    fontFamily: Fonts.extraBold,
    color: '#10B981',
  },
  amountInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 24,
    fontFamily: Fonts.extraBold,
    padding: 0,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  presetChipActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderColor: '#10B981',
  },
  presetText: {
    fontSize: 12,
    fontFamily: Fonts.bold,
  },
  autoRepeatBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  autoRepeatBoxActive: {
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderColor: '#10B981',
  },
  autoRepeatTitle: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: Fonts.bold,
  },
  autoRepeatSub: {
    color: 'rgba(255, 255, 255, 0.65)',
    fontSize: 11,
    fontFamily: Fonts.medium,
    marginTop: 2,
    lineHeight: 15,
  },
  splitTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: Fonts.bold,
  },
  splitTotal: {
    fontSize: 13.5,
    fontFamily: Fonts.bold,
    color: '#10B981',
  },
  splitRowLabel: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: 13,
    fontFamily: Fonts.medium,
  },
  splitRowVal: {
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: Fonts.bold,
  },
  splitNote: {
    color: 'rgba(255, 255, 255, 0.55)',
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    lineHeight: 16,
    marginTop: 4,
  },
  actionsBlock: {
    gap: 10,
    paddingBottom: 10,
  },
  skipOutlineBtn: {
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipOutlineText: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 13.5,
    fontFamily: Fonts.bold,
  },
});
