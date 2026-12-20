import { AnimatedSegmentSwitch } from '@/components/ui/AnimatedSegmentSwitch';
import { BackgroundSystem } from '@/components/ui/BackgroundSystem';
import { FormInput } from '@/components/ui/FormInput';
import { PhosphorCategoryIcon } from '@/components/ui/PhosphorCategoryIcon';
import { PhosphorIcon, PhosphorIconName } from '@/components/ui/PhosphorIcon';
import { Fonts } from '@/constants/theme';
import { AllocateUnspentModal } from '@/features/budget/components/AllocateUnspentModal';
import { BudgetInsightsCard } from '@/features/budget/components/BudgetInsightsCard';
import { EmergencyFundPlannerCard } from '@/features/budget/components/EmergencyFundPlannerCard';
import { MonthlyRecapCard } from '@/features/budget/components/MonthlyRecapCard';
import { RecurringTransactionsCard } from '@/features/budget/components/RecurringTransactionsCard';
import { SetBudgetModal } from '@/features/budget/components/SetBudgetModal';
import { DecisionSupportCard } from '@/features/dashboard/components/DecisionSupportCard';
import { useTheme } from '@/hooks/use-theme';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { useAuthStore } from '@/store/authStore';
import {
  advanceRecurringDate,
  getCycleMetrics,
  getLocalDateString,
  isThisMonthDate,
  isThisWeekDate,
  isTodayDate,
  parseExpenseDate,
  useGamificationStore,
} from '@/store/gamificationStore';
import type { Expense, SavingsGoal } from '@/store/gamificationStore';
import { useMarketStore } from '@/store/marketStore';
import { usePreferencesStore } from '@/store/preferencesStore';
import { toast } from '@/store/toastStore';
import { computeSavingsGoalPace, evaluateBudgetAlert } from '@/utils/budgetAlerts';
import { formatNumberMask, parseMaskedNumber, useCurrency } from '@/utils/currency';
import { safeHaptic } from '@/utils/haptics';
import { NOTIFICATION_CHANNELS, sendPhoneNotificationAsync } from '@/utils/notifications';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Modal, Platform, ScrollView, StyleSheet, TextInput, TouchableOpacity } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { Text as TamaguiText, View, XStack, YStack } from 'tamagui';
const Text = (props: any) => <TamaguiText {...props} />;

// Map categories to Phosphor Icon Names
const CATEGORY_ICONS: Record<string, PhosphorIconName> = {
  Food: 'ForkKnife',
  Transportation: 'Car',
  Miscellaneous: 'SquaresFour',
  Entertainment: 'GameController',
  Savings: 'PiggyBank',
  'Emergency Fund': 'ShieldCheck',
  Custom: 'Question',
};

const CATEGORY_DISPLAY_NAMES: Record<string, string> = {
  Food: 'Food',
  Transportation: 'Transport',
  Miscellaneous: 'Miscellaneous',
  Entertainment: 'Fun',
  Savings: 'Savings',
  'Emergency Fund': 'Emergency',
};

const CATEGORY_COLORS: Record<string, string> = {
  Food: '#F59E0B', // Amber
  Transportation: '#3B82F6', // Blue
  Miscellaneous: '#EC4899', // Pink
  Entertainment: '#10B981', // Emerald
  Savings: '#06B6D4', // Cyan
  'Emergency Fund': '#6366F1', // Indigo
  Custom: '#64748B', // Slate
};

const POCKET_MONEY_CATEGORIES = ['Pocket Money', 'Part-Time', 'Scholarship', 'Gift', 'Miscellaneous'] as const;

const POCKET_MONEY_ICONS: Record<string, PhosphorIconName> = {
  'Pocket Money': 'Wallet',
  Allowance: 'Wallet',
  'Part-Time': 'Briefcase',
  Scholarship: 'GraduationCap',
  Gift: 'Sparkle',
  Miscellaneous: 'Tag',
};

const SAVINGS_CATEGORY_ICONS: Record<string, PhosphorIconName> = {
  'Emergency Fund': 'ShieldCheck',
  'New Laptop': 'Laptop',
  'School Tuition': 'GraduationCap',
  'Travel Fund': 'AirplaneTilt',
  'Phone Upgrade': 'DeviceMobile',
  'Business Capital': 'Briefcase',
  Custom: 'Star',
};

