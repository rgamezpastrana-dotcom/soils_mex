import {
  SOIL_DEPTHS,
  type DepthCode,
  type SoilApiResponse,
  type SoilClassificationMeta,
  type SoilComposition,
  type WmsOverlayMode,
} from '../types/soil';

const SOILGRIDS_REST_PROPERTIES = 'https://rest.isric.org/soilgrids/v2.0/properties/query';
const SOILGRIDS_REST_CLASSIFICATION = 'https://rest.isric.org/soilgrids/v2.0/classification/query';
const SOILGRIDS_WMS_BASE = 'https://maps.isric.org/mapserv';

export const SOILGRIDS_SOURCE_LABEL = 'ISRIC SoilGrids v2.0 (250 m)';

export interface SoilColorStop {
  /** Inclusive lower threshold in g/kg (ISRIC native unit; divide by 10 for %) */
  minGkg: number;
  /** Exclusive upper threshold in g/kg */
  maxGkg: number;
  /** Human-readable percentage interval label */
  label: string;
  /** Hex fill color */
  color: string;
}

export const SOIL_COLOR_RAMPS: Record<'clay' | 'silt' | 'sand', SoilColorStop[]> = {
  clay: [
    { minGkg: 0, maxGkg: 150, label: '< 15%', color: '#FFFBEB' },
    { minGkg: 150, maxGkg: 200, label: '15–20%', color: '#FDE047' },
    { minGkg: 200, maxGkg: 250, label: '20–25%', color: '#FB923C' },
    { minGkg: 250, maxGkg: 300, label: '25–30%', color: '#EA580C' },
    { minGkg: 300, maxGkg: 350, label: '30–35%', color: '#DC2626' },
    { minGkg: 350, maxGkg: 420, label: '35–42%', color: '#991B1B' },
    { minGkg: 420, maxGkg: 500, label: '42–50%', color: '#6B0F3B' },
    { minGkg: 500, maxGkg: 1001, label: '≥ 50%', color: '#2E0528' },
  ],
  silt: [
    { minGkg: 0, maxGkg: 150, label: '< 15%', color: '#F7FEE7' },
    { minGkg: 150, maxGkg: 200, label: '15–20%', color: '#BEF264' },
    { minGkg: 200, maxGkg: 240, label: '20–24%', color: '#4ADE80' },
    { minGkg: 240, maxGkg: 280, label: '24–28%', color: '#10B981' },
    { minGkg: 280, maxGkg: 320, label: '28–32%', color: '#0D9488' },
    { minGkg: 320, maxGkg: 380, label: '32–38%', color: '#0284C7' },
    { minGkg: 380, maxGkg: 460, label: '38–46%', color: '#1D4ED8' },
    { minGkg: 460, maxGkg: 1001, label: '≥ 46%', color: '#1E1B4B' },
  ],
  sand: [
    { minGkg: 0, maxGkg: 220, label: '< 22%', color: '#1E3A8A' },
    { minGkg: 220, maxGkg: 300, label: '22–30%', color: '#2563EB' },
    { minGkg: 300, maxGkg: 380, label: '30–38%', color: '#38BDF8' },
    { minGkg: 380, maxGkg: 440, label: '38–44%', color: '#FEF08A' },
    { minGkg: 440, maxGkg: 500, label: '44–50%', color: '#FACC15' },
    { minGkg: 500, maxGkg: 580, label: '50–58%', color: '#F97316' },
    { minGkg: 580, maxGkg: 680, label: '58–68%', color: '#C2410C' },
    { minGkg: 680, maxGkg: 1001, label: '≥ 68%', color: '#581C0C' },
  ],
};

export function getSoilColorRamp(mode: WmsOverlayMode): SoilColorStop[] | null {
  if (mode === 'clay' || mode === 'silt' || mode === 'sand') {
    return SOIL_COLOR_RAMPS[mode];
  }
  return null;
}

