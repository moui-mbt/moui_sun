#!/usr/bin/env node

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  ASSET_EXPECTATIONS,
  CANONICAL_PATHS,
  CLAIM_KEYS,
  CLAIM_SCOPE,
  EVIDENCE_BOUNDARY,
  EXPECTED_PADDED_BYTE_COUNT,
  EXPECTED_PADDING_BYTES_PER_ROW,
  EXPECTED_PIXEL_COUNT,
  EXPECTED_RGBA_BYTE_COUNT,
  EXPECTED_ROW_STRIDE_BYTES,
  EXPECTED_SCENE_CHECKSUM,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  EXPECTED_SOURCE_ROW_BYTES,
  PRESENTER_ROUTE,
  PROBE_LABEL,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  SCENE_LABEL,
  SYSTEM_BROWSER_CANDIDATES,
  UNAVAILABLE_STAGES,
  validateWasmWebGpuPresentationReport,
  fnv1a64,
  decodeCanonicalBase64,
} from "../tools/validate-wasm-webgpu-presentation-report.mjs";
import {
  buildProbeLaunchArgs,
  CdpClient,
  cleanupResources,
  findSystemBrowser,
  launchChrome,
  waitForProbeResult,
} from "./run-wasm-webgpu-probe.mjs";
import { loadSunFrameFixture } from "../tests/wasm_webgpu_presentation_probe/sun-frame-fixture.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");
const artifactDir = join(root, "artifacts", "wasm-webgpu-presentation-probe");
const assetsDir = join(artifactDir, "assets");
const wasmPath = join(
  root,
  "_build",
  "wasm-gc",
  "debug",
  "build",
  "wzzc-dev",
  "moui_sun_tests",
  "wasm_smoke",
  "wasm_smoke.wasm",
);

export const PRESENTATION_RESULT_KEY =
  "__MOUI_SUN_WEBGPU_PRESENTATION_PROBE__";
export const PRESENTATION_REPORT_PATH = CANONICAL_PATHS.report;
export const PRESENTATION_ARTIFACT_DIR =
  "artifacts/wasm-webgpu-presentation-probe";
export const SYSTEM_BROWSER_SEARCHES = Object.freeze([
  ...SYSTEM_BROWSER_CANDIDATES,
]);

const reportPath = join(root, CANONICAL_PATHS.report);
const summaryPath = join(root, CANONICAL_PATHS.summary);
const logPath = join(root, CANONICAL_PATHS.log);

const toRepoPath = path => relative(root, path).replaceAll("\\", "/");
const paths = Object.freeze({ ...CANONICAL_PATHS });

const isRecord = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isNonEmptyString = value =>
  typeof value === "string" && value.trim().length > 0;

export const buildPresentationLaunchArgs = browser =>
  buildProbeLaunchArgs(browser);

export const buildPresentationConfig = () => ({
  canvasId: "sun-wasm-smoke",
  width: EXPECTED_SCENE_WIDTH,
  height: EXPECTED_SCENE_HEIGHT,
  expectedChecksum: EXPECTED_SCENE_CHECKSUM,
  assetKeys: {
    font: ASSET_EXPECTATIONS.font.key,
    image: ASSET_EXPECTATIONS.image.key,
  },
  assetHashes: {
    font: ASSET_EXPECTATIONS.font.hash,
    image: ASSET_EXPECTATIONS.image.hash,
  },
  evidenceBoundary: EVIDENCE_BOUNDARY,
});

export const buildAssetsEvidence = (fontBytes, imageBytes) => {
  const fontHash = fnv1a64(fontBytes);
  const imageHash = fnv1a64(imageBytes);
  if (fontBytes.length !== ASSET_EXPECTATIONS.font.byteCount) {
    throw new Error(
      `font asset has ${fontBytes.length} bytes, expected ${ASSET_EXPECTATIONS.font.byteCount}`,
    );
  }
  if (imageBytes.length !== ASSET_EXPECTATIONS.image.byteCount) {
    throw new Error(
      `image asset has ${imageBytes.length} bytes, expected ${ASSET_EXPECTATIONS.image.byteCount}`,
    );
  }
  if (fontHash !== ASSET_EXPECTATIONS.font.hash) {
    throw new Error(
      `font asset hash ${fontHash} does not match expected ${ASSET_EXPECTATIONS.font.hash}`,
    );
  }
  if (imageHash !== ASSET_EXPECTATIONS.image.hash) {
    throw new Error(
      `image asset hash ${imageHash} does not match expected ${ASSET_EXPECTATIONS.image.hash}`,
    );
  }
  return {
    font: {
      key: ASSET_EXPECTATIONS.font.key,
      byteCount: fontBytes.length,
      hash: fontHash,
    },
    image: {
      key: ASSET_EXPECTATIONS.image.key,
      byteCount: imageBytes.length,
      hash: imageHash,
    },
  };
};

