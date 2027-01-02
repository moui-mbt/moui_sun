#!/usr/bin/env node

// Bounded post-launch evidence collection for the iOS simulator proof.
// Resolve the installed app's data container with a deadline, poll for all
// required Documents reports within a second bounded deadline, preserve raw
// report bytes, and reject missing, malformed, non-pass, or contradictory
// evidence. Failure diagnostics are capped and distinguish container lookup
// failures/timeouts from reports that never landed.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
  openSync,
  readSync,
  closeSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { validateCapabilityReport } from "../../tools/validate-ios-capability-report.mjs";
import {
  IOS_A11Y_BOUNDARY,
  validateIosA11yReport,
} from "../../tools/validate-ios-a11y-report.mjs";
import { validateIosRouteReport } from "../../tools/validate-ios-route-report.mjs";
import { validateIosImeReport } from "../ime-ios/validate-report.mjs";

export const IOS_SIMULATOR_EVIDENCE_FILES = [
  {
    label: "route proof",
    documentName: "ios-proof.json",
    artifactStem: "proof",
  },
  {
    label: "capability",
    documentName: "ios-capabilities.json",
    artifactStem: "capabilities",
  },
  {
    label: "accessibility",
    documentName: "ios-a11y.json",
    artifactStem: "a11y",
  },
  {
    label: "IME bridge",
    documentName: "ios-ime.json",
    artifactStem: "ios-ime",
  },
];

const DEFAULT_CONTAINER_TIMEOUT_MS = 30_000;
const DEFAULT_REPORT_TIMEOUT_MS = 20_000;
const DEFAULT_POLL_INTERVAL_MS = 1_000;
const DEFAULT_LISTING_TIMEOUT_MS = 5_000;
const MAX_CONTAINER_ATTEMPTS = 128;
const MAX_REPORT_POLL_ATTEMPTS = 128;
const MAX_ATTEMPT_OUTPUT = 256;
const MAX_LISTING_LINES = 60;
const MAX_LISTING_BYTES = 4096;
const MAX_CONSOLE_TAIL_BYTES = 8192;
const MAX_CONSOLE_TAIL_LINES = 60;

const isObject = value =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function isRegularFile(path) {
  try {
    return existsSync(path) && statSync(path).isFile();
  } catch {
    return false;
  }
}

function defaultRunCommand(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: options.timeoutMs ?? 1_000,
    maxBuffer: options.maxBuffer ?? 1_048_576,
    windowsHide: true,
  });
  return {
    errorCode: result.error?.code ?? null,
    signal: result.signal ?? null,
    status: Number.isInteger(result.status) ? result.status : null,
    stderr: String(result.stderr ?? ""),
    stdout: String(result.stdout ?? ""),
    timedOut:
      result.error?.code === "ETIMEDOUT" ||
      (result.error == null && result.signal === "SIGTERM" && result.status == null),
  };
}

const defaultClock = {
  now: () => Date.now(),
  sleep: milliseconds =>
    new Promise(resolveSleep => setTimeout(resolveSleep, milliseconds)),
};

function clipped(text, limit = MAX_ATTEMPT_OUTPUT) {
  const value = String(text ?? "").replace(/\s+/g, " ").trim();
  return value.length <= limit ? value : `${value.slice(0, limit)}...<clipped>`;
}

function clippedListing(text) {
  const lines = String(text ?? "")
    .split(/\r?\n/)
    .filter(line => line.length > 0)
    .slice(-MAX_LISTING_LINES);
  let joined = lines.join("\n");
  if (joined.length > MAX_LISTING_BYTES) {
    joined = `${joined.slice(0, MAX_LISTING_BYTES)}...<clipped>`;
  }
  return joined || "<empty listing>";
}

function boundedListing(runCommand, listingTimeoutMs, documentsPath) {
  if (!documentsPath || !existsSync(documentsPath)) {
    return `Documents directory unavailable: ${documentsPath ?? "<container unresolved>"}`;
  }
  let result;
  try {
    result = runCommand("ls", ["-la", documentsPath], {
      timeoutMs: listingTimeoutMs,
      maxBuffer: 256 * 1024,
    });
  } catch (error) {
    return `ls -la failed to start: ${error.message}`;
  }
  if (result.timedOut) {
    return `ls -la timed out after ${listingTimeoutMs}ms`;
  }
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  if (result.status !== 0) {
    return `ls -la exited with status ${result.status}: ${output || "<no output>"}`;
  }
  return clippedListing(output);
}

