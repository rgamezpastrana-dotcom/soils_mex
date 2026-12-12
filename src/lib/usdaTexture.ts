import type { UsdaClassId } from '../types/soil';

export type TernaryCoord = [clay: number, silt: number, sand: number];

export interface UsdaClassDefinition {
  id: UsdaClassId;
  nameEs: string;
  shortEs: string;
  nameEn: string;
  groupEs: 'Textura fina' | 'Textura media' | 'Textura gruesa';
  fill: string;
  activeFill: string;
  /** Canonical vertices [clay, silt, sand] summing to 100 */
  vertices: TernaryCoord[];
  /** Label anchor point [clay, silt, sand] */
  labelPos: TernaryCoord;
  drainage: string;
  waterRetention: string;
  workability: string;
  summary: string;
}

/**
 * Exact USDA NRCS Soil Survey Manual textural triangle polygons.
 * Every boundary matches the canonical USDA classification criteria
 * with zero overlaps and zero gaps across the 100% ternary domain.
 */
export const USDA_CLASSES: UsdaClassDefinition[] = [
  {
    id: 'clay',
    nameEs: 'Arcilla',
    shortEs: 'Arcilla',
    nameEn: 'Clay',
    groupEs: 'Textura fina',
    fill: '#FEF3C7',
    activeFill: '#F59E0B',
    vertices: [
      [40, 15, 45],
      [40, 40, 20],
      [60, 40, 0],
      [100, 0, 0],
      [55, 0, 45],
    ],
    labelPos: [58, 17, 25],
    drainage: 'Lento a muy lento',
    waterRetention: 'Muy alta (alta microporosidad)',
    workability: 'Difícil; plástico en húmedo y muy duro en seco',
    summary:
      'Predominan partículas finas (< 0.002 mm) con alta capacidad de intercambio catiónico y retención hídrica, susceptible a compactación y encharcamiento.',
  },
  {
    id: 'sandy_clay',
    nameEs: 'Arcilla arenosa',
    shortEs: 'Arc. arenosa',
    nameEn: 'Sandy Clay',
    groupEs: 'Textura fina',
    fill: '#FDE68A',
    activeFill: '#D97706',
    vertices: [
      [35, 0, 65],
      [55, 0, 45],
      [35, 20, 45],
    ],
    labelPos: [41, 6, 53],
    drainage: 'Moderadamente lento',
    waterRetention: 'Alta',
    workability: 'Moderada a difícil; firme en húmedo',
    summary:
      'Combina alta fracción arcillosa con más de 45% de arena; conserva humedad y nutrientes con ligera mejora de aireación respecto a arcilla pura.',
  },
  {
    id: 'silty_clay',
    nameEs: 'Arcilla limosa',
    shortEs: 'Arc. limosa',
    nameEn: 'Silty Clay',
    groupEs: 'Textura fina',
    fill: '#E0F2FE',
    activeFill: '#0284C7',
    vertices: [
      [40, 40, 20],
      [40, 60, 0],
      [60, 40, 0],
    ],
    labelPos: [46, 47, 7],
    drainage: 'Lento',
    waterRetention: 'Muy alta',
    workability: 'Difícil; alta plasticidad y baja permeabilidad',
    summary:
      'Suelo fino dominado por arcilla y limo con muy baja arena; retiene gran cantidad de agua pero requiere manejo cuidadoso para evitar encostramiento.',
  },
  {
    id: 'clay_loam',
    nameEs: 'Franco arcilloso',
    shortEs: 'Fr. arcilloso',
    nameEn: 'Clay Loam',
    groupEs: 'Textura media',
    fill: '#FFEDD5',
    activeFill: '#EA580C',
    vertices: [
      [27, 28, 45],
      [27, 50, 23],
      [27, 53, 20],
      [40, 40, 20],
      [40, 15, 45],
      [35, 20, 45],
    ],
    labelPos: [33, 35, 32],
    drainage: 'Moderado',
    waterRetention: 'Alta',
    workability: 'Buena en humedad óptima; forma terrones en seco',
    summary:
      'Textura equilibrada con influencia arcillosa notable; fértil, con excelente retención de agua disponible y buena estabilidad estructural para agricultura.',
  },
  {
    id: 'sandy_clay_loam',
    nameEs: 'Franco arcillo arenoso',
    shortEs: 'Fr. arc. arenoso',
    nameEn: 'Sandy Clay Loam',
    groupEs: 'Textura media',
    fill: '#FEF9C3',
    activeFill: '#CA8A04',
    vertices: [
      [20, 0, 80],
      [35, 0, 65],
      [35, 20, 45],
      [27, 28, 45],
      [20, 28, 52],
    ],
    labelPos: [27, 13, 60],
    drainage: 'Moderado a bueno',
    waterRetention: 'Media a alta',
    workability: 'Buena; laboreo versátil',
    summary:
      'Balance favorable entre macroporos de arena y retención de arcilla; permite infiltración constante sin perder capacidad de almacenamiento hídrico.',
  },
  {
    id: 'silty_clay_loam',
    nameEs: 'Franco arcillo limoso',
    shortEs: 'Fr. arc. limoso',
    nameEn: 'Silty Clay Loam',
    groupEs: 'Textura media',
    fill: '#CCFBF1',
    activeFill: '#0D9488',
    vertices: [
      [27, 53, 20],
      [27, 73, 0],
      [40, 60, 0],
      [40, 40, 20],
    ],
    labelPos: [33, 57, 10],
    drainage: 'Moderadamente lento',
    waterRetention: 'Muy alta',
    workability: 'Moderada; suave al tacto y adherente en húmedo',
    summary:
      'Alta proporción de limo y arcilla media; ofrece elevada fertilidad natural y agua aprovechable, común en planicies aluviales y cuencas lacustres.',
  },
  {
    id: 'loam',
    nameEs: 'Franco',
    shortEs: 'Franco',
    nameEn: 'Loam',
    groupEs: 'Textura media',
    fill: '#ECFDF5',
    activeFill: '#059669',
    vertices: [
      [7, 41, 52],
      [7, 50, 43],
      [27, 50, 23],
      [27, 28, 45],
      [20, 28, 52],
    ],
    labelPos: [18, 40, 42],
    drainage: 'Bueno (óptimo)',
    waterRetention: 'Alta y equilibrada',
    workability: 'Excelente; friable y fácil de labrar',
    summary:
      'Referencia agronómica de equilibrio entre arena, limo y arcilla; combina aireación radicular, infiltración eficiente y buena retención de humedad y nutrientes.',
  },
  {
    id: 'sandy_loam',
    nameEs: 'Franco arenoso',
    shortEs: 'Fr. arenoso',
    nameEn: 'Sandy Loam',
    groupEs: 'Textura gruesa',
    fill: '#FAF5E4',
    activeFill: '#B45309',
    vertices: [
      [15, 0, 85],
      [20, 0, 80],
      [20, 28, 52],
      [7, 41, 52],
      [7, 50, 43],
      [0, 50, 50],
      [0, 30, 70],
    ],
    labelPos: [10, 24, 66],
    drainage: 'Rápido a bueno',
    waterRetention: 'Media a baja',
    workability: 'Muy buena; se calienta y drena rápido',
    summary:
      'Suelo ligero con predominio de arena pero suficiente limo y arcilla para aportar cohesión moderada; ideal para cultivos sensibles al exceso de humedad.',
  },
  {
    id: 'silt_loam',
    nameEs: 'Franco limoso',
    shortEs: 'Fr. limoso',
    nameEn: 'Silt Loam',
    groupEs: 'Textura media',
    fill: '#E0F7FA',
    activeFill: '#0E7490',
    vertices: [
      [0, 50, 50],
      [0, 80, 20],
      [12, 80, 8],
      [12, 88, 0],
      [27, 73, 0],
      [27, 50, 23],
      [7, 50, 43],
    ],
    labelPos: [14, 66, 20],
    drainage: 'Moderado',
    waterRetention: 'Alta (agua fácilmente disponible)',
    workability: 'Buena; tacto sedoso, propenso a sellado superficial',
    summary:
      'Dominado por partículas de limo (0.002–0.05 mm); retiene humedad con alta disponibilidad para plantas, pero conviene mantener cobertura vegetal contra erosión.',
  },
  {
    id: 'silt',
    nameEs: 'Limo',
    shortEs: 'Limo',
    nameEn: 'Silt',
    groupEs: 'Textura media',
    fill: '#CFFAFE',
    activeFill: '#0891B2',
    vertices: [
      [0, 80, 20],
      [0, 100, 0],
      [12, 88, 0],
      [12, 80, 8],
    ],
    labelPos: [5, 89, 6],
    drainage: 'Moderado a lento',
    waterRetention: 'Alta',
    workability: 'Suave y harinoso en seco; baja cohesión',
    summary:
      'Más del 80% de limo y menos de 12% de arcilla; presenta tacto talcoso y alta susceptibilidad a erosión hídrica y eólica sin materia orgánica.',
  },
  {
    id: 'loamy_sand',
    nameEs: 'Arena franca',
    shortEs: 'Ar. franca',
    nameEn: 'Loamy Sand',
    groupEs: 'Textura gruesa',
    fill: '#F5EFE0',
    activeFill: '#A16207',
    vertices: [
      [10, 0, 90],
      [15, 0, 85],
      [0, 30, 70],
      [0, 15, 85],
    ],
    labelPos: [5, 13, 82],
    drainage: 'Rápido',
    waterRetention: 'Baja',
    workability: 'Muy fácil; suelto y sin plasticidad',
    summary:
      'Compuesto mayoritariamente por arena (70–90%) con ligera fracción fina; alta infiltración y aireación, requiere riegos más frecuentes y fraccionados.',
  },
  {
    id: 'sand',
    nameEs: 'Arena',
    shortEs: 'Arena',
    nameEn: 'Sand',
    groupEs: 'Textura gruesa',
    fill: '#F1E8D2',
    activeFill: '#92400E',
    vertices: [
      [0, 0, 100],
      [10, 0, 90],
      [0, 15, 85],
    ],
    labelPos: [3, 5, 92],
    drainage: 'Muy rápido (excesivo)',
    waterRetention: 'Muy baja',
    workability: 'Suelto; grano simple sin cohesión',
    summary:
      'Dominado por partículas gruesas (0.05–2.0 mm); permeabilidad máxima y baja retención de nutrientes, típico de dunas costeras, desiertos y cauces aluviales.',
  },
];

