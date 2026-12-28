#!/usr/bin/env node

import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const MATRIX_SCHEMA_VERSION = 1;
export const MATRIX_PATH = "docs/competitive-matrix.json";
export const STATUSES = ["verified", "partial", "unknown", "not-applicable"];
export const SOURCE_KINDS = ["official-docs", "repository", "release", "local"];
export const REQUIRED_CAPABILITY_IDS = [
  "desktopTargets",
  "mobileTargets",
  "webWasm",
  "rendererPolicy",
  "textShaping",
  "accessibility",
  "inputIme",
  "imageLoading",
  "layerCompositing",
  "apiStatus",
];
export const REQUIRED_FRAMEWORK_NAMES = [
  "MyGo",
  "NSGo",
  "CPUI",
  "GPUI",
  "Rune",
  "MoUI/Sun",
];

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SUPERIORITY_PATTERNS = [
  /\b(?:beats?|outperform(?:s|ed|ing)?|superior(?:ity)?|faster\s+than|better\s+than|wins?\s+over)\b/i,
];
const PERFORMANCE_PATTERNS = [
  /\b\d+(?:\.\d+)?\s*(?:ms|msec|milliseconds?|µs|microseconds?|ns|nanoseconds?|seconds?|secs?)\b/i,
  /\b\d+(?:\.\d+)?\s*(?:fps|hz|frames?\s*per\s*second)\b/i,
  /\b\d+(?:\.\d+)?\s*(?:%|percent(?:age)?)\b/i,
  /\b\d+(?:\.\d+)?\s*(?:[kmgt]i?b|bytes?)\b/i,
  /\b\d+(?:\.\d+)?\s*(?:x|times)\s*(?:faster|slower)\b/i,
  /\b(?:speedup|throughput|latency|frame\s*time|render\s*time|frame\s*rate)\b[^\n]{0,40}\b\d+(?:[.,]\d+)?/i,
];

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().startsWith(value);
}

