#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPORT_SCHEMA_VERSION = 1;
export const REPORT_KIND = "moui-sun-wasm-webgpu-presentation-probe";
export const EVIDENCE_BOUNDARY =
  "webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer";
export const PROBE_LABEL =
  "navigator.gpu+requestAdapter+requestDevice+writeTexture+textureLoad-fullscreen-quad+offscreen-readback";
export const SCENE_LABEL =
  "rect+rounded_rect+linear_gradient+rgba_image+text";
export const PRESENTER_ROUTE =
  "WebHostSurface -> WebCpuRenderer -> Canvas2D putImageData/getImageData -> WebGPU writeTexture/fullscreen-quad/readback";
export const CLAIM_SCOPE =
  "bounded-webgpu-presentation-readback-of-sun-wasm-cpu-frame";

export const EXPECTED_SCENE_WIDTH = 96;
export const EXPECTED_SCENE_HEIGHT = 64;
export const EXPECTED_PIXEL_COUNT =
  EXPECTED_SCENE_WIDTH * EXPECTED_SCENE_HEIGHT;
export const EXPECTED_RGBA_BYTE_COUNT = EXPECTED_PIXEL_COUNT * 4;
export const EXPECTED_SOURCE_ROW_BYTES = EXPECTED_SCENE_WIDTH * 4;
export const EXPECTED_ROW_STRIDE_BYTES = 512;
export const EXPECTED_PADDING_BYTES_PER_ROW =
  EXPECTED_ROW_STRIDE_BYTES - EXPECTED_SOURCE_ROW_BYTES;
export const EXPECTED_PADDED_BYTE_COUNT =
  EXPECTED_ROW_STRIDE_BYTES * EXPECTED_SCENE_HEIGHT;
export const EXPECTED_SCENE_CHECKSUM = "2412021406753178770";

export const EXPECTED_FONT_BYTE_COUNT = 692;
export const EXPECTED_FONT_ASSET_HASH = "11354955149119404786";
export const EXPECTED_IMAGE_BYTE_COUNT = 144;
export const EXPECTED_IMAGE_ASSET_HASH = "5414543918483125521";

export const EXPECTED_INPUT_TEXTURE_USAGE = 6; // COPY_DST | TEXTURE_BINDING
export const EXPECTED_OUTPUT_TEXTURE_USAGE = 17; // RENDER_ATTACHMENT | COPY_SRC
export const EXPECTED_READBACK_BUFFER_USAGE = 9; // MAP_READ | COPY_DST

export const REQUIRED_WEBGPU_LAUNCH_ARGS = Object.freeze([
  "--enable-unsafe-swiftshader",
  "--enable-unsafe-webgpu",
  "--use-angle=swiftshader",
  "--use-vulkan=swiftshader",
  "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU",
  "--disable-vulkan-surface",
]);

export const SYSTEM_BROWSER_CANDIDATES = Object.freeze([
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
  "chrome",
]);

export const UNAVAILABLE_STAGES = Object.freeze([
  "navigator.gpu",
  "requestAdapter",
  "requestDevice",
  "queue",
  "textureUpload",
  "shader",
  "pipeline",
  "render",
  "copy",
  "map",
  "readback",
  "checksum",
]);

export const TRANSFER_STAGES = Object.freeze([
  "textureUpload",
  "shader",
  "pipeline",
  "render",
  "copy",
  "map",
  "readback",
  "checksum",
]);

export const CLAIM_KEYS = Object.freeze([
  "fullSunWebgpuRendering",
  "hardwareGpu",
  "physicalBrowserL3",
  "timing",
  "parity",
  "superiority",
  "gatePass",
]);

export const CANONICAL_PATHS = Object.freeze({
  page: "tests/wasm_webgpu_presentation_probe/presentation.html",
  module: "tests/wasm_webgpu_presentation_probe/presentation.mjs",
  contract: "tests/wasm_webgpu_presentation_probe/contract.mjs",
  runtime: "moui_sun_renderer/web/runtime.js",
  report: "artifacts/wasm-webgpu-presentation-probe/report.json",
  summary: "artifacts/wasm-webgpu-presentation-probe/summary.md",
  log: "artifacts/wasm-webgpu-presentation-probe/presentation-probe.log",
  assetsDir: "artifacts/wasm-webgpu-presentation-probe/assets",
});

export const ASSET_EXPECTATIONS = Object.freeze({
  font: Object.freeze({
    key: "smoke-font.ttf",
    byteCount: EXPECTED_FONT_BYTE_COUNT,
    hash: EXPECTED_FONT_ASSET_HASH,
  }),
  image: Object.freeze({
    key: "smoke-image.rgba",
    byteCount: EXPECTED_IMAGE_BYTE_COUNT,
    hash: EXPECTED_IMAGE_ASSET_HASH,
  }),
});

export const DEFAULT_REPORT_PATH =
  "artifacts/wasm-webgpu-presentation-probe/report.json";

export const REPEAT_VOLATILE_PATHS = Object.freeze([
  "generatedAt",
  "browser.remoteDebuggingPort",
  "browser.diagnostics",
  "browser.stdout",
  "browser.stderr",
]);

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;

const isStringOrNull = value =>
  value === null || typeof value === "string";

const isPositiveInteger = value => Number.isInteger(value) && value > 0;

const hasValidDate = value =>
  isNonEmptyString(value) && Number.isFinite(Date.parse(value));

export const fnv1a64 = bytes => {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
};

export const decodeCanonicalBase64 = encoded => {
  if (!isNonEmptyString(encoded)) return null;
  const decoded = Buffer.from(encoded, "base64");
  if (decoded.length === 0 || decoded.toString("base64") !== encoded) {
    return null;
  }
  return Uint8Array.from(decoded);
};

