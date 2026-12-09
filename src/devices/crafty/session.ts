import { Limits, ProjectRegisterBit } from "./protocol";

export type CraftyMode =
  | "off"
  | "normal"
  | "boost"
  | "superboost"
  | "likely-boost";

export interface CraftyReading {
  time: number;
  heating: boolean;
  current?: number;
  target: number;
  offset: number;
  register: number;
  remaining: number | null;
}

export interface CraftySession {
  mode: CraftyMode;
  startedAt: number | null;
  sinceConnected: boolean;
  effectiveTarget: number | null;
  remaining: number | null;
  sawModeBit: boolean;
  sawBase: boolean;
  nearBoostSince: number | null;
  base: number;
  offset: number;
  sampledAt: number;
}

export const updateCraftySession = (
  previous: CraftySession | undefined,
  reading: CraftyReading
): CraftySession => {
  const { time, heating, current, target, offset, register, remaining } =
    reading;
  const directMode =
    register & ProjectRegisterBit.SUPERBOOST_MODE
      ? "superboost"
      : register & ProjectRegisterBit.BOOST_MODE
        ? "boost"
        : null;
  const sawModeBit =
    (previous?.sawModeBit ?? false) || (heating && directMode !== null);
  const sameTarget = previous?.base === target && previous.offset === offset;
  const continuous =
    previous !== undefined && time - previous.sampledAt <= 8_000;
  const carryTrend =
    heating && continuous && sameTarget && previous.startedAt !== null;
  const boostTarget = Math.min(Limits.MAX_TEMP, target + offset);
  const nearBase = current !== undefined && Math.abs(current - target) <= 2;
  const nearBoost =
    current !== undefined && Math.abs(current - boostTarget) <= 2;
  const sawBase = heating && (nearBase || (carryTrend && previous.sawBase));
  const nearBoostSince =
    heating && sawBase && boostTarget - target >= 5 && nearBoost
      ? ((carryTrend ? previous.nearBoostSince : null) ?? time)
      : null;
  const mode: CraftyMode = !heating
    ? "off"
    : (directMode ??
      (!sawModeBit && nearBoostSince !== null && time - nearBoostSince >= 8_000
        ? "likely-boost"
        : "normal"));

  return {
    mode,
    startedAt: heating ? (previous?.startedAt ?? time) : null,
    sinceConnected:
      heating && (previous?.sinceConnected ?? previous === undefined),
    effectiveTarget:
      mode === "superboost"
        ? null
        : mode === "boost" || mode === "likely-boost"
          ? boostTarget
          : target,
    remaining:
      heating &&
      remaining !== null &&
      remaining > 0 &&
      remaining <= Limits.MAX_AUTO_OFF
        ? remaining
        : null,
    sawModeBit,
    sawBase,
    nearBoostSince,
    base: target,
    offset,
    sampledAt: time,
  };
};
