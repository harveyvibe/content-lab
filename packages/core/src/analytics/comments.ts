import type {
  CommentIdeaCluster,
  CommentMiningResult,
  VideoCommentItem,
} from '../types.js';
import { tokenizeContentWords } from './demonetization.js';

const COMMENT_EXTRA_STOPWORDS = new Set([
  'video',
  'videos',
  'thanks',
  'thank',
  'great',
  'good',
  'really',
  'just',
  'like',
  'make',
  'please',
  'much',
  'would',
  'could',
  'about',
  'using',
  'does',
  'this',
  'that',
  'have',
  'with',
  'what',
  'when',
  'where',
  'which',
  'been',
  'more',
  'very',
  'also',
  'into',
  'them',
  'they',
  'from',
  'your',
  'here',
  'want',
  'need',
  'cảm',
  'ơn',
  'hay',
  'quá',
  'được',
  'này',
  'làm',
  'bạn',
  'mình',
  'anh',
  'em',
  'xem',
  'rất',
  'nên',
  'nhưng',
  'phần',
  'nhiều',
  'thấy',
]);

const QUESTION_START_REGEX =
  /^(?:how|why|what|which|when|where|can you|could you|does|do you|is there|are there|will you|làm sao|tại sao|cho hỏi|có cách nào|sao lại)\b/i;

const PAIN_REQUEST_REGEX =
  /\b(?:please make|can you make|tutorial|part 2|follow up|follow-up|wish|struggling|confused|doesn't work|does not work|issue with|problem with|error|stuck on|hard to|missing|làm video|hướng dẫn|bị lỗi|không chạy|xin hướng dẫn|ra phần)\b/i;

const OBJECTION_REGEX =
  /\b(?:disagree|actually|wrong|however|but what about|overrated|misleading|not true|unpopular opinion|clickbait|doesn't scale|missing the point|sai rồi|chưa đúng|nhưng mà|không đồng ý)\b/i;

function isQuestionComment(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.includes('?')) return true;
  return QUESTION_START_REGEX.test(trimmed);
}

function extractTopicPhrases(text: string): string[] {
  const tokens = tokenizeContentWords(text).filter(
    (t) => t.length >= 3 && !COMMENT_EXTRA_STOPWORDS.has(t),
  );
  const phrases: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const curr = tokens[i]!;
    if (i + 1 < tokens.length) {
      phrases.push(`${curr} ${tokens[i + 1]!}`);
    }
    phrases.push(curr);
  }
  return Array.from(new Set(phrases));
}

export function mineCommentInsights(
  videoId: string,
  comments: VideoCommentItem[],
): CommentMiningResult {
  if (comments.length === 0) {
    return {
      videoId,
      available: false,
      totalSampled: 0,
      unansweredQuestions: [],
      painPointsAndRequests: [],
      objectionsAndDebates: [],
      ideaClusters: [],
      topComments: [],
      reason: 'No public comments found or comments are disabled on this video.',
    };
  }

  const byLikes = [...comments].sort((a, b) => b.likeCount - a.likeCount);

  const unansweredQuestions = byLikes
    .filter((c) => isQuestionComment(c.text) && !c.isCreator)
    .slice(0, 12);

  const painPointsAndRequests = byLikes
    .filter((c) => PAIN_REQUEST_REGEX.test(c.text) && !c.isCreator)
    .slice(0, 12);

  const objectionsAndDebates = byLikes
    .filter((c) => OBJECTION_REGEX.test(c.text) && !c.isCreator)
    .slice(0, 10);

  // Build idea clusters from actionable comments (questions, requests, objections)
  const actionableMap = new Map<string, VideoCommentItem>();
  for (const item of [
    ...unansweredQuestions,
    ...painPointsAndRequests,
    ...objectionsAndDebates,
  ]) {
    actionableMap.set(item.id, item);
  }
  const actionablePool =
    actionableMap.size > 0
      ? Array.from(actionableMap.values())
      : byLikes.slice(0, 25);

  const phraseStats = new Map<
    string,
    { mentions: number; weight: number; quotes: string[] }
  >();

  for (const comment of actionablePool) {
    const phrases = extractTopicPhrases(comment.text);
    for (const phrase of phrases) {
      const existing = phraseStats.get(phrase) ?? {
        mentions: 0,
        weight: 0,
        quotes: [],
      };
      existing.mentions += 1;
      existing.weight += 1 + Math.log10(Math.max(1, comment.likeCount + 1));
      if (existing.quotes.length < 3) {
        existing.quotes.push(comment.text.slice(0, 180));
      }
      phraseStats.set(phrase, existing);
    }
  }

  // Prefer multi-word topics first, deduplicate unigrams subsumed by chosen bigrams
  const rankedTopics = Array.from(phraseStats.entries())
    .filter(([, stat]) => stat.mentions >= 2)
    .sort((a, b) => {
      const aWords = a[0].includes(' ') ? 1 : 0;
      const bWords = b[0].includes(' ') ? 1 : 0;
      if (b[1].mentions !== a[1].mentions) return b[1].mentions - a[1].mentions;
      if (bWords !== aWords) return bWords - aWords;
      return b[1].weight - a[1].weight;
    });

  const ideaClusters: CommentIdeaCluster[] = [];
  const coveredTokens = new Set<string>();

  for (const [topic, stat] of rankedTopics) {
    const parts = topic.split(' ');
    if (parts.every((p) => coveredTokens.has(p))) continue;
    for (const p of parts) coveredTokens.add(p);

    ideaClusters.push({
      topic,
      mentions: stat.mentions,
      sampleQuotes: stat.quotes,
      suggestedAngle: `Follow-up deep dive on "${topic}" answering ${stat.mentions} viewer requests/questions.`,
    });
    if (ideaClusters.length >= 6) break;
  }

  return {
    videoId,
    available: true,
    totalSampled: comments.length,
    unansweredQuestions,
    painPointsAndRequests,
    objectionsAndDebates,
    ideaClusters,
    topComments: byLikes.slice(0, 10),
  };
}
