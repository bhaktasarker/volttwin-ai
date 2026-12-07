import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('init_db.sql defines all core telemetry and shared state tables', () => {
  const sql = fs.readFileSync(path.join(process.cwd(), 'init_db.sql'), 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS energy_telemetry/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS energy_daily_ledger/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS ui_state/i);
  assert.match(sql, /device_off_state/i);
  assert.match(sql, /device_idle_state/i);
  assert.match(sql, /day_ledger/i);
});

test('server.js configures bounded pool size and periodic telemetry deduplication', () => {
  const src = fs.readFileSync(path.join(process.cwd(), 'server.js'), 'utf8');
  assert.match(src, /max:\s*3/);
  assert.match(src, /deduplicated:\s*true/);
  assert.match(src, /PERIODIC_30S/);
});
