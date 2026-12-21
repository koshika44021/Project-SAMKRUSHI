import type { Route } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/ui/icons';

/**
 * What a payment, refund or payment exception belongs to: an order (linked) or a milk booking
 * (ADR-0022 §4). Bookings have no page of their own yet; Milk › Bookings comes with step 6.6.
 */
export function PayableLink({
  orderId,
  orderNumber,
  bookingNumber,
}: {
  orderId: string | null;
  orderNumber: string | null;
  bookingNumber: string | null;
}) {
  if (orderId && orderNumber) {
    return (
      <Link
        className="font-semibold text-brand-deep hover:underline"
        href={`/orders/${orderId}` as Route}
      >
        {orderNumber}
      </Link>
    );
  }
  if (bookingNumber) {
    return (
      <span
        className="inline-flex items-center gap-1 font-semibold text-ink"
        data-testid="payable-milk"
      >
        <Icon name="milk" size={14} className="text-brand-deep" />
        {bookingNumber}
      </span>
    );
  }
  return <>—</>;
}
