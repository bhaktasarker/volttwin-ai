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

INSERT INTO ui_state (id, selected_zone, lift_service_on, lift_floor, water_tank_liters, water_pump_on, phone_count)
VALUES (1, 'ALL', TRUE, 1, NULL, FALSE, 2)
ON CONFLICT (id) DO NOTHING;
