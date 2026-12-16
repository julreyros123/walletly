import React, { useMemo, useState } from 'react';
import {
  StyleSheet,
  Platform,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { YStack, XStack } from 'tamagui';
import { useRouter, Href } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { useTheme } from '@/hooks/use-theme';
import { Spacing, Fonts } from '@/constants/theme';
import { BackgroundSystem } from '@/components/ui/BackgroundSystem';
import { FormButton } from '@/components/ui/FormButton';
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
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const router = useRouter();
  const { symbol: currencySymbol } = useCurrency();
  const setupBudget = useGamificationStore((state) => state.setupBudget);
  const upsertPrimaryRecurringAllowance = useGamificationStore(
    (state) => state.upsertPrimaryRecurringAllowance
  );

  const [cycle, setCycle] = useState<AllowanceCycle>('weekly');
  const [amountInput, setAmountInput] = useState('1000');
  const [autoRepeat, setAutoRepeat] = useState(true);
  const [activeSubTab, setActiveSubTab] = useState<'allowance' | 'split'>('allowance');

  const parsedAmount = useMemo(() => {
    const cleaned = parseFloat(amountInput.replace(/,/g, ''));
    return Number.isFinite(cleaned) && cleaned > 0 ? cleaned : 0;
  }, [amountInput]);

  const handleSaveAndContinue = () => {
    if (parsedAmount <= 0) {
      safeHaptic('error');
      return;
    }
    safeHaptic('success');

    const flexibleLimits: Record<string, number> = {};
    DEFAULT_BUDGET_CATEGORIES.forEach((cat) => {
      flexibleLimits[cat] = parsedAmount;
    });

    setupBudget(cycle, parsedAmount, DEFAULT_BUDGET_CATEGORIES, flexibleLimits);
    upsertPrimaryRecurringAllowance(cycle, parsedAmount, autoRepeat);
    router.replace('/(tabs)' as Href);
  };

  const handleSkip = () => {
    safeHaptic('light');
    router.replace('/(tabs)' as Href);
  };

  const cardBg = isDark ? '#131D31' : '#FFFFFF';
  const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : '#E2E8F0';
  const subBg = isDark ? 'rgba(15, 23, 42, 0.7)' : '#F8FAFC';

  return (
    <YStack flex={1} style={{ backgroundColor: theme.background }} minHeight={Platform.OS === 'web' ? '100vh' : '100%'}>
      <BackgroundSystem mode="tabs" />
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <Animated.View entering={FadeInDown.delay(80).duration(500)} style={styles.headerBlock}>
              <View style={styles.iconCircle}>
                <PhosphorIcon name="Wallet" size={32} color="#10B981" weight="duotone" />
              </View>
              <Text style={[styles.heading, { color: theme.text }]}>
                Set Your Allowance
              </Text>
              <Text style={[styles.subheading, { color: theme.textSecondary }]}>
                Choose how often you receive your allowance so Cbudget can automatically track and repeat it for you.
              </Text>
            </Animated.View>

            <Animated.View
              entering={FadeInDown.delay(160).duration(500)}
              style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}
            >
              {/* Sub-tab: Allowance vs Recommended Split */}
              <View style={[styles.segmentTrack, { backgroundColor: subBg, borderColor: cardBorder }]}>
                {(
                  [
                    { id: 'allowance', label: 'Allowance & Repeat' },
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
                      style={[
                        styles.segmentBtn,
                        active && {
                          backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentBtnText,
                          { color: active ? '#10B981' : theme.textSecondary },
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
                  <View style={[styles.segmentTrack, { backgroundColor: subBg, borderColor: cardBorder }]}>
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
                          style={[
                            styles.segmentBtn,
                            active && { backgroundColor: '#10B981' },
                          ]}
                        >
                          <Text
                            style={[
                              styles.segmentBtnText,
                              { color: active ? '#FFFFFF' : theme.textSecondary },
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
                    <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>
                      {cycle.charAt(0).toUpperCase() + cycle.slice(1)} Allowance Amount
                    </Text>
                    <View style={[styles.amountBox, { backgroundColor: subBg, borderColor: '#10B981' }]}>
                      <Text style={styles.currencyPrefix}>{currencySymbol}</Text>
                      <TextInput
                        value={amountInput}
                        onChangeText={(val) => setAmountInput(val.replace(/[^0-9.]/g, ''))}
                        keyboardType="numeric"
                        placeholder="0"
                        placeholderTextColor={theme.textSecondary}
                        style={[styles.amountInput, { color: theme.text }]}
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
                          style={[
                            styles.presetChip,
                            {
                              backgroundColor: selected ? 'rgba(16, 185, 129, 0.14)' : subBg,
                              borderColor: selected ? '#10B981' : cardBorder,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.presetText,
                              { color: selected ? '#10B981' : theme.text },
                            ]}
                          >
                            {currencySymbol}{val.toLocaleString()}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </XStack>

                  {/* Auto-Repeat Toggle */}
                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setAutoRepeat((prev) => !prev);
                    }}
                    activeOpacity={0.8}
                    style={[
                      styles.autoRepeatBox,
                      {
                        backgroundColor: autoRepeat ? 'rgba(16, 185, 129, 0.1)' : subBg,
                        borderColor: autoRepeat ? '#10B981' : cardBorder,
                      },
                    ]}
                  >
                    <PhosphorIcon
                      name={autoRepeat ? 'CheckCircle' : 'Clock'}
                      size={20}
                      color={autoRepeat ? '#10B981' : theme.textSecondary}
                      weight="fill"
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.autoRepeatTitle, { color: theme.text }]}>
                        Auto-Repeat {cycle.charAt(0).toUpperCase() + cycle.slice(1)} Allowance
                      </Text>
                      <Text style={[styles.autoRepeatSub, { color: theme.textSecondary }]}>
                        {autoRepeat
                          ? `Automatically repeats ${parsedAmount > 0 ? `${currencySymbol}${parsedAmount.toLocaleString()}` : 'your allowance'} every ${cycle === 'daily' ? 'day' : cycle === 'weekly' ? 'week' : 'month'}.`
                          : 'Manual mode — you can enable auto-repeat anytime in Budget.'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                </YStack>
              ) : (
                <YStack gap={12}>
                  <XStack alignItems="center" justifyContent="space-between">
                    <XStack alignItems="center" gap={6}>
                      <PhosphorIcon name="Sparkle" size={16} color="#10B981" weight="fill" />
                      <Text style={[styles.splitTitle, { color: theme.text }]}>
                        Recommended Category Split
                      </Text>
                    </XStack>
                    <Text style={styles.splitTotal}>
                      {currencySymbol}{parsedAmount.toLocaleString()}
                    </Text>
                  </XStack>

                  {[
                    { label: '🍔 Food & Drinks (40%)', pct: 0.40 },
                    { label: '🚌 Transportation (25%)', pct: 0.25 },
                    { label: '📦 Miscellaneous (20%)', pct: 0.20 },
                    { label: '🎮 Entertainment (15%)', pct: 0.15 },
                  ].map((item) => (
                    <XStack key={item.label} justifyContent="space-between" alignItems="center" paddingVertical={4}>
                      <Text style={[styles.splitRowLabel, { color: theme.textSecondary }]}>
                        {item.label}
                      </Text>
                      <Text style={[styles.splitRowVal, { color: theme.text }]}>
                        {currencySymbol}{Math.round(parsedAmount * item.pct).toLocaleString()}
                      </Text>
                    </XStack>
                  ))}

                  <Text style={[styles.splitNote, { color: theme.textSecondary }]}>
                    Guide only — no hard per-category caps as long as your total spending fits your {currencySymbol}{parsedAmount.toLocaleString()} allowance.
                  </Text>
                </YStack>
              )}
            </Animated.View>

            <Animated.View entering={FadeInDown.delay(240).duration(500)} style={styles.actionsBlock}>
              <FormButton
                variant="primary"
                onPress={handleSaveAndContinue}
                disabled={parsedAmount <= 0}
              >
                Save Allowance & Start
              </FormButton>

              <TouchableOpacity onPress={handleSkip} activeOpacity={0.7} style={styles.skipBtn}>
                <Text style={[styles.skipText, { color: theme.textSecondary }]}>
                  Skip for now (start at {currencySymbol}0)
                </Text>
              </TouchableOpacity>
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </YStack>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing[24],
    paddingVertical: Spacing[24],
    gap: 20,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  headerBlock: {
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    fontSize: 24,
    fontFamily: Fonts.extraBold,
    textAlign: 'center',
  },
  subheading: {
    fontSize: 13.5,
    fontFamily: Fonts.medium,
    textAlign: 'center',
    lineHeight: 20,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  segmentTrack: {
    flexDirection: 'row',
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
  segmentBtnText: {
    fontSize: 12.5,
    fontFamily: Fonts.bold,
  },
  inputLabel: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
  },
  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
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
    fontSize: 24,
    fontFamily: Fonts.extraBold,
    padding: 0,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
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
  },
  autoRepeatTitle: {
    fontSize: 13,
    fontFamily: Fonts.bold,
  },
  autoRepeatSub: {
    fontSize: 11,
    fontFamily: Fonts.medium,
    marginTop: 2,
    lineHeight: 15,
  },
  splitTitle: {
    fontSize: 14.5,
    fontFamily: Fonts.bold,
  },
  splitTotal: {
    fontSize: 13.5,
    fontFamily: Fonts.bold,
    color: '#10B981',
  },
  splitRowLabel: {
    fontSize: 13,
    fontFamily: Fonts.medium,
  },
  splitRowVal: {
    fontSize: 14,
    fontFamily: Fonts.bold,
  },
  splitNote: {
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    lineHeight: 16,
    marginTop: 4,
  },
  actionsBlock: {
    gap: 12,
  },
  skipBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  skipText: {
    fontSize: 13,
    fontFamily: Fonts.semiBold,
  },
});
