'use client';

import { Icon } from '@/components/ui/icons';
import { buttonClass } from '@/components/ui/primitives';

/** Opens the browser's print dialog for the labels or the pick list. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className={buttonClass('primary')} onClick={() => window.print()}>
      <Icon name="printer" size={17} />
      {label}
    </button>
  );
}
