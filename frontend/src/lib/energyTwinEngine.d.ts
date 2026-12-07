export interface EnergyTwinConfig {
  telemetryUrl?: string;
  uiStateUrl?: string;
  forecastUrl?: string;
  buildingId?: string;
}

export function initEnergyTwinEngine(config?: EnergyTwinConfig): () => void;
