import type PQueue from "p-queue";
import { CraftyCharacteristicUUIDs as UUID } from "../../utils/uuids";
import { parseUint16 } from "./protocol";

export const BATTERY_PROBE_TIMEOUT_MS = 3_000;

type ProbeResult =
  | { status: "ok"; hex: string; bytes: string }
  | { status: "unavailable" | "timed-out" | "skipped" };

export type BatteryProbe = Record<"0x73" | "0x63" | "0x83", ProbeResult>;

const registerUUIDs = [
  ["0x73", UUID.akkuStatusCharacteristic2],
  ["0x63", UUID.akkuStatusCharacteristic],
  ["0x83", UUID.systemStatusCharacteristic],
] as const;

const hex = (value: number, digits: number) =>
  value.toString(16).padStart(digits, "0");

/** A one-shot, read-only diagnostic. Never part of connection or polling. */
export const createBatteryProbe = (
  service: BluetoothRemoteGATTService,
  queue: PQueue,
  skipSystemStatus: boolean
) => {
  let timedOut = false;
  return async (): Promise<BatteryProbe> => {
    const result: BatteryProbe = {
      "0x73": { status: "skipped" },
      "0x63": { status: "skipped" },
      "0x83": { status: "skipped" },
    };
    if (timedOut) return result;
    await queue.add(async () => {
      for (const [id, uuid] of registerUUIDs) {
        if (timedOut) break;
        // The system status lookup has hung in Bluefy before. Use only the
        // alternate battery registers there; retain the desktop reference.
        if (id === "0x83" && skipSystemStatus) continue;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let expired = false;
        try {
          const value = await Promise.race([
            (async () => {
              const characteristic = await service.getCharacteristic(uuid);
              // Do not start a late native read if discovery has timed out.
              if (expired) return undefined;
              return characteristic.readValue();
            })(),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => {
                expired = true;
                reject(new Error("Battery diagnostic timed out"));
              }, BATTERY_PROBE_TIMEOUT_MS);
            }),
          ]);
          if (!value || value.byteLength < 2) {
            result[id] = { status: "unavailable" };
            continue;
          }
          const bytes = new Uint8Array(
            value.buffer,
            value.byteOffset,
            value.byteLength
          );
          result[id] = {
            status: "ok",
            hex: `0x${hex(parseUint16(value), 4)}`,
            bytes: Array.from(bytes, (byte) => hex(byte, 2)).join(" "),
          };
        } catch {
          result[id] = { status: expired ? "timed-out" : "unavailable" };
          // A JS timeout cannot cancel the outstanding native operation.
          // Stop this probe and don't attempt it again on this connection.
          timedOut = expired;
        } finally {
          clearTimeout(timer);
        }
      }
    });
    return result;
  };
};
