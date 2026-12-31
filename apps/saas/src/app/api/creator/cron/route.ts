import { dueDesks, runCreatorWeek } from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== 'Bearer ' + secret)
    return new Response(null, { status: 401 });
  await ensureSaasReady();
  const queue = await dueDesks();
  let done = 0,
    failed = 0;
  async function worker() {
    while (queue.length) {
      const ws = queue.shift()!;
      try {
        if (await runCreatorWeek(ws, true)) done++;
      } catch {
        failed++;
      }
    }
  }
  await Promise.all([worker(), worker()]);
  return Response.json({ done, failed }, { status: failed ? 503 : 200 });
}
