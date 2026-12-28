import type {
  AppUser,
  AuditAction,
  DeleteCommandePayload,
  DeleteUserPayload,
  HistoryLogEntry,
  InventoryRow,
  ProductionLineItem,
  ProductionRequest,
  SaveCommandePayload,
  SaveUserPayload,
  UpdateStockPayload,
  UserRole,
  Warehouse,
  WarehouseFloor,
} from '../types/warehouse';
import {
  computeTotal,
  makeId,
  normalizeText,
  padCodeLot,
  parseEmplacement,
  resolveEmailFromUsername,
} from './warehouseLogic';

export const DEFAULT_SHEETS_WEB_APP_URL =
  'https://script.google.com/macros/s/AKfycbwBfM867kG7Osn1Ihb7bivRlVhOqakjAbxEWNe4uKXcI641js6QOnQWKMC7vCIPgOjXqA/exec';

export interface SheetsFetchResult {
  warehouses: Warehouse[];
  inventory: InventoryRow[];
  history: HistoryLogEntry[];
  commandes: ProductionRequest[];
  users?: AppUser[];
}

export class SheetsApiError extends Error {
  code: 'AUTH_REQUIRED' | 'NETWORK' | 'INVALID_RESPONSE';
  constructor(code: 'AUTH_REQUIRED' | 'NETWORK' | 'INVALID_RESPONSE', message: string) {
    super(message);
    this.name = 'SheetsApiError';
    this.code = code;
  }
}

export function sanitizeHttpUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function toNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/\s+/g, '').replace(',', '.');
    if (cleaned === '') return fallback;
    const num = Number(cleaned);
    if (Number.isFinite(num)) return num;
  }
  return fallback;
}

function hasValue(val: unknown): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === 'string' && val.trim() === '') return false;
  return true;
}

function pickCapacity(s: Record<string, unknown>): number {
  const candidates = [
    s.capacite_max,
    s.max_capacity,
    s.capacity,
    s.capacite,
    s.max_p,
    s.cap_max,
    s.row_capacity,
    s.col_ab,
    s.ab,
  ];
  for (const val of candidates) {
    if (hasValue(val)) {
      const n = toNumber(val, NaN);
      if (Number.isFinite(n) && n >= 0) return n;
    }
  }
  // Case-insensitive fallback scan in case sheet headers vary slightly
  for (const [key, val] of Object.entries(s)) {
    if (/capacit|max_cap|^capacity$|^col_ab$|^ab$/i.test(key) && hasValue(val)) {
      const n = toNumber(val, NaN);
      if (Number.isFinite(n) && n >= 0) return n;
    }
  }
  return 0;
}

function toStringVal(val: unknown, fallback = ''): string {
  if (val === null || val === undefined) return fallback;
  return String(val).trim();
}

function normalizeAction(raw: string): AuditAction {
  const norm = normalizeText(raw);
  if (norm.includes('SORTIE')) return 'SORTIE';
  if (norm.includes('VIDE')) return 'VIDE';
  if (norm.includes('IMPORT')) return 'IMPORT';
  if (norm.includes('EXPORT')) return 'EXPORT';
  if (norm.includes('AJOUT') || norm.includes('CREATE')) return 'AJOUT';
  if (norm.includes('COMMANDE')) return 'COMMANDE';
  if (norm.includes('ENTREPOT')) return 'ENTREPOT';
  if (norm.includes('USER') || norm.includes('UTILISATEUR')) return 'UTILISATEUR';
  return 'MODIFICATION';
}

