import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const EXPECTED_REPOSITORY = "anomalyco/rune";
export const EXPECTED_DEFAULT_BRANCH = "dev";
export const EXPECTED_PINNED_COMMIT = "285d8f17119505255758223823419e1d17cfd238";
export const EXPECTED_LIVE_HEAD = "d8b8de716c54cd6658c6ed6e928cbd67fc686678";
export const EXPECTED_LOCK_SHA256 =
  "ebe88ea1f6a6a071dc7b58347ec1e79b502d22e9270f9035a7d862bbd1d69f09";
export const EXPECTED_HELLO_SHA256 =
  "62f955d6eaac77199e7426e8c8997ea5a788d7472d9b4e094031634e2ae0695e";
export const EXPECTED_HELLO_DEFAULT_SHA256 =
  "f7f362ee04c5588510ece6279546eb9866038466efc3d790acff60e8e99af35a";
export const EXPECTED_SNAPSHOT_SHA256 =
  "ee6f8413b56ff586bec73aebbfbce80b59fafae45e32f89798f31967f5fcde2e";
export const EXPECTED_SCENES = [
  "rect",
  "rounded",
  "gradient",
  "shadow",
  "text",
  "image",
  "clip",
  "transform",
  "layer",
];
export const EXPECTED_SCOPE_FILES = [
  "benchmarks/competitors/rune/README.md",
  "benchmarks/competitors/rune/evidence.json",
  "benchmarks/competitors/rune/validate-evidence.mjs",
  "benchmarks/competitors/rune/validate-evidence.test.mjs",
  "benchmarks/competitors/rune/probe/rune_nine_scene_probe.rs",
  "benchmarks/competitors/rune/run-probe.sh",
];

export const EXPECTED_PROBE_SCENES = [
  "rect",
  "rounded",
  "gradient",
  "shadow",
  "clip",
  "layer",
  "image",
];

export const EXPECTED_PROBE_PNG_SHA256 = {
  rect: "d2a00c637720c5ce123f4d0f9c126ab32ce25c7ac62bb41553d5b451411453e8",
  rounded: "1bfa0ea9e3aa017703750e7f3a515961d8b4e0085ae4fd425ca10e74586d4aa5",
  gradient: "70ce00a3f133861e5710ca60203fdb1d01c8057e5725986fae7d3be71304ddfb",
  shadow: "b1020951d03e0fa6562d499ce46a21a8ea13dc55d32dce0263bd111722f50ef3",
  clip: "17c2bdc68b203d876b5b242d5c1e9e24d9a7549287eeb19ead32b93e158b737a",
  layer: "e43ab1400345fca2d8fa9b7ed86f56abecf00b82499ebdfadc7536891f1ef36e",
  image: "e19649ae24a0398f5190b5c6b563fcd3fb9950f586cb10b60e833e3d42507874",
};

export const EXPECTED_PROBE_SAMPLES_NS = {
  rect: [1322081, 1229636, 1223572, 1226351, 1285738, 1223471, 1220826],
  rounded: [3873962, 3842526, 3835016, 3818592, 3813683, 3878114, 3812452],
  gradient: [17819723, 17827798, 17840299, 17870752, 17831451, 17818827, 17806708],
  shadow: [7068560, 7051110, 7089191, 7084609, 7071016, 7060952, 7192493],
  clip: [1280784, 1273152, 1278770, 1268576, 1266359, 1272719, 1272191],
  layer: [22315161, 22301777, 22357924, 22327227, 22294871, 22090878, 22379219],
  image: [14160736, 13782030, 13840204, 13795019, 13857902, 13764363, 13796642],
};

const FORBIDDEN_KEYS = new Set([
  "statistics",
  "timings",
  "medianMs",
  "p95Ms",
  "minMs",
  "maxMs",
  "meanMs",
  "samplesMs",
  "median_ms",
  "p95_ms",
  "min_ms",
  "max_ms",
  "mean_ms",
  "samples_ms",
  "ratios",
  "ratio",
  "speedup",
  "iterationsPerSecond",
  "competitorReport",
]);

const REQUIRED_ENTRY_POINTS = {
  "crates/rune-host/src/app/headless.rs": [
    "App::headless_runtime",
    "headless_runtime_with_on_ready",
    "headless_stepper",
    "headless_stepper_with_gpu",
  ],
  "crates/rune-devtools/src/tooling/headless.rs": [
    "run_headless_app",
    "try_headless_multi",
    "headless",
    "try_headless",
  ],
  "crates/rune-devtools/src/tooling/headless/run_pool.rs": [
    "run_headless_pool",
  ],
  "crates/rune-devtools/src/tooling/headless/frame.rs": [
    "HeadlessLoop::ensure_pixel_backend",
    "HeadlessLoop::promote_cpu_to_gpu",
    "HeadlessLoop::capture_last_frame_srgb_rgba8",
  ],
  "crates/rune-devtools/src/tooling/headless/frame/cpu.rs": [
    "HeadlessCpu::try_new",
    "HeadlessCpu::attach_runtime",
    "HeadlessCpu::prepare_and_check_blocker",
    "HeadlessCpu::paint_app",
    "HeadlessCpu::paint_runtime",
    "HeadlessCpu::answer_captures",
    "HeadlessCpu::compose_bgra",
    "HeadlessCpu::to_srgb_rgba8",
    "bgra_premul_to_straight_srgb_rgba8",
  ],
  "crates/rune-cpu-boot/src/painter.rs": [
    "CpuPainter",
    "Scene",
    "Target",
    "NeedsGpu",
  ],
};

const REQUIRED_RUNTIME_CHECKS = [
  "pngOutput",
  "dimensions",
  "channelAndAlphaOrientation",
  "nonblankPixels",
  "repeatDigestIdentity",
  "rendererKindCpuObservation",
  "forcedOnlySelection",
  "automaticFallbackSelection",
  "offGpuControlSelection",
];

export class EvidenceValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "EvidenceValidationError";
  }
}

function reject(message) {
  throw new EvidenceValidationError(message);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireRecord(value, field) {
  if (!isRecord(value)) {
    reject(`${field} must be an object`);
  }
  return value;
}

function requireArray(value, field) {
  if (!Array.isArray(value)) {
    reject(`${field} must be an array`);
  }
  return value;
}

function requireString(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    reject(`${field} must be a non-empty string`);
  }
  return value;
}

function requireFiniteNumber(value, field) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    reject(`${field} must be a finite number`);
  }
  return value;
}

function requireInteger(value, field) {
  if (!Number.isInteger(value)) {
    reject(`${field} must be an integer`);
  }
  return value;
}

function requireExact(value, expected, field) {
  if (value !== expected) {
    reject(`${field} must be ${JSON.stringify(expected)}`);
  }
  return value;
}

function requireTrue(value, field) {
  if (value !== true) {
    reject(`${field} must be true`);
  }
}

function requireFalse(value, field) {
  if (value !== false) {
    reject(`${field} must be false`);
  }
}

function requireBoolean(value, field) {
  if (typeof value !== "boolean") {
    reject(`${field} must be a boolean`);
  }
  return value;
}

function requireIncludes(values, expected, field) {
  requireArray(values, field);
  const seen = new Set(values);
  for (const expectedValue of expected) {
    if (!seen.has(expectedValue)) {
      reject(`${field} must include ${JSON.stringify(expectedValue)}`);
    }
  }
}

function requireUniqueSceneIds(scenes) {
  requireArray(scenes, "sceneMapping");
  if (scenes.length !== EXPECTED_SCENES.length) {
    reject(`sceneMapping must contain exactly ${EXPECTED_SCENES.length} scenes`);
  }
  const seen = new Set();
  for (const scene of scenes) {
    const id = requireString(scene.id, "sceneMapping[].id");
    if (seen.has(id)) {
      reject(`duplicate sceneMapping entry ${id}`);
    }
    seen.add(id);
  }
  for (const id of EXPECTED_SCENES) {
    if (!seen.has(id)) {
      reject(`sceneMapping is missing ${id}`);
    }
  }
}

function rejectPerformancePayload(value, path) {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      rejectPerformancePayload(value[index], `${path}[${index}]`);
    }
    return;
  }
  if (!isRecord(value)) {
    return;
  }
  for (const [key, nested] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      reject(`forbidden measured-performance key ${path}.${key}`);
    }
    rejectPerformancePayload(nested, `${path}.${key}`);
  }
}

function validateIdentity(identity) {
  requireRecord(identity, "identity");
  requireExact(identity.repository, EXPECTED_REPOSITORY, "identity.repository");
  requireString(identity.repositoryUrl, "identity.repositoryUrl");
  requireExact(identity.defaultBranch, EXPECTED_DEFAULT_BRANCH, "identity.defaultBranch");
  requireExact(identity.pinnedCommit, EXPECTED_PINNED_COMMIT, "identity.pinnedCommit");
  requireTrue(identity.pinnedCommitVerified, "identity.pinnedCommitVerified");
  requireString(identity.pinnedCommitSubject, "identity.pinnedCommitSubject");
  requireString(identity.pinnedCommitDate, "identity.pinnedCommitDate");
  requireExact(identity.previousSunMatrixPin, "86a741dd", "identity.previousSunMatrixPin");

  const drift = requireRecord(identity.liveHeadDrift, "identity.liveHeadDrift");
  requireExact(drift.observedAt, "2026-12-27T13:41Z", "identity.liveHeadDrift.observedAt");
  requireExact(drift.liveHead, EXPECTED_LIVE_HEAD, "identity.liveHeadDrift.liveHead");
  requireString(drift.inspectedCommitPosition, "identity.liveHeadDrift.inspectedCommitPosition");
  requireTrue(drift.probePinsInspectedCommit, "identity.liveHeadDrift.probePinsInspectedCommit");
  const driftNote = requireString(drift.note, "identity.liveHeadDrift.note");
  if (!driftNote.includes(EXPECTED_PINNED_COMMIT)) {
    reject("identity.liveHeadDrift.note must state the exact pinned commit");
  }

  const releaseState = requireRecord(identity.releaseState, "identity.releaseState");
  requireExact(releaseState.githubReleases, 0, "identity.releaseState.githubReleases");
  requireExact(releaseState.githubTags, 0, "identity.releaseState.githubTags");
  requireExact(
    releaseState.snapshotVersionPattern,
    "0.0.0-dev.N",
    "identity.releaseState.snapshotVersionPattern",
  );
  requireTrue(releaseState.preReleaseOnly, "identity.releaseState.preReleaseOnly");
  requireTrue(releaseState.unreleasedDevFacts, "identity.releaseState.unreleasedDevFacts");
}

