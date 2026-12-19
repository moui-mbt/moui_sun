#!/usr/bin/env node

import {
  accessSync,
  constants as fsConstants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer, get as httpGet } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join, relative, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  EVIDENCE_BOUNDARY,
  EXPECTED_FONT_ASSET_HASH,
  EXPECTED_FONT_BYTE_COUNT,
  EXPECTED_IMAGE_ASSET_HASH,
  EXPECTED_IMAGE_BYTE_COUNT,
  EXPECTED_PIXEL_COUNT,
  EXPECTED_RGBA_BYTE_COUNT,
  EXPECTED_SCENE_CHECKSUM,
  EXPECTED_SCENE_HEIGHT,
  EXPECTED_SCENE_WIDTH,
  PRESENTER_ROUTE,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  SCENE_LABEL,
  SYSTEM_BROWSER_CANDIDATES,
  validateWasmBrowserReport,
} from "../tools/validate-wasm-browser-report.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");
const artifactDir = join(root, "artifacts", "wasm-browser-smoke");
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
const reportPath = join(artifactDir, "report.json");
const summaryPath = join(artifactDir, "summary.md");
const logPath = join(artifactDir, "browser-smoke.log");

const toRepoPath = path => relative(root, path).replaceAll("\\", "/");
const paths = {
  artifact: toRepoPath(wasmPath),
  runtime: "moui_sun_renderer/web/runtime.js",
  page: "tests/wasm_smoke/browser.html",
  module: "tests/wasm_smoke/browser.mjs",
  assetsDir: toRepoPath(assetsDir),
  report: toRepoPath(reportPath),
  summary: toRepoPath(summaryPath),
  log: toRepoPath(logPath),
};

const fnv1a64 = bytes => {
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString();
};

const delay = milliseconds =>
  new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds));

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
    process.stderr.write(result.stdout ?? "");
    process.stderr.write(result.stderr ?? "");
    throw new Error(
      `${command} ${args.join(" ")} failed with status ${result.status}`,
    );
  }
  return result;
};

const parseMajorVersion = value => {
  const match = /(\d+)\.(\d+)\.(\d+)\.(\d+)/.exec(value ?? "");
  return match ? Number(match[1]) : null;
};

const findSystemBrowser = () => {
  const pathDirectories = (process.env.PATH ?? "")
    .split(delimiter)
    .filter(Boolean);
  for (const binary of SYSTEM_BROWSER_CANDIDATES) {
    for (const directory of pathDirectories) {
      const binaryPath = join(directory, binary);
      try {
        if (!statSync(binaryPath).isFile()) continue;
        accessSync(binaryPath, fsConstants.X_OK);
      } catch {
        continue;
      }
      const versionResult = spawnSync(binaryPath, ["--version"], {
        encoding: "utf8",
        timeout: 10000,
      });
      const binaryVersion = `${versionResult.stdout ?? ""}${versionResult.stderr ?? ""}`
        .trim()
        .split(/\r?\n/)[0] || "unknown";
      const major = parseMajorVersion(binaryVersion);
      return {
        binary,
        binaryPath,
        binaryVersion,
        major,
        headlessFlag:
          major !== null && major < 112 ? "--headless" : "--headless=new",
      };
    }
  }
  return null;
};

const nativeReference = () => {
  mkdirSync(assetsDir, { recursive: true });
  const result = runCommand("moon", [
    "run",
    "tests/wasm_smoke_reference",
    "--target",
    "native",
    "--",
    "--dump-assets",
    assetsDir,
  ]);
  const line = result.stdout
    .split(/\r?\n/)
    .map(value => value.trim())
    .filter(value => value.startsWith('{"target":"native"'))
    .at(-1);
  if (!line) {
    throw new Error("native smoke reference did not print its checksum");
  }
  const reference = JSON.parse(line);
  if (
    reference.target !== "native" ||
    reference.width !== EXPECTED_SCENE_WIDTH ||
    reference.height !== EXPECTED_SCENE_HEIGHT ||
    reference.checksum !== EXPECTED_SCENE_CHECKSUM
  ) {
    throw new Error(
      `native reference does not match documented baseline ${EXPECTED_SCENE_CHECKSUM}: ${JSON.stringify(reference)}`,
    );
  }
  return reference;
};

const buildWasm = () => {
  runCommand("moon", ["build", "tests/wasm_smoke", "--target", "wasm-gc"]);
  const bytes = readFileSync(wasmPath);
  if (bytes.length === 0) {
    throw new Error("built wasm smoke artifact is empty");
  }
  return bytes;
};

const waitFor = async (predicate, timeoutMs, intervalMs = 100) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await delay(intervalMs);
  }
  return predicate();
};

const retry = async (operation, timeoutMs, intervalMs = 100) => {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      await delay(intervalMs);
    }
  }
  throw lastError ?? new Error(`operation timed out after ${timeoutMs}ms`);
};

const httpGetJson = url => {
  return new Promise((resolveJson, reject) => {
    const request = httpGet(url, response => {
      const chunks = [];
      response.setEncoding("utf8");
      response.on("data", chunk => chunks.push(chunk));
      response.on("end", () => {
        if (response.statusCode !== 200) {
          reject(
            new Error(
              `${url} returned HTTP ${response.statusCode}: ${chunks.join("")}`,
            ),
          );
          return;
        }
        try {
          resolveJson(JSON.parse(chunks.join("")));
        } catch (error) {
          reject(new Error(`${url} returned invalid JSON: ${error.message}`));
        }
      });
    });
    request.on("error", reject);
    request.setTimeout(10000, () => {
      request.destroy(new Error(`${url} timed out`));
    });
  });
};

