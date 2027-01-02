import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-text-real-font-ink-report";
export const PROBE_KIND = "moui-sun-text-real-font-ink-probe";
export const STATUSES = ["passed", "skipped", "failed"];
export const PLATFORMS = ["linux", "macos", "windows", "unknown"];
export const ARCHES = ["x86_64", "arm64", "x86", "unknown"];
export const PASS_BOUNDARY =
  "host-local-real-font-glyph-mask-ink-not-cross-platform-glyph-identity-not-full-shaping-not-physical-desktop-L3";
export const SKIP_BOUNDARY = "host-local-real-font-glyph-mask-ink-not-run-on-host";
export const PROBE_COMMAND = "moon run tests/text_real_font_ink --target native";
export const RUNNER_COMMAND = "node scripts/text-real-font-ink/run.mjs";
export const ALLOWED_COMMANDS = [PROBE_COMMAND, RUNNER_COMMAND];
export const FIXTURE = {
  text: "Sun",
  pointSize: 16,
  phaseX: 0,
  phaseY: 0,
  layout: "LayoutConfig::new()",
};
export const FONT_CANDIDATES = {
  linux: "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  macos: "/System/Library/Fonts/Supplemental/Arial.ttf",
  windows: "C:\\Windows\\Fonts\\arial.ttf",
};
export const CLAIM_FLAG_KEYS = [
  "performanceClaimed",
  "parityClaimed",
  "superiorityClaimed",
  "hardwareGpuClaimed",
  "physicalDesktopL3Claimed",
  "promotionClaimed",
  "releaseClaimed",
  "crossPlatformGlyphIdentityClaimed",
  "fullShapingClaimed",
  "colrEmojiInkClaimed",
];
export const REPEAT_KEYS = [
  "invocations",
  "probeBytesIdentical",
  "factsIdentical",
  "fontSha256Identical",
  "glyphIdsIdentical",
  "maskFactsIdentical",
  "checksumIdentical",
  "probesIdentical",
];

const FNV_OFFSET_BASIS = 14695981039346656037n;
const FNV_PRIME = 1099511628211n;
const UINT64_MASK = 0xffffffffffffffffn;

const FORBIDDEN_TIMING_KEYS = new Set([
  "clock",
  "duration",
  "elapsed",
  "frametime",
  "fps",
  "hz",
  "latency",
  "measuredat",
  "observedat",
  "presentms",
  "rendertime",
  "speedup",
  "throughput",
  "time",
  "timestamp",
  "timing",
  "timingevidence",
]);

const FORBIDDEN_CLAIM_KEYS = new Set([
  ...CLAIM_FLAG_KEYS.map(key =>
    key.replace(/[^a-z0-9]/gi, "").toLowerCase(),
  ),
  "colremojoeinkclaim",
  "colremojoeink",
  "colremojiobserved",
  "crossplatformglyphidentity",
  "crossplatformglyphididentity",
  "fullshapingclaim",
  "fullshaping",
  "hardwaregpu",
  "parityclaim",
  "performanceclaim",
  "physicaldesktopl3",
  "promotion",
  "releaseclaim",
  "runtimeobserved",
  "superiorityclaim",
]);

export function canonicalJson(value) {
  if (value === null) {
    return "null";
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("canonical JSON cannot encode a non-finite number");
    }
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys
      .map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  throw new Error(`canonical JSON cannot encode ${typeof value}`);
}

