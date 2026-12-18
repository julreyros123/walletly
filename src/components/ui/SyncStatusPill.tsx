import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { PhosphorIcon, PhosphorIconName } from '@/components/ui/PhosphorIcon';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuthStore, isGuestToken } from '@/store/authStore';
import { toast } from '@/store/toastStore';
import { safeHaptic } from '@/utils/haptics';
import { syncQueue, type SyncStatusSnapshot } from '@/utils/syncQueue';

interface SyncStatusPillProps {
  compact?: boolean;
}

export function SyncStatusPill({ compact = false }: SyncStatusPillProps) {
  const theme = useTheme();
  const { user, token } = useAuthStore();
  const isGuest = !user || user.id === 'guest' || isGuestToken(token);
  const [status, setStatus] = useState<SyncStatusSnapshot>(() => syncQueue.getSyncStatus());

  useEffect(() => {
    const unsubscribe = syncQueue.subscribeStatus((nextStatus) => {
      setStatus(nextStatus);
    });
    return () => {
      unsubscribe();
    };
  }, []);

  const handlePress = async () => {
    safeHaptic('light');
    if (isGuest) {
      toast.info(
        'Offline Local Storage',
        'Your data is saved safely on this device in SQLite. Sign in anytime to enable cloud sync.'
      );
      return;
    }

    if (status.failedCount > 0) {
      toast.info('Retrying Sync', `Retrying ${status.failedCount} failed change(s)...`);
      await syncQueue.retryFailed();
      const updated = syncQueue.getSyncStatus();
      if (updated.failedCount === 0 && updated.pendingCount === 0) {
        toast.success('Cloud Synced', 'All changes are now synced to Supabase.');
      }
      return;
    }

    if (status.pendingCount > 0 || !status.isOnline) {
      syncQueue.setOnline(true);
      await syncQueue.process();
      const updated = syncQueue.getSyncStatus();
      if (updated.pendingCount === 0 && updated.isOnline) {
        toast.success('Cloud Synced', 'All pending offline changes are synced.');
      } else {
        toast.warning(
          'Waiting for Connection',
          `${updated.pendingCount} change(s) saved locally in SQLite and will sync automatically when online.`
        );
      }
      return;
    }

    toast.success('Cloud Synced', 'Your local SQLite data and cloud backup are up to date.');
  };

  let label = 'Synced';
  let color: string = theme.primary;
  let bgColor: string = theme.primaryTint;
  let borderColor: string = theme.primaryBorder;
  let icon: PhosphorIconName = 'CheckCircle';

  if (isGuest) {
    label = compact ? 'Local' : 'Local Only';
    color = '#64748B';
    bgColor = 'rgba(100, 116, 139, 0.12)';
    borderColor = 'rgba(100, 116, 139, 0.25)';
    icon = 'ShieldCheck';
  } else if (status.state === 'failed') {
    label = `${status.failedCount} Failed · Retry`;
    color = '#EF4444';
    bgColor = 'rgba(239, 68, 68, 0.14)';
    borderColor = 'rgba(239, 68, 68, 0.32)';
    icon = 'Warning';
  } else if (status.state === 'offline') {
    label =
      status.pendingCount > 0
        ? `Offline · ${status.pendingCount}`
        : 'Offline';
    color = '#F59E0B';
    bgColor = 'rgba(245, 158, 11, 0.14)';
    borderColor = 'rgba(245, 158, 11, 0.32)';
    icon = 'Warning';
  } else if (status.state === 'syncing') {
    label = 'Syncing...';
    color = '#0EA5E9';
    bgColor = 'rgba(14, 165, 233, 0.14)';
    borderColor = 'rgba(14, 165, 233, 0.32)';
    icon = 'ArrowClockwise';
  } else if (status.state === 'pending') {
    label = `${status.pendingCount} Pending`;
    color = '#0EA5E9';
    bgColor = 'rgba(14, 165, 233, 0.14)';
    borderColor = 'rgba(14, 165, 233, 0.32)';
    icon = 'Clock';
  }

  return (
    <TouchableOpacity
      onPress={handlePress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`Sync status: ${label}`}
      style={[
        styles.pill,
        {
          backgroundColor: bgColor,
          borderColor,
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <PhosphorIcon name={icon} size={11} color={color} weight="bold" />
      <Text style={[styles.label, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  label: {
    fontSize: 10,
    fontFamily: Fonts.bold,
  },
});
