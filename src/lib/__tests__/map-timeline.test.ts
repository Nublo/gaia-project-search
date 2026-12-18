import { describe, it, expect } from 'vitest';
import { layoutHexKeys } from '@/lib/galaxy-map';
import { buildMapTimeline, claimedArtifacts, decodeMapTimeline, encodeMapTimeline, finishedRounds, mapFrames, researchFrames, stepLabels, takenAdvancedTechs, takenFederations, takenTechs, heldBoosters, tinkerTiles, usedActions, shipExplorers, structureName } from '@/lib/map-timeline';

// A BGA map snapshot over the base 2 player layout: every hex empty space
// except `planets`, with `buildings` on their hexes.
type Piece = { buildingId: number; playerId: number; isPartOfFed?: number };
function snapshot(planets: Record<string, number>, buildings: Record<string, Piece[]> = {}) {
  const map: Record<string, Record<string, { planetType: number; buildings: Piece[] }>> = {};
  for (const k of layoutHexKeys('base2')) {
    const [q, r] = k.split(',');
    (map[q] ??= {})[r] = { planetType: planets[k] ?? 0, buildings: buildings[k] ?? [] };
  }
  return map;
}

const A = 111;
const B = 222;
const planets = { '-7,2': 1, '-6,1': 2, '-5,0': 9 };
const mineA = { buildingId: 4, playerId: A };

const logs = [
  { data: [{ type: 'notifyPlaceStartingBldg', args: { q: -7, r: 2, playerId: A, buildingId: 4 } }] },
  { data: [{ type: 'notifyPlaceStartingBldg', args: { q: -6, r: 1, playerId: B, buildingId: 4 } }] },
  // An empty `map` is ignored.
  { data: [{ type: 'notifyUpdate', args: { map: [] } }] },
  {
    data: [
      {
        type: 'notifyBuild',
        args: {
          playerId: B,
          map: snapshot(planets, { '-7,2': [mineA], '-6,1': [{ buildingId: 4, playerId: B }], '-5,0': [{ buildingId: 2, playerId: B }] }),
        },
      },
    ],
  },
  { data: [{ type: 'notifyUpgrade', args: { q: -7, r: 2, playerId: A, buildingId: 5 } }] },
  { data: [{ type: 'notifyRoundEnd', args: {} }] },
  {
    data: [
      {
        type: 'notifyGaiaformed',
        args: {
          map: snapshot(
            { ...planets, '-5,0': 8 },
            { '-7,2': [{ buildingId: 5, playerId: A, isPartOfFed: 1 }], '-6,1': [{ buildingId: 4, playerId: B }] }
          ),
        },
      },
    ],
  },
];

describe('buildMapTimeline', () => {
  const timeline = buildMapTimeline(logs)!;

  it('finds the layout and starts from the empty board', () => {
    expect(timeline.layoutKey).toBe('base2');
    expect(timeline.planets).toEqual({ '-7,2': 1, '-6,1': 2, '-5,0': 9 });
  });

  it('makes one step per map change, with rounds and owners', () => {
    expect(timeline.steps.map((s) => [s.round, s.playerId])).toEqual([
      [0, A],
      [0, B],
      [1, B],
      [1, A],
      [2, null],
    ]);
    expect(timeline.steps[4].changes).toContainEqual({ hex: '-5,0', planet: 8, structures: [] });
  });

  it('labels steps from their changes', () => {
    expect(stepLabels(timeline)).toEqual(['Mine', 'Mine', 'Gaiaformer', 'Mine → Trading Station', 'Gaia planet formed']);
  });

  it('returns null without a map snapshot', () => {
    expect(buildMapTimeline([{ data: [{ type: 'notifyUpdate', args: { map: {} } }] }])).toBeNull();
  });
});

describe('encodeMapTimeline / decodeMapTimeline', () => {
  it('round-trips a timeline', () => {
    const timeline = buildMapTimeline(logs)!;
    const stored = encodeMapTimeline(timeline);
    expect(stored.p).toEqual([A, B]);
    expect(decodeMapTimeline(JSON.parse(JSON.stringify(stored)))).toEqual(timeline);
  });
});

