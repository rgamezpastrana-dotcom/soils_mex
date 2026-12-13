import {
  buildSoilGridsGetMapUrl,
  buildSoilGridsLegendUrl,
  getSoilColorRamp,
} from './soilgridsClient';
import { SOIL_DEPTHS, type BasemapMode, type DepthCode, type SampleRecord, type WmsOverlayMode } from '../types/soil';

const TARGET_DPI = 300;
const PIXELS_PER_METER_300_DPI = Math.round(TARGET_DPI / 0.0254); // 11811 px/m
const EARTH_RADIUS = 6378137;
const ORIGIN_SHIFT = Math.PI * EARTH_RADIUS; // 20037508.342789244

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function injectPngDpi(pngBytes: Uint8Array, dpi: number): Uint8Array {
  if (pngBytes.length < 33 || pngBytes[0] !== 0x89 || pngBytes[1] !== 0x50) {
    return pngBytes;
  }
  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  const ihdrLength = view.getUint32(8, false);
  const insertOffset = 8 + 4 + 4 + ihdrLength + 4;
  if (insertOffset > pngBytes.length) return pngBytes;

  const ppm = dpi === TARGET_DPI ? PIXELS_PER_METER_300_DPI : Math.round(dpi / 0.0254);
  const physChunk = new Uint8Array(21);
  const physView = new DataView(physChunk.buffer);
  physView.setUint32(0, 9, false);
  physChunk[4] = 0x70;
  physChunk[5] = 0x48;
  physChunk[6] = 0x59;
  physChunk[7] = 0x73;
  physView.setUint32(8, ppm, false);
  physView.setUint32(12, ppm, false);
  physChunk[16] = 1;
  physView.setUint32(17, crc32(physChunk.subarray(4, 17)), false);

  const output = new Uint8Array(pngBytes.length + physChunk.length);
  output.set(pngBytes.subarray(0, insertOffset), 0);
  output.set(physChunk, insertOffset);
  output.set(pngBytes.subarray(insertOffset), insertOffset + physChunk.length);
  return output;
}

function lngLatToMercator(lng: number, lat: number): { x: number; y: number } {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const x = (lng * ORIGIN_SHIFT) / 180;
  const y = Math.log(Math.tan(((90 + clampedLat) * Math.PI) / 360)) * EARTH_RADIUS;
  return { x, y };
}

function mercatorToLngLat(x: number, y: number): { lng: number; lat: number } {
  const lng = (x / ORIGIN_SHIFT) * 180;
  const lat = (Math.atan(Math.exp(y / EARTH_RADIUS)) * 360) / Math.PI - 90;
  return { lng, lat };
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function pickDegreeStep(spanDeg: number): number {
  const candidates = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 3, 5, 10];
  for (const step of candidates) {
    const count = spanDeg / step;
    if (count >= 3 && count <= 7) {
      return step;
    }
  }
  return spanDeg > 35 ? 10 : 0.01;
}

function formatDegreeLabel(value: number, axis: 'lat' | 'lng', step: number): string {
  const decimals = step < 0.05 ? 2 : step < 0.5 ? 2 : step < 1 ? 1 : 0;
  const absVal = Math.abs(value).toFixed(decimals);
  if (axis === 'lat') {
    return `${absVal}° ${value >= 0 ? 'N' : 'S'}`;
  }
  return `${absVal}° ${value >= 0 ? 'E' : 'O'}`;
}

