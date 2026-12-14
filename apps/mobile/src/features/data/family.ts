import {
  HOUSEHOLD_MEMBER_COLUMNS,
  type HouseholdMember,
  householdMemberRowSchema,
  removeFamilyMemberDataSchema,
  type RemoveFamilyMemberRequest,
  removeFamilyMemberRequestSchema,
  saveFamilyMemberDataSchema,
  type SaveFamilyMemberRequest,
  saveFamilyMemberRequestSchema,
  sortFamily,
} from '@samkrushi/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiPost } from '@/lib/api';
import { accessToken, supabase } from '@/lib/supabase';

/**
 * Family members (ADR-0019 §3). The app reads its own rows straight from the
 * table (RLS: owner only) and writes through the save-family-member and
 * remove-family-member functions; the database checks the limit, the age
 * group and the version.
 */
export const familyQueryKey = ['family'] as const;

/** Member 1 first, then in the order they were added. */
export function useFamily(enabled: boolean) {
  return useQuery({
    queryKey: familyQueryKey,
    queryFn: async (): Promise<HouseholdMember[]> => {
      const { data, error } = await supabase()
        .from('household_members')
        .select(HOUSEHOLD_MEMBER_COLUMNS);
      if (error) throw error;
      return sortFamily(z.array(householdMemberRowSchema).parse(data ?? []));
    },
    enabled,
  });
}

/** Reload after any failure: a version conflict or a removed member means the list is stale. */
const refetchFamily = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: familyQueryKey });

export function useSaveFamilyMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: SaveFamilyMemberRequest) =>
      apiPost(
        'save-family-member',
        saveFamilyMemberDataSchema,
        saveFamilyMemberRequestSchema.parse(request),
        { token: await accessToken() },
      ),
    onSuccess: (member) => {
      // Show the saved member at once, then confirm with a fresh read.
      queryClient.setQueryData<HouseholdMember[]>(familyQueryKey, (list) =>
        list ? sortFamily([...list.filter((m) => m.id !== member.id), member]) : list,
      );
      return refetchFamily(queryClient);
    },
    onError: () => refetchFamily(queryClient),
  });
}

export function useRemoveFamilyMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (request: RemoveFamilyMemberRequest) =>
      apiPost(
        'remove-family-member',
        removeFamilyMemberDataSchema,
        removeFamilyMemberRequestSchema.parse(request),
        { token: await accessToken() },
      ),
    onSuccess: (removed) => {
      queryClient.setQueryData<HouseholdMember[]>(familyQueryKey, (list) =>
        list?.filter((m) => m.id !== removed.id),
      );
      return refetchFamily(queryClient);
    },
    onError: () => refetchFamily(queryClient),
  });
}
