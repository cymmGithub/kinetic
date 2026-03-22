// Pullup rep counting state machine

import { calculateAngle, AngleSmoother, minVisibility } from "./utils.js";

// Landmark indices
const NOSE = 0;
const LEFT_SHOULDER = 11;
const RIGHT_SHOULDER = 12;
const LEFT_ELBOW = 13;
const RIGHT_ELBOW = 14;
const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;
const LEFT_HIP = 23;
const RIGHT_HIP = 24;
const LEFT_KNEE = 25;
const RIGHT_KNEE = 26;

const LEFT_ARM = [LEFT_SHOULDER, LEFT_ELBOW, LEFT_WRIST];
const RIGHT_ARM = [RIGHT_SHOULDER, RIGHT_ELBOW, RIGHT_WRIST];
const HIPS = [LEFT_HIP, RIGHT_HIP];

// Modes
export const Mode = Object.freeze({
  IDLE: "IDLE",         // not doing anything, waiting
  COUNTING: "COUNTING", // actively counting reps
});

// States within COUNTING mode
export const State = Object.freeze({
  IDLE: "IDLE",
  DOWN: "DOWN",
  UP: "UP",
});

export class PullupCounter {
  constructor(config = {}) {
    this.config = {
      bodyRiseThreshold: 0.55,
      bodyDropThreshold: 0.3,
      elbowUpThreshold: 110,
      elbowDownThreshold: 145,

      holdFramesRequired: 3,
      minVisibility: 0.5,
      smoothingWindow: 5,
      trackingLostFrames: 30,
      ...config,
    };

    // Default profile — values are in normalized camera coordinates
    this.profile = {
      hangY: 0.65,
      topY: 0.45,
      range: 0.20,
      bodyRiseThreshold: this.config.bodyRiseThreshold,
      bodyDropThreshold: this.config.bodyDropThreshold,
      elbowUpThreshold: this.config.elbowUpThreshold,
      elbowDownThreshold: this.config.elbowDownThreshold,
    };

    this._initCountingState();

    this.mode = Mode.COUNTING;

    // Callbacks
    this.onRepCount = null;
    this.onStateChange = null;
    this.onModeChange = null;
  }

  // --- Frame processing ---

  processFrame(landmarks) {
    if (!landmarks) {
      this.noLandmarkCounter++;
      if (this.noLandmarkCounter >= this.config.trackingLostFrames && this.state !== State.IDLE) {
        this._setState(State.IDLE);
        this.holdCounter = 0;
      }
      return this.repCount;
    }

    this.noLandmarkCounter = 0;

    // Need hips visible
    const hipVis = minVisibility(landmarks, HIPS);
    if (hipVis < this.config.minVisibility) return this.repCount;

    const rawHipY = (landmarks[LEFT_HIP].y + landmarks[RIGHT_HIP].y) / 2;
    const hipY = this.hipYSmoother.push(rawHipY);

    // Elbow angle (secondary)
    const elbowAngle = this._getElbowAngle(landmarks);

    // Update debug
    this.debug.hipY = rawHipY;
    this.debug.smoothedHipY = hipY;
    this.debug.elbowAngle = elbowAngle ?? 0;

    if (this.mode !== Mode.COUNTING) return this.repCount;

    return this._runStateMachine(hipY, elbowAngle);
  }

  reset() {
    this._initCountingState();
    this.onStateChange?.(this.state);
  }

  // --- Internal ---

  _initCountingState() {
    this.state = State.IDLE;
    this.repCount = 0;
    this.holdCounter = 0;
    this.noLandmarkCounter = 0;
    this.hipYSmoother = new AngleSmoother(this.config.smoothingWindow);
    this.elbowSmoother = new AngleSmoother(this.config.smoothingWindow);

    this.debug = {
      hipY: 0, smoothedHipY: 0, bodyPosition: 0,
      hangY: 0, topY: 0,
      elbowAngle: 0, elbowVis: 0,
      calibrated: false, mode: this.mode,
    };
  }

