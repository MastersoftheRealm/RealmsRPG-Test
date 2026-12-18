/**
 * Admin Update User Role API
 * ==========================
 * Update a user's role by user ID (or username fallback).
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireLiveAdminSession } from '@/lib/admin';
import { createServiceRoleClient } from '@/lib/supabase/server';
import { adminUpdateRoleSchema, validateJson } from '@/lib/api-validation';
import {
  strictLimiter,
  buildRateLimitKey,
  resolveClientIp,
  retryAfterSecondsFromReset,
} from '@/lib/rate-limit';
import { reportServerError } from '@/lib/observability';

export const dynamic = 'force-dynamic';

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireLiveAdminSession();
    if (!auth.ok) {
      return NextResponse.json(auth.body, { status: auth.status });
    }

    // SEC-05: limit sensitive role mutations per admin/IP.
    const rateResult = await strictLimiter.check(
      buildRateLimitKey('admin-update-role', {
        userId: auth.userId,
        ip: resolveClientIp(request.headers),
      }),
    );
    if (!rateResult.success) {
      return NextResponse.json(
        { error: 'Too many requests' },
        { status: 429, headers: { 'Retry-After': retryAfterSecondsFromReset(rateResult.reset) } },
      );
    }

    const validation = await validateJson(request, adminUpdateRoleSchema);
    if (!validation.success) return validation.error;

    const { userId, username, role } = validation.data;

    const supabase = createServiceRoleClient();
    const profileQuery = supabase.from('user_profiles').select('id, role').limit(1);
    const { data: profile, error: profileError } = userId
      ? await profileQuery.eq('id', userId).maybeSingle()
      : // eq, not ilike: `_` and `%` are legal username characters but ilike wildcards,
        // so a pasted name could match a different account and promote it instead.
        // Usernames are stored canonically lowercased.
        await profileQuery.eq('username', (username ?? '').toLowerCase()).maybeSingle();
    if (profileError) {
      reportServerError('PATCH /api/admin/users/update-role profile lookup', profileError, {
        status: 500,
      });
      return NextResponse.json({ error: 'Failed to look up user' }, { status: 500 });
    }
    if (!profile) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const targetId = (profile as { id: string }).id;
    const oldRole = (profile as { role: string }).role;

    // No-op: nothing to change.
    if (oldRole === role) {
      return NextResponse.json({ success: true, userId: targetId, role });
    }

    // Last-admin guard: never demote the only remaining admin (prevents locking
    // everyone out of the admin surface).
    if (oldRole === 'admin' && role !== 'admin') {
      const { count, error: countError } = await supabase
        .from('user_profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin');
      if (countError) {
        reportServerError('PATCH /api/admin/users/update-role admin count', countError, {
          status: 500,
          userId: targetId,
        });
        return NextResponse.json({ error: 'Failed to verify admin count' }, { status: 500 });
      }
      if ((count ?? 0) <= 1) {
        return NextResponse.json(
          { error: 'Cannot remove the last admin. Promote another admin first.' },
          { status: 409 },
        );
      }
    }

    const { error: updateError } = await supabase
      .from('user_profiles')
      .update({ role: role as 'new_player' | 'playtester' | 'developer' | 'admin' })
      .eq('id', targetId);
    if (updateError) {
      reportServerError('PATCH /api/admin/users/update-role update', updateError, {
        status: 500,
        userId: targetId,
      });
      return NextResponse.json({ error: 'Failed to update role' }, { status: 500 });
    }

    // Append-only audit trail (best-effort; never blocks the role change).
    const { error: auditError } = await supabase.from('admin_role_audit').insert({
      actor_id: auth.userId,
      target_id: targetId,
      old_role: oldRole,
      new_role: role,
    });
    if (auditError) {
      console.error('[API Error] update-role audit insert:', auditError);
    }

    return NextResponse.json({ success: true, userId: targetId, role });
  } catch (err) {
    reportServerError('PATCH /api/admin/users/update-role', err, { status: 500 });
    return NextResponse.json({ error: 'Failed to update role' }, { status: 500 });
  }
}
