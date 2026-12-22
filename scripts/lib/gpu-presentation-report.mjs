// Strict validator for the internal GPU native-window presentation report.
// It accepts only deterministic schema v1 output and never treats virtual or
// headless presentation as physical-desktop L3 or physical GPU evidence.

const BACKENDS = new Map([
  ["vulkan", { display: "Vulkan", boundary: "xvfb-llvmpipe-virtual-window-not-physical-desktop-L3" }],
  ["gles", { display: "GLES", boundary: "xvfb-llvmpipe-virtual-window-not-physical-desktop-L3" }],
  ["d3d12", { display: "D3D12", boundary: "hidden-hwnd-warp-not-physical-desktop-L3" }],
]);

const ALLOWED_BOUNDARIES = new Set([
  "xvfb-llvmpipe-virtual-window-not-physical-desktop-L3",
  "hidden-hwnd-warp-not-physical-desktop-L3",
  "compile-only-no-runtime-evidence",
  "unavailable-no-runtime-evidence",
]);

const ALLOWED_STATUSES = new Set([
  "passed",
  "skipped",
  "compile-only",
  "incomplete",
]);

const REPORT_KEYS = [
  "schemaVersion",
  "kind",
  "status",
  "backend",
  "evidenceBoundary",
  "compileRoute",
  "driver",
  "window",
  "font",
  "framesPresented",
  "readbackChecksum",
  "repeatChecksum",
  "repeatStable",
  "pixelsIdentical",
  "fallback",
  "skipReason",
  "failureReason",
];

const DRIVER_KEYS = [
  "driverName",
  "driverVersion",
  "adapterName",
  "adapterKind",
  "apiVersion",
];

const WINDOW_KEYS = [
  "backend",
  "logicalWidth",
  "logicalHeight",
  "scaleFactor",
  "swapchainFormat",
];

const FONT_KEYS = ["exercised", "mode"];
const FALLBACK_KEYS = ["active", "count"];

const U64_MAX = (1n << 64n) - 1n;

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function exactKeys(object, expected, path, errors) {
  if (!isPlainObject(object)) {
    errors.push(`${path} must be a JSON object`);
    return false;
  }
  const actual = Object.keys(object);
  for (const key of expected) {
    if (!actual.includes(key)) {
      errors.push(`${path} is missing ${key}`);
    }
  }
  for (const key of actual) {
    if (!expected.includes(key)) {
      errors.push(`${path} has unexpected field ${key}`);
    }
  }
  return true;
}

function validateChecksum(value, path, errors) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) {
    errors.push(`${path} must be a UInt64 decimal string`);
    return null;
  }
  let parsed;
  try {
    parsed = BigInt(value);
  } catch {
    errors.push(`${path} is not a valid UInt64`);
    return null;
  }
  if (parsed < 0n || parsed > U64_MAX) {
    errors.push(`${path} is outside the UInt64 range`);
    return null;
  }
  return parsed.toString();
}

function hasPhysicalClaim(value) {
  if (typeof value === "string") {
    const withoutNegatedBoundary = value.replace(
      /not[- ]physical[- ]desktop[- ]L3/gi,
      "",
    );
    return (
      /\bphysical[- ]desktop[- ]L3\b/i.test(withoutNegatedBoundary) ||
      /\bphysical\s+L3\b/i.test(withoutNegatedBoundary) ||
      /\bphysical\s+(?:GPU\s+)?hardware\b/i.test(withoutNegatedBoundary)
    );
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasPhysicalClaim(item));
  }
  if (isPlainObject(value)) {
    return Object.values(value).some((item) => hasPhysicalClaim(item));
  }
  return false;
}

function physicalClaimPaths(value, path, found) {
  if (typeof value === "string") {
    if (hasPhysicalClaim(value)) {
      found.push(path);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => physicalClaimPaths(item, `${path}[${index}]`, found));
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      physicalClaimPaths(item, path ? `${path}.${key}` : key, found);
    }
  }
}

