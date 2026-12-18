/**
 * CBudget Rule-Based Personal Financial Decision Support Engine (RB-PFDSE)
 *
 * Implements the deterministic, threshold-based IF-THEN production rules and
 * mathematical equations specified in Section 2.3.2 of the CBudget system design:
 *  - Equation 1 & Algorithm 1: Overspending Detection & 3-State Classification
 *  - Equation 2 & Algorithm 2: Gated Investment Allocation (default P = 20%)
 *  - Equation 3: Category Spending Share Function
 *  - Finnhub Market-Data Investment Matching (price <= IA)
 *  - Equation 4: Simulated Investment Value Function (historical % change replay)
 */

export const BUDGET_WARNING_THRESHOLD_PCT = 80;
export const DEFAULT_INVESTMENT_ALLOCATION_RATE = 0.2;
export const CATEGORY_SPIKE_THRESHOLD_PCT = 25;
export const CATEGORY_SPIKE_MIN_DELTA = 50;

export const BUDGET_STATUS = {
  WITHIN_BUDGET: 'Within Budget',
  WARNING: 'Warning',
  OVERSPENDING: 'Overspending',
  INVALID: 'Set a valid budget',
} as const;

export type BudgetClassificationStatus =
  (typeof BUDGET_STATUS)[keyof typeof BUDGET_STATUS];

export type RecommendationActionType = 'invest' | 'no_investment';

export interface BudgetEvaluationResult {
  isValidBudget: boolean;
  budget: number;
  totalExpenses: number;
  remainingBudget: number;
  budgetUtilization: number;
  status: BudgetClassificationStatus;
  alertMessage: string;
}

export interface InvestmentAllocationResult {
  status: BudgetClassificationStatus;
  remainingBudget: number;
  allocationRate: number;
  recommendedAllocation: number;
  recommendationType: RecommendationActionType;
  isGated: boolean;
  message: string;
}

export interface CategoryExpenseInput {
  category: string;
  amount: number;
  type?: 'expense' | 'income';
}

export interface CategoryShareSummary {
  category: string;
  amount: number;
  sharePercent: number;
  limit?: number;
  utilizationPercent?: number;
  status: BudgetClassificationStatus;
}

export interface MatchableAsset {
  ticker: string;
  name: string;
  price: number;
  change: number;
  riskProfile: 'Conservative' | 'Moderate' | 'Aggressive';
}

export interface InvestmentMatchResult {
  isGated: boolean;
  recommendedAllocation: number;
  matchedAssets: MatchableAsset[];
  closestMatch: MatchableAsset | null;
  summaryLabel: string;
}

export interface SimulatedReplayStep {
  day: number;
  pctChange: number | null;
  simulatedPrice: number;
  value: number;
  gainLoss: number;
}

export interface SimulatedReplayResult {
  initialInvestment: number;
  startingPrice: number;
  shares: number;
  days: number;
  finalPrice: number;
  finalValue: number;
  totalGainLoss: number;
  totalReturnPct: number;
  steps: SimulatedReplayStep[];
}

export interface DecisionSupportSummary {
  evaluation: BudgetEvaluationResult;
  allocation: InvestmentAllocationResult;
  matching: InvestmentMatchResult;
}

