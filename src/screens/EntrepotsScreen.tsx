import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Layers,
  Pencil,
  RefreshCw,
  StickyNote,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { AssemblageMap } from '../components/AssemblageMap';
import { DynamicFloorMap } from '../components/DynamicFloorMap';
import { detectProductMeta, ProductIcon } from '../components/ProductIcon';
import { useWarehouse } from '../context/WarehouseContext';
import type { InventoryRow, WarehouseFloor } from '../types/warehouse';
import {
  buildEmplacementCapacityMap,
  formatCodeLotDate,
  formatNumberFR,
  formatZoneDisplayLabel,
  normalizeEmplacementKey,
  normalizeText,
  parseEmplacement,
  rowMatchesZone,
} from '../utils/warehouseLogic';

interface EntrepotsScreenProps {
  onEditRow: (row: InventoryRow) => void;
}

export function EntrepotsScreen({ onEditRow }: EntrepotsScreenProps) {
  const { warehouses, inventory, sheetsStatus, sheetsError, syncFromSheets } = useWarehouse();
  const [selectedWhId, setSelectedWhId] = useState<string>(warehouses[0]?.id || '');
  const [selectedFloorKey, setSelectedFloorKey] = useState<string>('');
  const [selectedZone, setSelectedZone] = useState<string | null>(null);

  const activeWarehouse = useMemo(
    () => warehouses.find((w) => w.id === selectedWhId) || warehouses[0],
    [warehouses, selectedWhId]
  );

  useEffect(() => {
    if (activeWarehouse && activeWarehouse.id !== selectedWhId) {
      setSelectedWhId(activeWarehouse.id);
      setSelectedFloorKey('');
      setSelectedZone(null);
    }
  }, [activeWarehouse, selectedWhId]);

  const floorOptions = useMemo<WarehouseFloor[]>(() => {
    if (!activeWarehouse) return [];
    if (activeWarehouse.floorList && activeWarehouse.floorList.length > 0) {
      return activeWarehouse.floorList;
    }
    const count = activeWarehouse.floors || 1;
    return Array.from({ length: count }, (_, i) => {
      const floorName = count === 1 ? '' : `Étage ${i + 1}`;
      const subset = inventory.filter(
        (r) =>
          normalizeText(r.entrepot) === normalizeText(activeWarehouse.name) &&
          normalizeText(r.etage) === normalizeText(floorName)
      );
      let couv = 0;
      let bac = 0;
      for (const r of subset) {
        const norm = normalizeText(r.nom_produit);
        if (norm.includes('COUV')) couv += r.qte_total;
        else if (norm.includes('BAC')) bac += r.qte_total;
      }
      return {
        tab_name: `${activeWarehouse.name}_${i + 1}`,
        floor_name: floorName,
        somme_couv: couv,
        somme_bac: bac,
      };
    });
  }, [activeWarehouse, inventory]);

  // Rule 1: Hide floor switcher bar when single-floor warehouse has empty floor_name === ""
  const isSingleFloorWarehouse =
    floorOptions.length === 1 && floorOptions[0].floor_name.trim() === '';

  const activeFloor = useMemo(() => {
    if (floorOptions.length === 0) return null;
    return (
      floorOptions.find(
        (fl) => fl.tab_name === selectedFloorKey || fl.floor_name === selectedFloorKey
      ) || floorOptions[0]
    );
  }, [floorOptions, selectedFloorKey]);

  const warehouseStats = useMemo(() => {
    const map = new Map<string, { rows: number; units: number }>();
    for (const wh of warehouses) {
      const subset = inventory.filter((r) => normalizeText(r.entrepot) === normalizeText(wh.name));
      map.set(wh.id, {
        rows: subset.length,
        units: subset.reduce((s, r) => s + r.qte_total, 0),
      });
    }
    return map;
  }, [warehouses, inventory]);

  const floorRows = useMemo(() => {
    if (!activeWarehouse || !activeFloor) return [];
    return inventory.filter((r) => {
      if (r.tab_name && normalizeText(r.tab_name) === normalizeText(activeFloor.tab_name)) {
        return true;
      }
      const sameWh = normalizeText(r.entrepot) === normalizeText(activeWarehouse.name);
      if (!sameWh) return false;
      if (isSingleFloorWarehouse) return true;
      return normalizeText(r.etage) === normalizeText(activeFloor.floor_name);
    });
  }, [inventory, activeWarehouse, activeFloor, isSingleFloorWarehouse]);

  // Rule 2: Custom MMPC.ASSEMBLAGE blueprint strictly for ASSEMBLAGE + Étage 1
  const isAssemblageFloor1 = Boolean(
    activeWarehouse &&
      activeFloor &&
      normalizeText(activeWarehouse.name).includes('ASSEMBLAGE') &&
      normalizeText(activeFloor.floor_name).includes('1') &&
      !normalizeText(activeFloor.floor_name).includes('10')
  );

  // Fallback to live summed COUV/BAC when sheet KPI returns 0/0 despite rows existing (e.g. Étage 2)
  const floorKpis = useMemo(() => {
    const sheetCouv = activeFloor?.somme_couv ?? 0;
    const sheetBac = activeFloor?.somme_bac ?? 0;
    if (sheetCouv > 0 || sheetBac > 0 || floorRows.length === 0) {
      return { couv: sheetCouv, bac: sheetBac, isCalculated: false };
    }
    let couv = 0;
    let bac = 0;
    for (const r of floorRows) {
      const norm = normalizeText(r.nom_produit);
      if (norm.includes('COUV')) couv += r.qte_total;
      else if (norm.includes('BAC')) bac += r.qte_total;
    }
    return { couv, bac, isCalculated: true };
  }, [activeFloor, floorRows]);

  // Group stock lines sharing the exact same emplacement for row_nbre_p / row_capacity pal.
  const emplacementCapMap = useMemo(
    () => buildEmplacementCapacityMap(floorRows),
    [floorRows]
  );

  // Build clickable zone chips list dynamically from floor.zones + items (deduplicating INST / MAG.INST)
  const availableZones = useMemo(() => {
    const list: string[] = [];
    const addUnique = (raw: string | undefined) => {
      const clean = (raw || '').trim().toUpperCase();
      if (!clean) return;
      const isInst = clean === 'INST' || clean === 'MAG.INST' || clean === 'MAG INST';
      if (
        list.some((existing) => {
          if (normalizeText(existing) === normalizeText(clean)) return true;
          const exInst = existing === 'INST' || existing === 'MAG.INST' || existing === 'MAG INST';
          return isInst && exInst;
        })
      ) {
        return;
      }
      list.push(clean);
    };
    for (const z of activeFloor?.zones || []) addUnique(z);
    for (const r of floorRows) {
      addUnique(r.zone || parseEmplacement(r.code_rangee, r.zone).mainZone);
    }
    return list;
  }, [activeFloor?.zones, floorRows]);

  const zoneCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const z of availableZones) {
      map.set(z, floorRows.filter((r) => rowMatchesZone(r, z)).length);
    }
    return map;
  }, [availableZones, floorRows]);

  const displayedRows = useMemo(() => {
    if (!selectedZone) return floorRows;
    return floorRows.filter((r) => rowMatchesZone(r, selectedZone));
  }, [floorRows, selectedZone]);

  const handleSelectWarehouse = (id: string) => {
    setSelectedWhId(id);
    setSelectedFloorKey('');
    setSelectedZone(null);
  };

  return (
    <div className="space-y-5">
      {/* Google Sheets Sync Banner (only shown when action needed) */}
      {(sheetsStatus === 'auth_required' || sheetsStatus === 'error') && (
        <section
          role="alert"
          className="rounded-2xl p-4 bg-[#18130B] border border-amber-400/55 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <AlertCircle size={19} className="text-amber-300 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-amber-100/95">
              <div className="font-semibold text-amber-200">
                En attente de connexion Google Sheets
              </div>
              <p className="text-amber-100/80 mt-0.5">{sheetsError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void syncFromSheets(undefined, false)}
            className="h-9 px-3.5 rounded-xl bg-amber-400/20 border border-amber-400/60 hover:bg-amber-400/30 text-amber-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw size={14} />
            <span>Réessayer</span>
          </button>
        </section>
      )}

      {/* Dynamic Warehouse Selector Cards (zero hardcoded names) */}
      <section aria-label="Liste des entrepôts">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h2 className="cad-blueprint-title text-sm font-semibold text-slate-300">
            Entrepôt
          </h2>
          <span
            className={`text-xs font-medium ${
              sheetsStatus === 'connected'
                ? 'text-emerald-300'
                : sheetsStatus === 'loading'
                  ? 'text-sky-300'
                  : 'text-amber-300'
            }`}
          >
            {sheetsStatus === 'connected'
              ? 'Google Sheets connecté'
              : sheetsStatus === 'loading'
                ? 'Synchronisation…'
                : 'En attente de Google Sheets'}
          </span>
        </div>

        {warehouses.length === 0 ? (
          <div className="cad-card rounded-2xl p-8 text-center space-y-3">
            <WarehouseIcon size={34} className="text-sky-400/60 mx-auto" />
            <div className="text-sm font-semibold text-white">Aucun entrepôt chargé</div>
            <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
              Dès que votre Web App Google Apps Script est déployée avec l&apos;accès{' '}
              <strong className="text-slate-200">Tout le monde (Anyone)</strong>, tous vos entrepôts,
              étages, grilles A–Q et stocks s&apos;affichent ici automatiquement.
            </p>
            <button
              type="button"
              disabled={sheetsStatus === 'loading'}
              onClick={() => void syncFromSheets(undefined, false)}
              className="h-10 px-4 rounded-xl bg-gradient-to-r from-sky-400 to-blue-600 hover:from-sky-300 hover:to-blue-500 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw size={14} className={sheetsStatus === 'loading' ? 'animate-spin' : ''} />
              <span>Charger depuis Google Sheets</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {warehouses.map((wh) => {
              const st = warehouseStats.get(wh.id) || { rows: 0, units: 0 };
              const active = activeWarehouse?.id === wh.id;
              const isSingle =
                (wh.floorList?.length === 1 && wh.floorList[0].floor_name.trim() === '') ||
                false;

              return (
                <button
                  key={wh.id}
                  type="button"
                  onClick={() => handleSelectWarehouse(wh.id)}
                  className={`rounded-2xl p-3.5 text-left transition cursor-pointer ${
                    active ? 'cad-card-active' : 'cad-card hover:border-sky-400/55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <WarehouseIcon
                      size={16}
                      className={active ? 'text-amber-400' : 'text-sky-400'}
                    />
                    {!isSingle && (
                      <span className="text-[11px] text-slate-400 font-mono">
                        {wh.floorList?.length || wh.floors} ét.
                      </span>
                    )}
                  </div>
                  <div className="cad-blueprint-title text-sm font-semibold text-white mt-2 truncate">
                    {wh.name}
                  </div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    {formatNumberFR(st.units)} u. · {st.rows} rang.
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Floor Switcher Tabs (ONLY shown for multi-floor warehouses where floor_name is not empty) */}
      {activeWarehouse && activeFloor && !isSingleFloorWarehouse && (
        <section className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-slate-400 inline-flex items-center gap-1.5 mr-1">
              <Layers size={14} className="text-sky-400" />
              Étages de {activeWarehouse.name} :
            </span>
            {floorOptions.map((fl) => {
              const active =
                activeFloor.tab_name === fl.tab_name &&
                activeFloor.floor_name === fl.floor_name;
              const label = fl.floor_name || fl.tab_name;
              return (
                <button
                  key={`${fl.tab_name}_${fl.floor_name}`}
                  type="button"
                  onClick={() => {
                    setSelectedFloorKey(fl.tab_name);
                    setSelectedZone(null);
                  }}
                  className={`h-9 px-3.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-sky-400/20 border border-sky-400 text-sky-200'
                      : 'bg-[#0A1324] border border-sky-400/20 text-slate-300 hover:border-sky-400/50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums">
            {displayedRows.length} ligne{displayedRows.length > 1 ? 's' : ''}
          </div>
        </section>
      )}

      {/* KPI Cards (somme_couv & somme_bac) alongside Universal Interactive Floor Map */}
      {activeWarehouse && activeFloor && (
        <section
          className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4 items-stretch"
          aria-label="Totaux étage et plan interactif"
        >
          <div className="grid grid-cols-2 lg:grid-cols-1 gap-4">
            <div className="cad-card-cyan rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-sky-300">Somme Couvercles</div>
                <div className="cad-blueprint-title text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums mt-1.5">
                  {formatNumberFR(floorKpis.couv)}
                </div>
                <div className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                  {floorKpis.isCalculated ? 'Calculé · u.' : 'somme_couv · u.'}
                </div>
              </div>
              <ProductIcon name="COUV L4 NOIRE A/Q" size={48} className="hidden sm:block" />
            </div>

            <div className="cad-card rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3 border-emerald-400/35">
              <div className="min-w-0">
                <div className="text-xs font-medium text-emerald-300">Somme Bacs</div>
                <div className="cad-blueprint-title text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums mt-1.5">
                  {formatNumberFR(floorKpis.bac)}
                </div>
                <div className="text-[11px] text-slate-400 font-mono mt-0.5 truncate">
                  {floorKpis.isCalculated ? 'Calculé · u.' : 'somme_bac · u.'}
                </div>
              </div>
              <ProductIcon name="BAC L3 BLEU A/T" size={48} className="hidden sm:block" />
            </div>
          </div>

          {/* Rule 1: Custom MMPC.ASSEMBLAGE map strictly for ASSEMBLAGE + Étage 1; Dynamic floor plan for ALL other tabs */}
          {isAssemblageFloor1 ? (
            <AssemblageMap
              rows={floorRows}
              selectedZone={selectedZone}
              onSelectZone={setSelectedZone}
            />
          ) : (
            <DynamicFloorMap
              warehouseName={activeWarehouse.name}
              floor={activeFloor}
              rows={floorRows}
              selectedZone={selectedZone}
              onSelectZone={setSelectedZone}
            />
          )}
        </section>
      )}

      {/* Stock List */}
      {activeWarehouse && activeFloor && (
        <section className="space-y-3" aria-label="Stock">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="cad-blueprint-title text-base sm:text-lg font-semibold text-white">
              Stock · {activeWarehouse.name}
              {activeFloor.floor_name ? ` — ${activeFloor.floor_name}` : ''}
              {selectedZone && (
                <span className="text-amber-300 font-mono text-sm ml-2">
                  ({formatZoneDisplayLabel(selectedZone)})
                </span>
              )}
            </h2>
            {activeFloor.tab_name && sheetsStatus === 'connected' && (
              <span className="text-xs font-mono text-sky-300/90">
                Onglet : {activeFloor.tab_name}
              </span>
            )}
          </div>

          {/* Clickable Zone Filter Bar (includes 0-item zones from floor.zones) */}
          {availableZones.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setSelectedZone(null)}
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  selectedZone === null
                    ? 'bg-sky-400/20 border border-sky-400 text-sky-200'
                    : 'bg-[#0A1324] border border-sky-400/20 text-slate-400 hover:text-white'
                }`}
              >
                Toutes ({floorRows.length})
              </button>
              {availableZones.map((zId) => {
                const count = zoneCounts.get(zId) ?? 0;
                const active = Boolean(
                  selectedZone &&
                    (normalizeText(selectedZone) === normalizeText(zId) ||
                      formatZoneDisplayLabel(selectedZone) === formatZoneDisplayLabel(zId))
                );
                return (
                  <button
                    key={zId}
                    type="button"
                    onClick={() => setSelectedZone(active ? null : zId)}
                    className={`h-8 px-3 rounded-lg text-xs font-mono font-semibold transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'cad-card-active text-amber-200'
                        : count === 0
                          ? 'bg-[#070E1C] border border-slate-700/70 text-slate-400 hover:border-sky-400/40'
                          : 'bg-[#0A1324] border border-sky-400/25 text-slate-200 hover:border-sky-400/60'
                    }`}
                  >
                    {formatZoneDisplayLabel(zId)} ({count})
                  </button>
                );
              })}
            </div>
          )}

          {displayedRows.length === 0 ? (
            <div className="cad-card rounded-2xl p-8 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-200">
                {selectedZone
                  ? `Aucun article dans la zone ${selectedZone} (0 emplacement)`
                  : `Aucune ligne enregistrée pour ${activeWarehouse.name}${
                      activeFloor.floor_name ? ` · ${activeFloor.floor_name}` : ''
                    }.`}
              </p>
              {selectedZone && (
                <button
                  type="button"
                  onClick={() => setSelectedZone(null)}
                  className="text-xs text-sky-300 hover:text-sky-200 underline underline-offset-4 cursor-pointer"
                >
                  Afficher toutes les zones
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedRows.map((row) => {
                const meta = detectProductMeta(row.nom_produit);
                const parsedEmp = parseEmplacement(row.code_rangee, row.zone);
                const displayZone = formatZoneDisplayLabel(row.zone || parsedEmp.mainZone);
                const displayZoneRow =
                  row.zone_row || (parsedEmp.subRack ? `Row ${parsedEmp.subRack}` : null);
                const isEmpty = row.qte_total === 0;
                const rowCap = emplacementCapMap.get(normalizeEmplacementKey(row.code_rangee));
                const rowNbreP = rowCap ? rowCap.row_nbre_p : row.nbre_de_p;
                const rowCapacity = rowCap ? rowCap.row_capacity : row.capacite_max;
                const lineCount = rowCap ? rowCap.line_count : 1;
                const isOver = rowCapacity > 0 && rowNbreP > rowCapacity;
                const isFullOrOver = rowCapacity > 0 && rowNbreP >= rowCapacity;

                return (
                  <article
                    key={row.id}
                    className={`rounded-2xl p-4 transition ${
                      isFullOrOver
                        ? 'cad-card-danger'
                        : isEmpty
                          ? 'bg-[#13151F] border border-amber-400/55 shadow-[0_0_16px_-8px_rgba(245,158,11,0.35)]'
                          : 'cad-card'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      {/* Left: 3D Icon + zone + zone_row + emplacement + type + code_lot + note */}
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div className="w-14 h-14 rounded-xl bg-[#040B16] border border-sky-400/20 flex items-center justify-center shrink-0">
                          <ProductIcon name={row.nom_produit} size={46} />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-sky-400/15 border border-sky-400/40 font-mono text-xs font-bold text-sky-200">
                              {displayZone}
                            </span>
                            {displayZoneRow && (
                              <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/50 font-mono text-xs font-bold text-amber-200">
                                {displayZoneRow}
                              </span>
                            )}
                            <span className="text-sm sm:text-base font-semibold text-white">
                              {row.nom_produit}
                            </span>
                            {isEmpty && (
                              <span className="px-2 py-0.5 rounded bg-amber-400 text-[#040B16] text-[11px] font-bold tracking-wide">
                                VIDE (0)
                              </span>
                            )}
                            {isFullOrOver && (
                              <span className="px-2 py-0.5 rounded bg-red-500 text-white text-[11px] font-bold tracking-wide">
                                {isOver ? 'SURCHARGE' : 'PLEIN'}
                              </span>
                            )}
                            {row.note && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/15 border border-red-400/50 text-red-200 text-[11px] font-semibold">
                                <StickyNote size={11} />
                                <span>{row.note}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
                            <span className="font-mono text-slate-200">{row.code_rangee}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                isFullOrOver ? 'text-red-300' : 'text-sky-200'
                              }`}
                            >
                              {rowCapacity > 0
                                ? `${rowNbreP} / ${rowCapacity} pal.`
                                : `${rowNbreP} pal.`}
                              {lineCount > 1 ? ` (${lineCount} lignes)` : ''}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-amber-200/90">
                              Lot : {formatCodeLotDate(row.code_lot)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{meta.variantLabel}</span>
                          </div>
                        </div>
                      </div>

                      {/* Right: qte_p, nbre_p, ajout, qte_total & Edit button */}
                      <div className="flex flex-wrap items-center justify-between md:justify-end gap-3 pt-2.5 md:pt-0 border-t md:border-t-0 border-sky-400/12 shrink-0">
                        <div className="grid grid-cols-4 gap-3 text-center font-mono tabular-nums">
                          <div>
                            <div className="text-[10px] text-slate-500">qte_p</div>
                            <div className="text-xs font-semibold text-slate-200">
                              {formatNumberFR(row.qte_par_palette)}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">nbre_p</div>
                            <div className="text-xs font-bold text-sky-300">{row.nbre_de_p}</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">ajout</div>
                            <div className="text-xs font-semibold text-emerald-300">
                              {row.ajout_pieces}
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-500">qte_total</div>
                            <div
                              className={`text-sm font-bold ${
                                isEmpty ? 'text-amber-300' : 'text-white'
                              }`}
                            >
                              {formatNumberFR(row.qte_total)}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onEditRow(row)}
                          className="h-9 px-3.5 rounded-xl bg-sky-400/15 border border-sky-400/45 hover:bg-sky-400/25 text-sky-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Pencil size={13} />
                          <span>{isEmpty ? 'Affecter' : 'Modifier'}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
