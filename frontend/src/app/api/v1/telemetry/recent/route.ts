import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const limitParam = req.nextUrl.searchParams.get('limit') || '25';
  const upstream = process.env.TELEMETRY_BACKEND_URL;

  if (upstream) {
    try {
      const res = await fetch(
        `${upstream}/api/v1/telemetry/recent?limit=${encodeURIComponent(limitParam)}`,
        { cache: 'no-store' }
      );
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
    const limit = Math.min(200, Math.max(1, Number(limitParam) || 25));
    const { rows } = await pool.query(
      `SELECT id, building_id, floor_no, room_id, device_id, status,
              power_watts, energy_kwh, cost_bdt, recorded_at, event_type, event_detail
       FROM energy_telemetry
       ORDER BY recorded_at DESC, id DESC
       LIMIT $1`,
      [limit]
    );
    return NextResponse.json({ ok: true, count: rows.length, records: rows });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Database error' },
      { status: 500 }
    );
  }
}
