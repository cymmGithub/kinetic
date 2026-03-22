// Angle calculation and smoothing utilities

/**
 * Calculate angle at vertex point b, formed by points a-b-c.
 * Returns degrees in range [0, 180].
 */
export function calculateAngle(a, b, c) {
  const radians =
    Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
  let degrees = Math.abs(radians * (180 / Math.PI));
  if (degrees > 180) degrees = 360 - degrees;
  return degrees;
}

/**
 * Simple Moving Average smoother.
 * push() returns the current smoothed value.
 */
export class AngleSmoother {
  constructor(windowSize = 5) {
    this.window = [];
    this.windowSize = windowSize;
  }

  push(value) {
    this.window.push(value);
    if (this.window.length > this.windowSize) this.window.shift();
    return this.window.reduce((a, b) => a + b, 0) / this.window.length;
  }

  reset() {
    this.window = [];
  }
}

/**
 * Get the minimum visibility across a set of landmark indices.
 */
export function minVisibility(landmarks, indices) {
  return Math.min(...indices.map((i) => landmarks[i].visibility ?? 0));
}

/**
 * Find peaks and valleys in a signal using a simple prominence-based approach.
 * Returns { peaks: [indices], valleys: [indices] }
 * minProminence: minimum height difference to count as a real peak/valley
 */
export function findPeaksAndValleys(data, minProminence = 0.02) {
  const peaks = [];
  const valleys = [];

  if (data.length < 3) return { peaks, valleys };

  // Smooth data first to avoid noise peaks
  const smoothed = [];
  const w = 7;
  for (let i = 0; i < data.length; i++) {
    const start = Math.max(0, i - Math.floor(w / 2));
    const end = Math.min(data.length, i + Math.floor(w / 2) + 1);
    let sum = 0;
    for (let j = start; j < end; j++) sum += data[j];
    smoothed.push(sum / (end - start));
  }

  // Find local extrema
  for (let i = 1; i < smoothed.length - 1; i++) {
    if (smoothed[i] > smoothed[i - 1] && smoothed[i] > smoothed[i + 1]) {
      peaks.push(i);
    }
    if (smoothed[i] < smoothed[i - 1] && smoothed[i] < smoothed[i + 1]) {
      valleys.push(i);
    }
  }

  // Filter by prominence
  function filterByProminence(extrema, isMax) {
    return extrema.filter((idx) => {
      const val = smoothed[idx];
      // Look left and right for the nearest opposite extremum
      let leftOpposite = val;
      for (let j = idx - 1; j >= 0; j--) {
        if (isMax ? smoothed[j] < leftOpposite : smoothed[j] > leftOpposite) {
          leftOpposite = smoothed[j];
        }
      }
      let rightOpposite = val;
      for (let j = idx + 1; j < smoothed.length; j++) {
        if (isMax ? smoothed[j] < rightOpposite : smoothed[j] > rightOpposite) {
          rightOpposite = smoothed[j];
        }
      }
      const prominence = isMax
        ? val - Math.max(leftOpposite, rightOpposite)
        : Math.min(leftOpposite, rightOpposite) - val;
      return prominence >= minProminence;
    });
  }

  return {
    peaks: filterByProminence(peaks, true),
    valleys: filterByProminence(valleys, false),
    smoothed,
  };
}