const FAKE_MARKER_KEYS = /(?:fake|fabricat|simulat|mock|contractOnly)/i;
const FORBIDDEN_CLAIM_KEY_NORMALIZED = new Set([
  "fullsunwebgpurendering",
  "fullsunwebgpurenderer",
  "hardwaregpu",
  "hardwaregpuadapter",
  "physicalbrowserl3",
  "timing",
  "presentms",
  "frametime",
  "rendertime",
  "performance",
  "parity",
  "superiority",
  "gatepass",
  "gatepassed",
]);
const FORBIDDEN_TEXT_PATTERNS = Object.freeze([
  {
    label: "full Sun WebGPU rendering/presentation",
    pattern: /full[\s-]+sun[\s-]+webgpu[\s-]+(?:renderer|rendering|presentation|route)/i,
  },
  {
    label: "hardware GPU",
    pattern: /hardware[\s-]+(?:gpu|graphics)/i,
  },
  {
    label: "physical-browser L3",
    pattern: /physical[\s-]*browser[\s-]*l3/i,
  },
  {
    label: "timing/performance",
    pattern: /\b(?:timing|presentms|frame[- ]?time|render[- ]?time|performance)\b/i,
  },
  {
    label: "parity",
    pattern: /\bparity\b/i,
  },
  {
    label: "superiority",
    pattern: /\bsuperior(?:ity)?\b/i,
  },
  {
    label: "gate pass",
    pattern: /\bgate[\s-]?pass(?:ed)?\b/i,
  },
]);
const NEGATION_BEFORE =
  /(?:^|[^a-z])(?:not|no|never|without|unimplemented|unknown|absent|excluded|does not|do not|cannot|can't|isn't|is not)[^a-z0-9]{0,3}$/i;

const isTruthyClaimValue = value => {
  if (value === false || value === null || value === undefined) return false;
  if (value === 0 || value === "") return false;
  return true;
};

const validateNoFakeMarkers = (report, errors) => {
  const scan = (value, path, inClaims) => {
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        scan(item, `${path}[${index}]`, inClaims);
      }
      return;
    }
    if (!isRecord(value)) return;
    for (const [key, item] of Object.entries(value)) {
      const childPath = path ? `${path}.${key}` : key;
      const insideClaims = inClaims || childPath === "claims";
      if (
        !insideClaims &&
        FAKE_MARKER_KEYS.test(key) &&
        isTruthyClaimValue(item)
      ) {
        errors.push(
          `${childPath} must not claim fake, fabricated, simulated, mock, or contract-only evidence in a browser probe report`,
        );
      }
      scan(item, childPath, insideClaims);
    }
  };
  scan(report, "", false);
};

const validateNoForbiddenClaims = (report, errors) => {
  const scanKeys = (value, path, inClaims) => {
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        scanKeys(item, `${path}[${index}]`, inClaims);
      }
      return;
    }
    if (!isRecord(value)) return;
    for (const [key, item] of Object.entries(value)) {
      const childPath = path ? `${path}.${key}` : key;
      const insideClaims = inClaims || childPath === "claims";
      const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (
        !insideClaims &&
        FORBIDDEN_CLAIM_KEY_NORMALIZED.has(normalized) &&
        isTruthyClaimValue(item)
      ) {
        errors.push(
          `${childPath} must not claim full Sun WebGPU rendering, hardware GPU, physical-browser L3, timing, parity, superiority, or gate pass`,
        );
      }
      scanKeys(item, childPath, insideClaims);
    }
  };
  scanKeys(report, "", false);

  const scanText = (value, path) => {
    if (typeof value === "string") {
      for (const { label, pattern } of FORBIDDEN_TEXT_PATTERNS) {
        const flags = pattern.flags.includes("g")
          ? pattern.flags
          : `${pattern.flags}g`;
        const regex = new RegExp(pattern.source, flags);
        let match = regex.exec(value);
        while (match) {
          const prefix = value.slice(Math.max(0, match.index - 30), match.index);
          const negated = NEGATION_BEFORE.test(prefix);
          if (!negated) {
            errors.push(
              `${path} must not claim ${label}; only the bounded software-adapter Sun CPU-frame presentation/readback probe is validated`,
            );
            break;
          }
          match = regex.exec(value);
        }
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        scanText(item, `${path}[${index}]`);
      }
      return;
    }
    if (!isRecord(value)) return;
    for (const [key, item] of Object.entries(value)) {
      if (key === "claims") continue;
      if (/Base64$/.test(key)) continue;
      scanText(item, path ? `${path}.${key}` : key);
    }
  };
  scanText(report, "");
};

const validateClaims = (report, errors) => {
  if (report.claimsScope !== CLAIM_SCOPE) {
    errors.push(`report.claimsScope must be "${CLAIM_SCOPE}"`);
  }
  if (!isRecord(report.claims)) {
    errors.push("report.claims must be an object");
    return;
  }
  const keys = Object.keys(report.claims).sort();
  const expected = [...CLAIM_KEYS].sort();
  if (
    keys.length !== expected.length ||
    keys.some((key, index) => key !== expected[index])
  ) {
    errors.push(
      `report.claims must contain exactly these fields: ${CLAIM_KEYS.join(", ")}`,
    );
  }
  for (const key of CLAIM_KEYS) {
    if (report.claims[key] !== false) {
      errors.push(
        `report.claims.${key} must be false; this probe must not claim full Sun WebGPU rendering, hardware GPU, physical-browser L3, timing, parity, superiority, or gate pass`,
      );
    }
  }
};

const validateLayout = (report, errors) => {
  const layout = report.layout;
  if (!isRecord(layout)) {
    errors.push("report.layout must be an object");
    return;
  }
  const expected = {
    sourceRowBytes: EXPECTED_SOURCE_ROW_BYTES,
    rowStrideBytes: EXPECTED_ROW_STRIDE_BYTES,
    paddingBytesPerRow: EXPECTED_PADDING_BYTES_PER_ROW,
    paddedByteCount: EXPECTED_PADDED_BYTE_COUNT,
    unpaddedByteCount: EXPECTED_RGBA_BYTE_COUNT,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (layout[key] !== value) {
      errors.push(`report.layout.${key} must be ${value}`);
    }
  }
  if (
    layout.rowStrideBytes % 256 !== 0 ||
    layout.rowStrideBytes < layout.sourceRowBytes
  ) {
    errors.push(
      "report.layout.rowStrideBytes must be spec-valid: at least 384 bytes and 256-byte aligned",
    );
  }
  if (
    Number.isInteger(layout.rowStrideBytes) &&
    Number.isInteger(layout.paddingBytesPerRow) &&
    layout.rowStrideBytes - layout.sourceRowBytes !==
      layout.paddingBytesPerRow
  ) {
    errors.push(
      "report.layout.paddingBytesPerRow must equal rowStrideBytes - sourceRowBytes",
    );
  }
};

