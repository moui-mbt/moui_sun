// Deterministic, dependency-free model for bounded soak smoke runs.
//
// A seeded LCG drives every sample so two runs with the same seed/config
// produce byte-identical reports. No wall clock, Math.random, or host data
// enters the sample stream; host/build metadata is injected by the runner
// and excluded from the deterministic fingerprint.

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function percentile(sortedValues, fraction) {
  if (!Array.isArray(sortedValues) || sortedValues.length === 0) return null;
  const index = Math.ceil(fraction * sortedValues.length) - 1;
  return sortedValues[Math.min(Math.max(index, 0), sortedValues.length - 1)];
}

export function summarizeFrameMs(samples) {
  if (!Array.isArray(samples) || samples.length === 0) {
    return { count: 0, median: null, p95: null, min: null, max: null };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
  return {
    count: sorted.length,
    median: roundTo(median, 3),
    p95: roundTo(percentile(sorted, 0.95), 3),
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

export function roundTo(value, decimals = 3) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function buildDeterministicSamples({ seed, frames, durationSeconds }) {
  const random = mulberry32(seed);
  const frameMs = [];
  const events = [];
  for (let frame = 0; frame < frames; frame += 1) {
    const base = 8 + random() * 8;
    const jitter = random() * 4;
    frameMs.push(roundTo(base + jitter, 3));
    if (frame % 12 === 11) {
      events.push({
        kind: "frame",
        frameIndex: frame,
        timestampSeconds: roundTo((frame + 1) * (durationSeconds / frames), 3),
        frameMs: frameMs[frame],
      });
    }
  }
  return { frameMs, events };
}

export function buildDeterministicMemorySamples({
  seed,
  frames,
  durationSeconds,
  source = "allocated",
}) {
  const random = mulberry32((seed ^ 0x9e3779b9) >>> 0);
  const samples = [];
  for (let frame = 0; frame < frames; frame += 1) {
    const drift = frame * 0.4;
    const noise = roundTo(random() * 2, 3);
    const value = roundTo(256 + drift + noise, 3);
    samples.push({
      frameIndex: frame,
      timestampSeconds: roundTo((frame + 1) * (durationSeconds / frames), 3),
      value,
      source,
    });
  }
  return samples;
}

export function buildDeterministicFallbackEvents({
  frames,
  backend,
  rendererPath,
}) {
  const events = [];
  if (frames > 7) {
    events.push({
      kind: "cpu-fallback",
      frameIndex: 7,
      backend,
      rendererPath,
      reason: "deterministic-smoke-injected-fallback",
      source: "deterministic-smoke",
      observed: true,
    });
  }
  return events;
}

export function buildDeterministicDeviceLossEvents({ frames, backend }) {
  const events = [];
  if (backend !== "cpu" && frames > 13) {
    events.push({
      kind: "gpu-device-lost",
      frameIndex: 13,
      backend,
      reason: "deterministic-smoke-injected-device-loss",
      source: "deterministic-smoke",
      observed: true,
    });
  }
  return events;
}
