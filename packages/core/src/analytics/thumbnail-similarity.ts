import jpeg from 'jpeg-js';
import { safeFetchExternal, SsrfBlockedError } from '../security/ssrf.js';

export interface ThumbnailSampleVector {
  videoId: string;
  dhash: bigint;
  histogram: number[];
}

export interface ThumbnailSimilaritySummary {
  avgSimilarity: number | null;
  maxPairSimilarity: number | null;
  highSimilarityPairsCount: number;
  comparedCount: number;
  sampledCount: number;
  topSimilarPairs: Array<{
    videoAId: string;
    videoBId: string;
    similarity: number;
  }>;
}

export function computeDHashFromRgba(
  data: Uint8Array,
  width: number,
  height: number,
): bigint {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) {
    return 0n;
  }

  const cols = 9;
  const rows = 8;
  const grid = new Float64Array(cols * rows);

  for (let row = 0; row < rows; row += 1) {
    const srcY = Math.min(
      height - 1,
      Math.floor(((row + 0.5) / rows) * height),
    );
    for (let col = 0; col < cols; col += 1) {
      const srcX = Math.min(
        width - 1,
        Math.floor(((col + 0.5) / cols) * width),
      );
      const offset = (srcY * width + srcX) * 4;
      const r = data[offset] ?? 0;
      const g = data[offset + 1] ?? 0;
      const b = data[offset + 2] ?? 0;
      grid[row * cols + col] = 0.299 * r + 0.587 * g + 0.114 * b;
    }
  }

  let hash = 0n;
  let bit = 0;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const left = grid[row * cols + col] ?? 0;
      const right = grid[row * cols + col + 1] ?? 0;
      if (left > right) {
        hash |= 1n << BigInt(bit);
      }
      bit += 1;
    }
  }

  return hash;
}

export function computeColorHistogramFromRgba(
  data: Uint8Array,
  width: number,
  height: number,
): number[] {
  const binsPerChannel = 8;
  const hist = new Array<number>(binsPerChannel * 3).fill(0);
  const totalPixels = width * height;
  if (totalPixels <= 0 || data.length < totalPixels * 4) {
    return hist;
  }

  const step = Math.max(1, Math.floor(totalPixels / 4000));
  for (let p = 0; p < totalPixels; p += step) {
    const idx = p * 4;
    const r = data[idx] ?? 0;
    const g = data[idx + 1] ?? 0;
    const b = data[idx + 2] ?? 0;

    const rBin = Math.min(binsPerChannel - 1, r >> 5);
    const gBin = Math.min(binsPerChannel - 1, g >> 5);
    const bBin = Math.min(binsPerChannel - 1, b >> 5);

    hist[rBin] = (hist[rBin] ?? 0) + 1;
    hist[binsPerChannel + gBin] = (hist[binsPerChannel + gBin] ?? 0) + 1;
    hist[binsPerChannel * 2 + bBin] =
      (hist[binsPerChannel * 2 + bBin] ?? 0) + 1;
  }

  const norm = Math.sqrt(hist.reduce((sum, val) => sum + val * val, 0));
  if (norm === 0) return hist;
  return hist.map((val) => val / norm);
}

export function computeDHashSimilarity(a: bigint, b: bigint): number {
  let xor = a ^ b;
  let dist = 0;
  while (xor > 0n) {
    if ((xor & 1n) === 1n) dist += 1;
    xor >>= 1n;
  }
  return Math.max(0, Math.min(1, 1 - dist / 64));
}

export function computeCosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  for (let i = 0; i < len; i += 1) {
    dot += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return Math.max(0, Math.min(1, dot));
}

export function computeCombinedThumbnailSimilarity(
  a: ThumbnailSampleVector,
  b: ThumbnailSampleVector,
): number {
  const dhashSim = computeDHashSimilarity(a.dhash, b.dhash);
  const histSim = computeCosineSimilarity(a.histogram, b.histogram);
  return 0.72 * dhashSim + 0.28 * histSim;
}

export function computePairwiseThumbnailSimilarity(
  samples: ThumbnailSampleVector[],
): ThumbnailSimilaritySummary {
  if (samples.length < 2) {
    return {
      avgSimilarity: null,
      maxPairSimilarity: null,
      highSimilarityPairsCount: 0,
      comparedCount: 0,
      sampledCount: samples.length,
      topSimilarPairs: [],
    };
  }

  let sum = 0;
  let maxSim = 0;
  let highCount = 0;
  let comparedCount = 0;
  const round3 = (n: number) => Math.round(n * 1000) / 1000;
  const candidatePairs: Array<{
    videoAId: string;
    videoBId: string;
    similarity: number;
  }> = [];

  for (let i = 0; i < samples.length; i += 1) {
    for (let j = i + 1; j < samples.length; j += 1) {
      const sA = samples[i]!;
      const sB = samples[j]!;
      const combined = computeCombinedThumbnailSimilarity(sA, sB);

      sum += combined;
      if (combined > maxSim) maxSim = combined;
      if (combined >= 0.78) highCount += 1;
      if (combined >= 0.68) {
        candidatePairs.push({
          videoAId: sA.videoId,
          videoBId: sB.videoId,
          similarity: round3(combined),
        });
      }
      comparedCount += 1;
    }
  }

  const topSimilarPairs = candidatePairs
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, 5);

  return {
    avgSimilarity: comparedCount > 0 ? round3(sum / comparedCount) : null,
    maxPairSimilarity: comparedCount > 0 ? round3(maxSim) : null,
    highSimilarityPairsCount: highCount,
    comparedCount,
    sampledCount: samples.length,
    topSimilarPairs,
  };
}

