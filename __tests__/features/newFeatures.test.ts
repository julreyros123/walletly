import { useGamificationStore } from '@/store/gamificationStore';

describe('New Features — Trade History & Custom Expense Categories', () => {
  beforeEach(() => {
    useGamificationStore.getState().resetAllData(0);
    useGamificationStore.setState({
      virtualBalance: 10000,
      portfolioAllocations: {},
      portfolioAverageBuyPrices: {},
      investmentOrders: [],
      customCategories: [],
      selectedCategories: ['Food', 'Transportation', 'Miscellaneous', 'Entertainment'],
    });
  });

  describe('Invest Lab Trade History & Realized P/L', () => {
    test('tradeAssetSim buy records an order with side=buy and no realizedPnl', () => {
      const ok = useGamificationStore.getState().tradeAssetSim('VOLT', 'buy', 4, 250);
      expect(ok).toBe(true);

      const { investmentOrders, portfolioAllocations } = useGamificationStore.getState();
      expect(portfolioAllocations['VOLT']).toBeCloseTo(4, 4);
      expect(investmentOrders).toHaveLength(1);
      expect(investmentOrders[0].ticker).toBe('VOLT');
      expect(investmentOrders[0].side).toBe('buy');
      expect(investmentOrders[0].shares).toBeCloseTo(4, 4);
      // tradeAssetSim applies a 0.25% simulated brokerage spread on execution
      expect(investmentOrders[0].price).toBeCloseTo(250 * 1.0025, 4);
      expect(investmentOrders[0].totalAmount).toBeCloseTo(4 * 250 * 1.0025, 2);
      expect(investmentOrders[0].realizedPnl).toBeUndefined();
    });

    test('tradeAssetSim sell computes positive and negative realizedPnl accurately', () => {
      const store = useGamificationStore.getState();
      const buyExecPrice = 250 * 1.0025; // 250.625
      // Buy 4 shares @ 250 (+0.25% spread)
      expect(store.tradeAssetSim('VOLT', 'buy', 4, 250)).toBe(true);
      // Sell 2 shares @ 300 (-0.25% spread = 299.25) -> realizedPnl = (299.25 - 250.625) * 2 = +97.25
      expect(useGamificationStore.getState().tradeAssetSim('VOLT', 'sell', 2, 300)).toBe(true);

      const ordersAfterProfit = useGamificationStore.getState().investmentOrders;
      expect(ordersAfterProfit).toHaveLength(2);
      expect(ordersAfterProfit[0].side).toBe('sell');
      expect(ordersAfterProfit[0].realizedPnl).toBeCloseTo((300 * 0.9975 - buyExecPrice) * 2, 2);

      // Sell remaining 2 shares @ 200 (-0.25% spread = 199.50) -> realizedPnl = (199.50 - 250.625) * 2 = -102.25
      expect(useGamificationStore.getState().tradeAssetSim('VOLT', 'sell', 2, 200)).toBe(true);
      const ordersAfterLoss = useGamificationStore.getState().investmentOrders;
      expect(ordersAfterLoss).toHaveLength(3);
      expect(ordersAfterLoss[0].realizedPnl).toBeCloseTo((200 * 0.9975 - buyExecPrice) * 2, 2);
    });

    test('tradeAssetSim failed order does not append to investmentOrders', () => {
      const ok = useGamificationStore.getState().tradeAssetSim('VOLT', 'buy', 50000, 250);
      expect(ok).toBe(false);
      expect(useGamificationStore.getState().investmentOrders).toHaveLength(0);
    });
  });

  describe('Custom Expense Categories', () => {
    test('addCustomCategory adds a valid custom category to customCategories and selectedCategories', () => {
      const added = useGamificationStore.getState().addCustomCategory('Mobile Load');
      expect(added).toBe(true);

      const state = useGamificationStore.getState();
      expect(state.customCategories).toContain('Mobile Load');
      expect(state.selectedCategories).toContain('Mobile Load');
    });

    test('addCustomCategory rejects short, overly long, built-in, and duplicate names', () => {
      const store = useGamificationStore.getState();
      expect(store.addCustomCategory('A')).toBe(false);
      expect(store.addCustomCategory('A'.repeat(25))).toBe(false);
      expect(store.addCustomCategory('food')).toBe(false);

      expect(store.addCustomCategory('Coffee')).toBe(true);
      expect(useGamificationStore.getState().addCustomCategory('coffee')).toBe(false);
    });

    test('removeCustomCategory removes the category from customCategories and selectedCategories', () => {
      useGamificationStore.getState().addCustomCategory('Printing');
      expect(useGamificationStore.getState().customCategories).toContain('Printing');

      useGamificationStore.getState().removeCustomCategory('Printing');
      const state = useGamificationStore.getState();
      expect(state.customCategories).not.toContain('Printing');
      expect(state.selectedCategories).not.toContain('Printing');
    });
  });

  describe('Undo Delete (restoreExpense)', () => {
    test('restoreExpense restores a deleted expense and avoids duplicate restore', () => {
      useGamificationStore.getState().addExpense('Lunch', 'Food', 120, '2026-12-18');
      const added = useGamificationStore.getState().loggedExpenses[0];
      expect(added).toBeDefined();

      useGamificationStore.getState().deleteExpense(added.id);
      expect(useGamificationStore.getState().loggedExpenses.find((e) => e.id === added.id)).toBeUndefined();

      useGamificationStore.getState().restoreExpense(added);
      useGamificationStore.getState().restoreExpense(added); // idempotent guard
      const matching = useGamificationStore.getState().loggedExpenses.filter((e) => e.id === added.id);
      expect(matching).toHaveLength(1);
      expect(matching[0].amount).toBe(120);
    });
  });

  describe('Per-Category Spending Limits (setCategoryLimit)', () => {
    test('setCategoryLimit sets, updates, and clears a custom category cap', () => {
      useGamificationStore.getState().setCategoryLimit('Food', 1500);
      expect(useGamificationStore.getState().categoryLimits['Food']).toBe(1500);

      useGamificationStore.getState().setCategoryLimit('Food', 1200.5);
      expect(useGamificationStore.getState().categoryLimits['Food']).toBe(1200.5);

      useGamificationStore.getState().setCategoryLimit('Food', null);
      expect(useGamificationStore.getState().categoryLimits['Food']).toBeUndefined();
    });
  });
});
