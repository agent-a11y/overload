import type { Tier } from '../engine/ranks';

/** Light, base and shadow for each metal. Shared with the share card. */
export const METAL: Record<Tier, [light: string, base: string, dark: string]> = {
  Iron: ['#98918a', '#77716a', '#4d4843'],
  Bronze: ['#e0a06c', '#c07a45', '#80491f'],
  Silver: ['#e4e8ec', '#b8bfc6', '#7a828a'],
  Gold: ['#ffdf83', '#e2b33c', '#93690f'],
  Platinum: ['#c4efeb', '#86c9c4', '#3f7f7b'],
  Diamond: ['#d3e4ff', '#8fb8ff', '#3f69b8'],
};

/**
 * A weight plate seen face-on, cast in the tier's metal. Large plates carry the rating
 * where a real one carries its weight.
 */
export function RankPlate({ tier, rating, size = 56 }: { tier: Tier | null; rating?: number | null; size?: number }) {
  const [light, base, dark] = tier ? METAL[tier] : ['#38342f', '#292623', '#1d1b19'];
  const id = `plate-${tier ?? 'none'}`;
  const stamped = size >= 140;
  return (
    <svg className="rank-plate" width={size} height={size} viewBox="0 0 200 200" role="img" aria-label={tier ? `${tier}${rating != null ? `, ${rating}` : ''}` : 'Unranked'}>
      <defs>
        <linearGradient id={id} x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stopColor={light} /><stop offset="0.5" stopColor={base} /><stop offset="1" stopColor={dark} /></linearGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill={`url(#${id})`} />
      <circle cx="100" cy="100" r="86" fill="none" stroke={dark} strokeWidth="3" opacity="0.7" />
      <circle cx="100" cy="100" r="83" fill="none" stroke={light} strokeWidth="1.5" opacity="0.7" />
      <circle cx="100" cy="100" r={stamped ? 24 : 34} fill={dark} />
      <circle cx="100" cy="100" r={stamped ? 19 : 27} fill={light} opacity="0.55" />
      <circle cx="100" cy="100" r={stamped ? 11 : 15} fill="#121110" />
      {stamped && tier && (
        <g fill="#14120f" textAnchor="middle" fontFamily="'Archivo Variable', sans-serif" style={{ fontStretch: '80%' }}>
          <text x="100" y="62" fontSize="46" fontWeight="850">{rating}</text>
          <text x="100" y="158" fontSize="24" fontWeight="800" style={{ fontStretch: '100%' }}>{tier}</text>
        </g>
      )}
    </svg>
  );
}
