#!/usr/bin/env node

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { validateReport } from "./validate-report.mjs";

export const REPEAT_SCHEMA_VERSION = 1;
export const REPEAT_KIND = "moui-sun-mygo-repeat-consistency";
export const REPEAT_PROFILES = ["full", "smoke"];

const CHECK_LABELS = {
  inputValidationRun1: "run 1 report validation",
  inputValidationRun2: "run 2 report validation",
  profileMatchesExpected: "profile matches expected profile",
  reportEnvelopeIdentical: "report envelope",
  protocolIdentical: "protocol",
  stableHostIdentical: "host metadata excluding load average",
  toolchainIdentical: "toolchain",
  repositoryMetadataIdentical: "repository metadata",
  harnessFingerprintAndFilesIdentical: "harness fingerprint and source files",
  mygoIdentityIdentical: "MyGo identity",
  baselineContextIdentical: "baseline context reference",
  workloadBoundaryIdentical: "workload boundary",
  correctnessGateIdentical: "correctness gate",
  correctnessEnvironmentIdentical: "correctness environment",
  shadowControlIdentical: "shadow blur control",
  sceneSetsIdentical: "measured/unavailable scene sets",
  sceneMetadataIdentical: "scene metadata",
  sceneFramesAndCoverageIdentical: "scene frames, dimensions, coverage, and checksums",
  sceneGatesIdentical: "scene gates and deterministic repeat checksums",
  layerUnavailableIdentical: "explicit unavailable layer record",
};

function isPlainObject(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function deepEqual(left, right) {
  if (Object.is(left, right)) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((entry, index) => deepEqual(entry, right[index]))
    );
  }
  if (isPlainObject(left) && isPlainObject(right)) {
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    return (
      leftKeys.length === rightKeys.length &&
      leftKeys.every(
        (key, index) =>
          key === rightKeys[index] && deepEqual(left[key], right[key]),
      )
    );
  }
  return false;
}

function stableHost(host) {
  if (!isPlainObject(host)) {
    return null;
  }
  return {
    os: host.os,
    distribution: host.distribution,
    version: host.version,
    kernel: host.kernel,
    architecture: host.architecture,
    cpuModel: host.cpuModel,
    logicalCPUs: host.logicalCPUs,
    sockets: host.sockets,
    physicalCores: host.physicalCores,
    threadsPerCore: host.threadsPerCore,
    virtualization: host.virtualization,
    gpu: host.gpu,
    powerMode: host.powerMode,
    timezone: host.timezone,
  };
}

function reportEnvelope(report) {
  if (!isPlainObject(report)) {
    return null;
  }
  return {
    schemaVersion: report.schemaVersion,
    kind: report.kind,
    status: report.status,
    profile: report.profile,
    timezone: report.timezone,
  };
}

function repositoryMetadata(repository) {
  if (!isPlainObject(repository)) {
    return null;
  }
  return {
    root: repository.root,
    head: repository.head,
    branch: repository.branch,
    cleanStart: repository.cleanStart,
    dirtyPaths: repository.dirtyPaths,
  };
}

function harnessIdentity(repository) {
  if (!isPlainObject(repository)) {
    return null;
  }
  return {
    harnessFingerprint: repository.harnessFingerprint,
    harnessFiles: repository.harnessFiles,
  };
}

function sceneMap(scenes) {
  const map = new Map();
  if (!Array.isArray(scenes)) {
    return map;
  }
  for (const scene of scenes) {
    if (isPlainObject(scene) && typeof scene.id === "string" && !map.has(scene.id)) {
      map.set(scene.id, scene);
    }
  }
  return map;
}

function sceneSet(scenes) {
  if (!Array.isArray(scenes)) {
    return null;
  }
  return scenes
    .filter(
      scene =>
        isPlainObject(scene) &&
        typeof scene.id === "string" &&
        typeof scene.status === "string",
    )
    .map(scene => `${scene.id}:${scene.status}`)
    .sort();
}

function sceneMetadata(scene) {
  if (!isPlainObject(scene)) {
    return null;
  }
  return {
    id: scene.id,
    status: scene.status,
    description: scene.description,
    skipReason: scene.skipReason ?? null,
    size: scene.size ?? null,
    sampleCount: scene.sampleCount ?? null,
    iterations: scene.iterations ?? null,
    warmup: scene.warmup ?? null,
  };
}

