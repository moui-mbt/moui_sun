#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

export const ACCESSIBILITY_BUILD_KIND =
  "moui-sun-harmonyos-accessibility-build";
export const ACCESSIBILITY_BUILD_BOUNDARY =
  "harmonyos-source-only-ohos-accessibility-compile-not-runtime-arkui-not-physical-device-L3";
export const ACCESSIBILITY_BUILD_ROUTE =
  "scripts/harmonyos/build-accessibility.sh";
export const ACCESSIBILITY_ADAPTER =
  "moui_sun_renderer/accessibility/harmonyos/native/harmonyos_arkui_accessibility.cpp";
export const ACCESSIBILITY_PORTABLE_FALLBACK =
  "moui_sun_renderer/accessibility/harmonyos/native/sun_harmonyos_accessibility_unavailable.c";

const ALLOWED_STATUSES = ["source-compiled", "source-linked", "skipped"];
const REQUIRED_FALSE_CLAIM_FLAGS = [
  "runtimeObserved",
  "arkuiRuntimeObserved",
  "screenReaderObserved",
  "physicalDeviceL3Observed",
  "harmonyosParityClaimed",
  "runtimePassClaimed",
  "gatePassClaimed",
  "superiorityClaimed",
];
const REQUIRED_OBJECT_BASENAMES = [
  "harmonyos_arkui_accessibility.o",
  "sun_harmonyos_accessibility_unavailable.o",
];

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function requireCondition(errors, condition, message) {
  if (!condition) {
    errors.push(message);
  }
}

function resolveArtifactPath(value, repoRoot) {
  if (!nonEmptyString(value)) {
    return null;
  }
  return path.isAbsolute(value) ? value : path.resolve(repoRoot, value);
}

function checkArtifactFile(errors, value, label, repoRoot) {
  const resolved = resolveArtifactPath(value, repoRoot);
  requireCondition(errors, resolved !== null, `${label} is required`);
  if (resolved === null) {
    return;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    errors.push(`${label} artifact is missing: ${value}`);
    return;
  }
  if (fs.statSync(resolved).size <= 0) {
    errors.push(`${label} artifact is empty: ${value}`);
  }
}

