import { createEffect, createSignal, createStore, onCleanup } from "solid-js";
import type { AnalysisResult } from "../shared/analysis";
import { createDebouncedWriter } from "../shared/debouncedWriter";
import type { CraftyDriver, CraftyUpdate, CraftyValues } from "./driver";
import {
  createGuidedSession,
  DEFAULT_AUTO_BOOST_SECONDS,
  type GuidedView,
  isAutoBoostWindow,
} from "./guidedSession";
import {
  analyzeCrafty,
  clamp,
  hasBit,
  isHeaterActive,
  isSetpointReached,
  Limits,
  ProjectRegisterBit,
  StatusRegister2Bit,
  withBit,
} from "./protocol";

// Sliders and +/- buttons fire many changes; only the last one is written.
// Values held by the writer are not overwritten by incoming updates.
const WRITE_DEBOUNCE_MS = 300;
const IGNORE_UPDATES_AFTER_WRITE_MS = 1000;

type DebouncedField =
  | "targetTemp"
  | "boostTemp"
  | "ledBrightness"
  | "autoOffCountdown";

export interface CraftyState extends CraftyValues {
  loaded: boolean;
}

/**
 * Reactive state for a connected Crafty. Must be called inside a Solid owner
 * (component/provider); starts the driver and unsubscribes on cleanup.
 */
