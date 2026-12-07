export const API_CONFIG = {
  telemetryUrl:
    process.env.NEXT_PUBLIC_TELEMETRY_API_URL || '/api/v1/telemetry',
  uiStateUrl:
    process.env.NEXT_PUBLIC_UI_STATE_API_URL || '/api/v1/ui-state',
  forecastUrl:
    process.env.NEXT_PUBLIC_FORECAST_API_URL || '/api/v1/forecast',
  buildingId:
    process.env.NEXT_PUBLIC_BUILDING_ID || 'BLD_ENERGY_TWIN_01',
};
