import { getThresholds } from "../config/thresholds";
import type { Intensity, SessionEvent, SessionSnapshot } from "../types";

export type VoicePromptId =
  | "session_started"
  | "session_resumed"
  | "session_paused_no_person"
  | "slot_rest"
  | "slot_action_squat"
  | "slot_action_jumping_jack"
  | "slot_action_high_knees"
  | "slot_action_push_up"
  | "light_nudge"
  | "strong_nudge"
  | "progress_milestone"
  | "session_completed"
  | "rep_milestone"
  | "slot_rep_milestone";

export interface VoicePrompt {
  id: VoicePromptId;
  subtitle: string;
}

export interface SayOptions {
  force?: boolean;
}

const AUDIO_PATHS: Record<VoicePromptId, string> = {
  session_started: "/audio/edge-tts/session_started.mp3",
  session_resumed: "/audio/edge-tts/session_resumed.mp3",
  session_paused_no_person: "/audio/edge-tts/session_paused_no_person.mp3",
  slot_rest: "/audio/edge-tts/slot_rest.mp3",
  slot_action_squat: "/audio/edge-tts/slot_action_squat.mp3",
  slot_action_jumping_jack: "/audio/edge-tts/slot_action_jumping_jack.mp3",
  slot_action_high_knees: "/audio/edge-tts/slot_action_high_knees.mp3",
  slot_action_push_up: "/audio/edge-tts/slot_action_push_up.mp3",
  light_nudge: "/audio/edge-tts/light_nudge.mp3",
  strong_nudge: "/audio/edge-tts/strong_nudge.mp3",
  progress_milestone: "/audio/edge-tts/progress_milestone.mp3",
  session_completed: "/audio/edge-tts/session_completed.mp3",
  rep_milestone: "/audio/edge-tts/rep_milestone.mp3",
  slot_rep_milestone: "/audio/edge-tts/slot_rep_milestone.mp3",
};

export interface Speaker {
  speak(promptId: VoicePromptId): boolean;
  cancel(): void;
  warmup(): void;
  getEngineLabel(): string;
}

export class EdgeAudioSpeaker implements Speaker {
  private readonly cache: Map<VoicePromptId, HTMLAudioElement> = new Map();
  private activeAudio: HTMLAudioElement | null = null;
  private unlocked = false;

  constructor() {
    if (typeof window === "undefined" || import.meta.env.VITE_VOICE_ASSETS !== "true") {
      return;
    }
    for (const promptId of Object.keys(AUDIO_PATHS) as VoicePromptId[]) {
      const audio = new Audio(import.meta.env.BASE_URL + AUDIO_PATHS[promptId].slice(1));
      audio.preload = "auto";
      this.cache.set(promptId, audio);
    }
  }

  speak(promptId: VoicePromptId): boolean {
    if (typeof window === "undefined") {
      return false;
    }

    const base = this.cache.get(promptId);
    if (!base) {
      return false;
    }

    if (this.activeAudio) {
      this.activeAudio.pause();
      this.activeAudio.currentTime = 0;
    }

    // Clone for replay from start without sharing state with preload instance.
    const audio = base.cloneNode(true) as HTMLAudioElement;
    audio.preload = "auto";
    audio.volume = 1.0;
    this.activeAudio = audio;
    audio.addEventListener(
      "ended",
      () => {
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
      },
      { once: true },
    );

    void audio.play().catch(() => {
      if (this.activeAudio === audio) {
        this.activeAudio = null;
      }
    });
    return true;
  }

  cancel(): void {
    this.activeAudio?.pause();
    this.activeAudio = null;
  }

  warmup(): void {
    if (this.unlocked || typeof window === "undefined") {
      return;
    }

    const base = this.cache.get("session_started");
    if (!base) {
      return;
    }

    const probe = base.cloneNode(true) as HTMLAudioElement;
    probe.muted = true;
    void probe
      .play()
      .then(() => {
        probe.pause();
        probe.currentTime = 0;
        this.unlocked = true;
      })
      .catch(() => {
        // Keep unlocked=false; next user interaction can retry.
      });
  }

  getEngineLabel(): string {
    return this.cache.size ? "Edge TTS (local audio)" : "字幕模式（未安装语音音频）";
  }
}

export class VoiceCoach {
  private readonly thresholds;
  private readonly speaker: Speaker;
  private readonly historyMs: number[] = [];
  private lastSpokenMs = -Infinity;
  private pending: VoicePrompt | null = null;

  constructor(intensity: Intensity, speaker: Speaker = new EdgeAudioSpeaker()) {
    this.thresholds = getThresholds(intensity);
    this.speaker = speaker;
  }

