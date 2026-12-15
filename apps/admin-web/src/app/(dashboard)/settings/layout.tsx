import { capabilities } from '@samkrushi/shared';
import type { ReactNode } from 'react';
import { requireStaff } from '@/lib/auth/session';
import { type SettingsItem, SettingsShell } from './settings-shell';

/**
 * Settings sections in the design's order (ADR-0018 §3; design m2-admin 28). Each page
 * re-checks its own role; the database checks again on every change.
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
      href: '/settings/packs',
      label: 'Packs',
      icon: 'package',
      isNew: true,
      visible: capabilities.managePackSettings(roles),
    },
    {
      href: '/settings/nutrition',
      label: 'Nutrition targets',
      icon: 'sparkles',
      isNew: true,
      visible: capabilities.managePackSettings(roles),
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
    .map(({ href, label, icon, isNew }) => ({ href, label, icon, ...(isNew ? { isNew } : {}) }));
  return <SettingsShell items={items}>{children}</SettingsShell>;
}