function validateAcquisition(acquisition) {
  requireRecord(acquisition, "acquisition");
  requireExact(acquisition.root, "/tmp/rune-544", "acquisition.root");
  requireExact(acquisition.checkout, "/tmp/rune-544/repo", "acquisition.checkout");
  requireString(acquisition.method, "acquisition.method");
  if (!acquisition.method.includes("partial clone") || !acquisition.method.includes("pinned")) {
    reject("acquisition.method must describe the bounded pinned partial-clone fetch");
  }
  const traceCommand = requireString(
    acquisition.fetchTraceCommand,
    "acquisition.fetchTraceCommand",
  );
  if (!traceCommand.includes("--filter=blob:none")) {
    reject("acquisition.fetchTraceCommand must record the partial-clone filter");
  }
  requireExact(acquisition.httpVersion, "HTTP/1.1", "acquisition.httpVersion");
  requireTrue(acquisition.headMatchesPinnedCommit, "acquisition.headMatchesPinnedCommit");

  const cpuClosure = requireRecord(acquisition.cpuTestClosure, "acquisition.cpuTestClosure");
  requireExact(
    cpuClosure.sourceAndBuildFiles,
    1608,
    "acquisition.cpuTestClosure.sourceAndBuildFiles",
  );
  requireExact(cpuClosure.bytes, 30415125, "acquisition.cpuTestClosure.bytes");
  requireExact(cpuClosure.elapsedSeconds, 171.2, "acquisition.cpuTestClosure.elapsedSeconds");
  requireExact(cpuClosure.batches, 41, "acquisition.cpuTestClosure.batches");
  requireExact(cpuClosure.binaryFallbacks, 1, "acquisition.cpuTestClosure.binaryFallbacks");
  requireExact(cpuClosure.failedFiles, 0, "acquisition.cpuTestClosure.failedFiles");

  const targets = requireRecord(acquisition.additionalTargets, "acquisition.additionalTargets");
  requireExact(targets.files, 131, "acquisition.additionalTargets.files");
  requireExact(targets.elapsedSeconds, 27.6, "acquisition.additionalTargets.elapsedSeconds");
  requireExact(targets.batches, 4, "acquisition.additionalTargets.batches");
  requireExact(targets.binaryFallbacks, 0, "acquisition.additionalTargets.binaryFallbacks");
  requireExact(targets.failedFiles, 0, "acquisition.additionalTargets.failedFiles");

  const unified = requireRecord(
    acquisition.unifiedSourceClosure,
    "acquisition.unifiedSourceClosure",
  );
  requireExact(unified.sourceAndBuildFiles, 4906, "acquisition.unifiedSourceClosure.sourceAndBuildFiles");
  requireExact(unified.crateDirectories, 37, "acquisition.unifiedSourceClosure.crateDirectories");
  requireExact(acquisition.repositoryTreeEntries, 16809, "acquisition.repositoryTreeEntries");
  requireExact(acquisition.cargoLockPackages, 319, "acquisition.cargoLockPackages");
  requireExact(acquisition.repoCheckoutDiskMb, 45, "acquisition.repoCheckoutDiskMb");
  requireExact(acquisition.copiedSourceArtifactsKb, 544, "acquisition.copiedSourceArtifactsKb");
  requireFalse(acquisition.targetDirectoryCreated, "acquisition.targetDirectoryCreated");

  const countDifference = requireRecord(
    acquisition.preliminaryPromptCountDifference,
    "acquisition.preliminaryPromptCountDifference",
  );
  requireExact(countDifference.promptWorkspaceMembers, 144, "preliminaryPromptCountDifference.promptWorkspaceMembers");
  requireExact(countDifference.observedWorkspaceMembers, 143, "preliminaryPromptCountDifference.observedWorkspaceMembers");
  requireExact(countDifference.promptTreeEntries, 18909, "preliminaryPromptCountDifference.promptTreeEntries");
  requireExact(countDifference.observedTreeEntries, 16809, "preliminaryPromptCountDifference.observedTreeEntries");
  requireString(countDifference.note, "preliminaryPromptCountDifference.note");
}

function validateToolchain(toolchain) {
  requireRecord(toolchain, "toolchain");
  requireExact(toolchain.installRoot, "/home/chuang/.cache/rune-bench", "toolchain.installRoot");
  requireTrue(toolchain.outsideRepository, "toolchain.outsideRepository");
  requireString(toolchain.rustVersion, "toolchain.rustVersion");
  requireString(toolchain.cargoVersion, "toolchain.cargoVersion");
  for (const versionField of ["rustVersion", "cargoVersion"]) {
    if (!toolchain[versionField].includes("1.99.1") || !toolchain[versionField].includes("58cf8f9c3")) {
      reject(`toolchain.${versionField} must record Rust 1.99.1 and build 58cf8f9c3`);
    }
  }
  requireIncludes(
    toolchain.installedComponents,
    ["cargo", "rustc", "clippy", "rustfmt"],
    "toolchain.installedComponents",
  );
  requireIncludes(
    toolchain.installedTargets,
    ["x86_64-unknown-linux-gnu", "wasm32-unknown-unknown"],
    "toolchain.installedTargets",
  );

  const toolchainFile = requireRecord(toolchain.rustToolchainFile, "toolchain.rustToolchainFile");
  requireExact(toolchainFile.channel, "1.99.1", "toolchain.rustToolchainFile.channel");
  requireIncludes(toolchainFile.components, ["clippy", "rustfmt"], "toolchain.rustToolchainFile.components");
  requireIncludes(toolchainFile.targets, ["wasm32-unknown-unknown"], "toolchain.rustToolchainFile.targets");

  const workspace = requireRecord(toolchain.workspace, "toolchain.workspace");
  requireExact(workspace.edition, "2024", "toolchain.workspace.edition");
  requireExact(workspace.rustVersion, "1.99", "toolchain.workspace.rustVersion");
  requireExact(workspace.workspaceMembers, 143, "toolchain.workspace.workspaceMembers");
  requireExact(workspace.packages, 143, "toolchain.workspace.packages");

  const cargoConfig = requireRecord(toolchain.cargoConfig, "toolchain.cargoConfig");
  requireTrue(cargoConfig.paintKeepStrictForced, "toolchain.cargoConfig.paintKeepStrictForced");
  requireExact(cargoConfig.overrideValue, "0", "toolchain.cargoConfig.overrideValue");
  requireIncludes(
    toolchain.devtoolsDefaultFeatures,
    ["cpu-boot", "devtools", "headless", "json", "media", "png"],
    "toolchain.devtoolsDefaultFeatures",
  );
  requireArray(toolchain.hostLinuxDependencySummary, "toolchain.hostLinuxDependencySummary");
  if (toolchain.hostLinuxDependencySummary.length < 3) {
    reject("toolchain.hostLinuxDependencySummary must record the observed Linux dependency groups");
  }
  for (const entry of toolchain.hostLinuxDependencySummary) {
    requireString(entry, "toolchain.hostLinuxDependencySummary[]");
  }

  const disk = requireRecord(toolchain.diskMb, "toolchain.diskMb");
  requireExact(disk.total, 738, "toolchain.diskMb.total");
  requireExact(disk.cargo, 21, "toolchain.diskMb.cargo");
  requireExact(disk.rustup, 716, "toolchain.diskMb.rustup");
  requireTrue(toolchain.linuxPackagesVerified, "toolchain.linuxPackagesVerified");
  requireIncludes(
    toolchain.dynamicLinkDependenciesObserved,
    ["linux-vdso.so.1", "libgcc_s.so.1", "libm.so.6", "libc.so.6"],
    "toolchain.dynamicLinkDependenciesObserved",
  );
  const linuxNote = requireString(
    toolchain.linuxPackageVerificationNote,
    "toolchain.linuxPackageVerificationNote",
  );
  if (!linuxNote.includes("ldd")) {
    reject("toolchain.linuxPackageVerificationNote must record the ldd verification");
  }
  requireTrue(
    toolchain.buildArtifactsOutsideRepository,
    "toolchain.buildArtifactsOutsideRepository",
  );
  requireExact(
    toolchain.status,
    "installed-outside-repository-runtime-verified",
    "toolchain.status",
  );
}

