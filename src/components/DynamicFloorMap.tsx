import { useMemo, useState } from 'react';
import { ExternalLink, Layers, Maximize2, X } from 'lucide-react';
import type { InventoryRow, MapGridInputCell, WarehouseFloor } from '../types/warehouse';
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

interface NormalizedCell {
  text: string;
  zoneKey: string | null;
  bg: string | null;
  isEmptyWhite: boolean;
  colSpan: number;
  rowSpan: number;
}

function isPlainWhiteColor(raw: string | null): boolean {
  if (!raw) return true;
  const c = raw.trim().toLowerCase().replace(/\s+/g, '');
  return (
    c === '' ||
    c === '#fff' ||
    c === '#ffffff' ||
    c === '#fefefe' ||
    c === '#fdfdfd' ||
    c === '#fafafa' ||
    c === 'white' ||
    c === 'transparent' ||
    c === 'none' ||
    c === 'rgb(255,255,255)' ||
    c === 'rgba(255,255,255,1)' ||
    c === 'rgba(0,0,0,0)'
  );
}

function zonesReferToSame(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const na = normalizeText(a).trim();
  const nb = normalizeText(b).trim();
  if (!na || !nb) return false;
  if (na === nb) return true;
  if ((na === 'INST' || na === 'MAG.INST' || na === 'MAG INST') &&
      (nb === 'INST' || nb === 'MAG.INST' || nb === 'MAG INST')) {
    return true;
  }
  const za = na.match(/^Z\.?\s*([A-Z])$/);
  const zb = nb.match(/^Z\.?\s*([A-Z])$/);
  if (za && zb) return za[1] === zb[1];
  return false;
}

function matchLabelToKnownZone(label: string, knownZones: string[]): string | null {
  const normLabel = normalizeText(label).trim();
  if (!normLabel) return null;

  for (const z of knownZones) {
    const nz = normalizeText(z).trim();
    if (zonesReferToSame(normLabel, nz)) return z;
    if (nz.length >= 2 && (normLabel === nz || normLabel.includes(nz) || nz.includes(normLabel))) {
      return z;
    }
  }

  const zMatch = normLabel.match(/\bZ\.?\s*([A-Z])\b/);
  if (zMatch) return `Z.${zMatch[1]}`;
  if (normLabel.includes('MAG.INST') || normLabel.includes('MAG INST') || normLabel.includes('INST')) {
    const instZone = knownZones.find((z) => zonesReferToSame(z, 'INST'));
    return instZone || 'INST';
  }
  if (normLabel.includes('RECEPTION')) {
    const zA = knownZones.find((z) => zonesReferToSame(z, 'Z.A'));
    return zA || 'Z.A';
  }
  return label.trim().toUpperCase();
}

function normalizeGridCell(cell: MapGridInputCell, knownZones: string[]): NormalizedCell {
  if (cell === null || cell === undefined) {
    return { text: '', zoneKey: null, bg: null, isEmptyWhite: true, colSpan: 1, rowSpan: 1 };
  }

  if (typeof cell === 'string') {
    const trimmed = cell.trim();
    const isWhiteHex = isPlainWhiteColor(trimmed) && /^#|rgb/i.test(trimmed);
    if (!trimmed || isWhiteHex) {
      return { text: '', zoneKey: null, bg: null, isEmptyWhite: true, colSpan: 1, rowSpan: 1 };
    }
    const isColorToken = /^#[0-9a-f]{3,6}$/i.test(trimmed) || /^rgba?\(/i.test(trimmed);
    return {
      text: isColorToken ? '' : trimmed,
      zoneKey: isColorToken ? null : matchLabelToKnownZone(trimmed, knownZones),
      bg: isColorToken ? trimmed : null,
      isEmptyWhite: false,
      colSpan: 1,
      rowSpan: 1,
    };
  }

  const text = String(cell.text ?? cell.label ?? cell.value ?? cell.name ?? '').trim();
  const rawBg =
    String(cell.bg ?? cell.color ?? cell.background ?? cell.fill ?? cell.hex ?? '').trim() || null;
  const whiteBg = isPlainWhiteColor(rawBg);
  const explicitZone = String(cell.zone ?? '').trim();
  const colSpan = Math.max(1, Number(cell.colSpan) || 1);
  const rowSpan = Math.max(1, Number(cell.rowSpan) || 1);

  if (!text && !explicitZone && whiteBg) {
    return { text: '', zoneKey: null, bg: null, isEmptyWhite: true, colSpan, rowSpan };
  }

  const zoneKey = explicitZone
    ? matchLabelToKnownZone(explicitZone, knownZones) || explicitZone.toUpperCase()
    : text
      ? matchLabelToKnownZone(text, knownZones)
      : null;

  return {
    text: text || explicitZone,
    zoneKey,
    bg: whiteBg ? null : rawBg,
    isEmptyWhite: false,
    colSpan,
    rowSpan,
  };
}