export function buildSoilGridsSldBody(mode: WmsOverlayMode, depth: DepthCode): string | null {
  const ramp = getSoilColorRamp(mode);
  const layerName = getSoilGridsWmsLayerName(mode, depth);
  if (!ramp || !layerName) return null;

  const entries = ramp
    .map((stop) => `<ColorMapEntry color="${stop.color}" quantity="${stop.minGkg}" opacity="1"/>`)
    .join('');
  const lastStop = ramp[ramp.length - 1];
  const capEntry = `<ColorMapEntry color="${lastStop.color}" quantity="${lastStop.maxGkg}" opacity="1"/>`;

  return (
    `<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld">` +
    `<NamedLayer><Name>${layerName}</Name><UserStyle><FeatureTypeStyle><Rule>` +
    `<RasterSymbolizer><ColorMap type="intervals">${entries}${capEntry}</ColorMap></RasterSymbolizer>` +
    `</Rule></FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>`
  );
}

const ALL_DEPTH_CODES: DepthCode[] = SOIL_DEPTHS.map((d) => d.code);

const WRB_TRANSLATIONS_ES: Record<string, string> = {
  Acrisols: 'Acrisol',
  Albeluvisols: 'Albeluvisol',
  Alisols: 'Alisol',
  Andosols: 'Andosol',
  Arenosols: 'Arenosol',
  Calcisols: 'Calcisol',
  Cambisols: 'Cambisol',
  Chernozems: 'Chernozem',
  Cryosols: 'Criosol',
  Durisols: 'Durisol',
  Ferralsols: 'Ferralsol',
  Fluvisols: 'Fluvisol',
  Gleysols: 'Gleysol',
  Gypsisols: 'Gypsisol',
  Histosols: 'Histosol',
  Kastanozems: 'Kastanozem',
  Leptosols: 'Leptosol',
  Lixisols: 'Lixisol',
  Luvisols: 'Luvisol',
  Nitisols: 'Nitisol',
  Phaeozems: 'Feozem',
  Planosols: 'Planosol',
  Plinthosols: 'Plintosol',
  Podzols: 'Podzol',
  Regosols: 'Regosol',
  Retisols: 'Retisol',
  Solonchaks: 'Solonchak',
  Solonetz: 'Solonetz',
  Stagnosols: 'Stagnosol',
  Umbrisols: 'Umbrisol',
  Vertisols: 'Vertisol',
};

const MAX_CACHE_ENTRIES = 300;
const pointCache = new Map<string, { horizons: SoilComposition[]; edaphology: SoilClassificationMeta | null }>();

function getCachedPoint(key: string) {
  if (!pointCache.has(key)) return undefined;
  const val = pointCache.get(key)!;
  pointCache.delete(key);
  pointCache.set(key, val);
  return val;
}

function setCachedPoint(
  key: string,
  value: { horizons: SoilComposition[]; edaphology: SoilClassificationMeta | null },
): void {
  if (pointCache.has(key)) {
    pointCache.delete(key);
  } else if (pointCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = pointCache.keys().next().value;
    if (oldestKey) pointCache.delete(oldestKey);
  }
  pointCache.set(key, value);
}

export function getSoilGridsWmsMapFile(mode: WmsOverlayMode): string | null {
  switch (mode) {
    case 'clay':
      return '/map/clay.map';
    case 'silt':
      return '/map/silt.map';
    case 'sand':
      return '/map/sand.map';
    case 'edaphology':
      return '/map/wrb.map';
    default:
      return null;
  }
}

export function getSoilGridsWmsBaseUrl(mode: WmsOverlayMode): string | null {
  const mapFile = getSoilGridsWmsMapFile(mode);
  if (!mapFile) return null;
  return `${SOILGRIDS_WMS_BASE}?map=${encodeURIComponent(mapFile)}`;
}

export function getSoilGridsWmsLayerName(mode: WmsOverlayMode, depth: DepthCode): string | null {
  switch (mode) {
    case 'clay':
      return `clay_${depth}_mean`;
    case 'silt':
      return `silt_${depth}_mean`;
    case 'sand':
      return `sand_${depth}_mean`;
    case 'edaphology':
      return 'MostProbable';
    default:
      return null;
  }
}

