import type { ActionId, LandmarkPoint, Sensitivity } from "../types";
import { angleAt, mean } from "./math";

export interface RepThresholds {
  minRepGapMs: number;
  visibilityMin: number;
  squat: { downAngle: number; upAngle: number };
  pushUp: { downAngle: number; upAngle: number };
  jumpingJack: { feetOpenRatio: number; feetClosedRatio: number };
  highKnees: { kneeOffset: number };
}

export const REP_PRESETS: Record<Sensitivity, RepThresholds> = {
  normal: {
    minRepGapMs: 420,
    visibilityMin: 0.15,
    squat: { downAngle: 100, upAngle: 155 },
    pushUp: { downAngle: 95, upAngle: 155 },
    jumpingJack: { feetOpenRatio: 1.6, feetClosedRatio: 1.25 },
    highKnees: { kneeOffset: -0.02 },
  },
  high: {
    minRepGapMs: 350,
    visibilityMin: 0.1,
    squat: { downAngle: 115, upAngle: 140 },
    pushUp: { downAngle: 110, upAngle: 140 },
    jumpingJack: { feetOpenRatio: 1.3, feetClosedRatio: 1.35 },
    highKnees: { kneeOffset: 0.02 },
  },
};

interface RepState {
  phase: string;
  reps: number;
  lastRepMs: number;
}

const KEYPOINT = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

function getPoint(landmarks: LandmarkPoint[], idx: number, visMin: number): LandmarkPoint | null {
  const point = landmarks[idx];
  if (!point) {
    return null;
  }
  if (point.visibility < visMin) {
    return null;
  }
  return point;
}

export class RepCounterEngine {
  private readonly th: RepThresholds;
  private readonly states: Record<ActionId, RepState> = {
    squat: { phase: "up", reps: 0, lastRepMs: -Infinity },
    jumping_jack: { phase: "closed", reps: 0, lastRepMs: -Infinity },
    high_knees: { phase: "down", reps: 0, lastRepMs: -Infinity },
    push_up: { phase: "up", reps: 0, lastRepMs: -Infinity },
  };

  constructor(thresholds: RepThresholds) {
    this.th = thresholds;
  }

  private canCount(state: RepState, nowMs: number): boolean {
    return nowMs - state.lastRepMs > this.th.minRepGapMs;
  }

  getActionReps(action: ActionId): number {
    return this.states[action].reps;
  }

  process(action: ActionId, landmarks: LandmarkPoint[], nowMs: number): number {
    switch (action) {
      case "squat":
        return this.processSquat(landmarks, nowMs);
      case "jumping_jack":
        return this.processJumpingJack(landmarks, nowMs);
      case "high_knees":
        return this.processHighKnees(landmarks, nowMs);
      case "push_up":
        return this.processPushUp(landmarks, nowMs);
      default:
        return 0;
    }
  }

  private processSquat(landmarks: LandmarkPoint[], nowMs: number): number {
    const v = this.th.visibilityMin;
    const lh = getPoint(landmarks, KEYPOINT.leftHip, v);
    const lk = getPoint(landmarks, KEYPOINT.leftKnee, v);
    const la = getPoint(landmarks, KEYPOINT.leftAnkle, v);
    const rh = getPoint(landmarks, KEYPOINT.rightHip, v);
    const rk = getPoint(landmarks, KEYPOINT.rightKnee, v);
    const ra = getPoint(landmarks, KEYPOINT.rightAnkle, v);
    if (!lh || !lk || !la || !rh || !rk || !ra) {
      return 0;
    }

    const kneeAngle = mean([angleAt(lh, lk, la), angleAt(rh, rk, ra)]);
    const state = this.states.squat;

    if (state.phase === "up" && kneeAngle < this.th.squat.downAngle) {
      state.phase = "down";
      return 0;
    }

    if (state.phase === "down" && kneeAngle > this.th.squat.upAngle && this.canCount(state, nowMs)) {
      state.phase = "up";
      state.reps += 1;
      state.lastRepMs = nowMs;
      return 1;
    }

    return 0;
  }

