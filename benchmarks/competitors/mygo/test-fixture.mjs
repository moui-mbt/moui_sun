import { createHash } from "node:crypto";

import {
  BASELINE_CONTEXT_PATH,
  EXPECTED_PAIRED_PROTOCOL,
  EXPECTED_PAIRED_WORKLOAD_BOUNDARY,
  EXPECTED_MYGO_CHECKSUM,
  EXPECTED_MYGO_COMMIT,
  EXPECTED_MYGO_MOD_SHA256,
  EXPECTED_MYGO_PUBLISHED_AT,
  EXPECTED_MYGO_VERSION,
  EXPECTED_MYGO_ZIP_SHA256,
  EXPECTED_MINIMUM_GO,
  EXPECTED_PROTOCOL,
  EXPECTED_SCENE_IDS,
  EXPECTED_WORKLOAD_BOUNDARY,
  HARNESS_FILES,
  LAYER_SCENE,
  SCENE_DEFINITIONS,
} from "./validate-report.mjs";

const SCENE_WIDTH = 512;
const SCENE_HEIGHT = 512;
const PIXEL_COUNT = SCENE_WIDTH * SCENE_HEIGHT;
const STRIDE = SCENE_WIDTH * 4;
const PIX_LENGTH = STRIDE * SCENE_HEIGHT;
const ALPHA_255_COUNT = PIXEL_COUNT;
const SHADOW_BAND_Y_MIN = 252;
const SHADOW_BAND_Y_MAX = 344;
const SHADOW_CHANGED_PIXELS = 18000;
const SHADOW_CHANGED_INSIDE = 15000;
const SHADOW_CHANGED_OUTSIDE = 3000;

const FIXTURE_NONCLEAR = {
  rect: 200704,
  rounded: 190160,
  gradient: 234547,
  shadow: 229580,
  text: 23638,
  image: 172825,
  clip: 181000,
  transform: 202700,
};

const FIXTURE_BASE_MS = {
  rect: 1.1,
  rounded: 1.8,
  gradient: 2.4,
  shadow: 3.2,
  text: 1.6,
  image: 2.9,
  clip: 2.1,
  transform: 3.5,
};

function sha256Text(text) {
  return `sha256:${createHash("sha256").update(text).digest("hex")}`;
}

function syntheticHarnessFiles() {
  const files = {};
  for (const name of HARNESS_FILES) {
    files[name] = sha256Text(`fixture-source:${name}`);
  }
  return files;
}

function fingerprintForFiles(files) {
  const manifest = [...HARNESS_FILES]
    .sort()
    .map(name => `${name} ${files[name]}\n`)
    .join("");
  return sha256Text(manifest);
}

function recomputeStatistics(samples) {
  const ordered = [...samples].sort((left, right) => left - right);
  const length = ordered.length;
  let median = ordered[Math.floor(length / 2)];
  if (length % 2 === 0) {
    median = (ordered[length / 2 - 1] + ordered[length / 2]) / 2;
  }
  const p95Index = Math.min(
    length - 1,
    Math.max(0, Math.ceil(0.95 * length) - 1),
  );
  const total = samples.reduce((sum, sample) => sum + sample, 0);
  return {
    sampleCount: length,
    medianMs: median,
    p95Ms: ordered[p95Index],
    minMs: ordered[0],
    maxMs: ordered[length - 1],
    meanMs: total / length,
    elapsedMs: total,
    iterationsPerSecond: length / (total / 1000),
    samplesMs: [...samples],
  };
}

function fixtureSamples(sceneId, sceneIndex, profile, timingShift) {
  const count = profile === "full" ? 21 : profile === "paired" ? 7 : 5;
  const base = FIXTURE_BASE_MS[sceneId] + timingShift;
  const samples = [];
  for (let index = 0; index < count; index += 1) {
    const jitter = ((index * 17 + sceneIndex * 5) % 13) * 0.01;
    samples.push(Number((base + jitter).toFixed(6)));
  }
  return samples;
}