const startSmokeServer = async fixtures => {
  const routes = new Map([
    [
      "/tests/wasm_smoke/browser.html",
      {
        body: fixtures.pageHtml,
        contentType: "text/html; charset=utf-8",
      },
    ],
    [
      "/tests/wasm_smoke/browser.mjs",
      {
        body: fixtures.browserModule,
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      "/moui_sun_renderer/web/runtime.js",
      {
        body: fixtures.runtimeModule,
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      "/__smoke/config.json",
      {
        body: Buffer.from(`${JSON.stringify(fixtures.config, null, 2)}\n`),
        contentType: "application/json; charset=utf-8",
      },
    ],
    [
      "/__smoke/wasm.wasm",
      {
        body: fixtures.wasmBytes,
        contentType: "application/wasm",
      },
    ],
    [
      "/__smoke/assets/font.ttf",
      {
        body: fixtures.fontBytes,
        contentType: "application/octet-stream",
      },
    ],
    [
      "/__smoke/assets/image.rgba",
      {
        body: fixtures.imageBytes,
        contentType: "application/octet-stream",
      },
    ],
  ]);

  const server = createServer((request, response) => {
    if (request.method !== "GET") {
      response.writeHead(405, { "Content-Type": "text/plain" });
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
      response.writeHead(404, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(`unknown smoke route: ${pathname}`);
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
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("smoke server did not bind an IPv4 port");
  }
  return { server, port: address.port };
};

export const stopServer = async server => {
  if (!server) return;
  try {
    server.closeAllConnections?.();
    server.closeIdleConnections?.();
  } catch {
    // Closing idle and active HTTP connections is best-effort.
  }
  await new Promise(resolveClose => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveClose();
    };
    const timer = setTimeout(finish, 2000);
    try {
      server.close(() => finish());
    } catch {
      finish();
    }
  });
};

const waitForProcessExit = (child, timeoutMs) => {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve(true);
  }
  return new Promise(resolveExit => {
    const timer = setTimeout(() => resolveExit(false), timeoutMs);
    child.once("exit", () => {
      clearTimeout(timer);
      resolveExit(true);
    });
  });
};

const TRANSIENT_REMOVE_CODES = new Set([
  "EBUSY",
  "ENOTEMPTY",
  "EPERM",
  "EACCES",
]);
const REMOVE_RETRY_DELAYS_MS = Object.freeze([50, 100, 200, 400, 800, 800]);

export const removeUserDataDir = async (
  userDataDir,
  {
    rmImpl = rmSync,
    retryDelaysMs = REMOVE_RETRY_DELAYS_MS,
    sleepImpl = delay,
  } = {},
) => {
  if (!userDataDir) {
    return { removed: true, attempts: 0, error: null };
  }
  let lastError = null;
  let attempts = 0;
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
    attempts += 1;
    try {
      rmImpl(userDataDir, { recursive: true, force: true });
      return { removed: true, attempts, error: null };
    } catch (error) {
      lastError = error;
      if (error?.code === "ENOENT") {
        return { removed: true, attempts, error: null };
      }
      if (!TRANSIENT_REMOVE_CODES.has(error?.code)) break;
      const waitMs = retryDelaysMs[attempt];
      if (waitMs !== undefined) await sleepImpl(waitMs);
    }
  }
  return { removed: false, attempts, error: lastError };
};

const processGroupAlive = pid => {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    if (error.code === "ESRCH" || error.code === "ENOENT") return false;
    return error.code === "EPERM";
  }
};

const waitForProcessTreeExit = async (pid, timeoutMs) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!processGroupAlive(pid)) return true;
    await delay(25);
  }
  return !processGroupAlive(pid);
};

const terminateChromeProcessTree = async child => {
  const warnings = [];
  const pid = child?.pid;
  if (!Number.isInteger(pid) || pid <= 0) return warnings;

  if (process.platform === "win32") {
    if (child.exitCode !== null || child.signalCode !== null) return warnings;
    const result = spawnSync(
      "taskkill",
      ["/PID", String(pid), "/T", "/F"],
      { encoding: "utf8", timeout: 5000 },
    );
    if (result.error || result.status !== 0) {
      try {
        child.kill();
      } catch (error) {
        warnings.push(`Windows Chrome kill failed: ${error.message}`);
      }
    }
    const exited = await waitForProcessExit(child, 3000);
    if (!exited) warnings.push(`Chrome process ${pid} did not exit`);
    return warnings;
  }

  const treeInitiallyAlive = processGroupAlive(pid);
  if (
    (child.exitCode !== null || child.signalCode !== null) &&
    !treeInitiallyAlive
  ) {
    return warnings;
  }

  try {
    process.kill(-pid, "SIGTERM");
  } catch (error) {
    if (error.code !== "ESRCH") {
      try {
        child.kill("SIGTERM");
      } catch (childError) {
        warnings.push(`Chrome SIGTERM failed: ${childError.message}`);
      }
    }
  }

  let exited = await waitForProcessTreeExit(pid, 2000);
  if (!exited) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch (error) {
      if (error.code !== "ESRCH") {
        warnings.push(`Chrome process-group SIGKILL failed: ${error.message}`);
      }
    }
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill("SIGKILL");
      } catch (error) {
        warnings.push(`Chrome launcher SIGKILL failed: ${error.message}`);
      }
    }
    exited = await waitForProcessTreeExit(pid, 1000);
  }
  if (!exited) {
    warnings.push(`Chrome process group ${pid} is still alive after SIGKILL`);
  }
  return warnings;
};