export function sha256Text(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

export function sha256Bytes(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

export function fnv1a64MaskChecksum(mask) {
  let hash = FNV_OFFSET_BASIS;
  const feed = byte => {
    hash = ((hash ^ BigInt(byte)) * FNV_PRIME) & UINT64_MASK;
  };
  for (const value of [
    mask.width,
    mask.height,
    mask.offsetX,
    mask.offsetY,
  ]) {
    const bits = value >>> 0;
    for (let shift = 0; shift < 32; shift += 8) {
      feed((bits >>> shift) & 0xff);
    }
  }
  for (const pixel of mask.pixels) {
    feed(pixel);
  }
  return hash.toString(10);
}

export function deriveMaskFacts(mask) {
  const pixels = mask.pixels;
  const width = mask.width;
  let inkPixelCount = 0;
  let zeroPixelCount = 0;
  let partialPixelCount = 0;
  let maxCoverage = 0;
  let inkProbeX = -1;
  let inkProbeY = -1;
  let backgroundProbeX = -1;
  let backgroundProbeY = -1;
  for (let index = 0; index < pixels.length; index += 1) {
    const coverage = pixels[index];
    if (coverage > 0) {
      inkPixelCount += 1;
    } else {
      zeroPixelCount += 1;
      if (backgroundProbeX < 0) {
        backgroundProbeX = index % width;
        backgroundProbeY = Math.floor(index / width);
      }
    }
    if (coverage > 0 && coverage < 255) {
      partialPixelCount += 1;
    }
    if (coverage > maxCoverage) {
      maxCoverage = coverage;
      inkProbeX = index % width;
      inkProbeY = Math.floor(index / width);
    }
  }
  return {
    inkPixelCount,
    zeroPixelCount,
    partialPixelCount,
    maxCoverage,
    inkProbeX,
    inkProbeY,
    backgroundProbeX,
    backgroundProbeY,
  };
}

function require(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function finiteInteger(value) {
  return Number.isInteger(value) && Number.isFinite(value);
}

function lastPathComponent(value) {
  return value.split(/[/\\]/).filter(component => component.length > 0).at(-1);
}

function validateNoTimingFields(value, label, pathLabel = "") {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      validateNoTimingFields(value[index], label, `${pathLabel}[${index}]`);
    }
    return;
  }
  if (!isObject(value)) {
    return;
  }
  for (const key of Object.keys(value)) {
    const childPath = pathLabel === "" ? key : `${pathLabel}.${key}`;
    require(
      !key.endsWith("Ms") && !FORBIDDEN_TIMING_KEYS.has(key.toLowerCase()),
      `${label}: forbidden timing field ${childPath}; timing and presentMs are not measured`,
    );
    validateNoTimingFields(value[key], label, childPath);
  }
}

function validateNoTruthyClaimFields(value, label, pathLabel = "") {
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      validateNoTruthyClaimFields(value[index], label, `${pathLabel}[${index}]`);
    }
    return;
  }
  if (!isObject(value)) {
    return;
  }
  for (const key of Object.keys(value)) {
    const childPath = pathLabel === "" ? key : `${pathLabel}.${key}`;
    const normalized = key.replace(/[^a-z0-9]/gi, "").toLowerCase();
    if (FORBIDDEN_CLAIM_KEYS.has(normalized) && value[key] !== false) {
      throw new Error(
        `${label}: unsupported claim field ${childPath} must be false or absent`,
      );
    }
    validateNoTruthyClaimFields(value[key], label, childPath);
  }
}

function validateFixture(fixture, label) {
  require(isObject(fixture), `${label}: fixture missing`);
  require(
    Object.keys(fixture).sort().join(",") ===
      Object.keys(FIXTURE).sort().join(","),
    `${label}: fixture must contain exactly text, pointSize, phaseX, phaseY, and layout`,
  );
  require(
    fixture.text === FIXTURE.text,
    `${label}: fixture string must be exactly ${FIXTURE.text}`,
  );
  require(
    fixture.pointSize === FIXTURE.pointSize,
    `${label}: fixture pointSize must be exactly ${FIXTURE.pointSize}`,
  );
  require(
    fixture.phaseX === FIXTURE.phaseX && fixture.phaseY === FIXTURE.phaseY,
    `${label}: fixture phase must be 0.0/0.0`,
  );
  require(
    fixture.layout === FIXTURE.layout,
    `${label}: fixture layout must be ${FIXTURE.layout}`,
  );
}

function validatePlatformArch(platform, arch, label, status) {
  require(PLATFORMS.includes(platform), `${label}: platform must be linux, macos, windows, or unknown`);
  require(ARCHES.includes(arch), `${label}: arch must be x86_64, arm64, x86, or unknown`);
  if (status === "passed") {
    require(["linux", "macos", "windows"].includes(platform), `${label}: passed host platform must be supported`);
    require(arch !== "unknown", `${label}: passed host architecture must be observed`);
  }
}

function validateCapabilities(capabilities, label) {
  require(isObject(capabilities), `${label}: capabilities missing`);
  require(
    Object.keys(capabilities).sort().join(",") === "EmojiText,TextShaping",
    `${label}: capabilities must contain only TextShaping and EmojiText`,
  );
  require(
    capabilities.TextShaping === "partial" && capabilities.EmojiText === "partial",
    `${label}: capabilities must remain TextShaping=partial and EmojiText=partial`,
  );
}

