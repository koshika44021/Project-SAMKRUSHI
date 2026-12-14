import { appRoleSchema, ROLE_LABELS } from '@samkrushi/shared';
import type { Metadata } from 'next';
import {
  Alert,
  Avatar,
  Card,
  EmptyState,
  formatDateTimeIst,
  PageHeader,
  Table,
  Tabs,
  Td,
  Th,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { staffListSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AddStaffButton, StaffRowActions } from './staff-forms';

export const metadata: Metadata = { title: 'Staff / Users' };

/** Staff & roles (m1 design 18): Active and Deactivated tabs, the staff table and "Add staff". */
export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await requireCapability('manageStaff');
  const { status } = await searchParams;
  const showInactive = status === 'inactive';
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_list_staff');
  const parsed = staffListSchema.safeParse(data);
  const all = parsed.success ? parsed.data : [];
  const active = all.filter((s) => s.isActive);
  const inactive = all.filter((s) => !s.isActive);
  const rows = showInactive ? inactive : active;

  return (
    <>
      <PageHeader
        title="Staff & roles"
        breadcrumb={[{ label: 'Admin' }, { label: 'Staff & roles' }]}
        description="One person can hold several roles. No public registration: staff accounts are created here. Deactivating someone signs them out everywhere; history is kept."
        actions={<AddStaffButton />}
      />
      <Card flush>
        <Tabs
          inCard
          label="Staff status"
          items={[
            { href: '/staff', label: 'Active', count: active.length, active: !showInactive },
            {
              href: '/staff?status=inactive',
              label: 'Deactivated',
              count: inactive.length,
              active: showInactive,
            },
          ]}
        />
        {error || !parsed.success ? (
          <div className="p-4">
            <Alert tone="danger">Staff could not be loaded.</Alert>
          </div>
        ) : rows.length === 0 ? (
          <div className="p-4">
            <EmptyState title={showInactive ? 'No deactivated staff' : 'No active staff'} />
          </div>
        ) : (
          <Table caption="Staff" bare>
            <thead>
              <tr>
                <Th>Name</Th>
                <Th>Roles</Th>
                <Th>{showInactive ? 'Why deactivated' : 'Last sign-in'}</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const roles = s.roles.flatMap((r) => {
                  const role = appRoleSchema.safeParse(r);
                  return role.success && role.data !== 'customer' ? [role.data] : [];
                });
                return (
                  <tr key={s.userId} data-testid={`staff-row-${s.email}`}>
                    <Td>
                      <span className="flex items-center gap-2.5">
                        <Avatar
                          name={s.fullName}
                          tone={roles.includes('super_admin') ? 'dark' : 'light'}
                          size="sm"
                        />
                        <span className="min-w-0">
                          <b className="block text-[13px] font-semibold">{s.fullName}</b>
                          <small className="block text-[11.5px] text-ink-3">{s.email}</small>
                        </span>
                      </span>
                    </Td>
                    <Td>
                      <span className="flex flex-wrap gap-1">
                        {roles.map((r) => (
                          <span
                            key={r}
                            className="inline-flex h-6 items-center rounded-full border border-line-2 px-2.5 text-[11.5px] font-semibold"
                          >
                            {ROLE_LABELS[r]}
                          </span>
                        ))}
                      </span>
                    </Td>
                    <Td className="text-ink-2">
                      {showInactive
                        ? (s.deactivationReason ?? '—')
                        : formatDateTimeIst(s.lastLoginAt)}
                    </Td>
                    <Td>
                      {s.userId === session.userId ? (
                        <span className="text-xs text-ink-3">This is you</span>
                      ) : (
                        <StaffRowActions userId={s.userId} isActive={s.isActive} roles={roles} />
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
