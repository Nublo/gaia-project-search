// Where replay markers go on the round & final scoring board
// (round-bonus/roundBoard.webp, 1068×1054) and the Lost Fleet extension
// (roundBoardExt.webp, 609×214), in % of each image.

const BOARD_W = 1068;
const BOARD_H = 1054;
const EXT_W = 609;
const EXT_H = 214;

export interface Spot {
  x: number;
  y: number;
}

const onBoard = (x: number, y: number): Spot => ({ x: (x / BOARD_W) * 100, y: (y / BOARD_H) * 100 });
const onExt = (x: number, y: number): Spot => ({ x: (x / EXT_W) * 100, y: (y / EXT_H) * 100 });

// Centre of each planet's artwork, by planet type.
export const PLANET_SPOTS: Record<number, Spot> = {
  1: onBoard(533, 70), // Terra
  7: onBoard(175, 262), // Ice
  2: onBoard(897, 262), // Oxide
  6: onBoard(75, 645), // Titanium
  3: onBoard(975, 645), // Volcanic
  5: onBoard(338, 985), // Swamp
  10: onBoard(566, 985), // Lost Planet
  4: onBoard(729, 985), // Desert
  8: onBoard(533, 470), // Gaia
};
export const EXT_PLANET_SPOTS: Record<number, Spot> = {
  12: onExt(105, 110), // Protoplanet
  11: onExt(510, 110), // Asteroids
};

// Counter tokens on a planet sit side by side, centred on it.
export const COUNTER_W = (62 / BOARD_W) * 100; // % of the round board's width
export const COUNTER_GAP = (64 / BOARD_W) * 100;

/** The i-th of n counters on a planet, spread left to right. */
export function counterSpot(spot: Spot, i: number, n: number, gap = COUNTER_GAP): Spot {
  return { x: spot.x + (i - (n - 1) / 2) * gap, y: spot.y };
}

// Final scoring tracks: column centres for values 0-10, and the top of each
// track's cell (track 0 = upper, 1 = lower); seats stack down the cell.
const TRACK_X = [198, 245, 283, 321, 360, 398, 436, 474, 512, 551, 589];
const TRACK_TOP = [552, 740];
const SEAT_STEP = 34;
export const TRACK_MARKER_W = (32 / BOARD_W) * 100;

/**
 * Where a player's marker goes on a final scoring track. Values above 10 wrap
 * around (the marker is labelled +10, +20 …), as on BGA.
 */
export function trackSpot(track: number, value: number, seat: number): Spot & { plus: number } {
  const v = Math.max(0, value);
  const plus = v > 10 ? Math.floor((v - 1) / 10) * 10 : 0;
  return { ...onBoard(TRACK_X[v - plus], TRACK_TOP[track] + seat * SEAT_STEP), plus };
}
