#!/usr/bin/env node

// Fail-closed release and capability validation for the external Sun lab.
// The MoonBit test in tools/capabilities checks the implementation against the
// same catalog; this script checks the repository-owned metadata and closure.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const RELEASE_VERSION = "0.12.1";
export const RELEASE_TAG = "0.12.1";
export const RELEASE_TAG_COMMIT = "ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc";
export const RELEASE_URL =
  "https://github.com/moui-mbt/moui_sun/releases/tag/0.12.1";
export const RELEASE_PUBLISHED_AT = "2026-12-30T16:08:54Z";
export const RELEASE_REGISTRY_VERIFIED_AT = "2026-12-30";

export const CORE_MODULES = [
  ["wzzc-dev/moui_sun", RELEASE_VERSION],
  ["wzzc-dev/moui_sun_renderer", RELEASE_VERSION],
];

export const MOUI_REGISTRY_VERSION = "0.11.3";
export const RELEASE_MOUI_PIN_VERSION = "0.11.3";

export const PREVIOUS_RELEASE_VERSION = "0.12.0";
export const PREVIOUS_RELEASE_TAG_COMMIT =
  "dc3d8e3a5200e1ab96607599363667cf4af9c671";
export const PREVIOUS_RELEASE_URL =
  "https://github.com/moui-mbt/moui_sun/releases/tag/0.12.0";
export const PREVIOUS_RELEASE_PUBLISHED_AT = "2026-12-22T02:53:08Z";
export const PREVIOUS_RELEASE_REGISTRY_VERIFIED_AT = "2026-12-22";
export const PREVIOUS_RELEASE_MOUI_PIN_VERSION = "0.11.2";
export const PREVIOUS_RELEASE_OWNER_APPROVAL = "2026-12-20";

export const CANDIDATE_VERSION = "0.12.2";
export const CANDIDATE_OWNER_APPROVAL = "2026-12-31";
export const CANDIDATE_MODULES = [
  ["wzzc-dev/moui_sun", CANDIDATE_VERSION],
  ["wzzc-dev/moui_sun_renderer", CANDIDATE_VERSION],
];

export const FORBIDDEN_RELEASE_COMMAND_PATTERN =
  /\b(?:moon\s+publish|mooncake|git\s+tag|gh\s+release)\b/;

const MOUI_DEPENDENCY_PATTERN =
  /"(wzzc-dev\/(?:moui_skia_renderer|moui_skia|moui))@([^"]+)"/g;

const SUN_CORE_IMPORT_PATTERN = /"(wzzc-dev\/moui_sun)(?:@([^"]+))?"/g;

export const REQUIRED_WORK_MEMBERS = [
  "./moui_sun",
  "./moui_sun_renderer",
  "./tests",
  "./tools",
];

export const FORBIDDEN_SKIA_MODULES = [
  "wzzc-dev/moui_skia",
  "wzzc-dev/moui_skia_renderer",
];

export const HOST_TARGET_IDS = [
  "macos",
  "ios",
  "android",
  "harmonyos",
  "windows",
  "linux",
];

const HOST_TARGET_KINDS = new Map([
  ["macos", "desktop"],
  ["ios", "mobile"],
  ["android", "mobile"],
  ["harmonyos", "mobile"],
  ["windows", "desktop"],
  ["linux", "desktop"],
]);

const HOST_TARGET_STATUSES = new Set(["supported", "partial", "stub", "planned"]);

const FORBIDDEN_SKIA_DIRECTORIES = new Set([
  "moui_skia",
  "moui_skia_renderer",
]);

