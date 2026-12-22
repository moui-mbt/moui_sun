#!/usr/bin/env node

// Run the Linux native-window GPU presentation proof twice under Xvfb and
// validate deterministic report bytes. Xvfb llvmpipe evidence is virtual
// behavior evidence only, never physical-desktop L3 or physical GPU hardware.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  backendDisplayName,
  extractPresentationReport,
  serializePresentationReport,
  validatePresentationReport,
} from "./lib/gpu-presentation-report.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const linuxBackends = new Set(["vulkan", "gles"]);
const virtualBoundary = "xvfb-llvmpipe-virtual-window-not-physical-desktop-L3";
const unavailableBoundary = "unavailable-no-runtime-evidence";
const lvpIcdPath = "/usr/share/vulkan/icd.d/lvp_icd.json";
const requestedDisplay = process.env.MOUI_XVFB_DISPLAY ?? null;
const displayCandidates = requestedDisplay
  ? [requestedDisplay]
  : [":99", ":98", ":97", ":96", ":95", ":94"];
let xvfbDisplay = displayCandidates[0];
const xvfbScreen = process.env.MOUI_XVFB_SCREEN ?? "320x240x24";

function parseArgs(argv) {
  let backend = "vulkan";
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg === "--backend") {
      backend = argv[index + 1] ?? "";
      index += 1;
    } else if (arg.startsWith("--backend=")) {
      backend = arg.slice("--backend=".length);
    } else {
      throw new Error(`unknown argument ${arg}`);
    }
  }
  if (!linuxBackends.has(backend)) {
    throw new Error(`--backend must be vulkan or gles, got ${JSON.stringify(backend)}`);
  }
  return backend;
}

function syntheticSkippedReport(backend, reason, compileRoute) {
  const report = {
    schemaVersion: 1,
    kind: "moui-sun-gpu-presentation",
    status: "skipped",
    backend,
    evidenceBoundary: unavailableBoundary,
    compileRoute,
    driver: null,
    window: null,
    font: null,
    framesPresented: 0,
    readbackChecksum: null,
    repeatChecksum: null,
    repeatStable: false,
    pixelsIdentical: false,
    fallback: null,
    skipReason: reason,
    failureReason: null,
  };
  const errors = validatePresentationReport(report, { expectedBackend: backend });
  if (errors.length > 0) {
    throw new Error(`synthetic skip report invalid: ${errors.join("; ")}`);
  }
  return report;
}

function displayReady(display) {
  const result = spawnSync("xdpyinfo", ["-display", display], {
    encoding: "utf8",
    timeout: 1500,
  });
  return result.status === 0;
}

function ensureXvfbOn(display) {
  if (displayReady(display)) {
    return { display, spawned: false, child: null, error: null };
  }
  const xvfb = spawn(
    "Xvfb",
    [display, "-screen", "0", xvfbScreen, "-nolisten", "tcp"],
    { stdio: "ignore" },
  );
  let spawnError = null;
  xvfb.once("error", (error) => {
    spawnError = error;
  });
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (displayReady(display)) {
      return { display, spawned: true, child: xvfb, error: null };
    }
    if (spawnError || xvfb.exitCode !== null) {
      break;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
  }
  if (xvfb.exitCode === null) {
    xvfb.kill("SIGTERM");
  }
  return {
    display,
    spawned: false,
    child: null,
    error:
      spawnError?.message ??
      `Xvfb did not become ready on ${display} with screen ${xvfbScreen}`,
  };
}

function ensureXvfb() {
  const failures = [];
  for (const display of displayCandidates) {
    const result = ensureXvfbOn(display);
    if (!result.error) {
      xvfbDisplay = display;
      return result;
    }
    failures.push(`${display}: ${result.error}`);
  }
  xvfbDisplay = displayCandidates[0];
  return {
    display: xvfbDisplay,
    spawned: false,
    child: null,
    error: `no free Xvfb display (${failures.join("; ")})`,
  };
}

function proofOutputFor(backend) {
  const display = backendDisplayName(backend);
  return backend === "vulkan"
    ? {
        passedMarker: `MoUI ${display} presentation passed`,
        framePrefix: `MoUI ${display} presentation frame:`,
        resizePrefix: `MoUI ${display} presentation resize:`,
      }
    : {
        passedMarker: `MoUI ${display} presentation passed`,
        framePrefix: `MoUI ${display} presentation frame:`,
        resizePrefix: `MoUI ${display} presentation resize:`,
      };
}