function validateClaimFlags(claimFlags, label) {
  require(isObject(claimFlags), `${label}: claimFlags missing`);
  require(
    Object.keys(claimFlags).sort().join(",") === CLAIM_FLAG_KEYS.toSorted().join(","),
    `${label}: claimFlags must contain exactly the bounded non-claim flags`,
  );
  for (const key of CLAIM_FLAG_KEYS) {
    require(claimFlags[key] === false, `${label}: claim flag ${key} must be false`);
  }
}

function validatePromotions(promotions, label) {
  require(
    Array.isArray(promotions) && promotions.length === 0,
    `${label}: promotions must be empty; evidence does not justify capability promotion`,
  );
}

function validateCommands(commands, label, status) {
  require(Array.isArray(commands), `${label}: commands must be an array`);
  require(commands.length > 0, `${label}: commands must not be empty`);
  require(
    new Set(commands).size === commands.length,
    `${label}: commands must not contain duplicates`,
  );
  for (const command of commands) {
    require(nonEmptyString(command), `${label}: every command must be a non-empty string`);
    require(
      ALLOWED_COMMANDS.includes(command),
      `${label}: unsupported command ${JSON.stringify(command)}`,
    );
  }
  if (status === "passed") {
    require(
      commands.includes(PROBE_COMMAND) && commands.includes(RUNNER_COMMAND),
      `${label}: passed report must cite the bounded probe and runner commands`,
    );
  }
}

function validateFont(font, platform, label, options) {
  require(isObject(font), `${label}: font missing`);
  const candidates = options.fontCandidates ?? FONT_CANDIDATES;
  const candidate = candidates[platform];
  require(nonEmptyString(candidate), `${label}: passed platform has no documented font candidate`);
  require(
    font.path === candidate,
    `${label}: selected font path must equal the documented candidate ${candidate}`,
  );
  require(nonEmptyString(font.name), `${label}: font name is empty`);
  require(
    font.name === lastPathComponent(font.path),
    `${label}: font name must match the selected path basename`,
  );
  require(
    finiteInteger(font.bytes) && font.bytes > 0,
    `${label}: font bytes must be a positive integer`,
  );
  require(
    /^[a-f0-9]{64}$/.test(String(font.sha256)),
    `${label}: font SHA-256 must be 64 lowercase hex characters`,
  );
  if (options.verifyFiles !== false) {
    require(
      fs.existsSync(font.path) && fs.statSync(font.path).isFile(),
      `${label}: recorded font file does not exist at ${font.path}`,
    );
    const bytes = fs.readFileSync(font.path);
    require(
      bytes.length === font.bytes,
      `${label}: recorded font byte size ${font.bytes} does not match ${bytes.length}`,
    );
    require(
      sha256Bytes(bytes) === font.sha256,
      `${label}: recorded font SHA-256 does not match ${font.path}`,
    );
  }
}

function validateMetrics(metrics, label) {
  require(isObject(metrics), `${label}: metrics missing`);
  require(
    Object.keys(metrics).sort().join(",") === "ascent,descent,unitsPerEm",
    `${label}: metrics must contain exactly unitsPerEm, ascent, and descent`,
  );
  require(
    finiteInteger(metrics.unitsPerEm) && metrics.unitsPerEm > 0,
    `${label}: unitsPerEm must be a positive integer`,
  );
  require(finiteInteger(metrics.ascent), `${label}: ascent must be an integer`);
  require(finiteInteger(metrics.descent), `${label}: descent must be an integer`);
}

function validateGlyphs(observation, fixture, label) {
  require(Array.isArray(observation.glyphs), `${label}: glyphs must be an array`);
  const characters = Array.from(fixture.text);
  require(
    observation.glyphs.length === characters.length,
    `${label}: glyphs must cover every fixture scalar`,
  );
  for (let index = 0; index < characters.length; index += 1) {
    const glyph = observation.glyphs[index];
    const glyphLabel = `${label}.glyphs[${index}]`;
    require(isObject(glyph), `${glyphLabel}: glyph missing`);
    require(glyph.text === characters[index], `${glyphLabel}: glyph text does not match fixture scalar`);
    require(
      glyph.codePoint === characters[index].codePointAt(0),
      `${glyphLabel}: codePoint does not match fixture scalar`,
    );
    require(
      finiteInteger(glyph.glyphId) && glyph.glyphId > 0,
      `${glyphLabel}: glyphId must be a positive integer (notdef glyph id 0 is not proof)`,
    );
  }
  require(
    observation.glyphId === observation.glyphs[0].glyphId,
    `${label}: glyphId must identify the first bounded scalar`,
  );
}

