import { memo, useMemo } from 'react';
import { normalizeText } from '../utils/warehouseLogic';

export type ProductColorKey = 'BLANC' | 'BLEU' | 'GRIS' | 'NOIRE';
export type ProductTypeKey =
  | 'BAC'
  | 'COUV'
  | 'BOUCHON'
  | 'POIGNEE'
  | 'CACHE_BORNE'
  | 'OEIL_MAGIQUE'
  | 'ETIQUETTE'
  | 'GENERIC';

export interface ProductMeta {
  type: ProductTypeKey;
  colorKey: ProductColorKey;
  hasTalon: boolean; // BAC A/T vs S/T
  hasOeil: boolean; // COUV A/Q vs S/Q
  variantLabel: string;
}

interface ColorPalette {
  top: string;
  left: string;
  right: string;
  inside: string;
  stroke: string;
  accent: string;
  rib: string;
}

const PALETTES: Record<ProductColorKey, ColorPalette> = {
  BLANC: {
    top: '#F8FAFC',
    left: '#E2E8F0',
    right: '#CBD5E1',
    inside: '#94A3B8',
    stroke: '#64748B',
    accent: '#94A3B8',
    rib: '#FFFFFF',
  },
  BLEU: {
    top: '#3B82F6',
    left: '#2563EB',
    right: '#1D4ED8',
    inside: '#1E3A8A',
    stroke: '#93C5FD',
    accent: '#60A5FA',
    rib: '#60A5FA',
  },
  GRIS: {
    top: '#B4BBC5',
    left: '#9CA3AF',
    right: '#6B7280',
    inside: '#4B5563',
    stroke: '#E5E7EB',
    accent: '#D1D5DB',
    rib: '#D1D5DB',
  },
  NOIRE: {
    top: '#2C2C32',
    left: '#18181B',
    right: '#111114',
    inside: '#09090B',
    stroke: '#D6B86A', // Glowing silver-gold edge highlight so matte black pops on dark navy
    accent: '#E2E8F0',
    rib: '#A1A1AA',
  },
};

function detectColor(norm: string): ProductColorKey {
  // IMPORTANT: Check BLANC strictly first before BL/BLEU
  if (/\bBLANC(HE)?\b/.test(norm)) return 'BLANC';
  if (/\b(BLEU|BLUE)\b/.test(norm) || /(^|[\s\-_/])BL([\s\-_/]|$)/.test(norm)) return 'BLEU';
  if (/\bGRIS(E)?\b/.test(norm) || /(^|[\s\-_/])GR([\s\-_/]|$)/.test(norm)) return 'GRIS';
  if (/\bNOIR(E)?\b/.test(norm) || /(^|[\s\-_/])NE([\s\-_/]|$)/.test(norm)) return 'NOIRE';
  return 'GRIS';
}

export function detectProductMeta(nomProduit: string): ProductMeta {
  const norm = normalizeText(nomProduit);
  const colorKey = detectColor(norm);

  if (/\bCOUV(ERCLE)?\b/.test(norm)) {
    const isSansOeil = /S\s*\/\s*Q|\bSQ\b|S\s*\/\s*OEIL|SANS\s+OEIL/.test(norm);
    const hasOeil =
      !isSansOeil && /A\s*\/\s*Q|\bAQ\b|A\s*\/\s*OEIL|AVEC\s+OEIL|\bOEIL\b|\bVOYANT\b/.test(norm);
    return {
      type: 'COUV',
      colorKey,
      hasTalon: false,
      hasOeil,
      variantLabel: hasOeil ? 'A/Q · Avec œil' : 'S/Q · Sans œil',
    };
  }
  if (/\bBOUCHONS?\b/.test(norm)) {
    return { type: 'BOUCHON', colorKey, hasTalon: false, hasOeil: false, variantLabel: `Bouchon ${colorKey}` };
  }
  if (/\bPOIGNEES?\b/.test(norm)) {
    return { type: 'POIGNEE', colorKey, hasTalon: false, hasOeil: false, variantLabel: 'Poignée clip-on' };
  }
  if (/CACHE[\s\-_]?BORNES?/.test(norm)) {
    return { type: 'CACHE_BORNE', colorKey, hasTalon: false, hasOeil: false, variantLabel: 'Cache-bornes + / -' };
  }
  if (/\b(ETIQUETTES?|PASTILLES?)\b/.test(norm)) {
    return { type: 'ETIQUETTE', colorKey, hasTalon: false, hasOeil: false, variantLabel: 'Étiquettes & Pastilles' };
  }
  if (/\b(OEIL|VOYANT)\b/.test(norm)) {
    return { type: 'OEIL_MAGIQUE', colorKey, hasTalon: false, hasOeil: true, variantLabel: 'Œil magique optique' };
  }
  if (/\bBAC\b/.test(norm)) {
    const hasTalon = /A\/T|\bAT\b|AVEC TALON/.test(norm) && !/S\/T|\bST\b|SANS TALON/.test(norm);
    return {
      type: 'BAC',
      colorKey,
      hasTalon,
      hasOeil: false,
      variantLabel: hasTalon ? 'A/T · Avec talon' : 'S/T · Sans talon',
    };
  }
  return { type: 'GENERIC', colorKey, hasTalon: false, hasOeil: false, variantLabel: 'Composant batterie' };
}