const validatePaths = (report, errors) => {
  if (!isRecord(report.paths)) {
    errors.push("report.paths must be an object");
    return;
  }
  for (const [key, expected] of Object.entries(CANONICAL_PATHS)) {
    if (report.paths[key] !== expected) {
      errors.push(`report.paths.${key} must be "${expected}"`);
    }
  }
};

const validateCommon = (report, errors) => {
  if (!isRecord(report)) {
    errors.push("report must be a JSON object");
    return false;
  }
  if (report.schemaVersion !== REPORT_SCHEMA_VERSION) {
    errors.push(`report.schemaVersion must be ${REPORT_SCHEMA_VERSION}`);
  }
  if (report.kind !== REPORT_KIND) {
    errors.push(`report.kind must be "${REPORT_KIND}"`);
  }
  if (!["passed", "unavailable", "skipped"].includes(report.status)) {
    errors.push(
      'report.status must be "passed", "unavailable", or "skipped"; failed reports are rejected',
    );
  }
  if (report.evidenceBoundary !== EVIDENCE_BOUNDARY) {
    errors.push(`report.evidenceBoundary must be "${EVIDENCE_BOUNDARY}"`);
  }
  if (!hasValidDate(report.generatedAt)) {
    errors.push("report.generatedAt must be an ISO-8601 timestamp");
  }
  if (report.probe !== PROBE_LABEL) {
    errors.push(`report.probe must be "${PROBE_LABEL}"`);
  }
  if (report.scene !== SCENE_LABEL) {
    errors.push(`report.scene must be "${SCENE_LABEL}"`);
  }
  if (report.target !== "wasm-gc") {
    errors.push('report.target must be "wasm-gc"');
  }
  if (report.presenterRoute !== PRESENTER_ROUTE) {
    errors.push(`report.presenterRoute must be "${PRESENTER_ROUTE}"`);
  }
  if (
    !isRecord(report.sceneSize) ||
    report.sceneSize.width !== EXPECTED_SCENE_WIDTH ||
    report.sceneSize.height !== EXPECTED_SCENE_HEIGHT
  ) {
    errors.push(
      `report.sceneSize must be { width: ${EXPECTED_SCENE_WIDTH}, height: ${EXPECTED_SCENE_HEIGHT} }`,
    );
  }
  if (report.pixelCount !== EXPECTED_PIXEL_COUNT) {
    errors.push(`report.pixelCount must be ${EXPECTED_PIXEL_COUNT}`);
  }
  if (report.rgbaByteCount !== EXPECTED_RGBA_BYTE_COUNT) {
    errors.push(`report.rgbaByteCount must be ${EXPECTED_RGBA_BYTE_COUNT}`);
  }
  validateLayout(report, errors);
  validateClaims(report, errors);
  validatePaths(report, errors);
  if (!isRecord(report.browser)) {
    errors.push("report.browser must be an object");
  }
  validateNoFakeMarkers(report, errors);
  validateNoForbiddenClaims(report, errors);
  return true;
};

const validateBrowserSearches = (browser, errors) => {
  if (!Array.isArray(browser.searched) || browser.searched.length === 0) {
    errors.push("report.browser.searched must be a non-empty array");
    return;
  }
  for (const candidate of SYSTEM_BROWSER_CANDIDATES) {
    if (!browser.searched.includes(candidate)) {
      errors.push(`report.browser.searched must include "${candidate}"`);
    }
  }
};

const validateLaunchedBrowser = (browser, errors) => {
  if (!isRecord(browser)) return;
  for (const key of [
    "binary",
    "binaryPath",
    "binaryVersion",
    "version",
    "userAgent",
    "headlessFlag",
  ]) {
    if (!isNonEmptyString(browser[key])) {
      errors.push(`report.browser.${key} must be a non-empty string`);
    }
  }
  if (
    isNonEmptyString(browser.binary) &&
    !SYSTEM_BROWSER_CANDIDATES.includes(browser.binary)
  ) {
    errors.push(
      `report.browser.binary must be one of ${SYSTEM_BROWSER_CANDIDATES.join(", ")}`,
    );
  }
  if (browser.headless !== true) {
    errors.push("report.browser.headless must be true");
  }
  if (browser.remoteDebugging !== true) {
    errors.push("report.browser.remoteDebugging must be true");
  }
  if (!["--headless", "--headless=new"].includes(browser.headlessFlag)) {
    errors.push(
      'report.browser.headlessFlag must be "--headless" or "--headless=new"',
    );
  }
  if (
    !Number.isInteger(browser.remoteDebuggingPort) ||
    browser.remoteDebuggingPort < 1 ||
    browser.remoteDebuggingPort > 65535
  ) {
    errors.push(
      "report.browser.remoteDebuggingPort must be an integer in 1..65535",
    );
  }
  if (
    isNonEmptyString(browser.userAgent) &&
    !/(?:Headless)?Chrome|Chromium/i.test(browser.userAgent)
  ) {
    errors.push("report.browser.userAgent must identify Chrome or Chromium");
  }
  if (
    isNonEmptyString(browser.version) &&
    !/Chrome|Chromium/i.test(browser.version)
  ) {
    errors.push("report.browser.version must identify Chrome or Chromium");
  }
  if (
    isNonEmptyString(browser.binaryVersion) &&
    !/Chrome|Chromium/i.test(browser.binaryVersion)
  ) {
    errors.push(
      "report.browser.binaryVersion must identify Chrome or Chromium",
    );
  }
  if (
    !Array.isArray(browser.launchArgs) ||
    browser.launchArgs.length === 0 ||
    !browser.launchArgs.every(
      value => isNonEmptyString(value) && value.startsWith("--"),
    )
  ) {
    errors.push(
      "report.browser.launchArgs must be a non-empty array of browser flag strings",
    );
  } else {
    for (const required of REQUIRED_WEBGPU_LAUNCH_ARGS) {
      if (!browser.launchArgs.includes(required)) {
        errors.push(
          `report.browser.launchArgs must include ${required}`,
        );
      }
    }
    if (
      browser.launchArgs.some(value =>
        /^--disable-gpu(?:$|=)/.test(value),
      )
    ) {
      errors.push(
        "report.browser.launchArgs must not include --disable-gpu (it would suppress the probe)",
      );
    }
    if (
      isNonEmptyString(browser.headlessFlag) &&
      !browser.launchArgs.includes(browser.headlessFlag)
    ) {
      errors.push(
        "report.browser.launchArgs must include the reported headless flag",
      );
    }
    for (const required of [
      "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1",
    ]) {
      if (!browser.launchArgs.includes(required)) {
        errors.push(
          `report.browser.launchArgs must include ${required} for CDP`,
        );
      }
    }
  }
  validateBrowserSearches(browser, errors);
};

