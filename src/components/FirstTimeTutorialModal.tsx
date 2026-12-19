import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { PhosphorIcon, PhosphorIconName } from '@/components/ui/PhosphorIcon';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { usePreferencesStore } from '@/store/preferencesStore';
import { safeHaptic } from '@/utils/haptics';

interface TutorialStep {
  badge: string;
  title: string;
  subtitle: string;
  icon: PhosphorIconName;
  bullets: string[];
  tip: string;
}

const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    badge: 'STEP 1 OF 5 • BAON TRACKER',
    title: 'Track Your Baon & Pocket Money',
    subtitle: 'Always know how much allowance you have left for the day, week, or month.',
    icon: 'Wallet',
    bullets: [
      'Set a Daily, Weekly, or Monthly baon limit in the Budget tab.',
      'Tap the center + button anytime to log a purchase or extra Pocket Money.',
      'Unspent Pocket Money carries forward automatically to the next day.',
    ],
    tip: 'Your Smart Coach warns you early before you run out of baon.',
  },
  {
    badge: 'STEP 2 OF 5 • SAVINGS & GOALS',
    title: 'Save Unspent Baon & Set Goals',
    subtitle: 'Build a saving habit by putting leftover allowance aside for things you want.',
    icon: 'PiggyBank',
    bullets: [
      'Open Budget → Savings and tap "Save Unspent Baon" to log leftover allowance.',
      'Need it back? Tap "Return to Budget" anytime — it tracks your allowance only.',
      'Create Savings Goals (like a Laptop or Emergency Fund) and watch your progress grow.',
    ],
    tip: '100% personal allowance tracker — no real bank accounts or real money transfers.',
  },
  {
    badge: 'STEP 3 OF 5 • PRACTICE INVESTING',
    title: 'Practice Investing Risk-Free',
    subtitle: 'Learn how stocks move up and down using separate virtual practice cash.',
    icon: 'ChartLineUp',
    bullets: [
      'Invest Lab uses pretend practice cash — completely separate from your baon.',
      'Try buying and selling demo companies like NOVA, VOLT, and BREW.',
      'Use the Price Replay Simulator to test how a virtual amount grows or dips over time.',
    ],
    tip: 'Tap "Glossary" on any stock page whenever you see an unfamiliar finance term.',
  },
  {
    badge: 'STEP 4 OF 5 • LEARN & ARCADE',
    title: 'Learn Lessons & Play Mini-Games',
    subtitle: 'Turn money skills into XP, levels, badges, and daily streaks.',
    icon: 'GameController',
    bullets: [
      'Read quick bite-sized lessons in Learn to build real-world financial skills.',
      'Play Mini-Games like Headline Trader, Crypto Rocket, and Dividend Snowball.',
      'Check in daily to grow your streak and unlock achievement badges.',
    ],
    tip: 'Great for both Junior & Senior High beginners — learn at your own pace!',
  },
  {
    badge: 'STEP 5 OF 5 • PERSONALIZE',
    title: 'Make Cbudget Match Your Vibe',
    subtitle: 'Switch between Light & Dark color combinations and replay this tour anytime.',
    icon: 'Sparkle',
    bullets: [
      'Go to Profile → Settings → Theme & Color Studio to pick your favorite palette.',
      'Works offline anytime with local SQLite storage and optional cloud sync.',
      'You can replay this guide anytime under Settings → App Tutorial.',
    ],
    tip: 'You are all set! Start logging your baon or explore Invest Lab.',
  },
];

