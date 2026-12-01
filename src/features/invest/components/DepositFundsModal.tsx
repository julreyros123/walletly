import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getCycleMetrics, useGamificationStore } from '@/store/gamificationStore';
import { toast } from '@/store/toastStore';
import { formatNumberMask, parseMaskedNumber, useCurrency } from '@/utils/currency';
import {
  BUDGET_STATUS,
  computeInvestmentAllocation,
  evaluateBudget,
} from '@/utils/decisionEngine';
import { safeHaptic } from '@/utils/haptics';
import { useState } from 'react';
import {
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface DepositFundsModalProps {
  visible: boolean;
  onClose: () => void;
}

type FundingMode = 'add' | 'set';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const MAX_SIMULATION_CASH = 10_000_000;
const QUICK_AMOUNT_PRESETS = [1000, 5000, 10000, 50000];

export function DepositFundsModal({ visible, onClose }: DepositFundsModalProps) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const { currency: currencyCode, symbol: currencySymbol } = useCurrency();
  const store = useGamificationStore();
  const virtualBalance = store.virtualBalance;
  const addSimulationCash = store.addSimulationCash;
  const setSimulationCash = store.setSimulationCash;

  const [mode, setMode] = useState<FundingMode>('add');
  const [amount, setAmount] = useState('');

  const handleClose = () => {
    setAmount('');
    setMode('add');
    onClose();
  };

  const cycleMetrics = getCycleMetrics(store, currencyCode);
  const budgetEval = evaluateBudget(cycleMetrics.limit, cycleMetrics.spent, currencySymbol);
  const allocationRec = computeInvestmentAllocation(
    budgetEval.status,
    budgetEval.remainingBudget,
    undefined,
    currencySymbol
  );

  const numericAmount = parseMaskedNumber(amount);
  const hasTypedValue = amount.trim().length > 0;
  const isOverCap =
    mode === 'add'
      ? virtualBalance + numericAmount > MAX_SIMULATION_CASH
      : numericAmount > MAX_SIMULATION_CASH;
  const canSubmit =
    !isOverCap && (mode === 'add' ? numericAmount > 0 : hasTypedValue && numericAmount >= 0);

  const previewBalance =
    mode === 'add'
      ? virtualBalance + Math.max(0, numericAmount)
      : hasTypedValue
        ? Math.max(0, numericAmount)
        : virtualBalance;

  const handleSubmit = () => {
    if (!canSubmit) {
      safeHaptic('error');
      if (isOverCap) {
        toast.warning(
          'Limit Reached',
          `Maximum simulated buying power is ${currencySymbol}${MAX_SIMULATION_CASH.toLocaleString()}.`
        );
      } else {
        toast.warning('Enter an Amount', 'Please enter how much simulated cash you want to use.');
      }
      return;
    }

    safeHaptic('success');
    if (mode === 'add') {
      addSimulationCash(numericAmount, 0);
      toast.success(
        'Simulation Cash Added',
        `Added ${currencySymbol}${numericAmount.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })} to your virtual Buying Power.`
      );
    } else {
      setSimulationCash(numericAmount);
      toast.success(
        'Buying Power Updated',
        `Virtual Buying Power set to ${currencySymbol}${numericAmount.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}.`
      );
    }

    handleClose();
  };

  const handleQuickFill = (val: number) => {
    safeHaptic('light');
    setAmount(formatNumberMask(val.toString()));
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={handleClose}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={styles.overlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.keyboardContainer}
          >
            <View
              style={[
                styles.sheet,
                {
                  backgroundColor: isDark ? '#111827' : '#FFFFFF',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.09)' : '#E2E8F0',
                  paddingBottom: Math.max(insets.bottom, 24),
                },
              ]}
            >
              {/* Drag Handle */}
              <View
                style={[
                  styles.dragPill,
                  { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(0, 0, 0, 0.15)' },
                ]}
              />

              {/* Header Navigation Bar */}
              <View style={styles.header}>
                <View style={styles.headerTitleGroup}>
                  <Text style={[styles.headerTitle, { color: theme.text }]}>Simulation Funds</Text>
                  <Text style={[styles.headerSubtitle, { color: theme.textSecondary }]}>
                    Choose how much virtual cash to practice investing with
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => {
                    safeHaptic('light');
                    handleClose();
                  }}
                  style={[
                    styles.closeBtn,
                    { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)' },
                  ]}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <PhosphorIcon name="X" size={16} color={theme.textSecondary} weight="bold" />
                </TouchableOpacity>
              </View>

              {/* Mode Switcher: Add Cash vs Set Balance */}
              <View
                style={[
                  styles.modeSwitchTrack,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#F1F5F9',
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E2E8F0',
                  },
                ]}
              >
                <TouchableOpacity
                  style={[
                    styles.modeSwitchBtn,
                    mode === 'add' && styles.modeSwitchBtnActive,
                  ]}
                  onPress={() => {
                    safeHaptic('light');
                    setMode('add');
                    setAmount('');
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.modeSwitchText,
                      { color: mode === 'add' ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    Add Virtual Cash
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modeSwitchBtn,
                    mode === 'set' && styles.modeSwitchBtnActive,
                  ]}
                  onPress={() => {
                    safeHaptic('light');
                    setMode('set');
                    setAmount('');
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.modeSwitchText,
                      { color: mode === 'set' ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    Set Buying Power
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Balance Preview Card */}
              <View
                style={[
                  styles.previewContainer,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#F8FAFC',
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.07)' : '#E2E8F0',
                  },
                ]}
              >
                <View style={styles.accountCard}>
                  <View style={[styles.accountIconWrap, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
                    <PhosphorIcon name="ChartLineUp" size={18} color="#10B981" weight="fill" />
                  </View>
                  <View style={styles.accountInfo}>
                    <Text style={[styles.accountName, { color: theme.text }]}>
                      Simulated Buying Power
                    </Text>
                    <Text style={[styles.accountDesc, { color: theme.textSecondary }]}>
                      Current: {currencySymbol}
                      {virtualBalance.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </Text>
                  </View>
                  <View style={styles.accountBadge}>
                    <Text style={styles.accountBadgeText}>SIMULATOR</Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.previewDivider,
                    { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#E2E8F0' },
                  ]}
                />

                <View style={styles.previewResultRow}>
                  <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>
                    New Buying Power
                  </Text>
                  <Text style={styles.previewResultValue}>
                    {currencySymbol}
                    {previewBalance.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </Text>
                </View>
              </View>

              {/* Large Hero Currency Input */}
              <View
                style={[
                  styles.heroInputCard,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : '#F8FAFC',
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0',
                  },
                  isOverCap && styles.heroInputCardError,
                ]}
              >
                <Text style={styles.heroPrefix}>{currencySymbol}</Text>
                <TextInput
                  style={[styles.heroInput, { color: theme.text }]}
                  placeholder="0.00"
                  placeholderTextColor={isDark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(0, 0, 0, 0.25)'}
                  keyboardType="numeric"
                  value={amount}
                  onChangeText={(val) => setAmount(formatNumberMask(val))}
                  autoFocus={true}
                  selectionColor="#10B981"
                />
              </View>

              {isOverCap && (
                <View style={styles.errorNotice}>
                  <PhosphorIcon name="Warning" size={14} color="#EF4444" weight="fill" />
                  <Text style={styles.errorNoticeText}>
                    Maximum buying power is {currencySymbol}{MAX_SIMULATION_CASH.toLocaleString()}
                  </Text>
                </View>
              )}

              {/* RB-PFDSE Equation 2 Recommendation Banner */}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  borderRadius: 10,
                  borderWidth: 1,
                  marginBottom: 10,
                  backgroundColor:
                    budgetEval.status === BUDGET_STATUS.WITHIN_BUDGET
                      ? 'rgba(16, 185, 129, 0.1)'
                      : 'rgba(245, 158, 11, 0.1)',
                  borderColor:
                    budgetEval.status === BUDGET_STATUS.WITHIN_BUDGET
                      ? 'rgba(16, 185, 129, 0.28)'
                      : 'rgba(245, 158, 11, 0.28)',
                }}
              >
                <PhosphorIcon
                  name={
                    budgetEval.status === BUDGET_STATUS.WITHIN_BUDGET
                      ? 'CheckCircle'
                      : 'Warning'
                  }
                  size={15}
                  color={
                    budgetEval.status === BUDGET_STATUS.WITHIN_BUDGET
                      ? '#10B981'
                      : '#F59E0B'
                  }
                  weight="fill"
                />
                <Text
                  style={{
                    flex: 1,
                    fontSize: 11.5,
                    fontFamily: Fonts.semiBold,
                    color: theme.text,
                    lineHeight: 16,
                  }}
                >
                  {allocationRec.message}
                </Text>
                {!allocationRec.isGated && allocationRec.recommendedAllocation > 0 ? (
                  <TouchableOpacity
                    onPress={() =>
                      handleQuickFill(Number(allocationRec.recommendedAllocation.toFixed(2)))
                    }
                    style={{
                      backgroundColor: '#10B981',
                      paddingHorizontal: 9,
                      paddingVertical: 5,
                      borderRadius: 8,
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 10.5, fontFamily: Fonts.bold }}>
                      Use 20%
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* Quick Amount Preset Chips */}
              <View style={styles.presetsRow}>
                {QUICK_AMOUNT_PRESETS.map((preset) => (
                  <TouchableOpacity
                    key={preset}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#F1F5F9',
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E2E8F0',
                      },
                    ]}
                    onPress={() => handleQuickFill(preset)}
                  >
                    <Text style={[styles.presetText, { color: isDark ? '#FFFFFF' : '#1E293B' }]}>
                      {mode === 'add' ? '+' : ''}
                      {currencySymbol}
                      {preset >= 1000 ? `${preset / 1000}k` : preset}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Sandbox Info Notice */}
              <View
                style={[
                  styles.metaTable,
                  {
                    backgroundColor: isDark ? 'rgba(56, 189, 248, 0.06)' : '#F0F9FF',
                    borderColor: isDark ? 'rgba(56, 189, 248, 0.16)' : '#BAE6FD',
                  },
                ]}
              >
                <View style={styles.noticeRow}>
                  <PhosphorIcon name="Info" size={15} color="#38BDF8" weight="fill" />
                  <Text style={[styles.noticeText, { color: isDark ? '#BAE6FD' : '#0369A1' }]}>
                    Virtual practice funds only — updating this amount does not deduct from your Current Balance or budget.
                  </Text>
                </View>
              </View>

              {/* Primary Action Button */}
              <TouchableOpacity
                style={[
                  styles.primaryCta,
                  !canSubmit && (isDark ? styles.primaryCtaDisabled : { backgroundColor: '#E2E8F0' }),
                ]}
                onPress={handleSubmit}
                activeOpacity={0.8}
                disabled={!canSubmit}
              >
                <PhosphorIcon
                  name="CheckCircle"
                  size={18}
                  color={canSubmit ? '#FFFFFF' : isDark ? 'rgba(255, 255, 255, 0.4)' : '#94A3B8'}
                  weight="bold"
                />
                <Text
                  style={[
                    styles.primaryCtaText,
                    !canSubmit && (isDark ? styles.primaryCtaTextDisabled : { color: '#94A3B8' }),
                  ]}
                >
                  {canSubmit
                    ? mode === 'add'
                      ? `Add ${currencySymbol}${numericAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : `Set to ${currencySymbol}${numericAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : 'Enter Simulation Amount'}
                </Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(5, 10, 24, 0.85)',
    justifyContent: 'flex-end',
  },
  keyboardContainer: {
    width: '100%',
  },
  sheet: {
    backgroundColor: '#111827',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.09)',
    minHeight: SCREEN_HEIGHT * 0.62,
    justifyContent: 'flex-start',
  },
  dragPill: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignSelf: 'center',
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitleGroup: {
    flex: 1,
    marginRight: 10,
  },
  headerTitle: {
    fontSize: 20,
    fontFamily: Fonts.bold,
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
  headerSubtitle: {
    fontSize: 12,
    fontFamily: Fonts.regular,
    color: '#8D99AE',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSwitchTrack: {
    flexDirection: 'row',
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    gap: 4,
    marginBottom: 14,
  },
  modeSwitchBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSwitchBtnActive: {
    backgroundColor: '#10B981',
  },
  modeSwitchText: {
    fontSize: 12,
    fontFamily: Fonts.bold,
  },
  previewContainer: {
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  accountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 2,
  },
  accountIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountInfo: {
    flex: 1,
  },
  accountName: {
    fontSize: 13.5,
    fontFamily: Fonts.bold,
  },
  accountDesc: {
    fontSize: 11.5,
    fontFamily: Fonts.regular,
    marginTop: 1,
  },
  accountBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
  },
  accountBadgeText: {
    fontSize: 9,
    fontFamily: Fonts.bold,
    color: '#10B981',
    letterSpacing: 0.5,
  },
  previewDivider: {
    height: 1,
    marginVertical: 10,
  },
  previewResultRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewResultValue: {
    fontSize: 14,
    fontFamily: Fonts.bold,
    color: '#10B981',
  },
  heroInputCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1.5,
    height: 70,
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  heroInputCardError: {
    borderColor: 'rgba(239, 68, 68, 0.5)',
    backgroundColor: 'rgba(239, 68, 68, 0.05)',
  },
  heroPrefix: {
    fontSize: 30,
    fontFamily: Fonts.bold,
    color: '#10B981',
    marginRight: 6,
  },
  heroInput: {
    fontSize: 34,
    fontFamily: Fonts.bold,
    minWidth: 120,
    textAlign: 'left',
  },
  errorNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  errorNoticeText: {
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    color: '#EF4444',
  },
  presetsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
    marginTop: 4,
  },
  presetChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  presetText: {
    fontSize: 12,
    fontFamily: Fonts.semiBold,
  },
  metaTable: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    marginBottom: 16,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noticeText: {
    flex: 1,
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    lineHeight: 16,
  },
  metaLabel: {
    fontSize: 11.5,
    fontFamily: Fonts.regular,
  },
  primaryCta: {
    height: 50,
    backgroundColor: '#10B981',
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 8,
  },
  primaryCtaDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  primaryCtaText: {
    fontSize: 15,
    fontFamily: Fonts.bold,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  primaryCtaTextDisabled: {
    color: 'rgba(255, 255, 255, 0.35)',
  },
});
