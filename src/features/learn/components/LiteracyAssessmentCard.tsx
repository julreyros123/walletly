import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  computeLearningGain,
  type StoredAssessmentResult,
} from '@/features/learn/assessment';
import { safeHaptic } from '@/utils/haptics';

interface LiteracyAssessmentCardProps {
  preAssessment: StoredAssessmentResult | null;
  postAssessment: StoredAssessmentResult | null;
  completedLessonsCount: number;
  onStartPreTest: () => void;
  onStartPostTest: () => void;
}

export function LiteracyAssessmentCard({
  preAssessment,
  postAssessment,
  completedLessonsCount,
  onStartPreTest,
  onStartPostTest,
}: LiteracyAssessmentCardProps) {
  const theme = useTheme();
  const isDark = theme.mode === 'dark';

  const learningGain = useMemo(
    () => computeLearningGain(preAssessment, postAssessment),
    [preAssessment, postAssessment]
  );

  const cardBg = isDark ? '#131D31' : '#FFFFFF';
  const cardBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : '#E2E8F0';
  const tileBg = isDark ? 'rgba(255, 255, 255, 0.04)' : '#F8FAFC';

  const activeWeakTopics = postAssessment
    ? postAssessment.weakTopics
    : preAssessment?.weakTopics ?? [];

  return (
    <View style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <View
            style={[
              styles.iconBadge,
              { backgroundColor: isDark ? 'rgba(14, 165, 233, 0.16)' : '#E0F2FE' },
            ]}
          >
            <PhosphorIcon name="GraduationCap" size={18} color="#0EA5E9" weight="fill" />
          </View>
          <View style={styles.titleCol}>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
              Financial Literacy Assessment
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
              Measure learning gain with Pre-Test & Post-Test
            </Text>
          </View>
        </View>
        {learningGain.hasBoth && learningGain.gainPct !== null && (
          <View
            style={[
              styles.gainBadge,
              {
                backgroundColor:
                  learningGain.gainPct >= 0
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'rgba(245, 158, 11, 0.14)',
              },
            ]}
          >
            <Text
              style={[
                styles.gainBadgeText,
                { color: learningGain.gainPct >= 0 ? '#10B981' : '#F59E0B' },
              ]}
            >
              {learningGain.gainPct >= 0 ? `+${learningGain.gainPct}%` : `${learningGain.gainPct}%`}
            </Text>
          </View>
        )}
      </View>

      {/* Score Comparison Tiles */}
      <View style={styles.scoresRow}>
        <View style={[styles.scoreTile, { backgroundColor: tileBg }]}>
          <Text style={[styles.scoreLabel, { color: theme.textSecondary }]}>PRE-TEST</Text>
          <Text style={[styles.scoreVal, { color: theme.text }]}>
            {preAssessment ? `${preAssessment.pct}%` : 'Not taken'}
          </Text>
          <Text style={[styles.scoreSub, { color: theme.textSecondary }]}>
            {preAssessment ? `${preAssessment.score}/${preAssessment.total} correct` : '6-question baseline'}
          </Text>
        </View>

        <View style={[styles.scoreTile, { backgroundColor: tileBg }]}>
          <Text style={[styles.scoreLabel, { color: theme.textSecondary }]}>POST-TEST</Text>
          <Text
            style={[
              styles.scoreVal,
              { color: postAssessment ? '#10B981' : theme.textSecondary },
            ]}
          >
            {postAssessment ? `${postAssessment.pct}%` : 'Not taken'}
          </Text>
          <Text style={[styles.scoreSub, { color: theme.textSecondary }]}>
            {postAssessment
              ? `${postAssessment.score}/${postAssessment.total} correct`
              : completedLessonsCount > 0
              ? 'Ready to measure gain'
              : 'Take after lessons'}
          </Text>
        </View>
      </View>

      {/* Plain-English Summary & Review Topics */}
      <Text style={[styles.summaryText, { color: theme.textSecondary }]}>
        {learningGain.summaryText}
      </Text>

      {activeWeakTopics.length > 0 && (
        <View style={styles.topicsWrap}>
          <Text style={[styles.topicsLabel, { color: '#F59E0B' }]}>Topics to review:</Text>
          <View style={styles.topicChips}>
            {activeWeakTopics.map((topic) => (
              <View
                key={topic}
                style={[
                  styles.topicChip,
                  { backgroundColor: 'rgba(245, 158, 11, 0.12)' },
                ]}
              >
                <Text style={styles.topicChipText}>{topic}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {/* Action Buttons */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          onPress={() => {
            safeHaptic('medium');
            onStartPreTest();
          }}
          activeOpacity={0.85}
          style={[
            styles.btn,
            preAssessment
              ? [styles.btnSecondary, { backgroundColor: tileBg, borderColor: cardBorder }]
              : styles.btnPrimary,
          ]}
        >
          <Text
            style={[
              styles.btnText,
              { color: preAssessment ? theme.text : '#FFFFFF' },
            ]}
          >
            {preAssessment ? 'Retake Pre-Test' : 'Start Pre-Test'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            safeHaptic('medium');
            onStartPostTest();
          }}
          activeOpacity={0.85}
          style={[
            styles.btn,
            preAssessment && !postAssessment
              ? styles.btnEmerald
              : [styles.btnSecondary, { backgroundColor: tileBg, borderColor: cardBorder }],
          ]}
        >
          <Text
            style={[
              styles.btnText,
              {
                color:
                  preAssessment && !postAssessment ? '#FFFFFF' : theme.text,
              },
            ]}
          >
            {postAssessment ? 'Retake Post-Test' : 'Take Post-Test'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleGroup: {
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
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 14.5,
    fontFamily: Fonts.bold,
  },
  subtitle: {
    fontSize: 11,
    fontFamily: Fonts.medium,
  },
  gainBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    flexShrink: 0,
  },
  gainBadgeText: {
    fontSize: 11,
    fontFamily: Fonts.extraBold,
  },
  scoresRow: {
    flexDirection: 'row',
    gap: 10,
  },
  scoreTile: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    gap: 2,
  },
  scoreLabel: {
    fontSize: 10,
    fontFamily: Fonts.bold,
    letterSpacing: 0.5,
  },
  scoreVal: {
    fontSize: 17,
    fontFamily: Fonts.extraBold,
  },
  scoreSub: {
    fontSize: 10.5,
    fontFamily: Fonts.medium,
  },
  summaryText: {
    fontSize: 12,
    fontFamily: Fonts.medium,
    lineHeight: 17,
  },
  topicsWrap: {
    gap: 6,
  },
  topicsLabel: {
    fontSize: 11,
    fontFamily: Fonts.bold,
  },
  topicChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  topicChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  topicChipText: {
    color: '#F59E0B',
    fontSize: 10.5,
    fontFamily: Fonts.bold,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  btn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: {
    backgroundColor: '#0EA5E9',
  },
  btnEmerald: {
    backgroundColor: '#10B981',
  },
  btnSecondary: {
    borderWidth: 1,
  },
  btnText: {
    fontSize: 12,
    fontFamily: Fonts.bold,
  },
});
