import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, ensureUiStateRow, getPool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function formatUiStateRow(r: Record<string, unknown>) {
  return {
    selectedZone: (r.selected_zone as string) ?? 'ALL',
    liftServiceOn: Boolean(r.lift_service_on),
    liftFloor: Number(r.lift_floor ?? 1),
    waterTankLiters:
      r.water_tank_liters !== null && r.water_tank_liters !== undefined
        ? Number(r.water_tank_liters)
        : null,
    waterPumpOn: Boolean(r.water_pump_on),
    phoneCount: Number(r.phone_count ?? 2),
    deviceOffState:
      r.device_off_state && typeof r.device_off_state === 'object' && !Array.isArray(r.device_off_state)
        ? r.device_off_state
        : {},
    deviceIdleState:
      r.device_idle_state && typeof r.device_idle_state === 'object' && !Array.isArray(r.device_idle_state)
        ? r.device_idle_state
        : {},
    dayLedger:
      r.day_ledger && typeof r.day_ledger === 'object' && !Array.isArray(r.day_ledger)
        ? r.day_ledger
        : null,
    updatedAt: r.updated_at,
  };
}

export async function GET() {
  const upstream = process.env.TELEMETRY_BACKEND_URL;
  if (upstream) {
    try {
      const res = await fetch(`${upstream}/api/v1/ui-state`, { cache: 'no-store' });
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Upstream error' },
        { status: 502 }
      );
    }
  }

  try {
    await ensureSchema();
    await ensureUiStateRow();
    const pool = getPool();
    const { rows } = await pool.query(
      `SELECT selected_zone, lift_service_on, lift_floor, water_tank_liters, water_pump_on,
              phone_count, device_off_state, device_idle_state, day_ledger, updated_at
       FROM ui_state WHERE id = 1`
    );
    const r = rows[0] || {};
    if (!r.day_ledger) {
      const todayKey = new Date().toISOString().slice(0, 10);
      const { rows: ledgerRows } = await pool.query(
        `SELECT total_kwh FROM energy_daily_ledger
         WHERE ledger_date = $1::date
         ORDER BY updated_at DESC LIMIT 1`,
        [todayKey]
      );
      if (ledgerRows[0] && Number.isFinite(Number(ledgerRows[0].total_kwh))) {
        const seeded = {
          date: todayKey,
          lastTickMs: Date.now(),
          buildingKwh: Math.max(0, Number(ledgerRows[0].total_kwh)),
          roomKwh: {},
        };
        await pool.query(`UPDATE ui_state SET day_ledger = $1::jsonb WHERE id = 1`, [
          JSON.stringify(seeded),
        ]);
        r.day_ledger = seeded;
      }
    }
    return NextResponse.json(formatUiStateRow(r));
  } catch (err) {
    console.error('GET /api/v1/ui-state error:', err);
    return NextResponse.json({ error: 'Failed to load UI state' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const upstream = process.env.TELEMETRY_BACKEND_URL;
  const body = await req.json().catch(() => ({}));

  if (upstream) {
    try {
      const res = await fetch(`${upstream}/api/v1/ui-state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
      });
      const data = await res.json();
      return NextResponse.json(data, { status: res.status });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Upstream error' },
        { status: 502 }
      );
    }
  }

  try {
    await ensureSchema();
    await ensureUiStateRow();
    const pool = getPool();

    const selectedZone =
      typeof body.selectedZone === 'string' && body.selectedZone.trim() !== ''
        ? body.selectedZone.trim()
        : null;

    const liftServiceOn =
      typeof body.liftServiceOn === 'boolean' ? body.liftServiceOn : null;

    const liftFloor =
      body.liftFloor !== undefined &&
      body.liftFloor !== null &&
      Number.isFinite(Number(body.liftFloor))
        ? Math.trunc(Number(body.liftFloor))
        : null;

    const waterTankLiters =
      body.waterTankLiters !== undefined &&
      body.waterTankLiters !== null &&
      Number.isFinite(Number(body.waterTankLiters))
        ? Number(body.waterTankLiters)
        : null;

    const waterPumpOn =
      typeof body.waterPumpOn === 'boolean' ? body.waterPumpOn : null;

    let phoneCount: number | null = null;
    if (body.phoneCount !== undefined) {
      const parsedPhoneCount = Number(body.phoneCount);
      if (!Number.isInteger(parsedPhoneCount) || parsedPhoneCount < 0 || parsedPhoneCount > 3) {
        return NextResponse.json(
          { ok: false, error: 'phoneCount must be an integer from 0 to 3' },
          { status: 400 }
        );
      }
      phoneCount = parsedPhoneCount;
    }

    let deviceOffStateJson: string | null = null;
    if (
      body.deviceOffState !== undefined &&
      body.deviceOffState !== null &&
      typeof body.deviceOffState === 'object' &&
      !Array.isArray(body.deviceOffState)
    ) {
      const sanitized: Record<string, number> = {};
      for (const [k, v] of Object.entries(body.deviceOffState)) {
        if (v) sanitized[String(k)] = 1;
      }
      deviceOffStateJson = JSON.stringify(sanitized);
    }

    let deviceIdleStateJson: string | null = null;
    if (
      body.deviceIdleState !== undefined &&
      body.deviceIdleState !== null &&
      typeof body.deviceIdleState === 'object' &&
      !Array.isArray(body.deviceIdleState)
    ) {
      const sanitized: Record<string, number> = {};
      for (const [k, v] of Object.entries(body.deviceIdleState)) {
        if (v) sanitized[String(k)] = 1;
      }
      deviceIdleStateJson = JSON.stringify(sanitized);
    }

    let dayLedgerJson: string | null = null;
    if (
      body.dayLedger !== undefined &&
      body.dayLedger !== null &&
      typeof body.dayLedger === 'object' &&
      !Array.isArray(body.dayLedger)
    ) {
      const incomingDate = typeof body.dayLedger.date === 'string' ? body.dayLedger.date : '';
      const incomingKwh = Number(body.dayLedger.buildingKwh);
      if (/^\d{4}-\d{2}-\d{2}$/.test(incomingDate) && Number.isFinite(incomingKwh) && incomingKwh >= 0) {
        const { rows: curRows } = await pool.query(`SELECT day_ledger FROM ui_state WHERE id = 1`);
        const cur = curRows[0]?.day_ledger;
        const curDate = cur && typeof cur.date === 'string' ? cur.date : '';
        const curKwh = cur && Number.isFinite(Number(cur.buildingKwh)) ? Number(cur.buildingKwh) : 0;
        if (!cur || curDate !== incomingDate || incomingKwh > curKwh) {
          dayLedgerJson = JSON.stringify({
            date: incomingDate,
            lastTickMs: Number(body.dayLedger.lastTickMs) || Date.now(),
            buildingKwh: incomingKwh,
            roomKwh:
              body.dayLedger.roomKwh && typeof body.dayLedger.roomKwh === 'object'
                ? body.dayLedger.roomKwh
                : {},
          });
        }
      }
    }

    const { rows } = await pool.query(
      `UPDATE ui_state
       SET selected_zone = COALESCE($1, selected_zone),
           lift_service_on = COALESCE($2, lift_service_on),
           lift_floor = COALESCE($3, lift_floor),
           water_tank_liters = COALESCE($4, water_tank_liters),
           water_pump_on = COALESCE($5, water_pump_on),
           phone_count = COALESCE($6, phone_count),
           device_off_state = COALESCE($7::jsonb, device_off_state),
           device_idle_state = COALESCE($8::jsonb, device_idle_state),
           day_ledger = COALESCE($9::jsonb, day_ledger),
           updated_at = NOW()
       WHERE id = 1
       RETURNING selected_zone, lift_service_on, lift_floor, water_tank_liters, water_pump_on,
                 phone_count, device_off_state, device_idle_state, day_ledger, updated_at`,
      [
        selectedZone,
        liftServiceOn,
        liftFloor,
        waterTankLiters,
        waterPumpOn,
        phoneCount,
        deviceOffStateJson,
        deviceIdleStateJson,
        dayLedgerJson,
      ]
    );

    return NextResponse.json(formatUiStateRow(rows[0] || {}));
  } catch (err) {
    console.error('POST /api/v1/ui-state error:', err);
    return NextResponse.json({ error: 'Failed to save UI state' }, { status: 500 });
  }
}
