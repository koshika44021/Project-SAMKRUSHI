-- =============================================================================
-- Phase 9 — finance reports and operating expenses (ADR-0017, decisions 53–54).
--
-- Definitions (prototype, confirm with the accountant):
--   * A sale counts on the IST date the order was delivered (delivered orders).
--   * Items sold = order items less items not available at packing.
--   * Net sales = items sold − discounts + delivery fees (+ tax when prices
--     exclude it) − processed refunds on those orders other than the
--     short-pack refunds (already deducted as items not available).
--   * Product cost = packed stock (sale movements) × the batch unit cost (the
--     PO's agreed cost per base unit). Batches without a cost are counted as
--     "cost missing" and never estimated.
--   * Estimated contribution = net sales − product cost − expenses recorded
--     for that day.
-- All report RPCs are read-only and limited to finance_admin and super_admin.
-- =============================================================================

create type public.expense_category as enum ('packaging', 'labour', 'delivery', 'gateway_fees', 'other');

create table public.operating_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null,
  category public.expense_category not null,
  amount_paise bigint not null check (amount_paise <> 0 and abs(amount_paise) <= 100000000000),
  note text check (note is null or char_length(note) <= 500),
  created_by uuid not null references auth.users (id),
  request_id text check (request_id is null or char_length(request_id) <= 128),
  created_at timestamptz not null default now(),
  -- A correction (negative amount) must say why.
  constraint operating_expenses_correction_note check (amount_paise > 0 or char_length(btrim(coalesce(note, ''))) >= 3)
);
comment on table public.operating_expenses is
  'Daily operating expense totals recorded by finance (decision 54). Append-only: corrections are negative rows with a note.';
create index operating_expenses_date_idx on public.operating_expenses (expense_date, category);

create trigger operating_expenses_no_update before update on public.operating_expenses
  for each row execute function private.forbid_update();
create trigger operating_expenses_no_delete before delete on public.operating_expenses
  for each row execute function private.forbid_delete();
create trigger operating_expenses_no_truncate before truncate on public.operating_expenses
  for each statement execute function private.forbid_truncate();
create trigger operating_expenses_audit after insert or update or delete on public.operating_expenses
  for each row execute function private.audit_row_change('id');

alter table public.operating_expenses enable row level security;
revoke all on public.operating_expenses from anon, authenticated;
grant select on public.operating_expenses to authenticated;
grant select, insert on public.operating_expenses to service_role;
create policy operating_expenses_select on public.operating_expenses for select to authenticated
  using ((select private.can_read_payments()));

-- Report reads join on the delivery timestamp.
create index orders_delivered_idx on public.orders (delivered_at) where status = 'delivered';
create index inventory_movements_reference_idx on public.inventory_movements (reference_type, reference_id)
  where reference_id is not null;

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create function private.require_report_reader()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['super_admin', 'finance_admin']::public.app_role[]) then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
end;
$$;

create function private.check_report_range(p_from date, p_to date)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Choose a valid date range' using errcode = 'PT422', detail = 'from';
  end if;
  if p_to - p_from > 366 then
    raise exception 'Choose a range of one year or less' using errcode = 'PT422', detail = 'to';
  end if;
end;
$$;

create function private.ist_date(p_at timestamptz)
returns date
language sql
immutable
set search_path = ''
as $$
  select (p_at at time zone 'Asia/Kolkata')::date;
$$;

