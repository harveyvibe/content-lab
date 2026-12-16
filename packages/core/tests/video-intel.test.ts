import { describe, expect, it } from 'vitest';
import type { TranscriptSegment, VideoCommentItem } from '../src/types.js';
import {
  analyzeHeatmapRetention,
  analyzeSponsorIntelligence,
  extractHeatmapMarkersFromVideoInfo,
  mineCommentInsights,
} from '../src/index.js';

describe('analytics/video-intel (heatmap, comments, sponsors)', () => {
  it('extracts heatmap markers and correlates retention peaks with transcript excerpts', () => {
    const fakeInfo = {
      player_overlays: {
        decorated_player_bar: {
          player_bar: {
            markers_map: [
              {
                marker_key: 'HEATSEEKER_KEY',
                value: {
                  heatmap: {
                    heat_markers: [
                      {
                        time_range_start_millis: 0,
                        marker_duration_millis: 5000,
                        heat_marker_intensity_score_normalized: 0.72,
                      },
                      {
                        time_range_start_millis: 15000,
                        marker_duration_millis: 5000,
                        heat_marker_intensity_score_normalized: 0.41,
                      },
                      {
                        time_range_start_millis: 45000,
                        marker_duration_millis: 5000,
                        heat_marker_intensity_score_normalized: 0.96,
                      },
                      {
                        time_range_start_millis: 55000,
                        marker_duration_millis: 5000,
                        heat_marker_intensity_score_normalized: 0.52,
                      },
                      {
                        time_range_start_millis: 120000,
                        marker_duration_millis: 5000,
                        heat_marker_intensity_score_normalized: 0.84,
                      },
                    ],
                  },
                },
              },
            ],
          },
        },
      },
    };

    const markers = extractHeatmapMarkersFromVideoInfo(fakeInfo);
    expect(markers).toHaveLength(5);

    const transcript: TranscriptSegment[] = [
      {
        startMs: 1000,
        endMs: 6000,
        text: 'Welcome in, here is the 30 second hook claim.',
      },
      {
        startMs: 44000,
        endMs: 52000,
        text: 'And here is the exact benchmark where the SSD melted.',
      },
      {
        startMs: 118000,
        endMs: 126000,
        text: 'Finally look at the cost breakdown spreadsheet.',
      },
    ];

    const result = analyzeHeatmapRetention('vidHeat0001', markers, transcript, 180);
    expect(result.available).toBe(true);
    expect(result.hookIntensity).toBeCloseTo(0.565, 2);
    expect(result.peaks[0]?.startMs).toBe(45000);
    expect(result.peaks[0]?.timestampLabel).toBe('0:45');
    expect(result.peaks[0]?.transcriptExcerpt).toContain('SSD melted');
  });

  it('categorizes EN and VI comments into questions, requests, objections & idea clusters', () => {
    const comments: VideoCommentItem[] = [
      {
        id: 'c1',
        author: 'Alice',
        text: 'How do you handle Docker Postgres migrations on a $5 VPS?',
        likeCount: 140,
        replyCount: 8,
        publishedText: '2d ago',
        isPinned: false,
        isHearted: false,
        isCreator: false,
      },
      {
        id: 'c2',
        author: 'Bob',
        text: 'Please make a part 2 tutorial on Docker Postgres backup automation!',
        likeCount: 95,
        replyCount: 2,
        publishedText: '1d ago',
        isPinned: false,
        isHearted: true,
        isCreator: false,
      },
      {
        id: 'c3',
        author: 'Minh',
        text: 'Cho hỏi cách cấu hình Docker Postgres trên Ubuntu không bị tràn RAM?',
        likeCount: 60,
        replyCount: 1,
        publishedText: '12h ago',
        isPinned: false,
        isHearted: false,
        isCreator: false,
      },
      {
        id: 'c4',
        author: 'Dave',
        text: 'Actually I disagree with using SQLite in multi-region clusters, it creates write lock issues.',
        likeCount: 45,
        replyCount: 12,
        publishedText: '5h ago',
        isPinned: false,
        isHearted: false,
        isCreator: false,
      },
      {
        id: 'c5',
        author: 'Host',
        text: 'Check the pinned links below!',
        likeCount: 200,
        replyCount: 0,
        publishedText: '2d ago',
        isPinned: true,
        isHearted: false,
        isCreator: true,
      },
    ];

    const mined = mineCommentInsights('vidComm0001', comments);
    expect(mined.available).toBe(true);
    expect(mined.totalSampled).toBe(5);
    expect(mined.unansweredQuestions.map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(mined.painPointsAndRequests.map((c) => c.id)).toEqual(['c2']);
    expect(mined.objectionsAndDebates.map((c) => c.id)).toEqual(['c4']);
    expect(mined.ideaClusters.length).toBeGreaterThanOrEqual(1);
    expect(mined.ideaClusters[0]?.topic).toContain('docker postgres');
  });

  it('extracts sponsor placement, brands, outbound domains & promo codes', () => {
    const transcript: TranscriptSegment[] = [
      {
        startMs: 120_000,
        endMs: 165_000,
        text: 'Today video is sponsored by NordVPN. Grab your privacy plan now.',
      },
    ];

    const intel = analyzeSponsorIntelligence({
      videoId: 'vidSpon0001',
      durationSeconds: 600,
      segments: [
        {
          uuid: 'seg-1',
          category: 'sponsor',
          actionType: 'skip',
          segment: [120, 165],
        },
        {
          uuid: 'seg-2',
          category: 'intro',
          actionType: 'skip',
          segment: [0, 10],
        },
      ],
      description: `
        Thanks to NordVPN for sponsoring! Get 4 months free at https://nordvpn.com/contentlab
        Use code CONTENTLAB at checkout. Also follow on https://twitter.com/creator
      `,
      transcriptSegments: transcript,
    });

    expect(intel.hasPaidSponsor).toBe(true);
    expect(intel.totalSponsorSeconds).toBe(45);
    expect(intel.sponsorSharePct).toBe(7.5);
    expect(intel.placementBucket).toBe('early_mid');
    expect(intel.detectedBrands).toContain('NordVPN');
    expect(intel.promoDomains).toEqual(['nordvpn.com']);
    expect(intel.couponCodes).toEqual(['CONTENTLAB']);
    expect(intel.segments[0]?.transcriptExcerpt).toContain('NordVPN');
  });
});
