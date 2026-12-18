import type { DemonetizationVerdict } from '@content-lab/core/client';

export function getTrafficLightMeta(verdict: DemonetizationVerdict) {
  switch (verdict) {
    case 'critical_risk':
      return {
        label: 'Critical',
        pillClass: 'border-rose-200 bg-rose-50 text-rose-800',
        stroke: '#BE123C',
        textClass: 'text-rose-700',
      };
    case 'high_risk':
      return {
        label: 'High Risk',
        pillClass: 'border-rose-200 bg-rose-50 text-rose-700',
        stroke: '#E11D48',
        textClass: 'text-rose-600',
      };
    case 'moderate_risk':
      return {
        label: 'Caution',
        pillClass: 'border-amber-200 bg-amber-50 text-amber-800',
        stroke: '#D97706',
        textClass: 'text-amber-700',
      };
    case 'low_risk':
    default:
      return {
        label: 'Safe',
        pillClass: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        stroke: '#059669',
        textClass: 'text-emerald-700',
      };
  }
}

export function SafetyScoreGauge({
  riskScore,
  verdict,
  size = 104,
}: {
  riskScore: number;
  verdict: DemonetizationVerdict;
  size?: number;
}) {
  const safetyScore = Math.max(0, Math.min(100, Math.round(100 - riskScore)));
  const meta = getTrafficLightMeta(verdict);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - safetyScore / 100);

  return (
    <div className="flex items-center gap-3.5">
      <div
        className="relative flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg
          viewBox="0 0 100 100"
          className="-rotate-90"
          width={size}
          height={size}
          role="img"
          aria-label={`YPP Safety Score ${safetyScore} out of 100 (${meta.label})`}
        >
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="var(--cl-border)"
            strokeWidth="8"
          />
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke={meta.stroke}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-extrabold leading-none tabular-nums text-cl-ink">
            {safetyScore}
          </span>
          <span className="mt-0.5 text-[10px] font-semibold text-cl-ink-muted">
            / 100
          </span>
        </div>
      </div>

      <div>
        <div className="text-xs font-semibold text-cl-ink-secondary">
          YPP Safety Score
        </div>
        <div className="mt-1">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${meta.pillClass}`}
          >
            {meta.label}
          </span>
        </div>
        <div className="mt-1 text-[11px] tabular-nums text-cl-ink-muted">
          Risk index: {riskScore}%
        </div>
      </div>
    </div>
  );
}
