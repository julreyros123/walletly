/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

/**
 * Unified Green Color System
 * Signature executive forest & brand emerald palette for cards, accents, and hero actions.
 */
export const GreenPalette = {
  // Executive Forest (Hero Cards & Canvas — matches Trade Sandbox button)
  forestLight: '#239B56',  // Luminous top sheen / highlights
  forest: '#1D8348',       // Signature Trade Sandbox green (hero card core)
  forestDark: '#145A32',   // Deep pine foundation / shadows / borders
  forestDeep: '#0B3B20',   // Ultra-deep contrast shadow

  // Interactive Brand Emerald
  emeraldLight: '#34D399', // Mint / progress glow / finger highlights
  emerald: '#10B981',      // Core interactive primary action / active pills
  emeraldDark: '#059669',  // Pressed states / secondary badges

  // Accents & Tints
  mintPale: '#D1FAE5',     // Tinted pill backgrounds / light icons
  mintBorder: 'rgba(52, 211, 153, 0.25)', // Card subtle border
} as const;

export const Colors = {
  hybrid: {
    primary: '#10B981',     // Vibrant Brand Emerald — used for interactive/accent only
    teal: '#14B8A6',
    mint: '#5EEAD4',
    forest: GreenPalette.forest,
    forestLight: GreenPalette.forestLight,
    forestDark: GreenPalette.forestDark,
    success: '#16A34A',     // Green for positive amounts
    warning: '#D97706',     // Amber
    error: '#DC2626',       // Red
    background: '#F5F5F5',  // Clean near-white background
    surface: '#FFFFFF',     // Clean elevated white cards
    surfaceDark: '#0F172A', // Midnight card surface for hero balance card
    text: '#0F172A',        // Near-black — max readability
    textSecondary: '#64748B', // Slate-500 — readable secondary text
    border: '#E5E7EB',      // Crisp, clean border
    backgroundElement: '#F5F5F5', // Elevated surface background
    backgroundSelected: '#E5E7EB',
  },
  light: {
    primary: '#10B981',     // Vibrant Brand Emerald — used for interactive/accent only
    teal: '#14B8A6',
    mint: '#5EEAD4',
    forest: GreenPalette.forest,
    forestLight: GreenPalette.forestLight,
    forestDark: GreenPalette.forestDark,
    success: '#16A34A',     // Darker green — clearly distinct from brand primary
    warning: '#D97706',     // Amber — darkened for contrast on white backgrounds
    error: '#DC2626',       // Red — high contrast on light
    background: '#F5F5F5',  // Clean near-white background
    surface: '#FFFFFF',
    surfaceDark: '#0F172A',
    text: '#0F172A',        // Near-black — max readability
    textSecondary: '#475569', // Slate-600 — darker than before for better contrast
    border: '#E5E7EB',      // Crisp, clean border
    backgroundElement: '#F5F5F5', // Near-white — clean on white surfaces
    backgroundSelected: '#E5E7EB',
  },
  dark: {
    primary: '#10B981',     // Vibrant Brand Emerald
    teal: '#14B8A6',
    mint: '#5EEAD4',
    forest: GreenPalette.forest,
    forestLight: GreenPalette.forestLight,
    forestDark: GreenPalette.forestDark,
    success: '#4ADE80',     // Brighter green on dark bg — distinct from brand primary
    warning: '#FBBF24',     // Amber — readable on dark
    error: '#F87171',       // Red — softer on dark
    background: '#0F172A',  // Deep navy
    surface: '#1E293B',     // Card surfaces
    surfaceDark: '#0F172A',
    text: '#F1F5F9',        // Near-white — high contrast on dark
    textSecondary: '#CBD5E1', // Slate-300 — high contrast (>10:1 ratio on dark navy), passes WCAG AAA
    border: '#334155',
    backgroundElement: '#1E293B',
    backgroundSelected: '#334155',
  },
} as const;

export type ThemeMode = 'hybrid' | 'dark' | 'light';
export type ThemeColor = keyof typeof Colors.hybrid;

export type AccentColorId =
  | 'green'
  | 'sky'
  | 'teal'
  | 'purple'
  | 'rose'
  | 'orange'
  | 'indigo'
  | 'amber';

export type ColorCombinationId =
  | 'classic'
  | 'ocean'
  | 'lavender'
  | 'sakura'
  | 'sunset'
  | 'mint'
  | 'carbon';

export type HexColor = `#${string}`;
export type ColorToken = HexColor | `rgba(${string})`;

export interface AccentPalette {
  id: AccentColorId;
  label: string;
  primary: HexColor;
  primaryLight: HexColor;
  primaryDark: HexColor;
  primaryTintLight: HexColor;
  primaryTintDark: ColorToken;
  primaryBorderLight: HexColor;
  primaryBorderDark: ColorToken;
  heroGradient: readonly [HexColor, HexColor, HexColor];
  heroTextLight: HexColor;
}

