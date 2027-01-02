import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  readCapabilityCatalog,
  readMatrix,
  validateMatrix,
} from "../tests/parity/lib/matrix.mjs";
import { finalizeCapabilityReport } from "../scripts/ios/finalize-capability-report.mjs";
import {
  IOS_CAPABILITY_BOUNDARY,
  IOS_CAPABILITY_CATALOG,
  IOS_CAPABILITY_EVIDENCE_IDS,
  IOS_CAPABILITY_IDS,
  runCli,
  skippedCapabilityReport,
  validateCapabilityMatrixConsistency,
  validateCapabilityReport,
} from "./validate-ios-capability-report.mjs";
import { writeSkippedCapabilityReport } from "../scripts/ios/write-skipped-capability-report.mjs";

const probesFor = {
  Rect: [
    [0, 0, [255, 255, 255, 255]],
    [20, 32, [26, 89, 242, 255]],
    [57, 24, [242, 38, 38, 255]],
  ],
  RoundedRect: [
    [0, 0, [255, 255, 255, 255]],
    [26, 30, [38, 191, 77, 255]],
    [70, 10, [230, 64, 38, 255]],
    [6, 8, [255, 255, 255, 255]],
  ],
  Gradient: [
    [10, 18, [237, 27, 38, 255]],
    [86, 18, [23, 38, 241, 255]],
    [48, 48, [233, 233, 233, 255]],
    [16, 44, [0, 0, 0, 255]],
  ],
  Shadow: [
    [4, 4, [255, 255, 255, 255]],
    [46, 26, [38, 115, 230, 255]],
    [46, 48, [175, 175, 175, 255]],
  ],
  Text: [
    [12, 24, [0, 0, 0, 255]],
    [30, 24, [0, 0, 0, 255]],
    [80, 10, [255, 255, 255, 255]],
  ],
  Image: [
    [4, 4, [255, 255, 255, 255]],
    [14, 14, [255, 0, 0, 255]],
    [20, 14, [102, 0, 153, 255]],
    [24, 14, [0, 0, 255, 255]],
  ],
  Clip: [
    [0, 0, [255, 255, 255, 255]],
    [18, 16, [26, 89, 242, 255]],
    [54, 18, [38, 191, 77, 255]],
    [80, 8, [26, 89, 242, 255]],
    [78, 30, [242, 51, 38, 255]],
    [80, 14, [26, 89, 242, 255]],
    [12, 12, [26, 89, 242, 255]],
    [20, 20, [242, 51, 38, 255]],
    [26, 26, [38, 191, 77, 255]],
    [90, 10, [255, 255, 255, 255]],
    [78, 10, [26, 89, 242, 255]],
    [86, 14, [242, 51, 38, 255]],
  ],
  Transform: [
    [2, 2, [255, 255, 255, 255]],
    [32, 16, [26, 115, 242, 255]],
    [52, 12, [26, 115, 242, 255]],
    [64, 24, [255, 255, 255, 255]],
  ],
  Opacity: [
    [2, 2, [255, 255, 255, 255]],
    [20, 28, [255, 127, 127, 255]],
    [72, 28, [127, 153, 255, 255]],
  ],
  LayerCompositing: [
    [14, 18, [100, 100, 100, 255]],
    [38, 18, [228, 228, 228, 255]],
    [62, 18, [38, 191, 89, 255]],
    [84, 18, [242, 51, 38, 255]],
    [76, 8, [200, 200, 200, 255]],
  ],
  BlendMode: [
    [14, 18, [100, 100, 100, 255]],
    [38, 18, [228, 228, 228, 255]],
    [62, 18, [188, 188, 188, 255]],
    [86, 18, [100, 100, 100, 255]],
  ],
  FilterEffect: [
    [24, 32, [255, 255, 255, 255]],
    [72, 32, [218, 0, 0, 255]],
    [64, 32, [36, 0, 0, 255]],
    [50, 32, [0, 0, 0, 255]],
  ],
  PathVector: [
    [4, 4, [255, 255, 255, 255]],
    [48, 32, [115, 31, 153, 255]],
    [48, 12, [242, 38, 38, 255]],
  ],
  ShaderEffect: [
    [12, 12, [242, 13, 13, 255]],
    [28, 12, [13, 26, 242, 255]],
    [68, 28, [13, 209, 49, 255]],
    [48, 8, [0, 0, 0, 255]],
  ],
  TextShaping: [
    [12, 24, [0, 0, 0, 255]],
    [36, 28, [0, 0, 0, 255]],
    [20, 8, [255, 255, 255, 255]],
    [80, 10, [255, 255, 255, 255]],
  ],
  EmojiText: [
    [4, 14, [255, 0, 0, 255]],
    [9, 14, [255, 0, 0, 255]],
    [10, 14, [127, 255, 127, 255]],
    [14, 14, [127, 255, 127, 255]],
    [24, 14, [255, 255, 255, 255]],
  ],
  AsyncImage: [
    [4, 4, [255, 255, 255, 255]],
    [14, 14, [255, 0, 0, 255]],
    [20, 14, [102, 0, 153, 255]],
    [24, 14, [0, 0, 255, 255]],
  ],
};

