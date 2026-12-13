import { Download, Loader2, X } from 'lucide-react';
import type { MapExportConfig } from '../lib/exportMapPng';

interface MapExportModalProps {
  open: boolean;
  config: MapExportConfig;
  isExporting: boolean;
  error: string | null;
  sampleCount: number;
  activeLayerLabel: string;
  onChangeConfig: (next: MapExportConfig) => void;
  onExport: () => void;
  onClose: () => void;
}

const ELEMENT_TOGGLES: Array<{
  key: keyof Pick<
    MapExportConfig,
    'showLegend' | 'showCoordinates' | 'showScaleBar' | 'showNorthArrow' | 'showSamples' | 'showTitle'
  >;
  label: string;
  description: string;
}> = [
  {
    key: 'showLegend',
    label: 'Simbología (Leyenda)',
    description: 'Escala cromática ISRIC SoilGrids, referencias de puntos muestreados y datum.',
  },
  {
    key: 'showCoordinates',
    label: 'Marcas de coordenadas (WGS84)',
    description: 'Retícula y marcas de latitud/longitud en los cuatro bordes del mapa.',
  },
  {
    key: 'showScaleBar',
    label: 'Escala gráfica',
    description: 'Barra métrica calibrada a la latitud actual y relación de escala.',
  },
  {
    key: 'showNorthArrow',
    label: 'Rosa de los vientos',
    description: 'Indicador cartográfico de los puntos cardinales (N, S, E, O).',
  },
  {
    key: 'showSamples',
    label: 'Puntos muestreados',
    description: 'Marcadores numerados de los sitios analizados sobre el mapa.',
  },
  {
    key: 'showTitle',
    label: 'Título y encabezado',
    description: 'Título superior personalizable, capa activa y fecha de generación.',
  },
];

export function MapExportModal({
  open,
  config,
  isExporting,
  error,
  sampleCount,
  activeLayerLabel,
  onChangeConfig,
  onExport,
  onClose,
}: MapExportModalProps) {
  if (!open) return null;

  const toggle = (
    key: keyof Pick<
      MapExportConfig,
      'showLegend' | 'showCoordinates' | 'showScaleBar' | 'showNorthArrow' | 'showSamples' | 'showTitle'
    >,
  ) => {
    onChangeConfig({ ...config, [key]: !config[key] });
  };

  const setAllElements = (enabled: boolean) => {
    onChangeConfig({
      ...config,
      showLegend: enabled,
      showCoordinates: enabled,
      showScaleBar: enabled,
      showNorthArrow: enabled,
      showSamples: enabled,
      showTitle: enabled,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="map-export-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 id="map-export-title" className="text-base font-semibold text-slate-900">
              Descargar mapa cartográfico (PNG)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeLayerLabel} · {sampleCount}{' '}
              {sampleCount === 1 ? 'punto registrado' : 'puntos registrados'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            aria-label="Cerrar configuración de descarga del mapa"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 overflow-y-auto space-y-4">
          {/* Custom title input */}
          {config.showTitle && (
            <div>
              <label
                htmlFor="map-export-custom-title"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Título en el mapa
              </label>
              <input
                id="map-export-custom-title"
                type="text"
                value={config.customTitle}
                onChange={(e) => onChangeConfig({ ...config, customTitle: e.target.value })}
                placeholder="MAPA DIGITAL DE PROPIEDADES DEL SUELO"
                className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:border-cyan-700"
              />
            </div>
          )}

          {/* Toggleable cartographic elements */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Elementos cartográficos a incluir
              </span>
              <div className="flex items-center gap-3 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAllElements(true)}
                  className="text-cyan-800 hover:text-cyan-950 font-medium cursor-pointer"
                >
                  Todos
                </button>
                <span className="text-slate-300" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setAllElements(false)}
                  className="text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
                >
                  Solo mapa
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
              {ELEMENT_TOGGLES.map((item) => (
                <label
                  key={item.key}
                  className="flex items-start gap-3 px-3.5 py-2.5 bg-white hover:bg-slate-50 cursor-pointer select-none transition-colors"
                >
                  <input
                    type="checkbox"
                    checked={config[item.key]}
                    onChange={() => toggle(item.key)}
                    className="mt-0.5 rounded border-slate-300 accent-cyan-700 cursor-pointer"
                  />
                  <span className="min-w-0">
                    <span className="block text-xs font-medium text-slate-900">{item.label}</span>
                    <span className="block text-[11px] text-slate-500">{item.description}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-800">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isExporting}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 hover:text-slate-950 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onExport}
            disabled={isExporting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-md transition-colors cursor-pointer"
          >
            {isExporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{isExporting ? 'Generando mapa...' : 'Descargar PNG'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
