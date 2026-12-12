import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Download, ImageDown, Loader2, Trash2 } from 'lucide-react';
import { DepthProfileChart } from './components/DepthProfileChart';
import { MethodologyModal } from './components/MethodologyModal';
import { SoilMap } from './components/SoilMap';
import { UsdaTriangle } from './components/UsdaTriangle';
import { VisitCounter } from './components/VisitCounter';
import { exportUsdaTrianglePng300Dpi } from './lib/exportTrianglePng';
import { classifyUsdaTexture } from './lib/usdaTexture';
import {
  SOIL_DEPTHS,
  type ConabioEdaphologyMeta,
  type DepthCode,
  type SampleRecord,
  type SoilApiResponse,
  type SoilComposition,
  type SoilProfileApiResponse,
} from './types/soil';

type PanelTab = 'explorer' | 'profile' | 'samples';

function formatSoilName(raw: string | null): string | null {
  if (!raw) return null;
  return raw
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function applyHorizonToSample(sample: SampleRecord, horizon: SoilComposition): SampleRecord {
  const usda = classifyUsdaTexture(horizon.clay, horizon.silt, horizon.sand);
  const existingProfile = sample.profile ?? [sample.composition];
  const mergedProfile = [
    ...existingProfile.filter((h) => h.depth !== horizon.depth),
    horizon,
  ];
  return {
    ...sample,
    depth: horizon.depth,
    composition: horizon,
    profile: mergedProfile,
    usdaClassId: usda.id,
    usdaClassName: usda.nameEs,
  };
}

async function resolveSamplesForDepth(
  sampleList: SampleRecord[],
  targetDepth: DepthCode,
): Promise<{ updated: SampleRecord[]; changed: boolean }> {
  let changed = false;
  const updated = await Promise.all(
    sampleList.map(async (sample) => {
      if (sample.depth === targetDepth && sample.composition.depth === targetDepth) {
        return sample;
      }

      const cached = sample.profile?.find((h) => h.depth === targetDepth);
      if (cached) {
        changed = true;
        return applyHorizonToSample(sample, cached);
      }

      try {
        const res = await fetch(
          `/api/soil?lat=${encodeURIComponent(sample.lat)}&lng=${encodeURIComponent(sample.lng)}&depth=${encodeURIComponent(targetDepth)}`,
        );
        if (!res.ok) return sample;
        const data = (await res.json()) as SoilApiResponse;
        if (data.available && data.composition) {
          changed = true;
          return applyHorizonToSample(sample, data.composition);
        }
      } catch {
        // Keep previous sample state if CONABIO request fails for a specific coordinate
      }
      return sample;
    }),
  );

  return { updated, changed };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<PanelTab>('explorer');
  const [methodologyOpen, setMethodologyOpen] = useState(false);

  const [depth, setDepth] = useState<DepthCode>('05cm');
  const [selectedCoords, setSelectedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationLabel, setLocationLabel] = useState<string>('');

  const [composition, setComposition] = useState<SoilComposition | null>(null);
  const [edaphology, setEdaphology] = useState<ConabioEdaphologyMeta | null>(null);
  const [profile, setProfile] = useState<SoilComposition[]>([]);

  const [isLoadingSoil, setIsLoadingSoil] = useState(false);
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [samples, setSamples] = useState<SampleRecord[]>([]);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [showAllOnTriangle, setShowAllOnTriangle] = useState(true);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);

  const sampleCounterRef = useRef(0);
  const activeQueryIdRef = useRef(0);
  const depthRef = useRef<DepthCode>(depth);
  const samplesRef = useRef<SampleRecord[]>(samples);

  useEffect(() => {
    depthRef.current = depth;
  }, [depth]);

  useEffect(() => {
    samplesRef.current = samples;
  }, [samples]);

  const activeUsdaClass = useMemo(() => {
    if (!composition) return null;
    return classifyUsdaTexture(composition.clay, composition.silt, composition.sand);
  }, [composition]);

  const activeDepthMeta = useMemo(
    () => SOIL_DEPTHS.find((d) => d.code === depth) ?? SOIL_DEPTHS[0],
    [depth],
  );

  const queryPoint = useCallback(
    async (lat: number, lng: number, presetLabel?: string, requestedDepth?: DepthCode) => {
      const targetDepth = requestedDepth ?? depthRef.current;
      const queryId = ++activeQueryIdRef.current;

      setSelectedCoords({ lat, lng });
      setLocationLabel(presetLabel ?? `Punto ${lat.toFixed(4)}°, ${lng.toFixed(4)}°`);
      setIsLoadingSoil(true);
      setIsLoadingProfile(true);
      setNoticeMessage(null);
      setErrorMessage(null);

      try {
        const soilRes = await fetch(
          `/api/soil?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}&depth=${encodeURIComponent(targetDepth)}`,
        );

        if (queryId !== activeQueryIdRef.current) return;

        if (!soilRes.ok) {
          const errJson = (await soilRes.json().catch(() => null)) as { error?: string } | null;
          throw new Error(
            errJson?.error ?? 'No se pudo obtener respuesta del Geoportal de la CONABIO.',
          );
        }

        const data = (await soilRes.json()) as SoilApiResponse;
        if (queryId !== activeQueryIdRef.current) return;

        setEdaphology(data.edaphology);

        if (!data.available || !data.composition) {
          setComposition(null);
          setProfile([]);
          setActiveSampleId(null);
          setNoticeMessage(
            data.reason ??
              'No hay datos de textura disponibles para esta coordenada en el Geoportal CONABIO.',
          );
          setIsLoadingSoil(false);
          setIsLoadingProfile(false);
          return;
        }

        const comp = data.composition;
        const usda = classifyUsdaTexture(comp.clay, comp.silt, comp.sand);
        setComposition(comp);
        setProfile([comp]);
        setIsLoadingSoil(false);

        // Save point in session sample history
        const sampleId = `${lat.toFixed(5)},${lng.toFixed(5)},${Date.now()}`;
        const nextIndex = ++sampleCounterRef.current;
        const label =
          presetLabel ??
          (formatSoilName(data.edaphology?.soilName ?? null)
            ? `${formatSoilName(data.edaphology?.soilName ?? null)} (${lat.toFixed(2)}°, ${lng.toFixed(2)}°)`
            : `Muestra #${nextIndex}`);

        const newRecord: SampleRecord = {
          id: sampleId,
          index: nextIndex,
          lat,
          lng,
          label,
          depth: targetDepth,
          composition: comp,
          edaphology: data.edaphology,
          profile: [comp],
          usdaClassId: usda.id,
          usdaClassName: usda.nameEs,
          createdAt: data.fetchedAt,
        };

        setActiveSampleId(sampleId);
        setSamples((prev) => [newRecord, ...prev].slice(0, 25));

        // Fetch full 6-depth vertical profile in background and ALWAYS persist to sample record
        fetch(`/api/soil/profile?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((prof: SoilProfileApiResponse | null) => {
            if (!prof?.available || prof.horizons.length === 0) return;

            const currentDepth = depthRef.current;
            const matchingHorizon = prof.horizons.find((h) => h.depth === currentDepth);

            setSamples((prev) =>
              prev.map((item) => {
                if (item.id !== sampleId) return item;
                const withProfile: SampleRecord = { ...item, profile: prof.horizons };
                return matchingHorizon
                  ? applyHorizonToSample(withProfile, matchingHorizon)
                  : withProfile;
              }),
            );

            if (queryId === activeQueryIdRef.current) {
              setProfile(prof.horizons);
              if (matchingHorizon) {
                setComposition(matchingHorizon);
              }
            }
          })
          .catch(() => {
            // Keep single-depth reading intact if background profile fails
          })
          .finally(() => {
            if (queryId === activeQueryIdRef.current) {
              setIsLoadingProfile(false);
            }
          });
      } catch (err) {
        if (queryId !== activeQueryIdRef.current) return;
        setIsLoadingSoil(false);
        setIsLoadingProfile(false);
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Error de conexión con el Geoportal de la CONABIO.',
        );
      }
    },
    [],
  );

  const handleDepthChange = useCallback(
    async (newDepth: DepthCode) => {
      depthRef.current = newDepth;
      setDepth(newDepth);
      setNoticeMessage(null);
      setErrorMessage(null);

      const currentSamples = samplesRef.current;
      const queryId = ++activeQueryIdRef.current;

      // 1. Immediately sync every sample that already has newDepth cached in its profile
      let anySampleMissingDepth = false;
      const immediatelySynced = currentSamples.map((s) => {
        if (s.depth === newDepth && s.composition.depth === newDepth) return s;
        const cached = s.profile?.find((h) => h.depth === newDepth);
        if (cached) {
          return applyHorizonToSample(s, cached);
        }
        anySampleMissingDepth = true;
        return s;
      });

      if (currentSamples.length > 0) {
        setSamples(immediatelySynced);
      }

      // Immediately update the currently displayed point if cached
      const cachedActiveHorizon =
        profile.find((h) => h.depth === newDepth) ??
        immediatelySynced.find((s) => s.id === activeSampleId)?.profile?.find(
          (h) => h.depth === newDepth,
        );

      if (cachedActiveHorizon) {
        setComposition(cachedActiveHorizon);
      }

      const needsActiveFetch = Boolean(selectedCoords && !cachedActiveHorizon);
      if (!anySampleMissingDepth && !needsActiveFetch) {
        return;
      }

      // 2. Fetch any missing samples (and active point if unrecorded) for newDepth in parallel
      setIsLoadingSoil(true);
      try {
        const [{ updated: fullySynced }, activeData] = await Promise.all([
          anySampleMissingDepth
            ? resolveSamplesForDepth(immediatelySynced, newDepth)
            : Promise.resolve({ updated: immediatelySynced, changed: false }),
          needsActiveFetch && selectedCoords && !activeSampleId
            ? fetch(
                `/api/soil?lat=${encodeURIComponent(selectedCoords.lat)}&lng=${encodeURIComponent(selectedCoords.lng)}&depth=${encodeURIComponent(newDepth)}`,
              ).then((r) => (r.ok ? (r.json() as Promise<SoilApiResponse>) : null))
            : Promise.resolve(null),
        ]);

        if (queryId !== activeQueryIdRef.current) return;

        if (currentSamples.length > 0) {
          setSamples(fullySynced);
        }

        if (activeSampleId) {
          const updatedActive = fullySynced.find((s) => s.id === activeSampleId);
          if (updatedActive && updatedActive.composition.depth === newDepth) {
            setComposition(updatedActive.composition);
            setProfile(updatedActive.profile ?? [updatedActive.composition]);
          } else {
            setNoticeMessage('Sin datos en esta profundidad para el punto activo.');
          }
        } else if (activeData) {
          if (activeData.available && activeData.composition) {
            setComposition(activeData.composition);
            setProfile((prev) => [
              ...prev.filter((h) => h.depth !== newDepth),
              activeData.composition!,
            ]);
          } else {
            setNoticeMessage(activeData.reason ?? 'Sin datos en esta profundidad.');
          }
        }
      } catch (err) {
        if (queryId !== activeQueryIdRef.current) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Error al cambiar profundidad.',
        );
      } finally {
        if (queryId === activeQueryIdRef.current) {
          setIsLoadingSoil(false);
        }
      }
    },
    [selectedCoords, profile, activeSampleId],
  );

  const handleSelectSavedSample = useCallback((sample: SampleRecord) => {
    const currentDepth = depthRef.current;
    const matched = sample.profile?.find((h) => h.depth === currentDepth);
    const activeComp = matched ?? sample.composition;

    setSelectedCoords({ lat: sample.lat, lng: sample.lng });
    setLocationLabel(sample.label);
    setComposition(activeComp);
    setEdaphology(sample.edaphology);
    setProfile(sample.profile ?? [sample.composition]);
    setActiveSampleId(sample.id);
    setNoticeMessage(null);
    setErrorMessage(null);
    setActiveTab('explorer');
  }, []);

  const handleRemoveSample = useCallback(
    (id: string) => {
      setSamples((prev) => prev.filter((s) => s.id !== id));
      if (activeSampleId === id) {
        setActiveSampleId(null);
      }
    },
    [activeSampleId],
  );

  const handleExportCsv = useCallback(async () => {
    if (samples.length === 0 || isExportingCsv) return;
    setIsExportingCsv(true);
    setErrorMessage(null);

    try {
      const targetDepth = depthRef.current;
      const { updated: syncedSamples, changed } = await resolveSamplesForDepth(
        samples,
        targetDepth,
      );
      if (changed) {
        setSamples(syncedSamples);
      }

      const orderedSamples = [...syncedSamples].sort((a, b) => a.index - b.index);
      const depthMeta = SOIL_DEPTHS.find((d) => d.code === targetDepth);
      const depthSlug = depthMeta ? `${depthMeta.minCm}-${depthMeta.maxCm}cm` : targetDepth;

      const header = [
        'Muestra',
        'Etiqueta',
        'Latitud_WGS84',
        'Longitud_WGS84',
        'Profundidad',
        'Arcilla_pct',
        'Limo_pct',
        'Arena_pct',
        'Clase_Textural_USDA',
        'Suelo_CONABIO',
        'Clave_Suelo',
        'Fuente',
      ];

      const escapeCsv = (v: string | number | null | undefined) => {
        const str = v == null ? '' : String(v);
        return `"${str.replace(/"/g, '""')}"`;
      };

      const rows = orderedSamples.map((s) => {
        const dMeta = SOIL_DEPTHS.find((d) => d.code === s.depth);
        return [
          s.index,
          s.label,
          s.lat.toFixed(5),
          s.lng.toFixed(5),
          dMeta?.label ?? s.depth,
          s.composition.clay.toFixed(2),
          s.composition.silt.toFixed(2),
          s.composition.sand.toFixed(2),
          s.usdaClassName,
          formatSoilName(s.edaphology?.soilName ?? null) ?? '',
          s.edaphology?.soilCode ?? '',
          'CONABIO Geoportal SNIB (Mapeo Digital de Suelos 1000m)',
        ]
          .map(escapeCsv)
          .join(',');
      });

      const csvContent = '\uFEFF' + [header.join(','), ...rows].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `edafologia_conabio_${depthSlug}_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'No fue posible exportar el archivo CSV.',
      );
    } finally {
      setIsExportingCsv(false);
    }
  }, [samples, isExportingCsv]);

  const handleExportPng = useCallback(
    async (includeAll: boolean) => {
      if (samples.length === 0 || isExportingPng) return;
      setIsExportingPng(true);
      setErrorMessage(null);
      try {
        const targetDepth = depthRef.current;
        const { updated: syncedSamples, changed } = await resolveSamplesForDepth(
          samples,
          targetDepth,
        );
        if (changed) {
          setSamples(syncedSamples);
        }

        await exportUsdaTrianglePng300Dpi({
          samples: syncedSamples,
          activeSampleId,
          includeAllSamples: includeAll,
          depth: targetDepth,
        });
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'No fue posible generar la imagen PNG de 300 DPI.',
        );
      } finally {
        setIsExportingPng(false);
      }
    },
    [samples, activeSampleId, isExportingPng],
  );

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A] lg:overflow-hidden">
      {/* Top Bar Contract: 3 clean single-row zones */}
      <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <span className="text-xs sm:text-sm md:text-base font-bold tracking-tight text-slate-900 whitespace-nowrap truncate min-w-0">
          MAPA DIGITAL DE PROPIEDADES DEL SUELO
        </span>

        {/* Zone 2: Concise single-line text navigation */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button
            type="button"
            onClick={() => setActiveTab('explorer')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'explorer'
                ? 'border-cyan-700 text-slate-950'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Explorador
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'profile'
                ? 'border-cyan-700 text-slate-950'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Perfil vertical
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('samples')}
            className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'samples'
                ? 'border-cyan-700 text-slate-950'
                : 'border-transparent hover:text-slate-900'
            }`}
          >
            Muestras ({samples.length})
          </button>
          <button
            type="button"
            onClick={() => setMethodologyOpen(true)}
            className="py-1 border-b-2 border-transparent hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Metodología
          </button>
        </nav>

        {/* Zone 3: Single primary CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={samples.length === 0 || isExportingCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExportingCsv ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>{isExportingCsv ? 'Exportando...' : 'Exportar CSV'}</span>
          </button>
        </div>
      </header>

      {/* Main Asymmetric Split Scientific Console */}
      <main className="flex-1 flex flex-col lg:flex-row lg:min-h-0 lg:overflow-hidden">
        {/* Left Dominant Stage: Interactive Map of Mexico + CONABIO WMS */}
        <section className="relative w-full h-[55svh] min-h-[380px] max-h-[540px] shrink-0 lg:shrink lg:flex-1 lg:h-full lg:min-h-0 lg:max-h-none flex flex-col border-b lg:border-b-0 lg:border-r border-slate-200">
          <SoilMap
            selectedCoords={selectedCoords}
            depth={depth}
            samples={samples}
            activeSampleId={activeSampleId}
            isLoading={isLoadingSoil}
            onSelectPoint={(lat, lng, label) => void queryPoint(lat, lng, label)}
            onSelectSample={handleSelectSavedSample}
          />
        </section>

        {/* Right Precision Edaphology Inspector */}
        <aside className="w-full lg:w-[470px] xl:w-[510px] shrink-0 bg-white flex flex-col min-h-0 lg:overflow-y-auto">
          {/* Mobile Tab Bar */}
          <div className="flex md:hidden items-center gap-1 p-2 border-b border-slate-200 bg-slate-50">
            {(
              [
                ['explorer', 'Explorador'],
                ['profile', 'Perfil'],
                ['samples', `Muestras (${samples.length})`],
              ] as [PanelTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
                  activeTab === key
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setMethodologyOpen(true)}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Datos
            </button>
          </div>

          {/* Location Header & Depth Selector */}
          <div className="px-5 pt-4 pb-3.5 border-b border-slate-200 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-base font-semibold text-slate-900 truncate">
                  {locationLabel || 'Selecciona un punto en México'}
                </h1>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                  <span className="font-mono tabular-nums text-slate-700">
                    {selectedCoords
                      ? `${selectedCoords.lat.toFixed(5)}° N, ${selectedCoords.lng.toFixed(5)}° O`
                      : 'WGS84 EPSG:4326'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>CONABIO Mapeo Digital de Suelos (1000 m)</span>
                </div>
              </div>
              {isLoadingSoil && (
                <div
                  className="inline-flex items-center gap-1.5 text-xs text-cyan-800 shrink-0 pt-0.5"
                  aria-live="polite"
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Procesando</span>
                </div>
              )}
            </div>

            {/* Depth Interval Segmented Control */}
            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1.5">
                <span>Intervalo de profundidad (cm)</span>
                <span className="font-mono tabular-nums text-slate-700">
                  {activeDepthMeta.rangeCm}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1 p-1 bg-slate-100 rounded-md">
                {SOIL_DEPTHS.map((d) => (
                  <button
                    key={d.code}
                    type="button"
                    onClick={() => void handleDepthChange(d.code)}
                    className={`px-1.5 py-1.5 text-[11px] font-mono tabular-nums rounded transition-colors whitespace-nowrap cursor-pointer ${
                      depth === d.code
                        ? 'bg-white text-cyan-900 font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {d.label.replace(' cm', '')}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Alerts / Out-of-bounds Notice */}
          {errorMessage && (
            <div className="mx-5 mt-4 p-3 bg-rose-50 border border-rose-200 rounded-md flex items-start gap-2 text-xs text-rose-900">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
              <span>{errorMessage}</span>
            </div>
          )}

          {noticeMessage && !errorMessage && (
            <div className="mx-5 mt-4 p-3 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2 text-xs text-amber-950">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>{noticeMessage}</span>
            </div>
          )}

          {/* TAB 1: EXPLORER (Percentages + USDA Triangle + Auto Classification) */}
          {activeTab === 'explorer' && (
            <div className="p-5 space-y-5">
              {/* Granulometric Readout Strip */}
              <div className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Composición granulométrica
                  </h2>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400">
                    {composition ? 'Suma: 100.0%' : 'Sin muestra'}
                  </span>
                </div>

                {/* 3 Metric Readouts */}
                <div className="grid grid-cols-3 divide-x divide-slate-200 border border-slate-200 rounded-md bg-slate-50/60">
                  <div className="px-3.5 py-3">
                    <div className="text-xs font-medium text-[#92400E]">Arcilla</div>
                    <div className="mt-1 flex items-baseline">
                      <span className="text-2xl font-mono font-semibold tabular-nums text-slate-950">
                        {composition ? composition.clay.toFixed(1) : '—'}
                      </span>
                      <span className="text-xs font-mono text-slate-400 ml-1">%</span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono text-slate-400">&lt; 0.002 mm</div>
                  </div>

                  <div className="px-3.5 py-3">
                    <div className="text-xs font-medium text-[#0F766E]">Limo</div>
                    <div className="mt-1 flex items-baseline">
                      <span className="text-2xl font-mono font-semibold tabular-nums text-slate-950">
                        {composition ? composition.silt.toFixed(1) : '—'}
                      </span>
                      <span className="text-xs font-mono text-slate-400 ml-1">%</span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono text-slate-400">0.002–0.05 mm</div>
                  </div>

                  <div className="px-3.5 py-3">
                    <div className="text-xs font-medium text-[#A16207]">Arena</div>
                    <div className="mt-1 flex items-baseline">
                      <span className="text-2xl font-mono font-semibold tabular-nums text-slate-950">
                        {composition ? composition.sand.toFixed(1) : '—'}
                      </span>
                      <span className="text-xs font-mono text-slate-400 ml-1">%</span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono text-slate-400">0.05–2.0 mm</div>
                  </div>
                </div>

                {/* Calibrated Proportional Stacked Bar */}
                <div className="space-y-1">
                  <div className="h-3 w-full rounded-xs overflow-hidden bg-slate-100 flex">
                    {composition && (
                      <>
                        <div
                          style={{ width: `${composition.clay}%` }}
                          className="bg-[#B45309] transition-all duration-200"
                          title={`Arcilla: ${composition.clay.toFixed(2)}%`}
                        />
                        <div
                          style={{ width: `${composition.silt}%` }}
                          className="bg-[#0F766E] transition-all duration-200"
                          title={`Limo: ${composition.silt.toFixed(2)}%`}
                        />
                        <div
                          style={{ width: `${composition.sand}%` }}
                          className="bg-[#CA8A04] transition-all duration-200"
                          title={`Arena: ${composition.sand.toFixed(2)}%`}
                        />
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Empty State Prompt before user selects a point */}
              {!activeUsdaClass && !isLoadingSoil && !errorMessage && !noticeMessage && (
                <div className="pt-4 border-t border-slate-200 text-xs text-slate-600 leading-relaxed">
                  Haz clic en cualquier punto del mapa o ingresa coordenadas (latitud, longitud) para
                  calcular al instante el porcentaje de arcilla, limo y arena desde el Geoportal de
                  la CONABIO y ubicar el punto en el triángulo textural USDA.
                </div>
              )}

              {/* Automatic Textural Classification Summary */}
              {activeUsdaClass && (
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                        Clasificación textural automática (USDA)
                      </div>
                      <div className="mt-1 text-2xl font-bold tracking-tight text-slate-950">
                        {activeUsdaClass.nameEs}
                      </div>
                    </div>
                    <div className="text-right text-xs text-slate-500 shrink-0">
                      <div className="font-medium text-cyan-800">{activeUsdaClass.groupEs}</div>
                      <div className="font-mono text-[11px]">{activeUsdaClass.nameEn}</div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{activeUsdaClass.summary}</p>

                  {/* Key Agronomic Properties (Clean Hairline Key-Value List) */}
                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                    <div>
                      <dt className="text-[11px] text-slate-400">Drenaje</dt>
                      <dd className="mt-0.5 font-medium text-slate-800">
                        {activeUsdaClass.drainage}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400">Retención hídrica</dt>
                      <dd className="mt-0.5 font-medium text-slate-800">
                        {activeUsdaClass.waterRetention}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-400">Laboreo</dt>
                      <dd className="mt-0.5 font-medium text-slate-800">
                        {activeUsdaClass.workability}
                      </dd>
                    </div>
                  </dl>

                  {/* CONABIO Edafología Vector Metadata (when present) */}
                  {edaphology && (edaphology.soilName || edaphology.soilCode) && (
                    <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
                      <span className="font-medium text-slate-900">Unidad CONABIO:</span>
                      <span>
                        {formatSoilName(edaphology.soilName) ?? edaphology.soilCode}
                        {edaphology.soilCode && edaphology.soilName
                          ? ` (${edaphology.soilCode})`
                          : ''}
                      </span>
                      {edaphology.textureGroup && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Clase INEGI: {formatSoilName(edaphology.textureGroup)}</span>
                        </>
                      )}
                      {edaphology.physicalPhase && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Fase física: {formatSoilName(edaphology.physicalPhase)}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Interactive USDA Soil Texture Triangle */}
              <div className="pt-4 border-t border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {samples.length > 1 ? (
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={showAllOnTriangle}
                        onChange={(e) => setShowAllOnTriangle(e.target.checked)}
                        className="rounded border-slate-300 accent-cyan-700 cursor-pointer"
                      />
                      <span>Mostrar muestras previas ({samples.length})</span>
                    </label>
                  ) : (
                    <span className="text-xs text-slate-500">
                      Figura vectorial exportable a 300 DPI
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleExportPng(showAllOnTriangle)}
                    disabled={samples.length === 0 || isExportingPng}
                    title={
                      samples.length === 0
                        ? 'Selecciona al menos un punto en el mapa para descargar el triángulo con tus muestras'
                        : 'Descargar imagen PNG de alta resolución (300 DPI) con los puntos graficados'
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 disabled:text-slate-400 disabled:bg-slate-50 disabled:cursor-not-allowed border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isExportingPng ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-700" />
                    ) : (
                      <ImageDown className="w-3.5 h-3.5 text-cyan-700" />
                    )}
                    <span>{isExportingPng ? 'Generando...' : 'PNG 300 DPI'}</span>
                  </button>
                </div>

                <UsdaTriangle
                  clay={composition?.clay ?? null}
                  silt={composition?.silt ?? null}
                  sand={composition?.sand ?? null}
                  samples={samples}
                  activeSampleId={activeSampleId}
                  showAllSamples={showAllOnTriangle}
                  onSelectSample={handleSelectSavedSample}
                />
              </div>
            </div>
          )}

          {/* TAB 2: VERTICAL PROFILE (0 to 200 cm across all 6 CONABIO depths) */}
          {activeTab === 'profile' && (
            <div className="p-5 space-y-4">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Perfil edáfico vertical (0–200 cm)
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Variación de arcilla, limo y arena en los seis horizontes estándar del Mapa
                  Digital de Suelos de la CONABIO para la coordenada seleccionada.
                </p>
              </div>

              <DepthProfileChart
                horizons={profile}
                activeDepth={depth}
                isLoading={isLoadingProfile}
                onSelectDepth={(d) => void handleDepthChange(d)}
              />

              {composition && (
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => void handleExportPng(true)}
                      disabled={isExportingPng}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 disabled:text-slate-400 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isExportingPng ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-700" />
                      ) : (
                        <ImageDown className="w-3.5 h-3.5 text-cyan-700" />
                      )}
                      <span>{isExportingPng ? 'Generando...' : 'PNG 300 DPI'}</span>
                    </button>
                  </div>
                  <UsdaTriangle
                    clay={composition.clay}
                    silt={composition.silt}
                    sand={composition.sand}
                    samples={samples}
                    activeSampleId={activeSampleId}
                    showAllSamples={showAllOnTriangle}
                    onSelectSample={handleSelectSavedSample}
                  />
                </div>
              )}
            </div>
          )}

          {/* TAB 3: SAVED SAMPLES LOG */}
          {activeTab === 'samples' && (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Registro de puntos muestreados
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Haz clic en cualquier muestra para restaurar su ubicación y triángulo textural.
                  </p>
                </div>
                {samples.length > 0 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleExportPng(true)}
                      disabled={isExportingPng}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <ImageDown className="w-3.5 h-3.5 text-cyan-700" />
                      <span>PNG 300 DPI</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSamples([]);
                        setActiveSampleId(null);
                      }}
                      className="text-xs text-slate-500 hover:text-rose-700 transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Limpiar
                    </button>
                  </div>
                )}
              </div>

              {samples.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-md">
                  Aún no hay puntos registrados. Haz clic en el mapa de México para muestrear.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
                  {samples.map((s) => {
                    const isActive = s.id === activeSampleId;
                    const depthLabel =
                      SOIL_DEPTHS.find((d) => d.code === s.depth)?.label ?? s.depth;
                    return (
                      <div
                        key={s.id}
                        className={`px-3.5 py-3 flex items-start justify-between gap-3 transition-colors ${
                          isActive ? 'bg-cyan-50/70' : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectSavedSample(s)}
                          className="flex-1 text-left min-w-0 cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-cyan-900">
                              #{s.index}
                            </span>
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {s.usdaClassName}
                            </span>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-[11px] text-slate-500 shrink-0">
                              {depthLabel}
                            </span>
                          </div>
                          <div className="mt-1 text-xs text-slate-600 truncate">{s.label}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] font-mono tabular-nums text-slate-500">
                            <span className="text-[#92400E]">
                              Arc {s.composition.clay.toFixed(1)}%
                            </span>
                            <span className="text-[#0F766E]">
                              Lim {s.composition.silt.toFixed(1)}%
                            </span>
                            <span className="text-[#A16207]">
                              Are {s.composition.sand.toFixed(1)}%
                            </span>
                            <span className="text-slate-300">|</span>
                            <span>
                              {s.lat.toFixed(3)}°, {s.lng.toFixed(3)}°
                            </span>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRemoveSample(s.id)}
                          aria-label={`Eliminar muestra ${s.index}`}
                          className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <footer className="mt-auto px-5 py-3 border-t border-slate-200 bg-slate-50/70 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-slate-700">
              R. Gámez-Pastrana • Universidad Veracruzana
            </span>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500">
              <span>Datos: Geoportal CONABIO</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <VisitCounter />
            </div>
          </footer>
        </aside>
      </main>

      <MethodologyModal open={methodologyOpen} onClose={() => setMethodologyOpen(false)} />
    </div>
  );
}
