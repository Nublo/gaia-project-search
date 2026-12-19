/**
 * Bookmarklet that opens a BGA Gaia Project replay on /import. A replay page
 * has the whole game log (`g_gamelogs`) and the starting board
 * (`gameui.gamedatas.board`); /tablereplay runs the game in a same-origin
 * iframe, so every frame is searched. A live game has no full log.
 *
 * The log is megabytes, too big for a link, so it goes by postMessage: /import
 * opens in a new tab, says it is ready (REPLAY_READY), and gets the game
 * (REPLAY_DATA). Nothing is sent to our server.
 */
import { FIND_GAME, toBookmarkletHref } from './bga-bookmarklet';

export const REPLAY_READY = 'gaia-replay-ready';
export const REPLAY_DATA = 'gaia-replay-data';

const NOT_A_REPLAY_MESSAGE =
  'Open the replay of a finished Gaia Project game on Board Game Arena, wait until the board is shown, then click this bookmark again.';
const BLOCKED_MESSAGE = 'Your browser blocked the new tab. Allow pop-ups for Board Game Arena, then click this bookmark again.';

// Plain ES5, like bga-bookmarklet.ts.
function bookmarkletBody(importUrl: string): string {
  return `${FIND_GAME}
var game = findGame(window, function (w) {
  return Array.isArray(w.g_gamelogs) && w.g_gamelogs.some(function (packet) {
    return (packet.data || []).some(function (n) { return n.type === 'notifyChooseRace'; });
  });
});
if (!game) { alert(${JSON.stringify(NOT_A_REPLAY_MESSAGE)}); return; }
var inUrl = /[?&]table=(\\d+)/.exec(String(window.location && window.location.href)) || [];
var payload = JSON.stringify({
  tableId: Number(game.gameui.table_id || inUrl[1]) || null,
  board: game.gameui.gamedatas.board,
  logs: game.g_gamelogs
});
var target = ${JSON.stringify(new URL(importUrl).origin)};
var tab = window.open(${JSON.stringify(importUrl)}, '_blank');
if (!tab) { alert(${JSON.stringify(BLOCKED_MESSAGE)}); return; }
window.addEventListener('message', function send(e) {
  if (e.source !== tab || e.origin !== target || !e.data || e.data.type !== ${JSON.stringify(REPLAY_READY)}) return;
  window.removeEventListener('message', send);
  tab.postMessage({ type: ${JSON.stringify(REPLAY_DATA)}, payload: payload }, target);
});
`;
}

/** `javascript:` URL to use as the bookmark's href. */
export function buildReplayBookmarklet(importUrl: string): string {
  return toBookmarkletHref(bookmarkletBody(importUrl));
}
