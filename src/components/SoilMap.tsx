import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Compass, ImageDown, Layers, LocateFixed, MapPin, Navigation } from 'lucide-react';
import { exportCartographicMapPng, type MapExportConfig } from '../lib/exportMapPng';
import {
  buildSoilGridsLegendUrl,
  buildSoilGridsSldBody,
  getSoilColorRamp,
  getSoilGridsWmsBaseUrl,
  getSoilGridsWmsLayerName,
} from '../lib/soilgridsClient';
import type { BasemapMode, DepthCode, SampleRecord, WmsOverlayMode } from '../types/soil';
import { MapExportModal } from './MapExportModal';

interface SoilMapProps {
  selectedCoords: { lat: number; lng: number } | null;
  depth: DepthCode;
  samples: SampleRecord[];
  activeSampleId: string | null;
  isLoading: boolean;
  onSelectPoint: (lat: number, lng: number, presetLabel?: string) => void;
  onSelectSample: (sample: SampleRecord) => void;
}

const INITIAL_MAP_CENTER: [number, number] = [19.0305, -97.2681];

const BASEMAP_CONFIG: Record<
  BasemapMode,
  { label: string; url: string; referenceUrl?: string; attribution: string; maxZoom: number }
> = {
  carto: {
    label: 'Cartográfico',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    referenceUrl:
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri, HERE, Garmin, OpenStreetMap · ISRIC SoilGrids v2.0',
    maxZoom: 16,
  },
  satellite: {
    label: 'Satélite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri World Imagery · ISRIC SoilGrids v2.0',
    maxZoom: 18,
  },
  topo: {
    label: 'Relieve',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri World Topo Map · ISRIC SoilGrids v2.0',
    maxZoom: 18,
  },
};

const OVERLAY_LABELS: Record<WmsOverlayMode, string> = {
  none: 'Sin capa raster',
  clay: 'Arcilla (SoilGrids)',
  sand: 'Arena (SoilGrids)',
  silt: 'Limo (SoilGrids)',
  edaphology: 'Edafología WRB (ISRIC)',
};

