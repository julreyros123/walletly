import React, { useMemo, useState } from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { useTheme } from '@/hooks/use-theme';
import { Fonts } from '@/constants/theme';
import { safeHaptic } from '@/utils/haptics';
import type { InvestmentOrder } from '@/store/gamificationStore';

interface TradeHistoryCardProps {
  orders: readonly InvestmentOrder[];
  currencySymbol: string;
  onSelectTicker?: (ticker: string) => void;
}

type OrderFilter = 'all' | 'buy' | 'sell';

function formatOrderTimestamp(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function TradeHistoryCard({
  orders,
  currencySymbol,
  onSelectTicker,
}: TradeHistoryCardProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [expanded, setExpanded] = useState(false);

  const cardBg = isDark ? '#1C2541' : theme.surface;
  const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;
  const subBg = isDark ? 'rgba(255, 255, 255, 0.04)' : '#F8FAFC';

  const totalRealizedPnl = useMemo(
    () =>
      orders.reduce(
        (sum, o) => sum + (o.side === 'sell' && typeof o.realizedPnl === 'number' ? o.realizedPnl : 0),
        0
      ),
    [orders]
  );

  const filteredOrders = useMemo(() => {
    if (filter === 'all') return orders;
    return orders.filter((o) => o.side === filter);
  }, [orders, filter]);

  const visibleOrders = expanded ? filteredOrders : filteredOrders.slice(0, 5);
  const hasRealizedTrades = orders.some((o) => o.side === 'sell');
  const pnlPositive = totalRealizedPnl >= 0;

  return (
    <View style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
      <View style={styles.headerRow}>
        <View style={styles.titleCol}>
          <View style={styles.titleRow}>
            <PhosphorIcon name="Receipt" size={16} color="#10B981" weight="fill" />
            <Text style={[styles.title, { color: theme.text }]}>Trade History</Text>
          </View>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            {orders.length === 0
              ? 'Simulated Buy & Sell orders appear here'
              : `${orders.length} order${orders.length === 1 ? '' : 's'} executed`}
          </Text>
        </View>

        {hasRealizedTrades && (
          <View
            style={[
              styles.pnlBadge,
              {
                backgroundColor: pnlPositive
                  ? 'rgba(16, 185, 129, 0.14)'
                  : 'rgba(239, 68, 68, 0.14)',
                borderColor: pnlPositive
                  ? 'rgba(16, 185, 129, 0.3)'
                  : 'rgba(239, 68, 68, 0.3)',
              },
            ]}
          >
            <Text
              style={[
                styles.pnlBadgeText,
                { color: pnlPositive ? '#10B981' : '#EF4444' },
              ]}
            >
              P/L {pnlPositive ? '+' : '-'}
              {currencySymbol}
              {Math.abs(totalRealizedPnl).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </Text>
          </View>
        )}
      </View>

      {orders.length > 0 && (
        <View style={styles.filterRow}>
          {(
            [
              { id: 'all', label: `All (${orders.length})` },
              { id: 'buy', label: 'Buys' },
              { id: 'sell', label: 'Sells' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                onPress={() => {
                  safeHaptic('light');
                  setFilter(tab.id);
                }}
                activeOpacity={0.75}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? '#10B981' : subBg,
                    borderColor: active ? '#10B981' : cardBorder,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? '#FFFFFF' : theme.textSecondary },
                  ]}
                >
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {visibleOrders.length === 0 ? (
        <View style={[styles.emptyBox, { backgroundColor: subBg, borderColor: cardBorder }]}>
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            {orders.length === 0
              ? 'No simulated trades yet. Explore any company to place your first virtual Buy or Sell order.'
              : `No ${filter} orders yet.`}
          </Text>
        </View>
      ) : (
        <View style={styles.listCol}>
          {visibleOrders.map((order) => {
            const isBuy = order.side === 'buy';
            const sideColor = isBuy ? '#10B981' : '#EF4444';
            const hasPnl = !isBuy && typeof order.realizedPnl === 'number';
            const orderPnlPositive = (order.realizedPnl ?? 0) >= 0;

            return (
              <TouchableOpacity
                key={order.id}
                onPress={() => {
                  if (onSelectTicker) {
                    safeHaptic('light');
                    onSelectTicker(order.ticker);
                  }
                }}
                activeOpacity={0.75}
                style={[styles.orderRow, { backgroundColor: subBg, borderColor: cardBorder }]}
              >
                <View style={styles.orderLeft}>
                  <View
                    style={[
                      styles.sidePill,
                      { backgroundColor: `${sideColor}18`, borderColor: `${sideColor}40` },
                    ]}
                  >
                    <Text style={[styles.sidePillText, { color: sideColor }]}>
                      {isBuy ? 'BUY' : 'SELL'}
                    </Text>
                  </View>
                  <View style={styles.orderMeta}>
                    <Text style={[styles.orderTicker, { color: theme.text }]} numberOfLines={1}>
                      {order.ticker} · {order.shares.toFixed(4)} sh
                    </Text>
                    <Text style={[styles.orderSub, { color: theme.textSecondary }]} numberOfLines={1}>
                      @ {currencySymbol}
                      {order.price.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{' '}
                      · {formatOrderTimestamp(order.executedAt)}
                    </Text>
                  </View>
                </View>

                <View style={styles.orderRight}>
                  <Text style={[styles.orderTotal, { color: theme.text }]}>
                    {currencySymbol}
                    {order.totalAmount.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </Text>
                  {hasPnl && (
                    <Text
                      style={[
                        styles.orderPnl,
                        { color: orderPnlPositive ? '#10B981' : '#EF4444' },
                      ]}
                    >
                      {orderPnlPositive ? '+' : '-'}
                      {currencySymbol}
                      {Math.abs(order.realizedPnl ?? 0).toFixed(2)}
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}

          {filteredOrders.length > 5 && (
            <TouchableOpacity
              onPress={() => {
                safeHaptic('light');
                setExpanded((prev) => !prev);
              }}
              activeOpacity={0.75}
              style={styles.expandBtn}
            >
              <Text style={styles.expandBtnText}>
                {expanded ? 'Show Less' : `Show All ${filteredOrders.length} Orders`}
              </Text>
            </TouchableOpacity>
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
    padding: 16,
    gap: 12,
    marginBottom: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleCol: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 15,
    fontFamily: Fonts.bold,
  },
  subtitle: {
    fontSize: 11.5,
    fontFamily: Fonts.medium,
  },
  pnlBadge: {
    flexShrink: 0,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  pnlBadgeText: {
    fontSize: 11,
    fontFamily: Fonts.bold,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 11,
    fontFamily: Fonts.bold,
  },
  emptyBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
  },
  emptyText: {
    fontSize: 12,
    fontFamily: Fonts.medium,
    lineHeight: 17,
    textAlign: 'center',
  },
  listCol: {
    gap: 8,
  },
  orderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  orderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  sidePill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    flexShrink: 0,
  },
  sidePillText: {
    fontSize: 9.5,
    fontFamily: Fonts.bold,
    letterSpacing: 0.4,
  },
  orderMeta: {
    flex: 1,
    gap: 2,
  },
  orderTicker: {
    fontSize: 13,
    fontFamily: Fonts.bold,
  },
  orderSub: {
    fontSize: 10.5,
    fontFamily: Fonts.medium,
  },
  orderRight: {
    alignItems: 'flex-end',
    flexShrink: 0,
    gap: 2,
  },
  orderTotal: {
    fontSize: 13,
    fontFamily: Fonts.bold,
  },
  orderPnl: {
    fontSize: 10.5,
    fontFamily: Fonts.bold,
  },
  expandBtn: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  expandBtnText: {
    color: '#10B981',
    fontSize: 12,
    fontFamily: Fonts.bold,
  },
});
