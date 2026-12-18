import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { calculateEmergencyFundPlan } from '@/utils/budgetAlerts';
import { parseMaskedNumber } from '@/utils/currency';
import { safeHaptic } from '@/utils/haptics';

interface EmergencyFundPlannerCardProps {
  currencySymbol: string;
  suggestedMonthlyExpenses: number;
  existingEmergencyGoal?: {
    id: string;
    name: string;
    targetAmount: number;
    currentSavings: number;
  } | null;
  onApplyGoal: (params: {
    existingId?: string;
    targetAmount: number;
    targetDateISO: string;
  }) => void;
}

const COVERAGE_OPTIONS = [3, 6, 12] as const;
const TIMELINE_OPTIONS = [3, 6, 12] as const;

export function EmergencyFundPlannerCard({
  currencySymbol,
  suggestedMonthlyExpenses,
  existingEmergencyGoal,
  onApplyGoal,
}: EmergencyFundPlannerCardProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';

  const [expanded, setExpanded] = useState(false);
  const [monthlyInput, setMonthlyInput] = useState(
    suggestedMonthlyExpenses > 0 ? Math.round(suggestedMonthlyExpenses).toString() : ''
  );
  const [monthsCoverage, setMonthsCoverage] = useState<number>(3);
  const [targetMonthsToBuild, setTargetMonthsToBuild] = useState<number>(6);
  const [plannedMonthlyInput, setPlannedMonthlyInput] = useState('');

  const monthlyVal = parseMaskedNumber(monthlyInput);
  const plannedVal = parseMaskedNumber(plannedMonthlyInput);
  const currentSaved = existingEmergencyGoal?.currentSavings ?? 0;

  const plan = useMemo(
    () =>
      calculateEmergencyFundPlan({
        monthlyEssentialExpenses: Number.isFinite(monthlyVal) ? monthlyVal : 0,
        monthsCoverage,
        targetMonthsToBuild,
        currentSaved,
        plannedMonthlyContribution: Number.isFinite(plannedVal) ? plannedVal : 0,
        currencySymbol,
      }),
    [monthlyVal, monthsCoverage, targetMonthsToBuild, currentSaved, plannedVal, currencySymbol]
  );

  const cardBg = isDark ? '#131D31' : '#FFFFFF';
  const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : '#E2E8F0';
  const inputBg = isDark ? '#0F172A' : '#F8FAFC';
  const chipBg = isDark ? 'rgba(255, 255, 255, 0.05)' : '#F1F5F9';

  const fmt = (n: number) =>
    `${currencySymbol}${n.toLocaleString(undefined, {
      minimumFractionDigits: n < 100 ? 2 : 0,
      maximumFractionDigits: n < 100 ? 2 : 0,
    })}`;

  return (
    <View style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
      <TouchableOpacity
        onPress={() => {
          safeHaptic('light');
          setExpanded((prev) => !prev);
        }}
        activeOpacity={0.8}
        style={styles.headerRow}
      >
        <View style={styles.titleRow}>
          <View
            style={[
              styles.iconBadge,
              { backgroundColor: isDark ? 'rgba(99, 102, 241, 0.16)' : '#EEF2FF' },
            ]}
          >
            <PhosphorIcon name="ShieldCheck" size={18} color="#6366F1" weight="fill" />
          </View>
          <View style={styles.titleCol}>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
              Emergency Fund Planner
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
              Calculate 3–12 month safety net & feasibility
            </Text>
          </View>
        </View>
        <PhosphorIcon
          name={expanded ? 'CaretUp' : 'CaretDown'}
          size={16}
          color={theme.textSecondary}
          weight="bold"
        />
      </TouchableOpacity>

      {expanded && (
        <View style={styles.body}>
          {/* Essential Monthly Expenses Input */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Essential Monthly Expenses ({currencySymbol})
            </Text>
            <TextInput
              value={monthlyInput}
              onChangeText={setMonthlyInput}
              placeholder="e.g. 5000"
              placeholderTextColor={theme.textSecondary}
              keyboardType="numeric"
              style={[
                styles.input,
                { backgroundColor: inputBg, borderColor: cardBorder, color: theme.text },
              ]}
            />
          </View>

          {/* Coverage Months Selector */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Months of Essential Coverage
            </Text>
            <View style={styles.chipRow}>
              {COVERAGE_OPTIONS.map((m) => {
                const active = monthsCoverage === m;
                return (
                  <TouchableOpacity
                    key={`cov-${m}`}
                    onPress={() => {
                      safeHaptic('light');
                      setMonthsCoverage(m);
                    }}
                    style={[
                      styles.chip,
                      { backgroundColor: active ? '#6366F1' : chipBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? '#FFFFFF' : theme.textSecondary },
                      ]}
                    >
                      {m} Months
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Build Timeline Selector */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Target Timeline to Reach Goal
            </Text>
            <View style={styles.chipRow}>
              {TIMELINE_OPTIONS.map((m) => {
                const active = targetMonthsToBuild === m;
                return (
                  <TouchableOpacity
                    key={`build-${m}`}
                    onPress={() => {
                      safeHaptic('light');
                      setTargetMonthsToBuild(m);
                    }}
                    style={[
                      styles.chip,
                      { backgroundColor: active ? '#10B981' : chipBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? '#FFFFFF' : theme.textSecondary },
                      ]}
                    >
                      In {m} Mo
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Optional Planned Monthly Contribution for Feasibility Check */}
          <View style={styles.fieldGroup}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              Planned Monthly Savings ({currencySymbol}, optional feasibility check)
            </Text>
            <TextInput
              value={plannedMonthlyInput}
              onChangeText={setPlannedMonthlyInput}
              placeholder="e.g. 2000"
              placeholderTextColor={theme.textSecondary}
              keyboardType="numeric"
              style={[
                styles.input,
                { backgroundColor: inputBg, borderColor: cardBorder, color: theme.text },
              ]}
            />
          </View>

          {/* Deterministic Output Summary */}
          {plan.isValid && (
            <View style={[styles.resultBox, { backgroundColor: inputBg, borderColor: cardBorder }]}>
              <View style={styles.resultMetricsRow}>
                <View style={styles.resultCol}>
                  <Text style={[styles.resultLabel, { color: theme.textSecondary }]}>
                    Target Fund
                  </Text>
                  <Text style={[styles.resultValue, { color: theme.text }]}>
                    {fmt(plan.targetAmount)}
                  </Text>
                </View>
                <View style={styles.resultCol}>
                  <Text style={[styles.resultLabel, { color: theme.textSecondary }]}>
                    Required / Mo
                  </Text>
                  <Text style={[styles.resultValue, { color: '#10B981' }]}>
                    {fmt(plan.requiredMonthly)}
                  </Text>
                </View>
                <View style={styles.resultCol}>
                  <Text style={[styles.resultLabel, { color: theme.textSecondary }]}>
                    Required / Wk
                  </Text>
                  <Text style={[styles.resultValue, { color: theme.text }]}>
                    {fmt(plan.requiredWeekly)}
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.feasibilityPill,
                  {
                    backgroundColor: !plan.feasibility.hasPlan
                      ? 'rgba(99, 102, 241, 0.12)'
                      : plan.feasibility.isFeasible
                      ? 'rgba(16, 185, 129, 0.12)'
                      : 'rgba(245, 158, 11, 0.14)',
                  },
                ]}
              >
                <PhosphorIcon
                  name={
                    !plan.feasibility.hasPlan
                      ? 'Info'
                      : plan.feasibility.isFeasible
                      ? 'CheckCircle'
                      : 'Warning'
                  }
                  size={14}
                  color={
                    !plan.feasibility.hasPlan
                      ? '#6366F1'
                      : plan.feasibility.isFeasible
                      ? '#10B981'
                      : '#F59E0B'
                  }
                  weight="bold"
                />
                <Text
                  style={[
                    styles.feasibilityText,
                    {
                      color: !plan.feasibility.hasPlan
                        ? theme.text
                        : plan.feasibility.isFeasible
                        ? '#10B981'
                        : '#F59E0B',
                    },
                  ]}
                >
                  {plan.feasibility.feedbackText}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => {
                  safeHaptic('medium');
                  onApplyGoal({
                    existingId: existingEmergencyGoal?.id,
                    targetAmount: plan.targetAmount,
                    targetDateISO: plan.targetDateISO,
                  });
                }}
                activeOpacity={0.85}
                style={styles.applyBtn}
              >
                <PhosphorIcon name="ShieldCheck" size={15} color="#FFFFFF" weight="bold" />
                <Text style={styles.applyBtnText}>
                  {existingEmergencyGoal
                    ? `Update Emergency Fund Goal (${fmt(plan.targetAmount)})`
                    : `Create Emergency Fund Goal (${fmt(plan.targetAmount)})`}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 14,
    fontFamily: Fonts.bold,
  },
  subtitle: {
    fontSize: 11,
    fontFamily: Fonts.medium,
  },
  body: {
    gap: 12,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontFamily: Fonts.semiBold,
  },
  input: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
    fontFamily: Fonts.bold,
  },
  chipRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  chipText: {
    fontSize: 11.5,
    fontFamily: Fonts.bold,
  },
  resultBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  resultMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  resultCol: {
    flex: 1,
    gap: 2,
  },
  resultLabel: {
    fontSize: 10,
    fontFamily: Fonts.semiBold,
    textTransform: 'uppercase',
  },
  resultValue: {
    fontSize: 13.5,
    fontFamily: Fonts.extraBold,
  },
  feasibilityPill: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    padding: 10,
    borderRadius: 10,
  },
  feasibilityText: {
    flex: 1,
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    lineHeight: 16,
  },
  applyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#6366F1',
    borderRadius: 10,
    paddingVertical: 11,
  },
  applyBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontFamily: Fonts.bold,
  },
});
