import jpeg from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import { evaluateAdSuitabilityRisk } from '../src/analytics/ad-suitability.js';
import { composeRgbaThumbnailGrid } from '../src/analytics/thumbnail-grid.js';

describe('analytics/ad-suitability & thumbnail-grid', () => {
  it('flags EN & VI profanity in the critical first 15 seconds with timestamp citation', () => {
    const en = evaluateAdSuitabilityRisk({
      title: 'Testing a Budget Camera',
      transcriptSegments: [
        { startMs: 3000, endMs: 6000, text: 'This fucking lens broke immediately.' },
        { startMs: 45000, endMs: 50000, text: 'Now look at the sharpness chart.' },
      ],
    });
    expect(en.monetizationForecast).toBe('yellow_limited_ads');
    expect(en.confidence).toBe('verified');
    expect(en.flags[0]?.category).toBe('early_profanity');
    expect(en.flags[0]?.location).toBe('first_15s');
    expect(en.flags[0]?.timestampLabel).toBe('0:03');

    const vi = evaluateAdSuitabilityRisk({
      title: 'Đánh giá tai nghe giá rẻ',
      draftScript: 'Nói thật là con tai nghe này đéo đáng một xu nào cả anh em ạ.',
    });
    expect(vi.monetizationForecast).toBe('yellow_limited_ads');
    expect(vi.flags.some((f) => f.category === 'early_profanity')).toBe(true);
  });

  it('dampens sensitive topic penalty under educational/news framing and flags undisclosed sponsors', () => {
    const rawSensitive = evaluateAdSuitabilityRisk({
      title: 'Graphic violence inside the incident',
      description: 'Raw clip',
    });
    const educational = evaluateAdSuitabilityRisk({
      title: 'History Documentary: Graphic violence analysis explained',
      description: 'Educational historical research and safety context.',
    });
    expect(educational.score).toBeGreaterThan(rawSensitive.score);
    expect(educational.flags[0]?.severity).toBe('medium');

    const undisclosed = evaluateAdSuitabilityRisk({
      title: 'Best VPN in 2026',
      description: 'Use code SAVE20 to get a discount on your plan.',
      hasPaidSponsor: true,
    });
    expect(undisclosed.flags.some((f) => f.category === 'sponsor_disclosure')).toBe(true);

    const disclosed = evaluateAdSuitabilityRisk({
      title: 'Best VPN in 2026',
      description: 'Sponsored by AcmeVPN. Use code SAVE20 at checkout. Affiliate links below.',
      hasPaidSponsor: true,
    });
    expect(disclosed.flags.some((f) => f.category === 'sponsor_disclosure')).toBe(false);
  });

  it('handles YMYL miracle claims, age-restriction, and madeForKids flags accurately', () => {
    const ymyl = evaluateAdSuitabilityRisk({
      title: '100x crypto guaranteed profit overnight',
      topicCategories: ['Finance', 'Investment'],
    });
    expect(ymyl.flags.some((f) => f.category === 'ymyl_claim' && f.severity === 'high')).toBe(true);

    const restricted = evaluateAdSuitabilityRisk({
      title: 'Normal Title',
      ageRestricted: true,
    });
    expect(restricted.monetizationForecast).toBe('yellow_limited_ads');
    expect(restricted.flags.some((f) => f.category === 'age_or_kids' && f.severity === 'high')).toBe(true);

    const kids = evaluateAdSuitabilityRisk({
      title: 'Fun Science Experiment',
      madeForKids: true,
    });
    expect(kids.flags.some((f) => f.category === 'age_or_kids' && f.severity === 'medium')).toBe(true);
  });

  it('composes a 3x3 RGBA thumbnail grid and encodes cleanly to JPEG via jpeg-js', () => {
    const mkTile = (r: number, g: number, b: number) => {
      const w = 32;
      const h = 18;
      const data = new Uint8Array(w * h * 4);
      for (let i = 0; i < data.length; i += 4) {
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
      return { data, width: w, height: h };
    };

    const tiles = [
      mkTile(255, 0, 0),
      mkTile(0, 255, 0),
      mkTile(0, 0, 255),
      mkTile(255, 255, 0),
      mkTile(255, 0, 255),
      mkTile(0, 255, 255),
      mkTile(200, 100, 50),
      mkTile(50, 150, 200),
      mkTile(120, 120, 120),
    ];

    const composed = composeRgbaThumbnailGrid(tiles, {
      cols: 3,
      tileWidth: 80,
      tileHeight: 45,
      gap: 4,
    });
    expect(composed.width).toBe(3 * 80 + 4 * 4);
    expect(composed.height).toBe(3 * 45 + 4 * 4);

    // Check top-left tile center pixel is red (255,0,0) and border pixel (0,0) is dark slate (#111827)
    expect(composed.data[0]).toBe(17);
    expect(composed.data[1]).toBe(24);
    expect(composed.data[2]).toBe(39);
    const tile0Idx = (20 * composed.width + 20) * 4;
    expect(composed.data[tile0Idx]).toBe(255);
    expect(composed.data[tile0Idx + 1]).toBe(0);

    const encoded = jpeg.encode(
      { data: composed.data, width: composed.width, height: composed.height },
      78,
    );
    expect(encoded.data.byteLength).toBeGreaterThan(500);
  });
});