function validateMask(mask, label) {
  require(isObject(mask), `${label}: mask missing`);
  const labels = [
    "width",
    "height",
    "offsetX",
    "offsetY",
    "pixelCount",
    "inkPixelCount",
    "zeroPixelCount",
    "partialPixelCount",
    "maxCoverage",
    "checksum",
    "pixels",
    "probes",
  ];
  require(
    labels.every(key => Object.hasOwn(mask, key)),
    `${label}: mask is missing required fields`,
  );
  require(
    finiteInteger(mask.width) && mask.width > 0 &&
      finiteInteger(mask.height) && mask.height > 0,
    `${label}: mask width and height must be positive integers`,
  );
  require(
    finiteInteger(mask.offsetX) && finiteInteger(mask.offsetY),
    `${label}: mask offsets must be integers`,
  );
  require(
    finiteInteger(mask.pixelCount) && mask.pixelCount > 0,
    `${label}: mask pixelCount must be a positive integer`,
  );
  require(
    mask.pixelCount === mask.width * mask.height,
    `${label}: mask pixelCount must equal width*height`,
  );
  require(
    mask.pixelCount <= 2_000_000,
    `${label}: mask pixelCount exceeds the bounded validator limit`,
  );
  require(Array.isArray(mask.pixels), `${label}: mask pixels must be an array`);
  require(
    mask.pixels.length === mask.pixelCount,
    `${label}: mask pixels.length must equal pixelCount`,
  );
  for (let index = 0; index < mask.pixels.length; index += 1) {
    const pixel = mask.pixels[index];
    require(
      finiteInteger(pixel) && pixel >= 0 && pixel <= 255,
      `${label}: mask pixel ${index} must be an integer in 0..255`,
    );
  }
  const derived = deriveMaskFacts(mask);
  require(
    finiteInteger(mask.inkPixelCount) && mask.inkPixelCount === derived.inkPixelCount,
    `${label}: inkPixelCount must match positive coverage bytes`,
  );
  require(
    mask.inkPixelCount > 0,
    `${label}: coverage mask has no ink pixels`,
  );
  require(
    finiteInteger(mask.zeroPixelCount) && mask.zeroPixelCount === derived.zeroPixelCount,
    `${label}: zeroPixelCount must match zero coverage bytes`,
  );
  require(
    mask.zeroPixelCount > 0,
    `${label}: coverage mask has no zero-coverage background pixel`,
  );
  require(
    finiteInteger(mask.partialPixelCount) &&
      mask.partialPixelCount === derived.partialPixelCount,
    `${label}: partialPixelCount must match coverage bytes in 1..254`,
  );
  require(
    mask.partialPixelCount > 0,
    `${label}: coverage mask has no partial coverage pixel (grayscale anti-aliasing missing)`,
  );
  require(
    finiteInteger(mask.maxCoverage) && mask.maxCoverage === derived.maxCoverage,
    `${label}: maxCoverage must match the largest coverage byte`,
  );
  require(mask.maxCoverage > 0, `${label}: coverage mask maxCoverage is zero`);
  const computedChecksum = fnv1a64MaskChecksum(mask);
  require(
    typeof mask.checksum === "string" && /^\d+$/.test(mask.checksum),
    `${label}: mask checksum must be a decimal string`,
  );
  require(mask.checksum !== "0", `${label}: mask checksum must be nonzero`);
  require(
    mask.checksum === computedChecksum,
    `${label}: mask checksum mismatch against dimensions, offset, and coverage bytes`,
  );
  require(isObject(mask.probes), `${label}: probes missing`);
  for (const probeName of ["ink", "background"]) {
    const probe = mask.probes[probeName];
    require(isObject(probe), `${label}: ${probeName} probe missing`);
    require(
      finiteInteger(probe.x) && probe.x >= 0 && probe.x < mask.width &&
        finiteInteger(probe.y) && probe.y >= 0 && probe.y < mask.height &&
        finiteInteger(probe.coverage) && probe.coverage >= 0 && probe.coverage <= 255,
      `${label}: ${probeName} probe coordinate or coverage is invalid`,
    );
  }
  const inkProbe = mask.probes.ink;
  const backgroundProbe = mask.probes.background;
  const inkIndex = inkProbe.y * mask.width + inkProbe.x;
  const backgroundIndex = backgroundProbe.y * mask.width + backgroundProbe.x;
  require(
    inkProbe.x === derived.inkProbeX &&
      inkProbe.y === derived.inkProbeY &&
      inkProbe.coverage === derived.maxCoverage &&
      mask.pixels[inkIndex] === derived.maxCoverage,
    `${label}: ink probe must be the deterministic first maximum-coverage pixel`,
  );
  require(
    backgroundProbe.x === derived.backgroundProbeX &&
      backgroundProbe.y === derived.backgroundProbeY &&
      backgroundProbe.coverage === 0 &&
      mask.pixels[backgroundIndex] === 0,
    `${label}: background probe must be the deterministic first zero-coverage pixel`,
  );
}