function frameCoreMatches(firstFrame, secondFrame) {
  if (!isPlainObject(firstFrame) || !isPlainObject(secondFrame)) {
    return false;
  }
  return [
    ["width", firstFrame.width, secondFrame.width],
    ["height", firstFrame.height, secondFrame.height],
    ["stride", firstFrame.stride, secondFrame.stride],
    ["pixLength", firstFrame.pixLength, secondFrame.pixLength],
    ["alpha255", firstFrame.alpha255, secondFrame.alpha255],
    ["clearRGBA", firstFrame.clearRGBA, secondFrame.clearRGBA],
  ].every(([, left, right]) => deepEqual(left, right));
}

function frameCoverageMatches(firstFrame, secondFrame) {
  if (!isPlainObject(firstFrame) || !isPlainObject(secondFrame)) {
    return false;
  }
  return [
    ["nonclearPixels", firstFrame.nonclearPixels, secondFrame.nonclearPixels],
    ["nonclearFraction", firstFrame.nonclearFraction, secondFrame.nonclearFraction],
    ["coverageBounds", firstFrame.coverageBounds, secondFrame.coverageBounds],
  ].every(([, left, right]) => deepEqual(left, right));
}

function frameChecksumMatches(firstFrame, secondFrame) {
  if (!isPlainObject(firstFrame) || !isPlainObject(secondFrame)) {
    return false;
  }
  return (
    typeof firstFrame.checksum === "string" &&
    firstFrame.checksum === secondFrame.checksum
  );
}

function scenesHaveMatchingSets(firstReport, secondReport) {
  if (!Array.isArray(firstReport?.scenes) || !Array.isArray(secondReport?.scenes)) {
    return false;
  }
  const firstSet = sceneSet(firstReport.scenes);
  const secondSet = sceneSet(secondReport.scenes);
  return (
    firstSet !== null &&
    secondSet !== null &&
    firstSet.length === firstReport.scenes.length &&
    secondSet.length === secondReport.scenes.length &&
    deepEqual(firstSet, secondSet)
  );
}

function orderedSceneIDs(firstReport, secondReport) {
  const ids = [];
  const seen = new Set();
  for (const report of [firstReport, secondReport]) {
    if (!Array.isArray(report?.scenes)) {
      continue;
    }
    for (const scene of report.scenes) {
      if (
        isPlainObject(scene) &&
        typeof scene.id === "string" &&
        !seen.has(scene.id)
      ) {
        seen.add(scene.id);
        ids.push(scene.id);
      }
    }
  }
  return ids;
}

function extractTiming(statistics) {
  if (!isPlainObject(statistics)) {
    return null;
  }
  return {
    sampleCount: statistics.sampleCount,
    medianMs: statistics.medianMs,
    p95Ms: statistics.p95Ms,
    minMs: statistics.minMs,
    maxMs: statistics.maxMs,
    meanMs: statistics.meanMs,
    elapsedMs: statistics.elapsedMs,
    iterationsPerSecond: statistics.iterationsPerSecond,
    samplesMs: Array.isArray(statistics.samplesMs)
      ? [...statistics.samplesMs]
      : statistics.samplesMs,
  };
}

function runMetadata(report) {
  if (!isPlainObject(report)) {
    return null;
  }
  return {
    observedAtUtc: report.observedAtUtc ?? null,
    observedAtLocal: report.observedAtLocal ?? null,
    timezone: report.timezone ?? null,
    command: Array.isArray(report.command) ? [...report.command] : null,
    loadAverage: isPlainObject(report.host?.loadAverage)
      ? { ...report.host.loadAverage }
      : null,
  };
}

function sharedMetadata(report) {
  if (!isPlainObject(report)) {
    return null;
  }
  return {
    protocol: report.protocol ?? null,
    host: stableHost(report.host),
    toolchain: report.toolchain ?? null,
    mygo: report.mygo ?? null,
    repository: report.repository ?? null,
    baselineContext: report.baselineContext ?? null,
    workloadBoundary: report.workloadBoundary ?? null,
    correctnessGate: report.correctnessGate ?? null,
    summary: report.summary ?? null,
  };
}

function validateInput(label, report, expectedProfile, inputErrors) {
  if (!isPlainObject(report)) {
    inputErrors.push(`${label}: report must be a JSON object`);
    return false;
  }
  let result;
  try {
    result = validateReport(report, { expectedProfile });
  } catch (error) {
    inputErrors.push(`${label}: validation threw ${error.message}`);
    return false;
  }
  for (const error of result.errors) {
    inputErrors.push(`${label}: ${error}`);
  }
  return result.errors.length === 0;
}