export const stopChrome = async chrome => {
  if (!chrome) return { warnings: [] };
  const warnings = [];
  const { child, userDataDir } = chrome;

  try {
    warnings.push(...(await terminateChromeProcessTree(child)));
  } catch (error) {
    warnings.push(`Chrome process-tree cleanup failed: ${error.message}`);
  }

  if (child) {
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill("SIGKILL");
      } catch (error) {
        warnings.push(`Chrome launcher SIGKILL failed: ${error.message}`);
      }
      await waitForProcessExit(child, 1000);
    }
    try {
      child.stdout?.destroy();
      child.stderr?.destroy();
    } catch {
      // Destroying inherited pipes is best-effort.
    }
  }

  if (userDataDir) {
    const removal = await removeUserDataDir(userDataDir);
    if (!removal.removed) {
      warnings.push(
        `Chrome user-data directory cleanup failed after ${removal.attempts} attempts: ` +
          `${removal.error?.message ?? removal.error}`,
      );
    }
  }

  return { warnings };
};

export const cleanupResources = async ({
  cdp = null,
  chrome = null,
  server = null,
  stopChromeImpl = stopChrome,
  stopServerImpl = stopServer,
  onWarning = null,
} = {}) => {
  const warnings = [];
  const warn = message => {
    warnings.push(message);
    if (typeof onWarning === "function") onWarning(message);
  };

  if (cdp) {
    try {
      cdp.close();
    } catch (error) {
      warn(`CDP close failed: ${error.message}`);
    }
  }

  try {
    if (chrome) {
      const result = await stopChromeImpl(chrome);
      for (const message of result?.warnings ?? []) warn(message);
    }
  } catch (error) {
    warn(`Chrome cleanup failed: ${error.message}`);
  } finally {
    try {
      await stopServerImpl(server);
    } catch (error) {
      warn(`HTTP server cleanup failed: ${error.message}`);
    }
  }

  return warnings;
};

const launchChrome = async browser => {
  const userDataDir = mkdtempSync(
    join(tmpdir(), "moui-sun-wasm-browser-"),
  );
  let stdout = "";
  let stderr = "";
  const appendLimited = (target, chunk) => {
    if (target.length >= 32768) return;
    return `${target}${chunk}`.slice(0, 32768);
  };

  const args = [
    browser.headlessFlag,
    "--remote-debugging-port=0",
    "--remote-debugging-address=127.0.0.1",
    "--remote-allow-origins=*",
    `--user-data-dir=${userDataDir}`,
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-extensions",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--disable-default-apps",
    "--mute-audio",
    "--hide-scrollbars",
    "about:blank",
  ];

  const child = spawn(browser.binaryPath, args, {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });
  let spawnError = null;
  let exitInfo = null;
  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", chunk => {
    stdout = appendLimited(stdout, chunk);
  });
  child.stderr.on("data", chunk => {
    stderr = appendLimited(stderr, chunk);
  });
  child.once("error", error => {
    spawnError = error;
  });
  child.once("exit", (code, signal) => {
    exitInfo = { code, signal };
  });

  const diagnostics = () =>
    `stdout: ${stdout.trim() || "<empty>"}\nstderr: ${stderr.trim() || "<empty>"}`;

  try {
    const portFile = join(userDataDir, "DevToolsActivePort");
    const ready = await waitFor(
      () =>
        spawnError !== null ||
        exitInfo !== null ||
        existsSync(portFile),
      15000,
    );
    if (spawnError) {
      throw new Error(`Chrome spawn error: ${spawnError.message}`);
    }
    if (!ready || exitInfo !== null) {
      throw new Error(
        `Chrome exited before DevTools became ready (${JSON.stringify(exitInfo)})`,
      );
    }
    const portLines = readFileSync(portFile, "utf8")
      .trim()
      .split(/\r?\n/);
    const port = Number.parseInt(portLines[0], 10);
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      throw new Error(
        `DevToolsActivePort contained an invalid port: ${portLines[0]}`,
      );
    }

    const versionInfo = await retry(
      () => httpGetJson(`http://127.0.0.1:${port}/json/version`),
      10000,
    );
    if (
      typeof versionInfo.Browser !== "string" ||
      typeof versionInfo["User-Agent"] !== "string"
    ) {
      throw new Error("CDP /json/version omitted Browser or User-Agent");
    }
    const target = await retry(async () => {
      const targets = await httpGetJson(
        `http://127.0.0.1:${port}/json/list`,
      );
      const page = targets.find(
        candidate =>
          candidate.type === "page" &&
          typeof candidate.webSocketDebuggerUrl === "string",
      );
      if (!page) {
        throw new Error("CDP /json/list did not expose a page target");
      }
      return page;
    }, 10000);

    return {
      child,
      userDataDir,
      port,
      versionInfo,
      target,
      args,
      stdout: () => stdout,
      stderr: () => stderr,
    };
  } catch (error) {
    const cleanup = await stopChrome({ child, userDataDir });
    const cleanupSummary = cleanup.warnings.length
      ? `\ncleanup warnings: ${cleanup.warnings.join("; ")}`
      : "";
    throw new Error(
      `Chrome launch failed: ${error.message}\n${diagnostics()}${cleanupSummary}`,
    );
  }
};