  warmup(): void {
    this.speaker.warmup();
  }

  getEngineLabel(): string {
    return this.speaker.getEngineLabel();
  }

  say(prompt: VoicePrompt, nowMs: number, options?: SayOptions): boolean {
    const subtitle = prompt.subtitle.trim();
    if (!subtitle) {
      return false;
    }
    const normalized: VoicePrompt = { ...prompt, subtitle };
    const force = options?.force === true;

    this.pruneHistory(nowMs);

    if (force) {
      const ok = this.commitSpeak(normalized, nowMs);
      if (ok) {
        this.pending = null;
      }
      return ok;
    }

    if (!this.canSpeakNow(nowMs)) {
      this.pending = normalized;
      return false;
    }

    const ok = this.commitSpeak(normalized, nowMs);
    if (ok) {
      this.pending = null;
    }
    return ok;
  }

  flush(nowMs: number): VoicePrompt | null {
    if (!this.pending) {
      return null;
    }
    this.pruneHistory(nowMs);
    if (!this.canSpeakNow(nowMs)) {
      return null;
    }

    const prompt = this.pending;
    const ok = this.commitSpeak(prompt, nowMs);
    if (ok) {
      this.pending = null;
      return prompt;
    }
    return null;
  }

  hasPending(): boolean {
    return this.pending !== null;
  }

  stop(): void {
    this.pending = null;
    this.speaker.cancel();
  }

  private pruneHistory(nowMs: number): void {
    while (this.historyMs.length > 0 && nowMs - this.historyMs[0] > 60_000) {
      this.historyMs.shift();
    }
  }

  private canSpeakNow(nowMs: number): boolean {
    if (this.historyMs.length >= this.thresholds.maxPromptsPerMinute) {
      return false;
    }
    if (nowMs - this.lastSpokenMs < this.thresholds.ttsCooldownMs) {
      return false;
    }
    return true;
  }

  private commitSpeak(prompt: VoicePrompt, nowMs: number): boolean {
    const ok = this.speaker.speak(prompt.id);
    if (!ok) {
      return false;
    }
    this.lastSpokenMs = nowMs;
    this.historyMs.push(nowMs);
    return true;
  }
}

export function buildPrompt(event: SessionEvent, snapshot: SessionSnapshot): VoicePrompt | null {
  switch (event.type) {
    case "session_started":
      return { id: "session_started", subtitle: "开练，先把今天这一轮拿下。" };
    case "session_resumed":
      return { id: "session_resumed", subtitle: "很好，回来就继续，节奏接上。" };
    case "session_paused_no_person":
      return { id: "session_paused_no_person", subtitle: "我看不到你了，回到画面我们继续冲。" };
    case "slot_changed":
      if (event.slot.kind === "rest") {
        return { id: "slot_rest", subtitle: "休息 20 秒，稳住呼吸。" };
      }
      if (!event.slot.action) {
        return null;
      }
      if (event.slot.action === "squat") {
        return { id: "slot_action_squat", subtitle: "下一组深蹲，先拿下前 5 次。" };
      }
      if (event.slot.action === "jumping_jack") {
        return { id: "slot_action_jumping_jack", subtitle: "下一组开合跳，先拿下前 5 次。" };
      }
      if (event.slot.action === "high_knees") {
        return { id: "slot_action_high_knees", subtitle: "下一组高抬腿，先拿下前 5 次。" };
      }
      return { id: "slot_action_push_up", subtitle: "下一组俯卧撑，先拿下前 5 次。" };
    case "light_nudge":
      return { id: "light_nudge", subtitle: "你还在，继续动起来，再做几次就进入状态。" };
    case "strong_nudge":
      return { id: "strong_nudge", subtitle: "别断，跟我做完这一组，今天就赢了。" };
    case "progress_milestone":
      return {
        id: "progress_milestone",
        subtitle: `已完成 ${event.minute} 分钟，还剩 ${Math.max(0, Math.round(event.remainingSec / 60))} 分钟。`,
      };
    case "session_completed":
      return { id: "session_completed", subtitle: "完成了，今天这 1 次训练拿下。" };
    case "rep_counted":
      if (event.slotReps === 5) {
        return { id: "slot_rep_milestone", subtitle: "前 5 次拿下了，继续保持节奏。" };
      }
      if (event.totalReps > 0 && event.totalReps % 20 === 0) {
        return { id: "rep_milestone", subtitle: `总计 ${event.totalReps} 次，继续保持。` };
      }
      return null;
    default:
      return null;
  }
}

