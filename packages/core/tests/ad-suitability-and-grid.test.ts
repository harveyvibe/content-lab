import jpeg from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import {
  runAiCompletionWithVisionFallback,
  supportsVisionModel,
} from '../src/ai/providers.js';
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

  it('skips contact-sheet images on text-only models and retries with hasVisualGrid=false when vision fails', async () => {
    expect(supportsVisionModel('ollama', 'llama3.2')).toBe(false);
    expect(supportsVisionModel('ollama', 'llama3.2-vision')).toBe(true);
    expect(supportsVisionModel('custom', 'my-text-model')).toBe(false);
    expect(supportsVisionModel('gemini', 'gemini-2.5-flash')).toBe(true);
    expect(supportsVisionModel('openai', 'gpt-4o-mini')).toBe(true);
    expect(supportsVisionModel('openai', 'o1-mini')).toBe(false);
    expect(supportsVisionModel('anthropic', 'claude-3-7-sonnet-latest')).toBe(true);

    // Text-only model never receives an image and gets hasVisualGrid=false
    const textOnlyFlags: boolean[] = [];
    const textOnlyRes = await runAiCompletionWithVisionFallback(
      { provider: 'ollama', model: 'llama3.2' },
      {
        imageBase64: 'ZmFrZQ==',
        imageMimeType: 'image/jpeg',
        buildPrompts: (hasVisualGrid) => {
          textOnlyFlags.push(hasVisualGrid);
          return { systemPrompt: 'sys', userPrompt: `grid=${hasVisualGrid}` };
        },
        completeFn: async (req) => {
          expect(req.imageBase64).toBeUndefined();
          return { text: '{"ok":true}', provider: req.provider, model: req.model };
        },
      },
    );
    expect(textOnlyRes.usedVisualGrid).toBe(false);
    expect(textOnlyFlags).toEqual([false]);

    // Vision-capable model whose endpoint rejects the image retries cleanly without it
    const fallbackCalls: Array<{ hasImage: boolean; userPrompt: string }> = [];
    const fallbackRes = await runAiCompletionWithVisionFallback(
      { provider: 'openai', model: 'gpt-4o-mini', apiKey: 'test' },
      {
        imageBase64: 'ZmFrZQ==',
        imageMimeType: 'image/jpeg',
        buildPrompts: (hasVisualGrid) => ({
          systemPrompt: 'sys',
          userPrompt: `grid=${hasVisualGrid}`,
        }),
        completeFn: async (req) => {
          fallbackCalls.push({
            hasImage: Boolean(req.imageBase64),
            userPrompt: req.userPrompt,
          });
          if (req.imageBase64) {
            throw new Error('image_url unsupported by proxy');
          }
          return { text: '{"ok":true}', provider: req.provider, model: req.model };
        },
      },
    );
    expect(fallbackRes.usedVisualGrid).toBe(false);
    expect(fallbackCalls).toEqual([
      { hasImage: true, userPrompt: 'grid=true' },
      { hasImage: false, userPrompt: 'grid=false' },
    ]);
  });

  it('does not flag Vietnamese literary critique or approval phrases as drug promotion', () => {
    const critique = evaluateAdSuitabilityRisk({
      title: 'Cách phê bình văn học hiện đại cho học sinh',
      description: 'Hướng dẫn cách phê duyệt bài luận nhanh chóng và khách quan.',
    });
    expect(critique.flags.some((f) => f.category === 'sensitive_topic')).toBe(false);
  });

  it('ignores anti-piracy notices and full-episode links in descriptions while keeping No Commentary titles high severity', () => {
    const antiPiracy = evaluateAdSuitabilityRisk({
      title: 'Building a Wooden Desk From Scrap Lumber',
      description:
        'Please do not re-upload this video. Vui lòng không reup dưới mọi hình thức. Watch the full episode: https://example.com/ep1',
    });
    expect(antiPiracy.monetizationForecast).toBe('green_full_ads');
    expect(antiPiracy.flags.some((f) => f.category === 'copyright_reused')).toBe(false);

    const rawMovie = evaluateAdSuitabilityRisk({
      title: 'Full Movie HD (No Commentary)',
      description: 'Uploaded for everyone to watch.',
    });
    const reusedFlag = rawMovie.flags.find((f) => f.category === 'copyright_reused');
    expect(reusedFlag).toBeDefined();
    expect(reusedFlag?.severity).toBe('high');
    expect(reusedFlag?.location).toBe('title');
    expect(rawMovie.monetizationForecast).toBe('yellow_limited_ads');

    const pluralAffiliate = evaluateAdSuitabilityRisk({
      title: 'Best Standing Desk Under $500',
      description: 'Use code SAVE10 at checkout. Affiliate links below.',
    });
    expect(pluralAffiliate.flags.some((f) => f.category === 'sponsor_disclosure')).toBe(false);
  });
});
