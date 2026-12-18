import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { Expense, SavingsRecord } from '@/store/gamificationStore';
import { computeMonthlyRecap } from '@/utils/budgetAlerts';
import { safeHaptic } from '@/utils/haptics';

interface MonthlyRecapCardProps {
  loggedExpenses: readonly Expense[];
  savingsRecords: readonly SavingsRecord[];
  currencySymbol: string;
  xp: number;
  streakDays: number;
}

export function MonthlyRecapCard({
  loggedExpenses,
  savingsRecords,
  currencySymbol,
  xp,
  streakDays,
}: MonthlyRecapCardProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';

  // On the 1st–5th of the month, default to Last Month if there is data; otherwise This Month
  const defaultOffset = useMemo(() => {
    const today = new Date();
    if (today.getDate() <= 5) {
      const lastMonth = computeMonthlyRecap({
        loggedExpenses,
        savingsRecords,
        monthOffset: -1,
        currencySymbol,
        now: today,
      });
      if (lastMonth.txCount > 0 || lastMonth.totalSaved > 0) return -1;
    }
    return 0;
  }, [loggedExpenses, savingsRecords, currencySymbol]);

  const [monthOffset, setMonthOffset] = useState<0 | -1>(defaultOffset);

  const recap = useMemo(
    () =>
      computeMonthlyRecap({
        loggedExpenses,
        savingsRecords,
        monthOffset,
        currencySymbol,
      }),
    [loggedExpenses, savingsRecords, monthOffset, currencySymbol]
  );

  const cardBg = isDark ? '#131D31' : '#FFFFFF';
  const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : '#E2E8F0';
  const tileBg = isDark ? 'rgba(255, 255, 255, 0.04)' : '#F8FAFC';

  const fmt = (n: number) =>
    `${currencySymbol}${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

  return (
    <View style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <View
            style={[
              styles.iconBadge,
              { backgroundColor: isDark ? 'rgba(139, 92, 246, 0.16)' : '#F3E8FF' },
            ]}
          >
            <PhosphorIcon name="ChartBar" size={16} color="#8B5CF6" weight="fill" />
          </View>
          <View style={styles.titleCol}>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
              Monthly Recap
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
              {recap.monthLabel}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.toggleWrap,
            { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#F1F5F9' },
          ]}
        >
          {([0, -1] as const).map((offset) => {
            const active = monthOffset === offset;
            return (
              <TouchableOpacity
                key={offset}
                onPress={() => {
                  safeHaptic('light');
                  setMonthOffset(offset);
                }}
                activeOpacity={0.75}
                style={[styles.toggleBtn, active && styles.toggleBtnActive]}
              >
                <Text
                  style={[
                    styles.toggleText,
                    { color: active ? '#FFFFFF' : theme.textSecondary },
                  ]}
                >
                  {offset === 0 ? 'This Mo' : 'Last Mo'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* 3-Column Metrics */}
      <View style={styles.gridRow}>
        <View style={[styles.tile, { backgroundColor: tileBg }]}>
          <Text style={[styles.tileLabel, { color: theme.textSecondary }]}>Spent</Text>
          <Text style={[styles.tileValue, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
            {fmt(recap.totalSpent)}
          </Text>
          {recap.deltaPct !== null && (
            <Text
              style={[
                styles.tileDelta,
                { color: recap.deltaPct <= 0 ? '#10B981' : '#EF4444' },
              ]}
              numberOfLines={1}
            >
              {recap.deltaPct > 0 ? `+${recap.deltaPct}%` : `${recap.deltaPct}%`} vs prev
            </Text>
          )}
        </View>

        <View style={[styles.tile, { backgroundColor: tileBg }]}>
          <Text style={[styles.tileLabel, { color: theme.textSecondary }]}>Saved</Text>
          <Text style={[styles.tileValue, { color: '#10B981' }]} numberOfLines={1} adjustsFontSizeToFit>
            {fmt(recap.totalSaved)}
          </Text>
          <Text style={[styles.tileDelta, { color: theme.textSecondary }]} numberOfLines={1}>
            {recap.txCount} {recap.txCount === 1 ? 'entry' : 'entries'}
          </Text>
        </View>

        <View style={[styles.tile, { backgroundColor: tileBg }]}>
          <Text style={[styles.tileLabel, { color: theme.textSecondary }]}>Top Category</Text>
          <Text style={[styles.tileValue, { color: theme.text }]} numberOfLines={1}>
            {recap.topCategory ? recap.topCategory.name : '—'}
          </Text>
          <Text style={[styles.tileDelta, { color: theme.textSecondary }]} numberOfLines={1}>
            {recap.topCategory ? fmt(recap.topCategory.amount) : 'No spend'}
          </Text>
        </View>
      </View>

      {/* Income vs Expenses & Savings Rate Row */}
      <View style={[styles.savingsRateRow, { backgroundColor: tileBg }]}>
        <View style={styles.savingsRateCol}>
          <Text style={[styles.tileLabel, { color: theme.textSecondary }]}>Income vs. Expenses</Text>
          <Text style={[styles.savingsRateSub, { color: theme.text }]} numberOfLines={1}>
            +{fmt(recap.totalIncome)} in · -{fmt(recap.totalSpent)} out
          </Text>
        </View>
        <View style={styles.savingsRateBadgeCol}>
          <Text style={[styles.tileLabel, { color: theme.textSecondary }]}>Savings Rate</Text>
          <Text
            style={[
              styles.savingsRateVal,
              {
                color: !recap.savingsRate.hasIncome
                  ? theme.textSecondary
                  : (recap.savingsRate.ratePct ?? 0) >= 0
                  ? '#10B981'
                  : '#EF4444',
              },
            ]}
            numberOfLines={1}
          >
            {recap.savingsRate.hasIncome && recap.savingsRate.ratePct !== null
              ? `${recap.savingsRate.ratePct.toFixed(1)}%`
              : '—'}
          </Text>
        </View>
      </View>

      {/* Summary & XP/Streak Footer */}
      <View style={[styles.footerBox, { backgroundColor: tileBg }]}>
        <Text style={[styles.summaryText, { color: theme.textSecondary }]}>
          {recap.summaryLine}
        </Text>
        <View style={styles.xpRow}>
          <View style={styles.pill}>
            <PhosphorIcon name="Sparkle" size={11} color="#F59E0B" weight="fill" />
            <Text style={[styles.pillText, { color: theme.text }]}>{xp.toLocaleString()} XP</Text>
          </View>
          <View style={styles.pill}>
            <PhosphorIcon name="Fire" size={11} color="#EF4444" weight="fill" />
            <Text style={[styles.pillText, { color: theme.text }]}>{streakDays}d Streak</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
    gap: 12,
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
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  iconBadge: {
    width: 32,
    height: 32,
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
  toggleWrap: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 2,
    flexShrink: 0,
  },
  toggleBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  toggleBtnActive: {
    backgroundColor: '#8B5CF6',
  },
  toggleText: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tile: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    gap: 2,
  },
  tileLabel: {
    fontSize: 10,
    fontFamily: Fonts.semiBold,
    textTransform: 'uppercase',
  },
  tileValue: {
    fontSize: 14,
    fontFamily: Fonts.extraBold,
  },
  tileDelta: {
    fontSize: 10,
    fontFamily: Fonts.medium,
  },
  savingsRateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  savingsRateCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  savingsRateSub: {
    fontSize: 11.5,
    fontFamily: Fonts.bold,
  },
  savingsRateBadgeCol: {
    alignItems: 'flex-end',
    flexShrink: 0,
    gap: 2,
  },
  savingsRateVal: {
    fontSize: 13.5,
    fontFamily: Fonts.extraBold,
  },
  footerBox: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  summaryText: {
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    lineHeight: 16,
  },
  xpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pillText: {
    fontSize: 11,
    fontFamily: Fonts.bold,
  },
});
