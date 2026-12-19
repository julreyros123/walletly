import { useGamificationStore } from '../../src/store/gamificationStore';

describe('savingsStore facade', () => {
  beforeEach(() => {
    useGamificationStore.setState({
      totalBudget: 2000,
      budgetType: 'monthly',
      loggedExpenses: [],
      savingsGoals: [],
      unspentSavingsVault: 0,
      savingsRecords: [],
    });
  });

  test('savings actions delegate to unified gamification state', () => {
    useGamificationStore.getState().addSavingsGoal('Vacation', 5000, '2026-12-31', 'Travel');
    expect(useGamificationStore.getState().savingsGoals).toHaveLength(1);
    expect(useGamificationStore.getState().savingsGoals[0].name).toBe('Vacation');
  });

  test('savings actions allocate and withdraw unspent savings vault', () => {
    useGamificationStore.getState().allocateUnspentSavings(1000, 'Rollover unspent allowance', 'daily');
    expect(useGamificationStore.getState().unspentSavingsVault).toBe(1000);
    expect(useGamificationStore.getState().savingsRecords).toHaveLength(1);
    expect(useGamificationStore.getState().savingsRecords[0].cycle).toBe('daily');
    expect(useGamificationStore.getState().savingsRecords[0].source).toBe('allocation');

    const withdrawSuccess = useGamificationStore.getState().withdrawUnspentSavings(400, 'daily');
    expect(withdrawSuccess).toBe(true);
    const after = useGamificationStore.getState();
    expect(after.unspentSavingsVault).toBe(600);
    expect(after.savingsRecords).toHaveLength(2);
    expect(after.savingsRecords[0].source).toBe('withdrawal');
    expect(after.savingsRecords[0].amount).toBe(400);
    expect(after.savingsRecords[0].cycle).toBe('daily');

    // Net cycle savings matches unspentSavingsVault
    const dailyNet = after.savingsRecords
      .filter((r) => r.cycle === 'daily')
      .reduce((sum, r) => sum + (r.source === 'withdrawal' ? -r.amount : r.amount), 0);
    expect(dailyNet).toBe(600);
  });
});