const runCommand = (command, args, options = {}) => {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    timeout: 120000,
    ...options,
  });
  if (result.error) {
    throw new Error(
      `${command} ${args.join(" ")} failed to launch: ${result.error.message}`,
    );
  }
  if (result.status !== 0) {
    const stderr = String(result.stderr ?? "").trim().slice(0, 4000);
    const stdout = String(result.stdout ?? "").trim().slice(0, 4000);
    throw new Error(
      `${command} ${args.join(" ")} failed with status ${result.status}${stderr ? `\n${stderr}` : ""}${stdout ? `\n${stdout}` : ""}`,
    );
  }
  return result;
};

const prepareFixtures = () => {
  mkdirSync(assetsDir, { recursive: true });
  const native = runCommand("moon", [
    "run",
    "tests/wasm_smoke_reference",
    "--target",
    "native",
    "--",
    "--dump-assets",
    assetsDir,
  ]);
  const referenceLine = String(native.stdout ?? "")
    .split(/\r?\n/)
    .map(value => value.trim())
    .filter(value => value.startsWith('{"target":"native"'))
    .at(-1);
  if (!referenceLine) {
    throw new Error("native Sun smoke reference did not print its checksum");
  }
  let reference;
  try {
    reference = JSON.parse(referenceLine);
  } catch (error) {
    throw new Error(
      `native Sun smoke reference printed invalid JSON: ${error.message}`,
    );
  }
  if (
    reference.target !== "native" ||
    reference.width !== EXPECTED_SCENE_WIDTH ||
    reference.height !== EXPECTED_SCENE_HEIGHT ||
    String(reference.checksum ?? "") !== EXPECTED_SCENE_CHECKSUM
  ) {
    throw new Error(
      `native Sun reference does not match the documented 96x64 baseline ${EXPECTED_SCENE_CHECKSUM}: ${referenceLine}`,
    );
  }

  const fontBytes = readFileSync(join(assetsDir, "font.ttf"));
  const imageBytes = readFileSync(join(assetsDir, "image.rgba"));
  const assets = buildAssetsEvidence(fontBytes, imageBytes);

  runCommand("moon", ["build", "tests/wasm_smoke", "--target", "wasm-gc"]);
  const wasmBytes = readFileSync(wasmPath);
  if (
    wasmBytes.length <= 8 ||
    wasmBytes[0] !== 0x00 ||
    wasmBytes[1] !== 0x61 ||
    wasmBytes[2] !== 0x73 ||
    wasmBytes[3] !== 0x6d
  ) {
    throw new Error("built wasm smoke artifact is missing the wasm binary header");
  }
  return { native: reference, wasmBytes, fontBytes, imageBytes, assets };
};

const serverError = message => ({
  body: Buffer.from(message, "utf8"),
  contentType: "text/plain; charset=utf-8",
});

