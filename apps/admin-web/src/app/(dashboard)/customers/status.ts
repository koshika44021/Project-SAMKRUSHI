import type { CustomerStatus } from '@/lib/server/rpc-schemas';

export const CUSTOMER_STATUS_LABELS: Record<CustomerStatus, string> = {
  active: 'Active',
  deletion_requested: 'Deletion requested',
  deleted: 'Deleted',
};

/** Design pills: Active = ok, Deletion requested = warn, Deleted = dk. */
export const CUSTOMER_STATUS_TONES: Record<CustomerStatus, 'success' | 'warning' | 'danger'> = {
  active: 'success',
  deletion_requested: 'warning',
  deleted: 'danger',
};

/** Name to show: anonymised customers have none, and new ones may not have set it yet. */
export function customerName(c: { name: string | null; status: CustomerStatus }): string {
  if (c.name) return c.name;
  return c.status === 'deleted' ? 'Deleted customer' : 'Name not given';
}
