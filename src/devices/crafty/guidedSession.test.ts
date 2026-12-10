import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createGuidedSession,
  type GuidedCommand,
  type GuidedView,
} from "./guidedSession";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const fixture = () => {
  let heating = false;
  let target = 185;
  let visible = true;
  let view: GuidedView = {};
  let allowStop = true;
  const writes: (GuidedCommand | number)[] = [];
  const run = createGuidedSession({
    read: async () => ({ heating, target }),
    write: async (command, valid, temperature) => {
      if (!valid()) throw new Error("Cancelled");
      if (command === "target" && temperature !== undefined) {
        target = temperature;
        writes.push(temperature);
      } else {
        if (command === "start") heating = true;
        if (command === "stop" && allowStop) heating = false;
        writes.push(command);
      }
    },
    visible: () => visible,
    report: (next) => {
      view = next;
    },
    atTarget: () => true,
  });
  return {
    run,
    writes,
    value: () => view,
    loseVisibility: () => {
      visible = false;
    },
    ignoreStop: () => {
      allowStop = false;
    },
  };
};

it("uses the configured offset in the final 30 seconds and restores base only after confirmed off", async () => {
  const { run, writes, value } = fixture();
  const started = run.start(60, true, 10);
  await vi.advanceTimersByTimeAsync(300);
  await started;
  expect(value().mode).toBe("running");
  await vi.advanceTimersByTimeAsync(29_700);
  expect(value().mode).toBe("boost");
  expect(writes).toEqual(["start", 195]);
  await vi.advanceTimersByTimeAsync(30_300);
  expect(writes).toEqual(["start", 195, "stop", 185]);
  expect(value().notice).toBe("finished");
});

it("tries to stop rather than boosting after the app is hidden", async () => {
  const { run, writes, value, loseVisibility } = fixture();
  const started = run.start(60, true, 10);
  await vi.advanceTimersByTimeAsync(300);
  await started;
  loseVisibility();
  await vi.advanceTimersByTimeAsync(500);
  expect(writes).toEqual(["start", "stop"]);
  expect(value().notice).toBe("finished");
});

it("does not restore a target or retry start when heater off is unconfirmed", async () => {
  const { run, writes, value, ignoreStop } = fixture();
  const started = run.start(60, false, 10);
  await vi.advanceTimersByTimeAsync(300);
  await started;
  await run.boost();
  ignoreStop();
  const ended = run.stop();
  await vi.advanceTimersByTimeAsync(700);
  await ended;
  expect(value().notice).toBe("unconfirmed");
  await run.start(60, true, 10);
  expect(writes).toEqual(["start", 195, "stop"]);
});

it("invalidates a queued start command when the user cancels", async () => {
  let queuedStart: (() => boolean) | undefined;
  let view: GuidedView = {};
  const run = createGuidedSession({
    read: async () => ({ heating: false, target: 185 }),
    write: async (command, valid) => {
      if (command === "start") {
        queuedStart = valid;
        await new Promise<void>(() => {});
      }
    },
    visible: () => true,
    atTarget: () => true,
    report: (next) => {
      view = next;
    },
  });
  const starting = run.start(60, true, 10);
  await vi.advanceTimersByTimeAsync(1);
  expect(queuedStart?.()).toBe(true);
  const stopped = run.stop();
  expect(queuedStart?.()).toBe(false);
  await vi.advanceTimersByTimeAsync(3500);
  await Promise.all([starting, stopped]);
  expect(view.notice).toBe("finished");
});