function drawCompassRose(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, fontSans: string) {
  ctx.save();
  ctx.translate(cx, cy);

  // Soft crisp circular backdrop
  ctx.beginPath();
  ctx.arc(0, 0, radius + 24, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#CBD5E1';
  ctx.stroke();

  // Inner reference ring
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.62, 0, Math.PI * 2);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#94A3B8';
  ctx.stroke();

  // Intercardinal rays (NE, SE, SW, NW)
  const interLen = radius * 0.58;
  const interHalfW = radius * 0.12;
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((Math.PI / 4) + i * (Math.PI / 2));
    // Left half (shaded)
    ctx.beginPath();
    ctx.moveTo(0, -interLen);
    ctx.lineTo(-interHalfW, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = '#64748B';
    ctx.fill();

    // Right half (white)
    ctx.beginPath();
    ctx.moveTo(0, -interLen);
    ctx.lineTo(interHalfW, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#475569';
    ctx.stroke();
    ctx.restore();
  }

  // Cardinal rays (N, E, S, W)
  const cardLen = radius * 0.88;
  const cardHalfW = radius * 0.17;
  for (let i = 0; i < 4; i++) {
    const isNorth = i === 0;
    ctx.save();
    ctx.rotate(i * (Math.PI / 2));

    // Left half (dark)
    ctx.beginPath();
    ctx.moveTo(0, -cardLen);
    ctx.lineTo(-cardHalfW, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = isNorth ? '#0E7490' : '#0F172A';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = isNorth ? '#0E7490' : '#0F172A';
    ctx.stroke();

    // Right half (white)
    ctx.beginPath();
    ctx.moveTo(0, -cardLen);
    ctx.lineTo(cardHalfW, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = isNorth ? '#0E7490' : '#0F172A';
    ctx.stroke();

    ctx.restore();
  }

  // Center pivot pin
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.08, 0, Math.PI * 2);
  ctx.fillStyle = '#0F172A';
  ctx.fill();

  // Cardinal letters
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 24px ${fontSans}`;
  ctx.fillStyle = '#0E7490';
  ctx.fillText('N', 0, -cardLen - 14);

  ctx.font = `600 18px ${fontSans}`;
  ctx.fillStyle = '#334155';
  ctx.fillText('S', 0, cardLen + 14);
  ctx.fillText('E', cardLen + 14, 1);
  ctx.fillText('O', -cardLen - 14, 1);

  ctx.restore();
}

function drawScaleBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  metersPerExportPx: number,
  centerLat: number,
  fontSans: string,
  fontMono: string,
) {
  const groundMetersPerPx = metersPerExportPx * Math.cos((centerLat * Math.PI) / 180);
  const targetPx = 320;
  const rawMeters = groundMetersPerPx * targetPx;

  const niceMeters = [
    100, 200, 500, 1000, 2000, 4000, 5000, 10000, 20000, 40000, 50000, 100000, 200000, 400000,
    500000, 1000000,
  ];
  let chosenMeters = niceMeters[niceMeters.length - 1];
  for (const m of niceMeters) {
    if (m >= rawMeters * 0.7) {
      chosenMeters = m;
      break;
    }
  }

  const barWidth = Math.max(120, Math.min(480, chosenMeters / groundMetersPerPx));
  const barHeight = 16;
  const boxPadX = 24;
  const boxPadY = 18;
  const boxW = barWidth + boxPadX * 2 + 44;
  const boxH = 104;

  // Approximate print scale at 300 DPI (1 px = 0.0254 / 300 m)
  const scaleDenom = Math.round(groundMetersPerPx / (0.0254 / TARGET_DPI));
  const roundedDenom =
    scaleDenom >= 100000
      ? Math.round(scaleDenom / 10000) * 10000
      : scaleDenom >= 10000
        ? Math.round(scaleDenom / 1000) * 1000
        : Math.round(scaleDenom / 100) * 100;

  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.fillRect(x, y - boxH, boxW, boxH);
  ctx.strokeRect(x, y - boxH, boxW, boxH);

  // Representative scale label
  ctx.fillStyle = '#334155';
  ctx.font = `600 18px ${fontSans}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(
    `Escala gráfica  ·  1 : ${roundedDenom.toLocaleString('es-MX')}`,
    x + boxPadX,
    y - boxH + boxPadY,
  );

  // 4 alternating segments
  const barX = x + boxPadX;
  const barY = y - 48;
  const segW = barWidth / 4;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#0F172A' : '#FFFFFF';
    ctx.fillRect(barX + i * segW, barY, segW, barHeight);
  }
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.strokeRect(barX, barY, barWidth, barHeight);

  // Ticks and unit labels
  const useKm = chosenMeters >= 1000;
  const unit = useKm ? 'km' : 'm';
  const totalVal = useKm ? chosenMeters / 1000 : chosenMeters;
  const midVal = totalVal / 2;

  ctx.fillStyle = '#0F172A';
  ctx.font = `500 18px ${fontMono}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('0', barX, barY + barHeight + 6);
  ctx.textAlign = 'center';
  ctx.fillText(String(midVal), barX + barWidth / 2, barY + barHeight + 6);
  ctx.textAlign = 'right';
  ctx.fillText(`${totalVal} ${unit}`, barX + barWidth + 28, barY + barHeight + 6);

  ctx.restore();
}

export interface MapExportConfig {
  showTitle: boolean;
  customTitle: string;
  showLegend: boolean;
  showCoordinates: boolean;
  showScaleBar: boolean;
  showNorthArrow: boolean;
  showSamples: boolean;
}

export interface ExportMapOptions {
  bounds: {
    south: number;
    west: number;
    north: number;
    east: number;
  };
  center: {
    lat: number;
    lng: number;
  };
  basemap: BasemapMode;
  basemapUrl: string;
  referenceUrl?: string;
  basemapMaxZoom: number;
  wmsOverlay: WmsOverlayMode;
  wmsLayerName: string | null;
  wmsLayerTitle: string;
  wmsOpacity: number;
  depth: DepthCode;
  samples: SampleRecord[];
  activeSampleId: string | null;
  selectedCoords: { lat: number; lng: number } | null;
  config: MapExportConfig;
}

export async function exportCartographicMapPng(options: ExportMapOptions): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Fallback safely to system fonts
    }
  }

  const { config } = options;
  const SANS = '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const MONO = '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

  const WIDTH = 2400;
  const HEIGHT = 1720;
  const OUTER_PAD = 72;
  const HEADER_H = config.showTitle ? 128 : 0;
  const FOOTER_H = 66;
  const LEGEND_W = config.showLegend ? 460 : 0;
  const LEGEND_GAP = config.showLegend ? 44 : 0;

  const COORD_PAD_X = config.showCoordinates ? 116 : 0;
  const COORD_PAD_Y = config.showCoordinates ? 64 : 0;

  const contentTop = OUTER_PAD + HEADER_H;
  const contentBottom = HEIGHT - OUTER_PAD - FOOTER_H;
  const contentLeft = OUTER_PAD;
  const contentRight = WIDTH - OUTER_PAD - LEGEND_W - LEGEND_GAP;

  const mapX = Math.round(contentLeft + COORD_PAD_X);
  const mapY = Math.round(contentTop + COORD_PAD_Y);
  const mapW = Math.round(contentRight - contentLeft - COORD_PAD_X * 2);
  const mapH = Math.round(contentBottom - contentTop - COORD_PAD_Y * 2);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No fue posible inicializar el lienzo gráfico para exportar el mapa.');
  }

  // White cartographic sheet background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Compute exact Web Mercator bounding box matching the live Leaflet viewport
  const swM = lngLatToMercator(options.bounds.west, options.bounds.south);
  const neM = lngLatToMercator(options.bounds.east, options.bounds.north);
  const centerM = lngLatToMercator(options.center.lng, options.center.lat);

  const visW = Math.max(100, neM.x - swM.x);
  const visH = Math.max(100, neM.y - swM.y);
  const metersPerPx = Math.max(visW / mapW, visH / mapH);

  const minX = centerM.x - (mapW / 2) * metersPerPx;
  const maxX = centerM.x + (mapW / 2) * metersPerPx;
  const minY = centerM.y - (mapH / 2) * metersPerPx;
  const maxY = centerM.y + (mapH / 2) * metersPerPx;

  const mercToPx = (mx: number, my: number) => ({
    x: mapX + (mx - minX) / metersPerPx,
    y: mapY + (maxY - my) / metersPerPx,
  });

  // Choose clean basemap tile zoom level keeping tile count bounded (<= 64 tiles)
  let tileZ = Math.min(
    options.basemapMaxZoom,
    Math.max(4, Math.ceil(Math.log2((2 * ORIGIN_SHIFT) / (256 * metersPerPx)))),
  );

  const getTileRange = (z: number) => {
    const n = 2 ** z;
    const span = (2 * ORIGIN_SHIFT) / n;
    const txMin = Math.max(0, Math.floor((minX + ORIGIN_SHIFT) / span));
    const txMax = Math.min(n - 1, Math.floor((maxX + ORIGIN_SHIFT) / span));
    const tyMin = Math.max(0, Math.floor((ORIGIN_SHIFT - maxY) / span));
    const tyMax = Math.min(n - 1, Math.floor((ORIGIN_SHIFT - minY) / span));
    return { n, span, txMin, txMax, tyMin, tyMax };
  };

  let range = getTileRange(tileZ);
  while (tileZ > 4 && (range.txMax - range.txMin + 1) * (range.tyMax - range.tyMin + 1) > 64) {
    tileZ -= 1;
    range = getTileRange(tileZ);
  }

  const buildTileUrl = (template: string, z: number, x: number, y: number) =>
    template
      .replace('{s}', 'a')
      .replace('{z}', String(z))
      .replace('{x}', String(x))
      .replace('{y}', String(y));

  // Fetch all basemap tiles, optional reference tiles, single-pass CONABIO WMS image, and legend in parallel
  const tileCoords: Array<{ tx: number; ty: number }> = [];
  for (let tx = range.txMin; tx <= range.txMax; tx++) {
    for (let ty = range.tyMin; ty <= range.tyMax; ty++) {
      tileCoords.push({ tx, ty });
    }
  }

  const baseTilesPromise = Promise.all(
    tileCoords.map(async ({ tx, ty }) => ({
      tx,
      ty,
      img: await loadImage(buildTileUrl(options.basemapUrl, tileZ, tx, ty)),
    })),
  );

  const refTilesPromise = options.referenceUrl
    ? Promise.all(
        tileCoords.map(async ({ tx, ty }) => ({
          tx,
          ty,
          img: await loadImage(buildTileUrl(options.referenceUrl!, tileZ, tx, ty)),
        })),
      )
    : Promise.resolve([]);

  // Single-pass crisp ISRIC SoilGrids WMS image matching the exact EPSG:3857 map frame BBOX
  const maxWmsDim = 1800;
  const wmsScale = Math.min(1, maxWmsDim / Math.max(mapW, mapH));
  const wmsW = Math.max(64, Math.round(mapW * wmsScale));
  const wmsH = Math.max(64, Math.round(mapH * wmsScale));

  const wmsUrl = buildSoilGridsGetMapUrl(
    options.wmsOverlay,
    options.depth,
    [minX, minY, maxX, maxY],
    wmsW,
    wmsH,
  );
  const wmsImagePromise = wmsUrl ? loadImage(wmsUrl) : Promise.resolve(null);

  const colorRamp = getSoilColorRamp(options.wmsOverlay);
  const legendUrl =
    config.showLegend && !colorRamp
      ? buildSoilGridsLegendUrl(options.wmsOverlay, options.depth)
      : null;
  const legendImagePromise = legendUrl ? loadImage(legendUrl) : Promise.resolve(null);

  const [baseTiles, refTiles, wmsImg, legendImg] = await Promise.all([
    baseTilesPromise,
    refTilesPromise,
    wmsImagePromise,
    legendImagePromise,
  ]);

  const depthMeta = SOIL_DEPTHS.find((d) => d.code === options.depth);
  const depthLabel = depthMeta?.label ?? options.depth;
  const depthSlug = depthMeta ? `${depthMeta.minCm}-${depthMeta.maxCm}cm` : options.depth;
  const todayStr = new Date().toISOString().slice(0, 10);

  // 1. Optional Title Header
  if (config.showTitle) {
    const titleText =
      config.customTitle.trim() || 'MAPA DIGITAL DE PROPIEDADES DEL SUELO';
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 42px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(titleText, OUTER_PAD, OUTER_PAD + 44);

    const subtitleParts = [
      options.wmsLayerName ? `Capa: ${options.wmsLayerTitle}` : 'Mapa base cartográfico',
      options.wmsOverlay !== 'none' && options.wmsOverlay !== 'edaphology'
        ? `Profundidad: ${depthLabel}`
        : null,
      'Sistema de referencia: WGS84 (EPSG:4326) / Web Mercator',
    ].filter(Boolean);

    ctx.fillStyle = '#475569';
    ctx.font = `400 22px ${SANS}`;
    ctx.fillText(subtitleParts.join(' · '), OUTER_PAD, OUTER_PAD + 84);

    ctx.fillStyle = '#64748B';
    ctx.font = `500 20px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(todayStr, WIDTH - OUTER_PAD, OUTER_PAD + 44);

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(OUTER_PAD, OUTER_PAD + 106);
    ctx.lineTo(WIDTH - OUTER_PAD, OUTER_PAD + 106);
    ctx.stroke();
  }

  // 2. Render Clipped Map Frame (Basemap + CONABIO WMS + Reference Labels + Graticule + Samples)
  ctx.save();
  ctx.beginPath();
  ctx.rect(mapX, mapY, mapW, mapH);
  ctx.clip();

  // Neutral ocean/canvas backdrop inside map frame
  ctx.fillStyle = '#E8EEF5';
  ctx.fillRect(mapX, mapY, mapW, mapH);

  // Draw basemap tiles
  for (const { tx, ty, img } of baseTiles) {
    if (!img) continue;
    const tMinX = tx * range.span - ORIGIN_SHIFT;
    const tMaxX = (tx + 1) * range.span - ORIGIN_SHIFT;
    const tMaxY = ORIGIN_SHIFT - ty * range.span;
    const tMinY = ORIGIN_SHIFT - (ty + 1) * range.span;
    const tl = mercToPx(tMinX, tMaxY);
    const br = mercToPx(tMaxX, tMinY);
    ctx.drawImage(img, tl.x, tl.y, br.x - tl.x + 0.6, br.y - tl.y + 0.6);
  }

  // Draw CONABIO WMS layer
  if (wmsImg) {
    ctx.save();
    ctx.globalAlpha = options.wmsOpacity;
    ctx.drawImage(wmsImg, mapX, mapY, mapW, mapH);
    ctx.restore();
  }

  // Draw Esri reference borders/city labels on top of WMS
  for (const { tx, ty, img } of refTiles) {
    if (!img) continue;
    const tMinX = tx * range.span - ORIGIN_SHIFT;
    const tMaxX = (tx + 1) * range.span - ORIGIN_SHIFT;
    const tMaxY = ORIGIN_SHIFT - ty * range.span;
    const tMinY = ORIGIN_SHIFT - (ty + 1) * range.span;
    const tl = mercToPx(tMinX, tMaxY);
    const br = mercToPx(tMaxX, tMinY);
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.drawImage(img, tl.x, tl.y, br.x - tl.x + 0.6, br.y - tl.y + 0.6);
    ctx.restore();
  }

  // Compute WGS84 bounds for coordinate graticule & border ticks
  const swGeo = mercatorToLngLat(minX, minY);
  const neGeo = mercatorToLngLat(maxX, maxY);
  const lngStep = pickDegreeStep(neGeo.lng - swGeo.lng);
  const latStep = pickDegreeStep(neGeo.lat - swGeo.lat);

  const lngTicks: number[] = [];
  const firstLng = Math.ceil(swGeo.lng / lngStep) * lngStep;
  for (let v = firstLng; v <= neGeo.lng + 1e-6; v += lngStep) {
    lngTicks.push(Number(v.toFixed(6)));
  }

  const latTicks: number[] = [];
  const firstLat = Math.ceil(swGeo.lat / latStep) * latStep;
  for (let v = firstLat; v <= neGeo.lat + 1e-6; v += latStep) {
    latTicks.push(Number(v.toFixed(6)));
  }

  // Subtle internal coordinate gridlines when coordinate marks are enabled
  if (config.showCoordinates) {
    ctx.save();
    ctx.strokeStyle =
      options.basemap === 'satellite'
        ? 'rgba(255, 255, 255, 0.28)'
        : 'rgba(15, 23, 42, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 6]);

    for (const lng of lngTicks) {
      const m = lngLatToMercator(lng, options.center.lat);
      const px = mercToPx(m.x, m.y).x;
      ctx.beginPath();
      ctx.moveTo(px, mapY);
      ctx.lineTo(px, mapY + mapH);
      ctx.stroke();
    }

    for (const lat of latTicks) {
      const m = lngLatToMercator(options.center.lng, lat);
      const py = mercToPx(m.x, m.y).y;
      ctx.beginPath();
      ctx.moveTo(mapX, py);
      ctx.lineTo(mapX + mapW, py);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw user sampled points on the map
  const orderedSamples = [...options.samples].sort((a, b) => a.index - b.index);
  if (config.showSamples) {
    for (const s of orderedSamples) {
      if (s.id === options.activeSampleId) continue;
      const m = lngLatToMercator(s.lng, s.lat);
      const p = mercToPx(m.x, m.y);
      if (p.x < mapX - 30 || p.x > mapX + mapW + 30 || p.y < mapY - 30 || p.y > mapY + mapH + 30) {
        continue;
      }

      ctx.beginPath();
      ctx.arc(p.x, p.y, 17, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#334155';
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 18px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(s.index), p.x, p.y + 1);
    }

    // Active sample pin (or active selected coordinate)
    const activeSample = orderedSamples.find((s) => s.id === options.activeSampleId) ?? null;
    const activeCoord = activeSample
      ? { lat: activeSample.lat, lng: activeSample.lng, index: activeSample.index }
      : options.selectedCoords
        ? { lat: options.selectedCoords.lat, lng: options.selectedCoords.lng, index: null }
        : null;

    if (activeCoord) {
      const m = lngLatToMercator(activeCoord.lng, activeCoord.lat);
      const p = mercToPx(m.x, m.y);
      if (p.x >= mapX - 40 && p.x <= mapX + mapW + 40 && p.y >= mapY - 40 && p.y <= mapY + mapH + 40) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 28, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(14, 116, 144, 0.22)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#0E7490';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(p.x, p.y, 18, 0, Math.PI * 2);
        ctx.fillStyle = '#0E7490';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();

        if (activeCoord.index !== null) {
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `700 19px ${MONO}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(activeCoord.index), p.x, p.y + 1);
        }
      }
    }
  }

  // 3. Optional Compass Rose (inside upper-right of map frame)
  if (config.showNorthArrow) {
    drawCompassRose(ctx, mapX + mapW - 102, mapY + 102, 58, SANS);
  }

  // 4. Optional Metric Scale Bar (inside lower-left of map frame)
  if (config.showScaleBar) {
    drawScaleBar(ctx, mapX + 28, mapY + mapH - 28, metersPerPx, options.center.lat, SANS, MONO);
  }

  ctx.restore();

  // 5. Crisp Cartographic Neatline Frame & Optional Coordinate Marks
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 3;
  ctx.strokeRect(mapX, mapY, mapW, mapH);

  if (config.showCoordinates) {
    // Double neatline outer hairline
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(mapX - 6, mapY - 6, mapW + 12, mapH + 12);

    ctx.strokeStyle = '#0F172A';
    ctx.fillStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.font = `500 19px ${MONO}`;

    // Top & Bottom Longitude ticks
    for (const lng of lngTicks) {
      const m = lngLatToMercator(lng, options.center.lat);
      const px = mercToPx(m.x, m.y).x;
      if (px < mapX + 20 || px > mapX + mapW - 20) continue;
      const lbl = formatDegreeLabel(lng, 'lng', lngStep);

      // Top tick
      ctx.beginPath();
      ctx.moveTo(px, mapY - 6);
      ctx.lineTo(px, mapY - 18);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(lbl, px, mapY - 24);

      // Bottom tick
      ctx.beginPath();
      ctx.moveTo(px, mapY + mapH + 6);
      ctx.lineTo(px, mapY + mapH + 18);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(lbl, px, mapY + mapH + 24);
    }

    // Left & Right Latitude ticks
    for (const lat of latTicks) {
      const m = lngLatToMercator(options.center.lng, lat);
      const py = mercToPx(m.x, m.y).y;
      if (py < mapY + 18 || py > mapY + mapH - 18) continue;
      const lbl = formatDegreeLabel(lat, 'lat', latStep);

      // Left tick
      ctx.beginPath();
      ctx.moveTo(mapX - 6, py);
      ctx.lineTo(mapX - 18, py);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, mapX - 24, py);

      // Right tick
      ctx.beginPath();
      ctx.moveTo(mapX + mapW + 6, py);
      ctx.lineTo(mapX + mapW + 18, py);
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, mapX + mapW + 24, py);
    }
  }

  // 6. Optional Symbology / Legend Panel (dedicated right-hand column)
  if (config.showLegend) {
    const legX = WIDTH - OUTER_PAD - LEGEND_W;
    const legY = contentTop;
    const legH = contentBottom - contentTop;

    ctx.fillStyle = '#F8FAFC';
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.fillRect(legX, legY, LEGEND_W, legH);
    ctx.strokeRect(legX, legY, LEGEND_W, legH);

    let cursorY = legY + 42;
    const padX = legX + 28;
    const innerW = LEGEND_W - 56;

    // Symbology heading
    ctx.fillStyle = '#0F172A';
    ctx.font = `700 26px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('SIMBOLOGÍA', padX, cursorY);
    cursorY += 16;

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX, cursorY);
    ctx.lineTo(padX + innerW, cursorY);
    ctx.stroke();
    cursorY += 36;

    // Active CONABIO WMS Layer legend graphic
    if (options.wmsLayerName) {
      ctx.fillStyle = '#0F172A';
      ctx.font = `600 21px ${SANS}`;
      ctx.fillText(options.wmsLayerTitle, padX, cursorY);
      cursorY += 26;

      if (colorRamp) {
        ctx.fillStyle = '#64748B';
        ctx.font = `500 18px ${MONO}`;
        ctx.fillText(`Profundidad: ${depthLabel} (%)`, padX, cursorY);
        cursorY += 22;

        const rowH = 38;
        const boxPad = 18;
        const cols = 2;
        const rows = Math.ceil(colorRamp.length / cols);
        const boxH = rows * rowH + boxPad * 2;
        const colW = (innerW - boxPad * 2) / cols;

        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.5;
        ctx.fillRect(padX, cursorY, innerW, boxH);
        ctx.strokeRect(padX, cursorY, innerW, boxH);

        colorRamp.forEach((stop, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const sx = padX + boxPad + col * colW;
          const sy = cursorY + boxPad + row * rowH;

          ctx.fillStyle = stop.color;
          ctx.fillRect(sx, sy + 4, 34, 24);
          ctx.strokeStyle = '#94A3B8';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(sx, sy + 4, 34, 24);

          ctx.fillStyle = '#1E293B';
          ctx.font = `500 18px ${MONO}`;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(stop.label, sx + 44, sy + 16);
        });

        ctx.textBaseline = 'alphabetic';
        cursorY += boxH + 34;
      } else if (legendImg) {
        const maxLegW = innerW - 20;
        const maxLegH = 440;
        const scale = Math.min(2.2, maxLegW / legendImg.width, maxLegH / legendImg.height);
        const drawW = Math.round(legendImg.width * scale);
        const drawH = Math.round(legendImg.height * scale);

        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1.5;
        ctx.fillRect(padX, cursorY, innerW, drawH + 24);
        ctx.strokeRect(padX, cursorY, innerW, drawH + 24);
        ctx.drawImage(legendImg, padX + 12, cursorY + 12, drawW, drawH);
        cursorY += drawH + 46;
      }
    } else {
      ctx.fillStyle = '#64748B';
      ctx.font = `400 19px ${SANS}`;
      ctx.fillText('Sin capa temática activa', padX, cursorY);
      cursorY += 38;
    }

    // Sample points legend symbols
    if (config.showSamples && (orderedSamples.length > 0 || options.selectedCoords)) {
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX, cursorY);
      ctx.lineTo(padX + innerW, cursorY);
      ctx.stroke();
      cursorY += 36;

      ctx.fillStyle = '#0F172A';
      ctx.font = `600 21px ${SANS}`;
      ctx.fillText('Puntos de muestreo', padX, cursorY);
      cursorY += 36;

      // Active point symbol
      ctx.beginPath();
      ctx.arc(padX + 16, cursorY - 6, 13, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(14, 116, 144, 0.22)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(padX + 16, cursorY - 6, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#0E7490';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.fillStyle = '#334155';
      ctx.font = `400 19px ${SANS}`;
      ctx.fillText('Punto seleccionado activo', padX + 42, cursorY);
      cursorY += 36;

      if (orderedSamples.length > 1) {
        ctx.beginPath();
        ctx.arc(padX + 16, cursorY - 6, 11, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#334155';
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.font = `700 13px ${MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('n', padX + 16, cursorY - 5);

        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = '#334155';
        ctx.font = `400 19px ${SANS}`;
        ctx.fillText('Otros puntos muestreados', padX + 42, cursorY);
        cursorY += 36;
      }

      // Compact list of plotted samples (up to what fits cleanly inside legend box)
      const maxListY = legY + legH - 95;
      if (orderedSamples.length > 0 && cursorY + 40 < maxListY) {
        cursorY += 8;
        ctx.fillStyle = '#64748B';
        ctx.font = `600 17px ${SANS}`;
        ctx.fillText(`Muestras (${depthLabel})`, padX, cursorY);
        cursorY += 26;

        for (const s of orderedSamples) {
          if (cursorY > maxListY) {
            ctx.fillStyle = '#64748B';
            ctx.font = `italic 16px ${SANS}`;
            ctx.fillText(`… y ${orderedSamples.length - orderedSamples.indexOf(s)} más`, padX, cursorY);
            break;
          }
          ctx.fillStyle = s.id === options.activeSampleId ? '#0E7490' : '#0F172A';
          ctx.font = `700 17px ${MONO}`;
          ctx.fillText(`#${s.index}`, padX, cursorY);

          ctx.fillStyle = '#0F172A';
          ctx.font = `500 17px ${SANS}`;
          ctx.fillText(s.usdaClassName, padX + 46, cursorY);

          cursorY += 22;
          ctx.fillStyle = '#64748B';
          ctx.font = `400 15px ${MONO}`;
          ctx.fillText(
            `${s.lat.toFixed(3)}°N, ${s.lng.toFixed(3)}°O · A:${s.composition.clay.toFixed(0)} L:${s.composition.silt.toFixed(0)} Ar:${s.composition.sand.toFixed(0)}%`,
            padX + 46,
            cursorY,
          );
          cursorY += 28;
        }
      }
    }

    // CRS / Datum box pinned at bottom of legend column
    const crsY = legY + legH - 64;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX, crsY - 16);
    ctx.lineTo(padX + innerW, crsY - 16);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = `600 16px ${SANS}`;
    ctx.fillText('Datum: WGS84 · Proyección: Web Mercator', padX, crsY + 6);
    ctx.fillStyle = '#64748B';
    ctx.font = `400 15px ${SANS}`;
    ctx.fillText('Fuente: ISRIC SoilGrids v2.0 (250 m)', padX, crsY + 30);
  }

  // 7. Bottom Footer Credits
  const footerY = HEIGHT - OUTER_PAD + 14;
  ctx.fillStyle = '#64748B';
  ctx.font = `400 20px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(
    'Fuente: ISRIC SoilGrids v2.0 (250 m) · Mapa base: Esri.',
    OUTER_PAD,
    footerY,
  );
  ctx.textAlign = 'right';
  ctx.font = `500 20px ${SANS}`;
  ctx.fillText('R. Gámez-Pastrana • Universidad Veracruzana', WIDTH - OUTER_PAD, footerY);

  // Encode PNG + embed 300 DPI metadata chunk
  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('No fue posible generar el archivo PNG del mapa.'));
      },
      'image/png',
      1,
    );
  });

  const rawBuffer = await rawBlob.arrayBuffer();
  const dpiPngBytes = injectPngDpi(new Uint8Array(rawBuffer), TARGET_DPI);
  const dpiBuffer = new ArrayBuffer(dpiPngBytes.byteLength);
  new Uint8Array(dpiBuffer).set(dpiPngBytes);
  const finalBlob = new Blob([dpiBuffer], { type: 'image/png' });

  const downloadUrl = URL.createObjectURL(finalBlob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = `mapa_suelos_soilgrids_${depthSlug}_${todayStr}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1500);
}
