import { legalPageUrl, notificationTarget } from './routing';

const ORDER = '0b7a3a4e-3f0e-4c1a-9a51-2d6f4f0c1e11';

describe('notificationTarget', () => {
  it('opens the order of a tapped order notification', () => {
    expect(notificationTarget({ type: 'out_for_delivery', orderId: ORDER }, true)).toEqual({
      pathname: '/order/[id]',
      params: { id: ORDER },
    });
  });

  it('does nothing while signed out', () => {
    expect(notificationTarget({ type: 'delivered', orderId: ORDER }, false)).toBeNull();
  });

  it('opens Home for the pack reminder, to start the next pack (ADR-0021)', () => {
    expect(notificationTarget({ type: 'pack_ending', orderId: ORDER }, true)).toBeNull();
  });

  it('ignores unknown events and malformed data', () => {
    expect(notificationTarget({ type: 'promo', orderId: ORDER }, true)).toBeNull();
    expect(notificationTarget({ type: 'delivered', orderId: '../account' }, true)).toBeNull();
    expect(notificationTarget(undefined, true)).toBeNull();
  });
});

describe('legalPageUrl', () => {
  it('maps each policy to its public page', () => {
    expect(legalPageUrl('https://example.test/', 'privacy')).toBe(
      'https://example.test/privacy-policy',
    );
    expect(legalPageUrl('https://example.test', 'cancellation')).toBe(
      'https://example.test/refunds-and-cancellations',
    );
  });

  it('returns null without a web address or for an unknown policy', () => {
    expect(legalPageUrl(undefined, 'privacy')).toBeNull();
    expect(legalPageUrl('https://example.test', 'cookies')).toBeNull();
  });
});
