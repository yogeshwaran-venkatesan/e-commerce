import { isStrongPassword, mapAuthError } from './auth.service';

describe('mapAuthError', () => {
  it.each([
    ['invalid_credentials', 400, 'INVALID_CREDENTIALS'],
    ['email_not_confirmed', 400, 'EMAIL_NOT_CONFIRMED'],
    ['weak_password', 422, 'WEAK_PASSWORD'],
    ['user_already_exists', 422, 'USER_EXISTS'],
    ['otp_expired', 403, 'INVALID_CODE'],
    ['over_sms_send_rate_limit', 429, 'RATE_LIMITED'],
    ['phone_provider_disabled', 400, 'NOT_AVAILABLE'],
    [undefined, 429, 'RATE_LIMITED'],
    ['something_new', 500, 'UNKNOWN'],
  ])('%s (%i) → %s', (code, status, expected) => {
    expect(mapAuthError({ code, status, message: '' } as never)).toBe(expected);
  });

  it('detects network failures', () => {
    expect(mapAuthError({ code: undefined, status: 0, message: 'Failed to fetch' } as never)).toBe('NETWORK');
    expect(mapAuthError(null)).toBe('UNKNOWN');
  });
});

describe('isStrongPassword', () => {
  it('needs 8–72 characters with letters and digits', () => {
    expect(isStrongPassword('abcd1234')).toBe(true);
    expect(isStrongPassword('Pässwörd9x')).toBe(true);
    for (const weak of ['abc123', 'abcdefgh', '12345678', '', 'a1'.repeat(37)]) {
      expect(isStrongPassword(weak)).toBe(false);
    }
  });
});