function fixtureFrame(sceneId) {
  const definition = SCENE_DEFINITIONS[sceneId];
  const nonclearPixels = FIXTURE_NONCLEAR[sceneId];
  return {
    width: SCENE_WIDTH,
    height: SCENE_HEIGHT,
    stride: STRIDE,
    pixLength: PIX_LENGTH,
    alpha255: ALPHA_255_COUNT,
    checksum: sha256Text(`fixture-frame:${sceneId}`),
    nonclearPixels,
    nonclearFraction: nonclearPixels / PIXEL_COUNT,
    clearRGBA: { ...definition.clear },
    coverageBounds: { ...definition.coverage },
  };
}

function fixtureShadowControlFrame() {
  const definition = SCENE_DEFINITIONS.shadow;
  const nonclearPixels = 220000;
  return {
    width: SCENE_WIDTH,
    height: SCENE_HEIGHT,
    stride: STRIDE,
    pixLength: PIX_LENGTH,
    alpha255: ALPHA_255_COUNT,
    checksum: sha256Text("fixture-shadow-control-frame"),
    nonclearPixels,
    nonclearFraction: nonclearPixels / PIXEL_COUNT,
    clearRGBA: { ...definition.clear },
    coverageBounds: { ...definition.coverage },
  };
}

function fixtureSceneSpecific(sceneId) {
  switch (sceneId) {
    case "shadow":
      return {
        kind: "shadow-blur-material",
        passed: true,
        changedPixels: SHADOW_CHANGED_PIXELS,
        changedPixelsInsideBand: SHADOW_CHANGED_INSIDE,
        changedPixelsOutsideBand: SHADOW_CHANGED_OUTSIDE,
        minimumMaterialDifference: 1000,
      };
    case "text":
      return {
        kind: "text-line-bands",
        passed: true,
        lineInkPixels: [2149, 3610, 3058, 2701, 2935, 2778, 2714, 3689],
        minimumPerLine: 100,
      };
    case "image":
      return {
        kind: "image-destination-regions",
        passed: true,
        destinationNonclearPixels: [21600, 21600, 21600, 21600, 21600, 21600, 21600, 21600],
        minimumPerDestination: 10000,
        outsideNonclear: 0,
      };
    case "clip":
      return {
        kind: "clip-band-regions",
        passed: true,
        bandInkPixels: [45240, 45240, 45240, 45240],
        minimumPerBand: 10000,
        outsideNonclear: 0,
      };
    default:
      return { kind: "coverage-bounds", passed: true };
  }
}

function fixtureGate(sceneId, definition, frame, protocol) {
  const gate = {
    passed: true,
    deterministicRepeat: true,
    deterministicChecksumMatch: true,
    repeatFrameChecksums: [frame.checksum, frame.checksum],
    timedFramesMatchGate: true,
    timedFramesChecked: protocol.samples * protocol.iterations,
    cpuPath: true,
    scaleOne: true,
    painterCount: definition.expectedPainters,
    rootDrawBounds: {
      x: 0,
      y: 0,
      width: SCENE_WIDTH,
      height: SCENE_HEIGHT,
    },
    alphaAll255: true,
    nonblank: true,
    clearMatches: true,
    coverageWithinBounds: true,
    sceneSpecific: fixtureSceneSpecific(sceneId),
  };
  if (sceneId === "shadow") {
    gate.childDrawBounds = {
      x: 28,
      y: 28,
      width: SCENE_WIDTH,
      height: SCENE_HEIGHT,
    };
  }
  return gate;
}

function fixtureCommand(profile, runLabel) {
  const command = [
    "mygo-bench",
    "--json-out",
    `/tmp/fixture-${runLabel}.json`,
    "--md-out",
    `/tmp/fixture-${runLabel}.md`,
  ];
  if (profile === "smoke") command.push("--smoke");
  if (profile === "paired") command.push("--paired");
  return command;
}

