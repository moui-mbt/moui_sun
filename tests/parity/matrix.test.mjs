import assert from "node:assert/strict";
import test from "node:test";
import {
  PLATFORM_IDS,
  matrixMarkdown,
  readCapabilityCatalog,
  readMatrix,
  summarizeMatrix,
  validateMatrix,
} from "./lib/matrix.mjs";

const matrix = readMatrix();
const catalog = readCapabilityCatalog();

const clone = () => structuredClone(matrix);
const errorsFor = candidate => validateMatrix(candidate, catalog).errors;

const IOS_EXPECTED_STATUSES = {
  Rect: "supported",
  RoundedRect: "supported",
  Gradient: "supported",
  Shadow: "supported",
  Text: "supported",
  Image: "supported",
  Clip: "partial",
  Transform: "supported",
  Opacity: "supported",
  LayerCompositing: "supported",
  BlendMode: "supported",
  FilterEffect: "supported",
  PathVector: "supported",
  ShaderEffect: "supported",
  TextShaping: "partial",
  EmojiText: "partial",
  AsyncImage: "supported",
};

const IOS_EXPECTED_EVIDENCE_IDS = {
  Rect: "ios-rect-proof",
  RoundedRect: "ios-rounded-rect-proof",
  Gradient: "ios-gradient-proof",
  Shadow: "ios-shadow-proof",
  Text: "ios-text-proof",
  Image: "ios-image-proof",
  Clip: "ios-clip-proof",
  Transform: "ios-transform-proof",
  Opacity: "ios-opacity-proof",
  LayerCompositing: "ios-layer-compositing-proof",
  BlendMode: "ios-blend-mode-proof",
  FilterEffect: "ios-filter-effect-proof",
  PathVector: "ios-path-vector-proof",
  ShaderEffect: "ios-shader-effect-proof",
  TextShaping: "ios-text-shaping-proof",
  EmojiText: "ios-emoji-text-proof",
  AsyncImage: "ios-async-image-proof",
};

test("the checked-in matrix is valid and covers the catalog exactly", () => {
  const result = validateMatrix(matrix, catalog);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(matrix.targets, { maxAvgPct: 3, maxWorstPct: 10 });
  assert.equal(matrix.baseline.measuredAt, "2026-12-27");
  assert.equal(matrix.baseline.platform, "linux");
  assert.equal(matrix.baseline.cells, 60);
  assert.equal(matrix.baseline.avgPct, 1.178);
  assert.equal(matrix.baseline.worstPct, 2.6669);
  assert.equal(matrix.baseline.worstCell, "text_field/light/pressed");
  assert.equal(matrix.capabilities.length, catalog.features.length);
  assert.deepEqual(
    matrix.capabilities.map(capability => capability.id),
    catalog.features.map(feature => feature.feature),
  );
});

test("the matrix is 17 capabilities across the six target platforms", () => {
  assert.equal(matrix.capabilities.length, 17);
  assert.deepEqual(matrix.platforms.map(platform => platform.id), PLATFORM_IDS);
  const summary = summarizeMatrix(matrix);
  assert.equal(summary.capabilities, 17);
  assert.equal(summary.platforms, 6);
  assert.equal(summary.cells, 102);
  assert.equal(
    PLATFORM_IDS.reduce(
      (total, id) => total + Object.values(summary.byPlatform[id]).reduce((a, b) => a + b, 0),
      0,
    ),
    102,
  );
});

test("the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown", () => {
  assert.deepEqual(PLATFORM_IDS, ["macos", "ios", "windows", "android", "harmonyos", "linux"]);
  const ios = matrix.platforms.find(entry => entry.id === "ios");
  assert.equal(ios.routeStatus, "supported");
  for (const capability of matrix.capabilities) {
    assert.equal(capability.cells.ios.status, IOS_EXPECTED_STATUSES[capability.id]);
    const iosEvidence = capability.cells.ios.evidence;
    assert.ok(iosEvidence.includes(IOS_EXPECTED_EVIDENCE_IDS[capability.id]));
    assert.ok(
      iosEvidence.some(id => matrix.evidenceCatalog[id]?.kind !== "gap-audit"),
      `${capability.id}/ios must cite observed proof evidence`,
    );
    if (IOS_EXPECTED_STATUSES[capability.id] === "partial") {
      assert.ok(iosEvidence.includes("gap-ios"));
    }
  }
  const android = matrix.platforms.find(entry => entry.id === "android");
  assert.equal(android.routeStatus, "partial");
  const harmonyos = matrix.platforms.find(entry => entry.id === "harmonyos");
  assert.equal(harmonyos.routeStatus, "partial");
  for (const id of ["android", "harmonyos"]) {
    for (const capability of matrix.capabilities) {
      assert.equal(capability.cells[id].status, "unknown");
    }
  }
});

