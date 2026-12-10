import { type RouteSectionProps, useNavigate } from "@solidjs/router";
import type { JSX } from "@solidjs/web";
import { type Component, createEffect, Show } from "solid-js";
import { BatteryChip } from "../components/BatteryChip";
import { DemoControls } from "../components/crafty/DemoControls";
import { Temperature } from "../components/crafty/Temperature";
import { DeviceShell } from "../components/DeviceShell";
import {
  RotateCcwClock as History,
  SlidersHorizontal,
  Thermometer,
} from "../components/icons";
import { m } from "../paraglide/messages";
import { useBluetooth } from "../provider/BluetoothProvider";
import { CraftyProvider, useCrafty } from "../provider/CraftyProvider";
import { DemoHistoryProvider } from "../provider/HistoryProvider";
import { LiveSessionProvider } from "../provider/LiveSessionProvider";
import { buildRoute } from "../routes";
import { ConnectionState } from "../utils/uuids";

export const CraftyView: Component = () => <Temperature />;

const CraftyBattery = () => {
  const { state } = useCrafty();
  const { craftyDemo } = useBluetooth();
  return (
    <BatteryChip
      level={state.loaded ? state.batteryLevel : undefined}
      charging={!!craftyDemo() && (state.akkuStatus2 ?? 0) === 0x2000}
    />
  );
};

const CraftyLiveSession = (props: { children: JSX.Element }) => {
  const { state, derived } = useCrafty();
  return (
    <LiveSessionProvider
      reading={() => ({
        current: state.currentTemp,
        target: state.targetTemp,
        heating: derived.isHeaterActive(),
        reached: derived.isHeaterActive() && derived.isSetpointReached(),
        ready: state.loaded,
        crafty: {
          offset: state.boostTemp,
          register: state.projectRegister,
          remaining: derived.isSetpointReached()
            ? state.autoOffRemaining
            : null,
        },
      })}
    >
      {props.children}
    </LiveSessionProvider>
  );
};

/** Wrapper for all Crafty routes: device store, header and tabs */
export const CraftyShell = (props: RouteSectionProps) => {
  const navigate = useNavigate();
  const { connectionState, deviceInfo } = useBluetooth();

  // Redirect to connect page if not connected (the provider renders nothing
  // without a connected device, so this must live outside of it)
  createEffect(connectionState, (state) => {
    if (
      state === ConnectionState.NOT_CONNECTED ||
      state === ConnectionState.RECONNECTING ||
      state === ConnectionState.CONNECTION_FAILED
    ) {
      navigate(buildRoute.root());
    }
  });

  const frame = () => (
    <CraftyProvider>
      <CraftyLiveSession>
        <DeviceShell
          headerTrailing={<CraftyBattery />}
          tabs={[
            {
              href: buildRoute.craftyRoot(),
              label: m.nav_control(),
              icon: Thermometer,
            },
            {
              href: buildRoute.craftyHistory(),
              label: m.nav_history(),
              icon: History,
            },
            {
              href: buildRoute.craftySettings(),
              label: m.settings_title(),
              icon: SlidersHorizontal,
            },
          ]}
        >
          <Show when={deviceInfo().demo}>
            <DemoControls />
          </Show>
          {props.children}
        </DeviceShell>
      </CraftyLiveSession>
    </CraftyProvider>
  );
  return (
    <Show when={deviceInfo().demo} fallback={frame()}>
      <DemoHistoryProvider>{frame()}</DemoHistoryProvider>
    </Show>
  );
};
