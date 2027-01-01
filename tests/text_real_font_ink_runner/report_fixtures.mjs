import {
  CLAIM_FLAG_KEYS,
  FIXTURE,
  FONT_CANDIDATES,
  PASS_BOUNDARY,
  PROBE_COMMAND,
  PROBE_KIND,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  RUNNER_COMMAND,
  SKIP_BOUNDARY,
  canonicalJson,
  deriveMaskFacts,
  fnv1a64MaskChecksum,
  sha256Text,
} from "../../scripts/text-real-font-ink/report_schema.mjs";

export function emptyClaimFlags() {
  return Object.fromEntries(CLAIM_FLAG_KEYS.map(key => [key, false]));
}

export function baseProbe(status, reason, boundary, platform = "linux", arch = "x86_64") {
  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: PROBE_KIND,
    status,
    reason,
    boundary,
    platform,
    arch,
    fixture: { ...FIXTURE },
    observation: null,
    capabilities: { TextShaping: "partial", EmojiText: "partial" },
    promotions: [],
    claimFlags: emptyClaimFlags(),
  };
}

export function makeMask(pixels, width, height, offsetX = 0, offsetY = 1) {
  const mask = {
    width,
    height,
    offsetX,
    offsetY,
    pixelCount: width * height,
    pixels,
  };
  const derived = deriveMaskFacts(mask);
  const checksum = fnv1a64MaskChecksum(mask);
  return {
    ...mask,
    inkPixelCount: derived.inkPixelCount,
    zeroPixelCount: derived.zeroPixelCount,
    partialPixelCount: derived.partialPixelCount,
    maxCoverage: derived.maxCoverage,
    checksum,
    probes: {
      ink: {
        x: derived.inkProbeX,
        y: derived.inkProbeY,
        coverage: derived.maxCoverage,
      },
      background: {
        x: derived.backgroundProbeX,
        y: derived.backgroundProbeY,
        coverage: 0,
      },
    },
  };
}

export function defaultMask() {
  return makeMask([0, 255, 128, 0, 64, 0], 3, 2, 0, 1);
}

export function defaultFont(sha256 = "a".repeat(64)) {
  return {
    path: FONT_CANDIDATES.linux,
    name: "DejaVuSans.ttf",
    bytes: 759720,
    sha256,
  };
}

export function defaultObservation(overrides = {}) {
  return {
    font: defaultFont(),
    metrics: { unitsPerEm: 2048, ascent: 1901, descent: -483 },
    glyphId: 54,
    glyphs: [
      { text: "S", codePoint: 83, glyphId: 54 },
      { text: "u", codePoint: 117, glyphId: 88 },
      { text: "n", codePoint: 110, glyphId: 81 },
    ],
    mask: defaultMask(),
    ...overrides,
  };
}

export function makePassedProbe(overrides = {}) {
  const probe = baseProbe("passed", "", PASS_BOUNDARY);
  probe.observation = defaultObservation(overrides.observation);
  for (const [key, value] of Object.entries(overrides)) {
    if (key !== "observation") {
      probe[key] = value;
    }
  }
  return probe;
}

export function makeSkippedProbe(overrides = {}) {
  const probe = baseProbe(
    "skipped",
    `SKIP: host-local TrueType font candidate unavailable at ${FONT_CANDIDATES.linux}`,
    SKIP_BOUNDARY,
  );
  for (const [key, value] of Object.entries(overrides)) {
    probe[key] = value;
  }
  return probe;
}

export function makeFailedProbe(overrides = {}) {
  const probe = baseProbe(
    "failed",
    "failed: FontFace::from_bytes rejected synthetic font: InvalidFontHeader(1852797984)",
    PASS_BOUNDARY,
  );
  for (const [key, value] of Object.entries(overrides)) {
    probe[key] = value;
  }
  return probe;
}

export function probeText(probe) {
  return `${JSON.stringify(probe, null, 2)}\n`;
}

