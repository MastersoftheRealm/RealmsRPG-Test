/**
 * User Library Item API
 * =====================
 * Get, update, delete a single library item. Columnar for powers/techniques/items/creatures;
 * species uses columnar user_species.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSession } from '@/lib/supabase/session';
import {
  validateJson,
  verifyMutationRequest,
  libraryItemUpdateSchema,
  userLibraryItemRouteParamsSchema,
  validateRouteParams,
} from '@/lib/api-validation';
import { buildRateLimitKey, resolveClientIp, standardLimiter } from '@/lib/rate-limit';
import {
  COLUMNAR_LIBRARY_TYPES,
  rowToItem,
  bodyToColumnar,
  toDbRow,
  rowToItemSpecies,
  bodyToColumnarSpecies,
  toDbRowSpecies,
  type ColumnarLibraryType,
} from '@/lib/library-columnar';
import { enrichRowsWithBankImageUrls } from '@/lib/entity-image-enrich-server';
import { validateUserLibraryWriteBody } from '@/lib/library-mutation-validation';
import { stripClientRulesVersion } from '@/rules/rules-version';
import { isAdmin } from '@/lib/admin';
import { USER_LIBRARY_COLUMNAR_TABLES } from '@/lib/library-columnar-keys';
import { reportServerError } from '@/lib/observability';

const isColumnar = (t: string): t is ColumnarLibraryType =>
  COLUMNAR_LIBRARY_TYPES.includes(t as ColumnarLibraryType);

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ type: string; id: string }> },
) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const paramResult = await validateRouteParams(params, userLibraryItemRouteParamsSchema);
    if (!paramResult.success) return paramResult.error;
    const { type, id } = paramResult.data;

    const supabase = await createClient();

    if (isColumnar(type)) {
      const { data: row, error: dbError } = await supabase
        .from(USER_LIBRARY_COLUMNAR_TABLES[type])
        .select('*')
        .eq('id', id)
        .eq('user_id', user.uid)
        .maybeSingle();
      if (dbError) throw dbError;
      if (!row) return NextResponse.json(null, { status: 404 });
      const record = row as Record<string, unknown>;
      await enrichRowsWithBankImageUrls(supabase, [record]);
      return NextResponse.json(rowToItem(type, record, 'user'));
    }

    const { data: row, error: dbError } = await supabase
      .from('user_species')
      .select('*')
      .eq('id', id.trim())
      .eq('user_id', user.uid)
      .maybeSingle();
    if (dbError) throw dbError;
    if (!row) return NextResponse.json(null, { status: 404 });
    const r = row as Record<string, unknown>;
    await enrichRowsWithBankImageUrls(supabase, [r]);
    return NextResponse.json(rowToItemSpecies(r));
  } catch (err) {
    reportServerError('GET /api/user/library/[type]/[id]', err, { status: 500 });
    return NextResponse.json({ error: 'Failed to load library item' }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ type: string; id: string }> },
) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { success } = await standardLimiter.check(
      buildRateLimitKey('lib-patch', { userId: user.uid, ip: resolveClientIp(request.headers) }),
    );
    if (!success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }

    const paramResult = await validateRouteParams(params, userLibraryItemRouteParamsSchema);
    if (!paramResult.success) return paramResult.error;
    const { type, id } = paramResult.data;

    const supabase = await createClient();

    if (isColumnar(type)) {
      const { data: existing, error: existingErr } = await supabase
        .from(USER_LIBRARY_COLUMNAR_TABLES[type])
        .select('*')
        .eq('id', id)
        .eq('user_id', user.uid)
        .maybeSingle();
      if (existingErr) throw existingErr;
      if (!existing) {
        return NextResponse.json({ error: 'Item not found' }, { status: 404 });
      }
      const validation = await validateJson(request, libraryItemUpdateSchema);
      if (!validation.success) return validation.error;
      const data = stripClientRulesVersion(validation.data as Record<string, unknown>);
      const allowImageUrl = await isAdmin(user.uid);
      const writeValidation = validateUserLibraryWriteBody(type, data, {
        mode: 'patch',
        allowImageUrl,
      });
      if (writeValidation) return writeValidation;
      const currentItem = rowToItem(type, existing as Record<string, unknown>, 'user');
      const merged = { ...currentItem, ...data };
      delete (merged as Record<string, unknown>).id;
      delete (merged as Record<string, unknown>).docId;
      delete (merged as Record<string, unknown>)._source;
      merged.updatedAt = new Date();
      const { scalars, payload } = bodyToColumnar(type, merged);
      const updateRow = toDbRow({ ...scalars, payload, updatedAt: new Date() });
      const { error: updateErr } = await supabase
        .from(USER_LIBRARY_COLUMNAR_TABLES[type])
        .update(updateRow)
        .eq('id', id)
        .eq('user_id', user.uid);
      if (updateErr) throw updateErr;
      return NextResponse.json({ ok: true });
    }

    const { data: existing, error: existingErr } = await supabase
      .from('user_species')
      .select('*')
      .eq('id', id.trim())
      .eq('user_id', user.uid)
      .maybeSingle();
    if (existingErr) throw existingErr;
    if (!existing) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }
    const validation = await validateJson(request, libraryItemUpdateSchema);
    if (!validation.success) return validation.error;
    const data = stripClientRulesVersion(validation.data as Record<string, unknown>);
    const allowImageUrl = await isAdmin(user.uid);
    const writeValidation = validateUserLibraryWriteBody('species', data, {
      mode: 'patch',
      allowImageUrl,
    });
    if (writeValidation) return writeValidation;
    const existingRow = existing as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...rowToItemSpecies(existingRow), ...data };
    delete (merged as Record<string, unknown>).id;
    delete (merged as Record<string, unknown>).docId;
    delete (merged as Record<string, unknown>)._source;
    merged.updatedAt = new Date().toISOString();
    const { scalars, payload } = bodyToColumnarSpecies(merged);
    const updateRow = toDbRowSpecies({ ...scalars, payload, updated_at: merged.updatedAt });
    const { error: updateErr } = await supabase
      .from('user_species')
      .update(updateRow)
      .eq('id', id.trim())
      .eq('user_id', user.uid);
    if (updateErr) throw updateErr;
    return NextResponse.json({ ok: true });
  } catch (err) {
    reportServerError('PATCH /api/user/library/[type]/[id]', err, { status: 500 });
    return NextResponse.json({ error: 'Failed to update library item' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ type: string; id: string }> },
) {
  try {
    const { user, error } = await getSession();
    if (error || !user?.uid) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const denied = verifyMutationRequest(_request);
    if (denied) return denied;

    const { success } = await standardLimiter.check(
      buildRateLimitKey('lib-del', { userId: user.uid, ip: resolveClientIp(_request.headers) }),
    );
    if (!success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': '60' } },
      );
    }

    const paramResult = await validateRouteParams(params, userLibraryItemRouteParamsSchema);
    if (!paramResult.success) return paramResult.error;
    const { type, id } = paramResult.data;

    const supabase = await createClient();

    if (isColumnar(type)) {
      const { data: existing, error: existingErr } = await supabase
        .from(USER_LIBRARY_COLUMNAR_TABLES[type])
        .select('id')
        .eq('id', id)
        .eq('user_id', user.uid)
        .maybeSingle();
      if (existingErr) throw existingErr;
      if (!existing) {
        return NextResponse.json({ error: 'Item not found' }, { status: 404 });
      }
      const { error: delErr } = await supabase
        .from(USER_LIBRARY_COLUMNAR_TABLES[type])
        .delete()
        .eq('id', id)
        .eq('user_id', user.uid);
      if (delErr) throw delErr;
      return NextResponse.json({ ok: true });
    }

    const { data: existing, error: existingErr } = await supabase
      .from('user_species')
      .select('id')
      .eq('id', id.trim())
      .eq('user_id', user.uid)
      .maybeSingle();
    if (existingErr) throw existingErr;
    if (!existing) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }
    const { error: delErr } = await supabase
      .from('user_species')
      .delete()
      .eq('id', id.trim())
      .eq('user_id', user.uid);
    if (delErr) throw delErr;
    return NextResponse.json({ ok: true });
  } catch (err) {
    reportServerError('DELETE /api/user/library/[type]/[id]', err, { status: 500 });
    return NextResponse.json({ error: 'Failed to delete library item' }, { status: 500 });
  }
}
