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


describe("phone acceptance timing baseline", () => {
  test("pause freezes the timer and counts until explicit resume", () => {
    const controller = new WorkoutSessionController(buildWorkoutPlan(10), "loose");
    controller.start(0);
    controller.tick({ nowMs: 5100, personPresent: false, repIncrement: 0 });
    const paused = controller.getSnapshot();
    expect(paused.status).toBe("paused_no_person");
    expect(controller.tick({ nowMs: 15000, personPresent: true, repIncrement: 1 })).toEqual([]);
    expect(controller.getSnapshot()).toEqual(paused);
    expect(controller.resume(15000)).toEqual([{ type: "session_resumed" }]);
    controller.tick({ nowMs: 16000, personPresent: true, repIncrement: 1 });
    expect(controller.getSnapshot().elapsedMs).toBe(paused.elapsedMs + 1000);
    expect(controller.getSnapshot().totalReps).toBe(1);
  });

  test.each([10, 20] as const)("completes the full %i minute timeline", minutes => {
    const controller = new WorkoutSessionController(buildWorkoutPlan(minutes), "loose");
    controller.start(0);
    let completions = 0;
    for (let nowMs = 1000; nowMs <= minutes * 60000; nowMs += 1000) {
      completions += controller.tick({ nowMs, personPresent: true, repIncrement: 0 })
        .filter(event => event.type === "session_completed").length;
    }
    expect(completions).toBe(1);
    expect(controller.getSnapshot().remainingMs).toBe(0);
    expect(controller.getSnapshot().status).toBe("completed");
  });
});
