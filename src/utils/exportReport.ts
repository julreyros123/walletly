import { Share, Platform, Alert } from 'react-native';
import type { Expense, RecurringSchedule, SavingsGoal, SavingsRecord, InvestmentOrder } from '@/store/gamificationStore';

export interface ExportReportInput {
  userName: string;
  currencyCode: string;
  currencySymbol: string;
  budgetCycle: string;
  totalBudget: number;
  unspentSavingsVault: number;
  loggedExpenses: readonly Expense[];
  recurringSchedules: readonly RecurringSchedule[];
  savingsGoals: readonly SavingsGoal[];
  savingsRecords: readonly SavingsRecord[];
  investmentOrders: readonly InvestmentOrder[];
}

function escapeCsvCell(value: string | number | undefined | null): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Generates a clean, spreadsheet-compatible CSV string of transactions and savings records. */
export function buildFinancialReportCsv(input: ExportReportInput): string {
  const lines: string[] = [];
  lines.push('Section,Date,Type,Category,Name,Amount,Currency,Notes');

  for (const tx of input.loggedExpenses) {
    lines.push(
      [
        'Transaction',
        tx.date,
        tx.type === 'income' ? 'Income' : 'Expense',
        tx.category,
        tx.name,
        Number(tx.amount || 0).toFixed(2),
        input.currencyCode,
        tx.notes || '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const sched of input.recurringSchedules) {
    lines.push(
      [
        'Recurring',
        sched.nextDueDate,
        `${sched.frequency} ${sched.type}`,
        sched.category,
        sched.name,
        Number(sched.amount || 0).toFixed(2),
        input.currencyCode,
        sched.isActive ? 'Active' : 'Paused',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const rec of input.savingsRecords) {
    lines.push(
      [
        'Savings',
        rec.date,
        rec.cycle || 'monthly',
        'Savings Vault',
        rec.note,
        Number(rec.amount || 0).toFixed(2),
        input.currencyCode,
        rec.source || 'allocation',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  for (const order of input.investmentOrders) {
    lines.push(
      [
        'InvestLab',
        order.executedAt.slice(0, 10),
        order.side.toUpperCase(),
        order.ticker,
        `${order.shares.toFixed(4)} sh @ ${order.price.toFixed(2)}`,
        Number(order.totalAmount || 0).toFixed(2),
        input.currencyCode,
        order.realizedPnl !== undefined
          ? `Realized P/L: ${order.realizedPnl >= 0 ? '+' : ''}${order.realizedPnl.toFixed(2)}`
          : '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return lines.join('\n');
}

/** Generates a readable executive summary paired with CSV data for sharing via system Share Sheet. */
export function buildFinancialSummaryText(input: ExportReportInput): string {
  const sym = input.currencySymbol;
  const fmt = (n: number) =>
    `${sym}${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const totalExpenses = input.loggedExpenses
    .filter((e) => e.type !== 'income')
    .reduce((sum, e) => sum + (e.amount || 0), 0);
  const totalIncome = input.loggedExpenses
    .filter((e) => e.type === 'income')
    .reduce((sum, e) => sum + (e.amount || 0), 0);
  const totalGoalsSaved = input.savingsGoals.reduce((sum, g) => sum + (g.currentSavings || 0), 0);

  const header = [
    `CBudget Financial Summary — ${input.userName}`,
    `Generated: ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`,
    `Currency: ${input.currencyCode}`,
    '────────────────────────────',
    `Budget Allowance (${input.budgetCycle}): ${fmt(input.totalBudget)}`,
    `Total Logged Expenses: ${fmt(totalExpenses)}`,
    `Total Logged Income: ${fmt(totalIncome)}`,
    `Savings Vault: ${fmt(input.unspentSavingsVault)}`,
    `Savings Goals Saved: ${fmt(totalGoalsSaved)} (${input.savingsGoals.length} goal${input.savingsGoals.length === 1 ? '' : 's'})`,
    `Invest Lab Orders: ${input.investmentOrders.length}`,
    '',
    '--- CSV DATA ---',
    buildFinancialReportCsv(input),
  ];

  return header.join('\n');
}

/** Shares the formatted financial report via the native OS Share Sheet (or web download fallback). */
export async function shareFinancialReport(input: ExportReportInput): Promise<boolean> {
  const message = buildFinancialSummaryText(input);
  const csv = buildFinancialReportCsv(input);

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    try {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `cbudget-report-${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      return true;
    } catch (err) {
      console.warn('[ExportReport] Web CSV download failed:', err);
      return false;
    }
  }

  try {
    const result = await Share.share({
      title: 'CBudget Financial Report',
      message,
    });
    return result.action !== Share.dismissedAction;
  } catch (err) {
    console.warn('[ExportReport] Native share failed:', err);
    Alert.alert('Export Failed', 'Could not open the share sheet right now. Please try again.');
    return false;
  }
}
