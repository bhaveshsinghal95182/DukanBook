import type { Paise } from "@/lib/accounting";
import { formatShortDate } from "@/lib/dates";
import { formatPaise } from "@/lib/money";

export type DayChartPoint = {
  date: string;
  /** Null for a day with expenses but no saved drawer sheet. */
  salesPaise: Paise | null;
  /** Null for a day with expenses but no saved drawer sheet. */
  cih3Paise: Paise | null;
};

const WIDTH = 360;
const HEIGHT = 200;
const PAD = { top: 10, right: 8, bottom: 24, left: 42 };
const PLOT_WIDTH = WIDTH - PAD.left - PAD.right;
const PLOT_HEIGHT = HEIGHT - PAD.top - PAD.bottom;

/** Rounds an axis maximum up to 1, 2, 5 or 10 × a power of ten. */
function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step =
    normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return step * magnitude;
}

/** ₹4,350 → ₹4.4k · ₹1,20,850 → ₹1.2L · ₹0 → ₹0 */
function compactPaise(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const rupees = Math.abs(paise) / 100;

  if (rupees >= 100_000) {
    const lakhs = rupees / 100_000;
    const text =
      lakhs >= 10
        ? String(Math.round(lakhs))
        : lakhs.toFixed(1).replace(/\.0$/, "");
    return `${sign}₹${text}L`;
  }
  if (rupees >= 1_000) {
    const thousands = rupees / 1_000;
    const text =
      thousands >= 10
        ? String(Math.round(thousands))
        : thousands.toFixed(1).replace(/\.0$/, "");
    return `${sign}₹${text}k`;
  }
  return `${sign}₹${Math.round(rupees)}`;
}

/** At most six x-axis labels, always including the last point. */
function tickIndexes(count: number): number[] {
  if (count <= 1) return [0];
  const step = Math.max(1, Math.ceil(count / 6));
  const indexes: number[] = [];
  for (let index = 0; index < count; index += step) indexes.push(index);
  const last = count - 1;
  const previous = indexes[indexes.length - 1];
  if (previous !== last) {
    if (last - previous < step / 2) indexes[indexes.length - 1] = last;
    else indexes.push(last);
  }
  return indexes;
}

function ChartEmpty({ message }: { message: string }) {
  return (
    <p className="flex h-[200px] items-center justify-center text-center text-sm text-muted">
      {message}
    </p>
  );
}

/**
 * One bar per saved day. The bars use their own scale, so a single large
 * expense day cannot flatten the sales trend. Sales at or above the median
 * are green; sales below it are red.
 */
export function DailySalesChart({ points }: { points: DayChartPoint[] }) {
  const saved = points
    .map((point, index) => ({ ...point, index }))
    .filter(
      (point): point is DayChartPoint & { salesPaise: Paise; index: number } =>
        point.salesPaise !== null,
    );

  if (saved.length === 0) {
    return <ChartEmpty message="No saved drawer sheets in this month." />;
  }

  const values = saved.map((point) => point.salesPaise);
  const sortedValues = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sortedValues.length / 2);
  const median =
    sortedValues.length % 2 === 0
      ? (sortedValues[middle - 1] + sortedValues[middle]) / 2
      : sortedValues[middle];
  const top = niceCeil(Math.max(1, ...values));
  const bottom =
    Math.min(0, ...values) < 0
      ? -niceCeil(Math.max(0, ...values.map((value) => -value)))
      : 0;
  const range = top - bottom;
  const y = (value: number) => PAD.top + ((top - value) / range) * PLOT_HEIGHT;
  const baseline = y(0);
  const medianY = y(median);
  const medianLabelY = medianY < PAD.top + 14 ? medianY + 14 : medianY - 5;
  const slot = PLOT_WIDTH / points.length;
  const barWidth = Math.min(16, Math.max(3, slot * 0.5));
  const ticks = bottom < 0 ? [top, 0, bottom] : [top, top / 2, 0];

  return (
    <div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-3 h-auto w-full"
        role="img"
        aria-label={`Daily sales for this month, with a median of ${compactPaise(median)}. Green bars are at or above the median; red bars are below it.`}
      >
        <title>{`Daily sales. Median across saved days: ${compactPaise(median)}. Green bars are at or above the median; red bars are below it.`}</title>

        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--color-line)"
              strokeDasharray={tick === 0 ? undefined : "3 4"}
            />
            <text
              x={PAD.left - 6}
              y={y(tick)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize={10}
              fill="var(--color-muted)"
            >
              {compactPaise(tick)}
            </text>
          </g>
        ))}

        {bottom < 0 ? (
          <line
            x1={PAD.left}
            x2={WIDTH - PAD.right}
            y1={baseline}
            y2={baseline}
            stroke="var(--color-muted)"
            strokeOpacity={0.55}
          />
        ) : null}

        {saved.map((point) => {
          const center = PAD.left + (point.index + 0.5) * slot;
          const barTop = Math.min(baseline, y(point.salesPaise));
          const barHeight = Math.max(
            0.5,
            Math.abs(baseline - y(point.salesPaise)),
          );

          return (
            <g key={point.date}>
              <title>
                {`${formatShortDate(point.date)} — sales ${formatPaise(
                  point.salesPaise,
                )}`}
              </title>
              <rect
                x={center - barWidth / 2}
                y={barTop}
                width={barWidth}
                height={barHeight}
                rx={1.5}
                fill={
                  point.salesPaise >= median
                    ? "var(--color-good)"
                    : "var(--color-danger)"
                }
              />
            </g>
          );
        })}

        <g aria-hidden="true">
          <line
            x1={PAD.left}
            x2={WIDTH - PAD.right}
            y1={medianY}
            y2={medianY}
            stroke="var(--color-ink)"
            strokeOpacity={0.75}
            strokeWidth={1.5}
            strokeDasharray="5 4"
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={WIDTH - PAD.right}
            y={medianLabelY}
            textAnchor="end"
            fontSize={10}
            fontWeight={600}
            fill="var(--color-ink)"
            stroke="var(--color-surface)"
            strokeWidth={3}
            paintOrder="stroke"
          >
            {`Median ${compactPaise(median)}`}
          </text>
        </g>

        {tickIndexes(points.length).map((index) => (
          <text
            key={points[index].date}
            x={PAD.left + (index + 0.5) * slot}
            y={HEIGHT - 7}
            textAnchor="middle"
            fontSize={10}
            fill="var(--color-muted)"
          >
            {points[index].date.slice(8)}
          </text>
        ))}
      </svg>

      <div className="mt-2 space-y-1.5 text-[10.5px] text-muted">
        <p>
          {saved.length === points.length
            ? "Sales = CIH3 growth + the day's expenses."
            : "Only saved drawer sheets have a bar."}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-good" aria-hidden="true" />
            At or above median
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-danger" aria-hidden="true" />
            Below median
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-4 border-t border-dashed border-ink"
              aria-hidden="true"
            />
            Median across saved days
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * CIH3 over the saved days of the month. Expense-only days leave a gap in
 * the line because they have no cash-in-hand figure.
 */
