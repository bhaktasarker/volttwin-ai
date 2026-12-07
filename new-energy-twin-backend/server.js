import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import pg from 'pg';

const { Pool } = pg;
const app = express();
const PORT = Number(process.env.PORT || 4001);

const defaultOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5500',
  'http://127.0.0.1:5500',
];

const allowedOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
  : defaultOrigins;

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '10mb' }));

const useSsl =
  process.env.DB_SSL === 'true' ||
  (process.env.DB_HOST && process.env.DB_HOST.includes('supabase'));

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'postgres',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '123456',
  ssl: useSsl ? { rejectUnauthorized: false } : false,
  max: 3,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL idle client error:', err.message);
});

async function ensureSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS energy_telemetry (
      id BIGSERIAL PRIMARY KEY,
      building_id TEXT NOT NULL,
      floor_no INTEGER NOT NULL,
      room_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      status TEXT NOT NULL,
      power_watts DOUBLE PRECISION NOT NULL,
      energy_kwh DOUBLE PRECISION NOT NULL,
      cost_bdt DOUBLE PRECISION NOT NULL,
      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      event_type TEXT NOT NULL DEFAULT 'TELEMETRY',
      event_detail TEXT NOT NULL DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_energy_telemetry_building_time
      ON energy_telemetry (building_id, recorded_at DESC);

    CREATE INDEX IF NOT EXISTS idx_energy_telemetry_scope
      ON energy_telemetry (building_id, floor_no, room_id, device_id, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS energy_daily_ledger (
      building_id TEXT NOT NULL,
      ledger_date DATE NOT NULL,
      total_kwh DOUBLE PRECISION NOT NULL DEFAULT 0,
      total_cost_bdt DOUBLE PRECISION NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (building_id, ledger_date)
    );

    CREATE TABLE IF NOT EXISTS ui_state (
      id INTEGER PRIMARY KEY,
      selected_zone TEXT NOT NULL DEFAULT 'ALL',
      lift_service_on BOOLEAN NOT NULL DEFAULT TRUE,
      lift_floor INTEGER NOT NULL DEFAULT 1,
      water_tank_liters DOUBLE PRECISION,
      water_pump_on BOOLEAN NOT NULL DEFAULT FALSE,
      phone_count INTEGER NOT NULL DEFAULT 2,
      device_off_state JSONB NOT NULL DEFAULT '{}'::jsonb,
      device_idle_state JSONB NOT NULL DEFAULT '{}'::jsonb,
      day_ledger JSONB,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE ui_state ADD COLUMN IF NOT EXISTS device_off_state JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE ui_state ADD COLUMN IF NOT EXISTS device_idle_state JSONB NOT NULL DEFAULT '{}'::jsonb;
    ALTER TABLE ui_state ADD COLUMN IF NOT EXISTS day_ledger JSONB;
  `);
  await ensureUiStateRow();
}

async function ensureUiStateRow() {
  await pool.query(`
    INSERT INTO ui_state (id, selected_zone, lift_service_on, lift_floor, water_tank_liters, water_pump_on, phone_count)
    VALUES (1, 'ALL', TRUE, 1, NULL, FALSE, 2)
    ON CONFLICT (id) DO NOTHING
  `);
}

app.get('/health', async (_req, res) => {
  try {
    const [{ rows: tRows }, { rows: lRows }] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS total_rows FROM energy_telemetry'),
      pool.query('SELECT COUNT(*)::int AS ledger_rows FROM energy_daily_ledger'),
    ]);
    res.json({
      ok: true,
      database: process.env.DB_NAME || 'postgres',
      provider: useSsl ? 'supabase' : 'postgresql',
      total_rows: tRows[0].total_rows,
      ledger_rows: lRows[0].ledger_rows,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/v1/telemetry/recent', async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 25)));
    const { rows } = await pool.query(
      `SELECT id, building_id, floor_no, room_id, device_id, status,
              power_watts, energy_kwh, cost_bdt, recorded_at, event_type, event_detail
       FROM energy_telemetry
       ORDER BY recorded_at DESC, id DESC
       LIMIT $1`,
      [limit]
    );
    res.json({ ok: true, count: rows.length, records: rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/v1/telemetry', async (req, res) => {
  const records = req.body?.records;
  if (!Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ ok: false, error: 'records non-empty array required' });
  }

  const client = await pool.connect();
  try {
    const firstEventType = String(records[0]?.event_type ?? 'TELEMETRY');
    const firstBuildingId = String(req.body?.building_id ?? records[0]?.building_id ?? 'BLD_ENERGY_TWIN_01');
    if (firstEventType === 'PERIODIC_30S' || firstEventType === 'PERIODIC_10S' || firstEventType === 'INITIAL_SYNC') {
      const { rows: lastRows } = await client.query(
        `SELECT MAX(recorded_at) AS last_ts
         FROM energy_telemetry
         WHERE building_id = $1 AND event_type IN ('PERIODIC_30S', 'BACKGROUND_30S', 'PERIODIC_10S', 'INITIAL_SYNC')`,
        [firstBuildingId]
      );
      const lastTs = lastRows[0]?.last_ts ? new Date(lastRows[0].last_ts).getTime() : 0;
      if (lastTs > 0 && Date.now() - lastTs < 25000) {
        return res.status(200).json({ ok: true, inserted: 0, deduplicated: true, daily_ledger_saved: false });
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
      const powerWatts = Number(r.power_watts ?? r.total_power_watts ?? r.building_total_watts ?? 0);
      const energyKwh = Number(r.energy_kwh ?? r.total_energy_kwh ?? r.building_total_kwh ?? 0);
      const costBdt = Number(r.cost_bdt ?? r.total_cost_bdt ?? r.building_total_cost_bdt ?? 0);
      const eventType = String(r.event_type ?? 'TELEMETRY');
      const eventDetail = String(r.event_detail ?? '');

      if (!Number.isFinite(powerWatts) || !Number.isFinite(energyKwh) || !Number.isFinite(costBdt)) {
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

    const ledger = req.body?.today_ledger;
    let dailyLedgerSaved = false;
    if (ledger !== undefined && ledger !== null) {
      const ledgerKwh = Number(ledger.kwh);
      const ledgerCost = Number(ledger.costTk);
      const rawDate =
        typeof req.body?.ledger_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.ledger_date)
          ? req.body.ledger_date
          : new Date().toISOString().slice(0, 10);

      if (!Number.isFinite(ledgerKwh) || ledgerKwh < 0 || !Number.isFinite(ledgerCost) || ledgerCost < 0) {
        throw new Error('Invalid today_ledger payload');
      }

      const ledgerBuildingId = String(
        req.body?.building_id ?? records[0]?.building_id ?? 'BLD_ENERGY_TWIN_01'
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
    return res.status(200).json({ ok: true, inserted, daily_ledger_saved: dailyLedgerSaved });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Telemetry insert error:', err.message);
    return res.status(500).json({ ok: false, error: err.message });
  } finally {
    client.release();
  }
});

function formatUiStateRow(r) {
  return {
    selectedZone: r.selected_zone ?? 'ALL',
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

app.get('/api/v1/ui-state', async (_req, res) => {
  try {
    await ensureUiStateRow();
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
    res.json(formatUiStateRow(r));
  } catch (err) {
    console.error('GET /api/v1/ui-state error:', err.message);
    res.status(500).json({ error: 'Failed to load UI state' });
  }
});

app.post('/api/v1/ui-state', async (req, res) => {
  try {
    await ensureUiStateRow();
    const body = req.body || {};

    const selectedZone =
      typeof body.selectedZone === 'string' && body.selectedZone.trim() !== ''
        ? body.selectedZone.trim()
        : null;

    const liftServiceOn =
      typeof body.liftServiceOn === 'boolean' ? body.liftServiceOn : null;

    const liftFloor =
      body.liftFloor !== undefined && body.liftFloor !== null && Number.isFinite(Number(body.liftFloor))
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

    let phoneCount = null;
    if (body.phoneCount !== undefined) {
      const parsedPhoneCount = Number(body.phoneCount);
      if (!Number.isInteger(parsedPhoneCount) || parsedPhoneCount < 0 || parsedPhoneCount > 3) {
        return res.status(400).json({ ok: false, error: 'phoneCount must be an integer from 0 to 3' });
      }
      phoneCount = parsedPhoneCount;
    }

    let deviceOffStateJson = null;
    if (body.deviceOffState !== undefined && body.deviceOffState !== null && typeof body.deviceOffState === 'object' && !Array.isArray(body.deviceOffState)) {
      const sanitized = {};
      for (const [k, v] of Object.entries(body.deviceOffState)) {
        if (v) sanitized[String(k)] = 1;
      }
      deviceOffStateJson = JSON.stringify(sanitized);
    }

    let deviceIdleStateJson = null;
    if (body.deviceIdleState !== undefined && body.deviceIdleState !== null && typeof body.deviceIdleState === 'object' && !Array.isArray(body.deviceIdleState)) {
      const sanitized = {};
      for (const [k, v] of Object.entries(body.deviceIdleState)) {
        if (v) sanitized[String(k)] = 1;
      }
      deviceIdleStateJson = JSON.stringify(sanitized);
    }

    let dayLedgerJson = null;
    if (body.dayLedger !== undefined && body.dayLedger !== null && typeof body.dayLedger === 'object' && !Array.isArray(body.dayLedger)) {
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

    res.json(formatUiStateRow(rows[0] || {}));
  } catch (err) {
    console.error('POST /api/v1/ui-state error:', err.message);
    res.status(500).json({ error: 'Failed to save UI state' });
  }
});

ensureSchema()
  .then(() => {
    app.listen(PORT, '127.0.0.1', () => {
      console.log(`Node Telemetry Server running on http://127.0.0.1:${PORT} (DB: ${process.env.DB_HOST}/${process.env.DB_NAME})`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database schema:', err);
    process.exit(1);
  });
