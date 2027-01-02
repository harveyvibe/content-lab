import type { SeoAuditItem, SeoAuditResult, VideoRecord } from '../types.js';

export function scoreVideoPackagingSeo(
  video: Pick<
    VideoRecord,
    'title' | 'description' | 'tags' | 'viewCount' | 'likeCount' | 'commentCount'
  >,
): SeoAuditResult {
  const items: SeoAuditItem[] = [];
  const titleLen = video.title.trim().length;

  // 1. Title length sweet spot (40-68 chars avoids mobile truncation while carrying context)
  const titleOptimal = titleLen >= 35 && titleLen <= 70;
  const titlePassable = titleLen >= 20 && titleLen <= 85;
  const titlePoints = titleOptimal ? 25 : titlePassable ? 15 : 6;
  items.push({
    id: 'title_length',
    label: 'Title Length Sweet Spot (35–70 chars)',
    passed: titleOptimal,
    points: titlePoints,
    maxPoints: 25,
    detail: `${titleLen} characters${titleOptimal ? ' — fits cleanly without mobile truncation.' : titleLen > 70 ? ' — may truncate on mobile feed.' : ' — quite short; consider adding curiosity or context.'}`,
  });

  // 2. Title curiosity / specificity signals
  const trimmedTitle = video.title.trim();
  const hasSpecificity =
    /\d+|\?|(?<![\p{L}\p{N}])(?:how|why|what|secret|mistake|stop|vs|tested|built|guide|review|tại sao|cách|đừng|sai lầm|thử|probé)(?![\p{L}\p{N}])/iu.test(
      trimmedTitle,
    );
  items.push({
    id: 'title_hook',
    label: 'Curiosity / Specificity Trigger',
    passed: hasSpecificity,
    points: hasSpecificity ? 20 : 8,
    maxPoints: 20,
    detail: hasSpecificity
      ? 'Title uses numbers, comparison, question, or tension cue.'
      : 'Title lacks an explicit curiosity, number, or contrast trigger.',
  });

  // 3. Front-Loaded Mobile Title Hook (first 45 chars before mobile truncation)
  const first45 = trimmedTitle.slice(0, 45);
  const startsWithBoilerplate =
    /^(?:ep\.?|episode|part|pt\.?|vlog|update|video|tập|phần)\s*#?\d*\s*[:\-|]/iu.test(
      first45,
    );
  const frontHasTrigger =
    /\d+|\?|(?<![\p{L}\p{N}])(?:how|why|what|secret|mistake|stop|never|vs\.?|tested|built|tried|guide|review|worst|best|truth|fix|free|fast|inside|tại sao|cách|đừng|sai lầm|thử|so sánh|probé)(?![\p{L}\p{N}])/iu.test(
      first45,
    );
  const frontLoadedPassed =
    titleLen >= 15 && !startsWithBoilerplate && frontHasTrigger;
  const frontLoadedPoints = frontLoadedPassed
    ? 10
    : titleLen >= 15 && titleLen <= 45 && !startsWithBoilerplate
      ? 6
      : titleLen >= 15
        ? 3
        : 0;
  items.push({
    id: 'front_loaded_hook',
    label: 'Front-Loaded Mobile Hook (First 45 Chars)',
    passed: frontLoadedPassed,
    points: frontLoadedPoints,
    maxPoints: 10,
    detail: frontLoadedPassed
      ? 'Key curiosity trigger lands within the first 45 characters before mobile feed truncation.'
      : startsWithBoilerplate
        ? 'Opening words spend prime mobile space on episode/part numbering — move the core hook up front.'
        : 'Move your strongest number, tension, or payoff phrase into the first 45 characters.',
  });

  // 4. Description depth & above-the-fold link/CTA value
  const desc = (video.description || '').trim();
  const descLen = desc.length;
  const aboveFold = desc.slice(0, 180);
  const hasAboveFoldLinkOrCta =
    /https?:\/\/|\b(?:download|free|template|guide|newsletter|subscribe|join|link|resources?|shop|course|community|grab|get|check out|tải|đăng ký|nhận)\b/i.test(
      aboveFold,
    );
  const hasAboveFoldSummary = aboveFold.replace(/\s+/g, ' ').length >= 80;
  const descPassed = descLen >= 200;
  const descPoints =
    descLen >= 350 && hasAboveFoldLinkOrCta
      ? 20
      : descLen >= 200 && (hasAboveFoldLinkOrCta || hasAboveFoldSummary)
        ? 16
        : descPassed
          ? 14
          : descLen > 0
            ? 6
            : 0;
  items.push({
    id: 'description_depth',
    label: 'Description Context & Above-the-Fold Value',
    passed: descPassed,
    points: descPoints,
    maxPoints: 20,
    detail:
      descLen > 0
        ? `${descLen} characters${descPassed ? (hasAboveFoldLinkOrCta ? ' — solid topic context with an above-the-fold link/CTA.' : ' — solid search context; add a clear link or CTA in the first 2 lines.') : ' — brief description; expand summary and add an above-the-fold CTA.'}`
        : 'Description not loaded yet or empty.',
  });

  // 5. Chapters / Timestamps
  const hasChapters = /(?:^|\s)\d{1,2}:\d{2}(?::\d{2})?\s+\S+/m.test(desc);
  items.push({
    id: 'chapters',
    label: 'Video Chapters (Timestamps)',
    passed: hasChapters,
    points: hasChapters ? 15 : 0,
    maxPoints: 15,
    detail: hasChapters
      ? 'Timestamps detected — boosts Google/YouTube key-moment indexing.'
      : 'No chapter timestamps detected in description.',
  });

  // 6. Engagement velocity
  const engagementRatio =
    video.viewCount > 0 && video.likeCount !== null
      ? ((video.likeCount + (video.commentCount ?? 0)) / video.viewCount) * 100
      : null;
  const engagementPassed = engagementRatio !== null && engagementRatio >= 2.5;
  const engagementPoints =
    engagementRatio === null ? 5 : engagementPassed ? 10 : engagementRatio >= 1.2 ? 6 : 3;
  items.push({
    id: 'engagement',
    label: 'Audience Engagement Signal (2.5%+)',
    passed: engagementPassed,
    points: engagementPoints,
    maxPoints: 10,
    detail:
      engagementRatio !== null
        ? `${engagementRatio.toFixed(2)}% like+comment ratio.`
        : 'Like/comment counts unavailable in feed view.',
  });

  const score = Math.min(
    100,
    items.reduce((sum, item) => sum + item.points, 0),
  );
  const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D';

  return { score, grade, items };
}
