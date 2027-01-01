import { describe, expect, it } from 'vitest';
import { DEFAULT_ROI, detectFillLine } from './fillDetect';

function makeSyntheticGlass(
  width: number,
  height: number,
  fillYNorm: number,
  aboveLum: number,
  belowLum: number,
): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  const fillY = Math.round(fillYNorm * height);
  for (let y = 0; y < height; y++) {
    const val = y >= fillY ? belowLum : aboveLum;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  return { width, height, data, colorSpace: 'srgb' } as ImageData;
}

describe('detectFillLine', () => {
  it('finds a clear horizontal fill line in a synthetic image', () => {
    const img = makeSyntheticGlass(120, 160, 0.5, 220, 60);
    const res = detectFillLine(img, DEFAULT_ROI);
    expect(res.confident).toBe(true);
    expect(res.lineY).toBeCloseTo(0.5, 1);
    expect(res.heightFraction).toBeCloseTo(0.5, 1);
  });

  it('marks uniform noisy/empty image as uncertain', () => {
    const img = makeSyntheticGlass(120, 160, 0.5, 120, 120);
    const res = detectFillLine(img, DEFAULT_ROI);
    expect(res.confident).toBe(false);
  });
});