export const ACCENT_PALETTES: Record<AccentColorId, AccentPalette> = {
  green: {
    id: 'green',
    label: 'Emerald',
    primary: '#10B981',
    primaryLight: '#34D399',
    primaryDark: '#059669',
    primaryTintLight: '#ECFDF5',
    primaryTintDark: 'rgba(16, 185, 129, 0.16)',
    primaryBorderLight: '#A7F3D0',
    primaryBorderDark: 'rgba(16, 185, 129, 0.30)',
    heroGradient: ['#239B56', '#1D8348', '#145A32'],
    heroTextLight: '#D1FAE5',
  },
  sky: {
    id: 'sky',
    label: 'Ocean Sky',
    primary: '#0EA5E9',
    primaryLight: '#38BDF8',
    primaryDark: '#0284C7',
    primaryTintLight: '#F0F9FF',
    primaryTintDark: 'rgba(14, 165, 233, 0.16)',
    primaryBorderLight: '#BAE6FD',
    primaryBorderDark: 'rgba(14, 165, 233, 0.30)',
    heroGradient: ['#0EA5E9', '#0284C7', '#075985'],
    heroTextLight: '#E0F2FE',
  },
  teal: {
    id: 'teal',
    label: 'Lagoon Teal',
    primary: '#14B8A6',
    primaryLight: '#2DD4BF',
    primaryDark: '#0D9488',
    primaryTintLight: '#F0FDFA',
    primaryTintDark: 'rgba(20, 184, 166, 0.16)',
    primaryBorderLight: '#99F6E4',
    primaryBorderDark: 'rgba(20, 184, 166, 0.30)',
    heroGradient: ['#14B8A6', '#0F766E', '#115E59'],
    heroTextLight: '#CCFBF1',
  },
  purple: {
    id: 'purple',
    label: 'Royal Violet',
    primary: '#8B5CF6',
    primaryLight: '#A78BFA',
    primaryDark: '#7C3AED',
    primaryTintLight: '#F5F3FF',
    primaryTintDark: 'rgba(139, 92, 246, 0.16)',
    primaryBorderLight: '#DDD6FE',
    primaryBorderDark: 'rgba(139, 92, 246, 0.32)',
    heroGradient: ['#8B5CF6', '#6D28D9', '#4C1D95'],
    heroTextLight: '#EDE9FE',
  },
  rose: {
    id: 'rose',
    label: 'Blush Rose',
    primary: '#F43F5E',
    primaryLight: '#FB7185',
    primaryDark: '#E11D48',
    primaryTintLight: '#FFF1F2',
    primaryTintDark: 'rgba(244, 63, 94, 0.16)',
    primaryBorderLight: '#FECDD3',
    primaryBorderDark: 'rgba(244, 63, 94, 0.30)',
    heroGradient: ['#F43F5E', '#BE123C', '#881337'],
    heroTextLight: '#FFE4E6',
  },
  orange: {
    id: 'orange',
    label: 'Sunset Orange',
    primary: '#F97316',
    primaryLight: '#FB923C',
    primaryDark: '#EA580C',
    primaryTintLight: '#FFF7ED',
    primaryTintDark: 'rgba(249, 115, 22, 0.16)',
    primaryBorderLight: '#FED7AA',
    primaryBorderDark: 'rgba(249, 115, 22, 0.30)',
    heroGradient: ['#F97316', '#C2410C', '#7C2D12'],
    heroTextLight: '#FFEDD5',
  },
  indigo: {
    id: 'indigo',
    label: 'Midnight Indigo',
    primary: '#6366F1',
    primaryLight: '#818CF8',
    primaryDark: '#4F46E5',
    primaryTintLight: '#EEF2FF',
    primaryTintDark: 'rgba(99, 102, 241, 0.16)',
    primaryBorderLight: '#C7D2FE',
    primaryBorderDark: 'rgba(99, 102, 241, 0.32)',
    heroGradient: ['#6366F1', '#4338CA', '#312E81'],
    heroTextLight: '#E0E7FF',
  },
  amber: {
    id: 'amber',
    label: 'Warm Gold',
    primary: '#D97706',
    primaryLight: '#FBBF24',
    primaryDark: '#B45309',
    primaryTintLight: '#FFFBEB',
    primaryTintDark: 'rgba(217, 119, 6, 0.16)',
    primaryBorderLight: '#FDE68A',
    primaryBorderDark: 'rgba(217, 119, 6, 0.32)',
    heroGradient: ['#D97706', '#B45309', '#78350F'],
    heroTextLight: '#FEF3C7',
  },
};

