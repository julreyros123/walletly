import React, { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useTheme } from '@/hooks/use-theme';
import { SettingsView } from '@/features/profile/components/SettingsView';

export default function ProfileScreen() {
  const theme = useTheme();

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle(theme.mode === 'dark' ? 'light' : 'dark');
    }, [theme.mode])
  );

  return <SettingsView showBackButton={false} />;
}
