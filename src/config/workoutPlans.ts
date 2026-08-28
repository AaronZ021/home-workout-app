import type { ActionId, WorkoutPlan, WorkoutSlot } from "../types";

const ACTION_LABEL: Record<ActionId, string> = {
  squat: "深蹲",
  jumping_jack: "开合跳",
  high_knees: "高抬腿",
  push_up: "俯卧撑",
};

function buildPair(action: ActionId, actionSec = 40, restSec = 20): WorkoutSlot[] {
  return [
    { kind: "action", action, durationSec: actionSec, label: ACTION_LABEL[action] },
    { kind: "rest", durationSec: restSec, label: "休息" },
  ];
}

export function getActionLabel(action: ActionId): string {
  return ACTION_LABEL[action];
}

export function buildWorkoutPlan(minutes: 10 | 20): WorkoutPlan {
  const baseOrder: ActionId[] = ["squat", "jumping_jack", "high_knees", "push_up"];
  const slots: WorkoutSlot[] = [];

  if (minutes === 10) {
    for (let round = 0; round < 2; round += 1) {
      for (const action of baseOrder) {
        slots.push(...buildPair(action));
      }
    }
    slots.push(...buildPair("high_knees"));
    slots.push(...buildPair("jumping_jack"));
  } else {
    for (let round = 0; round < 5; round += 1) {
      for (const action of baseOrder) {
        slots.push(...buildPair(action));
      }
    }
  }

  const totalDurationSec = slots.reduce((sum, slot) => sum + slot.durationSec, 0);
  return {
    id: minutes === 10 ? "10_min" : "20_min",
    name: `${minutes} 分钟固定课程`,
    totalDurationSec,
    slots,
  };
}

