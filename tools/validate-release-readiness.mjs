#!/usr/bin/env node

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CORE_MODULES,
  FORBIDDEN_SKIA_MODULES,
  MOUI_REGISTRY_VERSION,
  REQUIRED_WORK_MEMBERS,
  findForbiddenProductionDependencies,
  findForbiddenRuntimeClosure,
  findMouiRegistryPins,
  moduleManifest,
  parseMoonWorkMembers,
} from "./validate-release-closure.mjs";

export const CHANGELOG_PATH = "CHANGELOG.md";
export const SCORECARD_PATH = "checks/maturity-scorecard.json";
export const RELEASE_DOCS = [
  "docs/releases/README.md",
  "docs/releases/0.12.0-checklist.md",
  "docs/api-stability.md",
];
export const SCORECARD_DIMENSIONS = [
  "desktop",
  "mobile",
  "web",
  "gpu",
  "text",
  "accessibility",
  "inputImage",
  "performance",
  "release",
];
export const MATURITY_STATUSES = [
  "supported",
  "partial",
  "unknown",
  "not-applicable",
  "unreleased",
];

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MAJOR_VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function readJson(path) {
  try {
    return { value: JSON.parse(readFileSync(path, "utf8")) };
  } catch (error) {
    return { error: error.message };
  }
}

function normalizeWhitespace(text) {
  return text.replace(/`/g, "").replace(/\s+/g, " ").trim();
}

function repositoryRelativePath(root, value) {
  if (!nonEmptyString(value) || isAbsolute(value)) return false;
  const normalized = value.replaceAll("\\", "/");
  if (normalized === ".." || normalized.startsWith("../")) return false;
  const absolute = resolve(root, normalized);
  const relativePath = relative(resolve(root), absolute);
  return !relativePath.startsWith("..") && !isAbsolute(relativePath);
}

export function nextMinor(version) {
  const match = version.match(MAJOR_VERSION);
  if (!match) return null;
  return `${match[1]}.${Number(match[2]) + 1}.0`;
}

export function parseChangelog(text) {
  const lines = text.split(/\r?\n/);
  const headings = [];
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^##\s+(.+?)\s*$/);
    if (match) headings.push({ index, title: match[1] });
  }

  const sections = headings.map((heading, index) => {
    const next = headings[index + 1];
    const body = lines
      .slice(heading.index + 1, next ? next.index : lines.length)
      .join("\n")
      .trim();
    const versionMatch = heading.title.match(
      /^(\d+\.\d+\.\d+)(?:\s+(?:baseline|unreleased))?$/i,
    );
    return {
      title: heading.title,
      version: versionMatch?.[1] ?? null,
      body,
    };
  });

  return {
    sections,
    unreleased: sections.find(section => section.title === "Unreleased") ?? null,
    versioned: sections.filter(section => section.version !== null),
  };
}

export function validateChangelogText(text, moduleVersions) {
  const errors = [];
  const parsed = parseChangelog(text);
  if (!parsed.unreleased) {
    errors.push("CHANGELOG.md has no Unreleased section");
  } else {
    if (!nonEmptyString(parsed.unreleased.body)) {
      errors.push("CHANGELOG.md Unreleased section is empty");
    }
    for (const heading of ["Added", "Changed", "Fixed", "Evidence"]) {
      if (!new RegExp(`^###\\s+${heading}`, "m").test(parsed.unreleased.body)) {
        errors.push(`CHANGELOG.md Unreleased section is missing ${heading}`);
      }
    }
  }

  if (parsed.sections[0]?.title !== "Unreleased") {
    errors.push("CHANGELOG.md must place Unreleased before released sections");
  }

  if (parsed.versioned.length === 0) {
    errors.push("CHANGELOG.md has no released baseline section");
    return { errors, parsed, baselineVersion: null, nextVersion: null };
  }

  const latest = parsed.versioned[0];
  const baselineVersion = latest.version;
  for (const version of new Set(moduleVersions)) {
    if (version !== baselineVersion) {
      errors.push(
        `CHANGELOG.md latest baseline ${baselineVersion} does not match module version ${version}`,
      );
    }
  }

  const expectedNext = nextMinor(baselineVersion);
  if (!expectedNext) {
    errors.push(`CHANGELOG.md baseline ${baselineVersion} is not valid semver`);
  } else if (
    parsed.versioned.some(section => section.version === expectedNext)
  ) {
    errors.push(
      `CHANGELOG.md must not claim ${expectedNext} as a released section before publication`,
    );
  }

  return {
    errors,
    parsed,
    baselineVersion,
    nextVersion: expectedNext,
  };
}