function checkLayerRecord(firstReport, secondReport) {
  if (!Array.isArray(firstReport?.scenes) || !Array.isArray(secondReport?.scenes)) {
    return false;
  }
  const firstLayer = sceneMap(firstReport.scenes).get("layer");
  const secondLayer = sceneMap(secondReport.scenes).get("layer");
  return Boolean(
    firstLayer &&
      secondLayer &&
      firstLayer.status === "unavailable" &&
      secondLayer.status === "unavailable" &&
      deepEqual(firstLayer, secondLayer),
  );
}

function compareSceneRecords(firstReport, secondReport, firstMap, secondMap) {
  let metadataMatches = true;
  let framesAndCoverageMatch = true;
  let gatesMatch = true;
  const ids = new Set([...firstMap.keys(), ...secondMap.keys()]);

  for (const id of ids) {
    const firstScene = firstMap.get(id);
    const secondScene = secondMap.get(id);
    if (
      !firstScene ||
      !secondScene ||
      !deepEqual(sceneMetadata(firstScene), sceneMetadata(secondScene))
    ) {
      metadataMatches = false;
    }

    const firstUnavailable = firstScene?.status === "unavailable";
    const secondUnavailable = secondScene?.status === "unavailable";
    if (firstUnavailable !== secondUnavailable) {
      framesAndCoverageMatch = false;
      gatesMatch = false;
      continue;
    }
    if (firstUnavailable && secondUnavailable) {
      if (
        (firstScene.frame ?? null) !== null ||
        (secondScene.frame ?? null) !== null
      ) {
        framesAndCoverageMatch = false;
      }
      if (
        (firstScene.gate ?? null) !== null ||
        (secondScene.gate ?? null) !== null
      ) {
        gatesMatch = false;
      }
      continue;
    }
    if (!deepEqual(firstScene?.frame ?? null, secondScene?.frame ?? null)) {
      framesAndCoverageMatch = false;
    }
    if (!deepEqual(firstScene?.gate ?? null, secondScene?.gate ?? null)) {
      gatesMatch = false;
    }
  }

  return { metadataMatches, framesAndCoverageMatch, gatesMatch };
}

function sceneOutput(id, firstScene, secondScene) {
  const commonStatus =
    firstScene && secondScene && firstScene.status === secondScene.status
      ? firstScene.status
      : "mismatch";
  const output = {
    id,
    status: commonStatus,
    description:
      firstScene?.description ?? secondScene?.description ?? null,
    frameMatches: null,
    dimensionsMatch: null,
    coverageMatches: null,
    checksumMatches: null,
    gateMatches: null,
    run1: {
      checksum: firstScene?.frame?.checksum ?? null,
      nonclearFraction: firstScene?.frame?.nonclearFraction ?? null,
      skipReason: firstScene?.skipReason ?? null,
      timing: extractTiming(firstScene?.statistics),
    },
    run2: {
      checksum: secondScene?.frame?.checksum ?? null,
      nonclearFraction: secondScene?.frame?.nonclearFraction ?? null,
      skipReason: secondScene?.skipReason ?? null,
      timing: extractTiming(secondScene?.statistics),
    },
  };

  const firstUnavailable = firstScene?.status === "unavailable";
  const secondUnavailable = secondScene?.status === "unavailable";
  if (firstUnavailable && secondUnavailable) {
    output.dimensionsMatch = null;
    output.coverageMatches = null;
    output.checksumMatches = null;
    output.gateMatches = null;
    return output;
  }

  const firstFrame = firstScene?.frame ?? null;
  const secondFrame = secondScene?.frame ?? null;
  output.frameMatches = deepEqual(firstFrame, secondFrame);
  output.dimensionsMatch = frameCoreMatches(firstFrame, secondFrame);
  output.coverageMatches = frameCoverageMatches(firstFrame, secondFrame);
  output.checksumMatches = frameChecksumMatches(firstFrame, secondFrame);
  output.gateMatches = deepEqual(
    firstScene?.gate ?? null,
    secondScene?.gate ?? null,
  );
  return output;
}

