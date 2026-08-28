import type { LandmarkPoint, PoseFrame } from "../types";

export interface PoseProvider {
  start(video: HTMLVideoElement, onFrame: (frame: PoseFrame) => void): Promise<void>;
  stop(): void;
}

export class MediaPipePoseProvider implements PoseProvider {
  private running = false;
  private rafId: number | null = null;
  private landmarker: { detectForVideo: (video: HTMLVideoElement, nowMs: number) => unknown; close?: () => void } | null =
    null;

  async start(video: HTMLVideoElement, onFrame: (frame: PoseFrame) => void): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;

    const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.15/wasm",
    );

    this.landmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
      },
      runningMode: "VIDEO",
      numPoses: 1,
    });

    const loop = (nowMs: number) => {
      if (!this.running || !this.landmarker) {
        return;
      }
      const result = this.landmarker.detectForVideo(video, nowMs) as {
        landmarks?: Array<Array<{ x: number; y: number; z: number; visibility?: number }>>;
      };

      const firstPose = result.landmarks?.[0] ?? [];
      const landmarks: LandmarkPoint[] = firstPose.map((point) => ({
        x: point.x,
        y: point.y,
        z: point.z,
        visibility: point.visibility ?? 0.5,
      }));

      const personPresent = this.isPersonPresent(landmarks);
      onFrame({
        timestampMs: nowMs,
        landmarks,
        personPresent,
      });

      this.rafId = requestAnimationFrame(loop);
    };

    this.rafId = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.landmarker?.close?.();
    this.landmarker = null;
  }

  private isPersonPresent(landmarks: LandmarkPoint[]): boolean {
    if (landmarks.length < 10) {
      return false;
    }
    const avgVisibility = landmarks.reduce((sum, point) => sum + point.visibility, 0) / landmarks.length;
    return avgVisibility > 0.28;
  }
}

