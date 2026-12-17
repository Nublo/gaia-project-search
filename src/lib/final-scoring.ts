// Round & final scoring board in a replay: how many planets of each type each
// player has built on, and each player's progress on the two final scorings,
// worked out from the map at a timeline step.
import { ArtifactType, FinalScoringType } from '@/lib/gaia-constants';
import { hexDistance, type StructureMap } from '@/lib/map-timeline';
import type { PlanetMap } from '@/lib/galaxy-map';

const isBuilding = (id: number) => id >= 4 && id <= 9; // mine … Planetary Institute
const ACADEMIES = [7, 8];
const PLANETARY_INSTITUTE = 9;
// Satellites, and Ivits' space stations, which BGA counts as satellites.
const SATELLITES = [1, 3];
const GAIA = 8;
const ASTEROIDS = 11;
const PROTOPLANET = 12;
// Lost Fleet artifacts that count as a mine on a planet of this type (structures,
// planet types and asteroids), though they're not on the map.
const ARTIFACT_MINES: Partial<Record<number, number>> = {
  [ArtifactType.ASTEROID_MINE_VP]: ASTEROIDS,
  [ArtifactType.PROTOPLANET_MINE_VP]: PROTOPLANET,
};
const SMALL_TILE = 100; // 19-hex sectors are numbered below it; Lost Fleet's small tiles above
const DEEP_SPACE_TILE = 200; // Lost Fleet's 3-hex deep space tiles (211-218)

export interface MapState {
  planets: PlanetMap;
  structures: StructureMap;
  sectors?: Record<string, number>;
  lantids?: number; // the Lantids player, whose mines on others' planets don't own the planet
  artifacts?: Record<number, number[]>; // Lost Fleet artifacts claimed so far, by player
}

// Planet types of the mines a player's artifacts count as.
const artifactMines = (map: MapState, playerId: number): number[] =>
  (map.artifacts?.[playerId] ?? []).flatMap((a) => (ARTIFACT_MINES[a] ? [ARTIFACT_MINES[a]] : []));

// Hexes with any of a player's pieces that count as being there (buildings and satellites).
function presentHexes(map: MapState, playerId: number): string[] {
  return Object.entries(map.structures)
    .filter(([, pieces]) => pieces.some((s) => s.playerId === playerId && (isBuilding(s.buildingId) || SATELLITES.includes(s.buildingId))))
    .map(([k]) => k);
}

// A player's buildings in federations: those flagged, plus any connected to
// them through the player's adjacent pieces (a building placed next to a
// federation joins it, which BGA's map doesn't flag).
function federatedBuildings(map: MapState, playerId: number): number {
  const hexes = presentHexes(map, playerId);
  const own = (k: string) => map.structures[k].filter((s) => s.playerId === playerId);
  const seen = new Set(hexes.filter((k) => own(k).some((s) => s.fed)));
  const queue = [...seen];
  while (queue.length) {
    const k = queue.pop()!;
    for (const n of hexes) if (!seen.has(n) && hexDistance(k, n) === 1) { seen.add(n); queue.push(n); }
  }
  return [...seen].reduce((n, k) => n + own(k).filter((s) => isBuilding(s.buildingId)).length, 0);
}

// Hexes where a player has a building (not a satellite, gaiaformer or shuttle).
function builtHexes(map: MapState, playerId: number): string[] {
  return Object.entries(map.structures)
    .filter(([, pieces]) => pieces.some((s) => s.playerId === playerId && isBuilding(s.buildingId)))
    .map(([k]) => k);
}

// Planets a player owns: built on, except the Lantids player's mines on a planet
// another player has built on. BGA doesn't count those for planet types, Gaia
// planets or asteroids (they still count as structures).
function ownedHexes(map: MapState, playerId: number): string[] {
  const built = builtHexes(map, playerId);
  if (playerId !== map.lantids) return built;
  return built.filter((k) => !map.structures[k].some((s) => s.playerId !== playerId && isBuilding(s.buildingId)));
}

/** Planets a player owns, by current planet type (a gaiaformed planet counts as Gaia). */
export function planetCounts(map: MapState, playerId: number): Record<number, number> {
  const counts: Record<number, number> = {};
  for (const k of ownedHexes(map, playerId)) {
    const type = map.planets[k];
    if (type) counts[type] = (counts[type] ?? 0) + 1;
  }
  for (const type of artifactMines(map, playerId)) counts[type] = (counts[type] ?? 0) + 1;
  return counts;
}

/**
 * A player's value for a final scoring tile, or null when it can't be worked
 * out (an unknown tile, or a sector scoring on a timeline without sectors).
 */
export function finalScoringValue(id: number, map: MapState, playerId: number): number | null {
  const built = builtHexes(map, playerId);
  const owned = ownedHexes(map, playerId);
  const extra = artifactMines(map, playerId);
  const own = (k: string) => (map.structures[k] ?? []).filter((s) => s.playerId === playerId);
  switch (id) {
    case FinalScoringType.STRUCTURES_IN_FEDERATIONS:
      return federatedBuildings(map, playerId);
    case FinalScoringType.STRUCTURES:
      return built.length + extra.length;
    case FinalScoringType.PLANET_TYPES:
    case FinalScoringType.PLANET_TYPES_LOST_FLEET:
      return new Set([...owned.map((k) => map.planets[k]), ...extra].filter(Boolean)).size;
    case FinalScoringType.GAIA_PLANETS:
      return owned.filter((k) => map.planets[k] === GAIA).length;
    case FinalScoringType.SECTORS:
      return map.sectors ? new Set(built.map((k) => map.sectors![k]).filter((t) => t < SMALL_TILE)).size : null;
    case FinalScoringType.SATELLITES:
      return Object.keys(map.structures).reduce((n, k) => n + own(k).filter((s) => SATELLITES.includes(s.buildingId)).length, 0);
    case FinalScoringType.ASTEROIDS:
      return owned.filter((k) => map.planets[k] === ASTEROIDS).length + extra.filter((t) => t === ASTEROIDS).length;
    case FinalScoringType.PI_ACADEMY_DISTANCE: {
      const pi = built.find((k) => own(k).some((s) => s.buildingId === PLANETARY_INSTITUTE));
      const academies = built.filter((k) => own(k).some((s) => ACADEMIES.includes(s.buildingId)));
      return pi ? Math.max(0, ...academies.map((k) => hexDistance(pi, k))) : 0;
    }
    case FinalScoringType.DEEP_SPACE_SECTORS: {
      if (!map.sectors) return null;
      return new Set(built.map((k) => map.sectors![k]).filter((t) => t > DEEP_SPACE_TILE)).size;
    }
    default:
      return null;
  }
}
