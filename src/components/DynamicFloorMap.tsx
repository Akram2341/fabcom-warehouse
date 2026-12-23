import { memo, useMemo, useState } from 'react';
import { ExternalLink, Layers, Maximize2, X } from 'lucide-react';
import type { InventoryRow, WarehouseFloor } from '../types/warehouse';
import { sanitizeHttpUrl } from '../utils/sheetsApi';
import {
  computeZoneStats,
  formatNumberFR,
  formatZoneDisplayLabel,
  normalizeText,
  parseEmplacement,
  type ZoneCapacityStats,
} from '../utils/warehouseLogic';

interface DynamicFloorMapProps {
  warehouseName: string;
  floor: WarehouseFloor;
  rows: InventoryRow[];
  selectedZone: string | null;
  onSelectZone: (zone: string | null) => void;
}

function zonesReferToSame(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const na = normalizeText(a).trim();
  const nb = normalizeText(b).trim();
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (
    (na === 'INST' || na === 'MAG.INST' || na === 'MAG INST') &&
    (nb === 'INST' || nb === 'MAG.INST' || nb === 'MAG INST')
  ) {
    return true;
  }
  const za = na.match(/^Z\.?\s*([A-Z])$/);
  const zb = nb.match(/^Z\.?\s*([A-Z])$/);
  if (za && zb) return za[1] === zb[1];
  return false;
}