export function validateAccessibilityBuildReport(report, options = {}) {
  const errors = [];
  const repoRoot = options.repoRoot ?? process.cwd();
  const checkArtifacts = options.checkArtifacts ?? true;
  const status =
    report && typeof report.status === "string" ? report.status : "unknown";

  if (!report || typeof report !== "object" || Array.isArray(report)) {
    return {
      valid: false,
      status: "unknown",
      errors: ["build report must be a JSON object"],
    };
  }

  requireCondition(
    errors,
    report.schemaVersion === 1,
    "schemaVersion must be 1",
  );
  requireCondition(
    errors,
    report.kind === ACCESSIBILITY_BUILD_KIND,
    `kind must be ${ACCESSIBILITY_BUILD_KIND}`,
  );
  requireCondition(
    errors,
    ALLOWED_STATUSES.includes(report.status),
    `status must be source-compiled, source-linked, or skipped; got ${String(report.status)}`,
  );
  requireCondition(
    errors,
    report.sourceOnly === true,
    "sourceOnly must be true",
  );
  for (const flag of REQUIRED_FALSE_CLAIM_FLAGS) {
    requireCondition(
      errors,
      report[flag] === false,
      `${flag} must be false for source-only HarmonyOS accessibility evidence`,
    );
  }
  requireCondition(
    errors,
    report.evidenceBoundary === ACCESSIBILITY_BUILD_BOUNDARY,
    `evidenceBoundary must be ${ACCESSIBILITY_BUILD_BOUNDARY}`,
  );
  requireCondition(
    errors,
    report.route === ACCESSIBILITY_BUILD_ROUTE,
    `route must be ${ACCESSIBILITY_BUILD_ROUTE}`,
  );
  requireCondition(
    errors,
    report.adapter === ACCESSIBILITY_ADAPTER,
    `adapter must be ${ACCESSIBILITY_ADAPTER}`,
  );
  requireCondition(
    errors,
    report.portableFallback === ACCESSIBILITY_PORTABLE_FALLBACK,
    `portableFallback must be ${ACCESSIBILITY_PORTABLE_FALLBACK}`,
  );
  requireCondition(
    errors,
    nonEmptyString(report.target),
    "target must be a non-empty Android/OHOS target triple",
  );
  requireCondition(
    errors,
    Number.isInteger(report.apiLevel) && report.apiLevel >= 15,
    "apiLevel must be an integer >= 15",
  );
  requireCondition(
    errors,
    nonEmptyString(report.reason),
    "reason must be a non-empty string",
  );
  requireCondition(
    errors,
    typeof report.compiled === "boolean" && typeof report.linked === "boolean",
    "compiled and linked must be boolean",
  );
  requireCondition(
    errors,
    Array.isArray(report.headers) &&
      report.headers.every(value => typeof value === "string"),
    "headers must be an array of strings",
  );
  requireCondition(
    errors,
    Array.isArray(report.includeRoots) &&
      report.includeRoots.every(value => typeof value === "string"),
    "includeRoots must be an array of strings",
  );
  requireCondition(
    errors,
    Array.isArray(report.objects) &&
      report.objects.every(value => nonEmptyString(value)),
    "objects must be an array of non-empty artifact paths",
  );

  if (report.status === "skipped") {
    requireCondition(
      errors,
      report.compiled === false && report.linked === false,
      "skipped report must set compiled=false and linked=false",
    );
    requireCondition(
      errors,
      String(report.reason).startsWith("SKIP:"),
      "skipped report reason must start with an explicit SKIP:",
    );
    requireCondition(
      errors,
      Array.isArray(report.objects) && report.objects.length === 0,
      "skipped report must not fabricate object artifacts",
    );
    requireCondition(
      errors,
      report.moonBitArchive === null || report.moonBitArchive === undefined,
      "skipped report must not name a MoonBit OHOS archive",
    );
    requireCondition(
      errors,
      report.sharedLibrary === null || report.sharedLibrary === undefined,
      "skipped report must not name a shared library",
    );
    requireCondition(
      errors,
      report.headers.length === 0,
      "skipped report must not claim discovered OHOS headers",
    );
    return {
      valid: errors.length === 0,
      status,
      errors,
    };
  }

  requireCondition(
    errors,
    !String(report.reason).startsWith("SKIP:"),
    "compiled/linked report must not carry a SKIP: reason",
  );
  const headerValues = Array.isArray(report.headers) ? report.headers : [];
  requireCondition(
    errors,
    headerValues.some(value =>
      value.endsWith("native_interface_accessibility.h"),
    ),
    "compiled/linked report must name native_interface_accessibility.h",
  );
  requireCondition(
    errors,
    headerValues.some(value =>
      value.endsWith("native_interface_xcomponent.h"),
    ),
    "compiled/linked report must name native_interface_xcomponent.h",
  );
  requireCondition(
    errors,
    Array.isArray(report.includeRoots) &&
      report.includeRoots.length > 0 &&
      report.includeRoots.every(nonEmptyString),
    "compiled/linked report must include at least one OHOS header include root",
  );
  requireCondition(
    errors,
    nonEmptyString(report.sysroot),
    "compiled/linked report must name the OHOS sysroot",
  );
  requireCondition(
    errors,
    report.compiled === true,
    "compiled/linked report must set compiled=true",
  );

  const objectValues = Array.isArray(report.objects) ? report.objects : [];
  requireCondition(
    errors,
    REQUIRED_OBJECT_BASENAMES.every(name =>
      objectValues.some(value => path.basename(value) === name),
    ),
    "compiled/linked report must include the ArkUI adapter and portable fallback object artifacts",
  );
  if (checkArtifacts) {
    for (let index = 0; index < objectValues.length; index++) {
      checkArtifactFile(
        errors,
        objectValues[index],
        `objects[${index}]`,
        repoRoot,
      );
    }
  }

  if (report.status === "source-compiled") {
    requireCondition(
      errors,
      report.linked === false,
      "source-compiled report must set linked=false",
    );
    requireCondition(
      errors,
      report.sharedLibrary === null || report.sharedLibrary === undefined,
      "source-compiled report must not name a shared library",
    );
    requireCondition(
      errors,
      report.moonBitArchive === null || report.moonBitArchive === undefined,
      "source-compiled report must not name a MoonBit OHOS archive",
    );
  } else if (report.status === "source-linked") {
    requireCondition(
      errors,
      report.linked === true,
      "source-linked report must set linked=true",
    );
    requireCondition(
      errors,
      nonEmptyString(report.moonBitArchive),
      "source-linked report must name the supplied MoonBit OHOS archive",
    );
    requireCondition(
      errors,
      nonEmptyString(report.sharedLibrary),
      "source-linked report must name the linked shared library",
    );
    if (checkArtifacts) {
      checkArtifactFile(
        errors,
        report.sharedLibrary,
        "sharedLibrary",
        repoRoot,
      );
      checkArtifactFile(
        errors,
        report.moonBitArchive,
        "moonBitArchive",
        repoRoot,
      );
    }
  }

  return {
    valid: errors.length === 0,
    status,
    errors,
  };
}

function readJson(file) {
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    throw new Error(`report file is missing: ${file}`);
  }
  let text = fs.readFileSync(file, "utf8");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`malformed JSON in ${file}: ${error.message}`);
  }
}

function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error(
      "usage: validate-accessibility-build.mjs <artifacts/harmonyos/accessibility-build.json>",
    );
    process.exit(2);
  }
  const file = path.resolve(args[0]);
  try {
    const report = readJson(file);
    const result = validateAccessibilityBuildReport(report, {
      repoRoot: process.cwd(),
      checkArtifacts: true,
    });
    if (!result.valid) {
      console.error(
        `invalid HarmonyOS accessibility build report: ${result.errors.join("; ")}`,
      );
      process.exit(1);
    }
    console.log(
      `valid HarmonyOS accessibility build report: ${file} (${result.status})`,
    );
  } catch (error) {
    console.error(
      `invalid HarmonyOS accessibility build report: ${error.message}`,
    );
    process.exit(1);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main();
}
