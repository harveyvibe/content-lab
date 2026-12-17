import { NextResponse } from 'next/server';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureSaasReady();
    return NextResponse.json({
      ok: true,
      edition: 'saas',
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: 'Health check failed.',
      },
      { status: 500 },
    );
  }
}
