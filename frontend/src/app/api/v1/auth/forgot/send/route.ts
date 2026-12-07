import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';
import { generateOtpCode, hashOtp, normalizeEmail, sendOtpEmail } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return NextResponse.json({ ok: false, error: 'Enter a valid email address.' }, { status: 400 });
    }

    await ensureSchema();
    const pool = getPool();
    const { rows } = await pool.query('SELECT id, name FROM app_users WHERE email = $1', [email]);
    if (!rows[0]) {
      return NextResponse.json({ ok: false, error: 'No account found with this email.' }, { status: 404 });
    }

    const code = generateOtpCode();
    const codeHash = hashOtp(email, 'reset', code);
    await pool.query('DELETE FROM email_otps WHERE email = $1 AND purpose = $2', [email, 'reset']);
    await pool.query(
      `INSERT INTO email_otps (email, purpose, code_hash, expires_at)
       VALUES ($1, 'reset', $2, NOW() + INTERVAL '10 minutes')`,
      [email, codeHash]
    );

    await sendOtpEmail(email, 'reset', code, String(rows[0].name || ''));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('POST /api/v1/auth/forgot/send error:', err);
    return NextResponse.json({ ok: false, error: 'Failed to send reset code.' }, { status: 500 });
  }
}