const checksumsFor = {
  Rect: "12154383016083819045",
  RoundedRect: "4628549493973496085",
  Gradient: "3558750396220216797",
  Shadow: "13004414851892271447",
  Text: "1774915586850465957",
  Image: "3638273489132959429",
  Clip: "6585553731432853789",
  Transform: "562367864633347541",
  Opacity: "2768446541682275237",
  LayerCompositing: "1797989322046442085",
  BlendMode: "3674668317476394533",
  FilterEffect: "12500109422595472269",
  PathVector: "18394003595939982318",
  ShaderEffect: "4293300398703374581",
  TextShaping: "1774915586850465957",
  EmojiText: "14854132450383783221",
  AsyncImage: "3638273489132959429",
};

const nonClearFor = {
  Rect: 2560,
  RoundedRect: 2280,
  Gradient: 3688,
  Shadow: 3770,
  Text: 800,
  Image: 400,
  Clip: 3124,
  Transform: 1123,
  Opacity: 2880,
  LayerCompositing: 6144,
  BlendMode: 6144,
  FilterEffect: 3292,
  PathVector: 3444,
  ShaderEffect: 2624,
  TextShaping: 800,
  EmojiText: 400,
  AsyncImage: 400,
};

function runtimeReport() {
  const report = skippedCapabilityReport();
  report.status = "partial";
  report.runtime = {
    platform: "ios-simulator-capability-run",
    presentationRoute: "IosHostSurface-CPU-CoreText",
    logicalWidth: 48,
    logicalHeight: 32,
    scale: 2,
    orientation: "top-down",
    xcode: "Xcode 26.6",
    sdk: "iphonesimulator 26.5",
    iosRuntime: "iOS 26.2",
    device: "iPhone 16e",
    deviceModel: "iPhone",
    simulatorUdid: "9BCEBB3C-0C28-41F3-AB47-A863C2F4A483",
    runtimeIdentifier: "com.apple.CoreSimulator.SimRuntime.iOS-26-2",
    coreTextStatus: 0,
  };
  report.repeat = {
    sceneChecksumsEqualAcrossFreshRenderers: true,
    runnerTwoLaunchReportsEqual: true,
  };
  report.summary = {
    total: 17,
    observed: 14,
    partial: 3,
    unsupported: 0,
    skipped: 0,
  };
  report.capabilities = IOS_CAPABILITY_CATALOG.map(spec => {
    const status = spec.expectedStatus;
    const probes = probesFor[spec.id].map(([x, y, rgba]) => ({
      x,
      y,
      rgba: [...rgba],
    }));
    return {
      id: spec.id,
      status,
      boundary: IOS_CAPABILITY_BOUNDARY,
      sceneChecksum: checksumsFor[spec.id],
      fnv1a64: checksumsFor[spec.id],
      nonClearPixels: nonClearFor[spec.id],
      probes,
      commands: [...spec.commands],
      features: [...spec.features],
      reason: status === "partial" ? spec.partialReason : "",
      repeatEqual: true,
    };
  });
  return report;
}

function rawRuntimeReport() {
  const report = runtimeReport();
  report.repeat.runnerTwoLaunchReportsEqual = false;
  for (const key of [
    "xcode",
    "sdk",
    "iosRuntime",
    "device",
    "deviceModel",
    "simulatorUdid",
    "runtimeIdentifier",
  ]) {
    report.runtime[key] = "";
  }
  return report;
}

function reportErrors(report, options) {
  return validateCapabilityReport(report, options).errors;
}

function capability(report, id) {
  return report.capabilities.find(entry => entry.id === id);
}

