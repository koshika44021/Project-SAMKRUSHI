import { capabilities, formatBusinessDate, ROLE_LABELS, toBusinessDate } from '@samkrushi/shared';
import Image from 'next/image';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { Icon } from '@/components/ui/icons';
import { Avatar } from '@/components/ui/primitives';
import { requireStaff } from '@/lib/auth/session';
import { techSupportPhone } from '@/lib/env';
import { loadAttention } from '@/lib/server/attention';
import { signOut } from '../(auth)/login/actions';
import { AttentionProvider } from './_notifications/attention-provider';
import { NotificationsBell } from './_notifications/notifications-bell';
import { GlobalSearch } from './_search/global-search';
import { HelpButton } from './help-button';
import { type NavGroup, type NavItem, NavLinks } from './nav-links';
import { ShellFrame } from './shell-frame';

/**
 * Dashboard shell (WEB_ADMIN §2, §4; ADR-0018 §3): grouped, role-aware navigation with count
 * badges, the current Asia/Kolkata business date from SERVER time, the notifications bell,
 * help, and the staff card with sign-out.
 * Navigation visibility is convenience only — every query/RPC re-checks roles.
 */
export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await requireStaff();
  // Riders use the restricted rider route only (WEB_ADMIN §14).
  if (!capabilities.useDashboard(session.roles)) redirect('/rider');
  const roles = session.roles;
  const businessDate = toBusinessDate(new Date());
  // First list for the bell and the sidebar counts; the bell polls for newer ones.
  const attention = await loadAttention();

  type Entry = NavItem & { visible: boolean };
  const groups: { label: string | null; items: Entry[] }[] = [
    {
      label: null,
      items: [
        {
          href: '/overview',
          label: 'Overview',
          icon: 'dash',
          visible: capabilities.useDashboard(roles),
        },
      ],
    },
    {
      label: 'Catalog & supply',
      items: [
        {
          href: '/farmers',
          label: 'Farmers',
          icon: 'sprout',
          visible: capabilities.viewFarmers(roles),
        },
        {
          href: '/availability',
          label: 'Products & availability',
          icon: 'leaf',
          visible: capabilities.viewSupply(roles) || capabilities.viewCatalog(roles),
        },
      ],
    },
    {
      label: 'Operations',
      items: [
        {
          href: '/procurement',
          label: 'Procurement',
          icon: 'clipboard',
          visible: capabilities.viewInventory(roles),
        },
        {
          href: '/receiving',
          label: 'Receiving & quality',
          icon: 'clipboardCheck',
          visible: capabilities.viewInventory(roles),
        },
        {
          href: '/inventory',
          label: 'Inventory & batches',
          icon: 'layers',
          visible: capabilities.viewInventory(roles),
        },
        {
          href: '/exceptions',
          label: 'Exceptions',
          icon: 'alert',
          countKey: 'operations_exception',
          visible: capabilities.viewInventory(roles),
        },
      ],
    },
    {
      label: 'Orders',
      items: [
        {
          href: '/orders',
          label: 'Orders',
          icon: 'cart',
          countKey: 'cancellation_request',
          visible: capabilities.viewOrders(roles),
        },
        {
          href: '/milk',
          label: 'Milk',
          icon: 'milk',
          visible: capabilities.viewMilk(roles),
        },
        {
          href: '/picking',
          label: 'Picking & packing',
          icon: 'package',
          visible: capabilities.viewPicking(roles),
        },
        {
          href: '/dispatch',
          label: 'Dispatch',
          icon: 'truck',
          visible: capabilities.viewDispatch(roles),
        },
      ],
    },
    {
      label: 'Customers',
      items: [
        {
          // Account deletions is a tab of Customers (ADR-0018 §3); its count shows here.
          href: capabilities.viewCustomers(roles) ? '/customers' : '/account-deletions',
          label: 'Customers',
          icon: 'user',
          match: ['/customers', '/account-deletions'],
          countKey: 'deletion_request',
          visible: capabilities.viewCustomers(roles) || capabilities.workSupport(roles),
        },
        {
          href: '/support',
          label: 'Support',
          icon: 'inbox',
          countKey: 'support_ticket',
          visible: capabilities.workSupport(roles),
        },
      ],
    },
    {
      label: 'Finance',
      items: [
        {
          // The hub opens on its first tab the caller's roles may see (section-tabs.tsx).
          href: capabilities.managePayments(roles) ? '/payments' : '/cod',
          label: 'Payments & refunds',
          icon: 'wallet',
          match: ['/payments', '/payment-exceptions', '/cod'],
          visible: capabilities.managePayments(roles) || capabilities.viewCod(roles),
        },
        {
          href: '/reports',
          label: 'Reports',
          icon: 'chart',
          visible: capabilities.viewReports(roles),
        },
      ],
    },
    {
      label: 'Admin',
      items: [
        {
          href: '/staff',
          label: 'Staff & roles',
          icon: 'shield',
          visible: capabilities.manageStaff(roles),
        },
        {
          href: '/audit',
          label: 'Audit history',
          icon: 'history',
          visible: capabilities.viewAudit(roles),
        },
        {
          href: '/system-health',
          label: 'System health',
          icon: 'activity',
          countKey: 'system_health',
          visible: capabilities.viewSystemHealth(roles),
        },
        {
          // The first settings section the caller's roles may open (settings/layout.tsx).
          href: capabilities.manageCheckoutSettings(roles)
            ? '/settings/store'
            : capabilities.manageDeliverySettings(roles)
              ? '/settings/zones'
              : capabilities.managePackSettings(roles)
                ? '/settings/packs'
                : '/settings/policies',
          label: 'Settings',
          icon: 'settings',
          match: ['/settings'],
          visible:
            capabilities.manageCheckoutSettings(roles) ||
            capabilities.manageDeliverySettings(roles) ||
            capabilities.managePackSettings(roles) ||
            capabilities.managePolicies(roles),
        },
      ],
    },
  ];

  const nav: NavGroup[] = groups
    .map((group) => ({
      label: group.label,
      items: group.items
        .filter((item) => item.visible)
        .map(({ href, label, icon, match, countKey }) => ({ href, label, icon, match, countKey })),
    }))
    .filter((group) => group.items.length > 0);

  const sidebar = (
    <>
      <div className="flex h-[68px] shrink-0 items-center gap-2.5 border-b border-line px-[22px]">
        <Link href="/overview" className="shrink-0">
          <Image
            src="/brand/samkrushi-logo-color.png"
            alt="SAMKRUSHI"
            width={132}
            height={36}
            priority
          />
        </Link>
        <span className="rounded-md bg-tint px-[7px] py-[3px] text-[10px] font-semibold tracking-[1px] text-brand-deep">
          ADMIN
        </span>
      </div>
      <NavLinks groups={nav} />
      <div className="flex items-center gap-2.5 border-t border-line px-4 py-3.5">
        <Avatar name={session.fullName} tone="dark" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold" data-testid="staff-name">
            {session.fullName}
          </p>
          <p className="truncate text-[11.5px] text-ink-3">
            {roles.map((role) => ROLE_LABELS[role]).join(', ')}
          </p>
        </div>
        <form action={signOut}>
          <button
            type="submit"
            aria-label="Sign out"
            title="Sign out"
            className="flex size-9 items-center justify-center rounded-[10px] text-ink-2 hover:bg-surface hover:text-ink"
          >
            <Icon name="logout" size={18} />
          </button>
        </form>
      </div>
    </>
  );

  const header = (
    <div className="flex min-w-0 flex-1 items-center gap-3.5">
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-3.5">
        <div className="flex h-10 items-center gap-2 rounded-xl border border-brand/40 bg-tint px-3.5 text-[12.5px]">
          <Icon name="calendar" size={16} className="text-brand-deep" />
          <span className="hidden text-ink-2 sm:inline">Business date</span>
          <time
            dateTime={businessDate}
            data-testid="header-business-date"
            className="font-semibold"
          >
            {formatBusinessDate(businessDate)}
          </time>
          <span className="text-ink-3">IST</span>
        </div>
        <NotificationsBell />
        <HelpButton phone={techSupportPhone()} />
      </div>
    </div>
  );

  return (
    <AttentionProvider initial={attention}>
      <ShellFrame sidebar={sidebar} header={header}>
        {children}
      </ShellFrame>
    </AttentionProvider>
  );
}