export function buildSoilGridsGetMapUrl(
  mode: WmsOverlayMode,
  depth: DepthCode,
  bbox3857: [number, number, number, number],
  width: number,
  height: number,
): string | null {
  const mapFile = getSoilGridsWmsMapFile(mode);
  const layerName = getSoilGridsWmsLayerName(mode, depth);
  if (!mapFile || !layerName) return null;

  const params = new URLSearchParams({
    map: mapFile,
    SERVICE: 'WMS',
    VERSION: '1.1.1',
    REQUEST: 'GetMap',
    LAYERS: layerName,
    STYLES: '',
    FORMAT: 'image/png',
    TRANSPARENT: 'true',
    SRS: 'EPSG:3857',
    BBOX: bbox3857.map((v) => v.toFixed(2)).join(','),
    WIDTH: String(width),
    HEIGHT: String(height),
  });

  const sldBody = buildSoilGridsSldBody(mode, depth);
  if (sldBody) {
    params.set('SLD_BODY', sldBody);
  }

  return `${SOILGRIDS_WMS_BASE}?${params.toString()}`;
}

export function buildSoilGridsLegendUrl(mode: WmsOverlayMode, depth: DepthCode): string | null {
  const mapFile = getSoilGridsWmsMapFile(mode);
  const layerName = getSoilGridsWmsLayerName(mode, depth);
  if (!mapFile || !layerName) return null;

  const params = new URLSearchParams({
    map: mapFile,
    SERVICE: 'WMS',
    VERSION: '1.1.1',
    REQUEST: 'GetLegendGraphic',
    LAYER: layerName,
    FORMAT: 'image/png',
    SLD_VERSION: '1.1.0',
  });

  return `${SOILGRIDS_WMS_BASE}?${params.toString()}`;
}

interface SoilGridsDepthEntry {
  label?: string;
  values?: {
    mean?: number | null;
  };
}

interface SoilGridsLayerEntry {
  name?: string;
  unit_measure?: {
    d_factor?: number;
  };
  depths?: SoilGridsDepthEntry[];
}

interface SoilGridsPropertiesResponse {
  properties?: {
    layers?: SoilGridsLayerEntry[];
  };
}

interface SoilGridsClassificationResponse {
  wrb_class_name?: string | null;
  wrb_class_probability?: Array<[string, number]>;
}

async function fetchWithRetry(url: string, timeoutMs: number): Promise<Response> {
  const attempt = async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } finally {
      window.clearTimeout(timer);
    }
  };

  const first = await attempt();
  if (first.status === 429 || first.status === 503) {
    await new Promise((resolve) => window.setTimeout(resolve, 1800));
    return attempt();
  }
  return first;
}

function translateWrbName(name: string | null | undefined): string | null {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed) return null;
  return WRB_TRANSLATIONS_ES[trimmed] ?? trimmed;
}

async function fetchWrbClassification(lat: number, lng: number): Promise<SoilClassificationMeta | null> {
  try {
    const params = new URLSearchParams({
      lon: lng.toFixed(5),
      lat: lat.toFixed(5),
      number_classes: '3',
    });
    const res = await fetchWithRetry(`${SOILGRIDS_REST_CLASSIFICATION}?${params.toString()}`, 12000);
    if (!res.ok) return null;

    const json = (await res.json()) as SoilGridsClassificationResponse;
    const rawName = json.wrb_class_name ?? null;
    if (!rawName) return null;

    const translated = translateWrbName(rawName);
    const probs = Array.isArray(json.wrb_class_probability) ? json.wrb_class_probability : [];
    const topProb = probs.find(([name]) => name === rawName)?.[1];
    const secondary = probs
      .filter(([name]) => name !== rawName)
      .slice(0, 2)
      .map(([name, p]) => `${translateWrbName(name) ?? name} (${p}%)`)
      .join(', ');

    return {
      soilCode: rawName,
      soilName: translated,
      textureGroup: typeof topProb === 'number' ? `Probabilidad WRB: ${topProb}%` : null,
      physicalPhase: secondary ? `Secundarios: ${secondary}` : null,
      chemicalPhase: null,
      observation: 'Clasificación World Reference Base (WRB) · ISRIC SoilGrids v2.0',
    };
  } catch {
    return null;
  }
}

