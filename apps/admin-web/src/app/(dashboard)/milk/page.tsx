import { redirect } from 'next/navigation';
import { requireCapability } from '@/lib/auth/session';

/**
 * Milk (ADR-0022 §9). Bookings by date (design m2-admin 11) become this page in step 6.6;
 * until then Milk opens on Products & limits.
 */
export default async function MilkPage() {
  await requireCapability('viewMilk');
  redirect('/milk/products');
}
