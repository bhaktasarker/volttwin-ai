import { Pool } from 'pg';

const globalForPg = globalThis as unknown as {
  __energyTwinPool?: Pool;
  __energyTwinSchemaReady?: Promise<void>;
};

function createPool(): Pool {
  const useSsl =
    process.env.DB_SSL === 'true' ||
    Boolean(process.env.DB_HOST && process.env.DB_HOST.includes('supabase')) ||
    Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.includes('supabase'));

  if (!process.env.DB_HOST && process.env.DATABASE_URL) {
    const cleanUrl = process.env.DATABASE_URL.replace('postgresql+psycopg2://', 'postgresql://');
    return new Pool({
      connectionString: cleanUrl,
      ssl: useSsl ? { rejectUnauthorized: false } : false,
      max: 3,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
    });
  }

  return new Pool({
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
}

export function getPool(): Pool {
  if (!globalForPg.__energyTwinPool) {
    globalForPg.__energyTwinPool = createPool();
    globalForPg.__energyTwinPool.on('error', (err) => {
      console.error('Unexpected PostgreSQL idle client error:', err.message);
    });
  }
  return globalForPg.__energyTwinPool;
}

export function isSupabaseSsl(): boolean {
  return (
    process.env.DB_SSL === 'true' ||
    Boolean(process.env.DB_HOST && process.env.DB_HOST.includes('supabase')) ||
    Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.includes('supabase'))
  );
}

export async function ensureUiStateRow(): Promise<void> {
  const pool = getPool();
  await pool.query(`
    INSERT INTO ui_state (id, selected_zone, lift_service_on, lift_floor, water_tank_liters, water_pump_on, phone_count)
    VALUES (1, 'ALL', TRUE, 1, NULL, FALSE, 2)
    ON CONFLICT (id) DO NOTHING
  `);
}

export async function ensureSchema(): Promise<void> {
  if (!globalForPg.__energyTwinSchemaReady) {
    globalForPg.__energyTwinSchemaReady = (async () => {
      const pool = getPool();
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

        CREATE TABLE IF NOT EXISTS app_users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          org TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL,
          assigned_floor INTEGER,
          password_hash TEXT NOT NULL,
          email_verified BOOLEAN NOT NULL DEFAULT FALSE,
          theme TEXT NOT NULL DEFAULT 'auto',
          hue INTEGER NOT NULL DEFAULT 168,
          photo TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_login_at TIMESTAMPTZ,
          activity_log JSONB NOT NULL DEFAULT '[]'::jsonb
        );

        CREATE TABLE IF NOT EXISTS email_otps (
          id BIGSERIAL PRIMARY KEY,
          email TEXT NOT NULL,
          purpose TEXT NOT NULL,
          code_hash TEXT NOT NULL,
          tries INTEGER NOT NULL DEFAULT 0,
          expires_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_email_otps_lookup
          ON email_otps (email, purpose, created_at DESC);
      `);
      await ensureUiStateRow();
    })().catch((err) => {
      globalForPg.__energyTwinSchemaReady = undefined;
      throw err;
    });
  }
  return globalForPg.__energyTwinSchemaReady;
}
