import type { ConsolidationGroup, InventoryRow } from '../types/warehouse';

export function computeTotal(qteParPalette: number, nbreDeP: number, ajoutPieces: number): number {
  const q = Number.isFinite(qteParPalette) ? Math.max(0, Math.round(qteParPalette)) : 0;
  const n = Number.isFinite(nbreDeP) ? Math.max(0, Math.round(nbreDeP)) : 0;
  const a = Number.isFinite(ajoutPieces) ? Math.max(0, Math.round(ajoutPieces)) : 0;
  return q * n + a;
}

export function normalizeText(value: string): string {
  return value
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/Œ/g, 'OE')
    .replace(/œ/g, 'OE')
    .trim();
}

/**
 * Parses a DDMMYY lot code into a comparable timestamp (YYYYMMDD).
 * Returns Infinity for empty/invalid codes so valid oldest batches strictly win FIFO #1.
 */
export function parseCodeLotTimestamp(codeLot: string): number {
  const cleaned = String(codeLot || '').replace(/\D/g, '');
  if (cleaned.length < 5) return Number.POSITIVE_INFINITY;
  const padded = cleaned.length === 5 ? `0${cleaned}` : cleaned.slice(0, 6);
  const dd = parseInt(padded.slice(0, 2), 10);
  const mm = parseInt(padded.slice(2, 4), 10);
  const yy = parseInt(padded.slice(4, 6), 10);
  if (dd < 1 || dd > 31 || mm < 1 || mm > 12) return Number.POSITIVE_INFINITY;
  const fullYear = yy >= 70 ? 1900 + yy : 2000 + yy;
  const check = new Date(fullYear, mm - 1, dd);
  if (
    check.getFullYear() !== fullYear ||
    check.getMonth() !== mm - 1 ||
    check.getDate() !== dd
  ) {
    return Number.POSITIVE_INFINITY;
  }
  return fullYear * 10000 + mm * 100 + dd;
}

export function formatCodeLotDate(codeLot: string): string {
  const cleaned = String(codeLot || '').replace(/\D/g, '');
  if (cleaned.length === 5 || cleaned.length === 6) {
    const padded = cleaned.length === 5 ? `0${cleaned}` : cleaned;
    return `${padded.slice(0, 2)}/${padded.slice(2, 4)}/${padded.slice(4, 6)}`;
  }
  return codeLot || '—';
}

export function padCodeLot(codeLot: string): string {
  const trimmed = String(codeLot || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 5) return `0${digits}`;
  if (digits.length >= 6 && /^\d+$/.test(trimmed)) return digits.slice(0, 6);
  return trimmed;
}

// Built-in French warehouse synonym groups for order-independent multi-keyword search
const SYNONYM_MAP: Record<string, string[]> = {
  GR: ['GR', 'GRIS', 'GRISE'],
  GRIS: ['GR', 'GRIS', 'GRISE'],
  NE: ['NE', 'NOIR', 'NOIRE'],
  NOIR: ['NE', 'NOIR', 'NOIRE'],
  NOIRE: ['NE', 'NOIR', 'NOIRE'],
  BL: ['BL', 'BLEU', 'BLUE', 'BLANC', 'BLANCHE'],
  BLEU: ['BL', 'BLEU', 'BLUE'],
  BLUE: ['BL', 'BLEU', 'BLUE'],
  BLANC: ['BL', 'BLANC', 'BLANCHE'],
  BLANCHE: ['BL', 'BLANC', 'BLANCHE'],
  FB: ['FB', 'FABCOM'],
  FABCOM: ['FB', 'FABCOM'],
  NT: ['NT', 'NEW TECH', 'NEWTECH'],
  NEWTECH: ['NT', 'NEW TECH', 'NEWTECH'],
  OEIL: ['A/OEIL', 'AVEC OEIL', 'A/Q', 'VOYANT'],
  AQ: ['A/Q', 'AQ', 'A/OEIL', 'AVEC OEIL'],
  'A/Q': ['A/Q', 'AQ', 'A/OEIL', 'AVEC OEIL'],
  'A/OEIL': ['A/OEIL', 'AVEC OEIL', 'A/Q', 'AQ'],
  SQ: ['S/Q', 'SQ', 'S/OEIL', 'SANS OEIL'],
  'S/Q': ['S/Q', 'SQ', 'S/OEIL', 'SANS OEIL'],
  'S/OEIL': ['S/OEIL', 'SANS OEIL', 'S/Q', 'SQ'],
  AT: ['A/T', 'AT'],
  'A/T': ['A/T', 'AT'],
  ST: ['S/T', 'ST'],
  'S/T': ['S/T', 'ST'],
  COUV: ['COUV', 'COUVERCLE'],
  BOUCHON: ['BOUCHON', 'BOUCHONS'],
  BOUCHONS: ['BOUCHON', 'BOUCHONS'],
  POIGNEE: ['POIGNEE', 'POIGNEES'],
  POIGNEES: ['POIGNEE', 'POIGNEES'],
  CACHE: ['CACHE-BORNE', 'CACHE BORNES', 'CACHE-BORNES'],
  VOYANT: ['VOYANT', 'OEIL', 'OEIL MAGIQUE'],
};

