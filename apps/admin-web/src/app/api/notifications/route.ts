import { capabilities } from '@samkrushi/shared';
import { getStaffSession } from '@/lib/auth/session';
import { loadAttention } from '@/lib/server/attention';

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * GET /api/notifications — the notifications bell's list for the signed-in staff member
 * (ADR-0018 §6). The bell polls it every 60 s while the browser tab is visible; a route
 * handler, because the client sends server actions one at a time. Never cached. The RPC
 * decides what the caller's roles see.
 */
export async function GET(): Promise<Response> {
  const session = await getStaffSession();
  if (!session) {
    return Response.json({ error: 'Sign in again.' }, { status: 401, headers: NO_STORE });
  }
  if (!capabilities.useDashboard(session.roles) || session.passwordChangeRequired) {
    return Response.json({ error: 'Forbidden' }, { status: 403, headers: NO_STORE });
  }
  const attention = await loadAttention();
  if (!attention) {
    return Response.json(
      { error: 'Notifications could not be loaded.' },
      { status: 502, headers: NO_STORE },
    );
  }
  return Response.json(attention, { headers: NO_STORE });
}
