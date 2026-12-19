import { Platform, NativeModules, TurboModuleRegistry } from 'react-native';
import type * as GoogleSigninPackage from '@react-native-google-signin/google-signin';

export type GoogleSigninModule = typeof GoogleSigninPackage;

let googleSigninConfigured = false;
let nativeGoogleSigninUnavailable = false;

export function markNativeGoogleSigninUnavailable(): void {
  nativeGoogleSigninUnavailable = true;
}

export function resetNativeGoogleSigninState(): void {
  googleSigninConfigured = false;
  nativeGoogleSigninUnavailable = false;
}

export function getGoogleSigninModule(): GoogleSigninModule | null {
  try {
    if (Platform.OS === 'web') return null;
    if (nativeGoogleSigninUnavailable) return null;

    // Native Google Sign-In requires a configured Web Client ID to issue an ID token
    // accepted by Supabase's signInWithIdToken(). Without it, GoogleSignin.signIn()
    // opens a native account picker that always fails and immediately falls back to
    // a second browser OAuth sign-in screen.
    const webClientId = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '').trim();
    if (!webClientId || webClientId.includes('your-') || webClientId.includes('placeholder')) {
      console.warn(
        '[Auth] EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is not set; skipping native Google Sign-In to avoid a failed account picker.'
      );
      return null;
    }

    // Check if the native binary actually has RNGoogleSignin registered
    // to avoid triggering TurboModuleRegistry.getEnforcing invariant crash
    const hasTurbo =
      typeof TurboModuleRegistry?.get === 'function' &&
      TurboModuleRegistry.get('RNGoogleSignin') != null;
    const hasNative =
      typeof NativeModules !== 'undefined' && NativeModules?.RNGoogleSignin != null;

    if (!hasTurbo && !hasNative) {
      // Native module is not in the current APK binary (e.g. Expo Go or dev client without rebuild)
      return null;
    }

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const googleSigninModule = require('@react-native-google-signin/google-signin') as GoogleSigninModule;
    if (!googleSigninConfigured && googleSigninModule?.GoogleSignin) {
      googleSigninModule.GoogleSignin.configure({
        webClientId,
        scopes: ['email', 'profile'],
        offlineAccess: false,
      });
      googleSigninConfigured = true;
    }
    return googleSigninModule;
  } catch (err) {
    console.warn('[Auth] Native Google Sign-In module is not linked in current APK:', err);
    return null;
  }
}
