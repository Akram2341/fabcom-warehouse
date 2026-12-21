import * as XLSX from 'xlsx';
import type { InventoryRow } from '../types/warehouse';
import { computeTotal, makeId, normalizeText, padCodeLot, parseEmplacement } from './warehouseLogic';

export function exportInventoryToExcel(rows: InventoryRow[], filename?: string): number {
  const data = rows.map((r) => ({
    entrepot: r.entrepot,
    etage: r.etage,
    zone: r.zone,
    code_rangee: r.code_rangee,
    nom_produit: r.nom_produit,
    code_lot: padCodeLot(r.code_lot),
    capacite_max: r.capacite_max,
    qte_par_palette: r.qte_par_palette,
    nbre_de_p: r.nbre_de_p,
    ajout_pieces: r.ajout_pieces,
    qte_total: computeTotal(r.qte_par_palette, r.nbre_de_p, r.ajout_pieces),
  }));

  const worksheet = XLSX.utils.json_to_sheet(data);
  worksheet['!cols'] = [
    { wch: 16 },
    { wch: 11 },
    { wch: 14 },
    { wch: 12 },
    { wch: 30 },
    { wch: 12 },
    { wch: 13 },
    { wch: 15 },
    { wch: 11 },
    { wch: 13 },
    { wch: 13 },
  ];

  // Ensure code_lot column keeps text format (leading zeros)
  const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
  for (let rowIdx = 1; rowIdx <= range.e.r; rowIdx++) {
    const cellAddr = XLSX.utils.encode_cell({ r: rowIdx, c: 5 });
    if (worksheet[cellAddr]) {
      worksheet[cellAddr].t = 's';
    }
  }

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Stock');

  const today = new Date();
  const stamp = `${String(today.getDate()).padStart(2, '0')}-${String(today.getMonth() + 1).padStart(2, '0')}-${today.getFullYear()}`;
  const outName = filename || `FABCOM_Stock_${stamp}.xlsx`;
  XLSX.writeFile(workbook, outName);
  return data.length;
}

