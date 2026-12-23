import { memo, useMemo } from 'react';
import type { InventoryRow } from '../types/warehouse';
import {
  computeZoneStats,
  formatNumberFR,
  type ZoneCapacityStats,
} from '../utils/warehouseLogic';

interface ZoneDef {
  id: string;
  label: string;
  sublabel?: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

// CAD Blueprint layout covering all 8 Main Zones (Z.A – Z.H) for MMPC.ASSEMBLAGE Étage 1
const ZONES: ZoneDef[] = [
  { id: 'Z.G', label: 'Z.G', x: 24, y: 26, w: 120, h: 100 },
  { id: 'Z.H', label: 'Z.H', x: 158, y: 26, w: 146, h: 86 },
  { id: 'Z.E', label: 'Z.E', x: 318, y: 26, w: 98, h: 100 },
  { id: 'Z.F', label: 'Z.F', x: 24, y: 138, w: 120, h: 88 },
  { id: 'Z.B', label: 'Z.B', x: 24, y: 238, w: 80, h: 96 },
  { id: 'Z.C', label: 'Z.C', x: 112, y: 238, w: 82, h: 96 },
  { id: 'Z.D', label: 'Z.D', x: 202, y: 238, w: 82, h: 96 },
  { id: 'Z.A', label: 'Z.A', sublabel: 'RÉCEPTION', x: 298, y: 204, w: 118, h: 130 },
];

interface AssemblageMapProps {
  rows: InventoryRow[];
  selectedZone: string | null;
  onSelectZone: (zone: string | null) => void;
}

export const AssemblageMap = memo(function AssemblageMap({
  rows,
  selectedZone,
  onSelectZone,
}: AssemblageMapProps) {
  const zoneStats = useMemo(() => {
    const map = new Map<string, ZoneCapacityStats>();
    for (const z of ZONES) {
      map.set(z.id, computeZoneStats(rows, z.id));
    }
    return map;
  }, [rows]);

  const activeStats = selectedZone ? zoneStats.get(selectedZone) : null;

  return (
    <div className="cad-card rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h3 className="cad-blueprint-title text-base sm:text-lg font-semibold text-white tracking-wide">
            MMPC.ASSEMBLAGE
          </h3>
          <p className="text-xs text-slate-400">
            Plan interactif · Étage 1 · Touchez une zone pour filtrer
          </p>
        </div>
        {selectedZone && (
          <button
            type="button"
            onClick={() => onSelectZone(null)}
            className="text-xs font-medium text-sky-300 hover:text-sky-200 underline underline-offset-4 cursor-pointer"
          >
            Afficher toutes les zones
          </button>
        )}
      </div>

      <div className="w-full rounded-xl bg-[#040B16] border border-sky-400/25 p-2 sm:p-3 overflow-x-auto">
        <svg
          viewBox="0 0 440 360"
          className="w-full max-w-[680px] mx-auto h-auto select-none"
          role="group"
          aria-label="Carte CAD interactive MMPC.ASSEMBLAGE Étage 1"
        >
          {/* Outer CAD blueprint wall & dimensions */}
          <rect
            x="10"
            y="10"
            width="420"
            height="340"
            rx="6"
            fill="#050F1F"
            stroke="#38BDF8"
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />
          <rect
            x="16"
            y="16"
            width="408"
            height="328"
            rx="3"
            fill="none"
            stroke="#38BDF8"
            strokeOpacity="0.16"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          {/* Center aisle guide & crosshair */}
          <line x1="158" y1="126" x2="306" y2="126" stroke="#38BDF8" strokeOpacity="0.18" strokeDasharray="3 3" />
          <line x1="158" y1="224" x2="290" y2="224" stroke="#38BDF8" strokeOpacity="0.18" strokeDasharray="3 3" />
          <text
            x="228"
            y="170"
            textAnchor="middle"
            fill="#38BDF8"
            fillOpacity="0.38"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
            letterSpacing="0.14em"
          >
            ALLÉE CENTRALE
          </text>
          <g stroke="#38BDF8" strokeOpacity="0.3" strokeWidth="1">
            <line x1="228" y1="184" x2="228" y2="200" />
            <line x1="220" y1="192" x2="236" y2="192" />
          </g>

          {/* Interactive Clickable Zone Blocks */}
          {ZONES.map((z) => {
            const st = zoneStats.get(z.id);
            const isSelected = selectedZone === z.id;
            const isFullOrOver = st ? st.capacity > 0 && st.pct >= 100 : false;
            const hasAlert = isFullOrOver || Boolean(st?.hasOver);
            const fillColor = isSelected
              ? '#4A2B0A'
              : hasAlert
                ? '#2B1418'
                : st && st.lineCount > 0
                  ? '#0D213D'
                  : '#071326';
            const strokeColor = isSelected
              ? '#F59E0B'
              : hasAlert
                ? '#EF4444'
                : '#38BDF8';

            return (
              <g
                key={z.id}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`Zone ${z.id} (${st?.pct ?? 0}% occupée, ${st?.pallets ?? 0}/${st?.capacity ?? 0} pal., ${st?.units ?? 0} unités)`}
                onClick={() => onSelectZone(isSelected ? null : z.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectZone(isSelected ? null : z.id);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                <rect
                  x={z.x}
                  y={z.y}
                  width={z.w}
                  height={z.h}
                  rx="6"
                  fill={fillColor}
                  fillOpacity={isSelected ? 0.92 : 0.85}
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 2.4 : 1.3}
                  strokeOpacity={isSelected ? 1 : 0.65}
                />
                {/* Inner corner ticks for CAD feel */}
                <path
                  d={`M ${z.x + 5} ${z.y + 13} V ${z.y + 5} H ${z.x + 13}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeOpacity={isSelected ? 0.95 : 0.35}
                  strokeWidth="1"
                />
                <path
                  d={`M ${z.x + z.w - 13} ${z.y + z.h - 5} H ${z.x + z.w - 5} V ${z.y + z.h - 13}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeOpacity={isSelected ? 0.95 : 0.35}
                  strokeWidth="1"
                />

                <text
                  x={z.x + z.w / 2}
                  y={z.y + z.h / 2 - (z.sublabel ? 12 : 4)}
                  textAnchor="middle"
                  fill={isSelected ? '#FEF3C7' : '#F8FAFC'}
                  fontSize="16"
                  fontWeight="700"
                  fontFamily="Outfit, sans-serif"
                >
                  {z.label}
                </text>
                {z.sublabel && (
                  <text
                    x={z.x + z.w / 2}
                    y={z.y + z.h / 2 + 5}
                    textAnchor="middle"
                    fill={isSelected ? '#FCD34D' : '#93C5FD'}
                    fontSize="10"
                    fontWeight="600"
                    fontFamily="Outfit, sans-serif"
                    letterSpacing="0.06em"
                  >
                    {z.sublabel}
                  </text>
                )}

                <text
                  x={z.x + z.w / 2}
                  y={z.y + z.h / 2 + (z.sublabel ? 24 : 16)}
                  textAnchor="middle"
                  fill={isSelected ? '#F59E0B' : hasAlert ? '#FCA5A5' : '#7DD3FC'}
                  fontSize="12"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {st && st.capacity > 0 ? `${st.pct}%` : '—'}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Selected Zone Live Readout */}
      <div className="mt-3 pt-3 border-t border-sky-400/15 flex flex-wrap items-center justify-between gap-2 text-xs">
        {selectedZone && activeStats ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-slate-200">
              <span className="font-semibold text-amber-300">Zone {selectedZone}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {activeStats.uniqueRows} rangée{activeStats.uniqueRows > 1 ? 's' : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-mono tabular-nums font-semibold ${
                  activeStats.capacity > 0 && activeStats.pallets >= activeStats.capacity
                    ? 'text-red-300'
                    : 'text-slate-200'
                }`}
              >
                {activeStats.capacity > 0
                  ? `${activeStats.pallets} / ${activeStats.capacity} pal.`
                  : `${activeStats.pallets} pal.`}
              </span>
            </div>
            <div className="font-mono tabular-nums font-semibold text-sky-300">
              {formatNumberFR(activeStats.units)} unités
            </div>
          </>
        ) : (
          <div className="text-slate-400">
            Toutes zones affichées · {rows.length} ligne{rows.length > 1 ? 's' : ''} sur Étage 1
          </div>
        )}
      </div>
    </div>
  );
});
