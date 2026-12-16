import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Modal, StyleSheet, TouchableOpacity, Platform, View, Animated, Easing } from 'react-native';
import { YStack, XStack, Text as TamaguiText } from 'tamagui';
const Text = (props: any) => <TamaguiText {...props} />;
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import Svg, { Path, Circle, Rect, G, Defs, LinearGradient, Stop } from 'react-native-svg';
import { safeHaptic } from '@/utils/haptics';
import { useTheme } from '@/hooks/use-theme';
import {
  useGamificationStore,
  DAILY_LOGIN_REWARDS,
  DAILY_LOGIN_CYCLE_LENGTH,
  DailyRewardTier,
  getDailyLoginStatus,
} from '@/store/gamificationStore';
import { getTrustedTime, syncServerTime } from '@/utils/timeService';
import { Fonts } from '@/constants/theme';

interface DailyRewardModalProps {
  visible: boolean;
  onClose: () => void;
}

// ==================== DEDICATED CHECKED-IN SHINING CELEBRATION MODAL ====================
function CheckedInCelebrationModal({
  visible,
  xp,
  day,
  onDismiss,
}: {
  visible: boolean;
  xp: number;
  day: number;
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
                    Day {day} XP reward added to your profile
                  </Text>
                </YStack>

                {/* Earned Reward Badge */}
                <XStack alignItems="center" gap={8} marginTop={12}>
                  <View style={styles.earnedPillXp}>
                    <Text color={isDark ? '#FBBF24' : '#D97706'} fontSize={13} fontFamily={Fonts.bold}>
                      +{xp} XP
                    </Text>
                  </View>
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
  const amberColor = isDark ? '#FBBF24' : '#D97706';
  const blueColor = isDark ? '#60A5FA' : '#2563EB';
  const greenText = isDark ? '#34D399' : '#059669';
  const skippedText = isDark ? '#F59E0B' : '#B45309';

  const lastClaimedRewardDate = useGamificationStore((s) => s.lastClaimedRewardDate);
  const lastClaimedDay = useGamificationStore((s) => s.lastClaimedDay);
  const dailyLoginCycleStartDate = useGamificationStore((s) => s.dailyLoginCycleStartDate);
  const dailyLoginClaimedDays = useGamificationStore((s) => s.dailyLoginClaimedDays);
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
      syncServerTime().catch((err) => {
        console.warn('[DailyRewardModal] Server time sync warning:', err);
      });
    }
  }, [visible]);

  const timeInfo = getTrustedTime();
  const today = timeInfo.todayISO;
  const isClockTampered = timeInfo.isTampered;

  const loginStatus = useMemo(
    () =>
      getDailyLoginStatus(
        {
          dailyLoginCycleStartDate,
          dailyLoginClaimedDays,
          lastClaimedRewardDate,
          lastClaimedDay,
        },
        today
      ),
    [dailyLoginCycleStartDate, dailyLoginClaimedDays, lastClaimedRewardDate, lastClaimedDay, today]
  );

  const isAlreadyClaimedToday = loginStatus.isClaimedToday;
  const currentDayInCycle = loginStatus.currentDayInCycle;
  const nextDayInCycle = loginStatus.nextDayInCycle;
  const claimedSet = useMemo(() => new Set(loginStatus.claimedDays), [loginStatus.claimedDays]);
  const skippedSet = useMemo(() => new Set(loginStatus.skippedDays), [loginStatus.skippedDays]);

  const handleClaim = () => {
    if (isAlreadyClaimedToday || isClockTampered) return;
    safeHaptic('success');

    const res = claimDailyReward();
    if (!res.success) return;

    const claimedDay = res.day ?? currentDayInCycle;
    setClaimedReward({ xp: res.xp, day: claimedDay });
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

  // Vector icon renderer: Checkmark for claimed, MinusCircle for skipped, Trophy/Sparkle/Star for XP tiers
  const renderRewardIcon = (
    item: DailyRewardTier,
    isClaimed: boolean,
    isSkipped: boolean,
    isReadyToClaim: boolean
  ) => {
    if (isClaimed) {
      return (
        <View style={styles.iconCircleClaimed}>
          <PhosphorIcon name="CheckCircle" size={24} color="#10B981" weight="fill" />
        </View>
      );
    }

    if (isSkipped) {
      return (
        <View style={styles.iconCircleClaimed}>
          <PhosphorIcon name="MinusCircle" size={22} color={skippedText} weight="fill" />
        </View>
      );
    }

    // Day 7 Weekly Bonus XP -> Trophy emblem
    if (item.day === DAILY_LOGIN_CYCLE_LENGTH) {
      return (
        <PhosphorIcon
          name="Trophy"
          size={24}
          color={isReadyToClaim ? '#FBBF24' : amberColor}
          weight="fill"
        />
      );
    }

    // Day 3 Midweek Boost -> Sparkle emblem
    if (item.day === 3) {
      return (
        <PhosphorIcon
          name="Sparkle"
          size={24}
          color={isReadyToClaim ? '#FBBF24' : '#64748B'}
          weight="fill"
        />
      );
    }

    // Standard XP days -> Golden XP Star Icon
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
                    Claim daily XP rewards to level up! Missed days are skipped without resetting your board.
                  </Text>
                </YStack>

                {/* 7-Day Reward Grid */}
                <XStack flexWrap="wrap" justifyContent="space-between" width="100%" gap={8}>
                  {DAILY_LOGIN_REWARDS.map((item) => {
                    const isClaimed = claimedSet.has(item.day);
                    const isSkipped = !isClaimed && skippedSet.has(item.day);
                    const isReadyToClaim = item.day === currentDayInCycle && !isAlreadyClaimedToday;
                    const isNextUp =
                      isAlreadyClaimedToday &&
                      currentDayInCycle < DAILY_LOGIN_CYCLE_LENGTH &&
                      item.day === nextDayInCycle;
                    const isFuture = !isClaimed && !isSkipped && !isReadyToClaim && !isNextUp;
                    const isDay7 = item.day === DAILY_LOGIN_CYCLE_LENGTH;

                    // Day 7: Sleek Clean Bonus Banner
                    if (isDay7) {
                      return (
                        <View
                          key={item.day}
                          style={[
                            styles.day7Card,
                            isReadyToClaim && styles.day7CardCurrent,
                            isClaimed && styles.dayCardPast,
                            isSkipped && styles.dayCardSkipped,
                            isNextUp && styles.dayCardNextUp,
                            isFuture && styles.dayCardFuture,
                          ]}
                        >
                          <XStack alignItems="center" gap={10} flex={1}>
                            <View style={styles.day7IconBox}>
                              {renderRewardIcon(item, isClaimed, isSkipped, isReadyToClaim)}
                            </View>
                            <YStack gap={2}>
                              <View style={styles.day7Badge}>
                                <Text color={isDark ? '#FBBF24' : '#B45309'} fontSize={8.5} fontFamily={Fonts.bold} letterSpacing={0.5}>
                                  DAY 7 • WEEKLY BONUS XP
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
                          {isSkipped && (
                            <View style={styles.skippedBadgeMini}>
                              <Text color={skippedText} fontSize={10} fontFamily={Fonts.bold}>
                                Skipped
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
                          isSkipped && styles.dayCardSkipped,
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
                            isSkipped && styles.dayTagPillSkipped,
                            isNextUp && styles.dayTagPillNext,
                          ]}
                        >
                          <Text
                            color={
                              isReadyToClaim
                                ? '#FFFFFF'
                                : isClaimed
                                ? greenText
                                : isSkipped
                                ? skippedText
                                : isNextUp
                                ? blueColor
                                : theme.textSecondary
                            }
                            fontSize={8.5}
                            fontFamily={Fonts.bold}
                          >
                            {isClaimed
                              ? `${item.tag} ✓`
                              : isSkipped
                              ? 'SKIPPED'
                              : isNextUp
                              ? 'TOMORROW'
                              : item.tag}
                          </Text>
                        </View>

                        {/* Custom Polished Vector Icon */}
                        <View style={styles.iconContainer}>
                          {renderRewardIcon(item, isClaimed, isSkipped, isReadyToClaim)}
                        </View>

                        {/* Reward Details Text */}
                        <YStack alignItems="center" gap={1}>
                          <Text
                            color={
                              isReadyToClaim
                                ? theme.text
                                : isClaimed
                                ? greenText
                                : isSkipped
                                ? skippedText
                                : isNextUp
                                ? blueColor
                                : theme.textSecondary
                            }
                            fontSize={11}
                            fontFamily={Fonts.bold}
                            style={isSkipped ? { textDecorationLine: 'line-through', opacity: 0.75 } : undefined}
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
                        {currentDayInCycle === DAILY_LOGIN_CYCLE_LENGTH
                          ? 'New 7-day cycle starts tomorrow'
                          : `Day ${nextDayInCycle} unlocks tomorrow`}
                      </Text>
                    </YStack>
                  ) : (
                    <Text color="#FFFFFF" fontSize={14.5} fontFamily={Fonts.bold}>
                      Claim Day {currentDayInCycle} XP ✨
                    </Text>
                  )}
                </TouchableOpacity>

                {/* Developer Fast-Forward Testing Shortcuts */}
                {__DEV__ && (
                  <XStack gap={8} width="100%">
                    <TouchableOpacity
                      onPress={() => {
                        safeHaptic('light');
                        debugSimulateNextDay(1);
                      }}
                      style={[styles.devTestBtn, { flex: 1 }]}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel="Simulate Next Day for Testing"
                    >
                      <Text color="#94A3B8" fontSize={10.5} fontFamily={Fonts.medium}>
                        ⚡ +1 Day
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        safeHaptic('light');
                        debugSimulateNextDay(2);
                      }}
                      style={[styles.devTestBtn, { flex: 1 }]}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel="Simulate Skipping a Day for Testing"
                    >
                      <Text color="#94A3B8" fontSize={10.5} fontFamily={Fonts.medium}>
                        ⏭ Skip 1 Day (+2d)
                      </Text>
                    </TouchableOpacity>
                  </XStack>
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
          day={claimedReward.day}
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
  skippedBadgeMini: {
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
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
  dayCardSkipped: {
    backgroundColor: theme.mode === 'dark' ? 'rgba(245, 158, 11, 0.06)' : 'rgba(245, 158, 11, 0.07)',
    borderColor: 'rgba(245, 158, 11, 0.32)',
    borderWidth: 1,
    borderStyle: 'dashed',
    opacity: 0.72,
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
  dayTagPillSkipped: {
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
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
