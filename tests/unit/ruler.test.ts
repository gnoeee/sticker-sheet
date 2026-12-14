import { describe, expect, it } from 'vitest';
import { rulerLabel, rulerSteps } from '../../src/lib/ruler';

describe('ruler ticks', () => {
  it('numbers every 10–20 mm at normal zoom levels', () => {
    // A4 fitted on a laptop screen is roughly 2.7 px per mm.
    expect(rulerSteps(2.7)).toEqual({ label: 20, minor: 2 });
    expect(rulerSteps(6)).toEqual({ label: 10, minor: 1 });
  });
  it('labels more often when zoomed in, less often when zoomed out', () => {
    expect(rulerSteps(60).label).toBe(1);
    expect(rulerSteps(0.3).label).toBe(200);
    expect(rulerSteps(0.01).label).toBe(1000);
  });
  it('keeps labels and small ticks far enough apart to read', () => {
    for (const px of [0.05, 0.4, 1, 2.7, 8, 25, 100]) {
      const s = rulerSteps(px);
      if (s.label < 1000) expect(s.label * px).toBeGreaterThanOrEqual(50);
      if (s.minor !== s.label) expect(s.minor * px).toBeGreaterThanOrEqual(5);
    }
  });
  it('uses short numbers', () => {
    expect(rulerLabel(120)).toBe('120');
    expect(rulerLabel(0.5)).toBe('0.5');
    expect(rulerLabel(-0.0001)).toBe('0');
  });
});
