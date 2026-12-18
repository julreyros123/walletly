import type { QuizQuestion } from './curriculum';

export type LiteracyTopic =
  | 'Budgeting'
  | 'Saving'
  | 'Emergency Funds'
  | 'Debt'
  | 'Investing Basics'
  | 'Risk';

export interface AssessmentQuestion extends QuizQuestion {
  topic: LiteracyTopic;
}

export interface StoredAssessmentResult {
  score: number;
  total: number;
  pct: number;
  weakTopics: string[];
  completedAt: string;
}

export const PRE_ASSESSMENT_QUESTIONS: AssessmentQuestion[] = [
  {
    id: 'pre_budget_1',
    topic: 'Budgeting',
    question:
      'Your monthly allowance is ₱4,000 and you have already spent ₱3,400. What is your budget utilization?',
    options: ['65%', '85%', '95%', '115%'],
    correctAnswer: 1,
    explanation:
      'Budget utilization = Expenses ÷ Budget × 100. ₱3,400 ÷ ₱4,000 × 100 = 85% (Warning zone: 80%–100%).',
  },
  {
    id: 'pre_saving_1',
    topic: 'Saving',
    question:
      'If you earn ₱5,000 this month and spend ₱4,000, what is your savings rate?',
    options: ['10%', '20%', '25%', '80%'],
    correctAnswer: 1,
    explanation:
      'Savings rate = (Income − Expenses) ÷ Income × 100 = (₱5,000 − ₱4,000) ÷ ₱5,000 × 100 = 20%.',
  },
  {
    id: 'pre_efund_1',
    topic: 'Emergency Funds',
    question:
      'If your essential monthly expenses are ₱5,000, what is a standard 3-month emergency fund target?',
    options: ['₱5,000', '₱10,000', '₱15,000', '₱30,000'],
    correctAnswer: 2,
    explanation:
      'Multiply essential monthly expenses by 3 months: ₱5,000 × 3 = ₱15,000 to cover unexpected gaps.',
  },
  {
    id: 'pre_debt_1',
    topic: 'Debt',
    question:
      'Which approach reduces the total interest you pay when clearing multiple debts?',
    options: [
      'Paying only the minimum on every balance forever',
      'Paying extra on the highest-interest debt first while paying minimums on others',
      'Ignoring smaller bills until next semester',
      'Borrowing from a higher-interest loan to pay a lower-interest one',
    ],
    correctAnswer: 1,
    explanation:
      'The debt avalanche method targets the highest interest rate first, minimizing total interest paid over time.',
  },
  {
    id: 'pre_invest_1',
    topic: 'Investing Basics',
    question:
      'Before setting money aside for investing, what should a responsible student budget verify first?',
    options: [
      'That spending is safely within budget with essential needs covered',
      'That a stock went up yesterday',
      'That you borrowed extra allowance from friends',
      'That you skipped tracking daily expenses',
    ],
    correctAnswer: 0,
    explanation:
      'Only surplus funds left after covering essential expenses and keeping budget utilization safe should be allocated to investing.',
  },
  {
    id: 'pre_risk_1',
    topic: 'Risk',
    question:
      'Why do investors spread money across different companies or asset types (diversification)?',
    options: [
      'To guarantee zero losses forever',
      'To reduce the impact if any single company drops sharply',
      'To double returns every single week',
      'To avoid keeping track of prices',
    ],
    correctAnswer: 1,
    explanation:
      'Diversification lowers single-asset risk: if one holding drops, other holdings can cushion the portfolio. No investment guarantees zero loss.',
  },
];

