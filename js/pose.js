// MediaPipe PoseLandmarker initialization and detection loop

const VISION_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs";
const WASM_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

let poseLandmarker = null;
let lastVideoTime = -1;
let animFrameId = null;

// FPS tracking
let frameCount = 0;
let lastFpsTime = 0;
let currentFps = 0;

/**
 * Initialize PoseLandmarker. Tries GPU first, falls back to CPU.
 * @param {function} onStatus - callback for status messages during init
 * @returns {Promise<object>} The PoseLandmarker instance
 */
export async function initPoseDetection(onStatus) {
  onStatus?.("Loading MediaPipe vision module...");

  const vision = await import(VISION_CDN);
  const { PoseLandmarker, FilesetResolver } = vision;

  onStatus?.("Initializing WASM runtime...");
  const filesetResolver = await FilesetResolver.forVisionTasks(WASM_CDN);

  async function createLandmarker(delegate) {
    return PoseLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: MODEL_URL,
        delegate,
      },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  // Try GPU, fall back to CPU
  let usedDelegate;
  try {
    onStatus?.("Loading pose model (GPU)...");
    poseLandmarker = await createLandmarker("GPU");
    usedDelegate = "GPU";
  } catch {
    onStatus?.("GPU unavailable, falling back to CPU...");
    poseLandmarker = await createLandmarker("CPU");
    usedDelegate = "CPU";
  }

  // Warm up with a tiny canvas (use regular canvas — OffscreenCanvas not supported by detectForVideo)
  onStatus?.("Warming up model...");
  const warmupCanvas = document.createElement("canvas");
  warmupCanvas.width = 1;
  warmupCanvas.height = 1;
  try {
    poseLandmarker.detectForVideo(warmupCanvas, 0);
  } catch (e) {
    console.warn("Warmup detection failed (non-fatal):", e);
  }

  onStatus?.(`Ready (${usedDelegate})`);
  return { poseLandmarker, delegate: usedDelegate };
}

/**
 * Start the detection loop.
 * @param {HTMLVideoElement} video
 * @param {function} onResult - called with (landmarks, timestamp) each frame
 */
export function startDetectionLoop(video, onResult) {
  lastVideoTime = -1;
  lastFpsTime = performance.now();
  frameCount = 0;

  function loop(timestamp) {
    if (video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;

      const result = poseLandmarker.detectForVideo(video, timestamp);
      const landmarks =
        result.landmarks && result.landmarks.length > 0
          ? result.landmarks[0]
          : null;

      // FPS calculation
      frameCount++;
      const now = performance.now();
      if (now - lastFpsTime >= 1000) {
        currentFps = frameCount;
        frameCount = 0;
        lastFpsTime = now;
      }

      onResult(landmarks, timestamp, currentFps);
    }

    animFrameId = requestAnimationFrame(loop);
  }

  animFrameId = requestAnimationFrame(loop);
}

/**
 * Stop the detection loop.
 */
export function stopDetectionLoop() {
  if (animFrameId !== null) {
    cancelAnimationFrame(animFrameId);
    animFrameId = null;
  }
}

/**
 * Clean up MediaPipe resources.
 */
export function dispose() {
  stopDetectionLoop();
  poseLandmarker?.close();
  poseLandmarker = null;
}