describe('research', () => {
  const withResearch = [
    { data: [{ type: 'notifyChooseRace', args: { playerId: A, player: { research: [0, 0, 1, 0, 0, 0, 0] } } }] },
    { data: [{ type: 'notifyChooseRace', args: { playerId: B, player: { research: [0, 0, 0, 0, 0, 0, 0] } } }] },
    ...logs.slice(0, 2),
    { data: [{ type: 'notifyResearch', args: { playerId: A, whichResearch: 2 } }] },
    ...logs.slice(2),
    { data: [{ type: 'notifyResearch', args: { player_id: B, whichResearch: 6 } }] },
  ];
  const timeline = buildMapTimeline(withResearch)!;

  it('keeps starting levels and makes a step per advance', () => {
    expect(timeline.research).toEqual({ [A]: [0, 1, 0, 0, 0, 0], [B]: [0, 0, 0, 0, 0, 0] });
    expect(timeline.steps.filter((s) => s.research != null).map((s) => [s.round, s.playerId, s.research, s.changes])).toEqual([
      [1, A, 1, []],
      [2, B, 5, []],
    ]);
  });

  it('replays levels and labels the advances', () => {
    const frames = researchFrames(timeline)!;
    expect(frames).toHaveLength(timeline.steps.length + 1);
    expect(frames[0][A]).toEqual([0, 1, 0, 0, 0, 0]);
    expect(frames[3][A]).toEqual([0, 2, 0, 0, 0, 0]);
    expect(frames.at(-1)![B]).toEqual([0, 0, 0, 0, 0, 1]);
    expect(stepLabels(timeline)).toEqual(['Mine', 'Mine', 'Navigation 1 → 2', 'Gaiaformer', 'Mine → Trading Station', 'Gaia planet formed', 'Science 0 → 1']);
  });

  it('round-trips through the stored form', () => {
    const stored = encodeMapTimeline(timeline);
    expect(stored.r).toHaveLength(12);
    expect(decodeMapTimeline(JSON.parse(JSON.stringify(stored)))).toEqual(timeline);
  });

  it('has no research for a timeline stored before it was tracked', () => {
    const v1 = encodeMapTimeline(buildMapTimeline(logs)!);
    delete v1.r;
    const decoded = decodeMapTimeline(v1);
    expect(decoded.research).toBeUndefined();
    expect(researchFrames(decoded)).toBeNull();
  });
});

describe('finishedRounds', () => {
  const step = (round: number) => ({ round, playerId: A, changes: [] });
  const timeline = (rounds: number[]) => ({ layoutKey: 'base2' as const, planets: {}, steps: rounds.map(step) });

  it('counts the rounds before the next step', () => {
    const t = timeline([0, 0, 1, 1, 2, 3]);
    expect([0, 1, 2, 3, 4, 5].map((pos) => finishedRounds(t, pos))).toEqual([0, 0, 0, 0, 1, 2]);
  });

  it('finishes round 6 at the end of a complete game only', () => {
    expect(finishedRounds(timeline([0, 1, 6]), 3)).toBe(6);
    expect(finishedRounds(timeline([0, 1, 4]), 3)).toBe(3);
    expect(finishedRounds(timeline([]), 0)).toBe(0);
  });
});

describe('techs', () => {
  const withTechs = [
    ...logs.slice(0, 4),
    { data: [{ type: 'notifyGainTech', args: { playerId: A, techId: 3 } }] },
    { data: [{ type: 'notifyGainTech', args: { playerId: B, techId: 21, coverupTechId: 3 } }] },
    ...logs.slice(4),
  ];
  const timeline = buildMapTimeline(withTechs)!;

  it('makes a step per tech taken, labelled standard or advanced', () => {
    const techSteps = timeline.steps.filter((s) => s.tech != null);
    expect(techSteps.map((s) => [s.playerId, s.tech])).toEqual([[A, 3], [B, 21]]);
    const labels = stepLabels(timeline);
    const i = timeline.steps.findIndex((s) => s.tech === 21);
    expect(labels[i]).toMatch(/^Advanced tech/);
    expect(labels[i - 1]).toMatch(/^Standard tech/);
  });

  it('takes advanced techs off the board from their step on', () => {
    const i = timeline.steps.findIndex((s) => s.tech === 21);
    expect(takenAdvancedTechs(timeline, i).size).toBe(0);
    expect([...takenAdvancedTechs(timeline, i + 1)]).toEqual([21]);
  });

  it('round-trips through the stored form', () => {
    expect(decodeMapTimeline(encodeMapTimeline(timeline))).toEqual(timeline);
  });
});