function validateObservation(observation, fixture, platform, label, options) {
  require(isObject(observation), `${label}: observation missing`);
  require(isObject(observation.font), `${label}: observation font missing`);
  validateFont(observation.font, platform, `${label}.font`, options);
  require(isObject(observation.metrics), `${label}: observation metrics missing`);
  validateMetrics(observation.metrics, `${label}.metrics`);
  validateGlyphs(observation, fixture, label);
  validateMask(observation.mask, `${label}.mask`);
}

function validateBoundsAndReason(report, label, status) {
  if (status === "passed") {
    require(report.boundary === PASS_BOUNDARY, `${label}: passed report boundary must be ${PASS_BOUNDARY}`);
    require(report.reason === "", `${label}: passed report reason must be empty`);
  } else if (status === "skipped") {
    require(report.boundary === SKIP_BOUNDARY, `${label}: skipped report boundary must be ${SKIP_BOUNDARY}`);
    require(
      nonEmptyString(report.reason) && report.reason.startsWith("SKIP:"),
      `${label}: skipped report needs an explicit SKIP: reason`,
    );
  } else {
    require(report.boundary === PASS_BOUNDARY, `${label}: failed report keeps the bounded pass scope`);
    require(
      nonEmptyString(report.reason) && report.reason.startsWith("failed:"),
      `${label}: failed report needs an explicit failed: reason`,
    );
  }
}

export function assertValidProbeReport(probe, options = {}) {
  const label = options.label ?? "probe report";
  require(isObject(probe), `${label}: probe report must be a JSON object`);
  require(
    probe.schemaVersion === REPORT_SCHEMA_VERSION,
    `${label}: schemaVersion must be 1`,
  );
  require(probe.kind === PROBE_KIND, `${label}: unexpected probe kind ${probe.kind}`);
  require(STATUSES.includes(probe.status), `${label}: probe status must be passed, skipped, or failed`);
  validatePlatformArch(probe.platform, probe.arch, label, probe.status);
  if (options.expectedPlatform) {
    require(probe.platform === options.expectedPlatform, `${label}: expected platform ${options.expectedPlatform}, observed ${probe.platform}`);
  }
  validateFixture(probe.fixture, label);
  validateBoundsAndReason(probe, label, probe.status);
  validateCapabilities(probe.capabilities, label);
  validatePromotions(probe.promotions, label);
  validateClaimFlags(probe.claimFlags, label);
  validateNoTimingFields(probe, label);
  validateNoTruthyClaimFields(probe, label);
  if (probe.status === "passed") {
    validateObservation(
      probe.observation,
      probe.fixture,
      probe.platform,
      `${label}.observation`,
      options,
    );
  } else {
    require(probe.observation === null, `${label}: ${probe.status} probe must have observation:null`);
  }
}

