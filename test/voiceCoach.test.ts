import { describe, expect, test } from "vitest";
import type { Speaker, VoicePromptId } from "../src/engine/voiceCoach";
import { VoiceCoach } from "../src/engine/voiceCoach";

class MockSpeaker implements Speaker {
  public lines: string[] = [];

  speak(promptId: VoicePromptId): boolean {
    this.lines.push(promptId);
    return true;
  }

  cancel(): void {
    this.lines.push("__cancel__");
  }

  warmup(): void {
    this.lines.push("__warmup__");
  }

  getEngineLabel(): string {
    return "mock-speaker";
  }
}

describe("voice coach gate", () => {
  test("enforces cooldown", () => {
    const speaker = new MockSpeaker();
    const coach = new VoiceCoach("loose", speaker);

    expect(coach.say({ id: "session_started", subtitle: "line-1" }, 0)).toBe(true);
    expect(coach.say({ id: "light_nudge", subtitle: "line-2" }, 20_000)).toBe(false);
    expect(coach.flush(24_000)).toBeNull();
    expect(coach.flush(26_000)?.id).toBe("light_nudge");
    expect(speaker.lines).toEqual(["session_started", "light_nudge"]);
  });

  test("enforces prompts-per-minute limit and queued flush", () => {
    const speaker = new MockSpeaker();
    const coach = new VoiceCoach("tight", speaker);
    expect(coach.say({ id: "session_started", subtitle: "line-1" }, 0)).toBe(true);
    expect(coach.say({ id: "slot_rest", subtitle: "line-2" }, 15_000)).toBe(true);
    expect(coach.say({ id: "slot_action_squat", subtitle: "line-3" }, 30_000)).toBe(true);
    expect(coach.say({ id: "light_nudge", subtitle: "line-4" }, 45_000)).toBe(true);
    expect(coach.say({ id: "strong_nudge", subtitle: "line-5" }, 60_000)).toBe(false);
    expect(coach.flush(61_000)?.id).toBe("strong_nudge");
    expect(speaker.lines).toEqual([
      "session_started",
      "slot_rest",
      "slot_action_squat",
      "light_nudge",
      "strong_nudge",
    ]);
  });

  test("force mode bypasses cooldown for status change prompts", () => {
    const speaker = new MockSpeaker();
    const coach = new VoiceCoach("tight", speaker);
    expect(coach.say({ id: "session_started", subtitle: "line-1" }, 0)).toBe(true);
    expect(coach.say({ id: "light_nudge", subtitle: "line-2" }, 5_000)).toBe(false);
    expect(coach.say({ id: "slot_rest", subtitle: "line-3" }, 5_500, { force: true })).toBe(true);
    expect(coach.hasPending()).toBe(false);
    expect(speaker.lines).toEqual(["session_started", "slot_rest"]);
  });

  test("ignores empty subtitle", () => {
    const speaker = new MockSpeaker();
    const coach = new VoiceCoach("tight", speaker);
    expect(coach.say({ id: "session_started", subtitle: "   " }, 0)).toBe(false);
    expect(speaker.lines).toEqual([]);
  });

  test("exposes engine label", () => {
    const speaker = new MockSpeaker();
    const coach = new VoiceCoach("tight", speaker);
    expect(coach.getEngineLabel()).toBe("mock-speaker");
  });
});

