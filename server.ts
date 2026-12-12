import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const CONABIO_WMS_BASE = 'http://geoportal.conabio.gob.mx/geoservices/wms';

const VALID_DEPTHS = new Set(['05cm', '15cm', '30cm', '60cm', '90cm', '200cm']);
const DEPTH_LIST = ['05cm', '15cm', '30cm', '60cm', '90cm', '200cm'] as const;

const ALLOWED_WMS_LAYERS = new Set([
  'cnb:cly_05cm_pgw',
  'cnb:cly_15cm_pgw',
  'cnb:cly_30cm_pgw',
  'cnb:cly_60cm_pgw',
  'cnb:cly_90cm_pgw',
  'cnb:cly_200cm_pgw',
  'cnb:slt_05cm_pgw',
  'cnb:slt_15cm_pgw',
  'cnb:slt_30cm_pgw',
  'cnb:slt_60cm_pgw',
  'cnb:slt_90cm_pgw',
  'cnb:slt_200cm_pgw',
  'cnb:snd_05cm_pgw',
  'cnb:snd_15cm_pgw',
  'cnb:snd_30cm_pgw',
  'cnb:snd_60cm_pgw',
  'cnb:snd_90cm_pgw',
  'cnb:snd_200cm_pgw',
  'cnb:eda251mgw',
]);

const ALLOWED_SRS = new Set(['EPSG:3857', 'EPSG:4326', 'EPSG:900913']);

// Bounded in-memory LRU cache to keep repeated point queries instantaneous
const MAX_CACHE_ENTRIES = 300;
const soilCache = new Map<string, unknown>();

function getCached<T>(key: string): T | undefined {
  if (!soilCache.has(key)) return undefined;
  const val = soilCache.get(key) as T;
  soilCache.delete(key);
  soilCache.set(key, val);
  return val;
}

function setCached(key: string, value: unknown): void {
  if (soilCache.has(key)) {
    soilCache.delete(key);
  } else if (soilCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = soilCache.keys().next().value;
    if (oldestKey) soilCache.delete(oldestKey);
  }
  soilCache.set(key, value);
}

