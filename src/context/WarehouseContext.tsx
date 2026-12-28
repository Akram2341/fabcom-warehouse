import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_HISTORY,
  INITIAL_INVENTORY,
  INITIAL_ORDERS,
  INITIAL_WAREHOUSES,
} from '../data/seedData';
import type {
  AppUser,
  AuditAction,
  HistoryLogEntry,
  InventoryRow,
  ProductionLineItem,
  ProductionRequest,
  SessionUser,
  SheetsSyncStatus,
  UserRole,
  Warehouse,
} from '../types/warehouse';
import { testFirestoreConnection } from '../firebase';
import {
  deleteCloudUser,
  fetchCloudUserByUsername,
  saveCloudUser,
  subscribeCloudUsers,
  subscribeOwnCloudUser,
  userDocIdFromUsername,
} from '../utils/userDirectory';
import {
  recordCloudSortieMovement,
  subscribeCloudStockMovements,
} from '../utils/stockMovements';
import { checkForAppUpdate } from '../utils/autoUpdate';
import {
  DEFAULT_SHEETS_WEB_APP_URL,
  fetchGoogleSheetsData,
  postGoogleSheetsCommande,
  postGoogleSheetsDeleteCommande,
  postGoogleSheetsStockUpdate,
  SheetsApiError,
} from '../utils/sheetsApi';
import {
  computeTotal,
  formatNumberFR,
  hashPassword,
  makeId,
  normalizeText,
  padCodeLot,
  resolveEmailFromUsername,
} from '../utils/warehouseLogic';

const STORAGE_KEYS = {
  users: 'fabcom_cad_users_v1',
  usersSeedV2: 'fabcom_cad_users_seed_hamza_v1',
  usersCloudSeeded: 'fabcom_cad_users_cloud_seeded_v1',
  session: 'fabcom_cad_session_v1',
  warehouses: 'fabcom_cad_warehouses_v3',
  inventory: 'fabcom_cad_inventory_v3',
  orders: 'fabcom_cad_orders_v3',
  history: 'fabcom_cad_history_v3',
  sheetsUrl: 'fabcom_cad_sheets_url_v2',
};

const LEGACY_STORAGE_KEYS = [
  'fabcom_cad_sheets_url_v1',
  'fabcom_cad_warehouses_v1',
  'fabcom_cad_inventory_v1',
  'fabcom_cad_orders_v1',
  'fabcom_cad_history_v1',
  'fabcom_cad_warehouses_v2',
  'fabcom_cad_inventory_v2',
  'fabcom_cad_orders_v2',
  'fabcom_cad_history_v2',
];

function clearLegacySheetsCache(): void {
  try {
    for (const key of LEGACY_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
    // Always clear any previously cached URL so the app boots with DEFAULT_SHEETS_WEB_APP_URL
    localStorage.removeItem(STORAGE_KEYS.sheetsUrl);
  } catch {
    // Ignore storage access errors
  }
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage quota or restricted context
  }
}

interface UpdateRowInput {
  nom_produit: string;
  code_lot: string;
  qte_par_palette: number;
  nbre_de_p: number;
  ajout_pieces: number;
  capacite_max: number;
}

interface AddRowInput {
  entrepot: string;
  etage: string;
  zone: string;
  code_rangee: string;
  nom_produit: string;
  code_lot: string;
  capacite_max: number;
  qte_par_palette: number;
  nbre_de_p: number;
  ajout_pieces: number;
}

interface WarehouseContextValue {
  ready: boolean;
  session: SessionUser | null;
  users: AppUser[];
  warehouses: Warehouse[];
  inventory: InventoryRow[];
  orders: ProductionRequest[];
  history: HistoryLogEntry[];
  isOnline: boolean;
  lastSyncAt: string;
  sheetsUrl: string;
  sheetsStatus: SheetsSyncStatus;
  sheetsError: string | null;
  syncFromSheets: (overrideUrl?: string, silent?: boolean) => Promise<boolean>;
  toastMessage: string | null;
  clearToast: () => void;
  showToast: (msg: string) => void;
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  refreshData: () => void;
  updateInventoryRow: (id: string, input: UpdateRowInput) => Promise<void>;
  sortieInventoryRow: (
    id: string,
    palettesOut: number,
    piecesOut?: number
  ) => Promise<{ ok: boolean; error?: string }>;
  emptyInventoryRow: (id: string) => Promise<void>;
  addInventoryRow: (input: AddRowInput) => void;
  importInventoryRows: (rows: InventoryRow[], mode: 'replace' | 'merge', fileName: string) => void;
  addWarehouse: (name: string, floors: number, description?: string) => { ok: boolean; error?: string };
  addFloorToWarehouse: (warehouseId: string) => void;
  createProductionOrder: (
    destination: string,
    items: Omit<ProductionLineItem, 'id'>[],
    warehouse?: string
  ) => Promise<void>;
  markOrderDone: (orderId: string) => Promise<void>;
  deleteOrder: (orderId: string) => Promise<void>;
  createUserAccount: (username: string, password: string, role: UserRole) => Promise<{ ok: boolean; error?: string }>;
  deleteUserAccount: (userId: string) => void;
  recordExportHistory: (rowCount: number) => void;
  setModalOpen: (modalKey: string, open: boolean) => void;
}

const WarehouseContext = createContext<WarehouseContextValue | null>(null);

