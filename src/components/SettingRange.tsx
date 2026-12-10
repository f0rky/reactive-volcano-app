import { createSignal, createUniqueId, Show } from "solid-js";
import { Minus, Plus } from "./icons";
import { RepeatButton } from "./RepeatButton";

interface RangeProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  formatValue: (value: number) => string;
  onCommit: (value: number) => void;
  disabled?: boolean;
  fineTuning?: { decreaseLabel: string; increaseLabel: string };
}

export const SettingRange = (props: RangeProps) => {
  const id = createUniqueId();
  const [preview, setPreview] = createSignal<number>();
  let selection: number | undefined;
  let touching = false;
  const clear = () => {
    selection = undefined;
    setPreview(undefined);
  };
  const clamp = (value: number) =>
    Math.max(props.min, Math.min(props.max, value));
  const value = () => clamp(preview() ?? props.value);
  const valueLabel = () => props.formatValue(value());
  const disabled = () => props.disabled || props.max <= props.min;
  const fill = () =>
    props.max > props.min
      ? ((value() - props.min) / (props.max - props.min)) * 100
      : 0;
  const commit = (next: number) => {
    clear();
    if (!disabled() && Number.isFinite(next) && next !== props.value)
      props.onCommit(clamp(next));
  };

  const commitSelection = () => {
    const next = selection;
    if (next !== undefined) commit(next);
  };

  const badge = () => (
    <span class="min-w-[3.25rem] whitespace-nowrap rounded-md bg-muted px-2 py-1 text-center font-mono font-semibold text-xs tabular-nums">
      {valueLabel()}
    </span>
  );

  return (
    <div class="px-4 pt-3 pb-1">
      <div class="flex min-h-11 items-center justify-between gap-2">
        <label class="font-medium text-sm" for={id}>
          {props.label}
        </label>
        <Show when={props.fineTuning} fallback={badge()}>
          {(fine) => (
            <div class="flex shrink-0 items-center gap-1.5">
              <RepeatButton
                size="icon"
                class="size-11"
                onStep={() => commit(value() - props.step)}
                disabled={disabled() || value() <= props.min}
                aria-label={fine().decreaseLabel}
              >
                <Minus />
              </RepeatButton>
              {badge()}
              <RepeatButton
                size="icon"
                class="size-11"
                onStep={() => commit(value() + props.step)}
                disabled={disabled() || value() >= props.max}
                aria-label={fine().increaseLabel}
              >
                <Plus />
              </RepeatButton>
            </div>
          )}
        </Show>
      </div>
      <input
        id={id}
        class="setting-range"
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={value()}
        aria-valuetext={valueLabel()}
        disabled={disabled()}
        style={{ "--range-fill": `${fill()}%` }}
        onInput={(event) => {
          const next = event.currentTarget.valueAsNumber;
          selection = next === props.value ? undefined : next;
          setPreview(selection);
        }}
        onChange={() => {
          if (!touching) commitSelection();
        }}
        // Some touch WebKit configurations emit input, but no change on release.
        // Consume the pending value once, whether touchend or change arrives first.
        onTouchStart={() => {
          touching = true;
        }}
        onTouchEnd={(event) => {
          if (event.touches.length) return;
          touching = false;
          commitSelection();
        }}
        onTouchCancel={() => {
          touching = false;
          clear();
        }}
        onBlur={() => {
          if (!touching) clear();
        }}
      />
    </div>
  );
};