interface ProductIconProps {
  name: string;
  size?: number;
  className?: string;
}

export const ProductIcon = memo(function ProductIcon({
  name,
  size = 48,
  className = '',
}: ProductIconProps) {
  const meta = useMemo(() => detectProductMeta(name), [name]);
  const c = PALETTES[meta.colorKey];

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      role="img"
      aria-label={`${name} (${meta.variantLabel})`}
    >
      {meta.type === 'BAC' && (
        <g>
          {/* Optional A/T Protruding Bottom Mounting Flange (Talon) */}
          {meta.hasTalon && (
            <g>
              <polygon
                points="9,44 33,57 55,45 55,49 33,61 9,48"
                fill={c.right}
                stroke={c.stroke}
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
              {/* Ribbed teeth along the front-left flange */}
              {[13, 18, 23, 28].map((x, idx) => (
                <line
                  key={x}
                  x1={x}
                  y1={46 + idx * 2.7}
                  x2={x}
                  y2={50 + idx * 2.7}
                  stroke={c.rib}
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  opacity="0.85"
                />
              ))}
              {/* Flange lip on front-right */}
              <line x1="33" y1="57" x2="55" y2="45" stroke={c.rib} strokeWidth="1" opacity="0.7" />
            </g>
          )}

          {/* Main 3D isometric open-top casing body */}
          <polygon
            points="11,22 33,34 33,54 11,42"
            fill={c.left}
            stroke={c.stroke}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <polygon
            points="33,34 53,23 53,43 33,54"
            fill={c.right}
            stroke={c.stroke}
            strokeWidth="1"
            strokeLinejoin="round"
          />

          {/* Side vertical reinforcement edge line */}
          <line x1="33" y1="34" x2="33" y2="54" stroke={c.stroke} strokeWidth="1.1" />

          {/* Hollow interior cavity */}
          <polygon
            points="11,22 31,11 53,23 33,34"
            fill={c.inside}
            stroke={c.stroke}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />

          {/* Internal battery cell divider walls (creates 6 cells) */}
          <line x1="16" y1="19.5" x2="37.5" y2="31.5" stroke={c.top} strokeWidth="1.4" opacity="0.9" />
          <line x1="21" y1="16.8" x2="42.5" y2="28.8" stroke={c.top} strokeWidth="1.4" opacity="0.9" />
          <line x1="26" y1="14" x2="47.5" y2="26" stroke={c.top} strokeWidth="1.4" opacity="0.9" />

          {/* Top molded outer rim */}
          <polygon
            points="9,21 31,9 55,22 33,34"
            fill="none"
            stroke={c.top}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <polygon
            points="9,21 31,9 55,22 33,34"
            fill="none"
            stroke={c.stroke}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />

          {/* Molded side carry slot details */}
          <line x1="14" y1="26" x2="21" y2="29.8" stroke={c.stroke} strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
          <line x1="40" y1="31" x2="49" y2="26" stroke={c.stroke} strokeWidth="1.2" strokeLinecap="round" opacity="0.7" />
          {meta.hasTalon && (
            <polygon
              points="10,43 33,55.5 33,57.5 10,45"
              fill={c.top}
              opacity="0.35"
            />
          )}
        </g>
      )}

      {meta.type === 'COUV' && (
        <g>
          {/* Lower lid skirt */}
          <polygon
            points="8,31 32,44 32,51 8,38"
            fill={c.left}
            stroke={c.stroke}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <polygon
            points="32,44 56,31 56,38 32,51"
            fill={c.right}
            stroke={c.stroke}
            strokeWidth="1"
            strokeLinejoin="round"
          />

          {/* Top deck surface */}
          <polygon
            points="8,31 32,18 56,31 32,44"
            fill={c.top}
            stroke={c.stroke}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />

          {/* Raised center manifold strip */}
          <polygon
            points="16,28.5 34,18.7 48,26.3 30,36.1"
            fill={c.left}
            stroke={c.stroke}
            strokeWidth="0.8"
            strokeLinejoin="round"
          />

          {/* 4 visible circular vent caps along the deck */}
          {[
            [24, 27],
            [29, 24.3],
            [34, 21.6],
            [39, 24.3],
          ].map(([cx, cy], i) => (
            <g key={i}>
              <ellipse cx={cx} cy={cy} rx="2.3" ry="1.4" fill={c.right} stroke={c.stroke} strokeWidth="0.7" />
              <line x1={cx - 1.1} y1={cy} x2={cx + 1.1} y2={cy} stroke={c.stroke} strokeWidth="0.6" />
            </g>
          ))}

          {/* Folding handle recess on front */}
          <path
            d="M 23 41 L 31 45.4 L 31 48 L 23 43.6 Z"
            fill={c.inside}
            stroke={c.stroke}
            strokeWidth="0.7"
          />

          {/* Positive & negative lead terminal posts */}
          <g>
            <ellipse cx="16" cy="31" rx="2.8" ry="1.7" fill="#94A3B8" stroke="#E2E8F0" strokeWidth="0.7" />
            <rect x="14.2" y="25.5" width="3.6" height="5.5" rx="1" fill="#CBD5E1" stroke="#475569" strokeWidth="0.6" />
            <ellipse cx="16" cy="25.5" rx="1.8" ry="1" fill="#F1F5F9" />
          </g>
          <g>
            <ellipse cx="48" cy="31" rx="2.8" ry="1.7" fill="#94A3B8" stroke="#E2E8F0" strokeWidth="0.7" />
            <rect x="46.2" y="25.5" width="3.6" height="5.5" rx="1" fill="#CBD5E1" stroke="#475569" strokeWidth="0.6" />
            <ellipse cx="48" cy="25.5" rx="1.8" ry="1" fill="#F1F5F9" />
          </g>

          {/* A/Q: Optical Magic Eye circular indicator hole in center-front deck */}
          {meta.hasOeil && (
            <g>
              <ellipse cx="33" cy="34.2" rx="4.2" ry="2.7" fill="#064E3B" stroke="#34D399" strokeWidth="1.2" />
              <ellipse cx="33" cy="34.2" rx="2.2" ry="1.4" fill="#10B981" />
              <ellipse cx="32.4" cy="33.8" rx="0.8" ry="0.45" fill="#D1FAE5" />
            </g>
          )}
        </g>
      )}

      {meta.type === 'BOUCHON' && (
        <g>
          {/* Smooth elongated cylindrical bottom stem (no threads or collar) */}
          <path
            d="M 24 27 L 24 50 C 24 54 40 54 40 50 L 40 27 Z"
            fill={c.right}
            stroke={c.stroke}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path
            d="M 24 27 L 24 50 C 24 52.3 29 53.3 32 53.3 L 32 27 Z"
            fill={c.left}
            opacity="0.75"
          />
          {/* Wide rounded flat mushroom top cap */}
          <path
            d="M 13 20 L 13 25 C 13 31 51 31 51 25 L 51 20 Z"
            fill={c.left}
            stroke={c.stroke}
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <ellipse
            cx="32"
            cy="20"
            rx="19"
            ry="8.5"
            fill={c.top}
            stroke={c.stroke}
            strokeWidth="1.2"
          />
          <ellipse cx="29" cy="18" rx="11" ry="4" fill="#FFFFFF" opacity={meta.colorKey === 'NOIRE' ? '0.12' : '0.28'} />
        </g>
      )}

      {meta.type === 'POIGNEE' && (
        <g>
          {/* Left & right clip-on feet */}
          <path
            d="M 10 38 L 10 47 L 17 50 L 19 46 L 19 37 Z"
            fill="#1F2937"
            stroke="#94A3B8"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <path
            d="M 45 27 L 45 36 L 52 39 L 54 35 L 54 26 Z"
            fill="#111827"
            stroke="#94A3B8"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* Molded arched folding strap */}
          <path
            d="M 13 38 C 14 21, 25 14, 49 23 L 49 28 C 28 20, 20 26, 18 39 Z"
            fill="#374151"
            stroke="#CBD5E1"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          {/* Grip ridges along top */}
          {[24, 28, 32, 36, 40].map((x, idx) => (
            <line
              key={x}
              x1={x}
              y1={20 - idx * 0.4 + (idx > 2 ? 1.8 : 0)}
              x2={x - 1.2}
              y2={23 - idx * 0.3 + (idx > 2 ? 1.8 : 0)}
              stroke="#9CA3AF"
              strokeWidth="1"
              strokeLinecap="round"
            />
          ))}
        </g>
      )}

      {meta.type === 'CACHE_BORNE' && (
        <g>
          {/* Red (+) cap */}
          <g>
            <path d="M 10 36 L 15 39 L 15 43 L 10 40 Z" fill="#B91C1C" stroke="#FCA5A5" strokeWidth="0.8" />
            <path d="M 13 23 L 13 35 C 13 40 31 40 31 35 L 31 23 Z" fill="#DC2626" stroke="#FCA5A5" strokeWidth="1" />
            <ellipse cx="22" cy="23" rx="9" ry="4.5" fill="#EF4444" stroke="#FECACA" strokeWidth="1" />
            <line x1="18.5" y1="23" x2="25.5" y2="23" stroke="#FEE2E2" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="22" y1="20.5" x2="22" y2="25.5" stroke="#FEE2E2" strokeWidth="1.6" strokeLinecap="round" />
          </g>
          {/* Black (-) cap */}
          <g>
            <path d="M 33 44 L 38 47 L 38 51 L 33 48 Z" fill="#18181B" stroke="#CBD5E1" strokeWidth="0.8" />
            <path d="M 34 31 L 34 43 C 34 48 52 48 52 43 L 52 31 Z" fill="#27272A" stroke="#CBD5E1" strokeWidth="1" />
            <ellipse cx="43" cy="31" rx="9" ry="4.5" fill="#3F3F46" stroke="#E2E8F0" strokeWidth="1" />
            <line x1="39.5" y1="31" x2="46.5" y2="31" stroke="#F8FAFC" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        </g>
      )}

      {meta.type === 'OEIL_MAGIQUE' && (
        <g>
          {/* Clear angled optical prism stem */}
          <polygon points="27,36 37,36 36,54 31,57 28,53" fill="#BAE6FD" fillOpacity="0.45" stroke="#7DD3FC" strokeWidth="1.1" strokeLinejoin="round" />
          <line x1="31" y1="38" x2="31" y2="56" stroke="#E0F2FE" strokeWidth="1" opacity="0.8" />
          {/* Threaded collar */}
          <rect x="24" y="27" width="16" height="9" rx="2" fill="#334155" stroke="#94A3B8" strokeWidth="1" />
          <line x1="25" y1="30" x2="39" y2="30" stroke="#94A3B8" strokeWidth="0.8" />
          <line x1="25" y1="33" x2="39" y2="33" stroke="#94A3B8" strokeWidth="0.8" />
          {/* Hex flange top with green bullseye lens */}
          <polygon points="19,21 26,15 38,15 45,21 38,27 26,27" fill="#1F2937" stroke="#CBD5E1" strokeWidth="1.1" strokeLinejoin="round" />
          <ellipse cx="32" cy="21" rx="8.5" ry="4.5" fill="#064E3B" stroke="#34D399" strokeWidth="1.1" />
          <ellipse cx="32" cy="21" rx="4.5" ry="2.4" fill="#10B981" />
          <ellipse cx="31" cy="20.4" rx="1.6" ry="0.9" fill="#D1FAE5" />
        </g>
      )}

      {meta.type === 'ETIQUETTE' && (
        <g>
          {/* Stacked battery labels */}
          <polygon points="9,34 33,21 53,31 29,44" fill="#94A3B8" stroke="#E2E8F0" strokeWidth="0.8" />
          <polygon points="9,30 33,17 53,27 29,40" fill="#CBD5E1" stroke="#F8FAFC" strokeWidth="0.8" />
          <polygon points="9,26 33,13 53,23 29,36" fill="#F8FAFC" stroke="#64748B" strokeWidth="1" />
          <line x1="17" y1="26" x2="33" y2="18" stroke="#DC2626" strokeWidth="2.2" />
          <line x1="23" y1="29" x2="39" y2="21" stroke="#1E293B" strokeWidth="1.4" />
          {/* Circular flame-arrestor discs (pastilles) */}
          <ellipse cx="36" cy="48" rx="8" ry="4.2" fill="#CBD5E1" stroke="#64748B" strokeWidth="0.9" />
          <ellipse cx="36" cy="46.5" rx="8" ry="4.2" fill="#F1F5F9" stroke="#64748B" strokeWidth="0.8" />
          <ellipse cx="48" cy="42" rx="6.5" ry="3.4" fill="#94A3B8" stroke="#E2E8F0" strokeWidth="0.9" />
          <ellipse cx="48" cy="40.8" rx="6.5" ry="3.4" fill="#E2E8F0" stroke="#64748B" strokeWidth="0.8" />
        </g>
      )}

      {meta.type === 'GENERIC' && (
        <g>
          <polygon points="12,24 32,35 32,53 12,42" fill={c.left} stroke={c.stroke} strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="32,35 52,24 52,42 32,53" fill={c.right} stroke={c.stroke} strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="12,24 32,13 52,24 32,35" fill={c.top} stroke={c.stroke} strokeWidth="1.1" strokeLinejoin="round" />
        </g>
      )}
    </svg>
  );
});
