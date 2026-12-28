import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { HistoryLogEntry } from '../types/warehouse';

const COLLECTION = 'stock_movements';

// Verbatim constraints mirrored from firebase-blueprint.json
export const CLOUD_MOVEMENT_CONSTRAINTS = {
  idMaxLength: 64,
  idPattern: /^[a-z0-9_\-]+$/,
  nomProduitMaxLength: 120,
  entrepotMaxLength: 80,
  etageMaxLength: 60,
  zoneMaxLength: 60,
  codeRangeeMaxLength: 80,
  codeLotMaxLength: 32,
  detailsMaxLength: 240,
  userMaxLength: 80,
  maxPalettes: 100000,
  maxPieces: 1000000,
  maxUnits: 100000000,
  listLimit: 100,
} as const;

function toIsoString(val: unknown): string {
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as Timestamp).toDate === 'function'
  ) {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim()) return val;
  return new Date().toISOString();
}

function mapDocToHistoryEntry(docId: string, data: Record<string, unknown>): HistoryLogEntry | null {
  const nomProduit = typeof data.nom_produit === 'string' ? data.nom_produit.trim() : '';
  const user = typeof data.user === 'string' ? data.user.trim() : '';
  if (!nomProduit || !user) return null;
  const delta = typeof data.delta_unites === 'number' ? data.delta_unites : undefined;

  return {
    id: docId,
    action: 'SORTIE',
    nom_produit: nomProduit,
    entrepot: typeof data.entrepot === 'string' && data.entrepot ? data.entrepot : undefined,
    zone: typeof data.zone === 'string' && data.zone ? data.zone : undefined,
    code_rangee:
      typeof data.code_rangee === 'string' && data.code_rangee ? data.code_rangee : undefined,
    code_lot: typeof data.code_lot === 'string' && data.code_lot ? data.code_lot : undefined,
    delta_unites: delta,
    details: typeof data.details === 'string' && data.details ? data.details : undefined,
    user,
    timestamp: toIsoString(data.createdAt),
  };
}

export interface RecordSortieParams {
  id: string;
  nom_produit: string;
  entrepot: string;
  etage: string;
  zone: string;
  code_rangee: string;
  code_lot: string;
  palettes_sorties: number;
  pieces_sorties: number;
  qte_par_palette: number;
  delta_unites: number;
  remaining_units: number;
  details: string;
  user: string;
}

export function subscribeCloudStockMovements(
  onUpdate: (entries: HistoryLogEntry[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const q = query(
    collection(db, COLLECTION),
    orderBy('createdAt', 'desc'),
    limit(CLOUD_MOVEMENT_CONSTRAINTS.listLimit)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: HistoryLogEntry[] = [];
      snapshot.forEach((docSnap) => {
        const mapped = mapDocToHistoryEntry(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (mapped) list.push(mapped);
      });
      onUpdate(list);
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, COLLECTION);
      }
    }
  );
}

export async function recordCloudSortieMovement(
  params: RecordSortieParams
): Promise<HistoryLogEntry> {
  const cleanId = params.id
    .toLowerCase()
    .replace(/[^a-z0-9_\-]+/g, '_')
    .slice(0, CLOUD_MOVEMENT_CONSTRAINTS.idMaxLength);

  if (!cleanId || !CLOUD_MOVEMENT_CONSTRAINTS.idPattern.test(cleanId)) {
    throw new Error('Identifiant de mouvement invalide.');
  }

  const cleanProduit = (params.nom_produit.trim() || 'PRODUIT').slice(
    0,
    CLOUD_MOVEMENT_CONSTRAINTS.nomProduitMaxLength
  );
  const cleanEntrepot = params.entrepot.trim().slice(0, CLOUD_MOVEMENT_CONSTRAINTS.entrepotMaxLength);
  const cleanEtage = params.etage.trim().slice(0, CLOUD_MOVEMENT_CONSTRAINTS.etageMaxLength);
  const cleanZone = params.zone.trim().slice(0, CLOUD_MOVEMENT_CONSTRAINTS.zoneMaxLength);
  const cleanRangee = params.code_rangee
    .trim()
    .slice(0, CLOUD_MOVEMENT_CONSTRAINTS.codeRangeeMaxLength);
  const cleanLot = params.code_lot.trim().slice(0, CLOUD_MOVEMENT_CONSTRAINTS.codeLotMaxLength);
  const cleanDetails = (params.details.trim() || 'Sortie stock').slice(
    0,
    CLOUD_MOVEMENT_CONSTRAINTS.detailsMaxLength
  );
  const cleanUser = (params.user.trim().toUpperCase() || 'UTILISATEUR').slice(
    0,
    CLOUD_MOVEMENT_CONSTRAINTS.userMaxLength
  );

  const palettesSorties = Math.max(
    0,
    Math.min(CLOUD_MOVEMENT_CONSTRAINTS.maxPalettes, Math.round(params.palettes_sorties))
  );
  const piecesSorties = Math.max(
    0,
    Math.min(CLOUD_MOVEMENT_CONSTRAINTS.maxPieces, Math.round(params.pieces_sorties))
  );
  const qteParPalette = Math.max(
    0,
    Math.min(CLOUD_MOVEMENT_CONSTRAINTS.maxPieces, Math.round(params.qte_par_palette))
  );
  const deltaUnites = Math.min(
    -1,
    Math.max(-CLOUD_MOVEMENT_CONSTRAINTS.maxUnits, Math.round(params.delta_unites))
  );
  const remainingUnits = Math.max(
    0,
    Math.min(CLOUD_MOVEMENT_CONSTRAINTS.maxUnits, Math.round(params.remaining_units))
  );

  const path = `${COLLECTION}/${cleanId}`;
  try {
    await setDoc(doc(db, COLLECTION, cleanId), {
      id: cleanId,
      action: 'SORTIE',
      nom_produit: cleanProduit,
      entrepot: cleanEntrepot,
      etage: cleanEtage,
      zone: cleanZone,
      code_rangee: cleanRangee,
      code_lot: cleanLot,
      palettes_sorties: palettesSorties,
      pieces_sorties: piecesSorties,
      qte_par_palette: qteParPalette,
      delta_unites: deltaUnites,
      remaining_units: remainingUnits,
      details: cleanDetails,
      user: cleanUser,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: cleanId,
    action: 'SORTIE',
    nom_produit: cleanProduit,
    entrepot: cleanEntrepot || undefined,
    zone: cleanZone || undefined,
    code_rangee: cleanRangee || undefined,
    code_lot: cleanLot || undefined,
    delta_unites: deltaUnites,
    details: cleanDetails,
    user: cleanUser,
    timestamp: new Date().toISOString(),
  };
}
