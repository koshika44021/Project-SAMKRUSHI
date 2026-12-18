'use client';

import {
  formatInr,
  MILK_BOTTLE_ML,
  milkSizeLabel,
  PHOTO_UPLOAD_RULES,
  rupeesToPaise,
} from '@samkrushi/shared';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import { Drawer } from '@/components/ui/client';
import { Icon } from '@/components/ui/icons';
import { SwitchMark } from '@/components/ui/marks';
import { Alert, buttonClass, cx, Field, inputClass, Note } from '@/components/ui/primitives';
import { ProductThumb } from '@/components/ui/product-thumb';
import { addMilkSize, saveMilkSize } from './actions';

type Errors = Record<string, string>;

/** "64" or "64.50" → paise; null when it isn't a rupee amount above zero. */
function paiseOf(text: string): number | null {
  try {
    const paise = text.trim() ? rupeesToPaise(text.trim()) : null;
    return paise !== null && paise > 0 ? paise : null;
  } catch {
    return null;
  }
}

/** A whole number from an input, or null. */
function wholeOf(text: string): number | null {
  return /^\d{1,7}$/.test(text.trim()) ? Number(text.trim()) : null;
}

function fieldErrors(result: { error: { fieldErrors?: { field: string; message: string }[] } }) {
  const found: Errors = {};
  for (const f of result.error.fieldErrors ?? []) found[f.field] = f.message;
  return found;
}

