import type { HouseholdMember } from '@samkrushi/shared';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { FamilyTab } from './family-tab';

let mockSessionState: { session: object | null; loading: boolean } = {
  session: null,
  loading: false,
};
let mockMembers: HouseholdMember[] | undefined;
let mockSettings: Record<string, unknown> = { 'family.max_members': 10 };
const mockUseFamily = jest.fn();
const mockMutate = jest.fn();
const mockPush = jest.fn();

jest.mock('@/features/data/auth', () => ({ useSession: () => mockSessionState }));
jest.mock('@/features/data/family', () => ({
  useFamily: (enabled: boolean) => {
    mockUseFamily(enabled);
    return { data: mockMembers, isLoading: false, refetch: () => Promise.resolve() };
  },
  useSaveFamilyMember: () => ({ mutate: mockMutate, mutateAsync: jest.fn(), isPending: false }),
  useRemoveFamilyMember: () => ({ mutateAsync: jest.fn(), isPending: false }),
}));
jest.mock('@/features/data/queries', () => ({
  useAppConfig: () => ({ data: { settings: mockSettings } }),
}));
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('@/store/cart-store', () => ({ useCartStore: jest.fn() }));
jest.mock('@/lib/images', () => ({ isPhoto: () => false, productImageUrl: () => null }));

function member(
  id: number,
  values: Partial<HouseholdMember> & Pick<HouseholdMember, 'ageGroup'>,
): HouseholdMember {
  return {
    id: `00000000-0000-4000-8000-00000000000${id}`,
    isAccountHolder: false,
    displayName: null,
    version: 1,
    createdAt: `2026-12-14T0${id}:00:00.000Z`,
    ...values,
  };
}

const FAMILY = [
  member(1, { isAccountHolder: true, displayName: 'Priya', ageGroup: 'adult', version: 2 }),
  member(2, { displayName: 'Ravi', ageGroup: 'adult' }),
  member(3, { ageGroup: 'teen' }),
  member(4, { ageGroup: 'child' }),
];

describe('Family tab (designs m2-app 01–04, ADR-0019 §4)', () => {
  beforeEach(() => {
    mockSessionState = { session: { user: { id: 'u1' } }, loading: false };
    mockMembers = undefined;
    mockSettings = { 'family.max_members': 10 };
    mockUseFamily.mockReset();
    mockMutate.mockReset();
    mockPush.mockReset();
  });

  it('asks guests to sign in and comes back to Family', async () => {
    mockSessionState = { session: null, loading: false };
    await render(<FamilyTab />);
    expect(screen.getByText('Shop for the whole household.')).toBeTruthy();
    expect(screen.getByText('Add your family')).toBeTruthy();
    expect(mockUseFamily).toHaveBeenCalledWith(false);
    await fireEvent.press(screen.getByTestId('family-signin'));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/login',
      params: { returnTo: '/(tabs)/family' },
    });
  });

  it('lets Member 1 pick an age group on the first visit', async () => {
    mockMembers = [member(1, { isAccountHolder: true, ageGroup: null })];
    await render(<FamilyTab />);
    expect(screen.getByText(/Tell us who you shop for/)).toBeTruthy();
    expect(screen.getByText('Member 1')).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();
    expect(screen.getByText('Age group not chosen yet')).toBeTruthy();
    expect(screen.getByText(/Up to 10 members\./)).toBeTruthy();
    expect(screen.queryByTestId('family-summary')).toBeNull();
    expect(screen.queryByText('1 of 10')).toBeNull();

    await fireEvent.press(screen.getByTestId('family-age-adult'));
    expect(mockMutate).toHaveBeenCalledWith(
      {
        memberId: mockMembers[0]?.id,
        expectedVersion: 1,
        displayName: null,
        ageGroup: 'adult',
      },
      expect.objectContaining({ onError: expect.any(Function) }),
    );
  });

  it('lists the family with the summary chips and the member count', async () => {
    mockMembers = FAMILY;
    await render(<FamilyTab />);
    expect(screen.getByText(/Used to suggest how much/)).toBeTruthy();
    expect(screen.getByText('4 members')).toBeTruthy();
    for (const chip of ['2 adults', '1 teen', '1 child'])
      expect(screen.getByText(chip)).toBeTruthy();
    expect(screen.getByText('Priya')).toBeTruthy();
    expect(screen.getByText('Member 3')).toBeTruthy();
    expect(screen.getAllByText('Adult · above 18 years')).toHaveLength(2);
    expect(screen.getByText('Teen · 13–18 years')).toBeTruthy();
    expect(screen.getByText('Child · 1–12 years')).toBeTruthy();
    expect(screen.getByText('4 of 10')).toBeTruthy();
    expect(screen.getByText(/NIN reference amounts/)).toBeTruthy();

    await fireEvent.press(screen.getByTestId('family-member-3'));
    expect(screen.getByText('Edit family member')).toBeTruthy();
    expect(screen.getByPlaceholderText('Member 3')).toBeTruthy();
  });

  it('adds the next member, and stops at the limit from the app settings', async () => {
    mockMembers = FAMILY;
    const view = await render(<FamilyTab />);
    await fireEvent.press(screen.getByTestId('family-add'));
    expect(screen.getByPlaceholderText('Member 5')).toBeTruthy();

    await view.unmount();
    mockSettings = { 'family.max_members': 4 };
    await render(<FamilyTab />);
    expect(screen.getByText('4 of 4')).toBeTruthy();
    expect(screen.getByTestId('family-add').props.accessibilityState.disabled).toBe(true);
  });
});
