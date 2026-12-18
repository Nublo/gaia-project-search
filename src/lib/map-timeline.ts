// Galaxy map timeline of a stored game, rebuilt from its BGA log
// (raw_game_log.rawLog.data.logs). Map-changing notifications carry a full map
// snapshot (`args.map`); starting buildings and upgrades only carry the hex.
// Each change becomes one step, so the map can be replayed from the empty
// board (step 0) to the final position. Research advances and tech gains are
// steps too (no map change), so the boards can be replayed alongside the map.
import { ADVANCED_TECH_LABELS, ARTIFACT_NAMES, BOOSTER_NAMES, FEDERATION_TOKEN_NAMES, GLEENS_FEDERATION_TOKEN, RESEARCH_TRACK_SHORT_NAMES, RaceId, STANDARD_TECH_LABELS, getBuildingName, type ArtifactType } from '@/lib/gaia-constants';
import { AMBAS_SWAP, BESCODS_RESEARCH, FIRACS_DOWNGRADE, IVITS_SPACE_STATION, MOWEYDS_SHIP, SHIP_NAMES, TINKEROID_TILE_NAMES, actionLabel } from '@/lib/actions';
import { MAP_LAYOUT_KEYS, hexKey, layoutHexKeys, type MapLayoutKey, type PlanetMap } from '@/lib/galaxy-map';

// One piece on a hex: buildingId (1 satellite, 2 gaiaformer, 4-9 buildings,
// 50 Lost Fleet shuttle), its owner, and whether it's part of a federation.
export interface MapStructure {
  buildingId: number;
  playerId: number;
  fed: boolean;
}

export type StructureMap = Record<string, MapStructure[]>; // hexKey -> pieces

export interface MapChange {
  hex: string;
  planet?: number; // new planet type (0 = empty space)
  structures?: MapStructure[]; // the hex's new full list of pieces
}

export interface MapStep {
  round: number; // 0 = setup (starting buildings), 1-6 = game rounds
  playerId: number | null;
  changes: MapChange[];
  research?: number; // track advanced one level by playerId (0-5: Terraforming … Science); changes is then []
  tech?: number; // tech tile taken by playerId (standard 1-9 and Lost Fleet 40-42, advanced 10-24 / 30-35); changes is then []
  covers?: number; // advanced techs: the standard tech it was put on
  artifact?: number; // Lost Fleet artifact claimed by playerId (1-13); changes is then []
  federation?: number; // federation token gained by playerId (fedTokenId); changes is then []
  flips?: number; // advanced tech or research to level 5: the federation token turned face down (fedTokenId)
  // Booster playerId took: in setup (round 0), or on passing, for the next round
  // (0 = none, when passing in the last round). changes is then []
  booster?: number;
  action?: number; // once-a-round action playerId took (lib/actions.ts); changes is then []
  tinker?: number; // Tinkeroid tile playerId picked for the round (1-6); changes is then []
  explore?: number; // Lost Fleet ship (type) playerId explored, or started on (round 0); changes is then []
  cost?: string; // explore: what it cost, e.g. "VP5 QIC1"
}

export type ResearchLevels = Record<number, number[]>; // playerId -> level on each of the 6 tracks

export interface MapTimeline {
  layoutKey: MapLayoutKey;
  planets: PlanetMap; // the map before anything was built
  steps: MapStep[];
  // Research levels each player starts with (faction bonuses). Absent on
  // timelines stored before research was tracked (version 1).
  research?: ResearchLevels;
  // Sector tile (BGA tileNum) of every hex. Absent before version 3.
  sectors?: Record<string, number>;
  // Each player's resources after each number of steps (resources[0] = before
  // the first step), from BGA's player snapshots. Absent before version 8.
  resources?: Record<number, PlayerResources>[];
}

/** VP, credits, ore, knowledge, QIC, then power in the Gaia area and bowls I, II, III. */
export type PlayerResources = [number, number, number, number, number, number, number, number, number];
export const RESOURCE_FIELDS = 9;

interface BgaPlayerSnapshot {
  score?: unknown;
  gold?: unknown;
  ore?: unknown;
  knowledge?: unknown;
  qic?: unknown;
  power?: unknown;
}

// A snapshot's resources, merged over what was known (BGA sends them all at once).
function readResources(p: BgaPlayerSnapshot, known: PlayerResources | undefined): PlayerResources | null {
  const power = Array.isArray(p.power) && p.power.length === 4 ? p.power.map(Number) : null;
  if (p.score == null || p.gold == null || !power) return null;
  const out = [p.score, p.gold, p.ore, p.knowledge, p.qic].map((v, i) => (v == null ? (known?.[i] ?? 0) : Number(v)));
  return [...out, ...power] as PlayerResources;
}

const sameResources = (a: PlayerResources | undefined, b: PlayerResources) => !!a && a.every((v, i) => v === b[i]);

export const isAdvancedTech = (techId: number) => techId in ADVANCED_TECH_LABELS;

export const RESEARCH_TRACKS = 6;

const STRUCTURE_NAMES: Record<number, string> = { 1: 'Satellite', 2: 'Gaiaformer', 3: 'Space Station', 50: 'Shuttle' };
export const structureName = (id: number) => STRUCTURE_NAMES[id] ?? getBuildingName(id);