function analyzeProofOutput(output, backend) {
  const extraction = extractPresentationReport(output, backend);
  const errors = [...extraction.errors];
  const lines = output.split(/\r?\n/);
  const markers = proofOutputFor(backend);
  const passedMarker = lines.some((line) => line.trim() === markers.passedMarker);
  const skipLines = lines
    .filter((line) => line.startsWith("SKIP:"))
    .map((line) => line.slice("SKIP:".length).trim());
  const failLines = lines
    .filter((line) => line.startsWith("FAIL:"))
    .map((line) => line.slice("FAIL:".length).trim());
  if (extraction.report && extraction.errors.length === 0) {
    const report = extraction.report;
    if (report.status === "passed") {
      if (!passedMarker) {
        errors.push(`${backend} passed report lacks the passed marker`);
      }
      if (skipLines.length > 0 || failLines.length > 0) {
        errors.push(`${backend} passed report also printed SKIP/FAIL lines`);
      }
      const frameLine = lines.find((line) => line.startsWith(markers.framePrefix));
      if (!frameLine) {
        errors.push(`${backend} passed proof lacks an observed frame line`);
      } else {
        if (!frameLine.includes(`fnv1a64_a=${report.readbackChecksum}`)) {
          errors.push(`${backend} frame line checksum does not match report`);
        }
        if (!frameLine.includes(`fnv1a64_b=${report.repeatChecksum}`)) {
          errors.push(`${backend} frame line repeat checksum does not match report`);
        }
        if (!frameLine.includes("pixels_identical=true")) {
          errors.push(`${backend} frame line did not observe pixels_identical=true`);
        }
      }
      const resizeLine = lines.find((line) =>
        line.startsWith(markers.resizePrefix),
      );
      if (!resizeLine) {
        errors.push(`${backend} passed proof lacks an observed resize frame line`);
      } else {
        const resizeA = resizeLine.match(/fnv1a64_a=(\d+)/);
        const resizeB = resizeLine.match(/fnv1a64_b=(\d+)/);
        if (!resizeA || !resizeB || resizeA[1] !== resizeB[1]) {
          errors.push(
            `${backend} resize frame line did not observe repeat-identical checksums`,
          );
        }
        if (!resizeLine.includes("pixels_identical=true")) {
          errors.push(
            `${backend} resize frame line did not observe pixels_identical=true`,
          );
        }
      }
    } else if (report.status === "skipped") {
      if (passedMarker) {
        errors.push(`${backend} skipped report must not claim passed`);
      }
      if (skipLines.length !== 1) {
        errors.push(`${backend} skipped proof must print exactly one SKIP line`);
      } else if (skipLines[0] !== report.skipReason) {
        errors.push(`${backend} SKIP line does not match report.skipReason`);
      }
    } else {
      errors.push(
        `${backend} Linux proof must be passed or skipped, got ${report.status}`,
      );
    }
  }
  return {
    report: extraction.report,
    reportJson: extraction.reportJson,
    passedMarker,
    skipLines,
    failLines,
    errors,
  };
}

function summarize(backend, report, reportJsonIdentical, reportJsonLength) {
  return {
    schemaVersion: 1,
    kind: "moui-sun-gpu-presentation-linux-run",
    backend,
    status: report.status,
    evidenceBoundary: report.evidenceBoundary,
    compileRoute: report.compileRoute,
    driver: report.driver,
    window: report.window,
    framesPresented: report.framesPresented,
    readbackChecksum: report.readbackChecksum,
    repeatChecksum: report.repeatChecksum,
    repeatStable: report.repeatStable,
    pixelsIdentical: report.pixelsIdentical,
    reportJsonIdentical,
    reportJsonLength,
    skipReason: report.skipReason,
    failureReason: report.failureReason,
    xvfbDisplay,
    xvfbScreen,
    virtualBoundary,
  };
}

function writeArtifacts(outDir, backend, files) {
  mkdirSync(outDir, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(outDir, name), content);
  }
}

