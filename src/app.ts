import { buildWorkoutPlan, getActionLabel } from "./config/workoutPlans";
import { MediaPipePoseProvider } from "./engine/poseProvider";
import { RepCounterEngine, REP_PRESETS } from "./engine/repCounter";
import type { RepThresholds } from "./engine/repCounter";
import { WorkoutSessionController } from "./engine/sessionController";
import { WorkoutSfxPlayer } from "./engine/sfxPlayer";
import { VoiceCoach, buildPrompt } from "./engine/voiceCoach";
import type { Intensity, PoseFrame, Sensitivity } from "./types";
import { drawPose } from "./ui/poseOverlay";

interface ThresholdInputs {
  minGap: HTMLInputElement;
  visibility: HTMLInputElement;
  squatDown: HTMLInputElement;
  squatUp: HTMLInputElement;
  pushUpDown: HTMLInputElement;
  pushUpUp: HTMLInputElement;
  jjOpen: HTMLInputElement;
  jjClosed: HTMLInputElement;
  hkOffset: HTMLInputElement;
}

interface DOMRefs {
  prestartScreen: HTMLElement;
  workoutScreen: HTMLElement;
  settingsSheet: HTMLElement;
  prestartHint: HTMLElement;
  planSelect: HTMLSelectElement;
  intensitySelect: HTMLSelectElement;
  sensitivitySelect: HTMLSelectElement;
  cameraModeSelect: HTMLSelectElement;
  startButton: HTMLButtonElement;
  openSettingsButton: HTMLButtonElement;
  overlaySettingsButton: HTMLButtonElement;
  closeSettingsButton: HTMLButtonElement;
  testTtsButton: HTMLButtonElement;
  stopButton: HTMLButtonElement;
  resumeButton: HTMLButtonElement;
  statusText: HTMLElement;
  actionText: HTMLElement;
  slotRemainingText: HTMLElement;
  sessionRemainingText: HTMLElement;
  totalRepsText: HTMLElement;
  subtitleText: HTMLElement;
  pauseOverlay: HTMLElement;
  video: HTMLVideoElement;
  canvas: HTMLCanvasElement;
  th: ThresholdInputs;
}

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) {
    throw new Error(`Missing element: ${id}`);
  }
  return node as T;
}

