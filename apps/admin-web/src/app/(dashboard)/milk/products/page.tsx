import { capabilities, formatInr, milkBookedPercent } from '@samkrushi/shared';
import type { Metadata } from 'next';
import {
  Alert,
  Badge,
  Card,
  EmptyState,
  Note,
  PageHeader,
  ProgressBar,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { ProductThumb } from '@/components/ui/product-thumb';
import { requireCapability } from '@/lib/auth/session';
import { formatBusinessDay } from '@/lib/format';
import { type MilkSizes, milkSizesSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { MILK_DESCRIPTION, MilkTabs } from '../../section-tabs';
import { AddMilkSizeButton, EditMilkSizeButton } from './milk-forms';

export const metadata: Metadata = { title: 'Milk · Products & limits' };

type Product = MilkSizes['products'][number];

/** "IFCT · Milk, whole, Cow" for approved IFCT values, else the state of the values. */
function NutritionPill({ nutrition }: { nutrition: Product['nutrition'] }) {
  if (!nutrition) return <Badge tone="neutral">No values yet</Badge>;
  if (nutrition.status !== 'approved') return <Badge tone="warning">Draft</Badge>;
  return (
    <Badge tone="neutral" dot={false}>
      {nutrition.source === 'ifct_2017' ? `IFCT · ${nutrition.ifctName ?? 'food'}` : 'Label values'}
    </Badge>
  );
}

/**
 * Milk › Products & limits (ADR-0022 §2; design m2-admin 12): every bottle size with its
 * price, daily limit for all zones together and the bottles booked for the first open date.
 * super_admin and operations change the price, photo, limit and "Listed in the app", and
 * add sizes or milk products, each with a reason; the viewer reads.
 */
export default async function MilkProductsPage() {
  const session = await requireCapability('viewMilk');
  const canManage = capabilities.manageMilk(session.roles);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_list_milk_sizes', {});
  const parsed = milkSizesSchema.safeParse(data);
  const list = !error && parsed.success ? parsed.data : null;
  const rows = (list?.products ?? []).flatMap((product) =>
    product.sizes.map((size) => ({ product, size })),
  );
  const dateLabel = list ? formatBusinessDay(list.date) : '';

  return (
    <>
      <PageHeader
        title="Milk"
        breadcrumb={[{ label: 'Orders' }, { label: 'Milk' }]}
        description={MILK_DESCRIPTION}
      />
      {!list ? (
        <Alert tone="danger">Milk products could not be loaded. Please try again.</Alert>
      ) : (
        <Card flush testId="milk-products">
          <MilkTabs active="products" sizes={rows.length} />
          {rows.length === 0 ? (
            <div className="p-4">
              <EmptyState title="No milk products yet">
                {canManage
                  ? 'Add a milk product with its first bottle size.'
                  : 'Operations add milk products here.'}
              </EmptyState>
            </div>
          ) : (
            <Table bare caption="Milk bottle sizes">
              <thead>
                <tr>
                  <Th>Product</Th>
                  <Th className="text-right">Price</Th>
                  <Th className="text-right">Daily limit</Th>
                  <Th>Booked for {dateLabel}</Th>
                  <Th>Nutrition</Th>
                  <Th>Status</Th>
                  <Th>
                    <span className="sr-only">Edit</span>
                  </Th>
                </tr>
              </thead>
              <tbody data-testid="milk-sizes">
                {rows.map(({ product, size }) => {
                  const percent = milkBookedPercent(size.booked, size.dailyLimit);
                  const listed = size.listed && product.listed;
                  return (
                    <tr key={size.skuId} data-testid={`milk-size-${size.skuCode}`}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <ProductThumb imageKey={product.imageKey} name={product.name} />
                          <div className="min-w-0">
                            <p className="font-semibold">
                              {product.name} · {size.label}
                            </p>
                            <p className="text-xs text-ink-3">
                              {product.description ?? product.productCode}
                            </p>
                          </div>
                        </div>
                      </Td>
                      <Td className="text-right font-semibold tabular-nums">
                        {formatInr(size.pricePaise)}
                      </Td>
                      <Td className="text-right tabular-nums">
                        <span data-testid="milk-limit">{size.dailyLimit ?? '—'}</span>
                      </Td>
                      <Td className="min-w-[170px]">
                        <div className="flex items-center gap-2.5">
                          <div className="w-[110px]">
                            <ProgressBar
                              value={percent}
                              label={`${size.booked} of ${size.dailyLimit ?? 0} bottles booked for ${dateLabel}`}
                            />
                          </div>
                          <span className="text-[12.5px] font-semibold tabular-nums">
                            {size.booked}
                          </span>
                          {percent >= 90 && size.dailyLimit ? (
                            <Badge tone="warning" dot={false}>
                              Almost full
                            </Badge>
                          ) : null}
                        </div>
                      </Td>
                      <Td>
                        <NutritionPill nutrition={product.nutrition} />
                      </Td>
                      <Td>
                        {listed ? (
                          <Badge tone="success">Listed</Badge>
                        ) : (
                          <Badge tone="neutral">Hidden</Badge>
                        )}
                      </Td>
                      <Td className="w-12 text-right">
                        {canManage ? (
                          <EditMilkSizeButton
                            size={{
                              skuId: size.skuId,
                              label: size.label,
                              pricePaise: size.pricePaise,
                              dailyLimit: size.dailyLimit,
                              listed: size.listed,
                              version: size.version,
                              booked: size.booked,
                            }}
                            product={{
                              productId: product.productId,
                              name: product.name,
                              imageKey: product.imageKey,
                            }}
                            dateLabel={dateLabel}
                          />
                        ) : null}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
          {canManage ? (
            <div className="border-t border-line px-4 py-3.5">
              <AddMilkSizeButton
                products={list.products.map((product) => ({
                  productId: product.productId,
                  name: product.name,
                  sizesMl: product.sizes.map((size) => size.volumeMl),
                }))}
              />
            </div>
          ) : null}
        </Card>
      )}
      <div className="mt-4">
        <Note>
          Milk types, bottle sizes, prices and the dairy supplier are open decisions; products
          marked DEV are placeholders. IFCT 2017 has only whole cow and buffalo milk, so toned milk
          or curd would use the dairy&apos;s label values (Products &amp; availability › Nutrition).
        </Note>
      </div>
    </>
  );
}