-- Delivered orders whose IST delivery date falls in the range, with their
-- money split and product cost (sale movements × batch cost).
create function private.report_delivered_orders(p_from date, p_to date)
returns table (
  order_id uuid,
  user_id uuid,
  sale_date date,
  items_paise bigint,
  discount_paise bigint,
  delivery_fee_paise bigint,
  tax_paise bigint,
  refunds_paise bigint,
  net_paise bigint,
  cost_paise bigint,
  cost_missing_lines bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with delivered as (
    select o.id, o.user_id, private.ist_date(o.delivered_at) as sale_date,
           o.subtotal_paise - o.fulfilment_adjustment_paise as items_paise,
           o.discount_paise, o.delivery_fee_paise,
           case when o.tax_mode = 'exclusive' then o.tax_paise else 0 end as tax_paise
      from public.orders o
     where o.status = 'delivered' and o.delivered_at is not null
       and o.delivered_at >= (p_from::timestamp at time zone 'Asia/Kolkata')
       and o.delivered_at < ((p_to + 1)::timestamp at time zone 'Asia/Kolkata')
  ),
  refunds as (
    select r.order_id, sum(r.amount_paise)::bigint as paise
      from public.refunds r
     where r.status = 'processed' and r.source <> 'shortfall' and r.order_id in (select id from delivered)
     group by r.order_id
  ),
  costs as (
    select m.reference_id as order_id,
           coalesce(sum(round(-m.quantity_delta * b.unit_cost_paise)) filter (where b.unit_cost_paise is not null), 0)::bigint as paise,
           count(*) filter (where b.unit_cost_paise is null) as missing
      from public.inventory_movements m
      join public.product_batches b on b.id = m.batch_id
     where m.movement_type = 'sale' and m.reference_type = 'order' and m.reference_id in (select id from delivered)
     group by m.reference_id
  )
  select d.id, d.user_id, d.sale_date, d.items_paise, d.discount_paise, d.delivery_fee_paise, d.tax_paise,
         coalesce(r.paise, 0),
         d.items_paise - d.discount_paise + d.delivery_fee_paise + d.tax_paise - coalesce(r.paise, 0),
         coalesce(c.paise, 0), coalesce(c.missing, 0)
    from delivered d
    left join refunds r on r.order_id = d.id
    left join costs c on c.order_id = d.id;
$$;

-- -----------------------------------------------------------------------------
-- Daily sales and estimated contribution
-- -----------------------------------------------------------------------------
create function public.admin_report_daily_sales(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_report_reader();
  perform private.check_report_range(p_from, p_to);
  return (
    with orders as (select * from private.report_delivered_orders(p_from, p_to)),
    expenses as (
      select e.expense_date as d, sum(e.amount_paise)::bigint as paise
        from public.operating_expenses e
       where e.expense_date between p_from and p_to
       group by e.expense_date
    ),
    days as (
      select g::date as d,
             count(o.order_id) as delivered_orders,
             coalesce(sum(o.items_paise), 0)::bigint as items,
             coalesce(sum(o.discount_paise), 0)::bigint as discounts,
             coalesce(sum(o.delivery_fee_paise), 0)::bigint as delivery_fees,
             coalesce(sum(o.tax_paise), 0)::bigint as tax,
             coalesce(sum(o.refunds_paise), 0)::bigint as refunds,
             coalesce(sum(o.net_paise), 0)::bigint as net,
             coalesce(sum(o.cost_paise), 0)::bigint as cost,
             coalesce(sum(o.cost_missing_lines), 0)::bigint as cost_missing,
             coalesce((select x.paise from expenses x where x.d = g::date), 0)::bigint as expenses
        from generate_series(p_from, p_to, interval '1 day') g
        left join orders o on o.sale_date = g::date
       group by g
    )
    select jsonb_build_object(
      'rows', coalesce(jsonb_agg(jsonb_build_object(
        'date', d.d, 'deliveredOrders', d.delivered_orders, 'itemsPaise', d.items, 'discountsPaise', d.discounts,
        'deliveryFeesPaise', d.delivery_fees, 'taxPaise', d.tax, 'refundsPaise', d.refunds, 'netSalesPaise', d.net,
        'productCostPaise', d.cost, 'costMissingLines', d.cost_missing, 'expensesPaise', d.expenses,
        'contributionPaise', d.net - d.cost - d.expenses,
        'averageOrderPaise', case when d.delivered_orders > 0 then round(d.net::numeric / d.delivered_orders)::bigint end)
        order by d.d), '[]'::jsonb),
      'totals', jsonb_build_object(
        'deliveredOrders', coalesce(sum(d.delivered_orders), 0), 'itemsPaise', coalesce(sum(d.items), 0),
        'discountsPaise', coalesce(sum(d.discounts), 0), 'deliveryFeesPaise', coalesce(sum(d.delivery_fees), 0),
        'taxPaise', coalesce(sum(d.tax), 0), 'refundsPaise', coalesce(sum(d.refunds), 0),
        'netSalesPaise', coalesce(sum(d.net), 0), 'productCostPaise', coalesce(sum(d.cost), 0),
        'costMissingLines', coalesce(sum(d.cost_missing), 0), 'expensesPaise', coalesce(sum(d.expenses), 0),
        'contributionPaise', coalesce(sum(d.net - d.cost - d.expenses), 0),
        'averageOrderPaise', case when sum(d.delivered_orders) > 0
                                  then round(sum(d.net)::numeric / sum(d.delivered_orders))::bigint end))
    from days d);
end;
$$;

-- -----------------------------------------------------------------------------
-- Product sales with product cost and gross margin (per product, SKU detail).
-- Cost is recorded per product (sale movements), so margin is per product.
-- -----------------------------------------------------------------------------
create function public.admin_report_product_sales(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_report_reader();
  perform private.check_report_range(p_from, p_to);
  return (
    with orders as (select order_id from private.report_delivered_orders(p_from, p_to)),
    lines as (
      select i.product_id, i.product_name_snapshot as product_name, i.sku_code_snapshot as sku_code,
             i.sku_label_snapshot as sku_label, i.base_unit_snapshot as base_unit,
             coalesce(pl.packed_quantity, i.quantity) as packs,
             coalesce(pl.packed_quantity, i.quantity) * i.pack_quantity_snapshot as base_quantity,
             (coalesce(pl.packed_quantity, i.quantity) * i.unit_price_paise)::bigint as value_paise
        from public.order_items i
        left join public.order_packing_lines pl on pl.order_item_id = i.id
       where i.order_id in (select order_id from orders)
    ),
    costs as (
      select m.product_id,
             coalesce(sum(round(-m.quantity_delta * b.unit_cost_paise)) filter (where b.unit_cost_paise is not null), 0)::bigint as paise,
             count(*) filter (where b.unit_cost_paise is null) as missing
        from public.inventory_movements m
        join public.product_batches b on b.id = m.batch_id
       where m.movement_type = 'sale' and m.reference_type = 'order' and m.reference_id in (select order_id from orders)
       group by m.product_id
    ),
    skus as (
      select product_id, sku_code, sku_label, sum(packs)::bigint as packs, sum(value_paise)::bigint as value_paise
        from lines group by product_id, sku_code, sku_label
    ),
    products as (
      select l.product_id, max(l.product_name) as product_name, max(l.base_unit) as base_unit,
             sum(l.base_quantity) as base_quantity, sum(l.value_paise)::bigint as value_paise
        from lines l where l.packs > 0 group by l.product_id
    )
    select jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object(
      'productId', p.product_id, 'productName', p.product_name, 'baseUnit', p.base_unit,
      'quantity', trim_scale(p.base_quantity)::text, 'salesPaise', p.value_paise,
      'productCostPaise', coalesce(c.paise, 0), 'costMissingLines', coalesce(c.missing, 0),
      'grossMarginPaise', p.value_paise - coalesce(c.paise, 0),
      'grossMarginPercent', case when p.value_paise > 0 and coalesce(c.missing, 0) = 0
                                 then round((p.value_paise - coalesce(c.paise, 0)) * 100.0 / p.value_paise, 1) end,
      'skus', (select coalesce(jsonb_agg(jsonb_build_object('skuCode', s.sku_code, 'label', s.sku_label,
                                                            'packs', s.packs, 'salesPaise', s.value_paise)
                                         order by s.sku_code), '[]'::jsonb)
                 from skus s where s.product_id = p.product_id and s.packs > 0))
      order by p.value_paise desc, p.product_name), '[]'::jsonb))
    from products p
    left join costs c on c.product_id = p.product_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Refunds and cancellations, per IST date of the event.
-- -----------------------------------------------------------------------------
create function public.admin_report_refunds_cancellations(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := p_from::timestamp at time zone 'Asia/Kolkata';
  v_end timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Kolkata';
begin
  perform private.require_report_reader();
  perform private.check_report_range(p_from, p_to);
  return (
    with cancels as (
      select private.ist_date(h.created_at) as d, h.source, o.total_paise
        from public.order_status_history h
        join public.orders o on o.id = h.order_id
       where h.new_status = 'cancelled' and h.old_status is distinct from 'cancelled'
         and h.created_at >= v_start and h.created_at < v_end
    ),
    returns_ as (
      select private.ist_date(h.created_at) as d
        from public.order_status_history h
       where h.new_status = 'returned' and h.old_status is distinct from 'returned'
         and h.created_at >= v_start and h.created_at < v_end
    ),
    processed as (
      select private.ist_date(r.processed_at) as d, r.amount_paise, r.source
        from public.refunds r
       where r.status = 'processed' and r.processed_at >= v_start and r.processed_at < v_end
    ),
    created as (
      select private.ist_date(r.created_at) as d, r.status
        from public.refunds r
       where r.created_at >= v_start and r.created_at < v_end
    ),
    days as (
      select g::date as d,
             (select count(*) from cancels c where c.d = g::date) as cancelled,
             (select count(*) from cancels c where c.d = g::date and c.source = 'customer') as by_customer,
             (select count(*) from cancels c where c.d = g::date and c.source = 'admin') as by_staff,
             (select count(*) from cancels c where c.d = g::date and c.source in ('system', 'reconciliation')) as expired,
             (select coalesce(sum(c.total_paise), 0) from cancels c where c.d = g::date)::bigint as cancelled_value,
             (select count(*) from returns_ x where x.d = g::date) as returned,
             (select count(*) from processed p where p.d = g::date) as refunds_processed,
             (select coalesce(sum(p.amount_paise), 0) from processed p where p.d = g::date)::bigint as refunds_processed_paise,
             (select count(*) from created c where c.d = g::date and c.status = 'failed') as refunds_failed
        from generate_series(p_from, p_to, interval '1 day') g
    )
    select jsonb_build_object(
      'rows', coalesce(jsonb_agg(jsonb_build_object(
        'date', d.d, 'cancelledOrders', d.cancelled, 'cancelledByCustomer', d.by_customer,
        'cancelledByStaff', d.by_staff, 'expiredUnpaid', d.expired, 'cancelledValuePaise', d.cancelled_value,
        'returnedOrders', d.returned, 'refundsProcessed', d.refunds_processed,
        'refundsProcessedPaise', d.refunds_processed_paise, 'refundsFailed', d.refunds_failed) order by d.d), '[]'::jsonb),
      'bySource', (select coalesce(jsonb_object_agg(s.source, jsonb_build_object('count', s.n, 'amountPaise', s.paise)), '{}'::jsonb)
                     from (select p.source, count(*) as n, sum(p.amount_paise)::bigint as paise
                             from processed p group by p.source) s),
      'openRefunds', (select jsonb_build_object('count', count(*), 'amountPaise', coalesce(sum(r.amount_paise), 0))
                        from public.refunds r where r.status in ('requested', 'pending', 'manual_review')))
    from days d);
end;
$$;

-- -----------------------------------------------------------------------------
-- Online payments reconciliation (captures vs refunds) and COD cash, per day.
-- Settlement data is not imported in release 1; gateway fees come from
-- the `gateway_fees` expense entries.
-- -----------------------------------------------------------------------------
create function public.admin_report_payments(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := p_from::timestamp at time zone 'Asia/Kolkata';
  v_end timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Kolkata';
begin
  perform private.require_report_reader();
  perform private.check_report_range(p_from, p_to);
  return (
    with captures as (
      select private.ist_date(p.captured_at) as d, p.captured_amount_paise as paise
        from public.payments p
       where p.captured_at >= v_start and p.captured_at < v_end
    ),
    refunds as (
      select private.ist_date(r.processed_at) as d, r.amount_paise as paise
        from public.refunds r
       where r.status = 'processed' and r.processed_at >= v_start and r.processed_at < v_end
    ),
    cod as (
      select private.ist_date(a.delivered_at) as d, a.cod_collected_paise as paise
        from public.delivery_assignments a
       where a.status = 'delivered' and a.cod_collected_paise is not null
         and a.delivered_at >= v_start and a.delivered_at < v_end
    ),
    fees as (
      select e.expense_date as d, e.amount_paise as paise
        from public.operating_expenses e
       where e.category = 'gateway_fees' and e.expense_date between p_from and p_to
    ),
    days as (
      select g::date as d,
             (select count(*) from captures c where c.d = g::date) as captured_count,
             (select coalesce(sum(c.paise), 0) from captures c where c.d = g::date)::bigint as captured,
             (select coalesce(sum(r.paise), 0) from refunds r where r.d = g::date)::bigint as refunded,
             (select coalesce(sum(x.paise), 0) from cod x where x.d = g::date)::bigint as cod_collected,
             (select coalesce(sum(f.paise), 0) from fees f where f.d = g::date)::bigint as gateway_fees
        from generate_series(p_from, p_to, interval '1 day') g
    )
    select jsonb_build_object(
      'rows', coalesce(jsonb_agg(jsonb_build_object(
        'date', d.d, 'capturedPayments', d.captured_count, 'capturedPaise', d.captured,
        'refundedPaise', d.refunded, 'netOnlinePaise', d.captured - d.refunded,
        'codCollectedPaise', d.cod_collected, 'gatewayFeesPaise', d.gateway_fees) order by d.d), '[]'::jsonb),
      'openPaymentExceptions', (select count(*) from public.payment_exceptions where status = 'open'),
      'pendingPayments', (select count(*) from public.payments p join public.orders o on o.id = p.order_id
                           where p.status = 'pending' and o.status = 'pending_payment'))
    from days d);
end;
$$;

-- -----------------------------------------------------------------------------
-- Wastage, damage and other stock write-offs, with batch cost.
-- -----------------------------------------------------------------------------
create function public.admin_report_wastage(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_report_reader();
  perform private.check_report_range(p_from, p_to);
  return (
    with moves as (
      select private.ist_date(m.created_at) as d, m.product_id, p.name as product_name, p.base_unit,
             m.movement_type::text as kind, -m.quantity_delta as quantity, b.unit_cost_paise
        from public.inventory_movements m
        join public.product_batches b on b.id = m.batch_id
        join public.products p on p.id = m.product_id
       where m.movement_type in ('wastage', 'damage', 'sample', 'adjustment_decrease')
         and m.created_at >= (p_from::timestamp at time zone 'Asia/Kolkata')
         and m.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Kolkata')
    ),
    grouped as (
      select d, product_id, max(product_name) as product_name, max(base_unit) as base_unit, kind,
             sum(quantity) as quantity,
             coalesce(sum(round(quantity * unit_cost_paise)) filter (where unit_cost_paise is not null), 0)::bigint as cost,
             count(*) filter (where unit_cost_paise is null) as missing
        from moves group by d, product_id, kind
    )
    select jsonb_build_object(
      'rows', coalesce(jsonb_agg(jsonb_build_object(
        'date', g.d, 'productId', g.product_id, 'productName', g.product_name, 'baseUnit', g.base_unit,
        'kind', g.kind, 'quantity', trim_scale(g.quantity)::text, 'costPaise', g.cost, 'costMissingLines', g.missing)
        order by g.d, g.product_name, g.kind), '[]'::jsonb),
      'totals', jsonb_build_object('costPaise', coalesce(sum(g.cost), 0), 'costMissingLines', coalesce(sum(g.missing), 0)))
    from grouped g);
end;
$$;

-- -----------------------------------------------------------------------------
-- Supplier purchases: POs expected in the range (ordered value) and receipts
-- posted in the range (accepted value, rejected/damaged quantity).
-- -----------------------------------------------------------------------------
create function public.admin_report_supplier_purchases(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_report_reader();
  perform private.check_report_range(p_from, p_to);
  return (
    with ordered as (
      select po.supplier_id, count(distinct po.id) as pos,
             coalesce(sum(round(l.ordered_quantity * l.agreed_unit_cost_paise)) filter (where l.agreed_unit_cost_paise is not null), 0)::bigint as value,
             count(*) filter (where l.agreed_unit_cost_paise is null) as missing
        from public.purchase_orders po
        join public.purchase_order_lines l on l.purchase_order_id = po.id
       where po.status <> 'cancelled' and po.expected_date between p_from and p_to
       group by po.supplier_id
    ),
    received as (
      select gr.supplier_id, count(distinct gr.id) as receipts,
             coalesce(sum(round(rl.accepted_quantity * pl.agreed_unit_cost_paise)) filter (where pl.agreed_unit_cost_paise is not null), 0)::bigint as accepted_value,
             count(*) filter (where pl.agreed_unit_cost_paise is null) as missing,
             count(*) filter (where rl.rejected_quantity > 0 or rl.damaged_quantity > 0) as lines_with_rejects
        from public.goods_receipts gr
        join public.goods_receipt_lines rl on rl.goods_receipt_id = gr.id
        join public.purchase_order_lines pl on pl.id = rl.purchase_order_line_id
       where gr.status = 'posted'
         and gr.posted_at >= (p_from::timestamp at time zone 'Asia/Kolkata')
         and gr.posted_at < ((p_to + 1)::timestamp at time zone 'Asia/Kolkata')
       group by gr.supplier_id
    ),
    suppliers as (
      select supplier_id from ordered union select supplier_id from received
    )
    select jsonb_build_object('rows', coalesce(jsonb_agg(jsonb_build_object(
      'supplierId', s.supplier_id, 'supplierCode', sp.supplier_code, 'supplierName', sp.name,
      'purchaseOrders', coalesce(o.pos, 0), 'orderedValuePaise', coalesce(o.value, 0),
      'receipts', coalesce(r.receipts, 0), 'acceptedValuePaise', coalesce(r.accepted_value, 0),
      'linesWithRejects', coalesce(r.lines_with_rejects, 0),
      'costMissingLines', coalesce(o.missing, 0) + coalesce(r.missing, 0))
      order by sp.name), '[]'::jsonb))
    from suppliers s
    join public.suppliers sp on sp.id = s.supplier_id
    left join ordered o on o.supplier_id = s.supplier_id
    left join received r on r.supplier_id = s.supplier_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Repeat customers (no personal data, counts only).
-- -----------------------------------------------------------------------------
create function public.admin_report_repeat_customers(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_report_reader();
  perform private.check_report_range(p_from, p_to);
  return (
    with per_customer as (
      select o.user_id, count(*) as orders,
             -- First delivered order ever falls inside the range.
             not exists (
               select 1 from public.orders e
                where e.user_id = o.user_id and e.status = 'delivered'
                  and e.delivered_at < (p_from::timestamp at time zone 'Asia/Kolkata')) as is_new
        from private.report_delivered_orders(p_from, p_to) o
       group by o.user_id
    )
    select jsonb_build_object(
      'customers', count(*),
      'repeatCustomers', count(*) filter (where orders >= 2),
      'repeatRatePercent', case when count(*) > 0
                                then round(count(*) filter (where orders >= 2) * 100.0 / count(*), 1) end,
      'newCustomers', count(*) filter (where is_new),
      'returningCustomers', count(*) filter (where not is_new),
      'distribution', jsonb_build_object(
        'oneOrder', count(*) filter (where orders = 1),
        'twoOrders', count(*) filter (where orders = 2),
        'threePlusOrders', count(*) filter (where orders >= 3)))
    from per_customer);
end;
$$;

-- -----------------------------------------------------------------------------
-- Expenses: finance records daily totals (decision 54).
-- -----------------------------------------------------------------------------
create function public.admin_record_expense(
  p_date date,
  p_category text,
  p_amount_paise bigint,
  p_note text default null,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  perform private.begin_admin_action(array['super_admin', 'finance_admin']::public.app_role[], p_request_id, v_note);
  if p_date is null or p_date > public.current_business_date() then
    raise exception 'Choose today or an earlier date' using errcode = 'PT422', detail = 'date';
  end if;
  if p_date < public.current_business_date() - 400 then
    raise exception 'That date is too far back' using errcode = 'PT422', detail = 'date';
  end if;
  if p_category is null or p_category not in ('packaging', 'labour', 'delivery', 'gateway_fees', 'other') then
    raise exception 'Choose a category' using errcode = 'PT422', detail = 'category';
  end if;
  if p_amount_paise is null or p_amount_paise = 0 or abs(p_amount_paise) > 100000000000 then
    raise exception 'Enter the amount' using errcode = 'PT422', detail = 'amountPaise';
  end if;
  if p_amount_paise < 0 and char_length(coalesce(v_note, '')) < 3 then
    raise exception 'A correction needs a note' using errcode = 'PT422', detail = 'note';
  end if;
  insert into public.operating_expenses (expense_date, category, amount_paise, note, created_by, request_id)
  values (p_date, p_category::public.expense_category, p_amount_paise, left(v_note, 500), (select auth.uid()),
          private.current_request_id())
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;

-- ------------------------------------------------------------------ grants
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
revoke all on function private.report_delivered_orders(date, date) from authenticated, service_role;
grant execute on function public.admin_report_daily_sales(date, date), public.admin_report_product_sales(date, date),
  public.admin_report_refunds_cancellations(date, date), public.admin_report_payments(date, date),
  public.admin_report_wastage(date, date), public.admin_report_supplier_purchases(date, date),
  public.admin_report_repeat_customers(date, date),
  public.admin_record_expense(date, text, bigint, text, text) to authenticated;