function validateInvocationEntry(entry, expectedIndex, label, status, options) {
  require(isObject(entry), `${label}: invocation ${expectedIndex} missing`);
  require(
    entry.index === expectedIndex,
    `${label}: invocation index must be ${expectedIndex}`,
  );
  require(finiteInteger(entry.exitCode), `${label}: invocation ${expectedIndex} exitCode must be an integer`);
  require(nonEmptyString(entry.logPath), `${label}: invocation ${expectedIndex} logPath is empty`);
  if (entry.probe !== null) {
    require(
      nonEmptyString(entry.probePath) &&
        /^[a-f0-9]{64}$/.test(String(entry.probeSha256)),
      `${label}: embedded invocation ${expectedIndex} needs probePath and probeSha256`,
    );
    assertValidProbeReport(entry.probe, {
      label: `${label}.invocations[${expectedIndex}].probe`,
      verifyFiles: options.verifyFiles,
      fontCandidates: options.fontCandidates,
    });
  } else if (status !== "failed") {
    throw new Error(`${label}: ${status} invocation ${expectedIndex} must embed a validated probe`);
  }
}

function safeRelativeFile(baseDir, relativePath, label) {
  require(nonEmptyString(relativePath), `${label}: artifact path must be non-empty`);
  const normalized = relativePath.replaceAll("\\", "/");
  require(
    !path.isAbsolute(relativePath) &&
      normalized !== ".." &&
      !normalized.startsWith("../") &&
      !normalized.includes("/../"),
    `${label}: artifact path must stay relative to the report directory`,
  );
  const absolute = path.resolve(baseDir, relativePath);
  require(
    fs.existsSync(absolute) && fs.statSync(absolute).isFile(),
    `${label}: artifact file missing at ${absolute}`,
  );
  return absolute;
}

function verifyInvocationFiles(entry, baseDir, label) {
  safeRelativeFile(baseDir, entry.logPath, `${label} log`);
  if (entry.probePath === null) {
    return;
  }
  const probeFile = safeRelativeFile(
    baseDir,
    entry.probePath,
    `${label} probe`,
  );
  const raw = fs.readFileSync(probeFile);
  require(
    sha256Bytes(raw) === entry.probeSha256,
    `${label}: probeSha256 does not match ${entry.probePath}`,
  );
  let parsed;
  try {
    parsed = JSON.parse(raw.toString("utf8"));
  } catch (error) {
    throw new Error(`${label}: probe file ${entry.probePath} is not valid JSON: ${error.message}`);
  }
  require(
    entry.probe !== null && canonicalJson(parsed) === canonicalJson(entry.probe),
    `${label}: embedded probe does not match ${entry.probePath}`,
  );
}

function validateRepeat(repeat, aggregateObservation, invocations, label) {
  require(isObject(repeat), `${label}: passed report repeat facts missing`);
  require(
    Object.keys(repeat).sort().join(",") === REPEAT_KEYS.toSorted().join(","),
    `${label}: repeat object must contain the bounded repeat flags`,
  );
  const first = invocations[0].probe;
  const second = invocations[1].probe;
  require(first.status === "passed" && second.status === "passed", `${label}: repeat probes must both pass`);
  require(
    canonicalJson(aggregateObservation) === canonicalJson(first.observation),
    `${label}: aggregate observation must equal invocation 1 observation`,
  );
  const computed = {
    invocations: 2,
    probeBytesIdentical: invocations[0].probeSha256 === invocations[1].probeSha256,
    factsIdentical:
      canonicalJson({
        platform: first.platform,
        arch: first.arch,
        fixture: first.fixture,
        observation: first.observation,
      }) ===
      canonicalJson({
        platform: second.platform,
        arch: second.arch,
        fixture: second.fixture,
        observation: second.observation,
      }),
    fontSha256Identical:
      first.observation.font.sha256 === second.observation.font.sha256,
    glyphIdsIdentical:
      canonicalJson({
        glyphId: first.observation.glyphId,
        glyphs: first.observation.glyphs,
      }) ===
      canonicalJson({
        glyphId: second.observation.glyphId,
        glyphs: second.observation.glyphs,
      }),
    maskFactsIdentical:
      canonicalJson(first.observation.mask) ===
      canonicalJson(second.observation.mask),
    checksumIdentical:
      first.observation.mask.checksum === second.observation.mask.checksum,
    probesIdentical:
      canonicalJson(first.observation.mask.probes) ===
      canonicalJson(second.observation.mask.probes),
  };
  for (const key of REPEAT_KEYS) {
    require(
      repeat[key] === computed[key],
      `${label}: repeat ${key} mismatch; observed ${String(repeat[key])}, computed ${String(computed[key])}`,
    );
  }
  require(computed.probeBytesIdentical, `${label}: repeat probe bytes mismatch`);
  require(computed.factsIdentical, `${label}: repeat facts mismatch`);
  require(computed.fontSha256Identical, `${label}: repeat font SHA-256 mismatch`);
  require(computed.glyphIdsIdentical, `${label}: repeat glyph-id facts mismatch`);
  require(computed.maskFactsIdentical, `${label}: repeat mask facts mismatch`);
  require(computed.checksumIdentical, `${label}: repeat mask checksum mismatch`);
  require(computed.probesIdentical, `${label}: repeat probe pixels mismatch`);
}

