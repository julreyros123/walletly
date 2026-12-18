import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View, Text } from 'react-native';
import { useRouter, useLocalSearchParams, Href } from 'expo-router';
import * as Linking from 'expo-linking';
import { supabase } from '@/utils/supabase';
import {
  useAuthStore,
  applySupabaseSession,
  completeOAuthCallbackUrl,
  waitForInFlightOAuth,
} from '@/store/authStore';

export default function AuthCallbackScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string; access_token?: string; refresh_token?: string }>();
  const incomingUrl = Linking.useURL();

  const handledRef = React.useRef(false);

  useEffect(() => {
    let isMounted = true;

    async function handleAuthCallback() {
      if (handledRef.current) return;
      handledRef.current = true;

      try {
        // 1. Complete OAuth callback using any params or deep-link URL (deduplicated with WebBrowser.openAuthSessionAsync)
        const rawCode = params.code ? params.code.split('#')[0] : undefined;
        let callbackUrl: string | null = null;
        if (rawCode) {
          callbackUrl = `cbudget://auth/callback?code=${encodeURIComponent(rawCode)}`;
        } else if (params.access_token && params.refresh_token) {
          callbackUrl = `cbudget://auth/callback#access_token=${encodeURIComponent(params.access_token)}&refresh_token=${encodeURIComponent(params.refresh_token)}`;
        } else {
          callbackUrl = incomingUrl || (await Linking.getInitialURL());
        }

        if (callbackUrl) {
          try {
            await completeOAuthCallbackUrl(callbackUrl);
          } catch (exchangeErr: unknown) {
            console.warn('[AuthCallback] OAuth callback exchange error:', exchangeErr);
          }
        }

        // 2. Wait for any in-flight browser OAuth flow started by authStore before deciding auth state
        await waitForInFlightOAuth();

        if (!isMounted) return;

        // 3. Ensure store is synced with the live Supabase session
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          await applySupabaseSession(session);
        }

        if (!isMounted) return;

        const storeState = useAuthStore.getState();
        const userId = session?.user?.id || (storeState.isAuthenticated ? storeState.user?.id : undefined);

        if (!userId) {
          // Failed / cancelled / expired OAuth exchange: never let an unauthenticated user into the app
          router.replace('/(auth)/login' as Href);
          return;
        }

        if (userId === 'guest') {
          router.replace('/(tabs)' as Href);
          return;
        }

        // 4. Check profile basics & onboarding state consistently with index.tsx / login.tsx
        const meta = session?.user?.user_metadata || {};
        let resolvedName: string | undefined =
          storeState.user?.name || meta.nickname || meta.full_name || meta.name;
        let resolvedAge: number | undefined =
          storeState.user?.age ?? (meta.age ? Number(meta.age) : undefined);
        let isOnboarded = Boolean(storeState.user?.isOnboarded || meta.is_onboarded);

        if (!isOnboarded || !resolvedAge) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('is_onboarded, name, age')
            .eq('id', userId)
            .maybeSingle();

          if (profile) {
            const profileAny = profile as Record<string, unknown>;
            if (profile.name) resolvedName = profile.name;
            if (profileAny.age) resolvedAge = Number(profileAny.age);
            isOnboarded = Boolean(
              isOnboarded ||
                profileAny.is_onboarded === true ||
                (profileAny.is_onboarded === undefined &&
                  resolvedName &&
                  resolvedName !== 'User' &&
                  resolvedAge)
            );
          }
        }

        if (!isMounted) return;

        const hasProfileBasics = Boolean(resolvedName && resolvedName !== 'User' && resolvedAge);
        if (!hasProfileBasics) {
          router.replace('/(onboarding)' as Href);
        } else if (!isOnboarded) {
          router.replace('/(onboarding)/funding' as Href);
        } else {
          router.replace('/(tabs)' as Href);
        }
      } catch (err: unknown) {
        console.warn('[AuthCallback] Callback handling error:', err);
        if (isMounted) {
          router.replace('/(auth)/login' as Href);
        }
      }
    }

    handleAuthCallback();

    return () => {
      isMounted = false;
    };
  }, [params, incomingUrl, router]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#10B981" />
      <Text style={styles.text}>
        Completing sign in...
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020C18',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  text: {
    color: '#94A3B8',
    fontSize: 15,
  },
});
