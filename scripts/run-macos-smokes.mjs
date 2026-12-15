#!/usr/bin/env node

// Run the moved macOS Sun host smokes and verify their behavior markers.
// A hosted runner without a usable desktop session is reported as blocked,
// never as passed and never as physical-desktop L3 evidence.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(repoRoot, "artifacts/macos-smokes");
const evidenceBoundary = "behavior-evidence-not-physical-desktop-L3";

const checks = [
  {
    name: "macos_metal_smoke",
    packagePath: "tests/macos_metal_smoke",
    marker: "Metal text smoke passed",
    required: [
      {
        label: "real Metal glyph coverage",
        pattern: /MoUI metal text smoke passed glyph-coverage-shape zero-ink-control/,
      },
    ],
    forbidden: ["MoUI metal text smoke skipped"],
  },
  {
    name: "macos_sun_drag_smoke",
    packagePath: "tests/macos_sun_drag_smoke",
    marker: "drag frames",
    required: [
      {
        label: "recorded frames",
        pattern: /MoUI macOS drag smoke: frames=([1-9]\d*)\b/,
      },
    ],
  },
  {
    name: "macos_sun_ime_smoke",
    packagePath: "tests/macos_sun_ime_smoke",
    marker: "native IME markers",
    required: [
      "MoUI native IME commit delete passed",
      "MoUI native IME cursor update passed",
      "MoUI native IME scroll anchor passed",
      "MoUI native IME scale DPR anchor passed",
      "MoUI native IME resize anchor passed",
    ],
    forbidden: ["MoUI native IME runtime failed"],
  },
];

const desktopUnavailable =
  /(windowserver|cgsconnection|cgwindow|unable to (?:open|create).*window|no .*display|gui session|nsapplication.*(?:nil|fail)|not associated with a window server|kcgerror)/i;

mkdirSync(outDir, { recursive: true });

const results = [];
for (const check of checks) {
  const command = ["moon", "run", check.packagePath, "--target", "native"];
  const run = spawnSync(command[0], command.slice(1), {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: 120_000,
    maxBuffer: 16 * 1024 * 1024,
    env: {
      ...process.env,
      MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1",
    },
  });

  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  const logPath = join(outDir, `${check.name}.log`);
  writeFileSync(logPath, output);
  process.stdout.write(output);

  const missing = [];
  if (Array.isArray(check.required)) {
    for (const requirement of check.required) {
      const found =
        typeof requirement === "string"
          ? output.includes(requirement)
          : requirement.pattern.test(output);
      if (!found) missing.push(requirement.label ?? requirement);
    }
  }
  const forbidden = (check.forbidden ?? []).filter(marker =>
    output.includes(marker),
  );
  const timedOut = run.error?.code === "ETIMEDOUT";
  const processFailed = Boolean(run.error) || run.status !== 0;
  const markerFailed = missing.length > 0 || forbidden.length > 0;

  let status = "passed";
  if (processFailed || markerFailed) {
    status = desktopUnavailable.test(output) ? "blocked" : "failed";
  }

  results.push({
    name: check.name,
    command: command.join(" "),
    marker: check.marker,
    status,
    exitCode: run.status,
    signal: run.signal,
    timedOut,
    missing,
    forbidden,
    logPath,
  });
}

const status = results.some(check => check.status === "failed")
  ? "failed"
  : results.some(check => check.status === "blocked")
    ? "blocked"
    : "passed";
const reportPath = join(outDir, "report.json");
writeFileSync(
  reportPath,
  `${JSON.stringify(
    {
      schemaVersion: 1,
      kind: "moui-sun-macos-smokes",
      evidenceBoundary,
      status,
      checks: results,
    },
    null,
    2,
  )}\n`,
);

console.log(`macOS Sun smoke report: ${reportPath}`);
for (const check of results) {
  console.log(
    `${check.name}: ${check.status} (exit=${check.exitCode ?? "none"}${
      check.timedOut ? ", timed out" : ""
    })`,
  );
  if (check.status === "blocked") {
    console.log(
      `::warning title=macOS Sun smoke blocked::${check.name} could not use a desktop session; see ${check.logPath}`,
    );
  }
  if (check.missing.length > 0) {
    console.log(`  missing: ${check.missing.join(", ")}`);
  }
  if (check.forbidden.length > 0) {
    console.log(`  forbidden: ${check.forbidden.join(", ")}`);
  }
}

if (status === "failed") {
  process.exit(1);
}