const validateSkippedBrowser = (browser, errors) => {
  if (!isRecord(browser)) return;
  validateBrowserSearches(browser, errors);
  for (const key of [
    "binary",
    "binaryPath",
    "binaryVersion",
    "version",
    "userAgent",
    "headlessFlag",
    "remoteDebuggingPort",
    "launchArgs",
  ]) {
    if (browser[key] !== null) {
      errors.push(`report.browser.${key} must be null for an explicit skip`);
    }
  }
  if (browser.headless !== false || browser.remoteDebugging !== false) {
    errors.push(
      "report.browser.headless and remoteDebugging must be false for an explicit skip",
    );
  }
};

const validatePage = (page, errors) => {
  if (!isRecord(page)) {
    errors.push("report.page must be an object");
    return;
  }
  if (typeof page.secureContext !== "boolean") {
    errors.push("report.page.secureContext must be a boolean");
  }
  if (typeof page.hasGpu !== "boolean") {
    errors.push("report.page.hasGpu must be a boolean");
  }
  if (!["object", "undefined"].includes(page.gpuType)) {
    errors.push('report.page.gpuType must be "object" or "undefined"');
  }
};

const validateAssets = (report, errors) => {
  const assets = report.assets;
  if (!isRecord(assets)) {
    errors.push("report.assets must be an object");
    return;
  }
  for (const [name, expected] of Object.entries(ASSET_EXPECTATIONS)) {
    const entry = assets[name];
    if (!isRecord(entry)) {
      errors.push(`report.assets.${name} must be an object`);
      continue;
    }
    if (entry.key !== expected.key) {
      errors.push(
        `report.assets.${name}.key must be "${expected.key}"`,
      );
    }
    if (entry.byteCount !== expected.byteCount) {
      errors.push(
        `report.assets.${name}.byteCount must be ${expected.byteCount}`,
      );
    }
    if (entry.hash !== expected.hash) {
      errors.push(
        `report.assets.${name}.hash must be "${expected.hash}"`,
      );
    }
  }
};

const validateSunFrame = (report, errors) => {
  const sunFrame = report.sunFrame;
  if (!isRecord(sunFrame)) {
    errors.push("report.sunFrame must be an object");
    return;
  }
  const expectedFields = {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    pixelCount: EXPECTED_PIXEL_COUNT,
    rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
    rowBytes: EXPECTED_SOURCE_ROW_BYTES,
    expectedChecksum: EXPECTED_SCENE_CHECKSUM,
    wasmReportedChecksum: EXPECTED_SCENE_CHECKSUM,
    presentedChecksum: EXPECTED_SCENE_CHECKSUM,
    domReadbackChecksum: EXPECTED_SCENE_CHECKSUM,
    presentedByteLength: EXPECTED_RGBA_BYTE_COUNT,
    domReadbackByteLength: EXPECTED_RGBA_BYTE_COUNT,
    bridgeFontHash: EXPECTED_FONT_ASSET_HASH,
    bridgeImageHash: EXPECTED_IMAGE_ASSET_HASH,
    fallbackFontHash: EXPECTED_FONT_ASSET_HASH,
    bridgeEnabled: true,
    presentCount: 1,
    surfaceCanvasMatchesDomCanvas: true,
    fakeCanvas: false,
    presentedMatchesDomReadback: true,
  };
  for (const [key, value] of Object.entries(expectedFields)) {
    if (sunFrame[key] !== value) {
      errors.push(`report.sunFrame.${key} must be ${JSON.stringify(value)}`);
    }
  }
  if (report.assets?.font?.hash !== sunFrame.bridgeFontHash) {
    errors.push("report.sunFrame.bridgeFontHash must match assets.font.hash");
  }
  if (report.assets?.image?.hash !== sunFrame.bridgeImageHash) {
    errors.push(
      "report.sunFrame.bridgeImageHash must match assets.image.hash",
    );
  }
  const presentedBytes = decodeCanonicalBase64(sunFrame.presentedBase64);
  if (!presentedBytes) {
    errors.push("report.sunFrame.presentedBase64 must be canonical base64");
  } else {
    if (presentedBytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
      errors.push(
        `report.sunFrame.presentedBase64 must decode to ${EXPECTED_RGBA_BYTE_COUNT} bytes, got ${presentedBytes.length}`,
      );
    }
    const checksum = fnv1a64(presentedBytes);
    if (checksum !== EXPECTED_SCENE_CHECKSUM) {
      errors.push(
        `report.sunFrame.presentedBase64 bytes must hash to ${EXPECTED_SCENE_CHECKSUM}, got ${checksum}`,
      );
    }
    if (sunFrame.presentedChecksum !== checksum) {
      errors.push(
        "report.sunFrame.presentedChecksum must match its decoded bytes",
      );
    }
  }
  if ("domReadbackBase64" in sunFrame) {
    const domBytes = decodeCanonicalBase64(sunFrame.domReadbackBase64);
    if (!domBytes) {
      errors.push("report.sunFrame.domReadbackBase64 must be canonical base64");
    } else {
      if (domBytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
        errors.push(
          `report.sunFrame.domReadbackBase64 must decode to ${EXPECTED_RGBA_BYTE_COUNT} bytes`,
        );
      }
      if (
        presentedBytes &&
        Buffer.compare(Buffer.from(presentedBytes), Buffer.from(domBytes)) !== 0
      ) {
        errors.push(
          "report.sunFrame.domReadbackBase64 bytes must be byte-identical to presentedBase64",
        );
      }
    }
  }
  const canvas = sunFrame.canvas;
  if (!isRecord(canvas)) {
    errors.push("report.sunFrame.canvas must be an object");
  } else {
    const expectedCanvas = {
      tagName: "CANVAS",
      domCanvas: true,
      inDom: true,
      contextType: "2d",
      contextIsCanvasRenderingContext2D: true,
      width: EXPECTED_SCENE_WIDTH,
      height: EXPECTED_SCENE_HEIGHT,
      putImageDataCalls: 1,
      putImageDataSmokeCanvasCalls: 1,
      getImageDataCalls: 1,
    };
    for (const [key, value] of Object.entries(expectedCanvas)) {
      if (canvas[key] !== value) {
        errors.push(
          `report.sunFrame.canvas.${key} must be ${JSON.stringify(value)}`,
        );
      }
    }
  }
};