describe('player tiles', () => {
  const ev = (type: string, args: Record<string, unknown>, log = '') => ({ data: [{ type, args, log }] });
  const timeline = buildMapTimeline([
    ev('notifyChooseRace', { playerId: B, raceId: 4, player: { research: [0, 0, 1, 0, 0, 0, 0] } }),
    ...logs.slice(0, 4),
    ev('notifyGainTech', { playerId: A, techId: 3, coverupTechId: 0 }),
    ev('notifyGainTech', { playerId: A, techId: 7, coverupTechId: 0 }),
    ev('notifyTakeFedToken', { playerId: A, fedTokenId: 4 }),
    ev('notifyGainTech', { playerId: A, techId: 21, coverupTechId: 3, fedTokenId: 4 }),
    ev('notifyGainResource', { playerId: A, gainStr: '[VP8][POWER2]' }, 'Federation token: ${player_name} gains ${gainStr}'),
    ev('notifyScore', { playerId: A, vp: 5 }),
    ev('notifyGeneric', { playerId: A }, '${player_name} gains the federation token from the research track'),
    ev('notifyUpgrade', { q: -6, r: 1, playerId: B, buildingId: 9 }),
    ev('notifyGainTech', { playerId: B, techId: 22, coverupTechId: 0 }),
    ev('notifyTakeFedToken', { playerId: A, fedTokenId: 4 }),
    ev('notifyResearch', { playerId: A, whichResearch: 1, fedTokenId: 3 }),
  ])!;
  const end = timeline.steps.length;

  it('puts an advanced tech on the standard tech it covers', () => {
    const i = timeline.steps.findIndex((s) => s.tech === 21);
    expect(takenTechs(timeline, i)).toEqual({ [A]: [{ tech: 3 }, { tech: 7 }] });
    expect(takenTechs(timeline, end)).toEqual({ [A]: [{ tech: 3, coveredBy: 21 }, { tech: 7 }], [B]: [{ tech: 22 }] });
  });

  it('collects formed, Terraforming and Gleens federation tokens', () => {
    const i = timeline.steps.findIndex((s) => s.tech === 21);
    expect(takenFederations(timeline, i)).toEqual({ [A]: [{ token: 4, flipped: false }] });
    expect(takenFederations(timeline, end)).toEqual({
      [A]: [{ token: 4, flipped: true }, { token: 3, flipped: true }, { token: 4, flipped: false }],
      [B]: [{ token: 7, flipped: false }],
    });
    expect(stepLabels(timeline)).toContain('Federation token: 7 VP + 2 Ore');
  });

  it('round-trips through the stored form', () => {
    expect(decodeMapTimeline(JSON.parse(JSON.stringify(encodeMapTimeline(timeline))))).toEqual(timeline);
  });
});

describe('boosters', () => {
  const ev = (type: string, args: Record<string, unknown>) => ({ data: [{ type, args }] });
  const timeline = buildMapTimeline([
    ...logs.slice(0, 2),
    ev('notifyChooseBoosterTile', { playerId: A, boosterId: 3 }),
    ev('notifyChooseBoosterTile', { playerId: B, boosterId: 5 }),
    ...logs.slice(2, 5),
    ev('notifyPass', { playerId: A, boosterId: 7 }),
    ev('notifyPass', { playerId: B, boosterId: 3 }),
    ...logs.slice(5),
    ev('notifyPass', { playerId: A, boosterId: 0 }),
  ])!;
  const at = (booster: number) => timeline.steps.findIndex((s) => s.booster === booster && s.round > 0) + 1;

  it('holds setup picks face up', () => {
    expect(timeline.steps.slice(0, 4).every((s) => s.round === 0)).toBe(true);
    expect(heldBoosters(timeline, 4)).toEqual({ [A]: { booster: 3, flipped: false }, [B]: { booster: 5, flipped: false } });
  });

  it('shows a booster taken on passing face down until the next round starts', () => {
    expect(heldBoosters(timeline, at(7))[A]).toEqual({ booster: 7, flipped: true });
    expect(heldBoosters(timeline, at(3))).toEqual({ [A]: { booster: 7, flipped: true }, [B]: { booster: 3, flipped: true } });
    // The next step is in round 2.
    expect(heldBoosters(timeline, at(3) + 1)[A]).toEqual({ booster: 7, flipped: false });
    expect(stepLabels(timeline)[at(7) - 1]).toMatch(/^Pass, takes booster: /);
  });

  it('holds none after passing in the last round, and round-trips', () => {
    expect(heldBoosters(timeline, timeline.steps.length)[A]).toBeUndefined();
    expect(decodeMapTimeline(JSON.parse(JSON.stringify(encodeMapTimeline(timeline))))).toEqual(timeline);
  });
});

