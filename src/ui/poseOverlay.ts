import type { LandmarkPoint } from "../types";

const CONNECTIONS: Array<[number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

export function drawPose(
  canvas: HTMLCanvasElement,
  landmarks: LandmarkPoint[],
  options: { clearOnly?: boolean } = {},
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }

  const width = canvas.width;
  const height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  if (options.clearOnly || landmarks.length === 0) {
    return;
  }

  ctx.lineWidth = 2;
  ctx.strokeStyle = "#00d9ff";
  for (const [a, b] of CONNECTIONS) {
    const p1 = landmarks[a];
    const p2 = landmarks[b];
    if (!p1 || !p2 || p1.visibility < 0.2 || p2.visibility < 0.2) {
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(p1.x * width, p1.y * height);
    ctx.lineTo(p2.x * width, p2.y * height);
    ctx.stroke();
  }

  ctx.fillStyle = "#ff6f3d";
  for (const point of landmarks) {
    if (point.visibility < 0.3) {
      continue;
    }
    ctx.beginPath();
    ctx.arc(point.x * width, point.y * height, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