interface BgaHex {
  planetType: number | string;
  tileNum?: number | string;
  buildings?: { buildingId: number | string; playerId: number | string; isPartOfFed?: number | string }[];
}
type BgaMap = Record<string, Record<string, BgaHex>>;

interface State {
  planets: Record<string, number>; // every hex, 0 = empty space
  structures: StructureMap;
}

// Pieces in a fixed order, so lists compare equal whatever order BGA sent them in.
const sortPieces = (pieces: MapStructure[]) =>
  [...pieces].sort((a, b) => a.playerId - b.playerId || a.buildingId - b.buildingId);

function readSnapshot(map: BgaMap): State {
  const state: State = { planets: {}, structures: {} };
  for (const [q, column] of Object.entries(map)) {
    for (const [r, hex] of Object.entries(column)) {
      const k = hexKey(Number(q), Number(r));
      state.planets[k] = Number(hex.planetType) || 0;
      const pieces = (hex.buildings ?? []).map((b) => ({
        buildingId: Number(b.buildingId),
        playerId: Number(b.playerId),
        fed: Number(b.isPartOfFed) > 0,
      }));
      if (pieces.length) state.structures[k] = sortPieces(pieces);
    }
  }
  return state;
}

const sameStructures = (a: MapStructure[] = [], b: MapStructure[] = []) =>
  a.length === b.length &&
  a.every((s, i) => s.buildingId === b[i].buildingId && s.playerId === b[i].playerId && s.fed === b[i].fed);

function diff(from: State, to: State): MapChange[] {
  const changes: MapChange[] = [];
  const hexes = new Set([...Object.keys(to.planets), ...Object.keys(from.structures), ...Object.keys(to.structures)]);
  for (const k of hexes) {
    const change: MapChange = { hex: k };
    if (k in to.planets && to.planets[k] !== from.planets[k]) change.planet = to.planets[k];
    if (!sameStructures(from.structures[k], to.structures[k])) change.structures = to.structures[k] ?? [];
    if (change.planet != null || change.structures) changes.push(change);
  }
  return changes;
}

export function applyChanges(planets: PlanetMap, structures: StructureMap, changes: MapChange[]) {
  for (const c of changes) {
    if (c.planet != null) {
      if (c.planet) planets[c.hex] = c.planet;
      else delete planets[c.hex];
    }
    if (c.structures) {
      if (c.structures.length) structures[c.hex] = c.structures;
      else delete structures[c.hex];
    }
  }
}

// What a step did, from the piece it added or upgraded (or the planet it
// changed), and whose it was when the notification doesn't say.
function describe(changes: MapChange[], from: StructureMap, playerId: number | null): { label: string; playerId: number | null } {
  const label = (text: string, owner = playerId) => ({ label: text, playerId: owner });
  for (const c of changes) {
    const before = from[c.hex] ?? [];
    const isNew = (s: MapStructure) => !before.some((b) => b.buildingId === s.buildingId && b.playerId === s.playerId);
    const added = c.structures?.find((s) => s.playerId === playerId && isNew(s)) ?? c.structures?.find(isNew);
    if (added) {
      // A federation adds satellites and flags buildings in one step.
      if (added.buildingId === 1 && changes.some((ch) => ch.structures?.some((s) => s.fed && s.buildingId >= 4))) {
        return label('Federation', playerId ?? added.playerId);
      }
      const upgraded = before.find((b) => b.playerId === added.playerId && b.buildingId >= 4 && added.buildingId >= 4);
      const name = upgraded ? `${structureName(upgraded.buildingId)} → ${structureName(added.buildingId)}` : structureName(added.buildingId);
      return label(name, playerId ?? added.playerId);
    }
  }
  if (changes.some((c) => c.planet === 8)) return label('Gaia planet formed');
  if (changes.some((c) => c.planet === 10)) return label('Lost Planet');
  if (changes.some((c) => c.structures?.some((s) => s.fed))) return label('Federation');
  return label('Map change');
}

// Each hex's sector tile, from a snapshot (tiles don't move once the game starts).
function readSectors(map: BgaMap): Record<string, number> | undefined {
  const sectors: Record<string, number> = {};
  for (const [q, column] of Object.entries(map)) {
    for (const [r, hex] of Object.entries(column)) {
      if (hex.tileNum == null) return undefined;
      sectors[hexKey(Number(q), Number(r))] = Number(hex.tileNum);
    }
  }
  return sectors;
}

// The layout whose hexes are exactly this map's.
function layoutFor(hexes: string[]): MapLayoutKey | null {
  const set = new Set(hexes);
  return MAP_LAYOUT_KEYS.find((key) => {
    const layout = layoutHexKeys(key);
    return layout.length === set.size && layout.every((k) => set.has(k));
  }) ?? null;
}

// The federation token on top of Terraforming, from what it gave: BGA doesn't log
// its id. Gleens without a QIC Academy get ore instead of token 2's QIC.
function trackFederation(gain: string): number | null {
  const vp = Number(/\[VP(\d+)\]/.exec(gain)?.[1]);
  if (vp === 12) return 1;
  if (vp === 8) return gain.includes('POWER') ? 3 : 2;
  if (vp === 7) return gain.includes('GOLD') ? 5 : 4;
  return vp === 6 ? 6 : null;
}