export const USDA_CLASS_MAP: Record<UsdaClassId, UsdaClassDefinition> = USDA_CLASSES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<UsdaClassId, UsdaClassDefinition>,
);

/**
 * Normalizes clay, silt, and sand percentages so they sum to exactly 100.
 */
export function normalizeSoilPercentages(
  clay: number,
  silt: number,
  sand: number,
): { clay: number; silt: number; sand: number } {
  const c = Math.max(0, clay);
  const si = Math.max(0, silt);
  const sa = Math.max(0, sand);
  const total = c + si + sa;
  if (total <= 0) {
    return { clay: 0, silt: 0, sand: 0 };
  }
  return {
    clay: (c / total) * 100,
    silt: (si / total) * 100,
    sand: (sa / total) * 100,
  };
}

/**
 * Classifies soil texture using the official USDA NRCS rules
 * matching the exact geometric boundaries of USDA_CLASSES.
 */
export function classifyUsdaTexture(
  clayPct: number,
  siltPct: number,
  sandPct: number,
): UsdaClassDefinition {
  const { clay, silt, sand } = normalizeSoilPercentages(clayPct, siltPct, sandPct);

  // 1. Sand: silt + 1.5 * clay < 15
  if (silt + 1.5 * clay < 15) {
    return USDA_CLASS_MAP.sand;
  }

  // 2. Loamy sand: silt + 1.5 * clay >= 15 AND silt + 2 * clay < 30
  if (silt + 2 * clay < 30) {
    return USDA_CLASS_MAP.loamy_sand;
  }

  // 3. Silt: silt >= 80 AND clay < 12
  if (silt >= 80 && clay < 12) {
    return USDA_CLASS_MAP.silt;
  }

  // 4. Silt loam: (silt >= 50 AND 12 <= clay < 27) OR (50 <= silt < 80 AND clay < 12)
  if ((silt >= 50 && clay >= 12 && clay < 27) || (silt >= 50 && silt < 80 && clay < 12)) {
    return USDA_CLASS_MAP.silt_loam;
  }

  // 5. Sandy loam: ((clay >= 7 && clay < 20 && sand > 52) && silt + 2*clay >= 30) || (clay < 7 && silt < 50 && silt + 2*clay >= 30)
  if ((clay >= 7 && clay < 20 && sand > 52) || (clay < 7 && silt < 50)) {
    return USDA_CLASS_MAP.sandy_loam;
  }

  // 6. Loam: 7 <= clay < 27 AND 28 <= silt < 50 AND sand <= 52
  if (clay >= 7 && clay < 27 && silt >= 28 && silt < 50 && sand <= 52) {
    return USDA_CLASS_MAP.loam;
  }

  // 7. Sandy clay loam: 20 <= clay < 35 AND silt < 28 AND sand > 45
  if (clay >= 20 && clay < 35 && silt < 28 && sand > 45) {
    return USDA_CLASS_MAP.sandy_clay_loam;
  }

  // 8. Clay loam: 27 <= clay < 40 AND 20 < sand <= 45
  if (clay >= 27 && clay < 40 && sand > 20 && sand <= 45) {
    return USDA_CLASS_MAP.clay_loam;
  }

  // 9. Silty clay loam: 27 <= clay < 40 AND sand <= 20
  if (clay >= 27 && clay < 40 && sand <= 20) {
    return USDA_CLASS_MAP.silty_clay_loam;
  }

  // 10. Sandy clay: clay >= 35 AND sand >= 45
  if (clay >= 35 && sand >= 45) {
    return USDA_CLASS_MAP.sandy_clay;
  }

  // 11. Silty clay: clay >= 40 AND silt >= 40
  if (clay >= 40 && silt >= 40) {
    return USDA_CLASS_MAP.silty_clay;
  }

  // 12. Clay: clay >= 40 AND sand <= 45 AND silt < 40
  return USDA_CLASS_MAP.clay;
}

/**
 * Projects ternary percentages (clay, silt, sand summing to 100) into
 * SVG Cartesian coordinates for an equilateral triangle.
 * - Bottom-left vertex: 100% Sand (clay=0, silt=0, sand=100)
 * - Bottom-right vertex: 100% Silt (clay=0, silt=100, sand=0)
 * - Top vertex: 100% Clay (clay=100, silt=0, sand=0)
 */
export function ternaryToSvg(
  clay: number,
  silt: number,
  _sand: number,
  originX: number,
  bottomY: number,
  sideLength: number,
): { x: number; y: number } {
  const height = (Math.sqrt(3) / 2) * sideLength;
  const c = clay / 100;
  const si = silt / 100;
  return {
    x: originX + (si + 0.5 * c) * sideLength,
    y: bottomY - c * height,
  };
}