export function validatePreviousReleaseMetadata(release) {
  const errors = [];
  const fail = message => errors.push(message);
  const entry = release?.previousRelease;
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    fail("release catalog is missing previousRelease metadata");
    return errors;
  }
  if (entry.version !== PREVIOUS_RELEASE_VERSION) {
    fail(
      `release catalog previousRelease.version is ${entry.version}, expected ${PREVIOUS_RELEASE_VERSION}`,
    );
  }
  if (entry.status !== "released") {
    fail(
      `release catalog previousRelease.status is ${entry.status}, expected released`,
    );
  }
  if (entry.publicationClaimed !== true) {
    fail("release catalog previousRelease.publicationClaimed must be true");
  }
  if (entry.tag !== PREVIOUS_RELEASE_VERSION) {
    fail(
      `release catalog previousRelease.tag is ${entry.tag}, expected ${PREVIOUS_RELEASE_VERSION}`,
    );
  }
  if (entry.tagCommit !== PREVIOUS_RELEASE_TAG_COMMIT) {
    fail(
      `release catalog previousRelease.tagCommit is ${entry.tagCommit}, expected ${PREVIOUS_RELEASE_TAG_COMMIT}`,
    );
  }
  if (entry.releaseUrl !== PREVIOUS_RELEASE_URL) {
    fail(
      `release catalog previousRelease.releaseUrl is ${entry.releaseUrl}, expected ${PREVIOUS_RELEASE_URL}`,
    );
  }
  if (entry.publishedAt !== PREVIOUS_RELEASE_PUBLISHED_AT) {
    fail(
      `release catalog previousRelease.publishedAt is ${entry.publishedAt}, expected ${PREVIOUS_RELEASE_PUBLISHED_AT}`,
    );
  }
  if (entry.registryVerifiedAt !== PREVIOUS_RELEASE_REGISTRY_VERIFIED_AT) {
    fail(
      `release catalog previousRelease.registryVerifiedAt is ${entry.registryVerifiedAt}, expected ${PREVIOUS_RELEASE_REGISTRY_VERIFIED_AT}`,
    );
  }
  if (entry.ownerApproval !== PREVIOUS_RELEASE_OWNER_APPROVAL) {
    fail(
      `release catalog previousRelease.ownerApproval is ${entry.ownerApproval}, expected ${PREVIOUS_RELEASE_OWNER_APPROVAL}`,
    );
  }
  const resolution = entry.registryResolution;
  if (
    !resolution ||
    typeof resolution !== "object" ||
    Array.isArray(resolution)
  ) {
    fail("release catalog previousRelease.registryResolution is missing");
    return errors;
  }
  if (resolution.verified !== true) {
    fail("release catalog previousRelease.registryResolution.verified must be true");
  }
  if (resolution.baseDependency !== `wzzc-dev/moui@${PREVIOUS_RELEASE_MOUI_PIN_VERSION}`) {
    fail(
      `release catalog previousRelease.registryResolution.baseDependency is ${resolution.baseDependency}, expected wzzc-dev/moui@${PREVIOUS_RELEASE_MOUI_PIN_VERSION}`,
    );
  }
  const expectedModules = [
    `wzzc-dev/moui_sun@${PREVIOUS_RELEASE_VERSION}`,
    `wzzc-dev/moui_sun_renderer@${PREVIOUS_RELEASE_VERSION}`,
  ];
  const actualModules = Array.isArray(resolution.modules)
    ? resolution.modules
    : [];
  if (
    actualModules.length !== expectedModules.length ||
    actualModules.some((value, index) => value !== expectedModules[index])
  ) {
    fail(
      `release catalog previousRelease.registryResolution.modules must record ${expectedModules.join(", ")}`,
    );
  }
  return errors;
}

export function validateCandidateMetadata(release) {
  const errors = [];
  const fail = message => errors.push(message);
  const entry = release?.candidate;
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    fail("release catalog is missing candidate metadata");
    return errors;
  }
  if (entry.version !== CANDIDATE_VERSION) {
    fail(
      `release catalog candidate.version is ${entry.version}, expected ${CANDIDATE_VERSION}`,
    );
  }
  if (entry.status !== "unreleased") {
    fail(
      `release catalog candidate.status is ${entry.status}, expected unreleased`,
    );
  }
  if (entry.publicationClaimed !== false) {
    fail("release catalog candidate.publicationClaimed must be false");
  }
  if (entry.ownerApproval !== CANDIDATE_OWNER_APPROVAL) {
    fail(
      `release catalog candidate.ownerApproval is ${entry.ownerApproval}, expected ${CANDIDATE_OWNER_APPROVAL}`,
    );
  }
  for (const field of ["tag", "tagCommit", "releaseUrl", "publishedAt", "registryVerifiedAt"]) {
    if (entry[field] !== null) {
      fail(
        `release catalog candidate.${field} must be null until actually observed, got ${entry[field]}`,
      );
    }
  }
  if (entry.baseDependency !== `wzzc-dev/moui@${MOUI_REGISTRY_VERSION}`) {
    fail(
      `release catalog candidate.baseDependency is ${entry.baseDependency}, expected wzzc-dev/moui@${MOUI_REGISTRY_VERSION}`,
    );
  }
  return errors;
}

