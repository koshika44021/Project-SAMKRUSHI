import { LEGAL_PAGES, pushDataSchema } from '@samkrushi/shared';

/**
 * Where a tapped order notification goes (ANDROID §6.3, decision 52): the
 * order it is about, once the session is restored. The pack reminder opens
 * Home, to start the next pack (ADR-0021 §8). Anything that is not a
 * well-formed order notification, or a tap while signed out, only opens the
 * app.
 */
export function notificationTarget(
  data: unknown,
  signedIn: boolean,
): { pathname: '/order/[id]'; params: { id: string } } | null {
  if (!signedIn) return null;
  const parsed = pushDataSchema.safeParse(data);
  // Milk and wallet pushes carry no order; their screens arrive with M2-6 step 6.7.
  const orderId = parsed.success ? parsed.data.orderId : undefined;
  if (!parsed.success || parsed.data.type === 'pack_ending' || !orderId) return null;
  return { pathname: '/order/[id]', params: { id: orderId } };
}

/** Public web page that shows a policy (decision 55), or null without a web address. */
export function legalPageUrl(baseUrl: string | undefined, policyType: string): string | null {
  if (!baseUrl) return null;
  const path = Object.entries(LEGAL_PAGES).find(([, page]) =>
    (page.policies as readonly string[]).includes(policyType),
  )?.[0];
  return path ? `${baseUrl.replace(/\/+$/, '')}${path}` : null;
}
