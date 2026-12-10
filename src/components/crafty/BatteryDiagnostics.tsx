import { createSignal, Show } from "solid-js";
import type { CraftyStore } from "../../devices/crafty/store";
import { m } from "../../paraglide/messages";
import { useCrafty } from "../../provider/CraftyProvider";
import { SettingsSection } from "../Settings";
import { Button } from "../ui/button";

type Capture = CraftyStore["actions"]["captureBatteryDiagnostics"];

export const BatteryDiagnostics = () => {
  const { actions, state, derived } = useCrafty();
  const [captures, setCaptures] = createSignal<Awaited<ReturnType<Capture>>[]>(
    []
  );
  const [busy, setBusy] = createSignal(false);
  const [blocked, setBlocked] = createSignal(false);
  const [failed, setFailed] = createSignal(false);

  const capture = async (condition: Parameters<Capture>[0]) => {
    if (disabled()) return;
    setBusy(true);
    setFailed(false);
    try {
      const result = await actions.captureBatteryDiagnostics(condition);
      setCaptures((previous) => [...previous.slice(-5), result]);
      if (
        Object.values(result.registers).some((r) => r.status === "timed-out")
      ) {
        setBlocked(true);
      }
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const disabled = () =>
    busy() || blocked() || !state.loaded || derived.isHeaterActive();
  const log = () => JSON.stringify(captures(), null, 2);

  return (
    <SettingsSection title={m.crafty_batteryDiagnosticTitle()}>
      <p class="text-muted-foreground text-sm">
        {m.crafty_batteryDiagnosticHelp()}
      </p>
      <div class="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={disabled()}
          onClick={() => void capture("unplugged")}
        >
          {m.crafty_captureUnplugged()}
        </Button>
        <Button
          variant="outline"
          disabled={disabled()}
          onClick={() => void capture("plugged-in")}
        >
          {m.crafty_capturePlugged()}
        </Button>
        <Button
          variant="outline"
          disabled={disabled()}
          onClick={() => void capture("full")}
        >
          {m.crafty_captureFull()}
        </Button>
      </div>
      <p role="status" class="text-muted-foreground text-sm">
        <Show when={busy()}>{m.crafty_captureReading()}</Show>
        <Show when={blocked()}>{m.crafty_captureTimeout()}</Show>
        <Show when={failed()}>{m.crafty_captureFailed()}</Show>
      </p>
      <Show when={captures().length > 0}>
        <label class="flex min-w-0 flex-col gap-2 text-sm">
          {m.crafty_captureLog()}
          <textarea
            readonly
            rows={7}
            spellcheck={false}
            class="w-full rounded-lg border bg-muted p-2 font-mono text-base"
            value={log()}
          />
        </label>
      </Show>
    </SettingsSection>
  );
};
