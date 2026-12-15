import { getPublicSettings } from '@content-lab/core';
import { VideoStudioClient } from '@/components/VideoStudioClient';

export const dynamic = 'force-dynamic';

export default async function VideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const settings = await getPublicSettings();

  return <VideoStudioClient videoId={id} initialSettings={settings} />;
}
