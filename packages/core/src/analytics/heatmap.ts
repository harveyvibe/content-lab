import { formatTimestampMs } from '../format.js';
import type {
  HeatmapMarkerPoint,
  HeatmapPeakInsight,
  TranscriptSegment,
  VideoHeatmapResult,
} from '../types.js';

interface RawHeatMarker {
  time_range_start_millis?: unknown;
  marker_duration_millis?: unknown;
  heat_marker_intensity_score_normalized?: unknown;
}

function normalizeMarkers(rawList: unknown): HeatmapMarkerPoint[] {
  if (!Array.isArray(rawList)) return [];
  const points: HeatmapMarkerPoint[] = [];
  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as RawHeatMarker;
    const startMs = Number(item.time_range_start_millis);
    const durationMs = Number(item.marker_duration_millis);
    const intensity = Number(item.heat_marker_intensity_score_normalized);
    if (
      !Number.isFinite(startMs) ||
      !Number.isFinite(durationMs) ||
      !Number.isFinite(intensity)
    ) {
      continue;
    }
    points.push({
      startMs: Math.max(0, Math.round(startMs)),
      durationMs: Math.max(100, Math.round(durationMs)),
      intensity: Math.max(0, Math.min(1, Math.round(intensity * 1000) / 1000)),
    });
  }
  return points.sort((a, b) => a.startMs - b.startMs);
}

export function extractHeatmapMarkersFromVideoInfo(
  info: unknown,
): HeatmapMarkerPoint[] {
  if (!info || typeof info !== 'object') return [];
  const root = info as Record<string, unknown>;

  const direct = root.heat_map as { heat_markers?: unknown } | undefined;
  const directMarkers = normalizeMarkers(direct?.heat_markers);
  if (directMarkers.length > 0) return directMarkers;

  const overlays = root.player_overlays as
    | {
        decorated_player_bar?: {
          player_bar?: {
            markers_map?: Array<{
              marker_key?: string;
              value?: { heatmap?: { heat_markers?: unknown } };
            }>;
          };
        };
      }
    | undefined;

  const markersMap = overlays?.decorated_player_bar?.player_bar?.markers_map;
  if (Array.isArray(markersMap)) {
    for (const marker of markersMap) {
      const candidate = normalizeMarkers(marker?.value?.heatmap?.heat_markers);
      if (candidate.length > 0) return candidate;
    }
  }

  return [];
}

function excerptForWindow(
  segments: TranscriptSegment[],
  windowStartMs: number,
  windowEndMs: number,
): string {
  if (segments.length === 0) return '';
  const hits = segments.filter(
    (s) => s.endMs >= windowStartMs && s.startMs <= windowEndMs,
  );
  if (hits.length === 0) return '';
  return hits
    .map((h) => h.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
}

export function analyzeHeatmapRetention(
  videoId: string,
  markers: HeatmapMarkerPoint[],
  transcriptSegments: TranscriptSegment[],
  durationSeconds?: number,
): VideoHeatmapResult {
  if (markers.length === 0) {
    return {
      videoId,
      available: false,
      markers: [],
      peaks: [],
      avgIntensity: 0,
      hookIntensity: null,
      reason:
        'YouTube Most Replayed heatmap is not available for this video yet (typically appears once sufficient watch history accumulates).',
    };
  }

  const avgIntensity =
    Math.round(
      (markers.reduce((sum, m) => sum + m.intensity, 0) / markers.length) *
        1000,
    ) / 1000;

  const hookMarkers = markers.filter((m) => m.startMs < 30_000);
  const hookIntensity =
    hookMarkers.length > 0
      ? Math.round(
          (hookMarkers.reduce((sum, m) => sum + m.intensity, 0) /
            hookMarkers.length) *
            1000,
        ) / 1000
      : null;

  const localPeaks: HeatmapMarkerPoint[] = [];
  for (let i = 0; i < markers.length; i += 1) {
    const curr = markers[i]!;
    const prev = i > 0 ? markers[i - 1]! : null;
    const next = i < markers.length - 1 ? markers[i + 1]! : null;

    const higherThanPrev = !prev || curr.intensity >= prev.intensity;
    const higherThanNext = !next || curr.intensity >= next.intensity;
    if (curr.intensity >= 0.6 && higherThanPrev && higherThanNext) {
      localPeaks.push(curr);
    }
  }

  // Fallback to highest markers if no plateau met >= 0.6
  const candidates =
    localPeaks.length > 0
      ? localPeaks
      : [...markers].sort((a, b) => b.intensity - a.intensity).slice(0, 5);

  const sortedByIntensity = [...candidates].sort(
    (a, b) => b.intensity - a.intensity,
  );
  const deduplicated: HeatmapMarkerPoint[] = [];
  for (const pt of sortedByIntensity) {
    const tooClose = deduplicated.some(
      (chosen) => Math.abs(chosen.startMs - pt.startMs) < 15_000,
    );
    if (!tooClose) {
      deduplicated.push(pt);
    }
    if (deduplicated.length >= 5) break;
  }

  const maxMs = durationSeconds ? durationSeconds * 1000 : undefined;
  const peaks: HeatmapPeakInsight[] = deduplicated.map((pt, idx) => {
    const endMs = Math.min(
      maxMs ?? Number.MAX_SAFE_INTEGER,
      pt.startMs + pt.durationMs,
    );
    return {
      rank: idx + 1,
      startMs: pt.startMs,
      endMs,
      timestampLabel: formatTimestampMs(pt.startMs),
      intensity: pt.intensity,
      transcriptExcerpt: excerptForWindow(
        transcriptSegments,
        Math.max(0, pt.startMs - 5000),
        endMs + 10_000,
      ),
    };
  });

  return {
    videoId,
    available: true,
    markers,
    peaks,
    avgIntensity,
    hookIntensity,
  };
}