function validateBuildProbes(buildProbes) {
  requireArray(buildProbes, "buildProbes");
  if (buildProbes.length !== 13) {
    reject("buildProbes must contain exactly thirteen recorded probes");
  }
  const byId = new Map();
  for (const probe of buildProbes) {
    requireRecord(probe, "buildProbes[]");
    const id = requireString(probe.id, "buildProbes[].id");
    if (byId.has(id)) {
      reject(`duplicate build probe ${id}`);
    }
    byId.set(id, probe);
    requireString(probe.command, `buildProbes.${id}.command`);
    requireString(probe.status, `buildProbes.${id}.status`);
    requireInteger(probe.exitCode, `buildProbes.${id}.exitCode`);
    requireFiniteNumber(probe.wallTimeSeconds, `buildProbes.${id}.wallTimeSeconds`);
    if (probe.maxRssKb !== null) {
      requireInteger(probe.maxRssKb, `buildProbes.${id}.maxRssKb`);
    }
    requireBoolean(probe.runtimeArtifact, `buildProbes.${id}.runtimeArtifact`);
  }

  const metadata = byId.get("cargo-metadata");
  const metadataRecheck = byId.get("cargo-metadata-recheck");
  const firstTest = byId.get("rune-cpu-boot-lib-test-first-attempt");
  const timeoutTest = byId.get("rune-cpu-boot-lib-test-timeout");
  const devtoolsCheck = byId.get("rune-devtools-minimal-check");
  const cpuBootBuild = byId.get("rune-cpu-boot-lib-build");
  const helloDefault = byId.get("hello-release-default-features");
  const helloTooling = byId.get("hello-release-tooling");
  const helloOnly = byId.get("hello-snap-only-512");
  const helloOnlyRepeat = byId.get("hello-snap-only-512-repeat");
  const helloAuto = byId.get("hello-snap-auto-512");
  const helloOff = byId.get("hello-snap-off-512");
  const cpuBootTests = byId.get("rune-cpu-boot-lib-tests");
  const requiredProbes = [
    metadata, metadataRecheck, firstTest, timeoutTest, devtoolsCheck,
    cpuBootBuild, helloDefault, helloTooling, helloOnly, helloOnlyRepeat,
    helloAuto, helloOff, cpuBootTests,
  ];
  if (requiredProbes.some((probe) => !probe)) {
    reject("buildProbes is missing one of the thirteen required probe IDs");
  }

  for (const probe of [metadata, metadataRecheck]) {
    requireExact(
      probe.command,
      "cargo metadata --locked --no-deps --format-version 1",
      `buildProbes.${probe.id}.command`,
    );
    requireExact(probe.status, "succeeded", `buildProbes.${probe.id}.status`);
    requireExact(probe.exitCode, 0, `buildProbes.${probe.id}.exitCode`);
    requireExact(probe.packages, 143, `buildProbes.${probe.id}.packages`);
    requireExact(probe.workspaceMembers, 143, `buildProbes.${probe.id}.workspaceMembers`);
    requireTrue(probe.resolveNull, `buildProbes.${probe.id}.resolveNull`);
    requireExact(
      probe.targetDirectory,
      "/tmp/rune-544/repo/target",
      `buildProbes.${probe.id}.targetDirectory`,
    );
  }
  requireExact(metadata.wallTimeSeconds, 0.11, "buildProbes.cargo-metadata.wallTimeSeconds");
  requireExact(metadata.maxRssKb, 30976, "buildProbes.cargo-metadata.maxRssKb");
  requireExact(
    metadataRecheck.wallTimeSeconds,
    0.12,
    "buildProbes.cargo-metadata-recheck.wallTimeSeconds",
  );
  requireExact(
    metadataRecheck.maxRssKb,
    30720,
    "buildProbes.cargo-metadata-recheck.maxRssKb",
  );

  for (const probe of [firstTest, timeoutTest]) {
    requireExact(
      probe.command,
      "cargo test --locked -p rune-cpu-boot --lib",
      `buildProbes.${probe.id}.command`,
    );
  }
  requireExact(firstTest.status, "blocked", "buildProbes.rune-cpu-boot-lib-test-first-attempt.status");
  requireExact(firstTest.exitCode, 101, "buildProbes.rune-cpu-boot-lib-test-first-attempt.exitCode");
  requireExact(
    firstTest.wallTimeSeconds,
    0.13,
    "buildProbes.rune-cpu-boot-lib-test-first-attempt.wallTimeSeconds",
  );
  requireExact(
    firstTest.maxRssKb,
    30976,
    "buildProbes.rune-cpu-boot-lib-test-first-attempt.maxRssKb",
  );
  const manifestFailure = requireString(
    firstTest.failure,
    "buildProbes.rune-cpu-boot-lib-test-first-attempt.failure",
  );
  if (!manifestFailure.includes("manifest")) {
    reject("first cargo test probe failure must record the manifest parsing blocker");
  }

  requireExact(
    timeoutTest.status,
    "timed_out",
    "buildProbes.rune-cpu-boot-lib-test-timeout.status",
  );
  requireExact(timeoutTest.exitCode, 124, "buildProbes.rune-cpu-boot-lib-test-timeout.exitCode");
  requireExact(
    timeoutTest.wallTimeSeconds,
    240,
    "buildProbes.rune-cpu-boot-lib-test-timeout.wallTimeSeconds",
  );
  requireExact(timeoutTest.maxRssKb, null, "buildProbes.rune-cpu-boot-lib-test-timeout.maxRssKb");
  const timeoutFailure = requireString(
    timeoutTest.failure,
    "buildProbes.rune-cpu-boot-lib-test-timeout.failure",
  );
  if (!timeoutFailure.includes("psychoscript") || !timeoutFailure.includes("no tests")) {
    reject("second cargo test probe failure must record the psychoscript timeout and no test execution");
  }

  requireExact(
    devtoolsCheck.command,
    "cargo check --locked -p rune-devtools --no-default-features --features cpu-boot,headless,png",
    "buildProbes.rune-devtools-minimal-check.command",
  );
  requireExact(
    devtoolsCheck.status,
    "timed_out",
    "buildProbes.rune-devtools-minimal-check.status",
  );
  requireExact(
    devtoolsCheck.exitCode,
    124,
    "buildProbes.rune-devtools-minimal-check.exitCode",
  );
  requireExact(
    devtoolsCheck.wallTimeSeconds,
    60,
    "buildProbes.rune-devtools-minimal-check.wallTimeSeconds",
  );
  requireExact(
    devtoolsCheck.maxRssKb,
    null,
    "buildProbes.rune-devtools-minimal-check.maxRssKb",
  );
  const devtoolsFailure = requireString(
    devtoolsCheck.failure,
    "buildProbes.rune-devtools-minimal-check.failure",
  );
  if (
    !devtoolsFailure.includes("psychoscript") ||
    !devtoolsFailure.includes("no compilation") ||
    !devtoolsFailure.includes("binary")
  ) {
    reject("devtools probe failure must record the timeout and absence of compilation/binary");
  }

  // Bounded 2026-12-28 recovery run: the earlier dependency timeouts were
  // transient. Every probe below must keep its exact recorded facts.
  requireExact(cpuBootBuild.command, "cargo build --locked -p rune-cpu-boot --lib", "buildProbes.rune-cpu-boot-lib-build.command");
  requireExact(cpuBootBuild.status, "succeeded", "buildProbes.rune-cpu-boot-lib-build.status");
  requireExact(cpuBootBuild.exitCode, 0, "buildProbes.rune-cpu-boot-lib-build.exitCode");
  requireExact(cpuBootBuild.wallTimeSeconds, 34.22, "buildProbes.rune-cpu-boot-lib-build.wallTimeSeconds");
  requireExact(cpuBootBuild.maxRssKb, 398672, "buildProbes.rune-cpu-boot-lib-build.maxRssKb");
  requireFalse(cpuBootBuild.runtimeArtifact, "buildProbes.rune-cpu-boot-lib-build.runtimeArtifact");

  requireExact(helloDefault.command, "cargo build --locked --release -p hello", "buildProbes.hello-release-default-features.command");
  requireExact(helloDefault.status, "succeeded", "buildProbes.hello-release-default-features.status");
  requireExact(helloDefault.exitCode, 0, "buildProbes.hello-release-default-features.exitCode");
  requireExact(helloDefault.wallTimeSeconds, 259.16, "buildProbes.hello-release-default-features.wallTimeSeconds");
  requireExact(helloDefault.maxRssKb, 3113316, "buildProbes.hello-release-default-features.maxRssKb");
  requireExact(helloDefault.binarySha256, EXPECTED_HELLO_DEFAULT_SHA256, "buildProbes.hello-release-default-features.binarySha256");
  requireFalse(helloDefault.headlessFlagsParsed, "buildProbes.hello-release-default-features.headlessFlagsParsed");
  const defaultFailure = requireString(helloDefault.failure, "buildProbes.hello-release-default-features.failure");
  if (!defaultFailure.includes("tooling") || !defaultFailure.includes("Wayland")) {
    reject("hello-release-default-features failure must record the missing tooling feature and windowing failure");
  }

  requireExact(helloTooling.command, "cargo build --locked --release -p hello --features rune/tooling", "buildProbes.hello-release-tooling.command");
  requireExact(helloTooling.status, "succeeded", "buildProbes.hello-release-tooling.status");
  requireExact(helloTooling.exitCode, 0, "buildProbes.hello-release-tooling.exitCode");
  requireExact(helloTooling.wallTimeSeconds, 178.71, "buildProbes.hello-release-tooling.wallTimeSeconds");
  requireExact(helloTooling.maxRssKb, 3186844, "buildProbes.hello-release-tooling.maxRssKb");
  requireExact(helloTooling.binarySha256, EXPECTED_HELLO_SHA256, "buildProbes.hello-release-tooling.binarySha256");
  requireExact(helloTooling.binaryBytes, 45080896, "buildProbes.hello-release-tooling.binaryBytes");
  requireTrue(helloTooling.headlessFlagsParsed, "buildProbes.hello-release-tooling.headlessFlagsParsed");

  const snapshotProbes = [
    [helloOnly, "hello-snap-only-512", "RUNE_CPU_FIRST=only ", 1.4, 31980],
    [helloOnlyRepeat, "hello-snap-only-512-repeat", "RUNE_CPU_FIRST=only ", 1.4, 31712],
    [helloAuto, "hello-snap-auto-512", "env -u RUNE_CPU_FIRST ", 447.4, 206564],
    [helloOff, "hello-snap-off-512", "RUNE_CPU_FIRST=off ", 394.2, 157304],
  ];
  for (const [probe, id, prefix, gpuInitMs, maxRssKb] of snapshotProbes) {
    if (!probe.command.startsWith(prefix) || !probe.command.includes("--size 512x512 --scale 1 --snap ") || !probe.command.includes("--until-idle 5")) {
      reject(`buildProbes.${id}.command must record the 512x512 scale-1 snapshot run`);
    }
    requireExact(probe.status, "succeeded", `buildProbes.${id}.status`);
    requireExact(probe.exitCode, 0, `buildProbes.${id}.exitCode`);
    requireTrue(probe.runtimeArtifact, `buildProbes.${id}.runtimeArtifact`);
    requireExact(probe.pngSha256, EXPECTED_SNAPSHOT_SHA256, `buildProbes.${id}.pngSha256`);
    requireExact(probe.pngBytes, 4307, `buildProbes.${id}.pngBytes`);
    requireArray(probe.pngDimensions, `buildProbes.${id}.pngDimensions`);
    requireExact(probe.pngDimensions[0], 512, `buildProbes.${id}.pngDimensions[0]`);
    requireExact(probe.pngDimensions[1], 512, `buildProbes.${id}.pngDimensions[1]`);
    requireExact(probe.gpuInitMs, gpuInitMs, `buildProbes.${id}.gpuInitMs`);
    requireExact(probe.maxRssKb, maxRssKb, `buildProbes.${id}.maxRssKb`);
    requireExact(probe.frames, 302, `buildProbes.${id}.frames`);
  }
  requireExact(helloOnly.wallTimeSeconds, 0.04, "buildProbes.hello-snap-only-512.wallTimeSeconds");
  requireExact(helloAuto.wallTimeSeconds, 3.17, "buildProbes.hello-snap-auto-512.wallTimeSeconds");
  requireExact(helloOff.wallTimeSeconds, 0.46, "buildProbes.hello-snap-off-512.wallTimeSeconds");

  requireExact(cpuBootTests.command, "cargo test --locked -p rune-cpu-boot --lib", "buildProbes.rune-cpu-boot-lib-tests.command");
  requireExact(cpuBootTests.status, "succeeded", "buildProbes.rune-cpu-boot-lib-tests.status");
  requireExact(cpuBootTests.exitCode, 0, "buildProbes.rune-cpu-boot-lib-tests.exitCode");
  requireExact(cpuBootTests.wallTimeSeconds, 72.58, "buildProbes.rune-cpu-boot-lib-tests.wallTimeSeconds");
  requireExact(cpuBootTests.maxRssKb, 1382352, "buildProbes.rune-cpu-boot-lib-tests.maxRssKb");
  requireExact(cpuBootTests.testsPassed, 187, "buildProbes.rune-cpu-boot-lib-tests.testsPassed");
  requireExact(cpuBootTests.testsFailed, 0, "buildProbes.rune-cpu-boot-lib-tests.testsFailed");
}

