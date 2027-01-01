export interface RoiBox {
  /** Normalized [0..1] y coordinate of the glass rim (top). */
  topY: number;
  /** Normalized [0..1] y coordinate of the glass inner bottom. */
  bottomY: number;
  /** Normalized [0..1] half-width at rim. */
  topHalfW: number;
  /** Normalized [0..1] half-width at bottom. */
  bottomHalfW: number;
}

export interface FillDetectionResult {
  /** Normalized [0..1] y coordinate in the image (top=0, bottom=1). */
  lineY: number;
  /** Relative fill height u ∈ [0, 1] inside the glass (0=bottom, 1=rim). */
  heightFraction: number;
  /** Whether the peak stands out clearly enough above noise. */
  confident: boolean;
  /** Peak-to-average ratio for transparency/debugging. */
  scoreRatio: number;
}

export const DEFAULT_ROI: RoiBox = {
  topY: 0.14,
  bottomY: 0.86,
  topHalfW: 0.28,
  bottomHalfW: 0.22,
};

function lum(data: Uint8ClampedArray, idx: number): number {
  return 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
}

function smooth(arr: number[], radius = 2): number[] {
  const out = new Array<number>(arr.length).fill(0);
  for (let i = 0; i < arr.length; i++) {
    let sum = 0;
    let count = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = i + k;
      if (j >= 0 && j < arr.length) {
        sum += arr[j];
        count++;
      }
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

/**
 * Detect horizontal liquid meniscus inside the ROI box.
 * If `compareData` (Foto 1) is provided, combines vertical luminance edge energy
 * with frame-to-frame difference to highlight the newly added liquid surface.
 */
export function detectFillLine(
  img: ImageData,
  roi: RoiBox = DEFAULT_ROI,
  compareImg?: ImageData | null,
  minHeightFraction = 0.03,
  maxHeightFraction = 0.97,
): FillDetectionResult {
  const { width, height, data } = img;
  const cmpData =
    compareImg && compareImg.width === width && compareImg.height === height
      ? compareImg.data
      : null;

  const yStart = Math.max(2, Math.floor(height * roi.topY));
  const yEnd = Math.min(height - 3, Math.floor(height * roi.bottomY));
  const span = Math.max(10, yEnd - yStart);

  const rowScores = new Array<number>(span).fill(0);
  const cx = width / 2;

  for (let i = 0; i < span; i++) {
    const y = yStart + i;
    const u = 1 - i / span; // 1 at top rim, 0 at bottom
    const halfW = width * (roi.bottomHalfW + (roi.topHalfW - roi.bottomHalfW) * u) * 0.72;
    const x0 = Math.max(1, Math.floor(cx - halfW));
    const x1 = Math.min(width - 2, Math.ceil(cx + halfW));
    const count = Math.max(1, x1 - x0);

    let gradSum = 0;
    let diffJumpSum = 0;

    for (let x = x0; x < x1; x++) {
      const idxAbove = ((y - 2) * width + x) * 4;
      const idxBelow = ((y + 2) * width + x) * 4;
      const idxMid = (y * width + x) * 4;
      const grad = Math.abs(lum(data, idxBelow) - lum(data, idxAbove));
      gradSum += grad;

      if (cmpData) {
        const dBelow =
          Math.abs(data[idxBelow] - cmpData[idxBelow]) +
          Math.abs(data[idxBelow + 1] - cmpData[idxBelow + 1]) +
          Math.abs(data[idxBelow + 2] - cmpData[idxBelow + 2]);
        const dAbove =
          Math.abs(data[idxAbove] - cmpData[idxAbove]) +
          Math.abs(data[idxAbove + 1] - cmpData[idxAbove + 1]) +
          Math.abs(data[idxAbove + 2] - cmpData[idxAbove + 2]);
        const dMid =
          Math.abs(data[idxMid] - cmpData[idxMid]) +
          Math.abs(data[idxMid + 1] - cmpData[idxMid + 1]) +
          Math.abs(data[idxMid + 2] - cmpData[idxMid + 2]);
        diffJumpSum += Math.max(0, (dBelow + dMid) * 0.5 - dAbove) / 3;
      }
    }

    const avgGrad = gradSum / count;
    const avgDiffJump = cmpData ? diffJumpSum / count : 0;
    rowScores[i] = cmpData ? avgGrad * 0.65 + avgDiffJump * 1.1 : avgGrad;
  }

  const smoothed = smooth(rowScores, 2);

  // Restrict search inside [minHeightFraction, maxHeightFraction]
  let bestIdx = Math.floor(span * 0.5);
  let bestVal = -1;
  let sumAll = 0;
  let countAll = 0;

  for (let i = 0; i < span; i++) {
    const u = 1 - i / span;
    if (u < minHeightFraction || u > maxHeightFraction) continue;
    const v = smoothed[i];
    sumAll += v;
    countAll++;
    if (v > bestVal) {
      bestVal = v;
      bestIdx = i;
    }
  }

  const mean = countAll > 0 ? sumAll / countAll : 1;
  const scoreRatio = mean > 0.001 ? bestVal / mean : 0;
  const lineY = (yStart + bestIdx) / height;
  const heightFraction = Math.min(1, Math.max(0, (roi.bottomY - lineY) / (roi.bottomY - roi.topY)));

  // Conservative threshold: better to warn and invite manual adjustment than guess silently
  const confident = bestVal > 6 && scoreRatio >= 2.0;

  return {
    lineY,
    heightFraction,
    confident,
    scoreRatio,
  };
}

/**
 * Draw an image file onto an offscreen canvas (normalized to 240x320 aspect-fit)
 * and return its ImageData + a data URL preview? We only keep a small canvas preview in memory.
 */
export async function loadImageToCanvasData(
  file: File,
  targetW = 240,
  targetH = 320,
): Promise<{ imageData: ImageData; dataUrl: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Bild konnte nicht geladen werden.'));
      el.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas nicht verfügbar.');

    ctx.fillStyle = '#121110';
    ctx.fillRect(0, 0, targetW, targetH);

    // Aspect-fit (contain)
    const scale = Math.min(targetW / img.naturalWidth, targetH / img.naturalHeight);
    const drawW = img.naturalWidth * scale;
    const drawH = img.naturalHeight * scale;
    const dx = (targetW - drawW) / 2;
    const dy = (targetH - drawH) / 2;
    ctx.drawImage(img, dx, dy, drawW, drawH);

    const imageData = ctx.getImageData(0, 0, targetW, targetH);

    // Larger preview strictly in memory for crisp manual dragging
    const prevCanvas = document.createElement('canvas');
    const prevScale = Math.min(720 / img.naturalWidth, 960 / img.naturalHeight, 1);
    prevCanvas.width = Math.max(1, Math.round(img.naturalWidth * prevScale));
    prevCanvas.height = Math.max(1, Math.round(img.naturalHeight * prevScale));
    const pCtx = prevCanvas.getContext('2d');
    if (pCtx) {
      pCtx.drawImage(img, 0, 0, prevCanvas.width, prevCanvas.height);
    }
    const dataUrl = prevCanvas.toDataURL('image/jpeg', 0.8);

    return { imageData, dataUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}
