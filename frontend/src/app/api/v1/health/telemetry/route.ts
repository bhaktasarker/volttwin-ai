import { NextResponse } from 'next/server';
import { ensureSchema, getPool, isSupabaseSsl } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const upstream = process.env.TELEMETRY_BACKEND_URL;
  if (upstream) {
    try {
      const res = await fetch(`${upstream}/health`, { cache: 'no-store' });
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    } catch (err) {
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : 'Upstream error' },
        { status: 502 }
      );
    }
  }

  try {
    await ensureSchema();
    const pool = getPool();
    const [{ rows: tRows }, { rows: lRows }] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS total_rows FROM energy_telemetry'),
      pool.query('SELECT COUNT(*)::int AS ledger_rows FROM energy_daily_ledger'),
    ]);
    return NextResponse.json({
      ok: true,
      database: process.env.DB_NAME || 'postgres',
      provider: isSupabaseSsl() ? 'supabase' : 'postgresql',
      total_rows: tRows[0].total_rows,
      ledger_rows: lRows[0].ledger_rows,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Database error' },
      { status: 500 }
    );
  }
}