function validateCargoLock(cargoLock) {
  requireRecord(cargoLock, "cargoLock");
  requireExact(cargoLock.path, "/tmp/rune-544/repo/Cargo.lock", "cargoLock.path");
  requireString(cargoLock.command, "cargoLock.command");
  requireExact(cargoLock.sha256Before, EXPECTED_LOCK_SHA256, "cargoLock.sha256Before");
  requireExact(cargoLock.sha256After, EXPECTED_LOCK_SHA256, "cargoLock.sha256After");
  requireTrue(cargoLock.unchanged, "cargoLock.unchanged");
  requireExact(cargoLock.lockedPackageCount, 319, "cargoLock.lockedPackageCount");
}

function validateSourceVerification(sourceVerification) {
  requireRecord(sourceVerification, "sourceVerification");
  requireString(sourceVerification.status, "sourceVerification.status");
  requireExact(sourceVerification.sourceRoot, "/tmp/rune-544/repo", "sourceVerification.sourceRoot");
  requireExact(
    sourceVerification.copiedSourceArtifacts,
    "/tmp/rune-544/sources",
    "sourceVerification.copiedSourceArtifacts",
  );
  requireTrue(sourceVerification.runtimeValidated, "sourceVerification.runtimeValidated");
  requireExact(
    sourceVerification.status,
    "pinned-source-inspected-runtime-verified-single-frame",
    "sourceVerification.status",
  );

  requireArray(sourceVerification.entryPoints, "sourceVerification.entryPoints");
  const entryPointByPath = new Map();
  for (const entryPoint of sourceVerification.entryPoints) {
    requireRecord(entryPoint, "sourceVerification.entryPoints[]");
    const entryPath = requireString(entryPoint.path, "sourceVerification.entryPoints[].path");
    if (entryPointByPath.has(entryPath)) {
      reject(`duplicate source entry point ${entryPath}`);
    }
    entryPointByPath.set(entryPath, entryPoint);
    requireArray(entryPoint.symbols, `sourceVerification.entryPoints.${entryPath}.symbols`);
    for (const symbol of entryPoint.symbols) {
      requireString(symbol, `sourceVerification.entryPoints.${entryPath}.symbols[]`);
    }
  }
  for (const [entryPath, requiredSymbols] of Object.entries(REQUIRED_ENTRY_POINTS)) {
    const entryPoint = entryPointByPath.get(entryPath);
    if (!entryPoint) {
      reject(`sourceVerification.entryPoints is missing ${entryPath}`);
    }
    requireIncludes(
      entryPoint.symbols,
      requiredSymbols,
      `sourceVerification.entryPoints.${entryPath}.symbols`,
    );
  }

  const selection = requireRecord(
    sourceVerification.selection,
    "sourceVerification.selection",
  );
  requireIncludes(
    selection.cpuFirstEnum,
    ["Auto", "Gpu", "Only", "Off"],
    "sourceVerification.selection.cpuFirstEnum",
  );
  if (selection.cpuFirstEnum.length !== 4) {
    reject("sourceVerification.selection.cpuFirstEnum must contain the four observed modes");
  }
  requireExact(selection.default, "Auto", "sourceVerification.selection.default");
  requireExact(
    selection.environmentVariable,
    "RUNE_CPU_FIRST",
    "sourceVerification.selection.environmentVariable",
  );
  const environmentParsing = requireString(
    selection.environmentParsing,
    "sourceVerification.selection.environmentParsing",
  );
  if (!environmentParsing.includes("trimmed") || !environmentParsing.includes("case-insensitive")) {
    reject("selection.environmentParsing must record trimming and case-insensitive values");
  }
  const mapping = requireRecord(
    selection.environmentMapping,
    "sourceVerification.selection.environmentMapping",
  );
  const expectedMapping = {
    "0": "Off",
    off: "Off",
    only: "Only",
    auto: "Auto",
    gpu: "Gpu",
    "prefer-gpu": "Gpu",
  };
  for (const [rawValue, cpuFirst] of Object.entries(expectedMapping)) {
    requireExact(
      mapping[rawValue],
      cpuFirst,
      `sourceVerification.selection.environmentMapping.${rawValue}`,
    );
  }
  requireTrue(
    selection.recognizedEnvironmentOverrideWins,
    "sourceVerification.selection.recognizedEnvironmentOverrideWins",
  );
  requireTrue(
    selection.unknownEnvironmentIgnored,
    "sourceVerification.selection.unknownEnvironmentIgnored",
  );
  requireFalse(
    selection.cliCpuFirstFlagFound,
    "sourceVerification.selection.cliCpuFirstFlagFound",
  );
  const cpuBootRelationship = requireString(
    selection.cpuBootRelationship,
    "sourceVerification.selection.cpuBootRelationship",
  );
  if (!cpuBootRelationship.includes("--cpu-boot") || !cpuBootRelationship.includes("HeadlessCpu")) {
    reject("selection.cpuBootRelationship must separate --cpu-boot from retained HeadlessCpu");
  }

  const eligibility = requireRecord(
    selection.eligibility,
    "sourceVerification.selection.eligibility",
  );
  requireExact(
    eligibility.requiredFeature,
    "cpu-boot",
    "sourceVerification.selection.eligibility.requiredFeature",
  );
  requireTrue(
    eligibility.requiresCfgFeature,
    "sourceVerification.selection.eligibility.requiresCfgFeature",
  );
  requireIncludes(
    eligibility.exclusions,
    ["GpuFrameSink", "--cpu-boot", "HDR capture"],
    "sourceVerification.selection.eligibility.exclusions",
  );

  const backend = requireRecord(
    selection.backendSelection,
    "sourceVerification.selection.backendSelection",
  );
  for (const field of ["only", "auto", "off", "hardBlockerBehavior"]) {
    requireString(backend[field], `sourceVerification.selection.backendSelection.${field}`);
  }
  const fallbackDiagnostic = requireString(
    backend.fallbackDiagnostic,
    "sourceVerification.selection.backendSelection.fallbackDiagnostic",
  );
  if (!fallbackDiagnostic.includes("falling back to CpuPainter")) {
    reject("selection.backendSelection.fallbackDiagnostic must record the CPU fallback diagnostic");
  }
  requireExact(
    backend.fallbackDiagnosticCode,
    "SurfaceCpuFallback",
    "sourceVerification.selection.backendSelection.fallbackDiagnosticCode",
  );
  const degradedDiagnostic = requireString(
    backend.degradedDiagnostic,
    "sourceVerification.selection.backendSelection.degradedDiagnostic",
  );
  if (!degradedDiagnostic.includes("RUNE_CPU_FIRST=off")) {
    reject("selection.backendSelection.degradedDiagnostic must record the GPU opt-out message");
  }
  requireTrue(
    selection.sourceVerified,
    "sourceVerification.selection.sourceVerified",
  );
  requireExact(
    selection.runtimeStatus,
    "observed-three-cases",
    "sourceVerification.selection.runtimeStatus",
  );

  const snapshot = requireRecord(
    sourceVerification.snapshot,
    "sourceVerification.snapshot",
  );
  const sourceEntryPoint = requireString(
    snapshot.sourceEntryPoint,
    "sourceVerification.snapshot.sourceEntryPoint",
  );
  if (!sourceEntryPoint.includes("run_headless_app")) {
    reject("snapshot.sourceEntryPoint must name run_headless_app");
  }
  requireExact(snapshot.snapshotFlag, "--snap <path>", "sourceVerification.snapshot.snapshotFlag");
  requireString(
    snapshot.documentedExampleCommand,
    "sourceVerification.snapshot.documentedExampleCommand",
  );
  const pngWriter = requireString(
    snapshot.pngOutputWriter,
    "sourceVerification.snapshot.pngOutputWriter",
  );
  if (!pngWriter.includes("render::write_png")) {
    reject("snapshot.pngOutputWriter must record render::write_png");
  }
  const cliBoundary = requireString(
    snapshot.runeCliBoundary,
    "sourceVerification.snapshot.runeCliBoundary",
  );
  if (!cliBoundary.includes("does not expose --snap")) {
    reject("snapshot.runeCliBoundary must record the rune CLI --snap boundary");
  }
  const pngFeature = requireRecord(
    snapshot.pngFeature,
    "sourceVerification.snapshot.pngFeature",
  );
  requireExact(pngFeature.feature, "png", "sourceVerification.snapshot.pngFeature.feature");
  requireIncludes(
    pngFeature.enables,
    ["rune-codecs", "rune-image/png", "rune-transfer/png", "rune-host/png"],
    "sourceVerification.snapshot.pngFeature.enables",
  );
  const dimensionRule = requireString(
    snapshot.dimensionsSourceRule,
    "sourceVerification.snapshot.dimensionsSourceRule",
  );
  if (!dimensionRule.includes("round") || !dimensionRule.includes(".max(1)")) {
    reject("snapshot.dimensionsSourceRule must record the rounded, clamped dimension formula");
  }
  const captureFlow = requireRecord(
    snapshot.captureFlow,
    "sourceVerification.snapshot.captureFlow",
  );
  const txCapture = requireString(
    captureFlow.txCapture,
    "sourceVerification.snapshot.captureFlow.txCapture",
  );
  if (
    !txCapture.includes("Tx::capture_frame") ||
    !txCapture.includes("capture_cpu_buffer")
  ) {
    reject("snapshot.captureFlow.txCapture must record Tx::capture_frame and capture_cpu_buffer");
  }
  const untilIdle = requireString(
    captureFlow.untilIdleCapture,
    "sourceVerification.snapshot.captureFlow.untilIdleCapture",
  );
  if (
    !untilIdle.includes("capture_last_frame_srgb_rgba8") ||
    !untilIdle.includes("--until-idle")
  ) {
    reject("snapshot.captureFlow.untilIdleCapture must record the --until-idle capture path");
  }
  const snapshotWrite = requireString(
    captureFlow.snapshotWrite,
    "sourceVerification.snapshot.captureFlow.snapshotWrite",
  );
  if (!snapshotWrite.includes("render::write_png") || !snapshotWrite.includes("--snap")) {
    reject("snapshot.captureFlow.snapshotWrite must record the --snap PNG write path");
  }

  const pixelContract = requireRecord(
    snapshot.pixelContract,
    "sourceVerification.snapshot.pixelContract",
  );
  requireExact(
    pixelContract.retainedBuffer,
    "premultiplied BGRA8",
    "sourceVerification.snapshot.pixelContract.retainedBuffer",
  );
  const decode = requireString(
    pixelContract.decode,
    "sourceVerification.snapshot.pixelContract.decode",
  );
  if (!decode.includes("Bgra8Unorm")) {
    reject("snapshot.pixelContract.decode must record Bgra8Unorm");
  }
  const unpremultiply = requireString(
    pixelContract.unpremultiply,
    "sourceVerification.snapshot.pixelContract.unpremultiply",
  );
  if (!unpremultiply.includes("premul_to_straight_rgba")) {
    reject("snapshot.pixelContract.unpremultiply must record premul_to_straight_rgba");
  }
  const output = requireString(
    pixelContract.output,
    "sourceVerification.snapshot.pixelContract.output",
  );
  if (!output.includes("straight sRGB RGBA8")) {
    reject("snapshot.pixelContract.output must record straight sRGB RGBA8");
  }
  requireString(
    snapshot.waitEnvironment,
    "sourceVerification.snapshot.waitEnvironment",
  );

  const runtimeChecks = requireRecord(
    snapshot.runtimeChecks,
    "sourceVerification.snapshot.runtimeChecks",
  );
  requireExact(runtimeChecks.pngOutput, "passed", "sourceVerification.snapshot.runtimeChecks.pngOutput");
  requireExact(runtimeChecks.dimensions, "passed-512x512", "sourceVerification.snapshot.runtimeChecks.dimensions");
  requireExact(runtimeChecks.channelAndAlphaOrientation, "passed-rgba8-srgb-all-opaque", "sourceVerification.snapshot.runtimeChecks.channelAndAlphaOrientation");
  requireExact(runtimeChecks.nonblankPixels, "passed-262144-of-262144", "sourceVerification.snapshot.runtimeChecks.nonblankPixels");
  requireExact(runtimeChecks.repeatDigestIdentity, "passed-identical-sha256", "sourceVerification.snapshot.runtimeChecks.repeatDigestIdentity");
  requireExact(runtimeChecks.rendererKindCpuObservation, "inferred-only-via-gpu-init-skip", "sourceVerification.snapshot.runtimeChecks.rendererKindCpuObservation");
  requireExact(runtimeChecks.forcedOnlySelection, "passed-gpu-init-1.4ms", "sourceVerification.snapshot.runtimeChecks.forcedOnlySelection");
  requireExact(runtimeChecks.automaticFallbackSelection, "gpu-adapter-present-no-fallback-diagnostic", "sourceVerification.snapshot.runtimeChecks.automaticFallbackSelection");
  requireExact(runtimeChecks.offGpuControlSelection, "passed-gpu-init-394.2ms", "sourceVerification.snapshot.runtimeChecks.offGpuControlSelection");
  requireTrue(snapshot.sourceVerified, "sourceVerification.snapshot.sourceVerified");
  requireTrue(snapshot.runtimeValidated, "sourceVerification.snapshot.runtimeValidated");
  const toolingRequirement = requireString(
    snapshot.toolingFeatureRequirement,
    "sourceVerification.snapshot.toolingFeatureRequirement",
  );
  if (!toolingRequirement.includes("rune/tooling")) {
    reject("snapshot.toolingFeatureRequirement must record the rune/tooling feature requirement");
  }
  const channelEvidence = requireString(
    snapshot.pixelChannelRuntimeEvidence,
    "sourceVerification.snapshot.pixelChannelRuntimeEvidence",
  );
  if (
    !channelEvidence.includes("Bgra8Unorm") ||
    !channelEvidence.includes("premul_to_straight_rgba") ||
    !channelEvidence.includes("render::write_png")
  ) {
    reject("snapshot.pixelChannelRuntimeEvidence must record the BGRA8 decode, unpremultiply, and PNG write path");
  }

  const changelog = requireRecord(
    sourceVerification.changelog,
    "sourceVerification.changelog",
  );
  requireString(changelog.source, "sourceVerification.changelog.source");
  requireTrue(changelog.unreleased, "sourceVerification.changelog.unreleased");
  requireArray(changelog.facts, "sourceVerification.changelog.facts");
  requireIncludes(
    changelog.facts,
    ["rune-headless", "headless CPU painter fallback", "raster RGBA output"],
    "sourceVerification.changelog.facts",
  );
  requireFalse(
    changelog.runtimeValidated,
    "sourceVerification.changelog.runtimeValidated",
  );
}

