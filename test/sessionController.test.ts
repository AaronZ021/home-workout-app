import { describe, expect, test } from "vitest";
import type { WorkoutPlan } from "../src/types";
import { buildWorkoutPlan } from "../src/config/workoutPlans";
import { WorkoutSessionController } from "../src/engine/sessionController";

describe("session controller", () => {
  test("pauses when person is missing longer than threshold", () => {
    const plan = buildWorkoutPlan(10);
    const controller = new WorkoutSessionController(plan, "loose");

    controller.start(0);
    let events = controller.tick({ nowMs: 4_900, personPresent: false, repIncrement: 0 });
    expect(events.some((event) => event.type === "session_paused_no_person")).toBe(false);

    events = controller.tick({ nowMs: 5_100, personPresent: false, repIncrement: 0 });
    expect(events.some((event) => event.type === "session_paused_no_person")).toBe(true);
    expect(controller.getSnapshot().status).toBe("paused_no_person");
  });

  test("escalates from light to strong nudge under tight mode", () => {
    const plan = buildWorkoutPlan(10);
    const controller = new WorkoutSessionController(plan, "tight");

    controller.start(0);
    const events1 = controller.tick({ nowMs: 8_100, personPresent: true, repIncrement: 0 });
    expect(events1.some((event) => event.type === "light_nudge")).toBe(true);
    expect(events1.some((event) => event.type === "strong_nudge")).toBe(false);

    const events2 = controller.tick({ nowMs: 16_300, personPresent: true, repIncrement: 0 });
    expect(events2.some((event) => event.type === "strong_nudge")).toBe(true);
  });

  test("completes when slots end", () => {
    const tinyPlan: WorkoutPlan = {
      id: "10_min",
      name: "tiny",
      totalDurationSec: 1,
      slots: [{ kind: "action", action: "squat", durationSec: 1, label: "深蹲" }],
    };
    const controller = new WorkoutSessionController(tinyPlan, "loose");
    controller.start(0);
    const events = controller.tick({ nowMs: 1_200, personPresent: true, repIncrement: 0 });

    expect(events.some((event) => event.type === "session_completed")).toBe(true);
    expect(controller.getSnapshot().status).toBe("completed");
  });
});

