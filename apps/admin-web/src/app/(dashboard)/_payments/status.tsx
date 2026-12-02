import {
  ORDER_STATUS_LABELS,
  type OrderStatus,
  PAYMENT_EXCEPTION_LABELS,
  PAYMENT_STATUS_LABELS,
  type PaymentStatus,
  REFUND_STATUS_LABELS,
  type RefundStatus,
} from '@samkrushi/shared';
import { Badge } from '@/components/ui/primitives';

const ORDER_TONES: Partial<Record<OrderStatus, 'success' | 'warning' | 'danger' | 'info'>> = {
  pending_payment: 'warning',
  confirmed: 'success',
  delivered: 'success',
  cancelled: 'danger',
  delivery_failed: 'danger',
};
const PAYMENT_TONES: Partial<Record<PaymentStatus, 'success' | 'warning' | 'danger' | 'info'>> = {
  pending: 'warning',
  captured: 'success',
  refunded: 'info',
  partially_refunded: 'info',
  cash_due: 'warning',
};
const REFUND_TONES: Partial<Record<RefundStatus, 'success' | 'warning' | 'danger' | 'info'>> = {
  processed: 'success',
  failed: 'danger',
  manual_review: 'danger',
  pending: 'warning',
  requested: 'warning',
};

export const OrderStatusBadge = ({ status }: { status: string }) => (
  <Badge tone={ORDER_TONES[status as OrderStatus] ?? 'neutral'}>
    {ORDER_STATUS_LABELS[status as OrderStatus] ?? status}
  </Badge>
);
export const PaymentStatusBadge = ({ status }: { status: string }) => (
  <Badge tone={PAYMENT_TONES[status as PaymentStatus] ?? 'neutral'}>
    {PAYMENT_STATUS_LABELS[status as PaymentStatus] ?? status}
  </Badge>
);
/** Staff see the raw state too (manual_review shares a customer label). */
export const RefundStatusBadge = ({ status }: { status: string }) => (
  <Badge tone={REFUND_TONES[status as RefundStatus] ?? 'neutral'}>
    {status.replace('_', ' ')} · {REFUND_STATUS_LABELS[status as RefundStatus] ?? ''}
  </Badge>
);
export const PaymentExceptionBadge = ({ type }: { type: string }) => (
  <Badge tone="danger">{PAYMENT_EXCEPTION_LABELS[type] ?? type}</Badge>
);
