import React, { useState } from 'react';
import {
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
import { safeHaptic } from '@/utils/haptics';
import { Fonts } from '@/constants/theme';
import { SupportedCurrency } from '@/store/preferencesStore';
import { AccentColor } from '@/store/themeStore';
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

export const ACCENT_COLOR_OPTIONS: { id: AccentColor; label: string; hex: string }[] = [
  { id: 'green', label: 'Emerald', hex: '#10B981' },
  { id: 'teal', label: 'Teal', hex: '#14B8A6' },
  { id: 'sky', label: 'Sky Blue', hex: '#0EA5E9' },
  { id: 'purple', label: 'Purple', hex: '#8B5CF6' },
  { id: 'rose', label: 'Rose', hex: '#F43F5E' },
  { id: 'orange', label: 'Orange', hex: '#F97316' },
];

export function getAccentLabel(color: AccentColor): string {
  return ACCENT_COLOR_OPTIONS.find((opt) => opt.id === color)?.label ?? 'Emerald';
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

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.modalBackdrop}
      >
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

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.modalBackdrop}
      >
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
                          ? isDark
                            ? 'rgba(16, 185, 129, 0.08)'
                            : '#F0FDF4'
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

// ── Accent Color Picker Modal ────────────────────────────────────────
interface AccentColorModalProps extends ModalThemeProps {
  visible: boolean;
  onClose: () => void;
  selectedColor: AccentColor;
  onSelectColor: (color: AccentColor) => void;
}

export function AccentColorModal({
  visible,
  onClose,
  selectedColor,
  onSelectColor,
  isDark,
  textColor,
  textSecondaryColor,
}: AccentColorModalProps) {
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
            <Text style={[styles.modalTitle, { color: textColor }]}>Select Accent Color</Text>
            <TouchableOpacity onPress={onClose} style={styles.modalCloseBtn}>
              <PhosphorIcon name="X" size={20} color={textSecondaryColor} weight="bold" />
            </TouchableOpacity>
          </View>

          <Text style={[styles.modalSubtitle, { color: textSecondaryColor }]}>
            Personalize buttons, highlights, and active indicators across the app.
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
                    onClose();
                  }}
                  style={[
                    styles.accentChip,
                    {
                      backgroundColor: isSelected
                        ? `${item.hex}18`
                        : isDark
                        ? 'rgba(255, 255, 255, 0.03)'
                        : '#F8FAFC',
                      borderColor: isSelected ? item.hex : isDark ? '#1E293B' : '#E2E8F0',
                    },
                  ]}
                  activeOpacity={0.75}
                >
                  <View style={[styles.accentSwatch, { backgroundColor: item.hex }]}>
                    {isSelected && <PhosphorIcon name="Check" size={14} color="#FFFFFF" weight="bold" />}
                  </View>
                  <Text style={[styles.accentLabel, { color: textColor }]}>{item.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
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
    fontSize: 13.5,
    fontFamily: Fonts.bold,
  },
});