function matrixWithRuntimeEvidence(report) {
  const matrix = structuredClone(readMatrix());
  for (const entry of report.capabilities) {
    if (entry.status === "observed" || entry.status === "partial") {
      const row = matrix.capabilities.find(item => item.id === entry.id);
      row.cells.ios.status = entry.status === "observed" ? "supported" : "partial";
      row.cells.ios.evidence = [IOS_CAPABILITY_EVIDENCE_IDS[entry.id], "ci-ios"];
      matrix.evidenceCatalog[IOS_CAPABILITY_EVIDENCE_IDS[entry.id]] = {
        kind: "artifact",
        ref: "artifacts/ios/capabilities.json",
        name: `iOS simulator observed ${entry.id} capability scene`,
        capability: entry.id,
        checksum: entry.sceneChecksum,
        boundary: IOS_CAPABILITY_BOUNDARY,
        ciRun: "50600083489",
        ciJob: "156132794316",
        ciArtifact: "moui-sun-ios-proof",
        pullRequest: "https://github.com/moui-mbt/moui_sun/pull/34",
        headSha: "04670be17987e01455f2096e612402967f05bcf1",
      };
    }
  }
  return matrix;
}

test("valid skipped report declares all 17 capabilities with explicit SKIP and zero measurements", () => {
  const report = skippedCapabilityReport("native host lacks Xcode");
  assert.deepEqual(reportErrors(report), []);
  assert.equal(report.status, "skipped");
  assert.equal(report.evidenceBoundary, IOS_CAPABILITY_BOUNDARY);
  assert.deepEqual(
    report.capabilities.map(entry => entry.id),
    IOS_CAPABILITY_IDS,
  );
  assert.equal(report.capabilities.length, 17);
  for (const entry of report.capabilities) {
    assert.equal(entry.status, "skipped");
    assert.equal(entry.reason, "SKIP: native host lacks Xcode");
    assert.equal(entry.sceneChecksum, "0");
    assert.equal(entry.fnv1a64, "0");
    assert.equal(entry.nonClearPixels, 0);
    assert.equal(entry.probes.length, 0);
    assert.equal(entry.repeatEqual, false);
  }
});

test("valid runtime report records 14 observed and 3 bounded partial capabilities with metadata", () => {
  const report = runtimeReport();
  assert.deepEqual(reportErrors(report), []);
  assert.equal(report.summary.observed, 14);
  assert.equal(report.summary.partial, 3);
  assert.equal(report.repeat.runnerTwoLaunchReportsEqual, true);
  for (const id of ["Clip", "TextShaping", "EmojiText"]) {
    const entry = capability(report, id);
    assert.equal(entry.status, "partial");
    assert.equal(
      entry.reason,
      IOS_CAPABILITY_CATALOG.find(spec => spec.id === id).partialReason,
    );
  }
  const asyncImage = capability(report, "AsyncImage");
  assert.equal(asyncImage.status, "observed");
  assert.equal(asyncImage.reason, "");
});

test("raw runtime report is accepted only with the raw-runtime option", () => {
  const raw = rawRuntimeReport();
  assert.ok(reportErrors(raw).some(error => error.includes("runnerTwoLaunchReportsEqual")));
  assert.ok(reportErrors(raw).some(error => error.includes("runtime.xcode")));
  assert.deepEqual(reportErrors(raw, { allowRawRuntime: true }), []);
});

test("validator rejects malformed schema, boundary, summary, and capability order", () => {
  const report = runtimeReport();
  report.schemaVersion = 2;
  report.kind = "other";
  report.suite = "tests/other";
  report.evidenceBoundary = "physical-device-L3";
  report.checksumAlgorithm = "sha256";
  report.summary.total = 16;
  report.summary.skipped = 1;
  report.capabilities.reverse();
  report.capabilities[0].extra = true;
  const errors = reportErrors(report);
  for (const expected of [
    "schemaVersion must be 1",
    "kind must be moui-sun-ios-capability-report",
    "suite must be tests/ios_proof",
    "evidenceBoundary must be",
    "checksumAlgorithm must be fnv1a64",
    "summary.total must be 17",
    "summary.skipped is 1",
    "capability record 0 must be Rect",
    "has unexpected field extra",
  ]) {
    assert.ok(errors.some(error => error.includes(expected)), expected);
  }
});

