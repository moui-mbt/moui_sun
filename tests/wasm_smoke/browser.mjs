import { createSunWebImports } from "../../moui_sun_renderer/web/runtime.js";

const CANVAS_ID = "sun-wasm-smoke";
const RESULT_KEY = "__MOUI_SUN_BROWSER_SMOKE__";

const fnv1a64 = bytes => {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
};

const joinU64 = (high, low) =>
  ((BigInt(high >>> 0) << 32n) | BigInt(low >>> 0)).toString();

const bytesToBase64 = bytes => {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + chunkSize),
    );
  }
  return btoa(binary);
};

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

const executeRun = (module, config, assets, canvas, context) => {
  canvas.width = config.width;
  canvas.height = config.height;
  delete canvas.lastFrame;
  delete canvas.frameCount;

  const runtime = createSunWebImports();
  runtime.registerAsset(config.assetKeys.font, assets.font);
  runtime.registerAsset(config.assetKeys.image, assets.image);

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

  const instance = new WebAssembly.Instance(module, imports);
  instance.exports._start();
  if (!reported) {
    throw new Error("wasm smoke did not call sun_smoke.report");
  }

  const surfaceCanvas = runtime.getCanvas(CANVAS_ID);
  if (surfaceCanvas !== canvas) {
    throw new Error("WebHostSurface did not bind the DOM canvas element");
  }
  const presented = surfaceCanvas.lastFrame;
  if (
    !(presented instanceof Uint8ClampedArray) &&
    !(presented instanceof Uint8Array)
  ) {
    throw new Error("WebHostSurface did not retain a presented RGBA frame");
  }

  const presentedBytes = new Uint8Array(presented);
  const readbackImage = context.getImageData(
    0,
    0,
    config.width,
    config.height,
  );
  const readbackBytes = new Uint8Array(readbackImage.data);

  return {
    wasmReported: reported.checksum,
    bridgeFontHash: reported.bridgeFontHash,
    bridgeImageHash: reported.bridgeImageHash,
    fallbackFontHash: reported.fallbackFontHash,
    bridgeEnabled: reported.bridgeEnabled,
    presentCount: reported.presentCount,
    presentedChecksum: fnv1a64(presentedBytes),
    readbackChecksum: fnv1a64(readbackBytes),
    presentedBase64: bytesToBase64(presentedBytes),
    readbackBase64: bytesToBase64(readbackBytes),
    presentedByteLength: presentedBytes.length,
    readbackByteLength: readbackBytes.length,
    surfaceCanvasMatchesDomCanvas: surfaceCanvas === canvas,
    fakeCanvas:
      surfaceCanvas.sunFakeCanvas === true ||
      !(surfaceCanvas instanceof HTMLCanvasElement),
  };
};

const runBrowserSmoke = async () => {
  const config = await fetchJson("/__smoke/config.json");
  const wasmBytes = await fetchBytes("/__smoke/wasm.wasm");
  const fontBytes = await fetchBytes("/__smoke/assets/font.ttf");
  const imageBytes = await fetchBytes("/__smoke/assets/image.rgba");
  const assets = {
    font: fontBytes,
    image: imageBytes,
  };

  const canvas = document.getElementById(config.canvasId);
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error(`#${config.canvasId} is not a real HTMLCanvasElement`);
  }
  if (!canvas.isConnected || canvas.parentElement !== document.body) {
    throw new Error(`#${config.canvasId} is not attached to the DOM`);
  }
  canvas.width = config.width;
  canvas.height = config.height;
  const context = canvas.getContext("2d");
  if (!(context instanceof CanvasRenderingContext2D)) {
    throw new Error("DOM canvas getContext('2d') did not return Canvas2D");
  }

  const module = await WebAssembly.compile(wasmBytes);
  const counter = {
    putImageDataCalls: 0,
    putImageDataSmokeCanvasCalls: 0,
    getImageDataCalls: 0,
  };
  const prototype = CanvasRenderingContext2D.prototype;
  const originalPutImageData = prototype.putImageData;
  const originalGetImageData = prototype.getImageData;
  let runs;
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
    runs = [
      executeRun(module, config, assets, canvas, context),
      executeRun(module, config, assets, canvas, context),
    ];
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

  return {
    ok: true,
    expectedChecksum: config.expectedChecksum,
    browser: {
      userAgent: navigator.userAgent,
      visibilityState: document.visibilityState,
    },
    assetHashes: {
      font: fnv1a64(fontBytes),
      image: fnv1a64(imageBytes),
    },
    canvas: {
      tagName: canvas.tagName,
      domCanvas:
        canvas instanceof HTMLCanvasElement &&
        canvas.isConnected &&
        canvas.parentElement === document.body,
      inDom: canvas.isConnected,
      fakeCanvas: runs.some(run => run.fakeCanvas),
      contextType: context.canvas === canvas ? "2d" : null,
      contextIsCanvasRenderingContext2D:
        context instanceof CanvasRenderingContext2D,
      width: canvas.width,
      height: canvas.height,
      putImageDataCalls: counter.putImageDataCalls,
      putImageDataSmokeCanvasCalls: counter.putImageDataSmokeCanvasCalls,
      getImageDataCalls: counter.getImageDataCalls,
    },
    runs,
  };
};

const status = document.getElementById("status");

try {
  const result = await runBrowserSmoke();
  window[RESULT_KEY] = result;
  status.textContent = `PASS: presented ${result.canvas.width}x${result.canvas.height} through DOM Canvas2D`;
} catch (error) {
  const message = String(error?.stack ?? error);
  window[RESULT_KEY] = { ok: false, error: message };
  status.textContent = `FAIL: ${message}`;
}