const PLANETARY_INSTITUTE = 9;
const AUTOMA = 1337; // solo games' opponent

type PlayerSnapshot = { activeTinkerTokenId?: unknown };

// A player's active Tinkeroid tile in the first snapshot of them after `index`.
function tinkerTileAfter(events: BgaEvent[], index: number, playerId: number): number | null {
  for (const e of events.slice(index + 1, index + 200)) {
    const args = e.args ?? {};
    const own = Number(args.playerId ?? args.player_id) === playerId ? (args.player as PlayerSnapshot | undefined) : undefined;
    const snapshot = own ?? (args.players as Record<string, PlayerSnapshot> | undefined)?.[playerId];
    if (snapshot?.activeTinkerTokenId != null) return Number(snapshot.activeTinkerTokenId) || null;
  }
  return null;
}

type BgaEvent = {
  type: string;
  log?: string;
  args?: Record<string, unknown> & { map?: BgaMap | unknown[]; player?: { research?: unknown } };
};

// Some notifications carry an empty `map` ([] or {}).
const hasMap = (e: BgaEvent) => !!e.args?.map && !Array.isArray(e.args.map) && Object.keys(e.args.map).length > 0;

export function buildMapTimeline(logs: { data: BgaEvent[] }[]): MapTimeline | null {
  const events = logs.flatMap((packet) => packet.data ?? []);
  const first = events.find(hasMap);
  if (!first) return null;

  const initial = readSnapshot(first.args!.map as BgaMap);
  const layoutKey = layoutFor(Object.keys(initial.planets));
  if (!layoutKey) {
    console.warn(`[map-timeline] no layout matches a ${Object.keys(initial.planets).length} hex map`);
    return null;
  }

  // The empty board: each hex's planet as first seen, before gaiaforming or
  // the Lost Planet changed it.
  const startPlanets: Record<string, number> = { ...initial.planets };
  const state: State = { planets: { ...startPlanets }, structures: {} };
  const steps: MapStep[] = [];
  const research: ResearchLevels = {};
  let round = 0;
  let gleens: number | null = null;
  let lastFederationGain = '';
  const playerByName: Record<string, number> = {};
  // Resources as last seen, and after each number of steps: what the latest
  // snapshot said when the next step began.
  let resources: Record<number, PlayerResources> = {};
  const resourceFrames: (Record<number, PlayerResources> | undefined)[] = [];
  const setResources = (pid: number, r: PlayerResources | null) => {
    if (r && pid !== AUTOMA && !sameResources(resources[pid], r)) resources = { ...resources, [pid]: r };
  };
  const action = (id: number, pid: number) => steps.push({ round: round + 1, playerId: pid, changes: [], action: id });

  for (const [index, e] of events.entries()) {
    if (e.type === 'notifyRoundEnd') round++;
    const args = e.args ?? {};
    const playerId = args.playerId != null ? Number(args.playerId) : args.player_id != null ? Number(args.player_id) : null;
    let next: State | null = null;
    resourceFrames[steps.length] = resources;
    if (playerId != null && args.player && typeof args.player === 'object') {
      setResources(playerId, readResources(args.player as BgaPlayerSnapshot, resources[playerId]));
    }
    if (args.players && typeof args.players === 'object') {
      for (const [pid, p] of Object.entries(args.players as Record<string, BgaPlayerSnapshot>)) {
        if (p && typeof p === 'object') setResources(Number(pid), readResources(p, resources[Number(pid)]));
      }
    }
    // VP without a snapshot after it, like the final scoring and a pass's booster VP: add it up.
    if ((e.type === 'notifyScore' || e.type === 'notifyPass') && playerId != null && resources[playerId] && Number.isFinite(Number(args.vp))) {
      const r = resources[playerId];
      setResources(playerId, [r[0] + Number(args.vp), ...r.slice(1)] as PlayerResources);
    }
    if (e.type === 'notifyChargePower' && playerId != null && resources[playerId] && Array.isArray(args.power) && args.power.length === 4) {
      setResources(playerId, [...resources[playerId].slice(0, 5), ...args.power.map(Number)] as PlayerResources);
    }

    // Faction starting levels: args.player.research is [unused, track 1 … track 6].
    if (playerId != null && typeof args.player_name === 'string') playerByName[args.player_name] = playerId;
    if (e.type === 'notifyAction' && playerId != null && playerId !== AUTOMA) {
      const id = Number(args.actionId);
      if (id > 0) action(id, playerId);
      continue;
    }
    if (e.type === 'notifyRace8SpaceStation' && playerId != null) action(IVITS_SPACE_STATION, playerId);
    if (e.type === 'notifyRace6Swap' && playerId != null) action(AMBAS_SWAP, playerId);
    if (e.type === 'notifyUpgrade' && playerId != null && Number(args.actionRace11Downgrade) > 0) action(FIRACS_DOWNGRADE, playerId);
    if (e.type === 'notifyResearch' && playerId != null && Number(args.race12Ability) > 0) action(BESCODS_RESEARCH, playerId);
    // The tile isn't in the message: the player's next snapshot has it.
    if (e.type === 'notifyGeneric' && e.log?.includes('selects a Tinkeroid tile')) {
      const pid = playerByName[String(args.player_name)];
      const tile = pid != null ? tinkerTileAfter(events, index, pid) : null;
      if (tile) steps.push({ round: round + 1, playerId: pid, changes: [], tinker: tile });
      continue;
    }
    if (e.type === 'notifyGeneric' && e.log?.includes('to explore [SHIP')) {
      const pid = playerByName[String(args.player_name)];
      const cost = String(args.payStr ?? '').replace(/\]\[/g, ' ').replace(/[[\]]/g, '');
      if (pid != null) steps.push({ round: round + 1, playerId: pid, changes: [], explore: Number(args.shipType), ...(cost ? { cost } : {}) });
      continue;
    }
    if (e.type === 'notifyChooseRace' && playerId != null) {
      if (Number(args.raceId) === RaceId.GLEENS) gleens = playerId;
      if (Number(args.raceId) === RaceId.MOWEYDS) steps.push({ round: 0, playerId, changes: [], explore: MOWEYDS_SHIP });
      const levels = args.player?.research;
      research[playerId] = Array.isArray(levels) && levels.length > RESEARCH_TRACKS
        ? levels.slice(1, RESEARCH_TRACKS + 1).map((l) => Number(l) || 0)
        : Array(RESEARCH_TRACKS).fill(0);
      continue;
    }
    if (e.type === 'notifyGainTech' && playerId != null) {
      const techId = Number(args.techId);
      const covers = Number(args.coverupTechId);
      const flips = Number(args.fedTokenId);
      if (techId > 0) {
        steps.push({ round: round + 1, playerId, changes: [], tech: techId, ...(covers > 0 ? { covers } : {}), ...(covers > 0 && flips > 0 ? { flips } : {}) });
      }
      continue;
    }
    if ((e.type === 'notifyChooseBoosterTile' || e.type === 'notifyPass') && playerId != null && args.boosterId != null) {
      const setup = e.type === 'notifyChooseBoosterTile' && !steps.some((s) => s.round > 0);
      steps.push({ round: setup ? 0 : round + 1, playerId, changes: [], booster: Number(args.boosterId) || 0 });
      continue;
    }
    if (e.type === 'notifyTakeFedToken' && playerId != null) {
      const federation = Number(args.fedTokenId);
      if (federation > 0) steps.push({ round: round + 1, playerId, changes: [], federation });
      continue;
    }
    if (e.type === 'notifyGainResource' && e.log?.startsWith('Federation token')) lastFederationGain = String(args.gainStr ?? '');
    if (e.type === 'notifyGeneric' && playerId != null && e.log?.includes('federation token from the research track')) {
      const federation = trackFederation(lastFederationGain);
      if (federation) steps.push({ round: round + 1, playerId, changes: [], federation });
      continue;
    }
    if (e.type === 'notifyDiscard' && playerId != null && args.artifactTokenId != null) {
      const artifact = Number(args.artifactTokenId);
      if (artifact > 0) steps.push({ round: round + 1, playerId, changes: [], artifact });
      continue;
    }
    if (e.type === 'notifyResearch' && playerId != null) {
      const track = Number(args.whichResearch) - 1;
      if (track >= 0 && track < RESEARCH_TRACKS) {
        research[playerId] ??= Array(RESEARCH_TRACKS).fill(0);
        // Reaching level 5 turns a federation token face down.
        const flips = Number(args.fedTokenId);
        steps.push({ round: round + 1, playerId, changes: [], research: track, ...(flips > 0 ? { flips } : {}) });
      }
      continue;
    }

    if (hasMap(e)) {
      next = readSnapshot(args.map as BgaMap);
    } else if (e.type === 'notifyFormFederation' && playerId != null) {
      // Lists the federation's buildings and new satellites; BGA doesn't always
      // follow it with a map snapshot (e.g. a federation formed in the last turn).
      const hexes = (list: unknown) => (Array.isArray(list) ? list : []).map((h: { q: unknown; r: unknown }) => hexKey(Number(h.q), Number(h.r)));
      const structures = { ...state.structures };
      for (const k of hexes(args.buildings)) {
        structures[k] = (structures[k] ?? []).map((s) => (s.playerId === playerId ? { ...s, fed: true } : s));
      }
      for (const k of hexes(args.satellites)) {
        const pieces = structures[k] ?? [];
        if (!pieces.some((s) => s.playerId === playerId && s.buildingId === 1)) {
          structures[k] = sortPieces([...pieces, { buildingId: 1, playerId, fed: true }]);
        }
      }
      next = { planets: state.planets, structures };
    } else if ((e.type === 'notifyPlaceStartingBldg' || e.type === 'notifyUpgrade') && playerId != null) {
      const k = hexKey(Number(args.q), Number(args.r));
      const pieces = (state.structures[k] ?? []).filter((s) => s.playerId !== playerId || s.buildingId < 4);
      const old = (state.structures[k] ?? []).find((s) => s.playerId === playerId && s.buildingId >= 4);
      next = { planets: state.planets, structures: { ...state.structures, [k]: sortPieces([...pieces, { buildingId: Number(args.buildingId), playerId, fed: old?.fed ?? false }]) } };
    }
    if (!next) continue;

    const changes = diff(state, next);
    if (!changes.length) continue;
    // Lost Fleet setup rotates sectors before anything is built: still the empty board.
    if (!steps.some((s) => s.changes.length) && !Object.keys(next.structures).length) {
      Object.assign(startPlanets, next.planets);
      state.planets = { ...next.planets };
      continue;
    }
    // Round 1 starts with the first action after the starting buildings.
    const stepRound = e.type === 'notifyPlaceStartingBldg' ? 0 : round + 1;
    steps.push({ round: stepRound, playerId: describe(changes, state.structures, playerId).playerId, changes });
    for (const c of changes) {
      if (c.planet != null) state.planets[c.hex] = c.planet;
    }
    state.structures = next.structures;
    // The Gleens' own token comes with their Planetary Institute.
    if (e.type === 'notifyUpgrade' && playerId === gleens && Number(args.buildingId) === PLANETARY_INSTITUTE) {
      steps.push({ round: stepRound, playerId, changes: [], federation: GLEENS_FEDERATION_TOKEN });
    }
  }

  const planets: PlanetMap = Object.fromEntries(Object.entries(startPlanets).filter(([, t]) => t > 0));
  // A step whose event made the next one too (no event between them) shares its state.
  resourceFrames[steps.length] = resources;
  for (let i = steps.length - 1; i >= 0; i--) resourceFrames[i] ??= resourceFrames[i + 1];
  const timeline: MapTimeline = { layoutKey, planets, steps, research, sectors: readSectors(first.args!.map as BgaMap) };
  if (Object.keys(resources).length) timeline.resources = resourceFrames as Record<number, PlayerResources>[];
  return timeline;
}

