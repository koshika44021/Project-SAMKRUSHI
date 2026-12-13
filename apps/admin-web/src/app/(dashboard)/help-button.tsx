'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui/icons';
import { buttonClass } from '@/components/ui/primitives';

/** "+919999999992" → "+91 99999 99992" (Indian mobile numbers); other numbers stay as given. */
function formatPhone(e164: string): string {
  const india = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return india ? `+91 ${india[1]} ${india[2]}` : e164;
}

/**
 * Header help button (decision 94): shows the tech support contact with call and WhatsApp
 * links. The number comes from TECH_SUPPORT_PHONE; without it the panel says it isn't set.
 */
export function HelpButton({ phone }: { phone: string | null }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Help"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
        className="flex size-10 items-center justify-center rounded-xl border border-line bg-white text-ink hover:bg-surface"
      >
        <Icon name="help" size={18} />
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Tech support"
          className="absolute top-[60px] right-0 z-30 w-[300px] rounded-2xl border border-line bg-white p-4 shadow-[0_20px_50px_rgba(0,0,0,0.15)]"
        >
          <p className="text-[15px] font-semibold text-ink">Need help?</p>
          <p className="mt-0.5 text-[12.5px] text-ink-2">
            Contact SAMKRUSHI tech support for problems with the dashboard.
          </p>
          {phone ? (
            <>
              <p className="mt-3 flex items-center gap-2 text-[15px] font-semibold tabular-nums">
                <Icon name="phone" size={16} className="text-brand-deep" />
                <span data-testid="tech-support-phone">{formatPhone(phone)}</span>
              </p>
              <div className="mt-3 flex gap-2">
                <a href={`tel:${phone}`} className={buttonClass('secondary', 'flex-1', 'sm')}>
                  Call
                </a>
                <a
                  href={`https://wa.me/${phone.replace(/\D/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass('primary', 'flex-1', 'sm')}
                >
                  WhatsApp
                </a>
              </div>
            </>
          ) : (
            <p className="mt-3 text-[12.5px] text-ink-3">
              The tech support contact isn&apos;t set yet.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
