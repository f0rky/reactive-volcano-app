import { createMemo, createUniqueId, Show } from "solid-js";
import { useLiveSamples } from "../../provider/LiveSessionProvider";

const WIDTH = 320;
const HEIGHT = 120;
const END_X = WIDTH - 8;
const MAX_CELSIUS = 210;
const yFor = (temp: number) =>
  108 - (Math.min(MAX_CELSIUS, Math.max(0, temp)) / MAX_CELSIUS) * 90;

export const TemperatureBackdrop = () => {
  const samples = useLiveSamples();
  const fillId = createUniqueId();
  const plot = createMemo(() => {
    const points = samples().slice(-45);
    const first = points[0];
    const last = points[points.length - 1];
    if (!first || !last || last.time <= first.time) return undefined;
    const span = Math.max(30_000, last.time - first.time);
    const x = (time: number) => END_X - (END_X * (last.time - time)) / span;
    const line = points
      .map(
        (point, index) =>
          `${index ? "L" : "M"}${x(point.time).toFixed(1)},${yFor(point.temp).toFixed(1)}`
      )
      .join(" ");
    return {
      line,
      area: `${line} L${END_X},${HEIGHT} L${x(first.time)},${HEIGHT} Z`,
      endY: yFor(last.temp),
    };
  });
  return (
    <Show when={plot()}>
      {(trend) => (
        <svg
          data-testid="crafty-temperature-backdrop"
          aria-hidden="true"
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          preserveAspectRatio="none"
          class="pointer-events-none absolute inset-x-0 bottom-0 h-36 w-full overflow-visible text-primary"
        >
          <defs>
            <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stop-color="currentColor" stop-opacity=".28" />
              <stop offset="1" stop-color="currentColor" stop-opacity="0" />
            </linearGradient>
          </defs>
          <path d={trend().area} fill={`url(#${fillId})`} />
          <path
            d={trend().line}
            fill="none"
            stroke="currentColor"
            stroke-opacity=".12"
            stroke-width="7"
            stroke-linejoin="round"
            stroke-linecap="round"
            vector-effect="non-scaling-stroke"
          />
          <path
            d={trend().line}
            fill="none"
            stroke="currentColor"
            stroke-opacity=".83"
            stroke-width="2.5"
            stroke-linejoin="round"
            stroke-linecap="round"
            vector-effect="non-scaling-stroke"
          />
          <circle
            cx={END_X}
            cy={trend().endY}
            r="4"
            fill="currentColor"
            stroke="var(--card)"
            stroke-width="1.5"
            vector-effect="non-scaling-stroke"
          />
        </svg>
      )}
    </Show>
  );
};
