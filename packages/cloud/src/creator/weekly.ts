import {
  HybridYouTubeClient,
  computeDHashSimilarity,
  fetchThumbnailSampleVectors,
  listSavedOutliers,
  listWatchlistChannels,
  type EnrichedVideo,
} from '@content-lab/core';
import {
  YouTubeReconnectRequiredError,
  getValidYouTubeAccessToken,
  getYouTubeConnection,
} from '../youtube/oauth.js';
import { buildIdeas, titlePairs, type Brief, type Example } from './model.js';
import { fetchReach } from './reach.js';
import { readDesk, refreshDesk } from './store.js';

export async function runCreatorWeek(ws: string, scheduled = false) {
  return refreshDesk(ws, scheduled, async () => {
    const [connection, watch, saved, previous] = await Promise.all([
      getYouTubeConnection(ws),
      listWatchlistChannels(ws),
      listSavedOutliers(ws),
      readDesk(ws),
    ]);
    const brief: Brief = {
      created: new Date().toISOString(),
      channel: connection?.channelTitle ?? null,
      videos: [],
      ideas: [],
      pairs: [],
      notices: [],
    };
    const client = new HybridYouTubeClient();
    const load = async (id: string) => {
      try {
        return (
          await client.getChannelBreakdown(id, {
            workspaceId: ws,
            limit: 25,
            includeShorts: false,
          })
        ).videos.filter((v) => !v.video.isShort);
      } catch {
        return [];
      }
    };
    async function sync() {
      if (!connection) return;
      try {
        const { accessToken } = await getValidYouTubeAccessToken(ws);
        const reach = await fetchReach(accessToken, connection.channelId);
        brief.videos = reach.videos;
        brief.through = reach.through;
        if (reach.notice) brief.notices.push(reach.notice);
      } catch (error) {
        brief.reconnectRequired =
          error instanceof YouTubeReconnectRequiredError;
        brief.notices.push(
          'Reach sync failed. Check the Reporting and Analytics APIs, reconnect YouTube or use manual comparison.',
        );
      }
    }
    const tracked = watch
      .filter((w) => w.channelId !== connection?.channelId)
      .slice(0, 3);
    const [mine, others] = await Promise.all([
      connection ? load(connection.channelId) : Promise.resolve([]),
      Promise.all(tracked.map((w) => load(w.channelId))),
      sync(),
    ]);
    if (connection && !mine.length)
      brief.notices.push('No public long videos returned for your channel.');
    if (others.some((v) => !v.length))
      brief.notices.push(
        'Some watchlist channels had no long videos available.',
      );
    const example = (v: EnrichedVideo): Example => ({
      id: v.video.id,
      title: v.video.title,
      views: v.video.viewCount,
      score: v.outlier.outlierScore,
    });
    const winners = mine
      .filter((v) => v.outlier.outlierScore > 1)
      .map(example)
      .sort((a, b) => b.score - a.score);
    const refs = others
      .flat()
      .filter(
        (v) =>
          v.outlier.outlierScore >= 1.5 &&
          v.video.publishedAt &&
          Date.parse(v.video.publishedAt) >= Date.now() - 28 * 86400000,
      )
      .map(example)
      .sort((a, b) => b.score - a.score);
    for (const s of saved) {
      if (
        s.video &&
        !s.video.isShort &&
        s.channelId !== connection?.channelId &&
        !refs.some((r) => r.id === s.videoId)
      )
        refs.push({
          id: s.videoId,
          title: s.video.title,
          views: s.video.viewCount,
          score: s.outlierScore,
        });
      if (refs.length >= 15) break;
    }
    const produced = new Set(
      previous.records.flatMap(({ record }) =>
        [
          ...record.script.matchAll(
            /Reference: https:\/\/youtu\.be\/([\w-]{11})/g,
          ),
        ].map((match) => match[1]),
      ),
    );
    const recent = new Set(
      previous.reports[0]?.ideas.map((idea) => idea.reference.id),
    );
    const priority = (v: Example) =>
      produced.has(v.id) ? 2 : recent.has(v.id) ? 1 : 0;
    refs.sort((a, b) => priority(a) - priority(b));
    if (refs.length < 3)
      brief.notices.push(
        'Add long videos to Saved or follow more channels for up to three evidence-backed ideas.',
      );
    const sample = mine.map((v) => v.video);
    brief.pairs = titlePairs(sample);
    async function compareImages() {
      const images = await fetchThumbnailSampleVectors(sample, 10);
      const title = (id: string) => sample.find((v) => v.id === id)!.title;
      for (const [i, a] of images.entries())
        for (const b of images.slice(i + 1)) {
          const similarity = computeDHashSimilarity(a.dhash, b.dhash);
          if (similarity >= 0.9)
            brief.pairs.push({
              a: title(a.videoId),
              b: title(b.videoId),
              reason:
                Math.round(similarity * 100) + '% thumbnail structure match',
            });
        }
      if (sample.length > 1 && images.length < 2)
        brief.notices.push(
          'Too few thumbnails available for visual comparison.',
        );
    }
    const [comments] = await Promise.all([
      Promise.all(
        [...refs.slice(0, 3), ...winners.slice(0, 3)].map(async (item) => {
          const data = await client
            .mineVideoComments(item.id, { workspaceId: ws, limit: 40 })
            .catch(() => null);
          return (
            data?.unansweredQuestions
              .filter((q) => q.replyCount === 0)
              .map((q) => ({ id: item.id, text: q.text.slice(0, 240) })) ?? []
          );
        }),
      ),
      compareImages(),
    ]);
    brief.ideas = buildIdeas(refs, winners, comments.flat());
    return brief;
  });
}
