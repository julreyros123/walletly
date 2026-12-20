import React, { useState, useEffect, useMemo } from 'react';
import {
  Keyboard,
  Modal,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { useTheme } from '@/hooks/use-theme';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { Fonts } from '@/constants/theme';
import { safeHaptic } from '@/utils/haptics';

export type BudgetCycleType = 'daily' | 'weekly' | 'monthly';

export interface SetBudgetModalProps {
  visible: boolean;
  onClose: () => void;
  currentCycle: BudgetCycleType;
  initialAmount: number;
  initialAutoRepeat?: boolean;
  currencySymbol: string;
  onSave: (cycle: BudgetCycleType, amount: number, autoRepeat: boolean) => void;
}

const PRESETS_BY_CURRENCY: Record<string, Record<BudgetCycleType, number[]>> = {
  PHP: {
    daily: [50, 100, 150, 200, 300, 500],
    weekly: [500, 1000, 1500, 2000, 3000, 5000],
    monthly: [3000, 5000, 8000, 10000, 15000, 20000],
  },
  USD: {
    daily: [2, 5, 10, 15, 20, 30],
    weekly: [25, 50, 75, 100, 150, 250],
    monthly: [100, 150, 200, 300, 500, 800],
  },
  EUR: {
    daily: [2, 5, 10, 15, 20, 30],
    weekly: [25, 50, 75, 100, 150, 250],
    monthly: [100, 150, 200, 300, 500, 800],
  },
  GBP: {
    daily: [2, 5, 10, 15, 20, 25],
    weekly: [20, 40, 60, 80, 120, 200],
    monthly: [80, 120, 180, 250, 400, 650],
  },
};

const CYCLE_META: Record<BudgetCycleType, { title: string; subtitle: string; icon: string }> = {
  daily: {
    title: 'Daily Baon Limit',
    subtitle: 'Set how much you plan to spend per day',
    icon: 'Sun',
  },
  weekly: {
    title: 'Weekly Allowance',
    subtitle: 'Set your overall allowance limit for the week',
    icon: 'CalendarX',
  },
  monthly: {
    title: 'Monthly Budget',
    subtitle: 'Set your total target spending for the month',
    icon: 'Wallet',
  },
};

export function SetBudgetModal({
  visible,
  onClose,
  currentCycle,
  initialAmount,
  initialAutoRepeat = true,
  currencySymbol,
  onSave,
}: SetBudgetModalProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';

  const [selectedCycle, setSelectedCycle] = useState<BudgetCycleType>(currentCycle);
  const [amountInput, setAmountInput] = useState<string>('');
  const [autoRepeat, setAutoRepeat] = useState<boolean>(initialAutoRepeat);
  const [modalTab, setModalTab] = useState<'allowance' | 'split'>('allowance');
  const androidKeyboardHeight = useKeyboardHeight(visible && Platform.OS === 'android');

  const activeCurrencyKey =
    currencySymbol === '$' ? 'USD' : currencySymbol === '€' ? 'EUR' : currencySymbol === '£' ? 'GBP' : 'PHP';
  const cyclePresets = (PRESETS_BY_CURRENCY[activeCurrencyKey] || PRESETS_BY_CURRENCY.PHP)[selectedCycle];

  useEffect(() => {
    if (visible) {
      setSelectedCycle(currentCycle);
      setAmountInput(initialAmount > 0 ? initialAmount.toString() : '');
      setAutoRepeat(initialAutoRepeat);
      setModalTab('allowance');
    }
  }, [visible, currentCycle, initialAmount, initialAutoRepeat]);

  const parsedAmount = useMemo(() => {
    const num = parseFloat(amountInput.replace(/,/g, ''));
    return isNaN(num) || num <= 0 ? 0 : num;
  }, [amountInput]);

  const categoryBreakdown = useMemo(() => {
    if (parsedAmount <= 0) return null;
    return {
      food: Math.round(parsedAmount * 0.40),
      transport: Math.round(parsedAmount * 0.25),
      miscellaneous: Math.round(parsedAmount * 0.20),
      entertainment: Math.round(parsedAmount * 0.15),
    };
  }, [parsedAmount]);

  const handleSelectPreset = (val: number) => {
    safeHaptic('light');
    setAmountInput(val.toString());
  };

  const handleCycleChange = (cycle: BudgetCycleType) => {
    safeHaptic('light');
    setSelectedCycle(cycle);
  };

  const handleSave = () => {
    if (parsedAmount <= 0) {
      safeHaptic('error');
      return;
    }
    safeHaptic('success');
    onSave(selectedCycle, parsedAmount, autoRepeat);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.backdrop,
          Platform.OS === 'android' && androidKeyboardHeight > 0
            ? { paddingBottom: androidKeyboardHeight + 12 }
            : null,
        ]}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => {
            Keyboard.dismiss();
            onClose();
          }}
        />

        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          {/* Top Header */}
          <View style={styles.headerRow}>
            <View style={[styles.headerLeft, { flex: 1, marginRight: 10 }]}>
              <View
                style={[
                  styles.iconPill,
                  { backgroundColor: theme.primaryTint },
                ]}
              >
                <PhosphorIcon name="Wallet" size={20} color={theme.primary} weight="fill" />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.title,
                    { color: theme.text, fontFamily: Fonts.bold },
                  ]}
                  numberOfLines={1}
                >
                  {CYCLE_META[selectedCycle].title}
                </Text>
                <Text
                  style={[
                    styles.subtitle,
                    { color: theme.textSecondary, fontFamily: Fonts.medium },
                  ]}
                  numberOfLines={2}
                >
                  {CYCLE_META[selectedCycle].subtitle}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={() => {
                safeHaptic('light');
                onClose();
              }}
              style={[
                styles.closeButton,
                {
                  backgroundColor: theme.backgroundElement,
                  borderWidth: 1,
                  borderColor: theme.border,
                },
              ]}
              activeOpacity={0.7}
            >
              <PhosphorIcon
                name="X"
                size={15}
                color={theme.textSecondary}
                weight="bold"
              />
            </TouchableOpacity>
          </View>

          {/* Modal Sub-Tabs: Allowance vs Recommended Split */}
          <View
            style={[
              styles.cycleTrack,
              {
                marginHorizontal: 20,
                marginBottom: 12,
                backgroundColor: theme.background,
                borderColor: theme.border,
              },
            ]}
          >
            {(
              [
                { id: 'allowance', label: 'Allowance & Repeat' },
                { id: 'split', label: 'Recommended Split' },
              ] as const
            ).map((tab) => {
              const active = modalTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => {
                    safeHaptic('light');
                    setModalTab(tab.id);
                  }}
                  style={[
                    styles.cycleTab,
                    active && {
                      backgroundColor: theme.primary,
                      shadowColor: theme.primary,
                      shadowOffset: { width: 0, height: 2 },
                      shadowOpacity: 0.22,
                      shadowRadius: 4,
                      elevation: 2,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.cycleTabText,
                      {
                        color: active ? '#FFFFFF' : theme.textSecondary,
                        fontFamily: active ? Fonts.bold : Fonts.medium,
                      },
                    ]}
                    numberOfLines={1}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {modalTab === 'allowance' ? (
            <>
            {/* Cycle Selector Chips */}
            <View
              style={[
                styles.cycleTrack,
                {
                  backgroundColor: theme.background,
                  borderColor: theme.border,
                },
              ]}
            >
              {(['daily', 'weekly', 'monthly'] as BudgetCycleType[]).map((cycle) => {
                const isSelected = selectedCycle === cycle;
                const label = cycle === 'daily' ? 'Daily' : cycle === 'weekly' ? 'Weekly' : 'Monthly';
                return (
                  <TouchableOpacity
                    key={cycle}
                    onPress={() => handleCycleChange(cycle)}
                    style={[
                      styles.cycleTab,
                      isSelected && {
                        backgroundColor: theme.primaryTint,
                        borderWidth: 1,
                        borderColor: theme.primaryBorder,
                      },
                    ]}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.cycleTabText,
                        {
                          color: isSelected
                            ? isDark
                              ? theme.primaryLight
                              : theme.primary
                            : theme.textSecondary,
                          fontFamily: isSelected ? Fonts.bold : Fonts.medium,
                        },
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Hero Amount Input Field */}
            <View style={styles.inputSection}>
              <Text
                style={[
                  styles.inputLabel,
                  { color: theme.textSecondary, fontFamily: Fonts.semiBold },
                ]}
              >
                Target Amount
              </Text>

              <View
                style={[
                  styles.heroInputContainer,
                  {
                    backgroundColor: theme.background,
                    borderColor: parsedAmount > 0 ? theme.primary : theme.border,
                  },
                ]}
              >
                <View style={styles.currencyBadge}>
                  <Text style={[styles.currencyText, { fontFamily: Fonts.bold, color: isDark ? theme.primaryLight : theme.primary }]}>
                    {currencySymbol}
                  </Text>
                </View>

                <TextInput
                  value={amountInput}
                  onChangeText={(text) => {
                    const cleaned = text.replace(/[^0-9.]/g, '');
                    setAmountInput(cleaned);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.textInput,
                    {
                      color: theme.text,
                      fontFamily: Fonts.extraBold,
                    },
                  ]}
                  maxLength={10}
                />

                {amountInput.length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setAmountInput('');
                    }}
                    style={styles.clearBtn}
                  >
                    <PhosphorIcon
                      name="XCircle"
                      size={18}
                      color={theme.textSecondary}
                      weight="fill"
                    />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Quick Preset Pills */}
            <View style={styles.presetSection}>
              <Text
                style={[
                  styles.presetSectionLabel,
                  { color: theme.textSecondary, fontFamily: Fonts.semiBold },
                ]}
              >
                Quick Presets
              </Text>
              <View style={styles.presetsGrid}>
                {cyclePresets.map((val) => {
                  const isCurrent = parsedAmount === val;
                  return (
                    <TouchableOpacity
                      key={val}
                      onPress={() => handleSelectPreset(val)}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: isCurrent
                            ? theme.primaryTint
                            : theme.backgroundElement,
                          borderColor: isCurrent
                            ? theme.primary
                            : theme.border,
                        },
                      ]}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          {
                            color: isCurrent
                              ? isDark
                                ? theme.primaryLight
                                : theme.primary
                              : theme.text,
                            fontFamily: isCurrent ? Fonts.bold : Fonts.semiBold,
                          },
                        ]}
                      >
                        {currencySymbol}{val.toLocaleString()}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Auto-Repeat Allowance Toggle */}
            <TouchableOpacity
              onPress={() => {
                safeHaptic('light');
                setAutoRepeat((prev) => !prev);
              }}
              activeOpacity={0.8}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                padding: 12,
                borderRadius: 14,
                borderWidth: 1,
                marginTop: 4,
                backgroundColor: autoRepeat
                  ? theme.primaryTint
                  : theme.backgroundElement,
                borderColor: autoRepeat
                  ? theme.primaryBorder
                  : theme.border,
              }}
            >
              <PhosphorIcon
                name={autoRepeat ? 'CheckCircle' : 'Clock'}
                size={20}
                color={autoRepeat ? (isDark ? theme.primaryLight : theme.primary) : theme.textSecondary}
                weight="fill"
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: theme.text,
                    fontSize: 13,
                    fontFamily: Fonts.bold,
                  }}
                >
                  Auto-Repeat Allowance ({selectedCycle.charAt(0).toUpperCase() + selectedCycle.slice(1)})
                </Text>
                <Text
                  style={{
                    color: theme.textSecondary,
                    fontSize: 11,
                    fontFamily: Fonts.medium,
                    marginTop: 1,
                  }}
                >
                  {autoRepeat
                    ? `Automatically renews ${parsedAmount > 0 ? `${currencySymbol}${parsedAmount.toLocaleString()}` : 'your allowance'} every ${selectedCycle === 'daily' ? 'day' : selectedCycle === 'weekly' ? 'week' : 'month'}.`
                    : 'Manual mode — update your allowance whenever you want.'}
                </Text>
              </View>
            </TouchableOpacity>
            </>
            ) : (
            /* Smart Category Preview Tab */
            <View
              style={[
                styles.previewContainer,
                {
                  backgroundColor: theme.background,
                  borderColor: theme.border,
                },
              ]}
            >
              <View style={styles.previewHeader}>
                <PhosphorIcon name="Sparkle" size={15} color={isDark ? theme.primaryLight : theme.primary} weight="fill" />
                <Text
                  style={[
                    styles.previewTitle,
                    { color: theme.text, fontFamily: Fonts.bold },
                  ]}
                >
                  Recommended Category Split
                </Text>
              </View>

              {categoryBreakdown ? (
                <View style={styles.breakdownList}>
                  <View style={styles.breakdownRow}>
                    <Text style={[styles.breakdownLabel, { color: theme.textSecondary, fontFamily: Fonts.medium }]}>
                      🍔 Food & Drinks (40%)
                    </Text>
                    <Text style={[styles.breakdownVal, { color: theme.text, fontFamily: Fonts.bold }]}>
                      {currencySymbol}{categoryBreakdown.food.toLocaleString()}
                    </Text>
                  </View>
                  <View style={styles.breakdownRow}>
                    <Text style={[styles.breakdownLabel, { color: theme.textSecondary, fontFamily: Fonts.medium }]}>
                      🚌 Commute / Transport (25%)
                    </Text>
                    <Text style={[styles.breakdownVal, { color: theme.text, fontFamily: Fonts.bold }]}>
                      {currencySymbol}{categoryBreakdown.transport.toLocaleString()}
                    </Text>
                  </View>
                  <View style={styles.breakdownRow}>
                    <Text style={[styles.breakdownLabel, { color: theme.textSecondary, fontFamily: Fonts.medium }]}>
                      📦 Miscellaneous (20%)
                    </Text>
                    <Text style={[styles.breakdownVal, { color: theme.text, fontFamily: Fonts.bold }]}>
                      {currencySymbol}{categoryBreakdown.miscellaneous.toLocaleString()}
                    </Text>
                  </View>
                  <View style={styles.breakdownRow}>
                    <Text style={[styles.breakdownLabel, { color: theme.textSecondary, fontFamily: Fonts.medium }]}>
                      🎮 Entertainment (15%)
                    </Text>
                    <Text style={[styles.breakdownVal, { color: theme.text, fontFamily: Fonts.bold }]}>
                      {currencySymbol}{categoryBreakdown.entertainment.toLocaleString()}
                    </Text>
                  </View>
                  <Text
                    style={{
                      color: theme.textSecondary,
                      fontSize: 11,
                      fontFamily: Fonts.medium,
                      marginTop: 8,
                      lineHeight: 16,
                    }}
                  >
                    Advisory guide only — there are no hard per-category caps as long as your total spending fits your {currencySymbol}{parsedAmount.toLocaleString()} allowance.
                  </Text>
                </View>
              ) : (
                <Text
                  style={[
                    styles.emptyPreviewText,
                    { color: theme.textSecondary, fontFamily: Fonts.medium },
                  ]}
                >
                  Enter an allowance amount in the Allowance tab to preview the recommended split.
                </Text>
              )}
            </View>
            )}
          </ScrollView>

          {/* Action Buttons */}
          <View
            style={[
              styles.buttonRow,
              {
                borderTopColor: theme.border,
              },
            ]}
          >
            <TouchableOpacity
              onPress={() => {
                safeHaptic('light');
                onClose();
              }}
              style={[
                styles.cancelBtn,
                {
                  backgroundColor: theme.backgroundElement,
                  borderWidth: 1,
                  borderColor: theme.border,
                },
              ]}
              activeOpacity={0.7}
            >
              <Text
                style={[
                  styles.cancelBtnText,
                  { color: theme.textSecondary, fontFamily: Fonts.bold },
                ]}
              >
                Cancel
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleSave}
              disabled={parsedAmount <= 0}
              style={[
                styles.submitBtn,
                {
                  backgroundColor: theme.primary,
                  shadowColor: theme.primary,
                  opacity: parsedAmount <= 0 ? 0.5 : 1,
                },
              ]}
              activeOpacity={0.85}
            >
              <PhosphorIcon name="CheckCircle" size={18} color="#FFFFFF" weight="fill" />
              <Text style={[styles.submitBtnText, { fontFamily: Fonts.bold }]}>
                Save Budget
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '90%',
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.2,
        shadowRadius: 24,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconPill: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 16,
  },
  cycleTrack: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
  },
  cycleTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cycleTabText: {
    fontSize: 12,
  },
  inputSection: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 12,
    letterSpacing: 0.2,
  },
  heroInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 16,
    paddingHorizontal: 12,
    height: 56,
  },
  currencyBadge: {
    paddingHorizontal: 6,
  },
  currencyText: {
    fontSize: 22,
    color: '#10B981',
  },
  textInput: {
    flex: 1,
    fontSize: 22,
    paddingHorizontal: 6,
    letterSpacing: -0.5,
  },
  clearBtn: {
    padding: 4,
  },
  presetSection: {
    gap: 8,
  },
  presetSectionLabel: {
    fontSize: 11.5,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  presetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    width: '31%',
    flexGrow: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipText: {
    fontSize: 12,
  },
  previewContainer: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    gap: 8,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  previewTitle: {
    fontSize: 12,
  },
  breakdownList: {
    gap: 6,
    marginTop: 2,
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  breakdownLabel: {
    fontSize: 11,
  },
  breakdownVal: {
    fontSize: 11.5,
  },
  emptyPreviewText: {
    fontSize: 11.5,
    lineHeight: 16,
    paddingVertical: 4,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 13,
  },
  submitBtn: {
    flex: 1.8,
    backgroundColor: '#10B981',
    paddingVertical: 12,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...Platform.select({
      ios: {
        shadowColor: '#10B981',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.35,
        shadowRadius: 8,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
  },
});