// Research levels after each number of steps (out[0] = starting levels), or
// null for a timeline without research (stored before it was tracked).
export function researchFrames(timeline: MapTimeline): ResearchLevels[] | null {
  if (!timeline.research) return null;
  let levels: ResearchLevels = Object.fromEntries(Object.entries(timeline.research).map(([id, l]) => [id, [...l]]));
  const out = [levels];
  for (const step of timeline.steps) {
    if (step.research != null && step.playerId != null) {
      const own = [...(levels[step.playerId] ?? Array(RESEARCH_TRACKS).fill(0))];
      own[step.research]++;
      levels = { ...levels, [step.playerId]: own };
    }
    out.push(levels);
  }
  return out;
}

const trackName = (track: number) => RESEARCH_TRACK_SHORT_NAMES[track + 1] ?? `Track ${track + 1}`;

const COST_NAMES: Record<string, string> = { VP: 'VP', QIC: 'QIC', KNOWLEDGE: 'knowledge', POWER: 'power token' };

// "BS VP5 QIC1" -> "brainstone + 5 VP + 1 QIC"
const exploreCost = (cost: string) =>
  cost
    .split(' ')
    .map((part) => {
      if (part === 'BS') return 'brainstone';
      const [, name, n] = part.match(/^([A-Z]+)(\d+)$/) ?? [];
      return name ? `${n} ${COST_NAMES[name] ?? name}` : part;
    })
    .join(' + ');