export function validateReleaseMetadata(release) {
  const errors = [];
  const fail = message => errors.push(message);
  const entry = release?.release;
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    fail("release catalog is missing release metadata");
    return errors;
  }
  if (entry.version !== RELEASE_VERSION) {
    fail(
      `release catalog release.version is ${entry.version}, expected ${RELEASE_VERSION}`,
    );
  }
  if (entry.status !== "released") {
    fail(
      `release catalog release.status is ${entry.status}, expected released`,
    );
  }
  if (entry.publicationClaimed !== true) {
    fail("release catalog release.publicationClaimed must be true");
  }
  if (entry.tag !== RELEASE_TAG) {
    fail(
      `release catalog release.tag is ${entry.tag}, expected ${RELEASE_TAG}`,
    );
  }
  if (entry.tagCommit !== RELEASE_TAG_COMMIT) {
    fail(
      `release catalog release.tagCommit is ${entry.tagCommit}, expected ${RELEASE_TAG_COMMIT}`,
    );
  }
  if (entry.releaseUrl !== RELEASE_URL) {
    fail(
      `release catalog release.releaseUrl is ${entry.releaseUrl}, expected ${RELEASE_URL}`,
    );
  }
  if (entry.publishedAt !== RELEASE_PUBLISHED_AT) {
    fail(
      `release catalog release.publishedAt is ${entry.publishedAt}, expected ${RELEASE_PUBLISHED_AT}`,
    );
  }
  if (entry.registryVerifiedAt !== RELEASE_REGISTRY_VERIFIED_AT) {
    fail(
      `release catalog release.registryVerifiedAt is ${entry.registryVerifiedAt}, expected ${RELEASE_REGISTRY_VERIFIED_AT}`,
    );
  }

  const resolution = entry.registryResolution;
  if (
    !resolution ||
    typeof resolution !== "object" ||
    Array.isArray(resolution)
  ) {
    fail("release catalog release.registryResolution is missing");
    return errors;
  }
  if (resolution.verified !== true) {
    fail("release catalog registryResolution.verified must be true");
  }
  if (resolution.command !== "moon search") {
    fail(
      `release catalog registryResolution.command is ${resolution.command}, expected moon search`,
    );
  }
  if (resolution.localPathOverride !== false) {
    fail("release catalog registryResolution.localPathOverride must be false");
  }
  if (resolution.consumerCheck !== "moon check --target native") {
    fail(
      `release catalog registryResolution.consumerCheck is ${resolution.consumerCheck}, expected moon check --target native`,
    );
  }
  if (resolution.baseDependency !== `wzzc-dev/moui@${RELEASE_MOUI_PIN_VERSION}`) {
    fail(
      `release catalog registryResolution.baseDependency is ${resolution.baseDependency}, expected wzzc-dev/moui@${RELEASE_MOUI_PIN_VERSION}`,
    );
  }
  const expectedModules = CORE_MODULES.map(
    ([name, version]) => `${name}@${version}`,
  );
  const actualModules = Array.isArray(resolution.modules)
    ? resolution.modules
    : [];
  if (
    actualModules.length !== expectedModules.length ||
    actualModules.some((value, index) => value !== expectedModules[index])
  ) {
    fail(
      `release catalog registryResolution.modules must record ${expectedModules.join(", ")}`,
    );
  }
  return errors;
}

export const OPTIONAL_SKIA_DIRECTORIES = [
  "benchmarks/performance_budget",
  "tests/parity/skia_matrix",
];

