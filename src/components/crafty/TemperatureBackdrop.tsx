import { Show } from "solid-js";
import { useLiveSamples } from "../../provider/LiveSessionProvider";

export const TemperatureBackdrop = () => {
  const samples = useLiveSamples();
  const path = () => {
    const points = samples().slice(-45);
    const first = points[0];
    const last = points[points.length - 1];
    if (!first || !last || last.time <= first.time) return "";
    const span = Math.max(30_000, last.time - first.time);
    return points
      .map((point, i) => {
        const x = 320 - (320 * (last.time - point.time)) / span;
        const y = 108 - (Math.min(210, Math.max(0, point.temp)) / 210) * 90;
        return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  };
  return (
    <Show when={path()}>
      <svg
        data-testid="crafty-temperature-backdrop"
        aria-hidden="true"
        viewBox="0 0 320 120"
        preserveAspectRatio="none"
        class="pointer-events-none absolute inset-x-0 bottom-0 h-36 w-full text-primary opacity-20"
      >
        <path
          d={path()}
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          vector-effect="non-scaling-stroke"
        />
      </svg>
    </Show>
  );
};
