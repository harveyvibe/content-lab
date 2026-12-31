import { z } from 'zod';

const text = z.string().trim().max(1500);
const name = z.string().trim().min(1).max(220);
const rate = z.number().finite().min(0).max(100);
const impressions = z.number().int().positive().safe();
export const windowSchema = z.object({
  search: impressions,
  searchCtr: rate,
  browse: impressions,
  browseCtr: rate,
  avp: rate,
});
export type Period = z.infer<typeof windowSchema>;
export const manualSchema = z.object({
  title: name,
  before: windowSchema,
  after: windowSchema,
});
export const recordSchema = z.object({
  id: z.string().uuid(),
  title: name,
  videoId: z.union([z.literal(''), z.string().regex(/^[\w-]{11}$/)]),
  contribution: text,
  script: text,
  edit: text,
  reviewer: text,
  issues: text,
  sources: z
    .array(z.object({ time: text, source: text, license: text, change: text }))
    .max(40),
  checks: z
    .array(z.enum(['rights', 'disclosure', 'original', 'promise']))
    .max(4),
  experiments: z
    .array(
      z.object({
        date: text,
        hypothesis: text,
        variants: text,
        verdict: z.enum([
          'planned',
          'running',
          'original',
          'variant',
          'inconclusive',
        ]),
        lesson: text,
      }),
    )
    .max(40),
  outcome: text,
});
export type ProductionRecord = z.infer<typeof recordSchema>;

export function diagnose(
  input: z.infer<typeof manualSchema> & { videoId?: string },
) {
  const { before: a, after: b } = input;
  const weighted = (v: Period, mix: Period) =>
    (mix.search * v.searchCtr + mix.browse * v.browseCtr) /
    (mix.search + mix.browse);
  const fixed = weighted(b, a),
    previous = weighted(a, a),
    current = weighted(b, b);
  const decision =
    Math.min(a.search, a.browse, b.search, b.browse) < 1000
      ? 'wait'
      : a.avp - b.avp > 3
        ? 'retention'
        : a.searchCtr - b.searchCtr >= 1 && a.browseCtr - b.browseCtr >= 1
          ? 'test'
          : b.searchCtr >= a.searchCtr && b.browseCtr >= a.browseCtr
            ? 'keep'
            : 'mixed';
  return {
    ...input,
    decision,
    previous,
    current,
    fixed,
    impressions: b.search + b.browse,
  } as const;
}
export type Diagnosis = ReturnType<typeof diagnose>;
export type Example = {
  id: string;
  title: string;
  views: number;
  score: number;
};
export type Idea = {
  reference: Example;
  own?: Example;
  question?: string;
  questionVideoId?: string;
  title: string;
  angle: string;
  thumbnail: string;
  hook: string;
};
export type Pair = { a: string; b: string; reason: string };
export type Brief = {
  created: string;
  channel: string | null;
  through?: string;
  reconnectRequired?: boolean;
  videos: Diagnosis[];
  ideas: Idea[];
  pairs: Pair[];
  notices: string[];
};

const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .match(/[\p{L}\p{N}]{3,}/gu)
      ?.filter(
        (x) =>
          ![
            'the',
            'and',
            'for',
            'this',
            'how',
            'you',
            'with',
            'from',
            'của',
            'cho',
            'với',
            'một',
          ].includes(x),
      ) ?? [],
  );
function shared(a: string, b: string) {
  const other = words(b);
  return [...words(a)].filter((w) => other.has(w)).length;
}
export function titlePairs(items: { id: string; title: string }[]) {
  const pairs: Pair[] = [];
  for (const [i, a] of items.entries())
    for (const b of items.slice(i + 1)) {
      const n = shared(a.title, b.title);
      if (
        n >= 3 &&
        n / Math.max(words(a.title).size, words(b.title).size) >= 0.7
      )
        pairs.push({
          a: a.title,
          b: b.title,
          reason: n + ' shared title terms',
        });
    }
  return pairs.slice(0, 8);
}

export function buildIdeas(
  refs: Example[],
  winners: Example[],
  questions: { id: string; text: string }[],
): Idea[] {
  return refs.slice(0, 3).map((reference, i) => {
    const best = <T>(items: T[], title: (v: T) => string) =>
      [...items].sort(
        (a, b) =>
          shared(reference.title, title(b)) - shared(reference.title, title(a)),
      )[0];
    const match = best(winners, (v) => v.title);
    const own =
      match && shared(reference.title, match.title) > 0 ? match : undefined;
    const q = best(
      questions.filter(
        (item) => item.id === reference.id || item.id === own?.id,
      ),
      (v) => v.text,
    );
    const related =
      q && (q.id === reference.id || shared(reference.title, q.text) > 0)
        ? q
        : undefined;
    const subject = reference.title.slice(0, 72);
    const drafts = [
      {
        title: 'What actually works? ' + subject,
        angle:
          'Recreate the central claim with one controlled comparison. Show the cost and the result.',
        thumbnail:
          'Same setup side by side. Label only the variable that changed.',
        hook: 'Open on the outcome, then replay the single step that changed it.',
      },
      {
        title: subject + ' — a beginner’s field test',
        angle:
          'Have a first-time user try the approach. Document the first point of confusion and its fix.',
        thumbnail:
          'Freeze the moment of confusion and point to the missed detail.',
        hook: 'Start at the first failed attempt. Ask the viewer what they would change.',
      },
      {
        title: 'Before you try this: ' + subject,
        angle:
          'Compare the popular approach against a cheaper alternative and name the audience for each.',
        thumbnail: 'Show both options with their real costs on one scale.',
        hook: 'Show the tradeoff immediately, then reveal which viewer benefits from each choice.',
      },
    ];
    const draft = drafts[i]!;
    if (related)
      draft.hook =
        'Read the viewer’s question aloud, then show a result before the setup: “' +
        related.text +
        '”';
    if (own)
      draft.angle +=
        ' Revisit the method from “' +
        own.title +
        '” and show what changes this time.';
    return {
      reference,
      own,
      ...draft,
      title: (related?.text ?? draft.title).slice(0, 100),
      question: related?.text,
      questionVideoId: related?.id,
      angle:
        (related ? 'Answer this viewer’s question on camera. ' : '') +
        draft.angle,
    };
  });
}
