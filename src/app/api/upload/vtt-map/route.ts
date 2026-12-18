import { NextRequest, NextResponse } from 'next/server';
import { createClient, createServiceRoleClient } from '@/lib/supabase/server';
import { getSession } from '@/lib/supabase/session';
import { verifyMutationRequest } from '@/lib/api-validation';
import { readAcceptedImageFile } from '@/lib/validate-image';
import { buildRateLimitKey, resolveClientIp, uploadLimiter } from '@/lib/rate-limit';
import { getSceneAccess, getTabletopState, VTT_MAPS_BUCKET } from '@/lib/tabletop/server';
import { reportServerError } from '@/lib/observability';

const MAX_SIZE = 12 * 1024 * 1024;

export async function POST(request: NextRequest) {
  try {
    const { user, error: sessionError } = await getSession();
    if (sessionError || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const denied = verifyMutationRequest(request);
    if (denied) return denied;

    const key = buildRateLimitKey('upload-vtt-map', {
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
    const sceneId = String(formData.get('sceneId') ?? '');
    const width = Number(formData.get('width'));
    const height = Number(formData.get('height'));

    if (!file || !sceneId || !Number.isFinite(width) || !Number.isFinite(height)) {
      return NextResponse.json(
        { error: 'file, sceneId, width, and height are required' },
        { status: 400 },
      );
    }
    const accepted = await readAcceptedImageFile(file, {
      maxBytes: MAX_SIZE,
      tooLargeMessage: 'Map image must be less than 12MB',
    });
    if (!accepted.ok) {
      return NextResponse.json({ error: accepted.error }, { status: accepted.status });
    }

    const supabase = await createClient();
    const access = await getSceneAccess(supabase, sceneId, user.uid);
    if (!access) return NextResponse.json({ error: 'Scene not found' }, { status: 404 });
    if (access.role !== 'realm-master') {
      return NextResponse.json(
        { error: 'Only the Realm Master can upload tabletop maps.' },
        { status: 403 },
      );
    }

    const service = createServiceRoleClient();
    const ext = accepted.ext;
    const path = `${access.scene.campaignId}/${sceneId}/${crypto.randomUUID()}.${ext}`;
    const { error: uploadErr } = await service.storage
      .from(VTT_MAPS_BUCKET)
      .upload(path, file, { contentType: accepted.mime, upsert: false });
    if (uploadErr) throw uploadErr;

    const map = {
      storagePath: path,
      width: Math.round(width),
      height: Math.round(height),
      fileName: file.name,
      contentType: accepted.mime,
      uploadedAt: new Date().toISOString(),
    };
    const { error: updateErr } = await supabase
      .from('vtt_scenes')
      .update({ map, updated_at: new Date().toISOString() })
      .eq('id', sceneId);
    if (updateErr) throw updateErr;

    const state = await getTabletopState(supabase, sceneId, user.uid);
    return NextResponse.json(state);
  } catch (err) {
    reportServerError('POST /api/upload/vtt-map', err, { status: 500 });
    return NextResponse.json({ error: 'Failed to upload tabletop map' }, { status: 500 });
  }
}
