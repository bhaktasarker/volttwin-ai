import os
from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from forecast_service import generate_forecasts, check_db_health

app = FastAPI(title="Building Energy Forecasting API")

DEFAULT_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5500",
    "http://127.0.0.1:5500",
]

env_origins = os.getenv("CORS_ORIGINS", "")
ALLOWED_ORIGINS = (
    [o.strip() for o in env_origins.split(",") if o.strip()]
    if env_origins
    else DEFAULT_ORIGINS
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"status": "ok", "service": "Building Energy Forecasting API"}


@app.get("/health")
def health():
    return check_db_health()


@app.get("/api/v1/forecast")
def get_forecast(
    building_id: str = "BLD_ENERGY_TWIN_01",
    floor_no: int | None = None,
    room_ids: str | None = None,
    device_id: str | None = None,
):
    # Comma-separated exact aliases are passed by the frontend for legacy room IDs.
    parsed_room_ids = (
        [value.strip() for value in room_ids.split(",") if value.strip()]
        if room_ids
        else None
    )
    return generate_forecasts(
        building_id=building_id,
        floor_no=floor_no,
        room_ids=parsed_room_ids,
        device_id=device_id,
    )
