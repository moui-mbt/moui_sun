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
  EVIDENCE_BOUNDARY_PASSED,
  PROBE_LABEL,
  REPORT_KIND,
  REPORT_SCHEMA_VERSION,
  REQUIRED_SKIP_SEARCHES,
  SYSTEM_BROWSER_CANDIDATES,
  validateWasmWebGpuProbeReport,
} from "../tools/validate-wasm-webgpu-probe-report.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "..");
const artifactDir = join(root, "artifacts", "wasm-webgpu-probe");
const reportPath = join(artifactDir, "report.json");
const summaryPath = join(artifactDir, "summary.md");
const logPath = join(artifactDir, "webgpu-probe.log");

const toRepoPath = path => relative(root, path).replaceAll("\\", "/");
const paths = {
  page: "tests/wasm_webgpu_probe/probe.html",
  module: "tests/wasm_webgpu_probe/probe.mjs",
  writebuffer: "tests/wasm_webgpu_probe/writebuffer.mjs",
  report: toRepoPath(reportPath),
  summary: toRepoPath(summaryPath),
  log: toRepoPath(logPath),
};

const delay = milliseconds =>
  new Promise(resolveDelay => setTimeout(resolveDelay, milliseconds));

const parseMajorVersion = value => {
  const match = /(\d+)\.(\d+)\.(\d+)\.(\d+)/.exec(value ?? "");
  return match ? Number(match[1]) : null;
};

export const findSystemBrowser = () => {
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

export const WEBGPU_PROBE_LAUNCH_ARGS = Object.freeze([
  "--enable-unsafe-swiftshader",
  "--enable-unsafe-webgpu",
  "--use-angle=swiftshader",
  "--use-vulkan=swiftshader",
  "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU",
  "--disable-vulkan-surface",
]);

export const buildProbeLaunchArgs = browser => [
  browser.headlessFlag,
  "--remote-debugging-port=0",
  "--remote-debugging-address=127.0.0.1",
  "--remote-allow-origins=*",
  "--no-sandbox",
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
  ...WEBGPU_PROBE_LAUNCH_ARGS,
];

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
          reject(new Error(`${url} returned HTTP ${response.statusCode}`));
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
    request.setTimeout(10000, () =>
      request.destroy(new Error(`${url} timed out`)),
    );
  });
};

export const startProbeServer = () => {
  const routes = new Map([
    [
      "/tests/wasm_webgpu_probe/probe.html",
      {
        body: readFileSync(join(root, paths.page)),
        contentType: "text/html; charset=utf-8",
      },
    ],
    [
      "/tests/wasm_webgpu_probe/probe.mjs",
      {
        body: readFileSync(join(root, paths.module)),
        contentType: "text/javascript; charset=utf-8",
      },
    ],
    [
      "/tests/wasm_webgpu_probe/writebuffer.mjs",
      {
        body: readFileSync(join(root, paths.writebuffer)),
        contentType: "text/javascript; charset=utf-8",
      },
    ],
  ]);
  const server = createServer((request, response) => {
    if (request.method !== "GET") {
      response.writeHead(405, { "Content-Type": "text/plain" });
      response.end("method not allowed");
      return;
    }
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1")
      .pathname;
    if (pathname === "/favicon.ico") {
      response.writeHead(204);
      response.end();
      return;
    }
    const entry = routes.get(pathname);
    if (!entry) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end(`unknown probe route: ${pathname}`);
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
        reject(new Error("probe server did not bind an IPv4 port"));
        return;
      }
      resolveListen({ server, port: address.port });
    });
  });
};

