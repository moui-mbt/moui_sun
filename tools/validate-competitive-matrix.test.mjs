import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  STATUSES,
  validateCompetitiveMatrix,
  validateMatrixFile,
} from "./validate-competitive-matrix.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const matrix = JSON.parse(
  readFileSync(join(repoRoot, "docs/competitive-matrix.json"), "utf8"),
);
const clone = () => structuredClone(matrix);
const errorsFor = candidate =>
  validateCompetitiveMatrix(candidate, { root: repoRoot }).errors;
const frameworkById = (candidate, id) =>
  candidate.frameworks.find(framework => framework.id === id);

test("the checked-in matrix validates and reports the expected shape", () => {
  const result = validateCompetitiveMatrix(matrix, { root: repoRoot });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  const expectedStatuses = Object.fromEntries(
    STATUSES.map(status => [status, 0]),
  );
  for (const framework of matrix.frameworks) {
    for (const cell of Object.values(framework.cells)) {
      expectedStatuses[cell.status] += 1;
    }
  }
  assert.equal(result.summary.frameworks, matrix.frameworks.length);
  assert.equal(result.summary.capabilities, matrix.capabilities.length);
  assert.equal(
    result.summary.cells,
    matrix.frameworks.length * matrix.capabilities.length,
  );
  assert.ok(result.summary.evidence > 0);
  assert.equal(result.summary.evidence, Object.keys(matrix.evidence).length);
  assert.deepEqual(result.summary.statuses, expectedStatuses);
  assert.ok(
    matrix.frameworks.some(framework => framework.name === "Rune"),
    "checked-in matrix must include Rune",
  );
});

test("the validator rejects duplicate framework and capability ids", () => {
  const duplicateFramework = clone();
  duplicateFramework.frameworks.push(structuredClone(duplicateFramework.frameworks[0]));
  assert.ok(
    errorsFor(duplicateFramework).some(error =>
      error.includes("duplicate framework id mygo"),
    ),
  );

  const duplicateCapability = clone();
  duplicateCapability.capabilities.push(
    structuredClone(duplicateCapability.capabilities[0]),
  );
  assert.ok(
    errorsFor(duplicateCapability).some(error =>
      error.includes("duplicate capability id desktopTargets"),
    ),
  );
});

test("the validator rejects malformed framework rows without throwing", () => {
  const candidate = clone();
  candidate.frameworks[0] = null;
  const errors = errorsFor(candidate);
  assert.ok(
    errors.some(error => error.includes("each framework row must be an object")),
  );

  const missingRune = clone();
  missingRune.frameworks = missingRune.frameworks.filter(
    framework => framework.name !== "Rune",
  );
  assert.ok(
    errorsFor(missingRune).some(error =>
      error.includes("missing required framework Rune"),
    ),
  );
});

test("the validator rejects missing observation dates", () => {
  const missingMatrixDate = clone();
  delete missingMatrixDate.observedAt;
  assert.ok(
    errorsFor(missingMatrixDate).some(error =>
      error.includes("observedAt: missing or invalid"),
    ),
  );

  const missingIdentityDate = clone();
  delete missingIdentityDate.frameworks[0].identity.observedAt;
  assert.ok(
    errorsFor(missingIdentityDate).some(error =>
      error.includes("identity: missing or invalid observedAt"),
    ),
  );

  const missingCellDate = clone();
  delete missingCellDate.frameworks[0].cells.desktopTargets.observedAt;
  assert.ok(
    errorsFor(missingCellDate).some(error =>
      error.includes("desktopTargets: missing or invalid observedAt"),
    ),
  );
});

test("the validator rejects non-unknown claims without evidence", () => {
  const candidate = clone();
  candidate.frameworks[0].cells.desktopTargets.status = "verified";
  candidate.frameworks[0].cells.desktopTargets.evidence = [];
  assert.ok(
    errorsFor(candidate).some(error =>
      error.includes("verified claim has no evidence"),
    ),
  );
});

test("an unknown cell may record no evidence", () => {
  const candidate = clone();
  const sun = frameworkById(candidate, "moui-sun");
  sun.cells.accessibility.status = "unknown";
  assert.equal(sun.cells.accessibility.status, "unknown");
  sun.cells.accessibility.evidence = [];
  assert.deepEqual(errorsFor(candidate), []);
  assert.equal(
    frameworkById(matrix, "moui-sun").cells.accessibility.status,
    "partial",
  );
});

