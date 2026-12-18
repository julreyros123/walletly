import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PhosphorIcon, type PhosphorIconName } from '@/components/ui/PhosphorIcon';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface DataPrivacyModalProps {
  visible: boolean;
  isGuestUser: boolean;
  onClose: () => void;
}

interface DisclosureSection {
  title: string;
  icon: PhosphorIconName;
  color: string;
  items: string[];
}

const SECTIONS: DisclosureSection[] = [
  {
    title: 'Stored Locally on Your Device (SQLite)',
    icon: 'ShieldCheck',
    color: '#10B981',
    items: [
      'Logged expenses, pocket money entries, custom categories, and category spending caps',
      'Allowance cycle settings, recurring schedules, savings vault history, and savings goals',
      'Invest Lab virtual cash, simulated holdings, order history, and Pre/Post literacy assessment scores',
      'Offline sync queue so edits work with zero internet and persist across restarts',
    ],
  },
  {
    title: 'Synchronized to Supabase (Signed-In Accounts Only)',
    icon: 'Globe',
    color: '#0EA5E9',
    items: [
      'Account profile (name, email, avatar) protected by Row-Level Security (RLS)',
      'Cloud mirror of transactions, budgets, goals, recurring schedules, and completed lessons',
      'Encrypted JSON backup snapshot (user_app_state) so reinstalling restores your data safely',
    ],
  },
  {
    title: 'Never Collected or Accessed',
    icon: 'Lock',
    color: '#6366F1',
    items: [
      'No real bank logins, e-wallet credentials, debit/credit cards, or payment processing',
      'No real-money stock trading or brokerage execution',
      'Guest mode stays 100% local on this device and never uploads to Supabase',
    ],
  },
];

export function DataPrivacyModal({ visible, isGuestUser, onClose }: DataPrivacyModalProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';
  const insets = useSafeAreaInsets();

  const sheetBg = theme.surface;
  const cardBg = isDark ? theme.backgroundElement : theme.background;
  const borderColor = theme.border;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: sheetBg,
              borderColor,
              paddingBottom: Math.max(insets.bottom + 12, 20),
            },
          ]}
        >
          <View style={[styles.headerRow, { borderBottomColor: borderColor }]}>
            <View style={styles.headerTitleWrap}>
              <View
                style={[
                  styles.iconBadge,
                  { backgroundColor: theme.primaryTint },
                ]}
              >
                <PhosphorIcon name="ShieldCheck" size={18} color={theme.primary} weight="fill" />
              </View>
              <View style={styles.headerTextCol}>
                <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                  Data Storage & Privacy
                </Text>
                <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
                  {isGuestUser
                    ? 'Current mode: Local SQLite Only (Guest)'
                    : 'Current mode: Offline-First SQLite + Cloud Sync'}
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <PhosphorIcon name="XCircle" size={24} color={theme.textSecondary} weight="fill" />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.scrollView}
            showsVerticalScrollIndicator={true}
            nestedScrollEnabled={true}
            contentContainerStyle={[
              styles.scrollBody,
              { paddingBottom: Math.max(insets.bottom, 12) + 8 },
            ]}
          >
            {SECTIONS.map((sec) => (
              <View
                key={sec.title}
                style={[styles.sectionCard, { backgroundColor: cardBg, borderColor }]}
              >
                <View style={styles.sectionHeader}>
                  <PhosphorIcon name={sec.icon} size={16} color={sec.color} weight="fill" />
                  <Text style={[styles.sectionTitle, { color: theme.text }]}>{sec.title}</Text>
                </View>
                <View style={styles.bulletList}>
                  {sec.items.map((line) => (
                    <View key={line} style={styles.bulletRow}>
                      <View style={[styles.bulletDot, { backgroundColor: sec.color }]} />
                      <Text style={[styles.bulletText, { color: theme.textSecondary }]}>{line}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ))}

            <Text style={[styles.footerNote, { color: theme.textSecondary }]}>
              You can export your full history as CSV, reset financial data to zero, or permanently delete your account and cloud records anytime from Settings.
            </Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    maxHeight: '88%',
    flexShrink: 1,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
  scrollView: {
    flexShrink: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 16,
    fontFamily: Fonts.bold,
  },
  subtitle: {
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    lineHeight: 16,
    marginTop: 2,
  },
  scrollBody: {
    paddingTop: 14,
    gap: 12,
  },
  sectionCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 13,
    gap: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    flex: 1,
  },
  bulletList: {
    gap: 6,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 6,
    flexShrink: 0,
  },
  bulletText: {
    flex: 1,
    fontSize: 12,
    fontFamily: Fonts.regular,
    lineHeight: 17,
  },
  footerNote: {
    fontSize: 11.5,
    fontFamily: Fonts.medium,
    lineHeight: 16,
    textAlign: 'center',
    paddingVertical: 4,
  },
});