const validateAttempts = (report, errors, { requireAnyAdapter }) => {
  if (!Array.isArray(report.attempts) || report.attempts.length === 0) {
    errors.push("report.attempts must be a non-empty array");
    return;
  }
  let adapterFound = false;
  for (const [index, attempt] of report.attempts.entries()) {
    if (!isRecord(attempt)) {
      errors.push(`report.attempts[${index}] must be an object`);
      continue;
    }
    if (!["default", "low-power"].includes(attempt.powerPreference)) {
      errors.push(
        `report.attempts[${index}].powerPreference must be "default" or "low-power"`,
      );
    }
    if (typeof attempt.adapterFound !== "boolean") {
      errors.push(
        `report.attempts[${index}].adapterFound must be a boolean`,
      );
    } else if (attempt.adapterFound) {
      adapterFound = true;
      if (attempt.error !== null) {
        errors.push(
          `report.attempts[${index}].error must be null when an adapter was found`,
        );
      }
    }
    if (!("error" in attempt) || !isStringOrNull(attempt.error)) {
      errors.push(
        `report.attempts[${index}].error must be a string or null`,
      );
    }
  }
  if (requireAnyAdapter && !adapterFound) {
    errors.push("this probe stage requires at least one adapterFound attempt");
  }
};

const validateSoftwareAdapter = (adapter, errors, label = "report.adapter") => {
  if (!isRecord(adapter)) {
    errors.push(`${label} must be an object`);
    return;
  }
  if (adapter.found !== true) {
    errors.push(`${label}.found must be true when an adapter was observed`);
  }
  if (adapter.isFallbackAdapter !== true) {
    errors.push(
      `${label}.isFallbackAdapter must be true for the bounded software-adapter boundary`,
    );
  }
  if (
    !Array.isArray(adapter.features) ||
    !adapter.features.every(value => typeof value === "string")
  ) {
    errors.push(`${label}.features must be an array of feature names`);
  }
  if (!isPositiveInteger(adapter.limitsCount)) {
    errors.push(`${label}.limitsCount must be a positive integer`);
  }
  if (!isRecord(adapter.info)) {
    errors.push(
      `${label}.info must record real adapter info for the software boundary`,
    );
  } else {
    if (adapter.info.vendor !== "google") {
      errors.push(`${label}.info.vendor must be "google"`);
    }
    for (const key of ["architecture", "device", "description"]) {
      if (!isStringOrNull(adapter.info[key])) {
        errors.push(`${label}.info.${key} must be a string or null`);
      }
    }
    const softwareText = [
      adapter.info.architecture,
      adapter.info.device,
      adapter.info.description,
    ]
      .filter(value => typeof value === "string")
      .join(" ");
    if (!/swiftshader/i.test(softwareText)) {
      errors.push(
        `${label}.info must identify a SwiftShader software adapter, not a hardware GPU`,
      );
    }
    if (
      adapter.info.isFallbackAdapter !== null &&
      adapter.info.isFallbackAdapter !== true
    ) {
      errors.push(`${label}.info.isFallbackAdapter must be true or null`);
    }
    for (const key of ["subgroupMinSize", "subgroupMaxSize"]) {
      if (
        adapter.info[key] !== null &&
        !Number.isInteger(adapter.info[key])
      ) {
        errors.push(`${label}.info.${key} must be an integer or null`);
      }
    }
  }
  if (
    !["adapter.info", "requestAdapterInfo"].includes(adapter.infoSource)
  ) {
    errors.push(
      `${label}.infoSource must be "adapter.info" or "requestAdapterInfo"`,
    );
  }
  if (adapter.infoError !== null && typeof adapter.infoError !== "string") {
    errors.push(`${label}.infoError must be null or a string`);
  }
  if (adapter.infoError !== null) {
    errors.push(`${label}.infoError must be null when adapter info was observed`);
  }
};

const validateDeviceSummary = (
  device,
  errors,
  { present, queuePresent, label = "report.device" },
) => {
  if (!isRecord(device)) {
    errors.push(`${label} must be an object`);
    return;
  }
  if (device.present !== present) {
    errors.push(`${label}.present must be ${present}`);
  }
  if (device.queuePresent !== queuePresent) {
    errors.push(`${label}.queuePresent must be ${queuePresent}`);
  }
};