test("the validator rejects missing cited evidence and invalid source kinds", () => {
  const missingEvidence = clone();
  missingEvidence.frameworks[0].cells.desktopTargets.evidence = ["missing-id"];
  assert.ok(
    errorsFor(missingEvidence).some(error =>
      error.includes("cites missing evidence missing-id"),
    ),
  );

  const invalidKind = clone();
  invalidKind.evidence["mygo-desktop"].sourceKind = "blog-post";
  assert.ok(
    errorsFor(invalidKind).some(error =>
      error.includes("invalid sourceKind blog-post"),
    ),
  );
});

test("local and path-based evidence require a path, command, and test", () => {
  const missingCommand = clone();
  delete missingCommand.evidence["sun-backend"].command;
  assert.ok(
    errorsFor(missingCommand).some(error =>
      error.includes("local evidence must include a command"),
    ),
  );

  const missingTest = clone();
  delete missingTest.evidence["sun-backend"].test;
  assert.ok(
    errorsFor(missingTest).some(error =>
      error.includes("local evidence must include a test or case name"),
    ),
  );

  const pathWithoutCommand = clone();
  pathWithoutCommand.evidence["sun-backend"] = {
    sourceKind: "repository",
    path: "docs/parity.md",
    observedAt: "2026-12-19",
    supports: "Path-only evidence must still name a command and test.",
  };
  const errors = errorsFor(pathWithoutCommand);
  assert.ok(errors.some(error => error.includes("must include a command")));
  assert.ok(errors.some(error => error.includes("must include a test or case name")));
});

test("unknown claims may cite a gap audit, but not-applicable claims need evidence", () => {
  const candidate = clone();
  candidate.frameworks[0].cells.desktopTargets.status = "not-applicable";
  candidate.frameworks[0].cells.desktopTargets.evidence = [];
  assert.ok(
    errorsFor(candidate).some(error =>
      error.includes("not-applicable claim has no evidence"),
    ),
  );
});

test("numeric performance claims need local evidence or an https source URL", () => {
  const candidate = clone();
  candidate.evidence["path-only-source"] = {
    sourceKind: "repository",
    path: "docs/parity.md",
    command: "node --test tests/parity/matrix.test.mjs",
    test: "the checked-in matrix is valid and covers the catalog exactly",
    observedAt: "2026-12-19",
    supports: "Synthetic test source without a URL.",
  };
  const cell = frameworkById(candidate, "cpui").cells.textShaping;
  cell.note = "Shapes text at 12 ms per frame.";
  cell.evidence = ["path-only-source"];
  assert.ok(
    errorsFor(candidate).some(error =>
      error.includes("numeric performance claim needs local evidence"),
    ),
  );

  const localEvidence = clone();
  const localCell = frameworkById(localEvidence, "cpui").cells.textShaping;
  localCell.note = "Shapes text at 12 ms per frame.";
  localCell.evidence = ["sun-golden"];
  assert.deepEqual(errorsFor(localEvidence), []);

  const urlEvidence = clone();
  const urlCell = frameworkById(urlEvidence, "cpui").cells.textShaping;
  urlCell.note = "Shapes text at 12 ms per frame.";
  urlCell.evidence = ["cpui-text"];
  assert.deepEqual(errorsFor(urlEvidence), []);
});

test("the validator rejects invalid statuses, schema versions, and missing cells", () => {
  const invalidStatus = clone();
  invalidStatus.frameworks[0].cells.desktopTargets.status = "optimistic";
  assert.ok(
    errorsFor(invalidStatus).some(error =>
      error.includes("invalid status optimistic"),
    ),
  );

  const invalidSchema = clone();
  invalidSchema.schemaVersion = 2;
  assert.ok(
    errorsFor(invalidSchema).some(error => error.includes("schemaVersion: must be 1")),
  );

  const missingCell = clone();
  delete missingCell.frameworks[0].cells.webWasm;
  assert.ok(
    errorsFor(missingCell).some(error =>
      error.includes("missing capability cell webWasm"),
    ),
  );
});

