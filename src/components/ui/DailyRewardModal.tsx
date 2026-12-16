import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Modal, StyleSheet, TouchableOpacity, Platform, View, Animated, Easing } from 'react-native';
import { YStack, XStack, Text as TamaguiText } from 'tamagui';
const Text = (props: any) => <TamaguiText {...props} />;
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import Svg, { Path, Circle, Rect, G, Defs, LinearGradient, Stop } from 'react-native-svg';
import { safeHaptic } from '@/utils/haptics';
import { useTheme } from '@/hooks/use-theme';
import { useGamificationStore, getLocalDateString, getDaysDifference } from '@/store/gamificationStore';
import { getTrustedTime, syncServerTime } from '@/utils/timeService';
import { useCurrency } from '@/utils/currency';
import { useExchangeRateStore } from '@/store/exchangeRateStore';
import { Fonts } from '@/constants/theme';

interface DailyRewardModalProps {
  visible: boolean;
  onClose: () => void;
}

// 7-Day Life-Cycle Custom Reward Config
interface DayRewardInfo {
  day: number;
  xp: number;
  cash: number;
  title: string;
  tag: string;
}

const REWARD_SCHEDULE: DayRewardInfo[] = [
  { day: 1, xp: 10, cash: 0, title: 'Starter XP', tag: 'DAY 1' },
  { day: 2, xp: 20, cash: 0, title: 'Double XP', tag: 'DAY 2' },
  { day: 3, xp: 30, cash: 500, title: 'Sim Cash', tag: 'DAY 3' },
  { day: 4, xp: 40, cash: 0, title: 'Gem Boost', tag: 'DAY 4' },
  { day: 5, xp: 50, cash: 0, title: 'Streak Flame', tag: 'DAY 5' },
  { day: 6, xp: 60, cash: 0, title: 'Crown XP', tag: 'DAY 6' },
  { day: 7, xp: 70, cash: 2000, title: 'Bonus', tag: 'DAY 7' },
];

