import { describe, expect, test } from "vitest";
import { buildWorkoutPlan } from "../src/config/workoutPlans";

describe("workout plan defaults", () => {
  test("10 minute plan duration is 600s", () => {
    const plan = buildWorkoutPlan(10);
    expect(plan.totalDurationSec).toBe(600);
    expect(plan.slots.length).toBe(20);
  });

  test("20 minute plan duration is 1200s", () => {
    const plan = buildWorkoutPlan(20);
    expect(plan.totalDurationSec).toBe(1200);
    expect(plan.slots.length).toBe(40);
  });
});