test("supported cells cite executable evidence and unknown cells cite a gap audit", () => {
  for (const capability of matrix.capabilities) {
    for (const platform of matrix.platforms) {
      const cell = capability.cells[platform.id];
      assert.ok(cell.evidence.length > 0);
      const evidence = cell.evidence.map(id => matrix.evidenceCatalog[id]);
      assert.ok(evidence.every(Boolean));
      if (cell.status === "supported" || cell.status === "partial") {
        assert.ok(
          evidence.some(entry => entry.kind !== "gap-audit"),
          `${capability.id}/${platform.id} must not claim ${cell.status} from a gap audit`,
        );
      }
      if (cell.status === "unknown") {
        assert.ok(
          evidence.some(entry => entry.kind === "gap-audit"),
          `${capability.id}/${platform.id} must identify the evidence gap`,
        );
      }
    }
  }
});

test("a supported or partial claim cannot exceed the provider catalog", () => {
  const candidate = clone();
  const shaping = candidate.capabilities.find(capability => capability.id === "TextShaping");
  shaping.cells.macos.status = "supported";
  assert.ok(
    errorsFor(candidate).some(error =>
      error.includes("TextShaping/macos cannot be supported while the catalog is partial"),
    ),
  );
});

test("an unknown cell cannot cite passing evidence without a gap audit", () => {
  const candidate = clone();
  const rect = candidate.capabilities.find(capability => capability.id === "Rect");
  rect.cells.android.evidence = ["rect-pixels"];
  assert.ok(
    errorsFor(candidate).some(error => error.includes("Rect/android is unknown without a gap-audit")),
  );
});

test("a supported cell cannot cite only a gap audit", () => {
  const candidate = clone();
  const rect = candidate.capabilities.find(capability => capability.id === "Rect");
  rect.cells.macos.evidence = ["gap-ios"];
  assert.ok(
    errorsFor(candidate).some(error =>
      error.includes("Rect/macos is supported but cites only a gap audit"),
    ),
  );
});

test("the validator rejects an invalid status", () => {
  const candidate = clone();
  const rect = candidate.capabilities.find(capability => capability.id === "Rect");
  rect.cells.linux.status = "optimistic";
  assert.ok(errorsFor(candidate).some(error => error.includes("has invalid status optimistic")));
});

test("the validator rejects a missing platform cell", () => {
  const candidate = clone();
  const rect = candidate.capabilities.find(capability => capability.id === "Rect");
  delete rect.cells.windows;
  assert.ok(errorsFor(candidate).some(error => error.includes("Rect is missing platform cell windows")));
});

test("the validator rejects duplicate capability rows and unknown evidence refs", () => {
  const duplicate = clone();
  duplicate.capabilities.push(structuredClone(duplicate.capabilities[0]));
  assert.ok(errorsFor(duplicate).some(error => error.includes("duplicate ids")));

  const badEvidence = clone();
  badEvidence.capabilities[0].cells.linux.evidence = ["does-not-exist"];
  assert.ok(errorsFor(badEvidence).some(error => error.includes("cites unknown evidence does-not-exist")));
});

test("the generated markdown table has one row per capability and one column per platform", () => {
  const markdown = matrixMarkdown(matrix);
  const rows = markdown.split("\n");
  assert.equal(rows.length, matrix.capabilities.length + 2);
  for (const platform of matrix.platforms) {
    assert.ok(rows[0].includes(platform.label));
  }
});
