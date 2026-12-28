import { memo, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Layers, Pencil, Search, Warehouse as WarehouseIcon, X } from 'lucide-react';
import { detectProductMeta, ProductIcon } from '../components/ProductIcon';
import { useWarehouse } from '../context/WarehouseContext';
import type { InventoryRow } from '../types/warehouse';
import {
  buildEmplacementCapacityMap,
  formatCodeLotDate,
  formatNumberFR,
  formatZoneDisplayLabel,
  matchesSmartSearch,
  normalizeEmplacementKey,
  normalizeText,
  parseCodeLotTimestamp,
  parseEmplacement,
} from '../utils/warehouseLogic';

interface RechercheScreenProps {
  initialQuery?: string;
  onEditRow: (row: InventoryRow) => void;
  onSortieRow: (row: InventoryRow) => void;
}

const SYNONYM_HINTS = ['BAC L3 GR', 'COUV L4 NE A/Q', 'BL', 'OEIL', 'BOUCHONS', 'POIGNÉES'];

export function RechercheScreen({ initialQuery = '', onEditRow, onSortieRow }: RechercheScreenProps) {
  const { inventory, warehouses } = useWarehouse();
  const [query, setQuery] = useState(initialQuery);
  const deferredQuery = useDeferredValue(query);
  const [warehouseFilter, setWarehouseFilter] = useState<string>('ALL');
  const [floorFilter, setFloorFilter] = useState<string>('ALL');

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const selectedWarehouse = useMemo(() => {
    if (warehouseFilter === 'ALL') return null;
    return (
      warehouses.find((w) => normalizeText(w.name) === normalizeText(warehouseFilter)) || null
    );
  }, [warehouses, warehouseFilter]);

  // Dynamically derive floors for the selected warehouse (hidden if single-floor / empty floor_name)
  const availableFloors = useMemo(() => {
    if (!selectedWarehouse) return [];
    const list: Array<{ key: string; label: string; tabName?: string }> = [];
    const seen = new Set<string>();

    if (selectedWarehouse.floorList && selectedWarehouse.floorList.length > 0) {
      for (const fl of selectedWarehouse.floorList) {
        const label = fl.floor_name.trim();
        if (!label) continue; // Ignore single-floor empty floor_name (e.g. ZAKOURA)
        const normKey = normalizeText(fl.tab_name || label);
        if (seen.has(normKey)) continue;
        seen.add(normKey);
        list.push({ key: fl.tab_name || label, label, tabName: fl.tab_name });
      }
    } else {
      for (const r of inventory) {
        if (normalizeText(r.entrepot) !== normalizeText(selectedWarehouse.name)) continue;
        const label = r.etage.trim();
        if (!label) continue;
        const normKey = normalizeText(label);
        if (seen.has(normKey)) continue;
        seen.add(normKey);
        list.push({ key: label, label, tabName: r.tab_name });
      }
    }
    return list;
  }, [selectedWarehouse, inventory]);

  const showFloorFilter = Boolean(selectedWarehouse && availableFloors.length > 1);

  useEffect(() => {
    if (!showFloorFilter) {
      if (floorFilter !== 'ALL') setFloorFilter('ALL');
      return;
    }
    if (floorFilter !== 'ALL' && !availableFloors.some((f) => f.key === floorFilter)) {
      setFloorFilter('ALL');
    }
  }, [showFloorFilter, availableFloors, floorFilter]);

  const activeFloorOption = useMemo(
    () => (floorFilter === 'ALL' ? null : availableFloors.find((f) => f.key === floorFilter) || null),
    [floorFilter, availableFloors]
  );

  // Build row pallet capacity map scoped per warehouse + floor so identical codes never collide across buildings
  const emplacementCapByScope = useMemo(() => {
    const grouped = new Map<string, InventoryRow[]>();
    for (const r of inventory) {
      const scopeKey = `${normalizeText(r.entrepot)}|${normalizeText(r.tab_name || r.etage)}`;
      const bucket = grouped.get(scopeKey);
      if (bucket) bucket.push(r);
      else grouped.set(scopeKey, [r]);
    }
    const maps = new Map<string, ReturnType<typeof buildEmplacementCapacityMap>>();
    for (const [k, rows] of grouped.entries()) {
      maps.set(k, buildEmplacementCapacityMap(rows));
    }
    return maps;
  }, [inventory]);

  const results = useMemo(() => {
    const filtered = inventory.filter((row) => {
      if (
        warehouseFilter !== 'ALL' &&
        normalizeText(row.entrepot) !== normalizeText(warehouseFilter)
      ) {
        return false;
      }
      if (showFloorFilter && activeFloorOption) {
        const tabMatch =
          Boolean(row.tab_name && activeFloorOption.tabName) &&
          normalizeText(row.tab_name || '') === normalizeText(activeFloorOption.tabName || '');
        const floorMatch =
          normalizeText(row.etage) === normalizeText(activeFloorOption.label);
        if (!tabMatch && !floorMatch) return false;
      }
      return matchesSmartSearch(row, deferredQuery);
    });

    // Strict FIFO sorting by DDMMYY code_lot across the selected scope; 0-quantity rows pushed to bottom
    return [...filtered].sort((a, b) => {
      const aEmpty = a.qte_total <= 0;
      const bEmpty = b.qte_total <= 0;
      if (aEmpty !== bEmpty) return aEmpty ? 1 : -1;
      const ta = parseCodeLotTimestamp(a.code_lot);
      const tb = parseCodeLotTimestamp(b.code_lot);
      if (ta !== tb) return ta - tb;
      return a.nom_produit.localeCompare(b.nom_produit);
    });
  }, [inventory, deferredQuery, warehouseFilter, showFloorFilter, activeFloorOption]);

  const fifoTopId = useMemo(() => {
    const firstNonEmpty = results.find(
      (r) => r.qte_total > 0 && Number.isFinite(parseCodeLotTimestamp(r.code_lot))
    );
    return firstNonEmpty?.id || null;
  }, [results]);

  return (
    <div className="space-y-5">
      {/* Search Bar, Warehouse Dropdown & Dynamic Floor Filter */}
      <section className="cad-card rounded-2xl p-4 space-y-3">
        <div
          className={`grid grid-cols-1 gap-3 ${
            showFloorFilter
              ? 'md:grid-cols-[1fr_210px_190px]'
              : 'md:grid-cols-[1fr_240px]'
          }`}
        >
          <div className="relative">
            <Search
              size={18}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sky-400 pointer-events-none"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ex : GR BAC L3, COUV NE OEIL, 041126…"
              className="w-full h-12 pl-11 pr-10 rounded-xl bg-[#040B16] border border-sky-400/35 text-white placeholder:text-slate-500 text-sm focus:outline-none focus:border-sky-400"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Effacer la recherche"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            )}
          </div>

          <div className="relative">
            <WarehouseIcon
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sky-400 pointer-events-none"
            />
            <select
              value={warehouseFilter}
              onChange={(e) => {
                setWarehouseFilter(e.target.value);
                setFloorFilter('ALL');
              }}
              aria-label="Filtrer par entrepôt"
              className="w-full h-12 pl-10 pr-4 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400 cursor-pointer"
            >
              <option value="ALL">Tous les entrepôts</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.name}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          {showFloorFilter && (
            <div className="relative">
              <Layers
                size={16}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-amber-400 pointer-events-none"
              />
              <select
                value={floorFilter}
                onChange={(e) => setFloorFilter(e.target.value)}
                aria-label="Filtrer par étage"
                className="w-full h-12 pl-10 pr-4 rounded-xl bg-[#040B16] border border-sky-400/35 text-white text-sm focus:outline-none focus:border-sky-400 cursor-pointer"
              >
                <option value="ALL">Tous les étages</option>
                {availableFloors.map((fl) => (
                  <option key={fl.key} value={fl.key}>
                    {fl.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Quick smart synonym filter buttons */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-400">Raccourcis :</span>
          {SYNONYM_HINTS.map((hint) => (
            <button
              key={hint}
              type="button"
              onClick={() => setQuery(hint)}
              className="px-2.5 py-1 rounded-lg bg-[#040B16] border border-sky-400/25 hover:border-sky-400/60 text-sky-200 transition cursor-pointer"
            >
              {hint}
            </button>
          ))}
        </div>
      </section>

      {/* Results Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>
          <strong className="text-white font-mono tabular-nums">{results.length}</strong> résultat
          {results.length > 1 ? 's' : ''} · Tri FIFO strict (JJMMAA le plus ancien en #1)
        </span>
        <span className="hidden sm:inline">
          Synonymes actifs : GR · NE · BL · FB · NT · OEIL
        </span>
      </div>

      {/* Results Cards */}
      {results.length === 0 ? (
        <div className="cad-card rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-200">Aucun article trouvé</p>
          <p className="text-xs text-slate-400">
            Essayez d&apos;autres mots-clés ou sélectionnez « Tous les entrepôts ».
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {results.map((row) => {
            const isFifo1 = row.id === fifoTopId;
            const isEmpty = row.qte_total === 0;
            const scopeKey = `${normalizeText(row.entrepot)}|${normalizeText(row.tab_name || row.etage)}`;
            const rowCap = emplacementCapByScope
              .get(scopeKey)
              ?.get(normalizeEmplacementKey(row.code_rangee));
            const rowNbreP = rowCap ? rowCap.row_nbre_p : row.nbre_de_p;
            const rowCapacity = rowCap ? rowCap.row_capacity : row.capacite_max;
            return (
              <SearchResultCard
                key={row.id}
                row={row}
                isFifo1={isFifo1}
                rowNbreP={rowNbreP}
                rowCapacity={rowCapacity}
                onEditRow={onEditRow}
                onSortieRow={onSortieRow}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

interface SearchResultCardProps {
  row: InventoryRow;
  isFifo1: boolean;
  rowNbreP: number;
  rowCapacity: number;
  onEditRow: (row: InventoryRow) => void;
  onSortieRow: (row: InventoryRow) => void;
}

const SearchResultCard = memo(function SearchResultCard({
  row,
  isFifo1,
  rowNbreP,
  rowCapacity,
  onEditRow,
  onSortieRow,
}: SearchResultCardProps) {
  const isEmpty = row.qte_total === 0;
  const isOver = rowCapacity > 0 && rowNbreP > rowCapacity;
  const isFullOrOver = rowCapacity > 0 && rowNbreP >= rowCapacity;
  const meta = detectProductMeta(row.nom_produit);
  const parsedEmp = parseEmplacement(row.code_rangee, row.zone);
  const displayZone = formatZoneDisplayLabel(row.zone || parsedEmp.mainZone);

  return (
    <article
      className={`rounded-2xl p-4 sm:p-5 transition ${
        isFifo1
          ? 'cad-card-active'
          : isFullOrOver
            ? 'cad-card-danger'
            : isEmpty
              ? 'bg-[#101420] border border-slate-700/70 opacity-85'
              : 'cad-card'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-16 h-16 rounded-xl bg-[#040B16] border border-sky-400/20 flex items-center justify-center shrink-0">
            <ProductIcon name={row.nom_produit} size={56} />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-semibold text-white">
                {row.nom_produit}
              </h3>
              {isFifo1 && (
                <span className="px-2 py-0.5 rounded bg-amber-400 text-[#040B16] text-[11px] font-bold tracking-wider">
                  FIFO #1
                </span>
              )}
              {isEmpty && (
                <span className="px-2 py-0.5 rounded bg-slate-700 text-amber-200 text-[11px] font-semibold">
                  VIDE (0)
                </span>
              )}
              {isFullOrOver && (
                <span className="px-2 py-0.5 rounded bg-red-500 text-white text-[11px] font-bold tracking-wide">
                  {isOver ? 'SURCHARGE' : 'PLEIN'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span className="font-semibold text-sky-300">{row.entrepot}</span>
              {row.etage && (
                <span className="px-2 py-0.5 rounded bg-sky-400/15 border border-sky-400/40 text-sky-200 font-semibold text-[11px]">
                  {row.etage}
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono text-sky-200">
                {displayZone}
              </span>
              {(row.sub_rack || parsedEmp.subRack) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/15 border border-amber-400/45 font-mono text-[11px] font-bold text-amber-200">
                    {row.sub_rack || parsedEmp.subRack}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-400">{row.code_rangee}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-mono tabular-nums text-amber-200/90">
                Lot {formatCodeLotDate(row.code_lot)} ({row.code_lot || '—'})
              </span>
              <span aria-hidden="true">·</span>
              <span>{meta.variantLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {row.nbre_de_p} pal. × {row.qte_par_palette} + {row.ajout_pieces}
              </span>
              {rowCapacity > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      isFullOrOver ? 'text-red-300' : 'text-sky-200'
                    }`}
                  >
                    {rowNbreP} / {rowCapacity} pal.
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-sky-400/10">
          <div className="text-left sm:text-right">
            <div className="cad-blueprint-title text-2xl font-bold text-white font-mono tabular-nums">
              {formatNumberFR(row.qte_total)}
            </div>
            <div className="text-xs text-slate-400">unités totales</div>
          </div>
          <div className="flex items-center gap-2">
            {!isEmpty && (
              <button
                type="button"
                onClick={() => onSortieRow(row)}
                className="h-10 px-4 rounded-xl bg-amber-400/18 border border-amber-400/60 hover:bg-amber-400/28 text-amber-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ArrowUpRight size={15} />
                <span>Sortie</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onEditRow(row)}
              className="h-10 px-4 rounded-xl bg-sky-400/15 border border-sky-400/45 hover:bg-sky-400/25 text-sky-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Pencil size={14} />
              <span>Modifier</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
});
