import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getServerSessionFromHeaders } from '@content-lab/cloud';
import { LandingPageClient } from '@/components/LandingPageClient';
import { ensureSaasReady } from '@/lib/cloud-init';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; landing?: string }>;
}) {
  const sp = await searchParams;
  let authenticated = false;

  try {
    await ensureSaasReady();
    const reqHeaders = await headers();
    const session = await getServerSessionFromHeaders(reqHeaders);
    authenticated = Boolean(session?.user);
  } catch {
    authenticated = false;
  }

  if (authenticated && sp.q?.trim()) {
    redirect(`/discover?q=${encodeURIComponent(sp.q.trim())}`);
  }

  if (authenticated && sp.landing !== '1') {
    redirect('/discover');
  }

  return <LandingPageClient initialAuthenticated={authenticated} />;
}
