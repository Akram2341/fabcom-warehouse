import { Download, FileSpreadsheet } from 'lucide-react';
import { useWarehouse } from '../context/WarehouseContext';
import type { AuditAction } from '../types/warehouse';
import { exportInventoryToExcel } from '../utils/excelService';
import { formatCodeLotDate, formatNumberFR, formatRelativeTime } from '../utils/warehouseLogic';

const ACTION_LABELS: Record<AuditAction, { label: string; className: string }> = {
  SORTIE: { label: 'SORTIE', className: 'bg-orange-500/20 text-orange-300 border-orange-400/50' },
  AJOUT: { label: 'AJOUT', className: 'bg-emerald-500/18 text-emerald-300 border-emerald-400/40' },
  MODIFICATION: { label: 'MODIFIÉ', className: 'bg-sky-500/18 text-sky-300 border-sky-400/40' },
  VIDE: { label: 'VIDÉ (0)', className: 'bg-amber-500/18 text-amber-300 border-amber-400/40' },
  IMPORT: { label: 'IMPORT', className: 'bg-emerald-500/18 text-emerald-300 border-emerald-400/40' },
  EXPORT: { label: 'EXPORT', className: 'bg-sky-500/18 text-sky-300 border-sky-400/40' },
  ENTREPOT: { label: 'ENTREPÔT', className: 'bg-sky-500/18 text-sky-300 border-sky-400/40' },
  COMMANDE: { label: 'COMMANDE', className: 'bg-amber-500/18 text-amber-300 border-amber-400/40' },
  UTILISATEUR: { label: 'COMPTE', className: 'bg-slate-600/30 text-slate-200 border-slate-500/40' },
};

export function HistoriqueScreen() {
  const { inventory, history, recordExportHistory } = useWarehouse();

  const handleExport = () => {
    const count = exportInventoryToExcel(inventory);
    recordExportHistory(count);
  };

  return (
    <div className="space-y-6">
      {/* 1-Click Export Excel (.xlsx) */}
      <section className="rounded-2xl p-5 bg-[#081F1B] border border-emerald-400/45 shadow-[0_0_26px_-10px_rgba(16,185,129,0.45)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
            <FileSpreadsheet size={24} />
          </div>
          <div>
            <h2 className="cad-blueprint-title text-lg font-semibold text-white">
              Exporter Tout le Stock en Excel (.xlsx)
            </h2>
            <p className="text-xs text-emerald-200/80 mt-0.5 font-mono tabular-nums">
              {inventory.length} rangée{inventory.length > 1 ? 's' : ''} prête{inventory.length > 1 ? 's' : ''} · Colonnes compatibles import/export
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExport}
          className="h-12 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04140E] font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition cursor-pointer"
        >
          <Download size={18} />
          <span>Exporter (.xlsx)</span>
        </button>
      </section>

      {/* Audit Log */}
      <section className="space-y-3" aria-label="Journal des mouvements">
        <div className="flex items-center justify-between gap-2">
          <h2 className="cad-blueprint-title text-lg font-semibold text-white">
            Journal des Mouvements (Audit)
          </h2>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {history.length} entrée{history.length > 1 ? 's' : ''}
          </span>
        </div>

        {history.length === 0 ? (
          <div className="cad-card rounded-2xl p-8 text-center text-sm text-slate-400">
            Aucun mouvement enregistré.
          </div>
        ) : (
          <div className="space-y-2.5">
            {history.map((entry) => {
              const badge = ACTION_LABELS[entry.action] || ACTION_LABELS.MODIFICATION;
              const deltaPositive = (entry.delta_unites ?? 0) > 0;
              const deltaNegative = (entry.delta_unites ?? 0) < 0;
              return (
                <article key={entry.id} className="cad-card rounded-2xl p-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="flex flex-col items-start gap-1 shrink-0 mt-0.5">
                      {entry.action === 'SORTIE' && entry.delta_unites !== undefined && entry.delta_unites !== 0 ? (
                        <>
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-bold font-mono tracking-wider whitespace-nowrap ${badge.className}`}>
                            SORTIE
                          </span>
                          <span className="text-[11px] font-bold font-mono tabular-nums text-orange-300">
                            {formatNumberFR(entry.delta_unites)} u.
                          </span>
                        </>
                      ) : (
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-bold font-mono tabular-nums whitespace-nowrap ${badge.className}`}
                        >
                          {entry.delta_unites !== undefined && entry.delta_unites !== 0
                            ? `${deltaPositive ? '+' : ''}${formatNumberFR(entry.delta_unites)} u.`
                            : badge.label}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {entry.nom_produit}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400 mt-0.5">
                        {entry.entrepot && <span>{entry.entrepot}</span>}
                        {entry.zone && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-sky-300">{entry.zone}</span>
                          </>
                        )}
                        {entry.code_rangee && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{entry.code_rangee}</span>
                          </>
                        )}
                        {entry.code_lot && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Lot {formatCodeLotDate(entry.code_lot)}
                            </span>
                          </>
                        )}
                      </div>
                      {entry.details && (
                        <p className="text-xs text-slate-300 mt-1">{entry.details}</p>
                      )}
                    </div>
                  </div>

                  <div className="text-right text-xs shrink-0">
                    <div className="text-slate-300 font-medium">{entry.user}</div>
                    <div
                      className={`mt-0.5 ${
                        deltaNegative ? 'text-red-300/80' : deltaPositive ? 'text-emerald-300/80' : 'text-slate-500'
                      }`}
                    >
                      {formatRelativeTime(entry.timestamp)}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