if (typeof WebSocket !== "function") {
  throw new Error(
    "Node built-in WebSocket is unavailable; Node 22+ is required for CDP",
  );
}

class CdpClient {
  constructor(webSocketUrl) {
    this.webSocketUrl = webSocketUrl;
    this.webSocket = null;
    this.nextId = 1;
    this.pending = new Map();
  }

  connect(timeoutMs = 10000) {
    return new Promise((resolveConnect, reject) => {
      const webSocket = new WebSocket(this.webSocketUrl);
      this.webSocket = webSocket;
      let settled = false;
      const fail = error => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      };
      const timer = setTimeout(() => {
        fail(new Error("CDP WebSocket connection timed out"));
        webSocket.close();
      }, timeoutMs);

      webSocket.addEventListener("open", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolveConnect();
      });
      webSocket.addEventListener("error", () => {
        fail(new Error(`CDP WebSocket error for ${this.webSocketUrl}`));
      });
      webSocket.addEventListener("close", event => {
        const reason = event.reason ? `: ${event.reason}` : "";
        const error = new Error(
          `CDP WebSocket closed (${event.code})${reason}`,
        );
        if (!settled) {
          fail(error);
          return;
        }
        for (const entry of this.pending.values()) {
          clearTimeout(entry.timer);
          entry.reject(error);
        }
        this.pending.clear();
      });
      webSocket.addEventListener("message", event => {
        let message;
        try {
          const text =
            typeof event.data === "string"
              ? event.data
              : Buffer.from(event.data).toString("utf8");
          message = JSON.parse(text);
        } catch (error) {
          fail(new Error(`CDP returned non-JSON data: ${error.message}`));
          return;
        }
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.error) {
          pending.reject(
            new Error(
              `${pending.method} failed: ${message.error.message ?? JSON.stringify(message.error)}`,
            ),
          );
          return;
        }
        pending.resolve(message.result ?? {});
      });
    });
  }

  send(method, params = {}, timeoutMs = 15000) {
    if (!this.webSocket || this.webSocket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("CDP WebSocket is not open"));
    }
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolveSend, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, {
        method,
        timer,
        resolve: resolveSend,
        reject,
      });
      try {
        this.webSocket.send(JSON.stringify({ id, method, params }));
      } catch (error) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(new Error(`CDP ${method} send failed: ${error.message}`));
      }
    });
  }

  close() {
    try {
      this.webSocket?.close();
    } catch {
      // Best-effort cleanup after evidence collection.
    }
  }
}

const waitForBrowserResult = async cdp => {
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  const deadline = Date.now() + 30000;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const evaluation = await cdp.send("Runtime.evaluate", {
        expression: "window.__MOUI_SUN_BROWSER_SMOKE__ ?? null",
        returnByValue: true,
        awaitPromise: false,
      });
      if (!evaluation.exceptionDetails) {
        const value = evaluation.result?.value;
        if (value !== null && value !== undefined) {
          return value;
        }
      } else {
        lastError = new Error(
          evaluation.exceptionDetails.text ?? "Runtime.evaluate exception",
        );
      }
    } catch (error) {
      lastError = error;
    }
    await delay(100);
  }
  throw new Error(
    `browser page did not publish its smoke result in 30s${lastError ? ` (${lastError.message})` : ""}`,
  );
};

const decodeCanonicalBase64 = (encoded, label) => {
  if (typeof encoded !== "string" || encoded.length === 0) {
    throw new Error(`${label} is missing canonical RGBA base64 evidence`);
  }
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.toString("base64") !== encoded) {
    throw new Error(`${label} is not canonical base64`);
  }
  return bytes;
};