function main() {
  let backend;
  try {
    backend = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  const outDir = resolve(repoRoot, `artifacts/gpu-presentation-linux/${backend}`);
  const xvfb = ensureXvfb();
  if (xvfb.error) {
    const reason = `xvfb-missing: ${xvfb.error}`;
    const report = syntheticSkippedReport(backend, reason, true);
    const reportJson = serializePresentationReport(report);
    writeArtifacts(outDir, backend, {
      "report.json": `${reportJson}\n`,
      "repeat-report.json": `${reportJson}\n`,
      "run-1.log": `SKIP: ${reason}\n`,
      "run-2.log": `SKIP: ${reason}\n`,
      "summary.json": `${JSON.stringify(
        summarize(backend, report, true, reportJson.length),
        null,
        2,
      )}\n`,
    });
    console.log(`SKIP: ${reason}`);
    console.log(
      `GPU presentation Linux ${backend}: skipped; report=${join(outDir, "report.json")}`,
    );
    process.exit(0);
  }

  const env = {
    ...process.env,
    DISPLAY: xvfb.display,
    VK_DRIVER_FILES: lvpIcdPath,
    VK_ICD_FILENAMES: lvpIcdPath,
    EGL_PLATFORM: "x11",
    LIBGL_ALWAYS_SOFTWARE: "1",
    MOUI_PDFIUM_DISABLE_PREBUILD_PDFIUM: "1",
  };
  const command = ["run", `tests/${backend}_presentation`, "--target", "native"];
  const commandText = `moon ${command.join(" ")}`;
  const runs = [];
  for (let repeat = 0; repeat < 2; repeat++) {
    mkdirSync(outDir, { recursive: true });
    const run = spawnSync("moon", command, {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 180_000,
      maxBuffer: 32 * 1024 * 1024,
      env,
    });
    const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
    writeFileSync(join(outDir, `run-${repeat + 1}.log`), output);
    runs.push({
      repeat: repeat + 1,
      run,
      output,
      analysis: analyzeProofOutput(output, backend),
    });
  }
  if (xvfb.spawned && xvfb.child) {
    xvfb.child.kill("SIGTERM");
  }

  const failures = [];
  for (const item of runs) {
    const { run, analysis } = item;
    if (run.error) {
      failures.push(`run ${item.repeat} process error: ${run.error.message ?? run.error.code}`);
    }
    if (run.status !== 0 && analysis.report?.status !== "skipped") {
      failures.push(`run ${item.repeat} exited with status ${run.status}`);
    }
    for (const error of analysis.errors) {
      failures.push(`run ${item.repeat}: ${error}`);
    }
    if (!analysis.report) {
      failures.push(`run ${item.repeat}: no parseable presentation report`);
    }
  }
  if (failures.length === 0) {
    const firstReport = runs[0].analysis.report;
    const secondReport = runs[1].analysis.report;
    if (runs[0].analysis.reportJson !== runs[1].analysis.reportJson) {
      failures.push(
        "two presentation runs did not produce byte-identical report JSON",
      );
    }
    if (firstReport.status !== secondReport.status) {
      failures.push(
        `two runs reported different statuses: ${firstReport.status} vs ${secondReport.status}`,
      );
    }
    if (firstReport.skipReason !== secondReport.skipReason) {
      failures.push(
        `two runs reported different skip reasons: ${firstReport.skipReason} vs ${secondReport.skipReason}`,
      );
    }
    if (firstReport.status === "passed") {
      if (firstReport.evidenceBoundary !== virtualBoundary) {
        failures.push(
          `passed Linux proof did not use virtual boundary ${virtualBoundary}`,
        );
      }
      if (firstReport.repeatStable !== true || firstReport.pixelsIdentical !== true) {
        failures.push("passed Linux proof did not report repeat parity");
      }
    }
  }

  if (failures.length > 0 || !runs[0].analysis.report) {
    const reason = failures.join("; ");
    const report =
      runs[0].analysis.report && validatePresentationReport(runs[0].analysis.report).length === 0
        ? runs[0].analysis.report
        : {
            schemaVersion: 1,
            kind: "moui-sun-gpu-presentation",
            status: "incomplete",
            backend,
            evidenceBoundary: unavailableBoundary,
            compileRoute: true,
            driver: null,
            window: null,
            font: null,
            framesPresented: 0,
            readbackChecksum: null,
            repeatChecksum: null,
            repeatStable: false,
            pixelsIdentical: false,
            fallback: null,
            skipReason: null,
            failureReason: `init-failed: ${reason}`,
          };
    const summary = {
      schemaVersion: 1,
      kind: "moui-sun-gpu-presentation-linux-run",
      backend,
      status: "failed",
      xvfbDisplay,
      xvfbScreen,
      command: commandText,
      failures,
    };
    writeArtifacts(outDir, backend, {
      "report.json": `${serializePresentationReport(report)}\n`,
      "summary.json": `${JSON.stringify(summary, null, 2)}\n`,
    });
    console.error(`GPU presentation Linux ${backend}: FAILED`);
    for (const failure of failures) {
      console.error(`  ${failure}`);
    }
    process.exit(1);
  }

  const first = runs[0].analysis;
  const reportJson = first.reportJson;
  writeArtifacts(outDir, backend, {
    "report.json": `${reportJson}\n`,
    "repeat-report.json": `${runs[1].analysis.reportJson}\n`,
    "summary.json": `${JSON.stringify(
      summarize(backend, first.report, true, reportJson.length),
      null,
      2,
    )}\n`,
  });
  const statusLine =
    first.report.status === "passed"
      ? `passed frames=${first.report.framesPresented} checksum=${first.report.readbackChecksum} repeat-identical=true`
      : `skipped reason=${first.report.skipReason}`;
  console.log(`GPU presentation Linux ${backend}: ${statusLine}`);
  console.log(`evidence boundary: ${first.report.evidenceBoundary}`);
  console.log(`artifacts: ${outDir}`);
  process.exit(0);
}

main();
