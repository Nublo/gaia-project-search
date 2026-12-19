'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { TechBoardSurface } from '@/components/TechBoard';
import { RoundBoardSurface } from '@/components/RoundScoringBoard';
import { ShipBoards } from '@/components/LostFleetShips';
import { BoosterSlots } from '@/components/BoosterRow';
import { MapCanvas } from '@/components/GalaxyMap';
import { BgaLink, TimelineMap, openingPos, type TimelinePlayer } from '@/components/GameMapTimeline';
import { PlayerPanels } from '@/components/PlayerPanels';
import { ReplayLog } from '@/components/ReplayLog';
import { FinalScoringMarkers, PlanetCounters, RaceBoards, ResearchMarkers, playerTiles } from '@/components/ReplayBoards';
import { COUNTER_GAP, COUNTER_W, EXT_PLANET_SPOTS, PLANET_SPOTS } from '@/lib/round-board-markers';
import { RACE_IMAGE_FILES } from '@/components/SearchCriteriaSummary';
import { TilePlacementProvider, useTilePlacement } from '@/components/tile-placement';
import { BUILDER_GROUPS, ROUND_LAYOUT, type SlotRows } from '@/lib/builder-groups';
import { mapLayoutKey, type BuildingMap, type PlanetMap } from '@/lib/galaxy-map';
import { RaceId, getRaceName } from '@/lib/gaia-constants';
import { shuttlesPerPlayer } from '@/lib/actions';
import { claimedArtifacts, finishedRounds, heldBoosters, mapFrames, shipExplorers, tinkerTiles, usedActions, researchFrames, takenAdvancedTechs, takenFederations, type MapTimeline } from '@/lib/map-timeline';

interface Props {
  players: number;
  lostFleet: boolean;
  slots: SlotRows;
  planets: PlanetMap;
  buildings: BuildingMap;
  largeMap: boolean;
  vpRequirement: boolean;
  races: number[];
  query: string; // the same setup as a /builder or /game-setup query string
  // A stored game: its map timeline replaces the static map, and its players
  // are named under their factions.
  timeline?: MapTimeline;
  timelinePlayers?: TimelinePlayer[];
  tableId?: number;
  shareable?: boolean; // false for a replay that exists only in this browser tab: its link shows nothing to others
}

// A replay drops panel titles and padding, to leave the boards as much room as possible.
function Panel({ title, bare = false, className = '', children }: { title: string; bare?: boolean; className?: string; children: ReactNode }) {
  if (bare) {
    return (
      <section aria-label={title} className={`bg-slate-900 flex flex-col ${className}`}>
        {children}
      </section>
    );
  }
  return (
    <section className={`rounded-lg bg-slate-900 p-3 flex flex-col ${className}`}>
      <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">{title}</h2>
      {children}
    </section>
  );
}

