import { getGoogleSigninModule } from '../../src/utils/googleSignin';

describe('getGoogleSigninModule', () => {
  const originalWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

  afterEach(() => {
    if (originalWebClientId === undefined) {
      delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    } else {
      process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = originalWebClientId;
    }
  });

  test('returns null when EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is missing to prevent double Google sign-in prompts', () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    expect(getGoogleSigninModule()).toBeNull();
  });

  test('returns null when EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is blank or placeholder', () => {
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = '   ';
    expect(getGoogleSigninModule()).toBeNull();

    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'your-google-web-client-id';
    expect(getGoogleSigninModule()).toBeNull();
  });
});
