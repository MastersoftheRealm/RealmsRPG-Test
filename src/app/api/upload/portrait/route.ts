/**
 * Portrait Upload API
 * ===================
 * Upload character portrait to Supabase Storage.
 * Path: portraits/{userId}/{characterId}.{ext}
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSession } from '@/lib/supabase/session';
import { characterPortraitStoragePaths } from '@/lib/portrait-storage';
import { readAcceptedImageFile } from '@/lib/validate-image';
import { buildRateLimitKey, resolveClientIp, uploadLimiter } from '@/lib/rate-limit';
import { apiErrorResponse, logApiError } from '@/lib/api-error';
import { verifyMutationRequest } from '@/lib/api-validation';
import { reportServerError } from '@/lib/observability';

const BUCKET = 'portraits';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const { user, error } = await getSession();
  if (error || !user?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const denied = verifyMutationRequest(request);
  if (denied) return denied;

  const key = buildRateLimitKey('upload-portrait', {
    userId: user.uid,
    ip: resolveClientIp(request.headers),
  });
  const { success } = await uploadLimiter.check(key);
  if (!success) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  }

  const formData = await request.formData();
  const file = formData.get('file') as File | null;
  const characterId = formData.get('characterId') as string | null;

  if (!file || !characterId?.trim()) {
    return NextResponse.json({ error: 'File and characterId required' }, { status: 400 });
  }

  const charId = characterId.trim();
  // Validate the id is a real UUID before it is ever embedded in a storage path.
  if (!UUID_RE.test(charId)) {
    return NextResponse.json({ error: 'Invalid characterId' }, { status: 400 });
  }

  const accepted = await readAcceptedImageFile(file);
  if (!accepted.ok) {
    return NextResponse.json({ error: accepted.error }, { status: accepted.status });
  }
  const detectedMime = accepted.mime;
  const ext = accepted.ext;
  const path = `${user.uid}/${charId}.${ext}`;

  try {
    const supabase = await createClient();

    // Verify the character belongs to the caller before writing a portrait for it.
    const { data: ownedChar, error: ownErr } = await supabase
      .from('characters')
      .select('id')
      .eq('id', charId)
      .eq('user_id', user.uid)
      .maybeSingle();
    if (ownErr) {
      return apiErrorResponse(
        'Upload failed',
        500,
        'POST /api/upload/portrait (ownership)',
        ownErr,
      );
    }
    if (!ownedChar) {
      return NextResponse.json({ error: 'Character not found' }, { status: 404 });
    }

    // Drop other extensions before the new object is written. Listing the folder
    // misses files the client can no longer see, which left characterId.png behind.
    // Cleanup only: a failure leaves an orphaned object but must not fail the upload.
    const stalePaths = characterPortraitStoragePaths(user.uid, charId).filter(
      (objectPath) => objectPath !== path,
    );
    if (stalePaths.length) {
      const { error: removeError } = await supabase.storage.from(BUCKET).remove(stalePaths);
      if (removeError) {
        logApiError('POST /api/upload/portrait (stale portrait remove)', removeError);
      }
    }

    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, { upsert: true, contentType: detectedMime });

    if (uploadError) {
      return apiErrorResponse('Upload failed', 500, 'POST /api/upload/portrait', uploadError);
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return NextResponse.json({ url: publicUrl });
  } catch (err) {
    reportServerError('POST /api/upload/portrait', err, { status: 500 });
    return apiErrorResponse('Upload failed', 500);
  }
}
