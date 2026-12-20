import React, { useState, useEffect, useMemo } from 'react';
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  Alert,
  TouchableOpacity,
  Modal,
  Platform,
  KeyboardAvoidingView,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { YStack, XStack, Text as TamaguiText, View } from 'tamagui';
const Text = (props: any) => <TamaguiText {...props} />;
import { setStatusBarStyle } from 'expo-status-bar';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { useGamificationStore, TRADE_SPREAD_PCT, getLocalDateString } from '@/store/gamificationStore';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCurrency, formatNumberMask, parseMaskedNumber } from '@/utils/currency';
import {
  ASSET_DATA as assetData,
  TEEN_GUIDES as teenGuides,
  ASSET_THESIS,
  getLivePE,
  getValuationLabel,
} from '@/constants/assets';
import { useMarketStore } from '@/store/marketStore';
import { useExchangeRateStore } from '@/store/exchangeRateStore';
import { InteractiveChart } from '@/features/invest/components/InteractiveChart';
import { Fonts } from '@/constants/theme';
import { safeHaptic } from '@/utils/haptics';
import { useTheme } from '@/hooks/use-theme';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';

export default function InvestDetailsScreen() {
  const router = useRouter();
  const keyboardHeight = useKeyboardHeight(Platform.OS === 'android');
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const screenBg = theme.background;
  const cardBg = theme.surface;
  const cardBorder = theme.border;
  const textColor = theme.text;
  const textMuted = theme.textSecondary;
  const subcardBg = theme.backgroundElement;
  const subcardBorder = theme.border;
  const dividerColor = theme.border;

  useEffect(() => {
    setStatusBarStyle(isDark ? 'light' : 'dark');
  }, [isDark]);

  const store = useGamificationStore();
  const market = useMarketStore();
  const exchangeData = useExchangeRateStore((state) => state.data);
  const params = useLocalSearchParams<{ ticker?: string }>();
  const { currency: currencyCode, symbol: currencySymbol } = useCurrency();

  const rawAsset =
    market.assets[params.ticker || 'NOVA'] ||
    assetData[params.ticker || 'NOVA'] ||
    assetData.NOVA;

  // Convert PHP-anchored market quote & histories into the active display currency so
  // trading executes on the exact same currency scale as store.virtualBalance.
  const asset = useMemo(() => {
    if (currencyCode === 'PHP') return rawAsset;
    const rateStore = useExchangeRateStore.getState();
    const scale = (phpVal: number) => rateStore.convertExact(phpVal, 'PHP', currencyCode);
    return {
      ...rawAsset,
      price: scale(rawAsset.price),
      high52: scale(rawAsset.high52),
      low52: scale(rawAsset.low52),
      history1D: rawAsset.history1D.map(scale),
      history1W: rawAsset.history1W.map(scale),
      history1M: rawAsset.history1M.map(scale),
    };
  }, [rawAsset, currencyCode, exchangeData]);

  const thesis = ASSET_THESIS[asset.ticker] || {
    businessModel: asset.description,
    catalysts: 'Ongoing enterprise execution, product roadmap milestones, and customer adoption.',
    riskExplanation: `${asset.riskProfile} Risk Profile: Subject to industry competition, regulatory scrutiny, and macroeconomic volatility.`,
  };

  const simpleGuide = teenGuides[asset.ticker] || {
    analogy: asset.description,
    riskExplanation: `${asset.riskProfile} Risk profile based on sector volatility.`,
  };

  useEffect(() => {
    setStatusBarStyle(isDark ? 'light' : 'dark');
  }, [isDark]);

  useEffect(() => {
    market.initMarket();
    const stopDrift = market.startLiveDrift();
    return () => stopDrift();
  }, []);

  const [chartTimeframe, setChartTimeframe] = useState<'1D' | '1W' | '1M'>('1D');
  const [scrubbedPrice, setScrubbedPrice] = useState<number | null>(null);
  const [allocationType, setAllocationType] = useState<'buy' | 'sell'>('buy');
  const [unitsAmount, setUnitsAmount] = useState('');
  const [tradeMode, setTradeMode] = useState<'pesos' | 'shares'>('pesos');
  const [isMaxOrder, setIsMaxOrder] = useState(false);
  const [isTrading, setIsTrading] = useState(false);
  const [thesisViewMode, setThesisViewMode] = useState<'thesis' | 'simple'>('thesis');
  const [showJargonModal, setShowJargonModal] = useState(false);
  const [dividendsClaimed, setDividendsClaimed] = useState<Record<string, boolean>>({});
  const isDividendClaimedToday =
    store.lastDividendClaimDates?.[asset.ticker] === getLocalDateString() ||
    Boolean(dividendsClaimed[asset.ticker]);

  const ownedUnits = store.portfolioAllocations[asset.ticker] || 0;
  const assetTotalValue = ownedUnits * asset.price;
  const changeIsPositive = asset.change >= 0;

  const activeHistory =
    chartTimeframe === '1D'
      ? asset.history1D
      : chartTimeframe === '1W'
      ? asset.history1W
      : asset.history1M;

  const effectiveBuyUnitPrice = asset.price * (1 + TRADE_SPREAD_PCT);
  const effectiveSellUnitPrice = asset.price * (1 - TRADE_SPREAD_PCT);

  // Derive displayed input when MAX / Sell All is active so live price ticks stay synced without effect cascades
  const displayedUnitsAmount = useMemo(() => {
    if (!isMaxOrder) return unitsAmount;
    if (allocationType === 'sell') {
      if (ownedUnits <= 0) return '';
      return tradeMode === 'pesos'
        ? formatNumberMask((ownedUnits * asset.price).toFixed(2))
        : Number(ownedUnits.toFixed(6)).toString();
    }
    if (tradeMode === 'pesos') {
      return formatNumberMask(store.virtualBalance.toFixed(2));
    }
    const maxShares = effectiveBuyUnitPrice > 0 ? store.virtualBalance / effectiveBuyUnitPrice : 0;
    return maxShares.toFixed(4);
  }, [
    isMaxOrder,
    unitsAmount,
    allocationType,
    ownedUnits,
    tradeMode,
    asset.price,
    store.virtualBalance,
    effectiveBuyUnitPrice,
  ]);

  const numericInput = parseMaskedNumber(displayedUnitsAmount);

  const typedUnits = useMemo(() => {
    if (isMaxOrder) {
      if (allocationType === 'sell') {
        return ownedUnits;
      }
      return effectiveBuyUnitPrice > 0 ? store.virtualBalance / effectiveBuyUnitPrice : 0;
    }
    if (tradeMode === 'shares') {
      return numericInput;
    }
    if (allocationType === 'buy') {
      return effectiveBuyUnitPrice > 0 ? numericInput / effectiveBuyUnitPrice : 0;
    }
    return asset.price > 0 ? numericInput / asset.price : 0;
  }, [
    isMaxOrder,
    allocationType,
    ownedUnits,
    effectiveBuyUnitPrice,
    store.virtualBalance,
    tradeMode,
    numericInput,
    asset.price,
  ]);

  const estimatedCost = useMemo(() => {
    if (allocationType === 'sell') {
      return typedUnits * effectiveSellUnitPrice;
    }
    if (isMaxOrder) {
      return store.virtualBalance;
    }
    return tradeMode === 'shares' ? typedUnits * effectiveBuyUnitPrice : numericInput;
  }, [
    allocationType,
    typedUnits,
    effectiveSellUnitPrice,
    isMaxOrder,
    store.virtualBalance,
    tradeMode,
    effectiveBuyUnitPrice,
    numericInput,
  ]);

  // Percentage preset calculations for quick allocations (accounts for buy spread & live price drift)
  const handleQuickPercent = (pct: number) => {
    safeHaptic('light');
    if (!Number.isFinite(asset.price) || asset.price <= 0) {
      return;
    }

    if (pct >= 1) {
      if (allocationType === 'buy' && store.virtualBalance <= 0) {
        setIsMaxOrder(false);
        setUnitsAmount('');
        return;
      }
      if (allocationType === 'sell' && ownedUnits <= 0) {
        setIsMaxOrder(false);
        setUnitsAmount('');
        return;
      }
      setIsMaxOrder(true);
      if (allocationType === 'buy') {
        if (tradeMode === 'pesos') {
          setUnitsAmount(formatNumberMask(store.virtualBalance.toFixed(2)));
        } else {
          const maxShares = effectiveBuyUnitPrice > 0 ? store.virtualBalance / effectiveBuyUnitPrice : 0;
          setUnitsAmount(maxShares.toFixed(4));
        }
      } else {
        if (tradeMode === 'pesos') {
          setUnitsAmount(formatNumberMask((ownedUnits * asset.price).toFixed(2)));
        } else {
          setUnitsAmount(Number(ownedUnits.toFixed(6)).toString());
        }
      }
      return;
    }

    setIsMaxOrder(false);
    if (allocationType === 'buy') {
      const targetSpend = Math.floor(store.virtualBalance * pct * 100) / 100;
      if (tradeMode === 'pesos') {
        setUnitsAmount(formatNumberMask(targetSpend.toFixed(2)));
      } else {
        const targetUnits =
          effectiveBuyUnitPrice > 0
            ? Math.floor((targetSpend / effectiveBuyUnitPrice) * 10000) / 10000
            : 0;
        setUnitsAmount(targetUnits.toFixed(4));
      }
    } else {
      const targetUnits = ownedUnits * pct;
      if (tradeMode === 'pesos') {
        const targetCash = Math.floor(targetUnits * asset.price * 100) / 100;
        setUnitsAmount(formatNumberMask(targetCash.toFixed(2)));
      } else {
        const flooredUnits = Math.floor(targetUnits * 10000) / 10000;
        setUnitsAmount(flooredUnits.toFixed(4));
      }
    }
  };

  const handleExecuteAllocation = () => {
    safeHaptic('medium');
    if (!Number.isFinite(asset.price) || asset.price <= 0) {
      Alert.alert('Price Unavailable', 'Market price is currently unavailable. Please try again.');
      return;
    }

    const inputVal = parseMaskedNumber(displayedUnitsAmount);
    if (!isMaxOrder && (isNaN(inputVal) || inputVal <= 0)) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount.');
      return;
    }

    if (allocationType === 'buy') {
      if (store.virtualBalance <= 0.001) {
        Alert.alert(
          'Insufficient Cash',
          'You have no available virtual cash. Tap "Set Sim Cash" on your portfolio to add virtual funds.'
        );
        return;
      }

      let qty = 0;
      let effectiveCost = 0;

      if (isMaxOrder) {
        effectiveCost = store.virtualBalance;
        qty = effectiveBuyUnitPrice > 0 ? store.virtualBalance / effectiveBuyUnitPrice : 0;
      } else if (tradeMode === 'pesos') {
        // User entered total cash to spend (0.25% spread is included inside the spend amount)
        if (inputVal > store.virtualBalance + 0.01) {
          Alert.alert(
            'Insufficient Cash',
            `This order requires ${currencySymbol}${inputVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} but you only have ${currencySymbol}${store.virtualBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} in simulation cash.`
          );
          return;
        }
        effectiveCost = Math.min(inputVal, store.virtualBalance);
        qty = effectiveBuyUnitPrice > 0 ? effectiveCost / effectiveBuyUnitPrice : 0;
      } else {
        const rawEffectiveCost = inputVal * effectiveBuyUnitPrice;
        if (rawEffectiveCost > store.virtualBalance + 0.05) {
          Alert.alert(
            'Insufficient Cash',
            `Including the 0.25% spread, ${inputVal.toFixed(4)} units requires ${currencySymbol}${rawEffectiveCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} but you only have ${currencySymbol}${store.virtualBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} in simulation cash.`
          );
          return;
        }
        // Clamp minor 4-decimal rounding when buying full balance in shares mode
        const maxBuyableUnits = effectiveBuyUnitPrice > 0 ? store.virtualBalance / effectiveBuyUnitPrice : 0;
        qty = Math.min(inputVal, maxBuyableUnits);
        effectiveCost = Math.min(qty * effectiveBuyUnitPrice, store.virtualBalance);
      }

      if (!Number.isFinite(qty) || qty <= 0) {
        Alert.alert('Invalid Amount', 'Order quantity is too small to execute.');
        return;
      }

      const success = store.tradeAssetSim(asset.ticker, 'buy', qty, asset.price);
      if (!success) {
        safeHaptic('error');
        Alert.alert('Order Failed', 'Unable to execute buy order. Please check your buying power and try again.');
        return;
      }

      setIsTrading(false);
      setIsMaxOrder(false);
      setUnitsAmount('');
      safeHaptic('success');
      store.addXP(25);
      Alert.alert(
        'Order Executed!',
        `Successfully purchased ${qty.toFixed(4)} units of ${asset.ticker} for ${currencySymbol}${effectiveCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}. (+25 XP)`
      );
    } else {
      if (ownedUnits <= 0) {
        Alert.alert('Insufficient Units', `You do not own any units of ${asset.ticker} to sell.`);
        return;
      }

      let sellQty = 0;

      if (isMaxOrder) {
        sellQty = ownedUnits;
      } else if (tradeMode === 'pesos') {
        const positionVal = ownedUnits * asset.price;
        if (inputVal >= positionVal - 0.05 && inputVal <= positionVal + 0.05) {
          sellQty = ownedUnits;
        } else {
          const rawQty = inputVal / asset.price;
          if (rawQty > ownedUnits + 1e-4) {
            Alert.alert(
              'Insufficient Units',
              `You only own ${ownedUnits.toFixed(4)} units (~${currencySymbol}${positionVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) of ${asset.ticker}.`
            );
            return;
          }
          sellQty = Math.min(rawQty, ownedUnits);
        }
      } else {
        const shareSnapTol = Math.min(1e-3, ownedUnits * 0.01);
        if (inputVal >= ownedUnits - shareSnapTol && inputVal <= ownedUnits + Math.max(shareSnapTol, 1e-4)) {
          sellQty = ownedUnits;
        } else if (inputVal > ownedUnits + Math.max(shareSnapTol, 1e-4)) {
          Alert.alert(
            'Insufficient Units',
            `You only own ${ownedUnits.toFixed(4)} units of ${asset.ticker}.`
          );
          return;
        } else {
          sellQty = Math.min(inputVal, ownedUnits);
        }
      }

      if (!Number.isFinite(sellQty) || sellQty <= 0) {
        Alert.alert('Invalid Amount', 'Please enter a valid amount to sell.');
        return;
      }

      const effectiveProceeds = sellQty * asset.price * (1 - TRADE_SPREAD_PCT);
      const success = store.tradeAssetSim(asset.ticker, 'sell', sellQty, asset.price);
      if (!success) {
        safeHaptic('error');
        Alert.alert('Order Failed', 'Unable to execute sell order. Please check your share balance and try again.');
        return;
      }

      setIsTrading(false);
      setIsMaxOrder(false);
      setUnitsAmount('');
      safeHaptic('success');
      store.addXP(25);
      Alert.alert(
        'Order Executed!',
        `Successfully sold ${sellQty.toFixed(4)} units of ${asset.ticker} for ${currencySymbol}${effectiveProceeds.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}. (+25 XP)`
      );
    }
  };

  const handleClaimDividends = () => {
    if (ownedUnits <= 0) {
      Alert.alert('No Shares Owned', 'You must hold shares of this asset to collect dividends!');
      return;
    }

    const ANNUAL_DIVIDEND_YIELD = 0.035;
    const dividendAmount = assetTotalValue * (ANNUAL_DIVIDEND_YIELD / 365);
    const roundedDividend = Math.max(0.01, parseFloat(dividendAmount.toFixed(2)));

    const success = store.claimDailyDividend(asset.ticker, roundedDividend);
    if (!success) {
      Alert.alert('Already Claimed', 'You have already collected dividends for this asset today. Check back tomorrow!');
      return;
    }

    setDividendsClaimed((prev) => ({ ...prev, [asset.ticker]: true }));
    safeHaptic('success');
    Alert.alert(
      '🎉 Dividends Collected!',
      `You received ${currencySymbol}${roundedDividend.toLocaleString(undefined, { minimumFractionDigits: 2 })} in passive yield from your ${ownedUnits.toFixed(4)} shares of ${asset.ticker}! (+5 XP)`
    );
  };

  // 52-Week Range position percentage
  const rangeSpan = asset.high52 - asset.low52 || 1;
  const currentPos = Math.min(Math.max(((asset.price - asset.low52) / rangeSpan) * 100, 0), 100);

  return (
    <View style={[styles.screenContainer, { backgroundColor: screenBg }]}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
        {/* ==================== EXECUTIVE HEADER ==================== */}
        <XStack
          justifyContent="space-between"
          alignItems="center"
          paddingHorizontal={12}
          paddingVertical={10}
          gap={6}
          borderBottomWidth={1}
          borderBottomColor={dividerColor}
        >
          <TouchableOpacity
            onPress={() => {
              safeHaptic('light');
              router.back();
            }}
            activeOpacity={0.7}
            style={{ flexShrink: 0 }}
          >
            <XStack
              gap={4}
              alignItems="center"
              backgroundColor={isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)'}
              paddingHorizontal={10}
              paddingVertical={7}
              borderRadius={999}
              borderWidth={1}
              borderColor={dividerColor}
            >
              <PhosphorIcon name="CaretLeft" size={14} color={textColor} weight="bold" />
              <Text color={textColor} fontSize={12} fontFamily={Fonts.bold}>
                Back
              </Text>
            </XStack>
          </TouchableOpacity>

          <View
            style={{
              backgroundColor: market.isLive ? theme.primaryTint : 'rgba(56, 189, 248, 0.12)',
              borderColor: market.isLive ? theme.primaryBorder : 'rgba(56, 189, 248, 0.28)',
            }}
            paddingHorizontal={10}
            paddingVertical={5}
            borderRadius={999}
            borderWidth={1}
            flexDirection="row"
            alignItems="center"
            gap={5}
            flexShrink={1}
          >
            <View
              width={6}
              height={6}
              borderRadius={3}
              backgroundColor={market.isLive ? theme.primary : '#38BDF8'}
              flexShrink={0}
            />
            <Text
              color={market.isLive ? theme.primary : '#38BDF8'}
              fontSize={10}
              fontFamily={Fonts.bold}
              letterSpacing={0.5}
              numberOfLines={1}
            >
              {market.isLive ? 'LIVE QUOTE' : 'SANDBOX SIM'}
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => {
              safeHaptic('light');
              setShowJargonModal(true);
            }}
            activeOpacity={0.7}
            style={{ flexShrink: 0 }}
          >
            <XStack
              gap={4}
              alignItems="center"
              backgroundColor="rgba(59, 130, 246, 0.12)"
              paddingHorizontal={10}
              paddingVertical={7}
              borderRadius={999}
              borderWidth={1}
              borderColor="rgba(59, 130, 246, 0.28)"
            >
              <PhosphorIcon name="Lightbulb" size={13} color="#60A5FA" weight="fill" />
              <Text color="#60A5FA" fontSize={11} fontFamily={Fonts.bold}>
                Glossary
              </Text>
            </XStack>
          </TouchableOpacity>
        </XStack>

        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* ==================== HERO ASSET HEADER ==================== */}
          <YStack gap={8} paddingHorizontal={4} marginBottom={18} marginTop={8}>
            <XStack gap={14} alignItems="center" width="100%">
              <View
                width={52}
                height={52}
                borderRadius={16}
                style={{
                  backgroundColor: `${asset.color}15`,
                  borderColor: `${asset.color}35`,
                  borderWidth: 1.5,
                }}
                alignItems="center"
                justifyContent="center"
              >
                <PhosphorIcon name={asset.icon} size={26} color={asset.color} weight="fill" />
              </View>
              <YStack gap={4} flex={1}>
                <XStack alignItems="center" gap={8} flexWrap="wrap">
                  <Text color={textColor} fontSize={20} fontFamily={Fonts.bold} letterSpacing={-0.3} numberOfLines={1}>
                    {asset.name}
                  </Text>
                  <View
                    backgroundColor={isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)'}
                    paddingHorizontal={7}
                    paddingVertical={2.5}
                    borderRadius={6}
                    borderWidth={1}
                    borderColor={isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)'}
                  >
                    <Text color={textColor} fontSize={10} fontFamily={Fonts.bold} letterSpacing={0.5}>
                      {asset.ticker}
                    </Text>
                  </View>
                </XStack>

                <XStack gap={6} flexWrap="wrap" alignItems="center">
                  <View
                    backgroundColor={isDark ? 'rgba(255, 255, 255, 0.04)' : '#F1F5F9'}
                    paddingHorizontal={8}
                    paddingVertical={3}
                    borderRadius={6}
                    borderWidth={1}
                    borderColor={isDark ? 'rgba(255, 255, 255, 0.08)' : '#E2E8F0'}
                  >
                    <Text color={textMuted} fontSize={11} fontFamily={Fonts.medium}>
                      {asset.partner}
                    </Text>
                  </View>

                  <View
                    style={{
                      backgroundColor:
                        asset.riskProfile === 'Conservative'
                          ? theme.primaryTint
                          : asset.riskProfile === 'Moderate'
                          ? 'rgba(245, 158, 11, 0.12)'
                          : 'rgba(239, 68, 68, 0.12)',
                      borderColor:
                        asset.riskProfile === 'Conservative'
                          ? theme.primaryBorder
                          : asset.riskProfile === 'Moderate'
                          ? 'rgba(245, 158, 11, 0.28)'
                          : 'rgba(239, 68, 68, 0.28)',
                    }}
                    paddingHorizontal={8}
                    paddingVertical={3}
                    borderRadius={6}
                    borderWidth={1}
                  >
                    <Text
                      color={
                        asset.riskProfile === 'Conservative'
                          ? theme.primary
                          : asset.riskProfile === 'Moderate'
                          ? '#D97706'
                          : '#EF4444'
                      }
                      fontSize={11}
                      fontFamily={Fonts.bold}
                    >
                      {asset.riskProfile === 'Conservative'
                        ? 'Conservative'
                        : asset.riskProfile === 'Moderate'
                        ? 'Moderate Risk'
                        : 'High Growth'}
                    </Text>
                  </View>
                </XStack>
              </YStack>
            </XStack>

            {/* Price & Change Row */}
            <XStack justifyContent="space-between" alignItems="baseline" flexWrap="wrap" gap={8} marginTop={12}>
              <XStack alignItems="baseline" gap={4}>
                <Text color={textColor} fontSize={34} fontFamily={Fonts.bold} letterSpacing={-0.8} lineHeight={40}>
                  {currencySymbol}
                  {(scrubbedPrice ? scrubbedPrice : asset.price).toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </Text>
              </XStack>

              <XStack
                backgroundColor={changeIsPositive ? 'rgba(34, 197, 94, 0.12)' : 'rgba(239, 68, 68, 0.12)'}
                borderRadius={8}
                paddingHorizontal={10}
                paddingVertical={5}
                alignItems="center"
                gap={5}
                borderWidth={1}
                borderColor={changeIsPositive ? 'rgba(34, 197, 94, 0.28)' : 'rgba(239, 68, 68, 0.28)'}
              >
                <PhosphorIcon
                  name={changeIsPositive ? 'TrendUp' : 'TrendDown'}
                  size={13}
                  color={changeIsPositive ? '#4ADE80' : '#F87171'}
                  weight="bold"
                />
                <Text
                  color={changeIsPositive ? '#4ADE80' : '#F87171'}
                  fontSize={12}
                  fontFamily={Fonts.bold}
                >
                  {changeIsPositive ? '+' : ''}
                  {asset.change.toFixed(2)}%
                </Text>
              </XStack>
            </XStack>
          </YStack>

          {/* ==================== PERFORMANCE CHART CARD ==================== */}
          <View style={[styles.fintechCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <XStack justifyContent="space-between" alignItems="center" marginBottom={12}>
              <Text color={textColor} fontSize={14} fontFamily={Fonts.bold} letterSpacing={-0.2}>
                Performance History
              </Text>
              <XStack
                gap={4}
                backgroundColor={subcardBg}
                borderRadius={10}
                padding={3}
                borderWidth={1}
                borderColor={dividerColor}
              >
                {(['1D', '1W', '1M'] as const).map((tf) => (
                  <TouchableOpacity
                    key={tf}
                    onPress={() => {
                      safeHaptic('light');
                      setChartTimeframe(tf);
                      setScrubbedPrice(null);
                    }}
                    style={[
                      styles.timeframeToggle,
                      chartTimeframe === tf && {
                        backgroundColor: theme.primary,
                      },
                    ]}
                  >
                    <Text
                      color={chartTimeframe === tf ? '#FFFFFF' : textMuted}
                      fontSize={10.5}
                      fontFamily={Fonts.bold}
                    >
                      {tf}
                    </Text>
                  </TouchableOpacity>
                ))}
              </XStack>
            </XStack>

            <InteractiveChart
              data={activeHistory}
              color={asset.color}
              onChangePrice={setScrubbedPrice}
              theme={theme}
              forceDark={isDark}
              isLive={market.isLive}
            />
          </View>

          {/* ==================== PORTFOLIO POSITION & ACTIONS ==================== */}
          <View style={[styles.fintechCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={6} marginBottom={8}>
              <Text color={textMuted} fontSize={11} fontFamily={Fonts.bold} letterSpacing={0.8} textTransform="uppercase">
                Portfolio Position
              </Text>
              <Text color={textColor} fontSize={13.5} fontFamily={Fonts.bold}>
                {ownedUnits.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 4 })} units (~{currencySymbol}{assetTotalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
              </Text>
            </XStack>

            {ownedUnits > 0 && (
              <YStack gap={8} marginTop={6}>
                {/* Equity progress bar */}
                <YStack
                  gap={6}
                  backgroundColor={subcardBg}
                  padding={12}
                  borderRadius={12}
                  borderWidth={1}
                  borderColor={subcardBorder}
                >
                  <XStack justifyContent="space-between" alignItems="center">
                    <Text color={textMuted} fontSize={10} fontFamily={Fonts.bold} letterSpacing={0.5}>
                      EQUITY WEIGHT
                    </Text>
                    <Text color={textColor} fontSize={11} fontFamily={Fonts.bold}>
                      {ownedUnits < 1 ? `${(ownedUnits * 100).toFixed(1)}% of 1 Share` : `${ownedUnits.toFixed(4)} Shares`}
                    </Text>
                  </XStack>
                  <View height={5} backgroundColor={isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)'} borderRadius={3} overflow="hidden">
                    <View
                      width={`${Math.min(100, Math.max(4, ownedUnits * 100))}%`}
                      height="100%"
                      style={{ backgroundColor: asset.color }}
                      borderRadius={3}
                    />
                  </View>
                </YStack>

                {/* Passive Dividends banner */}
                <XStack
                  justifyContent="space-between"
                  alignItems="center"
                  gap={10}
                  style={{
                    backgroundColor: theme.primaryTint,
                    borderColor: theme.primaryBorder,
                  }}
                  padding={12}
                  borderRadius={12}
                  borderWidth={1}
                >
                  <YStack gap={2} flex={1}>
                    <Text color={isDark ? theme.primaryLight : theme.primaryDark} fontSize={11} fontFamily={Fonts.bold} letterSpacing={0.4}>
                      SIMULATED DIVIDEND BONUS (3.5%/YR)
                    </Text>
                    <Text color={theme.textSecondary} fontSize={10.5} fontFamily={Fonts.medium}>
                      {isDividendClaimedToday
                        ? "Today's virtual dividend payout collected into sim cash"
                        : 'Claim a small daily virtual cash payout for holding shares'}
                    </Text>
                  </YStack>
                  <TouchableOpacity
                    onPress={handleClaimDividends}
                    disabled={isDividendClaimedToday}
                    activeOpacity={0.8}
                    style={{
                      backgroundColor: isDividendClaimedToday
                        ? (isDark ? 'rgba(255, 255, 255, 0.06)' : '#E2E8F0')
                        : theme.primary,
                      paddingHorizontal: 14,
                      paddingVertical: 7,
                      borderRadius: 8,
                    }}
                  >
                    <Text
                      color={isDividendClaimedToday ? textMuted : '#FFFFFF'}
                      fontSize={11}
                      fontFamily={Fonts.bold}
                    >
                      {isDividendClaimedToday ? 'CLAIMED' : 'CLAIM'}
                    </Text>
                  </TouchableOpacity>
                </XStack>
              </YStack>
            )}

            {/* Action Buttons */}
            <XStack gap={10} marginTop={12}>
              <TouchableOpacity
                onPress={() => {
                  safeHaptic('medium');
                  setAllocationType('sell');
                  setIsMaxOrder(false);
                  setIsTrading(true);
                  setUnitsAmount('');
                }}
                disabled={ownedUnits <= 0}
                activeOpacity={0.8}
                style={[
                  styles.actionBtnSecondary,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#F1F5F9',
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : '#E2E8F0',
                  },
                  ownedUnits <= 0 && { opacity: 0.35 },
                ]}
              >
                <XStack alignItems="center" justifyContent="center" gap={6}>
                  <PhosphorIcon name="MinusCircle" size={15} color={isDark ? '#FFFFFF' : '#475569'} weight="bold" />
                  <Text color={isDark ? '#FFFFFF' : '#334155'} fontSize={13} fontFamily={Fonts.bold}>
                    Sell
                  </Text>
                </XStack>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  safeHaptic('medium');
                  setAllocationType('buy');
                  setIsMaxOrder(false);
                  setIsTrading(true);
                  setUnitsAmount('');
                }}
                activeOpacity={0.8}
                style={[styles.actionBtnPrimary, { backgroundColor: theme.primary }]}
              >
                <XStack alignItems="center" justifyContent="center" gap={6}>
                  <PhosphorIcon name="PlusCircle" size={15} color="#FFFFFF" weight="bold" />
                  <Text color="#FFFFFF" fontSize={13} fontFamily={Fonts.bold}>
                    Invest
                  </Text>
                </XStack>
              </TouchableOpacity>
            </XStack>
          </View>

          {/* ==================== STRATEGIC THESIS & MARKET ANALYSIS ==================== */}
          <View style={[styles.fintechCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <XStack justifyContent="space-between" alignItems="center" gap={10} marginBottom={12}>
              <XStack gap={8} alignItems="center" flex={1} flexShrink={1}>
                <View
                  width={28}
                  height={28}
                  borderRadius={8}
                  backgroundColor="rgba(245, 158, 11, 0.15)"
                  alignItems="center"
                  justifyContent="center"
                  flexShrink={0}
                >
                  <PhosphorIcon name="Lightbulb" size={16} color="#FBBF24" weight="fill" />
                </View>
                <Text color={textColor} fontSize={14} fontFamily={Fonts.bold} letterSpacing={-0.2} flexShrink={1}>
                  Strategic Thesis & Outlook
                </Text>
              </XStack>

              <TouchableOpacity
                onPress={() => {
                  safeHaptic('light');
                  setThesisViewMode(thesisViewMode === 'thesis' ? 'simple' : 'thesis');
                }}
                activeOpacity={0.8}
                style={{ flexShrink: 0 }}
              >
                <View
                  backgroundColor={subcardBg}
                  paddingHorizontal={10}
                  paddingVertical={5}
                  borderRadius={8}
                  borderWidth={1}
                  borderColor={dividerColor}
                >
                  <Text color={textColor} fontSize={10.5} fontFamily={Fonts.bold}>
                    {thesisViewMode === 'thesis' ? 'SIMPLIFIED' : 'ANALYST'}
                  </Text>
                </View>
              </TouchableOpacity>
            </XStack>

            {thesisViewMode === 'thesis' ? (
              <YStack gap={12}>
                <YStack gap={4}>
                  <Text color="#38BDF8" fontSize={11} fontFamily={Fonts.bold} letterSpacing={0.5} textTransform="uppercase">
                    Core Business Model
                  </Text>
                  <Text color={textColor} fontSize={13} lineHeight={19} fontFamily={Fonts.medium}>
                    {thesis.businessModel}
                  </Text>
                </YStack>

                <View height={1} backgroundColor={dividerColor} />

                <YStack gap={4}>
                  <Text color="#34D399" fontSize={11} fontFamily={Fonts.bold} letterSpacing={0.5} textTransform="uppercase">
                    Growth Catalysts
                  </Text>
                  <Text color={textColor} fontSize={13} lineHeight={19} fontFamily={Fonts.medium}>
                    {thesis.catalysts}
                  </Text>
                </YStack>

                <View height={1} backgroundColor={dividerColor} />

                <XStack
                  gap={10}
                  alignItems="flex-start"
                  backgroundColor={subcardBg}
                  padding={12}
                  borderRadius={10}
                  borderWidth={1}
                  borderColor={dividerColor}
                >
                  <PhosphorIcon name="Warning" size={16} color="#FBBF24" weight="fill" style={{ marginTop: 2 }} />
                  <Text color={textColor} fontSize={12} lineHeight={18} fontFamily={Fonts.medium} flex={1}>
                    {thesis.riskExplanation}
                  </Text>
                </XStack>
              </YStack>
            ) : (
              <YStack gap={10}>
                <Text color={textColor} fontSize={13.5} lineHeight={20} fontFamily={Fonts.medium}>
                  {simpleGuide.analogy}
                </Text>
                <XStack
                  gap={10}
                  alignItems="flex-start"
                  backgroundColor={subcardBg}
                  padding={12}
                  borderRadius={10}
                  borderWidth={1}
                  borderColor={dividerColor}
                >
                  <PhosphorIcon name="Info" size={16} color="#38BDF8" weight="fill" style={{ marginTop: 2 }} />
                  <Text color={textColor} fontSize={12} lineHeight={18} fontFamily={Fonts.medium} flex={1}>
                    {simpleGuide.riskExplanation}
                  </Text>
                </XStack>
              </YStack>
            )}
          </View>

          {/* ==================== 52-WEEK PRICE RANGE GAUGE ==================== */}
          <View style={[styles.fintechCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <Text color={textColor} fontSize={14} fontFamily={Fonts.bold} letterSpacing={-0.2} marginBottom={12}>
              52-Week Price Range
            </Text>

            <YStack gap={10}>
              <View height={8} backgroundColor={isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)'} borderRadius={6} position="relative" width="100%">
                <View
                  position="absolute"
                  top={0}
                  bottom={0}
                  left={0}
                  width={`${currentPos}%`}
                  style={{ backgroundColor: asset.color }}
                  borderRadius={6}
                />
                <View
                  position="absolute"
                  top={-4}
                  left={`${currentPos}%`}
                  width={16}
                  height={16}
                  borderRadius={8}
                  backgroundColor="#FFFFFF"
                  borderWidth={3}
                  borderColor={isDark ? '#0B132B' : '#E2E8F0'}
                  style={{ marginLeft: -8 } as any}
                />
              </View>

              <XStack justifyContent="space-between" alignItems="center">
                <YStack gap={2}>
                  <Text color={textMuted} fontSize={10} fontFamily={Fonts.bold} letterSpacing={0.5}>
                    52-WEEK LOW
                  </Text>
                  <Text color={textColor} fontSize={13.5} fontFamily={Fonts.bold}>
                    {currencySymbol}{asset.low52.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </Text>
                </YStack>
                <YStack alignItems="flex-end" gap={2}>
                  <Text color={textMuted} fontSize={10} fontFamily={Fonts.bold} letterSpacing={0.5}>
                    52-WEEK HIGH
                  </Text>
                  <Text color={textColor} fontSize={13.5} fontFamily={Fonts.bold}>
                    {currencySymbol}{asset.high52.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </Text>
                </YStack>
              </XStack>
            </YStack>
          </View>

          {/* ==================== KEY STATISTICS BENTO GRID ==================== */}
          <View style={[styles.fintechCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <Text color={textColor} fontSize={14} fontFamily={Fonts.bold} letterSpacing={-0.2} marginBottom={12}>
              Key Statistics
            </Text>

            <XStack justifyContent="space-between" flexWrap="wrap" gap={10}>
              {/* Stat 1: Market Cap */}
              <View style={[styles.statBox, { backgroundColor: subcardBg, borderColor: subcardBorder }]}>
                <XStack gap={8} alignItems="center" marginBottom={4}>
                  <View style={[styles.statIconBadge, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.04)' }]}>
                    <PhosphorIcon name="ChartBar" size={14} color="#38BDF8" weight="bold" />
                  </View>
                  <Text color={textMuted} fontSize={10} fontFamily={Fonts.bold} letterSpacing={0.5}>
                    MARKET CAP
                  </Text>
                </XStack>
                <Text color={textColor} fontSize={15} fontFamily={Fonts.bold}>
                  {asset.marketCap}
                </Text>
              </View>

              {/* Stat 2: Volume */}
              <View style={[styles.statBox, { backgroundColor: subcardBg, borderColor: subcardBorder }]}>
                <XStack gap={8} alignItems="center" marginBottom={4}>
                  <View style={[styles.statIconBadge, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.04)' }]}>
                    <PhosphorIcon name="Waveform" size={14} color="#34D399" weight="bold" />
                  </View>
                  <Text color={textMuted} fontSize={10} fontFamily={Fonts.bold} letterSpacing={0.5}>
                    24H VOLUME
                  </Text>
                </XStack>
                <Text color={textColor} fontSize={15} fontFamily={Fonts.bold}>
                  {asset.volume}
                </Text>
              </View>

              {/* Stat 3: P/E Ratio */}
              <View style={[styles.statBox, { backgroundColor: subcardBg, borderColor: subcardBorder }]}>
                <XStack gap={8} alignItems="center" marginBottom={4}>
                  <View style={[styles.statIconBadge, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.04)' }]}>
                    <PhosphorIcon name="Tag" size={14} color="#FBBF24" weight="bold" />
                  </View>
                  <Text color={textMuted} fontSize={10} fontFamily={Fonts.bold} letterSpacing={0.5}>
                    P/E RATIO
                  </Text>
                </XStack>
                <XStack gap={6} alignItems="center" flexWrap="wrap">
                  <Text color={textColor} fontSize={15} fontFamily={Fonts.bold}>
                    {getLivePE(rawAsset.price, rawAsset.eps)}
                  </Text>
                  <View
                    paddingHorizontal={6}
                    paddingVertical={2}
                    borderRadius={4}
                    style={{
                      backgroundColor: `${getValuationLabel(getLivePE(rawAsset.price, rawAsset.eps)).color}20`,
                      borderColor: `${getValuationLabel(getLivePE(rawAsset.price, rawAsset.eps)).color}40`,
                      borderWidth: 1,
                    }}
                  >
                    <Text
                      style={{ color: getValuationLabel(getLivePE(rawAsset.price, rawAsset.eps)).color }}
                      fontSize={9.5}
                      fontFamily={Fonts.bold}
                    >
                      {getValuationLabel(getLivePE(rawAsset.price, rawAsset.eps)).label}
                    </Text>
                  </View>
                </XStack>
              </View>

              {/* Stat 4: Risk Class */}
              <View style={[styles.statBox, { backgroundColor: subcardBg, borderColor: subcardBorder }]}>
                <XStack gap={8} alignItems="center" marginBottom={4}>
                  <View style={[styles.statIconBadge, { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.04)' }]}>
                    <PhosphorIcon name="ShieldCheck" size={14} color={asset.color} weight="bold" />
                  </View>
                  <Text color={textMuted} fontSize={10} fontFamily={Fonts.bold} letterSpacing={0.5}>
                    RISK CLASS
                  </Text>
                </XStack>
                <Text style={{ color: asset.color }} fontSize={15} fontFamily={Fonts.bold}>
                  {asset.riskProfile}
                </Text>
              </View>
            </XStack>
          </View>

          {/* ==================== CORPORATE PROFILE CARD ==================== */}
          <View style={[styles.fintechCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <Text color={textColor} fontSize={14} fontFamily={Fonts.bold} letterSpacing={-0.2} marginBottom={8}>
              Corporate Profile
            </Text>
            <Text color={textColor} fontSize={13} lineHeight={20} fontFamily={Fonts.regular}>
              {asset.description}
            </Text>
          </View>
        </ScrollView>

        {/* ==================== TRADE ORDER MODAL ==================== */}
        <Modal
          visible={isTrading}
          transparent={true}
          statusBarTranslucent={true}
          animationType="slide"
          onRequestClose={() => setIsTrading(false)}
        >
          <View
            style={[
              styles.modalOverlay,
              Platform.OS === 'android' && keyboardHeight > 0
                ? { paddingBottom: keyboardHeight }
                : null,
            ]}
          >
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => {
                Keyboard.dismiss();
                setIsTrading(false);
              }}
            />
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={styles.modalKeyboardAvoid}
            >
              <View style={[styles.tradeModalCard, { backgroundColor: cardBg, borderColor: cardBorder, maxHeight: '90%' }]}>
                <ScrollView
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="on-drag"
                >
                <XStack justifyContent="space-between" alignItems="center" marginBottom={14}>
                  <YStack gap={2}>
                    <Text color={textColor} fontSize={17} fontFamily={Fonts.bold} letterSpacing={-0.3}>
                      {allocationType === 'buy' ? `Invest in ${asset.ticker}` : `Sell ${asset.ticker}`}
                    </Text>
                    <Text color={textMuted} fontSize={12} fontFamily={Fonts.medium}>
                      Current Market Price: {currencySymbol}{asset.price.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </Text>
                  </YStack>
                  <TouchableOpacity onPress={() => setIsTrading(false)}>
                    <PhosphorIcon name="XCircle" size={22} color={textMuted} weight="fill" />
                  </TouchableOpacity>
                </XStack>

                {/* Buy / Sell Switch */}
                <XStack
                  gap={6}
                  backgroundColor={isDark ? 'rgba(255, 255, 255, 0.05)' : '#F1F5F9'}
                  borderRadius={12}
                  padding={4}
                  marginBottom={12}
                  borderWidth={1}
                  borderColor={dividerColor}
                >
                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setAllocationType('buy');
                      setIsMaxOrder(false);
                      setUnitsAmount('');
                    }}
                    style={[
                      styles.orderSwitchBtn,
                      allocationType === 'buy' && { backgroundColor: theme.primary },
                    ]}
                  >
                    <Text
                      color={allocationType === 'buy' ? '#FFFFFF' : textMuted}
                      fontSize={12}
                      fontFamily={Fonts.bold}
                    >
                      Buy Order
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setAllocationType('sell');
                      setIsMaxOrder(false);
                      setUnitsAmount('');
                    }}
                    style={[
                      styles.orderSwitchBtn,
                      allocationType === 'sell' && { backgroundColor: '#EF4444' },
                    ]}
                  >
                    <Text
                      color={allocationType === 'sell' ? '#FFFFFF' : textMuted}
                      fontSize={12}
                      fontFamily={Fonts.bold}
                    >
                      Sell Order
                    </Text>
                  </TouchableOpacity>
                </XStack>

                {/* Mode Selector */}
                <XStack
                  gap={6}
                  backgroundColor={isDark ? 'rgba(11, 19, 43, 0.8)' : '#F1F5F9'}
                  borderRadius={10}
                  padding={3}
                  marginBottom={14}
                  borderWidth={1}
                  borderColor={dividerColor}
                >
                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setTradeMode('pesos');
                      setIsMaxOrder(false);
                      setUnitsAmount('');
                    }}
                    style={[
                      styles.modeSwitchBtn,
                      tradeMode === 'pesos' && { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.12)' : '#FFFFFF' },
                    ]}
                  >
                    <Text
                      color={tradeMode === 'pesos' ? textColor : textMuted}
                      fontSize={11}
                      fontFamily={Fonts.bold}
                    >
                      In Cash ({currencySymbol})
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setTradeMode('shares');
                      setIsMaxOrder(false);
                      setUnitsAmount('');
                    }}
                    style={[
                      styles.modeSwitchBtn,
                      tradeMode === 'shares' && { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.12)' : '#FFFFFF' },
                    ]}
                  >
                    <Text
                      color={tradeMode === 'shares' ? textColor : textMuted}
                      fontSize={11}
                      fontFamily={Fonts.bold}
                    >
                      In Shares
                    </Text>
                  </TouchableOpacity>
                </XStack>

                {/* Amount Input */}
                <YStack gap={6} marginBottom={12}>
                  <Text color={textMuted} fontSize={11} fontFamily={Fonts.bold} letterSpacing={0.5} textTransform="uppercase">
                    {tradeMode === 'pesos'
                      ? allocationType === 'buy' ? 'Amount to Invest' : 'Amount to Liquidate'
                      : allocationType === 'buy' ? 'Shares to Buy' : 'Shares to Sell'}
                  </Text>
                  <View
                    style={[
                      styles.tradeInputRow,
                      {
                        backgroundColor: isDark ? 'rgba(11, 19, 43, 0.8)' : '#F8FAFC',
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0',
                      },
                    ]}
                  >
                    <Text color={theme.primary} fontSize={18} fontFamily={Fonts.bold} marginRight={8}>
                      {tradeMode === 'pesos' ? currencySymbol : 'Qty'}
                    </Text>
                    <TextInput
                      value={displayedUnitsAmount}
                      onChangeText={(val) => {
                        setIsMaxOrder(false);
                        if (tradeMode === 'pesos') {
                          setUnitsAmount(formatNumberMask(val));
                        } else {
                          setUnitsAmount(val);
                        }
                      }}
                      placeholder="0.00"
                      placeholderTextColor={isDark ? 'rgba(255, 255, 255, 0.3)' : 'rgba(0, 0, 0, 0.25)'}
                      keyboardType="numeric"
                      style={[styles.tradeTextInput, { color: textColor }]}
                    />
                  </View>
                </YStack>

                {/* Preset Chips */}
                <XStack gap={8} justifyContent="space-between" marginBottom={14}>
                  {[0.25, 0.5, 0.75, 1.0].map((pct) => {
                    const isActiveMax = pct === 1.0 && isMaxOrder;
                    return (
                      <TouchableOpacity
                        key={pct}
                        onPress={() => handleQuickPercent(pct)}
                        style={[
                          styles.percentChip,
                          {
                            backgroundColor: isActiveMax
                              ? allocationType === 'sell'
                                ? 'rgba(239, 68, 68, 0.2)'
                                : theme.primaryTint
                              : isDark
                              ? 'rgba(255, 255, 255, 0.06)'
                              : '#F1F5F9',
                            borderColor: isActiveMax
                              ? allocationType === 'sell'
                                ? '#EF4444'
                                : theme.primary
                              : isDark
                              ? 'rgba(255, 255, 255, 0.08)'
                              : '#E2E8F0',
                          },
                        ]}
                      >
                        <Text
                          color={
                            isActiveMax
                              ? allocationType === 'sell'
                                ? '#EF4444'
                                : theme.primary
                              : textColor
                          }
                          fontSize={11}
                          fontFamily={Fonts.bold}
                        >
                          {pct === 1.0
                            ? allocationType === 'sell'
                              ? 'SELL ALL'
                              : 'MAX'
                            : `${pct * 100}%`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </XStack>

                {/* Order Summary */}
                <YStack
                  backgroundColor={isDark ? 'rgba(11, 19, 43, 0.8)' : '#F8FAFC'}
                  padding={12}
                  borderRadius={12}
                  gap={8}
                  marginBottom={16}
                  borderWidth={1}
                  borderColor={isDark ? 'rgba(255, 255, 255, 0.06)' : '#E2E8F0'}
                >
                  <XStack justifyContent="space-between">
                    <Text color={textMuted} fontSize={11.5} fontFamily={Fonts.medium}>
                      {allocationType === 'buy' ? 'Estimated Shares' : 'Net Proceeds'}
                    </Text>
                    <Text color={textColor} fontSize={12.5} fontFamily={Fonts.bold}>
                      {allocationType === 'buy'
                        ? `${typedUnits.toFixed(4)} units`
                        : `${currencySymbol}${estimatedCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    </Text>
                  </XStack>
                  <XStack justifyContent="space-between">
                    <Text color={textMuted} fontSize={11.5} fontFamily={Fonts.medium}>
                      {allocationType === 'buy' ? 'Available Buying Power' : 'Units in Portfolio'}
                    </Text>
                    <Text color={textColor} fontSize={12.5} fontFamily={Fonts.bold}>
                      {allocationType === 'buy'
                        ? `${currencySymbol}${store.virtualBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}`
                        : `${ownedUnits.toFixed(4)} units`}
                    </Text>
                  </XStack>
                </YStack>

                <TouchableOpacity
                  onPress={handleExecuteAllocation}
                  disabled={typedUnits <= 0}
                  activeOpacity={0.8}
                  style={[
                    styles.confirmTradeBtn,
                    {
                      backgroundColor:
                        typedUnits <= 0
                          ? isDark
                            ? 'rgba(255, 255, 255, 0.08)'
                            : '#E2E8F0'
                          : allocationType === 'buy'
                          ? theme.primary
                          : '#EF4444',
                    },
                  ]}
                >
                  <Text
                    color={
                      typedUnits <= 0
                        ? isDark
                          ? 'rgba(255, 255, 255, 0.35)'
                          : '#64748B'
                        : '#FFFFFF'
                    }
                    fontSize={14}
                    fontFamily={Fonts.bold}
                  >
                    {allocationType === 'buy'
                      ? isMaxOrder
                        ? 'Confirm Buy All'
                        : 'Confirm Purchase'
                      : isMaxOrder
                      ? 'Confirm Sell All'
                      : 'Confirm Sale'}
                  </Text>
                </TouchableOpacity>
                </ScrollView>
              </View>
            </KeyboardAvoidingView>
          </View>
        </Modal>

        {/* ==================== FINANCIAL GLOSSARY MODAL ==================== */}
        <Modal
          visible={showJargonModal}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setShowJargonModal(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={[styles.jargonModalCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
              <XStack justifyContent="space-between" alignItems="center" marginBottom={14}>
                <XStack gap={8} alignItems="center">
                  <PhosphorIcon name="Lightbulb" size={18} color="#60A5FA" weight="fill" />
                  <Text color={textColor} fontSize={16} fontFamily={Fonts.bold}>
                    Financial Insights Glossary
                  </Text>
                </XStack>
                <TouchableOpacity onPress={() => setShowJargonModal(false)}>
                  <PhosphorIcon name="XCircle" size={20} color={textMuted} weight="fill" />
                </TouchableOpacity>
              </XStack>

              <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
                <YStack gap={12}>
                  <YStack gap={3}>
                    <Text color="#38BDF8" fontSize={12} fontFamily={Fonts.bold}>
                      Fractional Shares
                    </Text>
                    <Text color={textMuted} fontSize={11.5} lineHeight={16.5} fontFamily={Fonts.regular}>
                      Allows you to purchase an exact slice of a share for as little as {currencySymbol}10. You do not need to afford a full share to participate in price growth.
                    </Text>
                  </YStack>

                  <View height={1} backgroundColor={dividerColor} />

                  <YStack gap={3}>
                    <Text color={theme.primary} fontSize={12} fontFamily={Fonts.bold}>
                      Dividend Yield
                    </Text>
                    <Text color={textMuted} fontSize={11.5} lineHeight={16.5} fontFamily={Fonts.regular}>
                      Periodic cash payments distributed to shareholders directly from corporate profits, providing passive income simply by holding ownership.
                    </Text>
                  </YStack>

                  <View height={1} backgroundColor={dividerColor} />

                  <YStack gap={3}>
                    <Text color="#F59E0B" fontSize={12} fontFamily={Fonts.bold}>
                      P/E Ratio (Price-to-Earnings)
                    </Text>
                    <Text color={textMuted} fontSize={11.5} lineHeight={16.5} fontFamily={Fonts.regular}>
                      Compares the share price against annual earnings per share. A lower ratio often suggests undervalued assets, while higher ratios reflect strong anticipated future growth.
                    </Text>
                  </YStack>

                  <View height={1} backgroundColor={dividerColor} />

                  <YStack gap={3}>
                    <Text color="#8B5CF6" fontSize={12} fontFamily={Fonts.bold}>
                      Market Capitalization
                    </Text>
                    <Text color={textMuted} fontSize={11.5} lineHeight={16.5} fontFamily={Fonts.regular}>
                      The total market valuation of all circulating corporate shares combined, indicating company size and overall stability.
                    </Text>
                  </YStack>
                </YStack>
              </ScrollView>

              <TouchableOpacity
                onPress={() => setShowJargonModal(false)}
                style={styles.closeJargonBtn}
              >
                <Text color="#FFFFFF" fontSize={13} fontFamily={Fonts.bold}>
                  Understood
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    flex: 1,
    backgroundColor: '#0B132B',
  },
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 40,
  },
  fintechCard: {
    backgroundColor: '#111C35',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 10,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  timeframeToggle: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  actionBtnPrimary: {
    flex: 1,
    backgroundColor: '#10B981',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnSecondary: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statBox: {
    width: '48%',
    backgroundColor: 'rgba(11, 19, 43, 0.65)',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  statIconBadge: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  modalKeyboardAvoid: {
    width: '100%',
    alignItems: 'center',
  },
  tradeModalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#111C35',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  orderSwitchBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  modeSwitchBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
  },
  tradeInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(11, 19, 43, 0.8)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  tradeTextInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 18,
    fontFamily: Fonts.bold,
    padding: 0,
  },
  percentChip: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  confirmTradeBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  jargonModalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#111C35',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  closeJargonBtn: {
    backgroundColor: '#10B981',
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
    marginTop: 14,
  },
});
