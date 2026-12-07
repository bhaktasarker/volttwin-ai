import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';
import { hashOtp, normalizeEmail } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const purpose = body.purpose === 'reset' ? 'reset' : 'signup';

    if (!email || !/^\d{6}$/.test(code)) {
      return NextResponse.json({ ok: false, error: 'Enter the 6-digit verification code.' }, { status: 400 });
    }

    await ensureSchema();
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT id, code_hash, tries, expires_at
       FROM email_otps
       WHERE email = $1 AND purpose = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [email, purpose]
    );

    const otp = rows[0];
    if (!otp) {
      return NextResponse.json({ ok: false, error: 'No active code found. Please resend.' }, { status: 400 });
    }
    if (new Date(otp.expires_at).getTime() < Date.now()) {
      return NextResponse.json({ ok: false, error: 'Code expired. Please resend a new code.' }, { status: 400 });
    }
    if (Number(otp.tries) >= 5) {
      return NextResponse.json({ ok: false, error: 'Too many wrong attempts. Please request a new code.' }, { status: 429 });
    }

    const expectedHash = hashOtp(email, purpose, code);
    if (otp.code_hash !== expectedHash) {
      const nextTries = Number(otp.tries) + 1;
      await pool.query('UPDATE email_otps SET tries = $2 WHERE id = $1', [otp.id, nextTries]);
      return NextResponse.json(
        { ok: false, error: `Incorrect code. ${Math.max(0, 5 - nextTries)} tries left.` },
        { status: 400 }
      );
    }

    if (purpose === 'signup') {
      await pool.query(
        `UPDATE app_users
         SET email_verified = TRUE,
             activity_log = (jsonb_build_array(jsonb_build_object('t', (EXTRACT(EPOCH FROM NOW()) * 1000)::bigint, 'm', 'Email verified via OTP')) || COALESCE(activity_log, '[]'::jsonb))
         WHERE email = $1`,
        [email]
      );
      await pool.query('DELETE FROM email_otps WHERE email = $1 AND purpose = $2', [email, 'signup']);
    }

    return NextResponse.json({ ok: true, verified: true });
  } catch (err) {
    console.error('POST /api/v1/auth/verify-otp error:', err);
    return NextResponse.json({ ok: false, error: 'Verification failed.' }, { status: 500 });
  }
}
