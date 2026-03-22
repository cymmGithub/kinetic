// Canvas skeleton overlay drawing — full body

import { State } from "./pullup.js";

// Full body connections
const CONNECTIONS = [
  [11, 12], // shoulder to shoulder
  [11, 13], // left shoulder to elbow
  [13, 15], // left elbow to wrist
  [12, 14], // right shoulder to elbow
  [14, 16], // right elbow to wrist
  [11, 23], // left shoulder to hip
  [12, 24], // right shoulder to hip
  [23, 24], // hip to hip
  [23, 25], // left hip to knee
  [25, 27], // left knee to ankle
  [24, 26], // right hip to knee
  [26, 28], // right knee to ankle
];

// All key landmarks to draw
const KEY_POINTS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

const STATE_COLORS = {
  [State.IDLE]: "#888888",
  [State.DOWN]: "#4a90d9",
  [State.UP]: "#4caf50",
};

let frameToggle = false;

/**
 * Draw skeleton overlay on canvas.
 * Throttled to every other call (~15 FPS) for performance.
 */
export function drawOverlay(ctx, landmarks, state, videoWidth, videoHeight) {
  frameToggle = !frameToggle;
  if (frameToggle) return;

  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);

  if (!landmarks) return;

  const color = STATE_COLORS[state] || STATE_COLORS[State.IDLE];
  const w = videoWidth;
  const h = videoHeight;

  // Draw connections
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";

  for (const [i, j] of CONNECTIONS) {
    const a = landmarks[i];
    const b = landmarks[j];
    if ((a.visibility ?? 0) < 0.4 || (b.visibility ?? 0) < 0.4) continue;

    ctx.beginPath();
    ctx.moveTo(a.x * w, a.y * h);
    ctx.lineTo(b.x * w, b.y * h);
    ctx.stroke();
  }

  // Draw key points
  ctx.fillStyle = color;
  for (const idx of KEY_POINTS) {
    const p = landmarks[idx];
    if ((p.visibility ?? 0) < 0.4) continue;

    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, 5, 0, 2 * Math.PI);
    ctx.fill();
  }

  // Draw hip midpoint marker (primary tracking point) in a distinct color
  const lh = landmarks[23];
  const rh = landmarks[24];
  if ((lh.visibility ?? 0) >= 0.4 && (rh.visibility ?? 0) >= 0.4) {
    const mx = ((lh.x + rh.x) / 2) * w;
    const my = ((lh.y + rh.y) / 2) * h;
    ctx.fillStyle = "#ff6b35";
    ctx.beginPath();
    ctx.arc(mx, my, 8, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
