import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  deleteUserAccountAndWorkspace,
  resolveSaasRequestContext,
} from '@content-lab/cloud';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const deleteAccountSchema = z.object({
  confirm: z.literal('DELETE'),
});

export async function DELETE(req: NextRequest) {
  await ensureSaasReady();
  const auth = await resolveSaasRequestContext(req, {
    rateLimitBucket: 'account_delete',
    rateLimitMax: 5,
    windowSeconds: 300,
  });
  if (!auth.ok) return auth.response;
  if (auth.ctx.authToken) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Account deletion requires an interactive browser session, not an API token.',
      },
      { status: 403 },
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = deleteAccountSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Confirmation required. Send { "confirm": "DELETE" } to permanently delete your account and workspace data.',
        },
        { status: 400 },
      );
    }

    const result = await deleteUserAccountAndWorkspace(
      auth.ctx.workspaceId,
      auth.ctx.userId,
    );

    return NextResponse.json({
      ok: true,
      deleted: result.deleted,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Failed to delete account and workspace data.',
      },
      { status: 500 },
    );
  }
}
