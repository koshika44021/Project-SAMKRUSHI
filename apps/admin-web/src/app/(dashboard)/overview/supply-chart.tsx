import type { SupplySeries } from '@/lib/server/rpc-schemas';
import { axisStep, formatWeight } from './format';

const WEEKDAY = new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', weekday: 'short' });
const DAY = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
// Business dates are calendar days ("2026-12-14"); read them as UTC midnight so the label never shifts.
const asDay = (date: string) => new Date(`${date}T00:00:00Z`);

const W = 640;
const H = 230;
const LEFT = 44;
const TOP = 20;
const PLOT = 185;

/**
 * Farmer-confirmed supply by business date (m1 Overview design): products sold by weight in
 * kg, shown in tonnes from 1,000 kg. Each bar's tooltip adds the count units (bunch, piece),
 * which can't be added to weights. The selected date is the last bar.
 */
export function SupplyChart({ series }: { series: SupplySeries }) {
  const points = series.points.map((p) => ({ ...p, value: Number(p.kg) }));
  const max = Math.max(0, ...points.map((p) => p.value));
  const step = axisStep(max);
  const top = step * 3;
  const slot = (W - LEFT - 10) / Math.max(points.length, 1);
  const bar = Math.min(40, slot * 0.56);
  const labelEvery = points.length > 10 ? 5 : 1;
  const last = points[points.length - 1];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      height={H}
      role="img"
      aria-label={`Farmer-confirmed supply by weight over ${points.length} days${
        last ? `; ${formatWeight(last.value)} on the last day` : ''
      }`}
      className="overflow-visible"
      data-testid="supply-chart"
    >
      {[0, 1, 2, 3].map((g) => {
        const y = TOP + PLOT - (PLOT * g) / 3;
        return (
          <g key={g}>
            <line x1={LEFT} x2={W - 6} y1={y} y2={y} stroke="rgba(0,0,0,.07)" />
            <text x={0} y={y + 4} fontSize={11} fill="rgba(0,0,0,.45)">
              {formatWeight(step * g)}
            </text>
          </g>
        );
      })}
      {points.map((p, i) => {
        const height = top > 0 ? (p.value / top) * PLOT : 0;
        const x = LEFT + i * slot + (slot - bar) / 2;
        const isLast = i === points.length - 1;
        const fill = isLast ? '#F98029' : i === points.length - 2 ? '#CF490C' : '#FFE0C8';
        const counts = p.other.map((o) => `${o.quantity} ${o.unit}`).join(' · ');
        return (
          <g key={p.date} data-testid="supply-bar" data-date={p.date} data-kg={p.kg}>
            <title>
              {`${DAY.format(asDay(p.date))}: ${formatWeight(p.value)}${counts ? ` · ${counts}` : ''}`}
            </title>
            <rect
              x={x}
              y={TOP + PLOT - height}
              width={bar}
              height={Math.max(height, p.value > 0 ? 2 : 0)}
              rx={Math.min(8, bar / 4)}
              fill={fill}
            />
            {/* Invisible hit area so the tooltip also works on short bars. */}
            <rect x={LEFT + i * slot} y={TOP} width={slot} height={PLOT} fill="transparent" />
            {i % labelEvery === 0 || isLast ? (
              <text
                x={x + bar / 2}
                y={H - 8}
                textAnchor="middle"
                fontSize={11.5}
                fill="rgba(0,0,0,.55)"
              >
                {labelEvery > 1 ? asDay(p.date).getUTCDate() : WEEKDAY.format(asDay(p.date))}
              </text>
            ) : null}
            {isLast && p.value > 0 ? (
              <text
                x={x + bar / 2}
                y={TOP + PLOT - height - 8}
                textAnchor="middle"
                fontSize={12}
                fontWeight={600}
                fill="#000"
              >
                {formatWeight(p.value)}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
