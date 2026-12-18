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

export interface MonthlyRecapData {
  monthLabel: string;
  totalSpent: number;
  totalIncome: number;
  totalSaved: number;
  prevMonthSpent: number;
  deltaPct: number | null;
  topCategory: { name: string; amount: number } | null;
  txCount: number;
  summaryLine: string;
}

function parseSimpleDate(dateStr: string | undefined): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const [y, m, d] = trimmed.slice(0, 10).split('-').map(Number);
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) return new Date(y, m - 1, d);
  }
  const parsed = Date.parse(trimmed);
  if (!isNaN(parsed)) {
    const d = new Date(parsed);
    if (d.getFullYear() < 2000) d.setFullYear(new Date().getFullYear());
    return d;
  }
  return null;
}

/**
 * Computes a Monthly Recap summary for either the current month (monthOffset = 0)
 * or a previous month (monthOffset = -1 for last month).
 */
export function computeMonthlyRecap(params: {
  loggedExpenses: ReadonlyArray<{
    category: string;
    amount: number;
    date: string;
    type?: 'expense' | 'income';
  }>;
  savingsRecords: ReadonlyArray<{ amount: number; date: string; createdAtISO?: string }>;
  monthOffset?: number;
  currencySymbol: string;
  now?: Date;
}): MonthlyRecapData {
  const { loggedExpenses, savingsRecords, monthOffset = 0, currencySymbol, now = new Date() } = params;
  const targetDate = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
  const prevDate = new Date(targetDate.getFullYear(), targetDate.getMonth() - 1, 1);

  const targetY = targetDate.getFullYear();
  const targetM = targetDate.getMonth();
  const prevY = prevDate.getFullYear();
  const prevM = prevDate.getMonth();

  const monthLabel = targetDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  let totalSpent = 0;
  let totalIncome = 0;
  let prevMonthSpent = 0;
  let txCount = 0;
  const categoryTotals: Record<string, number> = {};

  for (const tx of loggedExpenses) {
    const parsed = parseSimpleDate(tx.date);
    if (!parsed) continue;
    const y = parsed.getFullYear();
    const m = parsed.getMonth();
    const amt = Number(tx.amount || 0);

    if (y === targetY && m === targetM) {
      txCount += 1;
      if (tx.type === 'income') {
        totalIncome += amt;
      } else {
        totalSpent += amt;
        const cat = tx.category || 'Miscellaneous';
        categoryTotals[cat] = (categoryTotals[cat] || 0) + amt;
      }
    } else if (y === prevY && m === prevM && tx.type !== 'income') {
      prevMonthSpent += amt;
    }
  }

  let totalSaved = 0;
  for (const rec of savingsRecords) {
    const parsed = parseSimpleDate(rec.createdAtISO || rec.date);
    if (!parsed) continue;
    if (parsed.getFullYear() === targetY && parsed.getMonth() === targetM) {
      totalSaved += Number(rec.amount || 0);
    }
  }

  let topCategory: { name: string; amount: number } | null = null;
  for (const [name, amount] of Object.entries(categoryTotals)) {
    if (!topCategory || amount > topCategory.amount) {
      topCategory = { name, amount };
    }
  }

  const deltaPct =
    prevMonthSpent > 0 ? Math.round(((totalSpent - prevMonthSpent) / prevMonthSpent) * 100) : null;

  let summaryLine = `No spending logged in ${monthLabel} yet.`;
  if (totalSpent > 0) {
    if (deltaPct !== null && deltaPct < 0) {
      summaryLine = `You spent ${Math.abs(deltaPct)}% less than the month before${totalSaved > 0 ? ` and saved ${currencySymbol}${totalSaved.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : ''}!`;
    } else if (deltaPct !== null && deltaPct > 0) {
      summaryLine = `Spending was ${deltaPct}% higher than the prior month${topCategory ? `, led by ${topCategory.name}` : ''}.`;
    } else if (topCategory) {
      summaryLine = `Top spend was ${topCategory.name} (${currencySymbol}${topCategory.amount.toLocaleString(undefined, { maximumFractionDigits: 0 })}).`;
    }
  } else if (totalSaved > 0) {
    summaryLine = `Great start — ${currencySymbol}${totalSaved.toLocaleString(undefined, { maximumFractionDigits: 0 })} saved in ${monthLabel}!`;
  }

  return {
    monthLabel,
    totalSpent,
    totalIncome,
    totalSaved,
    prevMonthSpent,
    deltaPct,
    topCategory,
    txCount,
    summaryLine,
  };
}
