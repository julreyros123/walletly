import { Share } from 'react-native';
import {
  buildFinancialReportCsv,
  buildFinancialSummaryText,
  shareFinancialReport,
  ExportReportInput,
} from '@/utils/exportReport';

const baseInput: ExportReportInput = {
  userName: 'Alex',
  currencyCode: 'PHP',
  currencySymbol: '₱',
  budgetCycle: 'monthly',
  totalBudget: 5000,
  unspentSavingsVault: 1200,
  loggedExpenses: [
    {
      id: 'tx-1',
      name: 'Jollibee, Lunch',
      category: 'Food',
      amount: 185.5,
      date: '2026-12-10',
      time: '12:30 PM',
      type: 'expense',
      notes: 'With "friends"',
    },
    {
      id: 'tx-2',
      name: 'Weekly Allowance',
      category: 'Allowance',
      amount: 1500,
      date: '2026-12-08',
      time: '08:00 AM',
      type: 'income',
    },
  ],
  recurringSchedules: [
    {
      id: 'rec-1',
      name: 'Weekly Allowance',
      amount: 1500,
      category: 'Allowance',
      type: 'income',
      frequency: 'weekly',
      nextDueDate: '2026-12-15',
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  savingsGoals: [
    {
      id: 'goal-1',
      name: 'Emergency Fund',
      targetAmount: 10000,
      currentSavings: 2500,
      category: 'Emergency Fund',
      targetDate: '2027-04-01',
    },
  ],
  savingsRecords: [
    {
      id: 'sav-1',
      amount: 300,
      date: '2026-12-09',
      time: '09:00 PM',
      note: 'Weekly leftover',
      cycle: 'weekly',
      source: 'rollover',
      createdAtISO: '2026-12-09T21:00:00.000Z',
    },
  ],
  investmentOrders: [
    {
      id: 'ord-1',
      ticker: 'VOLT',
      side: 'buy',
      shares: 2,
      price: 350,
      totalAmount: 700,
      executedAt: '2026-12-10T10:00:00.000Z',
    },
    {
      id: 'ord-2',
      ticker: 'VOLT',
      side: 'sell',
      shares: 1,
      price: 400,
      totalAmount: 400,
      realizedPnl: 50,
      executedAt: '2026-12-11T10:00:00.000Z',
    },
  ],
};

describe('exportReport', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('buildFinancialReportCsv includes all 4 sections and escapes CSV commas and quotes', () => {
    const csv = buildFinancialReportCsv(baseInput);
    const lines = csv.split('\n');

    expect(lines[0]).toBe('Section,Date,Type,Category,Name,Amount,Currency,Notes');
    expect(csv).toContain('Transaction,2026-12-10,Expense,Food,"Jollibee, Lunch",185.50,PHP,"With ""friends"""');
    expect(csv).toContain('Transaction,2026-12-08,Income,Allowance,Weekly Allowance,1500.00,PHP,');
    expect(csv).toContain('Recurring,2026-12-15,weekly income,Allowance,Weekly Allowance,1500.00,PHP,Active');
    expect(csv).toContain('Savings,2026-12-09,weekly,Savings Vault,Weekly leftover,300.00,PHP,rollover');
    expect(csv).toContain('InvestLab,2026-12-10,BUY,VOLT,2.0000 sh @ 350.00,700.00,PHP,');
    expect(csv).toContain('InvestLab,2026-12-11,SELL,VOLT,1.0000 sh @ 400.00,400.00,PHP,Realized P/L: +50.00');
  });

  test('buildFinancialReportCsv handles empty arrays cleanly with header only', () => {
    const csv = buildFinancialReportCsv({
      ...baseInput,
      loggedExpenses: [],
      recurringSchedules: [],
      savingsGoals: [],
      savingsRecords: [],
      investmentOrders: [],
    });
    expect(csv).toBe('Section,Date,Type,Category,Name,Amount,Currency,Notes');
  });

  test('buildFinancialSummaryText includes user name, totals, savings vault, and trade count', () => {
    const summary = buildFinancialSummaryText(baseInput);
    expect(summary).toContain('CBudget Financial Summary — Alex');
    expect(summary).toContain('Total Logged Expenses: ₱185.50');
    expect(summary).toContain('Total Logged Income: ₱1,500.00');
    expect(summary).toContain('Savings Vault: ₱1,200.00');
    expect(summary).toContain('Invest Lab Orders: 2');
  });

  test('shareFinancialReport calls Share.share on native and returns true', async () => {
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });

    const ok = await shareFinancialReport(baseInput);

    expect(ok).toBe(true);
    expect(shareSpy).toHaveBeenCalledTimes(1);
    const payload = shareSpy.mock.calls[0][0];
    expect(payload.title).toContain('CBudget Financial Report');
    expect(payload.message).toContain('CSV DATA');
    expect(payload.message).toContain('Section,Date,Type,Category,Name,Amount,Currency,Notes');
  });

  test('shareFinancialReport returns false when Share.share throws', async () => {
    jest.spyOn(Share, 'share').mockRejectedValue(new Error('User cancelled'));
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    const ok = await shareFinancialReport(baseInput);

    expect(ok).toBe(false);
    expect(warnSpy).toHaveBeenCalled();
  });
});