export const stopServer = async server => {
  if (!server) return;
  try {
    server.closeAllConnections?.();
    server.closeIdleConnections?.();
  } catch {
    // Best-effort.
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

const processGroupAlive = pid => {
  try {
    process.kill(-pid, 0);
    return true;
  } catch (error) {
    if (error.code === "ESRCH" || error.code === "ENOENT") return false;
    return error.code === "EPERM";
  }
};

export const removeUserDataDir = async (
  userDataDir,
  {
    rmImpl = rmSync,
    retryDelaysMs = Object.freeze([50, 100, 200, 400, 800, 800]),
    sleepImpl = delay,
  } = {},
) => {
  if (!userDataDir) return { removed: true, attempts: 0, error: null };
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
      if (!["EBUSY", "ENOTEMPTY", "EPERM", "EACCES"].includes(error?.code)) {
        break;
      }
      const waitMs = retryDelaysMs[attempt];
      if (waitMs !== undefined) await sleepImpl(waitMs);
    }
  }
  return { removed: false, attempts, error: lastError };
};

const terminateChromeProcessTree = async child => {
  const warnings = [];
  const pid = child?.pid;
  if (!Number.isInteger(pid) || pid <= 0) return warnings;
  if (process.platform === "win32") {
    if (child.exitCode !== null || child.signalCode !== null) return warnings;
    const result = spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
      encoding: "utf8",
      timeout: 5000,
    });
    if (result.error || result.status !== 0) {
      try {
        child.kill();
      } catch (error) {
        warnings.push(`Windows Chrome kill failed: ${error.message}`);
      }
    }
    return warnings;
  }
  if (
    child.exitCode !== null &&
    child.signalCode !== null &&
    !processGroupAlive(pid)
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
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline && processGroupAlive(pid)) await delay(25);
  if (processGroupAlive(pid)) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch (error) {
      if (error.code !== "ESRCH") {
        warnings.push(`Chrome process-group SIGKILL failed: ${error.message}`);
      }
    }
    const killDeadline = Date.now() + 1000;
    while (Date.now() < killDeadline && processGroupAlive(pid)) {
      await delay(25);
    }
    if (processGroupAlive(pid)) {
      warnings.push(`Chrome process group ${pid} is still alive after SIGKILL`);
    }
  }
  return warnings;
};

