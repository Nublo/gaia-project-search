import spots from '@/lib/action-spots.json';

// Actions a player can take once per round (BGA actionId), and where each one
// is covered with /icons/action_complete.png in a replay. BGA logs most as
// notifyAction; the four faction actions without an actionId get ids of our own
// (100+), see map-timeline.ts.

export const IVITS_SPACE_STATION = 101; // notifyRace8SpaceStation
export const FIRACS_DOWNGRADE = 102; // notifyUpgrade with actionRace11Downgrade
export const AMBAS_SWAP = 103; // notifyRace6Swap
export const BESCODS_RESEARCH = 104; // notifyResearch with race12Ability
export const TINKEROID_ACTION = 45; // the round's Tinkeroid tile

export const ACTION_LABELS: Record<number, string> = {
  1: '3 power: 2 power tokens',
  2: '4 power: 2 ore',
  3: '4 power: 7 credits',
  4: '4 power: 2 knowledge',
  5: '7 power: 3 knowledge',
  6: '2 QIC: 3 VP + 1 VP per planet type',
  7: '3 QIC: score a federation token again',
  8: 'Academy: 1 QIC',
  9: 'Academy: 4 credits',
  10: '4 QIC: technology tile',
  11: '5 power: 2 terraforming steps',
  12: '3 power: 1 terraforming step',
  13: 'Booster: 1 terraforming step',
  14: 'Booster: +3 range',
  15: 'Booster: instant Gaia planet',
  16: 'Gleens: +2 range',
  17: 'Space Giants: 2 terraforming steps',
  18: 'Xenos: ore to power',
  20: 'Technology: charge 4 power',
  21: 'Technology: 1 QIC + 5 credits',
  22: 'Technology: 3 ore',
  23: 'Technology: 3 knowledge',
  30: 'Twilight: score a federation token again',
  31: 'T.F. Mars: QIC for VP',
  32: 'Eclipse: QIC for VP',
  33: 'Rebellion: knowledge for QIC + credits',
  34: 'Rebellion: technology tile',
  35: 'T.F. Mars: terraform and build a mine',
  36: 'Eclipse: build',
  37: 'Twilight: build',
  38: 'T.F. Mars: place a gaiaformer',
  39: 'Twilight: +3 range',
  40: 'Rebellion: upgrade to a trading station',
  41: 'Eclipse: power for research',
  [TINKEROID_ACTION]: 'Tinkeroid tile',
  [IVITS_SPACE_STATION]: 'Ivits: space station',
  [FIRACS_DOWNGRADE]: 'Firacs: downgrade a research lab',
  [AMBAS_SWAP]: 'Ambas: swap Planetary Institute and mine',
  [BESCODS_RESEARCH]: 'Bescods: advance the lowest research track',
};

export const actionLabel = (id: number) => ACTION_LABELS[id] ?? `Action ${id}`;

// Tinkeroid tiles (activeTinkerTokenId), picked one per round; the first three
// are for rounds 1-3, the rest for 4-6. Images in /public/tinkerTiles/.
export const TINKEROID_TILE_NAMES: Record<number, string> = {
  1: '1 terraforming step',
  2: 'Charge 4 power',
  3: '1 QIC',
  4: '3 terraforming steps',
  5: '3 knowledge',
  6: '2 QIC',
};

// Lost Fleet ships (BGA lostFleet.ships[].type).
export const SHIP_NAMES: Record<number, string> = { 15: 'Eclipse', 16: 'T.F. Mars', 17: 'Rebellion', 18: 'Twilight' };
export const MOWEYDS_SHIP = 16; // the Moweyds start with a shuttle on T.F. Mars

/** A spot on a surface, in % of its width (x, w) and height (y). */
export interface ActionSpot {
  x: number;
  y: number;
  w: number;
}

// Where each action's cover goes, in % of the art it lies on.
export interface ActionSpots {
  board: Record<string, ActionSpot>; // research board (techBoard.webp): power and QIC actions by actionId
  ships: Record<string, Record<string, ActionSpot>>; // Lost Fleet ship type -> actionId -> spot
  race: {
    pi: ActionSpot; // the Planetary Institute's action (Ivits, Firacs, Ambas)
    tinkeroidTile: ActionSpot; // the Tinkeroids' tile, over their PI action space
    academy: ActionSpot; // the right Academy's action
    bescodsAcademy: ActionSpot; // Bescods' board is mirrored: academies on the left
    bescodsAction: ActionSpot;
  };
  tinkeroidTileCover: ActionSpot; // on the Tinkeroid tile
  exploration: Record<string, ActionSpot>; // exploration boards: the faction's once-a-round action by actionId (Gleens, Space Giants; Xenos' can be used any number of times)
  booster: ActionSpot; // on a booster
  tech: Record<string, ActionSpot>; // on a tech tile, by techId
}

// The shuttle spaces 1-4 of each ship, filled in the order players explore it.
const shuttleSpaces = (width: number, height: number, x: number, ys: number[]): ActionSpot[] =>
  ys.map((y) => ({ x: (x / width) * 100, y: (y / height) * 100, w: (46 / width) * 100 }));
export const SHIP_SHUTTLE_SPOTS: Record<number, ActionSpot[]> = {
  15: shuttleSpaces(1164, 377, 339, [93, 161, 224, 289]),
  16: shuttleSpaces(1162, 377, 261.5, [96, 160, 223, 286]),
  17: shuttleSpaces(1158, 377, 245.5, [95, 161, 224, 290]),
  18: shuttleSpaces(1155, 375, 266.5, [99, 162, 226, 290]),
};

// Where shuttles wait on an exploration board (146x424), in the order the
// spaces are kept filled. The top one is for 3-4 players only; the Moweyds'
// bottom one is empty, as that shuttle starts on T.F. Mars.
const waiting = (y: number): ActionSpot => ({ x: (93 / 146) * 100, y: (y / 424) * 100, w: (44 / 146) * 100 });
const WAITING_SPOTS = [waiting(368), waiting(297), waiting(225)];
export const waitingShuttleSpots = (raceName: string) => (raceName === 'Moweyds' ? WAITING_SPOTS.slice(1) : WAITING_SPOTS);

/** Shuttles per player, the Moweyds' one on T.F. Mars included. */
export const shuttlesPerPlayer = (players: number) => (players > 2 ? 3 : 2);

export const ACTION_SPOTS: ActionSpots = spots;

export const BOARD_ACTION_SPOTS = ACTION_SPOTS.board;
export const SHIP_ACTION_SPOTS = ACTION_SPOTS.ships;
export const PI_SPOT = ACTION_SPOTS.race.pi;
export const TINKEROID_TILE_SPOT = ACTION_SPOTS.race.tinkeroidTile;
export const TINKEROID_TILE_COVER_SPOT = ACTION_SPOTS.tinkeroidTileCover;
export const ACADEMY_SPOT = ACTION_SPOTS.race.academy;
export const BESCODS_ACADEMY_SPOT = ACTION_SPOTS.race.bescodsAcademy;
export const BESCODS_ACTION_SPOT = ACTION_SPOTS.race.bescodsAction;
export const EXPLORATION_ACTION_SPOTS = ACTION_SPOTS.exploration;
export const BOOSTER_ACTION_SPOT = ACTION_SPOTS.booster;
export const TECH_ACTION_SPOTS = ACTION_SPOTS.tech;

// The tech whose action an actionId is.
export const TECH_ACTIONS: Record<number, number> = { 20: 9, 21: 10, 22: 11, 23: 12 };
export const BOOSTER_ACTIONS = new Set([13, 14, 15]);