function validateReleaseDocs(root) {
  const errors = [];
  const texts = [];
  for (const relativePath of RELEASE_DOCS) {
    const absolute = join(root, relativePath);
    if (!existsSync(absolute)) {
      errors.push(`${relativePath} is missing`);
      continue;
    }
    const text = readFileSync(absolute, "utf8");
    if (!nonEmptyString(text)) {
      errors.push(`${relativePath} is empty`);
      continue;
    }
    texts.push(text);
  }
  if (!existsSync(join(root, CHANGELOG_PATH))) {
    errors.push(`${CHANGELOG_PATH} is missing`);
  } else {
    texts.push(readFileSync(join(root, CHANGELOG_PATH), "utf8"));
  }

  const docs = normalizeWhitespace(texts.join("\n"));
  const required = [
    [
      /wzzc-dev\/moui must be published before/i,
      "release docs must state that wzzc-dev/moui is published before Sun pins it",
    ],
    [/pre-tag/i, "release docs must include a pre-tag checklist"],
    [/post-publish/i, "release docs must include a post-publish checklist"],
    [/rollback/i, "release docs must include a rollback procedure"],
    [/SKIP:/i, "release docs must include explicit SKIP rules"],
    [/unavailable[- ]device/i, "release docs must include unavailable-device rules"],
    [
      /0\.12\.0 has not been released,\s+tagged,\s+or published/i,
      "release docs must state that 0.12.0 has not been released",
    ],
    [
      /version policy/i,
      "release docs must include the version policy",
    ],
  ];
  for (const [pattern, message] of required) {
    if (!pattern.test(docs)) errors.push(message);
  }

  const apiPath = join(root, "docs/api-stability.md");
  if (existsSync(apiPath)) {
    const api = normalizeWhitespace(readFileSync(apiPath, "utf8"));
    for (const [pattern, message] of [
      [/public api/i, "api stability docs must describe the public API"],
      [/deprecat/i, "api stability docs must define deprecation"],
      [/breaking/i, "api stability docs must define breaking changes"],
      [/migration/i, "api stability docs must define migration"],
      [
        /two-release-line compatibility/i,
        "api stability docs must define two-release-line compatibility",
      ],
    ]) {
      if (!pattern.test(api)) errors.push(message);
    }
  }

  return { errors, docs };
}

function summarizeTargetStatus(targets) {
  if (!Array.isArray(targets) || targets.length === 0) return "unknown";
  if (targets.every(target => target.status === "supported")) return "supported";
  if (
    targets.some(
      target => target.status === "supported" || target.status === "partial",
    )
  ) {
    return "partial";
  }
  return "unknown";
}

function validateWorkspace(root) {
  const errors = [];
  const path = join(root, "moon.work");
  if (!existsSync(path)) {
    errors.push("moon.work is missing");
    return { errors, members: [] };
  }
  const parsed = parseMoonWorkMembers(readFileSync(path, "utf8"));
  if (parsed.error) {
    errors.push(parsed.error);
    return { errors, members: [] };
  }
  if (
    parsed.members.length !== REQUIRED_WORK_MEMBERS.length ||
    parsed.members.some(
      (member, index) => member !== REQUIRED_WORK_MEMBERS[index],
    )
  ) {
    errors.push(
      `moon.work must contain exactly ${REQUIRED_WORK_MEMBERS.join(", ")}`,
    );
  }
  return { errors, members: parsed.members };
}

