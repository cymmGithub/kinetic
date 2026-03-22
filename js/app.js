// App orchestration: camera, pose detection, UI wiring

import { initPoseDetection, startDetectionLoop, stopDetectionLoop } from "./pose.js";
import { PullupCounter, State, Mode } from "./pullup.js";
import { drawOverlay } from "./overlay.js";

// DOM elements
const loadingScreen = document.getElementById("loading-screen");
const loadingStatus = document.getElementById("loading-status");
const app = document.getElementById("app");
const video = document.getElementById("camera");
const canvas = document.getElementById("overlay");
const ctx = canvas.getContext("2d");
const repDisplay = document.getElementById("rep-counter");
const stateDisplay = document.getElementById("state-indicator");
const guidanceDisplay = document.getElementById("guidance");

// Buttons
const btnFlip = document.getElementById("btn-flip");
const btnReset = document.getElementById("btn-reset");
const btnDebug = document.getElementById("btn-debug");

// Debug panel
const debugPanel = document.getElementById("debug-panel");
const fpsDisplay = document.getElementById("debug-fps");
const angleDisplay = document.getElementById("debug-angle");
const visDisplay = document.getElementById("debug-vis");
const noseWristDisplay = document.getElementById("debug-nose-wrist");
const stateDebugDisplay = document.getElementById("debug-state");
const sliderDown = document.getElementById("slider-down");
const sliderUp = document.getElementById("slider-up");
const sliderDownVal = document.getElementById("slider-down-val");
const sliderUpVal = document.getElementById("slider-up-val");

// State
let facingMode = "environment";
let stream = null;
let debugVisible = false;

// Pullup counter
const counter = new PullupCounter();

counter.onRepCount = (count) => {
  repDisplay.textContent = count;
  repDisplay.classList.add("pulse");
  setTimeout(() => repDisplay.classList.remove("pulse"), 300);
  try { navigator.vibrate?.(50); } catch {}
};

counter.onStateChange = (state) => {
  stateDisplay.textContent = state;
  stateDisplay.className = "state-indicator state-" + state.toLowerCase();
};

counter.onModeChange = (mode) => {
  if (mode === Mode.COUNTING) {
    stateDisplay.textContent = "READY";
    stateDisplay.className = "state-indicator state-idle";
  }
};

// Camera
async function startCamera() {
  if (stream) {
    stream.getTracks().forEach((t) => t.stop());
    stopDetectionLoop();
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode,
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    });
  } catch (err) {
    loadingStatus.textContent = "Camera access denied. Please allow camera access and reload.";
    throw err;
  }

  video.srcObject = stream;

  return new Promise((resolve) => {
    video.onloadeddata = async () => {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      try { await video.play(); } catch (e) { console.warn("video.play():", e); }
      resolve();
    };
  });
}

// Detection result handler
function onDetectionResult(landmarks, timestamp, fps) {
  counter.processFrame(landmarks);
  drawOverlay(ctx, landmarks, counter.state, video.videoWidth, video.videoHeight);

  if (debugVisible) {
    const d = counter.debug;
    fpsDisplay.textContent = fps;
    angleDisplay.textContent = `Elbow: ${d.elbowAngle.toFixed(1)}°`;
    visDisplay.textContent = `Hip Y: ${d.smoothedHipY.toFixed(3)} | Body: ${(d.bodyPosition * 100).toFixed(0)}%`;
    noseWristDisplay.textContent = `Range: ${d.hangY.toFixed(3)}→${d.topY.toFixed(3)} ${d.calibrated ? "✓" : d.mode}`;
    stateDebugDisplay.textContent = `${counter.state} | Hold: ${counter.holdCounter}`;
  }
}

// --- Button handlers ---

// Flip camera
btnFlip.addEventListener("click", async () => {
  facingMode = facingMode === "environment" ? "user" : "environment";
  await startCamera();
  startDetectionLoop(video, onDetectionResult);
});

// Reset
btnReset.addEventListener("click", () => {
  counter.reset();
  repDisplay.textContent = "0";
});

// Debug toggle
btnDebug.addEventListener("click", () => {
  debugVisible = !debugVisible;
  debugPanel.hidden = !debugVisible;
  btnDebug.textContent = debugVisible ? "Hide Debug" : "Debug";
});

// Threshold sliders
sliderDown.addEventListener("input", () => {
  const val = Number(sliderDown.value) / 100;
  sliderDownVal.textContent = (val * 100).toFixed(0) + "%";
  counter.updateConfig({ bodyDropThreshold: val });
});

sliderUp.addEventListener("input", () => {
  const val = Number(sliderUp.value) / 100;
  sliderUpVal.textContent = (val * 100).toFixed(0) + "%";
  counter.updateConfig({ bodyRiseThreshold: val });
});

// Init
async function init() {
  try {
    await startCamera();
    await initPoseDetection((msg) => {
      loadingStatus.textContent = msg;
    });

    loadingScreen.hidden = true;
    app.hidden = false;

    startDetectionLoop(video, onDetectionResult);
  } catch (err) {
    console.error("Init failed:", err);
    loadingStatus.textContent = `Error: ${err.message}`;
  }
}

init();