describe('resources', () => {
  const ev = (type: string, args: Record<string, unknown>) => ({ data: [{ type, args }] });
  const snap = (score: number, gold: number) => ({ score, gold, ore: 4, knowledge: 3, qic: 1, power: [0, 2, 4, 0] });
  const timeline = buildMapTimeline([
    ev('notifyChooseRace', { playerId: A, player: snap(10, 15) }),
    ...logs.slice(0, 4),
    ev('notifyAction', { playerId: A, actionId: 3 }),
    ev('notifyUpdate', { playerId: A, player: snap(10, 22) }),
    ev('notifyChargePower', { playerId: A, power: [0, 1, 5, 0] }),
    ev('notifyPass', { playerId: A, vp: 3, boosterId: 0 }),
    ev('notifyScore', { playerId: A, vp: 18 }),
  ])!;

  it('keeps each player\'s resources after each step, adding VP that comes without a snapshot', () => {
    const frames = timeline.resources!;
    expect(frames).toHaveLength(timeline.steps.length + 1);
    expect(frames[0][A]).toEqual([10, 15, 4, 3, 1, 0, 2, 4, 0]);
    const action = timeline.steps.findIndex((st) => st.action === 3) + 1;
    expect(frames[action][A]).toEqual([10, 22, 4, 3, 1, 0, 1, 5, 0]);
    expect(frames[frames.length - 1][A]).toEqual([31, 22, 4, 3, 1, 0, 1, 5, 0]);
  });

  it('stores only the changes, and round-trips', () => {
    const stored = JSON.parse(JSON.stringify(encodeMapTimeline(timeline)));
    expect(stored.v.filter((f: unknown) => f !== 0).length).toBeLessThan(stored.v.length);
    expect(decodeMapTimeline(stored).resources).toEqual(timeline.resources);
  });
});

describe('explorations', () => {
  const ev = (type: string, args: Record<string, unknown>, log = '') => ({ data: [{ type, args, log }] });
  const explore = (player_name: string, shipType: number, payStr: string) =>
    ev('notifyGeneric', { player_name, shipType, payStr }, '${player_name} pays ${payStr} to explore [SHIP${shipType}]');
  const timeline = buildMapTimeline([
    ev('notifyChooseRace', { playerId: A, player_name: 'a', raceId: 5 }),
    ev('notifyChooseRace', { playerId: B, player_name: 'b', raceId: 17 }), // Moweyds
    ...logs.slice(0, 4),
    explore('a', 16, '[BS][VP5][QIC1]'),
    explore('b', 18, '[VP5]'),
    ev('notifyGeneric', { shipType: 15 }, 'Automa explores [SHIP${shipType}]'),
  ])!;

  it('labels each exploration with its cost, and the Moweyds start on T.F. Mars', () => {
    const labels = stepLabels(timeline).filter((_, i) => timeline.steps[i].explore != null);
    expect(labels).toEqual(['Starts with a shuttle on T.F. Mars', 'Explores T.F. Mars (brainstone + 5 VP + 1 QIC)', 'Explores Twilight (5 VP)']);
  });

  it('lists who explored each ship in order, and round-trips', () => {
    const end = timeline.steps.length;
    expect(shipExplorers(timeline, 0)).toEqual({});
    expect(shipExplorers(timeline, end - 1)).toEqual({ 16: [B, A] });
    expect(shipExplorers(timeline, end)).toEqual({ 16: [B, A], 18: [B] });
    expect(decodeMapTimeline(JSON.parse(JSON.stringify(encodeMapTimeline(timeline))))).toEqual(timeline);
  });
});

