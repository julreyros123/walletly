import {
  calculateEmergencyFundPlan,
  computeMonthlyRecap,
  computeSavingsGoalPace,
  computeSavingsRate,
  evaluateBudgetAlert,
} from '@/utils/budgetAlerts';

describe('budgetAlerts & savingsGoalPace', () => {
  describe('evaluateBudgetAlert', () => {
    test('returns null when budgetLimit is 0 or spending stays below 80%', () => {
      expect(evaluateBudgetAlert(0, 100, 0, 'monthly', '₱')).toBeNull();
      expect(evaluateBudgetAlert(200, 500, 1000, 'monthly', '₱')).toBeNull();
    });

    test('returns warning alert when crossing 80% threshold', () => {
      const alert = evaluateBudgetAlert(700, 850, 1000, 'monthly', '₱');
      expect(alert).not.toBeNull();
      expect(alert?.level).toBe('warning');
      expect(alert?.title).toContain('85%');
      expect(alert?.message).toContain('₱150.00');
    });

    test('does not repeat warning if already above 80% and still below 100%', () => {
      expect(evaluateBudgetAlert(850, 950, 1000, 'monthly', '₱')).toBeNull();
    });

    test('returns exceeded alert when crossing 100% threshold', () => {
      const alert = evaluateBudgetAlert(900, 1120, 1000, 'weekly', '₱');
      expect(alert).not.toBeNull();
      expect(alert?.level).toBe('exceeded');
      expect(alert?.title).toBe('Budget Limit Exceeded');
      expect(alert?.message).toContain('₱120.00');
      expect(alert?.message).toContain('weekly');
    });

    test('does not repeat exceeded alert if already over 100%', () => {
      expect(evaluateBudgetAlert(1120, 1200, 1000, 'weekly', '₱')).toBeNull();
    });
  });

  describe('computeSavingsGoalPace', () => {
    const fixedNow = new Date(2026, 11, 18); // Dec 18, 2026

    test('returns complete status when currentSavings meets or exceeds targetAmount', () => {
      const pace = computeSavingsGoalPace(5000, 5000, '2027-03-01', '₱', fixedNow);
      expect(pace.isComplete).toBe(true);
      expect(pace.remaining).toBe(0);
      expect(pace.summaryText).toContain('Goal reached');
    });

    test('computes daily and weekly pace accurately for future ISO date', () => {
      // 10 days from Dec 18, 2026 -> Dec 28, 2026; remaining = 1000 -> 100/day
      const pace = computeSavingsGoalPace(2000, 1000, '2026-12-28', '₱', fixedNow);
      expect(pace.isComplete).toBe(false);
      expect(pace.isOverdue).toBe(false);
      expect(pace.daysLeft).toBe(10);
      expect(pace.dailyNeeded).toBeCloseTo(100, 2);
      expect(pace.summaryText).toContain('₱100/day');
      expect(pace.summaryText).toContain('10d left');
    });

    test('supports legacy numeric days string targetDate', () => {
      const pace = computeSavingsGoalPace(3000, 0, '30', '$', fixedNow);
      expect(pace.daysLeft).toBe(30);
      expect(pace.dailyNeeded).toBeCloseTo(100, 2);
    });

    test('flags overdue goal when target date is in the past', () => {
      const pace = computeSavingsGoalPace(5000, 1000, '2026-12-01', '₱', fixedNow);
      expect(pace.isOverdue).toBe(true);
      expect(pace.daysLeft).toBe(0);
      expect(pace.summaryText).toContain('passed');
    });

    test('handles missing target date gracefully', () => {
      const pace = computeSavingsGoalPace(5000, 1500, '', '₱', fixedNow);
      expect(pace.isComplete).toBe(false);
      expect(pace.isOverdue).toBe(false);
      expect(pace.summaryText).toContain('3,500');
    });
  });

  describe('computeMonthlyRecap', () => {
    const fixedNow = new Date(2026, 11, 18); // Dec 18, 2026

    test('aggregates current month spending, savings, top category, and vs-last-month delta', () => {
      const recap = computeMonthlyRecap({
        loggedExpenses: [
          { category: 'Food', amount: 300, date: '2026-12-05', type: 'expense' },
          { category: 'Food', amount: 200, date: '2026-12-12', type: 'expense' },
          { category: 'Transportation', amount: 100, date: '2026-12-15', type: 'expense' },
          { category: 'Allowance', amount: 2000, date: '2026-12-01', type: 'income' },
          // Previous month (November 2026): 1000 spent -> Dec 600 is -40%
          { category: 'Food', amount: 1000, date: '2026-11-10', type: 'expense' },
        ],
        savingsRecords: [
          { amount: 400, date: 'Dec 10, 2026', createdAtISO: '2026-12-10T10:00:00.000Z' },
          { amount: 250, date: 'Nov 20, 2026', createdAtISO: '2026-11-20T10:00:00.000Z' },
        ],
        monthOffset: 0,
        currencySymbol: '₱',
        now: fixedNow,
      });

      expect(recap.monthLabel).toBe('December 2026');
      expect(recap.totalSpent).toBe(600);
      expect(recap.totalIncome).toBe(2000);
      expect(recap.totalSaved).toBe(400);
      expect(recap.prevMonthSpent).toBe(1000);
      expect(recap.deltaPct).toBe(-40);
      expect(recap.topCategory).toEqual({ name: 'Food', amount: 500 });
      expect(recap.txCount).toBe(4);
      expect(recap.savingsRate.hasIncome).toBe(true);
      expect(recap.savingsRate.ratePct).toBe(70);
      expect(recap.summaryLine).toContain('40% less');
    });

    test('supports monthOffset=-1 for Last Month recap and empty months gracefully', () => {
      const recap = computeMonthlyRecap({
        loggedExpenses: [],
        savingsRecords: [],
        monthOffset: -1,
        currencySymbol: '₱',
        now: fixedNow,
      });

      expect(recap.monthLabel).toBe('November 2026');
      expect(recap.totalSpent).toBe(0);
      expect(recap.deltaPct).toBeNull();
      expect(recap.topCategory).toBeNull();
      expect(recap.savingsRate.hasIncome).toBe(false);
      expect(recap.savingsRate.ratePct).toBeNull();
      expect(recap.summaryLine).toContain('No spending logged');
    });
  });

  describe('computeSavingsRate', () => {
    test('calculates positive, zero, and negative savings rates accurately', () => {
      const healthy = computeSavingsRate(5000, 3500);
      expect(healthy.hasIncome).toBe(true);
      expect(healthy.ratePct).toBe(30);
      expect(healthy.netSavings).toBe(1500);

      const breakEven = computeSavingsRate(2000, 2000);
      expect(breakEven.ratePct).toBe(0);

      const deficit = computeSavingsRate(1000, 1250);
      expect(deficit.ratePct).toBe(-25);
      expect(deficit.netSavings).toBe(-250);
    });

    test('handles zero, negative, or NaN income safely without division by zero', () => {
      expect(computeSavingsRate(0, 500).hasIncome).toBe(false);
      expect(computeSavingsRate(0, 500).ratePct).toBeNull();
      expect(computeSavingsRate(-100, 200).ratePct).toBeNull();
      expect(computeSavingsRate(Number.NaN, 100).ratePct).toBeNull();
    });
  });

  describe('calculateEmergencyFundPlan', () => {
    const fixedNow = new Date(2026, 11, 18); // Dec 18, 2026

    test('matches roadmap example: ₱5,000 × 3 months = ₱15,000, built in 6 months = ₱2,500/mo', () => {
      const plan = calculateEmergencyFundPlan(
        {
          monthlyEssentialExpenses: 5000,
          monthsCoverage: 3,
          targetMonthsToBuild: 6,
          currencySymbol: '₱',
        },
        fixedNow
      );

      expect(plan.isValid).toBe(true);
      expect(plan.targetAmount).toBe(15000);
      expect(plan.remainingAmount).toBe(15000);
      expect(plan.requiredMonthly).toBe(2500);
      expect(plan.targetDateISO).toBe('2027-06-18');
    });

    test('evaluates feasibility: achievable vs shortfall with realistic projected timeline', () => {
      const feasible = calculateEmergencyFundPlan(
        {
          monthlyEssentialExpenses: 5000,
          monthsCoverage: 3,
          targetMonthsToBuild: 6,
          plannedMonthlyContribution: 3000,
          currencySymbol: '₱',
        },
        fixedNow
      );
      expect(feasible.feasibility.isFeasible).toBe(true);
      expect(feasible.feasibility.projectedMonths).toBe(5);
      expect(feasible.feasibility.feedbackText).toContain('Achievable');

      const tight = calculateEmergencyFundPlan(
        {
          monthlyEssentialExpenses: 5000,
          monthsCoverage: 3,
          targetMonthsToBuild: 6,
          plannedMonthlyContribution: 1500,
          currencySymbol: '₱',
        },
        fixedNow
      );
      expect(tight.feasibility.isFeasible).toBe(false);
      expect(tight.feasibility.shortfallPerMonth).toBe(1000);
      expect(tight.feasibility.projectedMonths).toBe(10);
      expect(tight.feasibility.feedbackText).toContain('10 months');
    });

    test('handles already-funded target and invalid zero monthly expenses safely', () => {
      const funded = calculateEmergencyFundPlan(
        {
          monthlyEssentialExpenses: 4000,
          monthsCoverage: 3,
          targetMonthsToBuild: 6,
          currentSaved: 15000,
        },
        fixedNow
      );
      expect(funded.remainingAmount).toBe(0);
      expect(funded.feasibility.isFeasible).toBe(true);

      const invalid = calculateEmergencyFundPlan(
        {
          monthlyEssentialExpenses: 0,
          monthsCoverage: 3,
          targetMonthsToBuild: 6,
        },
        fixedNow
      );
      expect(invalid.isValid).toBe(false);
      expect(invalid.targetAmount).toBe(0);
    });
  });
});
