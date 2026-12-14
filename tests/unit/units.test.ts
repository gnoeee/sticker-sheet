import { describe, expect, it } from 'vitest';
import { PAGE_SIZES, effectiveDpi, fromMm, mmToPt, parseCustomSize, ptToMm, svgLengthToMm, toMm } from '../../src/lib/units';
import { pageDims } from '../../src/state/docReducer';

describe('unit conversion', () => {
  it('converts mm to PDF points', () => {
    expect(mmToPt(25.4)).toBeCloseTo(72, 10);
    expect(mmToPt(210)).toBeCloseTo(595.2756, 3);
    expect(mmToPt(297)).toBeCloseTo(841.8898, 3);
    expect(ptToMm(mmToPt(50))).toBeCloseTo(50, 10);
  });
  it('converts between mm, cm and inches', () => {
    expect(toMm(1, 'in')).toBe(25.4);
    expect(toMm(2.5, 'cm')).toBe(25);
    expect(fromMm(25.4, 'in')).toBe(1);
    expect(fromMm(toMm(8.5, 'in'), 'in')).toBeCloseTo(8.5, 10);
  });
  it('parses SVG lengths', () => {
    expect(svgLengthToMm('96')).toBeCloseTo(25.4);
    expect(svgLengthToMm('96px')).toBeCloseTo(25.4);
    expect(svgLengthToMm('72pt')).toBeCloseTo(25.4);
    expect(svgLengthToMm('3cm')).toBe(30);
    expect(svgLengthToMm('100%')).toBeNull();
  });
  it('computes effective DPI', () => {
    expect(effectiveDpi(600, 50.8)).toBeCloseTo(300);
  });
});

describe('page sizes', () => {
  it('has the required sizes with correct dimensions', () => {
    const byId = Object.fromEntries(PAGE_SIZES.map((p) => [p.id, p]));
    for (const id of ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'B4', 'B5', 'SRA3', 'Letter', 'Legal', 'Tabloid', '4x6', '5x7', '12x18', '13x19']) {
      expect(byId[id], id).toBeDefined();
    }
    expect([byId.A4.w, byId.A4.h]).toEqual([210, 297]);
    expect(byId.Tabloid.w).toBeCloseTo(279.4);
    expect(byId.Tabloid.h).toBeCloseTo(431.8);
    expect(byId.SRA3.w).toBe(320);
  });
  it('swaps width and height for landscape', () => {
    expect(pageDims({ sizeId: 'A4', baseW: 210, baseH: 297, orientation: 'landscape' })).toEqual({ w: 297, h: 210 });
    expect(pageDims({ sizeId: 'A4', baseW: 210, baseH: 297, orientation: 'portrait' })).toEqual({ w: 210, h: 297 });
  });
});

describe('custom size validation', () => {
  it('accepts valid values in each unit', () => {
    expect(parseCustomSize('100', '150', 'mm')).toEqual({ ok: true, w: 100, h: 150 });
    expect(parseCustomSize('10', '15', 'cm')).toEqual({ ok: true, w: 100, h: 150 });
    const r = parseCustomSize('8.5', '11', 'in');
    expect(r.ok && r.w).toBeCloseTo(215.9);
    expect(parseCustomSize('12,5', '20', 'cm')).toEqual({ ok: true, w: 125, h: 200 });
  });
  it('rejects bad input with a plain message', () => {
    expect(parseCustomSize('abc', '10', 'mm').ok).toBe(false);
    expect(parseCustomSize('-5', '10', 'mm').ok).toBe(false);
    expect(parseCustomSize('5', '100', 'mm')).toMatchObject({ ok: false, error: expect.stringContaining('at least') });
    expect(parseCustomSize('100', '99999', 'mm')).toMatchObject({ ok: false, error: expect.stringContaining('at most') });
  });
});
