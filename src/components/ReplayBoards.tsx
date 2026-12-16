'use client';

import Image from 'next/image';
import type { TimelinePlayer } from '@/components/GameMapTimeline';
import { TECH_LAYOUT } from '@/lib/builder-groups';
import { RESEARCH_TRACK_SHORT_NAMES } from '@/lib/gaia-constants';
import type { ResearchLevels, StructureMap } from '@/lib/map-timeline';
import {
  GAIAFORMER_SLOTS,
  RACE_BOARD_ASPECT,
  RACE_BOARD_IMAGES,
  RESEARCH_MARKER_W,
  boardGaiaformers,
  boardSupply,
  boardTokens,
  playerTokenSrc,
  researchMarkerPlace,
  type TokenPlace,
} from '@/lib/race-board';

const placeStyle = ({ x, y }: { x: number; y: number }, w: number) => ({
  left: `${x}%`,
  top: `${y}%`,
  width: `${w}%`,
  transform: 'translate(-50%, -50%)',
});

// Players' research markers (their Sat tokens), to lay over the research board
// inside a relatively positioned box. Each player keeps the same corner of a
// level cell, by seat.
export function ResearchMarkers({ levels, players }: { levels: ResearchLevels; players: TimelinePlayer[] }) {
  return (
    <>
      {players.flatMap((p, seat) =>
        (levels[p.playerId] ?? []).map((level, track) => (
          <div
            key={`${p.playerId}-${track}`}
            className="absolute pointer-events-auto transition-[top] duration-200 motion-reduce:transition-none"
            style={placeStyle(researchMarkerPlace(track, level, seat), RESEARCH_MARKER_W)}
            title={`${p.playerName}: ${RESEARCH_TRACK_SHORT_NAMES[track + 1]} ${level}`}
          >
            <Image src={playerTokenSrc(p.raceId, 'Sat')} alt="" width={70} height={72} className="w-full h-auto drop-shadow" />
          </div>
        ))
      )}
    </>
  );
}

// The research board on its own, with markers (used when there is no stored
// setup to show the technology tiles with).
export function ResearchBoard({ levels, players, lostFleet }: { levels: ResearchLevels; players: TimelinePlayer[]; lostFleet: boolean }) {
  const colonize = TECH_LAYOUT.lostFleetColonizeTile;
  return (
    <div className="relative aspect-[1220/1311] w-full rounded overflow-hidden">
      <Image src="/techboard/techBoard.webp" alt="Research board" fill sizes="(min-width: 770px) 740px, 100vw" className="object-contain" />
      {lostFleet && (
        // Lost Fleet has no QIC actions: its colonize tile covers them.
        <div
          className="absolute pointer-events-none"
          style={{ top: `${colonize.top}%`, left: `${colonize.left}%`, width: `${colonize.width}%`, height: `${colonize.height}%` }}
        >
          <Image src="/techboard/colonizeTile.webp" alt="" fill className="object-fill" />
        </div>
      )}
      <ResearchMarkers levels={levels} players={players} />
    </div>
  );
}

function Token({ src, place, title }: { src: string; place: TokenPlace; title: string }) {
  return (
    <div className="absolute" style={placeStyle(place, place.w)} title={title}>
      {/* Token images are small; plain img avoids one optimizer request per piece. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="w-full h-auto drop-shadow" draggable={false} />
    </div>
  );
}

// One player's board: buildings still in supply (and gaiaformers, when the
// research levels are known) on their slots.
export function RaceBoard({ player, structures, gaiaLevel }: { player: TimelinePlayer; structures: StructureMap; gaiaLevel?: number }) {
  const image = RACE_BOARD_IMAGES[player.raceName];
  const tokens = boardTokens(boardSupply(structures, player.playerId), player.raceName);
  const gaiaformers = gaiaLevel != null ? boardGaiaformers(structures, player.playerId, gaiaLevel) : 0;
  return (
    <figure className="space-y-1">
      <figcaption className="text-xs text-slate-300">
        <span className="font-semibold text-slate-100">{player.playerName}</span> · {player.raceName}
      </figcaption>
      <div className={`relative w-full ${RACE_BOARD_ASPECT} rounded overflow-hidden bg-slate-800`}>
        {image && <Image src={`/race_board/${image}`} alt={`${player.raceName} board`} fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />}
        {tokens.map((t) => (
          <Token key={t.key} src={playerTokenSrc(player.raceId, t.kind)} place={t.place} title={t.kind} />
        ))}
        {GAIAFORMER_SLOTS.slice(0, gaiaformers).map((place, i) => (
          <Token key={`gf-${i}`} src={playerTokenSrc(player.raceId, 'Gaiaformer')} place={place} title="Gaiaformer" />
        ))}
      </div>
    </figure>
  );
}

export function RaceBoards({ players, structures, levels, className = '' }: { players: TimelinePlayer[]; structures: StructureMap; levels?: ResearchLevels | null; className?: string }) {
  return (
    <div className={`grid gap-3 sm:grid-cols-2 ${className}`}>
      {players.map((p) => (
        <RaceBoard key={p.playerId} player={p} structures={structures} gaiaLevel={levels?.[p.playerId]?.[3]} />
      ))}
    </div>
  );
}
