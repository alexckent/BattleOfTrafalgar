/** Types describing the processed dataset in `data/processed/`. */

export type Nation = 'British' | 'French' | 'Spanish';

export type Confidence =
  | 'documented'
  | 'high-confidence-reconstruction'
  | 'approximate'
  | 'disputed';

export type VesselCategory =
  | 'ship-of-the-line'
  | 'frigate'
  | 'brig'
  | 'schooner'
  | 'cutter'
  | 'other';

/**
 * Operational state of a vessel at a point in the timeline.
 * These are deliberately separate from ownership and from flag state.
 */
export type OperationalStatus =
  | 'active'
  | 'engaged'
  | 'damaged'
  | 'heavily-damaged'
  | 'disabled'
  | 'dismasted'
  | 'on-fire'
  | 'colours-struck'
  | 'captured'
  | 'escaped'
  | 'withdrawing'
  | 'sinking'
  | 'sunk'
  | 'exploded';

export type DamageLevel = 'none' | 'light' | 'moderate' | 'heavy' | 'critical';

/**
 * What the vessel is actually flying.
 * `struck` means the colours are down and no replacement is documented; it is
 * NOT the same as being under the captor's control.
 */
export type FlagState = 'own-colours' | 'struck' | 'captor-colours' | 'destroyed';

export interface Commander {
  text: string;
  killedInAction: boolean;
  diedOfWounds: boolean;
  wounded: boolean;
}

export interface FlagOfficer {
  name: string;
  rank: string;
  role: string;
  outcome?: string;
}

export interface PresentDay {
  status: string;
  custodian: string | null;
  confidence: Confidence;
  sources: string[];
}

export interface WikiAttribution {
  title: string;
  pageId: number;
  revisionId: number;
  url: string;
  retrievedAt: string;
  project: string;
  license: string;
}

/**
 * Armament.
 *
 * A vessel's NOMINAL RATING and the number of pieces she actually MOUNTED were
 * different concepts in 1805 and must not be collapsed into one number. Royal
 * Navy ratings did not normally include supplementary carronades before 1817;
 * French totals vary with whether obusiers and carronades are counted; Spanish
 * totals may include obuses, carronadas, pedreros and esmeriles. A "seventy-four"
 * could therefore mount anywhere between 74 and 92 pieces depending on the date
 * and on what is being counted, which is why every configuration below carries
 * its effective date, its counting scope, its source and its confidence.
 */
export type ArmamentConfidence =
  | 'high'
  | 'medium-to-high'
  | 'medium'
  | 'low'
  | 'disputed'
  | 'not-established';

export type WeaponType = 'long_gun' | 'carronade' | 'obus' | 'pedrero' | 'esmeril';

export interface Weapon {
  quantity: number;
  calibrePounds: number | null;
  type: WeaponType;
  batteryOrder: number | null;
  note?: string;
}

export interface CountingScope {
  longGuns: boolean;
  carronades: boolean;
  obuses: boolean;
  pedreros: boolean;
  esmeriles: boolean;
}

export interface ArmamentConfiguration {
  effectiveDate: string;
  mountedArtilleryCount: number;
  relationshipToBattle: string;
  countingScope: CountingScope;
  weapons: Weapon[];
  /** False when the consulted record could not be transcribed in full. */
  itemisationComplete?: boolean;
  confidence: ArmamentConfidence;
  sourceRefs: string[];
}

export interface AlternativeReportedCount {
  count: number;
  effectiveDate?: string | null;
  author?: string;
  confidence: ArmamentConfidence;
  note?: string;
  sourceRefs?: string[];
}

export interface Armament {
  nominalGunCount: number;
  nominalCountBasis: string;
  armamentConfigurations: ArmamentConfiguration[];
  alternativeReportedCounts?: AlternativeReportedCount[];
  /** Explicitly false where no dependable 1805 mounted total could be found. */
  mountedTotalEstablished?: boolean;
  researchNote?: string;
}

export interface GunsAlternative {
  guns: number;
  basis: string;
  effectiveDate: string | null;
  relationshipToBattle: string | null;
  confidence: ArmamentConfidence;
  established: boolean;
  note?: string | null;
  sources: string[];
}

export type ShipDepictionKind = 'contemporary-drawing' | 'later-ship-portrait' | 'later-battle-scene';

export interface ShipDepiction {
  thumbnailPath: string;
  panelPath: string;
  alt: string;
  title: string;
  creator: string;
  created: string;
  kind: ShipDepictionKind;
  historicalNote: string;
  fileTitle: string;
  pageId: number;
  sourcePageUrl: string;
  originalFileUrl: string;
  retrievedAt: string;
  project: 'commons.wikimedia.org';
  rightsStatus: 'public-domain' | 'cc0';
  rightsBasis: string[];
  licenseName: string;
  licenseUrl: string;
  attributionRequired: boolean;
}