function roundToTwo(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Equation 1 & Algorithm 1: Overspending Detection Algorithm
 *
 * Evaluates recorded expenses against user-allocated budget B:
 *  - If B <= 0 -> "Set a valid budget"
 *  - Rule 1: If TE > B -> "Overspending"
 *  - Rule 2: Else if BU >= 80% (and TE <= B) -> "Warning"
 *  - Rule 3: Else (BU < 80%) -> "Within Budget"
 */
export function evaluateBudget(
  budget: number,
  expensesInput: number | readonly number[],
  currencySymbol = '₱'
): BudgetEvaluationResult {
  const rawTotal = Array.isArray(expensesInput)
    ? expensesInput.reduce(
        (sum, val) => sum + (Number.isFinite(val) && val > 0 ? val : 0),
        0
      )
    : typeof expensesInput === 'number' && Number.isFinite(expensesInput) && expensesInput > 0
    ? expensesInput
    : 0;

  const totalExpenses = roundToTwo(rawTotal);

  if (!Number.isFinite(budget) || budget <= 0) {
    return {
      isValidBudget: false,
      budget: 0,
      totalExpenses,
      remainingBudget: 0,
      budgetUtilization: 0,
      status: BUDGET_STATUS.INVALID,
      alertMessage: 'Set a valid budget to classify your spending status.',
    };
  }

  const cleanBudget = roundToTwo(budget);
  const remainingBudget = roundToTwo(cleanBudget - totalExpenses);
  const budgetUtilization = roundToTwo((totalExpenses / cleanBudget) * 100);

  if (totalExpenses > cleanBudget) {
    const overAmount = roundToTwo(totalExpenses - cleanBudget);
    return {
      isValidBudget: true,
      budget: cleanBudget,
      totalExpenses,
      remainingBudget,
      budgetUtilization,
      status: BUDGET_STATUS.OVERSPENDING,
      alertMessage: `Overspending detected: Exceeded budget by ${currencySymbol}${overAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (${budgetUtilization.toFixed(1)}%).`,
    };
  }

  if (budgetUtilization >= BUDGET_WARNING_THRESHOLD_PCT) {
    return {
      isValidBudget: true,
      budget: cleanBudget,
      totalExpenses,
      remainingBudget,
      budgetUtilization,
      status: BUDGET_STATUS.WARNING,
      alertMessage: `Budget warning: You have used ${budgetUtilization.toFixed(1)}% of your budget (${currencySymbol}${remainingBudget.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} left).`,
    };
  }

  return {
    isValidBudget: true,
    budget: cleanBudget,
    totalExpenses,
    remainingBudget,
    budgetUtilization,
    status: BUDGET_STATUS.WITHIN_BUDGET,
    alertMessage: `Within budget: ${budgetUtilization.toFixed(1)}% used with ${currencySymbol}${remainingBudget.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} remaining.`,
  };
}

/**
 * Equation 2 & Algorithm 2: Investment Allocation Algorithm
 *
 * Gated rule-based investment allocation:
 *  - Rule 4: If Status === "Within Budget", IA = RB * P (default P = 0.20)
 *  - Rule 5: If Status === "Warning" or "Overspending" (or invalid), IA = 0
 */
export function computeInvestmentAllocation(
  status: BudgetClassificationStatus,
  remainingBudget: number,
  allocationRate: number = DEFAULT_INVESTMENT_ALLOCATION_RATE,
  currencySymbol = '₱'
): InvestmentAllocationResult {
  const safeRate =
    Number.isFinite(allocationRate) && allocationRate > 0 && allocationRate <= 1
      ? allocationRate
      : DEFAULT_INVESTMENT_ALLOCATION_RATE;
  const safeRemaining = Number.isFinite(remainingBudget) ? roundToTwo(remainingBudget) : 0;

  if (status === BUDGET_STATUS.WITHIN_BUDGET && safeRemaining > 0) {
    const recommendedAllocation = roundToTwo(safeRemaining * safeRate);
    return {
      status,
      remainingBudget: safeRemaining,
      allocationRate: safeRate,
      recommendedAllocation,
      recommendationType: 'invest',
      isGated: false,
      message: `You have ${currencySymbol}${recommendedAllocation.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} available to invest this period.`,
    };
  }

  let message = 'Focus on reducing overspending before investing.';
  if (status === BUDGET_STATUS.WARNING) {
    message =
      'Near your budget limit (80%+ used). Hold off on investing to protect your remaining allowance.';
  } else if (status === BUDGET_STATUS.INVALID) {
    message = 'Set a valid budget first to unlock rule-based investment guidance.';
  } else if (status === BUDGET_STATUS.WITHIN_BUDGET && safeRemaining <= 0) {
    message = 'No remaining budget left to allocate for investment this period.';
  }

  return {
    status,
    remainingBudget: safeRemaining,
    allocationRate: safeRate,
    recommendedAllocation: 0,
    recommendationType: 'no_investment',
    isGated: true,
    message,
  };
}

/**
 * Equation 3: Category Spending Share Function
 *
 * Computes C_k = sum(E_i in category k) and Share_k = (C_k / TE) * 100,
 * plus per-category rule-based status when category limits are configured.
 */
export function computeCategoryShares(
  records: readonly CategoryExpenseInput[],
  categoryLimits: Record<string, number> = {},
  currencySymbol = '₱'
): { totalExpenses: number; categories: CategoryShareSummary[] } {
  const categoryTotals: Record<string, number> = {};

  for (const item of records) {
    if (item.type === 'income') continue;
    if (!Number.isFinite(item.amount) || item.amount <= 0) continue;
    const cat = item.category?.trim() || 'Others';
    categoryTotals[cat] = (categoryTotals[cat] || 0) + item.amount;
  }

  const totalExpenses = roundToTwo(
    Object.values(categoryTotals).reduce((sum, val) => sum + val, 0)
  );

  const categories: CategoryShareSummary[] = Object.entries(categoryTotals)
    .map(([category, rawAmount]) => {
      const amount = roundToTwo(rawAmount);
      const sharePercent = totalExpenses > 0 ? roundToTwo((amount / totalExpenses) * 100) : 0;
      const limit = categoryLimits[category];

      if (typeof limit === 'number' && limit > 0) {
        const evalRes = evaluateBudget(limit, amount, currencySymbol);
        return {
          category,
          amount,
          sharePercent,
          limit,
          utilizationPercent: evalRes.budgetUtilization,
          status: evalRes.status,
        };
      }

      return {
        category,
        amount,
        sharePercent,
        status: BUDGET_STATUS.WITHIN_BUDGET,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  return { totalExpenses, categories };
}

/**
 * Section 2.3.2.4 & Table 5: Finnhub Market-Data Investment Matching
 *
 * Matches instruments whose current price per share (in active currency / PHP)
 * is <= recommendedAllocation IA, sorted with closest match <= IA first.
 */
export function matchAffordableInvestments(
  status: BudgetClassificationStatus,
  recommendedAllocation: number,
  assets: readonly MatchableAsset[],
  currencySymbol = '₱'
): InvestmentMatchResult {
  if (status !== BUDGET_STATUS.WITHIN_BUDGET || recommendedAllocation <= 0) {
    return {
      isGated: true,
      recommendedAllocation: 0,
      matchedAssets: [],
      closestMatch: null,
      summaryLabel: 'None (gated)',
    };
  }

  const validAssets = assets.filter((a) => Number.isFinite(a.price) && a.price > 0);
  const affordable = validAssets
    .filter((a) => a.price <= recommendedAllocation)
    .sort((a, b) => b.price - a.price);

  const closestMatch = affordable.length > 0 ? affordable[0] : null;

  if (closestMatch) {
    return {
      isGated: false,
      recommendedAllocation,
      matchedAssets: affordable,
      closestMatch,
      summaryLabel: `${closestMatch.ticker} (${currencySymbol}${closestMatch.price.toFixed(2)}) ≤ ${currencySymbol}${recommendedAllocation.toFixed(2)}`,
    };
  }

  return {
    isGated: false,
    recommendedAllocation,
    matchedAssets: [],
    closestMatch: null,
    summaryLabel: `Fractional shares available up to ${currencySymbol}${recommendedAllocation.toFixed(2)}`,
  };
}

/**
 * Equation 4: Simulated Investment Value Function
 *
 * Replays chronological daily % changes r_t from Finnhub / SQLite:
 *  N = I_0 / P_0
 *  P_t = P_(t-1) * (1 + r_t)
 *  V_t = N * P_t
 *  GL_t = V_t - I_0
 */
export function simulateInvestmentReplay(
  initialInvestment: number,
  startingPrice: number,
  dailyPctChanges: readonly number[],
  days?: number
): SimulatedReplayResult {
  if (
    !Number.isFinite(initialInvestment) ||
    initialInvestment <= 0 ||
    !Number.isFinite(startingPrice) ||
    startingPrice <= 0
  ) {
    return {
      initialInvestment: 0,
      startingPrice: 0,
      shares: 0,
      days: 0,
      finalPrice: 0,
      finalValue: 0,
      totalGainLoss: 0,
      totalReturnPct: 0,
      steps: [],
    };
  }

  const cleanChanges =
    dailyPctChanges.length > 0
      ? dailyPctChanges.filter((c) => Number.isFinite(c))
      : [2.0, -1.5, 3.0, -4.5, -1.0];

  const effectiveChanges = cleanChanges.length > 0 ? cleanChanges : [0];
  const totalDays =
    typeof days === 'number' && days > 0 ? Math.floor(days) : effectiveChanges.length;

  const shares = initialInvestment / startingPrice;
  const steps: SimulatedReplayStep[] = [
    {
      day: 0,
      pctChange: null,
      simulatedPrice: roundToTwo(startingPrice),
      value: roundToTwo(initialInvestment),
      gainLoss: 0,
    },
  ];

  let runningPrice = startingPrice;

  for (let t = 1; t <= totalDays; t++) {
    const pct = effectiveChanges[(t - 1) % effectiveChanges.length];
    const r = pct / 100;
    runningPrice = Math.max(0.01, runningPrice * (1 + r));
    const currentValue = shares * runningPrice;
    const gainLoss = currentValue - initialInvestment;

    steps.push({
      day: t,
      pctChange: roundToTwo(pct),
      simulatedPrice: roundToTwo(runningPrice),
      value: roundToTwo(currentValue),
      gainLoss: roundToTwo(gainLoss),
    });
  }

  const lastStep = steps[steps.length - 1];
  const totalReturnPct = roundToTwo((lastStep.gainLoss / initialInvestment) * 100);

  return {
    initialInvestment: roundToTwo(initialInvestment),
    startingPrice: roundToTwo(startingPrice),
    shares: Math.round((shares + Number.EPSILON) * 10000) / 10000,
    days: totalDays,
    finalPrice: lastStep.simulatedPrice,
    finalValue: lastStep.value,
    totalGainLoss: lastStep.gainLoss,
    totalReturnPct,
    steps,
  };
}

/**
 * Convenience pipeline combining Equation 1, Equation 2, and Finnhub Matching.
 */
export function runDecisionSupportEngine(params: {
  budget: number;
  expenses: number | readonly number[];
  assets?: readonly MatchableAsset[];
  allocationRate?: number;
  currencySymbol?: string;
}): DecisionSupportSummary {
  const symbol = params.currencySymbol || '₱';
  const evaluation = evaluateBudget(params.budget, params.expenses, symbol);
  const allocation = computeInvestmentAllocation(
    evaluation.status,
    evaluation.remainingBudget,
    params.allocationRate ?? DEFAULT_INVESTMENT_ALLOCATION_RATE,
    symbol
  );
  const matching = matchAffordableInvestments(
    evaluation.status,
    allocation.recommendedAllocation,
    params.assets ?? [],
    symbol
  );

  return { evaluation, allocation, matching };
}

export type RecommendationSeverity = 'danger' | 'warning' | 'positive' | 'info';

export interface ExplainableRecommendation {
  id: string;
  severity: RecommendationSeverity;
  title: string;
  /** Exact deterministic rule condition that triggered this recommendation. */
  triggerRule: string;
  /** Concrete amount, percentage, or period comparison backing the rule. */
  metricText: string;
  /** Practical, plain-English next step (non-AI, student-friendly). */
  suggestion: string;
}

export interface RecurringRuleInput {
  amount: number;
  type: 'income' | 'expense';
  frequency: 'daily' | 'weekly' | 'monthly';
  isActive: boolean;
}

export interface GoalRuleInput {
  id: string;
  name: string;
  targetAmount: number;
  currentSavings: number;
  targetDate?: string;
}

export interface ExplainableRulesInput {
  budget: number;
  spent: number;
  currencySymbol?: string;
  currentCategoryTotals?: Readonly<Record<string, number>>;
  previousCategoryTotals?: Readonly<Record<string, number>>;
  recurringSchedules?: readonly RecurringRuleInput[];
  savingsGoals?: readonly GoalRuleInput[];
  allocationRate?: number;
  now?: Date;
}

function normalizeToMonthly(amount: number, frequency: 'daily' | 'weekly' | 'monthly'): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  if (frequency === 'daily') return amount * 30;
  if (frequency === 'weekly') return amount * (52 / 12);
  return amount;
}

function parseRuleTargetDate(targetDateStr: string | undefined, now: Date): Date | null {
  if (!targetDateStr) return null;
  const trimmed = targetDateStr.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const days = parseInt(trimmed, 10);
    return days > 0 ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + days) : null;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const [y, m, d] = trimmed.slice(0, 10).split('-').map(Number);
    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) return new Date(y, m - 1, d);
  }
  const parsed = Date.parse(trimmed);
  return !isNaN(parsed) ? new Date(parsed) : null;
}