export function makeFixtureReport(options = {}) {
  const {
    profile = "full",
    runLabel = "fixture",
    timingShift = 0,
    loadAverage = { oneMinute: 1.25, fiveMinutes: 0.9, fifteenMinute: 0.6 },
  } = options;
  const paired = profile === "paired";
  const expectedProtocol = paired ? EXPECTED_PAIRED_PROTOCOL : EXPECTED_PROTOCOL;
  const protocol = {
    id: expectedProtocol.id,
    sceneWidth: SCENE_WIDTH,
    sceneHeight: SCENE_HEIGHT,
    scaleFactor: 1,
    warmup: profile === "full" ? 2 : 1,
    samples: profile === "full" ? 21 : paired ? 7 : 5,
    iterations: 1,
    buildMode: expectedProtocol.buildMode,
    timedOperation: expectedProtocol.timedOperation,
    clock: expectedProtocol.clock,
    statistic: expectedProtocol.statistic,
    sceneIDs: [...EXPECTED_SCENE_IDS],
  };
  const harnessFiles = syntheticHarnessFiles();
  const shadowFrame = fixtureFrame("shadow");
  const controlFrame = fixtureShadowControlFrame();
  const observedSecond = runLabel === "run2" ? 31 : 30;
  const observedAtUtc = `2026-12-27T16:${observedSecond}:00Z`;
  const observedAtLocal = `2026-12-28T00:${observedSecond}:00+08:00`;
  const scenes = [];

  for (const [index, sceneId] of EXPECTED_SCENE_IDS.entries()) {
    if (sceneId === "layer") {
      scenes.push({
        id: LAYER_SCENE.id,
        status: LAYER_SCENE.status,
        description: LAYER_SCENE.description,
        skipReason: LAYER_SCENE.skipReason,
      });
      continue;
    }
    const definition = SCENE_DEFINITIONS[sceneId];
    const frame = fixtureFrame(sceneId);
    const statistics = recomputeStatistics(
      fixtureSamples(sceneId, index, profile, timingShift),
    );
    scenes.push({
      id: sceneId,
      status: "measured",
      description: definition.description,
      size: { width: SCENE_WIDTH, height: SCENE_HEIGHT },
      sampleCount: protocol.samples * protocol.iterations,
      iterations: protocol.iterations,
      warmup: protocol.warmup,
      frame,
      gate: fixtureGate(sceneId, definition, frame, protocol),
      statistics,
    });
  }

  return {
    schemaVersion: 1,
    kind: paired ? "moui-sun-mygo-paired-cpu-bench" : "moui-sun-mygo-cpu-bench",
    status: "measured",
    profile,
    observedAt: observedAtLocal,
    observedAtUtc,
    observedAtLocal,
    timezone: "Asia/Shanghai",
    command: fixtureCommand(profile, runLabel),
    protocol,
    workloadBoundary: paired
      ? {
          ...EXPECTED_PAIRED_WORKLOAD_BOUNDARY,
          includes: [...EXPECTED_PAIRED_WORKLOAD_BOUNDARY.includes],
          baselineIncludes: [...EXPECTED_PAIRED_WORKLOAD_BOUNDARY.baselineIncludes],
          caveat:
            "Paired raster workload: the MyGo scene is built once (mount, layout, and paint excluded from timing) and each timed call only rasterizes the prebuilt display list; Sun's prebuilt draw-command batch is the matching renderer-frame work only workload class. This report contains no pooled full-pipeline timings and no superiority claim: do not pool the two workload classes; ratios may only be computed by a paired driver that runs both harnesses interleaved on the same host.",
        }
      : {
          ...EXPECTED_WORKLOAD_BOUNDARY,
          includes: [...EXPECTED_WORKLOAD_BOUNDARY.includes],
          baselineIncludes: [...EXPECTED_WORKLOAD_BOUNDARY.baselineIncludes],
          caveat:
            "MyGo's ui.Render includes the full headless mount/layout/paint/raster/allocation pipeline. Published Sun and Skia paired evidence measures renderer-frame work only. These are separate workload classes: compare side-by-side labels only; do not pool data, compute ratios, or infer superiority.",
        },
    host: {
      os: "linux",
      distribution: "Fixture Linux",
      version: "fixture",
      kernel: "fixture-kernel",
      architecture: "x86_64",
      cpuModel: "Fixture Synthetic CPU",
      logicalCPUs: 16,
      sockets: 2,
      physicalCores: 8,
      threadsPerCore: 2,
      virtualization: "fixture-synthetic",
      gpu: {
        physical: "none observed",
        devices: [],
        acceleration: "none observed in the fixture MYGO_GPU=0 path",
      },
      powerMode: {
        label: "fixture-fixed",
        source: "fixture synthetic",
      },
      loadAverage,
      timezone: "Asia/Shanghai",
    },
    toolchain: {
      goVersion: "go1.27.3",
      minimumGoVersion: EXPECTED_MINIMUM_GO,
      goBinary: "/home/fixture/.cache/mygo-bench/toolchains/go1.27.3/bin/go",
      goBinarySha256: sha256Text("fixture-go-binary"),
      gomodcache: "/home/fixture/.cache/mygo-bench/gomodcache",
      gocache: "/home/fixture/.cache/mygo-bench/gocache",
      goos: "linux",
      goarch: "amd64",
      cgoEnabled: "0",
      gotoolchain: "local",
      buildMode: "release (fixture Go compiler defaults)",
      buildCommand:
        "go build -trimpath -buildvcs=false -o /home/fixture/.cache/mygo-bench/build/mygo-bench .",
      buildFlags: ["-trimpath", "-buildvcs=false"],
      harnessBinary: "/home/fixture/.cache/mygo-bench/build/mygo-bench",
      harnessBinarySha256: sha256Text("fixture-harness-binary"),
      module: {
        path: "github.com/egoist/mygo",
        version: EXPECTED_MYGO_VERSION,
        checksum: EXPECTED_MYGO_CHECKSUM,
        zipSha256: EXPECTED_MYGO_ZIP_SHA256,
        modSha256: EXPECTED_MYGO_MOD_SHA256,
        minimumGoVersion: EXPECTED_MINIMUM_GO,
      },
      dependencies: [
        {
          path: "github.com/ebitengine/purego",
          version: "v0.11.1",
          sum: "h1:fixture-purego",
        },
        {
          path: "github.com/egoist/mygo",
          version: EXPECTED_MYGO_VERSION,
          sum: EXPECTED_MYGO_CHECKSUM,
        },
        {
          path: "github.com/go-text/typesetting",
          version: "v0.3.5",
          sum: "h1:fixture-typesetting",
        },
        {
          path: "golang.org/x/image",
          version: "v0.46.0",
          sum: "h1:fixture-image",
        },
        {
          path: "golang.org/x/text",
          version: "v0.43.0",
          sum: "h1:fixture-text",
        },
      ],
    },
    repository: {
      root: "/home/fixture/repo",
      head: "0123456789abcdef0123456789abcdef01234567",
      branch: "fixture/mygo-bench",
      cleanStart: true,
      dirtyPaths: [],
      harnessFingerprint: fingerprintForFiles(harnessFiles),
      harnessFiles,
    },
    mygo: {
      id: "mygo",
      name: "MyGo",
      repository: "https://github.com/egoist/mygo",
      version: EXPECTED_MYGO_VERSION,
      commit: EXPECTED_MYGO_COMMIT,
      publishedAt: EXPECTED_MYGO_PUBLISHED_AT,
      minimumGoVersion: EXPECTED_MINIMUM_GO,
      pinSource: "Synthetic validator fixture; not measured benchmark identity evidence.",
      pinRationale:
        "Fixture mirrors the pinned beta.14 schema for validator tests; not a measurement claim.",
      identityObservedAt: "2026-12-28T00:27:01+08:00",
      newerTags: [
        {
          tag: "v1.0.0-beta.15",
          commit: "646d637b824b4836faaec20f4203d08679d149e4",
          publishedAt: "2026-12-22T23:27:40Z",
        },
        {
          tag: "v1.0.0-beta.16",
          commit: "0ead0c07101e904f82fa9d5882052007ae6ed87c",
          publishedAt: "2026-12-25T00:44:05Z",
        },
        {
          tag: "v1.0.0-beta.17",
          commit: "a50dce03bec3565d10d4550e736e162928b959e5",
          publishedAt: "2026-12-26T20:42:53Z",
        },
      ],
      versionDifference:
        "Official tags beta.15-beta.17 exist after beta.14; this synthetic fixture does not benchmark beta.17 and asserts no API/performance equivalence.",
      officialMainHead: {
        commit: "1111111111111111111111111111111111111111",
        committedAt: "2026-12-27T16:20:22Z",
        observedAt: "2026-12-28T00:27:01+08:00",
        note: "Synthetic fixture note; not measured.",
      },
      registryMainEvidence: {
        commit: "2222222222222222222222222222222222222222",
        observedAt: "2026-12-20",
        note: "Synthetic fixture note; not measured.",
      },
    },
    baselineContext: {
      path: BASELINE_CONTEXT_PATH,
      sha256: sha256Text("fixture baseline context"),
      comparison: "separate-label-only",
      paired: false,
      pooled: false,
      ratiosComputed: false,
      superiorityClaimed: false,
    },
    correctnessGate: {
      status: "passed",
      environment: {
        MYGO_GPU: "0",
        CGO_ENABLED: "0",
        GOTOOLCHAIN: "local",
        headlessRender: true,
        cpuPath: true,
        scaleFactor: 1,
        cachesOutsideRepo: true,
        binariesOutsideRepo: true,
        cleanStart: true,
      },
      shadowControl: {
        status: "passed",
        blurredChecksum: shadowFrame.checksum,
        controlFrame,
        deterministicRepeat: true,
        deterministicChecksumMatch: true,
        boundsValid: true,
        alphaAll255: true,
        cpuPath: true,
        scaleOne: true,
        clearMatches: true,
        nonblank: true,
        changedPixels: SHADOW_CHANGED_PIXELS,
        changedPixelsInsideBand: SHADOW_CHANGED_INSIDE,
        changedPixelsOutsideBand: SHADOW_CHANGED_OUTSIDE,
        materialBlurChanged: true,
        bandYMin: SHADOW_BAND_Y_MIN,
        bandYMax: SHADOW_BAND_Y_MAX,
      },
    },
    summary: {
      measured: 8,
      unavailable: 1,
      unavailableSceneIds: ["layer"],
    },
    scenes,
  };
}