export const stopChrome = async chrome => {
  if (!chrome) return { warnings: [] };
  const warnings = [];
  try {
    warnings.push(...(await terminateChromeProcessTree(chrome.child)));
  } catch (error) {
    warnings.push(`Chrome cleanup failed: ${error.message}`);
  }
  if (chrome.child?.exitCode === null && chrome.child?.signalCode === null) {
    try {
      chrome.child.kill("SIGKILL");
    } catch (error) {
      warnings.push(`Chrome launcher SIGKILL failed: ${error.message}`);
    }
  }
  if (chrome.userDataDir) {
    const removal = await removeUserDataDir(chrome.userDataDir);
    if (!removal.removed) {
      warnings.push(
        `Chrome user-data directory cleanup failed after ${removal.attempts} attempts: ${removal.error?.message ?? removal.error}`,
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
  try {
    cdp?.close();
  } catch (error) {
    warn(`CDP close failed: ${error.message}`);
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

export const launchChrome = async (browser, initialUrl = "about:blank") => {
  const userDataDir = mkdtempSync(join(tmpdir(), "moui-sun-webgpu-probe-"));
  let stdout = "";
  let stderr = "";
  const appendLimited = (target, chunk) =>
    target.length >= 32768 ? target : `${target}${chunk}`.slice(0, 32768);
  const args = [
    ...buildProbeLaunchArgs(browser),
    `--user-data-dir=${userDataDir}`,
    initialUrl,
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
      () => spawnError !== null || exitInfo !== null || existsSync(portFile),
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
    const port = Number.parseInt(
      readFileSync(portFile, "utf8").trim().split(/\r?\n/)[0],
      10,
    );
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      throw new Error(`DevToolsActivePort contained an invalid port: ${port}`);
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
      const targets = await httpGetJson(`http://127.0.0.1:${port}/json/list`);
      const page = targets.find(
        candidate =>
          candidate.type === "page" &&
          typeof candidate.webSocketDebuggerUrl === "string",
      );
      if (!page) throw new Error("CDP /json/list did not expose a page target");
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

export class CdpClient {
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
      webSocket.addEventListener("error", () =>
        fail(new Error(`CDP WebSocket error for ${this.webSocketUrl}`)),
      );
      webSocket.addEventListener("close", event => {
        const reason = event.reason ? `: ${event.reason}` : "";
        const error = new Error(`CDP WebSocket closed (${event.code})${reason}`);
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
          message = JSON.parse(
            typeof event.data === "string"
              ? event.data
              : Buffer.from(event.data).toString("utf8"),
          );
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
      this.pending.set(id, { method, timer, resolve: resolveSend, reject });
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

export const waitForProbeResult = async (
  cdp,
  {
    resultKey = "__MOUI_SUN_WEBGPU_PROBE__",
    timeoutMs = 30000,
    label = "WebGPU probe",
  } = {},
) => {
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const evaluation = await cdp.send("Runtime.evaluate", {
        expression: `window[${JSON.stringify(resultKey)}] ?? null`,
        returnByValue: true,
        awaitPromise: false,
      });
      if (!evaluation.exceptionDetails) {
        const value = evaluation.result?.value;
        if (value !== null && value !== undefined) return value;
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
    `${label} page did not publish its result in ${Math.round(timeoutMs / 1000)}s${lastError ? ` (${lastError.message})` : ""}`,
  );
};

export const normalizeProbeResult = (pageResult, browser, chrome) => {
  if (!pageResult || pageResult.ok !== true) {
    throw new Error(
      `WebGPU probe page reported failure: ${pageResult?.error ?? "unknown error"}`,
    );
  }
  const base = {
    schemaVersion: REPORT_SCHEMA_VERSION,
    kind: REPORT_KIND,
    evidenceBoundary: EVIDENCE_BOUNDARY,
    generatedAt: new Date().toISOString(),
    probe: PROBE_LABEL,
    paths,
    browser: {
      binary: browser.binary,
      binaryPath: browser.binaryPath,
      binaryVersion: browser.binaryVersion,
      version: chrome.versionInfo.Browser,
      userAgent: chrome.versionInfo["User-Agent"],
      headless: true,
      headlessFlag: browser.headlessFlag,
      remoteDebugging: true,
      remoteDebuggingPort: chrome.port,
      launchArgs: chrome.args.filter(
        value =>
          !value.startsWith("--user-data-dir=") &&
          !value.startsWith("http://") &&
          !value.startsWith("https://"),
      ),
      searched: SYSTEM_BROWSER_CANDIDATES,
    },
    page: pageResult.page,
  };
  if (pageResult.unavailableStage) {
    return {
      ...base,
      status: "unavailable",
      unavailableStage: pageResult.unavailableStage,
      unavailableReason: pageResult.unavailableReason,
      ...(pageResult.attempts ? { attempts: pageResult.attempts } : {}),
      ...(pageResult.adapter ? { adapter: pageResult.adapter } : {}),
    };
  }
  return {
    ...base,
    evidenceBoundary: EVIDENCE_BOUNDARY_PASSED,
    status: "passed",
    attempts: pageResult.attempts,
    adapter: pageResult.adapter,
    device: pageResult.device,
    shader: pageResult.shader,
    writeBuffer: pageResult.writeBuffer,
    readback: pageResult.readback,
  };
};

const collectProbe = async browser => {
  const { server, port } = await startProbeServer();
  const url = `http://127.0.0.1:${port}/tests/wasm_webgpu_probe/probe.html`;
  let chrome = null;
  let cdp = null;
  try {
    chrome = await launchChrome(browser, url);
    cdp = new CdpClient(chrome.target.webSocketDebuggerUrl);
    await cdp.connect();
    const pageResult = await waitForProbeResult(cdp);
    return {
      report: normalizeProbeResult(pageResult, browser, chrome),
      chromeInfo: {
        versionInfo: chrome.versionInfo,
        port: chrome.port,
        args: chrome.args,
        stdout: chrome.stdout(),
        stderr: chrome.stderr(),
      },
    };
  } finally {
    collectProbe.lastWarnings = await cleanupResources({ cdp, chrome, server });
  }
};

const skipReport = () => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  status: "skipped",
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: new Date().toISOString(),
  probe: PROBE_LABEL,
  paths,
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
    searched: REQUIRED_SKIP_SEARCHES,
  },
  skipCode: "no-system-browser-binary",
  skipReason:
    "No system Chrome/Chromium binary was found in PATH, so the WebGPU probe was not run and no adapter, shader, or readback evidence was observed",
});

const failedReport = (browser, error) => ({
  schemaVersion: REPORT_SCHEMA_VERSION,
  kind: REPORT_KIND,
  status: "failed",
  evidenceBoundary: EVIDENCE_BOUNDARY,
  generatedAt: new Date().toISOString(),
  probe: PROBE_LABEL,
  paths,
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
    searched: SYSTEM_BROWSER_CANDIDATES,
  },
  failureReason: String(error?.stack ?? error),
});

const summaryForPassed = report => `# MoUI-Sun wasm-gc WebGPU probe

Status: **PASSED** (browser-platform probe only)

- Evidence boundary: \`${report.evidenceBoundary}\`
- Browser: \`${report.browser.binary}\` \`${report.browser.version}\` (\`${report.browser.binaryVersion}\`)
- Launch args: ${report.browser.launchArgs.map(value => `\`${value}\``).join(", ")}
- Secure context: ${report.page.secureContext}; navigator.gpu present: ${report.page.hasGpu} (${report.page.gpuType})
- Adapter fallback: ${report.adapter.isFallbackAdapter}; features: ${report.adapter.features.join(", ") || "(none)"}
- Adapter info: ${report.adapter.info ? JSON.stringify(report.adapter.info) : "(unavailable)"}
- Shader compiled: ${report.shader.compiled}; pipeline created: ${report.shader.pipelineCreated}
- writeBuffer: ${report.writeBuffer.byteOffset} offset, ${report.writeBuffer.byteCount} bytes, checksum \`${report.writeBuffer.checksum}\`, byteIdentical=${report.writeBuffer.byteIdentical}
- Readback: ${report.readback.width}x${report.readback.height}, checksum \`${report.readback.checksum}\`, allRed=${report.readback.allRed}

This is a browser-platform capability probe only. It does not render the Sun scene, does not implement a Sun WebGPU route, and is not hardware-GPU, physical-device, performance, or parity evidence. The Canvas2D route remains the only Sun web presentation route.
`;

const summaryForUnavailable = report => `# MoUI-Sun wasm-gc WebGPU probe

Status: **UNAVAILABLE** (fail-closed)

- Evidence boundary: \`${report.evidenceBoundary}\`
- Browser: \`${report.browser.binary}\` \`${report.browser.version}\` (\`${report.browser.binaryVersion}\`)
- Launch args: ${report.browser.launchArgs.map(value => `\`${value}\``).join(", ")}
- Secure context: ${report.page.secureContext}; navigator.gpu present: ${report.page.hasGpu} (${report.page.gpuType})
- Unavailable stage: \`${report.unavailableStage}\`
- Reason: ${report.unavailableReason}
${report.attempts ? `- Attempts: ${report.attempts.map(attempt => `${attempt.powerPreference}=adapterFound:${attempt.adapterFound}`).join(", ")}\n` : ""}${report.adapter ? `- Adapter info: ${report.adapter.info ? JSON.stringify(report.adapter.info) : "(unavailable)"}; fallback=${report.adapter.isFallbackAdapter}\n` : ""}No Sun WebGPU route is claimed. No shader, render, writeBuffer, or readback evidence was observed beyond the stage above, and no adapter observation was fabricated. The Canvas2D route remains the only Sun web presentation route.
`;

const summaryForSkipped = report => `# MoUI-Sun wasm-gc WebGPU probe

Status: **SKIPPED**

- Skip code: \`${report.skipCode}\`
- Reason: ${report.skipReason}
- Browser candidates searched in PATH: ${report.browser.searched.map(value => `\`${value}\``).join(", ")}
- Evidence boundary: \`${report.evidenceBoundary}\`

No system browser binary was available, so the WebGPU probe was **not observed**. This explicit SKIP is absence evidence only, not a passing WebGPU result, no writeBuffer transfer, and not a Sun WebGPU route.
`;