export const createCraftyStore = (
  driver: CraftyDriver,
  /** Told when the first reads fail, so the app can report it */
  onStartFailed?: (error: unknown) => void
) => {
  const [state, setState] = createStore<CraftyState>({
    loaded: false,
    targetTemp: 0,
    currentTemp: 0,
    boostTemp: 0,
    batteryLevel: 0,
    ledBrightness: 0,
    useHours: 0,
    projectRegister: 0,
    statusRegister2: 0,
    bleFirmwareVersion: null,
    useMinutes: null,
    autoOffCountdown: null,
    autoOffRemaining: null,
    systemStatus: null,
    akkuStatus: null,
    akkuStatus2: null,
  });

  const writer = createDebouncedWriter<DebouncedField>({
    debounceMs: WRITE_DEBOUNCE_MS,
    holdAfterWriteMs: IGNORE_UPDATES_AFTER_WRITE_MS,
  });

  const handleUpdate = (update: CraftyUpdate) => {
    const next: CraftyUpdate = { ...update };
    for (const field of Object.keys(next) as (keyof CraftyUpdate)[]) {
      if (writer.isHeld(field as DebouncedField)) delete next[field];
    }
    setState((draft) => {
      Object.assign(draft, next);
    });
  };

  const [guidedView, setGuidedView] = createSignal<GuidedView>({});
  const autoBoostEnabledKey = "crafty.autoBoostEnabled";
  const autoBoostDurationKey = "crafty.autoBoostSeconds";
  const readPreference = (key: string) => {
    if (driver.simulated) return null;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  const savePreference = (key: string, value: string) => {
    if (driver.simulated) return;
    try {
      localStorage.setItem(key, value);
    } catch {
      // In-memory preferences remain available.
    }
  };
  const [autoBoost, updateAutoBoost] = createSignal(
    () => readPreference(autoBoostEnabledKey) !== "false"
  );
  const setAutoBoost = (enabled: boolean) => {
    updateAutoBoost(enabled);
    savePreference(autoBoostEnabledKey, String(enabled));
  };
  const [autoBoostSeconds, setAutoBoostSeconds] = createSignal(() => {
    const saved = Number(readPreference(autoBoostDurationKey));
    return isAutoBoostWindow(saved) ? saved : DEFAULT_AUTO_BOOST_SECONDS;
  });
  const setAutoBoostWindow = (seconds: number) => {
    if (!isAutoBoostWindow(seconds)) return;
    setAutoBoostSeconds(seconds);
    guided.updateAutoBoost(seconds);
    savePreference(autoBoostDurationKey, String(seconds));
  };
  const [nextAutoOff, setNextAutoOff] = createSignal<number>();
  const writeAutoOff = (seconds: number) => {
    setState((draft) => {
      draft.autoOffCountdown = seconds;
    });
    writer.schedule("autoOffCountdown", () =>
      driver.setAutoOffCountdown(seconds)
    );
  };
  const writeOffset = (degrees: number) => {
    setState((draft) => {
      draft.boostTemp = degrees;
    });
    writer.schedule("boostTemp", () => driver.setBoostTemperature(degrees));
  };
  const saveAfterOff = (offset?: number) => {
    if (offset !== undefined) writeOffset(offset);
    const seconds = nextAutoOff();
    if (seconds === undefined) return;
    setNextAutoOff(undefined);
    writeAutoOff(seconds);
  };
  const guided = createGuidedSession({
    read: async () => {
      const result = await driver.readGuidedState();
      setState((draft) => {
        draft.targetTemp = result.target;
        draft.projectRegister = withBit(
          draft.projectRegister,
          ProjectRegisterBit.HEATER_ACTIVE,
          result.heating
        );
      });
      return result;
    },
    write: driver.guidedWrite,
    visible: () => !document.hidden || driver.simulated === true,
    atTarget: () =>
      isSetpointReached(state.statusRegister2) &&
      state.currentTemp >= state.targetTemp - 2,
    deviceRemaining: () => state.autoOffRemaining,
    report: setGuidedView,
    saveAfterOff,
  });
  const stopOnHide = () => {
    if (document.hidden && !driver.simulated) void guided.stop();
  };
  const stopOnExit = () => {
    void guided.stop();
  };
  document.addEventListener("visibilitychange", stopOnHide);
  window.addEventListener("pagehide", stopOnExit);
  createEffect(
    () => state.projectRegister,
    (flags) => {
      const heating = isHeaterActive(flags);
      const mode = guidedView().mode;
      const overlappingBoost =
        (mode === "boost" || mode === "boosting") &&
        !!(
          flags &
          (ProjectRegisterBit.BOOST_MODE | ProjectRegisterBit.SUPERBOOST_MODE)
        );
      if (!heating && !mode) saveAfterOff();
      if (
        overlappingBoost ||
        (!heating &&
          (mode === "running" || mode === "boost" || mode === "boosting"))
      ) {
        void guided.stop();
      }
    }
  );
  const validDeviceAutoOff = () =>
    state.autoOffCountdown !== null &&
    state.autoOffCountdown >= Limits.MIN_AUTO_OFF &&
    state.autoOffCountdown <= Limits.MAX_AUTO_OFF;
  const canAutoBoost = () =>
    state.loaded &&
    validDeviceAutoOff() &&
    (state.autoOffCountdown ?? 0) > autoBoostSeconds() &&
    state.boostTemp > 0 &&
    state.targetTemp < Limits.MAX_TEMP;
  const startGuided = () => {
    const seconds = state.autoOffCountdown;
    if (
      !state.loaded ||
      !driver.canGuide ||
      guidedView().mode ||
      isHeaterActive(state.projectRegister) ||
      !validDeviceAutoOff() ||
      seconds === null
    )
      return;
    if (
      writer.isHeld("targetTemp") ||
      writer.isHeld("boostTemp") ||
      writer.isHeld("autoOffCountdown")
    ) {
      setGuidedView({ notice: "saving" });
      return;
    }
    return guided.start(
      seconds,
      state.boostTemp,
      autoBoost() && canAutoBoost() ? autoBoostSeconds() : undefined
    );
  };

  // Subscribe before starting so the initial reads arrive
  const unsubscribe = driver.subscribe(handleUpdate);
  driver
    .start()
    .then(() =>
      setState((draft) => {
        draft.loaded = true;
      })
    )
    .catch((error) => {
      console.error("Crafty start failed:", error);
      onStartFailed?.(error);
    });

  onCleanup(() => {
    stopOnExit();
    document.removeEventListener("visibilitychange", stopOnHide);
    window.removeEventListener("pagehide", stopOnExit);
    unsubscribe();
    writer.dispose();
  });

  const logError = (action: string) => (error: unknown) =>
    console.error(`Crafty ${action} failed:`, error);

  // Show the change right away; the read-back confirms it
  const setStatusRegister2Bit = (bit: number, set: boolean, action: string) => {
    const value = withBit(state.statusRegister2, bit, set);
    setState((draft) => {
      draft.statusRegister2 = value;
    });
    return driver.setStatusRegister2(value).catch(logError(action));
  };

  const actions = {
    async captureBatteryDiagnostics(
      condition: "unplugged" | "plugged-in" | "full"
    ) {
      const snapshot = {
        condition,
        ...(driver.simulated ? { simulated: true } : {}),
        capturedAt: new Date().toISOString(),
        firmware: driver.firmwareVersion,
        bleFirmware: state.bleFirmwareVersion,
        batteryPercent: state.batteryLevel,
        heaterOn: isHeaterActive(state.projectRegister),
        projectRegister: state.projectRegister,
        statusRegister2: state.statusRegister2,
      };
      return { ...snapshot, registers: await driver.captureBatteryRegisters() };
    },
    /** Target temperature in °C */
    setTargetTemp(celsius: number) {
      if (guidedView().mode) return guided.editTemperatures({ base: celsius });
      const value = clamp(celsius, Limits.MIN_TEMP, Limits.MAX_TEMP);
      setState((draft) => {
        draft.targetTemp = value;
      });
      writer.schedule("targetTemp", () => driver.setTargetTemperature(value));
    },
    /** Boost offset in °C; target + boost must not exceed the maximum */
    setBoostTemp(celsius: number) {
      if (guidedView().mode)
        return guided.editTemperatures({ offset: celsius });
      const value = clamp(
        celsius,
        Limits.MIN_BOOST,
        Math.min(Limits.MAX_BOOST, Limits.MAX_TEMP - state.targetTemp)
      );
      writeOffset(value);
    },
    setLedBrightness(value: number) {
      const brightness = clamp(
        value,
        Limits.MIN_BRIGHTNESS,
        Limits.MAX_BRIGHTNESS
      );
      setState((draft) => {
        draft.ledBrightness = brightness;
      });
      writer.schedule("ledBrightness", () =>
        driver.setLedBrightness(brightness)
      );
    },
    setAutoOffCountdown(seconds: number) {
      const value = clamp(seconds, Limits.MIN_AUTO_OFF, Limits.MAX_AUTO_OFF);
      if (guidedView().mode || isHeaterActive(state.projectRegister)) {
        setNextAutoOff(value);
        guided.shorten(value);
        return;
      }
      setNextAutoOff(undefined);
      writeAutoOff(value);
    },
    toggleHeater() {
      if (guidedView().mode) return guided.stop();
      const turnOn = !isHeaterActive(state.projectRegister);
      // Show the new state right away; the project register notification
      // confirms it
      setState((draft) => {
        draft.projectRegister =
          draft.projectRegister ^ ProjectRegisterBit.HEATER_ACTIVE;
      });
      const command = turnOn ? driver.heaterOn() : driver.heaterOff();
      return command.catch(logError("heater toggle"));
    },
    factoryReset() {
      if (guidedView().mode) return;
      return driver.factoryReset().catch(logError("factory reset"));
    },
    setVibration(enabled: boolean) {
      return setStatusRegister2Bit(
        StatusRegister2Bit.DISABLE_VIBRATION,
        !enabled,
        "vibration"
      );
    },
    setChargeLed(enabled: boolean) {
      return setStatusRegister2Bit(
        StatusRegister2Bit.DISABLE_CHARGE_LED,
        !enabled,
        "charge LED"
      );
    },
    setPermanentBluetooth(enabled: boolean) {
      // "Permanent Bluetooth" maps directly to this bit
      return setStatusRegister2Bit(
        StatusRegister2Bit.ENABLE_AUTO_BLE_SHUTDOWN,
        enabled,
        "permanent bluetooth"
      );
    },
    /** Reads the registers and runs the self-check (not on old firmware) */
    async runAnalysis(): Promise<AnalysisResult> {
      await driver.readDiagnostics();
      return analyzeCrafty({
        projectRegister: state.projectRegister,
        statusRegister2: state.statusRegister2,
        akkuStatus: state.akkuStatus ?? 0,
        akkuStatus2: state.akkuStatus2 ?? 0,
        systemStatus: state.systemStatus ?? 0,
        ledBrightness: state.ledBrightness,
        serialNumber: driver.serialNumber,
        now: new Date(),
      });
    },
    /** Lets the device beep and blink; it stops by itself after ~30 s */
    findMyDevice() {
      if (derived.isFindMyActive()) return Promise.resolve();
      return setStatusRegister2Bit(
        StatusRegister2Bit.FIND_DEVICE,
        true,
        "find my device"
      );
    },
  };

  const derived = {
    isHeaterActive: () => isHeaterActive(state.projectRegister),
    isSetpointReached: () => isSetpointReached(state.statusRegister2),
    isVibrationOn: () =>
      !hasBit(state.statusRegister2, StatusRegister2Bit.DISABLE_VIBRATION),
    isChargeLedOn: () =>
      !hasBit(state.statusRegister2, StatusRegister2Bit.DISABLE_CHARGE_LED),
    isPermanentBluetooth: () =>
      hasBit(
        state.statusRegister2,
        StatusRegister2Bit.ENABLE_AUTO_BLE_SHUTDOWN
      ),
    isFindMyActive: () =>
      hasBit(state.statusRegister2, StatusRegister2Bit.FIND_DEVICE),
  };

  return {
    state,
    actions,
    derived,
    firmwareVersion: driver.firmwareVersion,
    isOldFirmware: driver.isOldFirmware,
    isCraftyPlus: driver.isCraftyPlus,
    guided: {
      view: guidedView,
      supported: driver.canGuide,
      hasAutoOff: validDeviceAutoOff,
      canStart: () =>
        state.loaded &&
        validDeviceAutoOff() &&
        !isHeaterActive(state.projectRegister) &&
        !guidedView().mode &&
        guidedView().notice !== "unconfirmed",
      canAutoBoost,
      autoBoost,
      setAutoBoost,
      autoBoostSeconds,
      nextAutoOff,
      setAutoBoostWindow,
      start: startGuided,
      boost: guided.boost,
      stop: guided.stop,
    },
    canRunDiagnostics: driver.canRunDiagnostics,
    canFactoryReset: driver.canFactoryReset,
  };
};

export type CraftyStore = ReturnType<typeof createCraftyStore>;
