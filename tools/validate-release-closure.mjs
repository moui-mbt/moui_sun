#!/usr/bin/env node

// Fail-closed release and capability validation for the external Sun lab.
// The MoonBit test in tools/capabilities checks the implementation against the
// same catalog; this script checks the repository-owned metadata and closure.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const CORE_MODULES = [
  ["wzzc-dev/moui_sun", "0.10.7"],
  ["wzzc-dev/moui_sun_renderer", "0.10.7"],
];

export const REQUIRED_WORK_MEMBERS = [
  "./moui_sun",
  "./moui_sun_renderer",
  "./examples/showcase",
  "./examples/chrome_demo",
  "./benchmarks/performance_budget",
  "./tests",
  "./tools",
  "../MoUI/moui",
  "../MoUI/moui_skia",
  "../MoUI/moui_skia_renderer",
  "../MoUI/examples/showcase",
  "../MoUI/examples/chrome_demo",
  "../MoUI/examples/excel",
];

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

export function moduleManifest(root, directory) {
  const path = join(root, directory, "moon.mod");
  if (!existsSync(path)) return { error: `missing module manifest: ${path}` };
  const text = readFileSync(path, "utf8");
  const name = text.match(/^name\s*=\s*"([^"]+)"/m)?.[1];
  const version = text.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
  if (!name || !version) {
    return { error: `${path} is missing a name or version` };
  }
  return { path, text, name, version };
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
    if (!Array.isArray(release.modules) || release.modules.length === 0) {
      fail("release catalog has no modules");
    } else {
      const names = new Set();
      for (const entry of release.modules) {
        if (!entry.name || !entry.directory) {
          fail("release catalog entry is missing a name or directory");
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
        }
      }
    }
    if (!release.baseDependency) {
      fail("release catalog is missing baseDependency");
    } else {
      if (release.baseDependency.name !== "wzzc-dev/moui") {
        fail("baseDependency must be wzzc-dev/moui");
      }
      if (release.baseDependency.version !== "0.10.7") {
        fail("baseDependency version must stay at 0.10.7");
      }
      if (
        release.baseDependency.pinnedCommit !==
        "47f71a7416b986ee7f5413a82f92ee6c88c28a1b"
      ) {
        fail("baseDependency pinnedCommit must be 47f71a741");
      }
    }
  }

  for (const [expectedName, expectedVersion] of CORE_MODULES) {
    const entry = release?.modules?.find(module => module.name === expectedName);
    if (!entry) {
      fail(`release catalog is missing core module ${expectedName}`);
      continue;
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
    const baseImport = `"wzzc-dev/moui@${expectedVersion}"`;
    if (
      expectedName === "wzzc-dev/moui_sun_renderer" &&
      !manifest.text.includes(baseImport)
    ) {
      fail(`moui_sun_renderer must keep ${baseImport}`);
    }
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
      if (/\bmoon\s+publish\b/.test(text)) {
        fail(`${file} must not contain a moon publish step in Stage 2`);
      }
      if (/\bgit\s+tag\b/.test(text)) {
        fail(`${file} must not create release tags in Stage 2`);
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