export default function BudgetScreen() {
  const theme = useTheme() as any;
  const isDark = theme.mode === 'dark';
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const modalOverlayStyle = [
    styles.modalOverlay,
    keyboardHeight > 0 ? { paddingBottom: keyboardHeight + 12 } : null,
  ];
  const store = useGamificationStore();
  const marketAssets = useMarketStore((state) => state.assets);
  const { user } = useAuthStore();

  // Tab State
  const [activeTab, setActiveTab] = useState<'budget' | 'calendar' | 'savings' | 'goals'>('budget');
  const [budgetsSubTab, setBudgetsSubTab] = useState<'spending' | 'split'>('spending');
  const [savingsCycleFilter, setSavingsCycleFilter] = useState<'daily' | 'weekly' | 'monthly'>(
    (store.budgetType as 'daily' | 'weekly' | 'monthly') || 'monthly'
  );
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'overspent' | 'warning' | 'inbudget'>('all');
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const [activityFilter, setActivityFilter] = useState<'all' | 'expenses' | 'income'>('all');
  const [transactionSearchQuery, setTransactionSearchQuery] = useState('');

  // Calendar & Date Explorer State
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [activeSelectedDay, setActiveSelectedDay] = useState<string | null>(null); // YYYY-MM-DD or null for all month

  // Add Expense/Income Form local states
  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [transactionType, setTransactionType] = useState<'expense' | 'income'>('expense');
  const [expenseName, setExpenseName] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('Food');
  const [expenseNotes, setExpenseNotes] = useState('');

  // Custom Category Modal states
  const [showCustomCategoryModal, setShowCustomCategoryModal] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState('');

  // Per-Category Spending Limit Modal states
  const [editingLimitCategory, setEditingLimitCategory] = useState<string | null>(null);
  const [categoryLimitInput, setCategoryLimitInput] = useState('');

  // Savings Vault Deposit & Return-to-Budget Modal states
  const [showAllocateUnspentModal, setShowAllocateUnspentModal] = useState(false);
  const [showWithdrawVaultModal, setShowWithdrawVaultModal] = useState(false);
  const [withdrawVaultInput, setWithdrawVaultInput] = useState('');

  const handleWithdrawFromVault = () => {
    const amt = parseMaskedNumber(withdrawVaultInput);
    if (!Number.isFinite(amt) || amt <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid amount to return to your tracked budget.');
      return;
    }
    if (amt > (store.unspentSavingsVault || 0)) {
      Alert.alert(
        'Exceeds Vault Balance',
        `Your Savings Vault currently tracks ${currencySymbol}${(store.unspentSavingsVault || 0).toLocaleString()}.`
      );
      return;
    }
    safeHaptic('success');
    const ok = store.withdrawUnspentSavings(amt, savingsCycleFilter);
    if (ok) {
      setWithdrawVaultInput('');
      setShowWithdrawVaultModal(false);
      toast.success(
        'Returned to Budget',
        `${currencySymbol}${amt.toLocaleString()} moved back to your spendable allowance balance.`
      );
    }
  };

  const handleOpenCategoryLimit = (cat: string) => {
    safeHaptic('light');
    const existing = store.categoryLimits?.[cat];
    setEditingLimitCategory(cat);
    setCategoryLimitInput(
      existing && existing > 0 && existing !== store.totalBudget && existing !== effectiveBudget
        ? formatNumberMask(existing.toString())
        : ''
    );
  };

  const handleSaveCategoryLimit = () => {
    if (!editingLimitCategory) return;
    const raw = categoryLimitInput.trim();
    if (!raw) {
      store.setCategoryLimit(editingLimitCategory, null);
      toast.info('Limit Cleared', `"${editingLimitCategory}" now uses your flexible allowance.`);
      setEditingLimitCategory(null);
      return;
    }
    const parsed = parseMaskedNumber(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      Alert.alert('Invalid Limit', 'Enter a positive amount, or tap "Use Flexible" to remove the cap.');
      return;
    }
    safeHaptic('medium');
    store.setCategoryLimit(editingLimitCategory, parsed);
    toast.success(
      'Category Limit Saved',
      `"${editingLimitCategory}" capped at ${currencySymbol}${parsed.toLocaleString()}.`
    );
    setEditingLimitCategory(null);
  };

  // 5-second Undo Delete Banner state
  const [pendingUndoExpense, setPendingUndoExpense] = useState<Expense | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const handleDeleteWithUndo = (exp: Expense) => {
    safeHaptic('medium');
    store.deleteExpense(exp.id);
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
    }
    setPendingUndoExpense(exp);
    undoTimerRef.current = setTimeout(() => {
      setPendingUndoExpense(null);
      undoTimerRef.current = null;
    }, 5000);
  };

  const handleUndoDelete = () => {
    if (!pendingUndoExpense) return;
    safeHaptic('light');
    if (undoTimerRef.current) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    const restored = pendingUndoExpense;
    setPendingUndoExpense(null);
    store.restoreExpense(restored);
    toast.success('Transaction Restored', `"${restored.name}" is back in your history.`);
  };

  const allExpenseCategories = useMemo(() => {
    const builtIn = Object.keys(CATEGORY_ICONS).filter((c) => c !== 'Custom');
    const custom = store.customCategories || [];
    return Array.from(new Set([...builtIn, ...custom]));
  }, [store.customCategories]);

  const handleCreateCustomCategory = () => {
    const trimmed = customCategoryInput.trim();
    if (trimmed.length < 2) {
      Alert.alert('Too Short', 'Category name must be at least 2 characters.');
      return;
    }
    const added = store.addCustomCategory(trimmed);
    if (!added) {
      Alert.alert('Cannot Add Category', 'That category already exists or is invalid.');
      return;
    }
    safeHaptic('medium');
    setExpenseCategory(trimmed);
    setCustomCategoryInput('');
    setShowCustomCategoryModal(false);
  };

  const handleConfirmRemoveCustomCategory = (catName: string) => {
    safeHaptic('light');
    Alert.alert(
      'Remove Custom Category',
      `Remove "${catName}" from your category list? Existing expenses logged under this category will remain in your history.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            store.removeCustomCategory(catName);
            if (expenseCategory === catName) {
              setExpenseCategory('Food');
            }
          },
        },
      ]
    );
  };

  // Edit Expense Modal states
  const [showEditExpenseModal, setShowEditExpenseModal] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [editingExpenseType, setEditingExpenseType] = useState<'expense' | 'income'>('expense');
  const [editExpenseName, setEditExpenseName] = useState('');
  const [editExpenseAmount, setEditExpenseAmount] = useState('');
  const [editExpenseCategory, setEditExpenseCategory] = useState('Food');
  const [editExpenseNotes, setEditExpenseNotes] = useState('');

  // Add Savings Goal Modal states
  const [showAddGoalModal, setShowAddGoalModal] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalTargetAmount, setGoalTargetAmount] = useState('');
  const [goalCategory, setGoalCategory] = useState('Emergency Fund');
  const [goalTargetDate, setGoalTargetDate] = useState('120');

  const params = useLocalSearchParams<{ action?: string; tab?: string; t?: string }>();
  const { currency: currencyCode, symbol: currencySymbol } = useCurrency();

  const lastHandledKeyRef = React.useRef<string | null>(null);

  const handleRouteParams = React.useCallback(() => {
    const key = `${params.action || ''}_${params.tab || ''}_${params.t || ''}`;
    if (!params.action && !params.tab) return;
    if (lastHandledKeyRef.current === key) return;
    lastHandledKeyRef.current = key;

    if (params.action === 'savings') {
      setActiveTab('savings');
      setShowAllocateUnspentModal(true);
    } else if (params.action === 'goals') {
      setActiveTab('goals');
      setShowAddGoalModal(true);
    } else if (params.action === 'log') {
      setShowExpenseForm(true);
    } else if (params.tab === 'savings' || params.action === 'savings_tab') {
      setActiveTab('savings');
    } else if (params.tab === 'goals') {
      setActiveTab('goals');
    }
  }, [params.action, params.tab, params.t]);

  useFocusEffect(
    React.useCallback(() => {
      setStatusBarStyle(theme.mode === 'dark' ? 'light' : 'dark');
      handleRouteParams();
    }, [theme.mode, handleRouteParams])
  );

  useEffect(() => {
    handleRouteParams();
  }, [handleRouteParams]);

  // Contribute & Edit Savings Modal states
  const [contributeGoalId, setContributeGoalId] = useState<string | null>(null);
  const [contributeAmount, setContributeAmount] = useState('');
  const [editGoalId, setEditGoalId] = useState<string | null>(null);
  const [editGoalName, setEditGoalName] = useState('');
  const [editGoalTargetAmount, setEditGoalTargetAmount] = useState('');
  const [selectedCategoryBreakdown, setSelectedCategoryBreakdown] = useState<string | null>(null);
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [analyticsView, setAnalyticsView] = useState<'category' | 'trend'>('category');
  const [selectedDayBarIndex, setSelectedDayBarIndex] = useState<number | null>(null);

  // Allowance Cycle & Edit Modal states
  const currentCycle = store.budgetType || 'monthly';
  const [showEditAllowanceModal, setShowEditAllowanceModal] = useState(false);
  const [allowanceAmountInput, setAllowanceAmountInput] = useState('');

  // Accounts Balance expansion
  const [isAccountsExpanded, setIsAccountsExpanded] = useState(false);

  // Derived calculations (always local calendar date to match store schedules)
  const todayStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const todayISO = getLocalDateString();

  // Dynamic budget metrics based on current cycle (daily, weekly, or monthly)
  const cycleMetrics = useMemo(
    () => getCycleMetrics(store, currencyCode),
    [store.totalBudget, store.budgetType, store.loggedExpenses, currencyCode]
  );
  const effectiveBudget = cycleMetrics.effectiveBudget;
  const baseAllowanceLimit = store.totalBudget > 0 ? store.totalBudget : effectiveBudget;
  const effectiveSpent = cycleMetrics.spent;
  const effectiveRemaining = cycleMetrics.balance;
  const budgetLeftover = cycleMetrics.balance; // Available balance for savings goals and investing
  const spendRatio = effectiveBudget > 0 ? Math.min(1, effectiveSpent / effectiveBudget) : 0;
  const spendPercentage = Math.round(spendRatio * 100);
  const isOverBudget = effectiveBudget > 0 && effectiveSpent > effectiveBudget;

  // Expenses within the active budget cycle (daily / weekly / monthly) — shared by chart, cards, filters & breakdown
  const cycleExpenses = useMemo(
    () =>
      store.loggedExpenses.filter((e) => {
        if (e.type === 'income') return false;
        if (currentCycle === 'daily') return isTodayDate(e.date);
        if (currentCycle === 'weekly') return isThisWeekDate(e.date);
        return isThisMonthDate(e.date);
      }),
    [store.loggedExpenses, currentCycle]
  );

  const getCycleSpentForCategory = (cat: string) =>
    cycleExpenses.filter((e) => e.category === cat).reduce((s, e) => s + e.amount, 0);

  // Current vs. previous comparable period category totals for explainable spike detection
  const { currentCycleCategoryTotals, previousCycleCategoryTotals } = useMemo(() => {
    const curr: Record<string, number> = {};
    const prev: Record<string, number> = {};
    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);

    for (const e of store.loggedExpenses) {
      if (e.type === 'income') continue;
      const cat = e.category || 'Miscellaneous';
      const amt = Number(e.amount || 0);
      if (amt <= 0) continue;

      const isCurr =
        currentCycle === 'daily'
          ? isTodayDate(e.date)
          : currentCycle === 'weekly'
          ? isThisWeekDate(e.date)
          : isThisMonthDate(e.date);

      if (isCurr) {
        curr[cat] = (curr[cat] || 0) + amt;
        continue;
      }

      const parsed = parseExpenseDate(e.date);
      const itemMidnight = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
      const diffDays = Math.round((todayMidnight - itemMidnight) / 86400000);
      const isPrev =
        currentCycle === 'daily'
          ? diffDays === 1
          : currentCycle === 'weekly'
          ? diffDays >= 7 && diffDays < 14
          : parsed.getFullYear() === prevMonthDate.getFullYear() &&
            parsed.getMonth() === prevMonthDate.getMonth();

      if (isPrev) {
        prev[cat] = (prev[cat] || 0) + amt;
      }
    }

    return { currentCycleCategoryTotals: curr, previousCycleCategoryTotals: prev };
  }, [store.loggedExpenses, currentCycle]);

  // Spending Analytics Breakdown for Donut/Pie Chart (matches active cycleMetrics period)
  const categoryAnalytics = useMemo(() => {
    const relevantExpenses = cycleExpenses;

    const categoryMap: Record<string, number> = {};
    relevantExpenses.forEach((e) => {
      const cat = e.category || 'Custom';
      categoryMap[cat] = (categoryMap[cat] || 0) + e.amount;
    });

    const total = Object.values(categoryMap).reduce((sum, val) => sum + val, 0);

    const slices = Object.entries(categoryMap)
      .map(([category, amount]) => ({
        category,
        amount,
        percentage: total > 0 ? (amount / total) * 100 : 0,
        color: CATEGORY_COLORS[category] || '#64748B',
      }))
      .sort((a, b) => b.amount - a.amount);

    return {
      total,
      slices,
    };
  }, [store.loggedExpenses, currentCycle]);

  // 7-Day Spending Analytics Breakdown for Weekly Bar Chart
  const weeklyAnalytics = useMemo(() => {
    const days: { label: string; dateISO: string; dateStr: string; dayName: string; amount: number; isToday: boolean }[] = [];
    const now = new Date();

    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(now.getDate() - i);
      const iso = getLocalDateString(d);
      const str = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
      const isToday = i === 0;

      const daySpent = store.loggedExpenses
        .filter((e) => {
          if (e.type === 'income') return false;
          const expISO = getLocalDateString(parseExpenseDate(e.date));
          return expISO === iso || e.date === iso || e.date === str;
        })
        .reduce((sum, e) => sum + e.amount, 0);

      days.push({
        label: dayName,
        dateISO: iso,
        dateStr: str,
        dayName,
        amount: daySpent,
        isToday,
      });
    }

    const totalWeeklySpent = days.reduce((sum, d) => sum + d.amount, 0);
    const dailyLimit = effectiveBudget > 0
      ? (currentCycle === 'daily' ? effectiveBudget : currentCycle === 'weekly' ? Math.round(effectiveBudget / 7) : Math.round(effectiveBudget / 30))
      : 200;

    const maxDaySpent = Math.max(...days.map((d) => d.amount), dailyLimit * 1.25, 100);

    return {
      days,
      maxDaySpent,
      totalWeeklySpent,
      dailyLimit,
      dailyAverage: Math.round(totalWeeklySpent / 7),
    };
  }, [store.loggedExpenses, effectiveBudget, currentCycle]);

  // Month navigation helpers
  const currentMonthName = selectedDate.toLocaleDateString('en-US', { month: 'long' });
  const currentYear = selectedDate.getFullYear();

  const handlePrevMonth = () => {
    safeHaptic('light');
    // Always anchor on day 1 so stepping from the 31st never skips February or 30-day months
    setSelectedDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth() - 1, 1));
    setActiveSelectedDay(null);
  };

  const handleNextMonth = () => {
    safeHaptic('light');
    setSelectedDate(new Date(selectedDate.getFullYear(), selectedDate.getMonth() + 1, 1));
    setActiveSelectedDay(null);
  };

  // Generate days in month for the interactive Calendar Strip
  const daysInCurrentMonth = useMemo(() => {
    const year = selectedDate.getFullYear();
    const month = selectedDate.getMonth();
    const daysCount = new Date(year, month + 1, 0).getDate();
    const expenseDatesSet = new Set(
      store.loggedExpenses.map((e) => getLocalDateString(parseExpenseDate(e.date)))
    );
    const daysArr: { dateStr: string; dayNum: number; dayName: string; hasPurchases: boolean }[] = [];

    for (let d = 1; d <= daysCount; d++) {
      const dateObj = new Date(year, month, d);
      const yyyy = year;
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      const dateStr = `${yyyy}-${mm}-${dd}`;
      const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'short' });
      const hasPurchases = expenseDatesSet.has(dateStr);

      daysArr.push({ dateStr, dayNum: d, dayName, hasPurchases });
    }
    return daysArr;
  }, [selectedDate, store.loggedExpenses]);

  // Group transactions by canonical local YYYY-MM-DD date within the selected month/day
  const groupedTransactions = useMemo(() => {
    const groups: { dateKey: string; dateLabel: string; dateSub: string; expenses: Expense[]; total: number }[] = [];
    const targetYear = selectedDate.getFullYear();
    const targetMonth = selectedDate.getMonth();

    let filtered = store.loggedExpenses.filter((e) => {
      const parsed = parseExpenseDate(e.date);
      const expISO = getLocalDateString(parsed);
      if (activeSelectedDay) {
        return expISO === activeSelectedDay;
      }
      return parsed.getFullYear() === targetYear && parsed.getMonth() === targetMonth;
    });

    // Filter by activity type
    if (activityFilter === 'expenses') {
      filtered = filtered.filter((e) => e.type !== 'income');
    } else if (activityFilter === 'income') {
      filtered = filtered.filter((e) => e.type === 'income');
    }

    // Filter by text search query (name, category, notes)
    if (transactionSearchQuery.trim()) {
      const q = transactionSearchQuery.trim().toLowerCase();
      filtered = filtered.filter(
        (e) =>
          (e.name && e.name.toLowerCase().includes(q)) ||
          (e.category && e.category.toLowerCase().includes(q)) ||
          (e.notes && e.notes.toLowerCase().includes(q))
      );
    }

    // Sort descending by local calendar date
    filtered.sort((a, b) => {
      const isoA = getLocalDateString(parseExpenseDate(a.date));
      const isoB = getLocalDateString(parseExpenseDate(b.date));
      return isoB.localeCompare(isoA);
    });

    filtered.forEach((exp) => {
      const parsed = parseExpenseDate(exp.date);
      const dateKey = getLocalDateString(parsed);
      let existing = groups.find((g) => g.dateKey === dateKey);

      if (!existing) {
        const label = parsed.toLocaleDateString('en-US', { weekday: 'long' });
        const sub = parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        existing = { dateKey, dateLabel: label, dateSub: sub, expenses: [], total: 0 };
        groups.push(existing);
      }

      existing.expenses.push(exp);
      existing.total += exp.amount;
    });

    return groups;
  }, [store.loggedExpenses, selectedDate, activeSelectedDay, activityFilter, transactionSearchQuery]);

  // Always fall back to the 4 core categories so fresh/guest accounts never show "0/0"
  const displayCategories = useMemo(() => {
    const base =
      store.selectedCategories && store.selectedCategories.length > 0
        ? store.selectedCategories
        : ['Food', 'Transportation', 'Miscellaneous', 'Entertainment'];
    const custom = store.customCategories || [];
    return Array.from(new Set([...base, ...custom]));
  }, [store.selectedCategories, store.customCategories]);

  // Filtered categories (live search query + status dropdown against overall allowance)
  const filteredCategories = useMemo(() => {
    const allowanceCap = effectiveBudget > 0 ? effectiveBudget : 0;
    return displayCategories.filter((cat) => {
      if (categorySearchQuery.trim()) {
        const query = categorySearchQuery.trim().toLowerCase();
        if (!cat.toLowerCase().includes(query)) return false;
      }
      const spent = cycleExpenses
        .filter((e) => e.category === cat)
        .reduce((s, e) => s + e.amount, 0);
      const ratio = allowanceCap > 0 ? spent / allowanceCap : 0;
      if (categoryFilter === 'overspent') return allowanceCap > 0 && spent > allowanceCap;
      if (categoryFilter === 'warning') return allowanceCap > 0 && spent <= allowanceCap && ratio >= 0.8;
      if (categoryFilter === 'inbudget') return allowanceCap === 0 || ratio < 0.8;
      return true;
    });
  }, [
    displayCategories,
    cycleExpenses,
    effectiveBudget,
    categoryFilter,
    categorySearchQuery,
  ]);

  // Handlers
  const handleLogExpense = () => {
    safeHaptic('medium');
    const amt = parseMaskedNumber(expenseAmount);
    if (!expenseCategory) {
      Alert.alert('Missing Field', 'Please select a category.');
      return;
    }
    if (isNaN(amt) || amt <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount.');
      return;
    }

    const todayStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

    if (transactionType === 'income') {
      const finalPocketMoneyName =
        expenseName.trim() ||
        (expenseCategory === 'Pocket Money' ? 'Pocket Money' : `${expenseCategory} Pocket Money`);
      store.addIncome(finalPocketMoneyName, expenseCategory, amt, todayStr, expenseNotes.trim());
      Alert.alert(
        'Pocket Money Logged!',
        `Pocket money of ${currencySymbol}${amt.toLocaleString()} added to your budget. (+10 XP)`
      );
    } else {
      const isSavingsCategory = expenseCategory.trim().toLowerCase() === 'savings';
      const finalExpenseName = expenseName.trim() || (isSavingsCategory ? 'Savings Deposit' : `${expenseCategory} Purchase`);
      const prevSpent = effectiveSpent;
      store.addExpense(finalExpenseName, expenseCategory, amt, todayStr, expenseNotes.trim());
      if (isSavingsCategory) {
        const cycleLabel = currentCycle.charAt(0).toUpperCase() + currentCycle.slice(1);
        setSavingsCycleFilter(currentCycle as 'daily' | 'weekly' | 'monthly');
        Alert.alert('Saved to Savings History!', `${currencySymbol}${amt.toLocaleString()} added straight to your ${cycleLabel} Savings History. (+10 XP)`);
      } else {
        const thresholdAlert = evaluateBudgetAlert(
          prevSpent,
          prevSpent + amt,
          effectiveBudget,
          currentCycle,
          currencySymbol
        );
        const alertsEnabled = usePreferencesStore.getState().notificationsEnabled !== false;
        if (thresholdAlert && alertsEnabled) {
          if (thresholdAlert.level === 'exceeded') {
            toast.error(thresholdAlert.title, thresholdAlert.message);
          } else {
            toast.warning(thresholdAlert.title, thresholdAlert.message);
          }
          sendPhoneNotificationAsync({
            title: thresholdAlert.title,
            body: thresholdAlert.message,
            channelId: NOTIFICATION_CHANNELS.BUDGET_GUARD,
            data: { type: 'budget_alert', level: thresholdAlert.level },
          }).catch((err) => console.warn('[Budget] Phone budget alert failed:', err));
        }
        Alert.alert('Expense Logged!', `Simulated purchase of ${currencySymbol}${amt.toLocaleString()} recorded. (+10 XP)`);
      }
    }

    setExpenseName('');
    setExpenseAmount('');
    setExpenseNotes('');
    setShowExpenseForm(false);
  };

  const handleOpenEditExpense = (exp: Expense) => {
    safeHaptic('light');
    setEditingExpenseId(exp.id);
    setEditingExpenseType(exp.type === 'income' ? 'income' : 'expense');
    setEditExpenseName(exp.name);
    setEditExpenseAmount(exp.amount.toString());
    setEditExpenseCategory(exp.category);
    setEditExpenseNotes(exp.notes || '');
    setShowEditExpenseModal(true);
  };

  const handleSaveEditExpense = () => {
    safeHaptic('medium');
    const amt = parseMaskedNumber(editExpenseAmount);
    if (isNaN(amt) || amt <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount.');
      return;
    }
    if (editingExpenseId) {
      store.editExpense(editingExpenseId, {
        name: editExpenseName.trim() || 'Updated Transaction',
        amount: amt,
        category: editExpenseCategory,
        notes: editExpenseNotes.trim(),
      });
      setShowEditExpenseModal(false);
      setEditingExpenseId(null);
      Alert.alert('Updated', 'Transaction updated successfully.');
    }
  };

  const handleAddGoal = () => {
    safeHaptic('medium');
    const target = parseMaskedNumber(goalTargetAmount);
    if (!goalName.trim()) {
      Alert.alert('Missing Field', 'Please enter a goal name.');
      return;
    }
    if (isNaN(target) || target <= 0) {
      Alert.alert('Invalid Target', 'Please enter a valid target amount.');
      return;
    }

    store.addSavingsGoal(goalName.trim(), target, goalTargetDate, goalCategory);
    setGoalName('');
    setGoalTargetAmount('');
    setGoalCategory('Emergency Fund');
    setShowAddGoalModal(false);
    Alert.alert('Goal Created!', `Savings goal "${goalName.trim()}" created.`);
  };

  const handleContributeSavings = () => {
    safeHaptic('success');
    const amt = parseMaskedNumber(contributeAmount);
    if (isNaN(amt) || amt <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid contribution amount.');
      return;
    }
    if (amt > cycleMetrics.balance) {
      Alert.alert(
        'Insufficient Balance',
        `You only have ${currencySymbol}${cycleMetrics.balance.toLocaleString()} available in your ${cycleMetrics.cycleName.toLowerCase()}.`
      );
      return;
    }
    if (contributeGoalId) {
      const targetGoal = store.savingsGoals.find((g) => g.id === contributeGoalId);
      const beforeSaved = targetGoal?.currentSavings ?? 0;
      const ok = store.contributeToSavingsGoal(contributeGoalId, amt);
      if (ok) {
        const afterGoal = useGamificationStore.getState().savingsGoals.find((g) => g.id === contributeGoalId);
        const appliedAmt = afterGoal ? Math.max(0, afterGoal.currentSavings - beforeSaved) : amt;
        setContributeGoalId(null);
        setContributeAmount('');
        Alert.alert(
          'Contributed!',
          `${currencySymbol}${appliedAmt.toLocaleString(undefined, { maximumFractionDigits: 2 })} added to savings goal.`
        );
      } else {
        Alert.alert('Unable to Contribute', 'Could not contribute to this savings goal.');
      }
    }
  };

  const handleSaveEditGoal = () => {
    safeHaptic('medium');
    const target = parseMaskedNumber(editGoalTargetAmount);
    if (!editGoalName.trim()) {
      Alert.alert('Missing Field', 'Please enter a goal name.');
      return;
    }
    if (isNaN(target) || target <= 0) {
      Alert.alert('Invalid Target', 'Please enter a valid target amount.');
      return;
    }

    if (editGoalId) {
      store.updateSavingsGoal(editGoalId, {
        name: editGoalName.trim(),
        targetAmount: target,
      });
      setEditGoalId(null);
      setEditGoalName('');
      setEditGoalTargetAmount('');
      Alert.alert('Goal Updated!', `Savings goal "${editGoalName.trim()}" updated successfully.`);
    }
  };

  // Smart Auto-Categorize Logic
  const handleExpenseNameChange = (text: string) => {
    setExpenseName(text);
    if (transactionType === 'income') return;

    const lower = text.toLowerCase();

    const keywordMap: Record<string, string> = {
      // Food
      food: 'Food', mcdonald: 'Food', mcdonalds: 'Food', burger: 'Food',
      jollibee: 'Food', pizza: 'Food', lunch: 'Food', dinner: 'Food',
      breakfast: 'Food', coffee: 'Food', starbucks: 'Food', kfc: 'Food',
      chowking: 'Food', manginasal: 'Food', snacks: 'Food', groceries: 'Food',

      // Transportation
      gas: 'Transportation', uber: 'Transportation', taxi: 'Transportation',
      bus: 'Transportation', train: 'Transportation', jeep: 'Transportation',
      jeepney: 'Transportation', car: 'Transportation', grab: 'Transportation',
      angkas: 'Transportation', joyride: 'Transportation', toll: 'Transportation',
      fuel: 'Transportation',

      // Miscellaneous
      miscellaneous: 'Miscellaneous', misc: 'Miscellaneous', shopping: 'Miscellaneous',
      mall: 'Miscellaneous', clothes: 'Miscellaneous', shoes: 'Miscellaneous',
      lazada: 'Miscellaneous', shopee: 'Miscellaneous', shirt: 'Miscellaneous',
      pants: 'Miscellaneous', other: 'Miscellaneous',

      // Entertainment
      movie: 'Entertainment', netflix: 'Entertainment', game: 'Entertainment',
      spotify: 'Entertainment', cinema: 'Entertainment', arcade: 'Entertainment',
      concert: 'Entertainment', ticket: 'Entertainment'
    };

    // Find the first matching keyword
    for (const [key, categoryName] of Object.entries(keywordMap)) {
      // Use word boundaries or simple includes. Includes is safer for partial matches like "mcdonalds"
      if (lower.includes(key)) {
        if (expenseCategory !== categoryName) {
          setExpenseCategory(categoryName);
          safeHaptic('success'); // gentle feedback that it auto-selected
        }
        break;
      }
    }
  };

  // Radial Ring Dimensions
  const radius = 56;
  const strokeWidth = 10;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - spendRatio * circumference;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <BackgroundSystem mode="tabs" />
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        {/* ==================== EXECUTIVE TOP SCREEN HEADER ==================== */}
        <View style={styles.topHeaderBar}>
          <YStack gap={2}>
            <Text color={theme.text} fontSize={22} fontFamily={Fonts.bold} letterSpacing={-0.4}>
              Budget & Baon
            </Text>
            <Text color={theme.textSecondary} fontSize={11.5} fontFamily={Fonts.medium}>
              {currencyCode} ({currencySymbol}) • Smart Guard
            </Text>
          </YStack>

          {/* Month / Status Pill */}
          <View style={[styles.topStatusPill, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
            <View width={7} height={7} borderRadius={3.5} style={{ backgroundColor: theme.primary }} />
            <Text color={theme.text} fontSize={12} fontFamily={Fonts.bold}>
              {currentMonthName} {currentYear}
            </Text>
          </View>
        </View>

        {/* ==================== SEGMENTED TOP SWITCHER (SINGLE CAPSULE TRACK) ==================== */}
        <View style={styles.capsuleTrackWrapper}>
          <AnimatedSegmentSwitch<'budget' | 'calendar' | 'savings' | 'goals'>
            options={[
              { id: 'budget', label: 'Budget' },
              { id: 'calendar', label: 'Calendar' },
              { id: 'savings', label: 'Savings' },
              { id: 'goals', label: 'Goals' },
            ]}
            activeId={activeTab}
            onChange={(tab) => setActiveTab(tab)}
            height={40}
          />
        </View>

        {/* ==================== ALLOWANCE CYCLE SELECTOR (SINGLE CAPSULE ROW) ==================== */}
        {activeTab === 'budget' && (
          <View style={styles.allowanceTrackWrapper}>
            <XStack gap={8} alignItems="center">
              <View flex={1}>
                <AnimatedSegmentSwitch<'daily' | 'weekly' | 'monthly'>
                  options={[
                    { id: 'daily', label: 'Daily' },
                    { id: 'weekly', label: 'Weekly' },
                    { id: 'monthly', label: 'Monthly' },
                  ]}
                  activeId={currentCycle}
                  onChange={(cycle) => store.setBudgetType(cycle as any)}
                  height={36}
                  fontSize={12}
                />
              </View>
              <TouchableOpacity
                onPress={() => {
                  safeHaptic('light');
                  setAllowanceAmountInput(Number(baseAllowanceLimit.toFixed(2)).toString());
                  setShowEditAllowanceModal(true);
                }}
                style={[styles.allowanceEditBtn, { backgroundColor: theme.primaryTint, borderColor: theme.primaryBorder }]}
                activeOpacity={0.8}
              >
                <Text color={theme.primary} fontSize={11.5} fontFamily={Fonts.bold}>
                  Set {currencySymbol}
                </Text>
              </TouchableOpacity>
            </XStack>
          </View>
        )}

        <ScrollView
          style={styles.scrollContainer}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + 60 + keyboardHeight },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {/* ========================================================================= */}
          {/* TAB 1: BUDGET OVERVIEW (Radial Gauge Hero Dashboard)                      */}
          {/* ========================================================================= */}
          {activeTab === 'budget' && (
            <YStack gap={16}>

              {/* ==================== SPENDING ANALYTICS HERO CARD ==================== */}
              <View style={[styles.analyticsHeroCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                {/* Header Row: Overline + Title + Set Limit Pill */}
                <XStack justifyContent="space-between" alignItems="center" gap={8}>
                  <YStack gap={2} flex={1} marginRight={6}>
                    <Text
                      color={theme.primary}
                      fontSize={10.5}
                      fontFamily={Fonts.bold}
                      letterSpacing={0.6}
                      textTransform="uppercase"
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {currentCycle === 'daily'
                        ? 'DAILY ANALYTICS'
                        : currentCycle === 'weekly'
                          ? 'WEEKLY ANALYTICS'
                          : 'MONTHLY ANALYTICS'}
                    </Text>
                    <Text
                      color={theme.text}
                      fontSize={16.5}
                      fontFamily={Fonts.bold}
                      letterSpacing={-0.3}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      {analyticsView === 'category' ? 'Category Breakdown' : '7-Day Spending Trend'}
                    </Text>
                  </YStack>

                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setAllowanceAmountInput(Number(baseAllowanceLimit.toFixed(2)).toString());
                      setShowEditAllowanceModal(true);
                    }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 }}
                    activeOpacity={0.7}
                  >
                    <Text color={theme.primary} fontSize={12} fontFamily={Fonts.bold} numberOfLines={1}>
                      Limit {currencySymbol}{effectiveBudget.toLocaleString(undefined, { minimumFractionDigits: Number(effectiveBudget.toFixed(2)) % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}
                    </Text>
                    <PhosphorIcon name="Pencil" size={12} color={theme.primary} weight="bold" />
                  </TouchableOpacity>
                </XStack>

                {/* Segment Switch: Categories vs 7-Day Trend */}
                <XStack
                  backgroundColor={theme.backgroundElement}
                  borderRadius={12}
                  padding={3}
                  gap={4}
                  marginTop={2}
                >
                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setAnalyticsView('category');
                    }}
                    style={[
                      styles.analyticsSegmentBtn,
                      analyticsView === 'category' && [
                        styles.analyticsSegmentBtnActive,
                        { backgroundColor: theme.surface },
                      ],
                    ]}
                    activeOpacity={0.7}
                  >
                    <PhosphorIcon
                      name="ChartPie"
                      size={14}
                      color={analyticsView === 'category' ? theme.primary : theme.textSecondary}
                      weight="bold"
                    />
                    <Text
                      color={analyticsView === 'category' ? theme.text : theme.textSecondary}
                      fontSize={11.5}
                      fontFamily={Fonts.bold}
                    >
                      Categories
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setAnalyticsView('trend');
                    }}
                    style={[
                      styles.analyticsSegmentBtn,
                      analyticsView === 'trend' && [
                        styles.analyticsSegmentBtnActive,
                        { backgroundColor: theme.surface },
                      ],
                    ]}
                    activeOpacity={0.7}
                  >
                    <PhosphorIcon
                      name="ChartBar"
                      size={14}
                      color={analyticsView === 'trend' ? theme.primary : theme.textSecondary}
                      weight="bold"
                    />
                    <Text
                      color={analyticsView === 'trend' ? theme.text : theme.textSecondary}
                      fontSize={11.5}
                      fontFamily={Fonts.bold}
                    >
                      7-Day Trend
                    </Text>
                  </TouchableOpacity>
                </XStack>

                {/* VIEW 1: Donut Chart Visual + Category Slices Legend */}
                {analyticsView === 'category' && (
                  categoryAnalytics.total === 0 ? (
                    <YStack alignItems="center" justifyContent="center" paddingVertical={28} gap={10}>
                      <View
                        style={[
                          styles.catAnalyticIconCircle,
                          {
                            width: 56,
                            height: 56,
                            borderRadius: 28,
                            backgroundColor: theme.primaryTint,
                          },
                        ]}
                      >
                        <PhosphorIcon name="PiggyBank" size={28} color={theme.primary} weight="duotone" />
                      </View>
                      <Text color={theme.text} fontSize={15} fontFamily={Fonts.bold} textAlign="center">
                        No purchases logged yet
                      </Text>
                      <Text
                        color={theme.textSecondary}
                        fontSize={12.5}
                        fontFamily={Fonts.medium}
                        lineHeight={18}
                        textAlign="center"
                        maxWidth={280}
                      >
                        {effectiveBudget > 0
                          ? `All ${currencySymbol}${effectiveBudget.toLocaleString()} is intact. Log an expense below to see your spending analytics!`
                          : 'Set your budget or log an expense below to see your spending analytics!'}
                      </Text>
                    </YStack>
                  ) : (
                    <YStack gap={16} paddingVertical={4}>
                      {/* Enlarged 190px Hero Donut Chart */}
                      <View style={styles.donutWrapper}>
                        <Svg width={190} height={190} viewBox="0 0 190 190">
                          {/* Background Inactive Ring */}
                          <Circle
                            cx={95}
                            cy={95}
                            r={72}
                            stroke={isDark ? '#1E293B' : '#F1F5F9'}
                            strokeWidth={18}
                            fill="none"
                          />

                          {/* Render Colored Slices */}
                          {(() => {
                            const C = 2 * Math.PI * 72; // ~452.39
                            let accAngle = -90; // Start at 12 o'clock

                            return categoryAnalytics.slices.map((slice, sIdx) => {
                              const sliceFraction = slice.amount / categoryAnalytics.total;
                              const sliceAngle = sliceFraction * 360;
                              const strokeLen = Math.max(0, sliceFraction * C - (categoryAnalytics.slices.length > 1 ? 3 : 0));
                              const rot = accAngle;
                              accAngle += sliceAngle;
                              const isSelected = selectedCategoryBreakdown === slice.category;

                              return (
                                <Circle
                                  key={slice.category + sIdx}
                                  cx={95}
                                  cy={95}
                                  r={72}
                                  stroke={slice.color}
                                  strokeWidth={isSelected ? 22 : 18}
                                  fill="none"
                                  strokeDasharray={`${strokeLen} ${C}`}
                                  transform={`rotate(${rot} 95 95)`}
                                  strokeLinecap="round"
                                  opacity={selectedCategoryBreakdown ? (isSelected ? 1 : 0.35) : 1}
                                />
                              );
                            });
                          })()}
                        </Svg>

                        {/* Interactive Center Metric Text inside Donut Hole */}
                        <TouchableOpacity
                          activeOpacity={0.8}
                          onPress={() => {
                            if (selectedCategoryBreakdown) {
                              safeHaptic('light');
                              setSelectedCategoryBreakdown(null);
                            }
                          }}
                          style={styles.donutCenterTextWrapper}
                        >
                          {(() => {
                            const activeSlice = selectedCategoryBreakdown
                              ? categoryAnalytics.slices.find((s) => s.category === selectedCategoryBreakdown)
                              : null;

                            if (activeSlice) {
                              return (
                                <YStack alignItems="center" gap={2}>
                                  <Text
                                    color={activeSlice.color}
                                    fontSize={10}
                                    fontFamily={Fonts.bold}
                                    letterSpacing={0.8}
                                    textTransform="uppercase"
                                    numberOfLines={1}
                                  >
                                    {activeSlice.category}
                                  </Text>
                                  <Text
                                    color={theme.text}
                                    fontSize={21}
                                    fontFamily={Fonts.extraBold}
                                    numberOfLines={1}
                                    textAlign="center"
                                  >
                                    {currencySymbol}{Math.round(activeSlice.amount).toLocaleString()}
                                  </Text>
                                  <View
                                    style={[
                                      styles.statusCapsule,
                                      { backgroundColor: `${activeSlice.color}20` },
                                    ]}
                                  >
                                    <Text
                                      color={activeSlice.color}
                                      fontSize={10.5}
                                      fontFamily={Fonts.bold}
                                      numberOfLines={1}
                                    >
                                      {Math.round(activeSlice.percentage)}% of spent
                                    </Text>
                                  </View>
                                </YStack>
                              );
                            }

                            return (
                              <YStack alignItems="center" gap={2}>
                                <Text
                                  color={theme.textSecondary}
                                  fontSize={10}
                                  fontFamily={Fonts.bold}
                                  letterSpacing={0.8}
                                  textTransform="uppercase"
                                  numberOfLines={1}
                                >
                                  TOTAL SPENT
                                </Text>
                                <Text
                                  color={theme.text}
                                  fontSize={21}
                                  fontFamily={Fonts.extraBold}
                                  numberOfLines={1}
                                  textAlign="center"
                                >
                                  {currencySymbol}{Math.round(categoryAnalytics.total).toLocaleString()}
                                </Text>
                                <View
                                  style={[
                                    styles.statusCapsule,
                                    {
                                      backgroundColor:
                                        isOverBudget
                                          ? 'rgba(239, 68, 68, 0.12)'
                                          : theme.primaryTint,
                                    },
                                  ]}
                                >
                                  <Text
                                    color={isOverBudget ? '#EF4444' : theme.primary}
                                    fontSize={10.5}
                                    fontFamily={Fonts.bold}
                                    numberOfLines={1}
                                  >
                                    {effectiveBudget > 0 ? `${spendPercentage}% of limit` : 'No limit set'}
                                  </Text>
                                </View>
                              </YStack>
                            );
                          })()}
                        </TouchableOpacity>
                      </View>

                      {/* Category Breakdown Full-Width Rows */}
                      <YStack gap={8} width="100%">
                        <XStack justifyContent="space-between" alignItems="center" paddingHorizontal={2}>
                          <Text
                            color={theme.textSecondary}
                            fontSize={11.5}
                            fontFamily={Fonts.bold}
                            textTransform="uppercase"
                            letterSpacing={0.6}
                          >
                            Spending by Category
                          </Text>
                          {selectedCategoryBreakdown && (
                            <TouchableOpacity
                              onPress={() => {
                                safeHaptic('light');
                                setSelectedCategoryBreakdown(null);
                              }}
                              activeOpacity={0.7}
                            >
                              <Text color={theme.primary} fontSize={11.5} fontFamily={Fonts.bold}>
                                Show All
                              </Text>
                            </TouchableOpacity>
                          )}
                        </XStack>

                        {/* Display items: 4 by default or all if expanded */}
                        {(showAllCategories
                          ? categoryAnalytics.slices
                          : categoryAnalytics.slices.slice(0, 4)
                        ).map((slice) => {
                          const isSelected = selectedCategoryBreakdown === slice.category;
                          return (
                            <TouchableOpacity
                              key={slice.category}
                              onPress={() => {
                                safeHaptic('light');
                                setSelectedCategoryBreakdown(
                                  isSelected ? null : slice.category
                                );
                              }}
                              activeOpacity={0.7}
                              style={[
                                styles.categoryAnalyticItem,
                                isDark && styles.categoryAnalyticItemDark,
                                isSelected && {
                                  borderColor: slice.color,
                                  borderWidth: 1.5,
                                  backgroundColor: isDark ? `${slice.color}18` : `${slice.color}0D`,
                                },
                              ]}
                            >
                              <XStack alignItems="center" justifyContent="space-between" gap={10}>
                                {/* Icon + Category Name */}
                                <XStack alignItems="center" gap={10} flex={1}>
                                  <View
                                    style={[
                                      styles.catAnalyticIconCircle,
                                      { backgroundColor: `${slice.color}20` },
                                    ]}
                                  >
                                    <PhosphorIcon
                                      name={CATEGORY_ICONS[slice.category] || 'Question'}
                                      size={17}
                                      color={slice.color}
                                      weight="bold"
                                    />
                                  </View>
                                  <YStack flex={1} gap={3}>
                                    <Text
                                      color={theme.text}
                                      fontSize={13}
                                      fontFamily={Fonts.bold}
                                      numberOfLines={1}
                                      ellipsizeMode="tail"
                                    >
                                      {slice.category}
                                    </Text>
                                    {/* Visual Mini Progress Bar */}
                                    <View style={styles.miniCategoryTrack}>
                                      <View
                                        style={[
                                          styles.miniCategoryFill,
                                          {
                                            width: `${Math.min(100, Math.max(5, slice.percentage))}%`,
                                            backgroundColor: slice.color,
                                          },
                                        ]}
                                      />
                                    </View>
                                  </YStack>
                                </XStack>

                                {/* Amount & Percentage */}
                                <YStack alignItems="flex-end" gap={2} flexShrink={0}>
                                  <Text color={theme.text} fontSize={13} fontFamily={Fonts.bold}>
                                    {currencySymbol}{slice.amount.toLocaleString()}
                                  </Text>
                                  <View
                                    style={[
                                      styles.categoryPercentBadge,
                                      {
                                        backgroundColor: isDark
                                          ? 'rgba(255, 255, 255, 0.08)'
                                          : '#F1F5F9',
                                      },
                                    ]}
                                  >
                                    <Text
                                      color={theme.textSecondary}
                                      fontSize={10}
                                      fontFamily={Fonts.bold}
                                    >
                                      {Math.round(slice.percentage)}%
                                    </Text>
                                  </View>
                                </YStack>
                              </XStack>
                            </TouchableOpacity>
                          );
                        })}

                        {/* Expand / Collapse Button if more than 4 categories */}
                        {categoryAnalytics.slices.length > 4 && (
                          <TouchableOpacity
                            onPress={() => {
                              safeHaptic('light');
                              setShowAllCategories(!showAllCategories);
                            }}
                            style={{
                              alignItems: 'center',
                              paddingVertical: 6,
                              marginTop: 2,
                            }}
                            activeOpacity={0.7}
                          >
                            <Text color={theme.primary} fontSize={12} fontFamily={Fonts.bold}>
                              {showAllCategories
                                ? 'Show Less'
                                : `+${categoryAnalytics.slices.length - 4} more categories`}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </YStack>
                    </YStack>
                  )
                )}

                {/* VIEW 2: 7-Day Spending Bar Chart */}
                {analyticsView === 'trend' && (
                  <YStack gap={14} paddingVertical={8}>
                    {/* Top Stat Summary Pills */}
                    <XStack justifyContent="space-between" alignItems="center" gap={6}>
                      <YStack
                        flex={1}
                        backgroundColor={isDark ? '#1E293B' : '#F8FAFC'}
                        paddingVertical={8}
                        paddingHorizontal={8}
                        borderRadius={12}
                        borderWidth={1}
                        borderColor={isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0'}
                        alignItems="center"
                      >
                        <Text color={theme.textSecondary} fontSize={9} fontFamily={Fonts.bold} textTransform="uppercase">
                          7-Day Total
                        </Text>
                        <Text color={theme.text} fontSize={13.5} fontFamily={Fonts.extraBold} numberOfLines={1}>
                          {currencySymbol}{Math.round(weeklyAnalytics.totalWeeklySpent).toLocaleString()}
                        </Text>
                      </YStack>

                      <YStack
                        flex={1}
                        backgroundColor={isDark ? '#1E293B' : '#F8FAFC'}
                        paddingVertical={8}
                        paddingHorizontal={8}
                        borderRadius={12}
                        borderWidth={1}
                        borderColor={isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0'}
                        alignItems="center"
                      >
                        <Text color={theme.textSecondary} fontSize={9} fontFamily={Fonts.bold} textTransform="uppercase">
                          Daily Average
                        </Text>
                        <Text color={theme.text} fontSize={13.5} fontFamily={Fonts.extraBold} numberOfLines={1}>
                          {currencySymbol}{weeklyAnalytics.dailyAverage.toLocaleString()}
                        </Text>
                      </YStack>

                      <YStack
                        flex={1}
                        backgroundColor={isDark ? '#1E293B' : '#F8FAFC'}
                        paddingVertical={8}
                        paddingHorizontal={8}
                        borderRadius={12}
                        borderWidth={1}
                        borderColor={isDark ? 'rgba(255,255,255,0.06)' : '#E2E8F0'}
                        alignItems="center"
                      >
                        <Text color={theme.textSecondary} fontSize={9} fontFamily={Fonts.bold} textTransform="uppercase">
                          Daily Target
                        </Text>
                        <Text color={theme.primary} fontSize={13.5} fontFamily={Fonts.extraBold} numberOfLines={1}>
                          {currencySymbol}{weeklyAnalytics.dailyLimit.toLocaleString()}
                        </Text>
                      </YStack>
                    </XStack>

                    {/* The 7-Day Vertical Bars Container */}
                    <View style={styles.weeklyBarChartContainer}>
                      {/* Target Limit Dotted Guide Line */}
                      {(() => {
                        const targetYRatio = Math.min(0.85, weeklyAnalytics.dailyLimit / weeklyAnalytics.maxDaySpent);
                        const targetBottom = targetYRatio * 110;
                        return (
                          <View
                            style={[
                              styles.targetGuideLine,
                              { bottom: targetBottom + 28 },
                            ]}
                          >
                            <View style={styles.targetGuideLineDash} />
                            <Text color="#F59E0B" fontSize={8.5} fontFamily={Fonts.bold} style={styles.targetGuideLabel}>
                              Target {currencySymbol}{weeklyAnalytics.dailyLimit.toLocaleString()}
                            </Text>
                          </View>
                        );
                      })()}

                      {/* 7 Columns */}
                      <XStack justifyContent="space-between" alignItems="flex-end" height={150} width="100%" paddingHorizontal={4}>
                        {weeklyAnalytics.days.map((day, idx) => {
                          const isSelected = selectedDayBarIndex === idx;
                          const heightRatio = weeklyAnalytics.maxDaySpent > 0 ? day.amount / weeklyAnalytics.maxDaySpent : 0;
                          const barHeight = Math.max(day.amount > 0 ? 10 : 4, heightRatio * 110);
                          const isOver = day.amount > weeklyAnalytics.dailyLimit;
                          const barColor = isOver ? '#EF4444' : day.amount > 0 ? theme.primary : isDark ? '#334155' : '#CBD5E1';

                          return (
                            <TouchableOpacity
                              key={day.dateISO}
                              onPress={() => {
                                safeHaptic('light');
                                setSelectedDayBarIndex(isSelected ? null : idx);
                              }}
                              style={styles.dayBarCol}
                              activeOpacity={0.7}
                            >
                              {/* Floating Amount Tag */}
                              <Text
                                color={isOver ? '#EF4444' : isSelected ? theme.primary : theme.textSecondary}
                                fontSize={8.5}
                                fontFamily={Fonts.bold}
                                numberOfLines={1}
                                style={styles.barTopAmountText}
                              >
                                {day.amount > 0 ? `${Math.round(day.amount)}` : ''}
                              </Text>

                              {/* Bar Pillar Track */}
                              <View
                                style={[
                                  styles.barPillarTrack,
                                  isDark && styles.barPillarTrackDark,
                                  isSelected && { borderColor: barColor, borderWidth: 1.5 },
                                ]}
                              >
                                <View
                                  style={[
                                    styles.barPillarFill,
                                    {
                                      height: barHeight,
                                      backgroundColor: barColor,
                                      opacity: day.amount === 0 ? 0.35 : 1,
                                    },
                                  ]}
                                />
                              </View>

                              {/* Day Label underneath */}
                              <YStack alignItems="center" gap={2} marginTop={6}>
                                <Text
                                  color={day.isToday ? theme.primary : isSelected ? theme.text : theme.textSecondary}
                                  fontSize={11}
                                  fontFamily={day.isToday || isSelected ? Fonts.bold : Fonts.medium}
                                >
                                  {day.dayName}
                                </Text>
                                {day.isToday && (
                                  <View width={4} height={4} borderRadius={2} style={{ backgroundColor: theme.primary }} />
                                )}
                              </YStack>
                            </TouchableOpacity>
                          );
                        })}
                      </XStack>
                    </View>

                    {/* Selected Day Feedback or Hint */}
                    {selectedDayBarIndex !== null && weeklyAnalytics.days[selectedDayBarIndex] ? (
                      <View
                        style={[
                          styles.selectedDayFeedbackPill,
                          isDark && styles.selectedDayFeedbackPillDark,
                        ]}
                      >
                        <XStack justifyContent="space-between" alignItems="center">
                          <XStack alignItems="center" gap={6}>
                            <View
                              width={8}
                              height={8}
                              borderRadius={4}
                              backgroundColor={
                                weeklyAnalytics.days[selectedDayBarIndex].amount > weeklyAnalytics.dailyLimit
                                  ? '#EF4444'
                                  : theme.primary
                              }
                            />
                            <Text color={theme.text} fontSize={12} fontFamily={Fonts.bold}>
                              {weeklyAnalytics.days[selectedDayBarIndex].dayName} ({weeklyAnalytics.days[selectedDayBarIndex].dateStr})
                            </Text>
                          </XStack>
                          <Text
                            color={
                              weeklyAnalytics.days[selectedDayBarIndex].amount > weeklyAnalytics.dailyLimit
                                ? '#EF4444'
                                : theme.primary
                            }
                            fontSize={12}
                            fontFamily={Fonts.bold}
                          >
                            {currencySymbol}{weeklyAnalytics.days[selectedDayBarIndex].amount.toLocaleString()}
                            {weeklyAnalytics.days[selectedDayBarIndex].amount > weeklyAnalytics.dailyLimit
                              ? ` (+${currencySymbol}${(weeklyAnalytics.days[selectedDayBarIndex].amount - weeklyAnalytics.dailyLimit).toLocaleString()} over)`
                              : ' (In Budget)'}
                          </Text>
                        </XStack>
                      </View>
                    ) : (
                      <Text
                        color={theme.textSecondary}
                        fontSize={11}
                        fontFamily={Fonts.medium}
                        textAlign="center"
                        opacity={0.7}
                      >
                        💡 Tap any day bar to inspect your spending habit
                      </Text>
                    )}
                  </YStack>
                )}

                {/* Bottom Financial Health Summary Bar */}
                <XStack
                  justifyContent="space-between"
                  alignItems="center"
                  paddingTop={12}
                  borderTopWidth={1}
                  borderTopColor={isDark ? '#334155' : '#E5E7EB'}
                  gap={8}
                >
                  <XStack alignItems="center" gap={6} flex={1} marginRight={6}>
                    <View
                      width={6}
                      height={6}
                      borderRadius={3}
                      backgroundColor={effectiveSpent > effectiveBudget ? '#EF4444' : theme.primary}
                      flexShrink={0}
                    />
                    <Text
                      color={theme.textSecondary}
                      fontSize={11.5}
                      fontFamily={Fonts.medium}
                      numberOfLines={1}
                      ellipsizeMode="tail"
                    >
                      Remaining: <Text color={effectiveSpent > effectiveBudget ? '#EF4444' : theme.primary} fontFamily={Fonts.bold}>{currencySymbol}{effectiveRemaining.toLocaleString()}</Text>
                    </Text>
                  </XStack>

                  <Text
                    color={effectiveSpent > effectiveBudget ? '#EF4444' : theme.primary}
                    fontSize={11.5}
                    fontFamily={Fonts.bold}
                    numberOfLines={1}
                    flexShrink={0}
                  >
                    {effectiveSpent > effectiveBudget
                      ? `Over by ${currencySymbol}${(effectiveSpent - effectiveBudget).toLocaleString()}`
                      : 'On Track'}
                  </Text>
                </XStack>
              </View>

              {/* Period-over-Period Budget Insights */}
              <BudgetInsightsCard
                loggedExpenses={store.loggedExpenses || []}
                cycle={(store.budgetType || 'monthly') as 'daily' | 'weekly' | 'monthly'}
                currentSpent={effectiveSpent}
                currencySymbol={currencySymbol}
              />

              {/* Monthly Recap Summary Card */}
              <MonthlyRecapCard
                loggedExpenses={store.loggedExpenses || []}
                savingsRecords={store.savingsRecords || []}
                currencySymbol={currencySymbol}
                xp={store.xp || 0}
                streakDays={store.streakDays || 0}
              />

              {/* RB-PFDSE Decision Support & Investment Gate */}
              <DecisionSupportCard
                compact={true}
                budget={effectiveBudget}
                spent={effectiveSpent}
                isBudgetSetupComplete={store.isBudgetSetupComplete || effectiveBudget > 0}
                assets={Object.values(marketAssets)}
                currencySymbol={currencySymbol}
                currentCategoryTotals={currentCycleCategoryTotals}
                previousCategoryTotals={previousCycleCategoryTotals}
                recurringSchedules={store.recurringSchedules || []}
                savingsGoals={store.savingsGoals || []}
                onPressSetBudget={() => {
                  setAllowanceAmountInput(Number(baseAllowanceLimit.toFixed(2)).toString());
                  setShowEditAllowanceModal(true);
                }}
                onPressAllocateRecommended={(amt) => {
                  const ok = store.allocateToSimulation(amt);
                  if (ok) {
                    Alert.alert(
                      'Recommended Allocation Transferred',
                      `${currencySymbol}${amt.toFixed(2)} (20% of remaining budget) moved to Investment Sandbox.`
                    );
                  }
                }}
              />

              {/* Automated Recurring Allowance & Expense Schedules */}
              <RecurringTransactionsCard
                schedules={store.recurringSchedules || []}
                currencySymbol={currencySymbol}
                todayISO={todayISO}
                nextCycleISO={(freq) => advanceRecurringDate(todayISO, freq)}
                onAddSchedule={(sched) => {
                  store.addRecurringSchedule(sched);
                  Alert.alert(
                    'Schedule Saved',
                    `"${sched.name}" will auto-record ${sched.frequency}.`
                  );
                }}
                onToggleSchedule={(id) => store.toggleRecurringSchedule(id)}
                onDeleteSchedule={(id) => store.deleteRecurringSchedule(id)}
              />

              {/* 3. Category Budgets Section with Search Bar & Dropdown Filter */}
              <YStack gap={12}>
                <XStack justifyContent="space-between" alignItems="center">
                  <XStack alignItems="center" gap={8}>
                    <Text color={theme.text} fontSize={18} fontFamily={Fonts.bold} letterSpacing={-0.3}>
                      Budgets
                    </Text>
                    <View
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 2,
                        borderRadius: 12,
                        backgroundColor: theme.mode === 'hybrid' || theme.mode === 'light' ? '#E2E8F0' : '#1E293B',
                      }}
                    >
                      <Text color={theme.textSecondary} fontSize={11} fontFamily={Fonts.bold}>
                        {filteredCategories.length}/{displayCategories.length}
                      </Text>
                    </View>
                  </XStack>

                  <XStack alignItems="center" gap={8}>
                    {(categoryFilter !== 'all' || categorySearchQuery.length > 0) && (
                      <TouchableOpacity
                        onPress={() => {
                          safeHaptic('light');
                          setCategorySearchQuery('');
                          setCategoryFilter('all');
                          setShowCategoryDropdown(false);
                        }}
                        activeOpacity={0.7}
                        style={styles.resetFilterBtn}
                      >
                        <PhosphorIcon name="ArrowClockwise" size={11} color="#EF4444" />
                        <Text color="#EF4444" fontSize={11} fontFamily={Fonts.bold}>
                          Reset
                        </Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      onPress={() => {
                        safeHaptic('light');
                        setShowCustomCategoryModal(true);
                      }}
                      activeOpacity={0.75}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 4,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 12,
                        backgroundColor: theme.primaryTint,
                        borderWidth: 1,
                        borderColor: theme.primaryBorder,
                      }}
                    >
                      <PhosphorIcon name="Plus" size={12} color={theme.primary} weight="bold" />
                      <Text color={theme.primary} fontSize={11.5} fontFamily={Fonts.bold}>
                        Category
                      </Text>
                    </TouchableOpacity>
                  </XStack>
                </XStack>

                {/* Budgets Sub-Tab Switcher: Spending vs Recommended Split */}
                <AnimatedSegmentSwitch<'spending' | 'split'>
                  options={[
                    { id: 'spending', label: 'Spending' },
                    { id: 'split', label: 'Recommended Split' },
                  ]}
                  activeId={budgetsSubTab}
                  onChange={(tab) => setBudgetsSubTab(tab)}
                  height={36}
                  fontSize={12}
                />

                {budgetsSubTab === 'split' ? (
                  <View
                    style={[
                      styles.categoryCard,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                        borderWidth: 1,
                        gap: 12,
                      },
                    ]}
                  >
                    <XStack alignItems="center" justifyContent="space-between">
                      <XStack alignItems="center" gap={6}>
                        <PhosphorIcon name="Sparkle" size={16} color={theme.primary} weight="fill" />
                        <Text color={theme.text} fontSize={14.5} fontFamily={Fonts.bold}>
                          Recommended Category Split
                        </Text>
                      </XStack>
                      <Text color={theme.primary} fontSize={12} fontFamily={Fonts.bold}>
                        {currencySymbol}{effectiveBudget.toLocaleString()}
                      </Text>
                    </XStack>

                    <Text color={theme.textSecondary} fontSize={11.5} fontFamily={Fonts.medium}>
                      Suggested guide for your {currentCycle} allowance. No fixed per-category cap — spend flexibly as long as your total fits {currencySymbol}{effectiveBudget.toLocaleString()}.
                    </Text>

                    <YStack gap={10}>
                      {[
                        { category: 'Food', label: 'Food & Drinks', pct: 0.40 },
                        { category: 'Transportation', label: 'Transportation', pct: 0.25 },
                        { category: 'Miscellaneous', label: 'Miscellaneous', pct: 0.20 },
                        { category: 'Entertainment', label: 'Entertainment', pct: 0.15 },
                      ].map((row) => {
                        const suggested = Math.round(effectiveBudget * row.pct);
                        const spent = getCycleSpentForCategory(row.category);
                        const catColor = CATEGORY_COLORS[row.category] || '#10B981';

                        return (
                          <XStack
                            key={row.category}
                            alignItems="center"
                            justifyContent="space-between"
                            paddingVertical={8}
                            borderBottomWidth={row.category === 'Entertainment' ? 0 : 1}
                            borderBottomColor={theme.border}
                          >
                            <XStack alignItems="center" gap={10} flex={1}>
                              <PhosphorCategoryIcon
                                name={row.category}
                                size={22}
                                primaryColor={theme.mode === 'dark' ? '#1E293B' : '#0F172A'}
                                accentColor={catColor}
                              />
                              <YStack flex={1}>
                                <Text color={theme.text} fontSize={13.5} fontFamily={Fonts.bold}>
                                  {row.label} ({Math.round(row.pct * 100)}%)
                                </Text>
                                <Text color={theme.textSecondary} fontSize={11} fontFamily={Fonts.medium}>
                                  Spent so far: {currencySymbol}{spent.toLocaleString()}
                                </Text>
                              </YStack>
                            </XStack>
                            <Text color={theme.primary} fontSize={14} fontFamily={Fonts.bold}>
                              {currencySymbol}{suggested.toLocaleString()}
                            </Text>
                          </XStack>
                        );
                      })}
                    </YStack>
                  </View>
                ) : (
                <>

                {/* Unified Pro Fintech Action Bar: Search Bar + Filter Dropdown Toggle */}
                <XStack gap={8} alignItems="center">
                  {/* Expanded Live Search Input */}
                  <XStack
                    flex={1}
                    backgroundColor={theme.surface}
                    borderRadius={12}
                    borderWidth={1}
                    borderColor={theme.border}
                    paddingHorizontal={12}
                    height={42}
                    alignItems="center"
                    gap={8}
                  >
                    <PhosphorIcon name="MagnifyingGlass" size={16} color={theme.textSecondary} />
                    <TextInput
                      placeholder="Search budgets..."
                      placeholderTextColor={theme.textSecondary}
                      value={categorySearchQuery}
                      onChangeText={setCategorySearchQuery}
                      style={{
                        flex: 1,
                        color: theme.text,
                        fontSize: 13,
                        fontFamily: Fonts.regular,
                        padding: 0,
                      }}
                    />
                    {categorySearchQuery.length > 0 && (
                      <TouchableOpacity
                        onPress={() => setCategorySearchQuery('')}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      >
                        <PhosphorIcon name="XCircle" size={16} color={theme.textSecondary} />
                      </TouchableOpacity>
                    )}
                  </XStack>

                  {/* Filter Dropdown Toggle Button */}
                  <TouchableOpacity
                    onPress={() => {
                      safeHaptic('light');
                      setShowCategoryDropdown((prev) => !prev);
                    }}
                    activeOpacity={0.7}
                    style={[
                      styles.filterDropdownToggle,
                      {
                        backgroundColor: categoryFilter !== 'all' || showCategoryDropdown
                          ? theme.primaryTint
                          : theme.surface,
                        borderColor: categoryFilter !== 'all' || showCategoryDropdown
                          ? theme.primary
                          : theme.border,
                      },
                    ]}
                  >
                    <XStack alignItems="center" gap={6}>
                      <PhosphorIcon
                        name="FunnelSimple"
                        size={16}
                        color={categoryFilter !== 'all' || showCategoryDropdown ? theme.primary : theme.textSecondary}
                        weight={categoryFilter !== 'all' ? 'bold' : 'regular'}
                      />
                      <Text
                        fontSize={12.5}
                        fontFamily={Fonts.semiBold}
                        color={categoryFilter !== 'all' || showCategoryDropdown ? theme.primary : theme.text}
                        numberOfLines={1}
                      >
                        {categoryFilter === 'all'
                          ? 'Filter'
                          : categoryFilter === 'overspent'
                            ? 'Overspent'
                            : categoryFilter === 'warning'
                              ? 'Warning'
                              : 'Within Budget'}
                      </Text>
                      <PhosphorIcon
                        name={showCategoryDropdown ? 'CaretUp' : 'CaretDown'}
                        size={12}
                        color={categoryFilter !== 'all' || showCategoryDropdown ? theme.primary : theme.textSecondary}
                        weight="bold"
                      />
                    </XStack>
                  </TouchableOpacity>
                </XStack>

                {/* Filter Dropdown Menu Tray */}
                {showCategoryDropdown && (
                  <View
                    style={[
                      styles.dropdownMenu,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    {[
                      {
                        id: 'all' as const,
                        label: 'All Budgets',
                        sublabel: 'Show all selected category budgets',
                        icon: 'SquaresFour' as const,
                        color: theme.text,
                      },
                      {
                        id: 'overspent' as const,
                        label: 'Overspending',
                        sublabel: 'Exceeding target budget limit (>100%)',
                        icon: 'ShieldWarning' as const,
                        color: '#EF4444',
                      },
                      {
                        id: 'warning' as const,
                        label: 'Warning',
                        sublabel: 'Approaching budget limit (80% – 100%)',
                        icon: 'Warning' as const,
                        color: '#F59E0B',
                      },
                      {
                        id: 'inbudget' as const,
                        label: 'Within Budget',
                        sublabel: 'Safe spending below warning threshold (<80%)',
                        icon: 'CheckCircle' as const,
                        color: theme.primary,
                      },
                    ].map((option, idx, arr) => {
                      const isSelected = categoryFilter === option.id;
                      return (
                        <TouchableOpacity
                          key={option.id}
                          onPress={() => {
                            safeHaptic('light');
                            setCategoryFilter(option.id);
                            setShowCategoryDropdown(false);
                          }}
                          activeOpacity={0.7}
                          style={[
                            styles.dropdownOption,
                            isSelected && {
                              backgroundColor: theme.primaryTint,
                            },
                            idx < arr.length - 1 && {
                              borderBottomWidth: 1,
                              borderBottomColor: theme.mode === 'hybrid' || theme.mode === 'light' ? '#F1F5F9' : 'rgba(255, 255, 255, 0.06)',
                            },
                          ]}
                        >
                          <XStack alignItems="center" justifyContent="space-between" flex={1}>
                            <XStack alignItems="center" gap={10} flex={1}>
                              <View
                                style={[
                                  styles.dropdownIconCircle,
                                  {
                                    backgroundColor: isSelected
                                      ? theme.primaryTint
                                      : (theme.mode === 'hybrid' || theme.mode === 'light' ? '#F8FAFC' : 'rgba(255, 255, 255, 0.05)'),
                                  },
                                ]}
                              >
                                <PhosphorIcon
                                  name={option.icon}
                                  size={16}
                                  color={isSelected ? theme.primary : option.color}
                                  weight={isSelected ? 'bold' : 'regular'}
                                />
                              </View>
                              <YStack flex={1}>
                                <Text
                                  color={isSelected ? theme.primary : theme.text}
                                  fontSize={13}
                                  fontFamily={Fonts.bold}
                                >
                                  {option.label}
                                </Text>
                                <Text
                                  color={theme.textSecondary}
                                  fontSize={10.5}
                                  fontFamily={Fonts.medium}
                                >
                                  {option.sublabel}
                                </Text>
                              </YStack>
                            </XStack>
                            {isSelected && (
                              <PhosphorIcon name="Check" size={16} color={theme.primary} weight="bold" />
                            )}
                          </XStack>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                {/* Category Item Cards */}
                <YStack gap={10}>
                  {filteredCategories.length === 0 && (
                    <View
                      style={[
                        styles.emptyStateCard,
                        {
                          backgroundColor: theme.surface,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <View style={styles.emptyIconCircle}>
                        <PhosphorIcon name="MagnifyingGlass" size={22} color={theme.textSecondary} />
                      </View>
                      <Text color={theme.text} fontSize={14} fontFamily={Fonts.bold} textAlign="center">
                        No budgets found
                      </Text>
                      <Text
                        color={theme.textSecondary}
                        fontSize={12}
                        fontFamily={Fonts.medium}
                        textAlign="center"
                        style={{ marginTop: 2, marginBottom: 12 }}
                      >
                        {categorySearchQuery.trim()
                          ? `No categories matching "${categorySearchQuery}"`
                          : categoryFilter === 'all'
                          ? 'Tap "+ Category" above to add your first spending category.'
                          : `No categories currently matching the "${
                              categoryFilter === 'overspent'
                                ? 'Overspent'
                                : categoryFilter === 'warning'
                                ? 'Near Limit'
                                : 'Within Budget'
                            }" filter.`}
                      </Text>
                      <TouchableOpacity
                        onPress={() => {
                          safeHaptic('light');
                          setCategorySearchQuery('');
                          setCategoryFilter('all');
                        }}
                        activeOpacity={0.8}
                        style={[styles.emptyResetBtn, { backgroundColor: theme.primary }]}
                      >
                        <Text color="#FFFFFF" fontSize={12} fontFamily={Fonts.bold}>
                          Reset Filter & Search
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                  {filteredCategories.map((cat) => {
                    const spent = getCycleSpentForCategory(cat);
                    const rawCustomCap = store.categoryLimits?.[cat] ?? 0;
                    const hasCustomCap =
                      rawCustomCap > 0 &&
                      rawCustomCap !== store.totalBudget &&
                      rawCustomCap !== effectiveBudget;
                    const allowanceCap = hasCustomCap
                      ? rawCustomCap
                      : effectiveBudget > 0
                      ? effectiveBudget
                      : 0;
                    const ratio = allowanceCap > 0 ? spent / allowanceCap : 0;
                    const isOver = allowanceCap > 0 && spent > allowanceCap;
                    const isWarn = !isOver && allowanceCap > 0 && ratio >= 0.8;
                    const catColor = CATEGORY_COLORS[cat] || theme.primary;
                    const statusColor = isOver ? '#EF4444' : isWarn ? '#F59E0B' : theme.primary;
                    const isCustomCat = (store.customCategories || []).includes(cat);

                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => setSelectedCategoryBreakdown(cat)}
                        activeOpacity={0.8}
                      >
                        <View style={[styles.categoryCard, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }, isOver && styles.categoryCardOver]}>
                          <XStack justifyContent="space-between" alignItems="center" gap={8}>
                            <XStack alignItems="center" gap={12} flex={1} marginRight={6}>
                              <PhosphorCategoryIcon
                                name={cat}
                                size={26}
                                primaryColor={theme.mode === 'dark' ? '#1E293B' : '#0F172A'}
                                accentColor={theme.primary}
                              />
                              <YStack gap={2} flex={1}>
                                <XStack alignItems="center" gap={6}>
                                  <Text color={theme.text} fontSize={14.5} fontFamily={Fonts.bold} numberOfLines={1} ellipsizeMode="tail" flexShrink={1}>
                                    {cat}
                                  </Text>
                                  {isCustomCat && (
                                    <View
                                      style={{
                                        paddingHorizontal: 6,
                                        paddingVertical: 1,
                                        borderRadius: 6,
                                        backgroundColor: theme.primaryTint,
                                      }}
                                    >
                                      <Text color={theme.primary} fontSize={9.5} fontFamily={Fonts.bold}>
                                        Custom
                                      </Text>
                                    </View>
                                  )}
                                </XStack>
                                <Text color={theme.textSecondary} fontSize={11} fontFamily={Fonts.medium} numberOfLines={1} ellipsizeMode="tail">
                                  {hasCustomCap
                                    ? `${currencySymbol}${spent.toLocaleString()} of ${currencySymbol}${allowanceCap.toLocaleString()} cap`
                                    : allowanceCap > 0
                                    ? `${currencySymbol}${spent.toLocaleString()} spent • Flexible within ${currencySymbol}${allowanceCap.toLocaleString()}`
                                    : `${currencySymbol}${spent.toLocaleString()} spent`}
                                </Text>
                              </YStack>
                            </XStack>

                            <XStack alignItems="center" gap={8} flexShrink={0}>
                              <Text
                                color={statusColor}
                                fontSize={12}
                                fontFamily={Fonts.bold}
                                numberOfLines={1}
                              >
                                {isOver
                                  ? hasCustomCap
                                    ? 'OVER CAP'
                                    : 'OVER ALLOWANCE'
                                  : `${Math.round(ratio * 100)}%`}
                              </Text>
                              <TouchableOpacity
                                onPress={() => handleOpenCategoryLimit(cat)}
                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                accessibilityLabel={`Set spending cap for ${cat}`}
                              >
                                <PhosphorIcon
                                  name="FunnelSimple"
                                  size={15}
                                  color={hasCustomCap ? theme.primary : theme.textSecondary}
                                  weight={hasCustomCap ? 'bold' : 'regular'}
                                />
                              </TouchableOpacity>
                              {isCustomCat && (
                                <TouchableOpacity
                                  onPress={() => handleConfirmRemoveCustomCategory(cat)}
                                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                  accessibilityLabel={`Remove custom category ${cat}`}
                                >
                                  <PhosphorIcon name="Trash" size={15} color="#EF4444" weight="regular" />
                                </TouchableOpacity>
                              )}
                            </XStack>
                          </XStack>

                          {/* Progress Meter Bar */}
                          <View style={[styles.catProgressBg, { backgroundColor: theme.mode === 'hybrid' || theme.mode === 'light' ? '#E2E8F0' : '#1E293B' }]}>
                            <View
                              style={[
                                styles.catProgressBar,
                                {
                                  width: `${Math.min(100, ratio * 100)}%`,
                                  backgroundColor: isOver ? '#EF4444' : isWarn ? '#F59E0B' : catColor,
                                },
                              ]}
                            />
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </YStack>
                </>
                )}

                {/* Primary Log Purchase Button */}
                <TouchableOpacity
                  onPress={() => {
                    safeHaptic('medium');
                    setShowExpenseForm(true);
                  }}
                  style={[styles.mainLogPurchaseBtn, { backgroundColor: theme.primary, shadowColor: theme.primary }]}
                  activeOpacity={0.85}
                >
                  <XStack alignItems="center" justifyContent="center" gap={8}>
                    <PhosphorIcon
                      name="Plus"
                      size={18}
                      color="#FFFFFF"
                      weight="bold"
                    />
                    <Text color="#FFFFFF" fontSize={15} fontFamily={Fonts.bold}>
                      Log Purchase
                    </Text>
                  </XStack>
                </TouchableOpacity>
              </YStack>
            </YStack>
          )}

          {/* ========================================================================= */}
          {/* TAB 2: CALENDAR & ACTIVITY (Matching Right Screen of Reference)           */}
          {/* ========================================================================= */}
          {activeTab === 'calendar' && (
            <YStack gap={16}>
              {/* 1. Month Selector Bar */}
              <View style={[styles.monthSelectorBar, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                <TouchableOpacity onPress={handlePrevMonth} style={[styles.monthArrowBtn, { backgroundColor: theme.backgroundElement }]} activeOpacity={0.7}>
                  <PhosphorIcon name="CaretLeft" size={16} color={theme.text} />
                </TouchableOpacity>

                <YStack alignItems="center" gap={2}>
                  <Text color={theme.text} fontSize={17} fontFamily={Fonts.bold}>
                    {currentMonthName}
                  </Text>
                  <Text color={theme.textSecondary} fontSize={11} fontFamily={Fonts.medium}>
                    {currentYear}
                  </Text>
                </YStack>

                <TouchableOpacity onPress={handleNextMonth} style={[styles.monthArrowBtn, { backgroundColor: theme.backgroundElement }]} activeOpacity={0.7}>
                  <PhosphorIcon name="CaretRight" size={16} color={theme.text} />
                </TouchableOpacity>
              </View>

              {/* 2. Interactive Horizontal Calendar Day Strip */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.calendarStrip}>
                {/* "All Days" pill button */}
                <TouchableOpacity
                  onPress={() => {
                    safeHaptic('light');
                    setActiveSelectedDay(null);
                  }}
                  style={[styles.dayStripItem, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }, activeSelectedDay === null && [styles.dayStripItemActive, { backgroundColor: theme.primary, borderColor: theme.primary }]]}
                  activeOpacity={0.75}
                >
                  <Text color={activeSelectedDay === null ? '#FFFFFF' : theme.textSecondary} fontSize={10} fontFamily={Fonts.bold}>
                    ALL
                  </Text>
                  <Text color={activeSelectedDay === null ? '#FFFFFF' : theme.text} fontSize={14} fontFamily={Fonts.bold}>
                    Mo
                  </Text>
                </TouchableOpacity>

                {daysInCurrentMonth.map((d) => {
                  const isSelected = activeSelectedDay === d.dateStr;
                  return (
                    <TouchableOpacity
                      key={d.dateStr}
                      onPress={() => {
                        safeHaptic('light');
                        setActiveSelectedDay(isSelected ? null : d.dateStr);
                      }}
                      style={[styles.dayStripItem, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }, isSelected && [styles.dayStripItemActive, { backgroundColor: theme.primary, borderColor: theme.primary }]]}
                      activeOpacity={0.75}
                    >
                      <Text color={isSelected ? '#FFFFFF' : theme.textSecondary} fontSize={10} fontFamily={Fonts.medium}>
                        {d.dayName}
                      </Text>
                      <Text color={isSelected ? '#FFFFFF' : theme.text} fontSize={14} fontFamily={Fonts.bold}>
                        {d.dayNum}
                      </Text>
                      {d.hasPurchases && (
                        <View style={[styles.dayDot, { backgroundColor: isSelected ? '#FFFFFF' : theme.primary }]} />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* 3. Streamlined Search & Activity Filter Bar */}
              <YStack gap={10}>
                {/* Search Input Bar */}
                <XStack
                  alignItems="center"
                  backgroundColor={theme.surface}
                  borderWidth={1}
                  borderColor={theme.border}
                  borderRadius={12}
                  paddingHorizontal={12}
                  height={42}
                  gap={8}
                >
                  <PhosphorIcon name="MagnifyingGlass" size={17} color={theme.textSecondary} />
                  <TextInput
                    value={transactionSearchQuery}
                    onChangeText={setTransactionSearchQuery}
                    placeholder="Search by merchant, category, or note..."
                    placeholderTextColor={theme.textSecondary}
                    style={{
                      flex: 1,
                      color: theme.text,
                      fontSize: 13,
                      fontFamily: Fonts.regular,
                      padding: 0,
                    }}
                  />
                  {transactionSearchQuery.length > 0 && (
                    <TouchableOpacity
                      onPress={() => setTransactionSearchQuery('')}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <PhosphorIcon name="XCircle" size={17} color={theme.textSecondary} weight="fill" />
                    </TouchableOpacity>
                  )}
                </XStack>

                {/* Segmented Filter Pills */}
                <XStack
                  backgroundColor={theme.mode === 'hybrid' || theme.mode === 'light' ? 'rgba(0,0,0,0.04)' : 'rgba(255, 255, 255, 0.05)'}
                  borderRadius={10}
                  padding={3}
                  gap={4}
                >
                  {(['all', 'expenses', 'income'] as const).map((filter) => {
                    const isActive = activityFilter === filter;
                    const labels = { all: 'All Activity', expenses: 'Expenses', income: 'Pocket Money' };
                    return (
                      <TouchableOpacity
                        key={filter}
                        onPress={() => {
                          safeHaptic('light');
                          setActivityFilter(filter);
                        }}
                        style={{
                          flex: 1,
                          paddingVertical: 7,
                          borderRadius: 8,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: isActive ? theme.primary : 'transparent',
                        }}
                        activeOpacity={0.7}
                      >
                        <Text color={isActive ? '#FFFFFF' : theme.textSecondary} fontSize={12} fontFamily={Fonts.bold}>
                          {labels[filter]}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </XStack>
              </YStack>

              {/* 4. Grouped Daily Purchase History Cards */}
              <YStack gap={14}>
                {groupedTransactions.length === 0 ? (
                  <View style={[styles.emptyStateBox, { backgroundColor: theme.mode === 'hybrid' || theme.mode === 'light' ? '#FFFFFF' : '#131D31' }]}>
                    <PhosphorIcon
                      name="CalendarX"
                      size={32}
                      color={theme.textSecondary}
                    />
                    <Text color={theme.text} fontSize={15} fontFamily={Fonts.bold} marginTop={6}>
                      No purchases on this date
                    </Text>
                    <Text color={theme.textSecondary} fontSize={12} fontFamily={Fonts.medium} textAlign="center">
                      Tap "+ Log Expense" to record a simulated purchase
                    </Text>
                    <TouchableOpacity
                      onPress={() => setShowExpenseForm(true)}
                      style={[styles.emptyActionBtn, { backgroundColor: theme.primary }]}
                      activeOpacity={0.8}
                    >
                      <Text color="#FFFFFF" fontSize={12.5} fontFamily={Fonts.bold}>
                        + Log Purchase
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  groupedTransactions.map((group, gIdx) => (
                    <View key={gIdx} style={[styles.dailyGroupCard, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                      {/* Daily Group Header */}
                      <XStack justifyContent="space-between" alignItems="center" paddingHorizontal={16} paddingVertical={12} borderBottomWidth={1} borderBottomColor={theme.mode === 'hybrid' || theme.mode === 'light' ? '#F5F5F5' : '#1E293B'}>
                        <Text color={theme.text} fontSize={14.5} fontFamily={Fonts.bold}>
                          {group.dateLabel}
                        </Text>
                        <Text color={theme.textSecondary} fontSize={12} fontFamily={Fonts.medium}>
                          {group.dateSub}
                        </Text>
                      </XStack>

                      {/* List of items on this day */}
                      <YStack>
                        {group.expenses.map((exp, eIdx) => {
                          const catColor = CATEGORY_COLORS[exp.category] || '#64748B';
                          const isLast = eIdx === group.expenses.length - 1;

                          return (
                            <XStack
                              key={exp.id}
                              justifyContent="space-between"
                              alignItems="center"
                              paddingHorizontal={16}
                              paddingVertical={12}
                              borderBottomWidth={isLast ? 0 : 1}
                              borderBottomColor={theme.mode === 'hybrid' || theme.mode === 'light' ? theme.border : 'rgba(255, 255, 255, 0.04)'}
                            >
                              <XStack alignItems="center" gap={12} flex={1}>
                                <PhosphorCategoryIcon
                                  name={exp.category}
                                  size={22}
                                  primaryColor={theme.mode === 'dark' ? '#1E293B' : '#0F172A'}
                                  accentColor={theme.primary}
                                />
                                <YStack gap={2} flex={1}>
                                  <Text color={theme.text} fontSize={14} fontFamily={Fonts.bold} numberOfLines={1}>
                                    {exp.name}
                                  </Text>
                                  <Text color={theme.textSecondary} fontSize={11} fontFamily={Fonts.medium}>
                                    {exp.category}
                                    {exp.notes ? ` • ${exp.notes}` : ''}
                                  </Text>
                                </YStack>
                              </XStack>

                              <XStack alignItems="center" gap={10}>
                                <YStack alignItems="flex-end" gap={1}>
                                  <Text
                                    color={exp.type === 'income' ? theme.primary : '#EF4444'}
                                    fontSize={14.5}
                                    fontFamily={Fonts.bold}
                                  >
                                    {exp.type === 'income' ? '+' : '-'}{currencySymbol}{exp.amount.toLocaleString()}
                                  </Text>
                                  <Text color={theme.textSecondary} fontSize={10} fontFamily={Fonts.medium}>
                                    {exp.date}
                                  </Text>
                                  {exp.time ? (
                                    <Text color={theme.textSecondary} fontSize={9.5} opacity={0.8} fontFamily={Fonts.regular}>
                                      {exp.time}
                                    </Text>
                                  ) : null}
                                </YStack>
                                <TouchableOpacity
                                  onPress={() => handleOpenEditExpense(exp)}
                                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                                >
                                  <PhosphorIcon name="Pencil" size={15} color={theme.textSecondary} />
                                </TouchableOpacity>
                                <TouchableOpacity
                                  onPress={() => {
                                    Alert.alert(
                                      exp.type === 'income' ? 'Delete Pocket Money' : 'Delete Expense',
                                      `Delete "${exp.name}"?`,
                                      [
                                        { text: 'Cancel', style: 'cancel' },
                                        { text: 'Delete', style: 'destructive', onPress: () => handleDeleteWithUndo(exp) },
                                      ]
                                    );
                                  }}
                                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                                >
                                  <PhosphorIcon name="Trash" size={14} color={theme.textSecondary} />
                                </TouchableOpacity>
                              </XStack>
                            </XStack>
                          );
                        })}
                      </YStack>
                    </View>
                  ))
                )}
              </YStack>
            </YStack>
          )}

          {/* ========================================================================= */}
          {/* TAB 3: SAVINGS POT (UNSPENT TRACKER)                                      */}
          {/* ========================================================================= */}
          {activeTab === 'savings' && (() => {
            const allSavingsRecords = store.savingsRecords || [];
            const sumNetRecords = (records: typeof allSavingsRecords) =>
              Math.max(
                0,
                records.reduce(
                  (sum, r) => sum + (r.source === 'withdrawal' ? -r.amount : r.amount),
                  0
                )
              );
            const dailyTotal = sumNetRecords(allSavingsRecords.filter((r) => r.cycle === 'daily'));
            const weeklyTotal = sumNetRecords(allSavingsRecords.filter((r) => r.cycle === 'weekly'));
            const monthlyTotal = sumNetRecords(
              allSavingsRecords.filter((r) => (r.cycle || 'monthly') === 'monthly')
            );
            const filteredSavingsRecords = allSavingsRecords.filter(
              (r) => (r.cycle || 'monthly') === savingsCycleFilter
            );
            const activeCycleTotal =
              savingsCycleFilter === 'daily'
                ? dailyTotal
                : savingsCycleFilter === 'weekly'
                ? weeklyTotal
                : monthlyTotal;
            const activeCycleLabel =
              savingsCycleFilter.charAt(0).toUpperCase() + savingsCycleFilter.slice(1);
            const vaultBalance = store.unspentSavingsVault || 0;

            return (
            <YStack gap={16}>
              {/* Daily / Weekly / Monthly Savings Switcher */}
              <AnimatedSegmentSwitch<'daily' | 'weekly' | 'monthly'>
                options={[
                  { id: 'daily', label: 'Daily' },
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'monthly', label: 'Monthly' },
                ]}
                activeId={savingsCycleFilter}
                onChange={(cycle) => setSavingsCycleFilter(cycle)}
                height={38}
                fontSize={12.5}
              />

              {/* Savings Vault Hero Card */}
              <View style={[styles.analyticsHeroCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <YStack alignItems="center" gap={4} paddingVertical={12}>
                  <Text color={theme.primary} fontSize={11} fontFamily={Fonts.bold} letterSpacing={0.8} textTransform="uppercase">
                    {activeCycleLabel} Savings
                  </Text>
                  <Text color={theme.text} fontSize={36} fontFamily={Fonts.extraBold}>
                    {currencySymbol}{activeCycleTotal.toLocaleString()}
                  </Text>
                  <Text color={theme.textSecondary} fontSize={12} fontFamily={Fonts.medium} textAlign="center" marginTop={2}>
                    Total Savings Vault: {currencySymbol}{vaultBalance.toLocaleString()}
                  </Text>

                  {/* Cycle Breakdown Summary */}
                  <XStack width="100%" justifyContent="space-between" gap={8} marginTop={12}>
                    {(
                      [
                        { id: 'daily', label: 'Daily', total: dailyTotal },
                        { id: 'weekly', label: 'Weekly', total: weeklyTotal },
                        { id: 'monthly', label: 'Monthly', total: monthlyTotal },
                      ] as const
                    ).map((item) => {
                      const isSelected = savingsCycleFilter === item.id;
                      return (
                        <TouchableOpacity
                          key={item.id}
                          onPress={() => {
                            safeHaptic('light');
                            setSavingsCycleFilter(item.id);
                          }}
                          activeOpacity={0.8}
                          style={{
                            flex: 1,
                            paddingVertical: 8,
                            paddingHorizontal: 6,
                            borderRadius: 12,
                            alignItems: 'center',
                            backgroundColor: isSelected
                              ? theme.primaryTint
                              : theme.backgroundElement,
                            borderWidth: 1,
                            borderColor: isSelected ? theme.primary : 'transparent',
                          }}
                        >
                          <Text
                            color={isSelected ? theme.primary : theme.textSecondary}
                            fontSize={10.5}
                            fontFamily={Fonts.bold}
                            textTransform="uppercase"
                          >
                            {item.label}
                          </Text>
                          <Text
                            color={theme.text}
                            fontSize={13}
                            fontFamily={Fonts.extraBold}
                            numberOfLines={1}
                            marginTop={2}
                          >
                            {currencySymbol}{item.total.toLocaleString()}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </XStack>

                  {/* Quick Vault Actions: Save Unspent Baon & Return to Budget */}
                  <XStack width="100%" gap={10} marginTop={14}>
                    <TouchableOpacity
                      onPress={() => {
                        safeHaptic('light');
                        setShowAllocateUnspentModal(true);
                      }}
                      activeOpacity={0.85}
                      style={{
                        flex: 1.3,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        paddingVertical: 11,
                        paddingHorizontal: 12,
                        borderRadius: 12,
                        backgroundColor: theme.primary,
                      }}
                    >
                      <PhosphorIcon name="PiggyBank" size={16} color="#FFFFFF" weight="fill" />
                      <Text color="#FFFFFF" fontSize={12.5} fontFamily={Fonts.bold} numberOfLines={1}>
                        Save Unspent Baon
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => {
                        if (vaultBalance <= 0) {
                          Alert.alert('Vault Empty', 'Save some unspent baon first before returning funds to your budget.');
                          return;
                        }
                        safeHaptic('light');
                        setWithdrawVaultInput('');
                        setShowWithdrawVaultModal(true);
                      }}
                      activeOpacity={0.8}
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 5,
                        paddingVertical: 11,
                        paddingHorizontal: 10,
                        borderRadius: 12,
                        backgroundColor: theme.backgroundElement,
                        borderWidth: 1,
                        borderColor: theme.border,
                        opacity: vaultBalance > 0 ? 1 : 0.55,
                      }}
                    >
                      <PhosphorIcon name="ArrowRight" size={15} color={theme.text} weight="bold" />
                      <Text color={theme.text} fontSize={12} fontFamily={Fonts.bold} numberOfLines={1}>
                        Return to Budget
                      </Text>
                    </TouchableOpacity>
                  </XStack>
                  <Text color={theme.textSecondary} fontSize={10.5} fontFamily={Fonts.medium} textAlign="center" marginTop={6}>
                    Personal allowance tracker only — no real bank or money transfers.
                  </Text>
                </YStack>
              </View>

              {/* Transactions / Savings Records */}
              <View style={[styles.categoryCard, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                <XStack justifyContent="space-between" alignItems="center" marginBottom={12}>
                  <Text color={theme.text} fontSize={16} fontFamily={Fonts.bold}>
                    {activeCycleLabel} Savings History
                  </Text>
                  <Text color={theme.textSecondary} fontSize={12} fontFamily={Fonts.medium}>
                    {filteredSavingsRecords.length} {filteredSavingsRecords.length === 1 ? 'entry' : 'entries'}
                  </Text>
                </XStack>
                {filteredSavingsRecords.length > 0 ? (
                  <YStack>
                    {filteredSavingsRecords.map((record, i) => {
                      const isWithdrawal = record.source === 'withdrawal';
                      return (
                      <XStack
                        key={record.id}
                        justifyContent="space-between"
                        alignItems="center"
                        paddingVertical={12}
                        borderBottomWidth={i === filteredSavingsRecords.length - 1 ? 0 : 1}
                        borderBottomColor={theme.border}
                      >
                        <XStack alignItems="center" gap={12} flex={1} marginRight={8}>
                          <View
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 18,
                              backgroundColor: isWithdrawal ? 'rgba(239, 68, 68, 0.14)' : theme.primaryTint,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <PhosphorIcon
                              name={isWithdrawal ? 'ArrowRight' : 'PiggyBank'}
                              size={18}
                              color={isWithdrawal ? '#EF4444' : theme.primary}
                              weight={isWithdrawal ? 'bold' : 'duotone'}
                            />
                          </View>
                          <YStack flex={1}>
                            <Text color={theme.text} fontSize={14} fontFamily={Fonts.bold} numberOfLines={1}>
                              {record.note || `${activeCycleLabel} Savings`}
                            </Text>
                            <Text color={theme.textSecondary} fontSize={11} fontFamily={Fonts.medium}>
                              {record.date} • {record.time}
                            </Text>
                          </YStack>
                        </XStack>
                        <Text color={isWithdrawal ? '#EF4444' : theme.primary} fontSize={15} fontFamily={Fonts.bold}>
                          {isWithdrawal ? '-' : '+'}{currencySymbol}{record.amount.toLocaleString()}
                        </Text>
                      </XStack>
                      );
                    })}
                  </YStack>
                ) : (
                  <YStack alignItems="center" paddingVertical={24} gap={8}>
                    <View style={{ opacity: 0.5 }}>
                      <PhosphorIcon name="Receipt" size={32} color={theme.textSecondary} />
                    </View>
                    <Text color={theme.textSecondary} fontSize={13} fontFamily={Fonts.medium} textAlign="center">
                      No {savingsCycleFilter} savings yet.{'\n'}Tap "Save Unspent Baon" above to track unspent allowance in your {activeCycleLabel} Savings Vault!
                    </Text>
                  </YStack>
                )}
              </View>
            </YStack>
            );
          })()}

          {/* ========================================================================= */}
          {/* TAB 4: SAVINGS GOALS                                                      */}
          {/* ========================================================================= */}
          {activeTab === 'goals' && (
            <YStack gap={16}>
              {/* Smart Savings Coach Insights */}
              <View style={[styles.darkMetricCard, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                <YStack padding={16} gap={10}>
                  <XStack alignItems="center" gap={8}>
                    <PhosphorIcon name="Lightbulb" size={16} color="#FBBF24" weight="fill" />
                    <Text color="#D97706" fontSize={12} fontFamily={Fonts.bold} letterSpacing={0.5}>
                      SAVINGS COACH INSIGHTS
                    </Text>
                  </XStack>
                  <Text color={theme.textSecondary} fontSize={12} fontFamily={Fonts.medium} lineHeight={17}>
                    Allocate surplus budget into goals like Emergency Funds or Business Capital to simulate wealth compounding.
                  </Text>
                </YStack>
              </View>

              {/* Phase 4: Emergency Fund Planner & Feasibility Calculator */}
              {(() => {
                const existingEF =
                  store.savingsGoals.find(
                    (g) =>
                      g.category === 'Emergency Fund' ||
                      g.name.toLowerCase().includes('emergency')
                  ) || null;
                const suggestedMonthly =
                  currentCycle === 'daily'
                    ? effectiveBudget * 30
                    : currentCycle === 'weekly'
                    ? effectiveBudget * 4
                    : effectiveBudget;
                return (
                  <EmergencyFundPlannerCard
                    currencySymbol={currencySymbol}
                    suggestedMonthlyExpenses={suggestedMonthly > 0 ? suggestedMonthly : 5000}
                    existingEmergencyGoal={existingEF}
                    onApplyGoal={({ existingId, targetAmount, targetDateISO }) => {
                      if (existingId) {
                        store.updateSavingsGoal(existingId, {
                          targetAmount,
                          targetDate: targetDateISO,
                        });
                        toast.success(
                          'Emergency Fund Updated',
                          `Target updated to ${currencySymbol}${targetAmount.toLocaleString()} by ${targetDateISO}.`
                        );
                      } else {
                        store.addSavingsGoal(
                          'Emergency Fund',
                          targetAmount,
                          targetDateISO,
                          'Emergency Fund'
                        );
                        toast.success(
                          'Emergency Fund Created',
                          `New ${currencySymbol}${targetAmount.toLocaleString()} goal added to your Goals list.`
                        );
                      }
                    }}
                  />
                );
              })()}

              <TouchableOpacity
                onPress={() => setShowAddGoalModal(true)}
                style={[styles.primaryActionButton, { backgroundColor: theme.primary, shadowColor: theme.primary }]}
                activeOpacity={0.85}
              >
                <Text color="#FFFFFF" fontSize={14} fontFamily={Fonts.bold}>
                  + Create Savings Goal
                </Text>
              </TouchableOpacity>

              {/* Goals list */}
              <YStack gap={10}>
                {store.savingsGoals.length === 0 ? (
                  <View style={[styles.emptyStateBox, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                    <Text color={theme.textSecondary} fontSize={12} fontFamily={Fonts.medium} textAlign="center">
                      No savings goals set yet. Tap above to create your first goal.
                    </Text>
                  </View>
                ) : (
                  store.savingsGoals.map((g) => {
                    const ratio = g.targetAmount > 0 ? g.currentSavings / g.targetAmount : 0;
                    const progress = Math.min(100, Math.round(ratio * 100));
                    const pace = computeSavingsGoalPace(
                      g.targetAmount,
                      g.currentSavings,
                      g.targetDate,
                      currencySymbol
                    );

                    return (
                      <View key={g.id} style={[styles.categoryCard, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
                        <XStack justifyContent="space-between" alignItems="center">
                          <XStack alignItems="center" gap={12} flex={1} marginRight={8}>
                            <PhosphorCategoryIcon
                              name={g.category || g.name}
                              size={24}
                              primaryColor={theme.mode === 'dark' ? '#1E293B' : '#0F172A'}
                              accentColor={theme.primary}
                            />
                            <YStack gap={2}>
                              <Text color={theme.text} fontSize={15} fontFamily={Fonts.bold}>
                                {g.name}
                              </Text>
                              <Text color={theme.textSecondary} fontSize={11} fontFamily={Fonts.medium}>
                                {currencySymbol}{g.currentSavings.toLocaleString()} of {currencySymbol}{g.targetAmount.toLocaleString()}
                              </Text>
                            </YStack>
                          </XStack>
                          <XStack alignItems="center" gap={10}>
                            <Text color={theme.primary} fontSize={14} fontFamily={Fonts.bold}>
                              {progress}%
                            </Text>
                            <TouchableOpacity
                              onPress={() => {
                                Alert.alert(
                                  'Delete Savings Goal',
                                  `Delete "${g.name}"? Saved funds will return to your budget.`,
                                  [
                                    { text: 'Cancel', style: 'cancel' },
                                    { text: 'Delete', style: 'destructive', onPress: () => store.deleteSavingsGoal(g.id) },
                                  ]
                                );
                              }}
                              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                            >
                              <PhosphorIcon name="Trash" size={14} color={theme.textSecondary} />
                            </TouchableOpacity>
                          </XStack>
                        </XStack>

                        <View style={[styles.catProgressBg, { backgroundColor: theme.backgroundElement }]}>
                          <View style={[styles.catProgressBar, { width: `${progress}%`, backgroundColor: theme.primary }]} />
                        </View>

                        {/* Savings Goal Pace Indicator */}
                        <XStack
                          alignItems="center"
                          gap={6}
                          paddingHorizontal={10}
                          paddingVertical={6}
                          borderRadius={10}
                          style={{
                            backgroundColor: pace.isComplete
                              ? theme.primaryTint
                              : pace.isOverdue
                              ? 'rgba(245, 158, 11, 0.12)'
                              : isDark
                              ? 'rgba(255, 255, 255, 0.04)'
                              : '#F8FAFC',
                          }}
                        >
                          <PhosphorIcon
                            name={pace.isComplete ? 'CheckCircle' : pace.isOverdue ? 'Warning' : 'Clock'}
                            size={13}
                            color={pace.isComplete ? theme.primary : pace.isOverdue ? '#F59E0B' : theme.primary}
                            weight="bold"
                          />
                          <Text
                            color={pace.isComplete ? theme.primary : pace.isOverdue ? '#F59E0B' : theme.textSecondary}
                            fontSize={11}
                            fontFamily={Fonts.medium}
                            flex={1}
                            numberOfLines={2}
                          >
                            {pace.summaryText}
                          </Text>
                        </XStack>

                        <XStack gap={8} marginTop={4}>
                          {g.currentSavings < g.targetAmount && (
                            <TouchableOpacity
                              onPress={() => {
                                setContributeGoalId(g.id);
                                setContributeAmount('');
                              }}
                              style={[styles.contributeBtn, { flex: 1, backgroundColor: theme.primaryTint }]}
                              activeOpacity={0.8}
                            >
                              <Text color={theme.primary} fontSize={12} fontFamily={Fonts.bold}>
                                Contribute
                              </Text>
                            </TouchableOpacity>
                          )}
                          <TouchableOpacity
                            onPress={() => {
                              setEditGoalId(g.id);
                              setEditGoalName(g.name);
                              setEditGoalTargetAmount(formatNumberMask(g.targetAmount.toString()));
                            }}
                            style={[
                              styles.contributeBtn,
                              {
                                flex: 1,
                                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.04)',
                                borderWidth: 1,
                                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.08)',
                              },
                            ]}
                            activeOpacity={0.8}
                          >
                            <XStack alignItems="center" justifyContent="center" gap={6}>
                              <PhosphorIcon name="Pencil" size={13} color={theme.text} />
                              <Text color={theme.text} fontSize={12} fontFamily={Fonts.bold}>
                                Edit Goal
                              </Text>
                            </XStack>
                          </TouchableOpacity>
                        </XStack>
                      </View>
                    );
                  })
                )}
              </YStack>
            </YStack>
          )}
        </ScrollView>
      </SafeAreaView>

      {/* ==================== MODAL: LOG EXPENSE ==================== */}
      <Modal visible={showExpenseForm} transparent animationType="slide" onRequestClose={() => setShowExpenseForm(false)}>
        <View style={modalOverlayStyle}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={Keyboard.dismiss}
          />
          <View style={[styles.modalCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0' }]}>
            <XStack justifyContent="space-between" alignItems="center" borderBottomWidth={1} borderBottomColor={isDark ? '#334155' : '#E2E8F0'} paddingBottom={12}>
              <XStack alignItems="center" gap={10}>
                <View style={[styles.modalHeaderIconBadge, { backgroundColor: theme.primaryTint }]}>
                  <PhosphorIcon name="Receipt" size={18} color={theme.primary} weight="bold" />
                </View>
                <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={16} fontFamily={Fonts.bold}>
                  {transactionType === 'income' ? 'Log Pocket Money' : 'Log Expense'}
                </Text>
              </XStack>
              <TouchableOpacity onPress={() => setShowExpenseForm(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <PhosphorIcon name="XCircle" size={22} color={isDark ? '#94A3B8' : '#64748B'} weight="fill" />
              </TouchableOpacity>
            </XStack>

            <ScrollView
              contentContainerStyle={{ gap: 14, paddingTop: 14 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              {/* Transaction Type Switch: Expense vs Pocket Money */}
              <XStack gap={8}>
                {(['expense', 'income'] as const).map((txKind) => {
                  const active = transactionType === txKind;
                  const activeBg = txKind === 'income' ? theme.primary : '#EF4444';
                  return (
                    <TouchableOpacity
                      key={txKind}
                      onPress={() => {
                        safeHaptic('light');
                        setTransactionType(txKind);
                        setExpenseCategory(txKind === 'income' ? 'Pocket Money' : 'Food');
                      }}
                      activeOpacity={0.8}
                      style={{
                        flex: 1,
                        paddingVertical: 9,
                        borderRadius: 12,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: active ? activeBg : isDark ? '#0F172A' : '#F8FAFC',
                        borderWidth: 1,
                        borderColor: active ? activeBg : isDark ? '#334155' : '#E2E8F0',
                      }}
                    >
                      <Text
                        style={{
                          color: active ? '#FFFFFF' : isDark ? '#94A3B8' : '#475569',
                          fontFamily: Fonts.bold,
                          fontSize: 12.5,
                        }}
                      >
                        {txKind === 'income' ? '+ Pocket Money' : '- Expense'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </XStack>

              {/* Streamlined Category Selector: Horizontal Chip Strip */}
              <YStack gap={8}>
                <XStack justifyContent="space-between" alignItems="center">
                  <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={11} fontFamily={Fonts.bold} letterSpacing={0.5}>
                    CATEGORY
                  </Text>
                  <Text color={theme.primary} fontSize={11} fontFamily={Fonts.bold}>
                    {CATEGORY_DISPLAY_NAMES[expenseCategory] || expenseCategory}
                  </Text>
                </XStack>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
                  {(transactionType === 'income'
                    ? [...POCKET_MONEY_CATEGORIES]
                    : allExpenseCategories
                  ).map((cat) => {
                    const isSel = expenseCategory === cat;
                    const iconName: PhosphorIconName =
                      transactionType === 'income'
                        ? POCKET_MONEY_ICONS[cat] || 'Coins'
                        : CATEGORY_ICONS[cat] || 'Tag';
                    const catColor =
                      transactionType === 'income'
                        ? theme.primary
                        : CATEGORY_COLORS[cat] || theme.primary;
                    const displayName = CATEGORY_DISPLAY_NAMES[cat] || cat;
                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => {
                          safeHaptic('light');
                          setExpenseCategory(cat);
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          paddingVertical: 7,
                          paddingHorizontal: 12,
                          borderRadius: 20,
                          gap: 6,
                          backgroundColor: isSel
                            ? theme.primary
                            : theme.background,
                          borderWidth: 1,
                          borderColor: isSel
                            ? theme.primary
                            : theme.border,
                        }}
                        activeOpacity={0.7}
                      >
                        <PhosphorIcon
                          name={iconName}
                          size={15}
                          color={isSel ? '#FFFFFF' : catColor}
                          weight="bold"
                        />
                        <Text
                          style={{
                            color: isSel ? '#FFFFFF' : isDark ? '#E2E8F0' : '#475569',
                            fontFamily: isSel ? Fonts.bold : Fonts.semiBold,
                            fontSize: 12,
                          }}
                        >
                          {displayName}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                  {transactionType === 'expense' && (
                    <TouchableOpacity
                      onPress={() => {
                        safeHaptic('light');
                        setShowCustomCategoryModal(true);
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingVertical: 7,
                        paddingHorizontal: 12,
                        borderRadius: 20,
                        gap: 5,
                        backgroundColor: theme.primaryTint,
                        borderWidth: 1,
                        borderStyle: 'dashed',
                        borderColor: theme.primary,
                      }}
                      activeOpacity={0.75}
                    >
                      <PhosphorIcon name="Plus" size={14} color={theme.primary} weight="bold" />
                      <Text
                        style={{
                          color: theme.primary,
                          fontFamily: Fonts.bold,
                          fontSize: 12,
                        }}
                      >
                        Custom
                      </Text>
                    </TouchableOpacity>
                  )}
                </ScrollView>
              </YStack>

              <FormInput
                variant="default"
                label={transactionType === 'income' ? 'Pocket Money Source / Label' : 'Item Name / Merchant'}
                placeholder={transactionType === 'income' ? 'e.g. Extra Baon, Birthday Gift' : 'e.g. Jollibee, Jeepney'}
                value={expenseName}
                onChangeText={handleExpenseNameChange}
              />
              <FormInput
                variant="default"
                label={`Amount (${currencySymbol})`}
                placeholder="e.g. 150"
                keyboardType="numeric"
                value={expenseAmount}
                onChangeText={setExpenseAmount}
              />
              <FormInput
                variant="default"
                label="Notes (Optional)"
                placeholder={transactionType === 'income' ? 'e.g. Extra pocket money from parents' : 'e.g. Lunch with friends'}
                value={expenseNotes}
                onChangeText={setExpenseNotes}
              />

              <XStack gap={10} marginTop={8}>
                <TouchableOpacity onPress={() => setShowExpenseForm(false)} style={[styles.modalCancelBtn, { backgroundColor: isDark ? '#0F172A' : '#F5F5F5' }]}>
                  <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={13} fontFamily={Fonts.bold}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleLogExpense} style={[styles.modalSubmitBtn, { backgroundColor: theme.primary }]}>
                  <Text color="#FFFFFF" fontSize={13} fontFamily={Fonts.bold}>
                    {transactionType === 'income' ? 'Log Pocket Money' : 'Log Purchase'}
                  </Text>
                </TouchableOpacity>
              </XStack>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ==================== MODAL: EDIT TRANSACTION ==================== */}
      <Modal visible={showEditExpenseModal} transparent animationType="slide" onRequestClose={() => setShowEditExpenseModal(false)}>
        <View style={modalOverlayStyle}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={Keyboard.dismiss}
          />
          <View style={[styles.modalCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0' }]}>
            <XStack justifyContent="space-between" alignItems="center" borderBottomWidth={1} borderBottomColor={isDark ? '#334155' : '#E2E8F0'} paddingBottom={12}>
              <XStack alignItems="center" gap={10}>
                <View style={[styles.modalHeaderIconBadge, { backgroundColor: theme.primaryTint }]}>
                  <PhosphorIcon name="Pencil" size={18} color={theme.primary} weight="bold" />
                </View>
                <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={16} fontFamily={Fonts.bold}>
                  Edit Transaction
                </Text>
              </XStack>
              <TouchableOpacity onPress={() => setShowEditExpenseModal(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <PhosphorIcon name="XCircle" size={22} color={isDark ? '#94A3B8' : '#64748B'} weight="fill" />
              </TouchableOpacity>
            </XStack>

            <ScrollView
              contentContainerStyle={{ gap: 14, paddingTop: 14 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              {/* Streamlined Category Selector: Horizontal Chip Strip */}
              <YStack gap={8}>
                <XStack justifyContent="space-between" alignItems="center">
                  <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={11} fontFamily={Fonts.bold} letterSpacing={0.5}>
                    CATEGORY
                  </Text>
                  <Text color={theme.primary} fontSize={11} fontFamily={Fonts.bold}>
                    {CATEGORY_DISPLAY_NAMES[editExpenseCategory] || editExpenseCategory}
                  </Text>
                </XStack>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
                  {(editingExpenseType === 'income'
                    ? [...POCKET_MONEY_CATEGORIES]
                    : allExpenseCategories
                  ).map((cat) => {
                    const isSel = editExpenseCategory === cat;
                    const iconName: PhosphorIconName =
                      editingExpenseType === 'income'
                        ? POCKET_MONEY_ICONS[cat] || 'Coins'
                        : CATEGORY_ICONS[cat] || 'Tag';
                    const catColor =
                      editingExpenseType === 'income'
                        ? theme.primary
                        : CATEGORY_COLORS[cat] || theme.primary;
                    const displayName = CATEGORY_DISPLAY_NAMES[cat] || cat;
                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => {
                          safeHaptic('light');
                          setEditExpenseCategory(cat);
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          paddingVertical: 7,
                          paddingHorizontal: 12,
                          borderRadius: 20,
                          gap: 6,
                          backgroundColor: isSel
                            ? theme.primary
                            : isDark
                              ? '#0F172A'
                              : '#F8FAFC',
                          borderWidth: 1,
                          borderColor: isSel
                            ? theme.primary
                            : isDark
                              ? '#334155'
                              : '#E2E8F0',
                        }}
                        activeOpacity={0.7}
                      >
                        <PhosphorIcon
                          name={iconName}
                          size={15}
                          color={isSel ? '#FFFFFF' : catColor}
                          weight="bold"
                        />
                        <Text
                          style={{
                            color: isSel ? '#FFFFFF' : isDark ? '#E2E8F0' : '#475569',
                            fontFamily: isSel ? Fonts.bold : Fonts.semiBold,
                            fontSize: 12,
                          }}
                        >
                          {displayName}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                  {editingExpenseType === 'expense' && (
                    <TouchableOpacity
                      onPress={() => {
                        safeHaptic('light');
                        setShowCustomCategoryModal(true);
                      }}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        paddingVertical: 7,
                        paddingHorizontal: 12,
                        borderRadius: 20,
                        gap: 5,
                        backgroundColor: theme.primaryTint,
                        borderWidth: 1,
                        borderStyle: 'dashed',
                        borderColor: theme.primary,
                      }}
                      activeOpacity={0.75}
                    >
                      <PhosphorIcon name="Plus" size={14} color={theme.primary} weight="bold" />
                      <Text
                        style={{
                          color: theme.primary,
                          fontFamily: Fonts.bold,
                          fontSize: 12,
                        }}
                      >
                        Custom
                      </Text>
                    </TouchableOpacity>
                  )}
                </ScrollView>
              </YStack>

              <FormInput variant="default" label="Name" placeholder="e.g. Jollibee" value={editExpenseName} onChangeText={setEditExpenseName} />
              <FormInput variant="default" label={`Amount (${currencySymbol})`} placeholder="e.g. 150" keyboardType="numeric" value={editExpenseAmount} onChangeText={setEditExpenseAmount} />
              <FormInput variant="default" label="Notes" placeholder="e.g. With friends" value={editExpenseNotes} onChangeText={setEditExpenseNotes} />

              <XStack gap={10} marginTop={8}>
                <TouchableOpacity onPress={() => setShowEditExpenseModal(false)} style={[styles.modalCancelBtn, { backgroundColor: isDark ? '#0F172A' : '#F5F5F5' }]}>
                  <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={13} fontFamily={Fonts.bold}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleSaveEditExpense} style={[styles.modalSubmitBtn, { backgroundColor: theme.primary }]}>
                  <Text color="#FFFFFF" fontSize={13} fontFamily={Fonts.bold}>Save Changes</Text>
                </TouchableOpacity>
              </XStack>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ==================== MODAL: EDIT SAVINGS GOAL ==================== */}
      <Modal visible={editGoalId !== null} transparent animationType="slide" onRequestClose={() => setEditGoalId(null)}>
        <View style={modalOverlayStyle}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={Keyboard.dismiss}
          />
          <View style={[styles.modalCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0' }]}>
            <XStack justifyContent="space-between" alignItems="center" borderBottomWidth={1} borderBottomColor={isDark ? '#334155' : '#E2E8F0'} paddingBottom={12}>
              <XStack alignItems="center" gap={8}>
                <PhosphorCategoryIcon name="savings" size={20} primaryColor={isDark ? '#0F172A' : '#FFFFFF'} accentColor={theme.primary} style={{ width: 28, height: 28, borderRadius: 6 }} />
                <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={16} fontFamily={Fonts.bold}>
                  Edit Savings Goal
                </Text>
              </XStack>
              <TouchableOpacity onPress={() => setEditGoalId(null)}>
                <PhosphorIcon name="XCircle" size={20} color={isDark ? '#94A3B8' : '#64748B'} weight="fill" />
              </TouchableOpacity>
            </XStack>

            <YStack gap={14} paddingTop={12}>
              {(() => {
                const goal = store.savingsGoals.find((g) => g.id === editGoalId);
                return (
                  <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={12} fontFamily={Fonts.medium}>
                    Currently saved: <Text color={theme.primary} fontFamily={Fonts.bold}>{currencySymbol}{(goal?.currentSavings || 0).toLocaleString()}</Text>
                  </Text>
                );
              })()}
              <FormInput
                variant="default"
                label="Goal Name"
                placeholder="e.g. Laptop"
                value={editGoalName}
                onChangeText={setEditGoalName}
              />
              <FormInput
                variant="default"
                label={`Target Amount (${currencySymbol})`}
                placeholder="e.g. 25,000"
                keyboardType="numeric"
                value={editGoalTargetAmount}
                onChangeText={(val) => setEditGoalTargetAmount(formatNumberMask(val))}
              />
              <XStack gap={10} marginTop={8}>
                <TouchableOpacity onPress={() => setEditGoalId(null)} style={[styles.modalCancelBtn, { backgroundColor: isDark ? '#0F172A' : '#F5F5F5' }]}>
                  <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={13} fontFamily={Fonts.bold}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleSaveEditGoal} style={[styles.modalSubmitBtn, { backgroundColor: theme.primary }]}>
                  <Text color="#FFFFFF" fontSize={13} fontFamily={Fonts.bold}>Save Changes</Text>
                </TouchableOpacity>
              </XStack>
            </YStack>
          </View>
        </View>
      </Modal>

      {/* ==================== MODAL: ADD SAVINGS GOAL ==================== */}
      <Modal visible={showAddGoalModal} transparent animationType="slide" onRequestClose={() => setShowAddGoalModal(false)}>
        <View style={modalOverlayStyle}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={Keyboard.dismiss}
          />
          <View style={[styles.modalCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0' }]}>
            <XStack justifyContent="space-between" alignItems="center" borderBottomWidth={1} borderBottomColor={isDark ? '#334155' : '#E2E8F0'} paddingBottom={12}>
              <XStack alignItems="center" gap={8}>
                <PhosphorCategoryIcon name="emergency" size={20} primaryColor={isDark ? '#0F172A' : '#FFFFFF'} accentColor={theme.primary} style={{ width: 28, height: 28, borderRadius: 6 }} />
                <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={16} fontFamily={Fonts.bold}>
                  Create Savings Goal
                </Text>
              </XStack>
              <TouchableOpacity onPress={() => setShowAddGoalModal(false)}>
                <PhosphorIcon name="XCircle" size={20} color={isDark ? '#94A3B8' : '#64748B'} weight="fill" />
              </TouchableOpacity>
            </XStack>

            <ScrollView
              contentContainerStyle={{ gap: 14, paddingTop: 12 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              <FormInput variant="default" label="Goal Name" placeholder="e.g. Emergency Fund" value={goalName} onChangeText={setGoalName} />
              <FormInput
                variant="default"
                label={`Target Amount (${currencySymbol})`}
                placeholder="e.g. 5,000"
                keyboardType="numeric"
                value={goalTargetAmount}
                onChangeText={(val) => setGoalTargetAmount(formatNumberMask(val))}
              />

              <XStack gap={10} marginTop={8}>
                <TouchableOpacity onPress={() => setShowAddGoalModal(false)} style={[styles.modalCancelBtn, { backgroundColor: isDark ? '#0F172A' : '#F5F5F5' }]}>
                  <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={13} fontFamily={Fonts.bold}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleAddGoal} style={[styles.modalSubmitBtn, { backgroundColor: theme.primary }]}>
                  <Text color="#FFFFFF" fontSize={13} fontFamily={Fonts.bold}>Save Goal</Text>
                </TouchableOpacity>
              </XStack>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ==================== MODAL: CONTRIBUTE SAVINGS ==================== */}
      <Modal visible={contributeGoalId !== null} transparent animationType="slide" onRequestClose={() => setContributeGoalId(null)}>
        <View style={modalOverlayStyle}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={Keyboard.dismiss}
          />
          <View style={[styles.modalCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0' }]}>
            <XStack justifyContent="space-between" alignItems="center" borderBottomWidth={1} borderBottomColor={isDark ? '#334155' : '#E2E8F0'} paddingBottom={12}>
              <XStack alignItems="center" gap={8}>
                <PhosphorCategoryIcon name="savings" size={20} primaryColor={isDark ? '#0F172A' : '#FFFFFF'} accentColor={theme.primary} style={{ width: 28, height: 28, borderRadius: 6 }} />
                <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={16} fontFamily={Fonts.bold}>
                  Contribute Savings
                </Text>
              </XStack>
              <TouchableOpacity onPress={() => setContributeGoalId(null)}>
                <PhosphorIcon name="XCircle" size={20} color={isDark ? '#94A3B8' : '#64748B'} weight="fill" />
              </TouchableOpacity>
            </XStack>

            <YStack gap={14} paddingTop={12}>
              <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={12} fontFamily={Fonts.medium}>
                Available {cycleMetrics.cycleName.toLowerCase()} balance: <Text color={theme.primary} fontFamily={Fonts.bold}>{currencySymbol}{cycleMetrics.balance.toLocaleString()}</Text>
              </Text>
              <FormInput
                variant="default"
                label={`Contribution Amount (${currencySymbol})`}
                placeholder="e.g. 500"
                keyboardType="numeric"
                value={contributeAmount}
                onChangeText={(val) => setContributeAmount(formatNumberMask(val))}
              />

              <XStack gap={10} marginTop={8}>
                <TouchableOpacity onPress={() => setContributeGoalId(null)} style={[styles.modalCancelBtn, { backgroundColor: isDark ? '#0F172A' : '#F5F5F5' }]}>
                  <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={13} fontFamily={Fonts.bold}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleContributeSavings} style={[styles.modalSubmitBtn, { backgroundColor: theme.primary }]}>
                  <Text color="#FFFFFF" fontSize={13} fontFamily={Fonts.bold}>Contribute</Text>
                </TouchableOpacity>
              </XStack>
            </YStack>
          </View>
        </View>
      </Modal>

      {/* ==================== MODAL: CATEGORY BREAKDOWN ==================== */}
      <Modal visible={!!selectedCategoryBreakdown} transparent animationType="slide" onRequestClose={() => setSelectedCategoryBreakdown(null)}>
        <View style={modalOverlayStyle}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={Keyboard.dismiss}
          />
          {(() => {
            if (!selectedCategoryBreakdown) return null;
            const cat = selectedCategoryBreakdown;
            const catColor = CATEGORY_COLORS[cat] || '#64748B';
            const catExpenses = cycleExpenses.filter((e) => e.category === cat);
            const spentInCat = catExpenses.reduce((sum, e) => sum + e.amount, 0);
            const allowanceCap = effectiveBudget > 0 ? effectiveBudget : 0;

            return (
              <View style={[styles.modalCard, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF', borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0' }]}>
                <XStack justifyContent="space-between" alignItems="center" borderBottomWidth={1} borderBottomColor={isDark ? '#334155' : '#E2E8F0'} paddingBottom={12}>
                  <XStack alignItems="center" gap={8}>
                    <PhosphorCategoryIcon name={cat} size={20} primaryColor={isDark ? '#0F172A' : '#FFFFFF'} accentColor={catColor} style={{ width: 28, height: 28, borderRadius: 6 }} />
                    <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={16} fontFamily={Fonts.bold}>
                      {cat} Logs
                    </Text>
                  </XStack>
                  <TouchableOpacity onPress={() => setSelectedCategoryBreakdown(null)}>
                    <PhosphorIcon name="XCircle" size={20} color={isDark ? '#94A3B8' : '#64748B'} weight="fill" />
                  </TouchableOpacity>
                </XStack>

                <YStack gap={10} marginVertical={12}>
                  <XStack justifyContent="space-between">
                    <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={12} fontFamily={Fonts.medium}>Overall Allowance</Text>
                    <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={14} fontFamily={Fonts.bold}>{currencySymbol}{allowanceCap.toLocaleString()}</Text>
                  </XStack>
                  <XStack justifyContent="space-between">
                    <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={12} fontFamily={Fonts.medium}>Total Spent in {cat}</Text>
                    <Text color={allowanceCap > 0 && spentInCat > allowanceCap ? '#EF4444' : theme.primary} fontSize={14} fontFamily={Fonts.bold}>
                      {currencySymbol}{spentInCat.toLocaleString()}
                    </Text>
                  </XStack>
                </YStack>

                <ScrollView style={{ maxHeight: 200 }} showsVerticalScrollIndicator={false}>
                  {catExpenses.length === 0 ? (
                    <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={12} textAlign="center" padding={16}>
                      No purchases logged under {cat} yet.
                    </Text>
                  ) : (
                    catExpenses.map((exp) => (
                      <XStack key={exp.id} justifyContent="space-between" alignItems="center" padding={10} backgroundColor={isDark ? '#0F172A' : '#F8FAFC'} borderRadius={8} marginBottom={6}>
                        <YStack gap={1}>
                          <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={13} fontFamily={Fonts.bold}>{exp.name}</Text>
                          <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={10}>{exp.date}</Text>
                          {exp.time ? (
                            <Text color={isDark ? '#64748B' : '#94A3B8'} fontSize={9.5}>{exp.time}</Text>
                          ) : null}
                        </YStack>
                        <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={13} fontFamily={Fonts.bold}>{currencySymbol}{exp.amount.toLocaleString()}</Text>
                      </XStack>
                    ))
                  )}
                </ScrollView>
              </View>
            );
          })()}
        </View>
      </Modal>

      {/* ==================== MODAL: PER-CATEGORY SPENDING LIMIT ==================== */}
      <Modal
        visible={editingLimitCategory !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingLimitCategory(null)}
      >
        <View style={modalOverlayStyle}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={Keyboard.dismiss}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0',
              },
            ]}
          >
            <XStack
              justifyContent="space-between"
              alignItems="center"
              borderBottomWidth={1}
              borderBottomColor={isDark ? '#334155' : '#E2E8F0'}
              paddingBottom={12}
            >
              <XStack alignItems="center" gap={10} flex={1}>
                <View
                  style={[
                    styles.modalHeaderIconBadge,
                    { backgroundColor: theme.primaryTint },
                  ]}
                >
                  <PhosphorIcon name="FunnelSimple" size={18} color={theme.primary} weight="bold" />
                </View>
                <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={16} fontFamily={Fonts.bold} numberOfLines={1} flexShrink={1}>
                  {editingLimitCategory} Cap
                </Text>
              </XStack>
              <TouchableOpacity
                onPress={() => setEditingLimitCategory(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <PhosphorIcon name="XCircle" size={22} color={isDark ? '#94A3B8' : '#64748B'} weight="fill" />
              </TouchableOpacity>
            </XStack>

            <YStack gap={12} paddingTop={14}>
              <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={12} fontFamily={Fonts.medium}>
                Set a personal spending limit for {editingLimitCategory} per {currentCycle} cycle, or clear it to stay flexible within your total allowance.
              </Text>
              <FormInput
                variant="default"
                label={`Spending Cap (${currencySymbol})`}
                placeholder="e.g. 1500"
                keyboardType="numeric"
                value={categoryLimitInput}
                onChangeText={setCategoryLimitInput}
              />
              <XStack gap={10} marginTop={4}>
                <TouchableOpacity
                  onPress={() => {
                    if (editingLimitCategory) {
                      store.setCategoryLimit(editingLimitCategory, null);
                      toast.info('Limit Cleared', `"${editingLimitCategory}" now uses your flexible allowance.`);
                    }
                    setEditingLimitCategory(null);
                  }}
                  style={[styles.modalCancelBtn, { backgroundColor: isDark ? '#0F172A' : '#F5F5F5' }]}
                >
                  <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={12.5} fontFamily={Fonts.bold}>
                    Use Flexible
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleSaveCategoryLimit} style={[styles.modalSubmitBtn, { backgroundColor: theme.primary }]}>
                  <Text color="#FFFFFF" fontSize={13} fontFamily={Fonts.bold}>
                    Save Cap
                  </Text>
                </TouchableOpacity>
              </XStack>
            </YStack>
          </View>
        </View>
      </Modal>

      {/* ==================== MODAL: ADD CUSTOM EXPENSE CATEGORY ==================== */}
      <Modal
        visible={showCustomCategoryModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCustomCategoryModal(false)}
      >
        <View style={modalOverlayStyle}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={Keyboard.dismiss}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0',
              },
            ]}
          >
            <XStack
              justifyContent="space-between"
              alignItems="center"
              borderBottomWidth={1}
              borderBottomColor={isDark ? '#334155' : '#E2E8F0'}
              paddingBottom={12}
            >
              <XStack alignItems="center" gap={10} flex={1}>
                <View
                  style={[
                    styles.modalHeaderIconBadge,
                    { backgroundColor: theme.primaryTint },
                  ]}
                >
                  <PhosphorIcon name="Tag" size={18} color={theme.primary} weight="bold" />
                </View>
                <Text color={isDark ? '#FFFFFF' : '#0F172A'} fontSize={16} fontFamily={Fonts.bold}>
                  New Expense Category
                </Text>
              </XStack>
              <TouchableOpacity
                onPress={() => setShowCustomCategoryModal(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <PhosphorIcon name="XCircle" size={22} color={isDark ? '#94A3B8' : '#64748B'} weight="fill" />
              </TouchableOpacity>
            </XStack>

            <YStack gap={12} paddingTop={14}>
              <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={12} fontFamily={Fonts.medium}>
                Create a personal category (e.g. Mobile Load, Coffee, Printing, Pets) to track your spending your way.
              </Text>
              <FormInput
                variant="default"
                label="Category Name"
                placeholder="e.g. Mobile Load"
                value={customCategoryInput}
                onChangeText={setCustomCategoryInput}
                maxLength={24}
              />
              <XStack gap={10} marginTop={4}>
                <TouchableOpacity
                  onPress={() => {
                    setCustomCategoryInput('');
                    setShowCustomCategoryModal(false);
                  }}
                  style={[styles.modalCancelBtn, { backgroundColor: isDark ? '#0F172A' : '#F5F5F5' }]}
                >
                  <Text color={isDark ? '#94A3B8' : '#64748B'} fontSize={13} fontFamily={Fonts.bold}>
                    Cancel
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={handleCreateCustomCategory} style={[styles.modalSubmitBtn, { backgroundColor: theme.primary }]}>
                  <Text color="#FFFFFF" fontSize={13} fontFamily={Fonts.bold}>
                    Add Category
                  </Text>
                </TouchableOpacity>
              </XStack>
            </YStack>
          </View>
        </View>
      </Modal>

      {/* ==================== FLOATING 5-SECOND UNDO DELETE BANNER ==================== */}
      {pendingUndoExpense && (
        <View
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: Math.max(insets.bottom + 84, 96),
            backgroundColor: isDark ? '#0F172A' : '#1E293B',
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 12,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            borderWidth: 1,
            borderColor: theme.primaryBorder,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.25,
            shadowRadius: 12,
            elevation: 8,
            zIndex: 50,
          }}
        >
          <XStack alignItems="center" gap={8} flex={1}>
            <PhosphorIcon name="Trash" size={16} color="#F87171" weight="fill" />
            <Text color="#FFFFFF" fontSize={12.5} fontFamily={Fonts.medium} numberOfLines={1} flex={1}>
              Deleted "{pendingUndoExpense.name}"
            </Text>
          </XStack>
          <TouchableOpacity
            onPress={handleUndoDelete}
            activeOpacity={0.8}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: theme.primary,
            }}
          >
            <Text color="#FFFFFF" fontSize={12} fontFamily={Fonts.bold}>
              Undo
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ==================== MODAL: SET BUDGET / ALLOWANCE ==================== */}
      <SetBudgetModal
        visible={showEditAllowanceModal}
        onClose={() => setShowEditAllowanceModal(false)}
        currentCycle={(store.budgetType || 'monthly') as any}
        initialAmount={store.totalBudget > 0 ? store.totalBudget : effectiveBudget}
        initialAutoRepeat={
          (store.recurringSchedules || []).some(
            (s) => s.type === 'income' && (s.category || '').trim().toLowerCase() === 'allowance' && s.isActive
          ) || (store.recurringSchedules || []).every(
            (s) => !(s.type === 'income' && (s.category || '').trim().toLowerCase() === 'allowance')
          )
        }
        currencySymbol={currencySymbol}
        onSave={(cycle, amt, autoRepeat) => {
          const defaultBudgetCategories = ['Food', 'Transportation', 'Miscellaneous', 'Entertainment'];
          const migrated =
            store.selectedCategories && store.selectedCategories.length > 0
              ? Array.from(
                  new Set(
                    store.selectedCategories
                      .filter((c) => c !== 'School' && c !== 'Bills')
                      .map((c) => (c === 'Shopping' ? 'Miscellaneous' : c))
                  )
                )
              : [];
          const categories = migrated.length > 0 ? migrated : defaultBudgetCategories;

          const newLimits: Record<string, number> = {};
          categories.forEach((cat) => {
            newLimits[cat] = amt;
          });

          store.setupBudget(cycle as any, amt, categories, newLimits);
          store.upsertPrimaryRecurringAllowance(cycle, amt, autoRepeat);
          Alert.alert(
            'Allowance Saved!',
            `${cycle === 'daily' ? 'Daily baon' : cycle === 'weekly' ? 'Weekly allowance' : 'Monthly budget'} set to ${currencySymbol}${amt.toLocaleString()}${autoRepeat ? ` (auto-repeating ${cycle})` : ''}.`
          );
        }}
      />

      {/* ==================== MODAL: SAVE UNSPENT BAON TO VAULT ==================== */}
      <AllocateUnspentModal
        visible={showAllocateUnspentModal}
        onClose={() => setShowAllocateUnspentModal(false)}
        targetCycle={savingsCycleFilter}
      />

      {/* ==================== MODAL: RETURN FROM SAVINGS VAULT TO BUDGET ==================== */}
      <Modal
        visible={showWithdrawVaultModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowWithdrawVaultModal(false)}
      >
        <View style={modalOverlayStyle}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={Keyboard.dismiss}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <XStack
              justifyContent="space-between"
              alignItems="center"
              borderBottomWidth={1}
              borderBottomColor={theme.border}
              paddingBottom={12}
            >
              <XStack alignItems="center" gap={10}>
                <View style={[styles.modalHeaderIconBadge, { backgroundColor: theme.primaryTint }]}>
                  <PhosphorIcon name="ArrowRight" size={18} color={theme.primary} weight="bold" />
                </View>
                <Text color={theme.text} fontSize={16} fontFamily={Fonts.bold}>
                  Return to Budget
                </Text>
              </XStack>
              <TouchableOpacity
                onPress={() => setShowWithdrawVaultModal(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <PhosphorIcon name="XCircle" size={22} color={theme.textSecondary} weight="fill" />
              </TouchableOpacity>
            </XStack>

            <YStack gap={12} paddingTop={14}>
              <Text color={theme.textSecondary} fontSize={12} fontFamily={Fonts.medium}>
                Tracked Savings Vault:{' '}
                <Text color={theme.primary} fontFamily={Fonts.bold}>
                  {currencySymbol}{(store.unspentSavingsVault || 0).toLocaleString()}
                </Text>
              </Text>
              <FormInput
                variant="default"
                label={`Amount to Return (${currencySymbol})`}
                placeholder="e.g. 200"
                keyboardType="numeric"
                value={withdrawVaultInput}
                onChangeText={(val) => setWithdrawVaultInput(formatNumberMask(val))}
              />
              <XStack gap={10} marginTop={4}>
                <TouchableOpacity
                  onPress={() => setShowWithdrawVaultModal(false)}
                  style={[
                    styles.modalCancelBtn,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderWidth: 1,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text color={theme.textSecondary} fontSize={13} fontFamily={Fonts.bold}>
                    Cancel
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleWithdrawFromVault}
                  style={[styles.modalSubmitBtn, { backgroundColor: theme.primary }]}
                >
                  <Text color="#FFFFFF" fontSize={13} fontFamily={Fonts.bold}>
                    Return Amount
                  </Text>
                </TouchableOpacity>
              </XStack>
            </YStack>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  safeArea: {
    flex: 1,
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  topHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 4,
  },
  topStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 0,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
      } as any,
    }),
  },
  capsuleTrackWrapper: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 6,
  },
  capsuleTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 3,
    borderWidth: 0,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
      } as any,
    }),
  },
  capsuleTab: {
    flex: 1,
    height: 38,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleTabActive: {
    backgroundColor: '#10B981',
  },
  allowanceTrackWrapper: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 12,
  },
  allowanceTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 3,
    borderWidth: 0,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
      } as any,
    }),
  },
  allowanceItem: {
    flex: 1,
    height: 36,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  allowanceItemActive: {
    backgroundColor: '#10B981',
  },
  allowanceEditBtn: {
    height: 36,
    paddingHorizontal: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentBalanceCard: {
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    ...Platform.select({
      ios: {
        shadowColor: '#059669',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 16,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  addAccountPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  accountDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  analyticsHeroCard: {
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 18,
    gap: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 4px 14px rgba(15, 23, 42, 0.06)',
      } as any,
    }),
  },
  analyticsHeroCardDark: {
    backgroundColor: '#131D31',
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  donutWrapper: {
    width: 190,
    height: 190,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    alignSelf: 'center',
    marginVertical: 10,
  },
  donutCenterTextWrapper: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  categoryAnalyticItem: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  categoryAnalyticItemDark: {
    backgroundColor: '#1E293B',
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  catAnalyticIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniCategoryTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(148, 163, 184, 0.18)',
    width: '100%',
    overflow: 'hidden',
  },
  miniCategoryFill: {
    height: '100%',
    borderRadius: 2,
  },
  categoryPercentBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusCapsule: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    marginTop: 3,
  },
  analyticsSegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    borderRadius: 9,
  },
  analyticsSegmentBtnActive: {
    backgroundColor: '#FFFFFF',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 6px rgba(15, 23, 42, 0.08)',
      } as any,
    }),
  },
  analyticsSegmentBtnActiveDark: {
    backgroundColor: '#334155',
  },
  weeklyBarChartContainer: {
    position: 'relative',
    paddingTop: 14,
    paddingBottom: 4,
    width: '100%',
  },
  targetGuideLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    pointerEvents: 'none',
  },
  targetGuideLineDash: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderStyle: 'dashed',
    opacity: 0.45,
  },
  targetGuideLabel: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    marginRight: 2,
  },
  dayBarCol: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'flex-end',
  },
  barTopAmountText: {
    height: 14,
    marginBottom: 4,
    textAlign: 'center',
  },
  barPillarTrack: {
    width: 22,
    height: 110,
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
    borderRadius: 11,
    justifyContent: 'flex-end',
    overflow: 'hidden',
    alignItems: 'center',
  },
  barPillarTrackDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  barPillarFill: {
    width: '100%',
    borderRadius: 11,
  },
  selectedDayFeedbackPill: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  selectedDayFeedbackPillDark: {
    backgroundColor: '#1E293B',
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  analyticsLimitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  analyticsStatusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  metricCircleBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  premiumMetricIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  darkMetricCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 0,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: {
        elevation: 3,
      },
      web: {
        boxShadow: '0 4px 14px rgba(15, 23, 42, 0.06)',
      } as any,
    }),
  },
  gaugeContainer: {
    width: 130,
    height: 130,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  gaugeCenterLabel: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#F5F5F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  filterChipActive: {
    backgroundColor: '#10B981',
  },
  resetFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
  },
  filterDropdownToggle: {
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownMenu: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: 2,
    marginBottom: 4,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 10,
      },
      android: {
        elevation: 4,
      },
      web: {
        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.1)',
      } as any,
    }),
  },
  dropdownOption: {
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  dropdownIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateCard: {
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  emptyIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(100, 116, 139, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyResetBtn: {
    backgroundColor: '#10B981',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 0,
    gap: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 3px 10px rgba(15, 23, 42, 0.05)',
      } as any,
    }),
  },
  categoryCardOver: {
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  catIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgePillOk: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
  },
  badgePillOver: {
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
  },
  catProgressBg: {
    height: 6,
    backgroundColor: '#E2E8F0',
    borderRadius: 3,
    overflow: 'hidden',
  },
  catProgressBar: {
    height: '100%',
    borderRadius: 3,
  },
  monthSelectorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 0,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
      } as any,
    }),
  },
  monthArrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F5F5F5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarStrip: {
    gap: 8,
    paddingVertical: 4,
  },
  dayStripItem: {
    width: 48,
    height: 58,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
      } as any,
    }),
  },
  dayStripItemActive: {
    backgroundColor: '#10B981',
    borderColor: '#34D399',
  },
  dayDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#34D399',
    marginTop: 2,
  },
  dailyGroupCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 0,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 3px 10px rgba(15, 23, 42, 0.05)',
      } as any,
    }),
  },
  itemIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 3px 10px rgba(15, 23, 42, 0.05)',
      } as any,
    }),
  },
  mainLogPurchaseBtn: {
    backgroundColor: '#10B981',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    ...Platform.select({
      ios: {
        shadowColor: '#10B981',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.35,
        shadowRadius: 10,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  emptyActionBtn: {
    backgroundColor: '#10B981',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 12,
  },
  primaryActionButton: {
    backgroundColor: '#10B981',
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contributeBtn: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '88%',
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
  },
  modalHeaderIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 8,
  },
  categoryGridItem: {
    width: '23%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  categoryIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
  },
  categoryGridLabel: {
    fontSize: 10,
    textAlign: 'center',
  },
  catSelectPill: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  catSelectPillActive: {
    backgroundColor: '#10B981',
    borderColor: '#34D399',
  },
  modalCancelBtn: {
    flex: 1,
    backgroundColor: '#0F172A',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  modalSubmitBtn: {
    flex: 1.5,
    backgroundColor: '#10B981',
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
});
