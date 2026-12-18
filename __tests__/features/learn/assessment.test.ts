import {
  computeLearningGain,
  evaluateAssessmentResults,
  POST_ASSESSMENT_QUESTIONS,
  PRE_ASSESSMENT_QUESTIONS,
} from '@/features/learn/assessment';
import { useGamificationStore } from '@/store/gamificationStore';

describe('Financial Literacy Pre-Test & Post-Test Assessment', () => {
  beforeEach(() => {
    useGamificationStore.getState().resetAllData(0);
  });

  test('Pre-Test and Post-Test both cover all 6 core literacy topics with valid options', () => {
    const expectedTopics = [
      'Budgeting',
      'Saving',
      'Emergency Funds',
      'Debt',
      'Investing Basics',
      'Risk',
    ];

    expect(PRE_ASSESSMENT_QUESTIONS.map((q) => q.topic)).toEqual(expectedTopics);
    expect(POST_ASSESSMENT_QUESTIONS.map((q) => q.topic)).toEqual(expectedTopics);

    for (const q of [...PRE_ASSESSMENT_QUESTIONS, ...POST_ASSESSMENT_QUESTIONS]) {
      expect(q.options.length).toBeGreaterThanOrEqual(4);
      expect(q.correctAnswer).toBeGreaterThanOrEqual(0);
      expect(q.correctAnswer).toBeLessThan(q.options.length);
      expect(q.explanation.length).toBeGreaterThan(10);
    }
  });

  test('evaluateAssessmentResults scores accurately and separates weak vs strong topics', () => {
    const answers = PRE_ASSESSMENT_QUESTIONS.map((q, idx) => ({
      questionId: q.id,
      isCorrect: idx < 4, // Misses Investing Basics & Risk
    }));

    const result = evaluateAssessmentResults(PRE_ASSESSMENT_QUESTIONS, answers);
    expect(result.score).toBe(4);
    expect(result.total).toBe(6);
    expect(result.pct).toBe(67);
    expect(result.weakTopics).toEqual(['Investing Basics', 'Risk']);
    expect(result.strongTopics).toEqual(['Budgeting', 'Saving', 'Emergency Funds', 'Debt']);
  });

  test('computeLearningGain calculates improvement and mastered topics cleanly', () => {
    const pre = {
      score: 3,
      total: 6,
      pct: 50,
      weakTopics: ['Debt', 'Investing Basics', 'Risk'],
      completedAt: '2026-12-01T00:00:00.000Z',
    };
    const post = {
      score: 5,
      total: 6,
      pct: 83,
      weakTopics: ['Risk'],
      completedAt: '2026-12-18T00:00:00.000Z',
    };

    const gain = computeLearningGain(pre, post);
    expect(gain.hasBoth).toBe(true);
    expect(gain.gainPct).toBe(33);
    expect(gain.improvedTopics).toEqual(['Debt', 'Investing Basics']);
    expect(gain.summaryText).toContain('+33%');

    expect(computeLearningGain(null, null).hasBoth).toBe(false);
    expect(computeLearningGain(pre, null).hasBoth).toBe(false);
  });

  test('gamificationStore.recordAssessmentResult saves pre and post assessments and awards XP', () => {
    const startXp = useGamificationStore.getState().xp;

    useGamificationStore.getState().recordAssessmentResult('pre', 4, 6, ['Debt', 'Risk']);
    const afterPre = useGamificationStore.getState();
    expect(afterPre.preAssessment?.score).toBe(4);
    expect(afterPre.preAssessment?.pct).toBe(67);
    expect(afterPre.preAssessment?.weakTopics).toEqual(['Debt', 'Risk']);
    expect(afterPre.xp).toBe(startXp + 30);

    useGamificationStore.getState().recordAssessmentResult('post', 6, 6, []);
    const afterPost = useGamificationStore.getState();
    expect(afterPost.postAssessment?.score).toBe(6);
    expect(afterPost.postAssessment?.pct).toBe(100);
    expect(afterPost.xp).toBe(startXp + 60);
  });
});
