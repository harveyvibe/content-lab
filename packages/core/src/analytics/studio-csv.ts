import type { StudioCsvAnalysis, StudioCsvVideoRow } from '../types.js';
import { formatCompactNumber } from '../format.js';
import { computeMedian, roundTo } from './outlier.js';

/**
 * RFC-4180 compliant CSV parser supporting UTF-8 BOM, quoted fields,
 * embedded commas, escaped double quotes (""), and CRLF/LF newlines.
 */
function parseRfc4180Csv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (next === '\n') i += 1;
      row.push(field.trim());
      field = '';
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else if (ch === '\n') {
      row.push(field.trim());
      field = '';
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

function parseNumericCell(
  raw: string | undefined,
  preferCommaDecimal = false,
): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/[%\s\u00A0]/g, '');
  if (
    !cleaned ||
    cleaned === '-' ||
    cleaned === '—' ||
    cleaned.toLowerCase() === 'n/a'
  ) {
    return null;
  }
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  let normalized = cleaned;
  if (hasComma && hasDot) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      // European / localized format: "1.234,56"
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // English format: "1,234.56"
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commaCount = (cleaned.match(/,/g) ?? []).length;
    if (commaCount > 1) {
      // Multiple commas are thousands separators: "1,234,567"
      normalized = cleaned.replace(/,/g, '');
    } else {
      const [, frac = ''] = cleaned.split(',');
      if (frac.length === 1 || frac.length === 2) {
        // Decimal comma: "4,52" or "48,0"
        normalized = cleaned.replace(',', '.');
      } else if (frac.length === 3 && preferCommaDecimal) {
        normalized = cleaned.replace(',', '.');
      } else {
        normalized = cleaned.replace(/,/g, '');
      }
    }
  } else if (hasDot && preferCommaDecimal) {
    const dotCount = (cleaned.match(/\./g) ?? []).length;
    const [, frac = ''] = cleaned.split('.');
    if (dotCount > 1 || frac.length === 3) {
      // Localized thousands dot separator: "10.000" or "1.234.567"
      normalized = cleaned.replace(/\./g, '');
    }
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function parseDurationCellToSeconds(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned || cleaned === '-' || cleaned === '—') return null;

  if (/^\d+:\d{1,2}(?::\d{1,2})?$/.test(cleaned)) {
    const parts = cleaned.split(':').map((p) => Number(p));
    if (parts.some((p) => !Number.isFinite(p))) return null;
    if (parts.length === 3) {
      return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
    }
    if (parts.length === 2) {
      return parts[0]! * 60 + parts[1]!;
    }
  }

  const numeric = parseNumericCell(cleaned);
  return numeric !== null && numeric >= 0 ? Math.round(numeric) : null;
}

