import { describe, expect, it } from "vitest";
import { ProjectRegisterBit } from "./protocol";
import {
  type CraftyReading,
  type CraftySession,
  updateCraftySession,
} from "./session";

const reading = (value: Partial<CraftyReading> = {}): CraftyReading => ({
  time: 0,
  heating: true,
  current: 184,
  target: 184,
  offset: 10,
  register: 0,
  remaining: 53,
  ...value,
});

describe("Crafty live session", () => {
  it("separates elapsed and changing auto-off times and marks a mid-run join", () => {
    const joined = updateCraftySession(undefined, reading({ time: 5000 }));
    expect(joined).toMatchObject({ startedAt: 5000, sinceConnected: true });
    const later = updateCraftySession(
      joined,
      reading({ time: 15000, remaining: 75 })
    );
    expect(later).toMatchObject({ startedAt: 5000, remaining: 75 });
    const off = updateCraftySession(
      later,
      reading({ time: 21000, heating: false })
    );
    expect(off).toMatchObject({
      mode: "off",
      startedAt: null,
      remaining: null,
    });
    const next = updateCraftySession(off, reading({ time: 23000 }));
    expect(next).toMatchObject({ startedAt: 23000, sinceConnected: false });
  });

  it("trusts device bits and doesn't confuse residual heat with active boost", () => {
    const boost = updateCraftySession(
      undefined,
      reading({ register: ProjectRegisterBit.BOOST_MODE })
    );
    expect(boost).toMatchObject({ mode: "boost", effectiveTarget: 194 });
    const normal = updateCraftySession(
      boost,
      reading({ time: 2000, current: 194 })
    );
    expect(normal.mode).toBe("normal");
    const superboost = updateCraftySession(
      normal,
      reading({ register: ProjectRegisterBit.SUPERBOOST_MODE })
    );
    expect(superboost).toMatchObject({
      mode: "superboost",
      effectiveTarget: null,
    });
    expect(
      updateCraftySession(superboost, reading({ heating: false, current: 194 }))
        .mode
    ).toBe("off");
  });

  it("needs a sustained plateau reached from the same base, not an isolated spike", () => {
    let current: CraftySession | undefined = updateCraftySession(
      undefined,
      reading()
    );
    current = updateCraftySession(
      current,
      reading({ time: 2000, current: 194 })
    );
    expect(current.mode).toBe("normal");
    current = updateCraftySession(
      current,
      reading({ time: 4000, current: 185 })
    );
    expect(current.mode).toBe("normal");
    for (let time = 6000; time <= 14000; time += 2000) {
      current = updateCraftySession(current, reading({ time, current: 194 }));
    }
    expect(current.mode).toBe("likely-boost");
    expect(
      updateCraftySession(
        current,
        reading({ time: 16000, target: 194, current: 194 })
      ).mode
    ).toBe("normal");
    expect(
      updateCraftySession(
        current,
        reading({ time: 16000, heating: false, current: 194 })
      ).mode
    ).toBe("off");
    expect(
      updateCraftySession(current, reading({ time: 30000, current: 194 })).mode
    ).toBe("normal");
  });
});