function expandToken(rawToken: string): string[] {
  const token = normalizeText(rawToken);
  if (!token) return [];
  const syns = SYNONYM_MAP[token];
  if (syns) return syns.map(normalizeText);
  return [token];
}

export function matchesSmartSearch(row: InventoryRow, rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const haystack = normalizeText(
    `${row.nom_produit} ${row.code_lot} ${row.entrepot} ${row.etage} ${row.zone} ${row.code_rangee}`
  );

  // Split by whitespace; every token (or one of its synonyms) must match in any order
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  return tokens.every((tok) => {
    const candidates = expandToken(tok);
    return candidates.some((cand) => {
      if (cand.length <= 2) {
        // Guard short abbreviations like GR/NE/BL/AT/ST/NT/FB so they strictly match standalone tokens
        const escaped = cand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(^|[\\s/\\-_.,()])${escaped}([\\s/\\-_.,()]|$)`);
        return re.test(haystack);
      }
      if (cand === 'A/Q' || cand === 'S/Q') {
        const escaped = cand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(^|[\\s/\\-_.,()])${escaped}([\\s/\\-_.,()]|$)`);
        return re.test(haystack);
      }
      if (cand === 'S/OEIL') {
        return /S\s*\/\s*OEIL/.test(haystack);
      }
      if (cand === 'A/OEIL') {
        return /A\s*\/\s*OEIL/.test(haystack);
      }
      return haystack.includes(cand);
    });
  });
}

export function buildConsolidationGroups(rows: InventoryRow[]): ConsolidationGroup[] {
  // First compute unique emplacement totals across the full warehouse + floor scope
  const empTotals = new Map<string, { rowCapacity: number; rowUsed: number }>();
  for (const r of rows) {
    const empKey = `${normalizeText(r.entrepot)}|${normalizeText(r.tab_name || r.etage)}|${normalizeEmplacementKey(r.code_rangee)}`;
    const prev = empTotals.get(empKey);
    const cap = Math.max(0, Number(r.capacite_max) || 0);
    const used = Math.max(0, Number(r.nbre_de_p) || 0);
    if (prev) {
      prev.rowCapacity = Math.max(prev.rowCapacity, cap);
      prev.rowUsed += used;
    } else {
      empTotals.set(empKey, { rowCapacity: cap, rowUsed: used });
    }
  }

  const map = new Map<string, InventoryRow[]>();
  for (const row of rows) {
    if (!row.nom_produit.trim() || !row.code_lot.trim() || row.qte_total <= 0) continue;
    const key = `${normalizeText(row.nom_produit)}||${padCodeLot(row.code_lot)}`;
    const existing = map.get(key) || [];
    existing.push(row);
    map.set(key, existing);
  }

  const groups: ConsolidationGroup[] = [];
  for (const [key, list] of map.entries()) {
    if (list.length < 2) continue;
    const enriched = list.map((r) => {
      const empKey = `${normalizeText(r.entrepot)}|${normalizeText(r.tab_name || r.etage)}|${normalizeEmplacementKey(r.code_rangee)}`;
      const totals = empTotals.get(empKey);
      const rowCapacity = totals ? totals.rowCapacity : Math.max(0, Number(r.capacite_max) || 0);
      const rowUsed = totals ? totals.rowUsed : Math.max(0, Number(r.nbre_de_p) || 0);
      return {
        ...r,
        capacite_max: rowCapacity,
        freeSlots: rowCapacity > 0 ? Math.max(0, rowCapacity - rowUsed) : 0,
      };
    });
    enriched.sort((a, b) => b.freeSlots - a.freeSlots);
    groups.push({
      key,
      nom_produit: list[0].nom_produit,
      code_lot: padCodeLot(list[0].code_lot),
      totalUnits: list.reduce((sum, r) => sum + r.qte_total, 0),
      locations: enriched,
      hasFreeCapacity: enriched.some((r) => r.freeSlots > 0),
    });
  }

  groups.sort((a, b) => {
    if (a.hasFreeCapacity !== b.hasFreeCapacity) return a.hasFreeCapacity ? -1 : 1;
    return b.locations.length - a.locations.length;
  });
  return groups;
}

