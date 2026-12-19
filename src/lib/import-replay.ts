// A replay sent over by the bookmarklet (bga-replay-bookmarklet.ts), turned in
// the browser into what a stored game has in game_replays.
import { buildBoardSetup, type BgaBoard, type StoredBoardSetup } from '@/lib/board-setup';
import { getRaceName } from '@/lib/gaia-constants';
import { MAP_TIMELINE_VERSION, buildMapTimeline, encodeMapTimeline, type StoredMapTimeline } from '@/lib/map-timeline';

export interface ImportedGame {
  version: number; // MAP_TIMELINE_VERSION it was built with
  tableId: number | null;
  lostFleet: boolean;
  players: { playerId: number; playerName: string; raceId: number; raceName: string }[]; // seat order
  timeline: StoredMapTimeline;
  setup: StoredBoardSetup | null;
}

type Logs = Parameters<typeof buildMapTimeline>[0];

// Only BGA pages may hand over a game (the language subdomains run the replays).
export const isBgaOrigin = (origin: string) => /^https:\/\/([a-z0-9-]+\.)*boardgamearena\.com$/.test(origin);

// null when the data isn't a Gaia Project log with a galaxy map.
export function importReplay(payload: string): ImportedGame | null {
  try {
    const { tableId, board, logs } = JSON.parse(payload) as { tableId: unknown; board?: BgaBoard; logs: Logs };
    const timeline = buildMapTimeline(logs);
    if (!timeline) return null;

    const players: ImportedGame['players'] = [];
    for (const { type, args } of logs.flatMap((packet) => packet.data ?? [])) {
      const playerId = Number(args?.playerId);
      const raceId = Number(args?.raceId);
      if (type !== 'notifyChooseRace' || !raceId || players.some((p) => p.playerId === playerId)) continue;
      players.push({ playerId, playerName: String(args?.player_name ?? ''), raceId, raceName: getRaceName(raceId) });
    }
    if (!players.length) return null;

    return {
      version: MAP_TIMELINE_VERSION,
      tableId: Number(tableId) || null,
      lostFleet: !!Number(board?.config?.lostFleet),
      players,
      timeline: encodeMapTimeline(timeline),
      setup: buildBoardSetup(logs, board),
    };
  } catch (e) {
    console.error('Could not read the imported replay', e);
    return null;
  }
}
