import { Match, Show, Switch } from "solid-js";
import { Limits } from "../../devices/crafty/protocol";
import { m } from "../../paraglide/messages";
import { useCrafty } from "../../provider/CraftyProvider";
import { formatDuration } from "../../utils/heatProgress";
import { Power } from "../icons";
import { Button } from "../ui/button";
import { SwitchControl, SwitchLabel, Switch as Toggle } from "../ui/switch";

export const GuidedSession = () => {
  const { actions, derived, guided, state } = useCrafty();
  const view = guided.view;
  const active = () => !!view().mode || derived.isHeaterActive();
  const canBoost = () =>
    view().mode === "running" &&
    !view().adjusting &&
    (view().offset ?? state.boostTemp) > 0 &&
    (view().base ?? Limits.MAX_TEMP) < Limits.MAX_TEMP;
  const stop = () => (view().mode ? guided.stop() : actions.toggleHeater());

  return (
    <section class="grid gap-2.5">
      <Show
        when={active()}
        fallback={
          <Button
            size="lg"
            class="w-full"
            disabled={!state.loaded || (guided.supported && !guided.canStart())}
            onClick={() =>
              void (guided.supported ? guided.start() : actions.toggleHeater())
            }
          >
            <Power />
            {m.guided_go()}
          </Button>
        }
      >
        <div class="flex gap-2.5">
          <Button
            variant="outline"
            size="lg"
            class="min-w-0 flex-1"
            disabled={view().mode === "stopping" || !state.loaded}
            onClick={() => void stop()}
          >
            <Power />
            {view().mode === "stopping" ? m.guided_stopping() : m.guided_stop()}
          </Button>
          <Show when={guided.supported}>
            <Button
              variant="soft"
              size="lg"
              class="min-w-0 flex-1"
              aria-label={m.guided_boostNow()}
              disabled={!canBoost()}
              onClick={() => void guided.boost()}
            >
              {view().mode === "boost" ? m.guided_appBoost() : m.heat_boost()}
            </Button>
          </Show>
        </div>
      </Show>

      <Show when={guided.supported && !active() && guided.canAutoBoost()}>
        <Toggle
          class="flex items-center justify-between gap-3"
          checked={guided.autoBoost()}
          onChange={guided.setAutoBoost}
        >
          <SwitchLabel class="cursor-pointer">
            {m.guided_autoBoost({
              duration: formatDuration(guided.autoBoostSeconds()),
            })}
          </SwitchLabel>
          <SwitchControl />
        </Toggle>
      </Show>

      <Switch>
        <Match when={view().mode === "starting"}>
          <p class="text-muted-foreground text-xs" role="status">
            {m.guided_starting()}
          </p>
        </Match>
        <Match when={view().mode === "boosting"}>
          <p class="text-muted-foreground text-xs" role="status">
            {m.guided_boosting()}
          </p>
        </Match>
        <Match
          when={
            guided.supported &&
            derived.isHeaterActive() &&
            !view().mode &&
            view().notice !== "unconfirmed"
          }
        >
          <p class="text-muted-foreground text-xs">{m.guided_useGo()}</p>
        </Match>
        <Match
          when={
            state.loaded &&
            guided.supported &&
            !guided.hasAutoOff() &&
            !active()
          }
        >
          <p class="text-muted-foreground text-xs">{m.guided_noAutoOff()}</p>
        </Match>
        <Match when={view().mode && view().mode !== "stopping"}>
          <p class="text-muted-foreground text-xs">
            <Show when={view().autoBoostWindow}>
              {(seconds) =>
                `${m.guided_autoBoostArmed({
                  duration: formatDuration(seconds()),
                })} `
              }
            </Show>
            {m.guided_help()}
          </p>
        </Match>
      </Switch>
      <Show when={view().notice && (view().notice !== "finished" || !active())}>
        <p class="rounded-lg border px-3 py-2 text-sm" role="status">
          <Switch>
            <Match when={view().notice === "finished"}>
              {m.guided_finished()}
            </Match>
            <Match when={view().notice === "failed"}>{m.guided_failed()}</Match>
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
            <Match when={view().notice === "saving"}>{m.guided_saving()}</Match>
          </Switch>
        </p>
      </Show>
    </section>
  );
};
