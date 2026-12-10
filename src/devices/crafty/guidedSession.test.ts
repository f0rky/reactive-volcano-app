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
  let atTarget = false;
  let deviceRemaining: number | null = null;
  let nativeBoost = false;
  const writes: (GuidedCommand | number)[] = [];
  const run = createGuidedSession({
    read: async () => ({ heating, target, nativeBoost }),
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
    atTarget: () => atTarget,
    deviceRemaining: () => deviceRemaining,
  });
  return {
    run,
    writes,
    value: () => view,
    reached: () => {
      atTarget = true;
    },
    deviceCountdown: (remaining: number) => {
      deviceRemaining = remaining;
    },
    physicalBoost: () => {
      nativeBoost = true;
    },
    loseVisibility: () => {
      visible = false;
    },
    ignoreStop: () => {
      allowStop = false;
    },
  };
};

it("starts auto-off after warm-up and Boost does not restart it", async () => {
  const { run, writes, value, reached } = fixture();
  const started = run.start(30, 10);
  await vi.advanceTimersByTimeAsync(300);
  await started;
  expect(value().mode).toBe("running");
  await vi.advanceTimersByTimeAsync(19_700);
  expect(value().remaining).toBeUndefined();
  expect(writes).toEqual(["start"]);
  reached();
  await vi.advanceTimersByTimeAsync(10_250);
  expect(value().remaining).toBe(20);
  await run.boost();
  expect(value().mode).toBe("boost");
  expect(value().remaining).toBe(20);
  expect(writes).toEqual(["start", 195]);
  await vi.advanceTimersByTimeAsync(20_300);
  expect(writes).toEqual(["start", 195, "stop", 185]);
  expect(value().notice).toBe("finished");
});

it("ends a run if it never reaches temperature", async () => {
  const { run, writes, value } = fixture();
  const started = run.start(60, 10);
  await vi.advanceTimersByTimeAsync(300);
  await started;
  await vi.advanceTimersByTimeAsync(120_000);
  expect(writes).toEqual(["start", "stop"]);
  expect(value().notice).toBe("failed");
});

it("tries to stop rather than boosting after the app is hidden", async () => {
  const { run, writes, value, loseVisibility } = fixture();
  const started = run.start(60, 10);
  await vi.advanceTimersByTimeAsync(300);
  await started;
  loseVisibility();
  await vi.advanceTimersByTimeAsync(500);
  expect(writes).toEqual(["start", "stop"]);
  expect(value().notice).toBe("finished");
});

it("does not restore a target or retry start when heater off is unconfirmed", async () => {
  const { run, writes, value, ignoreStop } = fixture();
  const started = run.start(60, 10);
  await vi.advanceTimersByTimeAsync(300);
  await started;
  await run.boost();
  ignoreStop();
  const ended = run.stop();
  await vi.advanceTimersByTimeAsync(700);
  await ended;
  expect(value().notice).toBe("unconfirmed");
  await run.start(60, 10);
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
  const starting = run.start(60, 10);
  await vi.advanceTimersByTimeAsync(1);
  expect(queuedStart?.()).toBe(true);
  const stopped = run.stop();
  expect(queuedStart?.()).toBe(false);
  await vi.advanceTimersByTimeAsync(3500);
  await Promise.all([starting, stopped]);
  expect(view.notice).toBe("finished");
});

it("boosts once at 4:30 of a five-minute run, then stops at 5:00", async () => {
  const { run, writes, value, reached } = fixture();
  const started = run.start(300, 10, 30);
  await vi.advanceTimersByTimeAsync(60_000);
  await started;
  expect(writes).toEqual(["start"]);
  expect(value().remaining).toBeUndefined();
  reached();
  await vi.advanceTimersByTimeAsync(270_249);
  expect(writes).toEqual(["start"]);
  expect(value().remaining).toBe(31);
  await vi.advanceTimersByTimeAsync(1);
  expect(writes).toEqual(["start", 195]);
  expect(value().remaining).toBe(30);
  expect(value().mode).toBe("boost");
  await run.boost();
  await vi.advanceTimersByTimeAsync(30_300);
  expect(writes).toEqual(["start", 195, "stop", 185]);
  expect(value().notice).toBe("finished");
});

it("uses an earlier device countdown without trusting a stale low reading at warm-up", async () => {
  const { run, writes, reached, deviceCountdown } = fixture();
  const started = run.start(300, 10, 30);
  reached();
  deviceCountdown(15);
  await vi.advanceTimersByTimeAsync(500);
  await started;
  expect(writes).toEqual(["start"]);
  deviceCountdown(31);
  await vi.advanceTimersByTimeAsync(250);
  expect(writes).toEqual(["start"]);
  deviceCountdown(30);
  await vi.advanceTimersByTimeAsync(250);
  expect(writes).toEqual(["start", 195]);
});

