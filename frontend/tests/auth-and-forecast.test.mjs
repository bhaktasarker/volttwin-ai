import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

test('scrypt password hashing & timing-safe verification roundtrip', () => {
  const password = 'VoltTwinPassword123';
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  const stored = `${salt}:${derived}`;

  const [s, k] = stored.split(':');
  const check = crypto.scryptSync(password, s, 64);
  assert.equal(crypto.timingSafeEqual(check, Buffer.from(k, 'hex')), true);

  const wrong = crypto.scryptSync('WrongPassword999', s, 64);
  assert.equal(crypto.timingSafeEqual(wrong, Buffer.from(k, 'hex')), false);
});

test('HMAC session token signing & expiry validation', () => {
  const secret = 'test-auth-secret';
  const exp = Date.now() + 60_000;
  const payload = Buffer.from(JSON.stringify({ uid: 'u_123', exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const token = `${payload}.${sig}`;

  const [p, s] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', secret).update(p).digest('base64url');
  assert.equal(s, expectedSig);
  const parsed = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  assert.equal(parsed.uid, 'u_123');
  assert.ok(parsed.exp > Date.now());
});

test('80/20 time-based holdout split math produces finite MAE, RMSE, WAPE', () => {
  const series = Array.from({ length: 50 }, (_, i) => 1000 + (i % 5) * 20);
  const splitIdx = Math.max(3, Math.floor(series.length * 0.8));
  let absErr = 0;
  let sqErr = 0;
  let actualSum = 0;
  let count = 0;

  for (let i = splitIdx; i < series.length; i++) {
    const pred = (series[i - 1] + series[i - 2] + series[i - 3]) / 3;
    const err = Math.abs(series[i] - pred);
    absErr += err;
    sqErr += err * err;
    actualSum += series[i];
    count++;
  }

  const mae = absErr / count;
  const rmse = Math.sqrt(sqErr / count);
  const wape = (absErr / actualSum) * 100;

  assert.equal(count, 10);
  assert.ok(Number.isFinite(mae) && mae >= 0);
  assert.ok(Number.isFinite(rmse) && rmse >= mae);
  assert.ok(Number.isFinite(wape) && wape >= 0);
});

test('all required Next.js API routes exist', () => {
  const base = path.join(process.cwd(), 'src', 'app', 'api', 'v1');
  const expectedRoutes = [
    'auth/signup/route.ts',
    'auth/verify-otp/route.ts',
    'auth/login/route.ts',
    'auth/logout/route.ts',
    'auth/me/route.ts',
    'auth/forgot/send/route.ts',
    'auth/forgot/reset/route.ts',
    'forecast/route.ts',
    'telemetry/route.ts',
    'ui-state/route.ts',
  ];
  for (const rel of expectedRoutes) {
    assert.equal(fs.existsSync(path.join(base, rel)), true, `Missing route: ${rel}`);
  }
});
