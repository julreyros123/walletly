import {
  isGuestToken,
  parseOAuthCallbackParams,
  useAuthStore,
} from '../../src/store/authStore';

describe('authStore', () => {
  describe('isGuestToken', () => {
    test('isGuestToken null or undefined returns false', () => {
      expect(isGuestToken(null)).toBe(false);
      expect(isGuestToken(undefined)).toBe(false);
      expect(isGuestToken('')).toBe(false);
    });

    test('isGuestToken token with guest-session- prefix returns true', () => {
      expect(isGuestToken('guest-session-1700000000-abcdef')).toBe(true);
    });

    test('isGuestToken legacy mock token returns true', () => {
      expect(isGuestToken('mock-guest-token-56789')).toBe(true);
    });

    test('isGuestToken real user JWT token returns false', () => {
      expect(isGuestToken('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.t-ID')).toBe(false);
      expect(isGuestToken('user-access-token-999')).toBe(false);
    });
  });

  describe('parseOAuthCallbackParams', () => {
    test('extracts PKCE code from query string', () => {
      const parsed = parseOAuthCallbackParams('cbudget://auth/callback?code=pkce-123');
      expect(parsed.code).toBe('pkce-123');
      expect(parsed.accessToken).toBeUndefined();
    });

    test('extracts PKCE code even when URL has a trailing hash', () => {
      const parsed = parseOAuthCallbackParams('cbudget://auth/callback?code=pkce-456#');
      expect(parsed.code).toBe('pkce-456');
    });

    test('extracts access and refresh tokens from hash fragment', () => {
      const parsed = parseOAuthCallbackParams(
        'cbudget://auth/callback#access_token=acc-1&refresh_token=ref-2'
      );
      expect(parsed.accessToken).toBe('acc-1');
      expect(parsed.refreshToken).toBe('ref-2');
      expect(parsed.code).toBeUndefined();
    });

    test('extracts OAuth error description from query or hash', () => {
      const parsed = parseOAuthCallbackParams(
        'cbudget://auth/callback?error=access_denied&error_description=User+cancelled'
      );
      expect(parsed.error).toBe('access_denied');
      expect(parsed.errorDescription).toBe('User cancelled');
    });
  });

  describe('authState store', () => {
    test('initial authState has null user and unauthenticated flag', () => {
      const state = useAuthStore.getState();
      expect(state.user).toBeNull();
      expect(state.token).toBeNull();
      expect(state.isAuthenticated).toBe(false);
      expect(state.isLoading).toBe(true);
    });
  });
});
