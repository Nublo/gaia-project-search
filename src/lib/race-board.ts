// Player (race) boards and research-board markers for the game replay.
// Positions are percentages of the board image, so they hold at any size. All
// 18 race boards share one layout (the Lost Fleet ones are smaller images of
// the same proportions).
import { raceSpriteRow } from '@/lib/galaxy-map';
import { RESEARCH_TRACKS, type StructureMap } from '@/lib/map-timeline';

// ---- Images ----

export const RACE_BOARD_IMAGES: Record<string, string> = {
  'Terrans': 'Terrans.jpeg',
  'Lantids': 'Lantids.jpeg',
  'Xenos': 'Xenos.jpeg',
  'Gleens': 'Gleens.jpeg',
  'Taklons': 'Taklons.jpeg',
  'Ambas': 'Ambass.jpeg',
  'Hadsch Hallas': 'HadshHallas.jpeg',
  'Ivits': 'Ivits.jpeg',
  'Geodens': 'Geodens.jpeg',
  "Bal T'aks": 'Baltaks.jpeg',
  'Firacs': 'Firacs.jpeg',
  'Bescods': 'Bescods.jpeg',
  'Nevlas': 'Nevlas.jpeg',
  'Itars': 'Itars.jpeg',
  'Tinkeroids': 'Tinkeroids.webp',
  'Darkanians': 'Darkanians.webp',
  'Moweyds': 'Moweyd.webp',
  'Space Giants': 'SpaceGiants.webp',
};

export const RACE_BOARD_ASPECT = 'aspect-[1638/934]';

export type TokenKind = 'Mine' | 'Trading Station' | 'Lab' | 'Academy' | 'PI' | 'Gaiaformer' | 'Sat' | 'Shuttle';

// Structure token folders, one per faction color (raceSpriteRow order).
const COLOR_FOLDERS = ['blue', 'yellow', 'brown', 'red', 'orange', 'black', 'white', 'pink', 'cyan'];

// The token files don't share one naming scheme: blue has a _blue suffix, and
// black, blue and orange use .webp for some pieces.
const WEBP: Record<string, TokenKind[]> = {
  black: ['Mine', 'Trading Station', 'Lab', 'Academy', 'PI', 'Gaiaformer', 'Sat'],
  blue: ['Mine', 'Gaiaformer', 'Sat'],
  orange: ['Mine', 'Gaiaformer', 'Sat'],
};

export function tokenSrc(spriteRow: number, kind: TokenKind): string {
  const folder = COLOR_FOLDERS[spriteRow] ?? COLOR_FOLDERS[0];
  const ext = WEBP[folder]?.includes(kind) ? 'webp' : 'png';
  const name = folder === 'blue' && kind !== 'Shuttle' ? `${kind}_blue` : kind;
  return encodeURI(`/race_board/structures/${folder}/${name}.${ext}`);
}

export const playerTokenSrc = (raceId: number, kind: TokenKind) => tokenSrc(raceSpriteRow(raceId), kind);

// ---- Race board ----

// A token's centre and width, in % of the board.
export interface TokenPlace {
  x: number;
  y: number;
  w: number;
}

const BOARD_W = 1638;
const BOARD_H = 934;
const at = (x: number, y: number, w: number): TokenPlace => ({ x: (x / BOARD_W) * 100, y: (y / BOARD_H) * 100, w: (w / BOARD_W) * 100 });

// Supply slots for each building id, in the order they're emptied (left to right).
export const RACE_BOARD_SLOTS: Record<number, { kind: TokenKind; slots: TokenPlace[] }> = {
  4: { kind: 'Mine', slots: [238, 320, 405, 487, 570, 652, 735, 820].map((x) => at(x, 846, 64)) },
  5: { kind: 'Trading Station', slots: [238, 320, 405, 488].map((x) => at(x, 660, 70)) },
  6: { kind: 'Lab', slots: [828, 950, 1072].map((x) => at(x, 662, 96)) },
  7: { kind: 'Academy', slots: [at(860, 445, 120)] }, // Knowledge Academy
  8: { kind: 'Academy', slots: [at(1045, 445, 120)] }, // QIC Academy
  9: { kind: 'PI', slots: [at(292, 445, 150)] },
};

