'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Icon } from './icons';
import { buttonClass, cx } from './primitives';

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
  // An id from the title would contain spaces, which split aria-labelledby into several ids.
  const titleId = useId();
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
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        className="m-auto w-full max-w-[520px] rounded-[20px] p-0 shadow-[0_30px_80px_rgba(0,0,0,0.25)] backdrop:bg-black/40"
      >
        <div className="p-6">
          <h2 id={titleId} className="text-lg font-semibold text-ink">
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
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-0 ml-auto h-full max-h-none w-full max-w-[480px] p-0 text-left font-normal shadow-[-20px_0_50px_rgba(0,0,0,0.15)] backdrop:bg-black/40"
    >
      {open ? (
        <div className="flex h-full flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-semibold text-ink">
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

/**
 * A one-time code in separate boxes (m2 designs: delete account, rider delivery code). One real
 * input lies over the boxes, so typing, paste, SMS autofill (`one-time-code`) and screen readers
 * work as with a plain field. There are `length` boxes, more while a longer code is typed (up to
 * `maxLength`). `highlight`: `next` outlines the box for the next digit while the field has focus
 * (delete account); `empty` outlines every empty box (rider).
 */
export function CodeInput({
  id,
  value,
  onChange,
  length,
  maxLength = length,
  size = 'md',
  highlight = 'next',
  describedBy,
  testId,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  length: number;
  maxLength?: number;
  size?: 'md' | 'lg';
  highlight?: 'next' | 'empty';
  describedBy?: string;
  testId?: string;
}) {
  const [focused, setFocused] = useState(false);
  const boxes = Math.min(Math.max(length, value.length), maxLength);
  const next = Math.min(value.length, boxes - 1);
  return (
    <div className="relative inline-flex max-w-full gap-2.5">
      {Array.from({ length: boxes }, (_, index) => {
        const digit = value[index] ?? '';
        const outlined = highlight === 'empty' ? !digit : focused && index === next;
        return (
          <span
            key={index}
            aria-hidden="true"
            className={cx(
              'flex shrink-0 items-center justify-center font-bold text-ink',
              size === 'lg'
                ? 'h-[62px] w-14 rounded-[14px] text-[26px]'
                : 'h-[54px] w-12 rounded-xl text-[22px]',
              outlined ? 'border-2 border-brand' : 'border-[1.5px] border-ink/18',
              focused && index === next && 'ring-4 ring-brand/15',
            )}
          >
            {digit}
          </span>
        );
      })}
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, maxLength))}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-describedby={describedBy}
        data-testid={testId}
        className="absolute inset-0 size-full cursor-text text-base opacity-0"
      />
    </div>
  );
}

/**
 * Seconds left of `seconds`, counted on this device from when the component mounted, so a wrong
 * device clock doesn't matter. Remount (a new `key`) to start again.
 */
export function useCountdown(seconds: number): number {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (seconds <= 0) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, seconds - Math.floor((Date.now() - started) / 1000));
      setLeft(remaining);
      if (remaining === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [seconds]);
  return left;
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