function escapeMarkdownCell(text) {
  return String(text).replaceAll("|", "\\|");
}

export function fixtureMarkdown(report) {
  const paired = report.profile === "paired";
  const lines = [];
  lines.push(paired ? "# MyGo paired CPU raster benchmark" : "# MyGo headless CPU benchmark", "");
  lines.push(`- Status: \`${report.status}\``);
  lines.push(
    `- Observed: \`${report.observedAtLocal}\` (UTC \`${report.observedAtUtc}\`, \`${report.timezone}\`)`,
  );
  lines.push(
    `- Profile: \`${report.profile}\`, ${report.protocol.warmup} warmup, ${report.protocol.samples} sample batches, ${report.protocol.iterations} iteration per sample`,
  );
  lines.push(
    `- Surface: ${report.protocol.sceneWidth}x${report.protocol.sceneHeight} at scale ${report.protocol.scaleFactor.toFixed(1)} on \`MYGO_GPU=0\``,
  );
  lines.push(`- Workload class: \`${report.workloadBoundary.class}\``);
  lines.push(`- Caveat: ${report.workloadBoundary.caveat}`);
  lines.push("", "## Scene results", "");
  lines.push(
    "| scene | status | median ms | p95 ms | samples | checksum | nonclear coverage | correctness |",
  );
  lines.push("| --- | --- | ---: | ---: | ---: | --- | ---: | --- |");
  for (const scene of report.scenes) {
    if (scene.status === "unavailable") {
      lines.push(
        `| ${scene.id} | unavailable | — | — | — | — | — | skipped: ${escapeMarkdownCell(scene.skipReason)} |`,
      );
      continue;
    }
    lines.push(
      `| ${scene.id} | measured | ${scene.statistics.medianMs.toFixed(6)} | ${scene.statistics.p95Ms.toFixed(6)} | ${scene.sampleCount} | \`${scene.frame.checksum}\` | ${scene.frame.nonclearFraction.toFixed(4)} | passed |`,
    );
  }
  lines.push(
    "",
    paired
      ? "No timings exist for unavailable scenes. Timed values are CPU rasterization of a prebuilt display list only (mount, layout, and paint excluded); they are not comparable with full-pipeline `ui.Render` timings. This report contains no Sun/Skia ratios, pooled timings, or superiority claim."
      : "No timings exist for unavailable scenes. This report contains no Sun/Skia ratios, pooled timings, or superiority claim.",
    "",
  );
  lines.push("## Correctness gate", "");
  lines.push(
    `- Status: \`${report.correctnessGate.status}\`; two fresh renders per scene matched byte-for-byte and by SHA-256.`,
  );
  lines.push(
    paired
      ? `- \`MYGO_GPU=${report.correctnessGate.environment.MYGO_GPU}\`, CPU path observed, scale factor ${report.correctnessGate.environment.scaleFactor.toFixed(1)}, headless \`ui.Render\` gate only; timed values are \`Tester.Image()\` rasterizations of the prebuilt display list built once per scene.`
      : `- \`MYGO_GPU=${report.correctnessGate.environment.MYGO_GPU}\`, CPU path observed, scale factor ${report.correctnessGate.environment.scaleFactor.toFixed(1)}, headless \`ui.Render\` only.`,
  );
  lines.push(
    `- Shadow blur was deterministic and changed ${report.correctnessGate.shadowControl.changedPixels} pixels vs the no-blur control (${report.correctnessGate.shadowControl.changedPixelsInsideBand} inside y=${report.correctnessGate.shadowControl.bandYMin}..${report.correctnessGate.shadowControl.bandYMax}, ${report.correctnessGate.shadowControl.changedPixelsOutsideBand} outside that band); control checksum \`${report.correctnessGate.shadowControl.controlFrame.checksum}\`.`,
  );
  lines.push(
    "- Timed/warmup renders matched the gate frame for every measured scene.",
    "",
  );
  lines.push("## Measurement metadata", "");
  lines.push(
    `- Host: ${report.host.distribution}, ${report.host.architecture}, kernel \`${report.host.kernel}\`, \`${report.host.cpuModel}\`, ${report.host.os}, ${report.host.logicalCPUs} logical CPUs (${report.host.sockets} sockets, ${report.host.physicalCores} physical cores, ${report.host.threadsPerCore} thread/core), virtualization \`${report.host.virtualization}\`.`,
  );
  lines.push(
    `- GPU: ${report.host.gpu.physical}; acceleration: ${report.host.gpu.acceleration}.`,
  );
  lines.push(
    `- Power mode: \`${report.host.powerMode.label}\` (${report.host.powerMode.source}). Load average: ${report.host.loadAverage.oneMinute.toFixed(2)} / ${report.host.loadAverage.fiveMinutes.toFixed(2)} / ${report.host.loadAverage.fifteenMinute.toFixed(2)}.`,
  );
  lines.push(
    `- Toolchain: \`${report.toolchain.goVersion}\` (minimum \`${report.toolchain.minimumGoVersion}\`), \`GOTOOLCHAIN=${report.toolchain.gotoolchain}\`, \`CGO_ENABLED=${report.toolchain.cgoEnabled}\`, Go \`${report.toolchain.goos}/${report.toolchain.goarch}\`.`,
  );
  lines.push(
    `- Harness binary SHA-256: \`${report.toolchain.harnessBinarySha256}\`; Go binary SHA-256: \`${report.toolchain.goBinarySha256}\`.`,
  );
  lines.push(
    `- MyGo: \`${report.mygo.version}\` at \`${report.mygo.commit}\` (published \`${report.mygo.publishedAt}\`); official main observed at \`${report.mygo.officialMainHead.commit}\`.`,
  );
  lines.push(
    `- Repository: branch \`${report.repository.branch}\`, clean start \`${report.repository.cleanStart}\`, head \`${report.repository.head}\`, harness fingerprint \`${report.repository.harnessFingerprint}\`.`,
  );
  lines.push(
    `- Baseline context: \`${report.baselineContext.path}\` at \`${report.baselineContext.sha256}\`; separate labels only, paired=${report.baselineContext.paired}, pooled=${report.baselineContext.pooled}, ratios=${report.baselineContext.ratiosComputed}, superiority=${report.baselineContext.superiorityClaimed}.`,
  );
  return `${lines.join("\n")}\n`;
}