/**
 * Generates deterministic, transparent, rule-based recommendations across:
 *  1. Budget utilization (>= 100% Overspending, 80%–<100% Warning, < 80% Within Budget)
 *  2. Category spending spikes vs. previous comparable period (>= +25% & >= min delta)
 *  3. Recurring surplus detection (active recurring income > recurring expenses when budget is safe)
 *  4. Savings goal schedule checks (overdue or high monthly requirement)
 *  5. Gated investment allocation eligibility (only when Within Budget)
 */
export function generateExplainableRecommendations(
  input: ExplainableRulesInput
): ExplainableRecommendation[] {
  const sym = input.currencySymbol || '₱';
  const now = input.now ?? new Date();
  const fmt = (n: number) =>
    `${sym}${Math.abs(n).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const evaluation = evaluateBudget(input.budget, input.spent, sym);
  const allocation = computeInvestmentAllocation(
    evaluation.status,
    evaluation.remainingBudget,
    input.allocationRate ?? DEFAULT_INVESTMENT_ALLOCATION_RATE,
    sym
  );

  const recommendations: ExplainableRecommendation[] = [];

  // Rule 1 & 2: Budget Utilization Thresholds
  if (evaluation.isValidBudget) {
    if (evaluation.status === BUDGET_STATUS.OVERSPENDING || evaluation.budgetUtilization >= 100) {
      const overBy = Math.max(0, evaluation.totalExpenses - evaluation.budget);
      recommendations.push({
        id: 'budget_overspending',
        severity: 'danger',
        title: 'Budget Exceeded',
        triggerRule: 'Rule: Budget utilization ≥ 100% (or expenses > budget)',
        metricText:
          overBy > 0
            ? `${evaluation.budgetUtilization.toFixed(1)}% used (${fmt(overBy)} over ${fmt(evaluation.budget)})`
            : `100.0% of ${fmt(evaluation.budget)} used`,
        suggestion:
          'Pause non-essential purchases and hold off on investment allocations until your next allowance cycle.',
      });
    } else if (evaluation.status === BUDGET_STATUS.WARNING) {
      recommendations.push({
        id: 'budget_warning',
        severity: 'warning',
        title: 'Approaching Budget Limit',
        triggerRule: `Rule: Budget utilization between ${BUDGET_WARNING_THRESHOLD_PCT}% and 100%`,
        metricText: `${evaluation.budgetUtilization.toFixed(1)}% used · ${fmt(evaluation.remainingBudget)} left`,
        suggestion:
          'Limit discretionary spending for the rest of this cycle and keep your remaining allowance as a safety buffer.',
      });
    }
  }

  // Rule 3: Category Spending Spike vs. Previous Comparable Period
  if (input.currentCategoryTotals && input.previousCategoryTotals) {
    let biggestSpike: {
      category: string;
      current: number;
      previous: number;
      increasePct: number;
      delta: number;
    } | null = null;

    for (const [category, currentRaw] of Object.entries(input.currentCategoryTotals)) {
      const current = Number.isFinite(currentRaw) && currentRaw > 0 ? currentRaw : 0;
      const prevRaw = input.previousCategoryTotals[category] ?? 0;
      const previous = Number.isFinite(prevRaw) && prevRaw > 0 ? prevRaw : 0;
      if (previous <= 0 || current <= previous) continue;

      const delta = roundToTwo(current - previous);
      const increasePct = Math.round((delta / previous) * 100);
      if (
        increasePct >= CATEGORY_SPIKE_THRESHOLD_PCT &&
        delta >= CATEGORY_SPIKE_MIN_DELTA &&
        (!biggestSpike || delta > biggestSpike.delta)
      ) {
        biggestSpike = { category, current, previous, increasePct, delta };
      }
    }

    if (biggestSpike) {
      recommendations.push({
        id: `category_spike_${biggestSpike.category.toLowerCase()}`,
        severity: 'warning',
        title: `${biggestSpike.category} Spending Up ${biggestSpike.increasePct}%`,
        triggerRule: `Rule: Category spend ≥ +${CATEGORY_SPIKE_THRESHOLD_PCT}% vs. previous period`,
        metricText: `${fmt(biggestSpike.current)} now vs. ${fmt(biggestSpike.previous)} prior (+${fmt(biggestSpike.delta)})`,
        suggestion: `Review recent ${biggestSpike.category} expenses or set a category spending cap in Budget.`,
      });
    }
  }

  // Rule 4: Recurring Surplus Detection (subject to budget safety)
  const activeRecurring = (input.recurringSchedules ?? []).filter((s) => s.isActive);
  if (activeRecurring.length > 0) {
    const monthlyIncome = roundToTwo(
      activeRecurring
        .filter((s) => s.type === 'income')
        .reduce((sum, s) => sum + normalizeToMonthly(s.amount, s.frequency), 0)
    );
    const monthlyExpenses = roundToTwo(
      activeRecurring
        .filter((s) => s.type === 'expense')
        .reduce((sum, s) => sum + normalizeToMonthly(s.amount, s.frequency), 0)
    );
    const monthlySurplus = roundToTwo(monthlyIncome - monthlyExpenses);
    const isBudgetSafe =
      !evaluation.isValidBudget || evaluation.status === BUDGET_STATUS.WITHIN_BUDGET;

    if (monthlySurplus > 0 && isBudgetSafe) {
      const suggestedGoalDeposit = roundToTwo(monthlySurplus * 0.2);
      recommendations.push({
        id: 'recurring_surplus',
        severity: 'positive',
        title: 'Recurring Monthly Surplus',
        triggerRule: 'Rule: Active recurring income > recurring expenses & budget within limits',
        metricText: `${fmt(monthlySurplus)}/mo estimated surplus (${fmt(monthlyIncome)} in − ${fmt(monthlyExpenses)} scheduled out)`,
        suggestion: `Consider putting ${fmt(suggestedGoalDeposit)}/mo (20% of surplus) toward a new or existing savings goal.`,
      });
    }
  }

  // Rule 5: Savings Goal Behind Schedule / Overdue
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  for (const goal of input.savingsGoals ?? []) {
    const target = Number.isFinite(goal.targetAmount) ? Math.max(0, goal.targetAmount) : 0;
    const saved = Number.isFinite(goal.currentSavings) ? Math.max(0, goal.currentSavings) : 0;
    const remaining = roundToTwo(Math.max(0, target - saved));
    if (target <= 0 || remaining <= 0) continue;

    const targetDate = parseRuleTargetDate(goal.targetDate, now);
    if (!targetDate) continue;

    const targetMidnight = new Date(
      targetDate.getFullYear(),
      targetDate.getMonth(),
      targetDate.getDate()
    ).getTime();
    const daysLeft = Math.ceil((targetMidnight - todayMidnight) / 86400000);
    const monthsLeft = Math.max(1, daysLeft / 30);
    const requiredMonthly = roundToTwo(remaining / monthsLeft);

    const isOverdue = daysLeft <= 0;
    const progressPct = (saved / target) * 100;
    const isUrgentNearDeadline = daysLeft > 0 && daysLeft <= 30 && progressPct < 75;
    const exceedsBudgetCapacity =
      evaluation.isValidBudget && requiredMonthly > evaluation.budget * 0.5;

    if (isOverdue || isUrgentNearDeadline || exceedsBudgetCapacity) {
      recommendations.push({
        id: `goal_behind_${goal.id}`,
        severity: 'info',
        title: `Goal Needs Attention: ${goal.name}`,
        triggerRule: isOverdue
          ? 'Rule: Savings goal target date has passed with remaining balance'
          : 'Rule: Required monthly pace is high relative to deadline or budget',
        metricText: isOverdue
          ? `${fmt(remaining)} remaining · deadline passed`
          : `${fmt(requiredMonthly)}/mo needed · ${daysLeft}d left (${Math.round(progressPct)}% saved)`,
        suggestion:
          'Increase your periodic contribution if affordable, or extend the goal target date to keep it realistic.',
      });
      break; // Keep card concise by surfacing the highest-priority goal needing attention
    }
  }

  // Rule 6: Gated Investment Allocation Eligibility (only when Within Budget & < 100%)
  if (
    evaluation.isValidBudget &&
    evaluation.status === BUDGET_STATUS.WITHIN_BUDGET &&
    evaluation.budgetUtilization < 100 &&
    !allocation.isGated &&
    allocation.recommendedAllocation > 0
  ) {
    recommendations.push({
      id: 'investment_eligible',
      severity: 'positive',
      title: 'Safe to Practice Investing',
      triggerRule: `Rule: Budget utilization < ${BUDGET_WARNING_THRESHOLD_PCT}% (20% remaining rule)`,
      metricText: `${evaluation.budgetUtilization.toFixed(1)}% used · up to ${fmt(allocation.recommendedAllocation)} practice allocation`,
      suggestion:
        'Your real budget is within safe limits. You can explore simulated investing in Invest Lab using virtual cash.',
    });
  }

  return recommendations;
}

export type MarketScenarioId = 'historical' | 'bull_run' | 'market_dip' | 'high_volatility';

export interface MarketScenarioPreset {
  id: MarketScenarioId;
  label: string;
  description: string;
  changes: readonly number[];
}

/**
 * Phase 5 Controlled Educational Market Scenarios for Invest Lab Replay Simulator.
 * Demonstrates positive trends, downturns, and volatility without claiming real returns.
 */
export const MARKET_SCENARIO_PRESETS: readonly MarketScenarioPreset[] = [
  {
    id: 'historical',
    label: 'Market Replay',
    description: 'Uses fetched or cached daily % price moves for educational practice.',
    changes: [],
  },
  {
    id: 'bull_run',
    label: 'Bull Run (+)',
    description: 'Controlled upward market trend showing steady compounding gains.',
    changes: [2.2, 1.8, -0.6, 3.1, 2.4, 1.5, -0.4, 2.0, 1.9, 2.5],
  },
  {
    id: 'market_dip',
    label: 'Market Dip (−)',
    description: 'Controlled downturn illustrating why investing carries risk of loss.',
    changes: [-2.8, -3.5, 0.9, -4.1, -2.2, -1.5, 1.2, -3.0, -1.8, -2.4],
  },
  {
    id: 'high_volatility',
    label: 'Volatile (±)',
    description: 'Sharp up-and-down swings showing why diversification helps smooth risk.',
    changes: [5.5, -6.2, 4.8, -5.1, 6.0, -4.5, 3.9, -5.8, 4.2, -3.7],
  },
] as const;
