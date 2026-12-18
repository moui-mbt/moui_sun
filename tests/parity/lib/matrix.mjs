import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

export const PLATFORM_IDS = ["macos", "ios", "windows", "android", "harmonyos", "linux"];

export const STATUSES = [
  "supported",
  "partial",
  "missing",
  "not-applicable",
  "unknown",
];

export const EVIDENCE_KINDS = ["test", "ci", "doc", "artifact", "gap-audit"];

const readJson = path => JSON.parse(readFileSync(path, "utf8"));

export const readMatrix = (root = repoRoot, matrixPath = "tests/parity/matrix.json") =>
  readJson(resolve(root, matrixPath));

export const readCapabilityCatalog = (root = repoRoot, catalogPath = "checks/capabilities.json") =>
  readJson(resolve(root, catalogPath));

const catalogFeatures = catalog =>
  new Map((catalog.features ?? []).map(entry => [entry.feature, entry.status]));

const isSupportedEvidence = entry => entry?.kind !== "gap-audit";

export function summarizeMatrix(matrix) {
  const statuses = Object.fromEntries(STATUSES.map(status => [status, 0]));
  const byPlatform = Object.fromEntries(
    (matrix.platforms ?? []).map(platform => [
      platform.id,
      Object.fromEntries(STATUSES.map(status => [status, 0])),
    ]),
  );
  let cells = 0;
  for (const capability of matrix.capabilities ?? []) {
    for (const platform of matrix.platforms ?? []) {
      const cell = capability.cells?.[platform.id];
      if (!cell) continue;
      cells += 1;
      statuses[cell.status] += 1;
      byPlatform[platform.id][cell.status] += 1;
    }
  }
  const pct = count => (cells === 0 ? 0 : (count / cells) * 100);
  return {
    capabilities: matrix.capabilities?.length ?? 0,
    platforms: matrix.platforms?.length ?? 0,
    cells,
    statuses,
    byPlatform,
    supportedPct: pct(statuses.supported),
    partialPct: pct(statuses.partial),
    missingPct: pct(statuses.missing),
    notApplicablePct: pct(statuses["not-applicable"]),
    unknownPct: pct(statuses.unknown),
  };
}

