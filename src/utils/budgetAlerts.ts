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

export interface SavingsRateResult {
  hasIncome: boolean;
  income: number;
  expenses: number;
  netSavings: number;
  ratePct: number | null;
  label: string;
}

/**
 * Deterministic Savings Rate calculation:
 *   (Income - Expenses) / Income * 100
 * Safely handles zero, negative, or missing income without NaN/Infinity.
 */
export function computeSavingsRate(income: number, expenses: number): SavingsRateResult {
  const safeIncome = Number.isFinite(income) && income > 0 ? income : 0;
  const safeExpenses = Number.isFinite(expenses) && expenses > 0 ? expenses : 0;
  const netSavings = Math.round((safeIncome - safeExpenses) * 100) / 100;

  if (safeIncome <= 0) {
    return {
      hasIncome: false,
      income: 0,
      expenses: safeExpenses,
      netSavings,
      ratePct: null,
      label: 'Log income to calculate',
    };
  }

  const rawRate = ((safeIncome - safeExpenses) / safeIncome) * 100;
  const ratePct = Math.round(rawRate * 10) / 10;
  const label =
    ratePct >= 20
      ? `${ratePct.toFixed(1)}% (Healthy)`
      : ratePct >= 0
      ? `${ratePct.toFixed(1)}% (Positive)`
      : `${ratePct.toFixed(1)}% (Deficit)`;

  return {
    hasIncome: true,
    income: safeIncome,
    expenses: safeExpenses,
    netSavings,
    ratePct,
    label,
  };
}

export interface MonthlyRecapData {
  monthLabel: string;
  totalSpent: number;
  totalIncome: number;
  totalSaved: number;
  savingsRate: SavingsRateResult;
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
  savingsRecords: ReadonlyArray<{ amount: number; date: string; createdAtISO?: string; source?: string }>;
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
      const amt = Number(rec.amount || 0);
      totalSaved += rec.source === 'withdrawal' ? -amt : amt;
    }
  }
  totalSaved = Math.max(0, totalSaved);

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

  const savingsRate = computeSavingsRate(totalIncome, totalSpent);

  return {
    monthLabel,
    totalSpent,
    totalIncome,
    totalSaved,
    savingsRate,
    prevMonthSpent,
    deltaPct,
    topCategory,
    txCount,
    summaryLine,
  };
}

export interface EmergencyFundPlanInput {
  monthlyEssentialExpenses: number;
  monthsCoverage: number;
  targetMonthsToBuild: number;
  currentSaved?: number;
  plannedMonthlyContribution?: number;
  currencySymbol?: string;
}

export interface EmergencyFundPlanResult {
  isValid: boolean;
  targetAmount: number;
  remainingAmount: number;
  requiredMonthly: number;
  requiredWeekly: number;
  requiredDaily: number;
  targetDateISO: string;
  feasibility: {
    hasPlan: boolean;
    isFeasible: boolean;
    plannedMonthly: number;
    shortfallPerMonth: number;
    projectedMonths: number | null;
    feedbackText: string;
  };
}

/**
 * Phase 4 Deterministic Emergency Fund & Savings Goal Feasibility Calculator.
 * Example: ₱5,000 essential monthly expenses × 3 months = ₱15,000 target;
 *          built over 6 months -> ₱2,500/month required.
 */