// Caption of each step ("Mine", "Trading Station → Research Lab",
// "Navigation 1 → 2", …), derived from the changes so they don't have to be stored.
export function stepLabels(timeline: MapTimeline): string[] {
  const planets = { ...timeline.planets };
  const structures: StructureMap = {};
  const levels = researchFrames(timeline);
  return timeline.steps.map((step, i) => {
    if (step.research != null) {
      const level = step.playerId != null ? levels?.[i + 1][step.playerId]?.[step.research] : undefined;
      return level != null ? `${trackName(step.research)} ${level - 1} → ${level}` : `${trackName(step.research)} +1`;
    }
    if (step.artifact != null) return `Artifact: ${ARTIFACT_NAMES[step.artifact as ArtifactType] ?? step.artifact}`;
    if (step.action != null) return `Action: ${actionLabel(step.action)}`;
    if (step.tinker != null) return `Tinkeroid tile: ${TINKEROID_TILE_NAMES[step.tinker] ?? step.tinker}`;
    if (step.explore != null) {
      const ship = SHIP_NAMES[step.explore] ?? `ship ${step.explore}`;
      if (step.round === 0) return `Starts with a shuttle on ${ship}`;
      return `Explores ${ship}${step.cost ? ` (${exploreCost(step.cost)})` : ''}`;
    }
    if (step.booster != null) {
      const name = BOOSTER_NAMES[step.booster] ?? step.booster;
      if (step.round === 0) return `Booster: ${name}`;
      return step.booster ? `Pass, takes booster: ${name}` : 'Pass';
    }
    if (step.federation != null) return `Federation token: ${FEDERATION_TOKEN_NAMES[step.federation] ?? step.federation}`;
    if (step.tech != null) {
      return isAdvancedTech(step.tech)
        ? `Advanced tech: ${ADVANCED_TECH_LABELS[step.tech]}`
        : `Standard tech: ${STANDARD_TECH_LABELS[step.tech] ?? step.tech}`;
    }
    const { label } = describe(step.changes, structures, step.playerId);
    applyChanges(planets, structures, step.changes);
    return label;
  });
}

