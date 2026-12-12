import { USDA_CLASSES, classifyUsdaTexture, ternaryToSvg } from './usdaTexture';
import { SOIL_DEPTHS, type DepthCode, type SampleRecord } from '../types/soil';

const TARGET_DPI = 300;
const PIXELS_PER_METER_300_DPI = Math.round(TARGET_DPI / 0.0254); // 11811 px/m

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

/**
 * Injects a valid PNG pHYs chunk right after IHDR so image editors, Word, QGIS,
 * and print pipelines read the exact physical resolution (300 DPI).
 */
function injectPngDpi(pngBytes: Uint8Array, dpi: number): Uint8Array {
  // Verify PNG signature (8 bytes)
  if (pngBytes.length < 33 || pngBytes[0] !== 0x89 || pngBytes[1] !== 0x50) {
    return pngBytes;
  }

  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  const ihdrLength = view.getUint32(8, false);
  const insertOffset = 8 + 4 + 4 + ihdrLength + 4; // End of IHDR chunk

  if (insertOffset > pngBytes.length) {
    return pngBytes;
  }

  const ppm = dpi === TARGET_DPI ? PIXELS_PER_METER_300_DPI : Math.round(dpi / 0.0254);

  // pHYs chunk = 4 (len) + 4 (type) + 9 (data) + 4 (crc) = 21 bytes
  const physChunk = new Uint8Array(21);
  const physView = new DataView(physChunk.buffer);

  physView.setUint32(0, 9, false); // Data length
  physChunk[4] = 0x70; // 'p'
  physChunk[5] = 0x48; // 'H'
  physChunk[6] = 0x59; // 'Y'
  physChunk[7] = 0x73; // 's'
  physView.setUint32(8, ppm, false); // Pixels per unit, X axis
  physView.setUint32(12, ppm, false); // Pixels per unit, Y axis
  physChunk[16] = 1; // Unit specifier: meter

  const crcValue = crc32(physChunk.subarray(4, 17));
  physView.setUint32(17, crcValue, false);

  const output = new Uint8Array(pngBytes.length + physChunk.length);
  output.set(pngBytes.subarray(0, insertOffset), 0);
  output.set(physChunk, insertOffset);
  output.set(pngBytes.subarray(insertOffset), insertOffset + physChunk.length);
  return output;
}

export interface ExportTriangleOptions {
  samples: SampleRecord[];
  activeSampleId: string | null;
  includeAllSamples: boolean;
  depth: DepthCode;
}

/**
 * Generates and downloads a publication-grade 300 DPI PNG (2400 px wide, 8 in)
 * of the USDA Soil Texture Triangle with all plotted CONABIO points and a
 * calibrated legend table.
 */
