import type { DemoScenario } from "../../devices/crafty/demoDriver";
import { m } from "../../paraglide/messages";
import { useBluetooth } from "../../provider/BluetoothProvider";
import { Button } from "../ui/button";

export const DemoControls = () => {
  const { craftyDemo, disconnect } = useBluetooth();
  const select = (scenario: DemoScenario) =>
    craftyDemo()?.setScenario(scenario);

  return (
    <div class="flex items-start gap-2 rounded-2xl border border-primary/25 bg-primary-soft px-3 py-2 text-sm">
      <details class="min-w-0 flex-1 py-2">
        <summary class="cursor-pointer font-semibold">
          {m.demo_controls()}
        </summary>
        <p class="mt-2 text-muted-foreground">{m.demo_hint()}</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => select("standby")}>
            {m.crafty_standby()}
          </Button>
          <Button variant="outline" onClick={() => select("ready")}>
            {m.demo_ready()}
          </Button>
          <Button variant="outline" onClick={() => select("boost")}>
            {m.heat_boost()}
          </Button>
          <Button variant="outline" onClick={() => select("superboost")}>
            {m.heat_superboost()}
          </Button>
          <Button variant="outline" onClick={() => select("charging")}>
            {m.device_isCharging()}
          </Button>
          <Button variant="outline" onClick={() => select("full")}>
            {m.crafty_captureFull()}
          </Button>
        </div>
      </details>
      <Button variant="outline" size="sm" onClick={() => void disconnect()}>
        {m.demo_exit()}
      </Button>
    </div>
  );
};
