import React, { useMemo } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { useTheme } from '@/hooks/use-theme';
import { Fonts } from '@/constants/theme';
import { parseExpenseDate, type Expense } from '@/store/gamificationStore';

interface BudgetInsightsCardProps {
  cycle: 'daily' | 'weekly' | 'monthly';
  loggedExpenses: readonly Expense[];
  currentSpent: number;
  currencySymbol: string;
}

function isInPreviousCycle(dateStr: string, cycle: 'daily' | 'weekly' | 'monthly', now: Date): boolean {
  const parsed = parseExpenseDate(dateStr);
  if (!parsed) return false;

  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const itemMidnight = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  const diffDays = Math.round((todayMidnight - itemMidnight) / 86400000);

  if (cycle === 'daily') {
    return diffDays === 1;
  }
  if (cycle === 'weekly') {
    return diffDays >= 7 && diffDays < 14;
  }
  // Previous calendar month
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return (
    parsed.getFullYear() === prevMonthDate.getFullYear() &&
    parsed.getMonth() === prevMonthDate.getMonth()
  );
}

function isInCurrentCycle(dateStr: string, cycle: 'daily' | 'weekly' | 'monthly', now: Date): boolean {
  const parsed = parseExpenseDate(dateStr);
  if (!parsed) return false;

  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const itemMidnight = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  const diffDays = Math.round((todayMidnight - itemMidnight) / 86400000);

  if (cycle === 'daily') return diffDays === 0;
  if (cycle === 'weekly') return diffDays >= 0 && diffDays < 7;
  return parsed.getFullYear() === now.getFullYear() && parsed.getMonth() === now.getMonth();
}

export function BudgetInsightsCard({
  cycle,
  loggedExpenses,
  currentSpent,
  currencySymbol,
}: BudgetInsightsCardProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';

  const cardBg = isDark ? '#131D31' : '#FFFFFF';
  const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : '#E2E8F0';
  const subBg = isDark ? 'rgba(255, 255, 255, 0.04)' : '#F8FAFC';

  const insights = useMemo(() => {
    const now = new Date();
    const prevSpent = loggedExpenses
      .filter((e) => e.type !== 'income' && isInPreviousCycle(e.date, cycle, now))
      .reduce((sum, e) => sum + (e.amount || 0), 0);

    const catTotals: Record<string, number> = {};
    for (const e of loggedExpenses) {
      if (e.type === 'income' || !isInCurrentCycle(e.date, cycle, now)) continue;
      const cat = e.category || 'Miscellaneous';
      catTotals[cat] = (catTotals[cat] || 0) + (e.amount || 0);
    }

    let topCategory: string | null = null;
    let topAmount = 0;
    Object.entries(catTotals).forEach(([cat, amt]) => {
      if (amt > topAmount) {
        topAmount = amt;
        topCategory = cat;
      }
    });

    const pctDiff =
      prevSpent > 0 ? Math.round(((currentSpent - prevSpent) / prevSpent) * 100) : null;
    const topShare =
      currentSpent > 0 && topAmount > 0 ? Math.round((topAmount / currentSpent) * 100) : 0;

    return { prevSpent, pctDiff, topCategory, topAmount, topShare };
  }, [loggedExpenses, cycle, currentSpent]);

  const prevLabel =
    cycle === 'daily' ? 'Yesterday' : cycle === 'weekly' ? 'Last Week' : 'Last Month';
  const curLabel =
    cycle === 'daily' ? 'Today' : cycle === 'weekly' ? 'This Week' : 'This Month';

  const isSpendingLower = insights.pctDiff !== null && insights.pctDiff <= 0;
  const badgeColor =
    insights.pctDiff === null
      ? '#64748B'
      : isSpendingLower
      ? '#10B981'
      : insights.pctDiff >= 25
      ? '#EF4444'
      : '#F59E0B';

  const badgeLabel =
    insights.pctDiff === null
      ? 'Baseline'
      : insights.pctDiff === 0
      ? 'Same as prior'
      : insights.pctDiff < 0
      ? `↓ ${Math.abs(insights.pctDiff)}% less`
      : `↑ ${insights.pctDiff}% more`;

  const tipText =
    currentSpent <= 0
      ? `No expenses logged for ${curLabel.toLowerCase()} yet — great start to staying within your allowance.`
      : insights.pctDiff !== null && insights.pctDiff < 0
      ? `Nice job! You spent ${Math.abs(insights.pctDiff)}% less than ${prevLabel.toLowerCase()}.`
      : insights.topCategory
      ? `${insights.topCategory} makes up ${insights.topShare}% of your ${curLabel.toLowerCase()} spending (${currencySymbol}${insights.topAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })}).`
      : `Keep logging expenses to compare ${curLabel.toLowerCase()} against ${prevLabel.toLowerCase()}.`;

  return (
    <View style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <PhosphorIcon name="ChartBar" size={16} color="#10B981" weight="fill" />
          <Text style={[styles.title, { color: theme.text }]}>
            {curLabel} vs {prevLabel}
          </Text>
        </View>

        <View
          style={[
            styles.deltaBadge,
            { backgroundColor: `${badgeColor}18`, borderColor: `${badgeColor}40` },
          ]}
        >
          <Text style={[styles.deltaBadgeText, { color: badgeColor }]}>{badgeLabel}</Text>
        </View>
      </View>

      <View style={styles.statsRow}>
        <View style={[styles.statBox, { backgroundColor: subBg, borderColor: cardBorder }]}>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{curLabel}</Text>
          <Text style={[styles.statValue, { color: theme.text }]} numberOfLines={1}>
            {currencySymbol}
            {currentSpent.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </Text>
        </View>

        <View style={[styles.statBox, { backgroundColor: subBg, borderColor: cardBorder }]}>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{prevLabel}</Text>
          <Text style={[styles.statValue, { color: theme.textSecondary }]} numberOfLines={1}>
            {currencySymbol}
            {insights.prevSpent.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </Text>
        </View>

        <View style={[styles.statBox, { backgroundColor: subBg, borderColor: cardBorder }]}>
          <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Top Category</Text>
          <Text style={[styles.statValue, { color: '#10B981' }]} numberOfLines={1}>
            {insights.topCategory || 'None'}
          </Text>
        </View>
      </View>

      <Text style={[styles.tipText, { color: theme.textSecondary }]}>{tipText}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    gap: 11,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontFamily: Fonts.bold,
    flexShrink: 1,
  },
  deltaBadge: {
    flexShrink: 0,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
  },
  deltaBadgeText: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statBox: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    gap: 2,
  },
  statLabel: {
    fontSize: 10,
    fontFamily: Fonts.medium,
  },
  statValue: {
    fontSize: 12.5,
    fontFamily: Fonts.bold,
  },
  tipText: {
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    lineHeight: 16,
  },
});
