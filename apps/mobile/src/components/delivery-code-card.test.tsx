import { fireEvent, render, screen } from '@testing-library/react-native';
import { DeliveryCodeCard } from './delivery-code-card';

const mockFetch = jest.fn();
jest.mock('@/features/data/checkout', () => ({
  fetchDeliveryCode: (...args: unknown[]) => mockFetch(...args),
}));

describe('DeliveryCodeCard (design 19, ANDROID §4.22)', () => {
  beforeEach(() => mockFetch.mockReset());

  it('fetches the code only when asked and reads it digit by digit', async () => {
    mockFetch.mockResolvedValue({ code: '4829', expiresAt: '2026-12-04T18:30:00Z', length: 4 });
    await render(<DeliveryCodeCard orderId="order-1" riderName="Ravi" />);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(screen.getByText('Share this code with Ravi at handover')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('show-delivery-code'));
    expect(mockFetch).toHaveBeenCalledWith('order-1');
    const code = await screen.findByTestId('delivery-code');
    expect(code.props.children).toBe('4829');
    expect(code.props.accessibilityLabel).toBe('Delivery code 4 8 2 9');
  });

  it('shows an error and keeps the button when the code cannot be loaded', async () => {
    mockFetch.mockRejectedValue(new Error('offline'));
    await render(<DeliveryCodeCard orderId="order-2" riderName={null} />);
    await fireEvent.press(screen.getByTestId('show-delivery-code'));
    expect(await screen.findByText('The code could not be loaded. Try again.')).toBeTruthy();
    expect(screen.getByTestId('show-delivery-code')).toBeTruthy();
  });
});