const validateUpload = (report, errors) => {
  const upload = report.upload;
  if (!isRecord(upload)) {
    errors.push("passed probe requires report.upload to be an object");
    return;
  }
  const expected = {
    format: "rgba8unorm",
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    usage: EXPECTED_INPUT_TEXTURE_USAGE,
    sourceRowBytes: EXPECTED_SOURCE_ROW_BYTES,
    sourceRowCount: EXPECTED_SCENE_HEIGHT,
    rowStrideBytes: EXPECTED_ROW_STRIDE_BYTES,
    paddingBytesPerRow: EXPECTED_PADDING_BYTES_PER_ROW,
    paddedByteCount: EXPECTED_PADDED_BYTE_COUNT,
    unpaddedByteCount: EXPECTED_RGBA_BYTE_COUNT,
    bytesPerRow: EXPECTED_ROW_STRIDE_BYTES,
    rowsPerImage: EXPECTED_SCENE_HEIGHT,
    writeTextureCalls: 1,
    paddingStripped: true,
    sourceChecksum: EXPECTED_SCENE_CHECKSUM,
    sourceBytesIdenticalToCpuFrame: true,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (upload[key] !== value) {
      errors.push(
        `report.upload.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
};

const validateShader = (report, errors) => {
  const shader = report.shader;
  if (!isRecord(shader)) {
    errors.push("passed probe requires report.shader to be an object");
    return;
  }
  if (shader.moduleCreated !== true) {
    errors.push("report.shader.moduleCreated must be true");
  }
  if (shader.compiled !== true) {
    errors.push("report.shader.compiled must be true");
  }
  if (shader.compilationErrorCount !== 0) {
    errors.push("report.shader.compilationErrorCount must be 0");
  }
  if (
    !Array.isArray(shader.entryPoints) ||
    shader.entryPoints.length !== 2 ||
    shader.entryPoints[0] !== "vertex_main" ||
    shader.entryPoints[1] !== "fragment_main"
  ) {
    errors.push(
      'report.shader.entryPoints must be ["vertex_main", "fragment_main"]',
    );
  }
};

const validatePipeline = (report, errors) => {
  const pipeline = report.pipeline;
  if (!isRecord(pipeline)) {
    errors.push("passed probe requires report.pipeline to be an object");
    return;
  }
  const expected = {
    created: true,
    layout: "auto",
    topology: "triangle-list",
    vertexEntryPoint: "vertex_main",
    fragmentEntryPoint: "fragment_main",
    format: "rgba8unorm",
  };
  for (const [key, value] of Object.entries(expected)) {
    if (pipeline[key] !== value) {
      errors.push(
        `report.pipeline.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
};

const validateRender = (report, errors) => {
  const render = report.render;
  if (!isRecord(render)) {
    errors.push("passed probe requires report.render to be an object");
    return;
  }
  const expected = {
    executed: true,
    renderPasses: 1,
    drawCalls: 1,
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    format: "rgba8unorm",
    usage: EXPECTED_OUTPUT_TEXTURE_USAGE,
    fullscreenQuad: true,
    texelSource: "textureLoad",
    vertexCount: 6,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (render[key] !== value) {
      errors.push(
        `report.render.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
};

const validateCopy = (report, errors) => {
  const copy = report.copy;
  if (!isRecord(copy)) {
    errors.push("passed probe requires report.copy to be an object");
    return;
  }
  const expected = {
    executed: true,
    copyOperations: 1,
    bytesPerRow: EXPECTED_ROW_STRIDE_BYTES,
    rowsPerImage: EXPECTED_SCENE_HEIGHT,
    bufferSize: EXPECTED_PADDED_BYTE_COUNT,
    bufferUsage: EXPECTED_READBACK_BUFFER_USAGE,
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (copy[key] !== value) {
      errors.push(`report.copy.${key} must be ${JSON.stringify(value)}`);
    }
  }
};

const validateReadback = (report, errors) => {
  const readback = report.readback;
  if (!isRecord(readback)) {
    errors.push("passed probe requires report.readback to be an object");
    return;
  }
  const expected = {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    pixelCount: EXPECTED_PIXEL_COUNT,
    rowStrideBytes: EXPECTED_ROW_STRIDE_BYTES,
    paddingBytesPerRow: EXPECTED_PADDING_BYTES_PER_ROW,
    paddedByteCount: EXPECTED_PADDED_BYTE_COUNT,
    paddingStripped: true,
    byteCount: EXPECTED_RGBA_BYTE_COUNT,
    checksum: EXPECTED_SCENE_CHECKSUM,
    byteIdenticalToCpuFrame: true,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (readback[key] !== value) {
      errors.push(
        `report.readback.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
  const decoded = decodeCanonicalBase64(readback.bytesBase64);
  if (!decoded) {
    errors.push("report.readback.bytesBase64 must be canonical base64");
    return;
  }
  if (decoded.length !== EXPECTED_RGBA_BYTE_COUNT) {
    errors.push(
      `report.readback.bytesBase64 must decode to ${EXPECTED_RGBA_BYTE_COUNT} bytes, got ${decoded.length}`,
    );
  }
  const readbackChecksum = fnv1a64(decoded);
  if (readbackChecksum !== EXPECTED_SCENE_CHECKSUM) {
    errors.push(
      `report.readback bytes must hash to ${EXPECTED_SCENE_CHECKSUM}, got ${readbackChecksum}`,
    );
  }
  if (readback.checksum !== readbackChecksum) {
    errors.push("report.readback.checksum must match its decoded bytes");
  }
  const cpuBytes = decodeCanonicalBase64(report.sunFrame?.presentedBase64);
  if (cpuBytes) {
    if (
      cpuBytes.length !== decoded.length ||
      Buffer.compare(Buffer.from(cpuBytes), Buffer.from(decoded)) !== 0
    ) {
      errors.push(
        "report.readback bytes must be byte-identical to the Sun CPU frame in report.sunFrame.presentedBase64",
      );
    }
  }
};

const validateCounters = (report, errors) => {
  const counters = report.counters;
  if (!isRecord(counters)) {
    errors.push("passed probe requires report.counters to be an object");
    return;
  }
  const expected = {
    textureUploads: 1,
    shaderModulesCreated: 1,
    renderPipelinesCreated: 1,
    renderPasses: 1,
    drawCalls: 1,
    copyOperations: 1,
    submittedCommandBuffers: 1,
  };
  for (const [key, value] of Object.entries(expected)) {
    if (counters[key] !== value) {
      errors.push(
        `report.counters.${key} must be ${JSON.stringify(value)}`,
      );
    }
  }
};

const validatePassed = (report, errors) => {
  validateLaunchedBrowser(report.browser, errors);
  validatePage(report.page, errors);
  if (report.page?.secureContext !== true) {
    errors.push("passed probe requires page.secureContext to be true");
  }
  if (report.page?.hasGpu !== true || report.page?.gpuType !== "object") {
    errors.push(
      "passed probe requires navigator.gpu to be present with requestAdapter()",
    );
  }
  validateAttempts(report, errors, { requireAnyAdapter: true });
  validateSoftwareAdapter(report.adapter, errors);
  validateDeviceSummary(report.device, errors, {
    present: true,
    queuePresent: true,
  });
  validateAssets(report, errors);
  validateSunFrame(report, errors);
  validateUpload(report, errors);
  validateShader(report, errors);
  validatePipeline(report, errors);
  validateRender(report, errors);
  validateCopy(report, errors);
  validateReadback(report, errors);
  validateCounters(report, errors);
  for (const key of [
    "unavailableStage",
    "unavailableReason",
    "skipCode",
    "skipReason",
    "failureReason",
  ]) {
    if (report[key] !== undefined) {
      errors.push(`passed probe must not include report.${key}`);
    }
  }
};

const requireAbsentTransferEvidence = (report, errors, stage) => {
  for (const key of [
    "upload",
    "shader",
    "pipeline",
    "render",
    "copy",
    "readback",
    "counters",
  ]) {
    if (report[key] !== undefined) {
      errors.push(
        `unavailableStage "${stage}" must not carry report.${key} evidence`,
      );
    }
  }
};

const validateUnavailable = (report, errors) => {
  validateLaunchedBrowser(report.browser, errors);
  validatePage(report.page, errors);
  validateAssets(report, errors);
  validateSunFrame(report, errors);
  const stage = report.unavailableStage;
  if (!UNAVAILABLE_STAGES.includes(stage)) {
    errors.push(
      `report.unavailableStage must be one of ${UNAVAILABLE_STAGES.join(", ")}`,
    );
    return;
  }
  if (
    !isNonEmptyString(report.unavailableReason) ||
    report.unavailableReason.trim().length < 20
  ) {
    errors.push(
      "report.unavailableReason must explain the exact fail-closed stage",
    );
  }
  for (const key of [
    "skipCode",
    "skipReason",
    "failureReason",
  ]) {
    if (report[key] !== undefined) {
      errors.push(`unavailable probe must not include report.${key}`);
    }
  }
  if (report.page?.secureContext !== true) {
    errors.push("unavailable probe requires page.secureContext to be true");
  }
  requireAbsentTransferEvidence(report, errors, stage);

  if (stage === "navigator.gpu") {
    if (report.page?.hasGpu !== false) {
      errors.push('unavailableStage "navigator.gpu" requires page.hasGpu false');
    }
    if (!["object", "undefined"].includes(report.page?.gpuType)) {
      errors.push(
        'unavailableStage "navigator.gpu" requires gpuType "object" or "undefined"',
      );
    }
    for (const key of ["attempts", "adapter", "device"]) {
      if (report[key] !== undefined) {
        errors.push(
          `unavailableStage "navigator.gpu" must not include report.${key}; no adapter or device was requested`,
        );
      }
    }
    return;
  }

  if (report.page?.hasGpu !== true || report.page?.gpuType !== "object") {
    errors.push(
      `unavailableStage "${stage}" requires navigator.gpu to be present with requestAdapter()`,
    );
  }

  if (stage === "requestAdapter") {
    validateAttempts(report, errors, { requireAnyAdapter: false });
    if (!Array.isArray(report.attempts) || report.attempts.length !== 2) {
      errors.push(
        'unavailableStage "requestAdapter" requires default and low-power attempts',
      );
    } else {
      const preferences = new Set(
        report.attempts.map(attempt => attempt?.powerPreference),
      );
      if (!preferences.has("default") || !preferences.has("low-power")) {
        errors.push(
          'unavailableStage "requestAdapter" requires default and low-power attempts',
        );
      }
    }
    if (report.attempts?.some(attempt => attempt?.adapterFound === true)) {
      errors.push(
        'unavailableStage "requestAdapter" must not report adapterFound true',
      );
    }
    for (const key of ["adapter", "device"]) {
      if (report[key] !== undefined) {
        errors.push(
          `unavailableStage "requestAdapter" must not include report.${key}`,
        );
      }
    }
    return;
  }

  validateAttempts(report, errors, { requireAnyAdapter: true });
  validateSoftwareAdapter(report.adapter, errors);

  if (stage === "requestDevice") {
    if (report.device !== undefined) {
      errors.push('unavailableStage "requestDevice" must not include report.device');
    }
    return;
  }

  if (stage === "queue") {
    validateDeviceSummary(report.device, errors, {
      present: true,
      queuePresent: false,
    });
    return;
  }

  validateDeviceSummary(report.device, errors, {
    present: true,
    queuePresent: true,
  });
};

const validateSkipped = (report, errors) => {
  validateSkippedBrowser(report.browser, errors);
  if (report.skipCode !== "no-system-browser-binary") {
    errors.push('report.skipCode must be "no-system-browser-binary"');
  }
  if (
    !isNonEmptyString(report.skipReason) ||
    report.skipReason.length < 40 ||
    !/(Chrome|Chromium)/i.test(report.skipReason) ||
    !/\bPATH\b/i.test(report.skipReason)
  ) {
    errors.push(
      "report.skipReason must explain the missing system Chrome/Chromium binary in PATH",
    );
  }
  for (const key of [
    "unavailableStage",
    "unavailableReason",
    "failureReason",
    "assets",
    "page",
    "sunFrame",
    "attempts",
    "adapter",
    "device",
    "upload",
    "shader",
    "pipeline",
    "render",
    "copy",
    "readback",
    "counters",
  ]) {
    if (report[key] !== undefined) {
      errors.push(`skipped report must not include report.${key}`);
    }
  }
};

export function validateWasmWebGpuPresentationReport(report) {
  const errors = [];
  if (!validateCommon(report, errors)) {
    return { valid: false, status: null, errors };
  }
  if (report.status === "passed") {
    validatePassed(report, errors);
  } else if (report.status === "unavailable") {
    validateUnavailable(report, errors);
  } else if (report.status === "skipped") {
    validateSkipped(report, errors);
  }
  if (report.status === "failed") {
    errors.push("failed WebGPU presentation probe reports are rejected as evidence");
  }
  return {
    valid: errors.length === 0,
    status: report.status,
    errors,
  };
}

const canonicalRepeatValue = (value, path = "") => {
  if (Array.isArray(value)) {
    return value.map((item, index) =>
      canonicalRepeatValue(item, `${path}[${index}]`),
    );
  }
  if (!isRecord(value)) return value;
  const output = {};
  for (const key of Object.keys(value).sort()) {
    const childPath = path ? `${path}.${key}` : key;
    if (REPEAT_VOLATILE_PATHS.includes(childPath)) continue;
    output[key] = canonicalRepeatValue(value[key], childPath);
  }
  return output;
};

const firstRepeatDifference = (left, right, path = "") => {
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) {
      return `${path || "<root>"} length`;
    }
    for (let index = 0; index < left.length; index += 1) {
      const difference = firstRepeatDifference(
        left[index],
        right[index],
        `${path}[${index}]`,
      );
      if (difference) return difference;
    }
    return null;
  }
  if (isRecord(left) && isRecord(right)) {
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    if (leftKeys.join(",") !== rightKeys.join(",")) {
      return `${path || "<root>"} keys`;
    }
    for (const key of leftKeys) {
      const childPath = path ? `${path}.${key}` : key;
      const difference = firstRepeatDifference(
        left[key],
        right[key],
        childPath,
      );
      if (difference) return difference;
    }
    return null;
  }
  if (left !== right) return path || "<root>";
  return null;
};

export function compareRepeatPresentationReports(primary, repeat) {
  const errors = [];
  const primaryValidation = validateWasmWebGpuPresentationReport(primary);
  const repeatValidation = validateWasmWebGpuPresentationReport(repeat);
  if (!primaryValidation.valid) {
    for (const error of primaryValidation.errors) {
      errors.push(`primary report: ${error}`);
    }
  }
  if (!repeatValidation.valid) {
    for (const error of repeatValidation.errors) {
      errors.push(`repeat report: ${error}`);
    }
  }
  if (
    primaryValidation.valid &&
    repeatValidation.valid &&
    primary.status !== repeat.status
  ) {
    errors.push(
      `repeat status mismatch: ${primary.status} vs ${repeat.status}`,
    );
  }
  if (errors.length === 0) {
    const left = canonicalRepeatValue(primary);
    const right = canonicalRepeatValue(repeat);
    const difference = firstRepeatDifference(left, right);
    if (difference) {
      errors.push(
        `repeat reports differ in evidence field ${difference} (only ${REPEAT_VOLATILE_PATHS.join(", ")} may vary)`,
      );
    }
  }
  return {
    valid: errors.length === 0,
    status:
      primaryValidation.valid && repeatValidation.valid
        ? primary.status
        : null,
    errors,
  };
}

const usage =
  "Usage: node tools/validate-wasm-webgpu-presentation-report.mjs [report.json] [--repeat report2.json]";

const runCli = argv => {
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(usage);
    return 0;
  }
  let repeatPath = null;
  const positional = [];
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--repeat") {
      const next = argv[index + 1];
      if (!next || next.startsWith("-")) {
        console.error(`${usage}\n--repeat requires a report path`);
        return 1;
      }
      repeatPath = next;
      index += 1;
      continue;
    }
    if (value.startsWith("-")) {
      console.error(`${usage}\nunknown flag: ${value}`);
      return 1;
    }
    positional.push(value);
  }
  if (positional.length > 1) {
    console.error(`${usage}\nonly one primary report path is accepted`);
    return 1;
  }
  const primaryPath = resolve(positional[0] ?? DEFAULT_REPORT_PATH);
  let primary;
  try {
    primary = JSON.parse(readFileSync(primaryPath, "utf8"));
  } catch (error) {
    console.error(
      `wasm-webgpu-presentation-report: ${primaryPath}: ${error.message}`,
    );
    return 1;
  }
  const validation = validateWasmWebGpuPresentationReport(primary);
  if (!validation.valid) {
    console.error(
      `wasm-webgpu-presentation-report: invalid report at ${primaryPath}`,
    );
    for (const error of validation.errors) {
      console.error(`  - ${error}`);
    }
    return 1;
  }
  if (repeatPath) {
    const resolvedRepeatPath = resolve(repeatPath);
    let repeat;
    try {
      repeat = JSON.parse(readFileSync(resolvedRepeatPath, "utf8"));
    } catch (error) {
      console.error(
        `wasm-webgpu-presentation-report: ${resolvedRepeatPath}: ${error.message}`,
      );
      return 1;
    }
    const comparison = compareRepeatPresentationReports(primary, repeat);
    if (!comparison.valid) {
      console.error(
        `wasm-webgpu-presentation-report: repeat comparison failed for ${primaryPath} vs ${resolvedRepeatPath}`,
      );
      for (const error of comparison.errors) {
        console.error(`  - ${error}`);
      }
      return 1;
    }
    console.log(
      `wasm-webgpu-presentation-report: ${validation.status} (valid); repeat ${resolvedRepeatPath} matches evidence fields except ${REPEAT_VOLATILE_PATHS.join(", ")}`,
    );
    return 0;
  }
  console.log(
    `wasm-webgpu-presentation-report: ${validation.status} (valid)`,
  );
  return 0;
};

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
const modulePath = fileURLToPath(import.meta.url);

if (invokedPath === modulePath) {
  process.exitCode = runCli(process.argv.slice(2));
}
