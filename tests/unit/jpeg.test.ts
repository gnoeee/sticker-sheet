import { describe, expect, it } from 'vitest';
import { detectKind, jpegOrientation } from '../../src/lib/importers';

/** SOI + APP1 Exif segment with one orientation tag + start of scan. */
export function jpegWithOrientation(value: number, littleEndian = false): Uint8Array {
  const tiff = new Uint8Array(8 + 2 + 12 + 4);
  const dv = new DataView(tiff.buffer);
  tiff.set(littleEndian ? [0x49, 0x49] : [0x4d, 0x4d]);
  dv.setUint16(2, 42, littleEndian);
  dv.setUint32(4, 8, littleEndian);
  dv.setUint16(8, 1, littleEndian); // one entry
  dv.setUint16(10, 0x0112, littleEndian); // Orientation
  dv.setUint16(12, 3, littleEndian); // SHORT
  dv.setUint32(14, 1, littleEndian);
  dv.setUint16(18, value, littleEndian);
  const len = 2 + 6 + tiff.length;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff, 0xff, 0xda, 0, 2]);
}

describe('JPG files', () => {
  it('are recognised by their first bytes, whatever the file is called', () => {
    expect(detectKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]))).toBe('jpg');
  });
  it('read the "photo is sideways" tag in both byte orders', () => {
    expect(jpegOrientation(jpegWithOrientation(6))).toBe(6);
    expect(jpegOrientation(jpegWithOrientation(8, true))).toBe(8);
    expect(jpegOrientation(jpegWithOrientation(3))).toBe(3);
  });
  it('treat a missing, odd or cut-off tag as upright', () => {
    expect(jpegOrientation(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2]))).toBe(1);
    expect(jpegOrientation(jpegWithOrientation(42))).toBe(1);
    expect(jpegOrientation(jpegWithOrientation(6).subarray(0, 20))).toBe(1);
  });
});