export function decodeJpegBufferToVector(
  videoId: string,
  buf: Buffer,
): ThumbnailSampleVector | null {
  if (buf.byteLength < 500) return null;
  try {
    const decoded = jpeg.decode(buf, {
      useTArray: true,
      maxMemoryUsageInMB: 64,
    });
    if (!decoded || decoded.width <= 0 || decoded.height <= 0) return null;

    return {
      videoId,
      dhash: computeDHashFromRgba(decoded.data, decoded.width, decoded.height),
      histogram: computeColorHistogramFromRgba(
        decoded.data,
        decoded.width,
        decoded.height,
      ),
    };
  } catch {
    return null;
  }
}

export function decodeThumbnailBase64ToVector(
  videoId: string,
  base64OrDataUrl: string,
): ThumbnailSampleVector | null {
  const trimmed = base64OrDataUrl.trim();
  if (!trimmed) return null;
  const payload = trimmed.includes(',') ? trimmed.split(',').pop() || '' : trimmed;
  if (!payload) return null;
  try {
    return decodeJpegBufferToVector(videoId, Buffer.from(payload, 'base64'));
  } catch {
    return null;
  }
}

export async function fetchSingleThumbnailVector(
  videoId: string,
  thumbnailUrl: string,
): Promise<ThumbnailSampleVector | null> {
  const candidates = [thumbnailUrl].filter(Boolean);
  for (const url of candidates) {
    try {
      const { res, bodyBuffer } = await safeFetchExternal(url, {
        maxBytes: 5 * 1024 * 1024,
        timeoutMs: 4000,
      });
      if (!res.ok) continue;
      const vec = decodeJpegBufferToVector(videoId, bodyBuffer);
      if (vec) return vec;
    } catch (err) {
      if (err instanceof SsrfBlockedError) {
        throw err;
      }
      // Skip unreadable frame gracefully
    }
  }
  return null;
}

async function fetchAndDecodeThumbnail(
  videoId: string,
  fallbackUrl: string,
): Promise<ThumbnailSampleVector | null> {
  const candidates = [
    `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    fallbackUrl,
  ].filter(Boolean);

  for (const url of candidates) {
    try {
      const vec = await fetchSingleThumbnailVector(videoId, url);
      if (vec) return vec;
    } catch {
      // Skip blocked or unreadable frame during bulk channel sampling
    }
  }

  return null;
}

export async function fetchThumbnailSampleVectors(
  videos: Array<{ id: string; thumbnailUrl: string }>,
  maxSamples = 10,
): Promise<ThumbnailSampleVector[]> {
  const targets = videos.slice(0, maxSamples);
  if (targets.length === 0) return [];

  const samples: ThumbnailSampleVector[] = [];
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < targets.length) {
      const idx = cursor;
      cursor += 1;
      const item = targets[idx]!;
      const vec = await fetchAndDecodeThumbnail(item.id, item.thumbnailUrl);
      if (vec) samples.push(vec);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(4, targets.length) }, () => worker()),
  );

  return samples;
}

export function compareTargetThumbnailAgainstPool(
  target: ThumbnailSampleVector,
  pool: ThumbnailSampleVector[],
): {
  avgSimilarity: number | null;
  maxSimilarity: number | null;
  closestVideoId: string | null;
} {
  if (pool.length === 0) {
    return { avgSimilarity: null, maxSimilarity: null, closestVideoId: null };
  }

  let sum = 0;
  let maxSim = -1;
  let closestId: string | null = null;

  for (const candidate of pool) {
    const sim = computeCombinedThumbnailSimilarity(target, candidate);
    sum += sim;
    if (sim > maxSim) {
      maxSim = sim;
      closestId = candidate.videoId;
    }
  }

  const round3 = (n: number) => Math.round(n * 1000) / 1000;
  return {
    avgSimilarity: round3(sum / pool.length),
    maxSimilarity: maxSim >= 0 ? round3(maxSim) : null,
    closestVideoId: closestId,
  };
}

export async function analyzeThumbnailsVisualSimilarity(
  videos: Array<{ id: string; thumbnailUrl: string }>,
  maxSamples = 10,
): Promise<ThumbnailSimilaritySummary> {
  const samples = await fetchThumbnailSampleVectors(videos, maxSamples);
  return computePairwiseThumbnailSimilarity(samples);
}