function boundedConsoleTail(path) {
  if (!path || !existsSync(path)) {
    return "<launch console log unavailable>";
  }
  let text = "";
  try {
    const size = statSync(path).size;
    const start = Math.max(0, size - MAX_CONSOLE_TAIL_BYTES);
    const byteCount = Math.min(size, MAX_CONSOLE_TAIL_BYTES);
    const descriptor = openSync(path, "r");
    try {
      const buffer = Buffer.alloc(byteCount);
      const bytesRead = readSync(descriptor, buffer, 0, byteCount, start);
      text = buffer.subarray(0, bytesRead).toString("utf8");
    } finally {
      closeSync(descriptor);
    }
  } catch (error) {
    return `<launch console log unreadable: ${error.message}>`;
  }
  return text
    .split(/\r?\n/)
    .filter(line => line.length > 0)
    .slice(-MAX_CONSOLE_TAIL_LINES)
    .join("\n");
}

function boundedDiagnostics({
  run,
  launchStatus,
  attempts,
  resolvedContainerPath,
  documentsPath,
  documentsListing,
  consoleTail,
  fileChecks,
}) {
  const lines = [
    `MOUI_IOS_SIMULATOR_LAUNCH run=${run} status=${launchStatus} exit=${launchStatus}`,
    `MOUI_IOS_CONTAINER_LOOKUP attempts=${attempts.length}`,
  ];
  for (const attempt of attempts) {
    lines.push(
      `MOUI_IOS_CONTAINER_ATTEMPT attempt=${attempt.attempt} status=${attempt.status ?? "null"} timeout=${attempt.timedOut ? "true" : "false"} stdout=${clipped(attempt.stdout)} stderr=${clipped(attempt.stderr)}`,
    );
  }
  lines.push(
    `MOUI_IOS_CONTAINER_RESOLVED path=${resolvedContainerPath ?? "<unresolved>"}`,
    `MOUI_IOS_DOCUMENTS_PATH path=${documentsPath ?? "<unavailable>"}`,
    "MOUI_IOS_DOCUMENTS_LS_BEGIN",
    documentsListing,
    "MOUI_IOS_DOCUMENTS_LS_END",
  );
  for (const file of fileChecks) {
    lines.push(
      `MOUI_IOS_REPORT_FILE name=${file.documentName} expected=${file.artifactPath} exists=${file.exists ? "true" : "false"} state=${file.state ?? "missing"} bytes=${file.bytes ?? 0}`,
    );
  }
  lines.push(
    "MOUI_IOS_CONSOLE_TAIL_BEGIN",
    consoleTail,
    "MOUI_IOS_CONSOLE_TAIL_END",
  );
  return lines.join("\n");
}

function failureResult({
  stage,
  reason,
  run,
  launchStatus,
  attempts,
  resolvedContainerPath,
  documentsPath,
  fileChecks,
  runCommand,
  listingTimeoutMs,
  consoleLogPath,
}) {
  const diagnostics = {
    consoleTail: boundedConsoleTail(consoleLogPath),
    containerLookupAttempts: attempts,
    documentsListing: boundedListing(
      runCommand,
      listingTimeoutMs,
      documentsPath,
    ),
    documentsPath,
    launchExit: launchStatus,
    launchStatus,
    resolvedContainerPath,
  };
  return {
    diagnostics,
    diagnosticsText: boundedDiagnostics({
      attempts,
      consoleTail: diagnostics.consoleTail,
      documentsListing: diagnostics.documentsListing,
      documentsPath,
      fileChecks,
      launchStatus,
      resolvedContainerPath,
      run,
    }),
    files: fileChecks,
    reason,
    resolvedContainerPath,
    documentsPath,
    run,
    stage,
    status: "failed",
  };
}

function classifyProof(bytes, text) {
  let report;
  try {
    report = JSON.parse(text);
  } catch (error) {
    return { state: "malformed", reason: `route proof is not valid JSON: ${error.message}` };
  }
  if (!isObject(report)) {
    return { state: "malformed", reason: "route proof is not a JSON object" };
  }
  if (report.status === "failed" || report.status === "skipped") {
    return {
      state: "non-pass",
      reportStatus: report.status,
      reason: `route proof status is ${report.status}${report.failure ? `: ${report.failure}` : report.reason ? `: ${report.reason}` : ""}`,
    };
  }
  const validation = validateIosRouteReport(report);
  if (validation.errors.length > 0) {
    return {
      state: "malformed",
      reportStatus: report.status,
      reason: `route proof failed strict validation: ${validation.errors.join("; ")}`,
    };
  }
  return { state: "passed", reportStatus: report.status };
}