export const startPresentationServer = async fixtures => {
  const routes = new Map([
    [
      `/${CANONICAL_PATHS.page}`,
      {
        body: fixtures.pageHtml,
        contentType: "text/html; charset=utf-8",
      },
    ],
    [
      `/${CANONICAL_PATHS.module}`,
      {
        body: fixtures.module,
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      `/${CANONICAL_PATHS.contract}`,
      {
        body: fixtures.contractModule,
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      `/${CANONICAL_PATHS.runtime}`,
      {
        body: fixtures.runtimeModule,
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      "/__presentation/config.json",
      {
        body: Buffer.from(
          `${JSON.stringify(fixtures.config, null, 2)}\n`,
          "utf8",
        ),
        contentType: "application/json; charset=utf-8",
      },
    ],
    [
      "/__presentation/wasm.wasm",
      {
        body: fixtures.wasmBytes,
        contentType: "application/wasm",
      },
    ],
    [
      "/__presentation/assets/font.ttf",
      {
        body: fixtures.fontBytes,
        contentType: "application/octet-stream",
      },
    ],
    [
      "/__presentation/assets/image.rgba",
      {
        body: fixtures.imageBytes,
        contentType: "application/octet-stream",
      },
    ],
  ]);

  const server = createServer((request, response) => {
    if (request.method !== "GET") {
      response.writeHead(405, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end("method not allowed");
      return;
    }
    const pathname = new URL(
      request.url ?? "/",
      "http://127.0.0.1",
    ).pathname;
    if (pathname === "/favicon.ico") {
      response.writeHead(204);
      response.end();
      return;
    }
    const entry = routes.get(pathname);
    if (!entry) {
      const error = serverError(`unknown presentation probe route: ${pathname}`);
      response.writeHead(404, {
        "Content-Type": error.contentType,
        "Content-Length": error.body.length,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      response.end(error.body);
      return;
    }
    response.writeHead(200, {
      "Content-Type": entry.contentType,
      "Content-Length": entry.body.length,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(entry.body);
  });

  return new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("presentation probe server did not bind an IPv4 port"));
        return;
      }
      resolveListen({ server, port: address.port });
    });
  });
};

const verifySunFrame = (pageResult, assets) => {
  if (!isRecord(pageResult.sunFrame)) {
    throw new Error(
      "browser page did not return the observed Sun CPU frame evidence",
    );
  }
  const sunFrame = pageResult.sunFrame;
  if (
    sunFrame.width !== EXPECTED_SCENE_WIDTH ||
    sunFrame.height !== EXPECTED_SCENE_HEIGHT ||
    sunFrame.pixelCount !== EXPECTED_PIXEL_COUNT ||
    sunFrame.rgbaByteCount !== EXPECTED_RGBA_BYTE_COUNT ||
    sunFrame.rowBytes !== EXPECTED_SOURCE_ROW_BYTES
  ) {
    throw new Error(
      `Sun CPU frame metadata must be 96x64 (6144 pixels, 24576 RGBA bytes, 384-byte source rows): ${JSON.stringify({
        width: sunFrame.width,
        height: sunFrame.height,
        pixelCount: sunFrame.pixelCount,
        rgbaByteCount: sunFrame.rgbaByteCount,
        rowBytes: sunFrame.rowBytes,
      })}`,
    );
  }
  for (const [key, expected] of [
    ["expectedChecksum", EXPECTED_SCENE_CHECKSUM],
    ["wasmReportedChecksum", EXPECTED_SCENE_CHECKSUM],
    ["presentedChecksum", EXPECTED_SCENE_CHECKSUM],
    ["domReadbackChecksum", EXPECTED_SCENE_CHECKSUM],
    ["presentedByteLength", EXPECTED_RGBA_BYTE_COUNT],
    ["domReadbackByteLength", EXPECTED_RGBA_BYTE_COUNT],
  ]) {
    if (sunFrame[key] !== expected) {
      throw new Error(
        `Sun CPU frame field ${key} must be ${JSON.stringify(expected)}, got ${JSON.stringify(sunFrame[key])}`,
      );
    }
  }
  if (
    !isRecord(assets) ||
    sunFrame.bridgeFontHash !== assets.font?.hash ||
    sunFrame.fallbackFontHash !== assets.font?.hash ||
    sunFrame.bridgeImageHash !== assets.image?.hash
  ) {
    throw new Error(
      "Sun CPU frame asset bridge hashes do not match the served font/image evidence",
    );
  }
  if (
    sunFrame.bridgeEnabled !== true ||
    sunFrame.presentCount !== 1 ||
    sunFrame.surfaceCanvasMatchesDomCanvas !== true ||
    sunFrame.fakeCanvas !== false ||
    sunFrame.presentedMatchesDomReadback !== true
  ) {
    throw new Error(
      "Sun CPU frame evidence must record one enabled real DOM Canvas2D presentation",
    );
  }
  const presentedBytes = decodeCanonicalBase64(sunFrame.presentedBase64);
  if (!presentedBytes) {
    throw new Error("Sun CPU frame presentedBase64 is not canonical base64");
  }
  if (presentedBytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
    throw new Error(
      `Sun CPU frame presentedBase64 must decode to ${EXPECTED_RGBA_BYTE_COUNT} bytes, got ${presentedBytes.length}`,
    );
  }
  if (fnv1a64(presentedBytes) !== EXPECTED_SCENE_CHECKSUM) {
    throw new Error(
      "Sun CPU frame presented bytes do not match the FNV-1a64 baseline",
    );
  }
  const fixture = loadSunFrameFixture();
  if (
    Buffer.compare(Buffer.from(presentedBytes), Buffer.from(fixture.bytes)) !==
    0
  ) {
    throw new Error(
      "Sun CPU frame presented bytes are not byte-identical to the deterministic Sun scene fixture",
    );
  }
  if (sunFrame.domReadbackBase64 !== undefined) {
    const domBytes = decodeCanonicalBase64(sunFrame.domReadbackBase64);
    if (!domBytes || domBytes.length !== EXPECTED_RGBA_BYTE_COUNT) {
      throw new Error(
        `Sun CPU frame domReadbackBase64 must decode to ${EXPECTED_RGBA_BYTE_COUNT} bytes`,
      );
    }
    if (
      Buffer.compare(Buffer.from(domBytes), Buffer.from(presentedBytes)) !== 0
    ) {
      throw new Error(
        "DOM Canvas2D getImageData bytes are not byte-identical to WebHostSurface.lastFrame",
      );
    }
  }
  if (!isRecord(sunFrame.canvas)) {
    throw new Error("Sun CPU frame evidence must include real DOM canvas details");
  }
  if (
    sunFrame.canvas.tagName !== "CANVAS" ||
    sunFrame.canvas.domCanvas !== true ||
    sunFrame.canvas.inDom !== true ||
    sunFrame.canvas.contextType !== "2d" ||
    sunFrame.canvas.contextIsCanvasRenderingContext2D !== true ||
    sunFrame.canvas.width !== EXPECTED_SCENE_WIDTH ||
    sunFrame.canvas.height !== EXPECTED_SCENE_HEIGHT ||
    sunFrame.canvas.putImageDataCalls !== 1 ||
    sunFrame.canvas.putImageDataSmokeCanvasCalls !== 1 ||
    sunFrame.canvas.getImageDataCalls !== 1
  ) {
    throw new Error(
      "Sun CPU frame evidence did not observe the real DOM Canvas2D route exactly once",
    );
  }
};

const claimsEvidence = () =>
  Object.fromEntries(CLAIM_KEYS.map(key => [key, false]));

const baseReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: new Date().toISOString(),
  probe: PROBE_LABEL,
  scene: SCENE_LABEL,
  target: "wasm-gc",
  presenterRoute: PRESENTER_ROUTE,
  sceneSize: {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
  },
  pixelCount: EXPECTED_PIXEL_COUNT,
  rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
  layout: {
    sourceRowBytes: EXPECTED_SOURCE_ROW_BYTES,
    rowStrideBytes: EXPECTED_ROW_STRIDE_BYTES,
    paddingBytesPerRow: EXPECTED_PADDING_BYTES_PER_ROW,
    paddedByteCount: EXPECTED_PADDED_BYTE_COUNT,
    unpaddedByteCount: EXPECTED_RGBA_BYTE_COUNT,
  },
  claimsScope: CLAIM_SCOPE,
  claims: claimsEvidence(),
  paths: { ...paths },
});

