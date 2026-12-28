import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Minus, Plus, X } from 'lucide-react';
import type { InventoryRow } from '../types/warehouse';
import { formatCodeLotDate, formatNumberFR } from '../utils/warehouseLogic';
import { ProductIcon } from './ProductIcon';

interface SortieSheetProps {
  row: InventoryRow | null;
  onClose: () => void;
  onConfirm: (id: string, palettesOut: number, piecesOut: number) => void | Promise<unknown>;
}

export function SortieSheet({ row, onClose, onConfirm }: SortieSheetProps) {
  const [palettesOut, setPalettesOut] = useState(0);
  const [piecesOut, setPiecesOut] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!row) return;
    setPalettesOut(row.nbre_de_p > 0 ? 1 : 0);
    setPiecesOut(0);
    setSubmitting(false);
  }, [row]);

  if (!row) return null;

  const qteParPalette = Math.max(0, row.qte_par_palette);
  const safePalettes = Math.max(0, Math.round(palettesOut));
  const safePieces = Math.max(0, Math.round(piecesOut));
  const removedUnits = safePalettes * qteParPalette + safePieces;
  const remainingUnits = row.qte_total - removedUnits;

  let nextNbreP = row.nbre_de_p;
  let nextAjout = row.ajout_pieces;
  if (removedUnits > 0 && remainingUnits >= 0) {
    if (safePalettes <= row.nbre_de_p && safePieces <= row.ajout_pieces) {
      nextNbreP = row.nbre_de_p - safePalettes;
      nextAjout = row.ajout_pieces - safePieces;
    } else if (qteParPalette > 0) {
      nextNbreP = Math.floor(remainingUnits / qteParPalette);
      nextAjout = remainingUnits % qteParPalette;
    } else {
      nextNbreP = 0;
      nextAjout = remainingUnits;
    }
  }

  const maxFullPalettes =
    qteParPalette > 0 ? Math.floor(row.qte_total / qteParPalette) : 0;

  let errorMsg: string | null = null;
  if (removedUnits <= 0) {
    errorMsg = 'Indiquez au moins 1 palette ou pièce à sortir.';
  } else if (removedUnits > row.qte_total) {
    errorMsg = `Stock insuffisant : max ${formatNumberFR(row.qte_total)} unités disponibles.`;
  }

  const handleSelectAll = () => {
    setPalettesOut(row.nbre_de_p);
    setPiecesOut(row.ajout_pieces);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (errorMsg || submitting) return;
    setSubmitting(true);
    void onConfirm(row.id, safePalettes, safePieces);
    onClose();
  };

  const locationParts = [row.entrepot, row.etage, row.zone, row.code_rangee].filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Sortie ${row.nom_produit}`}
    >
      <div
        className="absolute inset-0 bg-[#02060E]/75 backdrop-blur-xs"
        onClick={() => !submitting && onClose()}
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#0A1324] border border-amber-400/50 shadow-2xl animate-sheet-up overflow-hidden"
      >
        {/* Drag handle on mobile */}
        <div className="sm:hidden pt-3 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-600" />
        </div>

        {/* Header */}
        <div className="px-5 py-4 border-b border-amber-400/20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-[#040B16] border border-amber-400/35 flex items-center justify-center shrink-0">
              <ProductIcon name={row.nom_produit} size={42} />
            </div>
            <div className="min-w-0">
              <h2 className="cad-blueprint-title text-base sm:text-lg font-semibold text-white truncate">
                Sortie · {row.nom_produit}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {locationParts.join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Fermer"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-amber-400/10 cursor-pointer disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Current stock summary */}
          <div className="rounded-xl bg-[#040B16] border border-sky-400/25 p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                Stock actuel
              </div>
              <div className="text-xs font-mono text-sky-200 tabular-nums">
                {row.nbre_de_p} pal. × {formatNumberFR(qteParPalette)} u.
                {row.ajout_pieces > 0 ? ` + ${formatNumberFR(row.ajout_pieces)} pcs` : ''}
              </div>
              <div className="text-[11px] font-mono text-amber-200/90 tabular-nums">
                Lot {formatCodeLotDate(row.code_lot)} ({row.code_lot || '—'})
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="cad-blueprint-title text-2xl font-bold text-white font-mono tabular-nums">
                {formatNumberFR(row.qte_total)}
              </div>
              <div className="text-[11px] text-slate-400">unités dispo.</div>
            </div>
          </div>

          {/* Pallets stepper */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="sortie-palettes-input"
                className="text-xs font-semibold text-slate-200"
              >
                Palettes à sortir
                <span className="ml-1.5 font-mono text-amber-300 font-normal">
                  ({formatNumberFR(qteParPalette)} u./pal.)
                </span>
              </label>
              <div className="flex items-center gap-1.5">
                {maxFullPalettes >= 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPalettesOut(1);
                      setPiecesOut(0);
                    }}
                    className="h-7 px-2.5 rounded-lg bg-[#040B16] border border-sky-400/30 hover:border-sky-400 text-[11px] font-semibold text-sky-200 cursor-pointer"
                  >
                    1 pal.
                  </button>
                )}
                {row.qte_total > 0 && (
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className="h-7 px-2.5 rounded-lg bg-amber-400/15 border border-amber-400/45 hover:bg-amber-400/25 text-[11px] font-semibold text-amber-200 cursor-pointer"
                  >
                    Tout sortir
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setPalettesOut((p) => Math.max(0, p - 1))}
                aria-label="Retirer une palette"
                className="w-12 h-12 rounded-xl bg-[#040B16] border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 flex items-center justify-center cursor-pointer"
              >
                <Minus size={20} />
              </button>
              <input
                id="sortie-palettes-input"
                type="number"
                inputMode="numeric"
                min={0}
                value={palettesOut}
                onChange={(e) => setPalettesOut(Math.max(0, parseInt(e.target.value, 10) || 0))}
                className="flex-1 h-12 px-3 text-center rounded-xl bg-[#040B16] border border-amber-400/45 text-white font-mono tabular-nums text-xl font-bold focus:outline-none focus:border-amber-400"
              />
              <button
                type="button"
                onClick={() => setPalettesOut((p) => p + 1)}
                aria-label="Ajouter une palette"
                className="w-12 h-12 rounded-xl bg-[#040B16] border border-amber-400/40 text-amber-300 hover:bg-amber-400/15 flex items-center justify-center cursor-pointer"
              >
                <Plus size={20} />
              </button>
            </div>
          </div>

          {/* Optional loose pieces */}
          <div>
            <label
              htmlFor="sortie-pieces-input"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              + Pièces en vrac (optionnel)
            </label>
            <input
              id="sortie-pieces-input"
              type="number"
              inputMode="numeric"
              min={0}
              value={piecesOut}
              onChange={(e) => setPiecesOut(Math.max(0, parseInt(e.target.value, 10) || 0))}
              placeholder="0"
              className="w-full h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-base focus:outline-none focus:border-sky-400"
            />
          </div>

          {/* Live Calculation Preview */}
          <div
            className={`rounded-xl p-4 border space-y-2.5 ${
              errorMsg
                ? 'bg-red-500/10 border-red-400/50'
                : 'bg-[#17120A] border-amber-400/45'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-amber-200">Total à sortir</div>
                <div className="text-xs font-mono text-slate-300 mt-0.5 tabular-nums">
                  {safePalettes} pal. × {formatNumberFR(qteParPalette)} u.
                  {safePieces > 0 ? ` + ${formatNumberFR(safePieces)} pcs` : ''}
                </div>
              </div>
              <div className="text-right">
                <div
                  className={`cad-blueprint-title text-2xl font-bold font-mono tabular-nums ${
                    errorMsg ? 'text-red-300' : 'text-amber-300'
                  }`}
                >
                  -{formatNumberFR(removedUnits)}
                </div>
                <div className="text-[11px] text-amber-200/80">unités sorties</div>
              </div>
            </div>

            {errorMsg ? (
              <p className="text-xs text-red-300 font-medium pt-2 border-t border-red-400/25">
                {errorMsg}
              </p>
            ) : (
              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-amber-400/20 text-xs">
                <span className="text-slate-400">Reste dans l&apos;emplacement :</span>
                <span className="font-mono tabular-nums font-semibold text-white">
                  {nextNbreP} pal.
                  {nextAjout > 0 ? ` + ${formatNumberFR(nextAjout)} pcs` : ''} ({formatNumberFR(remainingUnits)} u.)
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-5 py-4 border-t border-amber-400/20 bg-[#071020] flex items-center gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-11 px-4 rounded-xl border border-slate-600/70 bg-[#0A1324] hover:bg-slate-800/70 text-slate-200 text-sm font-medium cursor-pointer disabled:opacity-50"
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={Boolean(errorMsg) || submitting}
            className="flex-1 h-11 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-[#040B16] text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <ArrowUpRight size={18} />
            <span>
              {submitting
                ? 'Sortie…'
                : `Confirmer la sortie (-${formatNumberFR(removedUnits)} u.)`}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