function validateDriver(driver, backend, errors) {
  if (!exactKeys(driver, DRIVER_KEYS, "driver", errors)) {
    return;
  }
  for (const key of DRIVER_KEYS) {
    if (!nonEmptyString(driver[key])) {
      errors.push(`driver.${key} must be a non-empty string`);
    }
  }
  if (!nonEmptyString(driver.adapterKind)) {
    return;
  }
  if (backend === "vulkan" || backend === "gles") {
    const softwareText =
      `${driver.driverName ?? ""} ${driver.adapterName ?? ""}`.toLowerCase();
    const kindText = String(driver.adapterKind).toLowerCase();
    if (
      !softwareText.includes("llvmpipe") &&
      !softwareText.includes("lavapipe")
    ) {
      errors.push(
        "virtual Xvfb passed report must identify llvmpipe/lavapipe software rendering",
      );
    }
    if (
      !kindText.includes("software") &&
      !kindText.includes("cpu") &&
      !kindText.includes("llvmpipe") &&
      !kindText.includes("lavapipe")
    ) {
      errors.push(
        "virtual Xvfb passed report driver.adapterKind must be software/cpu",
      );
    }
  } else if (backend === "d3d12") {
    const kindText = driver.adapterKind.toLowerCase();
    const adapterText =
      `${driver.driverName ?? ""} ${driver.adapterName ?? ""}`.toLowerCase();
    if (!kindText.includes("warp")) {
      errors.push("hidden HWND passed report must report adapterKind warp");
    }
    if (
      !adapterText.includes("warp") &&
      !adapterText.includes("basic render driver") &&
      !adapterText.includes("microsoft")
    ) {
      errors.push(
        "hidden HWND passed report must identify the WARP/Basic Render Driver adapter",
      );
    }
  }
}

function validateWindow(window, backend, errors) {
  if (!exactKeys(window, WINDOW_KEYS, "window", errors)) {
    return;
  }
  if (!nonEmptyString(window.backend)) {
    errors.push("window.backend must be a non-empty string");
  } else {
    const expected = {
      vulkan: new Set(["x11-window", "x11-xcb-window"]),
      gles: new Set(["x11-egl-window"]),
      d3d12: new Set(["hidden-win32-hwnd"]),
    }[backend];
    if (expected && !expected.has(window.backend)) {
      errors.push(
        `window.backend for ${backend} must be one of ${[...expected].join(", ")}`,
      );
    }
  }
  for (const key of ["logicalWidth", "logicalHeight"]) {
    if (!Number.isInteger(window[key]) || window[key] <= 0) {
      errors.push(`window.${key} must be a positive integer`);
    }
  }
  if (
    typeof window.scaleFactor !== "number" ||
    !Number.isFinite(window.scaleFactor) ||
    window.scaleFactor <= 0
  ) {
    errors.push("window.scaleFactor must be a positive finite number");
  }
  if (!nonEmptyString(window.swapchainFormat)) {
    errors.push("window.swapchainFormat must be a non-empty string");
  } else {
    const expected = {
      vulkan: "bgra8-unorm-swizzle-rgba8",
      gles: "egl-window-rgba8",
      d3d12: "dxgi-bgra8-unorm",
    }[backend];
    if (expected && window.swapchainFormat !== expected) {
      errors.push(
        `window.swapchainFormat for ${backend} must be ${expected}`,
      );
    }
  }
}

function validateFont(font, errors) {
  if (!exactKeys(font, FONT_KEYS, "font", errors)) {
    return;
  }
  if (typeof font.exercised !== "boolean") {
    errors.push("font.exercised must be boolean");
  } else if (font.exercised !== false) {
    errors.push(
      "passed presentation subset cannot claim font/text exercising",
    );
  }
  if (!nonEmptyString(font.mode)) {
    errors.push("font.mode must be a non-empty string");
  } else if (font.mode !== "visual-subset-only-no-text-shaping") {
    errors.push(
      "font.mode must be visual-subset-only-no-text-shaping for the proven subset",
    );
  }
}