function validateRuntimeValidation(runtimeValidation) {
  requireRecord(runtimeValidation, "runtimeValidation");
  requireExact(
    runtimeValidation.status,
    "snapshot-proven-and-partial-nine-scene-measurement",
    "runtimeValidation.status",
  );
  requireTrue(runtimeValidation.linuxPackagesVerified, "runtimeValidation.linuxPackagesVerified");
  requireTrue(runtimeValidation.compiledBinaryProduced, "runtimeValidation.compiledBinaryProduced");
  requireTrue(runtimeValidation.snapshotChecksRun, "runtimeValidation.snapshotChecksRun");
  requireTrue(runtimeValidation.repeatDigestCompared, "runtimeValidation.repeatDigestCompared");
  requireFalse(runtimeValidation.rendererKindDirectlyObserved, "runtimeValidation.rendererKindDirectlyObserved");
  const inferenceBasis = requireString(runtimeValidation.rendererKindInferenceBasis, "runtimeValidation.rendererKindInferenceBasis");
  if (!inferenceBasis.includes("never print") || !inferenceBasis.includes("ensure_pixel_backend")) {
    reject("runtimeValidation.rendererKindInferenceBasis must record that RendererKind is never printed and rests on ensure_pixel_backend");
  }
  requireFalse(runtimeValidation.degradedNeedsGpuObserved, "runtimeValidation.degradedNeedsGpuObserved");
  requireString(runtimeValidation.degradedNeedsGpuNote, "runtimeValidation.degradedNeedsGpuNote");

  const proof = requireRecord(runtimeValidation.snapshotProof, "runtimeValidation.snapshotProof");
  requireExact(proof.executable, "/tmp/rune-544/target/release/hello", "runtimeValidation.snapshotProof.executable");
  requireExact(proof.buildCommand, "cargo build --locked --release -p hello --features rune/tooling", "runtimeValidation.snapshotProof.buildCommand");
  requireExact(proof.executableSha256, EXPECTED_HELLO_SHA256, "runtimeValidation.snapshotProof.executableSha256");
  requireExact(proof.executableBytes, 45080896, "runtimeValidation.snapshotProof.executableBytes");
  requireExact(proof.pinnedCommit, EXPECTED_PINNED_COMMIT, "runtimeValidation.snapshotProof.pinnedCommit");
  requireString(proof.packageVersion, "runtimeValidation.snapshotProof.packageVersion");
  if (!proof.packageVersion.includes("no releases")) {
    reject("runtimeValidation.snapshotProof.packageVersion must record that upstream has no releases");
  }
  const sizeRationale = requireString(proof.sizeFlagRationale, "runtimeValidation.snapshotProof.sizeFlagRationale");
  if (!sizeRationale.includes("--size 512x512") || !sizeRationale.includes("--scale 1")) {
    reject("runtimeValidation.snapshotProof.sizeFlagRationale must record --size 512x512 and --scale 1");
  }
  requireExact(proof.untilIdleValue, 5, "runtimeValidation.snapshotProof.untilIdleValue");
  requireExact(proof.pngSha256, EXPECTED_SNAPSHOT_SHA256, "runtimeValidation.snapshotProof.pngSha256");
  requireExact(proof.pngBytes, 4307, "runtimeValidation.snapshotProof.pngBytes");
  requireArray(proof.dimensions, "runtimeValidation.snapshotProof.dimensions");
  requireExact(proof.dimensions[0], 512, "runtimeValidation.snapshotProof.dimensions[0]");
  requireExact(proof.dimensions[1], 512, "runtimeValidation.snapshotProof.dimensions[1]");
  requireExact(proof.bitDepth, 8, "runtimeValidation.snapshotProof.bitDepth");
  requireExact(proof.colorType, 6, "runtimeValidation.snapshotProof.colorType");
  requireTrue(proof.srgbChunk, "runtimeValidation.snapshotProof.srgbChunk");
  requireExact(proof.nonblankPixels, 262144, "runtimeValidation.snapshotProof.nonblankPixels");
  requireExact(proof.totalPixels, 262144, "runtimeValidation.snapshotProof.totalPixels");
  requireExact(proof.distinctColors, 147, "runtimeValidation.snapshotProof.distinctColors");
  requireArray(proof.alphaValues, "runtimeValidation.snapshotProof.alphaValues");
  requireExact(proof.alphaValues.length, 1, "runtimeValidation.snapshotProof.alphaValues.length");
  requireExact(proof.alphaValues[0], 255, "runtimeValidation.snapshotProof.alphaValues[0]");
  requireTrue(proof.repeatDigestIdentical, "runtimeValidation.snapshotProof.repeatDigestIdentical");
  requireTrue(proof.allFourSelectionRunsIdentical, "runtimeValidation.snapshotProof.allFourSelectionRunsIdentical");
  const timingBoundary = requireString(proof.timingBoundary, "runtimeValidation.snapshotProof.timingBoundary");
  if (!timingBoundary.includes("not pooled") || !timingBoundary.includes("no performance")) {
    reject("runtimeValidation.snapshotProof.timingBoundary must forbid pooling and performance claims");
  }
  requireArray(proof.logs, "runtimeValidation.snapshotProof.logs");
  if (proof.logs.length < 8) {
    reject("runtimeValidation.snapshotProof.logs must preserve the build and run logs");
  }

  requireArray(runtimeValidation.selectionCases, "runtimeValidation.selectionCases");
  if (runtimeValidation.selectionCases.length !== 3) {
    reject("runtimeValidation.selectionCases must contain the three required selection cases");
  }
  const expectedCases = {
    "forced-only": {
      environment: "RUNE_CPU_FIRST=only",
      sourceSelection: "CpuFirst::Only",
      runtimeStatus: "observed",
      gpuInitMs: 1.4,
    },
    "automatic-fallback": {
      environment: "RUNE_CPU_FIRST unset (default Auto)",
      sourceSelection: "CpuFirst::Auto",
      runtimeStatus: "observed-gpu-adapter-present",
      gpuInitMs: 447.4,
    },
    "off-gpu-control": {
      environment: "RUNE_CPU_FIRST=off",
      sourceSelection: "CpuFirst::Off",
      runtimeStatus: "observed",
      gpuInitMs: 394.2,
    },
  };
  const seen = new Set();
  for (const selectionCase of runtimeValidation.selectionCases) {
    const id = requireString(selectionCase.id, "runtimeValidation.selectionCases[].id");
    if (!Object.hasOwn(expectedCases, id) || seen.has(id)) {
      reject(`unexpected or duplicate selection case ${id}`);
    }
    seen.add(id);
    const expected = expectedCases[id];
    requireExact(selectionCase.environment, expected.environment, `runtimeValidation.selectionCases.${id}.environment`);
    requireExact(selectionCase.sourceSelection, expected.sourceSelection, `runtimeValidation.selectionCases.${id}.sourceSelection`);
    requireString(selectionCase.sourceExpectation, `runtimeValidation.selectionCases.${id}.sourceExpectation`);
    requireExact(selectionCase.runtimeStatus, expected.runtimeStatus, `runtimeValidation.selectionCases.${id}.runtimeStatus`);
    requireExact(selectionCase.gpuInitMs, expected.gpuInitMs, `runtimeValidation.selectionCases.${id}.gpuInitMs`);
    requireExact(selectionCase.exitCode, 0, `runtimeValidation.selectionCases.${id}.exitCode`);
    requireFalse(selectionCase.fallbackDiagnosticObserved, `runtimeValidation.selectionCases.${id}.fallbackDiagnosticObserved`);
    requireString(selectionCase.observedRendererKind, `runtimeValidation.selectionCases.${id}.observedRendererKind`);
    if (!selectionCase.observedRendererKind.includes("inferred")) {
      reject(`runtimeValidation.selectionCases.${id}.observedRendererKind must stay inferred, never directly observed`);
    }
    requireArray(selectionCase.observedDiagnostics, `runtimeValidation.selectionCases.${id}.observedDiagnostics`);
    if (selectionCase.observedDiagnostics.length === 0) {
      reject(`runtimeValidation.selectionCases.${id}.observedDiagnostics must record the observed run output`);
    }
    for (const diagnostic of selectionCase.observedDiagnostics) {
      requireString(diagnostic, `runtimeValidation.selectionCases.${id}.observedDiagnostics[]`);
    }
  }
  const onlyCase = runtimeValidation.selectionCases.find((c) => c.id === "forced-only");
  requireTrue(onlyCase.repeatDigestIdentical, "runtimeValidation.selectionCases.forced-only.repeatDigestIdentical");
  const autoCase = runtimeValidation.selectionCases.find((c) => c.id === "automatic-fallback");
  requireString(autoCase.noAdapterFallbackNote, "runtimeValidation.selectionCases.automatic-fallback.noAdapterFallbackNote");
  if (!autoCase.noAdapterFallbackNote.includes("NOT exercised")) {
    reject("automatic-fallback noAdapterFallbackNote must record that the NoAdapter fallback was not exercised");
  }
  const offCase = runtimeValidation.selectionCases.find((c) => c.id === "off-gpu-control");
  requireTrue(offCase.cpuFallbackDisabled, "runtimeValidation.selectionCases.off-gpu-control.cpuFallbackDisabled");
}

