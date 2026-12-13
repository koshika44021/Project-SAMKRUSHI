import { capabilities } from '@samkrushi/shared';
import type { ReactNode } from 'react';
import { requireStaff } from '@/lib/auth/session';
import { type SettingsItem, SettingsShell } from './settings-shell';

/**
 * Settings sections in the design's order (ADR-0018 §3). Each page re-checks its own role;
 * the database checks again on every change. Packs (M2-5) and Nutrition targets (M2-4) join
 * later.
 */
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const { roles } = await requireStaff();
  const sections: (SettingsItem & { visible: boolean })[] = [
    {
      href: '/settings/store',
      label: 'Store & contacts',
      icon: 'inbox',
      visible: capabilities.manageCheckoutSettings(roles),
    },
    {
      href: '/settings/zones',
      label: 'Service zones & PINs',
      icon: 'pin',
      visible: capabilities.manageDeliverySettings(roles),
    },
    {
      href: '/settings/slots',
      label: 'Delivery slots',
      icon: 'clock',
      visible: capabilities.manageDeliverySettings(roles),
    },
    {
      href: '/settings/checkout',
      label: 'Fees & limits',
      icon: 'wallet',
      visible: capabilities.manageCheckoutSettings(roles),
    },
    {
      href: '/settings/policies',
      label: 'Policies',
      icon: 'file',
      visible: capabilities.managePolicies(roles),
    },
    {
      href: '/settings/pause',
      label: 'Pause deliveries',
      icon: 'pause',
      visible: capabilities.manageDeliverySettings(roles),
    },
  ];
  const items = sections
    .filter((section) => section.visible)
    .map(({ href, label, icon }) => ({ href, label, icon }));
  return <SettingsShell items={items}>{children}</SettingsShell>;
}