const SKIA_MANIFEST_IMPORT_PATTERN =
  /"(wzzc-dev\/moui_skia(?:_renderer)?(?:\/[^"]*)?)(?:@[^"]*)?"/g;

const UNSCANNED_DIRECTORIES = new Set([
  ".git",
  ".moon",
  ".mooncakes",
  ".repos",
  ".sun-metal-cache",
  ".tools",
  "_build",
  "artifacts",
  "node_modules",
  "target",
]);

const EXPECTED_CAPABILITIES = [
  ["Rect", "supported"],
  ["RoundedRect", "supported"],
  ["Gradient", "supported"],
  ["Shadow", "supported"],
  ["Text", "supported"],
  ["Image", "supported"],
  ["Clip", "supported"],
  ["Transform", "supported"],
  ["Opacity", "supported"],
  ["LayerCompositing", "supported"],
  ["BlendMode", "supported"],
  ["FilterEffect", "supported"],
  ["PathVector", "supported"],
  ["ShaderEffect", "supported"],
  ["TextShaping", "partial"],
  ["EmojiText", "partial"],
  ["AsyncImage", "supported"],
];

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function parseMoonWorkMembers(text) {
  const match = text.match(/members\s*=\s*\[([\s\S]*?)\]/);
  if (!match) return { error: "moon.work does not define a members array" };
  const members = [...match[1].matchAll(/"([^"]+)"/g)].map(entry => entry[1]);
  return { members };
}

export function validateHostTargets(root = repoRoot) {
  const errors = [];
  const path = join(root, "checks/host-targets.json");
  if (!existsSync(path)) {
    return { errors: ["checks/host-targets.json is missing"], targets: null };
  }

  let catalog = null;
  try {
    catalog = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    return {
      errors: [`checks/host-targets.json is not valid JSON: ${error.message}`],
      targets: null,
    };
  }

  if (catalog.schemaVersion !== 1) {
    errors.push(
      `host target catalog schemaVersion is ${catalog.schemaVersion}, expected 1`,
    );
  }
  if (!Array.isArray(catalog.targets)) {
    errors.push("host target catalog has no targets array");
    return { errors, targets: null };
  }

  const seen = new Set();
  for (const entry of catalog.targets) {
    if (typeof entry.id !== "string" || entry.id.length === 0) {
      errors.push("host target entry is missing an id");
      continue;
    }
    if (!HOST_TARGET_IDS.includes(entry.id)) {
      errors.push(`host target catalog has unknown target: ${entry.id}`);
      continue;
    }
    if (seen.has(entry.id)) {
      errors.push(`host target catalog has duplicate target: ${entry.id}`);
      continue;
    }
    seen.add(entry.id);

    const expectedKind = HOST_TARGET_KINDS.get(entry.id);
    if (entry.kind !== expectedKind) {
      errors.push(
        `host target ${entry.id} kind is ${entry.kind}, expected ${expectedKind}`,
      );
    }
    if (!HOST_TARGET_STATUSES.has(entry.status)) {
      errors.push(
        `host target ${entry.id} has invalid status: ${entry.status}`,
      );
      continue;
    }
    if (
      entry.kind === "mobile" &&
      entry.status === "supported" &&
      (typeof entry.routeArtifact !== "string" || entry.routeArtifact.length === 0)
    ) {
      errors.push(
        `mobile host target ${entry.id} must not claim supported without a route artifact`,
      );
    }
    if (entry.kind === "desktop" && entry.status !== "supported") {
      errors.push(
        `desktop host target ${entry.id} must be supported or explicitly blocked`,
      );
    }

    if (entry.status === "supported" || entry.status === "partial") {
      if (
        typeof entry.routeArtifact !== "string" ||
        entry.routeArtifact.length === 0
      ) {
        errors.push(
          `${entry.status} host target ${entry.id} has no route artifact`,
        );
      } else if (!existsSync(join(root, entry.routeArtifact))) {
        errors.push(
          `${entry.status} host target ${entry.id} route artifact does not exist: ${entry.routeArtifact}`,
        );
      }
    } else if (entry.routeArtifact !== null && entry.routeArtifact !== undefined) {
      errors.push(
        `host target ${entry.id} is ${entry.status} but names a route artifact`,
      );
    }
  }

  for (const id of HOST_TARGET_IDS) {
    if (!seen.has(id)) {
      errors.push(`host target catalog is missing target: ${id}`);
    }
  }

  return { errors, targets: catalog.targets };
}

export function moduleManifest(root, directory) {
  const normalizedDirectory = directory
    .replace(/^\.\//, "")
    .replace(/\/+$/, "");
  const relativePath = `${normalizedDirectory}/moon.mod`;
  const path = join(root, relativePath);
  if (!existsSync(path)) {
    return { error: `missing module manifest: ${relativePath}` };
  }
  const text = readFileSync(path, "utf8");
  const name = text.match(/^name\s*=\s*"([^"]+)"/m)?.[1];
  const version = text.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
  if (!name || !version) {
    return { error: `${relativePath} is missing a name or version` };
  }
  return { path: relativePath, text, name, version };
}

export function findMouiRegistryPins(text) {
  return [...text.matchAll(MOUI_DEPENDENCY_PATTERN)].map(match => [
    match[1],
    match[2],
  ]);
}

export function findSunCorePins(text) {
  return [...text.matchAll(SUN_CORE_IMPORT_PATTERN)].map(match => [
    match[1],
    match[2] ?? null,
  ]);
}

function normalizeRelativePath(path) {
  return path
    .replaceAll("\\", "/")
    .replace(/^\.\//, "")
    .replace(/\/+$/, "");
}

function workspaceMemberPaths(root) {
  const workPath = join(root, "moon.work");
  if (!existsSync(workPath)) return [];
  const parsed = parseMoonWorkMembers(readFileSync(workPath, "utf8"));
  if (parsed.error) return [];
  return parsed.members.map(normalizeRelativePath);
}

function manifestImportSpecs(text) {
  const specs = [];
  for (const block of text.matchAll(/(?:^|[\r\n])[ \t]*import\s*\{([\s\S]*?)\}/g)) {
    for (const match of block[1].matchAll(/"([^"]+)"/g)) {
      specs.push(match[1]);
    }
  }
  return specs;
}

function isOptionalSkiaDirectory(directory) {
  return OPTIONAL_SKIA_DIRECTORIES.some(
    allowed => directory === allowed || directory.startsWith(`${allowed}/`),
  );
}

export function findForbiddenProductionDependencies(root = repoRoot) {
  const violations = [];
  const visit = directory => {
    const absolute = directory ? join(root, directory) : root;
    if (!existsSync(absolute)) return;
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const relative = directory ? `${directory}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (UNSCANNED_DIRECTORIES.has(entry.name) || isOptionalSkiaDirectory(relative)) {
          continue;
        }
        visit(relative);
        continue;
      }
      if (!entry.isFile() || (entry.name !== "moon.mod" && entry.name !== "moon.pkg")) {
        continue;
      }
      const text = readFileSync(join(root, relative), "utf8");
      for (const match of text.matchAll(SKIA_MANIFEST_IMPORT_PATTERN)) {
        violations.push(`${relative}: ${match[1]}`);
      }
    }
  };
  visit("");
  return violations;
}

export function findSkiaWorkspaceMembers(root = repoRoot) {
  const workPath = join(root, "moon.work");
  if (!existsSync(workPath)) return [];
  const parsed = parseMoonWorkMembers(readFileSync(workPath, "utf8"));
  if (parsed.error) return [];

  const violations = [];
  for (const member of parsed.members) {
    const normalized = normalizeRelativePath(member);
    const pathNamesSkia = normalized
      .split("/")
      .some(segment => FORBIDDEN_SKIA_DIRECTORIES.has(segment));
    if (pathNamesSkia) {
      violations.push(
        `${member}: workspace path contains a forbidden Skia module directory`,
      );
      continue;
    }
    const manifest = moduleManifest(root, normalized);
    if (!manifest.error && FORBIDDEN_SKIA_MODULES.includes(manifest.name)) {
      violations.push(
        `${manifest.path}: workspace module name ${manifest.name} is forbidden`,
      );
    }
  }
  return violations;
}

export function findForbiddenRuntimeClosure(root = repoRoot, runtimeRoots = []) {
  const workspaceMembers = new Map();
  for (const directory of workspaceMemberPaths(root)) {
    const manifest = moduleManifest(root, directory);
    if (!manifest.error) workspaceMembers.set(manifest.name, directory);
  }

  const candidates = [
    ...workspaceMembers.keys(),
    ...FORBIDDEN_SKIA_MODULES,
  ].sort((left, right) => right.length - left.length);

  const resolveModule = importSpec => {
    const dependency = importSpec.split("@")[0];
    return candidates.find(
      name => dependency === name || dependency.startsWith(`${name}/`),
    );
  };

  const roots = [
    "wzzc-dev/moui",
    ...CORE_MODULES.map(([name]) => name),
    ...runtimeRoots,
  ];
  const queue = roots.map(name => ({
    name,
    via: runtimeRoots.includes(name) ? "release runtimeClosure" : "runtime root",
  }));
  const visited = new Set();
  const violations = [];
  const violationKeys = new Set();

  while (queue.length > 0) {
    const current = queue.shift();
    if (visited.has(current.name)) continue;
    visited.add(current.name);
    if (FORBIDDEN_SKIA_MODULES.includes(current.name)) {
      const violation = `${current.via}: ${current.name}`;
      if (!violationKeys.has(violation)) {
        violationKeys.add(violation);
        violations.push(violation);
      }
      continue;
    }

    const directory = workspaceMembers.get(current.name);
    if (!directory) continue;
    for (const relative of manifestFiles(root, directory)) {
      const text = readFileSync(join(root, relative), "utf8");
      for (const importSpec of manifestImportSpecs(text)) {
        const target = resolveModule(importSpec);
        if (target && !visited.has(target)) {
          queue.push({ name: target, via: relative });
        }
      }
    }
  }
  return violations;
}

function manifestFiles(root, directory) {
  const files = [];
  const visit = current => {
    const absolute = join(root, current);
    if (!existsSync(absolute)) return;
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const relative = `${current}/${entry.name}`;
      if (entry.isDirectory()) {
        if (UNSCANNED_DIRECTORIES.has(entry.name) || isOptionalSkiaDirectory(relative)) {
          continue;
        }
        visit(relative);
      } else if (
        entry.isFile() &&
        (entry.name === "moon.mod" || entry.name === "moon.pkg")
      ) {
        files.push(relative);
      }
    }
  };
  visit(directory);
  return files;
}

export function validateRepo(root = repoRoot) {
  const errors = [];
  const warnings = [];
  const fail = message => errors.push(message);
  const warn = message => warnings.push(message);

  const workPath = join(root, "moon.work");
  if (!existsSync(workPath)) {
    fail("moon.work is missing");
  } else {
    const parsed = parseMoonWorkMembers(readFileSync(workPath, "utf8"));
    if (parsed.error) {
      fail(parsed.error);
    } else {
      for (const member of parsed.members) {
        if (isAbsolute(member) || /^[A-Za-z]:[\\/]/.test(member)) {
          fail(`moon.work contains an absolute member: ${member}`);
        }
        if (member.split(/[\\/]/).includes("..")) {
          fail(`moon.work must not contain a sibling member: ${member}`);
        }
        if (!existsSync(resolve(root, member))) {
          fail(`moon.work member does not exist: ${member}`);
        }
      }
      for (const required of REQUIRED_WORK_MEMBERS) {
        if (!parsed.members.includes(required)) {
          fail(`moon.work is missing required member: ${required}`);
        }
      }
      if (new Set(parsed.members).size !== parsed.members.length) {
        fail("moon.work contains duplicate members");
      }
    }
  }
  for (const violation of findSkiaWorkspaceMembers(root)) {
    fail(`root moon.work must not contain a Skia module: ${violation}`);
  }

  const releasePath = join(root, "checks/release-modules.json");
  let release = null;
  if (!existsSync(releasePath)) {
    fail("checks/release-modules.json is missing");
  } else {
    try {
      release = JSON.parse(readFileSync(releasePath, "utf8"));
    } catch (error) {
      fail(`checks/release-modules.json is not valid JSON: ${error.message}`);
    }
  }
  if (release) {
    if (release.schemaVersion !== 1) {
      fail(`release catalog schemaVersion is ${release.schemaVersion}, expected 1`);
    }
    for (const error of validateReleaseMetadata(release)) fail(error);
    for (const error of validatePreviousReleaseMetadata(release)) fail(error);
    for (const error of validateCandidateMetadata(release)) fail(error);
    if (!Array.isArray(release.modules) || release.modules.length === 0) {
      fail("release catalog has no modules");
    } else {
      const names = new Set();
      for (const entry of release.modules) {
        if (!entry.name || !entry.directory) {
          fail("release catalog entry is missing a name or directory");
          continue;
        }
        if (typeof entry.version !== "string" || entry.version.length === 0) {
          fail(`release catalog entry ${entry.name} is missing a version`);
          continue;
        }
        if (names.has(entry.name)) {
          fail(`release catalog has duplicate module name: ${entry.name}`);
        }
        names.add(entry.name);
        const manifest = moduleManifest(root, entry.directory);
        if (manifest.error) {
          fail(manifest.error);
        } else if (manifest.name !== entry.name) {
          fail(
            `release catalog name ${entry.name} does not match ${manifest.path} (${manifest.name})`,
          );
        } else if (manifest.version !== entry.version) {
          fail(
            `release catalog entry ${entry.name} version ${entry.version} does not match ${manifest.path} (${manifest.version})`,
          );
        }
      }
    }
    if (!release.baseDependency) {
      fail("release catalog is missing baseDependency");
    } else {
      if (release.baseDependency.name !== "wzzc-dev/moui") {
        fail("baseDependency must be wzzc-dev/moui");
      }
      if (release.baseDependency.version !== MOUI_REGISTRY_VERSION) {
        fail(
          `baseDependency version must be ${MOUI_REGISTRY_VERSION}`,
        );
      }
      if ("pinnedCommit" in release.baseDependency) {
        fail("baseDependency must not pin a sibling checkout commit");
      }
    }
    const boundary = release.dependencyBoundary;
    if (!boundary) {
      fail("release catalog is missing dependencyBoundary");
    } else {
      for (const moduleName of CORE_MODULES.map(([name]) => name)) {
        if (!boundary.runtimeClosure?.includes(moduleName)) {
          fail(`dependencyBoundary.runtimeClosure is missing ${moduleName}`);
        }
      }
      for (const forbidden of FORBIDDEN_SKIA_MODULES) {
        if (!boundary.forbiddenRuntimeDependencies?.includes(forbidden)) {
          fail(
            `dependencyBoundary.forbiddenRuntimeDependencies is missing ${forbidden}`,
          );
        }
        if (boundary.runtimeClosure?.includes(forbidden)) {
          fail(
            `dependencyBoundary.runtimeClosure must not include ${forbidden}`,
          );
        }
      }
      for (const optional of OPTIONAL_SKIA_DIRECTORIES) {
        if (!boundary.optionalSkiaDirectories?.includes(optional)) {
          fail(`dependencyBoundary.optionalSkiaDirectories is missing ${optional}`);
        }
      }
    }
  }

  if (Array.isArray(release?.modules)) {
    for (const entry of release.modules) {
      if (!entry.directory) continue;
      const manifest = moduleManifest(root, entry.directory);
      if (manifest.error) continue;
      for (const [name, version] of findMouiRegistryPins(manifest.text)) {
        if (version !== MOUI_REGISTRY_VERSION) {
          fail(
            `${entry.directory}/moon.mod pins ${name}@${version}, expected ${name}@${MOUI_REGISTRY_VERSION}`,
          );
        }
      }
    }
  }

  for (const [expectedName, expectedVersion] of CANDIDATE_MODULES) {
    const entry = release?.modules?.find(module => module.name === expectedName);
    if (!entry) {
      fail(`release catalog is missing core module ${expectedName}`);
      continue;
    }
    if (entry.version !== expectedVersion) {
      fail(
        `release catalog core module ${expectedName} version is ${entry.version}, expected ${expectedVersion}`,
      );
    }
    const manifest = moduleManifest(root, entry.directory);
    if (manifest.error) {
      fail(manifest.error);
      continue;
    }
    if (manifest.name !== expectedName) {
      fail(`${entry.directory}/moon.mod name changed: ${manifest.name}`);
    }
    if (manifest.version !== expectedVersion) {
      fail(`${expectedName} version is ${manifest.version}, expected ${expectedVersion}`);
    }
    const baseImport = `"wzzc-dev/moui@${MOUI_REGISTRY_VERSION}"`;
    if (expectedName === "wzzc-dev/moui_sun_renderer") {
      if (!manifest.text.includes(baseImport)) {
        fail(`moui_sun_renderer must keep ${baseImport}`);
      }
      const expectedCoreVersion = CANDIDATE_MODULES.find(
        ([name]) => name === "wzzc-dev/moui_sun",
      )?.[1];
      const corePins = findSunCorePins(manifest.text);
      if (
        corePins.length !== 1 ||
        corePins[0][1] !== expectedCoreVersion
      ) {
        fail(
          `moui_sun_renderer must pin exactly wzzc-dev/moui_sun@${expectedCoreVersion}`,
        );
      }
      for (const stale of [
        `"wzzc-dev/moui@0.10.7"`,
        `"wzzc-dev/moui_skia@0.10.7"`,
        `"wzzc-dev/moui_skia_renderer@0.10.7"`,
      ]) {
        if (manifest.text.includes(stale)) {
          fail(`moui_sun_renderer must not keep ${stale}`);
        }
      }
    }
  }

  for (const violation of findForbiddenProductionDependencies(root)) {
    fail(
      `Skia is a runtime/default dependency outside the optional benchmark or parity package: ${violation}`,
    );
  }
  for (const error of validateHostTargets(root).errors) {
    fail(error);
  }
  const runtimeRoots = Array.isArray(release?.dependencyBoundary?.runtimeClosure)
    ? release.dependencyBoundary.runtimeClosure
    : [];
  for (const violation of findForbiddenRuntimeClosure(root, runtimeRoots)) {
    fail(`production runtime closure resolves to Skia: ${violation}`);
  }

  const capabilitiesPath = join(root, "checks/capabilities.json");
  if (!existsSync(capabilitiesPath)) {
    fail("checks/capabilities.json is missing");
  } else {
    try {
      const capabilities = JSON.parse(readFileSync(capabilitiesPath, "utf8"));
      if (capabilities.schemaVersion !== 1) {
        fail("capability catalog schemaVersion must be 1");
      }
      if (capabilities.provider !== "sun-raster") {
        fail("capability catalog provider must be sun-raster");
      }
      if (capabilities.backend !== "SunRasterNative") {
        fail("capability catalog backend must be SunRasterNative");
      }
      const entries = capabilities.features ?? [];
      if (entries.length !== EXPECTED_CAPABILITIES.length) {
        fail(
          `capability catalog has ${entries.length} features, expected ${EXPECTED_CAPABILITIES.length}`,
        );
      }
      const seen = new Set();
      for (const entry of entries) {
        if (seen.has(entry.feature)) {
          fail(`capability catalog has duplicate feature: ${entry.feature}`);
        }
        seen.add(entry.feature);
        const expected = EXPECTED_CAPABILITIES.find(([name]) => name === entry.feature);
        if (!expected) {
          fail(`capability catalog has unknown feature: ${entry.feature}`);
        } else if (entry.status !== expected[1]) {
          fail(
            `capability ${entry.feature} is ${entry.status}, expected ${expected[1]}`,
          );
        }
      }
      for (const [feature] of EXPECTED_CAPABILITIES) {
        if (!seen.has(feature)) {
          fail(`capability catalog is missing feature: ${feature}`);
        }
      }
    } catch (error) {
      fail(`checks/capabilities.json is not valid JSON: ${error.message}`);
    }
  }

  const workflows = join(root, ".github/workflows");
  if (existsSync(workflows)) {
    for (const file of readdirSync(workflows).filter(name => name.endsWith(".yml") || name.endsWith(".yaml"))) {
      const text = readFileSync(join(workflows, file), "utf8");
      if (FORBIDDEN_RELEASE_COMMAND_PATTERN.test(text)) {
        fail(
          `${file} must not invoke moon publish, mooncake, git tag, or gh release in Stage 2`,
        );
      }
    }
  }

  return { errors, warnings, release };
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const { errors, warnings } = validateRepo();
  for (const warning of warnings) console.warn(`warning: ${warning}`);
  if (errors.length > 0) {
    console.error("release closure: FAIL");
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  console.log("release closure: PASS");
}