function validateMeasurement(measurement) {
  requireRecord(measurement, "measurement");
  requireExact(measurement.status, "partially-measured", "measurement.status");
  requireFalse(
    measurement.runtimePerformanceClaim,
    "measurement.runtimePerformanceClaim",
  );
  requireFalse(measurement.superiorityClaim, "measurement.superiorityClaim");
  requireFalse(measurement.pairedComparison, "measurement.pairedComparison");
  requireFalse(measurement.sunComparisonAllowed, "measurement.sunComparisonAllowed");
  requireExact(measurement.sampleCount, 0, "measurement.sampleCount");
  const reason = requireString(measurement.reason, "measurement.reason");
  if (!reason.includes("Six of nine scenes") || !reason.includes("not poolable")) {
    reject("measurement.reason must record partial coverage and the no-pooling boundary");
  }
  requireTrue(measurement.singleFrameSnapshotProven, "measurement.singleFrameSnapshotProven");
  requireTrue(measurement.sceneTimingsRecorded, "measurement.sceneTimingsRecorded");
  requireIncludes(
    measurement.measuredScenes,
    ["rect", "rounded", "gradient", "shadow", "clip", "layer", "image"],
    "measurement.measuredScenes",
  );
  requireIncludes(
    measurement.unsupportedScenes,
    ["text", "transform"],
    "measurement.unsupportedScenes",
  );
  requireIncludes(measurement.partialScenes, ["shadow"], "measurement.partialScenes");
  requireExact(
    measurement.measuredQuantity,
    "CpuPainter::paint cold full-frame repaint after forget()",
    "measurement.measuredQuantity",
  );
  requireExact(measurement.threads, 1, "measurement.threads");
  requireFalse(measurement.comparableToSun, "measurement.comparableToSun");
  requireString(measurement.boundary, "measurement.boundary");
}