function validateBaseDependency(root, members) {
  const errors = [];
  const releasePath = join(root, "checks/release-modules.json");
  if (!existsSync(releasePath)) {
    errors.push("checks/release-modules.json is missing");
    return { errors, release: null };
  }
  const parsed = readJson(releasePath);
  if (parsed.error) {
    errors.push(`checks/release-modules.json is not valid JSON: ${parsed.error}`);
    return { errors, release: null };
  }
  const release = parsed.value;
  if (release.schemaVersion !== 1) {
    errors.push("release catalog schemaVersion must be 1");
  }
  if (release.baseDependency?.name !== "wzzc-dev/moui") {
    errors.push("baseDependency must be wzzc-dev/moui");
  }
  if (release.baseDependency?.version !== MOUI_REGISTRY_VERSION) {
    errors.push(
      `baseDependency must be exactly ${MOUI_REGISTRY_VERSION}`,
    );
  }
  if ("pinnedCommit" in (release.baseDependency ?? {})) {
    errors.push("baseDependency must not use a commit pin");
  }

  const runtimeClosure = release.dependencyBoundary?.runtimeClosure;
  if (!Array.isArray(runtimeClosure)) {
    errors.push("release catalog runtimeClosure must be an array");
  } else {
    for (const [moduleName] of CORE_MODULES) {
      if (!runtimeClosure.includes(moduleName)) {
        errors.push(`runtimeClosure is missing ${moduleName}`);
      }
    }
  }

  const forbidden = release.dependencyBoundary?.forbiddenRuntimeDependencies;
  if (!Array.isArray(forbidden)) {
    errors.push("release catalog forbiddenRuntimeDependencies must be an array");
  } else {
    for (const moduleName of FORBIDDEN_SKIA_MODULES) {
      if (!forbidden.includes(moduleName)) {
        errors.push(`forbiddenRuntimeDependencies is missing ${moduleName}`);
      }
      if (runtimeClosure?.includes(moduleName)) {
        errors.push(`runtimeClosure must not include ${moduleName}`);
      }
    }
  }

  for (const member of members) {
    const manifest = moduleManifest(root, member.replace(/^\.\//, ""));
    if (manifest.error) {
      errors.push(manifest.error);
      continue;
    }
    for (const [name, version] of findMouiRegistryPins(manifest.text)) {
      if (name === "wzzc-dev/moui" && version !== MOUI_REGISTRY_VERSION) {
        errors.push(
          `${manifest.path} pins wzzc-dev/moui@${version}, expected ${MOUI_REGISTRY_VERSION}`,
        );
      }
    }
  }

  const renderer = moduleManifest(root, "moui_sun_renderer");
  if (!renderer.error) {
    const pins = findMouiRegistryPins(renderer.text).filter(
      ([name]) => name === "wzzc-dev/moui",
    );
    if (pins.length !== 1 || pins[0][1] !== MOUI_REGISTRY_VERSION) {
      errors.push(
        `moui_sun_renderer must pin exactly wzzc-dev/moui@${MOUI_REGISTRY_VERSION}`,
      );
    }
  }

  for (const violation of findForbiddenProductionDependencies(root)) {
    errors.push(`production manifest reaches a forbidden Skia module: ${violation}`);
  }
  for (const violation of findForbiddenRuntimeClosure(
    root,
    Array.isArray(runtimeClosure) ? runtimeClosure : [],
  )) {
    errors.push(`production runtime closure reaches a forbidden Skia module: ${violation}`);
  }
  for (const vendorPath of ["vendor/MoUI", "vendor/moui"]) {
    if (existsSync(join(root, vendorPath))) {
      errors.push(`${vendorPath} must not exist; MoUI is registry-only`);
    }
  }

  return { errors, release };
}

function validateGateScript(root) {
  const errors = [];
  const relativePath = "scripts/check-release.sh";
  const absolute = join(root, relativePath);
  if (!existsSync(absolute)) {
    errors.push(`${relativePath} is missing`);
    return errors;
  }
  const text = readFileSync(absolute, "utf8");
  for (const mode of ["--quick", "--full", "--package-dry-run"]) {
    if (!text.includes(mode)) errors.push(`${relativePath} does not support ${mode}`);
  }
  if (!text.includes("SKIP:")) {
    errors.push(`${relativePath} does not print explicit SKIP results`);
  }
  if (/\bmoon\s+publish\b/.test(text)) {
    errors.push(`${relativePath} must not call moon publish`);
  }
  if ((statSync(absolute).mode & 0o111) === 0) {
    errors.push(`${relativePath} must be executable`);
  }

  const workflow = join(root, ".github/workflows/ci.yml");
  if (!existsSync(workflow)) {
    errors.push(".github/workflows/ci.yml is missing");
  } else {
    const ci = readFileSync(workflow, "utf8");
    for (const command of [
      "node --test tools/validate-release-readiness.test.mjs",
      "node tools/validate-release-readiness.mjs",
    ]) {
      if (!ci.includes(command)) {
        errors.push(`CI is missing readiness command: ${command}`);
      }
    }
    if (/\bmoon\s+publish\b/.test(ci)) {
      errors.push("CI must not call moon publish");
    }
  }
  return errors;
}

function expectedGpuStatus(root) {
  const paths = [
    join(root, "moui_sun_renderer/vulkan/capabilities.mbt"),
    join(root, "moui_sun_renderer/metal/capabilities.mbt"),
  ];
  let hasIncomplete = false;
  for (const path of paths) {
    if (!existsSync(path)) continue;
    const text = readFileSync(path, "utf8");
    if (/\b(?:Partial|Gap|HostForwarded)\b/.test(text)) hasIncomplete = true;
  }
  return hasIncomplete ? "partial" : "supported";
}

function validateScorecard(root, moduleVersions, nextVersion) {
  const errors = [];
  const path = join(root, SCORECARD_PATH);
  if (!existsSync(path)) {
    errors.push(`${SCORECARD_PATH} is missing`);
    return { errors, scorecard: null };
  }
  const parsed = readJson(path);
  if (parsed.error) {
    errors.push(`${SCORECARD_PATH} is not valid JSON: ${parsed.error}`);
    return { errors, scorecard: null };
  }
  const scorecard = parsed.value;
  if (scorecard.schemaVersion !== 1) {
    errors.push("maturity scorecard schemaVersion must be 1");
  }
  if (scorecard.kind !== "moui-sun-maturity-scorecard") {
    errors.push("maturity scorecard kind is invalid");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(scorecard.assessedAt ?? "")) {
    errors.push("maturity scorecard assessedAt must be YYYY-MM-DD");
  }

  const release = scorecard.release;
  if (!isObject(release)) {
    errors.push("maturity scorecard release entry is missing");
  } else {
    if (release.status !== "unreleased") {
      errors.push("maturity scorecard release status must remain unreleased");
    }
    for (const version of new Set(moduleVersions)) {
      if (release.currentVersion !== version) {
        errors.push(
          `maturity scorecard currentVersion ${release.currentVersion} does not match module version ${version}`,
        );
      }
    }
    if (release.nextRecommendation !== nextVersion) {
      errors.push(
        `maturity scorecard nextRecommendation must be ${nextVersion}`,
      );
    }
    if (release.publicationClaimed !== false) {
      errors.push("maturity scorecard must not claim publication");
    }
    if (!nonEmptyString(release.reason)) {
      errors.push("maturity scorecard release reason is missing");
    }
  }

  const dimensions = scorecard.dimensions;
  if (!isObject(dimensions)) {
    errors.push("maturity scorecard dimensions are missing");
    return { errors, scorecard };
  }
  for (const dimension of Object.keys(dimensions)) {
    if (!SCORECARD_DIMENSIONS.includes(dimension)) {
      errors.push(`maturity scorecard has unknown dimension ${dimension}`);
    }
  }
  for (const dimension of SCORECARD_DIMENSIONS) {
    const entry = dimensions[dimension];
    if (!isObject(entry)) {
      errors.push(`maturity scorecard dimension ${dimension} is missing`);
      continue;
    }
    if (!MATURITY_STATUSES.includes(entry.status)) {
      errors.push(
        `maturity scorecard dimension ${dimension} has invalid status ${entry.status}`,
      );
    }
    if (!nonEmptyString(entry.scope)) {
      errors.push(`maturity scorecard dimension ${dimension} has no scope`);
    }
    if (!Array.isArray(entry.evidence) || entry.evidence.length === 0) {
      errors.push(`maturity scorecard dimension ${dimension} has no evidence`);
    } else {
      for (const evidencePath of entry.evidence) {
        if (!repositoryRelativePath(root, evidencePath)) {
          errors.push(
            `maturity scorecard dimension ${dimension} evidence path is invalid: ${evidencePath}`,
          );
        } else if (!existsSync(resolve(root, evidencePath))) {
          errors.push(
            `maturity scorecard dimension ${dimension} evidence path does not exist: ${evidencePath}`,
          );
        }
      }
    }
    if (!Array.isArray(entry.remaining) || entry.remaining.length === 0) {
      errors.push(`maturity scorecard dimension ${dimension} has no remaining work`);
    }
  }

  const hostPath = join(root, "checks/host-targets.json");
  if (!existsSync(hostPath)) {
    errors.push("checks/host-targets.json is missing");
  } else {
    const host = readJson(hostPath);
    if (host.error) {
      errors.push(`checks/host-targets.json is not valid JSON: ${host.error}`);
    } else {
      const targets = host.value.targets ?? [];
      const expectedDesktop = summarizeTargetStatus(
        targets.filter(target => target.kind === "desktop"),
      );
      const expectedMobile = summarizeTargetStatus(
        targets.filter(target => target.kind === "mobile"),
      );
      if (dimensions.desktop?.status !== expectedDesktop) {
        errors.push(
          `scorecard desktop must be ${expectedDesktop}, matching checks/host-targets.json`,
        );
      }
      if (dimensions.mobile?.status !== expectedMobile) {
        errors.push(
          `scorecard mobile must be ${expectedMobile}, matching checks/host-targets.json`,
        );
      }
      if (dimensions.web?.status !== host.value.wasmWeb?.status) {
        errors.push(
          `scorecard web must be ${host.value.wasmWeb?.status}, matching checks/host-targets.json`,
        );
      }
    }
  }

  let capabilityValue = null;
  const capabilityPath = join(root, "checks/capabilities.json");
  if (existsSync(capabilityPath)) {
    const capabilities = readJson(capabilityPath);
    if (capabilities.error) {
      errors.push(`checks/capabilities.json is not valid JSON: ${capabilities.error}`);
    } else {
      capabilityValue = capabilities.value;
      const textFeatures = (capabilities.value.features ?? []).filter(feature =>
        ["Text", "TextShaping", "EmojiText"].includes(feature.feature),
      );
      const expectedText = textFeatures.some(
        feature => feature.status === "partial",
      )
        ? "partial"
        : textFeatures.length > 0
          ? "supported"
          : "unknown";
      if (dimensions.text?.status !== expectedText) {
        errors.push(
          `scorecard text must be ${expectedText}, matching checks/capabilities.json`,
        );
      }
    }
  } else {
    errors.push("checks/capabilities.json is missing");
  }

  const competitivenessPath = join(root, "docs/competitive-matrix.json");
  if (existsSync(competitivenessPath)) {
    const matrix = readJson(competitivenessPath);
    if (matrix.error) {
      errors.push(`docs/competitive-matrix.json is not valid JSON: ${matrix.error}`);
    } else {
      const sun = (matrix.value.frameworks ?? []).find(
        framework => framework.name === "MoUI/Sun",
      );
      const expectedAccessibility = sun?.cells?.accessibility?.status ?? "unknown";
      if (dimensions.accessibility?.status !== expectedAccessibility) {
        errors.push(
          `scorecard accessibility must be ${expectedAccessibility}, matching docs/competitive-matrix.json`,
        );
      }

      const imageFeatures = (capabilityValue?.features ?? []).filter(feature =>
        ["Image", "AsyncImage"].includes(feature.feature),
      );
      const inputImageClaims = [
        sun?.cells?.inputIme?.status,
        sun?.cells?.imageLoading?.status,
        ...imageFeatures.map(feature => feature.status),
      ].filter(status => status !== undefined);
      const normalizedInputImageClaims = inputImageClaims.map(status =>
        status === "verified" ? "supported" : status,
      );
      const expectedInputImage = normalizedInputImageClaims.includes("partial")
        ? "partial"
        : normalizedInputImageClaims.includes("unknown") ||
            normalizedInputImageClaims.length === 0
          ? "unknown"
          : normalizedInputImageClaims.every(status => status === "supported")
            ? "supported"
            : "partial";
      if (dimensions.inputImage?.status !== expectedInputImage) {
        errors.push(
          `scorecard inputImage must be ${expectedInputImage}, matching input/image capability evidence`,
        );
      }
    }
  } else {
    errors.push("docs/competitive-matrix.json is missing");
  }

  const expectedGpu = expectedGpuStatus(root);
  if (dimensions.gpu?.status !== expectedGpu) {
    errors.push(
      `scorecard gpu must be ${expectedGpu}, matching the backend capability sources`,
    );
  }

  if (!["partial", "unknown"].includes(dimensions.performance?.status)) {
    errors.push(
      "scorecard performance must remain partial or unknown without paired, reproduced competitor measurements",
    );
  }

  if (dimensions.release?.status !== release?.status) {
    errors.push(
      `scorecard release dimension must match release.status ${release?.status ?? "missing"}`,
    );
  }

  return { errors, scorecard };
}

export function validateReadiness(root = repoRoot) {
  const errors = [];
  const warnings = [];

  const moduleVersions = [];
  for (const [name, expectedVersion] of CORE_MODULES) {
    const entry = name.split("/")[1];
    const manifest = moduleManifest(root, entry);
    if (manifest.error) {
      errors.push(manifest.error);
      continue;
    }
    if (manifest.version !== expectedVersion) {
      errors.push(
        `${name} version is ${manifest.version}, expected ${expectedVersion}`,
      );
    }
    moduleVersions.push(manifest.version);
  }
  if (new Set(moduleVersions).size > 1) {
    errors.push("moui_sun and moui_sun_renderer must remain on the same version");
  }

  const workspace = validateWorkspace(root);
  errors.push(...workspace.errors);

  const dependency = validateBaseDependency(root, workspace.members);
  errors.push(...dependency.errors);
  if (!dependency.release?.baseDependency) {
    errors.push("release catalog has no exact base dependency");
  }

  const changelogPath = join(root, CHANGELOG_PATH);
  let changelog = null;
  if (!existsSync(changelogPath)) {
    errors.push(`${CHANGELOG_PATH} is missing`);
  } else {
    changelog = validateChangelogText(
      readFileSync(changelogPath, "utf8"),
      moduleVersions,
    );
    errors.push(...changelog.errors);
  }

  const docs = validateReleaseDocs(root);
  errors.push(...docs.errors);

  const nextVersion =
    changelog?.nextVersion ??
    (moduleVersions.length > 0 ? nextMinor(moduleVersions[0]) : null);
  const scorecard = validateScorecard(root, moduleVersions, nextVersion);
  errors.push(...scorecard.errors);

  errors.push(...validateGateScript(root));

  return {
    errors,
    warnings,
    moduleVersions,
    baselineVersion: changelog?.baselineVersion ?? null,
    nextVersion,
    scorecard: scorecard.scorecard,
  };
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const result = validateReadiness();
  for (const warning of result.warnings) console.warn(`warning: ${warning}`);
  if (result.errors.length > 0) {
    console.error("release readiness: FAIL");
    for (const error of result.errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  const statuses = SCORECARD_DIMENSIONS.map(
    dimension => `${dimension}=${result.scorecard.dimensions[dimension].status}`,
  ).join(", ");
  console.log("release readiness: PASS");
  console.log(
    `  modules=${result.moduleVersions.join(",")} baseline=${result.baselineVersion} next=${result.nextVersion}`,
  );
  console.log(`  release=${result.scorecard.release.status}`);
  console.log(`  maturity: ${statuses}`);
}
