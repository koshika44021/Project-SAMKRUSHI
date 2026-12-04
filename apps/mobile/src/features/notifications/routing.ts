import { LEGAL_PAGES, pushDataSchema } from '@samkrushi/shared';

/**
 * Where a tapped order notification goes (ANDROID §6.3, decision 52): the
 * order it is about, once the session is restored. Anything that is not a
 * well-formed order notification, or a tap while signed out, only opens the
 * app.
 */
export function notificationTarget(
  data: unknown,
  signedIn: boolean,
): { pathname: '/order/[id]'; params: { id: string } } | null {
  if (!signedIn) return null;
  const parsed = pushDataSchema.safeParse(data);
  return parsed.success ? { pathname: '/order/[id]', params: { id: parsed.data.orderId } } : null;
}

/** Public web page that shows a policy (decision 55), or null without a web address. */
export function legalPageUrl(baseUrl: string | undefined, policyType: string): string | null {
  if (!baseUrl) return null;
  const path = Object.entries(LEGAL_PAGES).find(([, page]) =>
    (page.policies as readonly string[]).includes(policyType),
  )?.[0];
  return path ? `${baseUrl.replace(/\/+$/, '')}${path}` : null;
}