async function fetchAllDepthHorizons(lat: number, lng: number): Promise<SoilComposition[]> {
  const params = new URLSearchParams();
  params.append('lon', lng.toFixed(5));
  params.append('lat', lat.toFixed(5));
  params.append('property', 'clay');
  params.append('property', 'silt');
  params.append('property', 'sand');
  for (const depth of ALL_DEPTH_CODES) {
    params.append('depth', depth);
  }
  params.append('value', 'mean');

  const res = await fetchWithRetry(`${SOILGRIDS_REST_PROPERTIES}?${params.toString()}`, 16000);

  if (res.status === 429) {
    throw new Error(
      'El servicio público de ISRIC SoilGrids alcanzó temporalmente su límite de consultas por minuto. Espera unos segundos e intenta de nuevo.',
    );
  }
  if (!res.ok) {
    throw new Error(`ISRIC SoilGrids respondió con estado HTTP ${res.status}.`);
  }

  const json = (await res.json()) as SoilGridsPropertiesResponse;
  const layers = json.properties?.layers ?? [];

  const clayLayer = layers.find((l) => l.name === 'clay');
  const siltLayer = layers.find((l) => l.name === 'silt');
  const sandLayer = layers.find((l) => l.name === 'sand');

  const clayFactor = clayLayer?.unit_measure?.d_factor || 10;
  const siltFactor = siltLayer?.unit_measure?.d_factor || 10;
  const sandFactor = sandLayer?.unit_measure?.d_factor || 10;

  const mapByDepth = (layer: SoilGridsLayerEntry | undefined, dFactor: number) => {
    const map = new Map<string, number>();
    for (const d of layer?.depths ?? []) {
      const val = d.values?.mean;
      if (d.label && typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        map.set(d.label, val / dFactor);
      }
    }
    return map;
  };

  const clayByDepth = mapByDepth(clayLayer, clayFactor);
  const siltByDepth = mapByDepth(siltLayer, siltFactor);
  const sandByDepth = mapByDepth(sandLayer, sandFactor);

  const horizons: SoilComposition[] = [];

  for (const depth of ALL_DEPTH_CODES) {
    const rawClay = clayByDepth.get(depth);
    const rawSilt = siltByDepth.get(depth);
    const rawSand = sandByDepth.get(depth);

    if (rawClay === undefined || rawSilt === undefined || rawSand === undefined) {
      continue;
    }

    const sum = rawClay + rawSilt + rawSand;
    if (sum <= 0.1) continue;

    // Normalize minor rounding residuals so fractions strictly sum to 100.00%
    const clay = Number(((rawClay / sum) * 100).toFixed(2));
    const silt = Number(((rawSilt / sum) * 100).toFixed(2));
    const sand = Math.max(0, Number((100 - clay - silt).toFixed(2)));

    horizons.push({
      depth,
      clay,
      silt,
      sand,
      rawClay: Number(rawClay.toFixed(2)),
      rawSilt: Number(rawSilt.toFixed(2)),
      rawSand: Number(rawSand.toFixed(2)),
      layers: {
        clay: `clay_${depth}_mean`,
        silt: `silt_${depth}_mean`,
        sand: `sand_${depth}_mean`,
      },
    });
  }

  return horizons;
}

/**
 * Queries ISRIC SoilGrids v2.0 directly from the browser over HTTPS (CORS *),
 * retrieving all 6 soil horizons in a single request plus WRB soil classification.
 */
export async function querySoilGridsPoint(
  lat: number,
  lng: number,
  depth: DepthCode,
): Promise<SoilApiResponse> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new Error('Coordenadas lat/lng inválidas.');
  }

  const cacheKey = `${lat.toFixed(4)}:${lng.toFixed(4)}`;
  const cached = getCachedPoint(cacheKey);

  let horizons: SoilComposition[];
  let edaphology: SoilClassificationMeta | null;

  if (cached) {
    horizons = cached.horizons;
    edaphology = cached.edaphology;
  } else {
    const [fetchedHorizons, fetchedEdaphology] = await Promise.all([
      fetchAllDepthHorizons(lat, lng),
      fetchWrbClassification(lat, lng),
    ]);
    horizons = fetchedHorizons;
    edaphology = fetchedEdaphology;
    setCachedPoint(cacheKey, { horizons, edaphology });
  }

  const activeComposition = horizons.find((h) => h.depth === depth) ?? null;

  return {
    available: activeComposition !== null,
    reason:
      activeComposition === null
        ? 'Sin datos edafológicos en este píxel (cuerpo de agua, zona urbana no muestreada o roca expuesta en ISRIC SoilGrids).'
        : undefined,
    lat,
    lng,
    depth,
    composition: activeComposition,
    profile: horizons,
    edaphology,
    source: SOILGRIDS_SOURCE_LABEL,
    fetchedAt: new Date().toISOString(),
  };
}