test("validator rejects missing capabilities, duplicate ids, and catalog command or feature drift", () => {
  const missing = runtimeReport();
  missing.capabilities.pop();
  assert.ok(
    reportErrors(missing).some(error => error.includes("must declare 17 entries")),
  );
  const duplicate = runtimeReport();
  duplicate.capabilities[1] = structuredClone(duplicate.capabilities[0]);
  assert.ok(
    reportErrors(duplicate).some(error =>
      error.includes("capability record 1 must be RoundedRect"),
    ),
  );
  const drifted = runtimeReport();
  capability(drifted, "Rect").commands = ["Clear", "FillRect"];
  capability(drifted, "Text").features.push("fabricated-feature");
  const errors = reportErrors(drifted);
  assert.ok(errors.some(error => error.includes("Rect commands do not match")));
  assert.ok(errors.some(error => error.includes("Text features do not match")));
});

test("validator rejects over-promotion of partial capabilities and partial claims for observed ones", () => {
  const promoted = runtimeReport();
  capability(promoted, "TextShaping").status = "observed";
  capability(promoted, "TextShaping").reason = "";
  capability(promoted, "EmojiText").status = "observed";
  capability(promoted, "EmojiText").reason = "";
  const promotedErrors = reportErrors(promoted);
  for (const id of ["TextShaping", "EmojiText"]) {
    assert.ok(
      promotedErrors.some(error =>
        error.includes(`${id} cannot be promoted to observed`),
      ),
    );
  }
  const demoted = runtimeReport();
  demoted.summary.observed = 13;
  demoted.summary.partial = 4;
  capability(demoted, "Rect").status = "partial";
  capability(demoted, "Rect").reason = "PARTIAL: made up";
  capability(demoted, "Clip").reason = "PARTIAL: made up";
  assert.ok(
    reportErrors(demoted).some(error =>
      error.includes("Rect partial status does not match"),
    ),
  );
  assert.ok(
    reportErrors(demoted).some(error =>
      error.includes("Clip partial entry must use the exact checked-in PARTIAL reason"),
    ),
  );
});

test("validator rejects fabricated measurements, probes, repeat flags, and unsafe reasons", () => {
  const report = runtimeReport();
  const rect = capability(report, "Rect");
  rect.sceneChecksum = "0";
  rect.fnv1a64 = "1";
  rect.nonClearPixels = 0;
  rect.probes = [
    { x: 96, y: 64, rgba: [256, 0, 0] },
  ];
  rect.repeatEqual = false;
  const failures = reportErrors(report);
  for (const expected of [
    "Rect fnv1a64 must equal sceneChecksum",
    "Rect observed entry is missing checksum",
    "probe 0 x must be an integer in [0, 96)",
    "probe 0 y must be an integer in [0, 64)",
    "probe 0 rgba must have four integer channels",
    "sceneChecksumsEqualAcrossFreshRenderers does not match",
  ]) {
    assert.ok(failures.some(error => error.includes(expected)), expected);
  }
  const badUnsupported = runtimeReport();
  capability(badUnsupported, "Rect").status = "unsupported";
  capability(badUnsupported, "Rect").reason = "failed";
  const unsupportedErrors = reportErrors(badUnsupported);
  assert.ok(
    unsupportedErrors.some(error =>
      error.includes("Rect unsupported entry must state an explicit UNSUPPORTED: reason"),
    ),
  );
  assert.ok(
    unsupportedErrors.some(error =>
      error.includes("Rect unsupported entry must not carry observed render measurements"),
    ),
  );
  const skipped = skippedCapabilityReport();
  skipped.capabilities[0].sceneChecksum = "1";
  skipped.capabilities[0].fnv1a64 = "1";
  skipped.capabilities[0].nonClearPixels = 1;
  skipped.capabilities[0].probes = [{ x: 1, y: 1, rgba: [1, 1, 1, 1] }];
  skipped.capabilities[0].repeatEqual = true;
  const skippedErrors = reportErrors(skipped);
  assert.ok(
    skippedErrors.some(error =>
      error.includes("Rect skipped entry must not carry observed render measurements"),
    ),
  );
});