export function makeInvocation(probe, index) {
  const text = probeText(probe);
  return {
    index,
    exitCode: probe.status === "failed" ? 1 : 0,
    probePath: `invocations/invocation-${index}/probe.json`,
    logPath: `logs/invocation-${index}.log`,
    probeSha256: sha256Text(text),
    probe,
  };
}

export function repeatFlags(firstProbe, secondProbe) {
  return {
    invocations: 2,
    probeBytesIdentical:
      sha256Text(probeText(firstProbe)) === sha256Text(probeText(secondProbe)),
    factsIdentical:
      canonicalJson({
        platform: firstProbe.platform,
        arch: firstProbe.arch,
        fixture: firstProbe.fixture,
        observation: firstProbe.observation,
      }) ===
      canonicalJson({
        platform: secondProbe.platform,
        arch: secondProbe.arch,
        fixture: secondProbe.fixture,
        observation: secondProbe.observation,
      }),
    fontSha256Identical:
      firstProbe.observation.font.sha256 ===
      secondProbe.observation.font.sha256,
    glyphIdsIdentical:
      canonicalJson({
        glyphId: firstProbe.observation.glyphId,
        glyphs: firstProbe.observation.glyphs,
      }) ===
      canonicalJson({
        glyphId: secondProbe.observation.glyphId,
        glyphs: secondProbe.observation.glyphs,
      }),
    maskFactsIdentical:
      canonicalJson(firstProbe.observation.mask) ===
      canonicalJson(secondProbe.observation.mask),
    checksumIdentical:
      firstProbe.observation.mask.checksum ===
      secondProbe.observation.mask.checksum,
    probesIdentical:
      canonicalJson(firstProbe.observation.mask.probes) ===
      canonicalJson(secondProbe.observation.mask.probes),
  };
}

export function makePassedReport(overrides = {}) {
  const observation = overrides.observation ?? defaultObservation();
  const firstProbe = makePassedProbe({ observation: structuredClone(observation) });
  const secondProbe = makePassedProbe({ observation: structuredClone(observation) });
  const invocations = overrides.invocations ?? [
    makeInvocation(firstProbe, 1),
    makeInvocation(secondProbe, 2),
  ];
  const firstInvocationProbe = invocations[0].probe;
  const secondInvocationProbe = invocations[1].probe;
  const report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "passed",
    reason: "",
    boundary: PASS_BOUNDARY,
    platform: "linux",
    arch: "x86_64",
    fixture: { ...FIXTURE },
    observation: structuredClone(observation),
    repeat:
      firstInvocationProbe?.status === "passed" &&
      secondInvocationProbe?.status === "passed"
        ? repeatFlags(firstInvocationProbe, secondInvocationProbe)
        : null,
    commands: [PROBE_COMMAND, RUNNER_COMMAND],
    capabilities: { TextShaping: "partial", EmojiText: "partial" },
    promotions: [],
    claimFlags: emptyClaimFlags(),
    invocations,
  };
  for (const [key, value] of Object.entries(overrides)) {
    report[key] = value;
  }
  if (overrides.repeat !== undefined) {
    report.repeat = overrides.repeat;
  }
  return report;
}

export function makeSkippedReport(overrides = {}) {
  const probe1 = makeSkippedProbe();
  const probe2 = makeSkippedProbe();
  const report = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    status: "skipped",
    reason: probe1.reason,
    boundary: SKIP_BOUNDARY,
    platform: "linux",
    arch: "x86_64",
    fixture: { ...FIXTURE },
    observation: null,
    repeat: null,
    commands: [PROBE_COMMAND, RUNNER_COMMAND],
    capabilities: { TextShaping: "partial", EmojiText: "partial" },
    promotions: [],
    claimFlags: emptyClaimFlags(),
    invocations: [
      makeInvocation(probe1, 1),
      makeInvocation(probe2, 2),
    ],
  };
  for (const [key, value] of Object.entries(overrides)) {
    report[key] = value;
  }
  return report;
}
