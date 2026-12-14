import type { HouseholdMember } from '@samkrushi/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { familyQueryKey, useFamily, useRemoveFamilyMember, useSaveFamilyMember } from './family';

const mockSelect = jest.fn();
const mockApiPost = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: () => ({
    from: (table: string) => ({ select: (columns: string) => mockSelect(table, columns) }),
  }),
  accessToken: () => Promise.resolve('customer-token'),
}));
jest.mock('@/lib/api', () => ({ apiPost: (...args: unknown[]) => mockApiPost(...args) }));

const HOLDER_ID = '6a1d2c3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const RAVI_ID = '7b2e3d4c-5f6a-4b7c-9d8e-0f1a2b3c4d5e';
const HOLDER: HouseholdMember = {
  id: HOLDER_ID,
  isAccountHolder: true,
  displayName: null,
  ageGroup: 'adult',
  version: 2,
  createdAt: '2026-12-14T11:00:00.000Z',
};
const RAVI: HouseholdMember = {
  id: RAVI_ID,
  isAccountHolder: false,
  displayName: 'Ravi',
  ageGroup: 'adult',
  version: 1,
  createdAt: '2026-12-14T10:00:00.000Z',
};

function setup() {
  // No retries, and no garbage-collection timers left running after a test.
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

describe('family data hooks (ADR-0019 §3)', () => {
  beforeEach(() => {
    mockSelect.mockReset();
    mockApiPost.mockReset();
  });

  it('reads own members through RLS, Member 1 first even when added later', async () => {
    mockSelect.mockResolvedValue({
      data: [
        {
          id: RAVI_ID,
          is_account_holder: false,
          display_name: 'Ravi',
          age_group: 'adult',
          version: 1,
          created_at: RAVI.createdAt,
        },
        {
          id: HOLDER_ID,
          is_account_holder: true,
          display_name: null,
          age_group: 'adult',
          version: 2,
          created_at: HOLDER.createdAt,
        },
      ],
      error: null,
    });
    const { wrapper } = setup();
    const { result } = await renderHook(() => useFamily(true), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockSelect).toHaveBeenCalledWith(
      'household_members',
      'id, is_account_holder, display_name, age_group, version, created_at',
    );
    expect(result.current.data).toEqual([HOLDER, RAVI]);
  });

  it('saves with the customer token, sends an empty name as none and shows the result at once', async () => {
    const added: HouseholdMember = {
      ...RAVI,
      id: '8c3f4e5d-6a7b-4c8d-8e9f-1a2b3c4d5e6f',
      displayName: null,
      ageGroup: 'child',
      createdAt: '2026-12-14T12:00:00.000Z',
    };
    mockApiPost.mockResolvedValue(added);
    const { client, wrapper } = setup();
    client.setQueryData(familyQueryKey, [HOLDER, RAVI]);
    const { result } = await renderHook(() => useSaveFamilyMember(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ displayName: '   ', ageGroup: 'child' });
    });
    expect(mockApiPost).toHaveBeenCalledWith(
      'save-family-member',
      expect.anything(),
      { displayName: null, ageGroup: 'child' },
      { token: 'customer-token' },
    );
    expect(client.getQueryData(familyQueryKey)).toEqual([HOLDER, RAVI, added]);
  });

  it('takes a removed member out of the list', async () => {
    mockApiPost.mockResolvedValue({ id: RAVI_ID, removed: true });
    const { client, wrapper } = setup();
    client.setQueryData(familyQueryKey, [HOLDER, RAVI]);
    const { result } = await renderHook(() => useRemoveFamilyMember(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ memberId: RAVI_ID, expectedVersion: 1 });
    });
    expect(mockApiPost).toHaveBeenCalledWith(
      'remove-family-member',
      expect.anything(),
      { memberId: RAVI_ID, expectedVersion: 1 },
      { token: 'customer-token' },
    );
    expect(client.getQueryData(familyQueryKey)).toEqual([HOLDER]);
  });
});
