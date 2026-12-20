import React, { useState } from 'react';
import {
  Keyboard,
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { PhosphorIcon, PhosphorIconName } from '@/components/ui/PhosphorIcon';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { safeHaptic } from '@/utils/haptics';
import {
  ACCENT_PALETTES,
  ACCENT_PALETTE_LIST,
  COLOR_COMBINATIONS,
  COLOR_COMBINATION_LIST,
  Fonts,
  ThemeMode,
} from '@/constants/theme';
import { SupportedCurrency } from '@/store/preferencesStore';
import { AccentColor, ColorCombination } from '@/store/themeStore';
import { ALL_ACHIEVEMENTS, Achievement } from '@/store/gamificationStore';

export const CURRENCY_OPTIONS: { id: SupportedCurrency; label: string; symbol: string }[] = [
  { id: 'PHP', label: 'Philippine Peso', symbol: '₱' },
  { id: 'USD', label: 'US Dollar', symbol: '$' },
  { id: 'EUR', label: 'Euro', symbol: '€' },
  { id: 'GBP', label: 'British Pound', symbol: '£' },
];

export const LANGUAGE_OPTIONS = [
  { id: 'English (US)', label: 'English (United States)', sub: 'Default app language' },
  { id: 'Filipino (Tagalog)', label: 'Filipino (Tagalog)', sub: 'Pambansang wika' },
] as const;

export const ACCENT_COLOR_OPTIONS: { id: AccentColor; label: string; hex: string }[] =
  ACCENT_PALETTE_LIST.map((palette) => ({
    id: palette.id,
    label: palette.label,
    hex: palette.primary,
  }));

export function getAccentLabel(color: AccentColor): string {
  return ACCENT_PALETTES[color]?.label ?? 'Emerald';
}

export function getColorComboLabel(combo: ColorCombination): string {
  return COLOR_COMBINATIONS[combo]?.label ?? 'Classic Slate';
}

interface ModalThemeProps {
  isDark: boolean;
  primaryAccent: string;
  textColor: string;
  textSecondaryColor: string;
}

// ── Edit Profile Modal ───────────────────────────────────────────────
interface EditProfileModalProps extends ModalThemeProps {
  visible: boolean;
  onClose: () => void;
  nameInput: string;
  onChangeName: (v: string) => void;
  emailInput: string;
  onChangeEmail: (v: string) => void;
  phoneInput: string;
  onChangePhone: (v: string) => void;
  cityInput: string;
  onChangeCity: (v: string) => void;
  avatarUrl: string | null;
  avatarEmoji: string;
  avatarColor: string;
  fallbackName: string;
  isSaving: boolean;
  onOpenAvatarPicker: () => void;
  onSave: () => void;
}

export function EditProfileModal({
  visible,
  onClose,
  isDark,
  primaryAccent,
  textColor,
  textSecondaryColor,
  nameInput,
  onChangeName,
  emailInput,
  onChangeEmail,
  phoneInput,
  onChangePhone,
  cityInput,
  onChangeCity,
  avatarUrl,
  avatarEmoji,
  avatarColor,
  fallbackName,
  isSaving,
  onOpenAvatarPicker,
  onSave,
}: EditProfileModalProps) {
  const insets = useSafeAreaInsets();
  const androidKeyboardHeight = useKeyboardHeight(visible && Platform.OS === 'android');

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.modalBackdrop,
          Platform.OS === 'android' && androidKeyboardHeight > 0
            ? { paddingBottom: androidKeyboardHeight }
            : null,
        ]}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={Keyboard.dismiss}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: isDark ? '#131D31' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0',
              paddingBottom: Math.max(insets.bottom, 24) + 16,
            },
          ]}
        >
          <View style={styles.sheetHandle} />

          <View style={styles.modalHeaderRow}>
            <Text style={[styles.modalTitle, { color: textColor }]}>Edit Profile</Text>
            <TouchableOpacity onPress={onClose} style={styles.modalCloseBtn}>
              <PhosphorIcon name="X" size={20} color={textSecondaryColor} weight="bold" />
            </TouchableOpacity>
          </View>

          <View style={styles.editAvatarWrapper}>
            <TouchableOpacity
              onPress={onOpenAvatarPicker}
              activeOpacity={0.85}
              style={styles.editAvatarTouch}
            >
              <View
                style={[
                  styles.avatarContainerLarge,
                  {
                    backgroundColor: avatarUrl ? '#0F172A' : avatarColor || primaryAccent,
                    borderColor: isDark ? '#1E293B' : '#FFFFFF',
                  },
                ]}
              >
                {avatarUrl ? (
                  <Image
                    source={{ uri: avatarUrl }}
                    style={styles.avatarImageLarge}
                    contentFit="cover"
                    transition={200}
                  />
                ) : avatarEmoji ? (
                  <Text style={styles.avatarEmojiLarge}>{avatarEmoji}</Text>
                ) : (
                  <Text style={styles.avatarInitialsLarge}>
                    {(nameInput || fallbackName || 'U').slice(0, 2).toUpperCase()}
                  </Text>
                )}
              </View>
              <View style={[styles.avatarCameraBadge, { backgroundColor: primaryAccent }]}>
                <PhosphorIcon name="Camera" size={14} color="#FFFFFF" weight="bold" />
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={onOpenAvatarPicker}
              style={styles.changePhotoButton}
              activeOpacity={0.7}
            >
              <Text style={[styles.changePhotoText, { color: primaryAccent }]}>
                Change Avatar / Photo
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.scrollBody}
          >
            <View style={styles.formGroup}>
              <Text style={[styles.formLabel, { color: textSecondaryColor }]}>Complete Name</Text>
              <View
                style={[
                  styles.inputContainer,
                  {
                    backgroundColor: isDark ? '#0A0F1D' : '#F8FAFC',
                    borderColor: isDark ? '#1E293B' : '#E2E8F0',
                  },
                ]}
              >
                <PhosphorIcon name="User" size={18} color={primaryAccent} weight="bold" />
                <TextInput
                  value={nameInput}
                  onChangeText={onChangeName}
                  placeholder="Enter your full name"
                  placeholderTextColor={textSecondaryColor}
                  style={[styles.formInput, { color: textColor }]}
                />
              </View>
            </View>

            <View style={styles.formGroup}>
              <Text style={[styles.formLabel, { color: textSecondaryColor }]}>Email Address</Text>
              <View
                style={[
                  styles.inputContainer,
                  {
                    backgroundColor: isDark ? '#0A0F1D' : '#F8FAFC',
                    borderColor: isDark ? '#1E293B' : '#E2E8F0',
                  },
                ]}
              >
                <PhosphorIcon name="EnvelopeSimple" size={18} color={primaryAccent} weight="bold" />
                <TextInput
                  value={emailInput}
                  onChangeText={onChangeEmail}
                  placeholder="learner@cbudget.app"
                  placeholderTextColor={textSecondaryColor}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  style={[styles.formInput, { color: textColor }]}
                />
              </View>
            </View>

            <View style={styles.formGroup}>
              <Text style={[styles.formLabel, { color: textSecondaryColor }]}>Phone Number</Text>
              <View
                style={[
                  styles.inputContainer,
                  {
                    backgroundColor: isDark ? '#0A0F1D' : '#F8FAFC',
                    borderColor: isDark ? '#1E293B' : '#E2E8F0',
                  },
                ]}
              >
                <PhosphorIcon name="Phone" size={18} color={primaryAccent} weight="bold" />
                <TextInput
                  value={phoneInput}
                  onChangeText={onChangePhone}
                  placeholder="+63 912 345 6789"
                  placeholderTextColor={textSecondaryColor}
                  keyboardType="phone-pad"
                  style={[styles.formInput, { color: textColor }]}
                />
              </View>
            </View>

            <View style={styles.formGroup}>
              <Text style={[styles.formLabel, { color: textSecondaryColor }]}>City / Region</Text>
              <View
                style={[
                  styles.inputContainer,
                  {
                    backgroundColor: isDark ? '#0A0F1D' : '#F8FAFC',
                    borderColor: isDark ? '#1E293B' : '#E2E8F0',
                  },
                ]}
              >
                <PhosphorIcon name="MapPin" size={18} color={primaryAccent} weight="bold" />
                <TextInput
                  value={cityInput}
                  onChangeText={onChangeCity}
                  placeholder="e.g. Manila"
                  placeholderTextColor={textSecondaryColor}
                  style={[styles.formInput, { color: textColor }]}
                />
              </View>
            </View>

            <TouchableOpacity
              onPress={onSave}
              disabled={isSaving}
              style={[
                styles.primaryActionBtn,
                { backgroundColor: primaryAccent, opacity: isSaving ? 0.7 : 1 },
              ]}
              activeOpacity={0.85}
            >
              <Text style={styles.primaryActionBtnText}>
                {isSaving ? 'Saving...' : 'Update Profile'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Achievements Modal ───────────────────────────────────────────────
interface AchievementsModalProps extends ModalThemeProps {
  visible: boolean;
  onClose: () => void;
  unlockedAchievements: Achievement[];
}

export function AchievementsModal({
  visible,
  onClose,
  unlockedAchievements,
  isDark,
  primaryAccent,
  textColor,
  textSecondaryColor,
}: AchievementsModalProps) {
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [search, setSearch] = useState('');
  const unlockedCount = unlockedAchievements.length;

  const filtered = ALL_ACHIEVEMENTS.filter((ach) => {
    const isUnlocked = unlockedAchievements.some((ua) => ua.id === ach.id);
    if (filter === 'unlocked' && !isUnlocked) return false;
    if (filter === 'locked' && isUnlocked) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!ach.title.toLowerCase().includes(q) && !ach.description.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });
  const androidKeyboardHeight = useKeyboardHeight(visible && Platform.OS === 'android');

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.modalBackdrop,
          Platform.OS === 'android' && androidKeyboardHeight > 0
            ? { paddingBottom: androidKeyboardHeight }
            : null,
        ]}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={Keyboard.dismiss}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: isDark ? '#131D31' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0',
              paddingBottom: Math.max(insets.bottom, 24) + 16,
            },
          ]}
        >
          <View style={styles.sheetHandle} />

          <View style={styles.modalHeaderRow}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={[styles.modalTitle, { color: textColor }]}>Badges & Milestones</Text>
              <Text style={[styles.modalSubtitle, { color: textSecondaryColor, marginBottom: 0 }]}>
                {unlockedCount} of {ALL_ACHIEVEMENTS.length} unlocked in your journey
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.modalCloseBtn}>
              <PhosphorIcon name="X" size={20} color={textSecondaryColor} weight="bold" />
            </TouchableOpacity>
          </View>

          <View style={styles.filterSection}>
            <View
              style={[
                styles.searchBox,
                {
                  backgroundColor: isDark ? '#0A0F1D' : '#F8FAFC',
                  borderColor: isDark ? '#1E293B' : '#E2E8F0',
                },
              ]}
            >
              <PhosphorIcon name="MagnifyingGlass" size={16} color={textSecondaryColor} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search badges by title or description..."
                placeholderTextColor={textSecondaryColor}
                style={[styles.searchInput, { color: textColor }]}
              />
              {search.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearch('')}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <PhosphorIcon name="XCircle" size={16} color={textSecondaryColor} weight="fill" />
                </TouchableOpacity>
              )}
            </View>

            <View
              style={[
                styles.filterTabsRow,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)',
                },
              ]}
            >
              {[
                { id: 'all' as const, label: `All (${ALL_ACHIEVEMENTS.length})` },
                { id: 'unlocked' as const, label: `Unlocked (${unlockedCount})` },
                { id: 'locked' as const, label: `Locked (${ALL_ACHIEVEMENTS.length - unlockedCount})` },
              ].map((tab) => {
                const isActive = filter === tab.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    onPress={() => {
                      safeHaptic('light');
                      setFilter(tab.id);
                    }}
                    style={[
                      styles.filterTabBtn,
                      { backgroundColor: isActive ? primaryAccent : 'transparent' },
                    ]}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.filterTabText,
                        { color: isActive ? '#FFFFFF' : textSecondaryColor },
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.scrollBody}
          >
            <View style={styles.achievementsGrid}>
              {filtered.map((ach) => {
                const isUnlocked = unlockedAchievements.some((ua) => ua.id === ach.id);
                return (
                  <View
                    key={ach.id}
                    style={[
                      styles.achievementCard,
                      {
                        backgroundColor: isUnlocked
                          ? `${primaryAccent}14`
                          : isDark
                          ? 'rgba(255, 255, 255, 0.03)'
                          : '#F8FAFC',
                        borderColor: isUnlocked
                          ? primaryAccent
                          : isDark
                          ? '#1E293B'
                          : '#E2E8F0',
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.achievementIconCircle,
                        {
                          backgroundColor: isUnlocked
                            ? primaryAccent
                            : isDark
                            ? '#1E293B'
                            : '#E2E8F0',
                        },
                      ]}
                    >
                      <PhosphorIcon
                        name={ach.icon as PhosphorIconName}
                        size={20}
                        color={isUnlocked ? '#FFFFFF' : textSecondaryColor}
                        weight={isUnlocked ? 'bold' : 'regular'}
                      />
                    </View>
                    <View style={styles.achievementCopy}>
                      <Text style={[styles.achievementTitle, { color: textColor }]}>
                        {ach.title}
                      </Text>
                      <Text
                        style={[styles.achievementDesc, { color: textSecondaryColor }]}
                        numberOfLines={2}
                      >
                        {ach.description}
                      </Text>
                    </View>
                    {isUnlocked && (
                      <PhosphorIcon name="CheckCircle" size={18} color={primaryAccent} weight="fill" />
                    )}
                  </View>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ── Currency Picker Modal ────────────────────────────────────────────
interface CurrencyModalProps extends ModalThemeProps {
  visible: boolean;
  onClose: () => void;
  selectedCurrency: SupportedCurrency;
  onSelectCurrency: (currency: SupportedCurrency) => void;
}

export function CurrencyModal({
  visible,
  onClose,
  selectedCurrency,
  onSelectCurrency,
  isDark,
  primaryAccent,
  textColor,
  textSecondaryColor,
}: CurrencyModalProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View
          style={[
            styles.optionSheetCard,
            {
              backgroundColor: isDark ? '#131D31' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0',
              paddingBottom: Math.max(insets.bottom, 24) + 16,
            },
          ]}
        >
          <View style={styles.modalHeaderRow}>
            <Text style={[styles.modalTitle, { color: textColor }]}>Select Display Currency</Text>
            <TouchableOpacity onPress={onClose} style={styles.modalCloseBtn}>
              <PhosphorIcon name="X" size={20} color={textSecondaryColor} weight="bold" />
            </TouchableOpacity>
          </View>

          <Text style={[styles.modalSubtitle, { color: textSecondaryColor }]}>
            Choose your preferred currency symbol. Default is Philippine Peso (₱ PHP).
          </Text>

          <View style={styles.optionsList}>
            {CURRENCY_OPTIONS.map((item) => {
              const isSelected = selectedCurrency === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => {
                    safeHaptic('light');
                    onSelectCurrency(item.id);
                    onClose();
                  }}
                  style={[
                    styles.optionRow,
                    {
                      backgroundColor: isSelected
                        ? `${primaryAccent}14`
                        : isDark
                        ? 'rgba(255, 255, 255, 0.03)'
                        : '#F8FAFC',
                      borderColor: isSelected ? primaryAccent : isDark ? '#1E293B' : '#E2E8F0',
                    },
                  ]}
                  activeOpacity={0.7}
                >
                  <View style={styles.optionLeftGroup}>
                    <View
                      style={[
                        styles.optionIconBadge,
                        {
                          backgroundColor: isSelected
                            ? primaryAccent
                            : isDark
                            ? '#1E293B'
                            : '#E2E8F0',
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.optionSymbolText,
                          { color: isSelected ? '#FFFFFF' : textColor },
                        ]}
                      >
                        {item.symbol}
                      </Text>
                    </View>
                    <View>
                      <Text style={[styles.optionLabel, { color: textColor }]}>{item.label}</Text>
                      <Text style={[styles.optionSubLabel, { color: textSecondaryColor }]}>
                        {item.id} {item.id === 'PHP' ? '• Official Default' : ''}
                      </Text>
                    </View>
                  </View>
                  {isSelected && (
                    <PhosphorIcon name="CheckCircle" size={20} color={primaryAccent} weight="fill" />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ── Language Picker Modal ────────────────────────────────────────────
interface LanguageModalProps extends ModalThemeProps {
  visible: boolean;
  onClose: () => void;
  selectedLanguage: string;
  onSelectLanguage: (language: string) => void;
}

export function LanguageModal({
  visible,
  onClose,
  selectedLanguage,
  onSelectLanguage,
  isDark,
  primaryAccent,
  textColor,
  textSecondaryColor,
}: LanguageModalProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View
          style={[
            styles.optionSheetCard,
            {
              backgroundColor: isDark ? '#131D31' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0',
              paddingBottom: Math.max(insets.bottom, 24) + 16,
            },
          ]}
        >
          <View style={styles.modalHeaderRow}>
            <Text style={[styles.modalTitle, { color: textColor }]}>Select App Language</Text>
            <TouchableOpacity onPress={onClose} style={styles.modalCloseBtn}>
              <PhosphorIcon name="X" size={20} color={textSecondaryColor} weight="bold" />
            </TouchableOpacity>
          </View>

          <Text style={[styles.modalSubtitle, { color: textSecondaryColor }]}>
            Choose your preferred interface language for CBudget.
          </Text>

          <View style={styles.optionsList}>
            {LANGUAGE_OPTIONS.map((item) => {
              const isSelected = (selectedLanguage || 'English (US)') === item.id;
              return (
                <TouchableOpacity
                  key={item.id}
                  onPress={() => {
                    safeHaptic('light');
                    onSelectLanguage(item.id);
                    onClose();
                  }}
                  style={[
                    styles.optionRow,
                    {
                      backgroundColor: isSelected
                        ? `${primaryAccent}14`
                        : isDark
                        ? 'rgba(255, 255, 255, 0.03)'
                        : '#F8FAFC',
                      borderColor: isSelected ? primaryAccent : isDark ? '#1E293B' : '#E2E8F0',
                    },
                  ]}
                  activeOpacity={0.7}
                >
                  <View style={styles.optionLeftGroup}>
                    <View
                      style={[
                        styles.optionIconBadge,
                        {
                          backgroundColor: isSelected
                            ? primaryAccent
                            : isDark
                            ? '#1E293B'
                            : '#E2E8F0',
                        },
                      ]}
                    >
                      <PhosphorIcon
                        name="Globe"
                        size={18}
                        color={isSelected ? '#FFFFFF' : textColor}
                        weight="bold"
                      />
                    </View>
                    <View>
                      <Text style={[styles.optionLabel, { color: textColor }]}>{item.label}</Text>
                      <Text style={[styles.optionSubLabel, { color: textSecondaryColor }]}>
                        {item.sub}
                      </Text>
                    </View>
                  </View>
                  {isSelected && (
                    <PhosphorIcon name="CheckCircle" size={20} color={primaryAccent} weight="fill" />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ── Theme & Color Combination Studio Modal ───────────────────────────
interface AccentColorModalProps extends ModalThemeProps {
  visible: boolean;
  onClose: () => void;
  selectedColor: AccentColor;
  onSelectColor: (color: AccentColor) => void;
  selectedCombo: ColorCombination;
  onApplyCombination: (combo: ColorCombination) => void;
  currentMode: ThemeMode;
  onSelectMode: (mode: ThemeMode) => void;
  surfaceBg: string;
  canvasBg: string;
  borderColor: string;
}

export function AccentColorModal({
  visible,
  onClose,
  selectedColor,
  onSelectColor,
  selectedCombo,
  onApplyCombination,
  currentMode,
  onSelectMode,
  isDark,
  primaryAccent,
  textColor,
  textSecondaryColor,
  surfaceBg,
  canvasBg,
  borderColor,
}: AccentColorModalProps) {
  const insets = useSafeAreaInsets();
  const activeAccent = ACCENT_PALETTES[selectedColor] || ACCENT_PALETTES.green;
  const activeCombo = COLOR_COMBINATIONS[selectedCombo] || COLOR_COMBINATIONS.classic;

  return (
    <Modal visible={visible} animationType="slide" transparent={true} onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View
          style={[
            styles.optionSheetCard,
            styles.themeStudioSheet,
            {
              backgroundColor: surfaceBg,
              borderColor,
              paddingBottom: Math.max(insets.bottom, 16) + 12,
            },
          ]}
        >
          <View style={styles.sheetHandle} />

          <View style={styles.modalHeaderRow}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={[styles.modalTitle, { color: textColor }]}>Theme & Color Studio</Text>
              <Text style={[styles.modalSubtitle, { color: textSecondaryColor, marginBottom: 0 }]}>
                Pick a Light or Dark color combination and customize your accent.
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.modalCloseBtn}>
              <PhosphorIcon name="X" size={20} color={textSecondaryColor} weight="bold" />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.themeStudioScroll}
            contentContainerStyle={styles.themeStudioContent}
            showsVerticalScrollIndicator={true}
            nestedScrollEnabled={true}
          >
            {/* Live Preview Card */}
            <View
              style={[
                styles.livePreviewOuter,
                { backgroundColor: canvasBg, borderColor },
              ]}
            >
              <View style={[styles.livePreviewHero, { backgroundColor: activeAccent.heroGradient[1] }]}>
                <View style={styles.livePreviewHeroTop}>
                  <Text style={[styles.livePreviewEyebrow, { color: activeAccent.heroTextLight }]}>
                    LIVE PREVIEW • {isDark ? 'DARK' : 'LIGHT'}
                  </Text>
                  <View style={[styles.livePreviewBadge, { backgroundColor: 'rgba(255,255,255,0.18)' }]}>
                    <Text style={styles.livePreviewBadgeText}>
                      {activeCombo.label}
                    </Text>
                  </View>
                </View>
                <Text style={styles.livePreviewBalance}>₱ 1,500.00</Text>
                <View style={styles.livePreviewBarTrack}>
                  <View
                    style={[
                      styles.livePreviewBarFill,
                      { backgroundColor: activeAccent.primaryLight, width: '62%' },
                    ]}
                  />
                </View>
              </View>

              <View style={[styles.livePreviewMiniRow, { backgroundColor: surfaceBg, borderColor }]}>
                <View style={styles.livePreviewMiniLeft}>
                  <View
                    style={[
                      styles.livePreviewIconDot,
                      { backgroundColor: `${primaryAccent}22`, borderColor: primaryAccent },
                    ]}
                  >
                    <PhosphorIcon name="Sparkle" size={14} color={primaryAccent} weight="fill" />
                  </View>
                  <View>
                    <Text style={[styles.livePreviewMiniTitle, { color: textColor }]}>
                      {activeAccent.label} Accent
                    </Text>
                    <Text style={[styles.livePreviewMiniSub, { color: textSecondaryColor }]}>
                      Buttons, cards & highlights match
                    </Text>
                  </View>
                </View>
                <View style={[styles.livePreviewCtaPill, { backgroundColor: primaryAccent }]}>
                  <Text style={styles.livePreviewCtaText}>Active</Text>
                </View>
              </View>
            </View>

            {/* Quick Light / Dark Mode Switch */}
            <View style={styles.studioSection}>
              <Text style={[styles.studioSectionTitle, { color: textSecondaryColor }]}>
                APPEARANCE MODE
              </Text>
              <View
                style={[
                  styles.modePillTrack,
                  { backgroundColor: canvasBg, borderColor },
                ]}
              >
                {(
                  [
                    { id: 'light' as ThemeMode, label: 'Light Mode', icon: 'Sun' as PhosphorIconName },
                    { id: 'dark' as ThemeMode, label: 'Dark Mode', icon: 'Moon' as PhosphorIconName },
                  ] as const
                ).map((opt) => {
                  const active = opt.id === 'dark' ? currentMode === 'dark' : currentMode !== 'dark';
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      onPress={() => {
                        safeHaptic('light');
                        onSelectMode(opt.id);
                      }}
                      activeOpacity={0.8}
                      style={[
                        styles.modePillBtn,
                        active && { backgroundColor: primaryAccent },
                      ]}
                    >
                      <PhosphorIcon
                        name={opt.icon}
                        size={15}
                        color={active ? '#FFFFFF' : textSecondaryColor}
                        weight={active ? 'fill' : 'bold'}
                      />
                      <Text
                        style={[
                          styles.modePillText,
                          { color: active ? '#FFFFFF' : textColor },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Color Combinations Section */}
            <View style={styles.studioSection}>
              <Text style={[styles.studioSectionTitle, { color: textSecondaryColor }]}>
                COLOR COMBINATIONS ({isDark ? 'DARK' : 'LIGHT'} PALETTES)
              </Text>
              <View style={styles.comboList}>
                {COLOR_COMBINATION_LIST.map((preset) => {
                  const isSelected = selectedCombo === preset.id;
                  const modeSurface = isDark ? preset.dark : preset.light;
                  const presetAccent = ACCENT_PALETTES[preset.recommendedAccent];

                  return (
                    <TouchableOpacity
                      key={preset.id}
                      onPress={() => {
                        safeHaptic('light');
                        onApplyCombination(preset.id);
                      }}
                      activeOpacity={0.78}
                      style={[
                        styles.comboCard,
                        {
                          backgroundColor: isSelected ? `${primaryAccent}14` : canvasBg,
                          borderColor: isSelected ? primaryAccent : borderColor,
                        },
                      ]}
                    >
                      {/* 3-Tone Palette Swatch Preview */}
                      <View style={styles.comboSwatchCluster}>
                        <View
                          style={[
                            styles.comboSwatchBase,
                            { backgroundColor: modeSurface.background, borderColor: modeSurface.border },
                          ]}
                        >
                          <View
                            style={[
                              styles.comboSwatchSurface,
                              { backgroundColor: modeSurface.surface, borderColor: modeSurface.border },
                            ]}
                          />
                          <View
                            style={[
                              styles.comboSwatchAccentDot,
                              { backgroundColor: presetAccent.primary },
                            ]}
                          />
                        </View>
                      </View>

                      <View style={styles.comboCopy}>
                        <Text style={[styles.comboTitle, { color: textColor }]} numberOfLines={1}>
                          {preset.label}
                        </Text>
                        <Text
                          style={[styles.comboTagline, { color: textSecondaryColor }]}
                          numberOfLines={1}
                        >
                          {preset.tagline}
                        </Text>
                      </View>

                      {isSelected ? (
                        <PhosphorIcon name="CheckCircle" size={20} color={primaryAccent} weight="fill" />
                      ) : (
                        <View style={[styles.comboAccentDot, { backgroundColor: presetAccent.primary }]} />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Custom Accent Override Grid */}
            <View style={styles.studioSection}>
              <Text style={[styles.studioSectionTitle, { color: textSecondaryColor }]}>
                MIX & MATCH ACCENT COLOR
              </Text>
              <View style={styles.accentGrid}>
                {ACCENT_COLOR_OPTIONS.map((item) => {
                  const isSelected = selectedColor === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      onPress={() => {
                        safeHaptic('light');
                        onSelectColor(item.id);
                      }}
                      style={[
                        styles.accentChip,
                        {
                          backgroundColor: isSelected ? `${item.hex}18` : canvasBg,
                          borderColor: isSelected ? item.hex : borderColor,
                        },
                      ]}
                      activeOpacity={0.75}
                    >
                      <View style={[styles.accentSwatch, { backgroundColor: item.hex }]}>
                        {isSelected && <PhosphorIcon name="Check" size={14} color="#FFFFFF" weight="bold" />}
                      </View>
                      <Text style={[styles.accentLabel, { color: textColor }]} numberOfLines={1}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          <TouchableOpacity
            onPress={() => {
              safeHaptic('light');
              onClose();
            }}
            activeOpacity={0.85}
            style={[styles.studioDoneBtn, { backgroundColor: primaryAccent }]}
          >
            <Text style={styles.studioDoneBtnText}>Apply Theme</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 12,
    maxHeight: '90%',
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#94A3B8',
    alignSelf: 'center',
    marginBottom: 12,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 18,
    fontFamily: Fonts.bold,
  },
  modalSubtitle: {
    fontSize: 13,
    fontFamily: Fonts.medium,
    marginBottom: 16,
    lineHeight: 18,
  },
  modalCloseBtn: {
    padding: 6,
  },
  editAvatarWrapper: {
    alignItems: 'center',
    marginVertical: 10,
  },
  editAvatarTouch: {
    position: 'relative',
  },
  avatarContainerLarge: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    overflow: 'hidden',
  },
  avatarImageLarge: {
    width: '100%',
    height: '100%',
  },
  avatarInitialsLarge: {
    color: '#FFFFFF',
    fontSize: 30,
    fontFamily: Fonts.bold,
  },
  avatarEmojiLarge: {
    fontSize: 38,
  },
  avatarCameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    elevation: 4,
  },
  changePhotoButton: {
    marginTop: 8,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  changePhotoText: {
    fontSize: 13,
    fontFamily: Fonts.semiBold,
  },
  scrollBody: {
    marginTop: 6,
  },
  formGroup: {
    marginBottom: 14,
    gap: 6,
  },
  formLabel: {
    fontSize: 12.5,
    fontFamily: Fonts.semiBold,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 50,
  },
  formInput: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: Fonts.medium,
  },
  primaryActionBtn: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 20,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: Fonts.bold,
  },
  filterSection: {
    gap: 10,
    marginBottom: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontFamily: Fonts.regular,
    padding: 0,
  },
  filterTabsRow: {
    flexDirection: 'row',
    borderRadius: 10,
    padding: 3,
    gap: 4,
  },
  filterTabBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterTabText: {
    fontSize: 11.5,
    fontFamily: Fonts.bold,
  },
  achievementsGrid: {
    gap: 10,
    paddingBottom: 24,
  },
  achievementCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    gap: 12,
  },
  achievementIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  achievementCopy: {
    flex: 1,
  },
  achievementTitle: {
    fontSize: 14,
    fontFamily: Fonts.bold,
  },
  achievementDesc: {
    fontSize: 12,
    fontFamily: Fonts.medium,
    marginTop: 2,
  },
  optionSheetCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 36,
  },
  optionsList: {
    gap: 10,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  optionLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  optionIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionSymbolText: {
    fontSize: 16,
    fontFamily: Fonts.bold,
  },
  optionLabel: {
    fontSize: 14,
    fontFamily: Fonts.bold,
  },
  optionSubLabel: {
    fontSize: 12,
    fontFamily: Fonts.medium,
    marginTop: 2,
  },
  accentGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  accentChip: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  accentSwatch: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentLabel: {
    fontSize: 13,
    fontFamily: Fonts.bold,
    flex: 1,
  },
  themeStudioSheet: {
    maxHeight: '90%',
    flexShrink: 1,
    paddingTop: 12,
  },
  themeStudioScroll: {
    flexShrink: 1,
  },
  themeStudioContent: {
    gap: 16,
    paddingBottom: 12,
  },
  livePreviewOuter: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  livePreviewHero: {
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  livePreviewHeroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  livePreviewEyebrow: {
    fontSize: 9.5,
    fontFamily: Fonts.bold,
    letterSpacing: 0.7,
  },
  livePreviewBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 999,
  },
  livePreviewBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontFamily: Fonts.bold,
  },
  livePreviewBalance: {
    color: '#FFFFFF',
    fontSize: 20,
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.4,
  },
  livePreviewBarTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
    overflow: 'hidden',
  },
  livePreviewBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  livePreviewMiniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  livePreviewMiniLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flex: 1,
  },
  livePreviewIconDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  livePreviewMiniTitle: {
    fontSize: 12.5,
    fontFamily: Fonts.bold,
  },
  livePreviewMiniSub: {
    fontSize: 10.5,
    fontFamily: Fonts.medium,
  },
  livePreviewCtaPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  livePreviewCtaText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontFamily: Fonts.bold,
  },
  studioSection: {
    gap: 8,
  },
  studioSectionTitle: {
    fontSize: 11,
    fontFamily: Fonts.bold,
    letterSpacing: 0.6,
  },
  modePillTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 6,
  },
  modePillBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 9,
  },
  modePillText: {
    fontSize: 12.5,
    fontFamily: Fonts.bold,
  },
  comboList: {
    gap: 8,
  },
  comboCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  comboSwatchCluster: {
    flexShrink: 0,
  },
  comboSwatchBase: {
    width: 44,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    padding: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  comboSwatchSurface: {
    width: 18,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
  },
  comboSwatchAccentDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  comboCopy: {
    flex: 1,
    minWidth: 0,
  },
  comboTitle: {
    fontSize: 13.5,
    fontFamily: Fonts.bold,
  },
  comboTagline: {
    fontSize: 11,
    fontFamily: Fonts.medium,
    marginTop: 1,
  },
  comboAccentDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  studioDoneBtn: {
    marginTop: 12,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studioDoneBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontFamily: Fonts.bold,
  },
});