  private processJumpingJack(landmarks: LandmarkPoint[], nowMs: number): number {
    const v = this.th.visibilityMin;
    const lw = getPoint(landmarks, KEYPOINT.leftWrist, v);
    const rw = getPoint(landmarks, KEYPOINT.rightWrist, v);
    const nose = getPoint(landmarks, KEYPOINT.nose, v);
    const ls = getPoint(landmarks, KEYPOINT.leftShoulder, v);
    const rs = getPoint(landmarks, KEYPOINT.rightShoulder, v);
    const la = getPoint(landmarks, KEYPOINT.leftAnkle, v);
    const ra = getPoint(landmarks, KEYPOINT.rightAnkle, v);
    if (!lw || !rw || !nose || !ls || !rs || !la || !ra) {
      return 0;
    }

    const shoulderWidth = Math.abs(ls.x - rs.x);
    if (shoulderWidth < 0.01) {
      return 0;
    }

    const feetRatio = Math.abs(la.x - ra.x) / shoulderWidth;
    const armsUp = lw.y < nose.y && rw.y < nose.y;
    const armsDown = lw.y > ls.y && rw.y > rs.y;
    const isOpen = armsUp && feetRatio > this.th.jumpingJack.feetOpenRatio;
    const isClosed = armsDown && feetRatio < this.th.jumpingJack.feetClosedRatio;

    const state = this.states.jumping_jack;
    if (state.phase === "closed" && isOpen) {
      state.phase = "open";
      return 0;
    }

    if (state.phase === "open" && isClosed && this.canCount(state, nowMs)) {
      state.phase = "closed";
      state.reps += 1;
      state.lastRepMs = nowMs;
      return 1;
    }
    return 0;
  }

  private processHighKnees(landmarks: LandmarkPoint[], nowMs: number): number {
    const v = this.th.visibilityMin;
    const lh = getPoint(landmarks, KEYPOINT.leftHip, v);
    const rh = getPoint(landmarks, KEYPOINT.rightHip, v);
    const lk = getPoint(landmarks, KEYPOINT.leftKnee, v);
    const rk = getPoint(landmarks, KEYPOINT.rightKnee, v);
    if (!lh || !rh || !lk || !rk) {
      return 0;
    }

    const offset = this.th.highKnees.kneeOffset;
    const leftUp = lk.y < lh.y + offset;
    const rightUp = rk.y < rh.y + offset;
    const down = !leftUp && !rightUp;

    const state = this.states.high_knees;
    if (state.phase === "down" && (leftUp || rightUp) && this.canCount(state, nowMs)) {
      state.phase = "up";
      state.reps += 1;
      state.lastRepMs = nowMs;
      return 1;
    }

    if (state.phase === "up" && down) {
      state.phase = "down";
    }
    return 0;
  }

  private processPushUp(landmarks: LandmarkPoint[], nowMs: number): number {
    const v = this.th.visibilityMin;
    const ls = getPoint(landmarks, KEYPOINT.leftShoulder, v);
    const rs = getPoint(landmarks, KEYPOINT.rightShoulder, v);
    const le = getPoint(landmarks, KEYPOINT.leftElbow, v);
    const re = getPoint(landmarks, KEYPOINT.rightElbow, v);
    const lw = getPoint(landmarks, KEYPOINT.leftWrist, v);
    const rw = getPoint(landmarks, KEYPOINT.rightWrist, v);
    if (!ls || !rs || !le || !re || !lw || !rw) {
      return 0;
    }

    const elbowAngle = mean([angleAt(ls, le, lw), angleAt(rs, re, rw)]);
    const state = this.states.push_up;

    if (state.phase === "up" && elbowAngle < this.th.pushUp.downAngle) {
      state.phase = "down";
      return 0;
    }

    if (state.phase === "down" && elbowAngle > this.th.pushUp.upAngle && this.canCount(state, nowMs)) {
      state.phase = "up";
      state.reps += 1;
      state.lastRepMs = nowMs;
      return 1;
    }
    return 0;
  }
}