export interface Ship {
  id: string;
  displayName: string;
  sortName: string;
  altNames: string[];
  disambiguation: string | null;
  nationAtBattle: Nation;
  fleet: string;
  division: string | null;
  divisionOrder: number | null;
  lineIndex: number | null;
  isShipOfTheLine: boolean;
  vesselCategory: VesselCategory;
  vesselTypeLabel: string;
  decks: number | null;
  rate: string;
  rateBasis: string;
  guns: number | null;
  gunsAlternatives: GunsAlternative[];
  armament: Armament | null;
  commanders: Commander[];
  flagOfficers: FlagOfficer[];
  complement: number | null;
  complementNote: string | null;
  casualties: {
    killed: number | null;
    wounded: number | null;
    total: number | null;
    note: string | null;
    sources: string[];
    confidence: Confidence;
  };
  launchYear: number | null;
  launchYearBasis: string | null;
  shipClass: string;
  placeOfConstruction: string;
  battleOutcomeRaw: string | null;
  outcomes: { action: string; date: string | null; raw: string }[];
  capturedDuringBattle: boolean;
  immediatePostBattleFate: string;
  finalFateDuringCampaign: string;
  laterHistory: string | null;
  presentDay: PresentDay;
  notes: string | null;
  importance: number;
  depiction: ShipDepiction | null;
  attribution: WikiAttribution | null;
  wikidata: { id: string; url: string; license: string } | null;
  sources: string[];
  confidence: Record<string, Confidence>;
}

export interface ShipsFile {
  metadata: {
    dataVersion: string;
    counts: Record<string, number>;
    unknownPlaceholder: string;
    sourceArticle: WikiAttribution & { permanentUrl: string; licenseUrl: string };
  };
  ships: Ship[];
}

export interface EventEffect {
  shipId: string;
  status?: OperationalStatus;
  damage?: DamageLevel;
  flagState?: FlagState;
  controlledBy?: Nation;
  captorShipId?: string;
  mastsLost?: number;
  note?: string;
  seq: number;
}

/**
 * A reading of an event that the sources do not agree on.
 *
 * Some of the best-recorded moments of the day are recorded twice, differently.
 * Beatty and the Royal Museums Greenwich chronology put Nelson's death at about
 * half past four; a record of Victory's log has it shortly after twenty to
 * four. Choosing one and saying nothing would present a contested minute as a
 * settled one, which is exactly the kind of invented precision this
 * reconstruction is supposed to avoid. The event keeps the reading it plays on,
 * and carries the others here to be shown beside it.
 */
export interface EventAlternative {
  /** The time this reading gives, as HH:MM, or null where it gives none. */
  time: string | null;
  /** What this reading says. */
  claim: string;
  sources: string[];
}

export interface BattleEvent {
  id: string;
  time: string;
  timeMs: number;
  timeIso: string;
  precision: 'exact' | 'approximate' | 'interval';
  range: [string, string] | null;
  rangeMs: [number, number] | null;
  category: string;
  type: string;
  marker?: boolean;
  markerLabel?: string;
  title: string;
  dispatch?: string;
  detail?: string;
  quotation?: { text: string; attributedTo: string; sources: string[] };
  /** Readings the sources disagree on. Shown beside the one that is played. */
  alternatives?: EventAlternative[];
  ships: string[];
  primaryShip?: string;
  captor?: string;
  sources: string[];
  confidence: Confidence;
  effects: EventEffect[];
}

export interface Engagement {
  a: string;
  b: string;
  start: string;
  end: string;
  startMs: number;
  endMs: number;
  intensity: number;
  primary?: boolean;
  /** Recorded as physically in contact: fallen aboard, lashed, or foul. */
  locked?: boolean;
  /**
   * A documented opening salvo, where the record names one.
   *
   * The firing model generates broadsides from the engagement's start plus a
   * hash-derived jitter, and the renderer drops any the reconstructed geometry
   * cannot support. For the opening of the battle that produced gunfire eleven
   * minutes late, from the wrong ship. Where the record says who fired first
   * and when, it is stated here and neither the jitter, the pair ordering nor
   * the effective-range filter may override it.
   */
  openingSalvo?: {
    /** The ship the record names as firing. */
    by: string;
    at: string;
    atMs: number;
    /** Reduced for a long-range opening exchange. */
    intensity: number;
    sources: string[];
    note: string;
  } | null;
  /*
   * Evidence for this pairing in particular.
   *
   * These used to be one claim about all 81 pairings — a single confidence and
   * a single source list at the head of the file — which said the same thing
   * about a pair named in Collingwood's despatch as about a pair carried only
   * by a general narrative. Each pairing now carries its own.
   */
  pairingConfidence: Confidence;
  pairingSources: string[];
  /** Where that came from: a curated citation, an event, or the file default. */
  pairingBasis: 'curated' | 'event' | 'inherited';
  /** Events naming both ships together, where there are any. */
  attestedBy: string[];
  /** The minute a pair opened and ceased fire is always a reconstruction. */
  timingConfidence: Confidence;
  /** And the rate of fire is always a model of a period crew, never evidence. */
  intensityBasis: 'model';
}