const browserEvidence = (browser, chrome, pageResult) => {
  const userAgent =
    isNonEmptyString(pageResult.userAgent)
      ? pageResult.userAgent
      : chrome.versionInfo?.["User-Agent"];
  if (!isNonEmptyString(userAgent)) {
    throw new Error("browser evidence omitted navigator.userAgent");
  }
  if (!isNonEmptyString(chrome.versionInfo?.Browser)) {
    throw new Error("CDP /json/version omitted the browser version");
  }
  const launchArgs = chrome.args.filter(
    value =>
      typeof value === "string" &&
      value.startsWith("--") &&
      !value.startsWith("--user-data-dir="),
  );
  return {
    binary: browser.binary,
    binaryPath: browser.binaryPath,
    binaryVersion: browser.binaryVersion,
    version: chrome.versionInfo.Browser,
    userAgent,
    headless: true,
    headlessFlag: browser.headlessFlag,
    remoteDebugging: true,
    remoteDebuggingPort: chrome.port,
    launchArgs,
    searched: [...SYSTEM_BROWSER_SEARCHES],
  };
};

export const normalizePresentationResult = (
  pageResult,
  browser,
  chrome,
  assetsEvidence,
) => {
  if (!pageResult || pageResult.ok !== true) {
    throw new Error(
      `WebGPU presentation probe page reported failure: ${pageResult?.error ?? "unknown error"}`,
    );
  }
  if (!isRecord(pageResult.page)) {
    throw new Error("browser page omitted navigator.gpu page evidence");
  }
  verifySunFrame(pageResult, assetsEvidence);
  const browserReport = browserEvidence(browser, chrome, pageResult);
  const assets = {
    font: { ...assetsEvidence.font },
    image: { ...assetsEvidence.image },
  };
  const sunFrame = {
    ...pageResult.sunFrame,
  };
  delete sunFrame.domReadbackBase64;

  const common = {
    ...baseReport(),
    browser: browserReport,
    assets,
    page: pageResult.page,
    sunFrame,
  };

  if (pageResult.unavailableStage !== undefined) {
    const stage = pageResult.unavailableStage;
    if (!UNAVAILABLE_STAGES.includes(stage)) {
      throw new Error(
        `browser page reported an unknown unavailable stage: ${JSON.stringify(stage)}`,
      );
    }
    if (
      !isNonEmptyString(pageResult.unavailableReason) ||
      pageResult.unavailableReason.trim().length < 20
    ) {
      throw new Error(
        `browser page unavailable stage "${stage}" must include an exact fail-closed reason`,
      );
    }
    const report = {
      ...common,
      status: "unavailable",
      unavailableStage: stage,
      unavailableReason: pageResult.unavailableReason,
    };
    if (pageResult.attempts !== undefined) report.attempts = pageResult.attempts;
    if (pageResult.adapter !== undefined) report.adapter = pageResult.adapter;
    if (pageResult.device !== undefined) report.device = pageResult.device;
    return report;
  }

  return {
    ...common,
    status: "passed",
    attempts: pageResult.attempts,
    adapter: pageResult.adapter,
    device: pageResult.device,
    upload: pageResult.upload,
    shader: pageResult.shader,
    pipeline: pageResult.pipeline,
    render: pageResult.render,
    copy: pageResult.copy,
    readback: pageResult.readback,
    counters: pageResult.counters,
  };
};