function validateSkippedRepeat(report, invocations, label) {
  const first = invocations[0].probe;
  const second = invocations[1].probe;
  require(first.status === "skipped" && second.status === "skipped", `${label}: skipped report needs two skipped invocations`);
  require(invocations[0].probeSha256 === invocations[1].probeSha256, `${label}: skipped probe bytes differ across invocations`);
  require(first.platform === report.platform && first.arch === report.arch, `${label}: skipped invocation host facts differ`);
  require(canonicalJson(first.fixture) === canonicalJson(report.fixture), `${label}: skipped invocation fixture differs`);
  require(first.reason === report.reason && second.reason === report.reason, `${label}: skipped reasons differ across invocations`);
}

export function assertValidReport(report, options = {}) {
  const label = options.label ?? "report";
  require(isObject(report), `${label}: report must be a JSON object`);
  require(
    report.schemaVersion === REPORT_SCHEMA_VERSION,
    `${label}: schemaVersion must be 1`,
  );
  require(report.kind === REPORT_KIND, `${label}: unexpected kind ${report.kind}`);
  require(STATUSES.includes(report.status), `${label}: status must be passed, skipped, or failed`);
  validatePlatformArch(report.platform, report.arch, label, report.status);
  if (options.expectedPlatform) {
    require(report.platform === options.expectedPlatform, `${label}: expected platform ${options.expectedPlatform}, observed ${report.platform}`);
  }
  validateFixture(report.fixture, label);
  validateBoundsAndReason(report, label, report.status);
  validateCapabilities(report.capabilities, label);
  validatePromotions(report.promotions, label);
  validateClaimFlags(report.claimFlags, label);
  validateCommands(report.commands, label, report.status);
  validateNoTimingFields(report, label);
  validateNoTruthyClaimFields(report, label);
  require(Array.isArray(report.invocations), `${label}: invocations must be an array`);
  require(report.invocations.length === 2, `${label}: runner must record exactly two fresh probe invocations`);
  for (let index = 0; index < report.invocations.length; index += 1) {
    validateInvocationEntry(
      report.invocations[index],
      index + 1,
      label,
      report.status,
      options,
    );
  }
  if (options.verifyFiles !== false) {
    require(nonEmptyString(options.reportPath), `${label}: reportPath is required for artifact verification`);
    const baseDir = path.dirname(path.resolve(options.reportPath));
    for (const entry of report.invocations) {
      verifyInvocationFiles(entry, baseDir, `${label}.invocation[${entry.index}]`);
    }
  }
  if (report.status === "passed") {
    validateObservation(
      report.observation,
      report.fixture,
      report.platform,
      `${label}.observation`,
      options,
    );
    validateRepeat(report.repeat, report.observation, report.invocations, label);
    require(
      report.invocations.every(entry => entry.exitCode === 0),
      `${label}: passed probe invocations must exit zero`,
    );
  } else if (report.status === "skipped") {
    require(report.observation === null, `${label}: skipped report must have observation:null`);
    require(report.repeat === null, `${label}: skipped report must have repeat:null`);
    validateSkippedRepeat(report, report.invocations, label);
    require(
      report.invocations.every(entry => entry.exitCode === 0),
      `${label}: skipped probe invocations must exit zero`,
    );
  } else {
    require(report.observation === null, `${label}: failed report must have observation:null`);
    require(report.repeat === null, `${label}: failed report must have repeat:null`);
    throw new Error(`${label}: failed report is not accepted as evidence`);
  }
}
