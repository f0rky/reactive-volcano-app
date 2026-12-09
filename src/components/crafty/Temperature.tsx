import { Show } from "solid-js";
import { Limits } from "../../devices/crafty/protocol";
import { m } from "../../paraglide/messages";
import { useCrafty } from "../../provider/CraftyProvider";
import { useCraftySession } from "../../provider/LiveSessionProvider";
import { formatDuration } from "../../utils/heatProgress";
import { isPlausibleTemp } from "../../utils/sessionHistory";
import { Power, TriangleAlert } from "../icons";
import { TemperatureChart } from "../TemperatureChart";
import {
  OffsetStepper,
  TargetStepper,
  ToggleTile,
} from "../TemperatureControls";
import { TemperatureDisplay } from "../TemperatureDisplay";
import { TemperatureGauge } from "../TemperatureGauge";
import { Alert, AlertDescription } from "../ui/alert";

export const Temperature = () => {
  const { state, actions, derived, isOldFirmware } = useCrafty();
  const session = useCraftySession();
  const modeLabel = () => {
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
    if (!current || current.startedAt === null) return "";
    const time = formatDuration(
      Math.max(0, Math.floor((current.sampledAt - current.startedAt) / 1000))
    );
    return current.sinceConnected
      ? m.crafty_sinceConnected({ time })
      : m.crafty_elapsed({ time });
  };
  // An "unknown" marker from the device must not show up as a temperature
  const currentTemp = () =>
    isPlausibleTemp(state.currentTemp) ? state.currentTemp : undefined;

  return (
    <>
      <TemperatureGauge
        current={currentTemp()}
        target={state.targetTemp}
        min={Limits.MIN_TEMP}
        max={Limits.MAX_TEMP}
        heating={derived.isHeaterActive()}
        reached={derived.isSetpointReached()}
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

      <Show when={session()?.startedAt != null}>
        <div
          class="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-2xl border bg-card px-4 py-3 text-xs tabular-nums"
          data-testid="crafty-session"
        >
          <span class="font-semibold text-primary">{modeLabel()}</span>
          <Show when={session()?.effectiveTarget}>
            {(target) => (
              <span>
                {m.chart_target()} {target()} °C
              </span>
            )}
          </Show>
          <span>{duration()}</span>
          <Show when={session()?.remaining}>
            {(remaining) => (
              <span>
                {m.device_shutdownIn({ time: formatDuration(remaining()) })}
              </span>
            )}
          </Show>
        </div>
      </Show>

      <TargetStepper
        label={m.temperature_target()}
        onDecrease={() => actions.setTargetTemp(state.targetTemp - 1)}
        onIncrease={() => actions.setTargetTemp(state.targetTemp + 1)}
        canDecrease={state.targetTemp > Limits.MIN_TEMP}
        canIncrease={state.targetTemp < Limits.MAX_TEMP}
      >
        <TemperatureDisplay value={state.targetTemp} unit="C" />
      </TargetStepper>

      <div class="grid grid-cols-2 gap-3">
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
          <ToggleTile
            label={m.heat_heater()}
            status={derived.isHeaterActive() ? m.common_on() : m.common_off()}
            icon={Power}
            pressed={derived.isHeaterActive()}
            onToggle={actions.toggleHeater}
          />
        </Show>
        <OffsetStepper
          label={m.temperature_boostOffset()}
          value={`+${state.boostTemp}°`}
          onDecrease={() => actions.setBoostTemp(state.boostTemp - 1)}
          onIncrease={() => actions.setBoostTemp(state.boostTemp + 1)}
        />
      </div>

      <TemperatureChart
        target={state.targetTemp}
        unit="C"
        toDisplay={(celsius) => celsius}
      />
    </>
  );
};