export function isHttpsUrl(value) {
  if (!nonEmptyString(value)) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function isRepositoryRelativePath(value) {
  if (!nonEmptyString(value) || isAbsolute(value)) return false;
  const normalized = value.replaceAll("\\", "/");
  return (
    normalized !== ".." &&
    !normalized.startsWith("../") &&
    !normalized.includes("/../")
  );
}

function pathExistsWithin(root, value) {
  if (!isRepositoryRelativePath(value)) return false;
  const absoluteRoot = resolve(root);
  const absolutePath = resolve(absoluteRoot, value);
  const relativePath = relative(absoluteRoot, absolutePath);
  return (
    relativePath.length > 0 &&
    !relativePath.startsWith("..") &&
    !isAbsolute(relativePath) &&
    existsSync(absolutePath)
  );
}

function evidenceHasUrl(entry) {
  return nonEmptyString(entry?.url) && isHttpsUrl(entry.url);
}

function evidenceHasLocalSource(entry) {
  return (
    nonEmptyString(entry?.path) &&
    nonEmptyString(entry?.command) &&
    nonEmptyString(entry?.test)
  );
}

function performanceClaimText(cell) {
  return [cell?.note, cell?.claim, cell?.detail]
    .filter(value => typeof value === "string")
    .join("\n");
}

export function hasNumericPerformanceClaim(text) {
  return PERFORMANCE_PATTERNS.some(pattern => pattern.test(text));
}

export function hasSuperiorityClaim(text) {
  return SUPERIORITY_PATTERNS.some(pattern => pattern.test(text));
}

function performanceEvidencePresent(evidenceEntries) {
  return evidenceEntries.some(
    entry => entry.sourceKind === "local" || evidenceHasUrl(entry),
  );
}

function addDuplicateIdErrors(errors, entries, path, label) {
  const seen = new Set();
  const duplicates = new Set();
  for (const entry of entries) {
    if (!nonEmptyString(entry?.id)) continue;
    if (seen.has(entry.id)) {
      duplicates.add(entry.id);
    } else {
      seen.add(entry.id);
    }
  }
  for (const id of duplicates) {
    errors.push(`${path}: duplicate ${label} id ${id}`);
  }
}

function validateEvidenceEntry(errors, id, entry, root) {
  const path = `evidence[${JSON.stringify(id)}]`;
  if (!isObject(entry)) {
    errors.push(`${path}: evidence entry must be an object`);
    return;
  }
  if (!SOURCE_KINDS.includes(entry.sourceKind)) {
    errors.push(`${path}: invalid sourceKind ${String(entry.sourceKind)}`);
  }
  if (!isIsoDate(entry.observedAt)) {
    errors.push(`${path}: missing or invalid observedAt`);
  }
  if (entry.url !== undefined && !isHttpsUrl(entry.url)) {
    errors.push(`${path}: url must be an https URL`);
  }
  if (entry.path !== undefined) {
    if (!isRepositoryRelativePath(entry.path)) {
      errors.push(`${path}: path must be repository-relative`);
    } else if (!pathExistsWithin(root, entry.path)) {
      errors.push(`${path}: path does not exist: ${entry.path}`);
    }
    if (!nonEmptyString(entry.command)) {
      errors.push(`${path}: evidence with a path must include a command`);
    }
    if (!nonEmptyString(entry.test)) {
      errors.push(`${path}: evidence with a path must include a test or case name`);
    }
  }
  if (entry.sourceKind === "local") {
    if (!nonEmptyString(entry.path)) {
      errors.push(`${path}: local evidence must include a repository-relative path`);
    }
    if (!nonEmptyString(entry.command)) {
      errors.push(`${path}: local evidence must include a command`);
    }
    if (!nonEmptyString(entry.test)) {
      errors.push(`${path}: local evidence must include a test or case name`);
    }
  } else if (!evidenceHasUrl(entry) && !evidenceHasLocalSource(entry)) {
    errors.push(
      `${path}: evidence must include an https URL or path plus command and test`,
    );
  }
  if (
    entry.commit !== undefined &&
    !(typeof entry.commit === "string" && /^[0-9a-f]{40}$/.test(entry.commit))
  ) {
    errors.push(`${path}: commit must be a full 40-character lowercase hex SHA`);
  }
  if (
    entry.ciRun !== undefined &&
    !(Number.isInteger(entry.ciRun) && entry.ciRun > 0)
  ) {
    errors.push(`${path}: ciRun must be a positive integer run id`);
  }
  if (
    entry.ciJob !== undefined &&
    !(
      (Number.isInteger(entry.ciJob) && entry.ciJob > 0) ||
      nonEmptyString(entry.ciJob)
    )
  ) {
    errors.push(`${path}: ciJob must be a positive integer job id or non-empty label`);
  }
  if (
    entry.checksum !== undefined &&
    !(typeof entry.checksum === "string" && /^\d+$/.test(entry.checksum))
  ) {
    errors.push(`${path}: checksum must be a decimal checksum string`);
  }
  if (
    entry.testCount !== undefined &&
    !(
      nonEmptyString(entry.testCount) ||
      (Number.isInteger(entry.testCount) && entry.testCount >= 0)
    )
  ) {
    errors.push(`${path}: testCount must be a non-empty summary string or non-negative integer`);
  }
  if (entry.boundary !== undefined && !nonEmptyString(entry.boundary)) {
    errors.push(`${path}: boundary must be a non-empty string`);
  }
}

function validateCell(errors, matrix, framework, capabilityId, cell) {
  const path = `frameworks[${framework.id}].cells.${capabilityId}`;
  if (!isObject(cell)) {
    errors.push(`${path}: cell must be an object`);
    return;
  }
  if (!STATUSES.includes(cell.status)) {
    errors.push(`${path}: invalid status ${String(cell.status)}`);
  }
  if (!isIsoDate(cell.observedAt)) {
    errors.push(`${path}: missing or invalid observedAt`);
  }
  if (framework.name === "MoUI/Sun" && !isIsoDate(cell.evidenceCheckedAt)) {
    errors.push(`${path}: missing or invalid evidenceCheckedAt`);
  } else if (
    cell.evidenceCheckedAt !== undefined &&
    !isIsoDate(cell.evidenceCheckedAt)
  ) {
    errors.push(`${path}: invalid evidenceCheckedAt`);
  }
  if (!Array.isArray(cell.evidence)) {
    errors.push(`${path}: evidence must be an array`);
    return;
  }

  const citedEvidence = [];
  for (const evidenceId of cell.evidence) {
    if (!nonEmptyString(evidenceId)) {
      errors.push(`${path}: evidence ids must be non-empty strings`);
      continue;
    }
    const entry = matrix.evidence?.[evidenceId];
    if (!entry) {
      errors.push(`${path}: cites missing evidence ${evidenceId}`);
    } else {
      citedEvidence.push(entry);
    }
  }

  if (
    (cell.status === "verified" ||
      cell.status === "partial" ||
      cell.status === "not-applicable") &&
    cell.evidence.length === 0
  ) {
    errors.push(`${path}: ${cell.status} claim has no evidence`);
  }

  if (hasNumericPerformanceClaim(performanceClaimText(cell))) {
    if (!performanceEvidencePresent(citedEvidence)) {
      errors.push(
        `${path}: numeric performance claim needs local evidence or an https source URL`,
      );
    }
  }
  if (hasSuperiorityClaim(performanceClaimText(cell))) {
    errors.push(
      `${path}: superiority or paired-performance language is invalid; record source facts and unknown or not-comparable performance only`,
    );
  }
}

function validateFramework(errors, matrix, framework, capabilityIds, root) {
  if (!isObject(framework)) {
    errors.push(`frameworks: each framework row must be an object`);
    return;
  }
  const path = `frameworks[${framework.id}]`;
  if (!nonEmptyString(framework.id)) {
    errors.push(`frameworks: framework id must be a non-empty string`);
  }
  if (!nonEmptyString(framework.name)) {
    errors.push(`${path}: name must be a non-empty string`);
  }
  if (!isObject(framework.identity)) {
    errors.push(`${path}: identity must be an object`);
  } else {
    if (!isIsoDate(framework.identity.observedAt)) {
      errors.push(`${path}.identity: missing or invalid observedAt`);
    }
    if (!isHttpsUrl(framework.identity.repository)) {
      errors.push(`${path}.identity: repository must be an https URL`);
    }
    for (const field of ["language", "license", "latestObserved"]) {
      if (!nonEmptyString(framework.identity[field])) {
        errors.push(`${path}.identity: ${field} must be a non-empty string`);
      }
    }
    if (framework.name === "Rune") {
      const observedHead = framework.identity.observedHead;
      if (
        !(
          typeof observedHead === "string" &&
          /^[0-9a-f]{40}$/.test(observedHead)
        )
      ) {
        errors.push(
          `${path}.identity: observedHead must be a full 40-character lowercase hex SHA`,
        );
      }
      if (!isHttpsUrl(framework.identity.observedHeadUrl)) {
        errors.push(`${path}.identity: observedHeadUrl must be an https URL`);
      } else if (
        nonEmptyString(observedHead) &&
        !framework.identity.observedHeadUrl.includes(observedHead)
      ) {
        errors.push(
          `${path}.identity: observedHeadUrl must identify observedHead`,
        );
      }
      if (!nonEmptyString(framework.identity.releaseStatus)) {
        errors.push(
          `${path}.identity: releaseStatus must be a non-empty string`,
        );
      }
      if (!isHttpsUrl(framework.identity.releaseUrl)) {
        errors.push(`${path}.identity: releaseUrl must be an https URL`);
      }
    }
  }
  if (!Array.isArray(framework.identityEvidence)) {
    errors.push(`${path}: identityEvidence must be an array`);
  } else {
    for (const evidenceId of framework.identityEvidence) {
      if (!nonEmptyString(evidenceId) || !matrix.evidence?.[evidenceId]) {
        errors.push(`${path}: identity cites missing evidence ${String(evidenceId)}`);
      }
    }
  }
  if (!isObject(framework.cells)) {
    errors.push(`${path}: cells must be an object`);
    return;
  }
  for (const cellId of Object.keys(framework.cells)) {
    if (!capabilityIds.includes(cellId)) {
      errors.push(`${path}: unexpected capability cell ${cellId}`);
    }
  }
  for (const capabilityId of capabilityIds) {
    const cell = framework.cells[capabilityId];
    if (!cell) {
      errors.push(`${path}: missing capability cell ${capabilityId}`);
      continue;
    }
    validateCell(errors, matrix, framework, capabilityId, cell);
  }
}

export function validateCompetitiveMatrix(matrix, { root = REPO_ROOT } = {}) {
  const errors = [];
  const warnings = [];
  const summary = {
    frameworks: 0,
    capabilities: 0,
    cells: 0,
    evidence: 0,
    statuses: Object.fromEntries(STATUSES.map(status => [status, 0])),
  };

  if (!isObject(matrix)) {
    return {
      errors: ["matrix: root must be a JSON object"],
      warnings,
      summary,
    };
  }
  if (matrix.schemaVersion !== MATRIX_SCHEMA_VERSION) {
    errors.push(
      `schemaVersion: must be ${MATRIX_SCHEMA_VERSION}, found ${String(matrix.schemaVersion)}`,
    );
  }
  if (!isIsoDate(matrix.observedAt)) {
    errors.push("observedAt: missing or invalid ISO observation date");
  }
  if (!nonEmptyString(matrix.timezone)) {
    errors.push("timezone: missing observation timezone");
  }
  if (!Array.isArray(matrix.capabilities)) {
    errors.push("capabilities: must be an array");
  } else {
    addDuplicateIdErrors(errors, matrix.capabilities, "capabilities", "capability");
    for (const capability of matrix.capabilities) {
      if (!nonEmptyString(capability?.id) || !nonEmptyString(capability?.label)) {
        errors.push("capabilities: every entry needs a non-empty id and label");
      }
    }
    const capabilityIds = matrix.capabilities
      .map(capability => capability?.id)
      .filter(nonEmptyString);
    summary.capabilities = capabilityIds.length;
    for (const requiredId of REQUIRED_CAPABILITY_IDS) {
      if (!capabilityIds.includes(requiredId)) {
        errors.push(`capabilities: missing required capability ${requiredId}`);
      }
    }
  }
  if (!Array.isArray(matrix.frameworks)) {
    errors.push("frameworks: must be an array");
  } else {
    addDuplicateIdErrors(errors, matrix.frameworks, "frameworks", "framework");
    summary.frameworks = matrix.frameworks.length;
    const names = matrix.frameworks.map(framework => framework?.name);
    for (const requiredName of REQUIRED_FRAMEWORK_NAMES) {
      if (!names.includes(requiredName)) {
        errors.push(`frameworks: missing required framework ${requiredName}`);
      }
    }
  }
  if (!isObject(matrix.evidence)) {
    errors.push("evidence: must be an object");
  } else {
    summary.evidence = Object.keys(matrix.evidence).length;
    for (const [id, entry] of Object.entries(matrix.evidence)) {
      validateEvidenceEntry(errors, id, entry, root);
    }
  }

  const capabilityIds = Array.isArray(matrix.capabilities)
    ? matrix.capabilities
        .map(capability => capability?.id)
        .filter(nonEmptyString)
    : [];
  if (Array.isArray(matrix.frameworks)) {
    for (const framework of matrix.frameworks) {
      validateFramework(errors, matrix, framework, capabilityIds, root);
      if (isObject(framework?.cells)) {
        for (const capabilityId of capabilityIds) {
          const status = framework.cells[capabilityId]?.status;
          if (STATUSES.includes(status)) {
            summary.cells += 1;
            summary.statuses[status] += 1;
          }
        }
      }
    }
  }

  const referencedEvidence = new Set();
  for (const framework of Array.isArray(matrix.frameworks) ? matrix.frameworks : []) {
    if (!isObject(framework)) continue;
    for (const evidenceId of framework.identityEvidence ?? []) {
      referencedEvidence.add(evidenceId);
    }
    for (const cell of Object.values(framework.cells ?? {})) {
      for (const evidenceId of cell?.evidence ?? []) {
        referencedEvidence.add(evidenceId);
      }
    }
  }
  for (const evidenceId of Object.keys(matrix.evidence ?? {})) {
    if (!referencedEvidence.has(evidenceId)) {
      warnings.push(`evidence[${JSON.stringify(evidenceId)}]: not referenced by any claim`);
    }
  }

  return { errors, warnings, summary };
}

export function validateMatrixFile(matrixPath = MATRIX_PATH, options = {}) {
  const absolutePath = resolve(options.root ?? REPO_ROOT, matrixPath);
  let matrix;
  try {
    matrix = JSON.parse(readFileSync(absolutePath, "utf8"));
  } catch (error) {
    return {
      errors: [`cannot read or parse ${absolutePath}: ${error.message}`],
      warnings: [],
      summary: null,
    };
  }
  return validateCompetitiveMatrix(matrix, options);
}

function usage() {
  return [
    "usage: node tools/validate-competitive-matrix.mjs [matrix.json]",
    "",
    `default matrix: ${MATRIX_PATH}`,
  ].join("\n");
}

export function main(argv = process.argv.slice(2)) {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(usage());
    return 0;
  }
  const positional = argv.filter(argument => !argument.startsWith("-"));
  if (positional.length > 1) {
    console.error(usage());
    return 1;
  }
  const result = validateMatrixFile(positional[0] ?? MATRIX_PATH);
  if (result.errors.length > 0) {
    console.error("competitive matrix invalid:");
    for (const error of result.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }
  for (const warning of result.warnings) {
    console.warn(`competitive matrix warning: ${warning}`);
  }
  const summary = result.summary;
  const statuses = STATUSES.map(
    status => `${summary.statuses[status]} ${status}`,
  ).join(", ");
  console.log(
    `competitive matrix ok: ${summary.frameworks} frameworks, ` +
      `${summary.capabilities} capabilities, ${summary.cells} cells, ` +
      `${summary.evidence} evidence entries`,
  );
  console.log(`statuses: ${statuses}`);
  return 0;
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  process.exitCode = main();
}
