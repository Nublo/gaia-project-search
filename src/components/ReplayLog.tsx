'use client';

import { Fragment, useEffect, useMemo, useRef } from 'react';
import { ROW_COLORS, type TimelinePlayer } from '@/components/GameMapTimeline';
import { raceSpriteRow } from '@/lib/galaxy-map';
import { stepLabels, type MapTimeline } from '@/lib/map-timeline';

const roundName = (round: number) => (round === 0 ? 'Setup' : `Round ${round}`);

// What has happened up to the replay's current step, latest first, by round.
// Clicking an entry goes back to it.
export function ReplayLog({
  timeline,
  players,
  pos,
  onPosChange,
  className = '',
}: {
  timeline: MapTimeline;
  players: TimelinePlayer[];
  pos: number;
  onPosChange: (pos: number) => void;
  className?: string;
}) {
  const { steps } = timeline;
  const labels = useMemo(() => stepLabels(timeline), [timeline]);
  const byId = useMemo(() => new Map(players.map((p) => [p.playerId, p])), [players]);
  const list = useRef<HTMLDivElement>(null);

  // The current step is on top: show it whenever the position changes.
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [pos]);

  return (
    <div ref={list} role="region" aria-label="Game log" tabIndex={0} className={`overflow-y-auto text-xs leading-snug ${className}`}>
      {pos === 0 && <p className="p-2 text-slate-500">No actions yet</p>}
      {Array.from({ length: pos }, (_, k) => pos - 1 - k).map((i) => {
        const step = steps[i];
        const player = step.playerId != null ? byId.get(step.playerId) : undefined;
        const current = i === pos - 1;
        return (
          <Fragment key={i}>
            {(current || steps[i + 1].round !== step.round) && (
              <div className="sticky top-0 bg-slate-950 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {roundName(step.round)}
              </div>
            )}
            <button
              type="button"
              onClick={() => onPosChange(i + 1)}
              aria-current={current ? 'step' : undefined}
              className={`block w-full border-b border-slate-800 px-2 py-1 text-left text-slate-200 hover:bg-slate-700 ${current ? 'bg-slate-800' : ''}`}
            >
              {player && (
                <span className="block font-semibold" style={{ color: ROW_COLORS[raceSpriteRow(player.raceId)] }}>
                  {player.raceName}
                </span>
              )}
              {labels[i]}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}