export const DynamicFloorMap = memo(function DynamicFloorMap({
  warehouseName,
  floor,
  rows,
  selectedZone,
  onSelectZone,
}: DynamicFloorMapProps) {
  const [mapZoomOpen, setMapZoomOpen] = useState(false);
  const [mapLoadError, setMapLoadError] = useState(false);

  const safeMapUrl = useMemo(() => sanitizeHttpUrl(floor.map_url), [floor.map_url]);

  // Combine floor.zones + any zone discovered in floor rows (deduplicated so INST and MAG.INST stay one card)
  const knownZones = useMemo(() => {
    const list: string[] = [];
    const addUnique = (raw: string | undefined) => {
      const clean = (raw || '').trim().toUpperCase();
      if (!clean) return;
      if (!list.some((existing) => zonesReferToSame(existing, clean))) {
        list.push(clean);
      }
    };

    for (const z of floor.zones || []) addUnique(z);
    for (const r of rows) {
      addUnique(r.zone || parseEmplacement(r.code_rangee, r.zone).mainZone);
    }
    return list;
  }, [floor.zones, rows]);

  const zoneStats = useMemo(() => {
    const map = new Map<string, ZoneCapacityStats>();
    for (const z of knownZones) {
      map.set(z, computeZoneStats(rows, z));
    }
    return map;
  }, [knownZones, rows]);

  const floorTotals = useMemo(() => computeZoneStats(rows, null), [rows]);

  const activeStats = useMemo(() => {
    if (!selectedZone) return null;
    for (const [z, st] of zoneStats.entries()) {
      if (zonesReferToSame(z, selectedZone)) return st;
    }
    return computeZoneStats(rows, selectedZone);
  }, [selectedZone, zoneStats, rows]);

  // Adaptive grid columns so single zones (e.g. MAG.INST on Étage 2) render cleanly
  const zoneGridClass =
    knownZones.length <= 1
      ? 'grid-cols-1'
      : knownZones.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : knownZones.length === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';

  return (
    <div className="cad-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="cad-blueprint-title text-base sm:text-lg font-semibold text-white tracking-wide truncate flex items-center gap-2">
            <Layers size={16} className="text-sky-400 shrink-0" />
            <span>
              {warehouseName}
              {floor.floor_name ? ` · ${floor.floor_name}` : ''}
            </span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Zones interactives · {knownZones.length} zone{knownZones.length > 1 ? 's' : ''}
            {floorTotals.capacity > 0
              ? ` · ${floorTotals.pallets}/${floorTotals.capacity} pal. (${floorTotals.pct}%)`
              : ` · ${floorTotals.pallets} pal.`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedZone && (
            <button
              type="button"
              onClick={() => onSelectZone(null)}
              className="text-xs font-medium text-sky-300 hover:text-sky-200 underline underline-offset-4 cursor-pointer"
            >
              Toutes les zones
            </button>
          )}
          {safeMapUrl && !mapLoadError && (
            <a
              href={safeMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Ouvrir le plan externe"
              className="h-8 w-8 rounded-lg bg-[#040B16] border border-sky-400/25 hover:border-sky-400 text-slate-300 hover:text-sky-200 flex items-center justify-center"
            >
              <ExternalLink size={13} />
            </a>
          )}
        </div>
      </div>

      {/* Clean Dark-Mode Interactive Zone Cards (#0A1324 cards with #38BDF8 cyan borders) */}
      {knownZones.length > 0 ? (
        <div
          className={`grid gap-3 ${zoneGridClass}`}
          role="group"
          aria-label={`Zones interactives ${warehouseName} ${floor.floor_name}`}
        >
          {knownZones.map((zone) => {
            const st = zoneStats.get(zone) || {
              pallets: 0,
              capacity: 0,
              units: 0,
              uniqueRows: 0,
              lineCount: 0,
              pct: 0,
              fullRowCount: 0,
              hasFullOrOver: false,
              hasOver: false,
            };
            const displayLabel = formatZoneDisplayLabel(zone);
            const isSelected = zonesReferToSame(selectedZone, zone);
            const isZoneFullOrOver = st.capacity > 0 && st.pct >= 100;
            const barWidth = Math.min(100, Math.max(0, st.pct));

            return (
              <button
                key={zone}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectZone(isSelected ? null : zone)}
                className={`relative rounded-xl p-4 text-left transition cursor-pointer overflow-hidden flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'cad-card-active'
                    : isZoneFullOrOver || st.hasOver
                      ? 'bg-[#1A0F18] border border-red-500/70 hover:border-red-400 shadow-[0_0_18px_-8px_rgba(239,68,68,0.55)]'
                      : 'bg-[#0A1324] border border-[#38BDF8]/55 hover:border-[#38BDF8] shadow-[0_0_16px_-10px_rgba(56,189,248,0.4)]'
                }`}
              >
                {/* CAD Blueprint Corner Ticks */}
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t border-l ${
                    isSelected
                      ? 'border-amber-400'
                      : isZoneFullOrOver || st.hasOver
                        ? 'border-red-400'
                        : 'border-[#38BDF8]/70'
                  }`}
                />
                <span
                  aria-hidden="true"
                  className={`pointer-events-none absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b border-r ${
                    isSelected
                      ? 'border-amber-400'
                      : isZoneFullOrOver || st.hasOver
                        ? 'border-red-400'
                        : 'border-[#38BDF8]/70'
                  }`}
                />

                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`cad-blueprint-title font-mono text-base sm:text-lg font-bold tracking-wide truncate ${
                          isSelected
                            ? 'text-amber-200'
                            : isZoneFullOrOver || st.hasOver
                              ? 'text-red-200'
                              : 'text-white'
                        }`}
                      >
                        {displayLabel}
                      </span>
                      {displayLabel !== zone && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-400/15 border border-[#38BDF8]/35 text-sky-200">
                          {zone}
                        </span>
                      )}
                      {isZoneFullOrOver && (
                        <span className="px-1.5 py-0.5 rounded bg-red-500 text-white text-[10px] font-bold tracking-wide">
                          {st.hasOver ? 'SURCHARGE' : 'PLEIN'}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 mt-1 font-mono tabular-nums">
                      {st.uniqueRows} rangée{st.uniqueRows > 1 ? 's' : ''}
                      {st.lineCount !== st.uniqueRows ? ` · ${st.lineCount} lignes` : ''}
                      {' · '}
                      {formatNumberFR(st.units)} u.
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`font-mono tabular-nums text-xl font-bold leading-none ${
                        isSelected
                          ? 'text-amber-300'
                          : isZoneFullOrOver || st.hasOver
                            ? 'text-red-300'
                            : 'text-[#38BDF8]'
                      }`}
                    >
                      {st.capacity > 0 ? `${st.pct}%` : '—'}
                    </div>
                    <div className="font-mono tabular-nums text-[11px] text-slate-300 mt-1">
                      {st.capacity > 0 ? `${st.pallets} / ${st.capacity} pal.` : `${st.pallets} pal.`}
                    </div>
                  </div>
                </div>

                {/* Live Occupancy Bar */}
                <div className="space-y-1">
                  <div className="h-2 w-full rounded-full bg-[#040B16] border border-[#38BDF8]/25 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        isSelected
                          ? 'bg-amber-400'
                          : isZoneFullOrOver || st.hasOver
                            ? 'bg-red-500'
                            : 'bg-gradient-to-r from-[#38BDF8] to-cyan-300'
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                  {st.fullRowCount > 0 && (
                    <div className="text-[10px] font-mono text-red-300">
                      {st.fullRowCount} rangée{st.fullRowCount > 1 ? 's' : ''} pleine{st.fullRowCount > 1 ? 's' : ''} / surcharge
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      ) : safeMapUrl && !mapLoadError ? (
        <div className="space-y-2">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setMapZoomOpen(true)}
              className="h-8 px-2.5 rounded-lg bg-sky-400/12 border border-sky-400/35 hover:bg-sky-400/22 text-sky-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Maximize2 size={13} />
              <span>Agrandir</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setMapZoomOpen(true)}
            className="w-full rounded-xl bg-[#040B16] border border-sky-400/20 overflow-hidden flex items-center justify-center min-h-[180px] max-h-[300px] cursor-zoom-in"
          >
            <img
              src={safeMapUrl}
              alt={`Plan ${warehouseName} ${floor.floor_name}`}
              referrerPolicy="no-referrer"
              onError={() => setMapLoadError(true)}
              className="w-full h-full object-contain"
            />
          </button>
        </div>
      ) : (
        <div className="rounded-xl bg-[#040B16] border border-dashed border-sky-400/30 p-6 text-center text-xs text-slate-400">
          Aucune zone configurée pour{' '}
          <span className="text-slate-200 font-semibold">
            {warehouseName}
            {floor.floor_name ? ` · ${floor.floor_name}` : ''}
          </span>
          .
        </div>
      )}

      {/* Selected Zone Readout */}
      <div className="pt-2 border-t border-sky-400/15 flex flex-wrap items-center justify-between gap-2 text-xs">
        {selectedZone ? (
          <>
            <div className="text-slate-200 flex flex-wrap items-center gap-1.5">
              <span className="font-mono font-semibold text-amber-300">
                {formatZoneDisplayLabel(selectedZone)}
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-mono tabular-nums">
                {activeStats?.uniqueRows ?? 0} rangée{(activeStats?.uniqueRows ?? 0) > 1 ? 's' : ''}
              </span>
              <span className="text-slate-500">·</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  activeStats && activeStats.capacity > 0 && activeStats.pallets >= activeStats.capacity
                    ? 'text-red-300'
                    : 'text-slate-200'
                }`}
              >
                {activeStats && activeStats.capacity > 0
                  ? `${activeStats.pallets} / ${activeStats.capacity} pal.`
                  : `${activeStats?.pallets ?? 0} pal.`}
              </span>
            </div>
            <div className="font-mono tabular-nums font-semibold text-sky-300">
              {formatNumberFR(activeStats?.units ?? 0)} u.
            </div>
          </>
        ) : (
          <div className="text-slate-400">
            Touchez une zone ci-dessus pour filtrer le stock (zones vides incluses)
          </div>
        )}
      </div>

      {/* Lightbox Modal if fallback map image is used */}
      {mapZoomOpen && safeMapUrl && (
        <div
          className="fixed inset-0 z-50 bg-[#02060E]/90 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Agrandissement du plan"
          onClick={() => setMapZoomOpen(false)}
        >
          <button
            type="button"
            onClick={() => setMapZoomOpen(false)}
            aria-label="Fermer le plan"
            className="absolute top-4 right-4 w-11 h-11 rounded-xl bg-[#0A1324] border border-sky-400/45 text-white flex items-center justify-center cursor-pointer"
          >
            <X size={20} />
          </button>
          <img
            src={safeMapUrl}
            alt={`Plan ${warehouseName} ${floor.floor_name}`}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[90dvh] rounded-xl border border-sky-400/35 object-contain bg-[#040B16]"
          />
        </div>
      )}
    </div>
  );
});