// ---- Stored form (game_replays.map_timeline) ----
// Compact JSON: hexes as q, r numbers, players as indexes into `p`, pieces as
// flat [buildingId, playerIndex, fed (0/1)] triples. Bump the version when
// the format or the timeline logic changes, so stored rows can be rebuilt.
// Version 2 added research: starting levels (`r`) and research steps.
// Version 3 added tech-gain and artifact steps and sector tiles (`t`).
// Version 4 added the tech an advanced tech covers and federation token steps.
// Version 5 added the federation token an advanced tech or level 5 turns face down.
// Version 6 added booster steps (setup picks and passes).
// Version 7 added action steps and Tinkeroid tile picks.
// Version 8 added each player's resources after each step.
// Version 9 added Lost Fleet ship explorations (base games are unchanged).

export const MAP_TIMELINE_VERSION = 9;

// [q, r, new planet type or null, flat piece triples (omitted = unchanged, [] = none left)]
type StoredChange = [number, number, number | null] | [number, number, number | null, number[]];
// [round, player index (-1 = none), changes, research track advanced (research steps only)]
// or, for a tech gain, [round, player index, [], null, techId]
// or, for an advanced tech, [round, player index, [], null, techId, null, null, covered techId]
// or, for an artifact, [round, player index, [], null, null, artifactId]
// or, for a federation token, [round, player index, [], null, null, null, fedTokenId]
// An advanced tech or research step that turns a federation token face down
// has its fedTokenId at index 8 (the gaps before it null).
// or, for a booster, [round, player index, [], null, null, null, null, null, null, boosterId]
// or, for an action, [round, player index, [], null × 7, actionId]
// or, for a Tinkeroid tile, [round, player index, [], null × 8, tile]
// or, for an exploration, [round, player index, [], null × 9, ship type, cost]
type StoredStep =
  | [number, number, StoredChange[]]
  | [number, number, StoredChange[], number]
  | [number, number, StoredChange[], null, number]
  | [number, number, StoredChange[], null, number, null, null, number]
  | [number, number, StoredChange[], null, null, number]
  | [number, number, StoredChange[], null, null, null, number]
  | [number, number, StoredChange[], number | null, number | null, null, null, number | null, number]
  | [number, number, StoredChange[], null, null, null, null, null, null, number]
  | [number, number, StoredChange[], null, null, null, null, null, null, null, number]
  | [number, number, StoredChange[], null, null, null, null, null, null, null, null, number]
  | [number, number, StoredChange[], null, null, null, null, null, null, null, null, null, number, string?];

export interface StoredMapTimeline {
  l: MapLayoutKey;
  p: number[]; // BGA player ids
  m: number[]; // starting planets as flat q, r, planetType triples
  s: StoredStep[];
  r?: number[]; // starting research levels, 6 per player in `p` order (version 2+)
  // Sector tiles (version 3+), flat tileNum, q, r triples: for a 19-hex sector
  // (tileNum < 100) its centre hex, standing for every hex within 2 of it; for
  // Lost Fleet's small tiles (ship and deep space tiles, tileNum >= 100) each hex.
  t?: number[];
  // Resources (version 8+), per number of steps: 0 when no player's changed,
  // else flat [player index, ...PlayerResources] for each player whose did.
  v?: (number[] | 0)[];
}

const SMALL_TILE = 100;
const SECTOR_RADIUS = 2;
export const hexDistance = (a: string, b: string) => {
  const [aq, ar] = a.split(',').map(Number);
  const [bq, br] = b.split(',').map(Number);
  const dq = aq - bq;
  const dr = ar - br;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
};

// A 19-hex sector is stored as its centre: the one hex with every other hex
// of the tile within 2. Returns null if a tile doesn't fit that shape.
function encodeSectors(sectors: Record<string, number>): number[] | null {
  const byTile: Record<number, string[]> = {};
  for (const [k, tile] of Object.entries(sectors)) (byTile[tile] ??= []).push(k);
  const out: number[] = [];
  for (const [tileStr, hexes] of Object.entries(byTile)) {
    const tile = Number(tileStr);
    if (tile >= SMALL_TILE) {
      for (const k of hexes) out.push(tile, ...parseHex(k));
      continue;
    }
    const centre = hexes.find((c) => hexes.length === 19 && hexes.every((k) => hexDistance(c, k) <= SECTOR_RADIUS));
    if (!centre) return null;
    out.push(tile, ...parseHex(centre));
  }
  return out;
}

function decodeSectors(t: number[], hexes: string[]): Record<string, number> {
  const sectors: Record<string, number> = {};
  for (let i = 0; i < t.length; i += 3) {
    const [tile, k] = [t[i], hexKey(t[i + 1], t[i + 2])];
    if (tile >= SMALL_TILE) sectors[k] = tile;
    else for (const h of hexes) if (hexDistance(h, k) <= SECTOR_RADIUS) sectors[h] = tile;
  }
  return sectors;
}

const parseHex = (k: string) => k.split(',').map(Number) as [number, number];

