import { memo, useDeferredValue, useMemo, useState } from 'react';
import { AlertCircle, ArrowUpRight, Pencil, Search } from 'lucide-react';
import { ProductIcon } from '../components/ProductIcon';
import { useWarehouse } from '../context/WarehouseContext';
import type { InventoryRow } from '../types/warehouse';
import {
  buildConsolidationGroups,
  formatCodeLotDate,
  formatNumberFR,
  formatZoneDisplayLabel,
  matchesSmartSearch,
  normalizeEmplacementKey,
  normalizeText,
  parseEmplacement,
} from '../utils/warehouseLogic';

export type EmplacementFilter = 'all' | 'surplus' | 'same_lot';

interface EmplacementsScreenProps {
  initialFilter?: EmplacementFilter;
  onEditRow: (row: InventoryRow) => void;
  onSortieRow: (row: InventoryRow) => void;
}

interface EmplacementGroup {
  key: string;
  code_rangee: string;
  entrepot: string;
  etage: string;
  zone: string;
  items: InventoryRow[];
  usedPallets: number;
  rowCapacity: number;
  freePallets: number;
  totalUnits: number;
  pct: number;
  rawPct: number;
  isEmpty: boolean;
  isFull: boolean;
  isOver: boolean;
  isFullOrOver: boolean;
}

function getEmplacementScopeKey(row: InventoryRow): string {
  return `${normalizeText(row.entrepot)}|${normalizeText(row.tab_name || row.etage)}|${normalizeEmplacementKey(row.code_rangee)}`;
}