export const POST_ASSESSMENT_QUESTIONS: AssessmentQuestion[] = [
  {
    id: 'post_budget_1',
    topic: 'Budgeting',
    question:
      'Your weekly budget is ₱1,000 and you have spent ₱1,050. How should CBudget classify your status?',
    options: ['Within Budget', 'Warning', 'Overspending', 'Savings Surplus'],
    correctAnswer: 2,
    explanation:
      'Spending ₱1,050 against a ₱1,000 budget is 105% utilization, which exceeds 100% and triggers Overspending.',
  },
  {
    id: 'post_saving_1',
    topic: 'Saving',
    question:
      'You want to save ₱12,000 in 6 months starting from ₱0. How much must you save per month on average?',
    options: ['₱1,000/month', '₱1,500/month', '₱2,000/month', '₱2,500/month'],
    correctAnswer: 2,
    explanation:
      'Required monthly contribution = Target ÷ Months = ₱12,000 ÷ 6 = ₱2,000 per month.',
  },
  {
    id: 'post_efund_1',
    topic: 'Emergency Funds',
    question:
      'What is the main purpose of keeping an emergency fund separate from daily spending money?',
    options: [
      'To fund impulse weekend shopping',
      'To cover unexpected urgent costs without going into debt',
      'To speculate on high-volatility stocks',
      'To avoid ever setting a monthly budget',
    ],
    correctAnswer: 1,
    explanation:
      'An emergency fund acts as a liquid safety buffer for genuine unexpected needs (medical, urgent travel, sudden income loss).',
  },
  {
    id: 'post_debt_1',
    topic: 'Debt',
    question:
      'What happens when you repeatedly pay only the minimum due on a high-interest credit balance?',
    options: [
      'The interest rate automatically drops to 0%',
      'Unpaid principal keeps accruing interest, making the purchase cost much more',
      'The debt disappears after 30 days',
      'Your savings rate increases automatically',
    ],
    correctAnswer: 1,
    explanation:
      'Compounding interest on remaining unpaid balances steadily grows the total repayment cost unless you pay above the minimum.',
  },
  {
    id: 'post_invest_1',
    topic: 'Investing Basics',
    question:
      'Using the 20% rule on ₱2,000 of remaining safe budget, how much is the maximum suggested practice allocation?',
    options: ['₱200', '₱400', '₱1,000', '₱2,000'],
    correctAnswer: 1,
    explanation:
      '20% of ₱2,000 remaining safe budget = ₱400, preserving 80% (₱1,600) as a buffer for remaining expenses and savings.',
  },
  {
    id: 'post_risk_1',
    topic: 'Risk',
    question:
      'Which statement is most accurate about simulated investment returns in Invest Lab?',
    options: [
      'Past simulated gains guarantee future real-world profits',
      'Higher potential return usually comes with higher volatility and risk of loss',
      'Aggressive assets never go down in value',
      'Real-money trading has no fees or losses',
    ],
    correctAnswer: 1,
    explanation:
      'All real markets carry risk and volatility. Simulated replays teach concepts without guaranteeing real-world investment results.',
  },
];

export function evaluateAssessmentResults(
  questions: readonly AssessmentQuestion[],
  answers: ReadonlyArray<{ questionId: string; isCorrect: boolean }>
): {
  score: number;
  total: number;
  pct: number;
  weakTopics: LiteracyTopic[];
  strongTopics: LiteracyTopic[];
} {
  const total = questions.length;
  const answerMap = new Map(answers.map((a) => [a.questionId, a.isCorrect]));
  const weakSet = new Set<LiteracyTopic>();
  const strongSet = new Set<LiteracyTopic>();
  let score = 0;

  for (const q of questions) {
    const correct = answerMap.get(q.id) === true;
    if (correct) {
      score += 1;
      strongSet.add(q.topic);
    } else {
      weakSet.add(q.topic);
    }
  }

  // If a topic had both a right and wrong answer, treat it as needing review
  for (const w of weakSet) {
    strongSet.delete(w);
  }

  const pct = total > 0 ? Math.round((score / total) * 100) : 0;

  return {
    score,
    total,
    pct,
    weakTopics: Array.from(weakSet),
    strongTopics: Array.from(strongSet),
  };
}

export function computeLearningGain(
  pre: StoredAssessmentResult | null | undefined,
  post: StoredAssessmentResult | null | undefined
): {
  hasBoth: boolean;
  gainPct: number | null;
  improvedTopics: string[];
  summaryText: string;
} {
  if (!pre || !post) {
    return {
      hasBoth: false,
      gainPct: null,
      improvedTopics: [],
      summaryText: pre
        ? 'Complete the Post-Test after finishing lessons to measure your learning improvement.'
        : 'Take the 6-question Pre-Test first to measure your starting baseline.',
    };
  }

  const gainPct = post.pct - pre.pct;
  const postWeak = new Set(post.weakTopics);
  const improvedTopics = pre.weakTopics.filter((t) => !postWeak.has(t));

  let summaryText = `Baseline ${pre.pct}% → Post-Test ${post.pct}%`;
  if (gainPct > 0) {
    summaryText = `+${gainPct}% improvement (${pre.pct}% → ${post.pct}%)${
      improvedTopics.length > 0 ? ` · Mastered: ${improvedTopics.join(', ')}` : ''
    }`;
  } else if (gainPct === 0) {
    summaryText = `Consistent score at ${post.pct}% — review any remaining weak topics to push higher.`;
  } else {
    summaryText = `${pre.pct}% → ${post.pct}% (${gainPct}%) — revisit the flagged lessons and try again.`;
  }

  return {
    hasBoth: true,
    gainPct,
    improvedTopics,
    summaryText,
  };
}
