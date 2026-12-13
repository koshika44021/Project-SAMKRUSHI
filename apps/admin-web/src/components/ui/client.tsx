'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Icon } from './icons';
import { buttonClass } from './primitives';

/** Confirmation dialog for destructive / high-impact actions (WEB_ADMIN §4); design `.modal`. */
export function ConfirmDialog({
  triggerLabel,
  triggerVariant = 'secondary',
  title,
  children,
  open: controlledOpen,
  onOpenChange,
}: {
  triggerLabel: string;
  triggerVariant?: 'primary' | 'secondary' | 'danger';
  title: string;
  children: (close: () => void) => ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (value: boolean) => {
    onOpenChange?.(value);
    setUncontrolledOpen(value);
  };

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <>
      <button type="button" className={buttonClass(triggerVariant)} onClick={() => setOpen(true)}>
        {triggerLabel}
      </button>
      <dialog
        ref={ref}
        aria-labelledby={`${title}-title`}
        onClose={() => setOpen(false)}
        className="m-auto w-full max-w-[520px] rounded-[20px] p-0 shadow-[0_30px_80px_rgba(0,0,0,0.25)] backdrop:bg-black/40"
      >
        <div className="p-6">
          <h2 id={`${title}-title`} className="text-lg font-semibold text-ink">
            {title}
          </h2>
          <div className="mt-3">{open ? children(() => setOpen(false)) : null}</div>
        </div>
      </dialog>
    </>
  );
}

/**
 * Side drawer (design `.drawer`, 480 px from the right) on the native <dialog>, so focus is
 * trapped and Esc closes it. The body renders only while open.
 */
export function Drawer({
  title,
  description,
  open,
  onClose,
  footer,
  children,
}: {
  title: string;
  description?: ReactNode;
  open: boolean;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${title}-drawer-title`}
      onClose={onClose}
      className="m-0 ml-auto h-full max-h-none w-full max-w-[480px] p-0 shadow-[-20px_0_50px_rgba(0,0,0,0.15)] backdrop:bg-black/40"
    >
      {open ? (
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
            <div className="min-w-0">
              <h2 id={`${title}-drawer-title`} className="text-lg font-semibold text-ink">
                {title}
              </h2>
              {description ? (
                <div className="mt-0.5 text-[12.5px] text-ink-2">{description}</div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex size-9 items-center justify-center rounded-[10px] text-ink-2 hover:bg-surface"
            >
              <Icon name="x" size={18} />
            </button>
          </div>
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">{children}</div>
          {footer ? (
            <div className="flex justify-end gap-2.5 border-t border-line px-6 py-4">{footer}</div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}

/** Submit button that prevents duplicate submits while pending. */
export function SubmitButton({
  pending,
  children,
  variant = 'primary',
}: {
  pending: boolean;
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger';
}) {
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={buttonClass(variant)}>
      {pending ? 'Saving…' : children}
    </button>
  );
}