function appendCacheBuster(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.set('_t', String(Date.now()));
    return parsed.toString();
  } catch {
    const sep = rawUrl.includes('?') ? '&' : '?';
    return `${rawUrl}${sep}_t=${Date.now()}`;
  }
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  timeoutMs = 18000
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(input, init);
  }
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function fetchGoogleSheetsData(url: string): Promise<SheetsFetchResult> {
  const candidates = [appendCacheBuster(url), url];
  let response: Response | null = null;
  let lastErr: unknown = null;

  for (let attempt = 0; attempt < candidates.length; attempt++) {
    try {
      response = await fetchWithTimeout(
        candidates[attempt],
        { redirect: 'follow' },
        18000
      );
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      if (attempt < candidates.length - 1) {
        await new Promise((resolve) => globalThis.setTimeout(resolve, 650));
      }
    }
  }

  if (!response || lastErr) {
    console.warn('[Google Sheets GET] Network/CORS warning:', lastErr, { url });
    const detail =
      lastErr instanceof Error
        ? lastErr.name === 'AbortError'
          ? 'Délai dépassé (18s)'
          : lastErr.message
        : String(lastErr);
    throw new SheetsApiError(
      'NETWORK',
      `Impossible de joindre Google Sheets (${detail}).`
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const text = await response.text();

  if (!response.ok) {
    console.warn('[Google Sheets GET] HTTP error:', {
      status: response.status,
      statusText: response.statusText,
      url: response.url,
      contentType,
      bodyPreview: text.slice(0, 300),
    });
    throw new SheetsApiError(
      'NETWORK',
      `Erreur HTTP ${response.status} depuis Google Sheets.`
    );
  }

  // Google Apps Script redirects to Google Sign-In HTML if "Who has access" is not "Anyone"
  if (
    contentType.includes('text/html') ||
    text.trimStart().startsWith('<!doctype') ||
    text.trimStart().startsWith('<html') ||
    text.includes('accounts.google.com')
  ) {
    console.error('[Google Sheets GET] Received HTML / Sign-In redirect instead of JSON:', {
      status: response.status,
      finalUrl: response.url,
      contentType,
      bodyPreview: text.slice(0, 300),
    });
    throw new SheetsApiError(
      'AUTH_REQUIRED',
      "Le script Google redirige vers la connexion Google. Dans Apps Script : Déployer → Gérer les déploiements → Qui a accès : Tout le monde (Anyone)."
    );
  }

  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch (err) {
    console.error('[Google Sheets GET] Invalid JSON response:', err, {
      contentType,
      bodyPreview: text.slice(0, 300),
    });
    throw new SheetsApiError(
      'INVALID_RESPONSE',
      'La réponse de Google Sheets ne contient pas un JSON valide.'
    );
  }

  const rawWarehouses = Array.isArray(data.warehouses) ? data.warehouses : [];
  const rawStock = Array.isArray(data.stock) ? data.stock : [];
  const rawHistory = Array.isArray(data.history) ? data.history : [];
  const rawCommandes = Array.isArray(data.commandes) ? data.commandes : [];

  const nowIso = new Date().toISOString();

  // Map tab_name -> { warehouse, floor } for linking stock items reliably
  const tabLookup = new Map<string, { warehouse: string; floor: string }>();

  const warehouses: Warehouse[] = rawWarehouses
    .map((w) => {
      const wObj = (w || {}) as Record<string, unknown>;
      const name = toStringVal(wObj.name || wObj.warehouse || wObj.entrepot).toUpperCase();
      if (!name) return null;

      const rawFloors = Array.isArray(wObj.floors) ? wObj.floors : [];
      const floorList: WarehouseFloor[] = rawFloors.map((f, idx) => {
        const fObj = (f || {}) as Record<string, unknown>;
        const tabName = toStringVal(fObj.tab_name || fObj.tabName || fObj.sheet, `${name}_${idx + 1}`);
        // Preserve empty string "" for single-floor warehouses (e.g. ZAKOURA)
        const hasFloorKey = 'floor_name' in fObj || 'floorName' in fObj || 'floor' in fObj;
        const floorName = hasFloorKey
          ? toStringVal(fObj.floor_name ?? fObj.floorName ?? fObj.floor, '')
          : `Étage ${idx + 1}`;
        const mapUrl = sanitizeHttpUrl(toStringVal(fObj.map_url || fObj.mapUrl));
        const sommeCouv = toNumber(fObj.somme_couv ?? fObj.sommeCouv, 0);
        const sommeBac = toNumber(fObj.somme_bac ?? fObj.sommeBac, 0);

        const rawZones = Array.isArray(fObj.zones) ? fObj.zones : [];
        const zones: string[] = rawZones
          .map((z) => {
            if (typeof z === 'string') return z.trim();
            if (z && typeof z === 'object') {
              const zo = z as Record<string, unknown>;
              return toStringVal(zo.name || zo.label || zo.zone || zo.id);
            }
            return '';
          })
          .filter(Boolean);

        tabLookup.set(normalizeText(tabName), { warehouse: name, floor: floorName });

        return {
          tab_name: tabName,
          floor_name: floorName,
          zones: zones.length > 0 ? zones : undefined,
          map_url: mapUrl,
          somme_couv: sommeCouv,
          somme_bac: sommeBac,
        };
      });

      const wh: Warehouse = {
        id: `wh_gs_${normalizeText(name).replace(/[^A-Z0-9]+/g, '_').toLowerCase()}`,
        name,
        floors: Math.max(1, floorList.length),
        floorList,
        description: 'Synchronisé avec Google Sheets',
        createdAt: nowIso,
      };
      return wh;
    })
    .filter((x): x is Warehouse => x !== null);

  const inventory: InventoryRow[] = rawStock
    .map((item, idx) => {
      const s = (item || {}) as Record<string, unknown>;
      const tabName = toStringVal(s.tab_name || s.tabName || s.sheet);
      const tabInfo = tabName ? tabLookup.get(normalizeText(tabName)) : undefined;

      const entrepot = toStringVal(
        s.warehouse || s.entrepot || tabInfo?.warehouse,
        warehouses[0]?.name || 'ASSEMBLAGE'
      ).toUpperCase();

      const hasFloorProp = 'floor' in s || 'floor_name' in s || 'etage' in s;
      const etage = hasFloorProp
        ? toStringVal(s.floor ?? s.floor_name ?? s.etage, tabInfo?.floor ?? '')
        : (tabInfo?.floor ?? '');

      const emplacement = toStringVal(
        s.emplacement || s.code_rangee || s.rangee || s.location,
        `R-${String(idx + 1).padStart(2, '0')}`
      );

      const typeLabel = toStringVal(
        s.type || s.item_type || s.nom_produit || s.produit,
        'ARTICLE'
      );

      const codeLot = padCodeLot(toStringVal(s.code_lot || s.lot));
      const qteP = Math.max(0, toNumber(s.qte_p ?? s.qte_par_palette, 0));
      const nbreP = Math.max(0, toNumber(s.nbre_p ?? s.nbre_de_p, 0));
      const ajout = Math.max(0, toNumber(s.ajout ?? s.ajout_pieces, 0));
      const qteTotalRaw = s.qte_total ?? s.total;
      const qteTotal =
        qteTotalRaw !== undefined && qteTotalRaw !== ''
          ? toNumber(qteTotalRaw, computeTotal(qteP, nbreP, ajout))
          : computeTotal(qteP, nbreP, ajout);

      const capaciteMax = Math.max(0, pickCapacity(s));
      const rowNum = s.row_num !== undefined ? toNumber(s.row_num, idx + 2) : undefined;
      const empColRaw = s.emp_col_1based ?? s.emp_col ?? s.col_1based;
      const empCol1Based = empColRaw !== undefined && empColRaw !== '' ? toNumber(empColRaw, 1) : undefined;
      const note = toStringVal(s.note || s.remarque || s.observation) || undefined;
      const parsedEmp = parseEmplacement(emplacement, toStringVal(s.zone));
      const rawZone = toStringVal(s.zone);
      const finalZone = rawZone ? rawZone.toUpperCase() : parsedEmp.mainZone;
      const rawZoneRow = toStringVal(s.zone_row || s.row_label || s.sub_rack);
      const finalZoneRow = rawZoneRow || (parsedEmp.subRack ? `Row ${parsedEmp.subRack}` : undefined);

      return {
        id:
          tabName && rowNum !== undefined
            ? `gs_${tabName}_r${rowNum}_c${empCol1Based ?? 0}`
            : `gs_row_${idx}_${makeId('i')}`,
        entrepot,
        etage,
        zone: finalZone,
        zone_row: finalZoneRow,
        sub_rack: parsedEmp.subRack || rawZoneRow || undefined,
        code_rangee: emplacement.toUpperCase(),
        nom_produit: typeLabel.toUpperCase(),
        code_lot: codeLot,
        capacite_max: capaciteMax,
        qte_par_palette: qteP,
        nbre_de_p: nbreP,
        ajout_pieces: ajout,
        qte_total: qteTotal,
        note,
        tab_name: tabName || undefined,
        row_num: rowNum,
        emp_col_1based: empCol1Based,
        updatedAt: nowIso,
        updatedBy: toStringVal(s.worker || s.updated_by, 'Google Sheets'),
      };
    })
    .filter((r) => Boolean(r.nom_produit) || Boolean(r.code_rangee));

  const history: HistoryLogEntry[] = rawHistory
    .map((h, idx) => {
      const hObj = (h || {}) as Record<string, unknown>;
      const rawAction = toStringVal(hObj.action || hObj.type || 'MODIFICATION');
      const timestampRaw = toStringVal(hObj.timestamp || hObj.date || hObj.time);
      const parsedDate = timestampRaw ? new Date(timestampRaw) : null;
      const iso = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : nowIso;

      const newNbreP = hObj.new_nbre_p ?? hObj.nbre_p;
      const newAjout = hObj.new_ajout ?? hObj.ajout;
      const detailsParts: string[] = [];
      if (toStringVal(hObj.details || hObj.note || hObj.message)) {
        detailsParts.push(toStringVal(hObj.details || hObj.note || hObj.message));
      } else if (newNbreP !== undefined || newAjout !== undefined) {
        detailsParts.push(`Palettes : ${newNbreP ?? '—'} · Ajout : ${newAjout ?? '—'}`);
      }
      if (toStringVal(hObj.floor)) detailsParts.push(toStringVal(hObj.floor));

      return {
        id: `gs_hist_${idx}_${iso}_${normalizeText(rawAction)}`,
        action: normalizeAction(rawAction),
        nom_produit: toStringVal(hObj.item_type || hObj.type_produit || hObj.nom_produit || hObj.produit || 'STOCK'),
        entrepot: toStringVal(hObj.warehouse || hObj.entrepot) || undefined,
        zone: toStringVal(hObj.zone) || undefined,
        code_rangee: toStringVal(hObj.emplacement || hObj.code_rangee) || undefined,
        code_lot: toStringVal(hObj.code_lot || hObj.lot) || undefined,
        delta_unites:
          hObj.delta !== undefined
            ? toNumber(hObj.delta, 0)
            : hObj.delta_unites !== undefined
              ? toNumber(hObj.delta_unites, 0)
              : undefined,
        details: detailsParts.join(' · ') || undefined,
        user: toStringVal(hObj.worker || hObj.user, 'Opérateur'),
        timestamp: iso,
      };
    })
    .reverse();

  const parseCommandeItems = (rawItems: unknown, cmdIdx: number): ProductionLineItem[] => {
    let parsed: unknown = rawItems;
    if (typeof rawItems === 'string') {
      const trimmed = rawItems.trim();
      if (!trimmed) return [];
      if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try {
          parsed = JSON.parse(trimmed);
        } catch {
          parsed = trimmed.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean);
        }
      } else {
        parsed = trimmed.split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean);
      }
    }
    const list = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
    return list
      .map((item, i): ProductionLineItem | null => {
        if (typeof item === 'string') {
          const name = item.trim();
          if (!name) return null;
          return {
            id: `cmd_${cmdIdx}_li_${i}`,
            nom_produit: name.toUpperCase(),
          };
        }
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const name = toStringVal(
            obj.nom_produit ?? obj.product ?? obj.type ?? obj.item_type ?? obj.name ?? obj.label
          );
          if (!name) return null;
          const qtyRaw = obj.quantite_demandee ?? obj.qty ?? obj.qte ?? obj.quantite ?? obj.quantity;
          const qty = hasValue(qtyRaw) ? Math.max(0, toNumber(qtyRaw, 0)) : 0;
          const note = toStringVal(obj.note || obj.remarque) || undefined;
          return {
            id: toStringVal(obj.id) || `cmd_${cmdIdx}_li_${i}`,
            nom_produit: name.toUpperCase(),
            quantite_demandee: qty > 0 ? qty : undefined,
            note,
          };
        }
        return null;
      })
      .filter((x): x is ProductionLineItem => x !== null);
  };

  const commandes: ProductionRequest[] = rawCommandes
    .map((c, idx): ProductionRequest | null => {
      const obj = (c || {}) as Record<string, unknown>;
      const id = toStringVal(obj.id, `ord_gs_${idx}`);
      const clientOrRef = toStringVal(
        obj.client_or_ref ?? obj.destination ?? obj.client ?? obj.ref,
        'Commande'
      );
      const warehouse = toStringVal(obj.warehouse ?? obj.entrepot).toUpperCase() || undefined;
      const worker = toStringVal(obj.worker ?? obj.createdBy ?? obj.user, 'OPÉRATEUR');
      const rawStatus = normalizeText(toStringVal(obj.status, 'en_cours'));
      const status: 'en_cours' | 'termine' =
        rawStatus.includes('TERMINE') || rawStatus === 'DONE' || rawStatus === 'COMPLETED'
          ? 'termine'
          : 'en_cours';
      const tsRaw = toStringVal(obj.timestamp ?? obj.createdAt ?? obj.date);
      const parsedDate = tsRaw ? new Date(tsRaw) : null;
      const createdAt =
        parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : nowIso;
      const items = parseCommandeItems(obj.items, idx);

      return {
        id,
        destination: clientOrRef,
        warehouse,
        items,
        status,
        createdBy: worker,
        createdAt,
        completedAt: status === 'termine' ? createdAt : undefined,
      };
    })
    .filter((x): x is ProductionRequest => x !== null)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const hasUsersKey = Array.isArray(data.users);
  const users: AppUser[] | undefined = hasUsersKey
    ? (data.users as unknown[])
        .map((u, idx): AppUser | null => {
          const obj = (u || {}) as Record<string, unknown>;
          const username = toStringVal(obj.username ?? obj.name).toUpperCase();
          const passwordHash = toStringVal(obj.passwordHash ?? obj.password_hash);
          if (!username || !passwordHash) return null;
          const rawRole = normalizeText(toStringVal(obj.role, 'user'));
          const role: UserRole = rawRole === 'ADMIN' ? 'admin' : 'user';
          const email = toStringVal(obj.email) || resolveEmailFromUsername(username);
          const createdRaw = toStringVal(obj.createdAt ?? obj.created_at ?? obj.timestamp);
          const parsedDate = createdRaw ? new Date(createdRaw) : null;
          const createdAt =
            parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : nowIso;
          return {
            id: toStringVal(obj.id, `usr_gs_${idx}`),
            username,
            email,
            role,
            passwordHash,
            isPrimary: Boolean(obj.isPrimary ?? obj.is_primary) || email.toLowerCase() === 'akramakrnu@gmail.com',
            createdAt,
          };
        })
        .filter((x): x is AppUser => x !== null)
    : undefined;

  if (rawStock.length > 0) {
    const sample = (rawStock[0] || {}) as Record<string, unknown>;
    const withCap = inventory.filter((r) => r.capacite_max > 0).length;
    console.debug('[Google Sheets GET] Parsed stock capacity summary:', {
      totalRows: inventory.length,
      rowsWithCapacity: withCap,
      commandesCount: commandes.length,
      sampleKeys: Object.keys(sample),
      sampleCapaciteMax: sample.capacite_max,
      sampleMaxCapacity: sample.max_capacity,
      sampleCapacity: sample.capacity,
    });
  }

  return { warehouses, inventory, history, commandes, users };
}

