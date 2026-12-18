export interface BudgetThresholdAlert {
  level: 'warning' | 'exceeded';
  title: string;
  message: string;
}

/**
 * Evaluates whether a newly logged expense crossed the 80% (warning) or 100% (exceeded)
 * allowance threshold. Returns null if no threshold was crossed on this transaction.
 */
export function evaluateBudgetAlert(
  prevSpent: number,
  nextSpent: number,
  budgetLimit: number,
  cycleLabel: string,
  currencySymbol: string
): BudgetThresholdAlert | null {
  if (!Number.isFinite(budgetLimit) || budgetLimit <= 0) return null;
  if (!Number.isFinite(prevSpent) || !Number.isFinite(nextSpent) || nextSpent <= prevSpent) {
    return null;
  }

  const label = cycleLabel ? cycleLabel.toLowerCase() : 'budget';
  const warnThreshold = budgetLimit * 0.8;

  if (prevSpent <= budgetLimit && nextSpent > budgetLimit) {
    const overBy = nextSpent - budgetLimit;
    return {
      level: 'exceeded',
      title: 'Budget Limit Exceeded',
      message: `You are ${currencySymbol}${overBy.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} over your ${label} allowance of ${currencySymbol}${budgetLimit.toLocaleString(undefined, {
        maximumFractionDigits: 2,
      })}.`,
    };
  }

  if (prevSpent < warnThreshold && nextSpent >= warnThreshold && nextSpent <= budgetLimit) {
    const remaining = Math.max(0, budgetLimit - nextSpent);
    const pctUsed = Math.round((nextSpent / budgetLimit) * 100);
    return {
      level: 'warning',
      title: `${pctUsed}% of Allowance Used`,
      message: `Heads up: ${currencySymbol}${remaining.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })} left in your ${label} budget.`,
    };
  }

  return null;
}

export interface SavingsGoalPace {
  remaining: number;
  daysLeft: number;
  dailyNeeded: number;
  weeklyNeeded: number;
  isComplete: boolean;
  isOverdue: boolean;
  targetDateLabel: string | null;
  summaryText: string;
}

function parseGoalTargetDate(targetDateStr: string | undefined, now: Date): Date | null {
  if (!targetDateStr) return null;
  const trimmed = targetDateStr.trim();
  if (!trimmed) return null;

  // Support legacy numeric day offsets stored as strings (e.g. "120")
  if (/^\d+$/.test(trimmed)) {
    const days = parseInt(trimmed, 10);
    if (days > 0) {
      return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
    }
    return null;
  }

  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const [y, m, d] = trimmed.slice(0, 10).split('-').map(Number);
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
      return new Date(y, m - 1, d);
    }
  }

  const parsed = Date.parse(trimmed);
  if (!isNaN(parsed)) {
    return new Date(parsed);
  }
  return null;
}

/**
 * Computes required daily/weekly saving pace and target date status for a Savings Goal.
 */
export function computeSavingsGoalPace(
  targetAmount: number,
  currentSavings: number,
  targetDateStr: string | undefined,
  currencySymbol: string,
  now: Date = new Date()
): SavingsGoalPace {
  const safeTarget = Number.isFinite(targetAmount) ? Math.max(0, targetAmount) : 0;
  const safeCurrent = Number.isFinite(currentSavings) ? Math.max(0, currentSavings) : 0;
  const remaining = Math.max(0, safeTarget - safeCurrent);

  if (safeTarget > 0 && remaining <= 0) {
    return {
      remaining: 0,
      daysLeft: 0,
      dailyNeeded: 0,
      weeklyNeeded: 0,
      isComplete: true,
      isOverdue: false,
      targetDateLabel: null,
      summaryText: 'Goal reached! Great discipline.',
    };
  }

  const parsedTarget = parseGoalTargetDate(targetDateStr, now);
  if (!parsedTarget) {
    return {
      remaining,
      daysLeft: 0,
      dailyNeeded: 0,
      weeklyNeeded: 0,
      isComplete: false,
      isOverdue: false,
      targetDateLabel: null,
      summaryText: `${currencySymbol}${remaining.toLocaleString(undefined, {
        maximumFractionDigits: 2,
      })} left to reach target`,
    };
  }

  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetMidnight = new Date(
    parsedTarget.getFullYear(),
    parsedTarget.getMonth(),
    parsedTarget.getDate()
  ).getTime();
  const diffDays = Math.ceil((targetMidnight - todayMidnight) / 86400000);
  const targetDateLabel = parsedTarget.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: parsedTarget.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });

  if (diffDays <= 0) {
    return {
      remaining,
      daysLeft: 0,
      dailyNeeded: remaining,
      weeklyNeeded: remaining,
      isComplete: false,
      isOverdue: true,
      targetDateLabel,
      summaryText: `Target date (${targetDateLabel}) passed · ${currencySymbol}${remaining.toLocaleString(undefined, {
        maximumFractionDigits: 2,
      })} left`,
    };
  }

  const dailyNeeded = remaining / diffDays;
  const weeklyNeeded = remaining / Math.max(1, diffDays / 7);
  const fmtAmt = (n: number) =>
    `${currencySymbol}${n.toLocaleString(undefined, {
      minimumFractionDigits: n < 100 ? 2 : 0,
      maximumFractionDigits: n < 100 ? 2 : 0,
    })}`;

  return {
    remaining,
    daysLeft: diffDays,
    dailyNeeded,
    weeklyNeeded,
    isComplete: false,
    isOverdue: false,
    targetDateLabel,
    summaryText: `Save ${fmtAmt(dailyNeeded)}/day to hit goal by ${targetDateLabel} (${diffDays}d left)`,
  };
}