export function CihTrendChart({ points }: { points: DayChartPoint[] }) {
  const saved = points
    .map((point, index) => ({ ...point, index }))
    .filter(
      (point): point is DayChartPoint & { cih3Paise: Paise; index: number } =>
        point.cih3Paise !== null,
    );

  if (saved.length === 0) {
    return <ChartEmpty message="No saved drawer sheets in this month." />;
  }

  const values = saved.map((point) => point.cih3Paise);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const padding = (max - min) * 0.15 || Math.max(100, max * 0.02);
  const low = Math.max(0, min - padding);
  const high = max + padding;
  const range = high - low || 1;

  const x = (index: number) =>
    points.length <= 1
      ? PAD.left + PLOT_WIDTH / 2
      : PAD.left + (index / (points.length - 1)) * PLOT_WIDTH;
  const y = (value: number) =>
    PAD.top + ((high - value) / range) * PLOT_HEIGHT;
  const ticks = [high, (high + low) / 2, low];

  const line = saved
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"} ${x(point.index).toFixed(1)} ${y(
          point.cih3Paise,
        ).toFixed(1)}`,
    )
    .join(" ");
  const area =
    saved.length > 1
      ? `${line} L ${x(saved[saved.length - 1].index).toFixed(1)} ${
          PAD.top + PLOT_HEIGHT
        } L ${x(saved[0].index).toFixed(1)} ${PAD.top + PLOT_HEIGHT} Z`
      : "";

  return (
    <div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-3 h-auto w-full"
        role="img"
        aria-label="Cash in hand on each saved day of this month"
      >
        <title>Cash in hand on each saved day</title>

        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--color-line)"
              strokeDasharray="3 4"
            />
            <text
              x={PAD.left - 6}
              y={y(tick)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize={10}
              fill="var(--color-muted)"
            >
              {compactPaise(tick)}
            </text>
          </g>
        ))}

        {area ? (
          <path d={area} fill="var(--color-amber-soft)" opacity={0.7} />
        ) : null}
        {saved.length > 1 ? (
          <path
            d={line}
            fill="none"
            stroke="var(--color-amber-deep)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {saved.map((point) => (
          <g key={point.date}>
            <title>
              {`${formatShortDate(point.date)} — CIH3 ${formatPaise(
                point.cih3Paise,
              )}`}
            </title>
            <circle
              cx={x(point.index)}
              cy={y(point.cih3Paise)}
              r={saved.length <= 15 ? 2.6 : 4}
              fill={
                saved.length <= 15 ? "var(--color-amber-deep)" : "transparent"
              }
            />
          </g>
        ))}

        {tickIndexes(points.length).map((index) => (
          <text
            key={points[index].date}
            x={x(index)}
            y={HEIGHT - 7}
            textAnchor="middle"
            fontSize={10}
            fill="var(--color-muted)"
          >
            {points[index].date.slice(8)}
          </text>
        ))}
      </svg>

      <p className="mt-2 text-[10.5px] text-muted">
        Only saved drawer sheets have a point.
      </p>
    </div>
  );
}
