import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { useAuthStore } from '@/store/authStore';
import { CbudgetSplashScreen } from '@/components/CbudgetSplashScreen';

export default function Index() {
  const router = useRouter();
  const { isAuthenticated, isLoading, user } = useAuthStore();

  useEffect(() => {
    if (isLoading) return;

    if (isAuthenticated) {
      if (user?.id !== 'guest') {
        const hasProfileBasics = Boolean(user?.name && user.name !== 'User' && user?.age);
        if (!hasProfileBasics) {
          router.replace('/(onboarding)');
          return;
        }
        if (!user?.isOnboarded) {
          router.replace('/(onboarding)/funding');
          return;
        }
      }
      router.replace('/(tabs)');
    } else {
      router.replace('/(auth)');
    }
  }, [isAuthenticated, isLoading, user, router]);

  return <CbudgetSplashScreen />;
}
