import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const upstream = process.env.TELEMETRY_BACKEND_URL;
  const body = await req.json().catch(() => null);

  if (upstream) {
    try {
      const res = await fetch(`${upstream}/api/v1/telemetry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
      });
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    } catch (err) {
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : 'Upstream error' },
        { status: 502 }
      );
    }
  }

  const records = body?.records;
  if (!Array.isArray(records) || records.length === 0) {
    return NextResponse.json(
      { ok: false, error: 'records non-empty array required' },
      { status: 400 }
    );
  }

  try {
    await ensureSchema();
    const pool = getPool();
    const client = await pool.connect();
    try {
      const firstEventType = String(records[0]?.event_type ?? 'TELEMETRY');
      const firstBuildingId = String(body?.building_id ?? records[0]?.building_id ?? 'BLD_ENERGY_TWIN_01');
      if (firstEventType === 'PERIODIC_30S' || firstEventType === 'PERIODIC_10S' || firstEventType === 'INITIAL_SYNC') {
        const { rows: lastRows } = await client.query(
          `SELECT MAX(recorded_at) AS last_ts
           FROM energy_telemetry
           WHERE building_id = $1 AND event_type IN ('PERIODIC_30S', 'BACKGROUND_30S', 'PERIODIC_10S', 'INITIAL_SYNC')`,
          [firstBuildingId]
        );
        const lastTs = lastRows[0]?.last_ts ? new Date(lastRows[0].last_ts).getTime() : 0;
        if (lastTs > 0 && Date.now() - lastTs < 25000) {
          return NextResponse.json({ ok: true, inserted: 0, deduplicated: true, daily_ledger_saved: false });
        }
      }

      await client.query('BEGIN');

      let inserted = 0;
      for (const r of records) {
        const rawTime = r.recorded_at || r.timestamp;
        const parsedDate = rawTime ? new Date(rawTime) : new Date();
        const safeRecordedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

        const buildingId = String(r.building_id ?? 'BLD_ENERGY_TWIN_01');
        const floorNo = Number.isFinite(Number(r.floor_no)) ? Math.trunc(Number(r.floor_no)) : 1;
        const roomId = String(r.room_id ?? 'R-101');
        const deviceId = String(r.device_id ?? 'DEV-1');
        const status = String(r.status ?? 'ACTIVE');
        const powerWatts = Number(
          r.power_watts ?? r.total_power_watts ?? r.building_total_watts ?? 0
        );
        const energyKwh = Number(
          r.energy_kwh ?? r.total_energy_kwh ?? r.building_total_kwh ?? 0
        );
        const costBdt = Number(
          r.cost_bdt ?? r.total_cost_bdt ?? r.building_total_cost_bdt ?? 0
        );
        const eventType = String(r.event_type ?? 'TELEMETRY');
        const eventDetail = String(r.event_detail ?? '');

        if (
          !Number.isFinite(powerWatts) ||
          !Number.isFinite(energyKwh) ||
          !Number.isFinite(costBdt)
        ) {
          continue;
        }

        await client.query(
          `INSERT INTO energy_telemetry (
            building_id, floor_no, room_id, device_id, status,
            power_watts, energy_kwh, cost_bdt, recorded_at, event_type, event_detail
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            buildingId,
            floorNo,
            roomId,
            deviceId,
            status,
            powerWatts,
            energyKwh,
            costBdt,
            safeRecordedAt.toISOString(),
            eventType,
            eventDetail,
          ]
        );
        inserted++;
      }

      const ledger = body?.today_ledger;
      let dailyLedgerSaved = false;
      if (ledger !== undefined && ledger !== null) {
        const ledgerKwh = Number(ledger.kwh);
        const ledgerCost = Number(ledger.costTk);
        const rawDate =
          typeof body?.ledger_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.ledger_date)
            ? body.ledger_date
            : new Date().toISOString().slice(0, 10);

        if (
          !Number.isFinite(ledgerKwh) ||
          ledgerKwh < 0 ||
          !Number.isFinite(ledgerCost) ||
          ledgerCost < 0
        ) {
          throw new Error('Invalid today_ledger payload');
        }

        const ledgerBuildingId = String(
          body?.building_id ?? records[0]?.building_id ?? 'BLD_ENERGY_TWIN_01'
        );

        await client.query(
          `INSERT INTO energy_daily_ledger (building_id, ledger_date, total_kwh, total_cost_bdt, updated_at)
           VALUES ($1, $2::date, $3, $4, NOW())
           ON CONFLICT (building_id, ledger_date)
           DO UPDATE SET total_kwh = EXCLUDED.total_kwh,
                         total_cost_bdt = EXCLUDED.total_cost_bdt,
                         updated_at = NOW()`,
          [ledgerBuildingId, rawDate, ledgerKwh, ledgerCost]
        );
        dailyLedgerSaved = true;
      }

      await client.query('COMMIT');
      return NextResponse.json({ ok: true, inserted, daily_ledger_saved: dailyLedgerSaved });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('Telemetry insert error:', err);
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : 'Telemetry insert failed' },
        { status: 500 }
      );
    } finally {
      client.release();
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Database connection error' },
      { status: 500 }
    );
  }
}