// Boards whose top row is laid out differently: Bescods have the academies on
// the left and the Planetary Institute on the right.
const SLOT_OVERRIDES: Record<string, Partial<Record<number, TokenPlace[]>>> = {
  Bescods: { 7: [at(235, 445, 120)], 8: [at(415, 445, 120)], 9: [at(845, 445, 150)] },
};

export function raceBoardSlots(raceName: string): Record<number, { kind: TokenKind; slots: TokenPlace[] }> {
  const overrides = SLOT_OVERRIDES[raceName] ?? {};
  return Object.fromEntries(
    Object.entries(RACE_BOARD_SLOTS).map(([id, row]) => [id, { kind: row.kind, slots: overrides[Number(id)] ?? row.slots }])
  );
}

// Unlocked by Gaia Forming levels 1, 3 and 4 (left to right).
export const GAIAFORMER_SLOTS: TokenPlace[] = [1325, 1450, 1578].map((x) => at(x, 255, 92));

/**
 * Buildings still on a player's board: each slot row's count minus that
 * player's buildings of the kind on the map (never below 0).
 */
export function boardSupply(structures: StructureMap, playerId: number): Record<number, number> {
  const placed: Record<number, number> = {};
  for (const pieces of Object.values(structures)) {
    for (const s of pieces) if (s.playerId === playerId) placed[s.buildingId] = (placed[s.buildingId] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(RACE_BOARD_SLOTS).map(([id, { slots }]) => [id, Math.max(0, slots.length - (placed[Number(id)] ?? 0))])
  );
}

/** Tokens to draw for a supply: the rightmost slots of each row stay covered. */
export function boardTokens(supply: Record<number, number>, raceName = ''): { kind: TokenKind; place: TokenPlace; key: string }[] {
  return Object.entries(raceBoardSlots(raceName)).flatMap(([id, { kind, slots }]) => {
    const left = Math.min(slots.length, supply[Number(id)] ?? 0);
    return slots.slice(slots.length - left).map((place, i) => ({ kind, place, key: `${id}-${slots.length - left + i}` }));
  });
}

// ---- Research board markers ----

const TECH_W = 1220;
const TECH_H = 1311;
// Centre of the level number on each row (level 0 … 5) and of each track's column.
const LEVEL_Y = [705, 605, 512, 365, 270, 62];
const TRACK_X = (track: number) => 60 + 197.5 * track;
export const RESEARCH_MARKER_W = (40 / TECH_W) * 100;

/**
 * Where a player's marker goes for a track and level. Up to four players share
 * a cell in a 2×2 grid over the level number, each in a fixed corner (by seat).
 */
export function researchMarkerPlace(track: number, level: number, seat: number): { x: number; y: number } {
  const dx = (seat % 2) * 46 - 23;
  const dy = Math.floor(seat / 2) * 42 - 21;
  const y = LEVEL_Y[Math.max(0, Math.min(5, level))];
  return { x: ((TRACK_X(track) + dx) / TECH_W) * 100, y: ((y + dy) / TECH_H) * 100 };
}

export { RESEARCH_TRACKS };

// Gaia Forming levels that unlock the 1st, 2nd and 3rd gaiaformer.
const GAIAFORMER_LEVELS = [1, 3, 4];

/**
 * Gaiaformers on a player's board: those unlocked by their Gaia Forming level,
 * minus those on the map (one stays on its planet until a mine is built there).
 */
export function boardGaiaformers(structures: StructureMap, playerId: number, gaiaLevel: number): number {
  const unlocked = GAIAFORMER_LEVELS.filter((l) => gaiaLevel >= l).length;
  let onMap = 0;
  for (const pieces of Object.values(structures)) {
    for (const s of pieces) if (s.playerId === playerId && s.buildingId === 2) onMap++;
  }
  return Math.max(0, unlocked - onMap);
}
