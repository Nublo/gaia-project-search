'use client';

/* eslint-disable @next/next/no-img-element */
import { ROW_COLORS, type TimelinePlayer } from '@/components/GameMapTimeline';
import { RACE_IMAGE_FILES } from '@/components/SearchCriteriaSummary';
import { raceSpriteRow } from '@/lib/galaxy-map';
import type { PlayerResources } from '@/lib/map-timeline';

// One panel per player, in seat order, like BGA's: faction, VP, resources and
// power at the replay's current step.

const RESOURCES = [
  { index: 1, src: '/icons/Coin.webp', title: 'Credits' },
  { index: 2, src: '/icons/Ore.webp', title: 'Ore' },
  { index: 3, src: '/icons/Knowledge.webp', title: 'Knowledge' },
  { index: 4, src: '/icons/QIC.webp', title: 'QIC' },
];
const POWER = [
  { index: 5, label: 'G', title: 'Power in the Gaia area' },
  { index: 6, label: 'I', title: 'Power in bowl I' },
  { index: 7, label: 'II', title: 'Power in bowl II' },
  { index: 8, label: 'III', title: 'Power in bowl III' },
];

const outline = '[text-shadow:0_0_2px_#000,0_0_2px_#000,0_0_3px_#000]';

function PlayerPanel({ player, seat, resources, active }: { player: TimelinePlayer; seat: number; resources?: PlayerResources; active: boolean }) {
  const color = ROW_COLORS[raceSpriteRow(player.raceId)];
  return (
    <div
      className={`rounded border p-1.5 space-y-1 ${active ? 'border-blue-400 bg-slate-800' : 'border-slate-700 bg-slate-800/60'}`}
      title={`${player.raceName} · ${player.playerName}`}
    >
      <div className="flex items-center gap-1.5">
        <img src={`/races/${RACE_IMAGE_FILES[player.raceName]}`} alt="" className="w-8 h-auto shrink-0" />
        <span className="flex-1 min-w-0 truncate text-sm font-bold uppercase tracking-wide" style={{ color }}>
          {player.raceName}
        </span>
        <span className="relative w-7 shrink-0" title="Victory points">
          <img src="/icons/vp.png" alt="VP" className="w-full h-auto" />
          <span className={`absolute inset-0 flex items-center justify-center text-[11px] font-black text-white ${outline}`}>{resources?.[0] ?? '–'}</span>
        </span>
        <span className="w-5 h-5 shrink-0 rounded-full bg-green-700 text-[11px] font-bold text-white flex items-center justify-center" title="Seat">
          {seat}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {RESOURCES.map((r) => (
          <span key={r.index} className="relative w-full max-w-[2.1rem] justify-self-center" title={r.title}>
            <img src={r.src} alt={r.title} className="w-full h-auto" />
            <span className={`absolute inset-0 flex items-center justify-center text-[13px] font-black text-white ${outline}`}>
              {resources?.[r.index] ?? '–'}
            </span>
          </span>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-1">
        {POWER.map((p) => (
          <span key={p.index} className="flex items-center gap-0.5" title={p.title}>
            <span className="relative w-5 shrink-0">
              <img src="/icons/token.webp" alt="" className="w-full h-auto" />
              <span className={`absolute inset-0 flex items-center justify-center text-[8px] font-black text-white ${outline}`}>{p.label}</span>
            </span>
            <span className="text-xs font-bold text-slate-100 tabular-nums">{resources?.[p.index] ?? '–'}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function PlayerPanels({
  players,
  resources,
  activePlayer,
}: {
  players: TimelinePlayer[]; // in seat order
  resources?: Record<number, PlayerResources>;
  activePlayer?: number | null; // whose step is shown
}) {
  return (
    <div className="space-y-1 p-1">
      {players.map((p, i) => (
        <PlayerPanel key={p.playerId} player={p} seat={i + 1} resources={resources?.[p.playerId]} active={p.playerId === activePlayer} />
      ))}
    </div>
  );
}