// ==================== DEDICATED CHECKED-IN SHINING CELEBRATION MODAL ====================
function CheckedInCelebrationModal({
  visible,
  xp,
  cash,
  day,
  currencySymbol = '₱',
  onDismiss,
}: {
  visible: boolean;
  xp: number;
  cash: number;
  day: number;
  currencySymbol?: string;
  onDismiss: () => void;
}) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const styles = useMemo(() => getStyles(theme), [theme]);
  const rotateSunburst = useRef(new Animated.Value(0)).current;
  const checkScale = useRef(new Animated.Value(0)).current;
  const contentFade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;

    rotateSunburst.setValue(0);
    checkScale.setValue(0);
    contentFade.setValue(0);

    // 1. Continuous spinning shining rays in background
    const sunburstLoop = Animated.loop(
      Animated.timing(rotateSunburst, {
        toValue: 1,
        duration: 10000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    sunburstLoop.start();

    // 2. Punchy spring scale-in for the center Checkmark badge
    const checkSeq = Animated.sequence([
      Animated.timing(checkScale, {
        toValue: 1.25,
        duration: 320,
        easing: Easing.out(Easing.back(2.2)),
        useNativeDriver: true,
      }),
      Animated.timing(checkScale, {
        toValue: 1,
        duration: 180,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
      }),
    ]);
    checkSeq.start();

    // 3. Fade in text and rewards
    const fadeSeq = Animated.timing(contentFade, {
      toValue: 1,
      duration: 400,
      delay: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    fadeSeq.start();

    return () => {
      sunburstLoop.stop();
      checkSeq.stop();
      fadeSeq.stop();
    };
  }, [visible, rotateSunburst, checkScale, contentFade]);

  const spinInterpolation = rotateSunburst.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={styles.celebrationCardWrapper}>
          <View style={styles.celebrationCard}>
            {/* Top Glowing Header Accent */}
            <Svg width="100%" height={90} viewBox="0 0 320 90" fill="none" style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id="celebGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor="#10B981" stopOpacity={0.3} />
                  <Stop offset="50%" stopColor="#3B82F6" stopOpacity={0.15} />
                  <Stop offset="100%" stopColor="#0F172A" stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect width="320" height="90" fill="url(#celebGrad)" />
            </Svg>

            {/* Close Button */}
            <TouchableOpacity
              onPress={onDismiss}
              style={styles.closeBtn}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <PhosphorIcon name="X" size={14} color={theme.textSecondary} />
            </TouchableOpacity>

            <YStack padding={22} gap={14} alignItems="center" width="100%">
              {/* 1. Centered Sunburst + Centered Checkmark Hero Box */}
              <View style={styles.sunburstHeroBox}>
                {/* Background Rotating Shining Sunburst Rays */}
                <View style={styles.sunburstContainer} pointerEvents="none">
                  <Animated.View style={{ transform: [{ rotate: spinInterpolation }] }}>
                    <Svg width={140} height={140} viewBox="0 0 140 140" fill="none">
                      <Defs>
                        <LinearGradient id="beamGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                          <Stop offset="0%" stopColor="#FBBF24" stopOpacity={0.7} />
                          <Stop offset="60%" stopColor="#10B981" stopOpacity={0.25} />
                          <Stop offset="100%" stopColor="#10B981" stopOpacity={0} />
                        </LinearGradient>
                      </Defs>

                      {/* 12 Radiant Shining Beams */}
                      {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((angle) => (
                        <G key={angle} transform={`rotate(${angle} 70 70)`}>
                          <Path d="M70 70 L64 6 L76 6 Z" fill="url(#beamGrad)" />
                        </G>
                      ))}

                      {/* Soft Central Radial Glow */}
                      <Circle cx={70} cy={70} r={38} fill="#10B981" opacity={0.2} />
                    </Svg>
                  </Animated.View>
                </View>

                {/* Center Animated Checkmark Badge (Dead Center) */}
                <Animated.View style={[styles.checkCircleBadge, { transform: [{ scale: checkScale }] }]}>
                  <Svg width={56} height={56} viewBox="0 0 56 56" fill="none">
                    {/* Glowing Outer Ring */}
                    <Circle cx={28} cy={28} r={26} fill="#10B981" stroke="#34D399" strokeWidth={2.5} />
                    <Circle cx={28} cy={28} r={22} fill="#059669" />
                    {/* Crisp White Checkmark ✓ */}
                    <Path
                      d="M18 29L25 36L39 21"
                      stroke="#FFFFFF"
                      strokeWidth={4.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                </Animated.View>
              </View>

              {/* 2. Text & Earned Badges (Positioned Cleanly Below Shiny Graphic) */}
              <Animated.View style={[styles.contentFadeBox, { opacity: contentFade }]}>
                <YStack alignItems="center" gap={4}>
                  <Text color={theme.text} fontSize={20} fontFamily={Fonts.bold} letterSpacing={-0.3}>
                    You're Checked In! ✨
                  </Text>

                  <Text color={theme.textSecondary} fontSize={12} fontFamily={Fonts.medium} textAlign="center">
                    Day {day} reward successfully added to your wallet
                  </Text>
                </YStack>

                {/* Earned Reward Badges */}
                <XStack alignItems="center" gap={8} marginTop={12}>
                  <View style={styles.earnedPillXp}>
                    <Text color={isDark ? '#FBBF24' : '#D97706'} fontSize={13} fontFamily={Fonts.bold}>
                      +{xp} XP
                    </Text>
                  </View>
                  {cash > 0 && (
                    <View style={styles.earnedPillCash}>
                      <Text color={isDark ? '#34D399' : '#059669'} fontSize={13} fontFamily={Fonts.bold}>
                        +{currencySymbol}{cash} Sim Cash
                      </Text>
                    </View>
                  )}
                </XStack>

                {/* Awesome Button */}
                <TouchableOpacity
                  onPress={onDismiss}
                  style={styles.awesomeBtn}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Awesome, dismiss celebration"
                >
                  <Text color="#FFFFFF" fontSize={14} fontFamily={Fonts.bold}>
                    Awesome! ✨
                  </Text>
                </TouchableOpacity>
              </Animated.View>
            </YStack>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function DailyRewardModal({ visible, onClose }: DailyRewardModalProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const styles = useMemo(() => getStyles(theme), [theme]);
  const cashColor = isDark ? '#34D399' : '#059669';
  const blueColor = isDark ? '#60A5FA' : '#2563EB';
  const greenText = isDark ? '#34D399' : '#059669';
  const lastClaimedRewardDate = useGamificationStore((s) => s.lastClaimedRewardDate);
  const lastClaimedDay = useGamificationStore((s) => s.lastClaimedDay);
  const streakDays = useGamificationStore((s) => s.streakDays);
  const claimDailyReward = useGamificationStore((s) => s.claimDailyReward);
  const debugSimulateNextDay = useGamificationStore((s) => s.debugSimulateNextDay);
  const { symbol: currencySymbol, currency: currencyCode } = useCurrency();
  const scaleCashReward = (phpAmount: number) => {
    if (!phpAmount || phpAmount <= 0) return 0;
    if (currencyCode === 'PHP') return phpAmount;
    return Math.max(1, Math.round(useExchangeRateStore.getState().convert(phpAmount, 'PHP', currencyCode)));
  };
  const [claimedReward, setClaimedReward] = useState<{ xp: number; cash: number; day: number } | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);

  // Sync server time in background when modal is opened
  useEffect(() => {
    if (visible) {
      syncServerTime().catch(() => {});
    }
  }, [visible]);

  const timeInfo = getTrustedTime();
  const today = timeInfo.todayISO;
  const isClockTampered = timeInfo.isTampered;
  const isAlreadyClaimedToday = lastClaimedRewardDate?.slice(0, 10) === today;

  // Calculate calendar days difference safely using Date.UTC
  const daysSinceLastClaim = lastClaimedRewardDate
    ? getDaysDifference(lastClaimedRewardDate, today)
    : -1;

  // Determine current day in the 7-day reward cycle (1 to 7)
  let currentDayInCycle: number;
  if (isAlreadyClaimedToday) {
    // Already claimed today: show today's claimed day
    currentDayInCycle = lastClaimedDay || (((streakDays - 1) % 7) + 1) || 1;
  } else if (daysSinceLastClaim === 1) {
    // Claimed yesterday: advance consecutively to the next day in the 1..7 cycle
    const prevDay = lastClaimedDay || 1;
    currentDayInCycle = (prevDay % 7) + 1;
  } else {
    // First time, or missed days: start at Day 1
    currentDayInCycle = 1;
  }

  const nextDayInCycle = (currentDayInCycle % 7) + 1;

  const handleClaim = () => {
    if (isAlreadyClaimedToday || isClockTampered) return;
    safeHaptic('success');

    const res = claimDailyReward();
    if (!res.success) return;

    const claimedDay = res.day ?? currentDayInCycle;
    setClaimedReward({ xp: res.xp, cash: res.cash, day: claimedDay });
    // 1. Automatically close the 7-day grid modal
    onClose();
    // 2. Open the dedicated "You're Checked In" shining celebration modal
    setShowCelebration(true);
  };

  const handleDismissCelebration = () => {
    safeHaptic('light');
    setShowCelebration(false);
    setClaimedReward(null);
  };

  // Polished vector icon renderer: XP Star for XP-only days, Realistic Cash Bundle for Cash days
  const renderRewardIcon = (item: DayRewardInfo, isClaimed: boolean, isReadyToClaim: boolean) => {
    if (isClaimed) {
      return (
        <View style={styles.iconCircleClaimed}>
          <PhosphorIcon
            name="CheckCircle"
            size={24}
            color="#10B981"
            weight="fill"
          />
        </View>
      );
    }

    // 1. CASH REWARDS (Days 3 & 7) -> Realistic Stacked Cash Bundle with Currency Strap
    if (item.cash > 0) {
      if (item.day === 7) {
        return (
          <Svg width={34} height={34} viewBox="0 0 28 28" fill="none">
            {/* Bottom Bill */}
            <Rect x="2" y="11" width="22" height="12" rx="2" fill="#047857" stroke="#065F46" strokeWidth={0.8} />
            {/* Middle Bill */}
            <Rect x="4" y="8" width="22" height="12" rx="2" fill="#059669" stroke="#047857" strokeWidth={0.8} />
            {/* Top Main Bill */}
            <Rect x="3" y="5" width="22" height="12" rx="2" fill="#10B981" stroke="#059669" strokeWidth={1} />
            {/* Inner Border */}
            <Rect x="4.5" y="6.5" width="19" height="9" rx="1.5" stroke="#34D399" strokeWidth={0.6} />
            {/* Currency Strap Wrapped Around Center */}
            <Rect x="11" y="5" width="6" height="12" fill="#FEF08A" stroke="#CA8A04" strokeWidth={0.8} />
            <Circle cx="14" cy="11" r="1.5" fill="#B45309" />
          </Svg>
        );
      }

      // Day 3 Single Cash Stack
      return (
        <Svg width={30} height={30} viewBox="0 0 26 26" fill="none">
          {/* Shadow Back Bill */}
          <Rect x="2" y="9" width="21" height="11" rx="2" fill="#047857" />
          {/* Top Green Banknote */}
          <Rect x="3" y="6" width="21" height="11" rx="2" fill="#10B981" stroke="#059669" strokeWidth={1} />
          <Rect x="4.5" y="7.5" width="18" height="8" rx="1.5" stroke="#34D399" strokeWidth={0.6} />
          {/* Gold Paper Wrap Band */}
          <Rect x="11" y="6" width="5" height="11" fill="#FEF08A" stroke="#D97706" strokeWidth={0.6} />
        </Svg>
      );
    }

    // 2. EXP ONLY REWARDS (Days 1, 2, 4, 5, 6) -> Golden XP Star Icon
    return (
      <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z"
          fill={isReadyToClaim ? '#FBBF24' : '#64748B'}
          stroke={isReadyToClaim ? '#D97706' : '#475569'}
          strokeWidth={1.2}
        />
      </Svg>
    );
  };

  return (
    <>
      {/* 1. SEVEN-DAY DAILY REWARD GRID MODAL */}
      <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.backdrop}>
          <View style={styles.modalCardWrapper}>
            <View style={styles.modalCard}>
              {/* Top Glowing Header Accent */}
              <Svg width="100%" height={90} viewBox="0 0 340 90" fill="none" style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="rewardHdrGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                    <Stop offset="0%" stopColor="#10B981" stopOpacity={isDark ? 0.22 : 0.08} />
                    <Stop offset="60%" stopColor="#10B981" stopOpacity={isDark ? 0.06 : 0.02} />
                    <Stop offset="100%" stopColor={isDark ? '#0F172A' : '#FFFFFF'} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Rect width="340" height="90" fill="url(#rewardHdrGrad)" />
              </Svg>

              {/* Close Button Top Right */}
              <TouchableOpacity
                onPress={() => {
                  safeHaptic('light');
                  onClose();
                }}
                style={styles.closeBtn}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Close daily reward modal"
              >
                <PhosphorIcon name="X" size={14} color={theme.textSecondary} />
              </TouchableOpacity>

              <YStack padding={20} gap={16} alignItems="center">
                {/* Clean Header Title */}
                <YStack alignItems="center" gap={3} marginTop={4}>
                  <Text color={theme.text} fontSize={20} fontFamily={Fonts.bold} letterSpacing={-0.3}>
                    Daily Check-In
                  </Text>
                  <Text color={theme.textSecondary} fontSize={12} fontFamily={Fonts.medium} textAlign="center">
                    Claim consecutive daily rewards to boost XP & Simulator Cash!
                  </Text>
                </YStack>

                {/* 7-Day Reward Grid */}
                <XStack flexWrap="wrap" justifyContent="space-between" width="100%" gap={8}>
                  {REWARD_SCHEDULE.map((item) => {
                    // Next consecutive day (e.g., Day 1 after Day 7 is claimed) unlocks tomorrow
                    const isNextUp = isAlreadyClaimedToday && item.day === nextDayInCycle;
                    const isReadyToClaim = item.day === currentDayInCycle && !isAlreadyClaimedToday;
                    // Claimed check:
                    // If isNextUp is true (e.g. Day 1 when Day 7 has been claimed today), it is NOT claimed!
                    // Otherwise, if Day 7 is claimed today, all other days (2-7) are marked completed.
                    const isClaimed =
                      !isNextUp &&
                      ((item.day === currentDayInCycle && isAlreadyClaimedToday) ||
                        (currentDayInCycle === 7 && isAlreadyClaimedToday
                          ? item.day > 1
                          : item.day < currentDayInCycle));
                    const isFuture = !isClaimed && !isReadyToClaim && !isNextUp;
                    const isDay7 = item.day === 7;

                    // Day 7: Sleek Clean Bonus Banner
                    if (isDay7) {
                      return (
                        <View
                          key={item.day}
                          style={[
                            styles.day7Card,
                            isReadyToClaim && styles.day7CardCurrent,
                            isClaimed && styles.dayCardPast,
                            isNextUp && styles.dayCardNextUp,
                            isFuture && styles.dayCardFuture,
                          ]}
                        >
                          <XStack alignItems="center" gap={10} flex={1}>
                            <View style={styles.day7IconBox}>
                              {renderRewardIcon(item, isClaimed, isReadyToClaim)}
                            </View>
                            <YStack gap={2}>
                              <View style={styles.day7Badge}>
                                <Text color={isDark ? '#FBBF24' : '#B45309'} fontSize={8.5} fontFamily={Fonts.bold} letterSpacing={0.5}>
                                  DAY 7 • BONUS REWARD
                                </Text>
                              </View>
                              <Text color={theme.text} fontSize={12.5} fontFamily={Fonts.bold}>
                                +70 XP & <Text color={cashColor}>+{currencySymbol}{scaleCashReward(2000).toLocaleString()} Cash</Text>
                              </Text>
                            </YStack>
                          </XStack>
                          {isClaimed && (
                            <View style={styles.claimedBadgeMini}>
                              <Text color={greenText} fontSize={10} fontFamily={Fonts.bold}>
                                Claimed ✓
                              </Text>
                            </View>
                          )}
                          {isNextUp && (
                            <View style={styles.nextUpBadgeMini}>
                              <Text color={blueColor} fontSize={9.5} fontFamily={Fonts.bold}>
                                Tomorrow
                              </Text>
                            </View>
                          )}
                        </View>
                      );
                    }

                    // Days 1 to 6 Standard 3-Column Cards
                    return (
                      <View
                        key={item.day}
                        style={[
                          styles.dayCard,
                          isReadyToClaim && styles.dayCardCurrent,
                          isClaimed && styles.dayCardPast,
                          isNextUp && styles.dayCardNextUp,
                          isFuture && styles.dayCardFuture,
                        ]}
                      >
                        {/* Day Pill Tag */}
                        <View
                          style={[
                            styles.dayTagPill,
                            isReadyToClaim && styles.dayTagPillCurrent,
                            isClaimed && styles.dayTagPillPast,
                            isNextUp && styles.dayTagPillNext,
                          ]}
                        >
                          <Text
                            color={isReadyToClaim ? '#FFFFFF' : isClaimed ? greenText : isNextUp ? blueColor : theme.textSecondary}
                            fontSize={8.5}
                            fontFamily={Fonts.bold}
                          >
                            {isClaimed ? `${item.tag} ✓` : isNextUp ? 'TOMORROW' : item.tag}
                          </Text>
                        </View>

                        {/* Custom Polished Vector Icon */}
                        <View style={styles.iconContainer}>
                          {renderRewardIcon(item, isClaimed, isReadyToClaim)}
                        </View>

                        {/* Reward Details Text */}
                        <YStack alignItems="center" gap={1}>
                          <Text
                            color={isReadyToClaim ? theme.text : isClaimed ? greenText : isNextUp ? blueColor : theme.textSecondary}
                            fontSize={11}
                            fontFamily={Fonts.bold}
                          >
                            +{item.xp} XP
                          </Text>
                          {item.cash > 0 && (
                            <Text color={cashColor} fontSize={9.5} fontFamily={Fonts.bold}>
                              +{currencySymbol}{scaleCashReward(item.cash).toLocaleString()}
                            </Text>
                          )}
                        </YStack>
                      </View>
                    );
                  })}
                </XStack>

                {/* Anti-Tamper Clock Warning Banner */}
                {isClockTampered && (
                  <View style={styles.tamperBanner}>
                    <PhosphorIcon name="Warning" size={16} color="#EF4444" weight="fill" />
                    <Text color="#EF4444" fontSize={11.5} fontFamily={Fonts.medium} style={{ flex: 1 }}>
                      {timeInfo.tamperReason === 'clock_set_backwards'
                        ? 'Device clock set backwards. Please restore device date & time to claim rewards.'
                        : 'Device clock out of sync. Please enable automatic network time to claim rewards.'}
                    </Text>
                  </View>
                )}

                {/* Claim Button */}
                <TouchableOpacity
                  onPress={handleClaim}
                  disabled={isAlreadyClaimedToday || isClockTampered}
                  style={[
                    styles.claimButton,
                    (isAlreadyClaimedToday || isClockTampered) && styles.claimButtonChecked,
                  ]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={
                    isClockTampered
                      ? 'Clock desynchronized. Claim disabled.'
                      : isAlreadyClaimedToday
                      ? `Day ${currentDayInCycle} claimed. Day ${nextDayInCycle} unlocks tomorrow.`
                      : `Claim Day ${currentDayInCycle} Reward`
                  }
                  accessibilityState={{ disabled: isAlreadyClaimedToday || isClockTampered }}
                >
                  {isClockTampered ? (
                    <XStack alignItems="center" gap={6}>
                      <PhosphorIcon name="Lock" size={16} color={theme.textSecondary} />
                      <Text color={theme.textSecondary} fontSize={14.5} fontFamily={Fonts.bold}>
                        Clock Desynchronized
                      </Text>
                    </XStack>
                  ) : isAlreadyClaimedToday ? (
                    <YStack alignItems="center" gap={2}>
                      <XStack alignItems="center" gap={6}>
                        <PhosphorIcon name="CheckCircle" size={16} color={greenText} weight="fill" />
                        <Text color={greenText} fontSize={14.5} fontFamily={Fonts.bold}>
                          Day {currentDayInCycle} Claimed ✓
                        </Text>
                      </XStack>
                      <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={11.5} fontFamily={Fonts.medium}>
                        Day {nextDayInCycle} unlocks tomorrow
                      </Text>
                    </YStack>
                  ) : (
                    <Text color="#FFFFFF" fontSize={14.5} fontFamily={Fonts.bold}>
                      Claim Day {currentDayInCycle} Reward ✨
                    </Text>
                  )}
                </TouchableOpacity>

                {/* Developer Fast-Forward Streak Testing Shortcut */}
                {__DEV__ && (
                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      debugSimulateNextDay();
                    }}
                    style={styles.devTestBtn}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Simulate Next Day for Testing"
                  >
                    <Text color="#94A3B8" fontSize={11} fontFamily={Fonts.medium}>
                      ⚡ Dev Test: Advance 1 Day (Test Streak)
                    </Text>
                  </TouchableOpacity>
                )}
              </YStack>
            </View>
          </View>
        </View>
      </Modal>

      {/* 2. DEDICATED "YOU'RE CHECKED IN" SHINING CELEBRATION MODAL */}
      {claimedReward && (
        <CheckedInCelebrationModal
          visible={showCelebration}
          xp={claimedReward.xp}
          cash={claimedReward.cash}
          day={claimedReward.day}
          currencySymbol={currencySymbol}
          onDismiss={handleDismissCelebration}
        />
      )}
    </>
  );
}

const getStyles = (theme: any) => {
  const isDark = theme.mode === 'dark';
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(15, 23, 42, 0.78)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 18,
    },
    modalCardWrapper: {
      width: '100%',
      maxWidth: 350,
      zIndex: 100,
    },
    modalCard: {
      backgroundColor: theme.surface,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)',
      overflow: 'hidden',
      position: 'relative',
      ...Platform.select({
        ios: {
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 16 },
          shadowOpacity: 0.35,
          shadowRadius: 24,
        },
        android: {
          elevation: 16,
        },
      }),
    },
  celebrationCardWrapper: {
    width: '100%',
    maxWidth: 320,
  },
  celebrationCard: {
    backgroundColor: theme.surface,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    overflow: 'hidden',
    position: 'relative',
    ...Platform.select({
      ios: {
        shadowColor: '#10B981',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.35,
        shadowRadius: 24,
      },
      android: {
        elevation: 16,
      },
    }),
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  dayCard: {
    width: '31%',
    backgroundColor: theme.background,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: theme.border,
  },
  day7Card: {
    width: '100%',
    backgroundColor: theme.background,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
  },
  day7CardCurrent: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderColor: '#FBBF24',
    borderWidth: 2,
  },
  day7IconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  day7Badge: {
    backgroundColor: theme.mode === 'dark' ? 'rgba(245, 158, 11, 0.2)' : 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  claimedBadgeMini: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  dayCardCurrent: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: '#10B981',
    borderWidth: 2,
  },
  dayCardPast: {
    backgroundColor: theme.backgroundSelected,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    borderWidth: 1.2,
    opacity: 0.9,
  },
  dayCardNextUp: {
    borderColor: 'rgba(59, 130, 246, 0.45)',
    borderWidth: 1.2,
    backgroundColor: 'rgba(59, 130, 246, 0.08)',
  },
  dayCardFuture: {
    opacity: 0.6,
  },
  dayTagPill: {
    backgroundColor: theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  dayTagPillCurrent: {
    backgroundColor: '#10B981',
  },
  dayTagPillPast: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
  },
  dayTagPillNext: {
    backgroundColor: 'rgba(59, 130, 246, 0.25)',
  },
  nextUpBadgeMini: {
    backgroundColor: 'rgba(59, 130, 246, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  devTestBtn: {
    marginTop: 8,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
    borderWidth: 1,
    borderColor: theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)',
    alignItems: 'center',
    width: '100%',
  },
  iconContainer: {
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleClaimed: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  tamperBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(239, 68, 68, 0.08)',
    borderWidth: 1,
    borderColor: theme.mode === 'dark' ? 'rgba(239, 68, 68, 0.35)' : 'rgba(239, 68, 68, 0.25)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    width: '100%',
  },
  claimButton: {
    backgroundColor: '#10B981',
    width: '100%',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  claimButtonChecked: {
    backgroundColor: theme.mode === 'dark' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1.5,
    borderColor: theme.mode === 'dark' ? 'rgba(16, 185, 129, 0.35)' : 'rgba(16, 185, 129, 0.25)',
    paddingVertical: 10,
  },
  sunburstHeroBox: {
    width: 140,
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginVertical: 4,
  },
  sunburstContainer: {
    position: 'absolute',
    width: 140,
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  checkCircleBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
    ...Platform.select({
      ios: {
        shadowColor: '#10B981',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.5,
        shadowRadius: 14,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  contentFadeBox: {
    alignItems: 'center',
    width: '100%',
    zIndex: 10,
  },
  earnedPillXp: {
    backgroundColor: 'rgba(251, 191, 36, 0.18)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.35)',
  },
  earnedPillCash: {
    backgroundColor: 'rgba(52, 211, 153, 0.18)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
  },
  awesomeBtn: {
    backgroundColor: '#10B981',
    paddingHorizontal: 28,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 16,
    width: '100%',
    alignItems: 'center',
  },
  });
};

export default DailyRewardModal;