function classifyCapability(bytes, text) {
  let report;
  try {
    report = JSON.parse(text);
  } catch (error) {
    return { state: "malformed", reason: `capability report is not valid JSON: ${error.message}` };
  }
  if (!isObject(report)) {
    return { state: "malformed", reason: "capability report is not a JSON object" };
  }
  if (report.schemaVersion !== 1 || report.kind !== "moui-sun-ios-capability-report") {
    return {
      state: "malformed",
      reason: `capability report has unexpected schema/kind (${report.schemaVersion ?? "missing"}/${report.kind ?? "missing"})`,
    };
  }
  if (report.status === "failed" || report.status === "skipped") {
    return {
      state: "non-pass",
      reportStatus: report.status,
      reason: `capability report status is ${report.status}${report.reason ? `: ${report.reason}` : ""}`,
    };
  }
  const validation = validateCapabilityReport(report, { allowRawRuntime: true });
  if (validation.errors.length > 0) {
    return {
      state: "malformed",
      reportStatus: report.status,
      reason: `capability report failed strict validation: ${validation.errors.join("; ")}`,
    };
  }
  if (report.status !== "observed" && report.status !== "partial") {
    return {
      state: "non-pass",
      reportStatus: report.status,
      reason: `capability report status is ${report.status ?? "missing"}; expected observed or partial`,
    };
  }
  return { state: "passed", reportStatus: report.status };
}

function classifyAccessibility(bytes, text) {
  let report;
  try {
    report = JSON.parse(text);
  } catch (error) {
    return { state: "malformed", reason: `accessibility report is not valid JSON: ${error.message}` };
  }
  if (report?.status === "failed") {
    return {
      state: "non-pass",
      reportStatus: report.status,
      reason: `accessibility report status is failed${report.reason ? `: ${report.reason}` : ""}`,
    };
  }
  const validation = validateIosA11yReport(report, text);
  if (validation.errors.length > 0) {
    return {
      state: "malformed",
      reportStatus: report?.status,
      reason: `accessibility report failed strict validation: ${validation.errors.join("; ")}`,
    };
  }
  return { state: report.status, reportStatus: report.status };
}

function classifyIme(bytes, text) {
  let report;
  try {
    report = JSON.parse(text);
  } catch (error) {
    return {
      state: "malformed",
      reason: `IME report is not valid JSON: ${error.message}`,
    };
  }
  if (report?.status === "failed") {
    return {
      state: "non-pass",
      reportStatus: report.status,
      reason: `IME report status is failed${report.reason ? `: ${report.reason}` : ""}`,
    };
  }
  const validation = validateIosImeReport(report, text);
  if (validation.errors.length > 0) {
    return {
      state: "malformed",
      reportStatus: report?.status,
      reason: `IME report failed strict validation: ${validation.errors.join("; ")}`,
    };
  }
  return { state: report.status, reportStatus: report.status };
}

function classifyReport(documentName, bytes, text) {
  if (documentName === "ios-proof.json") return classifyProof(bytes, text);
  if (documentName === "ios-capabilities.json") return classifyCapability(bytes, text);
  if (documentName === "ios-a11y.json") {
    return classifyAccessibility(bytes, text);
  }
  return classifyIme(bytes, text);
}

function validateOptions(options) {
  if (!isObject(options)) throw new Error("options must be an object");
  for (const key of ["udid", "bundleId", "artifactDir", "consoleLogPath"]) {
    if (typeof options[key] !== "string" || options[key].trim().length === 0) {
      throw new Error(`${key} must be a non-empty string`);
    }
  }
  if (!Number.isInteger(options.run) || options.run < 1) {
    throw new Error("run must be a positive integer");
  }
  if (!Number.isInteger(options.launchStatus) || options.launchStatus < 0) {
    throw new Error("launchStatus must be a non-negative integer");
  }
  for (const key of ["containerTimeoutMs", "reportTimeoutMs", "pollIntervalMs", "listingTimeoutMs"]) {
    if (!Number.isFinite(options[key]) || options[key] <= 0) {
      throw new Error(`${key} must be a positive number`);
    }
  }
  if (typeof options.runCommand !== "function") {
    throw new Error("runCommand must be a function");
  }
  if (
    !isObject(options.clock) ||
    typeof options.clock.now !== "function" ||
    typeof options.clock.sleep !== "function"
  ) {
    throw new Error("clock must provide now() and sleep()");
  }
}

