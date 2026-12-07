import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';
import { hashOtp, hashPassword, normalizeEmail } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!email || !/^\d{6}$/.test(code)) {
      return NextResponse.json({ ok: false, error: 'Invalid verification code.' }, { status: 400 });
    }
    if (newPassword.length < 8 || !(/[a-zA-Z]/.test(newPassword) && /\d/.test(newPassword))) {
      return NextResponse.json(
        { ok: false, error: 'Use 8+ characters mixing letters and numbers.' },
        { status: 400 }
      );
    }

    await ensureSchema();
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT id, code_hash, tries, expires_at
       FROM email_otps
       WHERE email = $1 AND purpose = 'reset'
       ORDER BY created_at DESC
       LIMIT 1`,
      [email]
    );
    const otp = rows[0];
    if (!otp || new Date(otp.expires_at).getTime() < Date.now() || Number(otp.tries) >= 5) {
      return NextResponse.json({ ok: false, error: 'Reset code expired or invalid. Please resend.' }, { status: 400 });
    }
    if (otp.code_hash !== hashOtp(email, 'reset', code)) {
      return NextResponse.json({ ok: false, error: 'Incorrect reset code.' }, { status: 400 });
    }

    const nextHash = hashPassword(newPassword);
    await pool.query(
      `UPDATE app_users
       SET password_hash = $2,
           email_verified = TRUE,
           activity_log = (jsonb_build_array(jsonb_build_object('t', (EXTRACT(EPOCH FROM NOW()) * 1000)::bigint, 'm', 'Password reset via email OTP')) || COALESCE(activity_log, '[]'::jsonb))
       WHERE email = $1`,
      [email, nextHash]
    );
    await pool.query('DELETE FROM email_otps WHERE email = $1 AND purpose = $2', [email, 'reset']);

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('POST /api/v1/auth/forgot/reset error:', err);
    return NextResponse.json({ ok: false, error: 'Failed to reset password.' }, { status: 500 });
  }
}
