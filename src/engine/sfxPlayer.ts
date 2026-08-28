type AudioContextCtor = new () => AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as Window & { webkitAudioContext?: AudioContextCtor };
  if (typeof AudioContext !== "undefined") {
    return AudioContext as AudioContextCtor;
  }
  return win.webkitAudioContext ?? null;
}

interface ToneConfig {
  startSec: number;
  durationSec: number;
  startHz: number;
  endHz: number;
  peakGain: number;
  type: OscillatorType;
}

export class WorkoutSfxPlayer {
  private context: AudioContext | null = null;

  warmup(): void {
    const context = this.ensureContext();
    if (!context) {
      return;
    }
    if (context.state === "suspended") {
      void context.resume();
    }
  }

  playRep(): boolean {
    const context = this.ensureContext();
    if (!context) {
      return false;
    }
    if (context.state === "suspended") {
      void context.resume();
    }

    const startSec = context.currentTime + 0.002;
    // Short, crisp "tick" — sine wave is clean and audible without being harsh
    const osc = context.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, startSec);
    osc.frequency.exponentialRampToValueAtTime(440, startSec + 0.08);

    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, startSec);
    gain.gain.exponentialRampToValueAtTime(0.3, startSec + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startSec + 0.1);

    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(startSec);
    osc.stop(startSec + 0.11);
    return true;
  }

  playRestReward(): boolean {
    const context = this.ensureContext();
    if (!context) {
      return false;
    }
    if (context.state === "suspended") {
      void context.resume();
    }

    const now = context.currentTime + 0.002;
    // Three ascending tones for a celebratory reward feel
    this.playTone(context, {
      startSec: now,
      durationSec: 0.1,
      startHz: 880,
      endHz: 1100,
      peakGain: 0.18,
      type: "square",
    });
    this.playTone(context, {
      startSec: now + 0.1,
      durationSec: 0.1,
      startHz: 1100,
      endHz: 1400,
      peakGain: 0.16,
      type: "sine",
    });
    this.playTone(context, {
      startSec: now + 0.2,
      durationSec: 0.15,
      startHz: 1400,
      endHz: 1760,
      peakGain: 0.2,
      type: "sine",
    });
    return true;
  }

  private playTone(context: AudioContext, tone: ToneConfig): void {
    const osc = context.createOscillator();
    osc.type = tone.type;
    osc.frequency.setValueAtTime(tone.startHz, tone.startSec);
    osc.frequency.exponentialRampToValueAtTime(tone.endHz, tone.startSec + tone.durationSec);

    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, tone.startSec);
    gain.gain.exponentialRampToValueAtTime(tone.peakGain, tone.startSec + tone.durationSec * 0.32);
    gain.gain.exponentialRampToValueAtTime(0.0001, tone.startSec + tone.durationSec);

    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(tone.startSec);
    osc.stop(tone.startSec + tone.durationSec + 0.01);
  }

  private ensureContext(): AudioContext | null {
    if (this.context) {
      return this.context;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      return null;
    }
    this.context = new Ctor();
    return this.context;
  }
}