export async function collectSimulatorEvidence(rawOptions) {
  const options = {
    containerTimeoutMs: DEFAULT_CONTAINER_TIMEOUT_MS,
    reportTimeoutMs: DEFAULT_REPORT_TIMEOUT_MS,
    pollIntervalMs: DEFAULT_POLL_INTERVAL_MS,
    listingTimeoutMs: DEFAULT_LISTING_TIMEOUT_MS,
    xcrun: "xcrun",
    runCommand: defaultRunCommand,
    clock: defaultClock,
  };
  for (const [key, value] of Object.entries(rawOptions ?? {})) {
    if (value !== undefined) options[key] = value;
  }
  validateOptions(options);
  mkdirSync(options.artifactDir, { recursive: true });

  const attempts = [];
  let resolvedContainerPath = null;
  let documentsPath = null;
  let lastContainerFailure = "container lookup did not return a path";
  let containerTimedOut = false;
  let containerDeadline = options.clock.now() + options.containerTimeoutMs;

  for (let attempt = 1; attempt <= MAX_CONTAINER_ATTEMPTS; attempt += 1) {
    const remaining = containerDeadline - options.clock.now();
    if (remaining < 0 && attempts.length > 0) break;
    const lookup = options.runCommand(
      options.xcrun,
      ["simctl", "get_app_container", options.udid, options.bundleId, "data"],
      { timeoutMs: Math.max(1, remaining), maxBuffer: 1_048_576 },
    );
    const stdout = String(lookup.stdout ?? "");
    const stderr = String(lookup.stderr ?? "");
    const path = stdout.trim();
    attempts.push({
      attempt,
      errorCode: lookup.errorCode ?? null,
      signal: lookup.signal ?? null,
      status: lookup.status ?? null,
      stderr,
      stdout,
      timedOut: lookup.timedOut === true,
    });
    if (lookup.timedOut === true) {
      containerTimedOut = true;
      lastContainerFailure = `container lookup timed out after ${options.containerTimeoutMs}ms`;
      break;
    }
    if (lookup.status === 0 && path.length > 0 && existsSync(path) && statSync(path).isDirectory()) {
      resolvedContainerPath = path;
      documentsPath = join(path, "Documents");
      break;
    }
    if (lookup.status === 0 && path.length === 0) {
      lastContainerFailure = "container lookup exited 0 without a container path";
    } else if (lookup.status === 0) {
      lastContainerFailure = `container lookup returned a path that is not an existing directory: ${path}`;
    } else {
      lastContainerFailure = `container lookup exited ${lookup.status ?? "null"}${lookup.errorCode ? ` (${lookup.errorCode})` : ""}: ${clipped(stderr || stdout)}`;
    }
    const sleepMs = Math.min(
      options.pollIntervalMs,
      Math.max(0, containerDeadline - options.clock.now()),
    );
    if (sleepMs === 0) break;
    await options.clock.sleep(sleepMs);
  }

  if (!resolvedContainerPath) {
    const stage = containerTimedOut
      ? "container-resolution-timeout"
      : "container-resolution-failed";
    const reason =
      attempts.length === 0
        ? `container resolution expired before any lookup (${options.containerTimeoutMs}ms deadline)`
        : `${lastContainerFailure}; attempts=${attempts.length}`;
    return failureResult({
      attempts,
      consoleLogPath: options.consoleLogPath,
      documentsPath,
      fileChecks: [],
      launchStatus: options.launchStatus,
      listingTimeoutMs: options.listingTimeoutMs,
      reason,
      resolvedContainerPath,
      run: options.run,
      runCommand: options.runCommand,
      stage,
    });
  }

  const reportDeadline = options.clock.now() + options.reportTimeoutMs;
  let reportPollAttempts = 0;
  while (reportPollAttempts < MAX_REPORT_POLL_ATTEMPTS) {
    reportPollAttempts += 1;
    const missing = IOS_SIMULATOR_EVIDENCE_FILES.filter(file => {
      const path = join(documentsPath, file.documentName);
      return !isRegularFile(path);
    });
    if (missing.length === 0) break;
    const remaining = reportDeadline - options.clock.now();
    if (remaining <= 0) break;
    const sleepMs = Math.min(options.pollIntervalMs, remaining);
    if (sleepMs > 0) await options.clock.sleep(sleepMs);
  }

  const fileChecks = [];
  const presentFiles = [];
  for (const file of IOS_SIMULATOR_EVIDENCE_FILES) {
    const documentPath = join(documentsPath, file.documentName);
    const artifactPath = join(
      options.artifactDir,
      `${file.artifactStem}-run${options.run}.json`,
    );
    const exists = isRegularFile(documentPath);
    const check = {
      artifactPath,
      artifactStem: file.artifactStem,
      bytes: 0,
      documentName: file.documentName,
      documentPath,
      exists,
      label: file.label,
      state: exists ? "present" : "missing",
    };
    fileChecks.push(check);
    if (exists) presentFiles.push({ check, documentPath });
  }
  const missingNames = fileChecks.filter(file => !file.exists).map(file => file.documentName);
  if (missingNames.length > 0) {
    return failureResult({
      attempts,
      consoleLogPath: options.consoleLogPath,
      documentsPath,
      fileChecks,
      launchStatus: options.launchStatus,
      listingTimeoutMs: options.listingTimeoutMs,
      reason: `Documents reports did not become visible within ${options.reportTimeoutMs}ms; missing ${missingNames.join(", ")}`,
      resolvedContainerPath,
      run: options.run,
      runCommand: options.runCommand,
      stage: "missing-report",
    });
  }

  for (const { check, documentPath } of presentFiles) {
    const bytes = readFileSync(documentPath);
    try {
      copyFileSync(documentPath, check.artifactPath);
    } catch (error) {
      check.state = "copy-failed";
      check.reason = `raw report copy failed: ${error.message}`;
    }
    check.bytes = bytes.length;
    const text = bytes.toString("utf8");
    const classification = classifyReport(check.documentName, bytes, text);
    if (check.state !== "copy-failed") {
      check.state = classification.state;
      check.reportStatus = classification.reportStatus;
      if (classification.reason) check.reason = classification.reason;
    }
  }

  const malformed = fileChecks.filter(file => file.state === "malformed" || file.state === "copy-failed");
  if (malformed.length > 0) {
    return failureResult({
      attempts,
      consoleLogPath: options.consoleLogPath,
      documentsPath,
      fileChecks,
      launchStatus: options.launchStatus,
      listingTimeoutMs: options.listingTimeoutMs,
      reason: malformed.map(file => `${file.documentName}: ${file.reason}`).join("; "),
      resolvedContainerPath,
      run: options.run,
      runCommand: options.runCommand,
      stage: malformed.some(file => file.state === "copy-failed")
        ? "evidence-copy-failed"
        : "malformed-report",
    });
  }

  const nonPass = fileChecks.filter(file => file.state === "non-pass");
  if (nonPass.length > 0) {
    return failureResult({
      attempts,
      consoleLogPath: options.consoleLogPath,
      documentsPath,
      fileChecks,
      launchStatus: options.launchStatus,
      listingTimeoutMs: options.listingTimeoutMs,
      reason: nonPass.map(file => `${file.documentName}: ${file.reason}`).join("; "),
      resolvedContainerPath,
      run: options.run,
      runCommand: options.runCommand,
      stage: "non-pass-report",
    });
  }

  if (options.launchStatus !== 0) {
    return failureResult({
      attempts,
      consoleLogPath: options.consoleLogPath,
      documentsPath,
      fileChecks,
      launchStatus: options.launchStatus,
      listingTimeoutMs: options.listingTimeoutMs,
      reason: `simulator launch exited with status ${options.launchStatus} despite passing report payloads`,
      resolvedContainerPath,
      run: options.run,
      runCommand: options.runCommand,
      stage: "launch-exit",
    });
  }

  return {
    diagnostics: null,
    diagnosticsText: "",
    documentsPath,
    files: fileChecks,
    reason: "",
    resolvedContainerPath,
    run: options.run,
    stage: "collected",
    status: "success",
  };
}