const summaryForFailed = report => `# MoUI-Sun wasm-gc WebGPU probe

Status: **FAILED**

- Failure reason: ${report.failureReason}
- Evidence boundary: \`${report.evidenceBoundary}\`

No passing WebGPU probe evidence was produced. No Sun WebGPU route is claimed.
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
    const validation = validateWasmWebGpuProbeReport(report);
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
    console.log(`wasm-webgpu-probe: skipped (${report.skipCode}); ${report.skipReason}`);
    console.log(`  evidence: ${toRepoPath(reportPath)}`);
    console.log(`  summary: ${toRepoPath(summaryPath)}`);
    return 0;
  }
  try {
    const { report, chromeInfo } = await collectProbe(browser);
    const validation = validateWasmWebGpuProbeReport(report);
    if (!validation.valid) {
      throw new Error(
        `generated probe report failed validation: ${validation.errors.join("; ")}`,
      );
    }
    writeReportPair(report);
    writeRunLog([
      `Status: ${report.status}`,
      `Binary: ${browser.binaryPath}`,
      `Binary version: ${browser.binaryVersion}`,
      `CDP version: ${chromeInfo.versionInfo.Browser}`,
      `User-Agent: ${chromeInfo.versionInfo["User-Agent"]}`,
      `Headless flag: ${browser.headlessFlag}`,
      `Remote debugging port: ${chromeInfo.port}`,
      "Chrome arguments:",
      ...chromeInfo.args.map(value => `  ${value}`),
      `Chrome stdout: ${chromeInfo.stdout.trim() || "<empty>"}`,
      `Chrome stderr: ${chromeInfo.stderr.trim() || "<empty>"}`,
      `Cleanup warnings: ${collectProbe.lastWarnings?.length ? collectProbe.lastWarnings.join("; ") : "<none>"}`,
    ]);
    console.log(
      `wasm-webgpu-probe: ${report.status}${report.unavailableStage ? ` (${report.unavailableStage})` : ""}${report.readback ? `, readback=${report.readback.checksum}` : ""}`,
    );
    console.log(`  browser: ${browser.binary} (${chromeInfo.versionInfo.Browser})`);
    console.log(`  evidence: ${toRepoPath(reportPath)}`);
    console.log(`  summary: ${toRepoPath(summaryPath)}`);
    // An honest "unavailable" is recorded evidence, not a step failure.
    // Only a thrown/failed probe (handled below) exits nonzero.
    return 0;
  } catch (error) {
    const report = failedReport(browser, error);
    writeReportPair(report);
    writeRunLog([
      "Status: failed",
      `Failure reason: ${report.failureReason}`,
      `Error stack: ${error.stack ?? "<none>"}`,
      `Cleanup warnings: ${collectProbe.lastWarnings?.length ? collectProbe.lastWarnings.join("; ") : "<none>"}`,
    ]);
    console.error(`wasm-webgpu-probe: FAILED: ${report.failureReason}`);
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
      console.error(`wasm-webgpu-probe: fatal setup error: ${error.stack ?? error}`);
      armExitWatchdog(1);
    });
}