export function EmplacementsScreen({
  initialFilter = 'all',
  onEditRow,
  onSortieRow,
}: EmplacementsScreenProps) {
  const { inventory, sheetsStatus } = useWarehouse();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [filter, setFilter] = useState<EmplacementFilter>(initialFilter);

  // Group ALL inventory items by unique emplacement so capacity is counted once per row (Math.max of capacite_max)
  const allEmplacementGroups = useMemo<EmplacementGroup[]>(() => {
    const map = new Map<string, InventoryRow[]>();
    for (const row of inventory) {
      const key = getEmplacementScopeKey(row);
      const bucket = map.get(key);
      if (bucket) bucket.push(row);
      else map.set(key, [row]);
    }

    const groups: EmplacementGroup[] = [];
    for (const [key, items] of map.entries()) {
      const first = items[0];
      const rowCapacity = Math.max(0, ...items.map((i) => Number(i.capacite_max) || 0));
      const usedPallets = items.reduce((s, i) => s + (Number(i.nbre_de_p) || 0), 0);
      const totalUnits = items.reduce((s, i) => s + (Number(i.qte_total) || 0), 0);
      const freePallets = Math.max(0, rowCapacity - usedPallets);
      const rawPct = rowCapacity > 0 ? Math.round((usedPallets / rowCapacity) * 100) : 0;
      const pct = Math.min(100, rawPct);
      const parsedZone = parseEmplacement(first.code_rangee, first.zone).mainZone;

      groups.push({
        key,
        code_rangee: first.code_rangee,
        entrepot: first.entrepot,
        etage: first.etage,
        zone: formatZoneDisplayLabel(first.zone || parsedZone),
        items,
        usedPallets,
        rowCapacity,
        freePallets,
        totalUnits,
        pct,
        rawPct,
        isEmpty: totalUnits === 0 && usedPallets === 0,
        isFull: rowCapacity > 0 && usedPallets === rowCapacity,
        isOver: rowCapacity > 0 && usedPallets > rowCapacity,
        isFullOrOver: rowCapacity > 0 && usedPallets >= rowCapacity,
      });
    }

    return groups.sort((a, b) => {
      if (a.entrepot !== b.entrepot) return a.entrepot.localeCompare(b.entrepot);
      if (a.etage !== b.etage) return a.etage.localeCompare(b.etage);
      return a.code_rangee.localeCompare(b.code_rangee);
    });
  }, [inventory]);

  const emplacementByKey = useMemo(() => {
    const map = new Map<string, EmplacementGroup>();
    for (const g of allEmplacementGroups) map.set(g.key, g);
    return map;
  }, [allEmplacementGroups]);

  // Global Places Disponibles banner totals across all unique emplacements
  const totalCapacity = useMemo(
    () => allEmplacementGroups.reduce((s, g) => s + g.rowCapacity, 0),
    [allEmplacementGroups]
  );
  const totalUsedPallets = useMemo(
    () => allEmplacementGroups.reduce((s, g) => s + g.usedPallets, 0),
    [allEmplacementGroups]
  );
  const freePallets = Math.max(0, totalCapacity - totalUsedPallets);
  const globalPct =
    totalCapacity > 0 ? Math.min(100, Math.round((totalUsedPallets / totalCapacity) * 100)) : 0;

  const consolidationGroups = useMemo(() => {
    const groups = buildConsolidationGroups(inventory);
    if (!deferredSearch.trim()) return groups;
    return groups.filter((g) => g.locations.some((loc) => matchesSmartSearch(loc, deferredSearch)));
  }, [inventory, deferredSearch]);

  const sameLotKeys = useMemo(() => {
    const set = new Set<string>();
    for (const g of consolidationGroups) {
      for (const l of g.locations) set.add(getEmplacementScopeKey(l));
    }
    return set;
  }, [consolidationGroups]);

  const filteredGroups = useMemo(() => {
    return allEmplacementGroups.filter((g) => {
      if (deferredSearch.trim() && !g.items.some((r) => matchesSmartSearch(r, deferredSearch))) {
        return false;
      }
      if (filter === 'surplus') return g.isFullOrOver;
      if (filter === 'same_lot') return sameLotKeys.has(g.key);
      return true;
    });
  }, [allEmplacementGroups, deferredSearch, filter, sameLotKeys]);

  return (
    <div className="space-y-5">
      {/* Search + 3 Filter Chips */}
      <section className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            size={17}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sky-400/80 pointer-events-none"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher produit, lot, zone, entrepôt…"
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-[#0A1324] border border-sky-400/30 text-white placeholder:text-slate-500 text-sm focus:outline-none focus:border-sky-400"
          />
        </div>

        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[#0A1324] border border-sky-400/25 shrink-0">
          {(
            [
              { id: 'all', label: 'Toutes' },
              { id: 'surplus', label: 'Surplus' },
              { id: 'same_lot', label: 'Même lot' },
            ] as const
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className={`h-9 px-3.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-sky-400/22 text-sky-200 border border-sky-400/50'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Diagnostic banner if the connected Google Sheets deployment omits capacite_max (Column AB) */}
      {sheetsStatus === 'connected' && inventory.length > 0 && totalCapacity === 0 && (
        <section
          role="alert"
          className="rounded-2xl p-4 bg-[#18130B] border border-amber-400/55 flex items-start gap-3 text-xs text-amber-100/90"
        >
          <AlertCircle size={18} className="text-amber-300 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <div className="font-semibold text-amber-200">
              Colonne capacité (capacite_max) absente de la réponse Google Sheets
            </div>
            <p className="mt-0.5 text-amber-100/80">
              L&apos;API renvoie actuellement {inventory.length} lignes sans{' '}
              <span className="font-mono text-amber-200">capacite_max</span>,{' '}
              <span className="font-mono text-amber-200">max_capacity</span> ni{' '}
              <span className="font-mono text-amber-200">capacity</span>. Dans Google Apps Script,
              ajoutez <span className="font-mono text-amber-200">capacite_max</span> (Colonne AB)
              au JSON puis créez une <strong>Nouvelle version</strong> de déploiement.
            </p>
          </div>
        </section>
      )}

      {/* Capacity Summary Banner */}
      <section className="cad-card-cyan rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-medium text-sky-300">Places Disponibles (Global)</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="cad-blueprint-title text-3xl font-bold text-white font-mono tabular-nums">
              {freePallets}
            </span>
            <span className="text-sm text-slate-300">palettes libres</span>
          </div>
          <p className="text-xs text-slate-400 font-mono tabular-nums mt-1">
            {totalUsedPallets} / {totalCapacity} palettes utilisées
          </p>
        </div>
        <div className="flex items-center gap-3">
          <svg width="68" height="68" viewBox="0 0 72 72" aria-hidden="true">
            <circle cx="36" cy="36" r="30" fill="none" stroke="#1E293B" strokeWidth="7" />
            <circle
              cx="36"
              cy="36"
              r="30"
              fill="none"
              stroke={globalPct > 90 ? '#F59E0B' : '#38BDF8'}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${Math.round((globalPct / 100) * 188.5)} 188.5`}
              transform="rotate(-90 36 36)"
            />
            <text
              x="36"
              y="40"
              textAnchor="middle"
              fill="#F8FAFC"
              fontSize="14"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              {globalPct}%
            </text>
          </svg>
        </div>
      </section>

      {/* Smart Consolidation Cards (Places Disponibles — Same product + same lot, read-only guidance) */}
      {(filter === 'all' || filter === 'same_lot') && consolidationGroups.length > 0 && (
        <section className="space-y-3" aria-label="Consolidation même lot">
          <div>
            <h2 className="cad-blueprint-title text-base sm:text-lg font-semibold text-white">
              Places Disponibles · Regroupement Même Lot
            </h2>
            <p className="text-xs text-slate-400">
              Couples identiques (Produit + Lot) répartis sur plusieurs emplacements · Lecture seule
            </p>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {consolidationGroups.map((group) => (
              <article key={group.key} className="cad-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductIcon name={group.nom_produit} size={46} />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {group.nom_produit}
                      </div>
                      <div className="text-xs text-slate-400 font-mono tabular-nums">
                        Lot {formatCodeLotDate(group.code_lot)} · {formatNumberFR(group.totalUnits)} u. au total
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-sky-300 shrink-0">
                    {group.locations.length} lieux
                  </span>
                </div>

                <div className="divide-y divide-sky-400/12 border-t border-sky-400/15 pt-1">
                  {group.locations.map((loc) => {
                    const empGroup = emplacementByKey.get(getEmplacementScopeKey(loc));
                    const used = empGroup ? empGroup.usedPallets : loc.nbre_de_p;
                    const cap = empGroup ? empGroup.rowCapacity : loc.capacite_max;
                    const free = cap > 0 ? Math.max(0, cap - used) : 0;

                    return (
                      <div
                        key={loc.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 truncate text-slate-200">
                          <span className="font-semibold text-white">{loc.entrepot}</span>
                          {loc.etage && (
                            <>
                              <span className="text-slate-500"> · </span>
                              <span>{loc.etage}</span>
                            </>
                          )}
                          <span className="text-slate-500"> · </span>
                          <span className="font-mono text-sky-300">
                            {formatZoneDisplayLabel(loc.zone)} / {loc.code_rangee}
                          </span>
                        </div>
                        <div className="font-mono tabular-nums shrink-0 flex items-center gap-2">
                          <span className="text-slate-300">
                            {used} / {cap} pal.
                          </span>
                          {cap > 0 && used >= cap ? (
                            <span className="px-1.5 py-0.5 rounded bg-red-500 text-white text-[10px] font-bold tracking-wide">
                              PLEIN
                            </span>
                          ) : cap > 0 ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[10px] font-bold tracking-wide">
                              DISPO +{free}
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Full-width Grouped Emplacement Cards */}
      <section className="space-y-3" aria-label="Liste des emplacements">
        <h2 className="cad-blueprint-title text-base sm:text-lg font-semibold text-white">
          Tous les emplacements ({filteredGroups.length})
        </h2>

        {filteredGroups.length === 0 ? (
          <div className="cad-card rounded-2xl p-8 text-center text-sm text-slate-400">
            Aucun emplacement ne correspond à ce filtre.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredGroups.map((group) => (
              <EmplacementCard
                key={group.key}
                group={group}
                onEditRow={onEditRow}
                onSortieRow={onSortieRow}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

const EmplacementCard = memo(function EmplacementCard({
  group,
  onEditRow,
  onSortieRow,
}: {
  group: EmplacementGroup;
  onEditRow: (row: InventoryRow) => void;
  onSortieRow: (row: InventoryRow) => void;
}) {
  const primary = group.items[0];

  return (
    <article
      className={`rounded-2xl p-4 sm:p-5 space-y-3 ${
        group.isFullOrOver
          ? 'cad-card-danger'
          : group.isEmpty
            ? 'bg-[#111521] border border-amber-400/50'
            : 'cad-card'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <ProductIcon name={primary.nom_produit} size={46} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm sm:text-base font-semibold text-white">
                {group.code_rangee}
              </span>
              <span className="text-xs font-mono text-sky-300">
                {group.entrepot}
                {group.etage ? ` · ${group.etage}` : ''}
                {group.zone ? ` · ${group.zone}` : ''}
              </span>
              {group.items.length > 1 && (
                <span className="px-2 py-0.5 rounded bg-sky-400/15 border border-sky-400/35 text-sky-200 text-[11px] font-mono font-semibold">
                  {group.items.length} lignes
                </span>
              )}
              {group.isEmpty && (
                <span className="px-2 py-0.5 rounded bg-amber-400 text-[#0A1324] text-[11px] font-bold tracking-wide">
                  EMPLACEMENT VIDE
                </span>
              )}
              {group.isFullOrOver && (
                <span className="px-2 py-0.5 rounded bg-red-500 text-white text-[11px] font-bold tracking-wide">
                  {group.isOver ? 'SURCHARGE' : 'PLEIN'}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-400 mt-0.5">
              {group.items.length === 1 ? (
                <>
                  {primary.nom_produit} · Lot {formatCodeLotDate(primary.code_lot)}
                </>
              ) : (
                <>
                  {group.items.length} lots / articles regroupés dans cet emplacement
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="text-right font-mono tabular-nums">
            <div
              className={`text-sm font-bold ${
                group.isFullOrOver ? 'text-red-300' : 'text-white'
              }`}
            >
              {group.usedPallets} / {group.rowCapacity} pal.
            </div>
            <div className="text-xs text-slate-400">
              {formatNumberFR(group.totalUnits)} u.
              {group.freePallets > 0 && (
                <span className="text-emerald-300 ml-1.5">
                  (+{group.freePallets} libres)
                </span>
              )}
            </div>
          </div>
          {group.items.length === 1 && (
            <div className="flex items-center gap-1.5">
              {primary.qte_total > 0 && (
                <button
                  type="button"
                  onClick={() => onSortieRow(primary)}
                  className="h-9 px-3 rounded-xl bg-amber-400/18 border border-amber-400/60 hover:bg-amber-400/28 text-amber-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ArrowUpRight size={13} />
                  <span>Sortie</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onEditRow(primary)}
                className="h-9 px-3 rounded-xl bg-sky-400/12 border border-sky-400/35 hover:bg-sky-400/22 text-sky-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pencil size={13} />
                <span className="hidden sm:inline">Modifier</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex-1 h-2 rounded-full bg-slate-800/90 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              group.isFullOrOver
                ? 'bg-red-500'
                : group.isEmpty
                  ? 'bg-amber-400/60'
                  : group.pct >= 85
                    ? 'bg-amber-400'
                    : 'bg-gradient-to-r from-sky-400 to-emerald-400'
            }`}
            style={{ width: `${group.isEmpty ? 0 : group.pct}%` }}
          />
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-300 w-11 text-right">
          {group.rawPct}%
        </span>
      </div>

      {group.items.length > 1 && (
        <div className="divide-y divide-sky-400/12 border-t border-sky-400/15 pt-1">
          {group.items.map((item) => (
            <div
              key={item.id}
              className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <span className="font-medium text-slate-100">{item.nom_produit}</span>
                <span className="text-slate-500 mx-1.5">·</span>
                <span className="font-mono text-amber-200/90">
                  Lot {formatCodeLotDate(item.code_lot)}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                <span className="text-sky-300 font-semibold">{item.nbre_de_p} pal.</span>
                <span className="text-slate-400">{formatNumberFR(item.qte_total)} u.</span>
                {item.qte_total > 0 && (
                  <button
                    type="button"
                    onClick={() => onSortieRow(item)}
                    aria-label={`Sortie ${item.nom_produit}`}
                    className="h-7 px-2.5 rounded-lg bg-amber-400/18 border border-amber-400/60 hover:bg-amber-400/28 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <ArrowUpRight size={11} />
                    <span>Sortie</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onEditRow(item)}
                  aria-label={`Modifier ${item.nom_produit}`}
                  className="h-7 px-2.5 rounded-lg bg-sky-400/12 border border-sky-400/35 hover:bg-sky-400/22 text-sky-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Pencil size={11} />
                  <span>Modifier</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </article>
  );
});