export const buildPresentationSkipReport = () => ({
  ...baseReport(),
  status: "skipped",
  browser: {
    binary: null,
    binaryPath: null,
    binaryVersion: null,
    version: null,
    userAgent: null,
    headless: false,
    headlessFlag: null,
    remoteDebugging: false,
    remoteDebuggingPort: null,
    launchArgs: null,
    searched: [...SYSTEM_BROWSER_SEARCHES],
  },
  skipCode: "no-system-browser-binary",
  skipReason:
    "No system Chrome/Chromium binary was found in PATH among google-chrome, google-chrome-stable, chromium, chromium-browser, or chrome, so the WebGPU presentation probe was not run and no adapter, device, pipeline, or readback evidence was observed",
});

export const buildPresentationFailedReport = (browser, error) => ({
  ...baseReport(),
  status: "failed",
  browser: {
    binary: browser?.binary ?? null,
    binaryPath: browser?.binaryPath ?? null,
    binaryVersion: browser?.binaryVersion ?? null,
    version: null,
    userAgent: null,
    headless: false,
    headlessFlag: browser?.headlessFlag ?? null,
    remoteDebugging: false,
    remoteDebuggingPort: null,
    launchArgs: null,
    searched: [...SYSTEM_BROWSER_SEARCHES],
  },
  failureReason: String(error?.stack ?? error).slice(0, 8000),
});

const clipLogText = (value, limit = 4000) => {
  const text = String(value ?? "").trim() || "<empty>";
  return text.length > limit ? `${text.slice(0, limit)}\n<truncated>` : text;
};

export const collectLiveEvidence = async browser => {
  collectLiveEvidence.lastWarnings = [];
  collectLiveEvidence.lastDiagnostics = null;
  let server = null;
  let chrome = null;
  let cdp = null;
  try {
    const prepared = prepareFixtures();
    const config = buildPresentationConfig();
    const fixtures = {
      pageHtml: readFileSync(join(root, CANONICAL_PATHS.page)),
      module: readFileSync(join(root, CANONICAL_PATHS.module)),
      contractModule: readFileSync(join(root, CANONICAL_PATHS.contract)),
      runtimeModule: readFileSync(join(root, CANONICAL_PATHS.runtime)),
      config,
      wasmBytes: prepared.wasmBytes,
      fontBytes: prepared.fontBytes,
      imageBytes: prepared.imageBytes,
    };
    const serverInfo = await startPresentationServer(fixtures);
    server = serverInfo.server;
    const pageUrl = `http://127.0.0.1:${serverInfo.port}/${CANONICAL_PATHS.page}`;
    chrome = await launchChrome(browser, pageUrl);
    cdp = new CdpClient(chrome.target.webSocketDebuggerUrl);
    await cdp.connect();
    const pageResult = await waitForProbeResult(cdp, {
      resultKey: PRESENTATION_RESULT_KEY,
      timeoutMs: 45000,
      label: "WebGPU presentation probe",
    });
    const report = normalizePresentationResult(
      pageResult,
      browser,
      chrome,
      prepared.assets,
    );
    const validation = validateWasmWebGpuPresentationReport(report);
    if (!validation.valid) {
      throw new Error(
        `generated WebGPU presentation report failed validation: ${validation.errors.join("; ")}`,
      );
    }
    return {
      report,
      chromeInfo: {
        versionInfo: chrome.versionInfo,
        port: chrome.port,
        args: chrome.args,
        stdout: chrome.stdout(),
        stderr: chrome.stderr(),
      },
    };
  } finally {
    collectLiveEvidence.lastDiagnostics = chrome
      ? {
          port: chrome.port,
          versionInfo: chrome.versionInfo,
          stdout: chrome.stdout(),
          stderr: chrome.stderr(),
        }
      : null;
    collectLiveEvidence.lastWarnings = await cleanupResources({
      cdp,
      chrome,
      server,
    });
  }
};

