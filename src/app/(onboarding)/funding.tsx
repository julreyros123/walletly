import React from 'react';
import { StyleSheet, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { YStack, Text } from 'tamagui';
import { useRouter, Href } from 'expo-router';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import Animated, { FadeInDown, BounceIn } from 'react-native-reanimated';
import { useTheme } from '@/hooks/use-theme';
import { Spacing, Typography } from '@/constants/theme';
import { BackgroundSystem } from '@/components/ui/BackgroundSystem';
import { FormButton } from '@/components/ui/FormButton';

export default function OnboardingFundingScreen() {
  const theme = useTheme();
  const router = useRouter();

  const handleFinish = () => {
    router.replace('/(tabs)' as Href);
  };

  return (
    <YStack flex={1} style={{ backgroundColor: theme.background }} minHeight={Platform.OS === 'web' ? '100vh' : '100%'}>
      <BackgroundSystem mode="tabs" />
      <SafeAreaView style={styles.safeArea}>
        <YStack flex={1} paddingHorizontal={Spacing[24]} paddingBottom={Spacing[48]}>
          <YStack flex={1} justifyContent="center" alignItems="center" gap={Spacing[32]}>
            <Animated.View entering={BounceIn.delay(200).duration(800)}>
              <YStack
                width={120}
                height={120}
                borderRadius={60}
                style={{ backgroundColor: `${theme.primary}1A` }}
                alignItems="center"
                justifyContent="center"
              >
                <PhosphorIcon
                  name="CheckCircle"
                  size={56}
                  color={theme.primary}
                  weight="duotone"
                />
              </YStack>
            </Animated.View>

            <Animated.View entering={FadeInDown.delay(400).duration(600)}>
              <YStack alignItems="center" gap={Spacing[16]}>
                <Text
                  style={{
                    color: theme.text,
                    fontSize: Typography.h1.fontSize,
                    fontFamily: Typography.h1.fontFamily,
                    textAlign: 'center',
                  }}
                >
                  You&apos;re All Set!
                </Text>
                <Text
                  style={{
                    color: theme.textSecondary,
                    fontSize: Typography.body.fontSize,
                    fontFamily: Typography.body.fontFamily,
                    textAlign: 'center',
                    lineHeight: 24,
                  }}
                >
                  Your profile is ready. Set your own budget or choose any virtual practice amount inside the Investment Simulator whenever you&apos;re ready.
                </Text>
              </YStack>
            </Animated.View>
          </YStack>

          <Animated.View entering={FadeInDown.delay(700).duration(600)}>
            <FormButton
              variant="primary"
              onPress={handleFinish}
            >
              Start Dashboard
            </FormButton>
          </Animated.View>
        </YStack>
      </SafeAreaView>
    </YStack>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
});