export interface SurfaceColorSet {
  background: HexColor;
  surface: HexColor;
  surfaceDark: HexColor;
  border: HexColor;
  backgroundElement: HexColor;
  backgroundSelected: HexColor;
  text: HexColor;
  textSecondary: HexColor;
}

export interface ColorCombinationPreset {
  id: ColorCombinationId;
  label: string;
  tagline: string;
  recommendedAccent: AccentColorId;
  light: SurfaceColorSet;
  dark: SurfaceColorSet;
}

export const COLOR_COMBINATIONS: Record<ColorCombinationId, ColorCombinationPreset> = {
  classic: {
    id: 'classic',
    label: 'Classic Slate',
    tagline: 'Clean crisp neutral with emerald energy',
    recommendedAccent: 'green',
    light: {
      background: '#F5F5F5',
      surface: '#FFFFFF',
      surfaceDark: '#0F172A',
      border: '#E5E7EB',
      backgroundElement: '#F1F5F9',
      backgroundSelected: '#E5E7EB',
      text: '#0F172A',
      textSecondary: '#475569',
    },
    dark: {
      background: '#0F172A',
      surface: '#1E293B',
      surfaceDark: '#0B132B',
      border: '#334155',
      backgroundElement: '#1E293B',
      backgroundSelected: '#334155',
      text: '#F1F5F9',
      textSecondary: '#CBD5E1',
    },
  },
  ocean: {
    id: 'ocean',
    label: 'Ocean Breeze',
    tagline: 'Cool ice mist in light, deep ocean navy in dark',
    recommendedAccent: 'sky',
    light: {
      background: '#EEF6FF',
      surface: '#FFFFFF',
      surfaceDark: '#0C2340',
      border: '#D6E6FA',
      backgroundElement: '#E2EFFD',
      backgroundSelected: '#CBE2FC',
      text: '#0C1E35',
      textSecondary: '#436080',
    },
    dark: {
      background: '#081426',
      surface: '#11223D',
      surfaceDark: '#060F1D',
      border: '#1F3A60',
      backgroundElement: '#152B4C',
      backgroundSelected: '#1F3A60',
      text: '#F0F7FF',
      textSecondary: '#B8D0EC',
    },
  },
  lavender: {
    id: 'lavender',
    label: 'Midnight Lavender',
    tagline: 'Soft lilac calm in light, velvet plum in dark',
    recommendedAccent: 'purple',
    light: {
      background: '#F5F2FF',
      surface: '#FFFFFF',
      surfaceDark: '#1E1538',
      border: '#E4DCFB',
      backgroundElement: '#ECE7FE',
      backgroundSelected: '#DDD4FC',
      text: '#1B1333',
      textSecondary: '#5B4E80',
    },
    dark: {
      background: '#120E24',
      surface: '#1E1838',
      surfaceDark: '#0C0918',
      border: '#342A5C',
      backgroundElement: '#251E44',
      backgroundSelected: '#342A5C',
      text: '#F5F2FF',
      textSecondary: '#C8BFE8',
    },
  },
  sakura: {
    id: 'sakura',
    label: 'Rose Blossom',
    tagline: 'Airy blush petals in light, deep berry in dark',
    recommendedAccent: 'rose',
    light: {
      background: '#FFF4F6',
      surface: '#FFFFFF',
      surfaceDark: '#2A121E',
      border: '#FADCE3',
      backgroundElement: '#FDE8ED',
      backgroundSelected: '#FBD3DC',
      text: '#261019',
      textSecondary: '#734A5A',
    },
    dark: {
      background: '#1B0D15',
      surface: '#2A1622',
      surfaceDark: '#12080E',
      border: '#4A263A',
      backgroundElement: '#331B29',
      backgroundSelected: '#4A263A',
      text: '#FFF2F5',
      textSecondary: '#E3BDC9',
    },
  },
  sunset: {
    id: 'sunset',
    label: 'Warm Sunset',
    tagline: 'Creamy warm sand in light, espresso dark',
    recommendedAccent: 'orange',
    light: {
      background: '#FCF6EF',
      surface: '#FFFFFF',
      surfaceDark: '#261A12',
      border: '#F3E1CE',
      backgroundElement: '#F7EBDD',
      backgroundSelected: '#EFDAC2',
      text: '#23170F',
      textSecondary: '#6F5442',
    },
    dark: {
      background: '#18120D',
      surface: '#261E17',
      surfaceDark: '#100C09',
      border: '#433529',
      backgroundElement: '#30251C',
      backgroundSelected: '#433529',
      text: '#FDF6EE',
      textSecondary: '#DAC7B6',
    },
  },
  mint: {
    id: 'mint',
    label: 'Sage & Mint',
    tagline: 'Fresh botanical mint in light, deep pine in dark',
    recommendedAccent: 'teal',
    light: {
      background: '#EFFBF7',
      surface: '#FFFFFF',
      surfaceDark: '#0D2621',
      border: '#CFEFE4',
      backgroundElement: '#E1F6EF',
      backgroundSelected: '#C7EDE0',
      text: '#0C2420',
      textSecondary: '#3E6960',
    },
    dark: {
      background: '#081916',
      surface: '#112A25',
      surfaceDark: '#05110E',
      border: '#1E463E',
      backgroundElement: '#16352F',
      backgroundSelected: '#1E463E',
      text: '#ECFDF8',
      textSecondary: '#B3DBD2',
    },
  },
  carbon: {
    id: 'carbon',
    label: 'Pure Carbon',
    tagline: 'Minimal snow in light, true OLED black in dark',
    recommendedAccent: 'indigo',
    light: {
      background: '#F4F4F5',
      surface: '#FFFFFF',
      surfaceDark: '#09090B',
      border: '#E4E4E7',
      backgroundElement: '#ECECEF',
      backgroundSelected: '#D4D4D8',
      text: '#09090B',
      textSecondary: '#52525B',
    },
    dark: {
      background: '#060608',
      surface: '#141418',
      surfaceDark: '#000000',
      border: '#27272E',
      backgroundElement: '#1B1B21',
      backgroundSelected: '#27272E',
      text: '#FAFAFA',
      textSecondary: '#C4C4CC',
    },
  },
};