const summaryForPassed = report => `# MoUI-Sun wasm-gc bounded WebGPU presentation probe

Status: **PASSED** (bounded Sun CPU-frame WebGPU presentation/readback probe only)

- Evidence boundary: \`${report.evidenceBoundary}\`
- Browser: \`${report.browser.binary}\` \`${report.browser.version}\` (\`${report.browser.binaryVersion}\`), headless via CDP
- Launch args: ${report.browser.launchArgs.map(value => `\`${value}\``).join(", ")}
- Adapter: vendor \`${report.adapter.info.vendor}\`, architecture \`${report.adapter.info.architecture}\`, fallback=${report.adapter.isFallbackAdapter}, features=${report.adapter.features.length}, limits=${report.adapter.limitsCount}
- Adapter info: ${JSON.stringify(report.adapter.info)}
- Shared Sun wasm-gc scene: ${report.scene}; 96x64 = 6144 pixels / 24576 unpadded RGBA bytes (384-byte source row)
- Real DOM Canvas2D route: Canvas2D putImageData=${report.sunFrame.canvas.putImageDataCalls}, smoke-canvas putImageData=${report.sunFrame.canvas.putImageDataSmokeCanvasCalls}, getImageData=${report.sunFrame.canvas.getImageDataCalls}; wasm/presented/dom checksums \`${report.sunFrame.wasmReportedChecksum}\` / \`${report.sunFrame.presentedChecksum}\` / \`${report.sunFrame.domReadbackChecksum}\`
- Upload: 96x64 \`rgba8unorm\` texture usage COPY_DST|TEXTURE_BINDING; 384 -> 512 row stride, 128 padding bytes/row, 32768 padded bytes, 32768-byte upload (strip to 24576 unpadded)
- WGSL / pipeline: compiled module, errors 0, entry points \`vertex_main\` / \`fragment_main\`; \`textureLoad\` fullscreen quad (6 vertices), offscreen 96x64 \`rgba8unorm\` target with RENDER_ATTACHMENT|COPY_SRC
- Render / copy: renderPasses=${report.render.renderPasses}, drawCalls=${report.render.drawCalls}; copy operations=${report.copy.copyOperations}, bytesPerRow=${report.copy.bytesPerRow}, rowsPerImage=${report.copy.rowsPerImage}, readback buffer=${report.copy.bufferSize} bytes usage MAP_READ|COPY_DST
- Readback: 24576 unpadded bytes after stripping 128 bytes/row padding; FNV-1a64 checksum \`${report.readback.checksum}\`; byte-identical to the Sun CPU frame=${report.readback.byteIdenticalToCpuFrame}; canonical presented/readback base64 retained in \`report.json\`
- Counters: uploads=${report.counters.textureUploads}, shader modules=${report.counters.shaderModulesCreated}, pipelines=${report.counters.renderPipelinesCreated}, render passes=${report.counters.renderPasses}, draw calls=${report.counters.drawCalls}, copies=${report.counters.copyOperations}, submitted command buffers=${report.counters.submittedCommandBuffers}

This bounded observation proves only that the Sun wasm-gc CPU-rendered frame can be
uploaded to WebGPU, copied through a \`textureLoad\` quad into an offscreen
\`rgba8unorm\` target, copied back, and read byte-identically on the reported
headless SwiftShader/Vulkan software adapter. There is no full Sun WebGPU rendering,
no hardware GPU evidence, no physical-browser L3 evidence, no timing, no parity,
no superiority, and no gate pass. It is not a production Sun WebGPU renderer or
host surface, and it does not rasterize Sun geometry on the GPU. The Canvas2D
route remains the only production Sun web presentation route.
`;

