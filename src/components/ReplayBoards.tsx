'use client';

import Image from 'next/image';
import type { TimelinePlayer } from '@/components/GameMapTimeline';
import { TECH_LAYOUT } from '@/lib/builder-groups';
import {
  ACADEMY_SPOT,
  BESCODS_ACADEMY_SPOT,
  BESCODS_ACTION_SPOT,
  BESCODS_RESEARCH,
  BOOSTER_ACTIONS,
  BOOSTER_ACTION_SPOT,
  EXPLORATION_ACTION_SPOTS,
  PI_SPOT,
  TINKEROID_TILE_SPOT,
  TINKEROID_TILE_COVER_SPOT,
  TECH_ACTIONS,
  TECH_ACTION_SPOTS,
  TINKEROID_ACTION,
  TINKEROID_TILE_NAMES,
  waitingShuttleSpots,
  actionLabel,
  type ActionSpot,
} from '@/lib/actions';
import {
  ARTIFACT_IMAGES,
  ARTIFACT_NAMES,
  BOOSTER_IMAGES,
  BOOSTER_NAMES,
  ADVANCED_TECH_LABELS,
  FEDERATION_TOKEN_IMAGES,
  FEDERATION_TOKEN_NAMES,
  FINAL_SCORING_NAMES,
  PLANET_NAMES,
  RESEARCH_TRACK_SHORT_NAMES,
  STANDARD_TECH_LABELS,
  boosterFlippedImage,
  federationTokenFlippedImage,
  getAdvancedTechImage,
  getStandardTechImage,
  type ArtifactType,
  type FinalScoringType,
} from '@/lib/gaia-constants';
import { finalScoringValue, planetCounts, type MapState } from '@/lib/final-scoring';
import { TRACK_MARKER_W, counterSpot, trackSpot, type Spot } from '@/lib/round-board-markers';
import {
  claimedArtifacts,
  isAdvancedTech,
  takenFederations,
  takenTechs,
  usedActions,
  type HeldBooster,
  type MapTimeline,
  type ResearchLevels,
  type StructureMap,
} from '@/lib/map-timeline';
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

