'use client';

import { useRouter } from 'next/navigation';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCompactNumber,
  formatMultiplier,
  formatRelativeAge,
  getOutlierTierMeta,
  type EnrichedVideo,
} from '@content-lab/core/client';

interface ChannelChartProps {
  videos: EnrichedVideo[];
  medianBaseline: number;
}

export function ChannelChart({ videos, medianBaseline }: ChannelChartProps) {
  const router = useRouter();

  const data = [...videos]
    .slice(0, 24)
    .reverse()
    .map((item) => ({
      id: item.video.id,
      shortTitle:
        item.video.title.length > 22
          ? `${item.video.title.slice(0, 22)}...`
          : item.video.title,
      fullTitle: item.video.title,
      views: item.video.viewCount,
      outlierScore: item.outlier.outlierScore,
      vph: item.outlier.viewsPerHour,
      age: formatRelativeAge(item.video.publishedAt, item.video.publishedText),
      color: getOutlierTierMeta(item.outlier.tier).accentHex,
    }));

  if (data.length === 0) return null;

  return (
    <div className="rounded-2xl border border-[#232329] bg-[#111115] p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-zinc-100">
            Recent Uploads vs. Trimmed Median Baseline
          </h3>
          <p className="text-xs text-zinc-400">
            Chronological view performance (oldest → newest). Click any bar to open Video & AI Studio.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-zinc-400">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> 10x+
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> 3x+
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> 1.5x+
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-indigo-400" />
            Median ({formatCompactNumber(medianBaseline)})
          </span>
        </div>
      </div>

      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={data}
            margin={{ top: 10, right: 16, left: 0, bottom: 8 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#232329" vertical={false} />
            <XAxis
              dataKey="age"
              tick={{ fill: '#71717a', fontSize: 11 }}
              axisLine={{ stroke: '#27272a' }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(val: number) => formatCompactNumber(val)}
              tick={{ fill: '#71717a', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={52}
            />
            <Tooltip
              cursor={{ fill: 'rgba(79, 70, 229, 0.08)' }}
              content={({ active, payload }) => {
                if (!active || !payload?.[0]) return null;
                const d = payload[0].payload as (typeof data)[number];
                return (
                  <div className="max-w-xs rounded-xl border border-zinc-700 bg-zinc-950/95 p-3 text-xs shadow-xl">
                    <div className="font-semibold text-zinc-100">{d.fullTitle}</div>
                    <div className="mt-1.5 flex items-center justify-between gap-4 text-zinc-300">
                      <span>{formatCompactNumber(d.views)} views</span>
                      <span className="font-bold text-indigo-300">
                        {formatMultiplier(d.outlierScore)}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      {formatCompactNumber(d.vph)} VPH · {d.age}
                    </div>
                  </div>
                );
              }}
            />
            <ReferenceLine
              y={medianBaseline}
              stroke="#818cf8"
              strokeDasharray="6 4"
              strokeWidth={1.5}
            />
            <Bar
              dataKey="views"
              radius={[6, 6, 0, 0]}
              className="cursor-pointer"
              onClick={(barData) => {
                const vid = (barData as { id?: string })?.id;
                if (vid) router.push(`/video/${vid}`);
              }}
            >
              {data.map((entry) => (
                <Cell key={entry.id} fill={entry.color} fillOpacity={0.9} />
              ))}
            </Bar>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