export const COLOR_COMBINATION_LIST: ColorCombinationPreset[] = Object.values(COLOR_COMBINATIONS);
export const ACCENT_PALETTE_LIST: AccentPalette[] = Object.values(ACCENT_PALETTES);

// Plus Jakarta Sans font family — loaded via @expo-google-fonts/plus-jakarta-sans in _layout.tsx
export const Fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semiBold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extraBold: 'PlusJakartaSans_800ExtraBold',
  // Fallback for system mono (code blocks only)
  mono: Platform.select({ ios: 'ui-monospace', default: 'monospace' }),
} as const;

export const Spacing = {
  8: 8,
  12: 12,
  16: 16,
  24: 24,
  32: 32,
  40: 40,
  48: 48,
  one: 4,
  two: 8,
  three: 12,
  four: 16,
  five: 20,
  six: 24,
  eight: 32,
} as const;

// Premium typography scale — modern fintech hierarchy (Apple / Revolut / Linear)
export const Typography = {
  // Display — hero numbers (budget remaining, large balance stats)
  display: { fontSize: 36, fontFamily: Fonts.extraBold, letterSpacing: -1.2, lineHeight: 42 },
  displaySm: { fontSize: 28, fontFamily: Fonts.bold, letterSpacing: -0.8, lineHeight: 34 },
  // Headings
  h1:      { fontSize: 24, fontFamily: Fonts.bold,      letterSpacing: -0.6, lineHeight: 30 },
  h2:      { fontSize: 20, fontFamily: Fonts.bold,      letterSpacing: -0.4, lineHeight: 26 },
  h3:      { fontSize: 17, fontFamily: Fonts.semiBold,  letterSpacing: -0.3, lineHeight: 22 },
  h4:      { fontSize: 15, fontFamily: Fonts.semiBold,  letterSpacing: -0.2, lineHeight: 20 },
  // Body
  body:    { fontSize: 15, fontFamily: Fonts.regular,   lineHeight: 22, letterSpacing: -0.1 },
  bodyMed: { fontSize: 15, fontFamily: Fonts.medium,    lineHeight: 22, letterSpacing: -0.1 },
  bodySm:  { fontSize: 13, fontFamily: Fonts.regular,   lineHeight: 18, letterSpacing: -0.05 },
  // Labels & captions
  label:   { fontSize: 13, fontFamily: Fonts.semiBold,  letterSpacing: 0, lineHeight: 18 },
  caption: { fontSize: 12, fontFamily: Fonts.medium,    lineHeight: 16, letterSpacing: 0.1 },
  // Overline — uppercase section headers
  overline: { fontSize: 11, fontFamily: Fonts.bold,     letterSpacing: 0.8, textTransform: 'uppercase' as const },
  // Financial numbers — clean tabular tracking
  numberLg: { fontSize: 24, fontFamily: Fonts.bold,     letterSpacing: -0.5 },
  number:   { fontSize: 16, fontFamily: Fonts.bold,     letterSpacing: -0.3 },
  numberSm: { fontSize: 13, fontFamily: Fonts.semiBold, letterSpacing: -0.2 },
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
export const BorderRadius = {
  sm: 8,
  md: 14,   // Default card radius
  lg: 20,
  pill: 999,
} as const;
