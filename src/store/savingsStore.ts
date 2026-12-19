/**
 * Savings Domain Store
 * Clean Architecture Facade mapping to the unified Gamification & Savings state.
 */
import { useShallow } from 'zustand/react/shallow';
import {
  useGamificationStore,
  SavingsGoal,
  SavingsRecord,
} from './gamificationStore';

export type { SavingsGoal, SavingsRecord };

export interface SavingsStoreState {
  savingsGoals: SavingsGoal[];
  unspentSavingsVault: number;
  savingsRecords: SavingsRecord[];
  addSavingsGoal: (name: string, targetAmount: number, targetDate: string, category: string) => void;
  updateSavingsGoal: (
    goalId: string,
    updates: { name?: string; targetAmount?: number; category?: string; targetDate?: string }
  ) => void;
  contributeToSavingsGoal: (goalId: string, amount: number) => boolean;
  withdrawSavingsGoal: (goalId: string, amount: number) => boolean;
  deleteSavingsGoal: (goalId: string) => void;
  allocateUnspentSavings: (
    amount: number,
    note?: string,
    cycleOverride?: 'daily' | 'weekly' | 'monthly'
  ) => boolean;
  withdrawUnspentSavings: (
    amount: number,
    cycleOverride?: 'daily' | 'weekly' | 'monthly'
  ) => boolean;
}

/**
 * Hook to access the Savings Domain state and actions.
 * Uses Zustand's useShallow to prevent unstable snapshot references under React 19.
 */
export function useSavingsStore(): SavingsStoreState;
export function useSavingsStore<T>(selector: (state: SavingsStoreState) => T): T;
export function useSavingsStore<T>(selector?: (state: SavingsStoreState) => T): T | SavingsStoreState {
  return useGamificationStore(
    useShallow((state) => {
      const savingsState: SavingsStoreState = {
        savingsGoals: state.savingsGoals,
        unspentSavingsVault: state.unspentSavingsVault,
        savingsRecords: state.savingsRecords,
        addSavingsGoal: state.addSavingsGoal,
        updateSavingsGoal: state.updateSavingsGoal,
        contributeToSavingsGoal: state.contributeToSavingsGoal,
        withdrawSavingsGoal: state.withdrawSavingsGoal,
        deleteSavingsGoal: state.deleteSavingsGoal,
        allocateUnspentSavings: state.allocateUnspentSavings,
        withdrawUnspentSavings: state.withdrawUnspentSavings,
      };

      return selector ? selector(savingsState) : savingsState;
    })
  );
}