function validateFallback(fallback, errors) {
  if (!exactKeys(fallback, FALLBACK_KEYS, "fallback", errors)) {
    return;
  }
  if (typeof fallback.active !== "boolean") {
    errors.push("fallback.active must be boolean");
  } else if (fallback.active !== false) {
    errors.push("fallback.active must be false for a passed GPU proof");
  }
  if (!Number.isInteger(fallback.count) || fallback.count < 0) {
    errors.push("fallback.count must be a non-negative integer");
  } else if (fallback.count !== 0) {
    errors.push("passed GPU proof must report fallback.count 0");
  }
}

function validateReason(reason, path, errors) {
  if (!nonEmptyString(reason)) {
    errors.push(`${path} must include an explicit non-empty reason`);
    return;
  }
  if (
    !/^(?:SKIP:\s*)?(?:loader-missing|icd-missing|surface-unavailable|swapchain-unsupported|present-failed|acquire-timeout|resize-needed|readback-failed|init-failed|invalid-target|xvfb-missing|display-missing):/.test(
      reason.trim(),
    )
  ) {
    errors.push(`${path} must carry a typed SKIP/failure reason`);
  }
}

/**
 * Validate a presentation report object against schema v1.
 * Returns an array of diagnostic strings; an empty array means valid.
 */
