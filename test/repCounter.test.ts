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


describe("other exercise cycles", () => {
  test("counts a jumping jack only after opening then closing", () => {
    const engine = new RepCounterEngine(REP_PRESETS.normal);
    const closed = makeLandmarks();
    closed[0].y = 0.2;
    closed[11] = { x: 0.4, y: 0.3, z: 0, visibility: 1 };
    closed[12] = { x: 0.6, y: 0.3, z: 0, visibility: 1 };
    closed[27].x = 0.45;
    closed[28].x = 0.55;
    const open = structuredClone(closed);
    open[15].y = open[16].y = 0.1;
    open[27].x = 0.2;
    open[28].x = 0.8;
    expect(engine.process("jumping_jack", closed, 0)).toBe(0);
    expect(engine.process("jumping_jack", open, 500)).toBe(0);
    expect(engine.process("jumping_jack", open, 1000)).toBe(0);
    expect(engine.process("jumping_jack", closed, 1500)).toBe(1);
    expect(engine.process("jumping_jack", closed, 2000)).toBe(0);
  });

  test("counts each high-knee lift after returning both knees down", () => {
    const engine = new RepCounterEngine(REP_PRESETS.normal);
    const down = makeLandmarks();
    down[23].y = down[24].y = 0.4;
    down[25].y = down[26].y = 0.6;
    const left = structuredClone(down);
    left[25].y = 0.3;
    const right = structuredClone(down);
    right[26].y = 0.3;
    expect(engine.process("high_knees", down, 0)).toBe(0);
    expect(engine.process("high_knees", left, 500)).toBe(1);
    expect(engine.process("high_knees", left, 1000)).toBe(0);
    expect(engine.process("high_knees", down, 1500)).toBe(0);
    expect(engine.process("high_knees", right, 2000)).toBe(1);
  });

  test("counts a push-up after bending then straightening the elbows", () => {
    const engine = new RepCounterEngine(REP_PRESETS.normal);
    const up = makeLandmarks();
    for (const [shoulder, elbow, wrist, x] of [[11, 13, 15, 0.4], [12, 14, 16, 0.6]]) {
      up[shoulder] = { x, y: 0.3, z: 0, visibility: 1 };
      up[elbow] = { x, y: 0.5, z: 0, visibility: 1 };
      up[wrist] = { x, y: 0.7, z: 0, visibility: 1 };
    }
    const down = structuredClone(up);
    down[11] = { x: 0.2, y: 0.5, z: 0, visibility: 1 };
    down[12] = { x: 0.8, y: 0.5, z: 0, visibility: 1 };
    expect(engine.process("push_up", up, 0)).toBe(0);
    expect(engine.process("push_up", down, 500)).toBe(0);
    expect(engine.process("push_up", down, 1000)).toBe(0);
    expect(engine.process("push_up", up, 1500)).toBe(1);
    expect(engine.process("push_up", up, 2000)).toBe(0);
  });

  test("missing or low-visibility landmarks never count", () => {
    const engine = new RepCounterEngine(REP_PRESETS.normal);
    const hidden = makeLandmarks().map(point => ({ ...point, visibility: 0 }));
    for (const action of ["squat", "jumping_jack", "high_knees", "push_up"] as const) {
      expect(engine.process(action, [], 0)).toBe(0);
      expect(engine.process(action, hidden, 1000)).toBe(0);
      expect(engine.getActionReps(action)).toBe(0);
    }
  });
});