const summaryForUnavailable = report => {
  const attemptLine = report.attempts
    ? `- requestAdapter attempts: ${report.attempts.map(attempt => `${attempt.powerPreference}=adapterFound:${attempt.adapterFound}`).join(", ")}`
    : "- requestAdapter attempts: not requested";
  const adapterLine = report.adapter
    ? `- Adapter observation: vendor=${report.adapter.info?.vendor ?? "unknown"}, architecture=${report.adapter.info?.architecture ?? "unknown"}, fallback=${report.adapter.isFallbackAdapter}`
    : "- Adapter observation: none recorded";
  const deviceLine = report.device
    ? `- Device observation: present=${report.device.present}, queuePresent=${report.device.queuePresent}`
    : "- Device observation: none recorded";
  return `# MoUI-Sun wasm-gc bounded WebGPU presentation probe

Status: **UNAVAILABLE** (fail-closed at stage \`${report.unavailableStage}\`)

- Evidence boundary: \`${report.evidenceBoundary}\`
- Browser: \`${report.browser.binary}\` \`${report.browser.version}\` (\`${report.browser.binaryVersion}\`), headless via CDP
- Launch args: ${report.browser.launchArgs.map(value => `\`${value}\``).join(", ")}
- Secure context: ${report.page.secureContext}; navigator.gpu present: ${report.page.hasGpu} (${report.page.gpuType})
- Sun CPU frame observed: 96x64 = 6144 pixels / 24576 unpadded RGBA bytes; checksum \`${report.sunFrame.presentedChecksum}\`, DOM readback checksum \`${report.sunFrame.domReadbackChecksum}\`, byte-identical to DOM=${report.sunFrame.presentedMatchesDomReadback}
- Unavailable stage: \`${report.unavailableStage}\`
- Reason: ${report.unavailableReason}
${attemptLine}
${adapterLine}
${deviceLine}
- Transfer evidence: none recorded for upload/shader/pipeline/render/copy/readback/counters beyond the reported stage
${collectLiveEvidence.lastWarnings?.length ? `- Cleanup warnings: ${collectLiveEvidence.lastWarnings.join("; ")}` : "- Cleanup warnings: none"}

This is honest absence/fail-closed evidence only. It is not a passed presentation
claim, and no adapter, device, pipeline, or pixel result is fabricated beyond the
stage above. There is no full Sun WebGPU rendering, no hardware GPU evidence, no
physical-browser L3 evidence, no timing, no parity, no superiority, and no gate pass.
The Canvas2D route remains the only production Sun web presentation route.
`;
};

const summaryForSkipped = () => `# MoUI-Sun wasm-gc bounded WebGPU presentation probe

Status: **SKIPPED**

- Skip code: \`no-system-browser-binary\`
- Browser candidates searched in PATH: ${SYSTEM_BROWSER_SEARCHES.map(value => `\`${value}\``).join(", ")}
- Evidence boundary: \`${EVIDENCE_BOUNDARY}\`

No system Chrome/Chromium binary was found in PATH, so the bounded WebGPU
presentation probe was **not observed**. This explicit SKIP is absence evidence
only: no browser, Sun frame presentation, adapter, device, pipeline, or readback
evidence exists. It is not a passed claim, and there is no full Sun WebGPU
rendering, no hardware GPU evidence, no physical-browser L3 evidence, no timing,
no parity, no superiority, and no gate pass.
`;

const summaryForFailed = report => `# MoUI-Sun wasm-gc bounded WebGPU presentation probe

Status: **FAILED**

- Failure reason: ${report.failureReason}
- Evidence boundary: \`${report.evidenceBoundary}\`

The runner failed before producing validated passed/unavailable/skipped evidence.
The failed report is intentionally rejected by the validator and CI fails closed.
`;

const writeReportPair = report => {
  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  const summary =
    report.status === "passed"
      ? summaryForPassed(report)
      : report.status === "unavailable"
        ? summaryForUnavailable(report)
        : report.status === "skipped"
          ? summaryForSkipped()
          : summaryForFailed(report);
  writeFileSync(summaryPath, summary);
};

const writeRunLog = lines => {
  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(logPath, `${lines.map(line => clipLogText(line, 4000)).join("\n")}\n`);
};

