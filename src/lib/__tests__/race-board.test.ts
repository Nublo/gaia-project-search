import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import { RACE_NAMES } from '@/lib/gaia-constants';
import {
  RACE_BOARD_IMAGES,
  RACE_BOARD_SLOTS,
  boardGaiaformers,
  boardSupply,
  boardTokens,
  raceBoardSlots,
  researchMarkerPlace,
  tokenSrc,
  type TokenKind,
} from '@/lib/race-board';
import type { StructureMap } from '@/lib/map-timeline';

const publicFile = (src: string) => path.join(process.cwd(), 'public', decodeURI(src));
const A = 1;
const B = 2;
const piece = (buildingId: number, playerId = A) => ({ buildingId, playerId, fed: false });

describe('images', () => {
  it('has a board image for every faction', () => {
    for (const name of Object.values(RACE_NAMES)) {
      expect(RACE_BOARD_IMAGES[name], name).toBeDefined();
      expect(existsSync(path.join(process.cwd(), 'public/race_board', RACE_BOARD_IMAGES[name])), name).toBe(true);
    }
  });

  it('has every token in every color', () => {
    const kinds: TokenKind[] = ['Mine', 'Trading Station', 'Lab', 'Academy', 'PI', 'Gaiaformer', 'Sat'];
    for (let row = 0; row < 9; row++) {
      for (const kind of kinds) expect(existsSync(publicFile(tokenSrc(row, kind))), tokenSrc(row, kind)).toBe(true);
    }
  });
});

describe('boardSupply / boardTokens', () => {
  const structures: StructureMap = {
    '0,0': [piece(4), piece(4, B)],
    '1,0': [piece(4)],
    '2,0': [piece(5)],
    '3,0': [piece(9)],
    '4,0': [piece(8)],
  };

  it('counts what is left of each building', () => {
    expect(boardSupply(structures, A)).toEqual({ 4: 6, 5: 3, 6: 3, 7: 1, 8: 0, 9: 0 });
    expect(boardSupply(structures, B)).toEqual({ 4: 7, 5: 4, 6: 3, 7: 1, 8: 1, 9: 1 });
  });

  it('empties each row from the left', () => {
    const tokens = boardTokens(boardSupply(structures, A));
    const mines = tokens.filter((t) => t.kind === 'Mine');
    expect(mines.map((t) => t.place)).toEqual(RACE_BOARD_SLOTS[4].slots.slice(2));
    expect(tokens.filter((t) => t.kind === 'PI')).toHaveLength(0);
    expect(tokens.filter((t) => t.kind === 'Academy')).toHaveLength(1);
  });

  it('never goes below zero', () => {
    const many: StructureMap = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`${i},1`, [piece(6)]]));
    expect(boardSupply(many, A)[6]).toBe(0);
  });

  it('uses the Bescods top row', () => {
    expect(raceBoardSlots('Bescods')[9].slots[0].x).toBeGreaterThan(raceBoardSlots('Bescods')[7].slots[0].x);
    expect(raceBoardSlots('Terrans')[9].slots[0].x).toBeLessThan(raceBoardSlots('Terrans')[7].slots[0].x);
  });
});

describe('boardGaiaformers', () => {
  it('unlocks at Gaia Forming 1, 3 and 4 and leaves the board while on the map', () => {
    expect([0, 1, 2, 3, 4, 5].map((l) => boardGaiaformers({}, A, l))).toEqual([0, 1, 1, 2, 3, 3]);
    expect(boardGaiaformers({ '0,0': [piece(2)], '1,0': [piece(2, B)] }, A, 3)).toBe(1);
    expect(boardGaiaformers({ '0,0': [piece(2)] }, A, 0)).toBe(0);
  });
});

describe('researchMarkerPlace', () => {
  it('stacks higher levels higher and keeps seats apart', () => {
    const ys = [0, 1, 2, 3, 4, 5].map((l) => researchMarkerPlace(0, l, 0).y);
    expect([...ys].sort((a, b) => b - a)).toEqual(ys);
    const seats = [0, 1, 2, 3].map((s) => JSON.stringify(researchMarkerPlace(2, 3, s)));
    expect(new Set(seats).size).toBe(4);
  });
});
