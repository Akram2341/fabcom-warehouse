export type UserRole = 'admin' | 'user';

export type ScreenId =
  | 'home'
  | 'entrepots'
  | 'emplacements'
  | 'recherche'
  | 'parametres'
  | 'historique'
  | 'utilisateurs';

export interface AppUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  passwordHash: string;
  isPrimary?: boolean;
  createdAt: string;
}

export interface SessionUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
}

export interface WarehouseFloor {
  tab_name: string;
  floor_name: string; // "" for single-floor warehouses (e.g., ZAKOURA)
  zones?: string[];
  map_url?: string;
  somme_couv: number;
  somme_bac: number;
}

export interface Warehouse {
  id: string;
  name: string;
  floors: number;
  floorList?: WarehouseFloor[];
  description?: string;
  createdAt: string;
}

export interface InventoryRow {
  id: string;
  entrepot: string;
  etage: string; // e.g., "Étage 1", "ETAGE 2", or ""
  zone: string; // Main zone e.g., "Z.A", "Z.H", "INST"
  zone_row?: string; // Parsed row/slot e.g., "Row 1", "Row 9", "Z9"
  sub_rack?: string; // Sub-rack code e.g., "Z9"
  code_rangee: string; // Full emplacement code e.g., "E1-ZONE A.Z9"
  nom_produit: string;
  code_lot: string; // DDMMYY e.g., "181226"
  capacite_max: number;
  qte_par_palette: number;
  nbre_de_p: number;
  ajout_pieces: number;
  qte_total: number; // Always computed: (qte_par_palette * nbre_de_p) + ajout_pieces
  note?: string;
  // Google Sheets live sync keys
  tab_name?: string;
  row_num?: number;
  emp_col_1based?: number;
  updatedAt: string;
  updatedBy: string;
}

export type SheetsSyncStatus = 'idle' | 'loading' | 'connected' | 'auth_required' | 'error';

export interface UpdateStockPayload {
  type: 'update_stock';
  tab_name: string;
  row_num: number;
  emp_col_1based: number;
  worker: string;
  warehouse: string;
  floor: string;
  emplacement: string;
  new_type: string;
  item_type: string;
  new_code_lot: string;
  code_lot: string;
  new_qte_p: number;
  new_nbre_p: number;
  new_ajout: number;
}

export interface SaveCommandePayload {
  type: 'save_commande';
  id: string;
  worker: string;
  warehouse: string;
  client_or_ref: string;
  items: Array<{
    nom_produit: string;
    quantite_demandee?: number;
    note?: string;
  }>;
  status: 'en_cours' | 'termine';
}

export interface DeleteCommandePayload {
  type: 'delete_commande';
  id: string;
  worker: string;
  warehouse: string;
}

export interface SaveUserPayload {
  type: 'save_user';
  id: string;
  username: string;
  email: string;
  role: UserRole;
  passwordHash: string;
  worker: string;
}

export interface DeleteUserPayload {
  type: 'delete_user';
  id: string;
  username: string;
  worker: string;
}

export interface ProductionLineItem {
  id: string;
  nom_produit: string;
  quantite_demandee?: number;
  note?: string;
}

export interface ProductionRequest {
  id: string;
  destination: string;
  warehouse?: string;
  items: ProductionLineItem[];
  status: 'en_cours' | 'termine';
  createdBy: string;
  createdAt: string;
  completedAt?: string;
  completedBy?: string;
}

export type AuditAction =
  | 'SORTIE'
  | 'AJOUT'
  | 'MODIFICATION'
  | 'VIDE'
  | 'IMPORT'
  | 'EXPORT'
  | 'ENTREPOT'
  | 'COMMANDE'
  | 'UTILISATEUR';

export interface HistoryLogEntry {
  id: string;
  action: AuditAction;
  nom_produit: string;
  entrepot?: string;
  zone?: string;
  code_rangee?: string;
  code_lot?: string;
  delta_unites?: number;
  details?: string;
  user: string;
  timestamp: string;
}

export interface ConsolidationGroup {
  key: string;
  nom_produit: string;
  code_lot: string;
  totalUnits: number;
  locations: Array<InventoryRow & { freeSlots: number }>;
  hasFreeCapacity: boolean;
}
