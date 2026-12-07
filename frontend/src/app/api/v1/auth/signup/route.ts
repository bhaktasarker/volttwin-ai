import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';
import {
  generateOtpCode,
  hashOtp,
  hashPassword,
  normalizeEmail,
  sendOtpEmail,
  validateEmailWithMx,
} from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = normalizeEmail(body.email);
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const org = typeof body.org === 'string' ? body.org.trim() : '';
    const role = typeof body.role === 'string' ? body.role : 'manager';
    const password = typeof body.password === 'string' ? body.password : '';
    const floor = role === 'general' && body.floor !== undefined && body.floor !== null
      ? Number(body.floor)
      : null;

    if (name.length < 2) {
      return NextResponse.json({ ok: false, error: 'Please enter your full name.' }, { status: 400 });
    }
    const mxCheck = await validateEmailWithMx(email);
    if (mxCheck.ok === false) {
      return NextResponse.json({ ok: false, error: mxCheck.error }, { status: 400 });
    }
    if (org.length < 2) {
      return NextResponse.json({ ok: false, error: 'Please enter your organization name.' }, { status: 400 });
    }
    if (!['manager', 'owner', 'general'].includes(role)) {
      return NextResponse.json({ ok: false, error: 'Invalid access role.' }, { status: 400 });
    }
    if (role === 'general' && (floor === null || ![0, 1, 2, 3].includes(floor))) {
      return NextResponse.json({ ok: false, error: 'Please select an assigned floor (1st–4th).' }, { status: 400 });
    }
    if (password.length < 8 || !(/[a-zA-Z]/.test(password) && /\d/.test(password))) {
      return NextResponse.json({ ok: false, error: 'Use 8+ characters mixing letters and numbers.' }, { status: 400 });
    }

    await ensureSchema();
    const pool = getPool();
    const { rows: existingRows } = await pool.query(
      'SELECT id, email_verified FROM app_users WHERE email = $1',
      [email]
    );

    if (existingRows[0]?.email_verified) {
      return NextResponse.json(
        { ok: false, error: 'An account with this email already exists.' },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(password);
    const hue = Math.floor(Math.random() * 360);
    const initialLog = JSON.stringify([{ t: Date.now(), m: 'Account created (pending email OTP)' }]);

    if (existingRows[0]) {
      await pool.query(
        `UPDATE app_users
         SET name = $2, phone = $3, org = $4, role = $5, assigned_floor = $6,
             password_hash = $7, activity_log = $8::jsonb
         WHERE email = $1`,
        [email, name, phone, org, role, floor, passwordHash, initialLog]
      );
    } else {
      const id = 'u_' + crypto.randomBytes(8).toString('hex');
      await pool.query(
        `INSERT INTO app_users (id, email, name, phone, org, role, assigned_floor, password_hash, email_verified, hue, activity_log)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, $9, $10::jsonb)`,
        [id, email, name, phone, org, role, floor, passwordHash, hue, initialLog]
      );
    }

    const code = generateOtpCode();
    const codeHash = hashOtp(email, 'signup', code);
    await pool.query('DELETE FROM email_otps WHERE email = $1 AND purpose = $2', [email, 'signup']);
    await pool.query(
      `INSERT INTO email_otps (email, purpose, code_hash, expires_at)
       VALUES ($1, 'signup', $2, NOW() + INTERVAL '10 minutes')`,
      [email, codeHash]
    );

    await sendOtpEmail(email, 'signup', code, name);

    return NextResponse.json({ ok: true, email, requiresOtp: true });
  } catch (err) {
    console.error('POST /api/v1/auth/signup error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Signup failed.' },
      { status: 500 }
    );
  }
}