function ListedSwitch({ on, onChange }: { on: boolean; onChange: (value: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex w-full items-center gap-3 rounded-xl bg-surface px-3.5 py-3 text-left"
      data-testid="milk-listed"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold text-ink">Listed in the app</span>
        <span className="block text-xs text-ink-2">
          Hide to stop new bookings; booked days still go out
        </span>
      </span>
      <SwitchMark on={on} />
    </button>
  );
}

function DrawerFooter({
  formId,
  pending,
  label,
  onCancel,
}: {
  formId: string;
  pending: boolean;
  label: string;
  onCancel: () => void;
}) {
  return (
    <>
      <button type="button" className={buttonClass('secondary')} onClick={onCancel}>
        Cancel
      </button>
      <button
        type="submit"
        form={formId}
        disabled={pending}
        aria-busy={pending}
        className={buttonClass('primary')}
      >
        <Icon name="check" size={16} />
        {pending ? 'Saving…' : label}
      </button>
    </>
  );
}

export interface MilkSizeRow {
  skuId: string;
  label: string;
  pricePaise: number;
  dailyLimit: number | null;
  listed: boolean;
  version: number;
  booked: number;
}

/**
 * The pencil of a size (design m2-admin 12, "Edit · Fresh cow milk · 1 L"): the product
 * photo, price per bottle, daily limit and "Listed in the app", with a reason. The bottle
 * size is fixed; paid days keep the price they were booked at.
 */
export function EditMilkSizeButton({
  size,
  product,
  dateLabel,
}: {
  size: MilkSizeRow;
  product: { productId: string; name: string; imageKey: string | null };
  dateLabel: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [price, setPrice] = useState('');
  const [limit, setLimit] = useState('');
  const [listed, setListed] = useState(size.listed);
  const [reason, setReason] = useState('');
  const [photoName, setPhotoName] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const clear = (field: string) =>
    setErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  const [error, setError] = useState<string | null>(null);
  const formId = `milk-size-${size.skuId}`;
  const photoId = `${formId}-photo`;
  const newLimit = wholeOf(limit);

  const show = () => {
    setPrice((size.pricePaise / 100).toFixed(2));
    setLimit(size.dailyLimit === null ? '' : String(size.dailyLimit));
    setListed(size.listed);
    setReason('');
    setPhotoName(null);
    setErrors({});
    setError(null);
    setOpen(true);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const pricePaise = paiseOf(price);
    const found: Errors = {};
    if (pricePaise === null) found.pricePaise = 'Enter the price in ₹, for example 64 or 64.50';
    if (newLimit === null) found.dailyLimit = 'Enter the daily limit as a whole number of bottles';
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }
    const formData = new FormData();
    formData.set(
      'payload',
      JSON.stringify({
        skuId: size.skuId,
        productId: product.productId,
        expectedVersion: size.version,
        pricePaise,
        dailyLimit: newLimit,
        listed,
        reason,
      }),
    );
    const input = document.getElementById(photoId) as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (file) formData.set('photo', file);
    startTransition(async () => {
      const result = await saveMilkSize(formData);
      if (result.ok) {
        setOpen(false);
        router.refresh();
        return;
      }
      const found = fieldErrors(result);
      setErrors(found);
      setError(Object.keys(found).length ? null : result.error.message);
      router.refresh();
    });
  };

  return (
    <>
      <button
        type="button"
        aria-label={`Edit ${product.name} · ${size.label}`}
        className="flex size-8 items-center justify-center rounded-lg text-ink-2 hover:bg-surface hover:text-ink"
        onClick={show}
        data-testid="milk-size-edit"
      >
        <Icon name="pencil" size={16} />
      </button>
      <Drawer
        title={`Edit · ${product.name} · ${size.label}`}
        description="Changes are audited and need a reason."
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <DrawerFooter
            formId={formId}
            pending={pending}
            label="Save changes"
            onCancel={() => setOpen(false)}
          />
        }
      >
        <form id={formId} className="space-y-4 text-left" onSubmit={onSubmit}>
          <div className="flex items-center gap-3.5">
            <ProductThumb imageKey={product.imageKey} name={product.name} size={44} />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-semibold text-ink">Product photo</p>
              <p className="text-xs text-ink-3">
                {photoName
                  ? `New photo: ${photoName}`
                  : `Shown in the app · JPEG, PNG or WebP, up to ${PHOTO_UPLOAD_RULES.maxBytes / (1024 * 1024)} MB`}
              </p>
            </div>
            <label
              htmlFor={photoId}
              className={cx(buttonClass('secondary', undefined, 'sm'), 'cursor-pointer')}
            >
              <Icon name="upload" size={15} />
              Replace
            </label>
            <input
              id={photoId}
              type="file"
              className="sr-only"
              accept={PHOTO_UPLOAD_RULES.allowedMimeTypes.join(',')}
              onChange={(event) => {
                setPhotoName(event.target.files?.[0]?.name ?? null);
                clear('photo');
              }}
            />
          </div>
          {errors.photo ? (
            <p role="alert" className="text-[11.5px] font-medium text-brand-deep">
              {errors.photo}
            </p>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Price per bottle (₹)"
              htmlFor={`${formId}-price`}
              error={errors.pricePaise}
              required
            >
              <input
                id={`${formId}-price`}
                className={inputClass}
                inputMode="decimal"
                value={price}
                aria-invalid={errors.pricePaise ? true : undefined}
                onChange={(event) => {
                  setPrice(event.target.value);
                  clear('pricePaise');
                }}
              />
            </Field>
            <Field
              label="Bottle size"
              htmlFor={`${formId}-size`}
              hint="A bottle keeps its size; add a size instead."
            >
              <input
                id={`${formId}-size`}
                className={cx(inputClass, 'bg-surface text-ink-2')}
                value={size.label}
                readOnly
              />
            </Field>
          </div>
          <Field
            label="Daily limit (bottles)"
            htmlFor={`${formId}-limit`}
            error={errors.dailyLimit}
            hint={`Applies to dates still open for booking. ${dateLabel} already has ${size.booked} ${size.booked === 1 ? 'bottle' : 'bottles'} booked.`}
            required
          >
            <input
              id={`${formId}-limit`}
              className={inputClass}
              inputMode="numeric"
              value={limit}
              aria-invalid={errors.dailyLimit ? true : undefined}
              onChange={(event) => {
                setLimit(event.target.value);
                clear('dailyLimit');
              }}
            />
          </Field>
          {newLimit !== null && newLimit < size.booked ? (
            <Alert tone="warning">
              That is below the {size.booked} bottles booked for {dateLabel}. Booked days still go
              out; new bookings stop until bottles are free.
            </Alert>
          ) : null}
          <ListedSwitch on={listed} onChange={setListed} />
          <Field label="Reason" htmlFor={`${formId}-reason`} error={errors.reason} required>
            <input
              id={`${formId}-reason`}
              className={inputClass}
              value={reason}
              maxLength={500}
              placeholder="Why are you changing this?"
              aria-invalid={errors.reason ? true : undefined}
              onChange={(event) => {
                setReason(event.target.value);
                clear('reason');
              }}
            />
          </Field>
          <Note>Days that are already paid keep the price they were booked at.</Note>
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </form>
      </Drawer>
    </>
  );
}

const NEW_PRODUCT = 'new';

/**
 * "Add milk product" (design m2-admin 12): a bottle size of an existing milk product, or a
 * new milk product with its first size. The photo and nutrient values are added after, from
 * the size's pencil and Products & availability › Nutrition.
 */
export function AddMilkSizeButton({
  products,
}: {
  products: { productId: string; name: string; sizesMl: number[] }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [productId, setProductId] = useState<string>(NEW_PRODUCT);
  const [productName, setProductName] = useState('');
  const [volume, setVolume] = useState('');
  const [price, setPrice] = useState('');
  const [limit, setLimit] = useState('');
  const [listed, setListed] = useState(true);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const clear = (field: string) =>
    setErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  const [error, setError] = useState<string | null>(null);
  const formId = 'milk-size-add';
  const volumeMl = wholeOf(volume);

  const show = () => {
    setProductId(products[0]?.productId ?? NEW_PRODUCT);
    setProductName('');
    setVolume('');
    setPrice('');
    setLimit('');
    setListed(true);
    setReason('');
    setErrors({});
    setError(null);
    setOpen(true);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const pricePaise = paiseOf(price);
    const dailyLimit = wholeOf(limit);
    const found: Errors = {};
    if (volumeMl === null) found.volumeMl = 'Enter the bottle size in ml, for example 500';
    else if (
      products.find((product) => product.productId === productId)?.sizesMl.includes(volumeMl)
    ) {
      found.volumeMl = `This product already has a ${milkSizeLabel(volumeMl)} bottle`;
    }
    if (pricePaise === null) found.pricePaise = 'Enter the price in ₹, for example 64 or 64.50';
    if (dailyLimit === null)
      found.dailyLimit = 'Enter the daily limit as a whole number of bottles';
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }
    startTransition(async () => {
      const result = await addMilkSize({
        productId: productId === NEW_PRODUCT ? null : productId,
        productName: productId === NEW_PRODUCT ? productName : null,
        volumeMl,
        pricePaise,
        dailyLimit,
        listed,
        reason,
      });
      if (result.ok) {
        setOpen(false);
        router.refresh();
        return;
      }
      const found = fieldErrors(result);
      setErrors(found);
      setError(Object.keys(found).length ? null : result.error.message);
    });
  };

  return (
    <>
      <button
        type="button"
        className={buttonClass('secondary', undefined, 'sm')}
        onClick={show}
        data-testid="milk-size-add"
      >
        <Icon name="plus" size={15} />
        Add milk product
      </button>
      <Drawer
        title="Add milk product"
        description="A bottle size of a milk product, or a new milk product. Audited, with a reason."
        open={open}
        onClose={() => setOpen(false)}
        footer={
          <DrawerFooter
            formId={formId}
            pending={pending}
            label="Add bottle size"
            onCancel={() => setOpen(false)}
          />
        }
      >
        <form id={formId} className="space-y-4 text-left" onSubmit={onSubmit}>
          <Field label="Product" htmlFor={`${formId}-product`} error={errors.productId} required>
            <select
              id={`${formId}-product`}
              className={inputClass}
              value={productId}
              onChange={(event) => {
                setProductId(event.target.value);
                clear('productId');
                clear('volumeMl');
              }}
            >
              {products.map((product) => (
                <option key={product.productId} value={product.productId}>
                  {product.name}
                </option>
              ))}
              <option value={NEW_PRODUCT}>New milk product…</option>
            </select>
          </Field>
          {productId === NEW_PRODUCT ? (
            <Field
              label="Product name"
              htmlFor={`${formId}-name`}
              error={errors.productName}
              hint="As customers see it, for example Fresh buffalo milk"
              required
            >
              <input
                id={`${formId}-name`}
                className={inputClass}
                value={productName}
                maxLength={120}
                aria-invalid={errors.productName ? true : undefined}
                onChange={(event) => {
                  setProductName(event.target.value);
                  clear('productName');
                }}
              />
            </Field>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Bottle size (ml)"
              htmlFor={`${formId}-volume`}
              error={errors.volumeMl}
              hint={
                volumeMl !== null && volumeMl >= MILK_BOTTLE_ML.min
                  ? `${milkSizeLabel(volumeMl)} bottle`
                  : '500 ml to 2 L (decision 72)'
              }
              required
            >
              <input
                id={`${formId}-volume`}
                className={inputClass}
                inputMode="numeric"
                value={volume}
                placeholder="500"
                aria-invalid={errors.volumeMl ? true : undefined}
                onChange={(event) => {
                  setVolume(event.target.value);
                  clear('volumeMl');
                }}
              />
            </Field>
            <Field
              label="Price per bottle (₹)"
              htmlFor={`${formId}-price`}
              error={errors.pricePaise}
              required
            >
              <input
                id={`${formId}-price`}
                className={inputClass}
                inputMode="decimal"
                value={price}
                placeholder="0.00"
                aria-invalid={errors.pricePaise ? true : undefined}
                onChange={(event) => {
                  setPrice(event.target.value);
                  clear('pricePaise');
                }}
              />
            </Field>
          </div>
          <Field
            label="Daily limit (bottles)"
            htmlFor={`${formId}-limit`}
            error={errors.dailyLimit}
            hint="Bottles of this size for each delivery date, all areas together"
            required
          >
            <input
              id={`${formId}-limit`}
              className={inputClass}
              inputMode="numeric"
              value={limit}
              aria-invalid={errors.dailyLimit ? true : undefined}
              onChange={(event) => {
                setLimit(event.target.value);
                clear('dailyLimit');
              }}
            />
          </Field>
          <ListedSwitch on={listed} onChange={setListed} />
          <Field label="Reason" htmlFor={`${formId}-reason`} error={errors.reason} required>
            <input
              id={`${formId}-reason`}
              className={inputClass}
              value={reason}
              maxLength={500}
              placeholder="Why are you adding this?"
              aria-invalid={errors.reason ? true : undefined}
              onChange={(event) => {
                setReason(event.target.value);
                clear('reason');
              }}
            />
          </Field>
          {(() => {
            const pricePaise = paiseOf(price);
            return volumeMl !== null && pricePaise !== null ? (
              <Note>
                Customers will see {milkSizeLabel(volumeMl)} at {formatInr(pricePaise)} a bottle.
                Add the photo from the size&apos;s pencil, and the nutrient values and bottle weight
                in Products &amp; availability › Nutrition.
              </Note>
            ) : null;
          })()}
          {error ? <Alert tone="danger">{error}</Alert> : null}
        </form>
      </Drawer>
    </>
  );
}