test("validator rejects unfinalized metadata, missing runtime evidence, and nonzero CoreText promotion", () => {
  const missingMetadata = runtimeReport();
  missingMetadata.runtime.runtimeIdentifier = "";
  missingMetadata.repeat.runnerTwoLaunchReportsEqual = false;
  missingMetadata.repeat.sceneChecksumsEqualAcrossFreshRenderers = false;
  const metadataErrors = reportErrors(missingMetadata);
  assert.ok(
    metadataErrors.some(error =>
      error.includes("runtime.runtimeIdentifier must record the observed simulator device"),
    ),
  );
  assert.ok(
    metadataErrors.some(error =>
      error.includes("final runtime runnerTwoLaunchReportsEqual must be true"),
    ),
  );
  assert.ok(
    metadataErrors.some(error =>
      error.includes("sceneChecksumsEqualAcrossFreshRenderers does not match"),
    ),
  );

  const coretext = runtimeReport();
  coretext.runtime.coreTextStatus = 2;
  const coretextErrors = reportErrors(coretext);
  assert.ok(
    coretextErrors.some(error =>
      error.includes("Text cannot be observed when runtime.coreTextStatus is nonzero"),
    ),
  );
  assert.ok(
    coretextErrors.some(error =>
      error.includes("TextShaping cannot be partial when runtime.coreTextStatus is nonzero"),
    ),
  );
  assert.ok(
    coretextErrors.some(error =>
      error.includes("Text must be explicitly unsupported when runtime.coreTextStatus is nonzero"),
    ),
  );

  const explicitUnsupported = runtimeReport();
  explicitUnsupported.runtime.coreTextStatus = 2;
  explicitUnsupported.repeat.sceneChecksumsEqualAcrossFreshRenderers = false;
  for (const id of ["Text", "TextShaping"]) {
    const entry = capability(explicitUnsupported, id);
    entry.status = "unsupported";
    entry.reason = `UNSUPPORTED: ${id} CoreText bridge verification failed`;
    entry.sceneChecksum = "0";
    entry.fnv1a64 = "0";
    entry.nonClearPixels = 0;
    entry.probes = [];
    entry.repeatEqual = false;
  }
  explicitUnsupported.summary = {
    total: 17,
    observed: 13,
    partial: 2,
    unsupported: 2,
    skipped: 0,
  };
  assert.deepEqual(reportErrors(explicitUnsupported), []);
});

test("Skipped report validation rejects multiple reasons and unexecuted metadata claims", () => {
  const report = skippedCapabilityReport();
  report.capabilities[1].reason = "SKIP: another reason";
  report.runtime.xcode = "Xcode 26.6";
  report.repeat.sceneChecksumsEqualAcrossFreshRenderers = true;
  const errors = reportErrors(report);
  assert.ok(
    errors.some(error => error.includes("must use one uniform SKIP reason")),
  );
  assert.ok(errors.some(error => error.includes("unexecuted runtime xcode must be empty")));
  assert.ok(
    errors.some(error =>
      error.includes("sceneChecksumsEqualAcrossFreshRenderers does not match"),
    ),
  );
});

test("parity consistency accepts skipped cells unknown and runtime evidence matching the matrix", () => {
  const matrix = readMatrix();
  const catalog = readCapabilityCatalog();
  const skipped = skippedCapabilityReport();
  assert.deepEqual(validateMatrix(matrix, catalog).errors, []);
  const unknownMatrix = structuredClone(matrix);
  for (const row of unknownMatrix.capabilities) {
    row.cells.ios = { status: "unknown", evidence: ["gap-ios"] };
  }
  assert.deepEqual(
    validateCapabilityMatrixConsistency(skipped, unknownMatrix).errors,
    [],
  );

  const report = runtimeReport();
  const runtimeMatrix = matrixWithRuntimeEvidence(report);
  assert.deepEqual(validateMatrix(runtimeMatrix, catalog).errors, []);
  assert.deepEqual(
    validateCapabilityMatrixConsistency(report, runtimeMatrix).errors,
    [],
  );
});

