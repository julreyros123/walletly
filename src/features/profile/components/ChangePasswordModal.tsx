import React, { useState, useEffect } from 'react';
import {
  Keyboard,
  Modal,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PhosphorIcon } from '@/components/ui/PhosphorIcon';
import { useKeyboardHeight } from '@/hooks/use-keyboard-height';
import { safeHaptic } from '@/utils/haptics';
import { Fonts } from '@/constants/theme';
import { useAuthStore } from '@/store/authStore';

const MIN_PASSWORD_LENGTH = 8;

interface ChangePasswordModalProps {
  visible: boolean;
  onClose: () => void;
  isDark: boolean;
  primaryAccent: string;
  textColor: string;
  textSecondaryColor: string;
}

export function ChangePasswordModal({
  visible,
  onClose,
  isDark,
  primaryAccent,
  textColor,
  textSecondaryColor,
}: ChangePasswordModalProps) {
  const insets = useSafeAreaInsets();
  const updatePassword = useAuthStore((state) => state.updatePassword);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const androidKeyboardHeight = useKeyboardHeight(visible && Platform.OS === 'android');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (visible) {
      setNewPassword('');
      setConfirmPassword('');
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setErrorMessage(null);
      setIsSubmitting(false);
    }
  }, [visible]);

  const handleSubmit = async () => {
    setErrorMessage(null);

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setErrorMessage(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please re-enter both fields.');
      return;
    }

    safeHaptic('medium');
    setIsSubmitting(true);
    try {
      await updatePassword(newPassword);
      onClose();
      Alert.alert('Password Updated', 'Your account password has been updated successfully.');
    } catch (err) {
      console.warn('[ChangePasswordModal] Password update failed:', err);
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Could not update your password. Please make sure you are online and try again.';
      setErrorMessage(message);
    } finally {
      setIsSubmitting(false);
    }
  };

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
          styles.backdrop,
          Platform.OS === 'android' && androidKeyboardHeight > 0
            ? { paddingBottom: androidKeyboardHeight }
            : null,
        ]}
      >
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={() => {
            Keyboard.dismiss();
            onClose();
          }}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: isDark ? '#131D31' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0',
              paddingBottom: Math.max(insets.bottom, 24) + 16,
              maxHeight: '90%',
            },
          ]}
        >
          <View style={styles.sheetHandle} />

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >

          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: textColor }]}>Change Password</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <PhosphorIcon name="X" size={20} color={textSecondaryColor} weight="bold" />
            </TouchableOpacity>
          </View>

          <Text style={[styles.subtitle, { color: textSecondaryColor }]}>
            Choose a strong password with at least {MIN_PASSWORD_LENGTH} characters to keep your account secure.
          </Text>

          {errorMessage && (
            <View
              style={[
                styles.errorBanner,
                {
                  backgroundColor: isDark ? 'rgba(239, 68, 68, 0.15)' : '#FEF2F2',
                  borderColor: isDark ? 'rgba(239, 68, 68, 0.35)' : '#FECACA',
                },
              ]}
            >
              <PhosphorIcon name="Warning" size={16} color="#EF4444" weight="bold" />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: textSecondaryColor }]}>New Password</Text>
            <View
              style={[
                styles.inputContainer,
                {
                  backgroundColor: isDark ? '#0A0F1D' : '#F8FAFC',
                  borderColor: isDark ? '#1E293B' : '#E2E8F0',
                },
              ]}
            >
              <PhosphorIcon name="Lock" size={18} color={primaryAccent} weight="bold" />
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="Enter new password"
                placeholderTextColor={textSecondaryColor}
                secureTextEntry={!showNewPassword}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.input, { color: textColor }]}
              />
              <TouchableOpacity
                onPress={() => setShowNewPassword((prev) => !prev)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <PhosphorIcon
                  name={showNewPassword ? 'EyeSlash' : 'Eye'}
                  size={18}
                  color={textSecondaryColor}
                />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.formGroup}>
            <Text style={[styles.label, { color: textSecondaryColor }]}>Confirm New Password</Text>
            <View
              style={[
                styles.inputContainer,
                {
                  backgroundColor: isDark ? '#0A0F1D' : '#F8FAFC',
                  borderColor: isDark ? '#1E293B' : '#E2E8F0',
                },
              ]}
            >
              <PhosphorIcon name="ShieldCheck" size={18} color={primaryAccent} weight="bold" />
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Re-enter new password"
                placeholderTextColor={textSecondaryColor}
                secureTextEntry={!showConfirmPassword}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.input, { color: textColor }]}
              />
              <TouchableOpacity
                onPress={() => setShowConfirmPassword((prev) => !prev)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <PhosphorIcon
                  name={showConfirmPassword ? 'EyeSlash' : 'Eye'}
                  size={18}
                  color={textSecondaryColor}
                />
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            onPress={handleSubmit}
            disabled={isSubmitting}
            activeOpacity={0.85}
            style={[
              styles.submitBtn,
              { backgroundColor: primaryAccent, opacity: isSubmitting ? 0.7 : 1 },
            ]}
          >
            <Text style={styles.submitBtnText}>
              {isSubmitting ? 'Updating Password...' : 'Update Password'}
            </Text>
          </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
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
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#94A3B8',
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  title: {
    fontSize: 18,
    fontFamily: Fonts.bold,
  },
  closeBtn: {
    padding: 6,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: Fonts.medium,
    lineHeight: 19,
    marginBottom: 16,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  errorText: {
    flex: 1,
    color: '#EF4444',
    fontSize: 12.5,
    fontFamily: Fonts.medium,
  },
  formGroup: {
    marginBottom: 14,
    gap: 6,
  },
  label: {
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
  input: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: Fonts.medium,
  },
  submitBtn: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 8,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontFamily: Fonts.bold,
  },
});
