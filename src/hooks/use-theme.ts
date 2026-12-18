import { useMemo } from 'react';
import {
  ACCENT_PALETTES,
  AccentColorId,
  COLOR_COMBINATIONS,
  Colors,
} from '@/constants/theme';
import { useThemeStore } from '@/store/themeStore';

export function useTheme() {
  const mode = useThemeStore((state) => state.mode);
  const primaryColor = useThemeStore((state) => state.primaryColor);
  const colorCombo = useThemeStore((state) => state.colorCombo);

  return useMemo(() => {
    const baseColors = Colors[mode] || Colors.hybrid;
    const isDark = mode === 'dark';
    const comboPreset = COLOR_COMBINATIONS[colorCombo] || COLOR_COMBINATIONS.classic;
    const surfaceColors = isDark ? comboPreset.dark : comboPreset.light;
    const accentPalette =
      ACCENT_PALETTES[primaryColor as AccentColorId] || ACCENT_PALETTES.green;

    return {
      ...baseColors,
      ...surfaceColors,
      primary: accentPalette.primary,
      primaryLight: accentPalette.primaryLight,
      primaryDark: accentPalette.primaryDark,
      primaryTint: isDark ? accentPalette.primaryTintDark : accentPalette.primaryTintLight,
      primaryBorder: isDark ? accentPalette.primaryBorderDark : accentPalette.primaryBorderLight,
      heroGradient: accentPalette.heroGradient,
      heroTextLight: accentPalette.heroTextLight,
      forest: accentPalette.heroGradient[1],
      forestLight: accentPalette.heroGradient[0],
      forestDark: accentPalette.heroGradient[2],
      mode,
      primaryColor: accentPalette.id,
      colorCombo: comboPreset.id,
    };
  }, [mode, primaryColor, colorCombo]);
}