test("parity consistency rejects missing capability evidence, checksum drift, unsupported promotion, and mobile promotion", () => {
  const report = runtimeReport();
  const matrix = matrixWithRuntimeEvidence(report);

  const missingEvidence = structuredClone(matrix);
  missingEvidence.capabilities.find(row => row.id === "Rect").cells.ios = {
    status: "supported",
    evidence: ["ci-ios"],
  };
  assert.ok(
    validateCapabilityMatrixConsistency(report, missingEvidence).errors.some(error =>
      error.includes("Rect/ios must cite ios-rect-proof"),
    ),
  );

  const checksumDrift = structuredClone(matrix);
  checksumDrift.evidenceCatalog[IOS_CAPABILITY_EVIDENCE_IDS.Rect].checksum = "123";
  assert.ok(
    validateCapabilityMatrixConsistency(report, checksumDrift).errors.some(error =>
      error.includes("ios-rect-proof checksum must match"),
    ),
  );

  const missingReferences = structuredClone(matrix);
  delete missingReferences.evidenceCatalog[IOS_CAPABILITY_EVIDENCE_IDS.Gradient].pullRequest;
  delete missingReferences.evidenceCatalog[IOS_CAPABILITY_EVIDENCE_IDS.Gradient].ciRun;
  delete missingReferences.evidenceCatalog[IOS_CAPABILITY_EVIDENCE_IDS.Gradient].headSha;
  const referenceErrors =
    validateCapabilityMatrixConsistency(report, missingReferences).errors;
  assert.ok(
    referenceErrors.some(error => error.includes("must record the pull request reference")),
  );
  assert.ok(referenceErrors.some(error => error.includes("must record the observed CI run")));
  assert.ok(referenceErrors.some(error => error.includes("must record the observed head commit")));

  const asyncSupported = structuredClone(matrix);
  asyncSupported.capabilities.find(row => row.id === "AsyncImage").cells.ios.status =
    "supported";
  assert.deepEqual(
    validateCapabilityMatrixConsistency(report, asyncSupported).errors,
    [],
  );
  const shapingPromoted = structuredClone(matrix);
  shapingPromoted.capabilities.find(row => row.id === "TextShaping").cells.ios.status =
    "supported";
  assert.ok(
    validateCapabilityMatrixConsistency(report, shapingPromoted).errors.some(error =>
      error.includes("TextShaping/ios cannot be supported"),
    ),
  );

  const mobilePromoted = structuredClone(matrix);
  mobilePromoted.capabilities.find(row => row.id === "Rect").cells.android.status =
    "supported";
  mobilePromoted.capabilities.find(row => row.id === "Rect").cells.android.evidence = [
    "rect-pixels",
  ];
  assert.ok(
    validateCapabilityMatrixConsistency(report, mobilePromoted).errors.some(error =>
      error.includes("Rect/android must remain unknown"),
    ),
  );

  const unknownObserved = structuredClone(matrix);
  const rounded = unknownObserved.capabilities.find(row => row.id === "RoundedRect");
  rounded.cells.ios = { status: "unknown", evidence: ["gap-ios"] };
  assert.ok(
    validateCapabilityMatrixConsistency(report, unknownObserved).errors.some(error =>
      error.includes("RoundedRect/ios cell status is unknown, expected supported"),
    ),
  );

  const skippedPromoted = structuredClone(matrix);
  assert.ok(
    validateCapabilityMatrixConsistency(skippedCapabilityReport(), skippedPromoted).errors.some(
      error => error.includes("Rect/ios must remain unknown without observed simulator evidence"),
    ),
  );
});

