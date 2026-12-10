import { Limits } from "./protocol";

export type GuidedCommand = "start" | "stop" | "target";
type Mode = "starting" | "running" | "boosting" | "boost" | "stopping";
type Notice =
  | "finished"
  | "failed"
  | "unconfirmed"
  | "restore"
  | "already-on"
  | "saving";

export interface GuidedView {
  mode?: Mode;
  notice?: Notice;
  remaining?: number;
  autoBoostWindow?: number;
  base?: number;
  boostTarget?: number;
}

export interface GuidedPort {
  read: () => Promise<{
    heating: boolean;
    target: number;
    nativeBoost?: boolean;
  }>;
  write: (
    command: GuidedCommand,
    valid: () => boolean,
    target?: number
  ) => Promise<void>;
  visible: () => boolean;
  atTarget: () => boolean;
  deviceRemaining?: () => number | null;
  report: (view: GuidedView) => void;
}

const COMMAND_TIMEOUT_MS = 3_500;
const WARMUP_LIMIT_MS = 120_000;
export const DEFAULT_AUTO_BOOST_SECONDS = 30;
export const MAX_AUTO_BOOST_SECONDS = 120;
export const isAutoBoostWindow = (seconds: number) =>
  Number.isInteger(seconds) &&
  seconds >= DEFAULT_AUTO_BOOST_SECONDS &&
  seconds <= MAX_AUTO_BOOST_SECONDS &&
  seconds % DEFAULT_AUTO_BOOST_SECONDS === 0;