export async function exportUsdaTrianglePng300Dpi({
  samples,
  activeSampleId,
  includeAllSamples,
  depth,
}: ExportTriangleOptions): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts if font readiness fails
    }
  }

  // Chronological order (#1, #2, ...) for clear scientific table reading
  const orderedAll = [...samples].sort((a, b) => a.index - b.index);
  const activeSample =
    orderedAll.find((s) => s.id === activeSampleId) ?? orderedAll[orderedAll.length - 1] ?? null;

  const plottedSamples = includeAllSamples
    ? orderedAll
    : activeSample
      ? [activeSample]
      : [];

  // 8 inches at 300 DPI = 2400 px wide
  const WIDTH = 2400;
  const MARGIN_X = 160;
  const HEADER_H = 220;

  // Equilateral triangle geometry
  const TRI_SIDE = 1620;
  const TRI_H = (Math.sqrt(3) / 2) * TRI_SIDE; // ~1402.96 px
  const ORIGIN_X = (WIDTH - TRI_SIDE) / 2; // 390 px
  const TOP_Y = HEADER_H + 95;
  const BOTTOM_Y = TOP_Y + TRI_H;

  // Table geometry below the triangle
  const TABLE_TOP = BOTTOM_Y + 215;
  const ROW_H = 66;
  const TABLE_HEADER_H = 68;
  const hasTable = plottedSamples.length > 0;
  const TABLE_H = hasTable ? TABLE_HEADER_H + plottedSamples.length * ROW_H + 36 : 0;
  const FOOTER_H = 120;
  const HEIGHT = Math.ceil(TABLE_TOP + TABLE_H + FOOTER_H);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No fue posible inicializar el lienzo gráfico para la exportación PNG.');
  }

  const SANS = '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const MONO = '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

  // Crisp white print background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Header block
  ctx.fillStyle = '#0F172A';
  ctx.font = `700 54px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('Triángulo Textural del Suelo (USDA)', MARGIN_X, 118);

  const depthMeta = SOIL_DEPTHS.find((d) => d.code === depth);
  const depthLabel = depthMeta?.label ?? depth;
  const depthSlug = depthMeta ? `${depthMeta.minCm}-${depthMeta.maxCm}cm` : depth;

  ctx.fillStyle = '#475569';
  ctx.font = `400 28px ${SANS}`;
  ctx.fillText(
    `MAPA DIGITAL DE PROPIEDADES DEL SUELO · CONABIO (1000 m) · Profundidad: ${depthLabel}`,
    MARGIN_X,
    166,
  );

  // Right-aligned export stamp
  const todayStr = new Date().toISOString().slice(0, 10);
  ctx.fillStyle = '#64748B';
  ctx.font = `500 24px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(
    `${plottedSamples.length} ${plottedSamples.length === 1 ? 'punto' : 'puntos'} · ${depthLabel} · ${todayStr}`,
    WIDTH - MARGIN_X,
    118,
  );

  // Subtle header rule
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(MARGIN_X, 198);
  ctx.lineTo(WIDTH - MARGIN_X, 198);
  ctx.stroke();

  const activeClass = activeSample
    ? classifyUsdaTexture(
        activeSample.composition.clay,
        activeSample.composition.silt,
        activeSample.composition.sand,
      )
    : null;

  const topVertex = { x: ORIGIN_X + TRI_SIDE / 2, y: TOP_Y };
  const bottomLeft = { x: ORIGIN_X, y: BOTTOM_Y };
  const bottomRight = { x: ORIGIN_X + TRI_SIDE, y: BOTTOM_Y };

  // Clip interior to equilateral triangle
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(topVertex.x, topVertex.y);
  ctx.lineTo(bottomLeft.x, bottomLeft.y);
  ctx.lineTo(bottomRight.x, bottomRight.y);
  ctx.closePath();
  ctx.clip();

  // 1. Draw the 12 USDA polygons
  for (const cls of USDA_CLASSES) {
    const isActive = activeClass?.id === cls.id;
    ctx.beginPath();
    cls.vertices.forEach(([c, si, sa], idx) => {
      const p = ternaryToSvg(c, si, sa, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();

    ctx.save();
    ctx.globalAlpha = isActive ? 0.25 : 0.48;
    ctx.fillStyle = isActive ? cls.activeFill : cls.fill;
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = isActive ? '#0E7490' : '#64748B';
    ctx.lineWidth = isActive ? 4.5 : 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 2. Draw 10% internal ternary grid lines
  const ticks = [10, 20, 30, 40, 50, 60, 70, 80, 90];
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 1.5;
  for (const t of ticks) {
    const c1 = ternaryToSvg(t, 0, 100 - t, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
    const c2 = ternaryToSvg(t, 100 - t, 0, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
    const si1 = ternaryToSvg(100 - t, t, 0, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
    const si2 = ternaryToSvg(0, t, 100 - t, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
    const sa1 = ternaryToSvg(100 - t, 0, t, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
    const sa2 = ternaryToSvg(0, 100 - t, t, ORIGIN_X, BOTTOM_Y, TRI_SIDE);

    ctx.beginPath();
    ctx.moveTo(c1.x, c1.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.moveTo(si1.x, si1.y);
    ctx.lineTo(si2.x, si2.y);
    ctx.moveTo(sa1.x, sa1.y);
    ctx.lineTo(sa2.x, sa2.y);
    ctx.stroke();
  }

  // Re-stroke active USDA polygon crisply over grid
  if (activeClass) {
    ctx.beginPath();
    activeClass.vertices.forEach(([c, si, sa], idx) => {
      const p = ternaryToSvg(c, si, sa, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.strokeStyle = '#0E7490';
    ctx.lineWidth = 5.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  ctx.restore();

  // 3. Outer triangle border
  ctx.beginPath();
  ctx.moveTo(topVertex.x, topVertex.y);
  ctx.lineTo(bottomLeft.x, bottomLeft.y);
  ctx.lineTo(bottomRight.x, bottomRight.y);
  ctx.closePath();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 4. Axis ticks & numeric scale labels
  ctx.fillStyle = '#334155';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  ctx.font = `500 28px ${MONO}`;

  for (const t of ticks) {
    const leftPt = ternaryToSvg(t, 0, 100 - t, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
    const rightPt = ternaryToSvg(100 - t, t, 0, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
    const bottomPt = ternaryToSvg(0, 100 - t, t, ORIGIN_X, BOTTOM_Y, TRI_SIDE);

    // Clay tick (left)
    ctx.beginPath();
    ctx.moveTo(leftPt.x, leftPt.y);
    ctx.lineTo(leftPt.x - 20, leftPt.y);
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(t), leftPt.x - 30, leftPt.y + 1);

    // Silt tick (right)
    ctx.beginPath();
    ctx.moveTo(rightPt.x, rightPt.y);
    ctx.lineTo(rightPt.x + 17, rightPt.y - 10);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(t), rightPt.x + 28, rightPt.y - 8);

    // Sand tick (bottom)
    ctx.beginPath();
    ctx.moveTo(bottomPt.x, bottomPt.y);
    ctx.lineTo(bottomPt.x + 10, bottomPt.y + 20);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(String(t), bottomPt.x + 14, bottomPt.y + 28);
  }

  // 5. Axis titles
  ctx.font = `700 36px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Left: Arcilla (%)
  ctx.save();
  ctx.translate(ORIGIN_X + TRI_SIDE * 0.25 - 155, BOTTOM_Y - TRI_H * 0.5);
  ctx.rotate(-Math.PI / 3);
  ctx.fillStyle = '#92400E';
  ctx.fillText('Arcilla (%) →', 0, 0);
  ctx.restore();

  // Right: Limo (%)
  ctx.save();
  ctx.translate(ORIGIN_X + TRI_SIDE * 0.75 + 155, BOTTOM_Y - TRI_H * 0.5);
  ctx.rotate(Math.PI / 3);
  ctx.fillStyle = '#0F766E';
  ctx.fillText('Limo (%) →', 0, 0);
  ctx.restore();

  // Bottom: Arena (%)
  ctx.fillStyle = '#A16207';
  ctx.fillText('← Arena (%)', ORIGIN_X + TRI_SIDE / 2, BOTTOM_Y + 125);

  // Corner 100% annotations
  ctx.font = `500 26px ${MONO}`;
  ctx.fillStyle = '#64748B';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('100% Arcilla', topVertex.x, topVertex.y - 26);

  ctx.textBaseline = 'top';
  ctx.fillText('100% Arena', bottomLeft.x - 10, bottomLeft.y + 78);
  ctx.fillText('100% Limo', bottomRight.x + 10, bottomRight.y + 78);

  // 6. USDA class labels with crisp white halo
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const cls of USDA_CLASSES) {
    const labelPt = ternaryToSvg(
      cls.labelPos[0],
      cls.labelPos[1],
      cls.labelPos[2],
      ORIGIN_X,
      BOTTOM_Y,
      TRI_SIDE,
    );
    const isActive = activeClass?.id === cls.id;
    const isCompact = cls.id === 'silt' || cls.id === 'sand' || cls.id === 'loamy_sand';
    const fontSize = isCompact ? 26 : 31;
    ctx.font = `${isActive ? '700' : '500'} ${fontSize}px ${SANS}`;
    ctx.lineJoin = 'round';
    ctx.lineWidth = isActive ? 10 : 8;
    ctx.strokeStyle = '#FFFFFF';
    ctx.strokeText(cls.shortEs, labelPt.x, labelPt.y);
    ctx.fillStyle = isActive ? '#0F172A' : '#334155';
    ctx.fillText(cls.shortEs, labelPt.x, labelPt.y);
  }

  // 7. Projection dashed guides for active sample
  if (activeSample) {
    const { clay, silt, sand } = activeSample.composition;
    const pt = ternaryToSvg(clay, silt, sand, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
    const clayAxis = ternaryToSvg(clay, 0, 100 - clay, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
    const siltAxis = ternaryToSvg(100 - silt, silt, 0, ORIGIN_X, BOTTOM_Y, TRI_SIDE);
    const sandAxis = ternaryToSvg(0, 100 - sand, sand, ORIGIN_X, BOTTOM_Y, TRI_SIDE);

    const drawGuide = (target: { x: number; y: number }, color: string) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(target.x, target.y);
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(target.x, target.y, 10, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    };

    drawGuide(clayAxis, '#B45309');
    drawGuide(siltAxis, '#0F766E');
    drawGuide(sandAxis, '#CA8A04');
  }

  // 8. Plot all sample points (draw non-active first, then active on top)
  const drawSamplePin = (sample: SampleRecord, isActive: boolean) => {
    const pt = ternaryToSvg(
      sample.composition.clay,
      sample.composition.silt,
      sample.composition.sand,
      ORIGIN_X,
      BOTTOM_Y,
      TRI_SIDE,
    );

    if (isActive) {
      // Soft halo ring
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 34, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(14, 116, 144, 0.2)';
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#0E7490';
      ctx.stroke();

      // Solid primary pin with sample number
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#0E7490';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 22px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(sample.index), pt.x, pt.y + 1);
    } else {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 20, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#334155';
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = `700 20px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(sample.index), pt.x, pt.y + 1);
    }
  };

  for (const sample of plottedSamples) {
    if (sample.id !== activeSample?.id) {
      drawSamplePin(sample, false);
    }
  }
  if (activeSample && plottedSamples.some((s) => s.id === activeSample.id)) {
    drawSamplePin(activeSample, true);
  }

  // 9. Scientific sample legend table below the triangle
  if (hasTable) {
    const tableW = WIDTH - MARGIN_X * 2;
    const colX = {
      idx: MARGIN_X + 24,
      coords: MARGIN_X + 120,
      depth: MARGIN_X + 640,
      clay: MARGIN_X + 885,
      silt: MARGIN_X + 1090,
      sand: MARGIN_X + 1295,
      usda: MARGIN_X + 1500,
    };

    // Table header bar
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(MARGIN_X, TABLE_TOP, tableW, TABLE_HEADER_H);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.strokeRect(MARGIN_X, TABLE_TOP, tableW, TABLE_HEADER_H + plottedSamples.length * ROW_H);

    ctx.fillStyle = '#475569';
    ctx.font = `700 24px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const headerMidY = TABLE_TOP + TABLE_HEADER_H / 2;
    ctx.fillText('#', colX.idx, headerMidY);
    ctx.fillText('Coordenadas (WGS84)', colX.coords, headerMidY);
    ctx.fillText('Prof.', colX.depth, headerMidY);
    ctx.fillText('Arcilla', colX.clay, headerMidY);
    ctx.fillText('Limo', colX.silt, headerMidY);
    ctx.fillText('Arena', colX.sand, headerMidY);
    ctx.fillText('Clase Textural USDA', colX.usda, headerMidY);

    plottedSamples.forEach((sample, i) => {
      const rowY = TABLE_TOP + TABLE_HEADER_H + i * ROW_H;
      const midY = rowY + ROW_H / 2;
      const isRowActive = sample.id === activeSample?.id;

      if (isRowActive) {
        ctx.fillStyle = 'rgba(236, 254, 255, 0.85)';
        ctx.fillRect(MARGIN_X + 1, rowY, tableW - 2, ROW_H);
      } else if (i % 2 === 1) {
        ctx.fillStyle = '#F8FAFC';
        ctx.fillRect(MARGIN_X + 1, rowY, tableW - 2, ROW_H);
      }

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(MARGIN_X, rowY);
      ctx.lineTo(MARGIN_X + tableW, rowY);
      ctx.stroke();

      const depthLabel =
        SOIL_DEPTHS.find((d) => d.code === sample.depth)?.label ?? sample.depth;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = isRowActive ? '#0E7490' : '#0F172A';
      ctx.font = `700 25px ${MONO}`;
      ctx.fillText(`#${sample.index}`, colX.idx, midY);

      ctx.fillStyle = '#334155';
      ctx.font = `500 24px ${MONO}`;
      ctx.fillText(
        `${sample.lat.toFixed(4)}° N, ${sample.lng.toFixed(4)}° O`,
        colX.coords,
        midY,
      );

      ctx.fillStyle = '#475569';
      ctx.font = `500 24px ${MONO}`;
      ctx.fillText(depthLabel, colX.depth, midY);

      ctx.fillStyle = '#92400E';
      ctx.font = `600 25px ${MONO}`;
      ctx.fillText(`${sample.composition.clay.toFixed(1)}%`, colX.clay, midY);

      ctx.fillStyle = '#0F766E';
      ctx.fillText(`${sample.composition.silt.toFixed(1)}%`, colX.silt, midY);

      ctx.fillStyle = '#A16207';
      ctx.fillText(`${sample.composition.sand.toFixed(1)}%`, colX.sand, midY);

      ctx.fillStyle = '#0F172A';
      ctx.font = `${isRowActive ? '700' : '600'} 25px ${SANS}`;
      ctx.fillText(sample.usdaClassName, colX.usda, midY);
    });
  }

  // 10. Footer attribution
  const footerY = HEIGHT - 54;
  ctx.fillStyle = '#64748B';
  ctx.font = `400 22px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(
    'Fuente: Geoportal SNIB — CONABIO (Mapeo Digital de Suelos 1000 m). Clasificación: USDA NRCS.',
    MARGIN_X,
    footerY,
  );
  ctx.textAlign = 'right';
  ctx.font = `500 22px ${SANS}`;
  ctx.fillText('R. Gámez-Pastrana • Universidad Veracruzana', WIDTH - MARGIN_X, footerY);

  // Encode canvas to PNG and inject authentic 300 DPI pHYs chunk
  const rawBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('No fue posible generar el archivo PNG.'));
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
  link.download = `triangulo_texturas_conabio_${depthSlug}_300dpi_${todayStr}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1500);
}