export function SoilMap({
  selectedCoords,
  depth,
  samples,
  activeSampleId,
  isLoading,
  onSelectPoint,
  onSelectSample,
}: SoilMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const refLayerRef = useRef<L.TileLayer | null>(null);
  const wmsLayerRef = useRef<L.TileLayer.WMS | null>(null);
  const activeMarkerRef = useRef<L.Marker | null>(null);
  const historyLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectPointRef = useRef(onSelectPoint);

  const [basemap, setBasemap] = useState<BasemapMode>('carto');
  const [wmsOverlay, setWmsOverlay] = useState<WmsOverlayMode>('clay');
  const [wmsOpacity, setWmsOpacity] = useState<number>(0.68);
  const [hoverCoords, setHoverCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [coordInput, setCoordInput] = useState('');
  const [coordError, setCoordError] = useState<string | null>(null);
  const [controlsOpen, setControlsOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [isExportingMap, setIsExportingMap] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportConfig, setExportConfig] = useState<MapExportConfig>({
    showTitle: true,
    customTitle: 'MAPA DIGITAL DE PROPIEDADES DEL SUELO',
    showLegend: true,
    showCoordinates: true,
    showScaleBar: true,
    showNorthArrow: true,
    showSamples: true,
  });

  useEffect(() => {
    onSelectPointRef.current = onSelectPoint;
  }, [onSelectPoint]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: INITIAL_MAP_CENTER,
      zoom: 10,
      minZoom: 4,
      maxZoom: 17,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    historyLayerRef.current = L.layerGroup().addTo(map);

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setHoverCoords({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    map.on('mouseout', () => {
      setHoverCoords(null);
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      onSelectPointRef.current(
        Number(e.latlng.lat.toFixed(5)),
        Number(e.latlng.lng.toFixed(5)),
      );
    });

    mapRef.current = map;

    const rafId = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });

    const containerEl = mapContainerRef.current;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && containerEl
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    if (resizeObserver && containerEl) {
      resizeObserver.observe(containerEl);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update basemap layer and optional crisp label overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }
    if (refLayerRef.current) {
      map.removeLayer(refLayerRef.current);
      refLayerRef.current = null;
    }

    const cfg = BASEMAP_CONFIG[basemap];
    baseLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
      zIndex: 1,
    }).addTo(map);
    baseLayerRef.current.bringToBack();

    if (cfg.referenceUrl) {
      refLayerRef.current = L.tileLayer(cfg.referenceUrl, {
        maxZoom: cfg.maxZoom,
        zIndex: 250,
        opacity: 0.9,
      }).addTo(map);
    }
  }, [basemap]);

  // Update live ISRIC SoilGrids WMS overlay layer directly over HTTPS
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (wmsLayerRef.current) {
      map.removeLayer(wmsLayerRef.current);
      wmsLayerRef.current = null;
    }

    const wmsBaseUrl = getSoilGridsWmsBaseUrl(wmsOverlay);
    const layerName = getSoilGridsWmsLayerName(wmsOverlay, depth);
    if (!wmsBaseUrl || !layerName) return;

    const sldBody = buildSoilGridsSldBody(wmsOverlay, depth);
    const wmsOptions: L.WMSOptions & { SLD_BODY?: string } = {
      layers: layerName,
      format: 'image/png',
      transparent: true,
      version: '1.1.1',
      opacity: wmsOpacity,
      zIndex: 200,
      crossOrigin: 'anonymous',
      attribution: 'ISRIC SoilGrids v2.0',
    };
    if (sldBody) {
      wmsOptions.SLD_BODY = sldBody;
    }

    const wms = L.tileLayer.wms(wmsBaseUrl, wmsOptions);

    wms.addTo(map);
    wmsLayerRef.current = wms;
  }, [wmsOverlay, depth]);

  // Adjust WMS opacity without rebuilding tiles
  useEffect(() => {
    if (wmsLayerRef.current) {
      wmsLayerRef.current.setOpacity(wmsOpacity);
    }
  }, [wmsOpacity]);

  // Render active crosshair marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (activeMarkerRef.current) {
      map.removeLayer(activeMarkerRef.current);
      activeMarkerRef.current = null;
    }

    if (!selectedCoords) return;

    const icon = L.divIcon({
      className: 'edafologia-active-pin',
      html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
        <div style="width:24px;height:24px;border-radius:9999px;border:2px solid #0E7490;background:rgba(14,116,144,0.18);"></div>
        <div style="position:absolute;width:8px;height:8px;border-radius:9999px;background:#0E7490;border:2px solid #FFFFFF;box-shadow:0 1px 3px rgba(15,23,42,0.45);"></div>
      </div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    activeMarkerRef.current = L.marker([selectedCoords.lat, selectedCoords.lng], {
      icon,
      zIndexOffset: 500,
    }).addTo(map);
  }, [selectedCoords]);

  // Render saved historical sample pins
  useEffect(() => {
    const group = historyLayerRef.current;
    if (!group) return;
    group.clearLayers();

    samples.forEach((sample) => {
      if (sample.id === activeSampleId) return;

      const idxLabel = Number.isInteger(sample.index) ? String(sample.index) : '';
      const icon = L.divIcon({
        className: 'edafologia-sample-pin',
        html: `<div style="width:22px;height:22px;border-radius:9999px;background:#FFFFFF;border:1.5px solid #334155;color:#0F172A;font-family:'IBM Plex Mono',monospace;font-size:10px;font-weight:600;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 2px rgba(15,23,42,0.25);">${idxLabel}</div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });

      const marker = L.marker([sample.lat, sample.lng], { icon });
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        onSelectSample(sample);
      });
      marker.addTo(group);
    });
  }, [samples, activeSampleId, onSelectSample]);

  const handleResetMexicoView = () => {
    mapRef.current?.flyTo([23.6345, -102.5528], 5, { duration: 0.6 });
  };

  const handleCoordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCoordError(null);
    const cleaned = coordInput.trim().replace(/[°'"]/g, '');
    const parts = cleaned.split(/[\s,;]+/).filter(Boolean);
    if (parts.length !== 2) {
      setCoordError('Ingresa latitud y longitud separadas por coma (ej. 20.55, -101.20)');
      return;
    }
    const lat = Number(parts[0]);
    const lng = Number(parts[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setCoordError('Coordenadas fuera de rango válido.');
      return;
    }
    mapRef.current?.flyTo([lat, lng], 10, { duration: 0.7 });
    onSelectPoint(Number(lat.toFixed(5)), Number(lng.toFixed(5)));
  };

  const activeWmsLayerName = getSoilGridsWmsLayerName(wmsOverlay, depth);
  const activeColorRamp = getSoilColorRamp(wmsOverlay);
  const activeLegendUrl = activeColorRamp ? null : buildSoilGridsLegendUrl(wmsOverlay, depth);

  const handleExportMap = async () => {
    const map = mapRef.current;
    if (!map || isExportingMap) return;

    setIsExportingMap(true);
    setExportError(null);
    try {
      const b = map.getBounds();
      const c = map.getCenter();
      const baseCfg = BASEMAP_CONFIG[basemap];

      await exportCartographicMapPng({
        bounds: {
          south: b.getSouth(),
          west: b.getWest(),
          north: b.getNorth(),
          east: b.getEast(),
        },
        center: {
          lat: c.lat,
          lng: c.lng,
        },
        basemap,
        basemapUrl: baseCfg.url,
        referenceUrl: baseCfg.referenceUrl,
        basemapMaxZoom: baseCfg.maxZoom,
        wmsOverlay,
        wmsLayerName: activeWmsLayerName,
        wmsLayerTitle: OVERLAY_LABELS[wmsOverlay],
        wmsOpacity,
        depth,
        samples,
        activeSampleId,
        selectedCoords,
        config: exportConfig,
      });

      setExportModalOpen(false);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'No fue posible generar la imagen PNG del mapa.',
      );
    } finally {
      setIsExportingMap(false);
    }
  };

  return (
    <div className="relative w-full h-full flex-1 bg-[#EEF2F6] overflow-hidden">
      {/* Interactive Leaflet Map Canvas */}
      <div ref={mapContainerRef} className="absolute inset-0 z-0" />

      {/* Top-Left Coordinate Input & Full-Mexico View Button */}
      <div className="absolute top-3 left-3 z-[400] flex flex-col gap-1.5 max-w-[calc(100%-8.75rem)] sm:max-w-[360px]">
        <div className="flex items-center gap-1.5">
          <form
            onSubmit={handleCoordSubmit}
            className="flex items-center min-w-0 flex-1 sm:flex-initial bg-white/95 border border-slate-300 rounded-md shadow-xs overflow-hidden"
          >
            <span className="pl-2 text-slate-400 shrink-0" aria-hidden="true">
              <Compass className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </span>
            <input
              type="text"
              value={coordInput}
              onChange={(e) => {
                setCoordInput(e.target.value);
                if (coordError) setCoordError(null);
              }}
              placeholder="Lat, Lon (19.03, -97.27)"
              aria-label="Ingresar coordenadas latitud y longitud"
              className="w-full min-w-0 sm:w-48 px-2 py-2 text-xs font-mono text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
            />
            <button
              type="submit"
              className="px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-100 border-l border-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ir
            </button>
          </form>

          <button
            type="button"
            onClick={handleResetMexicoView}
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-2 bg-white/95 border border-slate-300 rounded-md text-xs font-medium text-slate-700 hover:text-slate-950 hover:bg-slate-50 shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
            title="Alejar para ver todo México"
          >
            <LocateFixed className="w-3.5 h-3.5 text-cyan-700" />
            <span className="hidden sm:inline">México</span>
          </button>
        </div>

        {coordError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 text-[11px] px-2.5 py-1.5 rounded-md">
            {coordError}
          </div>
        )}
      </div>

      {/* Top-Right Export Map & CONABIO WMS Layer Controls */}
      <div className="absolute top-3 right-3 z-[400] flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setExportError(null);
              setExportModalOpen(true);
            }}
            title="Descargar mapa en PNG con simbología, coordenadas, escala y rosa de los vientos"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 bg-white/95 border border-slate-300 rounded-md text-xs font-medium text-slate-800 hover:bg-slate-50 shadow-xs whitespace-nowrap cursor-pointer"
          >
            <ImageDown className="w-3.5 h-3.5 text-cyan-700" />
            <span className="hidden sm:inline">Descargar mapa</span>
          </button>

          <button
            type="button"
            onClick={() => setControlsOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 bg-white/95 border border-slate-300 rounded-md text-xs font-medium text-slate-800 hover:bg-slate-50 shadow-xs whitespace-nowrap cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-cyan-700" />
            <span className="sm:hidden">Capas</span>
            <span className="hidden sm:inline">Capas SoilGrids</span>
          </button>
        </div>

        {controlsOpen && (
          <div className="w-60 bg-white/95 border border-slate-200 rounded-md p-3 shadow-xs space-y-3 text-xs">
            {/* Basemap Switcher */}
            <div>
              <div className="text-[11px] font-medium text-slate-500 mb-1.5">Mapa base</div>
              <div className="grid grid-cols-3 gap-1 p-0.5 bg-slate-100 rounded">
                {(['carto', 'satellite', 'topo'] as BasemapMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setBasemap(mode)}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                      basemap === mode
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {BASEMAP_CONFIG[mode].label}
                  </button>
                ))}
              </div>
            </div>

            {/* ISRIC SoilGrids WMS Raster Overlay */}
            <div className="pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-medium text-slate-500">
                  Capa WMS ISRIC SoilGrids
                </span>
              </div>
              <div className="space-y-1">
                {(['clay', 'sand', 'silt', 'edaphology', 'none'] as WmsOverlayMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setWmsOverlay(mode)}
                    className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-left text-[11px] transition-colors cursor-pointer ${
                      wmsOverlay === mode
                        ? 'bg-cyan-50 text-cyan-950 font-semibold border border-cyan-200'
                        : 'text-slate-700 hover:bg-slate-50 border border-transparent'
                    }`}
                  >
                    <span>{OVERLAY_LABELS[mode]}</span>
                    {wmsOverlay === mode && (
                      <span className="font-mono text-[10px] text-cyan-800">Activa</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Opacity slider + Live SoilGrids legend */}
            {activeWmsLayerName && (
              <div className="pt-2 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Opacidad de capa</span>
                  <span className="font-mono tabular-nums text-slate-700">
                    {Math.round(wmsOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.15}
                  max={0.95}
                  step={0.05}
                  value={wmsOpacity}
                  onChange={(e) => setWmsOpacity(Number(e.target.value))}
                  aria-label="Opacidad de capa SoilGrids"
                  className="w-full accent-cyan-700 cursor-pointer"
                />
                {activeColorRamp ? (
                  <div className="pt-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1.5">
                      <span>Escala alto contraste (%)</span>
                      <span className="font-mono text-slate-400">{depth}</span>
                    </div>
                    <div className="bg-white border border-slate-100 rounded p-2 space-y-1">
                      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                        {activeColorRamp.map((stop) => (
                          <div key={stop.label} className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-3.5 h-3 rounded-xs border border-slate-300/80 shrink-0"
                              style={{ backgroundColor: stop.color }}
                              aria-hidden="true"
                            />
                            <span className="font-mono text-[10px] tabular-nums text-slate-700 truncate">
                              {stop.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : activeLegendUrl ? (
                  <div className="pt-1">
                    <div className="text-[10px] text-slate-500 mb-1">Grupos WRB (ISRIC)</div>
                    <div className="max-h-36 overflow-y-auto bg-white border border-slate-100 rounded p-1">
                      <img
                        src={activeLegendUrl}
                        alt={`Leyenda de ${OVERLAY_LABELS[wmsOverlay]}`}
                        crossOrigin="anonymous"
                        className="w-auto max-w-full object-contain"
                        loading="lazy"
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Left Live Coordinate HUD & Prompt */}
      <div className="absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-2 max-w-[calc(100%-4.25rem)]">
        <div className="bg-white/95 border border-slate-200 rounded-md px-2.5 sm:px-3 py-1.5 shadow-xs flex items-center gap-2 sm:gap-3 text-xs min-w-0">
          <div className="flex items-center gap-1.5 text-slate-600 shrink-0">
            <Navigation className="w-3.5 h-3.5 text-cyan-700" />
            <span className="font-mono tabular-nums text-slate-900 text-[11px] sm:text-xs">
              {hoverCoords
                ? `${hoverCoords.lat.toFixed(4)}°, ${hoverCoords.lng.toFixed(4)}°`
                : selectedCoords
                  ? `${selectedCoords.lat.toFixed(4)}°, ${selectedCoords.lng.toFixed(4)}°`
                  : '19.0305°, -97.2681°'}
            </span>
          </div>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">
            |
          </span>
          <span className="hidden sm:inline text-[11px] text-slate-500 truncate">
            {isLoading
              ? 'Consultando ISRIC SoilGrids...'
              : 'Haz clic en cualquier punto de México para analizar el suelo'}
          </span>
          {isLoading && (
            <span className="sm:hidden text-[11px] text-cyan-800 truncate">
              Consultando...
            </span>
          )}
        </div>

        {!selectedCoords && (
          <div className="hidden xl:flex items-center gap-1.5 bg-slate-900 text-white rounded-md px-2.5 py-1.5 text-[11px] shadow-xs">
            <MapPin className="w-3.5 h-3.5 text-cyan-400" />
            <span>Selecciona un punto en el mapa</span>
          </div>
        )}
      </div>
      <MapExportModal
        open={exportModalOpen}
        config={exportConfig}
        isExporting={isExportingMap}
        error={exportError}
        sampleCount={samples.length}
        activeLayerLabel={OVERLAY_LABELS[wmsOverlay]}
        onChangeConfig={setExportConfig}
        onExport={() => void handleExportMap()}
        onClose={() => setExportModalOpen(false)}
      />
    </div>
  );
}
