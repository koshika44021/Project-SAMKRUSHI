import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ImageFormatError,
  SUPPORT_ATTACHMENT_POLICY,
  sniffImageType,
  stripImageMetadata,
} from '@samkrushi/shared';
import { log } from './http.ts';

export const SUPPORT_BUCKET = 'support-attachments';

export class AttachmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AttachmentError';
  }
}

/**
 * Server check of the caller's uploaded photos before they are attached
 * (decision 44): owner, pending, size, magic bytes matching the declared
 * type; metadata segments removed and the object rewritten; then marked
 * verified. The database attaches only verified uploads of the caller.
 */
export async function verifyAttachments(
  service: SupabaseClient,
  userId: string,
  attachmentIds: readonly string[],
  requestId: string,
): Promise<void> {
  for (const id of attachmentIds) {
    const { data: row } = await service
      .from('support_attachments')
      .select('id, user_id, storage_path, content_type, status, verified_at')
      .eq('id', id)
      .maybeSingle();
    if (!row || row.user_id !== userId || row.status !== 'pending') {
      throw new AttachmentError('A photo is missing. Remove it and add it again.');
    }
    if (row.verified_at) continue;
    const { data: blob, error } = await service.storage
      .from(SUPPORT_BUCKET)
      .download(row.storage_path);
    if (error || !blob)
      throw new AttachmentError('A photo is still uploading. Try again in a moment.');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.length < 1 || bytes.length > SUPPORT_ATTACHMENT_POLICY.maxBytes) {
      throw new AttachmentError('Photos can be up to 5 MB.');
    }
    const type = sniffImageType(bytes);
    if (!type || type !== row.content_type) {
      throw new AttachmentError('Only JPEG, PNG or WebP photos can be sent.');
    }
    let clean: Uint8Array;
    try {
      clean = stripImageMetadata(bytes, type);
    } catch (e) {
      if (e instanceof ImageFormatError)
        throw new AttachmentError('That photo could not be read. Try another one.');
      throw e;
    }
    const upload = await service.storage
      .from(SUPPORT_BUCKET)
      .upload(row.storage_path, clean, { contentType: type, upsert: true });
    if (upload.error) {
      log('error', 'attachment_rewrite_failed', { requestId });
      throw new Error('attachment rewrite failed');
    }
    const { error: markError } = await service.rpc('service_verify_support_attachment', {
      p_attachment_id: id,
      p_size_bytes: clean.length,
      p_content_type: type,
    });
    if (markError) throw new AttachmentError('A photo could not be attached. Try again.');
  }
}
