import { createSunWebImports } from "../../moui_sun_renderer/web/runtime.js";

import {
  acquireWebGpuDevice,
  EVIDENCE_BOUNDARY,
  EXPECTED_SCENE_CHECKSUM,
  fnv1a64,
  PIXEL_COUNT,
  RGBA_BYTE_COUNT,
  runPresentationTransfer,
  SCENE_HEIGHT,
  SCENE_LABEL,
  SCENE_WIDTH,
  SOURCE_ROW_BYTES,
  bytesToBase64,
} from "./contract.mjs";

const RESULT_KEY = "__MOUI_SUN_WEBGPU_PRESENTATION_PROBE__";
const CANVAS_ID = "sun-wasm-smoke";

const bytesToBase64Page = bytes => bytesToBase64(bytes);

const joinU64 = (high, low) =>
  ((BigInt(high >>> 0) << 32n) | BigInt(low >>> 0)).toString();

const fetchBytes = async path => {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
};

const fetchJson = async path => {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`${path} returned HTTP ${response.status}`);
  }
  return response.json();
};

const executeSunScene = async config => {
  const wasmBytes = await fetchBytes("/__presentation/wasm.wasm");
  const fontBytes = await fetchBytes("/__presentation/assets/font.ttf");
  const imageBytes = await fetchBytes("/__presentation/assets/image.rgba");
  const module = await WebAssembly.compile(wasmBytes);

  const canvas = document.getElementById(config.canvasId);
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error(`#${config.canvasId} is not a real HTMLCanvasElement`);
  }
  if (!canvas.isConnected || canvas.parentElement !== document.body) {
    throw new Error(`#${config.canvasId} is not attached to document.body`);
  }
  canvas.width = config.width;
  canvas.height = config.height;
  const context = canvas.getContext("2d");
  if (!(context instanceof CanvasRenderingContext2D)) {
    throw new Error("DOM canvas getContext('2d') did not return Canvas2D");
  }
  delete canvas.lastFrame;
  delete canvas.frameCount;

  const runtime = createSunWebImports();
  runtime.registerAsset(config.assetKeys.font, fontBytes);
  runtime.registerAsset(config.assetKeys.image, imageBytes);

  let reported = null;
  const imports = {
    sun_web: runtime,
    sun_smoke: {
      report(
        checksumHigh,
        checksumLow,
        bridgeFontHigh,
        bridgeFontLow,
        bridgeImageHigh,
        bridgeImageLow,
        fallbackFontHigh,
        fallbackFontLow,
        bridgeEnabled,
        presentCount,
      ) {
        reported = {
          checksum: joinU64(checksumHigh, checksumLow),
          bridgeFontHash: joinU64(bridgeFontHigh, bridgeFontLow),
          bridgeImageHash: joinU64(bridgeImageHigh, bridgeImageLow),
          fallbackFontHash: joinU64(fallbackFontHigh, fallbackFontLow),
          bridgeEnabled: bridgeEnabled === 1,
          presentCount: Number(presentCount),
        };
      },
    },
  };

  const counter = {
    putImageDataCalls: 0,
    putImageDataSmokeCanvasCalls: 0,
    getImageDataCalls: 0,
  };
  const prototype = CanvasRenderingContext2D.prototype;
  const originalPutImageData = prototype.putImageData;
  const originalGetImageData = prototype.getImageData;
  let presentedBytes;
  let domReadbackBytes;
  let surfaceCanvas;
  try {
    Object.defineProperty(prototype, "putImageData", {
      configurable: true,
      writable: true,
      value: function (...args) {
        counter.putImageDataCalls += 1;
        if (this.canvas?.id === config.canvasId) {
          counter.putImageDataSmokeCanvasCalls += 1;
        }
        return originalPutImageData.apply(this, args);
      },
    });
    Object.defineProperty(prototype, "getImageData", {
      configurable: true,
      writable: true,
      value: function (...args) {
        counter.getImageDataCalls += 1;
        return originalGetImageData.apply(this, args);
      },
    });

    const instance = new WebAssembly.Instance(module, imports);
    instance.exports._start();
    if (!reported) {
      throw new Error("shared wasm smoke did not call sun_smoke.report");
    }

    surfaceCanvas = runtime.getCanvas(config.canvasId);
    if (surfaceCanvas !== canvas || !(surfaceCanvas instanceof HTMLCanvasElement)) {
      throw new Error("WebHostSurface did not bind the real DOM canvas element");
    }
    const presented = surfaceCanvas.lastFrame;
    if (
      !(presented instanceof Uint8ClampedArray) &&
      !(presented instanceof Uint8Array)
    ) {
      throw new Error("WebHostSurface did not retain a presented RGBA frame");
    }
    presentedBytes = Uint8Array.from(presented);

    const image = context.getImageData(0, 0, config.width, config.height);
    domReadbackBytes = Uint8Array.from(image.data);
  } finally {
    Object.defineProperty(prototype, "putImageData", {
      configurable: true,
      writable: true,
      value: originalPutImageData,
    });
    Object.defineProperty(prototype, "getImageData", {
      configurable: true,
      writable: true,
      value: originalGetImageData,
    });
  }

  const wasmReportedChecksum = reported.checksum;
  const bridgeFontHash = reported.bridgeFontHash;
  const bridgeImageHash = reported.bridgeImageHash;
  const fallbackFontHash = reported.fallbackFontHash;
  const presentedChecksum = fnv1a64(presentedBytes);
  const domReadbackChecksum = fnv1a64(domReadbackBytes);

  if (config.width !== SCENE_WIDTH || config.height !== SCENE_HEIGHT) {
    throw new Error("presentation probe config is not 96x64");
  }
  if (config.expectedChecksum !== EXPECTED_SCENE_CHECKSUM) {
    throw new Error(
      `config expectedChecksum ${config.expectedChecksum} is not the Sun baseline ${EXPECTED_SCENE_CHECKSUM}`,
    );
  }
  if (config.evidenceBoundary !== EVIDENCE_BOUNDARY) {
    throw new Error("config evidenceBoundary does not match the bounded probe boundary");
  }
  if (config.assetHashes?.font !== bridgeFontHash ||
      config.assetHashes?.image !== bridgeImageHash ||
      config.assetHashes?.font !== fallbackFontHash) {
    throw new Error("BrowserAssetSource bridge hashes do not match the served assets");
  }
  if (!reported.bridgeEnabled || reported.presentCount !== 1) {
    throw new Error(
      `shared wasm smoke did not report one enabled browser presentation (presentCount=${reported.presentCount})`,
    );
  }
  if (presentedBytes.length !== RGBA_BYTE_COUNT ||
      domReadbackBytes.length !== RGBA_BYTE_COUNT) {
    throw new Error(
      `96x64 RGBA frame must be ${RGBA_BYTE_COUNT} bytes (${PIXEL_COUNT} pixels), got presented=${presentedBytes.length}, dom=${domReadbackBytes.length}`,
    );
  }
  if (
    wasmReportedChecksum !== EXPECTED_SCENE_CHECKSUM ||
    presentedChecksum !== EXPECTED_SCENE_CHECKSUM ||
    domReadbackChecksum !== EXPECTED_SCENE_CHECKSUM
  ) {
    throw new Error(
      `Sun scene checksum mismatch: wasm=${wasmReportedChecksum}, presented=${presentedChecksum}, dom=${domReadbackChecksum}, expected=${EXPECTED_SCENE_CHECKSUM}`,
    );
  }
  let domMatchesPresented = true;
  for (let index = 0; index < RGBA_BYTE_COUNT; index += 1) {
    if (presentedBytes[index] !== domReadbackBytes[index]) {
      domMatchesPresented = false;
      break;
    }
  }
  if (!domMatchesPresented) {
    throw new Error("DOM Canvas2D getImageData bytes differ from WebHostSurface.lastFrame");
  }
  if (
    counter.putImageDataCalls !== 1 ||
    counter.putImageDataSmokeCanvasCalls !== 1 ||
    counter.getImageDataCalls !== 1
  ) {
    throw new Error(
      `real DOM Canvas2D presentation was not observed once: putImageData=${counter.putImageDataCalls}, smokeCanvas=${counter.putImageDataSmokeCanvasCalls}, getImageData=${counter.getImageDataCalls}`,
    );
  }

  return {
    config,
    presentedBytes,
    sunFrame: {
      width: config.width,
      height: config.height,
      pixelCount: PIXEL_COUNT,
      rgbaByteCount: RGBA_BYTE_COUNT,
      rowBytes: SOURCE_ROW_BYTES,
      expectedChecksum: config.expectedChecksum,
      wasmReportedChecksum,
      presentedChecksum,
      domReadbackChecksum,
      presentedByteLength: presentedBytes.length,
      domReadbackByteLength: domReadbackBytes.length,
      presentedBase64: bytesToBase64Page(presentedBytes),
      domReadbackBase64: bytesToBase64Page(domReadbackBytes),
      bridgeFontHash,
      bridgeImageHash,
      fallbackFontHash,
      bridgeEnabled: reported.bridgeEnabled,
      presentCount: reported.presentCount,
      surfaceCanvasMatchesDomCanvas: surfaceCanvas === canvas,
      fakeCanvas:
        surfaceCanvas.sunFakeCanvas === true ||
        !(surfaceCanvas instanceof HTMLCanvasElement),
      presentedMatchesDomReadback: domMatchesPresented,
      canvas: {
        tagName: canvas.tagName,
        domCanvas: canvas instanceof HTMLCanvasElement && canvas.isConnected,
        inDom: canvas.isConnected,
        contextType: context.canvas === canvas ? "2d" : null,
        contextIsCanvasRenderingContext2D:
          context instanceof CanvasRenderingContext2D,
        width: canvas.width,
        height: canvas.height,
        putImageDataCalls: counter.putImageDataCalls,
        putImageDataSmokeCanvasCalls: counter.putImageDataSmokeCanvasCalls,
        getImageDataCalls: counter.getImageDataCalls,
      },
    },
  };
};