function parseCoordinate(raw: unknown, min: number, max: number): number | null {
  if (typeof raw !== 'string') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

function isValidSoilValue(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= 100.5;
}

interface GeoServerFeature {
  id?: string;
  properties?: Record<string, unknown>;
}

interface GeoServerFeatureCollection {
  features?: GeoServerFeature[];
}

async function queryConabioGetFeatureInfo(
  lat: number,
  lng: number,
  layers: string[],
  featureCount: number,
): Promise<GeoServerFeature[]> {
  const delta = 0.025;
  const minLng = lng - delta;
  const maxLng = lng + delta;
  const minLat = lat - delta;
  const maxLat = lat + delta;
  const layerCsv = layers.join(',');

  const params = new URLSearchParams({
    SERVICE: 'WMS',
    VERSION: '1.1.1',
    REQUEST: 'GetFeatureInfo',
    LAYERS: layerCsv,
    QUERY_LAYERS: layerCsv,
    INFO_FORMAT: 'application/json',
    SRS: 'EPSG:4326',
    BBOX: `${minLng.toFixed(6)},${minLat.toFixed(6)},${maxLng.toFixed(6)},${maxLat.toFixed(6)}`,
    WIDTH: '101',
    HEIGHT: '101',
    X: '50',
    Y: '50',
    FEATURE_COUNT: String(featureCount),
  });

  const url = `${CONABIO_WMS_BASE}?${params.toString()}`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: {
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`CONABIO Geoportal respondió con estado ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('json')) {
    throw new Error('El Geoportal de la CONABIO devolvió un formato inesperado.');
  }

  const json = (await response.json()) as GeoServerFeatureCollection;
  return Array.isArray(json.features) ? json.features : [];
}

async function fetchDepthComposition(lat: number, lng: number, depth: string) {
  const clayLayer = `cnb:cly_${depth}_pgw`;
  const siltLayer = `cnb:slt_${depth}_pgw`;
  const sandLayer = `cnb:snd_${depth}_pgw`;

  const features = await queryConabioGetFeatureInfo(
    lat,
    lng,
    [clayLayer, siltLayer, sandLayer],
    5,
  );

  if (features.length < 3) {
    return null;
  }

  const rawClay = features[0]?.properties?.GRAY_INDEX;
  const rawSilt = features[1]?.properties?.GRAY_INDEX;
  const rawSand = features[2]?.properties?.GRAY_INDEX;

  if (!isValidSoilValue(rawClay) || !isValidSoilValue(rawSilt) || !isValidSoilValue(rawSand)) {
    return null;
  }

  const sum = rawClay + rawSilt + rawSand;
  if (sum <= 0.1) {
    return null;
  }

  // Normalize tiny floating-point residuals so components strictly sum to 100.00%
  const clay = Number(((rawClay / sum) * 100).toFixed(2));
  const silt = Number(((rawSilt / sum) * 100).toFixed(2));
  const sand = Number((100 - clay - silt).toFixed(2));

  return {
    depth,
    clay,
    silt,
    sand: Math.max(0, sand),
    rawClay: Number(rawClay.toFixed(2)),
    rawSilt: Number(rawSilt.toFixed(2)),
    rawSand: Number(rawSand.toFixed(2)),
    layers: {
      clay: clayLayer,
      silt: siltLayer,
      sand: sandLayer,
    },
  };
}

function cleanConabioField(val: unknown): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || trimmed.toUpperCase() === 'ND' || trimmed.toUpperCase() === 'N/A') {
    return null;
  }
  return trimmed;
}

async function fetchEdaphologyMeta(lat: number, lng: number) {
  try {
    const features = await queryConabioGetFeatureInfo(lat, lng, ['cnb:eda251mgw'], 2);
    const props = features[0]?.properties;
    if (!props) return null;
    return {
      soilCode: cleanConabioField(props.sue1),
      soilName: cleanConabioField(props.descripcio),
      textureGroup: cleanConabioField(props.desc_tex),
      physicalPhase: cleanConabioField(props.desc_fasfi),
      chemicalPhase: cleanConabioField(props.desc_faqui),
      observation: cleanConabioField(props.observacio),
    };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();

  app.get('/api/soil', async (req, res) => {
    const lat = parseCoordinate(req.query.lat, -90, 90);
    const lng = parseCoordinate(req.query.lng, -180, 180);
    const rawDepth = typeof req.query.depth === 'string' ? req.query.depth : '05cm';
    const depth = VALID_DEPTHS.has(rawDepth) ? rawDepth : '05cm';

    if (lat === null || lng === null) {
      res.status(400).json({ error: 'Coordenadas lat/lng inválidas.' });
      return;
    }

    // Coarse Mexico territorial envelope check before calling CONABIO
    if (lat < 14.0 || lat > 33.2 || lng < -118.8 || lng > -86.2) {
      res.json({
        available: false,
        reason:
          'Ubicación fuera de la cobertura nacional del Mapa Digital de Suelos de la CONABIO (México).',
        lat,
        lng,
        depth,
        composition: null,
        edaphology: null,
        source: 'CONABIO · Geoportal SNIB (Mapeo Digital de Suelos 1000 m)',
        fetchedAt: new Date().toISOString(),
      });
      return;
    }

    const cacheKey = `soil:${lat.toFixed(4)}:${lng.toFixed(4)}:${depth}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const [composition, edaphology] = await Promise.all([
        fetchDepthComposition(lat, lng, depth),
        fetchEdaphologyMeta(lat, lng),
      ]);

      const payload = {
        available: composition !== null,
        reason:
          composition === null
            ? 'Sin datos edafológicos en este píxel (cuerpo de agua, zona urbana no muestreada o fuera de cobertura terrestre).'
            : undefined,
        lat,
        lng,
        depth,
        composition,
        edaphology,
        source: 'CONABIO · Geoportal SNIB (Mapeo Digital de Suelos 1000 m)',
        fetchedAt: new Date().toISOString(),
      };

      setCached(cacheKey, payload);
      res.json(payload);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error al consultar el Geoportal de la CONABIO.';
      res.status(502).json({
        error: 'No fue posible consultar el Geoportal de la CONABIO en este momento.',
        detail: message,
      });
    }
  });

  app.get('/api/soil/profile', async (req, res) => {
    const lat = parseCoordinate(req.query.lat, -90, 90);
    const lng = parseCoordinate(req.query.lng, -180, 180);

    if (lat === null || lng === null) {
      res.status(400).json({ error: 'Coordenadas lat/lng inválidas.' });
      return;
    }

    if (lat < 14.0 || lat > 33.2 || lng < -118.8 || lng > -86.2) {
      res.json({
        available: false,
        lat,
        lng,
        horizons: [],
        source: 'CONABIO · Geoportal SNIB (Mapeo Digital de Suelos 1000 m)',
      });
      return;
    }

    const cacheKey = `profile:${lat.toFixed(4)}:${lng.toFixed(4)}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const results = await Promise.all(
        DEPTH_LIST.map((d) => fetchDepthComposition(lat, lng, d).catch(() => null)),
      );
      const horizons = results.filter((item): item is NonNullable<typeof item> => item !== null);
      const payload = {
        available: horizons.length > 0,
        lat,
        lng,
        horizons,
        source: 'CONABIO · Geoportal SNIB (Mapeo Digital de Suelos 1000 m)',
      };
      setCached(cacheKey, payload);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Error al obtener el perfil vertical de suelos en CONABIO.' });
    }
  });

  // Strict allowlisted WMS proxy for CONABIO soil raster tiles and legend graphics
  app.get('/api/wms', async (req, res) => {
    const rawRequest = String(req.query.request || req.query.REQUEST || 'GetMap');
    const rawLayer = String(
      req.query.layers || req.query.LAYERS || req.query.layer || req.query.LAYER || '',
    );

    if (!ALLOWED_WMS_LAYERS.has(rawLayer)) {
      res.status(400).json({ error: 'Capa WMS no permitida.' });
      return;
    }

    const upstreamParams = new URLSearchParams({
      SERVICE: 'WMS',
      VERSION: '1.1.1',
      FORMAT: 'image/png',
    });

    if (rawRequest === 'GetLegendGraphic') {
      upstreamParams.set('REQUEST', 'GetLegendGraphic');
      upstreamParams.set('LAYER', rawLayer);
      upstreamParams.set('TRANSPARENT', 'true');
      upstreamParams.set('LEGEND_OPTIONS', 'fontName:SansSerif;fontSize:11;fontAntiAliasing:true');
    } else if (rawRequest === 'GetMap') {
      const bboxStr = String(req.query.bbox || req.query.BBOX || '');
      const bboxParts = bboxStr.split(',').map(Number);
      if (bboxParts.length !== 4 || bboxParts.some((n) => !Number.isFinite(n))) {
        res.status(400).json({ error: 'Parámetro BBOX inválido.' });
        return;
      }

      const width = Number(req.query.width || req.query.WIDTH || 256);
      const height = Number(req.query.height || req.query.HEIGHT || 256);
      if (
        !Number.isInteger(width) ||
        !Number.isInteger(height) ||
        width < 16 ||
        width > 2048 ||
        height < 16 ||
        height > 2048
      ) {
        res.status(400).json({ error: 'Dimensiones de tesela WMS inválidas.' });
        return;
      }

      const rawSrs = String(req.query.srs || req.query.SRS || req.query.crs || req.query.CRS || 'EPSG:3857');
      const srs = ALLOWED_SRS.has(rawSrs) ? rawSrs : 'EPSG:3857';

      upstreamParams.set('REQUEST', 'GetMap');
      upstreamParams.set('LAYERS', rawLayer);
      upstreamParams.set('STYLES', '');
      upstreamParams.set('TRANSPARENT', 'true');
      upstreamParams.set('SRS', srs);
      upstreamParams.set('BBOX', bboxParts.join(','));
      upstreamParams.set('WIDTH', String(width));
      upstreamParams.set('HEIGHT', String(height));
    } else {
      res.status(400).json({ error: 'Operación WMS no permitida.' });
      return;
    }

    try {
      const upstreamUrl = `${CONABIO_WMS_BASE}?${upstreamParams.toString()}`;
      const upstreamRes = await fetch(upstreamUrl, {
        signal: AbortSignal.timeout(15000),
      });

      if (!upstreamRes.ok) {
        res.status(502).end();
        return;
      }

      const contentType = upstreamRes.headers.get('content-type') || 'image/png';
      if (!contentType.startsWith('image/')) {
        res.status(502).end();
        return;
      }

      const arrayBuf = await upstreamRes.arrayBuffer();
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(Buffer.from(arrayBuf));
    } catch {
      res.status(504).end();
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor Edafología México ejecutándose en http://0.0.0.0:${PORT}`);
  });
}

startServer();