function parsePositiveNumber(name, raw) {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return value;
}

export function parseArgs(argv) {
  const options = {
    udid: null,
    bundleId: null,
    artifactDir: null,
    run: null,
    launchStatus: null,
    consoleLogPath: null,
    containerTimeoutMs: DEFAULT_CONTAINER_TIMEOUT_MS,
    reportTimeoutMs: DEFAULT_REPORT_TIMEOUT_MS,
    pollIntervalMs: DEFAULT_POLL_INTERVAL_MS,
    listingTimeoutMs: DEFAULT_LISTING_TIMEOUT_MS,
    xcrun: "xcrun",
    resultOut: null,
  };
  const keys = {
    "--udid": ["udid", "string"],
    "--bundle-id": ["bundleId", "string"],
    "--artifact-dir": ["artifactDir", "string"],
    "--run": ["run", "integer"],
    "--launch-status": ["launchStatus", "integer"],
    "--console-log": ["consoleLogPath", "string"],
    "--container-timeout-seconds": ["containerTimeoutMs", "milliseconds"],
    "--report-timeout-seconds": ["reportTimeoutMs", "milliseconds"],
    "--poll-interval-ms": ["pollIntervalMs", "number"],
    "--listing-timeout-ms": ["listingTimeoutMs", "number"],
    "--xcrun": ["xcrun", "string"],
    "--result-out": ["resultOut", "string"],
  };
  for (let index = 0; index < argv.length; index += 1) {
    const spec = keys[argv[index]];
    if (!spec || argv[index + 1] === undefined) {
      throw new Error(`unrecognized argument or missing value: ${argv[index]}`);
    }
    const raw = argv[index + 1];
    index += 1;
    if (spec[1] === "integer") {
      const value = Number(raw);
      if (!Number.isInteger(value) || value < 0) {
        throw new Error(`${argv[index - 1]} must be a non-negative integer`);
      }
      options[spec[0]] = value;
    } else if (spec[1] === "milliseconds") {
      options[spec[0]] = Math.round(
        parsePositiveNumber(argv[index - 1], raw) * 1000,
      );
    } else if (spec[1] === "number") {
      options[spec[0]] = parsePositiveNumber(argv[index - 1], raw);
    } else {
      options[spec[0]] = raw;
    }
  }
  for (const key of ["udid", "bundleId", "artifactDir", "run", "launchStatus", "consoleLogPath"]) {
    if (options[key] === null) {
      throw new Error(`missing required --${key.replace(/[A-Z]/g, match => `-${match.toLowerCase()}`)}`);
    }
  }
  return options;
}

