import {
  generateExplainableRecommendations,
  MARKET_SCENARIO_PRESETS,
  simulateInvestmentReplay,
} from '@/utils/decisionEngine';

describe('generateExplainableRecommendations (Phase 3 Deterministic Rules)', () => {
  const fixedNow = new Date(2026, 11, 18); // Dec 18, 2026

  test('triggers budget_overspending and blocks investment_eligible when utilization >= 100%', () => {
    const recs = generateExplainableRecommendations({
      budget: 1000,
      spent: 1150,
      currencySymbol: '₱',
      now: fixedNow,
    });

    expect(recs.some((r) => r.id === 'budget_overspending')).toBe(true);
    expect(recs.some((r) => r.id === 'investment_eligible')).toBe(false);
    const overRule = recs.find((r) => r.id === 'budget_overspending');
    expect(overRule?.metricText).toContain('115.0%');
    expect(overRule?.triggerRule).toContain('100%');
  });

  test('triggers budget_warning and blocks investment_eligible at exact 80% boundary', () => {
    const recs = generateExplainableRecommendations({
      budget: 1000,
      spent: 800,
      currencySymbol: '₱',
      now: fixedNow,
    });

    expect(recs.some((r) => r.id === 'budget_warning')).toBe(true);
    expect(recs.some((r) => r.id === 'investment_eligible')).toBe(false);
  });

  test('detects category spending spike >= +25% and ignores minor sub-threshold fluctuations', () => {
    const recs = generateExplainableRecommendations({
      budget: 5000,
      spent: 2000,
      currencySymbol: '₱',
      currentCategoryTotals: { Food: 1500, Transportation: 220 },
      previousCategoryTotals: { Food: 1000, Transportation: 200 },
      now: fixedNow,
    });

    const spike = recs.find((r) => r.id === 'category_spike_food');
    expect(spike).toBeDefined();
    expect(spike?.title).toContain('50%');
    expect(spike?.metricText).toContain('₱1,500.00');
    expect(recs.some((r) => r.id === 'category_spike_transportation')).toBe(false);
  });

  test('suggests savings goal from recurring surplus only when budget is within limits', () => {
    const safeRecs = generateExplainableRecommendations({
      budget: 5000,
      spent: 1500,
      currencySymbol: '₱',
      recurringSchedules: [
        { amount: 1500, type: 'income', frequency: 'weekly', isActive: true },
        { amount: 1000, type: 'expense', frequency: 'monthly', isActive: true },
      ],
      now: fixedNow,
    });

    expect(safeRecs.some((r) => r.id === 'recurring_surplus')).toBe(true);
    expect(safeRecs.some((r) => r.id === 'investment_eligible')).toBe(true);

    // Suppress recurring_surplus when budget is overspent
    const overRecs = generateExplainableRecommendations({
      budget: 1000,
      spent: 1200,
      currencySymbol: '₱',
      recurringSchedules: [
        { amount: 1500, type: 'income', frequency: 'weekly', isActive: true },
      ],
      now: fixedNow,
    });
    expect(overRecs.some((r) => r.id === 'recurring_surplus')).toBe(false);
  });

  test('flags overdue or behind-schedule savings goal with required monthly pace', () => {
    const recs = generateExplainableRecommendations({
      budget: 5000,
      spent: 1000,
      currencySymbol: '₱',
      savingsGoals: [
        {
          id: 'g-1',
          name: 'Emergency Fund',
          targetAmount: 10000,
          currentSavings: 2000,
          targetDate: '2027-01-05', // 18 days left, only 20% saved
        },
      ],
      now: fixedNow,
    });

    const goalRule = recs.find((r) => r.id === 'goal_behind_g-1');
    expect(goalRule).toBeDefined();
    expect(goalRule?.title).toContain('Emergency Fund');
    expect(goalRule?.metricText).toContain('18d left');
  });

  test('handles zero budget and empty optional inputs without throwing', () => {
    const recs = generateExplainableRecommendations({
      budget: 0,
      spent: 0,
      currencySymbol: '₱',
      now: fixedNow,
    });
    expect(Array.isArray(recs)).toBe(true);
    expect(recs).toHaveLength(0);
  });
});

describe('MARKET_SCENARIO_PRESETS (Phase 5 Controlled Scenarios)', () => {
  test('Bull Run produces positive simulated return and Market Dip produces negative simulated return', () => {
    const bull = MARKET_SCENARIO_PRESETS.find((s) => s.id === 'bull_run');
    const dip = MARKET_SCENARIO_PRESETS.find((s) => s.id === 'market_dip');
    const vol = MARKET_SCENARIO_PRESETS.find((s) => s.id === 'high_volatility');

    expect(bull).toBeDefined();
    expect(dip).toBeDefined();
    expect(vol).toBeDefined();

    const bullReplay = simulateInvestmentReplay(1000, 100, bull!.changes, 5);
    const dipReplay = simulateInvestmentReplay(1000, 100, dip!.changes, 5);
    const volReplay = simulateInvestmentReplay(1000, 100, vol!.changes, 5);

    expect(bullReplay.totalGainLoss).toBeGreaterThan(0);
    expect(bullReplay.finalValue).toBeGreaterThan(1000);

    expect(dipReplay.totalGainLoss).toBeLessThan(0);
    expect(dipReplay.finalValue).toBeLessThan(1000);

    expect(volReplay.steps).toHaveLength(6); // Day 0 + 5 days
  });
});