const runLogForLaunched = (report, chromeInfo) => [
  `Status: ${report.status}${report.unavailableStage ? ` (${report.unavailableStage})` : ""}`,
  `Binary: ${report.browser.binaryPath}`,
  `Binary version: ${report.browser.binaryVersion}`,
  `CDP version: ${report.browser.version}`,
  `User-Agent: ${report.browser.userAgent}`,
  `Headless flag: ${report.browser.headlessFlag}`,
  `Remote debugging port: ${chromeInfo.port}`,
  `Chrome arguments: ${chromeInfo.args.join(" ")}`,
  `Launched page URL: http://127.0.0.1:<server-port>/${paths.page}`,
  `Scene frame: 96x64, 6144 pixels, 24576 unpadded RGBA bytes, checksum ${report.sunFrame.presentedChecksum}`,
  "Chrome stdout:",
  clipLogText(chromeInfo.stdout),
  "Chrome stderr:",
  clipLogText(chromeInfo.stderr),
  `Cleanup warnings: ${collectLiveEvidence.lastWarnings?.length ? collectLiveEvidence.lastWarnings.join("; ") : "<none>"}`,
  report.status === "passed"
    ? `Readback checksum: ${report.readback.checksum}; byteCount=${report.readback.byteCount}; counters: uploads=${report.counters.textureUploads}, pipelines=${report.counters.renderPipelinesCreated}, renderPasses=${report.counters.renderPasses}, copies=${report.counters.copyOperations}`
    : report.status === "unavailable"
      ? `Unavailable stage: ${report.unavailableStage}; reason: ${report.unavailableReason}`
      : "",
];

const main = async () => {
  mkdirSync(artifactDir, { recursive: true });
  const browser = findSystemBrowser();
  if (!browser) {
    const report = buildPresentationSkipReport();
    const validation = validateWasmWebGpuPresentationReport(report);
    if (!validation.valid) {
      console.error(
        `wasm-webgpu-presentation-probe: generated skip report failed validation: ${validation.errors.join("; ")}`,
      );
      return 1;
    }
    writeReportPair(report);
    writeRunLog([
      "Status: skipped",
      `Skip reason: ${report.skipReason}`,
      `Searched: ${report.browser.searched.join(", ")}`,
    ]);
    console.log(
      `wasm-webgpu-presentation-probe: skipped (${report.skipCode}); ${report.skipReason}`,
    );
    console.log(`  evidence: ${toRepoPath(reportPath)}`);
    console.log(`  summary: ${toRepoPath(summaryPath)}`);
    return 0;
  }
  try {
    const { report, chromeInfo } = await collectLiveEvidence(browser);
    writeReportPair(report);
    writeRunLog(runLogForLaunched(report, chromeInfo));
    console.log(
      `wasm-webgpu-presentation-probe: ${report.status}${report.unavailableStage ? ` (${report.unavailableStage})` : ""}${report.status === "passed" ? `, readback=${report.readback.checksum}, byteCount=${report.readback.byteCount}` : ""}`,
    );
    console.log(`  browser: ${browser.binary} (${chromeInfo.versionInfo.Browser})`);
    console.log(`  scene: 96x64 / 6144 pixels / 24576 unpadded RGBA bytes`);
    console.log(`  boundary: ${report.evidenceBoundary}`);
    console.log(`  evidence: ${toRepoPath(reportPath)}`);
    console.log(`  summary: ${toRepoPath(summaryPath)}`);
    // Honest unavailable is validated evidence and is not a step failure.
    // Only setup/probe failure exits nonzero.
    return 0;
  } catch (error) {
    const report = buildPresentationFailedReport(browser, error);
    writeReportPair(report);
    writeRunLog([
      "Status: failed",
      `Failure reason: ${report.failureReason}`,
      `Error stack: ${error?.stack ?? "<none>"}`,
      collectLiveEvidence.lastDiagnostics
        ? `Chrome port: ${collectLiveEvidence.lastDiagnostics.port}\nChrome stdout:\n${clipLogText(collectLiveEvidence.lastDiagnostics.stdout)}\nChrome stderr:\n${clipLogText(collectLiveEvidence.lastDiagnostics.stderr)}`
        : "Chrome diagnostics: none captured",
      `Cleanup warnings: ${collectLiveEvidence.lastWarnings?.length ? collectLiveEvidence.lastWarnings.join("; ") : "<none>"}`,
    ]);
    console.error(
      `wasm-webgpu-presentation-probe: FAILED: ${report.failureReason}`,
    );
    console.error(`  evidence: ${toRepoPath(reportPath)}`);
    console.error(`  summary: ${toRepoPath(summaryPath)}`);
    console.error(`  log: ${toRepoPath(logPath)}`);
    return 1;
  }
};

const armExitWatchdog = exitCode => {
  process.exitCode = exitCode;
  const watchdog = setTimeout(() => process.exit(exitCode), 1000);
  watchdog.unref();
};

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
const modulePath = fileURLToPath(import.meta.url);

if (invokedPath === modulePath) {
  main()
    .then(armExitWatchdog)
    .catch(error => {
      console.error(
        `wasm-webgpu-presentation-probe: fatal setup error: ${error.stack ?? error}`,
      );
      armExitWatchdog(1);
    });
}
