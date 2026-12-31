import { z } from 'zod';
import {
  resolveSaasRequestContext,
  titlePairs,
  recordHistory,
  readDesk,
  writeRecord,
  deleteRecord,
  runCreatorWeek,
  getYouTubeConnection,
  isYouTubeOAuthConfigured,
  resolveAuthBaseUrl,
  manualSchema,
  diagnose,
  recordSchema,
  setWeekly,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;
const schema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('save'),
    record: recordSchema,
    revision: z.number().int().nonnegative(),
  }),
  z.object({
    action: z.literal('delete'),
    id: z.string().uuid(),
    revision: z.number().int().positive(),
  }),
  z.object({ action: z.literal('compare'), input: manualSchema }),
  z.object({ action: z.literal('weekly'), enabled: z.boolean() }),
  z.object({ action: z.literal('refresh') }),
]);
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
async function state(ws: string) {
  const [desk, channel] = await Promise.all([
    readDesk(ws),
    getYouTubeConnection(ws),
  ]);
  return json({
    ...desk,
    recordPairs: titlePairs(desk.records.slice(0, 100).map((s) => s.record)),
    configured: isYouTubeOAuthConfigured() && !!resolveAuthBaseUrl(),
    cron: !!process.env.CRON_SECRET,
    channel: channel
      ? { title: channel.channelTitle, status: channel.status }
      : null,
  });
}
export async function GET(req: Request) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'creator_read',
    rateLimitMax: 60,
  });
  if (!auth.ok) return auth.response;
  if (auth.ctx.authToken)
    return json({ error: 'Use your signed-in session.' }, 403);
  const id = new URL(req.url).searchParams.get('history');
  if (id) return json(await recordHistory(auth.ctx.workspaceId, id));
  return state(auth.ctx.workspaceId);
}
export async function POST(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return json({ error: 'JSON required.' }, 415);
  if (Number(req.headers.get('content-length')) > 100000)
    return json({ error: 'Record too large.' }, 413);
  const raw = await req.text();
  if (raw.length > 100000) return json({ error: 'Record too large.' }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'Invalid JSON.' }, 400);
  }
  const check = schema.safeParse(body);
  if (!check.success)
    return json(
      {
        error:
          'Check ' +
          check.error.issues[0]?.path.join(' → ') +
          '. ' +
          check.error.issues[0]?.message,
      },
      400,
    );
  const data = check.data;
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'creator_' + data.action,
    rateLimitMax: data.action === 'refresh' ? 2 : 30,
  });
  if (!auth.ok) return auth.response;
  if (auth.ctx.authToken)
    return json({ error: 'Use your signed-in session.' }, 403);
  const ws = auth.ctx.workspaceId;
  if (data.action === 'compare') return json(diagnose(data.input));
  if (data.action === 'weekly') await setWeekly(ws, data.enabled);
  if (data.action === 'refresh' && !(await runCreatorWeek(ws)))
    return json(
      { error: 'Report already running or cancelled. Reload shortly.' },
      409,
    );
  if (
    (data.action === 'save' &&
      !(await writeRecord(ws, data.record, data.revision))) ||
    (data.action === 'delete' &&
      !(await deleteRecord(ws, data.id, data.revision)))
  )
    return json(
      {
        error: 'The record changed. Copy your edits and reload before saving.',
      },
      409,
    );
  return state(ws);
}