function formatSeconds(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(sec / 60)
    .toString()
    .padStart(2, "0");
  const s = (sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function normalizeCameraError(error: unknown): string {
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return "当前页面不是安全上下文。请用 localhost 打开，或使用 HTTPS。";
  }

  if (error instanceof DOMException) {
    switch (error.name) {
      case "NotAllowedError":
      case "PermissionDeniedError":
        return "相机权限被拒绝。请在浏览器地址栏允许摄像头权限。";
      case "NotFoundError":
      case "DevicesNotFoundError":
        return "没有检测到可用摄像头。";
      case "NotReadableError":
      case "TrackStartError":
        return "相机被其他应用占用，请关闭占用后重试。";
      case "OverconstrainedError":
        return "当前设备不支持请求的相机参数，已尝试降级仍失败。";
      case "SecurityError":
        return "浏览器安全策略阻止了相机访问（请切到 HTTPS 或 localhost）。";
      default:
        return `相机初始化失败（${error.name}）`;
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "相机初始化失败。";
}

export class WorkoutApp {
  private static readonly DESKTOP_BASE_WIDTH = 390;
  private static readonly DESKTOP_BASE_HEIGHT = 844;

  private readonly dom: DOMRefs;
  private poseProvider = new MediaPipePoseProvider();
  private readonly sfx = new WorkoutSfxPlayer();
  private controller: WorkoutSessionController | null = null;
  private repCounter: RepCounterEngine | null = null;
  private coach: VoiceCoach | null = null;
  private stream: MediaStream | null = null;
  private frame: PoseFrame | null = null;
  private rafId: number | null = null;
  private running = false;
  private blockedReason: string | null = null;
  private readonly resizeHandler = () => this.applyDesktopScale();

  constructor() {
    this.dom = {
      prestartScreen: byId("prestart-screen"),
      workoutScreen: byId("workout-screen"),
      settingsSheet: byId("settings-sheet"),
      prestartHint: byId("prestart-hint"),
      planSelect: byId<HTMLSelectElement>("plan-select"),
      intensitySelect: byId<HTMLSelectElement>("intensity-select"),
      sensitivitySelect: byId<HTMLSelectElement>("sensitivity-select"),
      cameraModeSelect: byId<HTMLSelectElement>("camera-mode-select"),
      startButton: byId<HTMLButtonElement>("start-button"),
      openSettingsButton: byId<HTMLButtonElement>("open-settings-button"),
      overlaySettingsButton: byId<HTMLButtonElement>("overlay-settings-button"),
      closeSettingsButton: byId<HTMLButtonElement>("close-settings-button"),
      testTtsButton: byId<HTMLButtonElement>("test-tts-button"),
      stopButton: byId<HTMLButtonElement>("stop-button"),
      resumeButton: byId<HTMLButtonElement>("resume-button"),
      statusText: byId("status-text"),
      actionText: byId("action-text"),
      slotRemainingText: byId("slot-remaining-text"),
      sessionRemainingText: byId("session-remaining-text"),
      totalRepsText: byId("total-reps-text"),
      subtitleText: byId("subtitle-text"),
      pauseOverlay: byId("pause-overlay"),
      video: byId<HTMLVideoElement>("camera-video"),
      canvas: byId<HTMLCanvasElement>("overlay-canvas"),
      th: {
        minGap: byId<HTMLInputElement>("th-min-gap"),
        visibility: byId<HTMLInputElement>("th-visibility"),
        squatDown: byId<HTMLInputElement>("th-squat-down"),
        squatUp: byId<HTMLInputElement>("th-squat-up"),
        pushUpDown: byId<HTMLInputElement>("th-pushup-down"),
        pushUpUp: byId<HTMLInputElement>("th-pushup-up"),
        jjOpen: byId<HTMLInputElement>("th-jj-open"),
        jjClosed: byId<HTMLInputElement>("th-jj-closed"),
        hkOffset: byId<HTMLInputElement>("th-hk-offset"),
      },
    };

    this.applyPreset("high");
    this.bindEvents();
    this.applyDesktopScale();
    window.addEventListener("resize", this.resizeHandler);
    this.showPrestartScreen();
    this.runEnvironmentCheck();
    this.renderIdle();
  }

  private bindEvents(): void {
    this.dom.startButton.addEventListener("click", () => {
      void this.startSession();
    });
    this.dom.openSettingsButton.addEventListener("click", () => this.toggleSettings(true));
    this.dom.overlaySettingsButton.addEventListener("click", () => this.toggleSettings(true));
    this.dom.closeSettingsButton.addEventListener("click", () => this.toggleSettings(false));
    this.dom.settingsSheet.addEventListener("click", (event) => {
      if (event.target === this.dom.settingsSheet) {
        this.toggleSettings(false);
      }
    });
    this.dom.testTtsButton.addEventListener("click", () => this.testTts());
    this.dom.stopButton.addEventListener("click", () => {
      void this.stopSession("训练已结束。");
    });
    this.dom.resumeButton.addEventListener("click", () => {
      if (!this.controller) {
        return;
      }
      const nowMs = performance.now();
      const events = this.controller.resume(nowMs);
      this.handleEvents(events, nowMs);
      this.render();
    });

    if (import.meta.env.VITE_VOICE_ASSETS !== "true") {
      this.dom.testTtsButton.disabled = true;
      this.dom.testTtsButton.textContent = "当前使用字幕提示";
    }

    // Preset dropdown fills threshold inputs
    this.dom.sensitivitySelect.addEventListener("change", () => {
      const val = this.dom.sensitivitySelect.value;
      if (val === "normal" || val === "high") {
        this.applyPreset(val);
      }
    });

    // Any threshold input change switches preset to "custom"
    for (const input of Object.values(this.dom.th)) {
      input.addEventListener("input", () => {
        this.dom.sensitivitySelect.value = "custom";
      });
    }
  }

  private async startSession(): Promise<void> {
    this.runEnvironmentCheck();
    if (this.blockedReason) {
      this.setPrestartHint(`环境未通过：${this.blockedReason}`, "error");
      return;
    }
    if (this.running) {
      return;
    }

    this.toggleSettings(false);
    this.showWorkoutScreen();
    this.setSubtitle("正在启动相机...");

    const minutes = Number(this.dom.planSelect.value) === 20 ? 20 : 10;
    const intensity = (this.dom.intensitySelect.value === "tight" ? "tight" : "loose") as Intensity;
    const plan = buildWorkoutPlan(minutes);
    const thresholds = this.readThresholds();

    this.controller = new WorkoutSessionController(plan, intensity);
    this.repCounter = new RepCounterEngine(thresholds);
    this.coach = new VoiceCoach(intensity);
    this.coach.warmup();
    this.sfx.warmup();

    try {
      await this.startCamera();
      await this.poseProvider.start(this.dom.video, (frame) => {
        this.frame = frame;
        this.syncCanvasSize();
        drawPose(this.dom.canvas, frame.landmarks);
      });
    } catch (error) {
      const message = normalizeCameraError(error);
      await this.stopSession(`启动失败：${message}`);
      return;
    }

    const nowMs = performance.now();
    const events = this.controller.start(nowMs);
    this.running = true;
    this.dom.stopButton.disabled = false;
    this.updateButtonStates();
    this.handleEvents(events, nowMs);
    this.loop();
  }

  private async startCamera(): Promise<void> {
    if (!window.isSecureContext) {
      throw new DOMException("Insecure context", "SecurityError");
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("当前浏览器不支持 getUserMedia。");
    }

    const preferredFacing = this.dom.cameraModeSelect.value === "environment" ? "environment" : "user";

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: preferredFacing },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "OverconstrainedError") {
        this.stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: preferredFacing } },
          audio: false,
        });
      } else if (error instanceof DOMException && error.name === "NotReadableError") {
        this.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      } else {
        throw error;
      }
    }

    this.dom.video.srcObject = this.stream;
    await this.dom.video.play();
    this.syncCanvasSize();
  }

  private syncCanvasSize(): void {
    const width = this.dom.video.videoWidth || this.dom.video.clientWidth;
    const height = this.dom.video.videoHeight || this.dom.video.clientHeight;
    if (width === 0 || height === 0) {
      return;
    }
    if (this.dom.canvas.width !== width || this.dom.canvas.height !== height) {
      this.dom.canvas.width = width;
      this.dom.canvas.height = height;
    }
  }

  private loop(): void {
    if (!this.running || !this.controller) {
      return;
    }

    const nowMs = performance.now();

    // Flush queued speech lines once cooldown/rate-limit window is available.
    const queuedPrompt = this.coach?.flush(nowMs) ?? null;
    if (queuedPrompt) {
      this.setSubtitle(queuedPrompt.subtitle);
    }

    const snapshot = this.controller.getSnapshot();
    const currentAction =
      snapshot.currentSlot?.kind === "action" && snapshot.currentSlot.action ? snapshot.currentSlot.action : null;

    const frameIsFresh = this.frame !== null && nowMs - this.frame.timestampMs < 700;
    const personPresent = frameIsFresh && this.frame ? this.frame.personPresent : false;
    let repIncrement = 0;

    if (currentAction && this.repCounter && this.frame?.landmarks && personPresent) {
      repIncrement = this.repCounter.process(currentAction, this.frame.landmarks, nowMs);
    }

    const events = this.controller.tick({
      nowMs,
      personPresent,
      repIncrement,
    });
    const completed = this.handleEvents(events, nowMs);
    this.render();

    if (completed) {
      void this.stopSession("完成了，今天这 1 次训练拿下。", true);
      return;
    }

    this.rafId = requestAnimationFrame(() => this.loop());
  }

  private handleEvents(events: ReturnType<WorkoutSessionController["tick"]>, nowMs: number): boolean {
    if (!this.controller || !this.coach) {
      return false;
    }

    let completed = false;
    for (const event of events) {
      if (event.type === "session_completed") {
        completed = true;
      }

      if (event.type === "rep_counted") {
        this.sfx.playRep();
        if (event.slotReps === 5) {
          this.sfx.playRestReward();
        }
      } else if (event.type === "slot_changed" && event.slot.kind === "rest") {
        this.sfx.playRestReward();
      }

      const snapshot = this.controller.getSnapshot();
      const prompt = buildPrompt(event, snapshot);
      if (prompt) {
        const isSlotRepMilestone = event.type === "rep_counted" && event.slotReps === 5;
        const forceVoice =
          event.type === "session_started" ||
          event.type === "session_resumed" ||
          event.type === "session_paused_no_person" ||
          event.type === "slot_changed" ||
          event.type === "session_completed" ||
          isSlotRepMilestone;

        const spoken = this.coach.say(prompt, nowMs, { force: forceVoice });
        if (spoken) {
          this.setSubtitle(prompt.subtitle);
        } else if (this.coach.hasPending()) {
          // Queue is internal; keep current subtitle stable until actual playback.
        } else {
          this.setSubtitle(prompt.subtitle);
        }
      }
    }

    const status = this.controller.getSnapshot().status;
    if (status === "paused_no_person") {
      this.dom.pauseOverlay.classList.remove("hidden");
    } else {
      this.dom.pauseOverlay.classList.add("hidden");
    }

    return completed;
  }

  private render(): void {
    if (!this.controller) {
      return;
    }

    const snapshot = this.controller.getSnapshot();
    this.dom.statusText.textContent = snapshot.status;
    this.dom.slotRemainingText.textContent = formatSeconds(snapshot.slotRemainingMs);
    this.dom.sessionRemainingText.textContent = formatSeconds(snapshot.remainingMs);
    this.dom.totalRepsText.textContent = String(snapshot.totalReps);

    if (snapshot.currentSlot?.kind === "action" && snapshot.currentSlot.action) {
      this.dom.actionText.textContent = getActionLabel(snapshot.currentSlot.action);
    } else if (snapshot.currentSlot?.kind === "rest") {
      this.dom.actionText.textContent = "休息";
    } else {
      this.dom.actionText.textContent = "-";
    }
  }

  private renderIdle(): void {
    this.dom.statusText.textContent = "ready";
    this.dom.actionText.textContent = "-";
    this.dom.slotRemainingText.textContent = "-";
    this.dom.sessionRemainingText.textContent = "-";
    this.dom.totalRepsText.textContent = "0";
  }

  private async stopSession(subtitle?: string, keepSubtitle = false): Promise<void> {
    this.running = false;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.poseProvider.stop();
    drawPose(this.dom.canvas, [], { clearOnly: true });

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
    }
    this.stream = null;
    this.dom.video.srcObject = null;
    this.coach?.stop();

    this.dom.pauseOverlay.classList.add("hidden");
    this.dom.stopButton.disabled = true;

    this.frame = null;
    this.controller = null;
    this.repCounter = null;
    this.coach = null;

    this.renderIdle();
    this.showPrestartScreen();
    this.updateButtonStates();

    if (!keepSubtitle) {
      this.setSubtitle(subtitle ?? "准备好后点击开始训练");
      this.setPrestartHint(subtitle ?? "准备好后点击开始训练", "ok");
    } else if (subtitle) {
      this.setSubtitle(subtitle);
      this.setPrestartHint(subtitle, "ok");
    }
  }

  private runEnvironmentCheck(): void {
    this.blockedReason = null;

    if (!window.isSecureContext) {
      this.blockedReason = "请使用 HTTPS 或 localhost。";
      this.setPrestartHint("环境未通过：请使用 HTTPS 或 localhost。", "error");
      this.updateButtonStates();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.blockedReason = "浏览器不支持 getUserMedia。";
      this.setPrestartHint("环境未通过：浏览器不支持摄像头接口。", "error");
      this.updateButtonStates();
      return;
    }

    const isLikelyInAppBrowser = /MicroMessenger|WeChat|Instagram|FBAN|FBAV|Line/i.test(navigator.userAgent);
    if (isLikelyInAppBrowser) {
      this.setPrestartHint("检测到内置浏览器，建议改用 Safari/Chrome。", "warning");
    } else {
      this.setPrestartHint("环境检查通过：可启动相机。", "ok");
    }
    this.updateButtonStates();
  }

  private testTts(): void {
    this.runEnvironmentCheck();
    if (this.blockedReason) {
      this.setPrestartHint(`语音测试失败：${this.blockedReason}`, "error");
      return;
    }

    const intensity = (this.dom.intensitySelect.value === "tight" ? "tight" : "loose") as Intensity;
    const tester = new VoiceCoach(intensity);
    tester.warmup();
    this.sfx.warmup();

    const ok = tester.say(
      { id: "session_started", subtitle: "语音测试，听到这句说明 Edge TTS 本地音频正常。" },
      performance.now(),
    );
    if (ok) {
      this.setPrestartHint("语音测试已触发。", "ok");
      this.setSubtitle("语音测试已触发。");
    } else {
      this.setPrestartHint("语音测试未播放。请检查系统音量和浏览器静音。", "warning");
      this.setSubtitle("语音测试未播放。请检查系统音量和浏览器静音。");
    }
  }

  private setPrestartHint(message: string, level: "ok" | "warning" | "error"): void {
    this.dom.prestartHint.textContent = message;
    this.dom.prestartHint.classList.remove("warning", "error");
    if (level === "warning") {
      this.dom.prestartHint.classList.add("warning");
    }
    if (level === "error") {
      this.dom.prestartHint.classList.add("error");
    }
  }

  private setSubtitle(text: string): void {
    this.dom.subtitleText.textContent = text;
  }

  private updateButtonStates(): void {
    this.dom.startButton.disabled = this.running || Boolean(this.blockedReason);
    this.dom.testTtsButton.disabled = Boolean(this.blockedReason) || import.meta.env.VITE_VOICE_ASSETS !== "true";
    this.dom.stopButton.disabled = !this.running;
  }

  private toggleSettings(show: boolean): void {
    if (show) {
      this.dom.settingsSheet.classList.remove("hidden");
    } else {
      this.dom.settingsSheet.classList.add("hidden");
    }
  }

  private showWorkoutScreen(): void {
    this.dom.prestartScreen.classList.add("hidden");
    this.dom.workoutScreen.classList.remove("hidden");
  }

  private showPrestartScreen(): void {
    this.dom.workoutScreen.classList.add("hidden");
    this.dom.prestartScreen.classList.remove("hidden");
    this.dom.settingsSheet.classList.add("hidden");
  }

  private applyPreset(preset: Sensitivity): void {
    const p = REP_PRESETS[preset];
    this.dom.th.minGap.value = String(p.minRepGapMs);
    this.dom.th.visibility.value = String(p.visibilityMin);
    this.dom.th.squatDown.value = String(p.squat.downAngle);
    this.dom.th.squatUp.value = String(p.squat.upAngle);
    this.dom.th.pushUpDown.value = String(p.pushUp.downAngle);
    this.dom.th.pushUpUp.value = String(p.pushUp.upAngle);
    this.dom.th.jjOpen.value = String(p.jumpingJack.feetOpenRatio);
    this.dom.th.jjClosed.value = String(p.jumpingJack.feetClosedRatio);
    this.dom.th.hkOffset.value = String(p.highKnees.kneeOffset);
  }

  private readThresholds(): RepThresholds {
    return {
      minRepGapMs: Number(this.dom.th.minGap.value) || 350,
      visibilityMin: Number(this.dom.th.visibility.value) || 0.1,
      squat: {
        downAngle: Number(this.dom.th.squatDown.value) || 115,
        upAngle: Number(this.dom.th.squatUp.value) || 140,
      },
      pushUp: {
        downAngle: Number(this.dom.th.pushUpDown.value) || 110,
        upAngle: Number(this.dom.th.pushUpUp.value) || 140,
      },
      jumpingJack: {
        feetOpenRatio: Number(this.dom.th.jjOpen.value) || 1.3,
        feetClosedRatio: Number(this.dom.th.jjClosed.value) || 1.35,
      },
      highKnees: {
        kneeOffset: Number(this.dom.th.hkOffset.value) ?? 0.02,
      },
    };
  }

  private applyDesktopScale(): void {
    const desktop = window.matchMedia("(min-width: 961px)").matches;
    if (!desktop) {
      document.documentElement.style.setProperty("--desktop-scale", "1");
      return;
    }

    const outerPaddingPx = 12;
    const availableW = Math.max(320, window.innerWidth - outerPaddingPx);
    const availableH = Math.max(480, window.innerHeight - outerPaddingPx);
    const scale = Math.min(
      availableW / WorkoutApp.DESKTOP_BASE_WIDTH,
      availableH / WorkoutApp.DESKTOP_BASE_HEIGHT,
    );

    document.documentElement.style.setProperty("--desktop-scale", scale.toFixed(4));
  }
}