const verifyPageResult = (pageResult, native, fontBytes, imageBytes) => {
  if (!pageResult || pageResult.ok !== true) {
    throw new Error(
      `browser page reported failure: ${pageResult?.error ?? "unknown error"}`,
    );
  }
  if (pageResult.expectedChecksum !== EXPECTED_SCENE_CHECKSUM) {
    throw new Error(
      `browser expected checksum ${pageResult.expectedChecksum} does not match native ${EXPECTED_SCENE_CHECKSUM}`,
    );
  }
  if (!Array.isArray(pageResult.runs) || pageResult.runs.length !== 2) {
    throw new Error("browser page did not execute exactly two fresh runs");
  }

  const fontHash = fnv1a64(fontBytes);
  const imageHash = fnv1a64(imageBytes);
  if (fontHash !== EXPECTED_FONT_ASSET_HASH) {
    throw new Error(
      `font asset hash ${fontHash} does not match expected ${EXPECTED_FONT_ASSET_HASH}`,
    );
  }
  if (imageHash !== EXPECTED_IMAGE_ASSET_HASH) {
    throw new Error(
      `image asset hash ${imageHash} does not match expected ${EXPECTED_IMAGE_ASSET_HASH}`,
    );
  }
  if (
    pageResult.assetHashes?.font !== fontHash ||
    pageResult.assetHashes?.image !== imageHash
  ) {
    throw new Error(
      `browser asset hashes do not match Node-computed hashes: ${JSON.stringify(pageResult.assetHashes)}`,
    );
  }

  const decodedRuns = pageResult.runs.map((run, index) => {
    const label = `run ${index + 1}`;
    if (
      run.wasmReported !== native.checksum ||
      run.wasmReported !== EXPECTED_SCENE_CHECKSUM
    ) {
      throw new Error(
        `${label} wasm-reported checksum ${run.wasmReported} does not match native ${native.checksum}`,
      );
    }
    if (
      run.bridgeFontHash !== fontHash ||
      run.bridgeImageHash !== imageHash ||
      run.fallbackFontHash !== fontHash
    ) {
      throw new Error(`${label} bridge asset hashes do not match Node assets`);
    }
    if (run.bridgeEnabled !== true) {
      throw new Error(`${label} BrowserAssetSource bridge was not enabled`);
    }
    if (run.presentCount !== 1) {
      throw new Error(`${label} reported presentCount ${run.presentCount}, expected 1`);
    }
    if (
      run.surfaceCanvasMatchesDomCanvas !== true ||
      run.fakeCanvas !== false
    ) {
      throw new Error(`${label} did not bind a real DOM canvas`);
    }

    const presented = decodeCanonicalBase64(
      run.presentedBase64,
      `${label} presented frame`,
    );
    const readback = decodeCanonicalBase64(
      run.readbackBase64,
      `${label} DOM readback`,
    );
    if (presented.length !== EXPECTED_RGBA_BYTE_COUNT) {
      throw new Error(
        `${label} presented frame has ${presented.length} bytes, expected ${EXPECTED_RGBA_BYTE_COUNT}`,
      );
    }
    if (readback.length !== EXPECTED_RGBA_BYTE_COUNT) {
      throw new Error(
        `${label} DOM readback has ${readback.length} bytes, expected ${EXPECTED_RGBA_BYTE_COUNT}`,
      );
    }
    if (
      run.presentedByteLength !== presented.length ||
      run.readbackByteLength !== readback.length
    ) {
      throw new Error(`${label} browser byte lengths do not match decoded bytes`);
    }
    const nodePresentedChecksum = fnv1a64(presented);
    const nodeReadbackChecksum = fnv1a64(readback);
    if (
      nodePresentedChecksum !== EXPECTED_SCENE_CHECKSUM ||
      run.presentedChecksum !== nodePresentedChecksum
    ) {
      throw new Error(
        `${label} presented frame checksum mismatch (browser=${run.presentedChecksum}, node=${nodePresentedChecksum})`,
      );
    }
    if (
      nodeReadbackChecksum !== EXPECTED_SCENE_CHECKSUM ||
      run.readbackChecksum !== nodeReadbackChecksum
    ) {
      throw new Error(
        `${label} DOM readback checksum mismatch (browser=${run.readbackChecksum}, node=${nodeReadbackChecksum})`,
      );
    }
    if (Buffer.compare(presented, readback) !== 0) {
      throw new Error(
        `${label} DOM getImageData bytes differ from presented frame bytes`,
      );
    }
    return {
      ...run,
      presentedChecksum: nodePresentedChecksum,
      readbackChecksum: nodeReadbackChecksum,
      presented,
      readback,
    };
  });

  if (
    Buffer.compare(
      decodedRuns[0].presented,
      decodedRuns[1].presented,
    ) !== 0
  ) {
    throw new Error("repeat run presented frame bytes are not identical");
  }
  if (
    Buffer.compare(decodedRuns[0].readback, decodedRuns[1].readback) !== 0
  ) {
    throw new Error("repeat run DOM readback bytes are not identical");
  }

  const canvas = pageResult.canvas;
  if (!canvas || typeof canvas !== "object") {
    throw new Error("browser page omitted DOM canvas evidence");
  }
  const expectations = [
    [canvas.tagName === "CANVAS", `tagName=${canvas.tagName}`],
    [canvas.domCanvas === true, "domCanvas must be true"],
    [canvas.inDom === true, "inDom must be true"],
    [canvas.fakeCanvas === false, "fakeCanvas must be false"],
    [canvas.contextType === "2d", `contextType=${canvas.contextType}`],
    [
      canvas.contextIsCanvasRenderingContext2D === true,
      "context must be CanvasRenderingContext2D",
    ],
    [canvas.width === EXPECTED_SCENE_WIDTH, `width=${canvas.width}`],
    [canvas.height === EXPECTED_SCENE_HEIGHT, `height=${canvas.height}`],
    [canvas.putImageDataCalls === 2, `putImageDataCalls=${canvas.putImageDataCalls}`],
    [
      canvas.putImageDataSmokeCanvasCalls === 2,
      `putImageDataSmokeCanvasCalls=${canvas.putImageDataSmokeCanvasCalls}`,
    ],
    [canvas.getImageDataCalls === 2, `getImageDataCalls=${canvas.getImageDataCalls}`],
  ];
  for (const [condition, detail] of expectations) {
    if (!condition) {
      throw new Error(`DOM canvas check failed: ${detail}`);
    }
  }

  const userAgent = pageResult.browser?.userAgent;
  if (
    typeof userAgent !== "string" ||
    !/(?:Headless)?Chrome|Chromium/i.test(userAgent)
  ) {
    throw new Error(
      `browser navigator.userAgent did not identify Chrome/Chromium: ${userAgent}`,
    );
  }

  return { decodedRuns, userAgent };
};

