import { afterEach, expect, it, vi } from "vitest";
import { createCraftyDemo } from "./demoDriver";
import type { CraftyUpdate } from "./driver";
import { isHeaterActive } from "./protocol";

afterEach(() => vi.useRealTimers());

it("simulates warmup and auto-off and stops emitting on disposal", async () => {
  vi.useFakeTimers();
  const { driver } = createCraftyDemo();
  let state: CraftyUpdate = {};
  const listener = vi.fn((update: CraftyUpdate) => {
    state = update;
  });
  driver.subscribe(listener);
  await driver.start();
  expect(state.currentTemp).toBe(23);
  await driver.setAutoOffCountdown(30);
  await driver.heaterOn();
  await vi.advanceTimersByTimeAsync(9_000);
  expect(state.currentTemp).toBe(185);
  expect(state.autoOffRemaining).toBe(30);
  await vi.advanceTimersByTimeAsync(30_000);
  expect(isHeaterActive(state.projectRegister ?? 0)).toBe(false);
  expect(state.autoOffRemaining).toBeNull();
  await driver.dispose();
  listener.mockClear();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(listener).not.toHaveBeenCalled();
});

it("labels simulated diagnostics and distinguishes charging from full", async () => {
  const { driver, setScenario } = createCraftyDemo();
  expect(driver.simulated).toBe(true);
  expect((await driver.captureBatteryRegisters())["0x83"]).toMatchObject({
    hex: "0x0000",
  });
  setScenario("charging");
  expect(await driver.captureBatteryRegisters()).toMatchObject({
    "0x73": { hex: "0x2000" },
    "0x63": { hex: "0x0000" },
    "0x83": { hex: "0x0001" },
  });
  setScenario("full");
  expect(await driver.captureBatteryRegisters()).toMatchObject({
    "0x73": { hex: "0x0000" },
    "0x63": { hex: "0x0050" },
    "0x83": { hex: "0x0001" },
  });
  await driver.dispose();
});
