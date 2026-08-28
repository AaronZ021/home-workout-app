import type { DetectionThresholds, Intensity } from "../types";

const THRESHOLDS: Record<Intensity, DetectionThresholds> = {
  loose: {
    noRepMs: 12_000,
    noPersonMs: 5_000,
    consecutiveStagnationForStrong: 3,
    ttsCooldownMs: 25_000,
    maxPromptsPerMinute: 4,
  },
  tight: {
    noRepMs: 8_000,
    noPersonMs: 3_000,
    consecutiveStagnationForStrong: 2,
    ttsCooldownMs: 15_000,
    maxPromptsPerMinute: 4,
  },
};

export function getThresholds(intensity: Intensity): DetectionThresholds {
  return THRESHOLDS[intensity];
}

