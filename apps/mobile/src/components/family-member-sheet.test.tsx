import type { HouseholdMember } from '@samkrushi/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ApiClientError } from '@/lib/api';
import { FamilyMemberSheet } from './family-member-sheet';

const mockSave = jest.fn();
const mockRemove = jest.fn();
jest.mock('@/features/data/family', () => ({
  useSaveFamilyMember: () => ({ mutateAsync: mockSave, isPending: false }),
  useRemoveFamilyMember: () => ({ mutateAsync: mockRemove, isPending: false }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
// blocks.tsx pulls in navigation, the cart store and images; the sheet uses none of them.
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/store/cart-store', () => ({ useCartStore: jest.fn() }));
jest.mock('@/lib/images', () => ({ isPhoto: () => false, productImageUrl: () => null }));

const HOLDER: HouseholdMember = {
  id: '6a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  isAccountHolder: true,
  displayName: null,
  ageGroup: null,
  version: 1,
  createdAt: '2026-12-14T09:00:00.000Z',
};
const RAVI: HouseholdMember = {
  id: '7b2e3d4c-5f6a-4b7c-9d8e-0f1a2b3c4d5e',
  isAccountHolder: false,
  displayName: 'Ravi',
  ageGroup: 'adult',
  version: 3,
  createdAt: '2026-12-14T10:00:00.000Z',
};

async function renderSheet(member: HouseholdMember | null, position: number) {
  const onClose = jest.fn();
  await render(<FamilyMemberSheet visible onClose={onClose} member={member} position={position} />);
  return { onClose };
}

describe('FamilyMemberSheet (design m2-app 03, ADR-0019 §4)', () => {
  beforeEach(() => {
    mockSave.mockReset();
    mockRemove.mockReset();
  });

  it('adds a member once an age group is picked; the name is optional', async () => {
    mockSave.mockResolvedValue(RAVI);
    const { onClose } = await renderSheet(null, 5);
    expect(screen.getByText('Add a family member')).toBeTruthy();
    expect(screen.getByPlaceholderText('Member 5')).toBeTruthy();
    expect(screen.getByText("Leave it empty and we'll call them Member 5.")).toBeTruthy();
    expect(screen.getByTestId('member-save').props.accessibilityState.disabled).toBe(true);
    expect(screen.queryByTestId('member-remove')).toBeNull();

    await fireEvent.press(screen.getByTestId('member-age-child'));
    expect(screen.getByTestId('member-age-child').props.accessibilityState.checked).toBe(true);
    await fireEvent.press(screen.getByTestId('member-save'));
    expect(mockSave).toHaveBeenCalledWith({ displayName: '', ageGroup: 'child' });
    expect(onClose).toHaveBeenCalled();
  });

  it('changes a member with its version and keeps the sheet open on errors', async () => {
    mockSave.mockRejectedValue(
      new ApiClientError(
        'CONFLICT',
        'This family member was changed elsewhere. Reload and try again.',
        409,
      ),
    );
    const { onClose } = await renderSheet(RAVI, 2);
    expect(screen.getByText('Edit family member')).toBeTruthy();
    expect(screen.getByTestId('member-name').props.value).toBe('Ravi');
    await fireEvent.changeText(screen.getByTestId('member-name'), 'Ravi Kumar');
    await fireEvent.press(screen.getByTestId('member-age-teen'));
    await fireEvent.press(screen.getByTestId('member-save'));
    expect(mockSave).toHaveBeenCalledWith({
      memberId: RAVI.id,
      expectedVersion: 3,
      displayName: 'Ravi Kumar',
      ageGroup: 'teen',
    });
    expect(
      await screen.findByText('This family member was changed elsewhere. Reload and try again.'),
    ).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('removes a member only after the confirmation', async () => {
    mockRemove.mockResolvedValue({ id: RAVI.id, removed: true });
    const { onClose } = await renderSheet(RAVI, 2);
    await fireEvent.press(screen.getByTestId('member-remove'));
    expect(screen.getByText('Remove Ravi?')).toBeTruthy();
    expect(mockRemove).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('member-remove-keep'));
    expect(screen.getByText('Edit family member')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('member-remove'));
    await fireEvent.press(screen.getByTestId('member-remove-confirm'));
    expect(mockRemove).toHaveBeenCalledWith({ memberId: RAVI.id, expectedVersion: 3 });
    expect(onClose).toHaveBeenCalled();
  });

  it("calls an unnamed member by position and doesn't offer to remove Member 1", async () => {
    await renderSheet(HOLDER, 1);
    expect(screen.getByPlaceholderText('Member 1')).toBeTruthy();
    expect(screen.getByText("Leave it empty and we'll call you Member 1.")).toBeTruthy();
    expect(screen.getByTestId('member-save').props.accessibilityState.disabled).toBe(true);
    expect(screen.queryByTestId('member-remove')).toBeNull();
  });
});
