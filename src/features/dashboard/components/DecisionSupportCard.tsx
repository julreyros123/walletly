import React, { useMemo, useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { useTheme } from '@/hooks/use-theme';
import { Fonts } from '@/constants/theme';
import {
  BUDGET_STATUS,
  generateExplainableRecommendations,
  runDecisionSupportEngine,
  type BudgetClassificationStatus,
  type GoalRuleInput,
  type MatchableAsset,
  type RecurringRuleInput,
} from '@/utils/decisionEngine';

export interface DecisionSupportCardProps {
  budget: number;
  spent: number;
  isBudgetSetupComplete: boolean;
  assets: readonly MatchableAsset[];
  currencySymbol: string;
  currentCategoryTotals?: Readonly<Record<string, number>>;
  previousCategoryTotals?: Readonly<Record<string, number>>;
  recurringSchedules?: readonly RecurringRuleInput[];
  savingsGoals?: readonly GoalRuleInput[];
  onPressSetBudget?: () => void;
  onPressAllocateRecommended?: (amount: number, matchedTicker?: string) => void;
  compact?: boolean;
}

function getStatusVisuals(
  status: BudgetClassificationStatus,
  primaryAccent: string,
  primaryTint: string,
  primaryBorder: string
) {
  switch (status) {
    case BUDGET_STATUS.OVERSPENDING:
      return {
        label: 'Over Budget',
        accent: '#EF4444',
        bgTint: 'rgba(239, 68, 68, 0.12)',
        borderTint: 'rgba(239, 68, 68, 0.28)',
        icon: 'ShieldWarning' as const,
      };
    case BUDGET_STATUS.WARNING:
      return {
        label: 'Near Limit (80%+)',
        accent: '#F59E0B',
        bgTint: 'rgba(245, 158, 11, 0.12)',
        borderTint: 'rgba(245, 158, 11, 0.28)',
        icon: 'Warning' as const,
      };
    case BUDGET_STATUS.WITHIN_BUDGET:
      return {
        label: 'On Track',
        accent: primaryAccent,
        bgTint: primaryTint,
        borderTint: primaryBorder,
        icon: 'CheckCircle' as const,
      };
    default:
      return {
        label: 'Set Budget',
        accent: '#64748B',
        bgTint: 'rgba(100, 116, 139, 0.12)',
        borderTint: 'rgba(100, 116, 139, 0.28)',
        icon: 'Info' as const,
      };
  }
}

export function DecisionSupportCard({
  budget,
  spent,
  isBudgetSetupComplete,
  assets,
  currencySymbol,
  currentCategoryTotals,
  previousCategoryTotals,
  recurringSchedules,
  savingsGoals,
  compact = false,
}: DecisionSupportCardProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const [showRuleDetails, setShowRuleDetails] = useState(false);

  const effectiveBudgetForEngine = isBudgetSetupComplete || spent > 0 || budget > 0 ? budget : 0;

  const summary = useMemo(
    () =>
      runDecisionSupportEngine({
        budget: effectiveBudgetForEngine,
        expenses: spent,
        assets,
        currencySymbol,
      }),
    [effectiveBudgetForEngine, spent, assets, currencySymbol]
  );

  const explainableRules = useMemo(
    () =>
      generateExplainableRecommendations({
        budget: effectiveBudgetForEngine,
        spent,
        currencySymbol,
        currentCategoryTotals,
        previousCategoryTotals,
        recurringSchedules,
        savingsGoals,
      }),
    [
      effectiveBudgetForEngine,
      spent,
      currencySymbol,
      currentCategoryTotals,
      previousCategoryTotals,
      recurringSchedules,
      savingsGoals,
    ]
  );

  const { evaluation, allocation, matching } = summary;
  const visuals = getStatusVisuals(
    evaluation.status,
    theme.primary,
    theme.primaryTint,
    theme.primaryBorder
  );

  const cardBg = theme.surface;
  const cardBorder = theme.border;
  const subBg = theme.backgroundElement;

  const formattedRemaining =
    evaluation.remainingBudget < 0
      ? `-${currencySymbol}${Math.abs(evaluation.remainingBudget).toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`
      : `${currencySymbol}${evaluation.remainingBudget.toLocaleString(undefined, {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;

  const formattedRecommended = `${currencySymbol}${allocation.recommendedAllocation.toLocaleString(
    undefined,
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  )}`;

  const formattedOver = `${currencySymbol}${Math.abs(evaluation.remainingBudget).toLocaleString(
    undefined,
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  )}`;

  const usedPctLabel = `${Math.round(evaluation.budgetUtilization)}%`;

  // Plain-English, student-friendly advisory copy
  let friendlyHeadline = 'Set your allowance or budget to get spending tips.';
  let friendlySubtext =
    "Once your budget is set, we'll track how much you have left and tell you when it's safe to save or practice investing.";

  if (evaluation.status === BUDGET_STATUS.WITHIN_BUDGET) {
    if (evaluation.remainingBudget > 0) {
      friendlyHeadline = `You're on track! You still have ${formattedRemaining} left.`;
      const matchHint = matching.closestMatch
        ? ` — enough for ${matching.closestMatch.ticker}`
        : '';
      friendlySubtext = `You've used ${usedPctLabel} of your budget. Up to ${formattedRecommended} (20% of what's left) is safe to save or set aside${matchHint}.`;
    } else {
      friendlyHeadline = "You've used your full budget for this cycle.";
      friendlySubtext = 'Wait for your next allowance before setting more money aside.';
    }
  } else if (evaluation.status === BUDGET_STATUS.WARNING) {
    friendlyHeadline = `Heads up — you've already used ${usedPctLabel} of your budget.`;
    friendlySubtext = `Only ${formattedRemaining} left. Slow down on extra spending and pause investing until your next allowance.`;
  } else if (evaluation.status === BUDGET_STATUS.OVERSPENDING) {
    friendlyHeadline = `You're over your budget by ${formattedOver}.`;
    friendlySubtext =
      'Skip non-essential spending and hold off on investing until your next allowance cycle to get back on track.';
  }

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: cardBg,
          borderColor: cardBorder,
          marginBottom: compact ? 0 : 14,
        },
      ]}
    >
      {/* Header Row: Title + Plain-Language Status Badge */}
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <PhosphorIcon name="ShieldCheck" size={16} color={visuals.accent} weight="fill" />
          <Text style={[styles.overline, { color: theme.textSecondary }]}>
            RULE-BASED ADVISOR
          </Text>
        </View>

        <View
          style={[
            styles.statusBadge,
            { backgroundColor: visuals.bgTint, borderColor: visuals.borderTint },
          ]}
        >
          <PhosphorIcon name={visuals.icon} size={12} color={visuals.accent} weight="bold" />
          <Text style={[styles.statusBadgeText, { color: visuals.accent }]}>
            {visuals.label}
          </Text>
        </View>
      </View>

      {/* Simple 3-Column Metrics Strip */}
      {evaluation.isValidBudget ? (
        <View style={[styles.metricsStrip, { backgroundColor: subBg, borderColor: cardBorder }]}>
          <View style={styles.metricCol}>
            <Text style={[styles.metricLabel, { color: theme.textSecondary }]}>Spent</Text>
            <Text style={[styles.metricVal, { color: theme.text }]} numberOfLines={1}>
              {currencySymbol}
              {evaluation.totalExpenses.toLocaleString(undefined, {
                maximumFractionDigits: 2,
              })}
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: cardBorder }]} />

          <View style={styles.metricCol}>
            <Text style={[styles.metricLabel, { color: theme.textSecondary }]}>Left</Text>
            <Text
              style={[
                styles.metricVal,
                { color: evaluation.remainingBudget < 0 ? '#EF4444' : theme.primary },
              ]}
              numberOfLines={1}
            >
              {formattedRemaining}
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: cardBorder }]} />

          <View style={styles.metricCol}>
            <Text style={[styles.metricLabel, { color: theme.textSecondary }]}>Used</Text>
            <Text style={[styles.metricVal, { color: visuals.accent }]} numberOfLines={1}>
              {usedPctLabel}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Clear Plain-English Recommendation */}
      <View
        style={[
          styles.recommendationBox,
          {
            backgroundColor: visuals.bgTint,
            borderColor: visuals.borderTint,
          },
        ]}
      >
        <View style={styles.recTextCol}>
          <Text style={[styles.recHeadline, { color: theme.text }]}>
            {friendlyHeadline}
          </Text>
          <Text style={[styles.recSubtext, { color: theme.textSecondary }]}>
            {friendlySubtext}
          </Text>
        </View>
      </View>

      {/* Transparent Rule Breakdown Toggle */}
      {explainableRules.length > 0 && (
        <View style={styles.rulesWrap}>
          <TouchableOpacity
            onPress={() => setShowRuleDetails((prev) => !prev)}
            activeOpacity={0.75}
            style={styles.rulesToggleBtn}
          >
            <Text style={[styles.rulesToggleText, { color: theme.textSecondary }]}>
              {showRuleDetails
                ? 'Hide rule breakdown'
                : `View ${explainableRules.length} triggered ${explainableRules.length === 1 ? 'rule' : 'rules'}`}
            </Text>
            <PhosphorIcon
              name={showRuleDetails ? 'CaretUp' : 'CaretDown'}
              size={12}
              color={theme.textSecondary}
              weight="bold"
            />
          </TouchableOpacity>

          {showRuleDetails && (
            <View style={styles.rulesList}>
              {explainableRules.map((rule) => {
                const ruleAccent =
                  rule.severity === 'danger'
                    ? '#EF4444'
                    : rule.severity === 'warning'
                    ? '#F59E0B'
                    : rule.severity === 'positive'
                    ? theme.primary
                    : '#0EA5E9';
                return (
                  <View
                    key={rule.id}
                    style={[
                      styles.ruleItem,
                      { backgroundColor: subBg, borderColor: cardBorder },
                    ]}
                  >
                    <View style={styles.ruleHeaderRow}>
                      <View style={[styles.ruleDot, { backgroundColor: ruleAccent }]} />
                      <Text style={[styles.ruleTitle, { color: theme.text }]} numberOfLines={1}>
                        {rule.title}
                      </Text>
                    </View>
                    <Text style={[styles.ruleMetric, { color: ruleAccent }]}>
                      {rule.metricText}
                    </Text>
                    <Text style={[styles.ruleSuggestion, { color: theme.textSecondary }]}>
                      {rule.suggestion}
                    </Text>
                    <Text style={[styles.ruleTrigger, { color: theme.textSecondary }]}>
                      {rule.triggerRule}
                    </Text>
                  </View>
                );
              })}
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
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  overline: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
    letterSpacing: 0.7,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
  },
  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  metricCol: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  divider: {
    width: 1,
    height: 24,
  },
  metricLabel: {
    fontSize: 10,
    fontFamily: Fonts.medium,
  },
  metricVal: {
    fontSize: 12.5,
    fontFamily: Fonts.bold,
  },
  recommendationBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  recTextCol: {
    flex: 1,
    gap: 3,
  },
  recHeadline: {
    fontSize: 12.5,
    fontFamily: Fonts.bold,
    lineHeight: 17,
  },
  recSubtext: {
    fontSize: 10.5,
    fontFamily: Fonts.medium,
    lineHeight: 15,
  },
  ctaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 10,
  },
  ctaButtonText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontFamily: Fonts.bold,
  },
  rulesWrap: {
    gap: 8,
  },
  rulesToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  rulesToggleText: {
    fontSize: 11.5,
    fontFamily: Fonts.semiBold,
  },
  rulesList: {
    gap: 8,
  },
  ruleItem: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 3,
  },
  ruleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ruleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  ruleTitle: {
    fontSize: 12.5,
    fontFamily: Fonts.bold,
    flex: 1,
  },
  ruleMetric: {
    fontSize: 11.5,
    fontFamily: Fonts.semiBold,
  },
  ruleSuggestion: {
    fontSize: 11.5,
    fontFamily: Fonts.regular,
    lineHeight: 16,
  },
  ruleTrigger: {
    fontSize: 10,
    fontFamily: Fonts.medium,
    opacity: 0.8,
    marginTop: 2,
  },
});
