'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import GameMapTimeline from '@/components/GameMapTimeline';
import GameSetupView from '@/components/GameSetupView';
import { REPLAY_DATA, REPLAY_READY, buildReplayBookmarklet } from '@/lib/bga-replay-bookmarklet';
import { boardSetupToSetup } from '@/lib/board-setup';
import { PLAYER_COUNTS } from '@/lib/builder-groups';
import { setupBuildings, setupPlanets, setupToQuery, validateSetup } from '@/lib/builder-params';
import { importReplay, isBgaOrigin, type ImportedGame } from '@/lib/import-replay';
import { MAP_TIMELINE_VERSION, decodeMapTimeline } from '@/lib/map-timeline';

const STORAGE_KEY = 'imported-replay';
const WAIT_MS = 15000;

// Kept for this tab, so reloading the page keeps the game.
function savedGame(): ImportedGame | null {
  try {
    const game = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as ImportedGame | null;
    return game?.version === MAP_TIMELINE_VERSION ? game : null;
  } catch {
    return null;
  }
}

// /import: shows the replay the bookmarklet sends from the BGA tab that opened
// this one, or how to get the bookmarklet.
export default function ImportReplay() {
  const [game, setGame] = useState<ImportedGame | null>(null);
  const [status, setStatus] = useState<'waiting' | 'help' | 'failed'>('waiting');

  useEffect(() => {
    const opener = window.opener as Window | null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== opener || !isBgaOrigin(e.origin) || e.data?.type !== REPLAY_DATA) return;
      clearTimeout(timer);
      const imported = importReplay(String(e.data.payload));
      setGame(imported);
      setStatus(imported ? 'help' : 'failed');
      try {
        if (imported) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(imported));
      } catch {
        // Storage off or full: only reloading is lost.
      }
    };
    const saved = savedGame();
    if (opener && !saved) {
      window.addEventListener('message', onMessage);
      opener.postMessage({ type: REPLAY_READY }, '*'); // the opener's language subdomain is unknown; nothing private in it
      timer = setTimeout(() => setStatus('failed'), WAIT_MS);
    } else {
      // Browser-only state, read after hydration.
      timer = setTimeout(() => {
        setGame(saved);
        setStatus('help');
      });
    }
    return () => {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };
  }, []);

  if (game) return <ImportedReplay game={game} />;
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 py-8 text-slate-200">
      <h1 className="text-2xl font-bold text-white">Import a replay from Board Game Arena</h1>
      {status === 'waiting' ? (
        <p role="status">Loading the game…</p>
      ) : (
        <>
          {status === 'failed' && (
            <p role="alert" className="rounded bg-amber-900/60 px-3 py-2 text-sm text-amber-100">
              The game didn&apos;t arrive, or its log has no galaxy map. Keep the BGA tab open, reload the replay there, and click the bookmark again.
            </p>
          )}
          <Instructions />
        </>
      )}
    </div>
  );
}

function Instructions() {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const [hint, setHint] = useState(false);

  // React blocks `javascript:` hrefs passed through JSX (see BgaImportBookmarklet).
  useEffect(() => {
    linkRef.current?.setAttribute('href', buildReplayBookmarklet(`${window.location.origin}/import`));
  }, []);

  return (
    <div className="space-y-4 rounded-lg bg-slate-900 p-4">
      <a
        ref={linkRef}
        href="#"
        onClick={(e) => {
          e.preventDefault();
          setHint(true);
        }}
        title="Drag me to your bookmarks bar"
        className="inline-flex items-center rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 cursor-grab"
      >
        Gaia open replay
      </a>
      {hint && <p className="text-sm text-amber-300">Drag this button to your bookmarks bar, then click it there while a BGA replay is open.</p>}
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>
          Drag the green button to your bookmarks bar (once). Don&apos;t see the bar? Press{' '}
          <kbd className="rounded border border-slate-600 bg-slate-800 px-1 text-xs">⌘/Ctrl + Shift + B</kbd>.
        </li>
        <li>On Board Game Arena, open the replay of a finished Gaia Project game and wait until the board is shown.</li>
        <li>Click the bookmark before playing the replay. The game opens here in a new tab.</li>
      </ol>
      <p className="text-xs text-slate-400">The game goes straight from the BGA tab to this one. It isn&apos;t uploaded or saved on our site.</p>
    </div>
  );
}

function ImportedReplay({ game }: { game: ImportedGame }) {
  const { tableId, lostFleet, players } = game;
  const timeline = useMemo(() => decodeMapTimeline(game.timeline), [game]);
  // As on /game-setup?table=<id>: without a complete setup, only the timeline.
  const setup = useMemo(() => {
    if (!game.setup || !(PLAYER_COUNTS as readonly number[]).includes(game.players.length)) return null;
    const base = boardSetupToSetup(game.setup, timeline, game.players.length, game.lostFleet);
    const full = { ...base, planets: setupPlanets(base) };
    return validateSetup(full).length > 0 ? null : full;
  }, [game, timeline]);

  if (!setup) {
    return (
      <div className="mx-auto max-w-[770px] px-3 py-4 sm:px-4">
        <GameMapTimeline timeline={timeline} players={players} tableId={tableId ?? undefined} lostFleet={lostFleet} />
      </div>
    );
  }
  return (
    <GameSetupView
      players={setup.players}
      lostFleet={setup.lostFleet}
      slots={setup.slots}
      planets={setup.planets}
      buildings={setupBuildings(setup, setup.planets)}
      largeMap={setup.largeMap}
      vpRequirement={setup.vpRequirement}
      races={setup.races}
      query={setupToQuery(setup)}
      timeline={timeline}
      timelinePlayers={players}
      tableId={tableId ?? undefined}
      shareable={false}
    />
  );
}