export function compareReports(firstReport, secondReport, options = {}) {
  const expectedProfile = options.expectedProfile ?? "full";
  if (!REPEAT_PROFILES.includes(expectedProfile)) {
    throw new Error(
      `expectedProfile must be one of ${REPEAT_PROFILES.join(", ")}`,
    );
  }

  const inputErrors = [];
  const inputValidationRun1 = validateInput(
    "run1",
    firstReport,
    expectedProfile,
    inputErrors,
  );
  const inputValidationRun2 = validateInput(
    "run2",
    secondReport,
    expectedProfile,
    inputErrors,
  );

  const firstMap = sceneMap(firstReport?.scenes);
  const secondMap = sceneMap(secondReport?.scenes);
  const sceneComparison = compareSceneRecords(
    firstReport,
    secondReport,
    firstMap,
    secondMap,
  );

  const checks = {
    inputValidationRun1,
    inputValidationRun2,
    profileMatchesExpected:
      isPlainObject(firstReport) &&
      isPlainObject(secondReport) &&
      firstReport.profile === expectedProfile &&
      secondReport.profile === expectedProfile,
    reportEnvelopeIdentical: deepEqual(
      reportEnvelope(firstReport),
      reportEnvelope(secondReport),
    ),
    protocolIdentical: deepEqual(
      firstReport?.protocol ?? null,
      secondReport?.protocol ?? null,
    ),
    stableHostIdentical: deepEqual(
      stableHost(firstReport?.host),
      stableHost(secondReport?.host),
    ),
    toolchainIdentical: deepEqual(
      firstReport?.toolchain ?? null,
      secondReport?.toolchain ?? null,
    ),
    repositoryMetadataIdentical: deepEqual(
      repositoryMetadata(firstReport?.repository),
      repositoryMetadata(secondReport?.repository),
    ),
    harnessFingerprintAndFilesIdentical: deepEqual(
      harnessIdentity(firstReport?.repository),
      harnessIdentity(secondReport?.repository),
    ),
    mygoIdentityIdentical: deepEqual(
      firstReport?.mygo ?? null,
      secondReport?.mygo ?? null,
    ),
    baselineContextIdentical: deepEqual(
      firstReport?.baselineContext ?? null,
      secondReport?.baselineContext ?? null,
    ),
    workloadBoundaryIdentical: deepEqual(
      firstReport?.workloadBoundary ?? null,
      secondReport?.workloadBoundary ?? null,
    ),
    correctnessGateIdentical: deepEqual(
      firstReport?.correctnessGate ?? null,
      secondReport?.correctnessGate ?? null,
    ),
    correctnessEnvironmentIdentical: deepEqual(
      firstReport?.correctnessGate?.environment ?? null,
      secondReport?.correctnessGate?.environment ?? null,
    ),
    shadowControlIdentical: deepEqual(
      firstReport?.correctnessGate?.shadowControl ?? null,
      secondReport?.correctnessGate?.shadowControl ?? null,
    ),
    sceneSetsIdentical: scenesHaveMatchingSets(firstReport, secondReport),
    sceneMetadataIdentical: sceneComparison.metadataMatches,
    sceneFramesAndCoverageIdentical:
      sceneComparison.framesAndCoverageMatch,
    sceneGatesIdentical: sceneComparison.gatesMatch,
    layerUnavailableIdentical: checkLayerRecord(firstReport, secondReport),
  };

  const consistencyErrors = [];
  if (!checks.profileMatchesExpected) {
    consistencyErrors.push(
      `profile must be ${expectedProfile} in both runs`,
    );
  }
  if (!checks.reportEnvelopeIdentical) {
    consistencyErrors.push("report envelope differs between run 1 and run 2");
  }
  if (!checks.protocolIdentical) {
    consistencyErrors.push("protocol differs between run 1 and run 2");
  }
  if (!checks.stableHostIdentical) {
    consistencyErrors.push(
      "stable host metadata differs between run 1 and run 2 (loadAverage excluded)",
    );
  }
  if (!checks.toolchainIdentical) {
    consistencyErrors.push(
      "toolchain metadata differs between run 1 and run 2",
    );
  }
  if (!checks.repositoryMetadataIdentical) {
    consistencyErrors.push(
      "repository metadata differs between run 1 and run 2",
    );
  }
  if (!checks.harnessFingerprintAndFilesIdentical) {
    consistencyErrors.push(
      "repository harness fingerprint or harness source files differ between run 1 and run 2",
    );
  }
  if (!checks.mygoIdentityIdentical) {
    consistencyErrors.push(
      "MyGo identity metadata differs between run 1 and run 2",
    );
  }
  if (!checks.baselineContextIdentical) {
    consistencyErrors.push(
      "baseline context reference differs between run 1 and run 2",
    );
  }
  if (!checks.workloadBoundaryIdentical) {
    consistencyErrors.push(
      "workload boundary declaration differs between run 1 and run 2",
    );
  }
  if (!checks.correctnessGateIdentical) {
    consistencyErrors.push(
      "correctness gate differs between run 1 and run 2",
    );
  }
  if (!checks.correctnessEnvironmentIdentical) {
    consistencyErrors.push(
      "correctness environment differs between run 1 and run 2",
    );
  }
  if (!checks.shadowControlIdentical) {
    consistencyErrors.push(
      "shadow blur control differs between run 1 and run 2",
    );
  }
  if (!checks.sceneSetsIdentical) {
    consistencyErrors.push(
      "measured/unavailable scene sets differ between run 1 and run 2",
    );
  }
  if (!checks.sceneMetadataIdentical) {
    consistencyErrors.push(
      "scene metadata differs between run 1 and run 2",
    );
  }
  if (!checks.sceneFramesAndCoverageIdentical) {
    consistencyErrors.push(
      "scene frames, dimensions, coverage, or checksums differ between run 1 and run 2",
    );
  }
  if (!checks.sceneGatesIdentical) {
    consistencyErrors.push(
      "scene gates or deterministic repeat checksums differ between run 1 and run 2",
    );
  }
  if (!checks.layerUnavailableIdentical) {
    consistencyErrors.push(
      "explicit unavailable layer record differs between run 1 and run 2",
    );
  }

  const errors = [...inputErrors, ...consistencyErrors];
  const passed = Object.values(checks).every(Boolean) && errors.length === 0;
  const scenes = orderedSceneIDs(firstReport, secondReport).map(id =>
    sceneOutput(id, firstMap.get(id), secondMap.get(id)),
  );

  return {
    schemaVersion: REPEAT_SCHEMA_VERSION,
    kind: REPEAT_KIND,
    status: passed ? "passed" : "failed",
    profile: expectedProfile,
    protocolId:
      firstReport?.protocol?.id ?? secondReport?.protocol?.id ?? null,
    comparison: {
      mode: "repeat-determinism-and-separate-timings",
      workloadClass:
        firstReport?.workloadBoundary?.class ??
        secondReport?.workloadBoundary?.class ??
        null,
      baselineClass:
        firstReport?.workloadBoundary?.baselineClass ??
        secondReport?.workloadBoundary?.baselineClass ??
        null,
      runTimings: "separate",
      pooled: false,
      ratiosComputed: false,
      superiorityClaimed: false,
      caveat:
        "Repeat checks verify stable metadata and deterministic frames across two runs. MyGo's full headless render pipeline remains a different workload class from published Sun and Skia renderer-frame-work-only baselines. Run 1 and run 2 timings are displayed separately: no pooling, ratios, or superiority claims.",
    },
    checks,
    errors,
    runs: {
      run1: runMetadata(firstReport),
      run2: runMetadata(secondReport),
    },
    metadata: sharedMetadata(firstReport),
    scenes,
  };
}

