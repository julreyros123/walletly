import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { safeHaptic } from '@/utils/haptics';
import { Fonts } from '@/constants/theme';

const FAQ_ITEMS = [
  {
    id: 'budget-allowance',
    question: 'How does my Budget & Recurring Allowance work?',
    answer:
      'Set your starting allowance in MyWallet & Budget and schedule recurring allowances (daily, weekly, or monthly). Expenses you log deduct automatically from your remaining balance.',
  },
  {
    id: 'invest-lab',
    question: 'Does the Invest Lab Simulator use my real money or allowance?',
    answer:
      'No. Invest Lab is a 100% independent paper-trading simulator. You can choose your own virtual starting cash at any time without affecting your budget or allowance.',
  },
  {
    id: 'cloud-sync',
    question: 'How is my data backed up?',
    answer:
      'Signed-in accounts automatically save locally and sync to the cloud whenever you are online. Guest mode stays strictly on your device.',
  },
  {
    id: 'reset-vs-delete',
    question: 'What is the difference between Reset Account and Delete Account?',
    answer:
      'Reset Account clears your budget, expenses, savings, simulator portfolio, XP, and badges back to zero while keeping your login account. Delete Account permanently removes your account and all data.',
  },
] as const;

interface HelpSupportModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenDataRights: () => void;
  isDark: boolean;
  primaryAccent: string;
  textColor: string;
  textSecondaryColor: string;
}

export function HelpSupportModal({
  visible,
  onClose,
  onOpenDataRights,
  isDark,
  primaryAccent,
  textColor,
  textSecondaryColor,
}: HelpSupportModalProps) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: isDark ? '#131D31' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0',
              paddingBottom: Math.max(insets.bottom, 24) + 16,
            },
          ]}
        >
          <View style={styles.sheetHandle} />

          <View style={styles.headerRow}>
            <View style={styles.headerTitleCol}>
              <Text style={[styles.title, { color: textColor }]}>Help & FAQ</Text>
              <Text style={[styles.subtitle, { color: textSecondaryColor }]}>
                Quick answers for getting the most out of CBudget
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <PhosphorIcon name="X" size={20} color={textSecondaryColor} weight="bold" />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={styles.scrollArea}>
            <View style={styles.faqList}>
              {FAQ_ITEMS.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.faqCard,
                    {
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#F8FAFC',
                      borderColor: isDark ? '#1E293B' : '#E2E8F0',
                    },
                  ]}
                >
                  <View style={styles.faqQuestionRow}>
                    <PhosphorIcon name="Question" size={18} color={primaryAccent} weight="bold" />
                    <Text style={[styles.faqQuestion, { color: textColor }]}>
                      {item.question}
                    </Text>
                  </View>
                  <Text style={[styles.faqAnswer, { color: textSecondaryColor }]}>
                    {item.answer}
                  </Text>
                </View>
              ))}
            </View>

            <View
              style={[
                styles.supportBox,
                {
                  backgroundColor: isDark ? 'rgba(16, 185, 129, 0.08)' : '#F0FDF4',
                  borderColor: `${primaryAccent}40`,
                },
              ]}
            >
              <Text style={[styles.supportHeading, { color: textColor }]}>Need more help?</Text>
              <Text style={[styles.supportDesc, { color: textSecondaryColor }]}>
                Reach our team at support@cbudget.app or review your account data rights below.
              </Text>
              <TouchableOpacity
                onPress={() => {
                  safeHaptic('light');
                  onClose();
                  onOpenDataRights();
                }}
                activeOpacity={0.85}
                style={[styles.rightsBtn, { backgroundColor: primaryAccent }]}
              >
                <PhosphorIcon name="ShieldCheck" size={16} color="#FFFFFF" weight="bold" />
                <Text style={styles.rightsBtnText}>View Data & Privacy Rights</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    maxHeight: '88%',
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#94A3B8',
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  headerTitleCol: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontFamily: Fonts.bold,
  },
  subtitle: {
    fontSize: 12.5,
    fontFamily: Fonts.medium,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
  scrollArea: {
    marginTop: 4,
  },
  faqList: {
    gap: 10,
    marginBottom: 16,
  },
  faqCard: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
  },
  faqQuestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  faqQuestion: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: Fonts.bold,
  },
  faqAnswer: {
    fontSize: 12.5,
    fontFamily: Fonts.medium,
    lineHeight: 18,
  },
  supportBox: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    marginBottom: 16,
  },
  supportHeading: {
    fontSize: 14,
    fontFamily: Fonts.bold,
  },
  supportDesc: {
    fontSize: 12.5,
    fontFamily: Fonts.medium,
    lineHeight: 18,
  },
  rightsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 12,
    marginTop: 4,
  },
  rightsBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontFamily: Fonts.bold,
  },
});
