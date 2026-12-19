import { describe, it, expect, vi } from 'vitest';
import { REPLAY_DATA, REPLAY_READY, buildReplayBookmarklet } from '../bga-replay-bookmarklet';
import { importReplay, isBgaOrigin } from '../import-replay';

const SITE = 'https://gaia-project-search.vercel.app';

const logs = [{ data: [{ type: 'notifyChooseRace', args: { playerId: 1, raceId: 1 } }] }];
const replay = { gameui: { game_name: 'gaiaproject', table_id: 42, gamedatas: { board: { techs: [1] } } }, g_gamelogs: logs };

/** Run the bookmarklet in a fake BGA `window`; `tab` is what window.open returns. */
function run(page: Record<string, unknown>, tab: { postMessage: ReturnType<typeof vi.fn> } | null = { postMessage: vi.fn() }) {
  const alert = vi.fn();
  const open = vi.fn(() => tab);
  let listener: ((e: unknown) => void) | undefined;
  const window = {
    open,
    location: { href: 'https://en.boardgamearena.com/tablereplay?table=77' },
    addEventListener: (_: string, f: typeof listener) => (listener = f),
    removeEventListener: () => (listener = undefined),
    ...page,
  };
  const code = decodeURIComponent(buildReplayBookmarklet(`${SITE}/import`).slice('javascript:'.length));
  new Function('window', 'alert', code)(window, alert);
  return { alert, open, tab, message: (e: unknown) => listener?.(e) };
}

describe('buildReplayBookmarklet', () => {
  it('sends the game only once /import is ready, and only to our site', () => {
    const { alert, open, tab, message } = run(replay);
    expect(alert).not.toHaveBeenCalled();
    expect(open).toHaveBeenCalledWith(`${SITE}/import`, '_blank');
    message({ source: tab, origin: 'https://evil.example', data: { type: REPLAY_READY } });
    message({ source: {}, origin: SITE, data: { type: REPLAY_READY } });
    expect(tab!.postMessage).not.toHaveBeenCalled();
    message({ source: tab, origin: SITE, data: { type: REPLAY_READY } });
    message({ source: tab, origin: SITE, data: { type: REPLAY_READY } });
    expect(tab!.postMessage).toHaveBeenCalledTimes(1);
    const [data, origin] = tab!.postMessage.mock.calls[0];
    expect(origin).toBe(SITE);
    expect(data.type).toBe(REPLAY_DATA);
    expect(JSON.parse(data.payload)).toEqual({ tableId: 42, board: { techs: [1] }, logs });
  });

  it('finds a game running in a frame, with the table id from the page address', () => {
    const frame = { ...replay, gameui: { gamedatas: replay.gameui.gamedatas } };
    const { tab, message } = run({ frames: [{}, { frames: [frame] }] });
    message({ source: tab, origin: SITE, data: { type: REPLAY_READY } });
    expect(JSON.parse(tab!.postMessage.mock.calls[0][0].payload).tableId).toBe(77);
  });

  it('asks for a replay on a live game, another game or any other page', () => {
    for (const page of [{}, { gameui: replay.gameui }, { ...replay, gameui: { ...replay.gameui, game_name: 'azul' } }]) {
      const { alert, open } = run(page);
      expect(alert).toHaveBeenCalledWith(expect.stringContaining('replay'));
      expect(open).not.toHaveBeenCalled();
    }
  });

  it('says so when the new tab is blocked', () => {
    expect(run(replay, null).alert).toHaveBeenCalledWith(expect.stringContaining('blocked'));
  });
});

describe('importReplay', () => {
  it('rejects data without a galaxy map', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(importReplay('nope')).toBeNull();
    expect(importReplay('{}')).toBeNull();
    expect(importReplay(JSON.stringify({ tableId: 1, logs }))).toBeNull();
    error.mockRestore();
  });

  it('accepts games only from BGA pages', () => {
    expect(isBgaOrigin('https://boardgamearena.com')).toBe(true);
    expect(isBgaOrigin('https://en.boardgamearena.com')).toBe(true);
    expect(isBgaOrigin('https://evilboardgamearena.com')).toBe(false);
    expect(isBgaOrigin('https://boardgamearena.com.evil.example')).toBe(false);
    expect(isBgaOrigin('http://boardgamearena.com')).toBe(false);
  });
});