export interface Keyframe {
  t: string;
  timeMs: number;
  lat: number;
  lon: number;
  headingDeg: number;
  uncertaintyRadiusM: number;
  confidence: Confidence;
  sources: string[];
}

export interface Track {
  shipId: string;
  keyframes: Keyframe[];
}

export interface TracksFile {
  metadata: {
    dataVersion: string;
    reconstructionSeed: number;
    keyframeTimes: string[];
    note: string;
    projection: { name: string; reference: string; rationale: string };
    model: Record<string, number | string>;
  };
  tracks: Track[];
}

export interface Dispatch {
  id: string;
  eventId: string;
  timeMs: number;
  time: string;
  precision: 'exact' | 'approximate' | 'interval';
  category: string;
  type: string;
  text: string;
  detail: string | null;
  quotation: { text: string; attributedTo: string; sources: string[] } | null;
  alternatives: EventAlternative[] | null;
  shipIds: string[];
  primaryShipId: string | null;
  primaryShipNation: Nation | null;
  sources: string[];
  confidence: Confidence;
  marker: boolean;
}

export interface BattleMeta {
  id: string;
  title: string;
  date: string;
  dataVersion: string;
  belligerents: { nation: Nation; label: string; shipsOfTheLine: number; sources: string[] }[];
  summary: string;
  timeReference: { zone: string; note: string; sources: string[] };
  wind: {
    directionFromDeg: number;
    directionLabel: string;
    speedKn: number;
    beaufort: number;
    description: string;
    confidence: Confidence;
    sources: string[];
    dispute: { summary: string; alternatives: { directionFromDeg: number; label: string; sources: string[] }[]; chosen: string };
    swell: { directionFromDeg: number; description: string; sources: string[] };
  };
  geography: {
    crs: string;
    projection: { name: string; reference: string; rationale: string };
    capeTrafalgar: { lat: number; lon: number };
    cadiz: { lat: number; lon: number };
    theatre: { centre: { lat: number; lon: number }; radiusKm: number; approachRadiusKm: number; note: string; confidence: Confidence; sources: string[] };
    bounds: { west: number; east: number; south: number; north: number };
  };
  alliedDivisions: { confidence: Confidence; sources: string[]; van: string[]; centre: string[]; rear: string[] };
  commanders: { nation: Nation; name: string; shortName: string; rank: string; role: string; flagship: string; rankNote?: string; sources: string[] }[];
  decorativeChartMarkings: { enabled: boolean; note: string };
  aftermath: { startTime: string; endTime: string; note: string; sources: string[] };
}

export interface AftermathEvent {
  id: string;
  date: string;
  time?: string;
  precision: string;
  category: string;
  type: string;
  title: string;
  dispatch: string;
  ships: string[];
  sources: string[];
  confidence: Confidence;
}

export interface TimelineFile {
  metadata: { dataVersion: string; date: string; startMs: number; endMs: number; confidenceLevels: Record<string, string> };
  battle: BattleMeta;
  events: BattleEvent[];
  aftermathEvents: AftermathEvent[];
  engagements: Engagement[];
}

export interface SourceRecord {
  id: string;
  tier: number;
  type: string;
  title: string;
  publisher?: string;
  project?: string;
  url?: string;
  isbn?: string;
  license?: string;
  licenseUrl?: string;
  retrievedAt?: string;
  usedFor: string[];
  note?: string;
}

export interface SourcesFile {
  hierarchy: { tier: number; label: string; policy: string }[];
  sources: SourceRecord[];
}

export interface GeographyFile {
  type: 'FeatureCollection';
  metadata: {
    title: string;
    source: string;
    sourceUrl: string;
    license: string;
    licenseUrl: string;
    attribution: string;
    retrievedAt: string;
    api: string;
    crs: string;
    simplification: string;
  };
  features: GeoFeature[];
}

export interface LandFeature {
  type: 'Feature';
  properties: { kind: 'land' };
  geometry: { type: 'MultiPolygon'; coordinates: number[][][][] };
}

export interface CoastlineFeature {
  type: 'Feature';
  properties: { kind: 'coastline'; osmId: string };
  geometry: { type: 'LineString'; coordinates: number[][] };
}

export interface PlaceFeature {
  type: 'Feature';
  properties: { kind: 'settlement' | 'cape'; name: string; rank: number; osmId: string };
  geometry: { type: 'Point'; coordinates: number[] };
}

export type GeoFeature = LandFeature | CoastlineFeature | PlaceFeature;
