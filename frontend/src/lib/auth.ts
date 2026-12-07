import crypto from 'crypto';
import dns from 'dns';
import nodemailer from 'nodemailer';
import { cookies } from 'next/headers';

export const SESSION_COOKIE_NAME = 'et_auth_session';

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'trashmail.com',
  'throwawaymail.com',
  'fakeinbox.com',
  'getnada.com',
  'sharklasers.com',
  'example.com',
  'test.com',
  'fake.com',
  'invalid.com',
]);

function getAuthSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.DB_PASSWORD ||
    'volttwin-ai-fallback-auth-secret-change-me'
  );
}

export function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

export async function validateEmailWithMx(
  email: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  const domain = email.split('@')[1]?.toLowerCase() || '';
  if (!domain || DISPOSABLE_DOMAINS.has(domain)) {
    return { ok: false, error: 'Disposable or placeholder email domains are not allowed.' };
  }
  try {
    const mxPromise = dns.promises.resolveMx(domain);
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('DNS_TIMEOUT')), 3500)
    );
    const records = await Promise.race([mxPromise, timeoutPromise]);
    if (!Array.isArray(records) || records.length === 0) {
      return { ok: false, error: `Email domain "${domain}" cannot receive emails (no MX record).` };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'DNS_TIMEOUT') {
      return { ok: false, error: 'Could not verify email domain in time. Please try again.' };
    }
    return { ok: false, error: `Invalid or unreachable email domain "${domain}".` };
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtp(email: string, purpose: string, code: string): string {
  return crypto
    .createHmac('sha256', getAuthSecret())
    .update(`${email}:${purpose}:${code}`)
    .digest('hex');
}

export async function sendOtpEmail(
  toEmail: string,
  purpose: 'signup' | 'reset',
  code: string,
  userName = ''
): Promise<void> {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) {
    throw new Error('SMTP credentials are not configured on the server.');
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });

  const isSignup = purpose === 'signup';
  const subject = isSignup
    ? `${code} is your VoltTwin AI verification code`
    : `${code} is your VoltTwin AI password reset code`;
  const heading = isSignup ? 'Verify your email address' : 'Reset your password';
  const bodyLine = isSignup
    ? 'Use the 6-digit verification code below to activate your VoltTwin AI account:'
    : 'Use the 6-digit verification code below to reset your VoltTwin AI password:';

  const html = `
    <div style="font-family:Inter,system-ui,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:14px;background:#ffffff;color:#0f172a">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:16px">
        <span style="display:inline-block;padding:6px 12px;border-radius:999px;background:#0f766e;color:#ffffff;font-weight:700;font-size:13px">VoltTwin AI</span>
      </div>
      <h2 style="margin:0 0 8px;font-size:20px">${heading}</h2>
      <p style="margin:0 0 18px;color:#475569;font-size:14px;line-height:1.5">
        ${userName ? `Hi ${userName},<br/>` : ''}${bodyLine}
      </p>
      <div style="text-align:center;padding:16px;border-radius:12px;background:#f0fdfa;border:1px solid #99f6e4;margin-bottom:18px">
        <span style="font-size:32px;font-weight:800;letter-spacing:8px;color:#0f766e">${code}</span>
      </div>
      <p style="margin:0;color:#64748b;font-size:12px">
        This code expires in 10 minutes. If you did not request this, you can safely ignore this email.
      </p>
    </div>
  `;

  await transporter.sendMail({
    from: `"VoltTwin AI" <${user}>`,
    to: toEmail,
    subject,
    text: `${heading}\n\nYour 6-digit code: ${code}\n\nThis code expires in 10 minutes.`,
    html,
  });
}

export function signSessionToken(userId: string): string {
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getAuthSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.uid || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return String(parsed.uid);
  } catch {
    return null;
  }
}

export async function getSessionUserId(): Promise<string | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export function sanitizeUser(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    name: String(r.name),
    email: String(r.email),
    role: String(r.role),
    floor: r.assigned_floor !== null && r.assigned_floor !== undefined ? Number(r.assigned_floor) : null,
    org: String(r.org || ''),
    phone: String(r.phone || ''),
    theme: String(r.theme || 'auto'),
    hue: Number(r.hue ?? 168),
    photo: r.photo ? String(r.photo) : undefined,
    emailVerified: Boolean(r.email_verified),
    created: r.created_at ? new Date(String(r.created_at)).getTime() : Date.now(),
    last: r.last_login_at ? new Date(String(r.last_login_at)).getTime() : null,
    log: Array.isArray(r.activity_log) ? r.activity_log : [],
  };
}