export function encodeMapTimeline(t: MapTimeline): StoredMapTimeline {
  const players: number[] = [];
  const index = (id: number | null) => {
    if (id == null) return -1;
    if (!players.includes(id)) players.push(id);
    return players.indexOf(id);
  };
  // Players with research levels come first, so `r` lines up with the start of `p`.
  for (const id of Object.keys(t.research ?? {})) index(Number(id));
  const steps: StoredStep[] = t.steps.map((step): StoredStep => {
    const changes = step.changes.map((c): StoredChange => {
      const [q, r] = parseHex(c.hex);
      if (!c.structures) return [q, r, c.planet ?? null];
      return [q, r, c.planet ?? null, c.structures.flatMap((s) => [s.buildingId, index(s.playerId), s.fed ? 1 : 0])];
    });
    const player = index(step.playerId);
    if (step.artifact != null) return [step.round, player, changes, null, null, step.artifact];
    if (step.federation != null) return [step.round, player, changes, null, null, null, step.federation];
    if (step.action != null) return [step.round, player, changes, null, null, null, null, null, null, null, step.action];
    if (step.tinker != null) return [step.round, player, changes, null, null, null, null, null, null, null, null, step.tinker];
    if (step.explore != null) {
      return step.cost
        ? [step.round, player, changes, null, null, null, null, null, null, null, null, null, step.explore, step.cost]
        : [step.round, player, changes, null, null, null, null, null, null, null, null, null, step.explore];
    }
    if (step.booster != null) return [step.round, player, changes, null, null, null, null, null, null, step.booster];
    if (step.flips != null) return [step.round, player, changes, step.research ?? null, step.tech ?? null, null, null, step.covers ?? null, step.flips];
    if (step.tech != null) {
      return step.covers != null
        ? [step.round, player, changes, null, step.tech, null, null, step.covers]
        : [step.round, player, changes, null, step.tech];
    }
    return step.research != null ? [step.round, player, changes, step.research] : [step.round, player, changes];
  });
  const stored: StoredMapTimeline = {
    l: t.layoutKey,
    p: players,
    m: Object.entries(t.planets).flatMap(([k, type]) => [...parseHex(k), type]),
    s: steps,
  };
  if (t.research) {
    const withResearch = Object.keys(t.research).length;
    stored.r = players.slice(0, withResearch).flatMap((id) => t.research![id]);
  }
  const sectors = t.sectors && encodeSectors(t.sectors);
  if (sectors) stored.t = sectors;
  if (t.resources) {
    stored.v = t.resources.map((frame, i) => {
      const before = i > 0 ? t.resources![i - 1] : {};
      const changed = Object.entries(frame).filter(([pid, r]) => !sameResources(before[Number(pid)], r));
      return changed.length ? changed.flatMap(([pid, r]) => [index(Number(pid)), ...r]) : 0;
    });
  }
  return stored;
}

export function decodeMapTimeline(stored: StoredMapTimeline): MapTimeline {
  const planets: PlanetMap = {};
  for (let i = 0; i < stored.m.length; i += 3) planets[hexKey(stored.m[i], stored.m[i + 1])] = stored.m[i + 2];
  const steps: MapStep[] = stored.s.map(([round, player, changes, track, tech, artifact, federation, covers, flips, booster, action, tinker, explore, cost]) => ({
    round,
    playerId: player < 0 ? null : stored.p[player],
    changes: changes.map(([q, r, planet, pieces]) => {
      const change: MapChange = { hex: hexKey(q, r) };
      if (planet != null) change.planet = planet;
      if (pieces) {
        change.structures = [];
        for (let i = 0; i < pieces.length; i += 3) {
          change.structures.push({ buildingId: pieces[i], playerId: stored.p[pieces[i + 1]], fed: pieces[i + 2] === 1 });
        }
      }
      return change;
    }),
    ...(track != null ? { research: track } : {}),
    ...(tech != null ? { tech } : {}),
    ...(covers != null ? { covers } : {}),
    ...(artifact != null ? { artifact } : {}),
    ...(federation != null ? { federation } : {}),
    ...(flips != null ? { flips } : {}),
    ...(booster != null ? { booster } : {}),
    ...(action != null ? { action } : {}),
    ...(tinker != null ? { tinker } : {}),
    ...(explore != null ? { explore } : {}),
    ...(cost != null ? { cost } : {}),
  }));
  const timeline: MapTimeline = { layoutKey: stored.l, planets, steps };
  if (stored.t) timeline.sectors = decodeSectors(stored.t, layoutHexKeys(stored.l));
  if (stored.v) {
    let frame: Record<number, PlayerResources> = {};
    timeline.resources = stored.v.map((changes) => {
      if (changes) {
        frame = { ...frame };
        for (let i = 0; i < changes.length; i += RESOURCE_FIELDS + 1) {
          frame[stored.p[changes[i]]] = changes.slice(i + 1, i + 1 + RESOURCE_FIELDS) as PlayerResources;
        }
      }
      return frame;
    });
  }
  if (stored.r) {
    timeline.research = {};
    for (let i = 0; i * RESEARCH_TRACKS < stored.r.length; i++) {
      timeline.research[stored.p[i]] = stored.r.slice(i * RESEARCH_TRACKS, (i + 1) * RESEARCH_TRACKS);
    }
  }
  return timeline;
}