  _getElbowAngle(landmarks) {
    const leftVis = minVisibility(landmarks, LEFT_ARM);
    const rightVis = minVisibility(landmarks, RIGHT_ARM);
    const minVis = this.config.minVisibility;

    if (leftVis >= minVis && rightVis >= minVis) {
      const la = calculateAngle(landmarks[LEFT_SHOULDER], landmarks[LEFT_ELBOW], landmarks[LEFT_WRIST]);
      const ra = calculateAngle(landmarks[RIGHT_SHOULDER], landmarks[RIGHT_ELBOW], landmarks[RIGHT_WRIST]);
      return this.elbowSmoother.push((la + ra) / 2);
    } else if (leftVis >= minVis) {
      return this.elbowSmoother.push(
        calculateAngle(landmarks[LEFT_SHOULDER], landmarks[LEFT_ELBOW], landmarks[LEFT_WRIST])
      );
    } else if (rightVis >= minVis) {
      return this.elbowSmoother.push(
        calculateAngle(landmarks[RIGHT_SHOULDER], landmarks[RIGHT_ELBOW], landmarks[RIGHT_WRIST])
      );
    }
    return null;
  }

  _runStateMachine(hipY, elbowAngle) {
    const { hangY, topY, range } = this.profile;

    // Normalize body position: 0 = hang, 1 = top
    let bodyPosition = 0;
    if (range > 0.01) {
      bodyPosition = (hangY - hipY) / range;
      bodyPosition = Math.max(0, Math.min(1.2, bodyPosition)); // allow slight overshoot
    }

    this.debug.bodyPosition = bodyPosition;
    this.debug.hangY = hangY;
    this.debug.topY = topY;
    this.debug.calibrated = true;
    this.debug.mode = Mode.COUNTING;

    const { bodyRiseThreshold, bodyDropThreshold, holdFramesRequired,
            elbowUpThreshold, elbowDownThreshold } = this.config;

    // UP check: body risen + elbow confirms (if visible)
    const bodyUp = bodyPosition >= bodyRiseThreshold;
    const elbowConfirmsUp = elbowAngle === null || elbowAngle < elbowUpThreshold;
    const isUp = bodyUp && elbowConfirmsUp;

    // DOWN check: body dropped + elbow confirms (if visible)
    const bodyDown = bodyPosition <= bodyDropThreshold;
    const elbowConfirmsDown = elbowAngle === null || elbowAngle > elbowDownThreshold;
    const isDown = bodyDown && elbowConfirmsDown;

    switch (this.state) {
      case State.IDLE:
        if (isDown) {
          this.holdCounter++;
          if (this.holdCounter >= holdFramesRequired) {
            this._setState(State.DOWN);
            this.holdCounter = 0;
          }
        } else {
          this.holdCounter = 0;
        }
        break;

      case State.DOWN:
        if (isUp) {
          this.holdCounter++;
          if (this.holdCounter >= holdFramesRequired) {
            this._setState(State.UP);
            this.holdCounter = 0;
          }
        } else {
          this.holdCounter = 0;
        }
        break;

      case State.UP:
        if (isDown) {
          this.holdCounter++;
          if (this.holdCounter >= holdFramesRequired) {
            this.repCount++;
            this._setState(State.DOWN);
            this.holdCounter = 0;
            this.onRepCount?.(this.repCount);
          }
        } else {
          this.holdCounter = 0;
        }
        break;
    }

    return this.repCount;
  }

  updateConfig(newConfig) {
    Object.assign(this.config, newConfig);
    if (newConfig.smoothingWindow !== undefined) {
      this.hipYSmoother = new AngleSmoother(newConfig.smoothingWindow);
      this.elbowSmoother = new AngleSmoother(newConfig.smoothingWindow);
    }
  }

  _setState(newState) {
    if (this.state !== newState) {
      this.state = newState;
      this.onStateChange?.(newState);
    }
  }
}
