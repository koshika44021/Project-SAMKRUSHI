import { NextResponse } from 'next/server';
import { can, getStaffSession } from '@/lib/auth/session';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * GET /support/attachments/{id}: redirects support staff to a 60-second
 * signed URL for a customer's support photo. The row is read with the staff
 * session (RLS: support_agent / super_admin), so the path is never exposed.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getStaffSession();
  if (!session) return new NextResponse('Not signed in', { status: 401 });
  if (!can(session, 'workSupport')) return new NextResponse('Forbidden', { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse('Not found', { status: 404 });

  const supabase = await createSupabaseServerClient();
  const { data: row } = await supabase
    .from('support_attachments')
    .select('storage_path, status')
    .eq('id', id)
    .maybeSingle();
  if (!row || row.status !== 'attached') return new NextResponse('Not found', { status: 404 });

  const { data: signed } = await createSupabaseAdminClient()
    .storage.from('support-attachments')
    .createSignedUrl(row.storage_path, 60);
  if (!signed?.signedUrl) return new NextResponse('Not found', { status: 404 });
  return NextResponse.redirect(signed.signedUrl, { headers: { 'Cache-Control': 'no-store' } });
}
