export const PAIRED_SCHEMA_VERSION = 1;
export const PAIRED_KIND = "moui-sun-nsgo-paired-evidence";
export const FIXED_SCENE_SIZE = 512;
export const FIXED_SCALE_FACTOR = 1;
export const FIXED_WARMUP = 1;
export const FIXED_SAMPLES = 7;
export const FIXED_ITERATIONS = 1;
export const GATE_FACTOR = 1.1;
export const NSGO_PIN = Object.freeze({
  tag: "v0.7.1-nightly.20261227",
  tagObject: "cd4cd4ed6ed5ce11dc68026dbee44f3641695715",
  commit: "06aaa171e966189e5dfdf5729cbfae9d06911d65",
  goModFloor: "go 1.27.5",
});
export const FONT_SHA256 =
  "5c1247acef7f2b8522a31742c76d6adcb5569bacc0be7ceaa4dc39dd252ce895";

// Scenes whose executed work is matched under the playback protocol:
// Sun renders a prebuilt DrawCommand batch; NSGo plays back a prebuilt
// Drawing through nsgotest.Render. Both sides only rasterize recorded
// ops, with construction excluded from the timer.
export const MATCHED_SCENES = Object.freeze([
  "rect",
  "rounded",
  "gradient",
  "text",
  "image",
  "clip",
  "transform",
  "layer",
]);
// Present in both raw reports but never paired: Sun's shadow includes a
// live full-surface blur filter; NSGo has only the SetShadow card port.
export const NON_MATCHED = Object.freeze([
  { sun: "shadow", nsgo: "shadow-cards-only" },
]);
// The matched set plus the shadow pair, as raw-report scene ids.
export const SUN_SCENE_IDS = Object.freeze([...MATCHED_SCENES, "shadow"]);
export const NSGO_SCENE_IDS = Object.freeze([
  ...MATCHED_SCENES,
  "shadow-cards-only",
]);

export function sunScene(report, id) {
  const scene = report.scenes.find((entry) => entry.id === id);
  return scene
    ? {
        id,
        medianMs: scene.statistics.median_ms,
        p95Ms: scene.statistics.p95_ms,
        samplesMs: scene.statistics.samples_ms,
        checksum: scene.frame_checksum,
        unsupportedCommands: scene.unsupported_commands,
      }
    : null;
}

export function nsgoScene(report, id) {
  const scene = report.scenes.find((entry) => entry.id === id);
  return scene
    ? {
        id,
        medianMs: scene.statistics.medianMs,
        p95Ms: scene.statistics.p95Ms,
        samplesMs: scene.statistics.samplesMs,
        checksum: scene.checksum,
        repeatChecksum: scene.repeatChecksum,
        pngSha256: scene.pngSha256,
        nonzeroPixels: scene.nonzeroPixels,
        opaquePixels: scene.opaquePixels,
        distinctPixels: scene.distinctPixels,
        unsupportedCommands: scene.unsupportedCommands,
        correctness: scene.correctness,
      }
    : null;
}

export function roundStats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const median = n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const rank = Math.max(1, Math.min(n, Math.ceil(0.95 * n)));
  return { median, p95: sorted[rank - 1], min: sorted[0], max: sorted[n - 1] };
}

// Evaluates the CPU gate for one matched scene across paired rounds.
// A scene passes only when Sun's p95 is <= 1.1x NSGo's p95 in every round.
export function evaluateScene(id, pairs) {
  const ratios = pairs.map(({ sun, nsgo }) => sun.p95Ms / nsgo.p95Ms);
  const gatePassed = ratios.every((ratio) => ratio <= GATE_FACTOR);
  const sunStats = roundStats(pairs.map((pair) => pair.sun.p95Ms));
  const nsgoStats = roundStats(pairs.map((pair) => pair.nsgo.p95Ms));
  return {
    id,
    rounds: pairs.map(({ round, sun, nsgo }) => ({
      round,
      sunP95Ms: sun.p95Ms,
      nsgoP95Ms: nsgo.p95Ms,
      ratio: sun.p95Ms / nsgo.p95Ms,
      sunMedianMs: sun.medianMs,
      nsgoMedianMs: nsgo.medianMs,
    })),
    sun: { medianOfP95Ms: sunStats.median, p95OfP95Ms: sunStats.p95 },
    nsgo: { medianOfP95Ms: nsgoStats.median, p95OfP95Ms: nsgoStats.p95 },
    gate: { factor: GATE_FACTOR, passed: gatePassed, ratios },
  };
}