// The map after each number of steps (out[0] = the empty board).
export function mapFrames(timeline: MapTimeline): { planets: PlanetMap; structures: StructureMap }[] {
  const planets = { ...timeline.planets };
  const structures: StructureMap = {};
  const out = [{ planets: { ...planets }, structures: { ...structures } }];
  for (const step of timeline.steps) {
    applyChanges(planets, structures, step.changes);
    out.push({ planets: { ...planets }, structures: { ...structures } });
  }
  return out;
}

/** Artifacts each player has claimed in the first `pos` steps. */
export function claimedArtifacts(timeline: MapTimeline, pos: number): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  for (const s of timeline.steps.slice(0, pos)) if (s.artifact != null && s.playerId != null) (out[s.playerId] ??= []).push(s.artifact);
  return out;
}

/** Advanced techs taken in the first `pos` steps (they leave the board). */
export function takenAdvancedTechs(timeline: MapTimeline, pos: number): Set<number> {
  return new Set(timeline.steps.slice(0, pos).flatMap((s) => (s.tech != null && isAdvancedTech(s.tech) ? [s.tech] : [])));
}

export interface PlayerTech {
  tech: number;
  coveredBy?: number; // the advanced tech put on it
}

/**
 * Techs each player has taken in the first `pos` steps, in the order taken. An
 * advanced tech sits on the standard tech it covers; it's listed on its own
 * when that isn't known (rows older than version 4, players who left the game).
 */
export function takenTechs(timeline: MapTimeline, pos: number): Record<number, PlayerTech[]> {
  const out: Record<number, PlayerTech[]> = {};
  for (const { tech, covers, playerId } of timeline.steps.slice(0, pos)) {
    if (tech == null || playerId == null) continue;
    const own = (out[playerId] ??= []);
    const under = covers != null ? own.find((t) => t.tech === covers && t.coveredBy == null) : undefined;
    if (under) under.coveredBy = tech;
    else own.push({ tech });
  }
  return out;
}

export interface PlayerFederation {
  token: number; // fedTokenId
  flipped: boolean; // turned face down for an advanced tech or a level 5
}

/**
 * Federation tokens each player has gained in the first `pos` steps. A flip
 * turns the first face-up copy of its token face down.
 */
export function takenFederations(timeline: MapTimeline, pos: number): Record<number, PlayerFederation[]> {
  const out: Record<number, PlayerFederation[]> = {};
  for (const s of timeline.steps.slice(0, pos)) {
    if (s.playerId == null) continue;
    if (s.federation != null) (out[s.playerId] ??= []).push({ token: s.federation, flipped: false });
    if (s.flips != null) {
      const token = out[s.playerId]?.find((f) => f.token === s.flips && !f.flipped);
      if (token) token.flipped = true;
    }
  }
  return out;
}

export const LAST_ROUND = 6;

// The round shown after `pos` steps: the last step's.
const roundAt = (timeline: MapTimeline, pos: number) => (pos > 0 ? timeline.steps[pos - 1].round : 0);

/** Actions each player has taken this round, after `pos` steps (they come back when the round ends). */
export function usedActions(timeline: MapTimeline, pos: number): Record<number, Set<number>> {
  const round = roundAt(timeline, pos);
  const out: Record<number, Set<number>> = {};
  for (const s of timeline.steps.slice(0, pos)) {
    if (s.action != null && s.playerId != null && s.round === round) (out[s.playerId] ??= new Set()).add(s.action);
  }
  return out;
}

/** Who has explored each Lost Fleet ship (by type) after `pos` steps, in order. */
export function shipExplorers(timeline: MapTimeline, pos: number): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  for (const s of timeline.steps.slice(0, pos)) if (s.explore != null && s.playerId != null) (out[s.explore] ??= []).push(s.playerId);
  return out;
}

/** Each Tinkeroids player's tile for the round shown after `pos` steps. */
export function tinkerTiles(timeline: MapTimeline, pos: number): Record<number, number> {
  const out: Record<number, number> = {};
  for (const s of timeline.steps.slice(0, pos)) if (s.tinker != null && s.playerId != null) out[s.playerId] = s.tinker;
  return out;
}

export interface HeldBooster {
  booster: number;
  flipped: boolean; // taken on passing, for a round that hasn't started yet
}

/**
 * The booster each player holds after `pos` steps (players who passed in the
 * last round hold none). One taken on passing stays face down until a step of
 * the next round has been played.
 */
export function heldBoosters(timeline: MapTimeline, pos: number): Record<number, HeldBooster> {
  const current = pos > 0 ? timeline.steps[pos - 1].round : 0;
  const out: Record<number, HeldBooster> = {};
  for (const s of timeline.steps.slice(0, pos)) {
    if (s.booster == null || s.playerId == null) continue;
    if (s.booster) out[s.playerId] = { booster: s.booster, flipped: s.round > 0 && current <= s.round };
    else delete out[s.playerId];
  }
  return out;
}

/**
 * Rounds already finished at a replay position (after `pos` steps): those
 * before the round of the next step. At the end, the last round counts as
 * finished only if the game reached round 6 (not an abandoned game).
 */
export function finishedRounds(timeline: MapTimeline, pos: number): number {
  const { steps } = timeline;
  if (pos < steps.length) return Math.max(0, steps[pos].round - 1);
  const last = steps.at(-1)?.round ?? 0;
  return last >= LAST_ROUND ? LAST_ROUND : Math.max(0, last - 1);
}