export function formatCliResult(result) {
  if (result.status === "success") {
    const lengths = result.files
      .map(file => `${basename(file.artifactPath)}=${file.bytes}`)
      .join(" ");
    return `MOUI_IOS_SIMULATOR_EVIDENCE run=${result.run} status=collected container=${result.resolvedContainerPath} ${lengths}`;
  }
  return [
    `MOUI_IOS_SIMULATOR_EVIDENCE run=${result.run} status=failed stage=${result.stage}`,
    result.diagnosticsText,
    `MOUI_IOS_EVIDENCE_REASON ${result.reason}`,
  ].join("\n");
}

export function runCli(argv = process.argv.slice(2), dependencies = {}) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return Promise.resolve(2);
  }
  const collect = dependencies.collectSimulatorEvidence ?? collectSimulatorEvidence;
  const collectOptions = {
    artifactDir: resolve(options.artifactDir),
    bundleId: options.bundleId,
    consoleLogPath: resolve(options.consoleLogPath),
    containerTimeoutMs: options.containerTimeoutMs,
    launchStatus: options.launchStatus,
    listingTimeoutMs: options.listingTimeoutMs,
    pollIntervalMs: options.pollIntervalMs,
    reportTimeoutMs: options.reportTimeoutMs,
    run: options.run,
    udid: options.udid,
    xcrun: options.xcrun,
  };
  if (dependencies.clock !== undefined) collectOptions.clock = dependencies.clock;
  if (dependencies.runCommand !== undefined) collectOptions.runCommand = dependencies.runCommand;
  return Promise.resolve()
    .then(() => collect(collectOptions))
    .then(result => {
    if (options.resultOut) {
      const outPath = resolve(options.resultOut);
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`);
    }
    console.log(formatCliResult(result));
    if (result.status === "success") {
      console.log(`iOS accessibility evidence boundary: ${IOS_A11Y_BOUNDARY}`);
      return 0;
    }
    console.error(`iOS simulator evidence collection failed at ${result.stage}: ${result.reason}`);
    return 1;
    })
    .catch(error => {
      console.error(`iOS simulator evidence collection could not run: ${error.message}`);
      return 1;
    });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  runCli().then(code => {
    process.exitCode = code;
  });
}
