import { z } from 'zod';

/**
 * Platform roles (master §3, ADR-0005). These mirror `public.app_role`.
 * The helpers below drive UI visibility ONLY — the database and server
 * operations enforce authorization (ADR-0011).
 */
export const APP_ROLES = [
  'customer',
  'super_admin',
  'operations_admin',
  'finance_admin',
  'dispatch_admin',
  'support_agent',
  'rider',
  'viewer',
] as const;
export const appRoleSchema = z.enum(APP_ROLES);
export type AppRole = z.infer<typeof appRoleSchema>;

export const STAFF_ROLES = APP_ROLES.filter(
  (role): role is Exclude<AppRole, 'customer'> => role !== 'customer',
);
export type StaffRole = (typeof STAFF_ROLES)[number];
export const staffRoleSchema = z.enum(STAFF_ROLES as [StaffRole, ...StaffRole[]]);

export const ROLE_LABELS: Record<AppRole, string> = {
  customer: 'Customer',
  super_admin: 'Super admin',
  operations_admin: 'Operations',
  finance_admin: 'Finance',
  dispatch_admin: 'Dispatch',
  support_agent: 'Support',
  rider: 'Rider',
  viewer: 'Viewer (read-only)',
};

const DASHBOARD_ROLES: readonly AppRole[] = [
  'super_admin',
  'operations_admin',
  'finance_admin',
  'dispatch_admin',
  'support_agent',
  'viewer',
];

const hasAny = (roles: readonly AppRole[], allowed: readonly AppRole[]): boolean =>
  roles.some((role) => allowed.includes(role));

/** UI capability map for the MVP (WEB_ADMIN §3). Mirrors the DB role checks. */
export const capabilities = {
  useDashboard: (roles: readonly AppRole[]) => hasAny(roles, DASHBOARD_ROLES),
  viewFarmers: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'finance_admin', 'viewer']),
  manageFarmers: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin', 'operations_admin']),
  viewFarmerPhotos: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'finance_admin']),
  viewSupply: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'viewer']),
  manageSupply: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin', 'operations_admin']),
  viewCatalog: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'finance_admin', 'support_agent', 'viewer']),
  /** Nutrient values and size weights (ADR-0020 §7): the admin nutrition RPCs. */
  manageNutrition: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin']),
  /** Procurement, receiving, batches, exceptions (ADR-0012): finance reads costs. */
  viewInventory: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'finance_admin']),
  manageInventory: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin']),
  /** Orders (ADR-0014): customer PII, so no viewer. Cancellation: ops/super. */
  viewOrders: (roles: readonly AppRole[]) =>
    hasAny(roles, [
      'super_admin',
      'operations_admin',
      'finance_admin',
      'support_agent',
      'dispatch_admin',
    ]),
  /** Picking & packing (ADR-0015): ops/super act, viewer reads the queue. */
  viewPicking: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'viewer']),
  managePicking: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin', 'operations_admin']),
  /** Milk (ADR-0022 §9): ops/super change milk; the viewer reads counts (no customer data). */
  viewMilk: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'viewer']),
  manageMilk: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin', 'operations_admin']),
  /** Dispatch board (customer addresses, so no viewer). */
  viewDispatch: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'dispatch_admin']),
  manageDispatch: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'dispatch_admin']),
  /** Rider route (/rider). */
  rider: (roles: readonly AppRole[]) => hasAny(roles, ['rider']),
  manageOrders: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin', 'operations_admin']),
  /** Payments, provider events, refunds, payment exceptions: finance/super. */
  managePayments: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin', 'finance_admin']),
  manageCheckoutSettings: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin']),
  /** Support inbox and account deletion requests (ADR-0016). */
  workSupport: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin', 'support_agent']),
  /** Delivery slots, service zones and pausing deliveries (ADR-0018 §8). */
  manageDeliverySettings: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin']),
  /** Settings › Packs and Nutrition targets (ADR-0021): the pack and targets RPCs. */
  managePackSettings: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin']),
  /** Customers list and detail (ADR-0018 §5): personal data, so no viewer, dispatch or rider. */
  viewCustomers: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'finance_admin', 'support_agent']),
  /** COD reconciliation: finance/super record; dispatch reads. */
  viewCod: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'finance_admin', 'dispatch_admin']),
  manageCod: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin', 'finance_admin']),
  /** Finance reports and expenses (ADR-0017): finance/super. */
  viewReports: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin', 'finance_admin']),
  manageExpenses: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin', 'finance_admin']),
  /** System health (decision 56). */
  viewSystemHealth: (roles: readonly AppRole[]) =>
    hasAny(roles, ['super_admin', 'operations_admin', 'finance_admin']),
  /** Publishing legal/policy text (decision 55). */
  managePolicies: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin']),
  manageStaff: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin']),
  viewAudit: (roles: readonly AppRole[]) => hasAny(roles, ['super_admin']),
} as const;
export type Capability = keyof typeof capabilities;
