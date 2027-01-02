import jpeg from 'jpeg-js';
import { safeFetchExternal, SsrfBlockedError } from '../security/ssrf.js';

export interface RgbaTile {
  data: Uint8Array;
  width: number;
  height: number;
}

export interface ThumbnailContactSheet {
  base64: string;
  mimeType: 'image/jpeg';
  count: number;
  width: number;
  height: number;
}

/**
 * Pure RGBA composite contact-sheet builder (3x3 by default).
 * Uses simple center-cropped nearest sampling so it runs in pure JS with zero native binaries.
 */
export function composeRgbaThumbnailGrid(
  tiles: RgbaTile[],
  options: {
    cols?: number;
    tileWidth?: number;
    tileHeight?: number;
    gap?: number;
  } = {},
): { data: Uint8Array; width: number; height: number } {
  const cols = Math.max(1, options.cols ?? 3);
  const tileWidth = Math.max(16, options.tileWidth ?? 240);
  const tileHeight = Math.max(9, options.tileHeight ?? 135);
  const gap = Math.max(0, options.gap ?? 4);

  const count = tiles.length;
  const rows = Math.max(1, Math.ceil(count / cols));
  const width = cols * tileWidth + (cols + 1) * gap;
  const height = rows * tileHeight + (rows + 1) * gap;

  const out = new Uint8Array(width * height * 4);
  // Dark slate background (#111827) so borders visually separate adjacent thumbnails
  for (let i = 0; i < out.length; i += 4) {
    out[i] = 17;
    out[i + 1] = 24;
    out[i + 2] = 39;
    out[i + 3] = 255;
  }

  for (let tIdx = 0; tIdx < count; tIdx += 1) {
    const tile = tiles[tIdx]!;
    if (
      tile.width <= 0 ||
      tile.height <= 0 ||
      tile.data.length < tile.width * tile.height * 4
    ) {
      continue;
    }

    const col = tIdx % cols;
    const row = Math.floor(tIdx / cols);
    const destX0 = gap + col * (tileWidth + gap);
    const destY0 = gap + row * (tileHeight + gap);

    for (let y = 0; y < tileHeight; y += 1) {
      const srcY = Math.min(
        tile.height - 1,
        Math.floor(((y + 0.5) / tileHeight) * tile.height),
      );
      for (let x = 0; x < tileWidth; x += 1) {
        const srcX = Math.min(
          tile.width - 1,
          Math.floor(((x + 0.5) / tileWidth) * tile.width),
        );
        const srcIdx = (srcY * tile.width + srcX) * 4;
        const dstIdx = ((destY0 + y) * width + (destX0 + x)) * 4;
        out[dstIdx] = tile.data[srcIdx] ?? 0;
        out[dstIdx + 1] = tile.data[srcIdx + 1] ?? 0;
        out[dstIdx + 2] = tile.data[srcIdx + 2] ?? 0;
        out[dstIdx + 3] = 255;
      }
    }
  }

  return { data: out, width, height };
}

async function fetchDecodedTile(
  videoId: string,
  fallbackUrl: string,
): Promise<RgbaTile | null> {
  const candidates = [
    `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    fallbackUrl,
  ].filter(Boolean);

  for (const url of candidates) {
    try {
      const { res, bodyBuffer } = await safeFetchExternal(url, {
        maxBytes: 5 * 1024 * 1024,
        timeoutMs: 4000,
      });
      if (!res.ok || bodyBuffer.byteLength < 500) continue;
      const decoded = jpeg.decode(bodyBuffer, {
        useTArray: true,
        maxMemoryUsageInMB: 64,
      });
      if (decoded && decoded.width > 0 && decoded.height > 0) {
        return {
          data: decoded.data,
          width: decoded.width,
          height: decoded.height,
        };
      }
    } catch (err) {
      if (err instanceof SsrfBlockedError) {
        continue;
      }
    }
  }
  return null;
}

/**
 * Downloads up to 9 recent thumbnails and stitches them into a single JPEG contact sheet
 * for multimodal Vision LLM inspection during YPP policy audits.
 */
export async function buildThumbnailContactSheetBase64(
  videos: Array<{ id: string; thumbnailUrl: string }>,
  options: { maxThumbs?: number; cols?: number; quality?: number } = {},
): Promise<ThumbnailContactSheet | null> {
  const targets = videos.slice(0, Math.min(9, Math.max(2, options.maxThumbs ?? 9)));
  if (targets.length < 2) return null;

  const tiles: RgbaTile[] = [];
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < targets.length) {
      const idx = cursor;
      cursor += 1;
      const item = targets[idx]!;
      const tile = await fetchDecodedTile(item.id, item.thumbnailUrl);
      if (tile) tiles.push(tile);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(4, targets.length) }, () => worker()),
  );

  if (tiles.length < 2) return null;

  const composed = composeRgbaThumbnailGrid(tiles, {
    cols: options.cols ?? 3,
    tileWidth: 240,
    tileHeight: 135,
    gap: 4,
  });

  const encoded = jpeg.encode(
    {
      data: composed.data,
      width: composed.width,
      height: composed.height,
    },
    options.quality ?? 78,
  );

  return {
    base64: Buffer.from(encoded.data).toString('base64'),
    mimeType: 'image/jpeg',
    count: tiles.length,
    width: composed.width,
    height: composed.height,
  };
}