function validateProbeRun(probeRun) {
  requireRecord(probeRun, "probeRun");
  requireExact(
    probeRun.adapter,
    "benchmarks/competitors/rune/probe/rune_nine_scene_probe.rs",
    "probeRun.adapter",
  );
  requireExact(
    probeRun.driver,
    "benchmarks/competitors/rune/run-probe.sh",
    "probeRun.driver",
  );
  requireExact(
    probeRun.installedAs,
    "/tmp/rune-544/repo/crates/rune/examples/rune_nine_scene_probe.rs",
    "probeRun.installedAs",
  );
  requireExact(
    probeRun.rawArtifacts,
    "/tmp/rune-544/probe-runs/20261228T044902",
    "probeRun.rawArtifacts",
  );
  requireExact(
    probeRun.benchJsonlSha256,
    "9dc1b2d1b3a994f02f51ad4a7e46101aa9677f3c9deda973bc3d744b6351c4b1",
    "probeRun.benchJsonlSha256",
  );
  requireExact(probeRun.warmup, 1, "probeRun.warmup");
  requireExact(probeRun.samples, 7, "probeRun.samples");
  requireExact(probeRun.iterations, 1, "probeRun.iterations");
  requireExact(probeRun.threads, 1, "probeRun.threads");
  requireExact(probeRun.buildProfile, "release", "probeRun.buildProfile");
  requireExact(probeRun.sceneWidth, 512, "probeRun.sceneWidth");
  requireExact(probeRun.sceneHeight, 512, "probeRun.sceneHeight");
  requireExact(probeRun.scaleFactor, 1, "probeRun.scaleFactor");
  requireExact(
    probeRun.measuredQuantity,
    "CpuPainter::paint cold full-frame repaint after forget()",
    "probeRun.measuredQuantity",
  );
  const gate = requireString(probeRun.correctnessGate, "probeRun.correctnessGate");
  if (!gate.includes("byte-identical") || !gate.includes("alpha byte 255")) {
    reject("probeRun.correctnessGate must record the byte-identity and alpha gates");
  }
  const pin = requireString(probeRun.pinVerified, "probeRun.pinVerified");
  if (!pin.includes(EXPECTED_PINNED_COMMIT) || !pin.includes(EXPECTED_LOCK_SHA256)) {
    reject("probeRun.pinVerified must record the pinned commit and lock SHA256");
  }
  requireArray(probeRun.scenes, "probeRun.scenes");
  if (probeRun.scenes.length !== EXPECTED_PROBE_SCENES.length) {
    reject("probeRun.scenes must contain exactly the seven measured scenes");
  }
  const seen = new Set();
  for (const scene of probeRun.scenes) {
    const id = requireString(scene.id, "probeRun.scenes[].id");
    if (!EXPECTED_PROBE_SCENES.includes(id) || seen.has(id)) {
      reject(`unexpected or duplicate probe scene ${id}`);
    }
    seen.add(id);
    requireExact(scene.pngSha256, EXPECTED_PROBE_PNG_SHA256[id], `probeRun.${id}.pngSha256`);
    requireInteger(scene.pngBytes, `probeRun.${id}.pngBytes`);
    if (scene.pngBytes <= 0) {
      reject(`probeRun.${id}.pngBytes must be positive`);
    }
    requireInteger(scene.distinctColors, `probeRun.${id}.distinctColors`);
    if (scene.distinctColors < 2) {
      reject(`probeRun.${id}.distinctColors must be at least 2`);
    }
    requireInteger(scene.instances, `probeRun.${id}.instances`);
    if (scene.instances <= 0) {
      reject(`probeRun.${id}.instances must be positive`);
    }
    requireArray(scene.samples_ns, `probeRun.${id}.samples_ns`);
    if (scene.samples_ns.length !== 7) {
      reject(`probeRun.${id}.samples_ns must contain seven samples`);
    }
    for (const sample of scene.samples_ns) {
      requireInteger(sample, `probeRun.${id}.samples_ns[]`);
      if (sample <= 0) {
        reject(`probeRun.${id}.samples_ns must be positive nanoseconds`);
      }
    }
    const expectedSamples = EXPECTED_PROBE_SAMPLES_NS[id];
    if (JSON.stringify(scene.samples_ns) !== JSON.stringify(expectedSamples)) {
      reject(`probeRun.${id}.samples_ns must match the recorded raw samples verbatim`);
    }
    const sorted = [...scene.samples_ns].sort((a, b) => a - b);
    requireExact(scene.median_ns, sorted[3], `probeRun.${id}.median_ns`);
    requireExact(scene.p95_of_7_ns, sorted[6], `probeRun.${id}.p95_of_7_ns`);
    requireExact(scene.min_ns, sorted[0], `probeRun.${id}.min_ns`);
    requireExact(scene.max_ns, sorted[6], `probeRun.${id}.max_ns`);
    const expectedMean = Math.floor(sorted.reduce((a, b) => a + b, 0) / 7);
    requireExact(scene.mean_ns, expectedMean, `probeRun.${id}.mean_ns`);
    requireString(scene.checksum, `probeRun.${id}.checksum`);
  }
}

function validateWorkloadReference(workloadReference) {
  requireRecord(workloadReference, "workloadReference");
  requireExact(
    workloadReference.protocol,
    "tools/competitive-bench/README.md",
    "workloadReference.protocol",
  );
  requireExact(
    workloadReference.geometry,
    "tests/cpu_bench/scenes.mbt",
    "workloadReference.geometry",
  );
  requireExact(
    workloadReference.sunCpuDocs,
    "docs/cpu_benchmark.md",
    "workloadReference.sunCpuDocs",
  );
  requireExact(
    workloadReference.pairedProtocol,
    "docs/competitive-matrix.md#paired-comparison-protocol",
    "workloadReference.pairedProtocol",
  );
  requireExact(
    workloadReference.pairedProtocolIssue,
    42,
    "workloadReference.pairedProtocolIssue",
  );
  const adapterConvention = requireString(
    workloadReference.existingAdapterConvention,
    "workloadReference.existingAdapterConvention",
  );
  if (
    !adapterConvention.includes("MyGo") ||
    !adapterConvention.includes("no Rune adapter exists")
  ) {
    reject("workloadReference.existingAdapterConvention must record the MyGo convention and missing Rune adapter");
  }
}

function validateProtocol(protocol) {
  requireRecord(protocol, "protocol");
  requireExact(protocol.sceneWidth, 512, "protocol.sceneWidth");
  requireExact(protocol.sceneHeight, 512, "protocol.sceneHeight");
  requireExact(protocol.scaleFactor, 1, "protocol.scaleFactor");
  requireExact(protocol.warmup, 1, "protocol.warmup");
  requireExact(protocol.samples, 7, "protocol.samples");
  requireExact(protocol.iterations, 1, "protocol.iterations");
  requireExact(protocol.buildMode, "release", "protocol.buildMode");
}

const EXPECTED_SCENE_STATUSES = {
  rect: "measured",
  rounded: "measured",
  gradient: "measured",
  shadow: "partial",
  text: "unsupported",
  image: "measured",
  clip: "measured",
  transform: "unsupported",
  layer: "measured",
};

function validateSceneMapping(sceneMapping) {
  requireUniqueSceneIds(sceneMapping);
  for (const scene of sceneMapping) {
    const id = scene.id;
    requireString(scene.sunWork, `sceneMapping.${id}.sunWork`);
    requireString(scene.runeCandidate, `sceneMapping.${id}.runeCandidate`);
    requireString(scene.evidence, `sceneMapping.${id}.evidence`);
    requireExact(scene.status, EXPECTED_SCENE_STATUSES[id], `sceneMapping.${id}.status`);
    requireFalse(
      scene.comparableTimingAllowed,
      `sceneMapping.${id}.comparableTimingAllowed`,
    );
    if (scene.status === "measured" || scene.status === "partial") {
      requireTrue(scene.adapterExists, `sceneMapping.${id}.adapterExists`);
      requireTrue(scene.adapterProven, `sceneMapping.${id}.adapterProven`);
      requireTrue(scene.executed, `sceneMapping.${id}.executed`);
    } else {
      requireFalse(scene.adapterExists, `sceneMapping.${id}.adapterExists`);
      requireFalse(scene.adapterProven, `sceneMapping.${id}.adapterProven`);
      requireFalse(scene.executed, `sceneMapping.${id}.executed`);
      requireString(scene.unsupportedReason, `sceneMapping.${id}.unsupportedReason`);
    }
    if (scene.status === "partial") {
      requireString(scene.partialReason, `sceneMapping.${id}.partialReason`);
    }
  }
}