export function WarehouseProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [session, setSession] = useState<SessionUser | null>(() =>
    readStorage<SessionUser | null>(STORAGE_KEYS.session, null)
  );
  const [warehouses, setWarehouses] = useState<Warehouse[]>(() => {
    clearLegacySheetsCache();
    return INITIAL_WAREHOUSES;
  });
  const [inventory, setInventory] = useState<InventoryRow[]>(INITIAL_INVENTORY);
  const [orders, setOrders] = useState<ProductionRequest[]>(INITIAL_ORDERS);
  const [history, setHistory] = useState<HistoryLogEntry[]>(INITIAL_HISTORY);
  const [cloudMovements, setCloudMovements] = useState<HistoryLogEntry[]>([]);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [lastSyncAt, setLastSyncAt] = useState(() => new Date().toISOString());
  const [sheetsUrl, setSheetsUrl] = useState<string>(DEFAULT_SHEETS_WEB_APP_URL);
  const [sheetsStatus, setSheetsStatus] = useState<SheetsSyncStatus>('idle');
  const [sheetsError, setSheetsError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const sheetsStatusRef = useRef<SheetsSyncStatus>('idle');
  sheetsStatusRef.current = sheetsStatus;
  const isFetchingRef = useRef(false);
  const consecutiveSyncFailuresRef = useRef(0);
  const mutationEpochRef = useRef(0);
  const lastMutationMsRef = useRef(0);
  const lastSyncMsRef = useRef(0);
  const openModalsRef = useRef<Set<string>>(new Set());
  const pendingRowEditsRef = useRef<Map<string, { row: InventoryRow; savedAt: number }>>(new Map());
  const pendingOrderEditsRef = useRef<Map<string, { order: ProductionRequest; savedAt: number }>>(
    new Map()
  );
  const pendingOrderDeletesRef = useRef<Map<string, number>>(new Map());
  const pendingUserEditsRef = useRef<Map<string, { user: AppUser; savedAt: number }>>(new Map());
  const pendingUserDeletesRef = useRef<Map<string, number>>(new Map());
  const postSaveTimerRef = useRef<number | null>(null);
  const SAVE_LOCKOUT_MS = 5000;

  const setModalOpen = useCallback((modalKey: string, open: boolean) => {
    if (open) {
      openModalsRef.current.add(modalKey);
    } else {
      openModalsRef.current.delete(modalKey);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (postSaveTimerRef.current !== null) {
        window.clearTimeout(postSaveTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  const clearToast = useCallback(() => {
    setToastMessage(null);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  // Seed default user accounts (with hashed passwords) once on first load,
  // and migrate newly added shared accounts (e.g. HAMZA) into existing devices once.
  useEffect(() => {
    let active = true;
    async function initUsers() {
      const existing = readStorage<AppUser[]>(STORAGE_KEYS.users, []);
      if (existing.length > 0) {
        let nextUsers = existing;
        const alreadyMigrated = readStorage<boolean>(STORAGE_KEYS.usersSeedV2, false);
        if (!alreadyMigrated) {
          const hasHamza = existing.some((u) => normalizeText(u.username) === 'HAMZA');
          if (!hasHamza) {
            const hamzaHash = await hashPassword('123123');
            nextUsers = [
              ...existing,
              {
                id: 'usr_hamza',
                username: 'HAMZA',
                email: resolveEmailFromUsername('HAMZA'),
                role: 'user',
                passwordHash: hamzaHash,
                createdAt: new Date().toISOString(),
              },
            ];
            writeStorage(STORAGE_KEYS.users, nextUsers);
          }
          writeStorage(STORAGE_KEYS.usersSeedV2, true);
        }
        if (active) {
          setUsers(nextUsers);
          setReady(true);
        }
        return;
      }
      const adminHash = await hashPassword('amin.amin');
      const operatorHash = await hashPassword('stock123');
      const hamzaHash = await hashPassword('123123');
      const seeded: AppUser[] = [
        {
          id: 'usr_akram',
          username: 'AKRAM MAZZAL',
          email: 'akramakrnu@gmail.com',
          role: 'admin',
          passwordHash: adminHash,
          isPrimary: true,
          createdAt: new Date(Date.now() - 86400000 * 30).toISOString(),
        },
        {
          id: 'usr_samir',
          username: 'SAMIR K.',
          email: resolveEmailFromUsername('SAMIR K.'),
          role: 'user',
          passwordHash: operatorHash,
          createdAt: new Date(Date.now() - 86400000 * 14).toISOString(),
        },
        {
          id: 'usr_amine',
          username: 'AMINE T.',
          email: resolveEmailFromUsername('AMINE T.'),
          role: 'user',
          passwordHash: operatorHash,
          createdAt: new Date(Date.now() - 86400000 * 7).toISOString(),
        },
        {
          id: 'usr_hamza',
          username: 'HAMZA',
          email: resolveEmailFromUsername('HAMZA'),
          role: 'user',
          passwordHash: hamzaHash,
          createdAt: new Date().toISOString(),
        },
      ];
      writeStorage(STORAGE_KEYS.users, seeded);
      writeStorage(STORAGE_KEYS.usersSeedV2, true);
      if (active) {
        setUsers(seeded);
        setReady(true);
      }
    }
    initUsers();
    return () => {
      active = false;
    };
  }, []);

  // Validate Firestore connection once on boot & run one-time cloud user seed
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;

    async function bootstrapCloudUsers() {
      const ok = await testFirestoreConnection();
      if (!ok || cancelled) return;

      const alreadySeeded = readStorage<boolean>(STORAGE_KEYS.usersCloudSeeded, false);
      if (alreadySeeded) return;

      try {
        const localUsers = readStorage<AppUser[]>(STORAGE_KEYS.users, []);
        const adminHash = await hashPassword('amin.amin');

        const toEnsure: Array<{
          username: string;
          role: UserRole;
          passwordHash: string;
          isPrimary: boolean;
        }> = [
          // Only ensure the primary admin doc exists; regular users (like HAMZA) are already in Firestore
          // and must NOT be re-created on new devices after an admin deletes them.
          { username: 'AKRAM MAZZAL', role: 'admin', passwordHash: adminHash, isPrimary: true },
        ];

        // Also upload any custom accounts previously created on an admin device
        if (localUsers.some((u) => u.isPrimary)) {
          for (const u of localUsers) {
            const norm = normalizeText(u.username);
            if (norm === 'AKRAM MAZZAL' || norm === 'HAMZA' || norm === 'SAMIR K.' || norm === 'AMINE T.') {
              continue;
            }
            if (!toEnsure.some((item) => normalizeText(item.username) === norm)) {
              toEnsure.push({
                username: u.username,
                role: u.role,
                passwordHash: u.passwordHash,
                isPrimary: false,
              });
            }
          }
        }

        for (const entry of toEnsure) {
          if (cancelled) return;
          const existingDoc = await fetchCloudUserByUsername(entry.username);
          if (!existingDoc) {
            await saveCloudUser({
              username: entry.username,
              role: entry.role,
              passwordHash: entry.passwordHash,
              createdBy: 'SYSTEME',
              isPrimary: entry.isPrimary,
            });
          }
        }

        writeStorage(STORAGE_KEYS.usersCloudSeeded, true);
      } catch (err) {
        console.warn('[Firestore] Initial user cloud seed deferred:', err);
      }
    }

    void bootstrapCloudUsers();
    return () => {
      cancelled = true;
    };
  }, [ready]);

  // Real-time Firestore listener for admin user management screen
  useEffect(() => {
    if (!ready || session?.role !== 'admin') return;
    const unsubscribe = subscribeCloudUsers(
      (cloudUsers) => {
        if (cloudUsers.length === 0) return;
        setUsers((prev) => {
          const byId = new Map<string, AppUser>();
          for (const u of prev) {
            if (u.isPrimary) byId.set(userDocIdFromUsername(u.username), u);
          }
          for (const cu of cloudUsers) {
            const key = userDocIdFromUsername(cu.username);
            if (pendingUserDeletesRef.current.has(normalizeText(cu.username))) continue;
            byId.set(key, cu);
          }
          return Array.from(byId.values());
        });
      },
      (err) => {
        console.warn('[Firestore] Cloud users listener warning:', err);
      }
    );
    return unsubscribe;
  }, [ready, session?.role]);

  // Live session revocation: immediately sign out a non-primary user if an admin deletes their account
  useEffect(() => {
    if (!ready || !session) return;
    if (userDocIdFromUsername(session.username) === 'akram_mazzal') return;
    const unsubscribe = subscribeOwnCloudUser(
      session.username,
      (cloudUser) => {
        if (!cloudUser) {
          setSession(null);
          showToast('Votre compte a été supprimé');
          return;
        }
        if (cloudUser.role !== session.role) {
          setSession((prev) => (prev ? { ...prev, role: cloudUser.role } : prev));
        }
      },
      (err) => {
        console.warn('[Firestore] Session watch warning:', err);
      }
    );
    return unsubscribe;
  }, [ready, session?.username, session?.role, showToast]);

  // Real-time Firestore listener for cross-device stock sortie history
  useEffect(() => {
    if (!ready || !session) return;
    const unsubscribe = subscribeCloudStockMovements(
      (entries) => {
        setCloudMovements(entries);
      },
      (err) => {
        console.warn('[Firestore] Stock movements listener warning:', err);
      }
    );
    return unsubscribe;
  }, [ready, session]);

  const mergedHistory = useMemo<HistoryLogEntry[]>(() => {
    const byId = new Map<string, HistoryLogEntry>();
    for (const entry of history) {
      byId.set(entry.id, entry);
    }
    for (const mv of cloudMovements) {
      byId.set(mv.id, mv);
    }
    return Array.from(byId.values())
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 250);
  }, [history, cloudMovements]);

  // Persist changes to localStorage
  useEffect(() => {
    if (!ready) return;
    writeStorage(STORAGE_KEYS.warehouses, warehouses);
  }, [warehouses, ready]);

  useEffect(() => {
    if (!ready) return;
    writeStorage(STORAGE_KEYS.inventory, inventory);
  }, [inventory, ready]);

  useEffect(() => {
    if (!ready) return;
    writeStorage(STORAGE_KEYS.orders, orders);
  }, [orders, ready]);

  useEffect(() => {
    if (!ready) return;
    writeStorage(STORAGE_KEYS.history, history);
  }, [history, ready]);

  useEffect(() => {
    if (!ready || users.length === 0) return;
    writeStorage(STORAGE_KEYS.users, users);
  }, [users, ready]);

  useEffect(() => {
    writeStorage(STORAGE_KEYS.session, session);
  }, [session]);

  // Live online/offline + cross-tab sync
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onStorage = (ev: StorageEvent) => {
      if (!ev.newValue) return;
      try {
        if (ev.key === STORAGE_KEYS.inventory) setInventory(JSON.parse(ev.newValue));
        if (ev.key === STORAGE_KEYS.warehouses) setWarehouses(JSON.parse(ev.newValue));
        if (ev.key === STORAGE_KEYS.orders) setOrders(JSON.parse(ev.newValue));
        if (ev.key === STORAGE_KEYS.history) setHistory(JSON.parse(ev.newValue));
        if (ev.key === STORAGE_KEYS.users) setUsers(JSON.parse(ev.newValue));
        setLastSyncAt(new Date().toISOString());
      } catch {
        // Ignore malformed payloads
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const syncFromSheets = useCallback(
    async (overrideUrl?: string, silent = false): Promise<boolean> => {
      const targetUrl = (overrideUrl ?? sheetsUrl ?? DEFAULT_SHEETS_WEB_APP_URL).trim();
      if (!targetUrl) return false;
      if (silent && !overrideUrl) {
        if (isFetchingRef.current) return false;
        // Prevent any background refresh from overwriting an edit for 5 seconds after saving
        if (Date.now() - lastMutationMsRef.current < SAVE_LOCKOUT_MS) return false;
      }
      if (overrideUrl) {
        setSheetsUrl(targetUrl);
        writeStorage(STORAGE_KEYS.sheetsUrl, targetUrl);
      }

      const startedEpoch = mutationEpochRef.current;
      isFetchingRef.current = true;
      // Avoid flickering the status label every 10s during background polls when already connected
      if (!silent || sheetsStatusRef.current !== 'connected') {
        setSheetsStatus('loading');
      }
      if (!silent) {
        setSheetsError(null);
      }

      try {
        const result = await fetchGoogleSheetsData(targetUrl);

        // Discard response if the user performed a local edit while this GET was in flight
        if (startedEpoch !== mutationEpochRef.current) {
          return false;
        }

        const nowMs = Date.now();
        const PENDING_TTL_MS = 25000;

        // Protect any recently saved row edits against stale cached GET reads from Google Sheets
        let mergedInventory = result.inventory;
        if (pendingRowEditsRef.current.size > 0) {
          const pendingEntries = Array.from(pendingRowEditsRef.current.entries());
          const preservedByKey = new Map<string, InventoryRow>();

          for (const [editId, entry] of pendingEntries) {
            if (nowMs - entry.savedAt > PENDING_TTL_MS) {
              pendingRowEditsRef.current.delete(editId);
              continue;
            }
            const serverRow = result.inventory.find(
              (r) =>
                r.id === editId ||
                (entry.row.tab_name &&
                  entry.row.row_num !== undefined &&
                  r.tab_name === entry.row.tab_name &&
                  r.row_num === entry.row.row_num &&
                  (r.emp_col_1based ?? 1) === (entry.row.emp_col_1based ?? 1))
            );
            if (
              serverRow &&
              serverRow.nom_produit === entry.row.nom_produit &&
              serverRow.code_lot === entry.row.code_lot &&
              serverRow.qte_par_palette === entry.row.qte_par_palette &&
              serverRow.nbre_de_p === entry.row.nbre_de_p &&
              serverRow.ajout_pieces === entry.row.ajout_pieces
            ) {
              // Google Sheets has caught up with the saved edit
              pendingRowEditsRef.current.delete(editId);
            } else {
              preservedByKey.set(editId, entry.row);
            }
          }

          if (preservedByKey.size > 0) {
            mergedInventory = result.inventory.map((r) => {
              const direct = preservedByKey.get(r.id);
              const matched =
                direct ||
                Array.from(preservedByKey.values()).find(
                  (p) =>
                    p.tab_name &&
                    p.row_num !== undefined &&
                    r.tab_name === p.tab_name &&
                    r.row_num === p.row_num &&
                    (r.emp_col_1based ?? 1) === (p.emp_col_1based ?? 1)
                );
              if (!matched) return r;
              return {
                ...r,
                nom_produit: matched.nom_produit,
                code_lot: matched.code_lot,
                qte_par_palette: matched.qte_par_palette,
                nbre_de_p: matched.nbre_de_p,
                ajout_pieces: matched.ajout_pieces,
                capacite_max: matched.capacite_max,
                qte_total: matched.qte_total,
                updatedAt: matched.updatedAt,
                updatedBy: matched.updatedBy,
              };
            });
          }
        }

        // Protect any recently created/completed/deleted orders against stale GET reads
        let mergedCommandes = result.commandes;
        if (pendingOrderDeletesRef.current.size > 0) {
          for (const [delId, deletedAt] of Array.from(pendingOrderDeletesRef.current.entries())) {
            if (nowMs - deletedAt > PENDING_TTL_MS) {
              pendingOrderDeletesRef.current.delete(delId);
              continue;
            }
            const stillOnServer = result.commandes.some((o) => o.id === delId);
            if (!stillOnServer) {
              pendingOrderDeletesRef.current.delete(delId);
            }
          }
          if (pendingOrderDeletesRef.current.size > 0) {
            mergedCommandes = mergedCommandes.filter((o) => !pendingOrderDeletesRef.current.has(o.id));
          }
        }
        if (pendingOrderEditsRef.current.size > 0) {
          const orderEntries = Array.from(pendingOrderEditsRef.current.entries());
          const extraOrders: ProductionRequest[] = [];
          const overrides = new Map<string, ProductionRequest>();

          for (const [orderId, entry] of orderEntries) {
            if (pendingOrderDeletesRef.current.has(orderId)) {
              pendingOrderEditsRef.current.delete(orderId);
              continue;
            }
            if (nowMs - entry.savedAt > PENDING_TTL_MS) {
              pendingOrderEditsRef.current.delete(orderId);
              continue;
            }
            const serverOrder = mergedCommandes.find((o) => o.id === orderId);
            if (serverOrder && serverOrder.status === entry.order.status) {
              pendingOrderEditsRef.current.delete(orderId);
            } else if (serverOrder) {
              overrides.set(orderId, entry.order);
            } else {
              extraOrders.push(entry.order);
            }
          }

          if (overrides.size > 0 || extraOrders.length > 0) {
            mergedCommandes = [
              ...extraOrders,
              ...mergedCommandes.map((o) => overrides.get(o.id) || o),
            ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          }
        }

        setWarehouses(result.warehouses);
        setInventory(mergedInventory);
        if (pendingRowEditsRef.current.size > 0) {
          recomputeFloorKpis(mergedInventory);
        }
        setHistory(result.history);
        setOrders(mergedCommandes);
        if (result.users && result.users.length > 0) {
          for (const [delKey, delAt] of Array.from(pendingUserDeletesRef.current.entries())) {
            if (nowMs - delAt > PENDING_TTL_MS) {
              pendingUserDeletesRef.current.delete(delKey);
              continue;
            }
            if (!result.users.some((su) => normalizeText(su.username) === delKey)) {
              pendingUserDeletesRef.current.delete(delKey);
            }
          }

          setUsers((prev) => {
            const byName = new Map<string, AppUser>();
            // Always preserve primary admin accounts locally so lockout can never occur
            for (const u of prev) {
              if (u.isPrimary) byName.set(normalizeText(u.username), u);
            }
            // Apply authoritative synced users from Google Sheets (skipping pending deletions)
            for (const su of result.users!) {
              const key = normalizeText(su.username);
              if (pendingUserDeletesRef.current.has(key)) continue;
              byName.set(key, su);
            }
            // Re-apply pending newly created users not yet visible on the sheet
            for (const [editKey, entry] of Array.from(pendingUserEditsRef.current.entries())) {
              if (nowMs - entry.savedAt > PENDING_TTL_MS) {
                pendingUserEditsRef.current.delete(editKey);
                continue;
              }
              if (result.users!.some((su) => normalizeText(su.username) === editKey)) {
                pendingUserEditsRef.current.delete(editKey);
              } else {
                byName.set(editKey, entry.user);
              }
            }
            return Array.from(byName.values());
          });
        }
        consecutiveSyncFailuresRef.current = 0;
        setSheetsStatus('connected');
        setSheetsError(null);
        lastSyncMsRef.current = nowMs;
        setLastSyncAt(new Date(nowMs).toISOString());
        if (!silent) {
          showToast(
            `Google Sheets synchronisé (${mergedInventory.length} ligne${mergedInventory.length > 1 ? 's' : ''})`
          );
        }
        return true;
      } catch (err) {
        consecutiveSyncFailuresRef.current += 1;
        if (err instanceof SheetsApiError && err.code === 'AUTH_REQUIRED') {
          setSheetsStatus('auth_required');
          setSheetsError(err.message);
        } else if (!silent || sheetsStatusRef.current !== 'connected' || consecutiveSyncFailuresRef.current >= 3) {
          setSheetsStatus('error');
          setSheetsError(
            err instanceof Error
              ? err.message
              : 'Erreur lors de la connexion à Google Sheets.'
          );
        }
        if (!silent) {
          showToast('En attente de connexion Google Sheets');
        }
        return false;
      } finally {
        isFetchingRef.current = false;
      }
    },
    [sheetsUrl, showToast]
  );

  // Initial silent sync attempt + 10-second automatic live sync across all devices
  useEffect(() => {
    if (!ready) return;
    void syncFromSheets(undefined, true);

    const POLL_INTERVAL_MS = 10_000;
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (openModalsRef.current.size > 0) return;
      if (isFetchingRef.current) return;
      if (Date.now() - lastMutationMsRef.current < SAVE_LOCKOUT_MS) return;
      void syncFromSheets(undefined, true);
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (openModalsRef.current.size > 0) return;
      if (isFetchingRef.current) return;
      if (Date.now() - lastMutationMsRef.current < SAVE_LOCKOUT_MS) return;
      if (Date.now() - lastSyncMsRef.current > 4000) {
        void syncFromSheets(undefined, true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [ready, syncFromSheets]);

  const pushLog = useCallback(
    (entry: Omit<HistoryLogEntry, 'id' | 'timestamp' | 'user'> & { user?: string }) => {
      const log: HistoryLogEntry = {
        ...entry,
        id: makeId('log'),
        user: entry.user || session?.username || 'SYSTÈME',
        timestamp: new Date().toISOString(),
      };
      setHistory((prev) => [log, ...prev].slice(0, 250));
    },
    [session]
  );

  const login = useCallback(
    async (rawUsername: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      const username = rawUsername.trim();
      if (!username || !password) {
        return { ok: false, error: "Veuillez saisir votre nom d'utilisateur et votre mot de passe." };
      }
      const mappedEmail = resolveEmailFromUsername(username);
      const pwHash = await hashPassword(password);

      const findMatch = (list: AppUser[]) =>
        list.find(
          (u) =>
            u.email.toLowerCase() === mappedEmail.toLowerCase() ||
            normalizeText(u.username) === normalizeText(username)
        );

      let matched: AppUser | null = null;
      let cloudChecked = false;

      // 1) Check Cloud Firestore first (single-document read by username slug)
      if (typeof navigator === 'undefined' || navigator.onLine) {
        try {
          const cloudUser = await fetchCloudUserByUsername(username);
          cloudChecked = true;
          if (cloudUser) {
            matched = cloudUser;
          }
        } catch (err) {
          console.warn('[Firestore] Login lookup fell back to local cache:', err);
        }
      }

      // 2) If Firestore was unreachable (offline), check local cache
      if (!matched && !cloudChecked) {
        matched = findMatch(users) || null;
      }

      // 3) Safety fallback: never lock out primary admin if cloud doc hasn't seeded yet
      if (!matched && cloudChecked) {
        const docIdAlias = userDocIdFromUsername(username);
        const localPrimary = users.find(
          (u) =>
            u.isPrimary &&
            (normalizeText(u.username) === normalizeText(username) ||
              u.email.toLowerCase() === mappedEmail.toLowerCase() ||
              userDocIdFromUsername(u.username) === docIdAlias)
        );
        if (localPrimary) matched = localPrimary;
      }

      if (!matched || matched.passwordHash !== pwHash) {
        return { ok: false, error: 'Identifiants incorrects. Vérifiez votre nom et mot de passe.' };
      }

      setSession({
        id: matched.id,
        username: matched.username,
        email: matched.email,
        role: matched.role,
      });
      setLastSyncAt(new Date().toISOString());
      return { ok: true };
    },
    [users]
  );

  const logout = useCallback(() => {
    setSession(null);
  }, []);

  const refreshData = useCallback(() => {
    void checkForAppUpdate();
    void syncFromSheets(undefined, false);
  }, [syncFromSheets]);

  const recomputeFloorKpis = useCallback(
    (nextInventory: InventoryRow[]) => {
      setWarehouses((prevWh) =>
        prevWh.map((w) => {
          if (!w.floorList || w.floorList.length === 0) return w;
          const updatedFloors = w.floorList.map((fl) => {
            const rowsOnFloor = nextInventory.filter(
              (r) =>
                (r.tab_name && normalizeText(r.tab_name) === normalizeText(fl.tab_name)) ||
                (normalizeText(r.entrepot) === normalizeText(w.name) &&
                  normalizeText(r.etage) === normalizeText(fl.floor_name))
            );
            if (rowsOnFloor.length === 0) return fl;
            let couv = 0;
            let bac = 0;
            for (const r of rowsOnFloor) {
              const norm = normalizeText(r.nom_produit);
              if (norm.includes('COUV')) couv += r.qte_total;
              else if (norm.includes('BAC')) bac += r.qte_total;
            }
            return { ...fl, somme_couv: couv, somme_bac: bac };
          });
          return { ...w, floorList: updatedFloors };
        })
      );
    },
    []
  );

  const updateInventoryRow = useCallback(
    async (id: string, input: UpdateRowInput) => {
      const target = inventory.find((r) => r.id === id);
      if (!target) return;

      const newTotal = computeTotal(input.qte_par_palette, input.nbre_de_p, input.ajout_pieces);
      const delta = newTotal - target.qte_total;
      const nextRow: InventoryRow = {
        ...target,
        nom_produit: input.nom_produit.trim().toUpperCase(),
        code_lot: padCodeLot(input.code_lot),
        qte_par_palette: Math.max(0, Math.round(input.qte_par_palette)),
        nbre_de_p: Math.max(0, Math.round(input.nbre_de_p)),
        ajout_pieces: Math.max(0, Math.round(input.ajout_pieces)),
        capacite_max: Math.max(0, Math.round(input.capacite_max)),
        qte_total: newTotal,
        updatedAt: new Date().toISOString(),
        updatedBy: session?.username || 'UTILISATEUR',
      };

      // Optimistic update immediately + protect edit from background refresh overwrites for >= 5s
      const nowMs = Date.now();
      mutationEpochRef.current += 1;
      lastMutationMsRef.current = nowMs;
      pendingRowEditsRef.current.set(id, { row: nextRow, savedAt: nowMs });

      const nextInventory = inventory.map((r) => (r.id === id ? nextRow : r));
      setInventory(nextInventory);
      recomputeFloorKpis(nextInventory);

      const action: AuditAction = newTotal === 0 ? 'VIDE' : 'MODIFICATION';
      pushLog({
        action,
        nom_produit: nextRow.nom_produit || target.nom_produit,
        entrepot: nextRow.entrepot,
        zone: nextRow.zone,
        code_rangee: nextRow.code_rangee,
        code_lot: nextRow.code_lot,
        delta_unites: delta,
        details:
          newTotal === 0
            ? 'Rangée vidée (0 unité)'
            : `${nextRow.nbre_de_p} pal. × ${nextRow.qte_par_palette} + ${nextRow.ajout_pieces}`,
      });
      setLastSyncAt(new Date(nowMs).toISOString());

      // Send live POST update_stock to Google Sheets Web App when row is sheet-backed
      if (target.tab_name && target.row_num !== undefined) {
        showToast('Enregistrement sur Google Sheets…');
        const res = await postGoogleSheetsStockUpdate(sheetsUrl, {
          type: 'update_stock',
          tab_name: target.tab_name,
          row_num: target.row_num,
          emp_col_1based: target.emp_col_1based ?? 1,
          worker: session?.username || 'UTILISATEUR',
          warehouse: target.entrepot,
          floor: target.etage,
          emplacement: target.code_rangee,
          new_type: nextRow.nom_produit,
          item_type: nextRow.nom_produit,
          new_code_lot: nextRow.code_lot,
          code_lot: nextRow.code_lot,
          new_qte_p: nextRow.qte_par_palette,
          new_nbre_p: nextRow.nbre_de_p,
          new_ajout: nextRow.ajout_pieces,
        });
        if (res.ok) {
          lastMutationMsRef.current = Date.now();
          setSheetsStatus('connected');
          showToast('Enregistré sur Google Sheets');
          if (postSaveTimerRef.current !== null) {
            window.clearTimeout(postSaveTimerRef.current);
          }
          postSaveTimerRef.current = window.setTimeout(() => {
            if (openModalsRef.current.size === 0) {
              void syncFromSheets(undefined, true);
            }
          }, SAVE_LOCKOUT_MS + 250);
        } else {
          setSheetsError(res.error || 'Échec de synchronisation.');
          showToast(res.error || 'Sauvé localement · erreur Sheets');
        }
      } else {
        showToast('Rangée enregistrée');
      }
    },
    [inventory, pushLog, recomputeFloorKpis, session, sheetsUrl, showToast, syncFromSheets]
  );

  const sortieInventoryRow = useCallback(
    async (
      id: string,
      rawPalettesOut: number,
      rawPiecesOut = 0
    ): Promise<{ ok: boolean; error?: string }> => {
      const target = inventory.find((r) => r.id === id);
      if (!target) return { ok: false, error: 'Article introuvable.' };

      const qteParPalette = Math.max(0, Math.round(target.qte_par_palette));
      const palettesOut = Math.max(0, Math.round(rawPalettesOut));
      const piecesOut = Math.max(0, Math.round(rawPiecesOut));
      const removedUnits = palettesOut * qteParPalette + piecesOut;

      if (removedUnits <= 0) {
        return { ok: false, error: 'Indiquez au moins 1 palette ou pièce à sortir.' };
      }
      if (removedUnits > target.qte_total) {
        return {
          ok: false,
          error: `Stock insuffisant (${formatNumberFR(target.qte_total)} unités disponibles).`,
        };
      }

      const remainingUnits = target.qte_total - removedUnits;
      let newNbreP = 0;
      let newAjout = 0;
      if (palettesOut <= target.nbre_de_p && piecesOut <= target.ajout_pieces) {
        newNbreP = target.nbre_de_p - palettesOut;
        newAjout = target.ajout_pieces - piecesOut;
      } else if (qteParPalette > 0) {
        newNbreP = Math.floor(remainingUnits / qteParPalette);
        newAjout = remainingUnits % qteParPalette;
      } else {
        newNbreP = 0;
        newAjout = remainingUnits;
      }

      const nowMs = Date.now();
      const isoNow = new Date(nowMs).toISOString();
      const worker = session?.username || 'UTILISATEUR';

      const updated: InventoryRow = {
        ...target,
        nbre_de_p: newNbreP,
        ajout_pieces: newAjout,
        qte_total: remainingUnits,
        updatedAt: isoNow,
        updatedBy: worker,
      };

      // Optimistic update immediately + 5s refresh lockout
      mutationEpochRef.current += 1;
      lastMutationMsRef.current = nowMs;
      pendingRowEditsRef.current.set(id, { row: updated, savedAt: nowMs });

      const nextInventory = inventory.map((r) => (r.id === id ? updated : r));
      setInventory(nextInventory);
      recomputeFloorKpis(nextInventory);
      setLastSyncAt(isoNow);

      const parts: string[] = [];
      if (palettesOut > 0) {
        parts.push(`${palettesOut} pal. × ${formatNumberFR(qteParPalette)}`);
      }
      if (piecesOut > 0) {
        parts.push(`${formatNumberFR(piecesOut)} pcs`);
      }
      const details = `Sortie : ${parts.join(' + ')} = ${formatNumberFR(removedUnits)} u. (reste : ${formatNumberFR(remainingUnits)} u.)`;

      const movementId = `srv_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
      const optimisticEntry: HistoryLogEntry = {
        id: movementId,
        action: 'SORTIE',
        nom_produit: target.nom_produit,
        entrepot: target.entrepot || undefined,
        zone: target.zone || undefined,
        code_rangee: target.code_rangee || undefined,
        code_lot: target.code_lot || undefined,
        delta_unites: -removedUnits,
        details,
        user: worker,
        timestamp: isoNow,
      };

      // Show immediately in Historique on this phone, then persist across all phones in Firestore
      setCloudMovements((prev) => [optimisticEntry, ...prev.filter((m) => m.id !== movementId)].slice(0, 100));

      void recordCloudSortieMovement({
        id: movementId,
        nom_produit: target.nom_produit,
        entrepot: target.entrepot || '',
        etage: target.etage || '',
        zone: target.zone || '',
        code_rangee: target.code_rangee || '',
        code_lot: target.code_lot || '',
        palettes_sorties: palettesOut,
        pieces_sorties: piecesOut,
        qte_par_palette: qteParPalette,
        delta_unites: -removedUnits,
        remaining_units: remainingUnits,
        details,
        user: worker,
      }).catch((err) => {
        console.warn('[Firestore] Failed to record sortie movement:', err);
      });

      if (target.tab_name && target.row_num !== undefined) {
        showToast(`Sortie de ${formatNumberFR(removedUnits)} u. en cours…`);
        const res = await postGoogleSheetsStockUpdate(sheetsUrl, {
          type: 'update_stock',
          tab_name: target.tab_name,
          row_num: target.row_num,
          emp_col_1based: target.emp_col_1based ?? 1,
          worker,
          warehouse: target.entrepot,
          floor: target.etage,
          emplacement: target.code_rangee,
          new_type: updated.nom_produit,
          item_type: updated.nom_produit,
          new_code_lot: updated.code_lot,
          code_lot: updated.code_lot,
          new_qte_p: updated.qte_par_palette,
          new_nbre_p: newNbreP,
          new_ajout: newAjout,
        });
        if (res.ok) {
          lastMutationMsRef.current = Date.now();
          setSheetsStatus('connected');
          showToast(`Sortie enregistrée (-${formatNumberFR(removedUnits)} u.)`);
          if (postSaveTimerRef.current !== null) {
            window.clearTimeout(postSaveTimerRef.current);
          }
          postSaveTimerRef.current = window.setTimeout(() => {
            if (openModalsRef.current.size === 0) {
              void syncFromSheets(undefined, true);
            }
          }, SAVE_LOCKOUT_MS + 250);
          return { ok: true };
        }
        setSheetsError(res.error || 'Échec de synchronisation.');
        showToast(res.error || 'Sortie sauvée localement · erreur Sheets');
        return { ok: false, error: res.error };
      }

      showToast(`Sortie enregistrée (-${formatNumberFR(removedUnits)} u.)`);
      return { ok: true };
    },
    [inventory, recomputeFloorKpis, session, sheetsUrl, showToast, syncFromSheets]
  );

  const emptyInventoryRow = useCallback(
    async (id: string) => {
      const target = inventory.find((r) => r.id === id);
      if (!target) return;

      const delta = -target.qte_total;
      const updated: InventoryRow = {
        ...target,
        nbre_de_p: 0,
        ajout_pieces: 0,
        qte_total: 0,
        updatedAt: new Date().toISOString(),
        updatedBy: session?.username || 'UTILISATEUR',
      };

      // Optimistic update immediately + protect edit from background refresh overwrites for >= 5s
      const nowMs = Date.now();
      mutationEpochRef.current += 1;
      lastMutationMsRef.current = nowMs;
      pendingRowEditsRef.current.set(id, { row: updated, savedAt: nowMs });

      const nextInventory = inventory.map((r) => (r.id === id ? updated : r));
      setInventory(nextInventory);
      recomputeFloorKpis(nextInventory);

      pushLog({
        action: 'VIDE',
        nom_produit: target.nom_produit,
        entrepot: target.entrepot,
        zone: target.zone,
        code_rangee: target.code_rangee,
        code_lot: target.code_lot,
        delta_unites: delta,
        details: 'Emplacement vidé (0 unité)',
      });
      setLastSyncAt(new Date(nowMs).toISOString());

      if (target.tab_name && target.row_num !== undefined) {
        showToast('Vidage sur Google Sheets…');
        const res = await postGoogleSheetsStockUpdate(sheetsUrl, {
          type: 'update_stock',
          tab_name: target.tab_name,
          row_num: target.row_num,
          emp_col_1based: target.emp_col_1based ?? 1,
          worker: session?.username || 'UTILISATEUR',
          warehouse: target.entrepot,
          floor: target.etage,
          emplacement: target.code_rangee,
          new_type: target.nom_produit,
          item_type: target.nom_produit,
          new_code_lot: target.code_lot,
          code_lot: target.code_lot,
          new_qte_p: target.qte_par_palette,
          new_nbre_p: 0,
          new_ajout: 0,
        });
        if (res.ok) {
          lastMutationMsRef.current = Date.now();
          setSheetsStatus('connected');
          showToast('Emplacement vidé sur Google Sheets');
          if (postSaveTimerRef.current !== null) {
            window.clearTimeout(postSaveTimerRef.current);
          }
          postSaveTimerRef.current = window.setTimeout(() => {
            if (openModalsRef.current.size === 0) {
              void syncFromSheets(undefined, true);
            }
          }, SAVE_LOCKOUT_MS + 250);
        } else {
          setSheetsError(res.error || 'Échec de synchronisation.');
          showToast(res.error || 'Vidé localement · erreur Sheets');
        }
      } else {
        showToast('Emplacement vidé (0)');
      }
    },
    [inventory, pushLog, recomputeFloorKpis, session, sheetsUrl, showToast, syncFromSheets]
  );

  const addInventoryRow = useCallback(
    (input: AddRowInput) => {
      const qteTotal = computeTotal(input.qte_par_palette, input.nbre_de_p, input.ajout_pieces);
      const row: InventoryRow = {
        id: makeId('inv'),
        entrepot: input.entrepot.trim().toUpperCase(),
        etage: input.etage.trim() || 'Étage 1',
        zone: input.zone.trim().toUpperCase() || 'Z.H',
        code_rangee: input.code_rangee.trim().toUpperCase() || 'R-01',
        nom_produit: input.nom_produit.trim().toUpperCase(),
        code_lot: padCodeLot(input.code_lot),
        capacite_max: Math.max(0, Math.round(input.capacite_max)),
        qte_par_palette: Math.max(0, Math.round(input.qte_par_palette)),
        nbre_de_p: Math.max(0, Math.round(input.nbre_de_p)),
        ajout_pieces: Math.max(0, Math.round(input.ajout_pieces)),
        qte_total: qteTotal,
        updatedAt: new Date().toISOString(),
        updatedBy: session?.username || 'UTILISATEUR',
      };
      setInventory((prev) => [row, ...prev]);
      pushLog({
        action: 'AJOUT',
        nom_produit: row.nom_produit,
        entrepot: row.entrepot,
        zone: row.zone,
        code_rangee: row.code_rangee,
        code_lot: row.code_lot,
        delta_unites: row.qte_total,
        details: `Nouvelle rangée créée (${row.etage})`,
      });
      setLastSyncAt(new Date().toISOString());
      showToast(`Rangée ${row.code_rangee} ajoutée`);
    },
    [pushLog, session, showToast]
  );

  const importInventoryRows = useCallback(
    (rows: InventoryRow[], mode: 'replace' | 'merge', fileName: string) => {
      if (rows.length === 0) return;

      // Ensure any new warehouses & floor counts referenced by the Excel exist
      setWarehouses((prevWh) => {
        const map = new Map(prevWh.map((w) => [normalizeText(w.name), { ...w }]));
        for (const r of rows) {
          const whKey = normalizeText(r.entrepot);
          const floorNum = parseInt(r.etage.replace(/\D/g, ''), 10) || 1;
          const existing = map.get(whKey);
          if (existing) {
            existing.floors = Math.min(4, Math.max(existing.floors, floorNum));
          } else {
            map.set(whKey, {
              id: makeId('wh'),
              name: r.entrepot.toUpperCase(),
              floors: Math.min(4, Math.max(1, floorNum)),
              description: `Importé depuis ${fileName}`,
              createdAt: new Date().toISOString(),
            });
          }
        }
        return Array.from(map.values());
      });

      setInventory((prev) => (mode === 'replace' ? rows : [...rows, ...prev]));
      pushLog({
        action: 'IMPORT',
        nom_produit: fileName,
        details: `${rows.length} rangées ${mode === 'replace' ? 'remplacées' : 'ajoutées'} depuis Excel`,
      });
      setLastSyncAt(new Date().toISOString());
      showToast(`${rows.length} rangées importées`);
    },
    [pushLog, showToast]
  );

  const addWarehouse = useCallback(
    (name: string, floors: number, description?: string): { ok: boolean; error?: string } => {
      const cleanName = name.trim().toUpperCase();
      if (!cleanName) {
        return { ok: false, error: "Saisissez le nom de l'entrepôt." };
      }
      if (warehouses.some((w) => normalizeText(w.name) === normalizeText(cleanName))) {
        return { ok: false, error: 'Cet entrepôt existe déjà.' };
      }
      const clampedFloors = Math.min(4, Math.max(1, Math.round(floors)));
      const wh: Warehouse = {
        id: makeId('wh'),
        name: cleanName,
        floors: clampedFloors,
        description: description?.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      setWarehouses((prev) => [...prev, wh]);
      pushLog({
        action: 'ENTREPOT',
        nom_produit: cleanName,
        details: `Entrepôt créé (${clampedFloors} Étage${clampedFloors > 1 ? 's' : ''})`,
      });
      setLastSyncAt(new Date().toISOString());
      showToast(`Entrepôt ${cleanName} créé`);
      return { ok: true };
    },
    [warehouses, pushLog, showToast]
  );

  const addFloorToWarehouse = useCallback(
    (warehouseId: string) => {
      setWarehouses((prev) =>
        prev.map((w) => {
          if (w.id !== warehouseId) return w;
          if (w.floors >= 4) return w;
          const nextFloors = w.floors + 1;
          pushLog({
            action: 'ENTREPOT',
            nom_produit: w.name,
            details: `Étage ${nextFloors} ajouté`,
          });
          showToast(`Étage ${nextFloors} ajouté à ${w.name}`);
          return { ...w, floors: nextFloors };
        })
      );
      setLastSyncAt(new Date().toISOString());
    },
    [pushLog, showToast]
  );

  const createProductionOrder = useCallback(
    async (
      destination: string,
      items: Omit<ProductionLineItem, 'id'>[],
      warehouse?: string
    ) => {
      const cleanDest = destination.trim();
      const validItems = items
        .filter((it) => it.nom_produit.trim())
        .map((it) => ({
          ...it,
          id: makeId('li'),
          nom_produit: it.nom_produit.trim().toUpperCase(),
        }));
      if (!cleanDest || validItems.length === 0) return;

      const cleanWarehouse = (warehouse || warehouses[0]?.name || '').trim().toUpperCase();
      const worker = session?.username || 'ADMIN';
      const orderId = makeId('ord');

      const order: ProductionRequest = {
        id: orderId,
        destination: cleanDest,
        warehouse: cleanWarehouse || undefined,
        items: validItems,
        status: 'en_cours',
        createdBy: worker,
        createdAt: new Date().toISOString(),
      };
      const nowOrderMs = Date.now();
      mutationEpochRef.current += 1;
      lastMutationMsRef.current = nowOrderMs;
      pendingOrderEditsRef.current.set(orderId, { order, savedAt: nowOrderMs });
      setOrders((prev) => [order, ...prev]);
      pushLog({
        action: 'COMMANDE',
        nom_produit: `${validItems.length} article${validItems.length > 1 ? 's' : ''}`,
        entrepot: cleanWarehouse || undefined,
        details: `Nouvelle commande : ${cleanDest}`,
      });

      const targetUrl = (sheetsUrl || DEFAULT_SHEETS_WEB_APP_URL).trim();
      const res = await postGoogleSheetsCommande(targetUrl, {
        type: 'save_commande',
        id: orderId,
        worker,
        warehouse: cleanWarehouse,
        client_or_ref: cleanDest,
        items: validItems.map(({ nom_produit, quantite_demandee, note }) => ({
          nom_produit,
          ...(quantite_demandee !== undefined ? { quantite_demandee } : {}),
          ...(note ? { note } : {}),
        })),
        status: 'en_cours',
      });

      if (res.ok) {
        lastMutationMsRef.current = Date.now();
        showToast('Commande synchronisée avec Google Sheets');
        window.setTimeout(() => {
          if (openModalsRef.current.size === 0) void syncFromSheets(targetUrl, true);
        }, SAVE_LOCKOUT_MS + 250);
      } else {
        showToast(res.error || 'Échec de synchronisation de la commande');
      }
    },
    [pushLog, session, showToast, sheetsUrl, warehouses, syncFromSheets]
  );

  const markOrderDone = useCallback(
    async (orderId: string) => {
      const target = orders.find((o) => o.id === orderId);
      if (!target) return;

      const worker = session?.username || 'ADMIN';
      const updatedOrder: ProductionRequest = {
        ...target,
        status: 'termine',
        completedAt: new Date().toISOString(),
        completedBy: worker,
      };

      const nowDoneMs = Date.now();
      mutationEpochRef.current += 1;
      lastMutationMsRef.current = nowDoneMs;
      pendingOrderEditsRef.current.set(orderId, { order: updatedOrder, savedAt: nowDoneMs });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
      pushLog({
        action: 'COMMANDE',
        nom_produit: target.items[0]?.nom_produit || 'COMMANDE',
        entrepot: target.warehouse,
        details: `Commande "${target.destination}" marquée Terminé`,
      });

      const targetUrl = (sheetsUrl || DEFAULT_SHEETS_WEB_APP_URL).trim();
      const res = await postGoogleSheetsCommande(targetUrl, {
        type: 'save_commande',
        id: target.id,
        worker,
        warehouse: target.warehouse || warehouses[0]?.name || '',
        client_or_ref: target.destination,
        items: target.items.map(({ nom_produit, quantite_demandee, note }) => ({
          nom_produit,
          ...(quantite_demandee !== undefined ? { quantite_demandee } : {}),
          ...(note ? { note } : {}),
        })),
        status: 'termine',
      });

      if (res.ok) {
        lastMutationMsRef.current = Date.now();
        showToast('Commande marquée Terminé · Google Sheets mis à jour');
        window.setTimeout(() => {
          if (openModalsRef.current.size === 0) void syncFromSheets(targetUrl, true);
        }, SAVE_LOCKOUT_MS + 250);
      } else {
        showToast(res.error || 'Échec de mise à jour de la commande');
      }
    },
    [orders, pushLog, session, showToast, sheetsUrl, warehouses, syncFromSheets]
  );

  const deleteOrder = useCallback(
    async (orderId: string) => {
      if (session?.role !== 'admin') return;
      const target = orders.find((o) => o.id === orderId);
      if (!target) return;

      const worker = session?.username || 'ADMIN';
      const warehouseName = target.warehouse || warehouses[0]?.name || '';
      const nowDelMs = Date.now();

      mutationEpochRef.current += 1;
      lastMutationMsRef.current = nowDelMs;
      pendingOrderEditsRef.current.delete(orderId);
      pendingOrderDeletesRef.current.set(orderId, nowDelMs);
      setOrders((prev) => prev.filter((o) => o.id !== orderId));

      pushLog({
        action: 'COMMANDE',
        nom_produit: target.items[0]?.nom_produit || 'COMMANDE',
        entrepot: warehouseName || undefined,
        details: `Commande "${target.destination}" supprimée`,
      });
      setLastSyncAt(new Date(nowDelMs).toISOString());

      const targetUrl = (sheetsUrl || DEFAULT_SHEETS_WEB_APP_URL).trim();
      const res = await postGoogleSheetsDeleteCommande(targetUrl, {
        type: 'delete_commande',
        id: target.id,
        worker,
        warehouse: warehouseName,
      });

      if (res.ok) {
        lastMutationMsRef.current = Date.now();
        showToast('Commande supprimée');
        window.setTimeout(() => {
          if (openModalsRef.current.size === 0) void syncFromSheets(targetUrl, true);
        }, SAVE_LOCKOUT_MS + 250);
      } else {
        showToast(res.error || 'Supprimée localement · erreur Sheets');
      }
    },
    [orders, pushLog, session, showToast, sheetsUrl, warehouses, syncFromSheets]
  );

  const createUserAccount = useCallback(
    async (
      username: string,
      password: string,
      role: UserRole
    ): Promise<{ ok: boolean; error?: string }> => {
      const cleanName = username.trim().toUpperCase();
      if (!cleanName) {
        return { ok: false, error: "Saisissez le nom d'utilisateur." };
      }
      if (password.length < 6) {
        return { ok: false, error: 'Le mot de passe doit contenir au moins 6 caractères.' };
      }
      const docId = userDocIdFromUsername(cleanName);
      const email = resolveEmailFromUsername(cleanName);

      if (
        users.some(
          (u) =>
            u.email.toLowerCase() === email.toLowerCase() ||
            normalizeText(u.username) === normalizeText(cleanName) ||
            userDocIdFromUsername(u.username) === docId
        )
      ) {
        return { ok: false, error: 'Un compte avec ce nom existe déjà.' };
      }

      try {
        const existingCloud = await fetchCloudUserByUsername(cleanName);
        if (existingCloud) {
          return { ok: false, error: 'Un compte avec ce nom existe déjà dans le cloud.' };
        }
      } catch (err) {
        console.warn('[Firestore] Duplicate check warning:', err);
      }

      const passwordHash = await hashPassword(password);
      let createdUser: AppUser;
      try {
        createdUser = await saveCloudUser({
          username: cleanName,
          role,
          passwordHash,
          createdBy: session?.username || 'ADMIN',
          isPrimary: false,
        });
      } catch (err) {
        console.error('[Firestore] Failed to create cloud user:', err);
        return {
          ok: false,
          error: "Impossible d'enregistrer le compte dans le cloud. Vérifiez la connexion internet.",
        };
      }

      const nowUserMs = Date.now();
      const userKey = normalizeText(createdUser.username);
      mutationEpochRef.current += 1;
      lastMutationMsRef.current = nowUserMs;
      pendingUserDeletesRef.current.delete(userKey);
      pendingUserEditsRef.current.set(userKey, { user: createdUser, savedAt: nowUserMs });
      setUsers((prev) => {
        const next = prev.filter((u) => userDocIdFromUsername(u.username) !== docId);
        return [...next, createdUser];
      });
      pushLog({
        action: 'UTILISATEUR',
        nom_produit: cleanName,
        details: `Compte créé dans le cloud (${role === 'admin' ? 'Admin' : 'User'})`,
      });
      showToast(`Compte ${cleanName} créé · actif sur tous les téléphones`);
      return { ok: true };
    },
    [users, pushLog, showToast, session]
  );

  const deleteUserAccount = useCallback(
    (userId: string) => {
      const target = users.find((u) => u.id === userId);
      if (!target || target.isPrimary) return;
      const nowDelUserMs = Date.now();
      const userKey = normalizeText(target.username);
      const docId = userDocIdFromUsername(target.username);
      mutationEpochRef.current += 1;
      lastMutationMsRef.current = nowDelUserMs;
      pendingUserEditsRef.current.delete(userKey);
      pendingUserDeletesRef.current.set(userKey, nowDelUserMs);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      if (session?.id === userId) {
        setSession(null);
      }
      pushLog({
        action: 'UTILISATEUR',
        nom_produit: target.username,
        details: 'Compte supprimé',
      });
      void deleteCloudUser(docId).catch((err) => {
        console.warn('[Firestore] Failed to delete cloud user:', err);
        showToast('Supprimé localement · erreur cloud');
      });
      showToast(`Compte ${target.username} supprimé`);
    },
    [users, session, pushLog, showToast]
  );

  const recordExportHistory = useCallback(
    (rowCount: number) => {
      pushLog({
        action: 'EXPORT',
        nom_produit: 'Export Excel (.xlsx)',
        details: `${rowCount} rangées exportées`,
      });
      showToast(`Excel exporté (${rowCount} rangées)`);
    },
    [pushLog, showToast]
  );

  const value = useMemo<WarehouseContextValue>(
    () => ({
      ready,
      session,
      users,
      warehouses,
      inventory,
      orders,
      history: mergedHistory,
      isOnline,
      lastSyncAt,
      sheetsUrl,
      sheetsStatus,
      sheetsError,
      syncFromSheets,
      toastMessage,
      clearToast,
      showToast,
      login,
      logout,
      refreshData,
      updateInventoryRow,
      sortieInventoryRow,
      emptyInventoryRow,
      addInventoryRow,
      importInventoryRows,
      addWarehouse,
      addFloorToWarehouse,
      createProductionOrder,
      markOrderDone,
      deleteOrder,
      createUserAccount,
      deleteUserAccount,
      recordExportHistory,
      setModalOpen,
    }),
    [
      ready,
      session,
      users,
      warehouses,
      inventory,
      orders,
      mergedHistory,
      isOnline,
      lastSyncAt,
      sheetsUrl,
      sheetsStatus,
      sheetsError,
      syncFromSheets,
      toastMessage,
      clearToast,
      showToast,
      login,
      logout,
      refreshData,
      updateInventoryRow,
      sortieInventoryRow,
      emptyInventoryRow,
      addInventoryRow,
      importInventoryRows,
      addWarehouse,
      addFloorToWarehouse,
      createProductionOrder,
      markOrderDone,
      deleteOrder,
      createUserAccount,
      deleteUserAccount,
      recordExportHistory,
      setModalOpen,
    ]
  );

  return <WarehouseContext.Provider value={value}>{children}</WarehouseContext.Provider>;
}

export function useWarehouse(): WarehouseContextValue {
  const ctx = useContext(WarehouseContext);
  if (!ctx) throw new Error('useWarehouse must be used within WarehouseProvider');
  return ctx;
}