export function validatePresentationReport(report, options = {}) {
  const errors = [];
  if (!exactKeys(report, REPORT_KEYS, "report", errors)) {
    return errors;
  }
  if (report.schemaVersion !== 1) {
    errors.push("report.schemaVersion must be 1");
  }
  if (report.kind !== "moui-sun-gpu-presentation") {
    errors.push("report.kind must be moui-sun-gpu-presentation");
  }
  if (!ALLOWED_STATUSES.has(report.status)) {
    errors.push(
      "report.status must be passed, skipped, compile-only, or incomplete",
    );
  }
  if (!BACKENDS.has(report.backend)) {
    errors.push("report.backend must be vulkan, gles, or d3d12");
  } else if (
    options.expectedBackend &&
    report.backend !== options.expectedBackend
  ) {
    errors.push(
      `report.backend ${report.backend} does not match expected ${options.expectedBackend}`,
    );
  }
  if (!ALLOWED_BOUNDARIES.has(report.evidenceBoundary)) {
    errors.push(
      "report.evidenceBoundary must be a typed virtual/compile/unavailable label",
    );
  }
  if (typeof report.compileRoute !== "boolean") {
    errors.push("report.compileRoute must be boolean");
  }
  if (
    !Number.isInteger(report.framesPresented) ||
    report.framesPresented < 0
  ) {
    errors.push("report.framesPresented must be a non-negative integer");
  }
  if (
    typeof report.repeatStable !== "boolean" ||
    typeof report.pixelsIdentical !== "boolean"
  ) {
    errors.push("report.repeatStable and pixelsIdentical must be boolean");
  }
  for (const key of ["skipReason", "failureReason"]) {
    if (report[key] !== null && typeof report[key] !== "string") {
      errors.push(`report.${key} must be string or null`);
    }
  }

  const claimPaths = [];
  physicalClaimPaths(report, "", claimPaths);
  for (const path of claimPaths) {
    errors.push(
      `${path || "report"} carries a fabricated physical-desktop/GPU claim`,
    );
  }

  const backendEntry = BACKENDS.get(report.backend);
  if (report.status === "passed") {
    if (!backendEntry) {
      errors.push("passed report must have a supported backend");
    } else if (report.evidenceBoundary !== backendEntry.boundary) {
      errors.push(
        `passed ${report.backend} report must use evidenceBoundary ${backendEntry.boundary}`,
      );
    }
    if (report.compileRoute !== true) {
      errors.push("passed report must have compileRoute true");
    }
    if (report.skipReason !== null || report.failureReason !== null) {
      errors.push("passed report cannot carry skipReason or failureReason");
    }
    if (!Number.isInteger(report.framesPresented) || report.framesPresented <= 0) {
      errors.push("passed report framesPresented must be at least 1");
    }
    if (isPlainObject(report.driver)) {
      validateDriver(report.driver, report.backend, errors);
    } else {
      errors.push("passed report must include driver metadata");
    }
    if (isPlainObject(report.window)) {
      validateWindow(report.window, report.backend, errors);
    } else {
      errors.push("passed report must include window metadata");
    }
    if (isPlainObject(report.font)) {
      validateFont(report.font, errors);
    } else {
      errors.push("passed report must include font metadata");
    }
    if (isPlainObject(report.fallback)) {
      validateFallback(report.fallback, errors);
    } else {
      errors.push("passed report must include fallback metadata");
    }
    const first = validateChecksum(
      report.readbackChecksum,
      "report.readbackChecksum",
      errors,
    );
    const repeat = validateChecksum(
      report.repeatChecksum,
      "report.repeatChecksum",
      errors,
    );
    if (first !== null && repeat !== null && first !== repeat) {
      errors.push(
        `passed report checksum mismatch: ${first} != ${repeat}`,
      );
    }
    if (report.repeatStable !== true) {
      errors.push("passed report must have repeatStable true");
    }
    if (report.pixelsIdentical !== true) {
      errors.push("passed report must have pixelsIdentical true");
    }
    return errors;
  }

  if (report.status === "skipped") {
    if (report.evidenceBoundary !== "unavailable-no-runtime-evidence") {
      errors.push(
        "skipped report must use evidenceBoundary unavailable-no-runtime-evidence",
      );
    }
    if (
      report.driver !== null ||
      report.window !== null ||
      report.font !== null ||
      report.fallback !== null
    ) {
      errors.push("skipped report must not carry runtime metadata");
    }
    if (report.framesPresented !== 0) {
      errors.push("skipped report must have framesPresented 0");
    }
    if (
      report.readbackChecksum !== null ||
      report.repeatChecksum !== null
    ) {
      errors.push("skipped report must not carry checksums");
    }
    if (report.repeatStable !== false || report.pixelsIdentical !== false) {
      errors.push("skipped report must not claim repeat parity");
    }
    if (report.failureReason !== null) {
      errors.push("skipped report must not carry failureReason");
    }
    validateReason(report.skipReason, "report.skipReason", errors);
    return errors;
  }

  if (report.status === "compile-only") {
    if (
      report.evidenceBoundary !== "compile-only-no-runtime-evidence"
    ) {
      errors.push(
        "compile-only report must use evidenceBoundary compile-only-no-runtime-evidence",
      );
    }
    if (report.compileRoute !== true) {
      errors.push("compile-only report must have compileRoute true");
    }
    if (
      report.driver !== null ||
      report.window !== null ||
      report.font !== null ||
      report.fallback !== null
    ) {
      errors.push("compile-only report must not carry runtime metadata");
    }
    if (report.framesPresented !== 0) {
      errors.push("compile-only report must have framesPresented 0");
    }
    if (
      report.readbackChecksum !== null ||
      report.repeatChecksum !== null
    ) {
      errors.push("compile-only report must not carry checksums");
    }
    if (report.repeatStable !== false || report.pixelsIdentical !== false) {
      errors.push("compile-only report must not claim repeat parity");
    }
    if (report.failureReason !== null) {
      errors.push("compile-only report must not carry failureReason");
    }
    validateReason(report.skipReason, "report.skipReason", errors);
    return errors;
  }

  if (report.status === "incomplete") {
    if (report.evidenceBoundary !== "unavailable-no-runtime-evidence") {
      errors.push(
        "incomplete report must use evidenceBoundary unavailable-no-runtime-evidence",
      );
    }
    if (
      report.driver !== null ||
      report.window !== null ||
      report.font !== null ||
      report.fallback !== null
    ) {
      errors.push("incomplete report must not carry runtime metadata");
    }
    if (report.framesPresented !== 0) {
      errors.push("incomplete report must have framesPresented 0");
    }
    if (
      report.readbackChecksum !== null ||
      report.repeatChecksum !== null
    ) {
      errors.push("incomplete report must not carry checksums");
    }
    if (report.repeatStable !== false || report.pixelsIdentical !== false) {
      errors.push("incomplete report must not claim repeat parity");
    }
    if (report.skipReason !== null) {
      errors.push("incomplete report must not carry skipReason");
    }
    validateReason(report.failureReason, "report.failureReason", errors);
    return errors;
  }

  return errors;
}