const collectLiveEvidence = async browser => {
  const native = nativeReference();
  const fontBytes = readFileSync(join(assetsDir, "font.ttf"));
  const imageBytes = readFileSync(join(assetsDir, "image.rgba"));
  if (fontBytes.length !== EXPECTED_FONT_BYTE_COUNT) {
    throw new Error(
      `native font asset has ${fontBytes.length} bytes, expected ${EXPECTED_FONT_BYTE_COUNT}`,
    );
  }
  if (imageBytes.length !== EXPECTED_IMAGE_BYTE_COUNT) {
    throw new Error(
      `native image asset has ${imageBytes.length} bytes, expected ${EXPECTED_IMAGE_BYTE_COUNT}`,
    );
  }
  const wasmBytes = buildWasm();

  const config = {
    canvasId: "sun-wasm-smoke",
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
    expectedChecksum: native.checksum,
    assetKeys: {
      font: "smoke-font.ttf",
      image: "smoke-image.rgba",
    },
    evidenceBoundary: EVIDENCE_BOUNDARY,
  };
  const fixtures = {
    pageHtml: readFileSync(join(root, paths.page)),
    browserModule: readFileSync(join(root, paths.module)),
    runtimeModule: readFileSync(join(root, paths.runtime)),
    config,
    wasmBytes,
    fontBytes,
    imageBytes,
  };

  const { server, port } = await startSmokeServer(fixtures);
  let chrome = null;
  let cdp = null;
  let caughtError = null;
  const cleanupWarnings = [];
  try {
    chrome = await launchChrome(browser);
    cdp = new CdpClient(chrome.target.webSocketDebuggerUrl);
    await cdp.connect();
    const pageUrl =
      `http://127.0.0.1:${port}/tests/wasm_smoke/browser.html`;
    const navigation = await cdp.send("Page.navigate", { url: pageUrl });
    if (navigation.errorText) {
      throw new Error(`Page.navigate failed: ${navigation.errorText}`);
    }
    const pageResult = await waitForBrowserResult(cdp);
    const verification = verifyPageResult(
      pageResult,
      native,
      fontBytes,
      imageBytes,
    );
    const userAgent = verification.userAgent;
    try {
      await cdp.send("Browser.close", {}, 2000);
    } catch {
      // Chrome may close the WebSocket before replying to Browser.close.
    }
    return {
      native,
      fontBytes,
      imageBytes,
      wasmBytes,
      pageResult,
      verification,
      chromeInfo: {
        port: chrome.port,
        versionInfo: chrome.versionInfo,
        userAgent,
        arguments: chrome.args,
        stdout: chrome.stdout(),
        stderr: chrome.stderr(),
        cleanupWarnings,
      },
    };
  } catch (error) {
    caughtError = error;
    if (chrome) {
      error.chromeDiagnostics = `${chrome.stdout().trim()}\n${chrome.stderr().trim()}`.trim();
    }
    throw error;
  } finally {
    const warnings = await cleanupResources({
      cdp,
      chrome,
      server,
      onWarning: message => {
        cleanupWarnings.push(message);
        process.stderr.write(`wasm-browser-smoke cleanup warning: ${message}\n`);
      },
    });
    if (caughtError) caughtError.cleanupWarnings = warnings;
  }
};

const baseReport = status => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  status,
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: new Date().toISOString(),
  scene: SCENE_LABEL,
  target: "wasm-gc",
  presenterRoute: PRESENTER_ROUTE,
  sceneSize: {
    width: EXPECTED_SCENE_WIDTH,
    height: EXPECTED_SCENE_HEIGHT,
  },
  pixelCount: EXPECTED_PIXEL_COUNT,
  rgbaByteCount: EXPECTED_RGBA_BYTE_COUNT,
  paths,
});

const skipReport = () => ({
  ...baseReport("skipped"),
  skipCode: "no-system-browser-binary",
  skipReason:
    "No supported system Chrome or Chromium binary was found in PATH " +
    `(searched: ${SYSTEM_BROWSER_CANDIDATES.join(", ")}). ` +
    "Install a system Chrome/Chromium browser or run on a CI runner that provides one.",
  browser: {
    binary: null,
    binaryPath: null,
    binaryVersion: null,
    version: null,
    userAgent: null,
    headless: false,
    remoteDebugging: false,
    headlessFlag: null,
    remoteDebuggingPort: null,
    searched: [...SYSTEM_BROWSER_CANDIDATES],
  },
});

const failedReport = (browser, error) => ({
  ...baseReport("failed"),
  failureReason: String(error?.message ?? error),
  browser: {
    binary: browser?.binary ?? null,
    binaryPath: browser?.binaryPath ?? null,
    binaryVersion: browser?.binaryVersion ?? null,
    version: null,
    userAgent: null,
    headless: browser ? true : false,
    remoteDebugging: false,
    headlessFlag: browser?.headlessFlag ?? null,
    remoteDebuggingPort: null,
    searched: [...SYSTEM_BROWSER_CANDIDATES],
  },
});

