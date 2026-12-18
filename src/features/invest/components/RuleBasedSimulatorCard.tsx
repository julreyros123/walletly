import React, { useEffect, useMemo, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
} from 'react-native';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { useTheme } from '@/hooks/use-theme';
import { Fonts } from '@/constants/theme';
import { safeHaptic } from '@/utils/haptics';
import {
  BUDGET_STATUS,
  MARKET_SCENARIO_PRESETS,
  runDecisionSupportEngine,
  simulateInvestmentReplay,
  type MarketScenarioId,
  type MatchableAsset,
} from '@/utils/decisionEngine';
import {
  BUNDLED_FINNHUB_CHANGES,
  getAssetReplayHistory,
  type PriceHistorySource,
} from '@/services/finnhubApi';

export interface RuleBasedSimulatorCardProps {
  budget: number;
  spent: number;
  isBudgetSetupComplete: boolean;
  assets: readonly MatchableAsset[];
  currencySymbol: string;
  onAllocateRecommended?: (amount: number) => void;
  onSelectTicker?: (ticker: string) => void;
}

const PERIOD_OPTIONS = [5, 7, 10] as const;

export function RuleBasedSimulatorCard({
  budget,
  spent,
  isBudgetSetupComplete,
  assets,
  currencySymbol,
  onSelectTicker,
}: RuleBasedSimulatorCardProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';

  const defaultTicker = assets[0]?.ticker || 'LITE';
  const [selectedTicker, setSelectedTicker] = useState<string>(defaultTicker);
  const [initialAmountStr, setInitialAmountStr] = useState<string>('1000');
  const [simDays, setSimDays] = useState<number>(5);
  const [scenarioId, setScenarioId] = useState<MarketScenarioId>('historical');
  const [historyChanges, setHistoryChanges] = useState<number[]>(
    BUNDLED_FINNHUB_CHANGES[defaultTicker] || BUNDLED_FINNHUB_CHANGES.LITE
  );
  const [historySource, setHistorySource] =
    useState<PriceHistorySource>('bundled_sample');

  useEffect(() => {
    if (assets.length > 0 && !assets.some((a) => a.ticker === selectedTicker)) {
      setSelectedTicker(assets[0].ticker);
    }
  }, [assets, selectedTicker]);

  const effectiveBudget = isBudgetSetupComplete || spent > 0 || budget > 0 ? budget : 0;

  const decision = useMemo(
    () =>
      runDecisionSupportEngine({
        budget: effectiveBudget,
        expenses: spent,
        assets,
        currencySymbol,
      }),
    [effectiveBudget, spent, assets, currencySymbol]
  );

  useEffect(() => {
    let cancelled = false;
    getAssetReplayHistory(selectedTicker, true)
      .then((res) => {
        if (!cancelled) {
          setHistoryChanges(res.changes);
          setHistorySource(res.source);
        }
      })
      .catch((err) => {
        console.warn('[RuleBasedSimulatorCard] History load warning:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTicker]);

  const activeAsset = useMemo(
    () => assets.find((a) => a.ticker === selectedTicker) ?? assets[0],
    [assets, selectedTicker]
  );

  const parsedAmount = parseFloat(initialAmountStr.replace(/[^0-9.]/g, '')) || 0;
  const startingPrice = activeAsset?.price ?? 50;

  const activeScenario = useMemo(
    () => MARKET_SCENARIO_PRESETS.find((s) => s.id === scenarioId) ?? MARKET_SCENARIO_PRESETS[0],
    [scenarioId]
  );

  const effectiveChanges = useMemo(
    () => (activeScenario.id === 'historical' ? historyChanges : activeScenario.changes),
    [activeScenario, historyChanges]
  );

  const replay = useMemo(
    () =>
      simulateInvestmentReplay(
        parsedAmount,
        startingPrice,
        effectiveChanges,
        simDays
      ),
    [parsedAmount, startingPrice, effectiveChanges, simDays]
  );

  const cardBg = theme.surface;
  const cardBorder = theme.border;
  const subBg = theme.backgroundElement;

  const statusColor =
    decision.evaluation.status === BUDGET_STATUS.OVERSPENDING
      ? '#EF4444'
      : decision.evaluation.status === BUDGET_STATUS.WARNING
      ? '#F59E0B'
      : decision.evaluation.status === BUDGET_STATUS.WITHIN_BUDGET
      ? theme.primary
      : '#64748B';

  const statusLabel =
    decision.evaluation.status === BUDGET_STATUS.OVERSPENDING
      ? 'Over Budget'
      : decision.evaluation.status === BUDGET_STATUS.WARNING
      ? 'Near Limit'
      : decision.evaluation.status === BUDGET_STATUS.WITHIN_BUDGET
      ? 'On Track'
      : 'No Budget Yet';

  const friendlyGuideMessage =
    decision.evaluation.status === BUDGET_STATUS.WITHIN_BUDGET &&
    decision.allocation.recommendedAllocation > 0
      ? `Based on your budget, setting aside up to ${currencySymbol}${decision.allocation.recommendedAllocation.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (20% of what's left) is a safe benchmark. Invest Lab uses separate virtual cash so you can practice with any amount.`
      : decision.evaluation.status === BUDGET_STATUS.WARNING
      ? 'Your budget is at 80%+ used — in real life, pause investing to protect your allowance. Here in the simulator, you can still practice freely with virtual cash.'
      : decision.evaluation.status === BUDGET_STATUS.OVERSPENDING
      ? 'Your budget is currently over limit — focus on cutting extra expenses first. Invest Lab uses virtual practice cash only and never touches your allowance.'
      : 'Set a budget anytime to see personalized 20% saving tips. Invest Lab uses separate virtual cash so you can practice freely.';

  const sourceLabel =
    historySource === 'finnhub_live'
      ? 'Market Data'
      : historySource === 'sqlite_cached'
      ? 'Saved Offline'
      : 'Sample Replay';

  const isPositiveReturn = replay.totalGainLoss >= 0;

  return (
    <View style={[styles.wrapper, { gap: 14 }]}>
      {/* CARD 1: Easy-to-Understand Budget Guide & Practice Picks */}
      <View
        style={[
          styles.card,
          { backgroundColor: cardBg, borderColor: cardBorder },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={styles.titleGroup}>
            <PhosphorIcon name="Scales" size={16} color={statusColor} weight="fill" />
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Smart Practice Guide (20% Rule)
            </Text>
          </View>
          <View
            style={[
              styles.badge,
              {
                backgroundColor: `${statusColor}18`,
                borderColor: `${statusColor}40`,
              },
            ]}
          >
            <Text style={[styles.badgeText, { color: statusColor }]}>
              {statusLabel}
            </Text>
          </View>
        </View>

        <Text style={[styles.messageText, { color: theme.textSecondary }]}>
          {friendlyGuideMessage}
        </Text>

        {/* Affordable Practice Picks */}
        {!decision.allocation.isGated ? (
          <View style={styles.matchesBlock}>
            <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
              {decision.matching.matchedAssets.length > 0
                ? `AFFORDABLE PRACTICE PICKS (UP TO ${currencySymbol}${decision.allocation.recommendedAllocation.toFixed(2)})`
                : 'TRY PARTIAL SHARES IN THE SIMULATOR'}
            </Text>
            {decision.matching.matchedAssets.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {decision.matching.matchedAssets.map((item) => (
                  <TouchableOpacity
                    key={item.ticker}
                    onPress={() => {
                      safeHaptic('light');
                      setSelectedTicker(item.ticker);
                      if (onSelectTicker) onSelectTicker(item.ticker);
                    }}
                    activeOpacity={0.75}
                    style={[
                      styles.matchChip,
                      {
                        backgroundColor: subBg,
                        borderColor:
                          selectedTicker === item.ticker ? theme.primary : cardBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.matchTicker, { color: theme.text }]}>
                      {item.ticker}
                    </Text>
                    <Text style={[styles.matchPrice, { color: theme.primary }]}>
                      {currencySymbol}
                      {item.price.toFixed(2)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : null}
          </View>
        ) : (
          <View style={[styles.gatedNotice, { backgroundColor: subBg, borderColor: cardBorder }]}>
            <PhosphorIcon name="Info" size={15} color={statusColor} weight="fill" />
            <Text style={[styles.gatedText, { color: theme.textSecondary }]}>
              Tip: Keep real spending below 80% of your budget to unlock budget-based picks. You can still test any virtual amount below!
            </Text>
          </View>
        )}
      </View>

      {/* CARD 2: Multi-Day Price Replay Simulator */}
      <View
        style={[
          styles.card,
          { backgroundColor: cardBg, borderColor: cardBorder },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={styles.titleGroup}>
            <PhosphorIcon name="ChartLineUp" size={16} color={theme.primary} weight="fill" />
            <Text style={[styles.cardTitle, { color: theme.text }]}>
              Price Replay Simulator
            </Text>
          </View>
          <View
            style={[
              styles.badge,
              {
                backgroundColor: theme.primaryTint,
                borderColor: theme.primaryBorder,
              },
            ]}
          >
            <Text style={[styles.badgeText, { color: theme.primary }]}>
              {sourceLabel}
            </Text>
          </View>
        </View>

        <Text style={[styles.messageText, { color: theme.textSecondary }]}>
          Test how any virtual amount would have grown or dipped over past market days — 100% practice money, separate from your allowance.
        </Text>

        {/* Stock Ticker Selector */}
        <View style={styles.selectorBlock}>
          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            SELECT PRACTICE STOCK
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {assets.map((asset) => {
              const isSelected = asset.ticker === selectedTicker;
              return (
                <TouchableOpacity
                  key={asset.ticker}
                  onPress={() => {
                    safeHaptic('light');
                    setSelectedTicker(asset.ticker);
                  }}
                  activeOpacity={0.75}
                  style={[
                    styles.tickerPill,
                    {
                      backgroundColor: isSelected ? theme.primary : subBg,
                      borderColor: isSelected ? theme.primary : cardBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tickerPillText,
                      { color: isSelected ? '#FFFFFF' : theme.text },
                    ]}
                    numberOfLines={1}
                  >
                    {asset.ticker} · {currencySymbol}
                    {asset.price.toFixed(0)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Controlled Positive / Negative Market Scenario Selector (2x2 Grid — No Clipping) */}
        <View style={styles.selectorBlock}>
          <Text style={[styles.sectionLabel, { color: theme.textSecondary }]}>
            MARKET SCENARIO
          </Text>
          <View style={styles.scenarioGrid}>
            {MARKET_SCENARIO_PRESETS.map((preset) => {
              const active = scenarioId === preset.id;
              const activeColor =
                preset.id === 'market_dip'
                  ? '#EF4444'
                  : preset.id === 'high_volatility'
                  ? '#F59E0B'
                  : theme.primary;
              return (
                <TouchableOpacity
                  key={preset.id}
                  onPress={() => {
                    safeHaptic('light');
                    setScenarioId(preset.id);
                  }}
                  activeOpacity={0.75}
                  style={[
                    styles.scenarioChip,
                    {
                      backgroundColor: active ? activeColor : subBg,
                      borderColor: active ? activeColor : cardBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tickerPillText,
                      { color: active ? '#FFFFFF' : theme.text },
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {preset.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <Text style={[styles.scenarioNote, { color: theme.textSecondary }]}>
          {activeScenario.description}
        </Text>

        {/* Hypothetical Starting Amount & Period Controls */}
        <View style={styles.controlsRow}>
          <View
            style={[
              styles.inputBox,
              { backgroundColor: subBg, borderColor: cardBorder },
            ]}
          >
            <Text style={[styles.currencyPrefix, { color: theme.primary }]}>
              {currencySymbol}
            </Text>
            <TextInput
              value={initialAmountStr}
              onChangeText={setInitialAmountStr}
              keyboardType="numeric"
              placeholder="1000"
              placeholderTextColor={theme.textSecondary}
              style={[styles.amountInput, { color: theme.text }]}
            />
          </View>

          <View style={styles.periodGroup}>
            {PERIOD_OPTIONS.map((d) => {
              const active = simDays === d;
              return (
                <TouchableOpacity
                  key={d}
                  onPress={() => {
                    safeHaptic('light');
                    setSimDays(d);
                  }}
                  activeOpacity={0.75}
                  style={[
                    styles.periodBtn,
                    {
                      backgroundColor: active ? theme.primary : subBg,
                      borderColor: active ? theme.primary : cardBorder,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.periodBtnText,
                      { color: active ? '#FFFFFF' : theme.textSecondary },
                    ]}
                  >
                    {d}D
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Replay Outcome Summary */}
        {replay.steps.length > 0 ? (
          <>
            <View
              style={[
                styles.outcomeRow,
                { backgroundColor: subBg, borderColor: cardBorder },
              ]}
            >
              <View style={styles.outcomeCol}>
                <Text style={[styles.outcomeLabel, { color: theme.textSecondary }]} numberOfLines={1}>
                  Shares (N)
                </Text>
                <Text style={[styles.outcomeValue, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
                  {replay.shares.toFixed(2)}
                </Text>
              </View>
              <View style={[styles.outcomeDivider, { backgroundColor: cardBorder }]} />
              <View style={styles.outcomeCol}>
                <Text style={[styles.outcomeLabel, { color: theme.textSecondary }]} numberOfLines={1}>
                  Day {replay.days} Value
                </Text>
                <Text style={[styles.outcomeValue, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
                  {currencySymbol}
                  {replay.finalValue.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </Text>
              </View>
              <View style={[styles.outcomeDivider, { backgroundColor: cardBorder }]} />
              <View style={styles.outcomeCol}>
                <Text style={[styles.outcomeLabel, { color: theme.textSecondary }]} numberOfLines={1}>
                  Gain / Loss
                </Text>
                <Text
                  style={[
                    styles.outcomeValue,
                    { color: isPositiveReturn ? '#10B981' : '#EF4444' },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {isPositiveReturn ? '+' : '-'}
                  {currencySymbol}
                  {Math.abs(replay.totalGainLoss).toFixed(2)}
                </Text>
                <Text
                  style={[
                    styles.outcomeSubValue,
                    { color: isPositiveReturn ? '#10B981' : '#EF4444' },
                  ]}
                  numberOfLines={1}
                >
                  ({isPositiveReturn ? '+' : ''}
                  {replay.totalReturnPct.toFixed(1)}%)
                </Text>
              </View>
            </View>

            {/* Chronological Day-by-Day Table */}
            <View
              style={[
                styles.tableContainer,
                { borderColor: cardBorder },
              ]}
            >
              <View style={[styles.tableHeader, { backgroundColor: subBg }]}>
                <Text style={[styles.th, { flex: 0.55, color: theme.textSecondary }]} numberOfLines={1}>
                  Day
                </Text>
                <Text style={[styles.th, { flex: 0.95, color: theme.textSecondary }]} numberOfLines={1}>
                  Change
                </Text>
                <Text style={[styles.th, { flex: 1.15, color: theme.textSecondary }]} numberOfLines={1}>
                  Price
                </Text>
                <Text style={[styles.th, { flex: 1.25, color: theme.textSecondary }]} numberOfLines={1}>
                  Value
                </Text>
                <Text
                  style={[
                    styles.th,
                    { flex: 1.3, textAlign: 'right', color: theme.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  Gain/Loss
                </Text>
              </View>

              {replay.steps.map((step, idx) => {
                const glPos = step.gainLoss >= 0;
                const chgPos = (step.pctChange ?? 0) >= 0;
                return (
                  <View
                    key={step.day}
                    style={[
                      styles.tableRow,
                      idx < replay.steps.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: cardBorder,
                      },
                    ]}
                  >
                    <Text style={[styles.td, { flex: 0.55, color: theme.text }]} numberOfLines={1}>
                      {step.day}
                    </Text>
                    <Text
                      style={[
                        styles.td,
                        {
                          flex: 0.95,
                          color:
                            step.pctChange === null
                              ? theme.textSecondary
                              : chgPos
                              ? '#10B981'
                              : '#EF4444',
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {step.pctChange === null
                        ? '—'
                        : `${chgPos ? '+' : ''}${step.pctChange.toFixed(1)}%`}
                    </Text>
                    <Text style={[styles.td, { flex: 1.15, color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
                      {currencySymbol}
                      {step.simulatedPrice.toFixed(2)}
                    </Text>
                    <Text style={[styles.td, { flex: 1.25, color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit>
                      {currencySymbol}
                      {step.value.toFixed(2)}
                    </Text>
                    <Text
                      style={[
                        styles.td,
                        {
                          flex: 1.3,
                          textAlign: 'right',
                          color:
                            step.day === 0
                              ? theme.textSecondary
                              : glPos
                              ? '#10B981'
                              : '#EF4444',
                        },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {step.day === 0
                        ? `${currencySymbol}0.00`
                        : `${glPos ? '+' : '-'}${currencySymbol}${Math.abs(
                            step.gainLoss
                          ).toFixed(2)}`}
                    </Text>
                  </View>
                );
              })}
            </View>

            {/* Phase 5 Data Integrity & Educational Risk Disclosure */}
            <View
              style={[
                styles.disclosureBox,
                { backgroundColor: subBg, borderColor: cardBorder },
              ]}
            >
              <PhosphorIcon name="Info" size={13} color={theme.textSecondary} weight="bold" />
              <Text style={[styles.disclosureText, { color: theme.textSecondary }]}>
                Educational simulator only. Demo tickers represent fictional practice companies (not actual PSE-listed stocks or crypto). Simulated prices and scenarios may be delayed or synthetic and never guarantee real-world returns.
              </Text>
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 16,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    flex: 1,
    flexShrink: 1,
    fontSize: 14,
    fontFamily: Fonts.bold,
  },
  badge: {
    flexShrink: 0,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 10,
    fontFamily: Fonts.bold,
  },
  messageText: {
    fontSize: 12,
    fontFamily: Fonts.regular,
    lineHeight: 17,
  },
  scenarioNote: {
    fontSize: 11,
    fontFamily: Fonts.medium,
    lineHeight: 15,
  },
  disclosureBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  disclosureText: {
    flex: 1,
    fontSize: 10.5,
    fontFamily: Fonts.regular,
    lineHeight: 15,
  },
  matchesBlock: {
    gap: 8,
  },
  sectionLabel: {
    fontSize: 10,
    fontFamily: Fonts.bold,
    letterSpacing: 0.6,
  },
  selectorBlock: {
    gap: 6,
  },
  chipsRow: {
    gap: 8,
    paddingVertical: 2,
    paddingRight: 12,
  },
  scenarioGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  scenarioChip: {
    width: '48.2%',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  matchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  matchTicker: {
    fontSize: 12,
    fontFamily: Fonts.bold,
  },
  matchPrice: {
    fontSize: 11.5,
    fontFamily: Fonts.semiBold,
    color: '#10B981',
  },
  gatedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  gatedText: {
    flex: 1,
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    lineHeight: 16,
  },
  tickerPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  tickerPillText: {
    fontSize: 11.5,
    fontFamily: Fonts.bold,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputBox: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 4,
  },
  currencyPrefix: {
    fontSize: 14,
    fontFamily: Fonts.bold,
  },
  amountInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: Fonts.bold,
    padding: 0,
  },
  periodGroup: {
    flexDirection: 'row',
    gap: 5,
  },
  periodBtn: {
    height: 40,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodBtnText: {
    fontSize: 11.5,
    fontFamily: Fonts.bold,
  },
  outcomeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  outcomeCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  outcomeDivider: {
    width: 1,
    height: 28,
  },
  outcomeLabel: {
    fontSize: 10,
    fontFamily: Fonts.medium,
  },
  outcomeValue: {
    fontSize: 12.5,
    fontFamily: Fonts.bold,
  },
  outcomeSubValue: {
    fontSize: 10,
    fontFamily: Fonts.semiBold,
  },
  tableContainer: {
    borderWidth: 1,
    borderRadius: 10,
    overflow: 'hidden',
  },
  tableHeader: {
    flexDirection: 'row',
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  th: {
    fontSize: 10,
    fontFamily: Fonts.bold,
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 7,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  td: {
    fontSize: 11,
    fontFamily: Fonts.semiBold,
  },
});
