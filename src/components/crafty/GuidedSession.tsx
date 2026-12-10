import { createSignal, For, Match, Show, Switch } from "solid-js";
import { GUIDED_DURATIONS } from "../../devices/crafty/guidedSession";
import { m } from "../../paraglide/messages";
import { useCrafty } from "../../provider/CraftyProvider";
import { formatDuration } from "../../utils/heatProgress";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

export const GuidedSession = () => {
  const { guided, state } = useCrafty();
  const [seconds, setSeconds] = createSignal(90);
  const [autoBoost, setAutoBoost] = createSignal(false);
  const view = guided.view;

  return (
    <Show when={guided.supported}>
      <Card class="grid gap-3 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-semibold text-sm">{m.guided_title()}</h2>
          <Show when={view().mode}>
            <span
              data-testid="guided-remaining"
              class="font-semibold text-sm tabular-nums"
            >
              {m.guided_endsIn({ time: formatDuration(view().remaining ?? 0) })}
            </span>
          </Show>
        </div>
        <Show when={!view().mode}>
          <p class="text-muted-foreground text-xs">{m.guided_help()}</p>
          <label class="flex flex-wrap items-center justify-between gap-2 text-sm">
            {m.guided_duration()}
            <select
              class="min-h-10 rounded-lg border bg-card px-2 text-base"
              value={seconds()}
              onChange={(event) =>
                setSeconds(Number(event.currentTarget.value))
              }
            >
              <For each={GUIDED_DURATIONS}>
                {(value) => (
                  <option value={value}>{formatDuration(value)}</option>
                )}
              </For>
            </select>
          </label>
          <label class="flex items-center gap-2 py-1 text-sm">
            <input
              type="checkbox"
              checked={autoBoost()}
              disabled={state.boostTemp <= 0}
              onChange={(event) => setAutoBoost(event.currentTarget.checked)}
            />
            {m.guided_autoBoost()}
          </label>
          <Button
            variant="soft"
            disabled={!guided.canStart()}
            onClick={() => void guided.start(seconds(), autoBoost())}
          >
            {m.guided_start()}
          </Button>
        </Show>
        <Show when={view().mode}>
          <p class="text-muted-foreground text-xs" role="status">
            <Switch>
              <Match when={view().mode === "starting"}>
                {m.guided_starting()}
              </Match>
              <Match when={view().mode === "running"}>
                {m.guided_running()}
              </Match>
              <Match when={view().mode === "boosting"}>
                {m.guided_boosting()}
              </Match>
              <Match when={view().mode === "boost"}>
                {m.guided_appBoost()}
              </Match>
              <Match when={view().mode === "stopping"}>
                {m.guided_stopping()}
              </Match>
            </Switch>
          </p>
          <div class="flex flex-wrap gap-2">
            <Button
              variant="soft"
              disabled={
                view().mode !== "running" ||
                state.boostTemp <= 0 ||
                (view().base ?? 210) >= 210
              }
              onClick={() => void guided.boost()}
            >
              {m.guided_boostNow()}
            </Button>
            <Button
              variant="outline"
              disabled={view().mode === "stopping"}
              onClick={() => void guided.stop()}
            >
              {m.guided_stop()}
            </Button>
          </div>
        </Show>
        <Show when={view().notice}>
          <p class="rounded-lg border px-3 py-2 text-sm" role="status">
            <Switch>
              <Match when={view().notice === "finished"}>
                {m.guided_finished()}
              </Match>
              <Match when={view().notice === "failed"}>
                {m.guided_failed()}
              </Match>
              <Match when={view().notice === "already-on"}>
                {m.guided_alreadyOn()}
              </Match>
              <Match when={view().notice === "unconfirmed"}>
                {m.guided_unconfirmed()}
              </Match>
              <Match when={view().notice === "restore"}>
                {m.guided_restore({
                  temperature: view().base ?? state.targetTemp,
                })}
              </Match>
            </Switch>
          </p>
        </Show>
      </Card>
    </Show>
  );
};