function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .replace(/\uFEFF/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function findColumnIndex(headers: string[], patterns: RegExp[]): number {
  for (const pattern of patterns) {
    const idx = headers.findIndex((h) => pattern.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

function isSummaryTotalRow(contentVal: string, titleVal: string): boolean {
  const c = contentVal.trim().toLowerCase();
  const t = titleVal.trim().toLowerCase();
  if (
    c === 'total' ||
    c === 'tổng' ||
    c === 'gesamt' ||
    c === 'totale' ||
    c === 'total général'
  ) {
    return true;
  }
  if (!c && (t === 'total' || t === 'tổng' || !t)) {
    return true;
  }
  return false;
}

export function analyzeYouTubeStudioCsv(csvText: string): StudioCsvAnalysis {
  const grid = parseRfc4180Csv(csvText);
  if (grid.length < 2) {
    return {
      rowCount: 0,
      medianCtrPct: null,
      medianAvpPct: null,
      medianViews: 0,
      totalImpressions: 0,
      totalWatchTimeHours: 0,
      packagingBottlenecks: [],
      retentionBottlenecks: [],
      breakoutWinners: [],
      rows: [],
      recommendations: [
        'Upload a YouTube Studio Advanced Mode "Table data.csv" export containing at least one video row.',
      ],
    };
  }

  const headers = grid[0]!.map(normalizeHeader);
  const hasLocalizedDecimalHeader = headers.some((h) =>
    /tỷ lệ|lượt xem|thời gian|porcentaje|vistas|taux|vues|klickrate|aufrufe/.test(
      h,
    ),
  );
  const hasCommaDecimalCell = grid
    .slice(1)
    .some((row) =>
      row.some((cell) => /^-?\d+(?:\.\d{3})*,\d{1,2}%?$/.test(cell.trim())),
    );
  const preferCommaDecimal = hasLocalizedDecimalHeader || hasCommaDecimalCell;

  const colContent = findColumnIndex(headers, [
    /^content$/,
    /^video$/,
    /^video id$/,
    /^nội dung$/,
    /^contenido$/,
    /^contenu$/,
    /^inhalt$/,
  ]);
  const colTitle = findColumnIndex(headers, [
    /^video title$/,
    /^title$/,
    /^tiêu đề video$/,
    /^tiêu đề$/,
    /^título del video$/,
    /^titre de la vidéo$/,
    /^videotitel$/,
  ]);
  const colPublished = findColumnIndex(headers, [
    /^video publish time$/,
    /^publish time$/,
    /^published/,
    /^thời gian xuất bản/,
    /^fecha de publicación/,
    /^date de publication/,
    /^veröffentlichungszeitpunkt/,
  ]);
  const colViews = findColumnIndex(headers, [
    /^views$/,
    /^lượt xem$/,
    /^vistas$/,
    /^vues$/,
    /^aufrufe$/,
  ]);
  const colWatchHours = findColumnIndex(headers, [
    /watch time.*hours/,
    /^watch time/,
    /thời gian xem/,
    /tiempo de reproducción/,
    /durée de visionnage/,
    /wiedergabezeit/,
  ]);
  const colSubs = findColumnIndex(headers, [
    /^subscribers/,
    /^người đăng ký/,
    /^suscriptores/,
    /^abonnés/,
    /^abonnenten/,
  ]);
  const colImpressions = findColumnIndex(headers, [
    /^impressions$/,
    /^số lượt hiển thị$/,
    /^impresiones$/,
    /^impressionen$/,
  ]);
  const colCtr = findColumnIndex(headers, [
    /click-through rate/,
    /\bctr\b/,
    /tỷ lệ nhấp/,
    /porcentaje de clics/,
    /taux de clics/,
    /klickrate/,
  ]);
  const colAvd = findColumnIndex(headers, [
    /average view duration/,
    /thời lượng xem trung bình/,
    /duración promedio/,
    /durée moyenne/,
    /durchschnittliche wiedergabedauer/,
  ]);
  const colAvp = findColumnIndex(headers, [
    /average percentage viewed/,
    /tỷ lệ phần trăm đã xem trung bình/,
    /porcentaje promedio.*visto/,
    /pourcentage moyen/,
    /durchschnittlicher prozentsatz/,
  ]);

  interface RawParsedRow {
    videoId: string | null;
    title: string;
    publishedAt: string | null;
    views: number;
    watchTimeHours: number;
    subscribersDelta: number;
    impressions: number;
    ctrPct: number | null;
    avgViewDurationSec: number | null;
    avgViewPct: number | null;
  }

  const parsedRows: RawParsedRow[] = [];

  for (let r = 1; r < grid.length; r += 1) {
    const cells = grid[r]!;
    const contentVal = colContent >= 0 ? (cells[colContent] ?? '') : '';
    const titleVal = colTitle >= 0 ? (cells[colTitle] ?? '') : '';

    if (isSummaryTotalRow(contentVal, titleVal)) {
      continue;
    }

    const title = titleVal.trim() || contentVal.trim();
    if (!title) continue;

    const videoId =
      contentVal.trim() && /^[a-zA-Z0-9_-]{8,15}$/.test(contentVal.trim())
        ? contentVal.trim()
        : null;

    const publishedRaw = colPublished >= 0 ? (cells[colPublished] ?? '').trim() : '';
    const views = Math.max(
      0,
      Math.round(
        parseNumericCell(
          colViews >= 0 ? cells[colViews] : undefined,
          preferCommaDecimal,
        ) ?? 0,
      ),
    );
    const watchTimeHours = roundTo(
      Math.max(
        0,
        parseNumericCell(
          colWatchHours >= 0 ? cells[colWatchHours] : undefined,
          preferCommaDecimal,
        ) ?? 0,
      ),
      2,
    );
    const subscribersDelta = Math.round(
      parseNumericCell(
        colSubs >= 0 ? cells[colSubs] : undefined,
        preferCommaDecimal,
      ) ?? 0,
    );
    const impressions = Math.max(
      0,
      Math.round(
        parseNumericCell(
          colImpressions >= 0 ? cells[colImpressions] : undefined,
          preferCommaDecimal,
        ) ?? 0,
      ),
    );
    const rawCtr =
      colCtr >= 0
        ? parseNumericCell(cells[colCtr], preferCommaDecimal)
        : null;
    const ctrPct =
      rawCtr !== null ? roundTo(Math.max(0, rawCtr), 2) : null;
    const avgViewDurationSec = parseDurationCellToSeconds(
      colAvd >= 0 ? cells[colAvd] : undefined,
    );
    const avgViewPctRaw = parseNumericCell(
      colAvp >= 0 ? cells[colAvp] : undefined,
      preferCommaDecimal,
    );
    const avgViewPct = avgViewPctRaw !== null ? roundTo(avgViewPctRaw, 1) : null;

    parsedRows.push({
      videoId,
      title,
      publishedAt: publishedRaw || null,
      views,
      watchTimeHours,
      subscribersDelta,
      impressions,
      ctrPct,
      avgViewDurationSec,
      avgViewPct,
    });
  }

  if (parsedRows.length === 0) {
    return {
      rowCount: 0,
      medianCtrPct: null,
      medianAvpPct: null,
      medianViews: 0,
      totalImpressions: 0,
      totalWatchTimeHours: 0,
      packagingBottlenecks: [],
      retentionBottlenecks: [],
      breakoutWinners: [],
      rows: [],
      recommendations: [
        'No individual video rows found after skipping summary rows. Export video-level rows from YouTube Studio Advanced Mode.',
      ],
    };
  }

  const ctrActiveSamples = parsedRows
    .filter((r) => r.ctrPct !== null && (r.impressions > 0 || r.ctrPct > 0))
    .map((r) => r.ctrPct as number);
  const allNonNullCtr = parsedRows
    .map((r) => r.ctrPct)
    .filter((v): v is number => v !== null);
  const ctrSamples =
    ctrActiveSamples.length > 0 ? ctrActiveSamples : allNonNullCtr;
  const medianCtrPct =
    ctrSamples.length > 0 ? roundTo(computeMedian(ctrSamples), 2) : null;

  const avpSamples = parsedRows
    .map((r) => r.avgViewPct)
    .filter((v): v is number => v !== null);
  const medianAvpPct =
    avpSamples.length > 0 ? roundTo(computeMedian(avpSamples), 1) : null;

  const avdSamples = parsedRows
    .map((r) => r.avgViewDurationSec)
    .filter((v): v is number => v !== null);
  const medianAvdSec =
    avdSamples.length > 0 ? Math.round(computeMedian(avdSamples)) : null;

  const medianViews = Math.round(
    computeMedian(parsedRows.map((r) => r.views)),
  );
  const totalImpressions = parsedRows.reduce((s, r) => s + r.impressions, 0);
  const totalWatchTimeHours = roundTo(
    parsedRows.reduce((s, r) => s + r.watchTimeHours, 0),
    1,
  );

  const rows: StudioCsvVideoRow[] = parsedRows.map((row) => {
    let strongRetention: boolean;
    let weakRetention: boolean;
    let retentionDesc: string;

    if (row.avgViewPct !== null && medianAvpPct !== null) {
      strongRetention = row.avgViewPct >= medianAvpPct;
      weakRetention = row.avgViewPct < medianAvpPct * 0.9;
      retentionDesc = `${row.avgViewPct}% AVP vs ${medianAvpPct}% median`;
    } else if (row.avgViewDurationSec !== null && medianAvdSec !== null) {
      strongRetention = row.avgViewDurationSec >= medianAvdSec;
      weakRetention = row.avgViewDurationSec < medianAvdSec * 0.9;
      retentionDesc = `${row.avgViewDurationSec}s AVD vs ${medianAvdSec}s median`;
    } else {
      strongRetention = row.views >= medianViews;
      weakRetention = row.views < medianViews * 0.9;
      retentionDesc = `${formatCompactNumber(row.views)} views vs ${formatCompactNumber(medianViews)} median`;
    }

    let quadrant: StudioCsvVideoRow['quadrant'];
    let diagnosis: string;

    if (row.ctrPct === null || medianCtrPct === null) {
      quadrant = 'ctr_unavailable';
      diagnosis = `CTR data missing — enable the "Impressions click-through rate (%)" column in YouTube Studio Advanced Mode and re-export to diagnose packaging vs retention (${retentionDesc}).`;
    } else if (row.ctrPct < medianCtrPct * 0.9 && strongRetention) {
      quadrant = 'packaging_bottleneck';
      diagnosis = `Strong retention (${retentionDesc}) but weak click packaging (${row.ctrPct}% CTR vs ${medianCtrPct}% median) — test a new title/thumbnail first!`;
    } else if (row.ctrPct >= medianCtrPct && weakRetention) {
      quadrant = 'retention_bottleneck';
      diagnosis = `Great click appeal (${row.ctrPct}% CTR vs ${medianCtrPct}% median) but viewers drop early (${retentionDesc}) — tighten first 30s hook & pacing!`;
    } else if (
      row.ctrPct >= medianCtrPct &&
      (strongRetention || row.views >= medianViews)
    ) {
      quadrant = 'breakout_winner';
      diagnosis = `Breakout winner: beats channel median CTR (${row.ctrPct}%) with strong viewer satisfaction (${retentionDesc}) — model future packaging and structure after this upload.`;
    } else {
      quadrant = 'needs_rethink';
      diagnosis = `Below channel medians on both packaging (${row.ctrPct}% CTR) and retention (${retentionDesc}) — rethink core topic demand before re-testing.`;
    }

    return {
      ...row,
      quadrant,
      diagnosis,
    };
  });

  const packagingBottlenecks = rows
    .filter((r) => r.quadrant === 'packaging_bottleneck')
    .sort(
      (a, b) =>
        (b.avgViewPct ?? b.avgViewDurationSec ?? b.views) -
          (a.avgViewPct ?? a.avgViewDurationSec ?? a.views) ||
        b.impressions - a.impressions,
    )
    .slice(0, 10);

  const retentionBottlenecks = rows
    .filter((r) => r.quadrant === 'retention_bottleneck')
    .sort(
      (a, b) =>
        (b.ctrPct ?? -1) - (a.ctrPct ?? -1) || b.impressions - a.impressions,
    )
    .slice(0, 10);

  const breakoutWinners = rows
    .filter((r) => r.quadrant === 'breakout_winner')
    .sort(
      (a, b) => b.views - a.views || (b.ctrPct ?? -1) - (a.ctrPct ?? -1),
    )
    .slice(0, 10);

  const recommendations: string[] = [];

  if (medianCtrPct === null) {
    recommendations.push(
      'CTR-based quadrant classification was skipped because the CSV has no Impressions click-through rate (%) values. Turn on that column in YouTube Studio Advanced Mode and re-export.',
    );
  }

  if (packagingBottlenecks.length > 0) {
    const topPkg = packagingBottlenecks[0]!;
    recommendations.push(
      `Quickest ROI — A/B test title & thumbnail on ${packagingBottlenecks.length} packaging-bottleneck video(s), starting with "${topPkg.title}" (${topPkg.ctrPct}% CTR despite ${topPkg.avgViewPct !== null ? `${topPkg.avgViewPct}% AVP` : 'strong retention'}).`,
    );
  }

  if (retentionBottlenecks.length > 0) {
    const topRet = retentionBottlenecks[0]!;
    recommendations.push(
      `Fix early hook drop-off on ${retentionBottlenecks.length} retention-bottleneck video(s) like "${topRet.title}" (${topRet.ctrPct}% CTR but ${topRet.avgViewPct !== null ? `${topRet.avgViewPct}% AVP` : 'below-median retention'}) — confirm the title promise within the first 15 seconds.`,
    );
  }

  if (breakoutWinners.length > 0) {
    const topWin = breakoutWinners[0]!;
    recommendations.push(
      `Double down on your ${breakoutWinners.length} breakout winner(s) led by "${topWin.title}" (${formatCompactNumber(topWin.views)} views, ${topWin.ctrPct}% CTR) — build direct follow-up angles for this audience segment.`,
    );
  }

  recommendations.push(
    `Channel Studio benchmark across ${rows.length} uploads: ${medianCtrPct !== null ? `${medianCtrPct}% median CTR` : 'CTR unavailable'}${medianAvpPct !== null ? `, ${medianAvpPct}% median AVP` : ''}, ${formatCompactNumber(medianViews)} median views, and ${totalWatchTimeHours.toLocaleString('en-US')} total watch hours.`,
  );

  const needsRethinkCount = rows.filter(
    (r) => r.quadrant === 'needs_rethink',
  ).length;
  if (needsRethinkCount > 0) {
    recommendations.push(
      `${needsRethinkCount} upload(s) lagged on both CTR and retention — pause those topic angles rather than spending redesign cycles on low-demand concepts.`,
    );
  }

  return {
    rowCount: rows.length,
    medianCtrPct,
    medianAvpPct,
    medianViews,
    totalImpressions,
    totalWatchTimeHours,
    packagingBottlenecks,
    retentionBottlenecks,
    breakoutWinners,
    rows,
    recommendations: recommendations.slice(0, 5),
  };
}
