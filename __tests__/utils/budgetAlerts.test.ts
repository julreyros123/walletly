import { computeSavingsGoalPace, evaluateBudgetAlert } from '@/utils/budgetAlerts';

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
});