export function Token({ src, place, title }: { src: string; place: TokenPlace; title: string }) {
  return (
    <div className="absolute" style={placeStyle(place, place.w)} title={title}>
      {/* Token images are small; plain img avoids one optimizer request per piece. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="w-full h-auto drop-shadow" draggable={false} />
    </div>
  );
}

/** A tile a player has taken, shown in the area below their board. */
export interface PlayerTile {
  key: string;
  src: string;
  title: string;
  w: number; // % of the area's width
  cover?: { src: string; title: string }; // the advanced tech on top of a standard one
  used?: { spot: ActionSpot; title: string }; // its action, taken this round
}

/** The action_complete cover over a used action, at a spot in % of its surface. */
export function ActionCover({ spot, title }: { spot: ActionSpot; title: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/icons/action_complete.png"
      alt={title}
      title={`Used this round: ${title}`}
      className="absolute pointer-events-auto drop-shadow"
      style={placeStyle(spot, spot.w)}
      draggable={false}
    />
  );
}

// The tile's action, when it has one and the player took it this round.
function techActionUsed(tech: number, used: Set<number> | undefined) {
  const action = Object.entries(TECH_ACTIONS).find(([, t]) => t === tech)?.[0];
  return action != null && used?.has(Number(action)) ? { spot: TECH_ACTION_SPOTS[tech], title: actionLabel(Number(action)) } : undefined;
}

const TECH_W = 11;
const FEDERATION_W = 6.8; // as tall as a tech tile

const techImage = (id: number, lostFleet: boolean) =>
  isAdvancedTech(id)
    ? { src: `/advanced-techs/${getAdvancedTechImage(id, lostFleet)}`, title: `Advanced tech: ${ADVANCED_TECH_LABELS[id]}` }
    : { src: `/standart-techs/${getStandardTechImage(id, lostFleet)}`, title: `Standard tech: ${STANDARD_TECH_LABELS[id] ?? id}` };

/** What each player has taken in the first `pos` steps: techs, then federation tokens, then artifacts. */
export function playerTiles(timeline: MapTimeline, pos: number, players: TimelinePlayer[], lostFleet: boolean): Record<number, PlayerTile[]> {
  const techs = takenTechs(timeline, pos);
  const federations = takenFederations(timeline, pos);
  const artifacts = claimedArtifacts(timeline, pos);
  const used = usedActions(timeline, pos);
  return Object.fromEntries(
    players.map(({ playerId }) => [
      playerId,
      [
        ...(techs[playerId] ?? []).map(({ tech, coveredBy }) => ({
          key: `tech-${tech}`,
          ...techImage(tech, lostFleet),
          w: TECH_W,
          ...(coveredBy != null ? { cover: techImage(coveredBy, lostFleet) } : {}),
          // A covered tech's action is gone: only the tile on top can be used.
          used: techActionUsed(coveredBy ?? tech, used[playerId]),
        })),
        // A player can have several copies of a token.
        ...(federations[playerId] ?? []).map(({ token, flipped }, i) => ({
          key: `federation-${i}`,
          src: `/federationTokens/${flipped ? federationTokenFlippedImage(token) : FEDERATION_TOKEN_IMAGES[token]}`,
          title: `Federation token: ${FEDERATION_TOKEN_NAMES[token] ?? token}${flipped ? ' (used)' : ''}`,
          w: FEDERATION_W,
        })),
        ...(artifacts[playerId] ?? []).map((id) => ({
          key: `artifact-${id}`,
          src: `/artifacts/${ARTIFACT_IMAGES[id as ArtifactType]}`,
          title: `Artifact: ${ARTIFACT_NAMES[id as ArtifactType] ?? id}`,
          w: TECH_W,
        })),
      ],
    ])
  );
}

// The tiles a player has taken. An advanced tech fully covers its standard tech
// (named in its tooltip).
function PlayerArea({ tiles }: { tiles: PlayerTile[] }) {
  return (
    <div className="flex flex-wrap items-start gap-x-[1.2%] gap-y-1.5 min-h-[3.25rem] rounded border border-dashed border-slate-600 bg-slate-900/40 p-[1.5%]">
      {tiles.length === 0 && <span className="text-xs text-slate-500 px-1">No tiles taken yet</span>}
      {tiles.map((t) => (
        <div key={t.key} className="relative" style={{ width: `${t.w}%` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={t.src} alt={t.title} title={t.title} className="w-full h-auto drop-shadow" draggable={false} />
          {t.cover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={t.cover.src}
              alt={t.cover.title}
              title={`${t.cover.title} (covers ${t.title})`}
              className="absolute inset-0 w-full h-full"
              draggable={false}
            />
          )}
          {t.used && <ActionCover spot={t.used.spot} title={t.used.title} />}
        </div>
      ))}
    </div>
  );
}

// Where a player's booster lies on their board: over the power conversions
// panel (x 1422-1630, y 325-914 of the 1638x934 art), as tall as it.
const BOOSTER_PLACE = { x: (1526 / 1638) * 100, y: (619.5 / 934) * 100 };
const BOOSTER_W = ((589 * 116) / 353 / 1638) * 100; // booster art is 116x353

// A player's booster, on their board: face down from passing until the next
// round starts; its action covered once taken this round.
function Booster({ held, usedAction }: { held: HeldBooster; usedAction?: number }) {
  const name = BOOSTER_NAMES[held.booster] ?? `Booster ${held.booster}`;
  const title = held.flipped ? `Booster for next round: ${name}` : `Booster: ${name}`;
  return (
    <div className="absolute" style={placeStyle(BOOSTER_PLACE, BOOSTER_W)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/boosters/${held.flipped ? boosterFlippedImage(held.booster) : BOOSTER_IMAGES[held.booster]}`}
        alt={title}
        title={title}
        className="w-full h-auto drop-shadow-lg"
        draggable={false}
      />
      {usedAction != null && !held.flipped && <ActionCover spot={BOOSTER_ACTION_SPOT} title={actionLabel(usedAction)} />}
    </div>
  );
}

// Lost Fleet exploration board (beside the player board, as tall as it): its
// faction action covered once taken this round.
const EXPLORATION_PER_BOARD = (934 / 1638) / (424 / 146); // width ratio for equal heights
const WITH_EXPLORATION = { board: 99.4 / (1 + EXPLORATION_PER_BOARD), exploration: (99.4 * EXPLORATION_PER_BOARD) / (1 + EXPLORATION_PER_BOARD) };
const explorationImage = (raceName: string) => `/exploration-boards/${raceName.replace(/[^A-Za-z]/g, '')}.webp`;

function ExplorationBoard({ player, used, shuttles = 0 }: { player: TimelinePlayer; used?: Set<number>; shuttles?: number }) {
  const { raceName, raceId } = player;
  return (
    <div className="relative aspect-[146/424] rounded overflow-hidden" style={{ width: `${WITH_EXPLORATION.exploration}%` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={explorationImage(raceName)} alt={`${raceName} exploration board`} className="h-full w-full" draggable={false} />
      {Object.entries(EXPLORATION_ACTION_SPOTS).map(([id, spot]) =>
        used?.has(Number(id)) ? <ActionCover key={id} spot={spot} title={actionLabel(Number(id))} /> : null
      )}
      {waitingShuttleSpots(raceName).slice(0, shuttles).map((spot, i) => (
        <Token key={`shuttle-${i}`} src={playerTokenSrc(raceId, 'Shuttle')} place={spot} title="Shuttle" />
      ))}
    </div>
  );
}

// Player board actions: the Planetary Institute's (Ivits, Firacs, Ambas), the
// right Academy's, and the Bescods' own.
const BOARD_ACTIONS: { ids: number[]; spot: (raceName: string) => ActionSpot }[] = [
  { ids: [101, 102, 103], spot: () => PI_SPOT },
  { ids: [8, 9], spot: (raceName) => (raceName === 'Bescods' ? BESCODS_ACADEMY_SPOT : ACADEMY_SPOT) },
  { ids: [BESCODS_RESEARCH], spot: () => BESCODS_ACTION_SPOT },
];

// The Tinkeroids' tile for the round, on their Planetary Institute's action space.
function TinkeroidTile({ tile, used }: { tile: number; used: boolean }) {
  const title = `Tinkeroid tile: ${TINKEROID_TILE_NAMES[tile] ?? tile}`;
  return (
    <div className="absolute" style={placeStyle(TINKEROID_TILE_SPOT, TINKEROID_TILE_SPOT.w)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/tinkerTiles/${tile}.webp`} alt={title} title={title} className="w-full h-auto drop-shadow" draggable={false} />
      {used && <ActionCover spot={TINKEROID_TILE_COVER_SPOT} title={title} />}
    </div>
  );
}

// One player's board: buildings still in supply (and gaiaformers, when the
// research levels are known) on their slots, their booster over its power
// conversions and the
// tiles they've taken below it, when given.
export function RaceBoard({
  player,
  structures,
  gaiaLevel,
  tiles,
  booster,
  actions,
  tinker,
  shuttles,
  lostFleet = false,
  caption = true,
}: {
  player: TimelinePlayer;
  structures: StructureMap;
  gaiaLevel?: number;
  tiles?: PlayerTile[];
  booster?: HeldBooster;
  actions?: Set<number>; // actions taken this round
  tinker?: number; // Tinkeroids: the round's tile
  shuttles?: number; // Lost Fleet: shuttles still on the exploration board
  lostFleet?: boolean; // shows the exploration board
  caption?: boolean; // the player and faction above the board
}) {
  const image = RACE_BOARD_IMAGES[player.raceName];
  const tokens = boardTokens(boardSupply(structures, player.playerId), player.raceName);
  const gaiaformers = gaiaLevel != null ? boardGaiaformers(structures, player.playerId, gaiaLevel) : 0;
  return (
    <figure className="space-y-1" aria-label={caption ? undefined : `${player.playerName} · ${player.raceName}`}>
      {caption && (
        <figcaption className="text-xs text-slate-300">
          <span className="font-semibold text-slate-100">{player.playerName}</span> · {player.raceName}
        </figcaption>
      )}
      <div className="flex items-start justify-between">
        <div className={`relative ${lostFleet ? '' : 'w-full'} ${RACE_BOARD_ASPECT} rounded overflow-hidden bg-slate-800`} style={lostFleet ? { width: `${WITH_EXPLORATION.board}%` } : undefined}>
          {image && <Image src={`/race_board/${image}`} alt={`${player.raceName} board`} fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />}
          {tokens.map((t) => (
            <Token key={t.key} src={playerTokenSrc(player.raceId, t.kind)} place={t.place} title={t.kind} />
          ))}
          {GAIAFORMER_SLOTS.slice(0, gaiaformers).map((place, i) => (
            <Token key={`gf-${i}`} src={playerTokenSrc(player.raceId, 'Gaiaformer')} place={place} title="Gaiaformer" />
          ))}
          {tinker != null && <TinkeroidTile tile={tinker} used={!!actions?.has(TINKEROID_ACTION)} />}
          {BOARD_ACTIONS.flatMap(({ ids, spot }) =>
            ids.filter((id) => actions?.has(id)).map((id) => <ActionCover key={id} spot={spot(player.raceName)} title={actionLabel(id)} />)
          )}
          {booster && <Booster held={booster} usedAction={[...BOOSTER_ACTIONS].find((id) => actions?.has(id))} />}
        </div>
        {lostFleet && <ExplorationBoard player={player} used={actions} shuttles={shuttles} />}
      </div>
      {tiles && <PlayerArea tiles={tiles} />}
    </figure>
  );
}

export function RaceBoards({
  players,
  structures,
  levels,
  tiles,
  boosters,
  actions,
  tinkers,
  shuttles,
  lostFleet = false,
  captions = true,
  className = '',
}: {
  players: TimelinePlayer[];
  structures: StructureMap;
  levels?: ResearchLevels | null;
  tiles?: Record<number, PlayerTile[]>; // by player; omit for no tile areas
  boosters?: Record<number, HeldBooster>; // by player
  actions?: Record<number, Set<number>>; // by player: actions taken this round
  tinkers?: Record<number, number>; // by player: Tinkeroid tile
  shuttles?: Record<number, number>; // by player: shuttles that haven't explored a ship
  lostFleet?: boolean;
  captions?: boolean;
  className?: string;
}) {
  return (
    <div className={`grid gap-3 sm:grid-cols-2 ${className}`}>
      {players.map((p) => (
        <RaceBoard
          key={p.playerId}
          player={p}
          structures={structures}
          gaiaLevel={levels?.[p.playerId]?.[3]}
          tiles={tiles && (tiles[p.playerId] ?? [])}
          booster={boosters?.[p.playerId]}
          actions={actions?.[p.playerId]}
          tinker={tinkers?.[p.playerId]}
          shuttles={shuttles?.[p.playerId]}
          lostFleet={lostFleet}
          caption={captions}
        />
      ))}
    </div>
  );
}

// ---- Round & final scoring board ----

function NumberedToken({ src, spot, w, label, title, textClass }: { src: string; spot: Spot; w: number; label: string; title: string; textClass: string }) {
  return (
    <div className="absolute pointer-events-auto" style={placeStyle(spot, w)} title={title}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="w-full h-auto drop-shadow" draggable={false} />
      <span
        className={`absolute inset-0 flex items-center justify-center font-black text-white leading-none [text-shadow:0_0_2px_#000,0_0_2px_#000,0_0_3px_#000] ${textClass}`}
      >
        {label}
      </span>
    </div>
  );
}

/**
 * How many planets of each type each player has built on, as numbered mine
 * tokens on the planets' artwork (players side by side, only those with any).
 * `spots` and sizes are in % of the surface they're laid over.
 */
export function PlanetCounters({
  map,
  players,
  spots,
  w,
  gap,
  textClass = 'text-[2.4cqw] pt-[0.6cqw]',
}: {
  map: MapState;
  players: TimelinePlayer[];
  spots: Record<number, Spot>;
  w: number;
  gap: number;
  textClass?: string; // number size, in cqw of the surface's container
}) {
  const counts = players.map((p) => ({ p, counts: planetCounts(map, p.playerId) }));
  return (
    <>
      {Object.entries(spots).flatMap(([type, spot]) => {
        const here = counts.filter(({ counts: c }) => c[Number(type)]);
        return here.map(({ p, counts: c }, i) => (
          <NumberedToken
            key={`${type}-${p.playerId}`}
            src={playerTokenSrc(p.raceId, 'Mine')}
            spot={counterSpot(spot, i, here.length, gap)}
            w={w}
            label={String(c[Number(type)])}
            title={`${p.playerName}: ${c[Number(type)]} × ${PLANET_NAMES[Number(type)] ?? type}`}
            textClass={textClass}
          />
        ));
      })}
    </>
  );
}

/** Each player's progress on the two final scorings, as markers on the 0-10 tracks (+10 above ten). */
export function FinalScoringMarkers({ map, players, finals }: { map: MapState; players: TimelinePlayer[]; finals: (number | null)[] }) {
  return (
    <>
      {finals.flatMap((id, track) =>
        id == null
          ? []
          : players.flatMap((p, seat) => {
              const value = finalScoringValue(id, map, p.playerId);
              if (value == null) return [];
              const spot = trackSpot(track, value, seat);
              return [
                <NumberedToken
                  key={`${track}-${p.playerId}`}
                  src={playerTokenSrc(p.raceId, 'Sat')}
                  spot={spot}
                  w={TRACK_MARKER_W}
                  label={spot.plus ? `+${spot.plus}` : ''}
                  title={`${p.playerName}: ${value} (${FINAL_SCORING_NAMES[id as FinalScoringType] ?? 'final scoring'})`}
                  textClass="text-[1.1cqw]"
                />,
              ];
            })
      )}
    </>
  );
}
