import os
import pickle
from dotenv import load_dotenv
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sqlalchemy import create_engine, text

load_dotenv()

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg2://postgres:123456@localhost:5432/energy_twin_db",
)
MODEL_PATH = os.getenv("MODEL_PATH", "model.pkl")


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    out["recorded_at"] = pd.to_datetime(out["recorded_at"], utc=True, errors="coerce")
    out["power_watts"] = pd.to_numeric(out["power_watts"], errors="coerce")
    out["floor_no"] = pd.to_numeric(out["floor_no"], errors="coerce").fillna(1)
    out = out.dropna(subset=["recorded_at", "power_watts"]).sort_values("recorded_at").reset_index(drop=True)

    out["hour"] = out["recorded_at"].dt.hour
    out["day_of_week"] = out["recorded_at"].dt.dayofweek
    out["lag_1"] = out["power_watts"].shift(1)
    out["lag_2"] = out["power_watts"].shift(2)
    out["rolling_mean_3"] = out["power_watts"].rolling(3).mean()
    return out


def main():
    engine = create_engine(DATABASE_URL)
    query = text("""
        SELECT date_trunc('second', recorded_at) AS recorded_at,
               MAX(floor_no)::int AS floor_no,
               SUM(power_watts)::double precision AS power_watts,
               SUM(energy_kwh)::double precision AS energy_kwh,
               SUM(cost_bdt)::double precision AS cost_bdt
        FROM energy_telemetry
        GROUP BY date_trunc('second', recorded_at)
        ORDER BY date_trunc('second', recorded_at) ASC
    """)
    with engine.connect() as conn:
        df = pd.read_sql(query, conn)

    feat_df = build_features(df).dropna().reset_index(drop=True)
    if len(feat_df) < 10:
        raise RuntimeError(f"Training-এর জন্য পর্যাপ্ত ডেটা নেই (পাওয়া গেছে {len(feat_df)} টি valid row)।")

    feature_cols = ["hour", "day_of_week", "floor_no", "lag_1", "lag_2", "rolling_mean_3"]
    X = feat_df[feature_cols]
    y = feat_df["power_watts"]

    model = RandomForestRegressor(n_estimators=120, random_state=42, n_jobs=-1)
    model.fit(X, y)

    artifact = {
        "model": model,
        "feature_cols": feature_cols,
        "trained_rows": len(feat_df),
    }
    with open(MODEL_PATH, "wb") as f:
        pickle.dump(artifact, f)

    print(f"Model trained on {len(feat_df)} rows and saved to {MODEL_PATH}")


if __name__ == "__main__":
    main()