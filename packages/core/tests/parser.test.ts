import { describe, expect, it } from 'vitest';
import {
  parseChannelInput,
  parseDurationText,
  parseIso8601Duration,
  parseRelativeDateToIso,
  parseVideoId,
  parseViewCountText,
} from '../src/youtube/parser.js';

describe('youtube/parser', () => {
  it('parses diverse channel inputs', () => {
    expect(parseChannelInput('@Fireship')).toEqual({
      kind: 'handle',
      value: '@Fireship',
      normalizedUrl: 'https://www.youtube.com/@Fireship',
    });

    expect(parseChannelInput('https://www.youtube.com/@Fireship/videos')).toEqual({
      kind: 'handle',
      value: '@Fireship',
      normalizedUrl: 'https://www.youtube.com/@Fireship',
    });

    expect(parseChannelInput('UCsBjURrPoezykLs9EqgamOA')).toEqual({
      kind: 'channel_id',
      value: 'UCsBjURrPoezykLs9EqgamOA',
      normalizedUrl: 'https://www.youtube.com/channel/UCsBjURrPoezykLs9EqgamOA',
    });

    expect(
      parseChannelInput('https://youtube.com/channel/UCsBjURrPoezykLs9EqgamOA'),
    ).toEqual({
      kind: 'channel_id',
      value: 'UCsBjURrPoezykLs9EqgamOA',
      normalizedUrl: 'https://www.youtube.com/channel/UCsBjURrPoezykLs9EqgamOA',
    });

    expect(parseChannelInput('Paddy Galloway')).toEqual({
      kind: 'search',
      value: 'Paddy Galloway',
    });
  });

  it('extracts 11-char video IDs from URLs and raw strings', () => {
    expect(parseVideoId('kQf7sUyjQ_o')).toBe('kQf7sUyjQ_o');
    expect(parseVideoId('https://www.youtube.com/watch?v=kQf7sUyjQ_o&t=12s')).toBe(
      'kQf7sUyjQ_o',
    );
    expect(parseVideoId('https://youtu.be/kQf7sUyjQ_o?si=abc')).toBe('kQf7sUyjQ_o');
    expect(parseVideoId('https://www.youtube.com/shorts/fwBIZRq-vzY')).toBe(
      'fwBIZRq-vzY',
    );
    expect(parseVideoId('not-a-valid-id')).toBeNull();
  });

  it('parses English, spelled-out, and Vietnamese view counts', () => {
    expect(parseViewCountText('1.2M views')).toBe(1_200_000);
    expect(parseViewCountText('45.3K views')).toBe(45_300);
    expect(parseViewCountText('1,234,567 views')).toBe(1_234_567);
    expect(parseViewCountText('1.7 million views')).toBe(1_700_000);
    expect(parseViewCountText('No views')).toBe(0);
    expect(parseViewCountText('1,2 Tr lượt xem')).toBe(1_200_000);
    expect(parseViewCountText('45,5 N lượt xem')).toBe(45_500);
    expect(parseViewCountText('832')).toBe(832);
  });

  it('parses colon durations and ISO 8601 durations', () => {
    expect(parseDurationText('12:34')).toBe(754);
    expect(parseDurationText('1:05:22')).toBe(3922);
    expect(parseDurationText('0:45')).toBe(45);
    expect(parseIso8601Duration('PT12M34S')).toBe(754);
    expect(parseIso8601Duration('PT1H2M5S')).toBe(3725);
    expect(parseIso8601Duration('PT45S')).toBe(45);
  });

  it('parses English, compact, and Vietnamese relative dates', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    const twoDaysAgo = parseRelativeDateToIso('2 days ago', now);
    expect(twoDaysAgo).toBe('2026-12-14T12:00:00.000Z');

    const compactDay = parseRelativeDateToIso('1d ago', now);
    expect(compactDay).toBe('2026-12-15T12:00:00.000Z');

    const viHours = parseRelativeDateToIso('3 giờ trước', now);
    expect(viHours).toBe('2026-12-16T09:00:00.000Z');

    const absDate = parseRelativeDateToIso('Premiered Oct 12, 2025', now);
    expect(absDate).not.toBeNull();
    expect(absDate?.startsWith('2025-10-')).toBe(true);
  });
});