const bounded = async <T>(operation: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("No device response")),
          COMMAND_TIMEOUT_MS
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Foreground-only workflow. Never overrides the device's own auto-off setting. */
export const createGuidedSession = (port: GuidedPort) => {
  type Run = {
    mode: Mode;
    deadline: number;
    countdownStarted: boolean;
    autoBoostWindow?: number;
    sawDeviceCountdown: boolean;
    offset: number;
    base?: number;
    boostTarget?: number;
    startIssued: boolean;
    boostIssued: boolean;
    timer?: ReturnType<typeof setInterval>;
  };
  let current: Run | undefined;
  let locked = false;
  const report = (run: Run) =>
    port.report({
      mode: run.mode,
      base: run.base,
      autoBoostWindow: run.mode === "running" ? run.autoBoostWindow : undefined,
      boostTarget: run.boostTarget,
      remaining: run.countdownStarted
        ? Math.max(0, Math.ceil((run.deadline - Date.now()) / 1000))
        : undefined,
    });
  const valid = (run: Run) =>
    current === run &&
    run.mode !== "stopping" &&
    port.visible() &&
    Date.now() < run.deadline;

  const stop = async (reason: Notice = "finished") => {
    const run = current;
    if (!run || run.mode === "stopping") return;
    run.mode = "stopping";
    clearInterval(run.timer);
    report(run);
    let notice = reason;
    if (run.startIssued) {
      let allowStop = true;
      try {
        await bounded(port.write("stop", () => allowStop));
        await delay(250);
        let actual = await bounded(port.read());
        if (actual.heating) {
          await delay(400);
          actual = await bounded(port.read());
        }
        if (actual.heating) throw new Error("Heater still on");
      } catch {
        notice = "unconfirmed";
        locked = true;
      } finally {
        // Do not fire a late command after the operation timed out.
        allowStop = false;
      }
    }

    // Never write a temperature if heater-off could not be confirmed.
    if (notice !== "unconfirmed" && run.boostIssued && run.base !== undefined) {
      let allowRestore = true;
      try {
        const actual = await bounded(port.read());
        if (actual.heating) {
          notice = "unconfirmed";
          locked = true;
        } else if (actual.target === run.boostTarget) {
          await bounded(port.write("target", () => allowRestore, run.base));
          if ((await bounded(port.read())).target !== run.base)
            notice = "restore";
        } else if (actual.target !== run.base) {
          notice = "restore";
        }
      } catch {
        notice = "restore";
      } finally {
        allowRestore = false;
      }
    }
    current = undefined;
    port.report({
      notice,
      ...(notice === "restore" || notice === "unconfirmed"
        ? { base: run.base }
        : {}),
    });
  };

  const applyBoost = async (automatic: boolean) => {
    const run = current;
    if (run?.mode !== "running" || !valid(run) || run.base == null) return;
    const target = Math.min(Limits.MAX_TEMP, run.base + run.offset);
    if (target <= run.base) return;
    run.autoBoostWindow = undefined;
    run.mode = "boosting";
    run.boostTarget = target;
    report(run);
    try {
      const actual = await bounded(port.read());
      if (!valid(run)) return;
      if (
        automatic &&
        actual.heating &&
        (actual.nativeBoost || actual.target !== run.base)
      ) {
        run.mode = "running";
        run.boostTarget = undefined;
        report(run);
        return;
      }
      if (!actual.heating || actual.nativeBoost || actual.target !== run.base) {
        await stop("failed");
        return;
      }
      run.boostIssued = true;
      await bounded(port.write("target", () => valid(run), target));
      const accepted = await bounded(port.read());
      if (!valid(run)) return;
      if (accepted.target !== target || !accepted.heating)
        throw new Error("Boost not accepted");
      run.mode = "boost";
      report(run);
    } catch {
      if (current === run) await stop("failed");
    }
  };

  const start = async (
    seconds: number,
    offset: number,
    autoBoostWindow?: number
  ) => {
    if (
      current ||
      locked ||
      !port.visible() ||
      !Number.isInteger(seconds) ||
      seconds < Limits.MIN_AUTO_OFF ||
      seconds > Limits.MAX_AUTO_OFF
    )
      return;
    const run: Run = {
      mode: "starting",
      deadline: Date.now() + WARMUP_LIMIT_MS,
      countdownStarted: false,
      autoBoostWindow:
        autoBoostWindow !== undefined &&
        isAutoBoostWindow(autoBoostWindow) &&
        seconds > autoBoostWindow &&
        offset > 0
          ? autoBoostWindow
          : undefined,
      sawDeviceCountdown: false,
      offset: Math.min(Limits.MAX_BOOST, Math.max(0, Math.round(offset))),
      startIssued: false,
      boostIssued: false,
    };
    current = run;
    report(run);
    run.timer = setInterval(() => {
      if (current !== run || run.mode === "stopping") return;
      if (!valid(run)) {
        void stop(
          port.visible() && !run.countdownStarted ? "failed" : "finished"
        );
        return;
      }
      if (
        !run.countdownStarted &&
        (run.mode === "running" || run.mode === "boost") &&
        port.atTarget()
      ) {
        // Match the device's timer: warm-up doesn't count. Never restart
        // this deadline when App Boost changes the target.
        run.countdownStarted = true;
        run.deadline = Date.now() + seconds * 1000;
      }
      const window = run.autoBoostWindow;
      if (
        run.countdownStarted &&
        window !== undefined &&
        run.mode === "running"
      ) {
        const device = port.deviceRemaining?.();
        if (device != null && device > window && device <= seconds)
          run.sawDeviceCountdown = true;
        const deviceInWindow =
          run.sawDeviceCountdown &&
          device != null &&
          device > 0 &&
          device <= window;
        if (run.deadline - Date.now() <= window * 1000 || deviceInWindow) {
          // One attempt only. Manual Boost uses the same path and disarms it.
          run.autoBoostWindow = undefined;
          void applyBoost(true);
        }
      }
      report(run);
    }, 250);
    try {
      const initial = await bounded(port.read());
      if (!valid(run)) return;
      if (initial.heating) {
        await stop("already-on");
        return;
      }
      if (
        !Number.isInteger(initial.target) ||
        initial.target < Limits.MIN_TEMP ||
        initial.target > Limits.MAX_TEMP
      ) {
        throw new Error("Invalid base temperature");
      }
      run.base = initial.target;
      run.startIssued = true;
      await bounded(port.write("start", () => valid(run)));
      await delay(300);
      let check = await bounded(port.read());
      if (!valid(run)) return;
      if (!check.heating) {
        await delay(450);
        check = await bounded(port.read());
      }
      if (!valid(run)) return;
      if (!check.heating) throw new Error("Heater did not start");
      run.mode = "running";
      report(run);
    } catch {
      if (current === run) await stop("failed");
    }
  };

  return { start, boost: () => applyBoost(false), stop };
};