function orderedDriver(driver) {
  return driver === null
    ? null
    : {
        driverName: driver.driverName,
        driverVersion: driver.driverVersion,
        adapterName: driver.adapterName,
        adapterKind: driver.adapterKind,
        apiVersion: driver.apiVersion,
      };
}

function orderedWindow(window) {
  return window === null
    ? null
    : {
        backend: window.backend,
        logicalWidth: window.logicalWidth,
        logicalHeight: window.logicalHeight,
        scaleFactor: window.scaleFactor,
        swapchainFormat: window.swapchainFormat,
      };
}

function orderedFont(font) {
  return font === null
    ? null
    : { exercised: font.exercised, mode: font.mode };
}

function orderedFallback(fallback) {
  return fallback === null
    ? null
    : { active: fallback.active, count: fallback.count };
}

/**
 * Serialize a validated report in the same fixed field order as the MoonBit
 * deterministic serializer. No timestamps, host paths, or handle values.
 */
export function serializePresentationReport(report) {
  const errors = validatePresentationReport(report);
  if (errors.length > 0) {
    throw new Error(`invalid presentation report: ${errors.join("; ")}`);
  }
  const ordered = {
    schemaVersion: 1,
    kind: "moui-sun-gpu-presentation",
    status: report.status,
    backend: report.backend,
    evidenceBoundary: report.evidenceBoundary,
    compileRoute: report.compileRoute,
    driver: orderedDriver(report.driver),
    window: orderedWindow(report.window),
    font: orderedFont(report.font),
    framesPresented: report.framesPresented,
    readbackChecksum: report.readbackChecksum,
    repeatChecksum: report.repeatChecksum,
    repeatStable: report.repeatStable,
    pixelsIdentical: report.pixelsIdentical,
    fallback: orderedFallback(report.fallback),
    skipReason: report.skipReason,
    failureReason: report.failureReason,
  };
  return JSON.stringify(ordered);
}

export function backendDisplayName(backend) {
  return BACKENDS.get(backend)?.display ?? null;
}

/**
 * Extract the single deterministic report JSON line from proof stdout/stderr.
 * Returns diagnostics instead of accepting malformed or duplicated output.
 */
export function extractPresentationReport(output, backend) {
  const display = backendDisplayName(backend);
  if (!display) {
    return {
      report: null,
      reportJson: null,
      errors: [`unsupported backend ${JSON.stringify(backend)}`],
    };
  }
  const prefix = `MoUI ${display} presentation report: `;
  const lines = String(output).split(/\r?\n/);
  const matches = lines
    .filter((line) => line.startsWith(prefix))
    .map((line) => line.slice(prefix.length).trim());
  if (matches.length !== 1) {
    return {
      report: null,
      reportJson: null,
      errors: [
        `expected exactly one ${display} presentation report line, found ${matches.length}`,
      ],
    };
  }
  const reportJson = matches[0];
  let report;
  try {
    report = JSON.parse(reportJson);
  } catch (error) {
    return {
      report: null,
      reportJson,
      errors: [
        `${display} presentation report JSON did not parse: ${error.message}`,
      ],
    };
  }
  const errors = validatePresentationReport(report, { expectedBackend: backend });
  return { report, reportJson, errors };
}
