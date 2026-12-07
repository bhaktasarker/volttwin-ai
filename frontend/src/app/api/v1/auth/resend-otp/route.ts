import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';
import { generateOtpCode, hashOtp, normalizeEmail, sendOtpEmail } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    const purpose = body.purpose === 'reset' ? 'reset' : 'signup';

    if (!email) {
      return NextResponse.json({ ok: false, error: 'Email is required.' }, { status: 400 });
    }

    await ensureSchema();
    const pool = getPool();
    const { rows } = await pool.query('SELECT name FROM app_users WHERE email = $1', [email]);
    if (!rows[0]) {
      return NextResponse.json({ ok: false, error: 'No account found with this email.' }, { status: 404 });
    }

    const code = generateOtpCode();
    const codeHash = hashOtp(email, purpose, code);
    await pool.query('DELETE FROM email_otps WHERE email = $1 AND purpose = $2', [email, purpose]);
    await pool.query(
      `INSERT INTO email_otps (email, purpose, code_hash, expires_at)
       VALUES ($1, $2, $3, NOW() + INTERVAL '10 minutes')`,
      [email, purpose, codeHash]
    );

    await sendOtpEmail(email, purpose, code, String(rows[0].name || ''));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('POST /api/v1/auth/resend-otp error:', err);
    return NextResponse.json({ ok: false, error: 'Failed to resend code.' }, { status: 500 });
  }
}