function validateSiblingBaselineGuard(siblingBaselineGuard) {
  requireRecord(siblingBaselineGuard, "siblingBaselineGuard");
  requireExact(
    siblingBaselineGuard.script,
    "scripts/check-sibling-mo-ui.mjs",
    "siblingBaselineGuard.script",
  );
  requireExact(
    siblingBaselineGuard.command,
    "node scripts/check-sibling-mo-ui.mjs --require-pinned",
    "siblingBaselineGuard.command",
  );
  requireExact(
    siblingBaselineGuard.expectedPinnedCommit,
    "47f71a7416b986ee7f5413a82f92ee6c88c28a1b",
    "siblingBaselineGuard.expectedPinnedCommit",
  );
  requireTrue(siblingBaselineGuard.readOnly, "siblingBaselineGuard.readOnly");
  requireFalse(siblingBaselineGuard.mutatesSibling, "siblingBaselineGuard.mutatesSibling");
  requireString(siblingBaselineGuard.boundary, "siblingBaselineGuard.boundary");

  requireArray(siblingBaselineGuard.cases, "siblingBaselineGuard.cases");
  if (siblingBaselineGuard.cases.length !== 2) {
    reject("siblingBaselineGuard.cases must contain the two observed sibling cases");
  }
  const byId = new Map();
  for (const siblingCase of siblingBaselineGuard.cases) {
    requireRecord(siblingCase, "siblingBaselineGuard.cases[]");
    const id = requireString(siblingCase.id, "siblingBaselineGuard.cases[].id");
    byId.set(id, siblingCase);
  }
  const defaultSibling = byId.get("default-sibling");
  const explicitSibling = byId.get("explicit-local-sibling");
  if (!defaultSibling || !explicitSibling) {
    reject("siblingBaselineGuard.cases is missing a required sibling case");
  }
  requireExact(
    defaultSibling.siblingPath,
    "/home/chuang/orca/workspaces/MoUI-Sun/MoUI",
    "siblingBaselineGuard.cases.default-sibling.siblingPath",
  );
  requireExact(
    defaultSibling.result,
    "fail",
    "siblingBaselineGuard.cases.default-sibling.result",
  );
  requireString(
    defaultSibling.reason,
    "siblingBaselineGuard.cases.default-sibling.reason",
  );

  requireExact(
    explicitSibling.siblingPath,
    "/home/chuang/Code/MoUI",
    "siblingBaselineGuard.cases.explicit-local-sibling.siblingPath",
  );
  requireExact(
    explicitSibling.result,
    "fail",
    "siblingBaselineGuard.cases.explicit-local-sibling.result",
  );
  requireExact(
    explicitSibling.observedHead,
    "884e892dc348cea1222fb52f5923e7965ed0f55d",
    "siblingBaselineGuard.cases.explicit-local-sibling.observedHead",
  );
  requireTrue(
    explicitSibling.pinnedCommitObjectPresent,
    "siblingBaselineGuard.cases.explicit-local-sibling.pinnedCommitObjectPresent",
  );
  requireExact(
    explicitSibling.moduleName,
    "wzzc-dev/moui",
    "siblingBaselineGuard.cases.explicit-local-sibling.moduleName",
  );
  requireExact(
    explicitSibling.moduleVersion,
    "0.11.3",
    "siblingBaselineGuard.cases.explicit-local-sibling.moduleVersion",
  );
}

function validateScopeBoundaries(scopeBoundaries) {
  requireRecord(scopeBoundaries, "scopeBoundaries");
  requireExact(
    scopeBoundaries.mode,
    "feasibility-evidence-plus-single-frame-snapshot-proof-plus-partial-nine-scene-probe",
    "scopeBoundaries.mode",
  );
  requireArray(scopeBoundaries.addedFiles, "scopeBoundaries.addedFiles");
  const observedFiles = new Set(scopeBoundaries.addedFiles);
  if (
    observedFiles.size !== EXPECTED_SCOPE_FILES.length ||
    scopeBoundaries.addedFiles.length !== EXPECTED_SCOPE_FILES.length
  ) {
    reject("scopeBoundaries.addedFiles must list exactly the six probe evidence files");
  }
  for (const filePath of EXPECTED_SCOPE_FILES) {
    if (!observedFiles.has(filePath)) {
      reject(`scopeBoundaries.addedFiles is missing ${filePath}`);
    }
  }

  const mutations = requireRecord(scopeBoundaries.mutations, "scopeBoundaries.mutations");
  const requiredFalseMutations = [
    "mouiRepository",
    "registryDependency",
    "versionOrPinFiles",
    "competitiveMatrix",
    "scorecard",
    "ciWorkflow",
    "productionBehavior",
    "mergePublishTag",
  ];
  for (const mutation of requiredFalseMutations) {
    requireFalse(
      mutations[mutation],
      `scopeBoundaries.mutations.${mutation}`,
    );
  }
  requireTrue(
    scopeBoundaries.runtimeMeasurementHarnessProven,
    "scopeBoundaries.runtimeMeasurementHarnessProven",
  );
  requireFalse(
    scopeBoundaries.runtimePerformancePrJustified,
    "scopeBoundaries.runtimePerformancePrJustified",
  );
  requireTrue(
    scopeBoundaries.runtimeArtifactsOutsideRepository,
    "scopeBoundaries.runtimeArtifactsOutsideRepository",
  );
  requireTrue(
    scopeBoundaries.snapshotArtifactsOutsideRepository,
    "scopeBoundaries.snapshotArtifactsOutsideRepository",
  );
  requireTrue(
    scopeBoundaries.probeBinaryOutsideRepository,
    "scopeBoundaries.probeBinaryOutsideRepository",
  );
  requireString(scopeBoundaries.note, "scopeBoundaries.note");
}

function validateRemainingGaps(remainingGaps) {
  requireArray(remainingGaps, "remainingGaps");
  if (remainingGaps.length < 6) {
    reject("remainingGaps must record the fallback, renderer-kind, NeedsGpu, package-audit, adapter, and pairing gaps");
  }
  for (const gap of remainingGaps) {
    requireString(gap, "remainingGaps[]");
  }
  const joined = remainingGaps.join(" ");
  for (const required of ["NoAdapter", "RendererKind", "NeedsGpu", "OutlineGlyph", "TurnedLayer", "BackdropBlur", "Paired protocol"]) {
    if (!joined.includes(required)) {
      reject(`remainingGaps must still record the ${required} boundary`);
    }
  }
}

export function validateEvidence(evidence) {
  requireRecord(evidence, "evidence");
  rejectPerformancePayload(evidence, "$");

  requireExact(evidence.schemaVersion, 1, "schemaVersion");
  requireExact(
    evidence.kind,
    "rune-headless-cpu-nine-scene-probe-evidence",
    "kind",
  );
  requireExact(evidence.observedAt, "2026-12-27", "observedAt");
  requireExact(evidence.recordedAt, "2026-12-28", "recordedAt");
  requireExact(evidence.timezone, "Asia/Shanghai", "timezone");
  requireExact(evidence.status, "partially-measured", "status");
  requireFalse(evidence.runtimePerformanceClaim, "runtimePerformanceClaim");
  requireFalse(evidence.superiorityClaim, "superiorityClaim");

  validateIdentity(evidence.identity);
  validateAcquisition(evidence.acquisition);
  validateToolchain(evidence.toolchain);
  validateBuildProbes(evidence.buildProbes);
  validateCargoLock(evidence.cargoLock);
  validateSourceVerification(evidence.sourceVerification);
  validateRuntimeValidation(evidence.runtimeValidation);
  validateMeasurement(evidence.measurement);
  validateProbeRun(evidence.probeRun);
  validateWorkloadReference(evidence.workloadReference);
  validateProtocol(evidence.protocol);
  validateSceneMapping(evidence.sceneMapping);
  validateSiblingBaselineGuard(evidence.siblingBaselineGuard);
  validateScopeBoundaries(evidence.scopeBoundaries);
  validateRemainingGaps(evidence.remainingGaps);

  return {
    status: evidence.status,
    scenes: evidence.sceneMapping.length,
    buildProbes: evidence.buildProbes.length,
    runtime: evidence.runtimeValidation.status,
    snapshotSha256: evidence.runtimeValidation.snapshotProof.pngSha256,
    probeScenes: evidence.probeRun.scenes.length,
  };
}

function failCli(error) {
  console.error(`rune evidence invalid: ${error.message}`);
  process.exitCode = 1;
}

export function main(argv = process.argv.slice(2)) {
  if (argv.length > 1) {
    failCli(new EvidenceValidationError(
      "usage: node benchmarks/competitors/rune/validate-evidence.mjs [evidence.json]",
    ));
    return;
  }
  const defaultEvidencePath = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "evidence.json",
  );
  const evidencePath = argv.length === 0 ? defaultEvidencePath : resolve(argv[0]);
  let evidence;
  try {
    evidence = JSON.parse(readFileSync(evidencePath, "utf8"));
  } catch (error) {
    failCli(new EvidenceValidationError(
      `cannot read or parse ${evidencePath}: ${error.message}`,
    ));
    return;
  }
  try {
    const summary = validateEvidence(evidence);
    console.log(
      `rune evidence ok: status=${summary.status}, ` +
      `${summary.scenes} scenes mapped (${summary.probeScenes} measured), snapshot=${summary.snapshotSha256}, ` +
      `${summary.buildProbes} build probes recorded, ` +
      `runtime=${summary.runtime}`,
    );
  } catch (error) {
    failCli(error);
  }
}

const entryUrl = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : null;
if (entryUrl === import.meta.url) {
  main();
}