async function postGoogleSheetsPayload(
  url: string,
  payload:
    | Record<string, unknown>
    | UpdateStockPayload
    | SaveCommandePayload
    | DeleteCommandePayload
    | SaveUserPayload
    | DeleteUserPayload,
  label: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      },
      20000
    );

    const contentType = response.headers.get('content-type') || '';
    const text = await response.text();

    if (contentType.includes('text/html') && text.includes('accounts.google.com')) {
      console.warn(`[Google Sheets POST ${label}] Redirected to Google Sign-In:`, {
        status: response.status,
        finalUrl: response.url,
        contentType,
      });
      return {
        ok: false,
        error: "Google Apps Script exige l'accès « Tout le monde (Anyone) » pour enregistrer.",
      };
    }

    if (!response.ok) {
      console.warn(`[Google Sheets POST ${label}] HTTP error:`, {
        status: response.status,
        statusText: response.statusText,
      });
      return { ok: false, error: `Erreur serveur Google Sheets (${response.status}).` };
    }

    if (text.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        if (parsed.status === 'error' || parsed.ok === false || parsed.success === false) {
          console.warn(`[Google Sheets POST ${label}] Script returned error JSON:`, parsed);
          return {
            ok: false,
            error: toStringVal(parsed.message || parsed.error, 'Mise à jour refusée par Google Sheets.'),
          };
        }
      } catch (parseErr) {
        console.warn(`[Google Sheets POST ${label}] Could not parse JSON response:`, parseErr);
      }
    }

    return { ok: true };
  } catch (err) {
    console.warn(`[Google Sheets POST ${label}] Network/CORS warning:`, err, { url });
    const detail =
      err instanceof Error
        ? err.name === 'AbortError'
          ? 'Délai dépassé (20s)'
          : err.message
        : String(err);
    return {
      ok: false,
      error: `Impossible d'envoyer vers Google Sheets (${detail}).`,
    };
  }
}

export function postGoogleSheetsStockUpdate(
  url: string,
  payload: UpdateStockPayload
): Promise<{ ok: boolean; error?: string }> {
  return postGoogleSheetsPayload(url, payload, 'update_stock');
}

export function postGoogleSheetsCommande(
  url: string,
  payload: SaveCommandePayload
): Promise<{ ok: boolean; error?: string }> {
  return postGoogleSheetsPayload(url, payload, 'save_commande');
}

export function postGoogleSheetsDeleteCommande(
  url: string,
  payload: DeleteCommandePayload
): Promise<{ ok: boolean; error?: string }> {
  return postGoogleSheetsPayload(url, payload, 'delete_commande');
}

export function postGoogleSheetsSaveUser(
  url: string,
  payload: SaveUserPayload
): Promise<{ ok: boolean; error?: string }> {
  return postGoogleSheetsPayload(url, payload, 'save_user');
}

export function postGoogleSheetsDeleteUser(
  url: string,
  payload: DeleteUserPayload
): Promise<{ ok: boolean; error?: string }> {
  return postGoogleSheetsPayload(url, payload, 'delete_user');
}
