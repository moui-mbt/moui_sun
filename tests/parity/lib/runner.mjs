import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

export function detectHostPlatform(platform = process.platform) {
  switch (platform) {
    case "darwin":
      return "macos";
    case "win32":
      return "windows";
    case "linux":
      return "linux";
    default:
      return null;
  }
}

export function parseMoonTestCounts(text) {
  const matches = [...String(text ?? "").matchAll(/Total tests:\s*(\d+),\s*passed:\s*(\d+),\s*failed:\s*(\d+)\./g)];
  if (matches.length === 0) return null;
  return matches.reduce(
    (total, match) => ({
      total: total.total + Number(match[1]),
      passed: total.passed + Number(match[2]),
      failed: total.failed + Number(match[3]),
    }),
    { total: 0, passed: 0, failed: 0 },
  );
}

const tail = (text, lines = 40) =>
  String(text ?? "")
    .trim()
    .split(/\r?\n/)
    .slice(-lines)
    .join("\n");

const safeLogName = id => id.replace(/[^A-Za-z0-9_.-]+/g, "-");

export function runSuite(
  suite,
  {
    root,
    hostPlatform,
    skipSuites = false,
    allSuites = false,
    logsDir,
    spawn = spawnSync,
    env = process.env,
  },
) {
  const base = {
    id: suite.id,
    purpose: suite.purpose,
    command: suite.command.join(" "),
    platforms: suite.platforms,
    default: suite.default,
    covers: suite.covers ?? [],
    selected: false,
    status: "skipped",
    exitCode: null,
    durationMs: 0,
    testCounts: null,
    logPath: null,
    reason: null,
  };
  if (skipSuites) {
    return { ...base, reason: "disabled by --skip-suites" };
  }
  if (!hostPlatform) {
    return { ...base, reason: "host platform is not Linux, macOS, or Windows" };
  }
  if (!suite.platforms.includes(hostPlatform)) {
    return {
      ...base,
      reason: `not declared for host platform ${hostPlatform}`,
    };
  }
  if (!suite.default && !allSuites) {
    return { ...base, reason: "extended suite; pass --all-suites to run it" };
  }

  const started = Date.now();
  const run = spawn(suite.command[0], suite.command.slice(1), {
    cwd: root,
    encoding: "utf8",
    shell: false,
    timeout: suite.timeoutMs,
    env,
  });
  const durationMs = Date.now() - started;
  const output = [run.stdout, run.stderr].filter(Boolean).join("\n");
  const logPath = join(logsDir, `${safeLogName(suite.id)}.log`);
  mkdirSync(logsDir, { recursive: true });
  writeFileSync(logPath, output);
  const testCounts = parseMoonTestCounts(output);

  if (run.error?.code === "ENOENT") {
    return {
      ...base,
      selected: true,
      status: "skipped",
      durationMs,
      testCounts,
      logPath,
      reason: `${suite.command[0]} is not available on this host`,
    };
  }
  if (run.error) {
    return {
      ...base,
      selected: true,
      status: "failed",
      durationMs,
      testCounts,
      logPath,
      reason: run.error.message,
      outputTail: tail(output),
    };
  }
  if (run.status !== 0) {
    return {
      ...base,
      selected: true,
      status: "failed",
      exitCode: run.status,
      durationMs,
      testCounts,
      logPath,
      reason: `exit code ${run.status}`,
      outputTail: tail(output),
    };
  }
  return {
    ...base,
    selected: true,
    status: "passed",
    exitCode: run.status,
    durationMs,
    testCounts,
    logPath,
  };
}

export function runSuites(matrix, options) {
  const suites = matrix.automation?.suites ?? [];
  return suites.map(suite => runSuite(suite, options));
}

