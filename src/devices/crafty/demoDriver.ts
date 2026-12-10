import type { BatteryProbe } from "./batteryProbe";
import type {
  CraftyDriver,
  CraftyUpdateListener,
  CraftyValues,
} from "./driver";
import {
  Limits,
  ProjectRegisterBit,
  StatusRegister2Bit,
  withBit,
} from "./protocol";

export type DemoScenario =
  | "standby"
  | "ready"
  | "boost"
  | "superboost"
  | "charging"
  | "full";

const defaults = (): CraftyValues => ({
  targetTemp: 185,
  currentTemp: 23,
  boostTemp: 10,
  batteryLevel: 72,
  ledBrightness: 70,
  useHours: 12,
  useMinutes: 34,
  projectRegister: 0,
  statusRegister2: 0,
  bleFirmwareVersion: "V1.2.3",
  autoOffCountdown: 60,
  autoOffRemaining: null,
  systemStatus: 0,
  akkuStatus: 0,
  akkuStatus2: 0,
});

const register = (word: number) => ({
  status: "ok" as const,
  hex: `0x${word.toString(16).padStart(4, "0")}`,
  bytes: [word & 255, word >> 8]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join(" "),
});

/** Implements the same driver contract without a browser Bluetooth object. */
export const createCraftyDemo = () => {
  let state = defaults();
  let pluggedIn = false;
  let ticks = 0;
  let findUntil = 0;
  let disposed = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const listeners = new Set<CraftyUpdateListener>();
  const emit = () => {
    if (disposed) return;
    for (const listener of listeners) listener({ ...state });
  };

  const heaterOn = () =>
    !!(state.projectRegister & ProjectRegisterBit.HEATER_ACTIVE);
  const target = () =>
    state.projectRegister & ProjectRegisterBit.SUPERBOOST_MODE
      ? Limits.MAX_TEMP
      : state.projectRegister & ProjectRegisterBit.BOOST_MODE
        ? Math.min(Limits.MAX_TEMP, state.targetTemp + state.boostTemp)
        : state.targetTemp;

  const ready = () =>
    !!(state.statusRegister2 & StatusRegister2Bit.SETPOINT_REACHED);
  const updateReady = () => {
    const reached = heaterOn() && state.currentTemp >= target();
    state.statusRegister2 = withBit(
      state.statusRegister2,
      StatusRegister2Bit.SETPOINT_REACHED,
      reached
    );
    state.autoOffRemaining = reached
      ? (state.autoOffRemaining ?? state.autoOffCountdown)
      : null;
  };

  const updateBatteryRegisters = () => {
    state.systemStatus = pluggedIn ? 1 : 0;
    state.akkuStatus = state.batteryLevel === 100 ? 0x0050 : 0;
    state.akkuStatus2 = pluggedIn && state.batteryLevel < 100 ? 0x2000 : 0;
  };

  const tick = () => {
    ticks += 1;
    const goal = heaterOn() ? target() : 23;
    const delta = goal - state.currentTemp;
    state.currentTemp +=
      Math.sign(delta) * Math.min(Math.abs(delta), delta > 0 ? 19 : 5);
    if (ready() && state.autoOffRemaining !== null) {
      state.autoOffRemaining -= 1;
      if (state.autoOffRemaining <= 0) state.projectRegister = 0;
    }
    updateReady();
    if (pluggedIn && ticks % 3 === 0) {
      state.batteryLevel = Math.min(100, state.batteryLevel + 1);
    } else if (!pluggedIn && heaterOn() && ticks % 12 === 0) {
      state.batteryLevel = Math.max(1, state.batteryLevel - 1);
    }
    if (findUntil && ticks >= findUntil) {
      findUntil = 0;
      state.statusRegister2 &= ~StatusRegister2Bit.FIND_DEVICE;
    }
    updateBatteryRegisters();
    emit();
  };

  const setScenario = (scenario: DemoScenario) => {
    if (disposed) return;
    pluggedIn = scenario === "charging" || scenario === "full";
    const heated =
      scenario === "ready" || scenario === "boost" || scenario === "superboost";
    state.projectRegister = heated ? ProjectRegisterBit.HEATER_ACTIVE : 0;
    if (scenario === "boost")
      state.projectRegister |= ProjectRegisterBit.BOOST_MODE;
    if (scenario === "superboost")
      state.projectRegister |= ProjectRegisterBit.SUPERBOOST_MODE;
    state.currentTemp = heated ? target() : 23;
    state.autoOffRemaining = null;
    if (scenario === "full") state.batteryLevel = 100;
    if (scenario === "charging" && state.batteryLevel === 100)
      state.batteryLevel = 72;
    updateReady();
    updateBatteryRegisters();
    emit();
  };

  const driver: CraftyDriver = {
    simulated: true,
    firmwareVersion: "V03.01",
    serialNumber: "",
    isOldFirmware: false,
    isCraftyPlus: true,
    canRunDiagnostics: true,
    canFactoryReset: true,
    canGuide: true,
    async guidedWrite(command, valid, target) {
      if (!valid() || disposed) throw new Error("Demo command cancelled");
      if (command === "start") await driver.heaterOn();
      else if (command === "stop") await driver.heaterOff();
      else if (target !== undefined) await driver.setTargetTemperature(target);
    },
    async readGuidedState() {
      return {
        heating: heaterOn(),
        target: state.targetTemp,
        nativeBoost: !!(
          state.projectRegister &
          (ProjectRegisterBit.BOOST_MODE | ProjectRegisterBit.SUPERBOOST_MODE)
        ),
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async start() {
      if (disposed) return;
      timer ??= setInterval(tick, 1000);
      emit();
    },
    async setTargetTemperature(celsius) {
      state.targetTemp = celsius;
      updateReady();
      emit();
    },
    async setBoostTemperature(celsius) {
      state.boostTemp = celsius;
      updateReady();
      emit();
    },
    async setLedBrightness(value) {
      state.ledBrightness = value;
      emit();
    },
    async setAutoOffCountdown(seconds) {
      state.autoOffCountdown = seconds;
      state.autoOffRemaining = ready() ? seconds : null;
      emit();
    },
    async setStatusRegister2(value) {
      state.statusRegister2 = value;
      if (value & StatusRegister2Bit.FIND_DEVICE) findUntil = ticks + 5;
      updateReady();
      emit();
    },
    async heaterOn() {
      pluggedIn = false;
      state.projectRegister = ProjectRegisterBit.HEATER_ACTIVE;
      updateReady();
      updateBatteryRegisters();
      emit();
    },
    async heaterOff() {
      state.projectRegister = 0;
      updateReady();
      emit();
    },
    async factoryReset() {
      state = defaults();
      pluggedIn = false;
      findUntil = 0;
      emit();
    },
    async readDiagnostics() {
      updateBatteryRegisters();
      emit();
    },
    async captureBatteryRegisters(): Promise<BatteryProbe> {
      updateBatteryRegisters();
      return {
        "0x73": register(state.akkuStatus2 ?? 0),
        "0x63": register(state.akkuStatus ?? 0),
        "0x83": register(state.systemStatus ?? 0),
      };
    },
    async dispose() {
      disposed = true;
      clearInterval(timer);
      listeners.clear();
    },
  };

  return { driver, setScenario };
};

export type CraftyDemo = ReturnType<typeof createCraftyDemo>;
