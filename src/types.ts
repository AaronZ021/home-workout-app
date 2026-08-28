export type ActionId = "squat" | "jumping_jack" | "high_knees" | "push_up";
export type SlotKind = "action" | "rest";
export type SessionStatus = "ready" | "active" | "paused_no_person" | "completed";
export type Intensity = "loose" | "tight";
export type Sensitivity = "normal" | "high";

export interface WorkoutSlot {
  kind: SlotKind;
  action?: ActionId;
  durationSec: number;
  label: string;
}

export interface WorkoutPlan {
  id: "10_min" | "20_min";
  name: string;
  totalDurationSec: number;
  slots: WorkoutSlot[];
}

export interface DetectionThresholds {
  noRepMs: number;
  noPersonMs: number;
  consecutiveStagnationForStrong: number;
  ttsCooldownMs: number;
  maxPromptsPerMinute: number;
}

export interface LandmarkPoint {
  x: number;
  y: number;
  z: number;
  visibility: number;
}

export interface PoseFrame {
  timestampMs: number;
  landmarks: LandmarkPoint[];
  personPresent: boolean;
}

export interface SessionSnapshot {
  status: SessionStatus;
  plan: WorkoutPlan;
  currentSlotIndex: number;
  currentSlot?: WorkoutSlot;
  slotRemainingMs: number;
  elapsedMs: number;
  remainingMs: number;
  totalReps: number;
  repsByAction: Record<ActionId, number>;
}

export type SessionEvent =
  | { type: "session_started" }
  | { type: "session_paused_no_person" }
  | { type: "session_resumed" }
  | { type: "slot_changed"; slot: WorkoutSlot; slotIndex: number }
  | { type: "rep_counted"; action: ActionId; actionReps: number; totalReps: number; slotReps: number }
  | { type: "light_nudge"; reason: "stagnation" }
  | { type: "strong_nudge"; reason: "stagnation" }
  | { type: "progress_milestone"; minute: number; remainingSec: number }
  | { type: "session_completed" };