/**
 * Generates a dark-mode CAD tint from a Google Sheet hex/rgb color while preserving crisp contrast.
 */
function toDarkTint(rawColor: string | null): { bg: string; border: string } {
  if (!rawColor) {
    return { bg: 'rgba(13, 33, 61, 0.88)', border: 'rgba(56, 189, 248, 0.55)' };
  }
  const clean = rawColor.trim();
  const hexMatch = clean.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const raw = hexMatch[1];
    const full = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    if (![r, g, b].some((n) => Number.isNaN(n))) {
      return {
        bg: `rgba(${r}, ${g}, ${b}, 0.30)`,
        border: `rgba(${r}, ${g}, ${b}, 0.82)`,
      };
    }
  }
  const rgbMatch = clean.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (rgbMatch) {
    const [, r, g, b] = rgbMatch;
    return {
      bg: `rgba(${r}, ${g}, ${b}, 0.30)`,
      border: `rgba(${r}, ${g}, ${b}, 0.82)`,
    };
  }
  return { bg: 'rgba(13, 33, 61, 0.88)', border: 'rgba(56, 189, 248, 0.55)' };
}

export function DynamicFloorMap({
  warehouseName,
  floor,
  rows,
  selectedZone,
  onSelectZone,
}: DynamicFloorMapProps) {
  const [mapZoomOpen, setMapZoomOpen] = useState(false);
  const [mapLoadError, setMapLoadError] = useState(false);

  const safeMapUrl = useMemo(() => sanitizeHttpUrl(floor.map_url), [floor.map_url]);

  // Combine floor.zones + any zone discovered in floor rows (deduplicated so INST and MAG.INST don't duplicate)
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

  // Build 17-column CAD blueprint grid from floor.map_grid (ignoring plain white empty cells)
  const gridRows = useMemo(() => {
    if (!floor.map_grid || floor.map_grid.length === 0) return [];
    const normalized = floor.map_grid.map((row) =>
      row.slice(0, 17).map((cell) => normalizeGridCell(cell, knownZones))
    );
    let start = 0;
    while (start < normalized.length && normalized[start].every((c) => c.isEmptyWhite)) start++;
    let end = normalized.length - 1;
    while (end >= start && normalized[end].every((c) => c.isEmptyWhite)) end--;
    return start <= end ? normalized.slice(start, end + 1) : [];
  }, [floor.map_grid, knownZones]);

  const hasNonWhiteGridBlocks = useMemo(
    () => gridRows.some((r) => r.some((c) => !c.isEmptyWhite)),
    [gridRows]
  );

  const colCount = useMemo(() => {
    let maxCols = 0;
    for (const r of gridRows) {
      const spanSum = r.reduce((s, c) => s + c.colSpan, 0);
      if (spanSum > maxCols) maxCols = spanSum;
    }
    return Math.min(17, Math.max(1, maxCols || 17));
  }, [gridRows]);

  const activeStats = useMemo(() => {
    if (!selectedZone) return null;
    for (const [z, st] of zoneStats.entries()) {
      if (zonesReferToSame(z, selectedZone)) return st;
    }
    return computeZoneStats(rows, selectedZone);
  }, [selectedZone, zoneStats, rows]);

  // Adaptive grid columns so a single zone (e.g. MAG.INST on Étage 2) renders prominently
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
            Plan interactif · {knownZones.length} zone{knownZones.length > 1 ? 's' : ''}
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

      {/* Prominent Interactive Floor Zone Blocks (always rendered from zones + rows) */}
      {knownZones.length > 0 ? (
        <div
          className="rounded-xl bg-[#040B16] border border-sky-400/25 p-3"
          role="group"
          aria-label={`Zones interactives ${warehouseName} ${floor.floor_name}`}
        >
          <div className={`grid gap-3 ${zoneGridClass}`}>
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
                        ? 'bg-[#1D1016] border border-red-500/70 hover:border-red-400 shadow-[0_0_18px_-8px_rgba(239,68,68,0.55)]'
                        : 'bg-[#07152B] border border-sky-400/35 hover:border-sky-400/80'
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
                          : 'border-sky-400/50'
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b border-r ${
                      isSelected
                        ? 'border-amber-400'
                        : isZoneFullOrOver || st.hasOver
                          ? 'border-red-400'
                          : 'border-sky-400/50'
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
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-sky-400/15 border border-sky-400/30 text-sky-200">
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
                              : 'text-sky-300'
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
                    <div className="h-2 w-full rounded-full bg-[#040B16] border border-sky-400/20 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isSelected
                            ? 'bg-amber-400'
                            : isZoneFullOrOver || st.hasOver
                              ? 'bg-red-500'
                              : 'bg-gradient-to-r from-sky-400 to-cyan-300'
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
        </div>
      ) : null}

      {/* 17-Column Colored CAD Layout Grid from Google Sheets map_grid (non-white blocks/labels) */}
      {hasNonWhiteGridBlocks ? (
        <div className="space-y-1.5">
          <div className="text-[11px] font-mono text-slate-400">
            Schéma d&apos;implantation (Colonnes A–Q)
          </div>
          <div className="w-full rounded-xl bg-[#040B16] border border-sky-400/25 p-2.5 overflow-x-auto">
            <div
              className="grid gap-1 min-w-[560px]"
              style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
              role="group"
              aria-label={`Grille A–Q ${warehouseName}`}
            >
              {gridRows.map((row, rIdx) => {
                const padded: NormalizedCell[] = [...row];
                const usedSpan = padded.reduce((s, c) => s + c.colSpan, 0);
                for (let pad = usedSpan; pad < colCount; pad++) {
                  padded.push({
                    text: '',
                    zoneKey: null,
                    bg: null,
                    isEmptyWhite: true,
                    colSpan: 1,
                    rowSpan: 1,
                  });
                }

                return padded.map((cell, cIdx) => {
                  if (cell.isEmptyWhite) {
                    return (
                      <div
                        key={`${rIdx}-${cIdx}`}
                        aria-hidden="true"
                        className="min-h-[28px] rounded-[3px] border border-sky-400/5"
                      />
                    );
                  }

                  const isSelected = Boolean(
                    selectedZone && cell.zoneKey && zonesReferToSame(selectedZone, cell.zoneKey)
                  );
                  const tint = toDarkTint(cell.bg);

                  return (
                    <button
                      key={`${rIdx}-${cIdx}`}
                      type="button"
                      onClick={() => {
                        if (!cell.zoneKey) return;
                        onSelectZone(isSelected ? null : cell.zoneKey);
                      }}
                      title={cell.text || cell.zoneKey || 'Zone'}
                      style={{
                        gridColumn: cell.colSpan > 1 ? `span ${cell.colSpan}` : undefined,
                        gridRow: cell.rowSpan > 1 ? `span ${cell.rowSpan}` : undefined,
                        backgroundColor: isSelected ? 'rgba(245, 158, 11, 0.32)' : tint.bg,
                        borderColor: isSelected ? '#F59E0B' : tint.border,
                      }}
                      className={`min-h-[28px] px-1 py-0.5 rounded-[4px] border text-[10px] font-mono font-semibold truncate flex items-center justify-center transition ${
                        cell.zoneKey ? 'cursor-pointer hover:brightness-125' : 'cursor-default'
                      } ${
                        isSelected
                          ? 'text-amber-100 shadow-[0_0_12px_-2px_rgba(245,158,11,0.55)] z-10'
                          : 'text-slate-100'
                      }`}
                    >
                      <span className="truncate">{cell.text}</span>
                    </button>
                  );
                });
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Fallback when neither zones nor map_grid contain blocks */}
      {knownZones.length === 0 && !hasNonWhiteGridBlocks && (
        safeMapUrl && !mapLoadError ? (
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
            En attente de zones ou de blocs colorés pour{' '}
            <span className="text-slate-200 font-semibold">
              {warehouseName}
              {floor.floor_name ? ` · ${floor.floor_name}` : ''}
            </span>
            .
          </div>
        )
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
            Touchez une zone sur le plan pour filtrer le stock (zones vides incluses)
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
}
