import { authMessage, verifyMessage } from './auth-messages';

describe('auth messages', () => {
  it('never claims "expired" for what may be a wrong code', () => {
    expect(verifyMessage({ status: 403, message: 'Token has expired or is invalid' })).toBe(
      "That code didn't work or has expired. Check it or ask for a new one.",
    );
  });

  it('maps rate limits and network failures', () => {
    expect(verifyMessage({ status: 429, message: 'x' })).toMatch(/Too many attempts/);
    expect(
      authMessage({ message: 'For security purposes, you can only request this after 30s' }),
    ).toMatch(/Too many attempts/);
    expect(authMessage({ message: 'Network request failed' })).toMatch(/No connection/);
    expect(authMessage({ message: 'something else' })).toBe(
      'We could not send the code. Please try again.',
    );
  });
});
