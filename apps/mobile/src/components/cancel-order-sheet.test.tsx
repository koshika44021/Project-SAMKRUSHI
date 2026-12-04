import { fireEvent, render, screen } from '@testing-library/react-native';
import { ApiClientError } from '@/lib/api';
import { CancelOrderSheet } from './cancel-order-sheet';

const mockCancel = jest.fn();
jest.mock('@/features/data/support', () => ({
  cancelOrder: (...args: unknown[]) => mockCancel(...args),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
// blocks.tsx pulls in navigation, the cart store and images; the sheet uses none of them.
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/store/cart-store', () => ({ useCartStore: jest.fn() }));
jest.mock('@/lib/images', () => ({ isPhoto: () => false, productImageUrl: () => null }));

const ORDER_ID = '3f0b8f5e-4c1d-4a7b-9a51-0d5d1b7c9e21';

async function renderSheet(requiresApproval = false) {
  const onClose = jest.fn();
  const onDone = jest.fn();
  await render(
    <CancelOrderSheet
      visible
      onClose={onClose}
      orderId={ORDER_ID}
      requiresApproval={requiresApproval}
      onDone={onDone}
    />,
  );
  return { onClose, onDone };
}

describe('CancelOrderSheet (design 29, decision 42)', () => {
  beforeEach(() => mockCancel.mockReset());

  it('sends the chosen reason and reports the server outcome', async () => {
    mockCancel.mockResolvedValue({ outcome: 'cancelled', orderId: ORDER_ID });
    const { onClose, onDone } = await renderSheet();
    await fireEvent.press(screen.getByTestId('cancel-reason-slot_not_suitable'));
    await fireEvent.press(screen.getByTestId('cancel-confirm'));
    expect(mockCancel).toHaveBeenCalledWith({
      orderId: ORDER_ID,
      reasonCode: 'slot_not_suitable',
      reasonText: null,
    });
    expect(onDone).toHaveBeenCalledWith({ outcome: 'cancelled', orderId: ORDER_ID });
    expect(onClose).toHaveBeenCalled();
  });

  it('needs a few words for "Other reason" before it can send', async () => {
    mockCancel.mockResolvedValue({ outcome: 'cancelled', orderId: ORDER_ID });
    await renderSheet();
    await fireEvent.press(screen.getByTestId('cancel-reason-other'));
    expect(screen.getByTestId('cancel-confirm').props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByTestId('cancel-reason-text'), '  Moving house  ');
    await fireEvent.press(screen.getByTestId('cancel-confirm'));
    expect(mockCancel).toHaveBeenCalledWith({
      orderId: ORDER_ID,
      reasonCode: 'other',
      reasonText: 'Moving house',
    });
  });

  it('says the team confirms once picking started, and keeps the sheet open on errors', async () => {
    mockCancel.mockRejectedValue(
      new ApiClientError('CONFLICT', 'You have already asked to cancel this order', 409),
    );
    const { onClose } = await renderSheet(true);
    expect(screen.getByText(/our team will confirm/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Request cancellation'));
    expect(await screen.findByText('You have already asked to cancel this order')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});