const passedReport = (browser, evidence) => {
  const { native, pageResult, verification, chromeInfo, fontBytes, imageBytes } =
    evidence;
  const [first, second] = verification.decodedRuns;
  return {
    ...baseReport("passed"),
    browser: {
      binary: browser.binary,
      binaryPath: browser.binaryPath,
      binaryVersion: browser.binaryVersion,
      version: chromeInfo.versionInfo.Browser,
      userAgent: chromeInfo.userAgent,
      headless: true,
      remoteDebugging: true,
      headlessFlag: browser.headlessFlag,
      remoteDebuggingPort: chromeInfo.port,
      searched: [...SYSTEM_BROWSER_CANDIDATES],
    },
    nativeReference: {
      target: native.target,
      width: native.width,
      height: native.height,
      checksum: native.checksum,
    },
    checksums: {
      expected: native.checksum,
      wasmReported: first.wasmReported,
      presented: first.presentedChecksum,
      readback: first.readbackChecksum,
      repeatWasmReported: second.wasmReported,
      repeatPresented: second.presentedChecksum,
      repeatReadback: second.readbackChecksum,
    },
    repeatStability: {
      runs: 2,
      stable: true,
      presentedBytesIdentical: true,
      readbackBytesIdentical: true,
    },
    assets: {
      font: {
        key: "smoke-font.ttf",
        byteCount: fontBytes.length,
        hash: fnv1a64(fontBytes),
      },
      image: {
        key: "smoke-image.rgba",
        byteCount: imageBytes.length,
        hash: fnv1a64(imageBytes),
      },
    },
    bridge: {
      fontAssetHash: first.bridgeFontHash,
      imageAssetHash: first.bridgeImageHash,
      fallbackFontHash: first.fallbackFontHash,
      bridgeEnabled: first.bridgeEnabled,
      presentCount: first.presentCount,
      repeatPresentCount: second.presentCount,
    },
    canvas: {
      tagName: pageResult.canvas.tagName,
      domCanvas: pageResult.canvas.domCanvas,
      inDom: pageResult.canvas.inDom,
      fakeCanvas: pageResult.canvas.fakeCanvas,
      contextType: pageResult.canvas.contextType,
      contextIsCanvasRenderingContext2D:
        pageResult.canvas.contextIsCanvasRenderingContext2D,
      width: pageResult.canvas.width,
      height: pageResult.canvas.height,
      putImageDataCalls: pageResult.canvas.putImageDataCalls,
      putImageDataSmokeCanvasCalls:
        pageResult.canvas.putImageDataSmokeCanvasCalls,
      getImageDataCalls: pageResult.canvas.getImageDataCalls,
      presentedBytesLength: first.presentedByteLength,
      readbackBytesLength: first.readbackByteLength,
    },
  };
};

const summaryForPassed = report => `# MoUI-Sun wasm-gc browser canvas smoke

Status: **PASSED**

- Evidence boundary: \`${report.evidenceBoundary}\`
- Browser binary: \`${report.browser.binary}\` at \`${report.browser.binaryPath}\`
- Browser version: \`${report.browser.version}\` (\`${report.browser.binaryVersion}\`)
- User agent: \`${report.browser.userAgent}\`
- Launch: \`${report.browser.headlessFlag}\`, remote-debugging port ${report.browser.remoteDebuggingPort}
- Route: ${report.presenterRoute}
- Scene: ${report.scene}
- Canvas: ${report.sceneSize.width}x${report.sceneSize.height}, ${report.pixelCount} pixels, ${report.rgbaByteCount} canonical RGBA bytes

## Checksums (FNV-1a 64)

| Source | Checksum |
| --- | --- |
| Native reference | \`${report.checksums.expected}\` |
| Wasm report (run 1) | \`${report.checksums.wasmReported}\` |
| Presented frame (run 1) | \`${report.checksums.presented}\` |
| DOM getImageData readback (run 1) | \`${report.checksums.readback}\` |
| Wasm report (run 2) | \`${report.checksums.repeatWasmReported}\` |
| Presented frame (run 2) | \`${report.checksums.repeatPresented}\` |
| DOM getImageData readback (run 2) | \`${report.checksums.repeatReadback}\` |

## Repeat and DOM evidence

- Fresh wasm instances executed: ${report.repeatStability.runs}
- Repeat checksum stable: ${report.repeatStability.stable}
- Presented RGBA bytes identical across repeats: ${report.repeatStability.presentedBytesIdentical}
- DOM readback RGBA bytes identical across repeats: ${report.repeatStability.readbackBytesIdentical}
- DOM element: \`<${report.canvas.tagName}>\` attached to document: ${report.canvas.inDom}
- Canvas2D context: \`${report.canvas.contextType}\`, CanvasRenderingContext2D=${report.canvas.contextIsCanvasRenderingContext2D}
- \`putImageData\` calls: ${report.canvas.putImageDataCalls} total / ${report.canvas.putImageDataSmokeCanvasCalls} on smoke canvas
- \`getImageData\` calls: ${report.canvas.getImageDataCalls}
- Fake canvas used: ${report.canvas.fakeCanvas}

## Asset bridge

- Font: \`${report.assets.font.key}\`, ${report.assets.font.byteCount} bytes, hash \`${report.assets.font.hash}\`
- Image: \`${report.assets.image.key}\`, ${report.assets.image.byteCount} bytes, hash \`${report.assets.image.hash}\`
- Bridge enabled: ${report.bridge.bridgeEnabled}; presentation count: ${report.bridge.presentCount} / repeat ${report.bridge.repeatPresentCount}

This proves only \`${report.evidenceBoundary}\`. WebGPU, physical-device browsers, and mobile wasm hosts remain unobserved.
`;