export function downloadExcelTemplate(): void {
  const sample = [
    {
      entrepot: 'ASSEMBLAGE',
      etage: 'Étage 1',
      zone: 'Z.H',
      code_rangee: 'R-01',
      nom_produit: 'BAC L3 GRIS A/T',
      code_lot: '051226',
      capacite_max: 12,
      qte_par_palette: 60,
      nbre_de_p: 8,
      ajout_pieces: 12,
    },
    {
      entrepot: 'ASSEMBLAGE',
      etage: 'Étage 2',
      zone: 'Z.B',
      code_rangee: 'R-02',
      nom_produit: 'COUV L4 NOIRE STD A/Q',
      code_lot: '181226',
      capacite_max: 10,
      qte_par_palette: 120,
      nbre_de_p: 4,
      ajout_pieces: 0,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Étage 1');
  XLSX.writeFile(wb, 'Modele_Import_FABCOM.xlsx');
}

function pickField(record: Record<string, unknown>, aliases: string[]): unknown {
  const entries = Object.entries(record);
  for (const alias of aliases) {
    const target = normalizeText(alias).replace(/[^A-Z0-9]/g, '');
    for (const [k, v] of entries) {
      const keyNorm = normalizeText(k).replace(/[^A-Z0-9]/g, '');
      if (keyNorm === target && v !== undefined && v !== null && String(v).trim() !== '') {
        return v;
      }
    }
  }
  for (const alias of aliases) {
    const target = normalizeText(alias).replace(/[^A-Z0-9]/g, '');
    if (target.length < 4) continue;
    for (const [k, v] of entries) {
      const keyNorm = normalizeText(k).replace(/[^A-Z0-9]/g, '');
      if (keyNorm.includes(target) && v !== undefined && v !== null && String(v).trim() !== '') {
        return v;
      }
    }
  }
  return undefined;
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const parsed = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : fallback;
}

export interface ParsedExcelResult {
  rows: InventoryRow[];
  sheetsRead: string[];
  warehousesFound: string[];
}

export async function parseExcelFile(
  file: File,
  importedBy: string
): Promise<ParsedExcelResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', raw: false });

  const allRows: InventoryRow[] = [];
  const warehousesSet = new Set<string>();
  const now = new Date().toISOString();

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
      raw: false,
    });
    if (json.length === 0) continue;

    // Infer floor or warehouse from sheet name if missing (e.g. "Étage 1", "Étage 2")
    const inferredFloor = /2/.test(sheetName)
      ? 'Étage 2'
      : /3/.test(sheetName)
        ? 'Étage 3'
        : /4/.test(sheetName)
          ? 'Étage 4'
          : 'Étage 1';

    const fileBaseUpper = normalizeText(file.name.replace(/\.[^.]+$/, ''));
    const inferredWarehouse = fileBaseUpper.includes('ZAKOURA')
      ? 'ZAKOURA'
      : fileBaseUpper.includes('LIQATTI')
        ? 'LIQATTI'
        : fileBaseUpper.includes('PUNCHING')
          ? 'PUNCHING'
          : fileBaseUpper.includes('DEPOT A') || fileBaseUpper.includes('DÉPÔT A')
            ? 'DÉPÔT A'
            : 'ASSEMBLAGE';

    for (const record of json) {
      const nomProduit = String(
        pickField(record, [
          'nom_produit',
          'produit',
          'designation',
          'article',
          'description',
          'ref',
        ]) ?? ''
      ).trim();

      if (!nomProduit) continue;

      const entrepot = String(
        pickField(record, ['entrepot', 'warehouse', 'depot', 'magasin']) ?? inferredWarehouse
      )
        .trim()
        .toUpperCase();

      const rawEtage = String(
        pickField(record, ['etage', 'floor', 'niveau']) ?? inferredFloor
      ).trim();
      const etage = /^\d+$/.test(rawEtage) ? `Étage ${rawEtage}` : rawEtage || inferredFloor;

      const codeRangee = String(
        pickField(record, ['code_rangee', 'rangee', 'emplacement', 'location', 'row', 'rack']) ?? 'R-01'
      )
        .trim()
        .toUpperCase();

      const rawZone = String(
        pickField(record, ['zone', 'secteur', 'allee']) ?? ''
      ).trim();
      const zone = (rawZone || parseEmplacement(codeRangee).mainZone).toUpperCase();

      const rawLot = String(
        pickField(record, ['code_lot', 'lot', 'jjmmaa', 'ddmmyy', 'batch']) ?? ''
      ).trim();
      const codeLot = padCodeLot(rawLot);

      const capRaw = pickField(record, [
        'capacite_max',
        'max_capacity',
        'capacity',
        'row_capacity',
        'cap_max',
        'capacite',
      ]);
      const capaciteMax = capRaw !== undefined ? Math.max(0, Math.round(toNum(capRaw, 0))) : 0;
      const qteParPalette = Math.max(
        0,
        Math.round(
          toNum(
            pickField(record, ['qte_par_palette', 'qte_palette', 'qte_p', 'pcs_palette', 'par_pal']),
            60
          )
        )
      );
      const nbreDeP = Math.max(
        0,
        Math.round(
          toNum(pickField(record, ['nbre_de_p', 'nbre_palettes', 'nb_palettes', 'palettes', 'nbre_p']), 0)
        )
      );
      const ajoutRaw = pickField(record, ['ajout_pieces', 'ajout', 'vrac', 'pieces_vrac']);
      const ajoutPieces = Math.max(0, Math.round(ajoutRaw !== undefined ? toNum(ajoutRaw, 0) : 0));

      warehousesSet.add(entrepot);
      allRows.push({
        id: makeId('inv'),
        entrepot,
        etage,
        zone,
        code_rangee: codeRangee,
        nom_produit: nomProduit.toUpperCase(),
        code_lot: codeLot,
        capacite_max: capaciteMax,
        qte_par_palette: qteParPalette,
        nbre_de_p: nbreDeP,
        ajout_pieces: ajoutPieces,
        qte_total: computeTotal(qteParPalette, nbreDeP, ajoutPieces),
        updatedAt: now,
        updatedBy: importedBy,
      });
    }
  }

  return {
    rows: allRows,
    sheetsRead: workbook.SheetNames,
    warehousesFound: Array.from(warehousesSet),
  };
}
