import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * Runs before every page request:
 *  1. issues a per-request request id (propagated to audit rows),
 *  2. sets a nonce-based Content-Security-Policy (strict-dynamic),
 *  3. refreshes the Supabase session cookies,
 *  4. sends signed-out visitors to /login (role checks happen server-side
 *     in the dashboard layout and in every RPC — this is not authorization).
 *
 * /pay/[token] is the PUBLIC hosted payment page (ADR-0008): its CSP also
 * allows Razorpay Standard Checkout (script, iframe, API) and nothing else.
 */
const PUBLIC_PATHS = [
  '/login',
  '/pay',
  '/delete-account',
  // Public legal pages (master §13.8).
  '/privacy-policy',
  '/terms',
  '/refunds-and-cancellations',
  '/delivery-policy',
  '/contact',
];
const RAZORPAY = ['https://checkout.razorpay.com', 'https://api.razorpay.com'];

function buildCsp(nonce: string, supabaseUrl: string, isHttps: boolean, payPage: boolean): string {
  const isDev = process.env.NODE_ENV === 'development';
  const supabaseOrigin = new URL(supabaseUrl).origin;
  const pay = payPage ? ` ${RAZORPAY.join(' ')}` : '';
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${pay}${isDev ? " 'unsafe-eval'" : ''}`,
    // Razorpay's checkout injects inline styles on the payment page only.
    `style-src 'self' ${isDev || payPage ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    `img-src 'self' blob: data: ${supabaseOrigin}${payPage ? ' https://*.razorpay.com' : ''}`,
    "font-src 'self'",
    `connect-src 'self' ${supabaseOrigin}${payPage ? `${pay} https://lumberjack.razorpay.com` : ''}`,
    ...(payPage ? [`frame-src${pay}`] : []),
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self'${payPage ? ' https://api.razorpay.com' : ''}`,
    "frame-ancestors 'none'",
    // Only when served over HTTPS (production); local http E2E runs must not be upgraded.
    ...(isHttps ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

export async function proxy(request: NextRequest) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';

  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isHttps =
    request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
  const csp = buildCsp(nonce, supabaseUrl, isHttps, request.nextUrl.pathname.startsWith('/pay/'));
  const incomingId = request.headers.get('x-request-id');
  const requestId =
    incomingId && /^[\w.:-]{1,128}$/.test(incomingId) ? incomingId : crypto.randomUUID();

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('x-request-id', requestId);
  requestHeaders.set('Content-Security-Policy', csp);

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request: { headers: requestHeaders } });
        for (const { name, value, options } of cookiesToSet)
          response.cookies.set(name, value, options);
      },
    },
  });

  // Refreshes the session if needed and validates the JWT.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

  if (!signedIn && !isPublic) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = path === '/' ? '' : `?next=${encodeURIComponent(path)}`;
    const redirect = NextResponse.redirect(loginUrl);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    redirect.headers.set('Content-Security-Policy', csp);
    return redirect;
  }

  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('X-Request-Id', requestId);
  return response;
}

export const config = {
  matcher: [
    {
      // brand/ holds the public logo files; the image optimizer fetches them without cookies.
      source: '/((?!api/health|_next/static|_next/image|favicon.ico|brand/).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
