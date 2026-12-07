import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';
import {
  getSessionUserId,
  hashPassword,
  sanitizeUser,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const uid = await getSessionUserId();
    if (!uid) {
      return NextResponse.json({ ok: false, user: null });
    }
    await ensureSchema();
    const pool = getPool();
    const { rows } = await pool.query('SELECT * FROM app_users WHERE id = $1', [uid]);
    if (!rows[0] || !rows[0].email_verified) {
      return NextResponse.json({ ok: false, user: null });
    }
    return NextResponse.json({ ok: true, user: sanitizeUser(rows[0]) });
  } catch (err) {
    console.error('GET /api/v1/auth/me error:', err);
    return NextResponse.json({ ok: false, user: null }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const uid = await getSessionUserId();
    if (!uid) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    const body = await req.json().catch(() => ({}));
    await ensureSchema();
    const pool = getPool();
    const { rows } = await pool.query('SELECT * FROM app_users WHERE id = $1', [uid]);
    const current = rows[0];
    if (!current) {
      return NextResponse.json({ ok: false, error: 'User not found' }, { status: 404 });
    }

    if (typeof body.oldPassword === 'string' && typeof body.newPassword === 'string') {
      if (!verifyPassword(body.oldPassword, String(current.password_hash))) {
        return NextResponse.json({ ok: false, error: 'Current password is incorrect.' }, { status: 400 });
      }
      if (
        body.newPassword.length < 8 ||
        !(/[a-zA-Z]/.test(body.newPassword) && /\d/.test(body.newPassword))
      ) {
        return NextResponse.json(
          { ok: false, error: 'Use 8+ characters mixing letters and numbers.' },
          { status: 400 }
        );
      }
      const nextHash = hashPassword(body.newPassword);
      const { rows: updated } = await pool.query(
        `UPDATE app_users
         SET password_hash = $2,
             activity_log = (jsonb_build_array(jsonb_build_object('t', (EXTRACT(EPOCH FROM NOW()) * 1000)::bigint, 'm', 'Password changed')) || COALESCE(activity_log, '[]'::jsonb))
         WHERE id = $1
         RETURNING *`,
        [uid, nextHash]
      );
      return NextResponse.json({ ok: true, user: sanitizeUser(updated[0]) });
    }

    const name =
      typeof body.name === 'string' && body.name.trim().length >= 2 ? body.name.trim() : null;
    const phone = typeof body.phone === 'string' ? body.phone.trim() : null;
    const theme =
      typeof body.theme === 'string' && ['auto', 'light', 'dark'].includes(body.theme)
        ? body.theme
        : null;
    const photo = body.photo === null ? '' : typeof body.photo === 'string' ? body.photo : null;
    const logMessage = typeof body.logMessage === 'string' ? body.logMessage.trim() : null;

    const { rows: updated } = await pool.query(
      `UPDATE app_users
       SET name = COALESCE($2, name),
           phone = COALESCE($3, phone),
           theme = COALESCE($4, theme),
           photo = CASE WHEN $5 = '' THEN NULL ELSE COALESCE($5, photo) END,
           activity_log = CASE
             WHEN $6 IS NOT NULL AND $6 <> '' THEN
               (jsonb_build_array(jsonb_build_object('t', (EXTRACT(EPOCH FROM NOW()) * 1000)::bigint, 'm', $6)) || COALESCE(activity_log, '[]'::jsonb))
             ELSE activity_log
           END
       WHERE id = $1
       RETURNING *`,
      [uid, name, phone, theme, photo, logMessage]
    );

    return NextResponse.json({ ok: true, user: sanitizeUser(updated[0]) });
  } catch (err) {
    console.error('PATCH /api/v1/auth/me error:', err);
    return NextResponse.json({ ok: false, error: 'Failed to update profile.' }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    const uid = await getSessionUserId();
    if (!uid) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }
    await ensureSchema();
    const pool = getPool();
    await pool.query('DELETE FROM app_users WHERE id = $1', [uid]);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 0,
    });
    return res;
  } catch (err) {
    console.error('DELETE /api/v1/auth/me error:', err);
    return NextResponse.json({ ok: false, error: 'Failed to delete account.' }, { status: 500 });
  }
}