// Read-only /game-setup view, laid out like a BGA table: factions in seat order
// in the title row, tech board beside the map, then Lost Fleet ships, and the
// round board beside the boosters.
export default function GameSetupView({
  players,
  lostFleet,
  slots,
  planets,
  buildings,
  largeMap,
  vpRequirement,
  races,
  query,
  timeline,
  timelinePlayers = [],
  tableId,
  shareable = true,
}: Props) {
  const placement = useTilePlacement(BUILDER_GROUPS, slots, lostFleet, players);
  const [copied, setCopied] = useState(false);
  // One replay position for the map, research markers and player boards.
  const [pos, setPos] = useState(() => (timeline ? openingPos(timeline) : 0));
  const frames = useMemo(() => (timeline ? mapFrames(timeline) : null), [timeline]);
  const research = useMemo(() => (timeline ? researchFrames(timeline) : null), [timeline]);
  const levels = research?.[pos];
  // The map at this point, with sectors for the sector-based final scorings.
  const lantids = timelinePlayers.find((p) => p.raceId === RaceId.LANTIDS)?.playerId;
  const artifacts = useMemo(() => (timeline ? claimedArtifacts(timeline, pos) : {}), [timeline, pos]);
  const takenArtifacts = useMemo(() => new Set(Object.values(artifacts).flat()), [artifacts]);
  const takenFederationTokens = useMemo(() => new Set(timeline ? Object.values(takenFederations(timeline, pos)).flat().map((f) => f.token) : []), [timeline, pos]);
  // What each player has taken, for the area below their board.
  const tiles = useMemo(
    () => (timeline ? playerTiles(timeline, pos, timelinePlayers, lostFleet) : undefined),
    [timeline, pos, timelinePlayers, lostFleet]
  );
  const boosters = useMemo(() => (timeline ? heldBoosters(timeline, pos) : undefined), [timeline, pos]);
  const actions = useMemo(() => (timeline ? usedActions(timeline, pos) : undefined), [timeline, pos]);
  const allActions = useMemo(() => actions && new Set(Object.values(actions).flatMap((s) => [...s])), [actions]);
  const tinkers = useMemo(() => (timeline ? tinkerTiles(timeline, pos) : undefined), [timeline, pos]);
  // Lost Fleet: whose shuttles are on each ship, and how many each player has left.
  const explorers = useMemo(
    () =>
      timeline &&
      Object.fromEntries(
        Object.entries(shipExplorers(timeline, pos)).map(([ship, ids]) => [ship, ids.flatMap((id) => timelinePlayers.find((p) => p.playerId === id) ?? [])])
      ),
    [timeline, pos, timelinePlayers]
  );
  const shuttles = useMemo(
    () =>
      explorers &&
      Object.fromEntries(
        timelinePlayers.map((p) => [p.playerId, shuttlesPerPlayer(players) - Object.values(explorers).flat().filter((e) => e.playerId === p.playerId).length])
      ),
    [explorers, timelinePlayers, players]
  );
  const resources = timeline?.resources?.[pos];
  const activePlayer = timeline && pos > 0 ? timeline.steps[pos - 1].playerId : null;
  const heldBoosterIds = useMemo(() => boosters && new Set(Object.values(boosters).map((b) => b.booster)), [boosters]);
  const replayMap = frames && timeline ? { ...frames[pos], sectors: timeline.sectors, lantids, artifacts } : null;
  const takenTechs = useMemo(() => (timeline ? takenAdvancedTechs(timeline, pos) : undefined), [timeline, pos]);
  // A replay is laid out edge to edge, with a column on the right for its players and log.
  const bare = timeline != null;
  // Lost Fleet's extension is drawn at 57.02% of the board's width.
  const extScale = 100 / ROUND_LAYOUT.lostFleetExtension.width;

  function copyLink() {
    navigator.clipboard?.writeText(window.location.href).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => {}
    );
  }

  return (
    <TilePlacementProvider placement={placement} readOnly>
      <div className={bare ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_13rem]' : ''}>
        <div className={bare ? 'space-y-0.5' : 'mx-auto max-w-[1600px] space-y-3'}>
          <header className={`flex flex-wrap items-center justify-between gap-3 ${bare ? 'px-2 py-2' : ''}`}>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-white mr-2">Game setup</h1>
              <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-200">{players} players</span>
              {lostFleet && (
                <span className="rounded-full bg-purple-900/70 px-3 py-1 text-xs font-semibold text-purple-100">Lost Fleet</span>
              )}
              {races.length > 0 && (
                // Factions in seat order, compact enough to share the title row.
                <ol className="flex flex-wrap items-center gap-2 sm:ml-2" aria-label="Factions in seat order">
                  {races.map((id, seat) => {
                    const name = getRaceName(id);
                    const playerName = timelinePlayers[seat]?.playerName;
                    return (
                      <li key={id} className="flex items-center gap-2 rounded-lg bg-slate-800 py-1 pl-1.5 pr-3" title={`Plays ${seat + 1}.`}>
                        <span className="shrink-0 w-5 h-5 rounded-full bg-blue-600 text-[11px] font-bold text-white flex items-center justify-center">
                          {seat + 1}
                        </span>
                        <div className="relative w-10 shrink-0 aspect-[752/632]">
                          <Image src={`/races/${RACE_IMAGE_FILES[name]}`} alt="" fill sizes="40px" className="object-contain" />
                        </div>
                        <span className="text-xs leading-tight">
                          <span className="block font-semibold text-slate-100">{name}</span>
                          {playerName && <span className="block text-slate-400">{playerName}</span>}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
            <div className="flex items-center gap-2">
              {shareable && (
                <button
                  type="button"
                  onClick={copyLink}
                  className="text-sm font-semibold px-4 py-2 rounded border border-slate-600 text-slate-200 hover:bg-slate-800 transition-colors"
                >
                  {copied ? 'Link copied!' : 'Copy link'}
                </button>
              )}
              {tableId != null && <BgaLink tableId={tableId} />}
              <Link
                href={`/builder?${query}`}
                className="text-sm font-semibold px-4 py-2 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors"
              >
                Edit in builder
              </Link>
            </div>
          </header>

          {/* Both boards are close to square, so equal columns give equal heights.
              A replay keeps the research board at 70% of that, and its height is
              the row's: the map and slider fit into it. */}
          <div className={`grid ${bare ? 'gap-0.5 lg:grid-cols-[7fr_10fr]' : 'gap-3 lg:grid-cols-2'}`}>
            {bare && (
              // Narrow screens have no column on the right: the players go on top, without the log.
              <PlayerPanels
                players={timelinePlayers}
                resources={resources}
                activePlayer={activePlayer}
                className="grid grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] gap-1 bg-slate-900 lg:hidden"
              />
            )}
            <Panel title="Technologies" bare={bare}>
              <TechBoardSurface
                lostFleet={lostFleet}
                className="w-full"
                markers={levels && <ResearchMarkers levels={levels} players={timelinePlayers} />}
                takenTechs={takenTechs}
                // Whoever tops Terraforming takes the token there.
                federationTaken={timelinePlayers.some((p) => levels?.[p.playerId]?.[0] === 5)}
                usedActions={allActions}
              />
            </Panel>
            <Panel title="Galaxy map" bare={bare} className={bare ? 'relative' : ''}>
              {timeline ? (
                <div className="lg:absolute lg:inset-0">
                  <TimelineMap timeline={timeline} players={timelinePlayers} pos={pos} onPosChange={setPos} className="w-full" fit />
                </div>
              ) : (
                <div className="flex-1 flex items-center">
                  <MapCanvas layoutKey={mapLayoutKey(players, lostFleet, largeMap)} planets={planets} buildings={buildings} className="w-full" />
                </div>
              )}
            </Panel>
          </div>

          {lostFleet && (
            <Panel title="Lost Fleet ships" bare={bare}>
              <ShipBoards players={players} className={bare ? '!gap-0.5' : '!gap-3'} takenArtifacts={takenArtifacts} takenFederations={takenFederationTokens} usedActions={allActions} explorers={explorers} />
            </Panel>
          )}

          {frames && timelinePlayers.length > 0 && (
            <Panel title="Player boards" bare={bare}>
              <RaceBoards
                players={timelinePlayers}
                structures={frames[pos].structures}
                levels={levels}
                tiles={tiles}
                boosters={boosters}
                actions={actions}
                tinkers={tinkers}
                shuttles={shuttles}
                lostFleet={lostFleet}
                // Players and factions are named in the title row.
                captions={!bare}
                className={bare ? '!gap-0.5' : ''}
              />
            </Panel>
          )}

          <div className={`grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] ${bare ? 'gap-0.5' : 'gap-3'}`}>
            <Panel title="Round & final scoring" bare={bare}>
              <RoundBoardSurface
                lostFleet={lostFleet}
                vpRequirement={vpRequirement}
                finishedRounds={timeline ? finishedRounds(timeline, pos) : 0}
                takenTechs={takenTechs}
                markers={
                  replayMap && (
                    <>
                      <PlanetCounters map={replayMap} players={timelinePlayers} spots={PLANET_SPOTS} w={COUNTER_W} gap={COUNTER_GAP} />
                      <FinalScoringMarkers map={replayMap} players={timelinePlayers} finals={slots.final ?? []} />
                    </>
                  )
                }
                extMarkers={
                  replayMap && (
                    <PlanetCounters
                      map={replayMap}
                      players={timelinePlayers}
                      spots={EXT_PLANET_SPOTS}
                      w={COUNTER_W * extScale}
                      gap={COUNTER_GAP * extScale}
                      textClass="text-[4.2cqw] pt-[1cqw]"
                    />
                  )
                }
                className="w-full"
              />
            </Panel>
            <Panel title="Boosters" bare={bare}>
              <div className="flex-1 flex items-center">
                <BoosterSlots players={players} fill held={heldBoosterIds} />
              </div>
            </Panel>
          </div>
        </div>
        {bare && (
          // Players and, below them, the game log. Absolute, so the log scrolls
          // within the height of the sections beside it instead of stretching them.
          <aside aria-label="Players and game log" className="hidden lg:block relative border-l-2 border-slate-950 bg-slate-900">
            <div className="absolute inset-0 flex flex-col overflow-y-auto">
              <PlayerPanels players={timelinePlayers} resources={resources} activePlayer={activePlayer} />
              <ReplayLog timeline={timeline} players={timelinePlayers} pos={pos} onPosChange={setPos} className="flex-1 min-h-40" />
            </div>
          </aside>
        )}
      </div>
    </TilePlacementProvider>
  );
}
