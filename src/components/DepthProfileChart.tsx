import { classifyUsdaTexture } from '../lib/usdaTexture';
import { SOIL_DEPTHS, type DepthCode, type SoilComposition } from '../types/soil';

interface DepthProfileChartProps {
  horizons: SoilComposition[];
  activeDepth: DepthCode;
  isLoading: boolean;
  onSelectDepth: (depth: DepthCode) => void;
}

export function DepthProfileChart({
  horizons,
  activeDepth,
  isLoading,
  onSelectDepth,
}: DepthProfileChartProps) {
  const byDepth = new Map(horizons.map((h) => [h.depth, h]));

  if (isLoading && horizons.length === 0) {
    return (
      <div className="space-y-2 py-2">
        {SOIL_DEPTHS.map((d) => (
          <div key={d.code} className="flex items-center gap-3 animate-pulse">
            <div className="w-16 h-4 bg-slate-200 rounded" />
            <div className="flex-1 h-6 bg-slate-100 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (horizons.length === 0) {
    return (
      <p className="text-xs text-slate-500 py-3">
        Selecciona un punto dentro de México para visualizar el perfil vertical de 0 a 200 cm.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {/* Legend row */}
      <div className="flex items-center justify-between text-[11px] text-slate-600 pb-1">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#B45309]" />
            Arcilla
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#0F766E]" />
            Limo
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#CA8A04]" />
            Arena
          </span>
        </div>
        <span className="text-slate-400">Clic en horizonte para inspeccionar</span>
      </div>

      {/* 6 Depth Rows */}
      <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden bg-white">
        {SOIL_DEPTHS.map((meta) => {
          const item = byDepth.get(meta.code);
          const isSelected = activeDepth === meta.code;
          const cls = item ? classifyUsdaTexture(item.clay, item.silt, item.sand) : null;

          return (
            <button
              key={meta.code}
              type="button"
              onClick={() => onSelectDepth(meta.code)}
              className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer ${
                isSelected ? 'bg-cyan-50/70' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isSelected ? 'font-semibold text-cyan-900' : 'font-medium text-slate-700'
                    }`}
                  >
                    {meta.label}
                  </span>
                  {cls && (
                    <>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs font-medium text-slate-800 truncate">
                        {cls.nameEs}
                      </span>
                    </>
                  )}
                </div>
                {item ? (
                  <div className="font-mono text-[11px] tabular-nums text-slate-600 shrink-0">
                    <span className="text-[#92400E]">{item.clay.toFixed(1)}%</span>
                    <span className="mx-1 text-slate-300">/</span>
                    <span className="text-[#0F766E]">{item.silt.toFixed(1)}%</span>
                    <span className="mx-1 text-slate-300">/</span>
                    <span className="text-[#A16207]">{item.sand.toFixed(1)}%</span>
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400">Sin dato</span>
                )}
              </div>

              {item && (
                <div className="flex h-2.5 w-full rounded-xs overflow-hidden bg-slate-100">
                  <div
                    style={{ width: `${item.clay}%` }}
                    className="bg-[#B45309] transition-all duration-200"
                    title={`Arcilla: ${item.clay.toFixed(1)}%`}
                  />
                  <div
                    style={{ width: `${item.silt}%` }}
                    className="bg-[#0F766E] transition-all duration-200"
                    title={`Limo: ${item.silt.toFixed(1)}%`}
                  />
                  <div
                    style={{ width: `${item.sand}%` }}
                    className="bg-[#CA8A04] transition-all duration-200"
                    title={`Arena: ${item.sand.toFixed(1)}%`}
                  />
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
