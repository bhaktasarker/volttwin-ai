import os
import pickle
from functools import lru_cache
from dotenv import load_dotenv
import numpy as np
import pandas as pd
from sqlalchemy import create_engine, text

load_dotenv()

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://postgres:123456@localhost:5432/energy_twin_db",
)
MODEL_PATH = os.getenv("MODEL_PATH", "model.pkl")
DB_NAME = os.getenv("DB_NAME", "postgres")

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_size=2,
    max_overflow=2,
    pool_recycle=300,
)


def check_db_health():
    try:
        with engine.connect() as conn:
            total_rows = conn.execute(text("SELECT COUNT(*)::int FROM energy_telemetry")).scalar()
        artifact = load_trained_model()
        return {
            "ok": True,
            "database": DB_NAME,
            "total_rows": int(total_rows or 0),
            "model_loaded": bool(artifact and artifact.get("model") is not None),
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def load_recent_telemetry(
    limit: int = 500,
    building_id: str = "BLD_ENERGY_TWIN_01",
    floor_no: int | None = None,
    room_ids: list[str] | None = None,
    device_id: str | None = None,
) -> pd.DataFrame:
    """Load telemetry only from the requested building/location scope."""
    conditions = ["building_id = :building_id"]
    params = {"building_id": building_id, "lim": limit}

    if floor_no is not None:
        conditions.append("floor_no = :floor_no")
        params["floor_no"] = floor_no
    if room_ids:
        conditions.append("room_id = ANY(:room_ids)")
        params["room_ids"] = room_ids
    if device_id:
        conditions.append("device_id = :device_id")
        params["device_id"] = device_id

    query = text(f"""
        SELECT date_trunc('second', recorded_at) AS recorded_at,
               MAX(floor_no)::int AS floor_no,
               SUM(power_watts)::double precision AS power_watts,
               SUM(energy_kwh)::double precision AS energy_kwh,
               SUM(cost_bdt)::double precision AS cost_bdt
        FROM energy_telemetry
        WHERE {' AND '.join(conditions)}
        GROUP BY date_trunc('second', recorded_at)
        ORDER BY date_trunc('second', recorded_at) DESC
        LIMIT :lim
    """)
    with engine.connect() as conn:
        df = pd.read_sql(query, conn, params=params)
    if df.empty:
        return df
    df["recorded_at"] = pd.to_datetime(df["recorded_at"], utc=True, errors="coerce")
    df["power_watts"] = pd.to_numeric(df["power_watts"], errors="coerce")
    df["floor_no"] = pd.to_numeric(df["floor_no"], errors="coerce").fillna(1)
    df = df.dropna(subset=["recorded_at", "power_watts"]).sort_values("recorded_at").reset_index(drop=True)
    return df


@lru_cache(maxsize=1)
def load_trained_model():
    """Load the model once per Python process and reuse the cached artifact."""
    if not os.path.exists(MODEL_PATH):
        return None
    try:
        with open(MODEL_PATH, "rb") as f:
            data = pickle.load(f)
        if isinstance(data, dict) and "model" in data:
            return data
        return {"model": data, "feature_cols": None, "trained_rows": None}
    except Exception as exc:
        print(f"Warning: could not load {MODEL_PATH}: {exc}")
        return None


def generate_forecasts(
    building_id: str = "BLD_ENERGY_TWIN_01",
    floor_no: int | None = None,
    room_ids: list[str] | None = None,
    device_id: str | None = None,
):
    df = load_recent_telemetry(
        limit=500,
        building_id=building_id,
        floor_no=floor_no,
        room_ids=room_ids,
        device_id=device_id,
    )
    artifact = load_trained_model()

    if df.empty:
        return {
            "database": DB_NAME,
            "scope": {
                "building_id": building_id,
                "floor_no": floor_no,
                "room_ids": room_ids or [],
                "device_id": device_id,
            },
            "data_available": False,
            "model_used": None,
            "history_points_used": 0,
            "message": "No telemetry records found for the requested scope.",
            "forecasts": {"1h": [], "24h": [], "7d": []},
        }

    base_power = float(df["power_watts"].iloc[-1])
    last_floor = float(df["floor_no"].iloc[-1])
    last_ts = df["recorded_at"].iloc[-1]
    history_series = [float(v) for v in df["power_watts"].tail(20).tolist()]

    model_obj = artifact["model"] if artifact else None
    use_ml = (
        model_obj is not None
        and hasattr(model_obj, "predict")
        and len(history_series) >= 3
    )

    validation = {
        "evaluated": False,
        "split": "80/20 time-based holdout",
        "sample_count": 0,
        "mae_watts": None,
        "rmse_watts": None,
        "wape_pct": None,
    }
    if len(df) >= 25:
        split_idx = max(3, int(len(df) * 0.8))
        actuals = df["power_watts"].iloc[split_idx:].to_numpy(dtype=float)
        if use_ml:
            holdout_feats = pd.DataFrame({
                "hour": df["recorded_at"].dt.hour.iloc[split_idx:].to_numpy(),
                "day_of_week": df["recorded_at"].dt.dayofweek.iloc[split_idx:].to_numpy(),
                "floor_no": df["floor_no"].iloc[split_idx:].to_numpy(),
                "lag_1": df["power_watts"].shift(1).iloc[split_idx:].to_numpy(),
                "lag_2": df["power_watts"].shift(2).iloc[split_idx:].to_numpy(),
                "rolling_mean_3": df["power_watts"].rolling(3).mean().shift(1).iloc[split_idx:].to_numpy(),
            })
            preds_holdout = np.maximum(0.0, model_obj.predict(holdout_feats))
        else:
            preds_holdout = np.maximum(
                0.0,
                df["power_watts"].rolling(3).mean().shift(1).iloc[split_idx:].to_numpy(dtype=float),
            )
        if len(actuals) > 0:
            abs_err = np.abs(actuals - preds_holdout)
            actual_sum = float(np.sum(np.abs(actuals)))
            validation = {
                "evaluated": True,
                "split": "80/20 time-based holdout",
                "sample_count": int(len(actuals)),
                "mae_watts": round(float(np.mean(abs_err)), 1),
                "rmse_watts": round(float(np.sqrt(np.mean(abs_err ** 2))), 1),
                "wape_pct": round((float(np.sum(abs_err)) / actual_sum) * 100.0, 2) if actual_sum > 0 else 0.0,
            }

    def predict_horizon(steps: int, horizon_seconds: int) -> list[dict]:
        """Generate evenly spaced predictions across the requested horizon."""
        preds = []
        buf = list(history_series[-3:]) if len(history_series) >= 3 else [base_power, base_power, base_power]
        interval_seconds = horizon_seconds / steps

        for i in range(1, steps + 1):
            cur_ts = last_ts + pd.Timedelta(seconds=interval_seconds * i)
            if use_ml:
                feat_row = pd.DataFrame([{
                    "hour": cur_ts.hour,
                    "day_of_week": cur_ts.day_of_week,
                    "floor_no": last_floor,
                    "lag_1": buf[-1],
                    "lag_2": buf[-2],
                    "rolling_mean_3": float(np.mean(buf[-3:])),
                }])
                val = float(model_obj.predict(feat_row)[0])
            else:
                val = float(np.mean(buf[-3:]))

            val = max(0.0, round(val, 2))
            buf.append(val)
            preds.append({
                "step": i,
                "recorded_at": cur_ts.isoformat(),
                "predicted_power_watts": val,
                "predicted_energy_kwh": round((val * (interval_seconds / 3600.0)) / 1000.0, 5),
            })
        return preds

    return {
        "database": DB_NAME,
        "scope": {
            "building_id": building_id,
            "floor_no": floor_no,
            "room_ids": room_ids or [],
            "device_id": device_id,
        },
        "data_available": True,
        "model_used": "RandomForestRegressor(model.pkl)" if use_ml else "BaselineFallback",
        "history_points_used": len(df),
        "validation": validation,
        "forecasts": {
            "1h": predict_horizon(12, 60 * 60),
            "24h": predict_horizon(24, 24 * 60 * 60),
            "7d": predict_horizon(7, 7 * 24 * 60 * 60),
        },
    }
