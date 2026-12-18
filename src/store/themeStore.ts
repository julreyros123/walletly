import { create } from 'zustand';
import { storage } from '@/utils/storage';
import {
  AccentColorId,
  COLOR_COMBINATIONS,
  ColorCombinationId,
  ThemeMode,
} from '@/constants/theme';

export type AccentColor = AccentColorId;
export type ColorCombination = ColorCombinationId;

const THEME_MODE_STORAGE_KEY = 'cbudget_theme_mode';
const PRIMARY_COLOR_STORAGE_KEY = 'cbudget_primary_color';
const COLOR_COMBO_STORAGE_KEY = 'cbudget_color_combo';

interface ThemeState {
  mode: ThemeMode;
  primaryColor: AccentColor;
  colorCombo: ColorCombination;
  setMode: (mode: ThemeMode) => Promise<void>;
  setPrimaryColor: (color: AccentColor) => Promise<void>;
  setColorCombo: (combo: ColorCombination) => Promise<void>;
  applyColorCombination: (combo: ColorCombination) => Promise<void>;
  hydrate: () => Promise<void>;
}

export const useThemeStore = create<ThemeState>((set) => ({
  mode: 'hybrid',
  primaryColor: 'green',
  colorCombo: 'classic',

  setMode: async (mode: ThemeMode) => {
    set({ mode });
    try {
      await storage.setItem(THEME_MODE_STORAGE_KEY, mode);
    } catch (e) {
      console.error('Failed to persist theme mode:', e);
    }
  },

  setPrimaryColor: async (color: AccentColor) => {
    set({ primaryColor: color });
    try {
      await storage.setItem(PRIMARY_COLOR_STORAGE_KEY, color);
    } catch (e) {
      console.error('Failed to persist primary color:', e);
    }
  },

  setColorCombo: async (combo: ColorCombination) => {
    set({ colorCombo: combo });
    try {
      await storage.setItem(COLOR_COMBO_STORAGE_KEY, combo);
    } catch (e) {
      console.error('Failed to persist color combination:', e);
    }
  },

  applyColorCombination: async (combo: ColorCombination) => {
    const preset = COLOR_COMBINATIONS[combo] || COLOR_COMBINATIONS.classic;
    const accent = preset.recommendedAccent;
    set({ colorCombo: preset.id, primaryColor: accent });
    try {
      await Promise.all([
        storage.setItem(COLOR_COMBO_STORAGE_KEY, preset.id),
        storage.setItem(PRIMARY_COLOR_STORAGE_KEY, accent),
      ]);
    } catch (e) {
      console.error('Failed to persist color combination preset:', e);
    }
  },

  hydrate: async () => {
    try {
      const [mode, primaryColor, colorCombo] = await Promise.all([
        storage.getItem(THEME_MODE_STORAGE_KEY),
        storage.getItem(PRIMARY_COLOR_STORAGE_KEY),
        storage.getItem(COLOR_COMBO_STORAGE_KEY),
      ]);

      const validCombo =
        colorCombo && colorCombo in COLOR_COMBINATIONS
          ? (colorCombo as ColorCombination)
          : 'classic';

      set({
        mode: (mode as ThemeMode | null) || 'hybrid',
        primaryColor: (primaryColor as AccentColor | null) || 'green',
        colorCombo: validCombo,
      });
    } catch (e) {
      console.error('Failed to hydrate theme state:', e);
    }
  },
}));
