import { clamp, Limits } from "./protocol";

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
  offset?: number;
  adjusting?: boolean;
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
  saveAfterOff?: (offset?: number) => void;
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
  type Temperatures = { base: number; offset: number };
  type Run = {
    mode: Mode;
    deadline: number;
    reachedAt?: number;
    seconds: number;
    autoBoostWindow?: number;
    sawDeviceCountdown: boolean;
    offset: number;
    originalOffset: number;
    edit?: Temperatures;
    applying?: Temperatures;
    pendingBoostTarget?: number;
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
      base: run.edit?.base ?? run.applying?.base ?? run.base,
      offset: run.edit?.offset ?? run.applying?.offset ?? run.offset,
      adjusting: Boolean(run.edit ?? run.applying),
      autoBoostWindow:
        run.mode === "running" &&
        run.autoBoostWindow !== undefined &&
        run.autoBoostWindow < run.seconds
          ? run.autoBoostWindow
          : undefined,
      boostTarget: run.boostTarget,
      remaining:
        run.reachedAt !== undefined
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
        } else if (
          actual.target === run.boostTarget ||
          actual.target === run.pendingBoostTarget
        ) {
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
    if (run.startIssued && notice !== "unconfirmed" && notice !== "restore")
      port.saveAfterOff?.(
        run.offset !== run.originalOffset ? run.offset : undefined
      );
    current = undefined;
    port.report({
      notice,
      ...(notice === "restore" || notice === "unconfirmed"
        ? { base: run.base }
        : {}),
    });
  };

  const editable = (run: Run) =>
    valid(run) && (run.mode === "running" || run.mode === "boost");

  const editTemperatures = (update: Partial<Temperatures>) => {
    const run = current;
    if (!run || !editable(run) || run.base === undefined) return;
    const base = clamp(
      Math.round(
        update.base ?? run.edit?.base ?? run.applying?.base ?? run.base
      ),
      Limits.MIN_TEMP,
      Limits.MAX_TEMP
    );
    const offset = clamp(
      Math.round(
        update.offset ?? run.edit?.offset ?? run.applying?.offset ?? run.offset
      ),
      Limits.MIN_BOOST,
      update.offset === undefined
        ? Limits.MAX_BOOST
        : Math.min(Limits.MAX_BOOST, Limits.MAX_TEMP - base)
    );
    run.edit = { base, offset };
    report(run);
  };

  const applyEdit = async (run: Run) => {
    const selected = run.edit;
    if (!selected || run.applying || !editable(run)) return;
    run.edit = undefined;
    run.applying = selected;
    const boosted = run.mode === "boost";
    const target = boosted
      ? Math.min(Limits.MAX_TEMP, selected.base + selected.offset)
      : selected.base;
    const previous = boosted ? run.boostTarget : run.base;
    try {
      if (target !== previous) {
        const actual = await bounded(port.read());
        if (!editable(run)) return;
        if (
          !actual.heating ||
          actual.target !== previous ||
          (boosted && actual.nativeBoost)
        )
          throw new Error("Crafty target changed outside the app");
        if (boosted) run.pendingBoostTarget = target;
        await bounded(port.write("target", () => editable(run), target));
        const confirmed = await bounded(port.read());
        if (!editable(run)) return;
        if (!confirmed.heating || confirmed.target !== target)
          throw new Error("Crafty did not accept the temperature");
      }
      run.base = selected.base;
      run.offset = selected.offset;
      if (boosted) {
        if (target > selected.base) {
          run.boostTarget = target;
        } else {
          run.boostTarget = undefined;
          run.boostIssued = false;
          run.mode = "running";
        }
      }
      run.pendingBoostTarget = undefined;
    } catch {
      if (current === run) await stop("failed");
    } finally {
      run.applying = undefined;
      if (current === run && run.mode !== "stopping") report(run);
    }
  };

  const shorten = (seconds: number) => {
    const run = current;
    if (
      !run ||
      !valid(run) ||
      !Number.isInteger(seconds) ||
      seconds < Limits.MIN_AUTO_OFF ||
      seconds >= run.seconds
    )
      return;
    run.seconds = seconds;
    if (run.reachedAt !== undefined) {
      // Keep the original start time. Extending or restarting is not safe
      // because the device maintains its own independent countdown.
      run.deadline = Math.min(run.deadline, run.reachedAt + seconds * 1000);
      if (Date.now() >= run.deadline) {
        void stop();
        return;
      }
    }
    report(run);
  };

  const updateAutoBoost = (seconds: number) => {
    const run = current;
    if (
      !run ||
      !valid(run) ||
      run.autoBoostWindow === undefined ||
      !isAutoBoostWindow(seconds)
    )
      return;
    run.autoBoostWindow = seconds;
    run.sawDeviceCountdown = false;
    report(run);
  };

  const applyBoost = async (automatic: boolean) => {
    const run = current;
    if (
      run?.mode !== "running" ||
      !valid(run) ||
      run.base == null ||
      run.edit ||
      run.applying
    )
      return;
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
      seconds,
      autoBoostWindow:
        autoBoostWindow !== undefined &&
        isAutoBoostWindow(autoBoostWindow) &&
        seconds > autoBoostWindow &&
        offset > 0
          ? autoBoostWindow
          : undefined,
      sawDeviceCountdown: false,
      offset: clamp(Math.round(offset), Limits.MIN_BOOST, Limits.MAX_BOOST),
      originalOffset: clamp(
        Math.round(offset),
        Limits.MIN_BOOST,
        Limits.MAX_BOOST
      ),
      startIssued: false,
      boostIssued: false,
    };
    current = run;
    report(run);
    run.timer = setInterval(() => {
      if (current !== run || run.mode === "stopping") return;
      if (!valid(run)) {
        void stop(
          port.visible() && run.reachedAt === undefined ? "failed" : "finished"
        );
        return;
      }
      if (run.edit && !run.applying) void applyEdit(run);
      if (
        run.reachedAt === undefined &&
        !run.edit &&
        !run.applying &&
        (run.mode === "running" || run.mode === "boost") &&
        port.atTarget()
      ) {
        // Match the device's timer: warm-up doesn't count. Never restart
        // this deadline when App Boost changes the target.
        run.reachedAt = Date.now();
        run.deadline = run.reachedAt + run.seconds * 1000;
      }
      const window = run.autoBoostWindow;
      if (
        run.reachedAt !== undefined &&
        !run.edit &&
        !run.applying &&
        window !== undefined &&
        window < run.seconds &&
        run.mode === "running"
      ) {
        const device = port.deviceRemaining?.();
        if (device != null && device > window && device <= run.seconds)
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

  return {
    start,
    boost: () => applyBoost(false),
    stop,
    editTemperatures,
    shorten,
    updateAutoBoost,
  };
};