const summaryForSkipped = report => `# MoUI-Sun wasm-gc browser canvas smoke

Status: **SKIPPED**

- Skip code: \`${report.skipCode}\`
- Reason: ${report.skipReason}
- Browser candidates searched in PATH: ${report.browser.searched.map(value => `\`${value}\``).join(", ")}
- Evidence boundary: \`${report.evidenceBoundary}\`

No system browser binary was available, so Chrome launch, DOM Canvas2D presentation, \`putImageData\`, and \`getImageData\` were **not observed**. This explicit SKIP is absence evidence only, not a passing browser result. WebGPU, physical-device browsers, and mobile wasm hosts remain unobserved.
`;

const summaryForFailed = report => `# MoUI-Sun wasm-gc browser canvas smoke

Status: **FAILED**

- Failure reason: ${report.failureReason}
- Evidence boundary: \`${report.evidenceBoundary}\`
- Browser binary: \`${report.browser.binary ?? "<none>"}\` at \`${report.browser.binaryPath ?? "<none>"}\`

No passing real-browser DOM Canvas2D evidence was produced. WebGPU, physical-device browsers, and mobile wasm hosts remain unobserved.
`;

const writeReportPair = report => {
  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  const summary =
    report.status === "passed"
      ? summaryForPassed(report)
      : report.status === "skipped"
        ? summaryForSkipped(report)
        : summaryForFailed(report);
  writeFileSync(summaryPath, summary);
};

const writeRunLog = lines => {
  mkdirSync(artifactDir, { recursive: true });
  writeFileSync(logPath, `${lines.join("\n")}\n`);
};

const main = async () => {
  mkdirSync(artifactDir, { recursive: true });
  const browser = findSystemBrowser();
  if (!browser) {
    const report = skipReport();
    const validation = validateWasmBrowserReport(report);
    if (!validation.valid) {
      throw new Error(
        `generated skip report failed validation: ${validation.errors.join("; ")}`,
      );
    }
    writeReportPair(report);
    writeRunLog([
      "Status: skipped",
      `Skip reason: ${report.skipReason}`,
      `Searched: ${report.browser.searched.join(", ")}`,
    ]);
    console.log(
      `wasm-browser-smoke: skipped (${report.skipCode}); ${report.skipReason}`,
    );
    console.log(`  evidence: ${toRepoPath(reportPath)}`);
    console.log(`  summary: ${toRepoPath(summaryPath)}`);
    return 0;
  }

  try {
    const evidence = await collectLiveEvidence(browser);
    const report = passedReport(browser, evidence);
    const validation = validateWasmBrowserReport(report);
    if (!validation.valid) {
      throw new Error(
        `generated passing report failed validation: ${validation.errors.join("; ")}`,
      );
    }
    writeReportPair(report);
    writeRunLog([
      "Status: passed",
      `Binary: ${browser.binaryPath}`,
      `Binary version: ${browser.binaryVersion}`,
      `CDP version: ${evidence.chromeInfo.versionInfo.Browser}`,
      `User-Agent: ${evidence.chromeInfo.userAgent}`,
      `Headless flag: ${browser.headlessFlag}`,
      `Remote debugging port: ${evidence.chromeInfo.port}`,
      "Chrome arguments:",
      ...evidence.chromeInfo.arguments.map(value => `  ${value}`),
      `Chrome stdout: ${evidence.chromeInfo.stdout.trim() || "<empty>"}`,
      `Chrome stderr: ${evidence.chromeInfo.stderr.trim() || "<empty>"}`,
      `Cleanup warnings: ${evidence.chromeInfo.cleanupWarnings.length ? evidence.chromeInfo.cleanupWarnings.join("; ") : "<none>"}`,
    ]);
    console.log(
      `wasm-browser-smoke: passed, checksum=${EXPECTED_SCENE_CHECKSUM}, canvas=${EXPECTED_SCENE_WIDTH}x${EXPECTED_SCENE_HEIGHT}, pixels=${EXPECTED_PIXEL_COUNT}, repeats=2`,
    );
    console.log(
      `  browser: ${browser.binary} (${evidence.chromeInfo.versionInfo.Browser})`,
    );
    console.log(`  evidence: ${toRepoPath(reportPath)}`);
    console.log(`  summary: ${toRepoPath(summaryPath)}`);
    return 0;
  } catch (error) {
    const report = failedReport(browser, error);
    writeReportPair(report);
    writeRunLog([
      "Status: failed",
      `Failure reason: ${report.failureReason}`,
      `Error stack: ${error.stack ?? "<none>"}`,
      `Chrome diagnostics: ${error.chromeDiagnostics ?? "<unavailable>"}`,
      `Cleanup warnings: ${error.cleanupWarnings?.length ? error.cleanupWarnings.join("; ") : "<none>"}`,
    ]);
    console.error(`wasm-browser-smoke: FAILED: ${report.failureReason}`);
    console.error(`  evidence: ${toRepoPath(reportPath)}`);
    console.error(`  summary: ${toRepoPath(summaryPath)}`);
    console.error(`  log: ${toRepoPath(logPath)}`);
    return 1;
  }
};

const armExitWatchdog = exitCode => {
  process.exitCode = exitCode;
  const watchdog = setTimeout(() => {
    process.exit(exitCode);
  }, 1000);
  watchdog.unref();
};

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : undefined;
const modulePath = fileURLToPath(import.meta.url);

if (invokedPath === modulePath) {
  main()
    .then(exitCode => {
      armExitWatchdog(exitCode);
    })
    .catch(error => {
      console.error(
        `wasm-browser-smoke: fatal setup error: ${error.stack ?? error}`,
      );
      armExitWatchdog(1);
    });
}