export function validateMatrix(matrix, catalog) {
  const errors = [];
  const fail = message => errors.push(message);
  if (matrix?.schemaVersion !== 1) {
    fail(`matrix schemaVersion must be 1, got ${matrix?.schemaVersion}`);
  }
  if (matrix?.kind !== "moui-sun-parity-matrix") {
    fail(`matrix kind must be moui-sun-parity-matrix, got ${matrix?.kind}`);
  }
  if (matrix?.capabilityCatalog !== "checks/capabilities.json") {
    fail("matrix.capabilityCatalog must point at checks/capabilities.json");
  }

  const targets = matrix?.targets ?? {};
  for (const key of ["maxAvgPct", "maxWorstPct"]) {
    if (!Number.isFinite(targets[key]) || targets[key] <= 0) {
      fail(`matrix.targets.${key} must be a positive number`);
    }
  }
  for (const key of ["avgPct", "worstPct"]) {
    if (!Number.isFinite(matrix?.baseline?.[key])) {
      fail(`matrix.baseline.${key} must be a number`);
    }
  }

  const platforms = matrix?.platforms ?? [];
  const platformIds = platforms.map(platform => platform.id);
  if (platformIds.length !== PLATFORM_IDS.length) {
    fail(`matrix must declare exactly ${PLATFORM_IDS.length} platforms, got ${platformIds.length}`);
  }
  if (new Set(platformIds).size !== platformIds.length) {
    fail("matrix.platforms contains duplicate ids");
  }
  for (const id of PLATFORM_IDS) {
    if (!platformIds.includes(id)) fail(`matrix.platforms is missing ${id}`);
  }
  for (const id of platformIds) {
    if (!PLATFORM_IDS.includes(id)) fail(`matrix.platforms has unexpected platform ${id}`);
  }

  const evidenceCatalog = matrix?.evidenceCatalog ?? {};
  for (const [id, evidence] of Object.entries(evidenceCatalog)) {
    if (!EVIDENCE_KINDS.includes(evidence.kind)) {
      fail(`evidence ${id} has unsupported kind ${evidence.kind}`);
    }
    if (typeof evidence.ref !== "string" || evidence.ref.trim() === "") {
      fail(`evidence ${id} must name a source ref`);
    }
    if (typeof evidence.name !== "string" || evidence.name.trim() === "") {
      fail(`evidence ${id} must name a source`);
    }
  }
  const evidenceIds = new Set(Object.keys(evidenceCatalog));
  const verifyEvidence = (owner, ids) => {
    if (!Array.isArray(ids) || ids.length === 0) {
      fail(`${owner} must cite at least one evidence source`);
      return [];
    }
    const resolved = [];
    for (const id of ids) {
      if (!evidenceIds.has(id)) {
        fail(`${owner} cites unknown evidence ${id}`);
        continue;
      }
      resolved.push(evidenceCatalog[id]);
    }
    return resolved;
  };

  for (const platform of platforms) {
    if (!STATUSES.includes(platform.routeStatus)) {
      fail(`platform ${platform.id} has invalid routeStatus ${platform.routeStatus}`);
    }
    if (!["native"].includes(platform.target)) {
      fail(`platform ${platform.id} has unsupported target ${platform.target}`);
    }
    verifyEvidence(`platform ${platform.id}`, platform.evidence);
  }

  const catalogStatuses = catalogFeatures(catalog);
  const capabilities = matrix?.capabilities ?? [];
  if (capabilities.length !== catalogStatuses.size) {
    fail(
      `matrix must declare ${catalogStatuses.size} capabilities, got ${capabilities.length}`,
    );
  }
  const capabilityIds = capabilities.map(capability => capability.id);
  if (new Set(capabilityIds).size !== capabilityIds.length) {
    fail("matrix.capabilities contains duplicate ids");
  }
  for (const id of catalogStatuses.keys()) {
    if (!capabilityIds.includes(id)) {
      fail(`matrix.capabilities is missing ${id}`);
    }
  }
  for (const id of capabilityIds) {
    if (!catalogStatuses.has(id)) {
      fail(`matrix.capabilities has unknown capability ${id}`);
    }
  }

  for (const capability of capabilities) {
    const catalogStatus = catalogStatuses.get(capability.id);
    const cellPlatforms = Object.keys(capability.cells ?? {});
    for (const id of platformIds) {
      if (!cellPlatforms.includes(id)) {
        fail(`capability ${capability.id} is missing platform cell ${id}`);
      }
    }
    for (const id of cellPlatforms) {
      if (!platformIds.includes(id)) {
        fail(`capability ${capability.id} has unknown platform cell ${id}`);
      }
    }
    for (const platform of platforms) {
      const cell = capability.cells?.[platform.id];
      if (!cell) continue;
      if (!STATUSES.includes(cell.status)) {
        fail(`capability ${capability.id}/${platform.id} has invalid status ${cell.status}`);
        continue;
      }
      if (catalogStatus === "partial" && cell.status === "supported") {
        fail(
          `capability ${capability.id}/${platform.id} cannot be supported while the catalog is partial`,
        );
      }
      const evidence = verifyEvidence(
        `capability ${capability.id}/${platform.id}`,
        cell.evidence,
      );
      if (
        (cell.status === "supported" || cell.status === "partial") &&
        !evidence.some(isSupportedEvidence)
      ) {
        fail(
          `capability ${capability.id}/${platform.id} is ${cell.status} but cites only a gap audit`,
        );
      }
      if (cell.status === "unknown" && !evidence.some(entry => entry.kind === "gap-audit")) {
        fail(
          `capability ${capability.id}/${platform.id} is unknown without a gap-audit source`,
        );
      }
    }
  }

  const suiteIds = new Set();
  const suites = matrix?.automation?.suites ?? [];
  if (!Array.isArray(suites) || suites.length === 0) {
    fail("matrix.automation.suites must list at least one suite");
  }
  for (const suite of suites) {
    if (typeof suite.id !== "string" || suite.id === "") {
      fail("automation suite is missing an id");
      continue;
    }
    if (suiteIds.has(suite.id)) fail(`duplicate automation suite ${suite.id}`);
    suiteIds.add(suite.id);
    if (!Array.isArray(suite.command) || suite.command.length === 0) {
      fail(`automation suite ${suite.id} has no command`);
    }
    if (!Array.isArray(suite.platforms) || suite.platforms.length === 0) {
      fail(`automation suite ${suite.id} has no platforms`);
    } else {
      for (const id of suite.platforms) {
        if (!platformIds.includes(id)) {
          fail(`automation suite ${suite.id} has unknown platform ${id}`);
        }
      }
    }
    if (!Number.isFinite(suite.timeoutMs) || suite.timeoutMs <= 0) {
      fail(`automation suite ${suite.id} needs a positive timeoutMs`);
    }
    if (typeof suite.default !== "boolean") {
      fail(`automation suite ${suite.id} needs a boolean default flag`);
    }
    for (const id of suite.covers ?? []) {
      if (!capabilityIds.includes(id)) {
        fail(`automation suite ${suite.id} covers unknown capability ${id}`);
      }
    }
  }

  const visual = matrix?.automation?.visual;
  if (!visual) {
    fail("matrix.automation.visual is missing");
  } else {
    for (const key of ["sunDir", "referenceDir"]) {
      if (typeof visual[key] !== "string" || visual[key] === "") {
        fail(`matrix.automation.visual.${key} must be a path`);
      }
    }
    for (const key of ["maxAvgPct", "maxWorstPct"]) {
      if (!Number.isFinite(visual[key]) || visual[key] <= 0) {
        fail(`matrix.automation.visual.${key} must be positive`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
  };
}

export function matrixMarkdown(matrix) {
  const platforms = matrix.platforms ?? [];
  const catalog = readCapabilityCatalog();
  const catalogStatuses = catalogFeatures(catalog);
  const header = [
    "| Capability | Catalog |",
    ...platforms.map(platform => ` ${platform.label} |`),
  ].join("");
  const divider = ["|---|---|", ...platforms.map(() => "---|")].join("");
  const rows = (matrix.capabilities ?? []).map(capability => {
    const cells = platforms.map(platform => {
      const cell = capability.cells?.[platform.id];
      return cell ? cell.status : "missing-cell";
    });
    return [
      `| ${capability.id} | ${catalogStatuses.get(capability.id) ?? "unknown"} |`,
      ...cells.map(status => ` ${status} |`),
    ].join("");
  });
  return [header, divider, ...rows].join("\n");
}