export function FirstTimeTutorialModal() {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';

  const isHydrated = usePreferencesStore((s) => s.isHydrated);
  const disclaimerAccepted = usePreferencesStore((s) => s.disclaimerAccepted);
  const tutorialCompleted = usePreferencesStore((s) => s.tutorialCompleted);
  const tutorialReplayOpen = usePreferencesStore((s) => s.tutorialReplayOpen);
  const setTutorialCompleted = usePreferencesStore((s) => s.setTutorialCompleted);
  const closeTutorialReplay = usePreferencesStore((s) => s.closeTutorialReplay);

  const isFirstTimeAutoOpen = isHydrated && disclaimerAccepted && !tutorialCompleted;
  const visible = isFirstTimeAutoOpen || tutorialReplayOpen;

  // step === 0 is the Welcome Choice screen (Start Tour vs Skip); steps 1..N are the tour slides
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (visible) {
      setStepIndex(tutorialReplayOpen ? 1 : 0);
    }
  }, [visible, tutorialReplayOpen]);

  const handleFinishOrSkip = async () => {
    safeHaptic('light');
    if (tutorialReplayOpen && tutorialCompleted) {
      closeTutorialReplay();
    } else {
      await setTutorialCompleted(true);
    }
  };

  const handleStartTour = () => {
    safeHaptic('medium');
    setStepIndex(1);
  };

  const handleNext = async () => {
    if (stepIndex < TUTORIAL_STEPS.length) {
      safeHaptic('light');
      setStepIndex((prev) => prev + 1);
    } else {
      safeHaptic('success');
      if (tutorialReplayOpen && tutorialCompleted) {
        closeTutorialReplay();
      } else {
        await setTutorialCompleted(true);
      }
    }
  };

  const handleBack = () => {
    safeHaptic('light');
    setStepIndex((prev) => Math.max(tutorialReplayOpen ? 1 : 0, prev - 1));
  };

  if (!visible) return null;

  const accentTextColor = isDark ? theme.primaryLight : theme.primary;
  const currentSlide = stepIndex > 0 ? TUTORIAL_STEPS[stepIndex - 1] : null;
  const isLastStep = stepIndex === TUTORIAL_STEPS.length;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleFinishOrSkip}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          {/* Top Bar: Progress badge + Skip button */}
          <View style={styles.topBar}>
            <View
              style={[
                styles.badgePill,
                {
                  backgroundColor: theme.primaryTint,
                  borderColor: theme.primaryBorder,
                },
              ]}
            >
              <Text style={[styles.badgeText, { color: accentTextColor }]}>
                {currentSlide ? currentSlide.badge : 'WELCOME TO CBUDGET'}
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleFinishOrSkip}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Skip tutorial"
              style={[
                styles.skipPill,
                {
                  backgroundColor: theme.backgroundElement,
                  borderColor: theme.border,
                },
              ]}
            >
              <Text style={[styles.skipText, { color: theme.textSecondary }]}>Skip</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            {stepIndex === 0 ? (
              /* ==================== WELCOME CHOICE SCREEN ==================== */
              <View style={styles.welcomeWrap}>
                <View
                  style={[
                    styles.heroCircle,
                    {
                      backgroundColor: theme.primaryTint,
                      borderColor: theme.primaryBorder,
                    },
                  ]}
                >
                  <PhosphorIcon
                    name="GraduationCap"
                    size={38}
                    color={accentTextColor}
                    weight="fill"
                  />
                </View>

                <Text style={[styles.title, { color: theme.text }]}>
                  Want a quick tour?
                </Text>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                  Take a 30-second walkthrough of how Cbudget helps you track your baon, save for goals, and practice investing — or skip straight into the app!
                </Text>

                {/* Highlight Preview Pills */}
                <View
                  style={[
                    styles.infoBox,
                    {
                      backgroundColor: theme.background,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.previewRow}>
                    <PhosphorIcon name="Wallet" size={16} color={accentTextColor} weight="fill" />
                    <Text style={[styles.previewText, { color: theme.text }]}>
                      Track daily/weekly baon & pocket money
                    </Text>
                  </View>
                  <View style={styles.previewRow}>
                    <PhosphorIcon name="PiggyBank" size={16} color={accentTextColor} weight="fill" />
                    <Text style={[styles.previewText, { color: theme.text }]}>
                      Save unspent baon & reach personal goals
                    </Text>
                  </View>
                  <View style={styles.previewRow}>
                    <PhosphorIcon name="ChartLineUp" size={16} color={accentTextColor} weight="fill" />
                    <Text style={[styles.previewText, { color: theme.text }]}>
                      Practice investing with 100% virtual cash
                    </Text>
                  </View>
                </View>

                <View
                  style={[
                    styles.notePill,
                    {
                      backgroundColor: theme.primaryTint,
                      borderColor: theme.primaryBorder,
                    },
                  ]}
                >
                  <PhosphorIcon name="ShieldCheck" size={15} color={accentTextColor} weight="fill" />
                  <Text style={[styles.noteText, { color: theme.textSecondary }]}>
                    Educational & practice only — no real money or bank logins. You can replay this tour anytime in Settings.
                  </Text>
                </View>
              </View>
            ) : currentSlide ? (
              /* ==================== GUIDED WALKTHROUGH SLIDE ==================== */
              <View style={styles.slideWrap}>
                <View
                  style={[
                    styles.heroCircle,
                    {
                      backgroundColor: theme.primaryTint,
                      borderColor: theme.primaryBorder,
                    },
                  ]}
                >
                  <PhosphorIcon
                    name={currentSlide.icon}
                    size={36}
                    color={accentTextColor}
                    weight="fill"
                  />
                </View>

                <Text style={[styles.title, { color: theme.text }]}>
                  {currentSlide.title}
                </Text>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                  {currentSlide.subtitle}
                </Text>

                <View
                  style={[
                    styles.infoBox,
                    {
                      backgroundColor: theme.background,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  {currentSlide.bullets.map((bullet, idx) => (
                    <View key={idx} style={styles.bulletRow}>
                      <View
                        style={[
                          styles.bulletDot,
                          { backgroundColor: theme.primary },
                        ]}
                      />
                      <Text style={[styles.bulletText, { color: theme.text }]}>
                        {bullet}
                      </Text>
                    </View>
                  ))}
                </View>

                <View
                  style={[
                    styles.notePill,
                    {
                      backgroundColor: theme.primaryTint,
                      borderColor: theme.primaryBorder,
                    },
                  ]}
                >
                  <PhosphorIcon name="Sparkle" size={14} color={accentTextColor} weight="fill" />
                  <Text style={[styles.noteText, { color: theme.text }]}>
                    {currentSlide.tip}
                  </Text>
                </View>
              </View>
            ) : null}
          </ScrollView>

          {/* Progress Dots (visible on steps 1..5) */}
          {stepIndex > 0 && (
            <View style={styles.dotsRow}>
              {TUTORIAL_STEPS.map((_, idx) => {
                const active = stepIndex === idx + 1;
                const passed = stepIndex > idx + 1;
                return (
                  <TouchableOpacity
                    key={idx}
                    onPress={() => {
                      safeHaptic('light');
                      setStepIndex(idx + 1);
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                    accessibilityLabel={`Go to tutorial step ${idx + 1}`}
                  >
                    <View
                      style={[
                        styles.dot,
                        {
                          width: active ? 22 : 7,
                          backgroundColor: active
                            ? theme.primary
                            : passed
                            ? theme.primaryBorder
                            : theme.border,
                        },
                      ]}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Footer Action Buttons */}
          <View style={[styles.footerRow, { borderTopColor: theme.border }]}>
            {stepIndex === 0 ? (
              <>
                <TouchableOpacity
                  onPress={handleFinishOrSkip}
                  activeOpacity={0.8}
                  style={[
                    styles.secondaryBtn,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
                    Skip for Now
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleStartTour}
                  activeOpacity={0.85}
                  style={[
                    styles.primaryBtn,
                    {
                      backgroundColor: theme.primary,
                      shadowColor: theme.primary,
                    },
                  ]}
                >
                  <Text style={styles.primaryBtnText}>Start Quick Tour</Text>
                  <PhosphorIcon name="ArrowRight" size={16} color="#FFFFFF" weight="bold" />
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity
                  onPress={handleBack}
                  disabled={tutorialReplayOpen && stepIndex === 1}
                  activeOpacity={0.8}
                  style={[
                    styles.secondaryBtn,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: theme.border,
                      opacity: tutorialReplayOpen && stepIndex === 1 ? 0.45 : 1,
                    },
                  ]}
                >
                  <PhosphorIcon name="CaretLeft" size={14} color={theme.textSecondary} weight="bold" />
                  <Text style={[styles.secondaryBtnText, { color: theme.textSecondary }]}>
                    Back
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleNext}
                  activeOpacity={0.85}
                  style={[
                    styles.primaryBtn,
                    {
                      backgroundColor: theme.primary,
                      shadowColor: theme.primary,
                    },
                  ]}
                >
                  <Text style={styles.primaryBtnText}>
                    {isLastStep ? "Let's Go!" : 'Next'}
                  </Text>
                  <PhosphorIcon
                    name={isLastStep ? 'CheckCircle' : 'ArrowRight'}
                    size={16}
                    color="#FFFFFF"
                    weight="bold"
                  />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '88%',
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.28,
        shadowRadius: 24,
      },
      android: {
        elevation: 12,
      },
    }),
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 8,
    gap: 8,
  },
  badgePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 1,
  },
  badgeText: {
    fontSize: 10,
    fontFamily: Fonts.bold,
    letterSpacing: 0.5,
  },
  skipPill: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  skipText: {
    fontSize: 11.5,
    fontFamily: Fonts.bold,
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 14,
  },
  welcomeWrap: {
    alignItems: 'center',
    gap: 12,
  },
  slideWrap: {
    alignItems: 'center',
    gap: 12,
  },
  heroCircle: {
    width: 74,
    height: 74,
    borderRadius: 24,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  title: {
    fontSize: 20,
    fontFamily: Fonts.extraBold,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: Fonts.medium,
    textAlign: 'center',
    lineHeight: 19,
  },
  infoBox: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
    marginTop: 2,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewText: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: Fonts.semiBold,
    lineHeight: 18,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  bulletDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginTop: 6,
    flexShrink: 0,
  },
  bulletText: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: Fonts.medium,
    lineHeight: 18.5,
  },
  notePill: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  noteText: {
    flex: 1,
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    lineHeight: 16.5,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: 12,
  },
  dot: {
    height: 7,
    borderRadius: 4,
  },
  footerRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontFamily: Fonts.bold,
  },
  primaryBtn: {
    flex: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontFamily: Fonts.bold,
  },
});
