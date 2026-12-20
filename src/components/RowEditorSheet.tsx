import React, { useEffect, useState } from 'react';
import { Minus, Plus, Save, Trash2, X } from 'lucide-react';
import type { InventoryRow } from '../types/warehouse';
import { computeTotal, formatNumberFR } from '../utils/warehouseLogic';
import { ProductIcon } from './ProductIcon';

interface RowEditorSheetProps {
  row: InventoryRow | null;
  onClose: () => void;
  onSave: (
    id: string,
    payload: {
      nom_produit: string;
      code_lot: string;
      qte_par_palette: number;
      nbre_de_p: number;
      ajout_pieces: number;
      capacite_max: number;
    }
  ) => void | Promise<void>;
  onEmpty: (id: string) => void | Promise<void>;
}

export function RowEditorSheet({ row, onClose, onSave, onEmpty }: RowEditorSheetProps) {
  const [nomProduit, setNomProduit] = useState('');
  const [codeLot, setCodeLot] = useState('');
  const [qteParPalette, setQteParPalette] = useState(0);
  const [nbreDeP, setNbreDeP] = useState(0);
  const [ajoutPieces, setAjoutPieces] = useState(0);
  const [capaciteMax, setCapaciteMax] = useState(1);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!row) return;
    setNomProduit(row.nom_produit);
    setCodeLot(row.code_lot);
    setQteParPalette(row.qte_par_palette);
    setNbreDeP(row.nbre_de_p);
    setAjoutPieces(row.ajout_pieces);
    setCapaciteMax(row.capacite_max);
    setSaving(false);
  }, [row]);

  if (!row) return null;

  const liveTotal = computeTotal(qteParPalette, nbreDeP, ajoutPieces);
  const isSurplus = capaciteMax > 0 && nbreDeP > capaciteMax;
  const isSheetLinked = Boolean(row.tab_name && row.row_num !== undefined);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomProduit.trim() || saving) return;
    setSaving(true);
    try {
      await onSave(row.id, {
        nom_produit: nomProduit,
        code_lot: codeLot,
        qte_par_palette: qteParPalette,
        nbre_de_p: nbreDeP,
        ajout_pieces: ajoutPieces,
        capacite_max: capaciteMax,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={`Modifier ${row.code_rangee}`}
    >
      <div
        className="absolute inset-0 bg-[#02060E]/75 backdrop-blur-xs"
        onClick={() => !saving && onClose()}
      />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#0A1324] border border-sky-400/45 shadow-2xl animate-sheet-up overflow-hidden"
      >
        {/* Drag handle on mobile */}
        <div className="sm:hidden pt-3 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-600" />
        </div>

        {/* Header */}
        <div className="px-5 py-4 border-b border-sky-400/20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ProductIcon name={nomProduit || row.nom_produit} size={44} />
            <div className="min-w-0">
              <h2 className="cad-blueprint-title text-base sm:text-lg font-semibold text-white truncate">
                Modifier · {row.code_rangee}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {row.entrepot} · {row.etage} · {row.zone}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Fermer"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-sky-400/10 cursor-pointer disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {row.note && (
            <div className="rounded-xl bg-amber-400/12 border border-amber-400/40 px-3.5 py-2 text-xs text-amber-200">
              Note : {row.note}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Nom du produit / Type
            </label>
            <input
              type="text"
              value={nomProduit}
              onChange={(e) => setNomProduit(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Code Lot (JJMMAA)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                value={codeLot}
                onChange={(e) => setCodeLot(e.target.value)}
                placeholder="Ex : 181226"
                className="w-full h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-sm focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Capacité max rangée
              </label>
              <input
                type="number"
                min={0}
                value={capaciteMax}
                onChange={(e) => setCapaciteMax(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-sm focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Qté par palette (qte_p)
              </label>
              <input
                type="number"
                min={0}
                value={qteParPalette}
                onChange={(e) => setQteParPalette(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-sm focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Ajout pièces (ajout)
              </label>
              <input
                type="number"
                min={0}
                value={ajoutPieces}
                onChange={(e) => setAjoutPieces(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-11 px-3.5 rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-sm focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          {/* Stepper for Nombre palettes */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Nombre palettes (nbre_p)
            </label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setNbreDeP((p) => Math.max(0, p - 1))}
                aria-label="Retirer une palette"
                className="w-12 h-11 rounded-xl bg-[#040B16] border border-sky-400/35 text-sky-300 hover:bg-sky-400/12 flex items-center justify-center cursor-pointer"
              >
                <Minus size={18} />
              </button>
              <input
                type="number"
                min={0}
                value={nbreDeP}
                onChange={(e) => setNbreDeP(Math.max(0, Number(e.target.value) || 0))}
                className="flex-1 h-11 px-3 text-center rounded-xl bg-[#040B16] border border-sky-400/35 text-white font-mono tabular-nums text-base font-semibold focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => setNbreDeP((p) => p + 1)}
                aria-label="Ajouter une palette"
                className="w-12 h-11 rounded-xl bg-[#040B16] border border-sky-400/35 text-sky-300 hover:bg-sky-400/12 flex items-center justify-center cursor-pointer"
              >
                <Plus size={18} />
              </button>
            </div>
            {isSurplus && (
              <p className="text-xs text-red-300 mt-1.5">
                Attention : surplus ({nbreDeP}/{capaciteMax} palettes).
              </p>
            )}
          </div>

          {/* Live Total Preview */}
          <div className="rounded-xl bg-[#040B16] border border-sky-400/30 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-400">Qté totale calculée</div>
              <div className="text-xs font-mono text-slate-500 mt-0.5 tabular-nums">
                ({qteParPalette} × {nbreDeP}) + {ajoutPieces}
              </div>
              {isSheetLinked && (
                <div className="text-[11px] text-emerald-300/90 mt-1 font-mono">
                  POST → {row.tab_name} · ligne {row.row_num}
                </div>
              )}
            </div>
            <div className="text-right">
              <div className="cad-blueprint-title text-2xl font-bold text-white font-mono tabular-nums">
                {formatNumberFR(liveTotal)}
              </div>
              <div className="text-xs text-sky-300">unités</div>
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-5 py-4 border-t border-sky-400/20 bg-[#071020] flex items-center gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onEmpty(row.id);
                onClose();
              } finally {
                setSaving(false);
              }
            }}
            className="h-11 px-4 rounded-xl border border-amber-400/50 bg-amber-400/10 hover:bg-amber-400/20 text-amber-200 text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Trash2 size={16} />
            <span>Vider (0)</span>
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 h-11 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Save size={16} />
            <span>{saving ? 'Envoi…' : 'Enregistrer'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