const unavailableResult = ({
  page,
  userAgent,
  sunFrame,
  acquisition,
  stage,
  reason,
  device,
}) => {
  const result = {
    ok: true,
    page,
    userAgent,
    sunFrame,
    unavailableStage: stage,
    unavailableReason: reason,
  };
  if (acquisition.attempts) result.attempts = acquisition.attempts;
  if (acquisition.adapter) result.adapter = acquisition.adapter;
  if (device ?? acquisition.deviceSummary ?? acquisition.device) {
    result.device = device ?? acquisition.deviceSummary ?? acquisition.device;
  }
  return result;
};

const runBrowserPresentationProbe = async () => {
  const config = await fetchJson("/__presentation/config.json");
  const { presentedBytes, sunFrame } = await executeSunScene(config);

  const rawGpu = navigator.gpu;
  const page = {
    secureContext: window.isSecureContext === true,
    hasGpu:
      rawGpu !== null &&
      typeof rawGpu === "object" &&
      typeof rawGpu.requestAdapter === "function",
    gpuType: typeof rawGpu,
  };
  const userAgent = navigator.userAgent;

  const acquisition = await acquireWebGpuDevice({ gpu: rawGpu, page });
  if (!acquisition.ok) {
    return unavailableResult({
      page,
      userAgent,
      sunFrame,
      acquisition,
      stage: acquisition.stage,
      reason: acquisition.reason,
    });
  }

  const transfer = await runPresentationTransfer({
    device: acquisition.device,
    cpuFrameBytes: presentedBytes,
  });
  if (!transfer.ok) {
    return unavailableResult({
      page,
      userAgent,
      sunFrame,
      acquisition,
      stage: transfer.stage,
      reason: transfer.reason,
      device:
        transfer.stage === "queue"
          ? { present: true, queuePresent: false }
          : acquisition.deviceSummary,
    });
  }

  return {
    ok: true,
    page,
    userAgent,
    sunFrame,
    attempts: acquisition.attempts,
    adapter: acquisition.adapter,
    device: acquisition.deviceSummary,
    upload: transfer.upload,
    shader: transfer.shader,
    pipeline: transfer.pipeline,
    render: transfer.render,
    copy: transfer.copy,
    readback: transfer.readback,
    counters: transfer.counters,
  };
};

const status = document.getElementById("status");
try {
  const result = await runBrowserPresentationProbe();
  window[RESULT_KEY] = result;
  status.textContent = result.unavailableStage
    ? `UNAVAILABLE: ${result.unavailableStage}`
    : "PASS: Sun CPU frame uploaded, rendered through textureLoad, and read back byte-identically";
} catch (error) {
  const message = String(error?.stack ?? error);
  window[RESULT_KEY] = { ok: false, error: message };
  status.textContent = `FAIL: ${message}`;
}
