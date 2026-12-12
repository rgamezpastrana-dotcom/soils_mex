import { useMemo, useState } from 'react';
import {
  USDA_CLASSES,
  classifyUsdaTexture,
  ternaryToSvg,
  type UsdaClassDefinition,
} from '../lib/usdaTexture';
import type { SampleRecord } from '../types/soil';

interface UsdaTriangleProps {
  clay: number | null;
  silt: number | null;
  sand: number | null;
  samples?: SampleRecord[];
  activeSampleId?: string | null;
  showAllSamples?: boolean;
  onSelectSample?: (sample: SampleRecord) => void;
}

const SVG_W = 500;
const SVG_H = 445;
const SIDE = 360;
const ORIGIN_X = (SVG_W - SIDE) / 2; // 70
const TRI_H = (Math.sqrt(3) / 2) * SIDE; // ~311.77
const BOTTOM_Y = 382;
const TOP_Y = BOTTOM_Y - TRI_H;

const TICKS = [10, 20, 30, 40, 50, 60, 70, 80, 90];

export function UsdaTriangle({
  clay,
  silt,
  sand,
  samples = [],
  activeSampleId = null,
  showAllSamples = false,
  onSelectSample,
}: UsdaTriangleProps) {
  const [hoveredClass, setHoveredClass] = useState<UsdaClassDefinition | null>(null);

  const hasPoint = clay !== null && silt !== null && sand !== null;

  const activeClass = useMemo(() => {
    if (!hasPoint) return null;
    return classifyUsdaTexture(clay, silt, sand);
  }, [hasPoint, clay, silt, sand]);

  const activePoint = useMemo(() => {
    if (!hasPoint) return null;
    return ternaryToSvg(clay, silt, sand, ORIGIN_X, BOTTOM_Y, SIDE);
  }, [hasPoint, clay, silt, sand]);

  const projections = useMemo(() => {
    if (!hasPoint || !activePoint) return null;
    const clayAxis = ternaryToSvg(clay, 0, 100 - clay, ORIGIN_X, BOTTOM_Y, SIDE);
    const siltAxis = ternaryToSvg(100 - silt, silt, 0, ORIGIN_X, BOTTOM_Y, SIDE);
    const sandAxis = ternaryToSvg(0, 100 - sand, sand, ORIGIN_X, BOTTOM_Y, SIDE);
    return { clayAxis, siltAxis, sandAxis };
  }, [hasPoint, activePoint, clay, silt, sand]);

  const polygons = useMemo(() => {
    return USDA_CLASSES.map((cls) => {
      const pts = cls.vertices
        .map(([c, si, sa]) => {
          const p = ternaryToSvg(c, si, sa, ORIGIN_X, BOTTOM_Y, SIDE);
          return `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
        })
        .join(' ');
      const label = ternaryToSvg(
        cls.labelPos[0],
        cls.labelPos[1],
        cls.labelPos[2],
        ORIGIN_X,
        BOTTOM_Y,
        SIDE,
      );
      return { cls, pts, label };
    });
  }, []);

  const inspectedClass = hoveredClass ?? activeClass;

  const topVertex = { x: ORIGIN_X + SIDE / 2, y: TOP_Y };
  const bottomLeft = { x: ORIGIN_X, y: BOTTOM_Y };
  const bottomRight = { x: ORIGIN_X + SIDE, y: BOTTOM_Y };

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 text-xs">
        <span className="font-medium text-slate-700">
          {hoveredClass
            ? `Clase inspeccionada: ${hoveredClass.nameEs}`
            : activeClass
              ? `Clase predominante: ${activeClass.nameEs}`
              : 'Triángulo Textural USDA (12 clases)'}
        </span>
        <span className="font-mono text-[11px] text-slate-500">
          {inspectedClass ? `${inspectedClass.groupEs} · ${inspectedClass.nameEn}` : 'NRCS / USDA'}
        </span>
      </div>

      <div className="relative w-full pt-1">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label="Triángulo de texturas del suelo USDA con clasificación de arcilla, limo y arena"
        >
          <defs>
            <clipPath id="usda-triangle-clip">
              <polygon
                points={`${topVertex.x},${topVertex.y} ${bottomLeft.x},${bottomLeft.y} ${bottomRight.x},${bottomRight.y}`}
              />
            </clipPath>
          </defs>

          {/* 12 USDA Polygons */}
          <g clipPath="url(#usda-triangle-clip)">
            {polygons.map(({ cls, pts }) => {
              const isActive = activeClass?.id === cls.id;
              const isHovered = hoveredClass?.id === cls.id;
              return (
                <polygon
                  key={cls.id}
                  points={pts}
                  fill={isActive ? cls.activeFill : cls.fill}
                  fillOpacity={isActive ? 0.24 : isHovered ? 0.85 : 0.45}
                  stroke={isActive ? cls.activeFill : '#64748B'}
                  strokeWidth={isActive ? 1.8 : 0.9}
                  strokeLinejoin="round"
                  className="transition-colors duration-150 cursor-pointer"
                  onMouseEnter={() => setHoveredClass(cls)}
                  onMouseLeave={() => setHoveredClass(null)}
                />
              );
            })}

            {/* Subtle 10% internal ternary grid lines */}
            <g className="pointer-events-none" stroke="#94A3B8" strokeWidth="0.45" strokeOpacity="0.45">
              {TICKS.map((t) => {
                // Constant Clay (horizontal)
                const c1 = ternaryToSvg(t, 0, 100 - t, ORIGIN_X, BOTTOM_Y, SIDE);
                const c2 = ternaryToSvg(t, 100 - t, 0, ORIGIN_X, BOTTOM_Y, SIDE);
                // Constant Silt (parallel to left edge)
                const si1 = ternaryToSvg(100 - t, t, 0, ORIGIN_X, BOTTOM_Y, SIDE);
                const si2 = ternaryToSvg(0, t, 100 - t, ORIGIN_X, BOTTOM_Y, SIDE);
                // Constant Sand (parallel to right edge)
                const sa1 = ternaryToSvg(100 - t, 0, t, ORIGIN_X, BOTTOM_Y, SIDE);
                const sa2 = ternaryToSvg(0, 100 - t, t, ORIGIN_X, BOTTOM_Y, SIDE);
                return (
                  <g key={t}>
                    <line x1={c1.x} y1={c1.y} x2={c2.x} y2={c2.y} />
                    <line x1={si1.x} y1={si1.y} x2={si2.x} y2={si2.y} />
                    <line x1={sa1.x} y1={sa1.y} x2={sa2.x} y2={sa2.y} />
                  </g>
                );
              })}
            </g>

            {/* Re-draw crisp active polygon border above grid */}
            {activeClass &&
              polygons
                .filter((p) => p.cls.id === activeClass.id)
                .map(({ cls, pts }) => (
                  <polygon
                    key={`active-border-${cls.id}`}
                    points={pts}
                    fill="none"
                    stroke="#0E7490"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    className="pointer-events-none"
                  />
                ))}
          </g>

          {/* Outer triangle frame */}
          <polygon
            points={`${topVertex.x},${topVertex.y} ${bottomLeft.x},${bottomLeft.y} ${bottomRight.x},${bottomRight.y}`}
            fill="none"
            stroke="#0F172A"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />

          {/* Axis ticks and numeric labels */}
          <g className="font-mono" fontSize="9.5" fill="#475569">
            {TICKS.map((t) => {
              // Left axis (% Arcilla, bottom-left -> top)
              const leftPt = ternaryToSvg(t, 0, 100 - t, ORIGIN_X, BOTTOM_Y, SIDE);
              // Right axis (% Limo, top -> bottom-right)
              const rightPt = ternaryToSvg(100 - t, t, 0, ORIGIN_X, BOTTOM_Y, SIDE);
              // Bottom axis (% Arena, bottom-right -> bottom-left)
              const bottomPt = ternaryToSvg(0, 100 - t, t, ORIGIN_X, BOTTOM_Y, SIDE);

              return (
                <g key={`tick-${t}`}>
                  {/* Clay tick (left) */}
                  <line
                    x1={leftPt.x}
                    y1={leftPt.y}
                    x2={leftPt.x - 6}
                    y2={leftPt.y}
                    stroke="#334155"
                    strokeWidth="1"
                  />
                  <text x={leftPt.x - 10} y={leftPt.y + 3.2} textAnchor="end">
                    {t}
                  </text>

                  {/* Silt tick (right) */}
                  <line
                    x1={rightPt.x}
                    y1={rightPt.y}
                    x2={rightPt.x + 5}
                    y2={rightPt.y - 2.8}
                    stroke="#334155"
                    strokeWidth="1"
                  />
                  <text x={rightPt.x + 9} y={rightPt.y - 1} textAnchor="start">
                    {t}
                  </text>

                  {/* Sand tick (bottom) */}
                  <line
                    x1={bottomPt.x}
                    y1={bottomPt.y}
                    x2={bottomPt.x + 3}
                    y2={bottomPt.y + 6}
                    stroke="#334155"
                    strokeWidth="1"
                  />
                  <text x={bottomPt.x + 4} y={bottomPt.y + 17} textAnchor="middle">
                    {t}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Vertex 0 / 100 markers & axis titles */}
          <g className="font-sans" fontSize="11.5" fontWeight="600" fill="#0F172A">
            {/* Left axis title: % Arcilla */}
            <text
              x={ORIGIN_X + SIDE * 0.25 - 48}
              y={BOTTOM_Y - TRI_H * 0.5}
              textAnchor="middle"
              transform={`rotate(-60, ${ORIGIN_X + SIDE * 0.25 - 48}, ${BOTTOM_Y - TRI_H * 0.5})`}
              fill="#92400E"
            >
              Arcilla (%) →
            </text>

            {/* Right axis title: % Limo */}
            <text
              x={ORIGIN_X + SIDE * 0.75 + 48}
              y={BOTTOM_Y - TRI_H * 0.5}
              textAnchor="middle"
              transform={`rotate(60, ${ORIGIN_X + SIDE * 0.75 + 48}, ${BOTTOM_Y - TRI_H * 0.5})`}
              fill="#0F766E"
            >
              Limo (%) →
            </text>

            {/* Bottom axis title: % Arena */}
            <text x={ORIGIN_X + SIDE / 2} y={BOTTOM_Y + 40} textAnchor="middle" fill="#A16207">
              ← Arena (%)
            </text>
          </g>

          {/* Corner extreme labels */}
          <g className="font-mono" fontSize="9.5" fill="#64748B">
            <text x={topVertex.x} y={topVertex.y - 10} textAnchor="middle">
              100% Arcilla
            </text>
            <text x={bottomLeft.x - 4} y={bottomLeft.y + 28} textAnchor="middle">
              100% Arena
            </text>
            <text x={bottomRight.x + 4} y={bottomRight.y + 28} textAnchor="middle">
              100% Limo
            </text>
          </g>

          {/* Region labels */}
          <g className="pointer-events-none">
            {polygons.map(({ cls, label }) => {
              const isActive = activeClass?.id === cls.id;
              const compact = cls.id === 'silt' || cls.id === 'sand' || cls.id === 'loamy_sand';
              return (
                <text
                  key={`label-${cls.id}`}
                  x={label.x}
                  y={label.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={compact ? '7.8' : '8.8'}
                  fontWeight={isActive ? '700' : '500'}
                  fill={isActive ? '#0F172A' : '#334155'}
                  style={{
                    paintOrder: 'stroke',
                    stroke: '#FFFFFF',
                    strokeWidth: isActive ? 3 : 2,
                    strokeLinejoin: 'round',
                  }}
                >
                  {cls.shortEs}
                </text>
              );
            })}
          </g>

          {/* Historical comparison samples (optional) */}
          {showAllSamples &&
            samples.map((sample) => {
              if (sample.id === activeSampleId) return null;
              const pt = ternaryToSvg(
                sample.composition.clay,
                sample.composition.silt,
                sample.composition.sand,
                ORIGIN_X,
                BOTTOM_Y,
                SIDE,
              );
              return (
                <g
                  key={sample.id}
                  className="cursor-pointer"
                  onClick={() => onSelectSample?.(sample)}
                >
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={5.5}
                    fill="#FFFFFF"
                    stroke="#475569"
                    strokeWidth="1.5"
                  />
                  <text
                    x={pt.x}
                    y={pt.y + 0.5}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize="7"
                    fontWeight="600"
                    className="font-mono"
                    fill="#0F172A"
                  >
                    {sample.index}
                  </text>
                </g>
              );
            })}

          {/* Calibrated projection lines from active sample point to all 3 axes */}
          {activePoint && projections && (
            <g className="pointer-events-none">
              {/* Clay projection (horizontal left) */}
              <line
                x1={activePoint.x}
                y1={activePoint.y}
                x2={projections.clayAxis.x}
                y2={projections.clayAxis.y}
                stroke="#B45309"
                strokeWidth="1.35"
                strokeDasharray="4 3"
              />
              <circle cx={projections.clayAxis.x} cy={projections.clayAxis.y} r="3" fill="#B45309" />

              {/* Silt projection (up-right parallel to left edge) */}
              <line
                x1={activePoint.x}
                y1={activePoint.y}
                x2={projections.siltAxis.x}
                y2={projections.siltAxis.y}
                stroke="#0F766E"
                strokeWidth="1.35"
                strokeDasharray="4 3"
              />
              <circle cx={projections.siltAxis.x} cy={projections.siltAxis.y} r="3" fill="#0F766E" />

              {/* Sand projection (down-right parallel to right edge) */}
              <line
                x1={activePoint.x}
                y1={activePoint.y}
                x2={projections.sandAxis.x}
                y2={projections.sandAxis.y}
                stroke="#CA8A04"
                strokeWidth="1.35"
                strokeDasharray="4 3"
              />
              <circle cx={projections.sandAxis.x} cy={projections.sandAxis.y} r="3" fill="#CA8A04" />

              {/* Active Sample Point Crosshair Marker */}
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="9"
                fill="#0E7490"
                fillOpacity="0.18"
                stroke="#0E7490"
                strokeWidth="1.2"
              />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="4.5"
                fill="#0E7490"
                stroke="#FFFFFF"
                strokeWidth="1.8"
              />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