it.each(["off", "manual", "stopped", "hidden", "native", "short"] as const)(
  "does not add an automatic Boost when %s",
  async (scenario) => {
    const { run, writes, reached, physicalBoost, loseVisibility } = fixture();
    reached();
    const started = run.start(
      scenario === "short" ? 30 : 60,
      10,
      scenario === "off" ? undefined : 30
    );
    await vi.advanceTimersByTimeAsync(1000);
    await started;
    if (scenario === "manual") await run.boost();
    if (scenario === "native") physicalBoost();
    await vi.advanceTimersByTimeAsync(29_499);
    const stopping = scenario === "stopped" ? run.stop() : undefined;
    if (scenario === "hidden") loseVisibility();
    await vi.advanceTimersByTimeAsync(32_000);
    await stopping;
    expect(writes).toEqual(
      scenario === "manual" ? ["start", 195, "stop", 185] : ["start", "stop"]
    );
  }
);

it("begins a two-minute Boost at 3:00 and preserves the five-minute deadline", async () => {
  const { run, writes, value, reached } = fixture();
  const started = run.start(300, 10, 120);
  await vi.advanceTimersByTimeAsync(60_000);
  await started;
  reached();
  await vi.advanceTimersByTimeAsync(180_249);
  expect(writes).toEqual(["start"]);
  expect(value().remaining).toBe(121);
  await vi.advanceTimersByTimeAsync(1);
  expect(value().remaining).toBe(120);
  expect(writes).toEqual(["start", 195]);
  await vi.advanceTimersByTimeAsync(120_300);
  expect(value().notice).toBe("finished");
  expect(writes).toEqual(["start", 195, "stop", 185]);
});

it.each([120, 150, -30, 45])(
  "does not arm a 120-second run with an unsuitable Boost window of %d",
  async (window) => {
    const { run, writes, value, reached } = fixture();
    reached();
    const started = run.start(120, 10, window);
    await vi.advanceTimersByTimeAsync(1000);
    await started;
    expect(value().autoBoostWindow).toBeUndefined();
    await vi.advanceTimersByTimeAsync(121_000);
    expect(writes).toEqual(["start", "stop"]);
  }
);

it("edits the base and Boost offset during heating without resetting the timer", async () => {
  const { run, writes, reached, value } = fixture();
  reached();
  const started = run.start(60, 10);
  await vi.advanceTimersByTimeAsync(5_000);
  await started;
  const remaining = value().remaining;
  run.editTemperatures({ base: 187 });
  run.editTemperatures({ offset: 12 });
  expect(value().base).toBe(187);
  expect(value().offset).toBe(12);
  await vi.advanceTimersByTimeAsync(250);
  expect(writes).toEqual(["start", 187]);
  expect(value().remaining).toBeLessThanOrEqual(remaining ?? 0);
  await run.boost();
  expect(writes).toEqual(["start", 187, 199]);
  run.editTemperatures({ base: 190, offset: 11 });
  await vi.advanceTimersByTimeAsync(250);
  expect(value().mode).toBe("boost");
  expect(value().boostTarget).toBe(201);
  expect(value().remaining).toBeLessThan(60);
  const stopping = run.stop();
  await vi.advanceTimersByTimeAsync(300);
  await stopping;
  expect(writes).toEqual(["start", 187, 199, 201, "stop", 190]);
});

it("updates an armed Auto Boost window and shortens from the original start", async () => {
  const { run, writes, reached, value } = fixture();
  reached();
  const started = run.start(300, 10, 30);
  await vi.advanceTimersByTimeAsync(70_000);
  await started;
  run.updateAutoBoost(60);
  run.shorten(120);
  expect(value().remaining).toBe(51);
  run.shorten(240);
  expect(value().remaining).toBe(51);
  await vi.advanceTimersByTimeAsync(250);
  expect(value().mode).toBe("boost");
  expect(writes).toEqual(["start", 195]);
  await vi.advanceTimersByTimeAsync(51_000);
  expect(writes).toEqual(["start", 195, "stop", 185]);
});

it("cancels an edit queued before Stop and never restarts", async () => {
  const { run, writes, reached } = fixture();
  reached();
  const started = run.start(60, 10);
  await vi.advanceTimersByTimeAsync(1_000);
  await started;
  run.editTemperatures({ base: 200 });
  const stopping = run.stop();
  await vi.advanceTimersByTimeAsync(1_000);
  await stopping;
  expect(writes).toEqual(["start", "stop"]);
});
