import { useId } from 'react';
import { nextStep, stepOf, type Tier } from '../engine/ranks';

/** Light, base and shadow for each metal. Shared with the share card and the body map. */
export const METAL: Record<Tier, [light: string, base: string, dark: string]> = {
  Iron: ['#98918a', '#77716a', '#4d4843'],
  Bronze: ['#e0a06c', '#c07a45', '#80491f'],
  Silver: ['#e4e8ec', '#b8bfc6', '#7a828a'],
  Gold: ['#ffdf83', '#e2b33c', '#93690f'],
  Platinum: ['#c4efeb', '#86c9c4', '#3f7f7b'],
  Diamond: ['#d3e4ff', '#8fb8ff', '#3f69b8'],
};

/**
 * A weight plate seen face-on, cast in the tier's metal. Large plates carry the rating where a
 * real one carries its weight. Small ones show the division in the hub.
 */
export function RankPlate({ rating, size = 56 }: { rating: number | null | undefined; size?: number }) {
  const step = rating == null ? null : stepOf(rating);
  const [light, base, dark] = step ? METAL[step.tier] : ['#38342f', '#292623', '#1d1b19'];
  const id = useId();
  const stamped = size >= 140;
  return (
    <svg className="rank-plate" width={size} height={size} viewBox="0 0 200 200" role="img" aria-label={step ? `${step.label}, ${rating}` : 'Unranked'}>
      <defs>
        <linearGradient id={id} x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stopColor={light} /><stop offset="0.5" stopColor={base} /><stop offset="1" stopColor={dark} /></linearGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill={`url(#${id})`} />
      <circle cx="100" cy="100" r="86" fill="none" stroke={dark} strokeWidth="3" opacity="0.7" />
      <circle cx="100" cy="100" r="83" fill="none" stroke={light} strokeWidth="1.5" opacity="0.7" />
      {stamped || !step ? (
        <>
          <circle cx="100" cy="100" r={stamped ? 24 : 34} fill={dark} />
          <circle cx="100" cy="100" r={stamped ? 19 : 27} fill={light} opacity="0.55" />
          <circle cx="100" cy="100" r={stamped ? 11 : 15} fill="#121110" />
        </>
      ) : (
        <>
          <circle cx="100" cy="100" r="56" fill="#121110" />
          <text x="100" y="128" textAnchor="middle" fill={light} fontSize="78" fontWeight="850" fontFamily="'Archivo Variable', sans-serif" style={{ fontStretch: '88%' }}>{step.division}</text>
        </>
      )}
      {stamped && step && (
        <g fill="#14120f" textAnchor="middle" fontFamily="'Archivo Variable', sans-serif" style={{ fontStretch: '80%' }}>
          <text x="100" y="62" fontSize="46" fontWeight="850">{rating}</text>
          <text x="100" y="156" fontSize="22" fontWeight="800" style={{ fontStretch: '92%' }}>{step.label}</text>
        </g>
      )}
    </svg>
  );
}

/** How far through its step a rating is. */
export function StepBar({ rating, label }: { rating: number; label: string }) {
  const step = stepOf(rating);
  const next = nextStep(rating);
  const share = next ? ((rating - step.from) / (next.from - step.from)) * 100 : 100;
  return <div className="bar rank-bar" role="progressbar" aria-label={label} aria-valuenow={Math.round(share)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.max(3, share)}%`, background: METAL[step.tier][1] }} /></div>;
}