function escapeMarkdownCell(value) {
  return String(value ?? "—").replaceAll("|", "\\|").replaceAll(/\r?\n/g, " ");
}

function formatFixed(value, digits) {
  return Number.isFinite(value) ? value.toFixed(digits) : "—";
}

function formatLoadAverage(loadAverage) {
  if (!isPlainObject(loadAverage)) {
    return "unavailable";
  }
  return [
    formatFixed(loadAverage.oneMinute, 2),
    formatFixed(loadAverage.fiveMinutes, 2),
    formatFixed(loadAverage.fifteenMinute, 2),
  ].join(" / ");
}

function boolLabel(value) {
  return value ? "yes" : "no";
}

function frameMatchLabel(scene) {
  if (scene.status === "unavailable") {
    return "not applicable";
  }
  return [
    `dimensions ${boolLabel(scene.dimensionsMatch)}`,
    `coverage ${boolLabel(scene.coverageMatches)}`,
    `checksum ${boolLabel(scene.checksumMatches)}`,
    `gate ${boolLabel(scene.gateMatches)}`,
  ].join("; ");
}

export function renderMarkdown(result) {
  const metadata = result.metadata ?? {};
  const protocol = metadata.protocol ?? {};
  const host = metadata.host ?? {};
  const toolchain = metadata.toolchain ?? {};
  const moduleInfo = toolchain.module ?? {};
  const mygo = metadata.mygo ?? {};
  const repository = metadata.repository ?? {};
  const baselineContext = metadata.baselineContext ?? {};
  const workloadBoundary = metadata.workloadBoundary ?? {};
  const correctnessGate = metadata.correctnessGate ?? {};
  const correctnessEnvironment = correctnessGate.environment ?? {};
  const shadowControl = correctnessGate.shadowControl ?? {};
  const run1 = result.runs?.run1 ?? {};
  const run2 = result.runs?.run2 ?? {};
  const lines = [];

  lines.push("# MyGo headless CPU repeat consistency", "");
  lines.push(`- Status: \`${result.status}\``);
  lines.push(`- Profile: \`${result.profile}\`; protocol: \`${result.protocolId ?? "unavailable"}\``);
  lines.push(
    `- Runs: run 1 observed \`${run1.observedAtLocal ?? "unavailable"}\` (UTC \`${run1.observedAtUtc ?? "unavailable"}\`), run 2 observed \`${run2.observedAtLocal ?? "unavailable"}\` (UTC \`${run2.observedAtUtc ?? "unavailable"}\`).`,
  );
  lines.push(
    `- Protocol surface: ${protocol.sceneWidth ?? "—"}x${protocol.sceneHeight ?? "—"} at scale ${formatFixed(protocol.scaleFactor, 1)}, ${protocol.warmup ?? "—"} warmup, ${protocol.samples ?? "—"} sample batches, ${protocol.iterations ?? "—"} iteration per sample.`,
  );
  lines.push(
    `- Comparison mode: \`${result.comparison?.mode ?? "unavailable"}\`; pooled: \`${boolLabel(result.comparison?.pooled)}\`; ratios computed: \`${boolLabel(result.comparison?.ratiosComputed)}\`; superiority claimed: \`${boolLabel(result.comparison?.superiorityClaimed)}\`.`,
  );
  lines.push(
    `- Workload class: \`${workloadBoundary.class ?? result.comparison?.workloadClass ?? "unavailable"}\`; published baseline class: \`${workloadBoundary.baselineClass ?? result.comparison?.baselineClass ?? "unavailable"}\`.`,
  );
  lines.push(
    `- Workload caveat: ${workloadBoundary.caveat ?? result.comparison?.caveat ?? "unavailable"}`,
  );
  lines.push("", "## Metadata consistency", "");
  lines.push(
    `- Host: ${host.distribution ?? "unavailable"}, ${host.architecture ?? "unavailable"}, kernel \`${host.kernel ?? "unavailable"}\`, \`${host.cpuModel ?? "unavailable"}\`, ${host.os ?? "unavailable"}, ${host.logicalCPUs ?? "—"} logical CPUs (${host.sockets ?? "—"} sockets, ${host.physicalCores ?? "—"} physical cores, ${host.threadsPerCore ?? "—"} thread/core), virtualization \`${host.virtualization ?? "unavailable"}\`.`,
  );
  lines.push(
    `- GPU: ${host.gpu?.physical ?? "unavailable"}; acceleration: ${host.gpu?.acceleration ?? "unavailable"}.`,
  );
  lines.push(
    `- Power mode: \`${host.powerMode?.label ?? "unavailable"}\` (${host.powerMode?.source ?? "unavailable"}). Load average: run 1 ${formatLoadAverage(run1.loadAverage)}; run 2 ${formatLoadAverage(run2.loadAverage)}.`,
  );
  lines.push(
    `- Toolchain: \`${toolchain.goVersion ?? "unavailable"}\` (minimum \`${toolchain.minimumGoVersion ?? "unavailable"}\`), \`GOTOOLCHAIN=${toolchain.gotoolchain ?? "unavailable"}\`, \`CGO_ENABLED=${toolchain.cgoEnabled ?? "unavailable"}\`, Go \`${toolchain.goos ?? "unavailable"}/${toolchain.goarch ?? "unavailable"}\`; harness binary SHA-256 \`${toolchain.harnessBinarySha256 ?? "unavailable"}\`; Go binary SHA-256 \`${toolchain.goBinarySha256 ?? "unavailable"}\`.`,
  );
  lines.push(
    `- MyGo module: \`${moduleInfo.path ?? "unavailable"}\` \`${moduleInfo.version ?? "unavailable"}\`, checksum \`${moduleInfo.checksum ?? "unavailable"}\`, zip SHA-256 \`${moduleInfo.zipSha256 ?? "unavailable"}\`, mod SHA-256 \`${moduleInfo.modSha256 ?? "unavailable"}\`.`,
  );
  lines.push(
    `- MyGo identity: \`${mygo.version ?? "unavailable"}\` at \`${mygo.commit ?? "unavailable"}\` (published \`${mygo.publishedAt ?? "unavailable"}\`, minimum Go \`${mygo.minimumGoVersion ?? "unavailable"}\`); official main \`${mygo.officialMainHead?.commit ?? "unavailable"}\`. Version difference: ${mygo.versionDifference ?? "unavailable"}`,
  );
  lines.push(
    `- Repository: root \`${repository.root ?? "unavailable"}\`, branch \`${repository.branch ?? "unavailable"}\`, head \`${repository.head ?? "unavailable"}\`, clean start \`${repository.cleanStart ?? "unavailable"}\`, harness fingerprint \`${repository.harnessFingerprint ?? "unavailable"}\`.`,
  );
  lines.push(
    `- Published baseline context: \`${baselineContext.path ?? "unavailable"}\` SHA-256 \`${baselineContext.sha256 ?? "unavailable"}\`, comparison \`${baselineContext.comparison ?? "unavailable"}\`, paired \`${boolLabel(baselineContext.paired)}\`, pooled \`${boolLabel(baselineContext.pooled)}\`, ratios computed \`${boolLabel(baselineContext.ratiosComputed)}\`, superiority claimed \`${boolLabel(baselineContext.superiorityClaimed)}\`.`,
  );
  lines.push(
    `- Correctness gate: \`${correctnessGate.status ?? "unavailable"}\`; \`MYGO_GPU=${correctnessEnvironment.MYGO_GPU ?? "unavailable"}\`, \`CGO_ENABLED=${correctnessEnvironment.CGO_ENABLED ?? "unavailable"}\`, \`GOTOOLCHAIN=${correctnessEnvironment.GOTOOLCHAIN ?? "unavailable"}\`, headless render \`${boolLabel(correctnessEnvironment.headlessRender)}\`, CPU path \`${boolLabel(correctnessEnvironment.cpuPath)}\`, scale ${formatFixed(correctnessEnvironment.scaleFactor, 1)}.`,
  );
  lines.push(
    `- Shadow control: \`${shadowControl.status ?? "unavailable"}\`; deterministic repeat \`${boolLabel(shadowControl.deterministicRepeat)}\`, checksum match \`${boolLabel(shadowControl.deterministicChecksumMatch)}\`, control checksum \`${shadowControl.controlFrame?.checksum ?? "unavailable"}\`; blur changed ${shadowControl.changedPixels ?? "—"} pixels (${shadowControl.changedPixelsInsideBand ?? "—"} inside y=${shadowControl.bandYMin ?? "—"}..${shadowControl.bandYMax ?? "—"}, ${shadowControl.changedPixelsOutsideBand ?? "—"} outside that band).`,
  );
  lines.push("", "## Consistency checks", "");
  lines.push("| check | result |");
  lines.push("| --- | --- |");
  for (const [key, passed] of Object.entries(result.checks ?? {})) {
    lines.push(
      `| ${escapeMarkdownCell(CHECK_LABELS[key] ?? key)} | ${passed ? "passed" : "failed"} |`,
    );
  }
  lines.push("", "## Separate timings", "");
  lines.push(
    "| scene | status | run 1 median ms | run 1 p95 ms | run 1 batches | run 2 median ms | run 2 p95 ms | run 2 batches | note |",
  );
  lines.push("| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |");
  for (const scene of result.scenes ?? []) {
    const firstTiming = scene.run1?.timing;
    const secondTiming = scene.run2?.timing;
    let note = "separate per-run timing; not pooled";
    if (scene.status === "unavailable") {
      note = scene.run1?.skipReason === scene.run2?.skipReason
        ? scene.run1?.skipReason ?? "unavailable"
        : `run 1: ${scene.run1?.skipReason ?? "—"}; run 2: ${scene.run2?.skipReason ?? "—"}`;
    }
    lines.push(
      `| ${scene.id} | ${scene.status} | ${formatFixed(firstTiming?.medianMs, 6)} | ${formatFixed(firstTiming?.p95Ms, 6)} | ${firstTiming?.sampleCount ?? "—"} | ${formatFixed(secondTiming?.medianMs, 6)} | ${formatFixed(secondTiming?.p95Ms, 6)} | ${secondTiming?.sampleCount ?? "—"} | ${escapeMarkdownCell(note)} |`,
    );
  }
  lines.push("", "## Frame and gate consistency", "");
  lines.push(
    "| scene | status | run 1 checksum | run 2 checksum | run 1 coverage | run 2 coverage | frame/gate checks |",
  );
  lines.push("| --- | --- | --- | --- | ---: | ---: | --- |");
  for (const scene of result.scenes ?? []) {
    lines.push(
      `| ${scene.id} | ${scene.status} | \`${scene.run1?.checksum ?? "—"}\` | \`${scene.run2?.checksum ?? "—"}\` | ${formatFixed(scene.run1?.nonclearFraction, 4)} | ${formatFixed(scene.run2?.nonclearFraction, 4)} | ${frameMatchLabel(scene)} |`,
    );
  }
  lines.push("", "## Notes", "");
  lines.push(
    "- Raw timing samples are retained in the JSON evidence as `samplesMs` for run 1 and run 2; Markdown shows median, nearest-rank p95, and sample-batch counts.",
  );
  lines.push(
    "- Timings from run 1 and run 2 remain separate and are not pooled. No ratios are computed and no superiority is claimed. Unavailable scenes have no timing or checksum.",
  );
  lines.push(
    "- Published Sun and Skia values are renderer-frame-work-only baselines; display them side by side with MyGo's full-headless-render-pipeline label only, never pool or compare them as paired workload measurements.",
  );
  if ((result.errors ?? []).length > 0) {
    lines.push("", "## Consistency errors", "");
    for (const error of result.errors) {
      lines.push(`- ${escapeMarkdownCell(error)}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

function usage() {
  return [
    "usage: node benchmarks/competitors/mygo/repeat-consistency.mjs \\",
    "  --run1 <report1.json> --run2 <report2.json> \\",
    "  --json-out <consistency.json> --md-out <consistency.md> [--smoke]",
    "",
    "Validates two standalone MyGo headless CPU reports, checks stable metadata",
    "and deterministic frame/gate evidence, and preserves separate timings.",
  ].join("\n");
}

function parseArguments(argv) {
  const options = { smoke: false };
  const flags = new Map([
    ["--run1", "run1"],
    ["--run2", "run2"],
    ["--json-out", "jsonOut"],
    ["--md-out", "mdOut"],
  ]);

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--smoke") {
      if (options.smoke) {
        return { error: "--smoke may appear only once" };
      }
      options.smoke = true;
      continue;
    }
    const key = flags.get(argument);
    if (!key) {
      return { error: `unknown argument ${argument}` };
    }
    if (options[key] !== undefined) {
      return { error: `${argument} may appear only once` };
    }
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) {
      return { error: `${argument} requires a path` };
    }
    options[key] = value;
    index += 1;
  }

  for (const [flag, key] of flags.entries()) {
    if (!options[key]) {
      return { error: `missing required ${flag}` };
    }
  }
  return { options };
}

function readReport(path) {
  try {
    return {
      report: JSON.parse(readFileSync(path, "utf8")),
    };
  } catch (error) {
    return {
      error: `cannot read or parse ${path}: ${error.message}`,
    };
  }
}

export function main(argv = process.argv.slice(2)) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(usage());
    return 0;
  }
  const parsed = parseArguments(argv);
  if (parsed.error) {
    console.error(`MyGo repeat consistency input invalid: ${parsed.error}`);
    console.error(usage());
    return 1;
  }

  const run1Path = resolve(parsed.options.run1);
  const run2Path = resolve(parsed.options.run2);
  const jsonOutPath = resolve(parsed.options.jsonOut);
  const mdOutPath = resolve(parsed.options.mdOut);
  const inputPaths = new Set([run1Path, run2Path]);

  if (run1Path === run2Path) {
    console.error("MyGo repeat consistency input invalid: run1 and run2 must be distinct files");
    return 1;
  }
  if (jsonOutPath === mdOutPath) {
    console.error("MyGo repeat consistency input invalid: json-out and md-out paths must differ");
    return 1;
  }
  if (inputPaths.has(jsonOutPath) || inputPaths.has(mdOutPath)) {
    console.error("MyGo repeat consistency input invalid: output paths must not overwrite either input report");
    return 1;
  }

  const first = readReport(run1Path);
  if (first.error) {
    console.error(`MyGo repeat consistency input invalid: run1 ${first.error}`);
    return 1;
  }
  const second = readReport(run2Path);
  if (second.error) {
    console.error(`MyGo repeat consistency input invalid: run2 ${second.error}`);
    return 1;
  }

  const expectedProfile = parsed.options.smoke ? "smoke" : "full";
  const result = compareReports(first.report, second.report, { expectedProfile });
  const markdown = renderMarkdown(result);

  try {
    mkdirSync(dirname(jsonOutPath), { recursive: true });
    writeFileSync(jsonOutPath, `${JSON.stringify(result, null, 2)}\n`);
    mkdirSync(dirname(mdOutPath), { recursive: true });
    writeFileSync(mdOutPath, markdown);
  } catch (error) {
    console.error(`MyGo repeat consistency output invalid: ${error.message}`);
    return 1;
  }

  if (result.status !== "passed") {
    console.error("MyGo repeat consistency invalid:");
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }

  console.log(
    `MyGo repeat consistency ok: profile ${result.profile}, ` +
      `${result.scenes.filter(scene => scene.status === "measured").length} measured scenes, ` +
      `${result.scenes.filter(scene => scene.status === "unavailable").length} unavailable, ` +
      "separate run timings retained",
  );
  return 0;
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  process.exitCode = main();
}