export function resolveEmailFromUsername(name: string): string {
  const norm = normalizeText(name).replace(/\s+/g, ' ');
  if (
    norm === 'AKRAM' ||
    norm === 'AKRAM MAZZAL' ||
    norm === 'AKRAM MZZAL' ||
    norm === 'AKRAMAKRNU@GMAIL.COM'
  ) {
    return 'akramakrnu@gmail.com';
  }
  const slug = norm
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return `${slug || 'user'}@stock.local`;
}

export async function hashPassword(password: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`fabcom-cad-v1::${password}`);
    const buf = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Simple fallback hash for environments without SubtleCrypto
  let hash = 2166136261;
  const input = `fabcom-cad-v1::${password}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv_${(hash >>> 0).toString(16)}`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return "À l'instant";
  if (min < 60) return `Il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Il y a ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'Hier';
  return `Il y a ${d} j`;
}

export function formatNumberFR(n: number): string {
  return new Intl.NumberFormat('fr-FR').format(Math.round(n));
}

export const ASSEMBLAGE_ZONES = [
  'Z.A',
  'Z.B',
  'Z.C',
  'Z.D',
  'Z.E',
  'Z.F',
  'Z.G',
  'Z.H',
] as const;

export interface ParsedEmplacement {
  mainZone: string;
  subRack: string | null;
}

/**
 * Parses emplacement codes like:
 *  - "E1-ZONE A.Z9"  -> { mainZone: "Z.A", subRack: "Z9" }
 *  - "E1-ZONE G.Z9"  -> { mainZone: "Z.G", subRack: "Z9" }
 *  - "E1-ZONE H.Z2"  -> { mainZone: "Z.H", subRack: "Z2" }
 *  - "ZA RECEPTION"  -> { mainZone: "Z.A", subRack: null }
 *  - "Z.C"           -> { mainZone: "Z.C", subRack: null }
 */
export function parseEmplacement(emplacement: string, fallbackZone?: string): ParsedEmplacement {
  const raw = String(emplacement || '').trim().toUpperCase();

  // 1) "ZONE <LETTER>.<SUBRACK>" (e.g. E1-ZONE A.Z9)
  const zoneDotMatch = raw.match(/ZONE\s*([A-Z])\s*\.\s*([A-Z0-9\-_]+)/);
  if (zoneDotMatch) {
    return {
      mainZone: `Z.${zoneDotMatch[1]}`,
      subRack: zoneDotMatch[2],
    };
  }

  // 2) "ZONE <LETTER>" without dot
  const zoneOnlyMatch = raw.match(/ZONE\s*([A-Z])(?![A-Z])/);
  if (zoneOnlyMatch) {
    return {
      mainZone: `Z.${zoneOnlyMatch[1]}`,
      subRack: null,
    };
  }

  // 3) "Z.<LETTER>.<SUBRACK>" (e.g. Z.A.Z9)
  const zDotSubMatch = raw.match(/\bZ\s*\.\s*([A-Z])\s*\.\s*([A-Z0-9\-_]+)/);
  if (zDotSubMatch) {
    return {
      mainZone: `Z.${zDotSubMatch[1]}`,
      subRack: zDotSubMatch[2],
    };
  }

  // Extract trailing sub-rack after a dot if present and not simply "Z.X"
  let trailingSubRack: string | null = null;
  const dotIdx = raw.lastIndexOf('.');
  if (dotIdx !== -1 && dotIdx < raw.length - 1) {
    const afterDot = raw.slice(dotIdx + 1).trim();
    const beforeDot = raw.slice(0, dotIdx).trim();
    if (!beforeDot.endsWith('Z') && /^[A-Z0-9\-_]+$/.test(afterDot)) {
      trailingSubRack = afterDot;
    }
  }

  // 4) "ZA RECEPTION" / "Z.A RECEPTION"
  if (/\bZA\s*RECEPTION\b|\bZONE\s*RECEPTION\b|\bRECEPTION\b/.test(raw)) {
    return { mainZone: 'Z.A', subRack: trailingSubRack };
  }

  // 5) Explicit "Z.A".."Z.H" or "ZA".."ZH"
  const zLetterMatch = raw.match(/\bZ\.?([A-H])\b/);
  if (zLetterMatch) {
    return { mainZone: `Z.${zLetterMatch[1]}`, subRack: trailingSubRack };
  }

  // 6) Special warehouse zone prefixes like MAG.INST / INST
  if (/\bMAG\.?\s*INST\b|\bINST\b/.test(raw)) {
    const instSub = raw.match(/\b(?:MAG\.?\s*)?INST[.\-_/\s]+([A-Z0-9\-_]+)/);
    return { mainZone: 'INST', subRack: instSub ? instSub[1] : trailingSubRack };
  }

  // 7) Fallback to explicit zone column if provided
  if (fallbackZone && fallbackZone.trim()) {
    const fb = fallbackZone.trim().toUpperCase();
    if (fb === 'ZA RECEPTION' || fb === 'RECEPTION') {
      return { mainZone: 'Z.A', subRack: trailingSubRack };
    }
    const fbZone = fb.match(/ZONE\s*([A-Z])/);
    if (fbZone) {
      return { mainZone: `Z.${fbZone[1]}`, subRack: trailingSubRack };
    }
    const fbZ = fb.match(/^Z\.?([A-Z])$/);
    if (fbZ) {
      return { mainZone: `Z.${fbZ[1]}`, subRack: trailingSubRack };
    }
    return { mainZone: fb, subRack: trailingSubRack };
  }

  return {
    mainZone: raw.split(/[\/\-\s.]+/)[0] || 'Z.A',
    subRack: trailingSubRack,
  };
}

/**
 * Checks whether an inventory row belongs to the selected zone (e.g. "Z.A", "Z.H", "INST", "MAG.INST").
 */
export function rowMatchesZone(
  row: { zone?: string; code_rangee: string },
  selectedZone: string
): boolean {
  const target = normalizeText(selectedZone).replace(/\s+/g, ' ').trim();
  if (!target) return true;

  const rowZone = normalizeText(row.zone || '').replace(/\s+/g, ' ').trim();
  const parsedMain = normalizeText(parseEmplacement(row.code_rangee, row.zone).mainZone).trim();
  const empNorm = normalizeText(row.code_rangee).trim();

  if (rowZone === target || parsedMain === target) return true;

  // Handle slash-separated aliases like "INST / MAG.INST"
  const targetTokens = target.split(/[\/|,]+/).map((s) => s.trim()).filter(Boolean);
  for (const tok of targetTokens) {
    if (rowZone === tok || parsedMain === tok) return true;
    // Handle "INST" <-> "MAG.INST"
    if (tok === 'MAG.INST' || tok === 'MAG INST' || tok === 'INST') {
      if (
        rowZone === 'INST' ||
        parsedMain === 'INST' ||
        rowZone.includes('INST') ||
        empNorm.includes('INST')
      ) {
        return true;
      }
    }
    // Handle Z.A <-> ZONE A matching strictly by letter
    const tokZ = tok.match(/^Z\.?\s*([A-Z])$/);
    if (tokZ) {
      const zLetter = tokZ[1];
      if (parsedMain === `Z.${zLetter}` || rowZone === `Z.${zLetter}` || rowZone === `ZONE ${zLetter}`) {
        return true;
      }
      if (new RegExp(`\\bZONE\\s*${zLetter}(\\.|\\b)`).test(empNorm)) {
        return true;
      }
    } else if (empNorm.includes(tok)) {
      return true;
    }
  }

  return false;
}

export function formatZoneDisplayLabel(zone: string): string {
  const clean = zone.trim().toUpperCase();
  if (clean === 'INST') return 'MAG.INST';
  return clean;
}

export function normalizeEmplacementKey(codeRangee: string): string {
  return normalizeText(codeRangee).replace(/\s+/g, ' ').trim();
}

export interface EmplacementCapacityStats {
  row_nbre_p: number;
  row_capacity: number;
  row_units: number;
  line_count: number;
  fillPct: number;
  isFull: boolean;
  isOver: boolean;
  isFullOrOver: boolean;
}

/**
 * Groups stock lines sharing the exact same emplacement so nbre_p is summed
 * against that row's single capacity (Math.max of capacite_max for that emplacement).
 */
export function buildEmplacementCapacityMap(
  rows: Array<{
    code_rangee: string;
    nbre_de_p: number;
    capacite_max: number;
    qte_total: number;
  }>
): Map<string, EmplacementCapacityStats> {
  const map = new Map<string, EmplacementCapacityStats>();
  for (const r of rows) {
    const key = normalizeEmplacementKey(r.code_rangee);
    if (!key) continue;
    const prev = map.get(key);
    const nbreP = Math.max(0, Number(r.nbre_de_p) || 0);
    const cap = Math.max(0, Number(r.capacite_max) || 0);
    const units = Math.max(0, Number(r.qte_total) || 0);
    if (prev) {
      prev.row_nbre_p += nbreP;
      prev.row_capacity = Math.max(prev.row_capacity, cap);
      prev.row_units += units;
      prev.line_count += 1;
    } else {
      map.set(key, {
        row_nbre_p: nbreP,
        row_capacity: cap,
        row_units: units,
        line_count: 1,
        fillPct: 0,
        isFull: false,
        isOver: false,
        isFullOrOver: false,
      });
    }
  }

  for (const st of map.values()) {
    st.fillPct = st.row_capacity > 0 ? Math.round((st.row_nbre_p / st.row_capacity) * 100) : 0;
    st.isOver = st.row_capacity > 0 && st.row_nbre_p > st.row_capacity;
    st.isFull = st.row_capacity > 0 && st.row_nbre_p === st.row_capacity;
    st.isFullOrOver = st.row_capacity > 0 && st.row_nbre_p >= st.row_capacity;
  }

  return map;
}

export interface ZoneCapacityStats {
  pallets: number;
  capacity: number;
  units: number;
  uniqueRows: number;
  lineCount: number;
  pct: number;
  fullRowCount: number;
  hasFullOrOver: boolean;
  hasOver: boolean;
}

/**
 * Computes a zone's fill percentage strictly as:
 *   sum(nbre_p in zone) / sum(unique row capacities in zone) * 100
 */
export function computeZoneStats(
  rows: Array<{
    zone?: string;
    code_rangee: string;
    nbre_de_p: number;
    capacite_max: number;
    qte_total: number;
  }>,
  zone?: string | null
): ZoneCapacityStats {
  const matched = zone ? rows.filter((r) => rowMatchesZone(r, zone)) : rows;
  const empMap = buildEmplacementCapacityMap(matched);

  let pallets = 0;
  let capacity = 0;
  let units = 0;
  let fullRowCount = 0;
  let hasOver = false;

  for (const st of empMap.values()) {
    pallets += st.row_nbre_p;
    capacity += st.row_capacity;
    units += st.row_units;
    if (st.isFullOrOver) fullRowCount += 1;
    if (st.isOver) hasOver = true;
  }

  const pct = capacity > 0 ? Math.round((pallets / capacity) * 100) : 0;
  return {
    pallets,
    capacity,
    units,
    uniqueRows: empMap.size,
    lineCount: matched.length,
    pct,
    fullRowCount,
    hasFullOrOver: fullRowCount > 0 || (capacity > 0 && pallets >= capacity),
    hasOver: hasOver || (capacity > 0 && pallets > capacity),
  };
}

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
