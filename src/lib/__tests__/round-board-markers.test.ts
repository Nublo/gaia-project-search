import { describe, it, expect } from 'vitest';
import { counterSpot, trackSpot } from '@/lib/round-board-markers';

describe('trackSpot', () => {
  it('places values 0-10 on the track and wraps higher ones with a +10 label', () => {
    expect(trackSpot(0, 10, 0).plus).toBe(0);
    expect(trackSpot(0, 11, 0)).toEqual({ ...trackSpot(0, 1, 0), plus: 10 });
    expect(trackSpot(0, 20, 0)).toEqual({ ...trackSpot(0, 10, 0), plus: 10 });
    expect(trackSpot(0, 21, 0)).toEqual({ ...trackSpot(0, 1, 0), plus: 20 });
  });

  it('stacks seats down a cell, the lower track below the upper', () => {
    expect(trackSpot(0, 3, 1).y).toBeGreaterThan(trackSpot(0, 3, 0).y);
    expect(trackSpot(1, 3, 0).y).toBeGreaterThan(trackSpot(0, 3, 3).y);
  });
});

describe('counterSpot', () => {
  it('centres counters on the planet', () => {
    const spot = { x: 50, y: 50 };
    expect(counterSpot(spot, 0, 1)).toEqual(spot);
    const [a, b] = [counterSpot(spot, 0, 2, 4), counterSpot(spot, 1, 2, 4)];
    expect([a.x, b.x]).toEqual([48, 52]);
  });
});
