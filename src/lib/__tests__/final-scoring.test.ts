import { describe, it, expect } from 'vitest';
import { finalScoringValue, planetCounts, type MapState } from '@/lib/final-scoring';
import { FinalScoringType } from '@/lib/gaia-constants';

const A = 1;
const B = 2;
const piece = (buildingId: number, playerId = A, fed = false) => ({ buildingId, playerId, fed });

// A row of hexes along q: A's federation (mine, satellite, trading station),
// a mine next to it (joined, but not flagged), and a lone PI far away.
const map: MapState = {
  planets: { '0,0': 1, '2,0': 8, '3,0': 11, '9,0': 2, '0,5': 8 },
  structures: {
    '0,0': [piece(4, A, true)],
    '1,0': [piece(1, A, true), piece(3, B)],
    '2,0': [piece(5, A, true)],
    '3,0': [piece(4, A)],
    '9,0': [piece(9, A)],
    '0,5': [piece(7, A), piece(4, B)],
  },
  sectors: { '0,0': 1, '1,0': 214, '2,0': 2, '3,0': 212, '9,0': 212, '0,5': 3 }, // A's satellite alone on deep space tile 214
};
const value = (id: number, p = A) => finalScoringValue(id, map, p);

describe('planetCounts', () => {
  it('counts built planets by type, not satellites', () => {
    expect(planetCounts(map, A)).toEqual({ 1: 1, 8: 2, 11: 1, 2: 1 });
    expect(planetCounts(map, B)).toEqual({ 8: 1 });
  });
});

describe('Lantids', () => {
  // B is Lantids: its mine shares A's Academy planet.
  const withLantids = { ...map, lantids: B };
  it('doesn\'t own planets shared with another player', () => {
    expect(planetCounts(withLantids, B)).toEqual({});
    expect(finalScoringValue(FinalScoringType.GAIA_PLANETS, withLantids, B)).toBe(0);
    expect(finalScoringValue(FinalScoringType.PLANET_TYPES, withLantids, B)).toBe(0);
    expect(finalScoringValue(FinalScoringType.GAIA_PLANETS, withLantids, A)).toBe(2);
  });

  it('still counts the shared mine as a structure', () => {
    expect(finalScoringValue(FinalScoringType.STRUCTURES, withLantids, B)).toBe(1);
  });
});

describe('artifacts', () => {
  // A holds the asteroid mine and protoplanet mine artifacts.
  const withArtifacts = { ...map, artifacts: { [A]: [1, 2, 6] } };
  const v = (id: number) => finalScoringValue(id, withArtifacts, A);
  it('count as a mine on their planet type', () => {
    expect(v(FinalScoringType.STRUCTURES)).toBe(7);
    expect(v(FinalScoringType.ASTEROIDS)).toBe(2);
    expect(v(FinalScoringType.PLANET_TYPES)).toBe(5); // asteroids already counted, protoplanet new
    expect(planetCounts(withArtifacts, A)).toEqual({ 1: 1, 8: 2, 11: 2, 2: 1, 12: 1 });
  });

  it('don\'t count for anything on the map', () => {
    expect(v(FinalScoringType.SECTORS)).toBe(3);
    expect(v(FinalScoringType.DEEP_SPACE_SECTORS)).toBe(1);
  });
});

describe('finalScoringValue', () => {
  it('counts federated buildings, including ones joined next to a federation', () => {
    expect(value(FinalScoringType.STRUCTURES_IN_FEDERATIONS)).toBe(3);
  });

  it('counts structures, planet types, Gaia planets and asteroids', () => {
    expect(value(FinalScoringType.STRUCTURES)).toBe(5);
    expect(value(FinalScoringType.PLANET_TYPES)).toBe(4);
    expect(value(FinalScoringType.GAIA_PLANETS)).toBe(2);
    expect(value(FinalScoringType.ASTEROIDS)).toBe(1);
  });

  it('counts satellites and Ivits space stations', () => {
    expect(value(FinalScoringType.SATELLITES)).toBe(1);
    expect(value(FinalScoringType.SATELLITES, B)).toBe(1);
  });

  it('counts 19-hex sectors and deep space tiles with buildings separately', () => {
    expect(value(FinalScoringType.SECTORS)).toBe(3);
    expect(value(FinalScoringType.DEEP_SPACE_SECTORS)).toBe(1);
    expect(finalScoringValue(FinalScoringType.SECTORS, { ...map, sectors: undefined }, A)).toBeNull();
  });

  it('measures PI to academy distance, 0 until both are built', () => {
    expect(value(FinalScoringType.PI_ACADEMY_DISTANCE)).toBe(hexDist('9,0', '0,5'));
    expect(value(FinalScoringType.PI_ACADEMY_DISTANCE, B)).toBe(0);
  });
});

function hexDist(a: string, b: string) {
  const [q1, r1] = a.split(',').map(Number);
  const [q2, r2] = b.split(',').map(Number);
  return (Math.abs(q1 - q2) + Math.abs(r1 - r2) + Math.abs(q1 + r1 - q2 - r2)) / 2;
}
