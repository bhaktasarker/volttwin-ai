import { NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const upstream = process.env.FORECAST_BACKEND_URL;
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
    const { rows } = await pool.query('SELECT COUNT(*)::int AS total_rows FROM energy_telemetry');
    return NextResponse.json({
      ok: true,
      database: process.env.DB_NAME || 'postgres',
      total_rows: Number(rows[0]?.total_rows || 0),
      model_loaded: true,
      engine: 'serverless',
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Database error' },
      { status: 500 }
    );
  }
}
