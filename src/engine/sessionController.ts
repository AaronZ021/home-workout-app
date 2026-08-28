import { getThresholds } from "../config/thresholds";
import type {
  ActionId,
  Intensity,
  SessionEvent,
  SessionSnapshot,
  SessionStatus,
  WorkoutPlan,
} from "../types";

export interface TickInput {
  nowMs: number;
  personPresent: boolean;
  repIncrement: number;
}

export class WorkoutSessionController {
  private readonly plan: WorkoutPlan;
  private readonly thresholds;
  private status: SessionStatus = "ready";
  private currentSlotIndex = 0;
  private slotRemainingMs = 0;
  private elapsedMs = 0;
  private repsByAction: Record<ActionId, number> = {
    squat: 0,
    jumping_jack: 0,
    high_knees: 0,
    push_up: 0,
  };
  private totalReps = 0;
  private lastTickMs: number | null = null;
  private noPersonSinceMs: number | null = null;
  private nextStagnationAtMs: number | null = null;
  private consecutiveStagnation = 0;
  private lastMilestoneMinute = 0;
  private slotReps = 0;

  constructor(plan: WorkoutPlan, intensity: Intensity) {
    this.plan = plan;
    this.thresholds = getThresholds(intensity);
    const firstSlot = this.plan.slots[0];
    this.slotRemainingMs = firstSlot ? firstSlot.durationSec * 1000 : 0;
  }

  start(nowMs: number): SessionEvent[] {
    if (this.status !== "ready") {
      return [];
    }
    this.status = "active";
    this.lastTickMs = nowMs;
    this.enterSlot(nowMs);
    const current = this.plan.slots[this.currentSlotIndex];
    if (!current) {
      this.status = "completed";
      return [{ type: "session_completed" }];
    }
    return [
      { type: "session_started" },
      { type: "slot_changed", slot: current, slotIndex: this.currentSlotIndex },
    ];
  }

  resume(nowMs: number): SessionEvent[] {
    if (this.status !== "paused_no_person") {
      return [];
    }
    this.status = "active";
    this.lastTickMs = nowMs;
    this.noPersonSinceMs = null;
    return [{ type: "session_resumed" }];
  }

  tick(input: TickInput): SessionEvent[] {
    if (this.status !== "active" || this.lastTickMs === null) {
      return [];
    }

    const events: SessionEvent[] = [];
    const nowMs = input.nowMs;
    const deltaMs = Math.max(0, nowMs - this.lastTickMs);
    this.lastTickMs = nowMs;

    events.push(...this.advanceTimeline(deltaMs, nowMs));
    if (this.status !== "active") {
      return events;
    }

    const current = this.plan.slots[this.currentSlotIndex];
    if (current?.kind === "action" && input.personPresent && input.repIncrement > 0 && current.action) {
      for (let i = 0; i < input.repIncrement; i += 1) {
        this.repsByAction[current.action] += 1;
        this.totalReps += 1;
        this.slotReps += 1;
        events.push({
          type: "rep_counted",
          action: current.action,
          actionReps: this.repsByAction[current.action],
          totalReps: this.totalReps,
          slotReps: this.slotReps,
        });
      }
      this.consecutiveStagnation = 0;
      this.nextStagnationAtMs = nowMs + this.thresholds.noRepMs;
    }

    if (!input.personPresent) {
      if (this.noPersonSinceMs === null) {
        this.noPersonSinceMs = nowMs - deltaMs;
      }
      if (nowMs - this.noPersonSinceMs >= this.thresholds.noPersonMs) {
        this.status = "paused_no_person";
        events.push({ type: "session_paused_no_person" });
        return events;
      }
    } else {
      this.noPersonSinceMs = null;
      if (current?.kind === "action" && this.nextStagnationAtMs !== null && nowMs >= this.nextStagnationAtMs) {
        this.consecutiveStagnation += 1;
        if (this.consecutiveStagnation >= this.thresholds.consecutiveStagnationForStrong) {
          events.push({ type: "strong_nudge", reason: "stagnation" });
        } else {
          events.push({ type: "light_nudge", reason: "stagnation" });
        }
        this.nextStagnationAtMs = nowMs + this.thresholds.noRepMs;
      }
    }

    const minute = Math.floor(this.elapsedMs / 60_000);
    if (minute > this.lastMilestoneMinute && minute > 0) {
      for (let m = this.lastMilestoneMinute + 1; m <= minute; m += 1) {
        events.push({
          type: "progress_milestone",
          minute: m,
          remainingSec: Math.ceil(this.getRemainingMs() / 1000),
        });
      }
      this.lastMilestoneMinute = minute;
    }

    return events;
  }

  getSnapshot(): SessionSnapshot {
    return {
      status: this.status,
      plan: this.plan,
      currentSlotIndex: this.currentSlotIndex,
      currentSlot: this.plan.slots[this.currentSlotIndex],
      slotRemainingMs: this.slotRemainingMs,
      elapsedMs: this.elapsedMs,
      remainingMs: this.getRemainingMs(),
      totalReps: this.totalReps,
      repsByAction: { ...this.repsByAction },
    };
  }

  private getRemainingMs(): number {
    return Math.max(0, this.plan.totalDurationSec * 1000 - this.elapsedMs);
  }

  private enterSlot(nowMs: number): void {
    const current = this.plan.slots[this.currentSlotIndex];
    if (!current) {
      this.nextStagnationAtMs = null;
      return;
    }
    this.slotRemainingMs = current.durationSec * 1000;
    this.slotReps = 0;
    this.noPersonSinceMs = null;
    if (current.kind === "action") {
      this.nextStagnationAtMs = nowMs + this.thresholds.noRepMs;
      this.consecutiveStagnation = 0;
    } else {
      this.nextStagnationAtMs = null;
      this.consecutiveStagnation = 0;
    }
  }

  private advanceTimeline(deltaMs: number, nowMs: number): SessionEvent[] {
    const events: SessionEvent[] = [];
    let remainingDelta = deltaMs;

    while (remainingDelta > 0 && this.status === "active") {
      if (remainingDelta < this.slotRemainingMs) {
        this.slotRemainingMs -= remainingDelta;
        this.elapsedMs += remainingDelta;
        remainingDelta = 0;
        continue;
      }

      const consumed = this.slotRemainingMs;
      this.elapsedMs += consumed;
      remainingDelta -= consumed;
      this.currentSlotIndex += 1;

      if (this.currentSlotIndex >= this.plan.slots.length) {
        this.status = "completed";
        this.slotRemainingMs = 0;
        events.push({ type: "session_completed" });
        break;
      }

      this.enterSlot(nowMs);
      events.push({
        type: "slot_changed",
        slot: this.plan.slots[this.currentSlotIndex],
        slotIndex: this.currentSlotIndex,
      });
    }

    return events;
  }
}

