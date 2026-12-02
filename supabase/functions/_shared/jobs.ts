import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Scheduled-job plumbing (master §13.1): `x-cron-secret` authorisation (fails
 * closed when CRON_SECRET is unset) and single-flight run rows.
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function cronAuthorized(req: Request): boolean {
  const secret = Deno.env.get('CRON_SECRET') ?? '';
  const provided = req.headers.get('x-cron-secret') ?? '';
  return secret.length >= 16 && timingSafeEqual(provided, secret);
}

/** Starts a run; null when another run of the job is still in progress. */
export async function startJob(
  db: SupabaseClient,
  job: string,
  requestId: string,
): Promise<string | null> {
  const { data, error } = await db.rpc('service_start_job', {
    p_job: job,
    p_request_id: requestId,
    p_stale_seconds: 900,
  });
  if (error) throw new Error(`start job failed: ${error.code}`);
  return (data as string | null) ?? null;
}

export async function finishJob(
  db: SupabaseClient,
  runId: string,
  status: 'succeeded' | 'failed',
  counts: Record<string, number>,
  error?: string,
): Promise<void> {
  await db.rpc('service_finish_job', {
    p_run_id: runId,
    p_status: status,
    p_counts: counts,
    ...(error ? { p_error: error } : {}),
  });
}
