import { Show } from "solid-js";
import { Limits } from "../../devices/crafty/protocol";
import { cn } from "../../lib/utils";
import { m } from "../../paraglide/messages";
import { useCrafty } from "../../provider/CraftyProvider";
import { useCraftySession } from "../../provider/LiveSessionProvider";
import { formatDuration } from "../../utils/heatProgress";
import { isPlausibleTemp } from "../../utils/sessionHistory";
import { Power, TriangleAlert } from "../icons";
import { TemperatureChart } from "../TemperatureChart";
import { OffsetStepper, TargetStepper } from "../TemperatureControls";
import { TemperatureDisplay } from "../TemperatureDisplay";
import { TemperatureGauge } from "../TemperatureGauge";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { GuidedSession } from "./GuidedSession";
import { TemperatureBackdrop } from "./TemperatureBackdrop";

const SessionStat = (props: {
  label: string;
  value: string;
  note?: string;
  accent?: boolean;
  testId: string;
}) => (
  <div class="min-w-0 px-2.5 first:pl-0 last:pr-0 sm:px-4">
    <dt class="text-muted-foreground text-xs">{props.label}</dt>
    <dd
      class={cn(
        "mt-1 break-words font-semibold text-[15px] leading-tight tabular-nums sm:text-base",
        props.accent && "text-primary"
      )}
      data-testid={props.testId}
    >
      {props.value}
    </dd>
    <Show when={props.note}>
      <dd class="mt-1 break-words text-[11px] text-muted-foreground leading-tight">
        {props.note}
      </dd>
    </Show>
  </div>
);

export const Temperature = () => {
  const { state, actions, derived, isOldFirmware, guided } = useCrafty();
  const session = useCraftySession();
  const heating = derived.isHeaterActive;
  const mode = () => session()?.mode;
  const appBoost = () => guided.view().mode === "boost";
  const base = () =>
    guided.view().mode
      ? (guided.view().base ?? state.targetTemp)
      : state.targetTemp;
  const boosted = () =>
    appBoost() ||
    mode() === "boost" ||
    mode() === "superboost" ||
    mode() === "likely-boost";
  const modeLabel = () => {
    if (!state.loaded || (heating() && !session())) return "—";
    if (!heating()) return m.crafty_standby();
    if (appBoost()) return m.guided_appBoost();
    switch (session()?.mode) {
      case "boost":
        return m.heat_boost();
      case "superboost":
        return m.heat_superboost();
      case "likely-boost":
        return m.crafty_likelyBoost();
      default:
        return m.heat_normal();
    }
  };
  const duration = () => {
    const current = session();
    return !heating() || current?.startedAt == null
      ? "—"
      : formatDuration(
          Math.max(
            0,
            Math.floor((current.sampledAt - current.startedAt) / 1000)
          )
        );
  };
  const remaining = () => session()?.remaining;
  const effectiveTarget = () => session()?.effectiveTarget;
  // An "unknown" marker from the device must not show up as a temperature
  const currentTemp = () =>
    isPlausibleTemp(state.currentTemp) ? state.currentTemp : undefined;

  return (
    <>
      <section
        aria-label={m.crafty_liveSession()}
        class="rounded-card border border-primary/20 bg-linear-to-b from-primary-soft to-card p-4 sm:p-5"
      >
        <h1 class="font-semibold text-sm tracking-tight">
          {m.crafty_liveSession()}
        </h1>
        <div class="relative isolate overflow-hidden">
          <TemperatureBackdrop />
          <div class="relative">
            <TemperatureGauge
              compact
              current={currentTemp()}
              target={state.targetTemp}
              min={Limits.MIN_TEMP}
              max={Limits.MAX_TEMP}
              heating={heating()}
              reached={heating() && derived.isSetpointReached()}
              minLabel={`${Limits.MIN_TEMP}°`}
              maxLabel={`${Limits.MAX_TEMP}°`}
              targetLabel={`${state.targetTemp} °C`}
            >
              <TemperatureDisplay
                value={currentTemp() ?? state.targetTemp}
                unit="C"
                raisedUnit
              />
            </TemperatureGauge>
          </div>
        </div>

        <dl
          class="mt-3 grid grid-cols-3 divide-x border-t border-border/75 pt-3"
          data-testid="crafty-session"
        >
          <SessionStat
            label={m.crafty_modeLabel()}
            value={modeLabel()}
            accent={boosted()}
            note={
              heating() && effectiveTarget() != null
                ? m.crafty_targetNote({
                    temperature: effectiveTarget() ?? state.targetTemp,
                  })
                : undefined
            }
            testId="crafty-mode"
          />
          <SessionStat
            label={m.crafty_elapsedLabel()}
            value={duration()}
            note={
              session()?.sinceConnected
                ? m.crafty_sinceConnectedNote()
                : undefined
            }
            testId="crafty-elapsed"
          />
          <SessionStat
            label={m.crafty_autoOffLabel()}
            value={
              !heating() || remaining() == null
                ? "—"
                : formatDuration(remaining() ?? 0)
            }
            note={
              heating() && remaining() == null
                ? derived.isSetpointReached()
                  ? m.crafty_notReported()
                  : m.crafty_afterWarmUp()
                : undefined
            }
            testId="crafty-auto-off"
          />
        </dl>
      </section>

      <Show
        when={!isOldFirmware}
        fallback={
          <Alert class="rounded-card">
            <TriangleAlert />
            <AlertDescription class="text-xs">
              {m.crafty_oldHeaterUnavailable()}
            </AlertDescription>
          </Alert>
        }
      >
        <Button
          size="lg"
          variant={heating() ? "outline" : "default"}
          class="min-h-12 w-full"
          disabled={
            !state.loaded ||
            guided.view().mode === "stopping" ||
            (guided.view().notice === "unconfirmed" && !heating())
          }
          onClick={() => actions.toggleHeater()}
        >
          <Power />
          {guided.view().mode || heating()
            ? m.crafty_turnHeaterOff()
            : m.crafty_turnHeaterOn()}
        </Button>
      </Show>

      <GuidedSession />

      <TargetStepper
        label={m.crafty_baseTemperature()}
        onDecrease={() => actions.setTargetTemp(state.targetTemp - 1)}
        onIncrease={() => actions.setTargetTemp(state.targetTemp + 1)}
        canDecrease={!guided.view().mode && state.targetTemp > Limits.MIN_TEMP}
        canIncrease={!guided.view().mode && state.targetTemp < Limits.MAX_TEMP}
      >
        <TemperatureDisplay value={base()} unit="C" />
      </TargetStepper>

      <OffsetStepper
        label={m.temperature_boostOffset()}
        value={`+${state.boostTemp}°`}
        onDecrease={() => actions.setBoostTemp(state.boostTemp - 1)}
        onIncrease={() => actions.setBoostTemp(state.boostTemp + 1)}
        active={boosted()}
        disabled={!!guided.view().mode}
      />

      <TemperatureChart
        target={base()}
        targetLabel={m.crafty_baseTarget()}
        showBoostLegend
        unit="C"
        toDisplay={(celsius) => celsius}
      />
    </>
  );
};