export function calculateEmergencyFundPlan(
  input: EmergencyFundPlanInput,
  now: Date = new Date()
): EmergencyFundPlanResult {
  const sym = input.currencySymbol || '₱';
  const monthly = Number.isFinite(input.monthlyEssentialExpenses)
    ? Math.max(0, input.monthlyEssentialExpenses)
    : 0;
  const coverage = Number.isFinite(input.monthsCoverage)
    ? Math.max(1, Math.round(input.monthsCoverage))
    : 3;
  const buildMonths = Number.isFinite(input.targetMonthsToBuild)
    ? Math.max(1, Math.round(input.targetMonthsToBuild))
    : 6;
  const currentSaved = Number.isFinite(input.currentSaved)
    ? Math.max(0, input.currentSaved ?? 0)
    : 0;
  const planned = Number.isFinite(input.plannedMonthlyContribution)
    ? Math.max(0, input.plannedMonthlyContribution ?? 0)
    : 0;

  const targetDateObj = new Date(now.getFullYear(), now.getMonth() + buildMonths, now.getDate());
  const y = targetDateObj.getFullYear();
  const m = String(targetDateObj.getMonth() + 1).padStart(2, '0');
  const d = String(targetDateObj.getDate()).padStart(2, '0');
  const targetDateISO = `${y}-${m}-${d}`;

  if (monthly <= 0) {
    return {
      isValid: false,
      targetAmount: 0,
      remainingAmount: 0,
      requiredMonthly: 0,
      requiredWeekly: 0,
      requiredDaily: 0,
      targetDateISO,
      feasibility: {
        hasPlan: false,
        isFeasible: false,
        plannedMonthly: planned,
        shortfallPerMonth: 0,
        projectedMonths: null,
        feedbackText: 'Enter your monthly essential expenses to calculate your emergency fund target.',
      },
    };
  }

  const targetAmount = Math.round(monthly * coverage * 100) / 100;
  const remainingAmount = Math.round(Math.max(0, targetAmount - currentSaved) * 100) / 100;
  const requiredMonthly = Math.round((remainingAmount / buildMonths) * 100) / 100;
  const requiredWeekly = Math.round((remainingAmount / (buildMonths * (52 / 12))) * 100) / 100;
  const requiredDaily = Math.round((remainingAmount / (buildMonths * 30)) * 100) / 100;

  const fmt = (n: number) =>
    `${sym}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  if (remainingAmount <= 0) {
    return {
      isValid: true,
      targetAmount,
      remainingAmount: 0,
      requiredMonthly: 0,
      requiredWeekly: 0,
      requiredDaily: 0,
      targetDateISO,
      feasibility: {
        hasPlan: true,
        isFeasible: true,
        plannedMonthly: planned,
        shortfallPerMonth: 0,
        projectedMonths: 0,
        feedbackText: 'Your current savings already cover this emergency fund target!',
      },
    };
  }

  if (planned <= 0) {
    return {
      isValid: true,
      targetAmount,
      remainingAmount,
      requiredMonthly,
      requiredWeekly,
      requiredDaily,
      targetDateISO,
      feasibility: {
        hasPlan: false,
        isFeasible: true,
        plannedMonthly: 0,
        shortfallPerMonth: 0,
        projectedMonths: buildMonths,
        feedbackText: `Set aside ${fmt(requiredMonthly)}/month (${fmt(requiredWeekly)}/week) to hit ${fmt(targetAmount)} in ${buildMonths} months.`,
      },
    };
  }

  const projectedMonths = Math.ceil(remainingAmount / planned);
  const shortfallPerMonth = Math.round(Math.max(0, requiredMonthly - planned) * 100) / 100;
  const isFeasible = planned + 0.005 >= requiredMonthly;

  const feedbackText = isFeasible
    ? `Achievable! At ${fmt(planned)}/mo you will reach ${fmt(targetAmount)} in about ${projectedMonths} ${projectedMonths === 1 ? 'month' : 'months'}.`
    : `Short by ${fmt(shortfallPerMonth)}/mo for a ${buildMonths}-month target. You can increase savings to ${fmt(requiredMonthly)}/mo or extend the timeline to ~${projectedMonths} months.`;

  return {
    isValid: true,
    targetAmount,
    remainingAmount,
    requiredMonthly,
    requiredWeekly,
    requiredDaily,
    targetDateISO,
    feasibility: {
      hasPlan: true,
      isFeasible,
      plannedMonthly: planned,
      shortfallPerMonth,
      projectedMonths,
      feedbackText,
    },
  };
}