test("CLI and skipped-report writer validate JSON files on disk", () => {
  const directory = mkdtempSync(join(tmpdir(), "moui-ios-capability-"));
  try {
    const skippedPath = join(directory, "capabilities.json");
    const written = writeSkippedCapabilityReport(
      skippedPath,
      "iOS simulator proof requires macOS with Xcode and CoreSimulator",
    );
    assert.equal(written.capabilities.length, 17);
    assert.equal(
      JSON.parse(readFileSync(skippedPath, "utf8")).capabilities[0].reason,
      "SKIP: iOS simulator proof requires macOS with Xcode and CoreSimulator",
    );
    assert.equal(runCli([skippedPath]), 0);

    const runtimePath = join(directory, "runtime.json");
    writeFileSync(runtimePath, `${JSON.stringify(runtimeReport(), null, 2)}\n`);
    assert.equal(
      runCli([
        runtimePath,
        "--matrix",
        "tests/parity/matrix.json",
      ]),
      0,
      "the checked-in matrix must match the observed runtime capability fixture",
    );

    const malformedPath = join(directory, "malformed.json");
    writeFileSync(
      malformedPath,
      `${JSON.stringify({ status: "observed", capabilities: [] }, null, 2)}\n`,
    );
    assert.equal(runCli([malformedPath]), 1);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("finalizer fills observed metadata and rejects launch drift or failed prerequisites", () => {
  const directory = mkdtempSync(join(tmpdir(), "moui-ios-finalize-"));
  try {
    const paths = {
      capabilitiesRun1Path: join(directory, "capabilities-run1.json"),
      capabilitiesRun2Path: join(directory, "capabilities-run2.json"),
      proofPath: join(directory, "proof.json"),
      buildPath: join(directory, "build.json"),
      devicePath: join(directory, "simulator-device.json"),
      outputPath: join(directory, "capabilities.json"),
    };
    const raw = rawRuntimeReport();
    const rawText = JSON.stringify(raw);
    writeFileSync(paths.capabilitiesRun1Path, rawText);
    writeFileSync(paths.capabilitiesRun2Path, rawText);
    writeFileSync(paths.proofPath, JSON.stringify({
      schemaVersion: 1,
      kind: "moui-sun-ios-simulator-proof",
      status: "passed",
      runtime: "iOS 26.4.1 (iPhone)",
      logicalWidth: 48,
      logicalHeight: 32,
      scale: 2,
      presentStatus: 0,
      coreTextStatus: 0,
      expectedChecksum: "2412021406753178770",
      presentedChecksum: "2412021406753178770",
      readbackChecksum: "2412021406753178770",
      readbackWidth: 96,
      readbackHeight: 64,
      readbackOrientation: "top-down",
    }));
    writeFileSync(paths.buildPath, JSON.stringify({
      schemaVersion: 1,
      kind: "moui-sun-ios-build",
      status: "passed",
      xcode: "Xcode 26.6",
      sdk: "iphonesimulator 26.5",
    }));
    writeFileSync(paths.devicePath, JSON.stringify({
      schemaVersion: 1,
      kind: "moui-sun-ios-simulator-device",
      simulatorUdid: "11111111-2222-3333-4444-555555555555",
      runtimeIdentifier: "com.apple.CoreSimulator.SimRuntime.iOS-26-4",
      deviceName: "iPhone 16 Pro",
    }));

    const finalized = finalizeCapabilityReport(paths);
    assert.equal(finalized.runtime.xcode, "Xcode 26.6");
    assert.equal(finalized.runtime.sdk, "iphonesimulator 26.5");
    assert.equal(finalized.runtime.iosRuntime, "iOS 26.4.1");
    assert.equal(finalized.runtime.device, "iPhone 16 Pro");
    assert.equal(finalized.runtime.deviceModel, "iPhone");
    assert.equal(finalized.runtime.simulatorUdid, "11111111-2222-3333-4444-555555555555");
    assert.equal(finalized.runtime.runtimeIdentifier, "com.apple.CoreSimulator.SimRuntime.iOS-26-4");
    assert.equal(finalized.repeat.runnerTwoLaunchReportsEqual, true);
    assert.deepEqual(reportErrors(finalized), []);
    assert.deepEqual(reportErrors(JSON.parse(readFileSync(paths.outputPath, "utf8"))), []);

    writeFileSync(paths.capabilitiesRun2Path, `${rawText}\n`);
    assert.throws(
      () => finalizeCapabilityReport(paths),
      /bytes differ between the two simulator launch runs/,
    );
    writeFileSync(paths.capabilitiesRun2Path, rawText);

    const failedProofPath = join(directory, "failed-proof.json");
    const proof = JSON.parse(readFileSync(paths.proofPath, "utf8"));
    proof.status = "failed";
    proof.failure = "readback mismatch";
    writeFileSync(failedProofPath, JSON.stringify(proof));
    assert.throws(
      () => finalizeCapabilityReport({ ...paths, proofPath: failedProofPath }),
      /proof status must be passed/,
    );

    const skippedBuildPath = join(directory, "skipped-build.json");
    writeFileSync(skippedBuildPath, JSON.stringify({
      schemaVersion: 1,
      kind: "moui-sun-ios-build",
      status: "skipped",
      xcode: "",
      sdk: "",
    }));
    assert.throws(
      () => finalizeCapabilityReport({ ...paths, buildPath: skippedBuildPath }),
      /build status must be passed/,
    );

    const populatedRaw = runtimeReport();
    populatedRaw.repeat.runnerTwoLaunchReportsEqual = false;
    writeFileSync(paths.capabilitiesRun1Path, JSON.stringify(populatedRaw));
    writeFileSync(paths.capabilitiesRun2Path, JSON.stringify(populatedRaw));
    assert.throws(
      () => finalizeCapabilityReport(paths),
      /must be filled by the runner/,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
