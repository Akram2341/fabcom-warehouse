import type {
  HistoryLogEntry,
  InventoryRow,
  ProductionRequest,
  Warehouse,
} from '../types/warehouse';

// No hardcoded mock data — the app shows strictly live data synced from Google Sheets.
export const INITIAL_WAREHOUSES: Warehouse[] = [];
export const INITIAL_INVENTORY: InventoryRow[] = [];
export const INITIAL_ORDERS: ProductionRequest[] = [];
export const INITIAL_HISTORY: HistoryLogEntry[] = [];
