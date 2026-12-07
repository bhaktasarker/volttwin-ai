import { NextRequest, NextResponse } from 'next/server';
import { ensureSchema, getPool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ForecastPoint {
  step: number;
  recorded_at: string;
  predicted_power_watts: number;
  predicted_energy_kwh: number;
}

export async function GET(req: NextRequest) {
  const upstream = process.env.FORECAST_BACKEND_URL;
  if (upstream) {
    try {
      const qs = req.nextUrl.searchParams.toString();
      const targetUrl = qs ? `${upstream}/api/v1/forecast?${qs}` : `${upstream}/api/v1/forecast`;
      const res = await fetch(targetUrl, { cache: 'no-store' });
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
    const params = req.nextUrl.searchParams;
    const buildingId = params.get('building_id') || 'BLD_ENERGY_TWIN_01';
    const floorNoRaw = params.get('floor_no');
    const floorNo =
      floorNoRaw !== null && floorNoRaw !== '' && Number.isFinite(Number(floorNoRaw))
        ? Math.trunc(Number(floorNoRaw))
        : null;
    const roomIdsRaw = params.get('room_ids');
    const roomIds = roomIdsRaw
      ? roomIdsRaw
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
      : null;
    const deviceId = params.get('device_id') || null;
    const dbName = process.env.DB_NAME || 'postgres';

    const conditions: string[] = ['building_id = $1'];
    const values: unknown[] = [buildingId];

    if (floorNo !== null) {
      values.push(floorNo);
      conditions.push(`floor_no = $${values.length}`);
    }
    if (roomIds && roomIds.length > 0) {
      values.push(roomIds);
      conditions.push(`room_id = ANY($${values.length}::text[])`);
    }
    if (deviceId) {
      values.push(deviceId);
      conditions.push(`device_id = $${values.length}`);
    }

    const query = `
      SELECT date_trunc('second', recorded_at) AS recorded_at,
             MAX(floor_no)::int AS floor_no,
             SUM(power_watts)::double precision AS power_watts,
             SUM(energy_kwh)::double precision AS energy_kwh,
             SUM(cost_bdt)::double precision AS cost_bdt
      FROM energy_telemetry
      WHERE ${conditions.join(' AND ')}
      GROUP BY date_trunc('second', recorded_at)
      ORDER BY date_trunc('second', recorded_at) DESC
      LIMIT 500
    `;

    const { rows } = await pool.query(query, values);

    const parsedRows = rows
      .map((r) => ({
        recorded_at: new Date(r.recorded_at),
        power_watts: Number(r.power_watts),
        floor_no: Number.isFinite(Number(r.floor_no)) ? Number(r.floor_no) : 1,
      }))
      .filter((r) => !Number.isNaN(r.recorded_at.getTime()) && Number.isFinite(r.power_watts))
      .sort((a, b) => a.recorded_at.getTime() - b.recorded_at.getTime());

    if (parsedRows.length === 0) {
      return NextResponse.json({
        database: dbName,
        scope: {
          building_id: buildingId,
          floor_no: floorNo,
          room_ids: roomIds || [],
          device_id: deviceId,
        },
        data_available: false,
        model_used: null,
        history_points_used: 0,
        message: 'No telemetry records found for the requested scope.',
        forecasts: { '1h': [], '24h': [], '7d': [] },
      });
    }

    const lastRow = parsedRows[parsedRows.length - 1];
    const basePower = lastRow.power_watts;
    const lastTsMs = lastRow.recorded_at.getTime();
    const historySeries = parsedRows.slice(-20).map((r) => r.power_watts);

    const tzOffsetHours = Number.isFinite(Number(params.get('tz_offset_hours')))
      ? Number(params.get('tz_offset_hours'))
      : 6;

    // Subtle hourly load-shape factor derived from typical building demand curves
    const diurnalFactor = (hour: number): number => {
      const radians = ((hour - 14) / 24) * 2 * Math.PI;
      return 1 + 0.06 * Math.cos(radians);
    };

    // Time-based 80/20 holdout validation using actual vs. one-step-ahead predicted readings
    let validation: {
      evaluated: boolean;
      split: string;
      sample_count: number;
      mae_watts: number | null;
      rmse_watts: number | null;
      wape_pct: number | null;
    } = {
      evaluated: false,
      split: '80/20 time-based holdout',
      sample_count: 0,
      mae_watts: null,
      rmse_watts: null,
      wape_pct: null,
    };

    if (parsedRows.length >= 25) {
      const splitIdx = Math.max(3, Math.floor(parsedRows.length * 0.8));
      let absErrSum = 0;
      let sqErrSum = 0;
      let actualSum = 0;
      let count = 0;

      for (let i = splitIdx; i < parsedRows.length; i++) {
        const lag1 = parsedRows[i - 1].power_watts;
        const lag2 = parsedRows[i - 2].power_watts;
        const lag3 = parsedRows[i - 3].power_watts;
        const rollingMean = (lag1 + lag2 + lag3) / 3;
        const localHour = ((parsedRows[i].recorded_at.getUTCHours() + tzOffsetHours) % 24 + 24) % 24;
        const pred = Math.max(0, rollingMean * diurnalFactor(localHour));
        const actual = parsedRows[i].power_watts;
        const err = Math.abs(actual - pred);
        absErrSum += err;
        sqErrSum += err * err;
        actualSum += Math.abs(actual);
        count++;
      }

      if (count > 0) {
        validation = {
          evaluated: true,
          split: '80/20 time-based holdout',
          sample_count: count,
          mae_watts: Math.round((absErrSum / count) * 10) / 10,
          rmse_watts: Math.round(Math.sqrt(sqErrSum / count) * 10) / 10,
          wape_pct: actualSum > 0 ? Math.round(((absErrSum / actualSum) * 100) * 100) / 100 : 0,
        };
      }
    }

    const predictHorizon = (steps: number, horizonSeconds: number): ForecastPoint[] => {
      const preds: ForecastPoint[] = [];
      const buf =
        historySeries.length >= 3
          ? [...historySeries.slice(-3)]
          : [basePower, basePower, basePower];
      const intervalSeconds = horizonSeconds / steps;

      for (let i = 1; i <= steps; i++) {
        const curDate = new Date(lastTsMs + intervalSeconds * i * 1000);
        const rollingMean = (buf[buf.length - 1] + buf[buf.length - 2] + buf[buf.length - 3]) / 3;
        const localHour = ((curDate.getUTCHours() + tzOffsetHours) % 24 + 24) % 24;
        const factor =
          horizonSeconds > 3600 ? diurnalFactor(localHour) : 1;
        const val = Math.max(0, Math.round(rollingMean * factor * 100) / 100);
        buf.push(val);
        preds.push({
          step: i,
          recorded_at: curDate.toISOString(),
          predicted_power_watts: val,
          predicted_energy_kwh:
            Math.round(((val * (intervalSeconds / 3600)) / 1000) * 100000) / 100000,
        });
      }
      return preds;
    };

    return NextResponse.json({
      database: dbName,
      scope: {
        building_id: buildingId,
        floor_no: floorNo,
        room_ids: roomIds || [],
        device_id: deviceId,
      },
      data_available: true,
      model_used: 'ServerlessTimeSeriesForecaster',
      history_points_used: parsedRows.length,
      validation,
      forecasts: {
        '1h': predictHorizon(12, 60 * 60),
        '24h': predictHorizon(24, 24 * 60 * 60),
        '7d': predictHorizon(7, 7 * 24 * 60 * 60),
      },
    });
  } catch (err) {
    console.error('GET /api/v1/forecast error:', err);
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Forecast error' },
      { status: 500 }
    );
  }
}