test("the validator rejects unreadable matrix files", () => {
  const root = mkdtempSync(join(tmpdir(), "moui-sun-matrix-"));
  try {
    const path = join(root, "matrix.json");
    writeFileSync(path, "{");
    const result = validateMatrixFile(path, { root });
    assert.equal(result.summary, null);
    assert.match(result.errors[0], /cannot read or parse/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the Markdown documentation names every framework and cited cell source", () => {
  const markdown = readFileSync(join(repoRoot, "docs/competitive-matrix.md"), "utf8");
  for (const framework of matrix.frameworks) {
    assert.ok(markdown.includes(framework.name));
    for (const cell of Object.values(framework.cells)) {
      for (const evidenceId of cell.evidence) {
        assert.ok(
          markdown.includes(`[${evidenceId}]`) || markdown.includes(`\`${evidenceId}\``),
          `Markdown is missing cited evidence ${evidenceId}`,
        );
      }
    }
  }
  assert.ok(STATUSES.every(status => markdown.includes(`\`${status}\``)));
});

test("the Markdown capability table matches the JSON statuses", () => {
  const markdown = readFileSync(join(repoRoot, "docs/competitive-matrix.md"), "utf8");
  const lines = markdown.split("\n");
  for (const capability of matrix.capabilities) {
    const row = lines.find(line => line.startsWith(`| ${capability.label} |`));
    assert.ok(row, `Markdown is missing capability row ${capability.label}`);
    const cells = row.split("|").slice(2, 2 + matrix.frameworks.length);
    assert.equal(cells.length, matrix.frameworks.length);
    for (const [index, framework] of matrix.frameworks.entries()) {
      const status = cells[index]?.match(
        /\*\*(verified|partial|unknown|not-applicable)\*\*/,
      )?.[1];
      assert.equal(
        status,
        framework.cells[capability.id].status,
        `${capability.label}/${framework.name} status differs between Markdown and JSON`,
      );
    }
  }
});

test("Sun cells require evidenceCheckedAt and structured metadata is validated", () => {
  const missingCheckedDate = clone();
  delete frameworkById(missingCheckedDate, "moui-sun").cells.desktopTargets.evidenceCheckedAt;
  assert.ok(
    errorsFor(missingCheckedDate).some(error =>
      error.includes("missing or invalid evidenceCheckedAt"),
    ),
  );

  const malformedMetadata = clone();
  malformedMetadata.evidence["sun-repo"].commit = "not-a-sha";
  malformedMetadata.evidence["sun-repo"].ciRun = "run-id";
  malformedMetadata.evidence["sun-repo"].checksum = "not-decimal";
  const metadataErrors = errorsFor(malformedMetadata);
  assert.ok(metadataErrors.some(error => error.includes("full 40-character")));
  assert.ok(metadataErrors.some(error => error.includes("positive integer run id")));
  assert.ok(metadataErrors.some(error => error.includes("decimal checksum string")));

  const malformedRune = clone();
  const runeIdentity = frameworkById(malformedRune, "rune").identity;
  runeIdentity.observedHead = "not-a-commit-sha";
  runeIdentity.observedHeadUrl = "https://github.com/anomalyco/rune/commit/other";
  runeIdentity.releaseStatus = "";
  runeIdentity.releaseUrl = "http://github.com/anomalyco/rune/releases";
  const runeErrors = errorsFor(malformedRune);
  assert.ok(
    runeErrors.some(error =>
      error.includes("observedHead must be a full 40-character"),
    ),
  );
  assert.ok(
    runeErrors.some(error => error.includes("observedHeadUrl must identify observedHead")),
  );
  assert.ok(
    runeErrors.some(error => error.includes("releaseStatus must be a non-empty string")),
  );
  assert.ok(
    runeErrors.some(error => error.includes("releaseUrl must be an https URL")),
  );
});

test("the validator rejects superiority and paired-performance language", () => {
  const candidate = clone();
  frameworkById(candidate, "mygo").cells.desktopTargets.note =
    "MyGo beats Sun on desktop startup.";
  assert.ok(
    errorsFor(candidate).some(error =>
      error.includes("superiority or paired-performance language is invalid"),
    ),
  );
});

test("the Markdown uses fact, unknown, and paired-comparison wording", () => {
  const markdown = readFileSync(join(repoRoot, "docs/competitive-matrix.md"), "utf8");
  assert.ok(markdown.includes("## Paired Comparison Protocol"));
  assert.ok(markdown.includes("[Paired Comparison Protocol](#paired-comparison-protocol)"));
  assert.match(markdown, /not-comparable/i);
  assert.ok(!markdown.includes("What Would Prove Superiority"));
});