describe('structureName', () => {
  it("names Ivits' space station", () => {
    expect(structureName(3)).toBe('Space Station');
  });
});

describe('actions', () => {
  const ev = (type: string, args: Record<string, unknown>, log = '') => ({ data: [{ type, args, log }] });
  const timeline = buildMapTimeline([
    ev('notifyChooseRace', { playerId: B, player_name: 'b', raceId: 15 }),
    ...logs.slice(0, 4),
    ev('notifyAction', { playerId: A, actionId: 5 }),
    ev('notifyAction', { playerId: 1337, actionId: 2 }), // Automa
    ev('notifyRace6Swap', { playerId: B }),
    ev('notifyGeneric', { player_name: 'b' }, '${player_name} selects a Tinkeroid tile'),
    ev('notifyUpdate', { playerId: B, player: { activeTinkerTokenId: 3 } }),
    ...logs.slice(4, 6),
    ev('notifyAction', { playerId: A, actionId: 8 }),
    ...logs.slice(6),
  ])!;
  const at = (action: number) => timeline.steps.findIndex((s) => s.action === action) + 1;

  it('makes a step per action, with faction actions of our own', () => {
    expect(timeline.steps.filter((s) => s.action != null).map((s) => [s.playerId, s.action])).toEqual([[A, 5], [B, 103], [A, 8]]);
    expect(stepLabels(timeline)[at(5) - 1]).toBe('Action: 7 power: 3 knowledge');
  });

  it('covers actions until the round is over', () => {
    expect(usedActions(timeline, at(103))).toEqual({ [A]: new Set([5]), [B]: new Set([103]) });
    // Round 2: round 1's actions are back.
    expect(usedActions(timeline, at(8))).toEqual({ [A]: new Set([8]) });
  });

  it('reads the Tinkeroid tile from the next snapshot, and round-trips', () => {
    expect(tinkerTiles(timeline, timeline.steps.length)).toEqual({ [B]: 3 });
    expect(decodeMapTimeline(JSON.parse(JSON.stringify(encodeMapTimeline(timeline))))).toEqual(timeline);
  });
});

describe('federations', () => {
  it('adds the satellites and flags the buildings of a federation formed without a map snapshot', () => {
    const timeline = buildMapTimeline([
      ...logs.slice(0, 4),
      { data: [{ type: 'notifyFormFederation', args: { playerId: B, buildings: [{ q: -6, r: 1 }], satellites: [{ q: -6, r: 2 }] } }] },
    ])!;
    const last = mapFrames(timeline).at(-1)!;
    expect(last.structures['-6,1']).toEqual([{ buildingId: 4, playerId: B, fed: true }]);
    expect(last.structures['-6,2']).toEqual([{ buildingId: 1, playerId: B, fed: true }]);
    expect(stepLabels(timeline).at(-1)).toMatch(/^Federation/);
  });
});

describe('sectors', () => {
  it('has none when the log\'s map has no tile numbers', () => {
    expect(buildMapTimeline(logs)!.sectors).toBeUndefined();
  });
});

describe('artifacts', () => {
  const timeline = buildMapTimeline([
    ...logs.slice(0, 4),
    { data: [{ type: 'notifyDiscard', args: { playerId: A, artifactTokenId: 1 } }] },
    // A plain power discard isn't an artifact.
    { data: [{ type: 'notifyDiscard', args: { playerId: B } }] },
  ])!;

  it('makes a step per artifact claimed', () => {
    expect(timeline.steps.at(-1)).toMatchObject({ playerId: A, artifact: 1, changes: [] });
    expect(stepLabels(timeline).at(-1)).toMatch(/^Artifact: .*Asteroid mine/);
    expect(claimedArtifacts(timeline, timeline.steps.length - 1)).toEqual({});
    expect(claimedArtifacts(timeline, timeline.steps.length)).toEqual({ [A]: [1] });
  });

  it('round-trips through the stored form', () => {
    expect(decodeMapTimeline(encodeMapTimeline(timeline))).toEqual(timeline);
  });
});
