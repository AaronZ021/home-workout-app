import { describe, expect, test } from "vitest";
import { RepCounterEngine, REP_PRESETS } from "../src/engine/repCounter";
import type { LandmarkPoint } from "../src/types";

function makeLandmarks(): LandmarkPoint[] {
  return Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 1,
  }));
}

describe("rep counter", () => {
  test("counts a squat when down then up", () => {
    const engine = new RepCounterEngine(REP_PRESETS.normal);
    const up = makeLandmarks();
    up[23] = { x: 0.4, y: 0.4, z: 0, visibility: 1 };
    up[25] = { x: 0.4, y: 0.6, z: 0, visibility: 1 };
    up[27] = { x: 0.4, y: 0.8, z: 0, visibility: 1 };
    up[24] = { x: 0.6, y: 0.4, z: 0, visibility: 1 };
    up[26] = { x: 0.6, y: 0.6, z: 0, visibility: 1 };
    up[28] = { x: 0.6, y: 0.8, z: 0, visibility: 1 };

    const down = makeLandmarks();
    down[23] = { x: 0.5, y: 0.6, z: 0, visibility: 1 };
    down[25] = { x: 0.4, y: 0.6, z: 0, visibility: 1 };
    down[27] = { x: 0.4, y: 0.8, z: 0, visibility: 1 };
    down[24] = { x: 0.5, y: 0.6, z: 0, visibility: 1 };
    down[26] = { x: 0.6, y: 0.6, z: 0, visibility: 1 };
    down[28] = { x: 0.6, y: 0.8, z: 0, visibility: 1 };

    expect(engine.process("squat", up, 0)).toBe(0);
    expect(engine.process("squat", down, 500)).toBe(0);
    expect(engine.process("squat", up, 1_000)).toBe(1);
  });
});

