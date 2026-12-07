import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';
import {
  generateOtpCode,
  hashOtp,
  normalizeEmail,
  sanitizeUser,
  sendOtpEmail,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ROLE_LABELS: Record<string, string> = {
  manager: 'Facility Manager',
  owner: 'Building Owner',
  general: 'General User',
};

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const selectedRole = typeof body.selectedRole === 'string' ? body.selectedRole : 'any';
    const rememberMe = Boolean(body.rememberMe);

    if (!email || !password) {
      return NextResponse.json({ ok: false, error: 'Enter your email and password.' }, { status: 400 });
    }

    await ensureSchema();
    const pool = getPool();
    const { rows } = await pool.query('SELECT * FROM app_users WHERE email = $1', [email]);
    const userRow = rows[0];

    if (!userRow || !verifyPassword(password, String(userRow.password_hash))) {
      return NextResponse.json({ ok: false, error: 'Incorrect email or password.' }, { status: 401 });
    }

    if (!userRow.email_verified) {
      const code = generateOtpCode();
      const codeHash = hashOtp(email, 'signup', code);
      await pool.query('DELETE FROM email_otps WHERE email = $1 AND purpose = $2', [email, 'signup']);
      await pool.query(
        `INSERT INTO email_otps (email, purpose, code_hash, expires_at)
         VALUES ($1, 'signup', $2, NOW() + INTERVAL '10 minutes')`,
        [email, codeHash]
      );
      await sendOtpEmail(email, 'signup', code, String(userRow.name || ''));
      return NextResponse.json(
        {
          ok: false,
          requiresOtp: true,
          email,
          error: 'Email not verified yet. A new 6-digit OTP has been sent to your email.',
        },
        { status: 403 }
      );
    }

    if (selectedRole !== 'any' && userRow.role !== selectedRole) {
      return NextResponse.json(
        {
          ok: false,
          error: `This account is registered as ${ROLE_LABELS[userRow.role] || userRow.role}, not ${ROLE_LABELS[selectedRole] || selectedRole}.`,
        },
        { status: 403 }
      );
    }

    const { rows: updatedRows } = await pool.query(
      `UPDATE app_users
       SET last_login_at = NOW(),
           activity_log = (
             SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
             FROM (
               SELECT elem
               FROM jsonb_array_elements(
                 jsonb_build_array(jsonb_build_object('t', (EXTRACT(EPOCH FROM NOW()) * 1000)::bigint, 'm', 'Signed in'))
                 || COALESCE(activity_log, '[]'::jsonb)
               ) WITH ORDINALITY AS t(elem, ord)
               WHERE ord <= 25
             ) sub
           )
       WHERE id = $1
       RETURNING *`,
      [userRow.id]
    );

    const user = sanitizeUser(updatedRows[0] || userRow);
    const token = signSessionToken(user.id);
    const res = NextResponse.json({ ok: true, user });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      ...(rememberMe ? { maxAge: 30 * 24 * 60 * 60 } : {}),
    });
    return res;
  } catch (err) {
    console.error('POST /api/v1/auth/login error:', err);
    return NextResponse.json({ ok: false, error: 'Sign in failed.' }, { status: 500 });
  }
}
