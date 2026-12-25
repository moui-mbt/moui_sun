#!/usr/bin/env node

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const EXPECTED_MOUI_PIN = "47f71a7416b986ee7f5413a82f92ee6c88c28a1b";
export const EXPECTED_MODULE_NAME = "wzzc-dev/moui";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const DEFAULT_SIBLING_PATH = resolve(REPO_ROOT, "..", "MoUI");

function parseMoonWorkMembers(text) {
  const match = text.match(/members\s*=\s*\[([\s\S]*?)\]/);
  if (!match) return [];
  return [...match[1].matchAll(/"([^"]+)"/g)].map(entry => entry[1]);
}

function parseModuleField(text, field) {
  const match = text.match(
    new RegExp(`\\b${field}\\s*=\\s*"([^"]*)"`, "m"),
  );
  return match?.[1] ?? null;
}

function gitUsable(siblingPath, spawnSyncImpl) {
  const result = spawnSyncImpl("git", [
    "-C",
    siblingPath,
    "rev-parse",
    "--is-inside-work-tree",
  ], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return !result.error && result.status === 0 && result.stdout.trim() === "true";
}

function pinnedObjectExists(siblingPath, expectedPin, spawnSyncImpl) {
  const result = spawnSyncImpl("git", [
    "-C",
    siblingPath,
    "cat-file",
    "-t",
    expectedPin,
  ], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.error || result.status !== 0) return null;
  const objectType = result.stdout.trim();
  return objectType === "commit";
}

function remediationLines(siblingPath, expectedPin, pinnedObjectPresent, drift) {
  if (pinnedObjectPresent === true) {
    return [
      drift
        ? `Remediation: the pinned commit object is present. To adopt this historical baseline manually, inspect or check out ${expectedPin} in ${siblingPath}; this script never checks out, fetches, or mutates the sibling.`
        : `Remediation: the pinned commit object is present for read-only diagnostics; this script never checks out, fetches, or mutates the sibling.`,
    ];
  }
  if (pinnedObjectPresent === false) {
    return [
      `Remediation: the pinned commit object is absent from the sibling Git object database. Fetch ${expectedPin} into ${siblingPath} manually before using this baseline; this script never fetches, checks out, or mutates the sibling.`,
    ];
  }
  return [
    `Remediation: verify that ${siblingPath} is a usable Git checkout containing the pinned commit ${expectedPin}; this script never fetches, checks out, or mutates the sibling.`,
  ];
}

function identityFailure(siblingPath, moonWorkPath, modulePath) {
  if (!existsSync(moonWorkPath)) {
    return {
      code: "incomplete",
      message: "incomplete sibling checkout: root moon.work is missing",
    };
  }
  let moonWork;
  try {
    moonWork = readFileSync(moonWorkPath, "utf8");
  } catch (error) {
    return {
      code: "incomplete",
      message: `incomplete sibling checkout: root moon.work is unreadable (${error.message})`,
    };
  }
  if (!parseMoonWorkMembers(moonWork).includes("./moui")) {
    return {
      code: "incomplete",
      message: "incomplete sibling checkout: root moon.work does not include ./moui",
    };
  }
  if (!existsSync(modulePath)) {
    return {
      code: "incomplete",
      message: "incomplete sibling checkout: moui/moon.mod is missing",
    };
  }
  let moduleManifest;
  try {
    moduleManifest = readFileSync(modulePath, "utf8");
  } catch (error) {
    return {
      code: "incomplete",
      message: `incomplete sibling checkout: moui/moon.mod is unreadable (${error.message})`,
    };
  }
  const moduleName = parseModuleField(moduleManifest, "name");
  if (!moduleName) {
    return {
      code: "incomplete",
      message: "incomplete sibling checkout: moui/moon.mod has no name field",
    };
  }
  if (moduleName !== EXPECTED_MODULE_NAME) {
    return {
      code: "wrong-identity",
      message: `wrong module identity: moui/moon.mod declares ${moduleName}, expected ${EXPECTED_MODULE_NAME}`,
      moduleName,
      version: parseModuleField(moduleManifest, "version"),
    };
  }
  return {
    code: "ok",
    moduleName,
    version: parseModuleField(moduleManifest, "version"),
  };
}

export function checkSiblingBaseline({
  siblingPath = DEFAULT_SIBLING_PATH,
  requirePinned = false,
  expectedPin = EXPECTED_MOUI_PIN,
  spawnSyncImpl = spawnSync,
} = {}) {
  const resolvedSiblingPath = resolve(siblingPath);
  const moonWorkPath = resolve(resolvedSiblingPath, "moon.work");
  const modulePath = resolve(resolvedSiblingPath, "moui", "moon.mod");
  const lines = [
    "Sibling MoUI baseline diagnostic (read-only)",
    `Sibling path: ${resolvedSiblingPath}`,
    `Expected pinned commit: ${expectedPin}`,
    `Authority: published registry dependency wzzc-dev/moui@0.11.3; this sibling check is not a Sun build/runtime dependency.`,
  ];

  if (
    !existsSync(resolvedSiblingPath) ||
    !statSync(resolvedSiblingPath).isDirectory()
  ) {
    const detail = existsSync(resolvedSiblingPath)
      ? "sibling path is not a directory"
      : "sibling directory is missing";
    lines.push(
      `Result: FAIL (${detail})`,
      "Pinned commit object present: unavailable (not a usable Git checkout)",
      `Remediation: clone wzzc-dev/MoUI at ${resolvedSiblingPath} for local historical diagnostics, or pass --sibling <path>; the default clean-clone and CI flow does not require this checkout.`,
    );
    return { exitCode: 1, status: "failure", lines, observedHead: null };
  }

  if (!gitUsable(resolvedSiblingPath, spawnSyncImpl)) {
    lines.push(
      "Result: FAIL (sibling is unusable or is not a Git checkout)",
      "Pinned commit object present: unavailable (not a usable Git checkout)",
      `Remediation: ensure ${resolvedSiblingPath} is a working Git clone of wzzc-dev/MoUI, or pass --sibling <path>; this script never initializes, fetches, checks out, or mutates the sibling.`,
    );
    return { exitCode: 1, status: "failure", lines, observedHead: null };
  }

  const objectPresent = pinnedObjectExists(
    resolvedSiblingPath,
    expectedPin,
    spawnSyncImpl,
  );
  const headResult = spawnSyncImpl("git", [
    "-C",
    resolvedSiblingPath,
    "rev-parse",
    "HEAD",
  ], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (headResult.error || headResult.status !== 0) {
    lines.push(
      "Result: FAIL (sibling Git HEAD is unreadable)",
      `Pinned commit object present: ${
        objectPresent === null ? "unavailable" : objectPresent ? "yes" : "no"
      }`,
      ...remediationLines(
        resolvedSiblingPath,
        expectedPin,
        objectPresent,
        false,
      ),
    );
    return { exitCode: 1, status: "failure", lines, observedHead: null };
  }

  const observedHead = headResult.stdout.trim();
  lines.push(`Observed HEAD: ${observedHead}`);
  lines.push(
    `Pinned commit object present in sibling Git object database: ${
      objectPresent === null ? "unknown" : objectPresent ? "yes" : "no"
    }`,
  );

  const identity = identityFailure(
    resolvedSiblingPath,
    moonWorkPath,
    modulePath,
  );
  if (identity.code !== "ok") {
    lines.push(`Result: FAIL (${identity.message})`);
    lines.push(`Pinned commit object present: ${
      objectPresent === null ? "unavailable" : objectPresent ? "yes" : "no"
    }`);
    lines.push(...remediationLines(
      resolvedSiblingPath,
      expectedPin,
      objectPresent,
      observedHead !== expectedPin,
    ));
    return {
      exitCode: 1,
      status: "failure",
      lines,
      observedHead,
      identity,
    };
  }

  lines.push(
    `Module identity: ./moui -> ${identity.moduleName} (observed version ${
      identity.version ?? "unknown"
    })`,
  );

  if (observedHead === expectedPin) {
    lines.push(
      `Result: PASS (sibling HEAD matches the historical baseline pin${
        requirePinned ? " in strict mode" : ""
      })`,
    );
    return {
      exitCode: 0,
      status: "pinned",
      lines,
      observedHead,
      identity,
    };
  }

  if (requirePinned) {
    lines.push(
      "Result: FAIL (--require-pinned: sibling HEAD differs from the historical baseline pin)",
      ...remediationLines(
        resolvedSiblingPath,
        expectedPin,
        objectPresent,
        true,
      ),
    );
    return {
      exitCode: 1,
      status: "drift-failure",
      lines,
      observedHead,
      identity,
    };
  }

  lines.push(
    "Result: WARNING (sibling HEAD drift; non-strict diagnostics continue)",
    "Drift is only a warning without --require-pinned. Run node scripts/check-sibling-mo-ui.mjs --require-pinned before any sibling-based blocking comparison.",
    ...remediationLines(
      resolvedSiblingPath,
      expectedPin,
      objectPresent,
      true,
    ),
  );
  return {
    exitCode: 0,
    status: "drift-warning",
    lines,
    observedHead,
    identity,
  };
}

function parseArgs(argv) {
  let siblingPath = DEFAULT_SIBLING_PATH;
  let requirePinned = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--require-pinned") {
      requirePinned = true;
    } else if (argument === "--sibling") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error("--sibling requires a path argument");
      }
      siblingPath = value;
      index += 1;
    } else if (argument.startsWith("--sibling=")) {
      const value = argument.slice("--sibling=".length);
      if (!value) throw new Error("--sibling requires a path argument");
      siblingPath = value;
    } else if (argument === "--help" || argument === "-h") {
      return { help: true };
    } else {
      throw new Error(`unknown argument: ${argument}`);
    }
  }
  return { siblingPath, requirePinned };
}

const USAGE =
  "Usage: node scripts/check-sibling-mo-ui.mjs [--sibling <path>] [--require-pinned]";

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`FAIL: ${error.message}`);
    console.error(USAGE);
    process.exit(2);
  }
  if (args.help) {
    console.log(USAGE);
    process.exit(0);
  }
  const result = checkSiblingBaseline(args);
  console.log(result.lines.join("\n"));
  process.exit(result.exitCode);
}
