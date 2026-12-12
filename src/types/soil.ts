export type DepthCode = '05cm' | '15cm' | '30cm' | '60cm' | '90cm' | '200cm';

export interface DepthMeta {
  code: DepthCode;
  label: string;
  rangeCm: string;
  minCm: number;
  maxCm: number;
}

export const SOIL_DEPTHS: DepthMeta[] = [
  { code: '05cm', label: '0–5 cm', rangeCm: '0 a 5 cm', minCm: 0, maxCm: 5 },
  { code: '15cm', label: '5–15 cm', rangeCm: '5 a 15 cm', minCm: 5, maxCm: 15 },
  { code: '30cm', label: '15–30 cm', rangeCm: '15 a 30 cm', minCm: 15, maxCm: 30 },
  { code: '60cm', label: '30–60 cm', rangeCm: '30 a 60 cm', minCm: 30, maxCm: 60 },
  { code: '90cm', label: '60–90 cm', rangeCm: '60 a 90 cm', minCm: 60, maxCm: 90 },
  { code: '200cm', label: '90–200 cm', rangeCm: '90 a 200 cm', minCm: 90, maxCm: 200 },
];

export type UsdaClassId =
  | 'clay'
  | 'sandy_clay'
  | 'silty_clay'
  | 'clay_loam'
  | 'sandy_clay_loam'
  | 'silty_clay_loam'
  | 'loam'
  | 'sandy_loam'
  | 'silt_loam'
  | 'silt'
  | 'loamy_sand'
  | 'sand';

export interface ConabioEdaphologyMeta {
  soilCode: string | null;
  soilName: string | null;
  textureGroup: string | null;
  physicalPhase: string | null;
  chemicalPhase: string | null;
  observation: string | null;
}

export interface SoilComposition {
  depth: DepthCode;
  clay: number;
  silt: number;
  sand: number;
  rawClay: number;
  rawSilt: number;
  rawSand: number;
  layers: {
    clay: string;
    silt: string;
    sand: string;
  };
}

export interface SoilApiResponse {
  available: boolean;
  reason?: string;
  lat: number;
  lng: number;
  depth: DepthCode;
  composition: SoilComposition | null;
  edaphology: ConabioEdaphologyMeta | null;
  source: string;
  fetchedAt: string;
}

export interface SoilProfileApiResponse {
  available: boolean;
  lat: number;
  lng: number;
  horizons: SoilComposition[];
  source: string;
}

export interface SampleRecord {
  id: string;
  index: number;
  lat: number;
  lng: number;
  label: string;
  depth: DepthCode;
  composition: SoilComposition;
  edaphology: ConabioEdaphologyMeta | null;
  profile: SoilComposition[] | null;
  usdaClassId: UsdaClassId;
  usdaClassName: string;
  createdAt: string;
}

export type WmsOverlayMode = 'none' | 'clay' | 'sand' | 'silt' | 'edaphology';
export type BasemapMode = 'carto' | 'satellite' | 'topo';
