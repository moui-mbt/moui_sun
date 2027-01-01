#!/usr/bin/env bash
# Boot an available iPhone simulator, install the proof app, run the route proof,
# UIKit accessibility proof, UIKit UITextInput IME bridge proof, and the 17
# capability scenes twice, preserve raw reports, and finalize bounded evidence.
# Missing Xcode/simulator/runtime or any proof mismatch emits an explicit SKIP
# or failed report and never fabricates a pass.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/ios"
APP_DIR="$ARTIFACT_DIR/MoUISunIosProof.app"
BUNDLE_ID="com.moui.sun.iosproof"
DEVICE_JSON_PATH="$ARTIFACT_DIR/simulator-device.json"
BOOTSTATUS_TIMEOUT_SECONDS=240
INSTALL_TIMEOUT_SECONDS=60
INSTALL_ATTEMPTS=3
LAUNCH_TIMEOUT_SECONDS=120
CONTAINER_TIMEOUT_SECONDS=30
REPORT_TIMEOUT_SECONDS=20
POLL_INTERVAL_MS=500
LISTING_TIMEOUT_MS=5000
EVIDENCE_TIMEOUT_SECONDS=60
CLEANUP_TIMEOUT_SECONDS=30
INSTALLED=0
UDID=""
DEVICE_NAME=""
RUNTIME_IDENTIFIER=""

mkdir -p "$ARTIFACT_DIR"
rm -f \
  "$ARTIFACT_DIR/proof.json" \
  "$ARTIFACT_DIR/proof-run1.json" \
  "$ARTIFACT_DIR/proof-run2.json" \
  "$ARTIFACT_DIR/capabilities.json" \
  "$ARTIFACT_DIR/capabilities-run1.json" \
  "$ARTIFACT_DIR/capabilities-run2.json" \
  "$ARTIFACT_DIR/a11y.json" \
  "$ARTIFACT_DIR/a11y-run1.json" \
  "$ARTIFACT_DIR/a11y-run2.json" \
  "$ARTIFACT_DIR/ios-ime.json" \
  "$ARTIFACT_DIR/ios-ime-run1.json" \
  "$ARTIFACT_DIR/ios-ime-run2.json" \
  "$ARTIFACT_DIR/ios-ime-summary.json" \
  "$ARTIFACT_DIR/proof-console.log" \
  "$ARTIFACT_DIR/proof-console-run1.log" \
  "$ARTIFACT_DIR/proof-console-run2.log" \
  "$ARTIFACT_DIR/simulator-evidence-run1.json" \
  "$ARTIFACT_DIR/simulator-evidence-run2.json" \
  "$ARTIFACT_DIR/simulator-evidence.json" \
  "$DEVICE_JSON_PATH"

run_bounded() {
  local limit="$1"
  shift
  node -e '
const { spawnSync } = require("node:child_process");
const seconds = Number(process.argv[1]);
const command = process.argv.slice(2);
const result = spawnSync(command[0], command.slice(1), {
  stdio: "inherit",
  timeout: seconds * 1000,
});
if (result.error && result.error.code === "ETIMEDOUT") {
  process.stderr.write(`bounded timeout after ${seconds}s: ${command.join(" ")}\n`);
  process.exit(124);
}
process.exit(result.status ?? 1);
' "$limit" "$@"
}

cleanup() {
  local exit_code=$?
  trap - EXIT
  set +e
  if [[ -n "$UDID" && "$INSTALLED" == "1" ]]; then
    run_bounded "$CLEANUP_TIMEOUT_SECONDS" \
      xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
    run_bounded "$CLEANUP_TIMEOUT_SECONDS" \
      xcrun simctl uninstall "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
  fi
  exit "$exit_code"
}
trap cleanup EXIT

write_capability_skip() {
  local reason="$1"
  node "$ROOT/scripts/ios/write-skipped-capability-report.mjs" \
    "$ARTIFACT_DIR/capabilities.json" "$reason"
  node "$ROOT/tools/validate-ios-capability-report.mjs" \
    "$ARTIFACT_DIR/capabilities.json" >/dev/null
}

write_failure_proof() {
  local reason="$1"
  local launch_status="$2"
  local run_label="$3"
  node - \
    "$ARTIFACT_DIR/proof.json" \
    "$reason" \
    "$launch_status" \
    "$DEVICE_NAME" \
    "$UDID" \
    "$run_label" <<'NODE'
const fs = require("node:fs");
const [out, reason, launchStatus, simulator, udid, runLabel] = process.argv.slice(2);
const report = {
  schemaVersion: 1,
  kind: "moui-sun-ios-simulator-proof",
  status: "failed",
  reason,
  launchStatus: Number(launchStatus),
  simulator: simulator || "",
  udid: udid || "",
  run: runLabel || "",
  evidenceBoundary: "compile-and-simulator-route-not-physical-device-L3",
};
fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
NODE
}

fail_capability() {
  local reason="$1"
  echo "iOS simulator proof failed: $reason" >&2
  write_capability_skip "the iOS simulator proof failed before capability evidence was finalized: $reason"
  exit 1
}

write_skip() {
  local reason="$1"
  node - "$ARTIFACT_DIR/proof.json" "$reason" <<'NODE'
const fs = require("node:fs");
const [out, reason] = process.argv.slice(2);
const report = {
  schemaVersion: 1,
  kind: "moui-sun-ios-simulator-proof",
  status: "skipped",
  reason: `SKIP: ${reason}`,
  evidenceBoundary: "compile-and-simulator-route-not-physical-device-L3",
};
fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
NODE
  node "$ROOT/tools/validate-ios-route-report.mjs" "$ARTIFACT_DIR/proof.json" >/dev/null
  node - "$ARTIFACT_DIR/a11y.json" "$reason" <<'NODE'
const fs = require("node:fs");
const [out, reason] = process.argv.slice(2);
const report = {
  schemaVersion: 1,
  kind: "moui-sun-ios-a11y-proof",
  status: "skipped",
  reason: `SKIP: iOS UIKit runtime unavailable: ${reason}`,
  evidenceBoundary:
    "ios-simulator-uikit-runtime-query-action-not-voiceover-not-inspector-not-screen-reader-not-physical-device-L3",
};
fs.writeFileSync(out, JSON.stringify(report));
NODE
  node "$ROOT/tools/validate-ios-a11y-report.mjs" "$ARTIFACT_DIR/a11y.json" >/dev/null
  node - "$ARTIFACT_DIR/ios-ime.json" "$reason" <<'NODE'
const fs = require("node:fs");
const [out, reason] = process.argv.slice(2);
const detail = String(reason).replace(/\s+/g, " ").trim().slice(0, 360);
const report = {
  schemaVersion: 1,
  kind: "moui-sun-ios-ime-proof",
  status: "skipped",
  reason: `SKIP: iOS UIKit UITextInput runtime is unavailable on this host: ${detail}`,
  evidenceBoundary: "ios-uikit-text-input-ime-runtime-not-observed-on-host",
  observation: null,
  observationChecksum: null,
  repeatDigest: null,
};
fs.writeFileSync(out, JSON.stringify(report));
NODE
  node "$ROOT/scripts/ime-ios/validate-report.mjs" "$ARTIFACT_DIR/ios-ime.json" >/dev/null
  printf 'SKIP: %s\n' "$reason" >"$ARTIFACT_DIR/proof-console.log"
  write_capability_skip "$reason"
  echo "SKIP: $reason" >&2
  exit 0
}

if [[ "$(uname -s)" != "Darwin" ]]; then
  write_skip "iOS simulator proof requires macOS with Xcode and CoreSimulator"
fi
if ! command -v xcrun >/dev/null 2>&1; then
  write_skip "xcrun is unavailable; install Xcode and CoreSimulator to run the iOS simulator proof"
fi
if [[ -f "$ARTIFACT_DIR/build.json" ]]; then
  BUILD_STATUS="$(node -e '
const fs = require("node:fs");
const report = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
process.stdout.write(report.status ?? "unknown");
' "$ARTIFACT_DIR/build.json" 2>/dev/null || true)"
  if [[ "$BUILD_STATUS" == "skipped" ]]; then
    write_skip "the iOS build was skipped; run scripts/ios/build.sh on a macOS host with Xcode"
  fi
  if [[ "$BUILD_STATUS" != "passed" ]]; then
    echo "the iOS build status is ${BUILD_STATUS:-unknown}; expected passed" >&2
    exit 1
  fi
fi
if [[ ! -d "$APP_DIR" ]]; then
  echo "proof app is missing; run scripts/ios/build.sh first" >&2
  exit 1
fi

# Keep an explicit skip artifact if the job is interrupted before finalization.
write_capability_skip "the iOS simulator capability proof did not complete; no runtime capability evidence is claimed"

DEVICE_JSON="$(run_bounded 30 xcrun simctl list devices available --json 2>/dev/null || true)"
if [[ -z "$DEVICE_JSON" ]]; then
  write_skip "CoreSimulator has no available devices; install an iOS simulator runtime in Xcode"
fi

SIM_LINE="$(node - "$DEVICE_JSON" "$DEVICE_JSON_PATH" <<'NODE'
const fs = require("node:fs");
const raw = process.argv[2];
const outPath = process.argv[3];
const data = JSON.parse(raw);
const candidates = [];
for (const [runtime, devices] of Object.entries(data.devices ?? {})) {
  if (!runtime.includes("iOS") && !runtime.includes("iPhone")) continue;
  for (const device of devices ?? []) {
    if (device.availability !== "(available)" && device.isAvailable !== true) continue;
    const type = device.deviceTypeIdentifier ?? "";
    if (!device.name.includes("iPhone") && !type.includes("iPhone")) continue;
    candidates.push({ runtime, device });
  }
}
candidates.sort((left, right) =>
  left.device.name.localeCompare(right.device.name) ||
  left.runtime.localeCompare(right.runtime),
);
const picked = candidates[0];
if (!picked) process.exit(1);
const device = picked.device;
const metadata = {
  schemaVersion: 1,
  kind: "moui-sun-ios-simulator-device",
  simulatorUdid: device.udid,
  runtimeIdentifier: picked.runtime,
  deviceName: device.name,
  deviceTypeIdentifier: device.deviceTypeIdentifier ?? "",
  state: device.state ?? "",
  selection: "first-available-iPhone-simulator",
};
fs.writeFileSync(outPath, `${JSON.stringify(metadata, null, 2)}\n`);
process.stdout.write(`${device.udid}\t${picked.runtime}\t${device.name}\n`);
NODE
)" || SIM_LINE=""

if [[ -z "$SIM_LINE" ]]; then
  write_skip "no available iPhone simulator runtime was found"
fi
IFS=$'\t' read -r UDID RUNTIME_IDENTIFIER DEVICE_NAME <<<"$SIM_LINE"
if [[ -z "${UDID:-}" || -z "${DEVICE_NAME:-}" ]]; then
  write_skip "no available iPhone simulator runtime was found"
fi

echo "Booting simulator $DEVICE_NAME ($UDID), runtime $RUNTIME_IDENTIFIER"
run_bounded 30 xcrun simctl boot "$UDID" >/dev/null 2>&1 || true
if ! run_bounded "$BOOTSTATUS_TIMEOUT_SECONDS" xcrun simctl bootstatus "$UDID" -b; then
  write_failure_proof "simulator bootstatus failed or timed out" -1 "boot"
  fail_capability "simulator bootstatus failed or timed out"
fi

run_bounded "$CLEANUP_TIMEOUT_SECONDS" xcrun simctl uninstall "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
INSTALLED=0
for INSTALL_ATTEMPT in $(seq 1 "$INSTALL_ATTEMPTS"); do
  if run_bounded "$INSTALL_TIMEOUT_SECONDS" xcrun simctl install "$UDID" "$APP_DIR" && \
     run_bounded "$CONTAINER_TIMEOUT_SECONDS" \
       xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" data >/dev/null 2>&1; then
    INSTALLED=1
    break
  fi
  echo "simulator install attempt ${INSTALL_ATTEMPT}/${INSTALL_ATTEMPTS} failed or timed out" >&2
  run_bounded "$CLEANUP_TIMEOUT_SECONDS" xcrun simctl uninstall "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
done
if [[ "$INSTALLED" != "1" ]]; then
  write_failure_proof "simulator install failed or timed out after ${INSTALL_ATTEMPTS} attempts" -1 "install"
  fail_capability "simulator install failed or timed out after ${INSTALL_ATTEMPTS} attempts"
fi

RUN_1_STATUS=0
RUN_2_STATUS=0
for RUN in 1 2; do
  set +e
  LAUNCH_LOG="$(SIMCTL_CHILD_MOUI_IOS_SIMULATOR_DEVICE_NAME="$DEVICE_NAME" \
    SIMCTL_CHILD_MOUI_IOS_SIMULATOR_RUNTIME_IDENTIFIER="$RUNTIME_IDENTIFIER" \
    run_bounded "$LAUNCH_TIMEOUT_SECONDS" \
    xcrun simctl launch --console-pty --terminate-running-process \
    "$UDID" "$BUNDLE_ID" 2>&1)"
  LAUNCH_STATUS=$?
  set -e
  printf '%s\n' "$LAUNCH_LOG" >"$ARTIFACT_DIR/proof-console-run${RUN}.log"
  printf 'MOUI_IOS_SIMULATOR_LAUNCH run=%s status=%d\n' \
    "$RUN" "$LAUNCH_STATUS" >>"$ARTIFACT_DIR/proof-console-run${RUN}.log"
  cat "$ARTIFACT_DIR/proof-console-run${RUN}.log"
  if [[ "$RUN" == "1" ]]; then RUN_1_STATUS="$LAUNCH_STATUS"; else RUN_2_STATUS="$LAUNCH_STATUS"; fi

  RESULT_OUT="$ARTIFACT_DIR/simulator-evidence-run${RUN}.json"
  set +e
  INSPECTION_OUTPUT="$(run_bounded "$EVIDENCE_TIMEOUT_SECONDS" \
    node "$ROOT/scripts/ios/collect-simulator-evidence.mjs" \
      --udid "$UDID" \
      --bundle-id "$BUNDLE_ID" \
      --artifact-dir "$ARTIFACT_DIR" \
      --run "$RUN" \
      --launch-status "$LAUNCH_STATUS" \
      --console-log "$ARTIFACT_DIR/proof-console-run${RUN}.log" \
      --container-timeout-seconds "$CONTAINER_TIMEOUT_SECONDS" \
      --report-timeout-seconds "$REPORT_TIMEOUT_SECONDS" \
      --poll-interval-ms "$POLL_INTERVAL_MS" \
      --listing-timeout-ms "$LISTING_TIMEOUT_MS" \
      --result-out "$RESULT_OUT" 2>&1)"
  INSPECTION_STATUS=$?
  set -e
  printf '%s\n' "$INSPECTION_OUTPUT"
  if [[ "$INSPECTION_STATUS" != "0" ]]; then
    COLLECTION_REASON="evidence collection result unavailable"
    if [[ -f "$RESULT_OUT" ]]; then
      COLLECTION_REASON="$(node - "$RESULT_OUT" <<'NODE'
const fs = require("node:fs");
const result = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
process.stdout.write(`${result.stage}: ${result.reason}`);
NODE
)"
    fi
    write_failure_proof "simulator launch ${RUN} evidence collection failed: ${COLLECTION_REASON}" \
      "$LAUNCH_STATUS" "launch-${RUN}"
    fail_capability "simulator launch ${RUN} evidence collection failed (${COLLECTION_REASON}); launch status ${LAUNCH_STATUS}"
  fi
done

{
  echo "=== simulator launch run 1 (launch status $RUN_1_STATUS) ==="
  cat "$ARTIFACT_DIR/proof-console-run1.log"
  echo "=== simulator launch run 2 (launch status $RUN_2_STATUS) ==="
  cat "$ARTIFACT_DIR/proof-console-run2.log"
} >"$ARTIFACT_DIR/proof-console.log"

cp "$ARTIFACT_DIR/proof-run1.json" "$ARTIFACT_DIR/proof.json"
cp "$ARTIFACT_DIR/a11y-run1.json" "$ARTIFACT_DIR/a11y.json"

if ! node "$ROOT/scripts/ime-ios/run-simulator-evidence.mjs" \
  --run1 "$ARTIFACT_DIR/ios-ime-run1.json" \
  --run2 "$ARTIFACT_DIR/ios-ime-run2.json" \
  --out "$ARTIFACT_DIR/ios-ime.json" \
  --summary "$ARTIFACT_DIR/ios-ime-summary.json"; then
  fail_capability "raw iOS UIKit UITextInput IME reports failed strict validation, repeat identity, or finalization"
fi
if ! node "$ROOT/scripts/ime-ios/validate-report.mjs" \
  "$ARTIFACT_DIR/ios-ime.json"; then
  fail_capability "finalized iOS UIKit UITextInput IME report failed strict validation"
fi

if [[ "$RUN_1_STATUS" != "0" || "$RUN_2_STATUS" != "0" ]]; then
  fail_capability "simulator launches exited with statuses ${RUN_1_STATUS} and ${RUN_2_STATUS}; capability evidence was not finalized"
fi

if ! node "$ROOT/tools/validate-ios-route-report.mjs" \
  "$ARTIFACT_DIR/proof-run1.json" \
  --repeat "$ARTIFACT_DIR/proof-run2.json"; then
  fail_capability "raw route proof reports failed strict validation or repeat comparison"
fi
if ! node "$ROOT/tools/validate-ios-route-report.mjs" \
  "$ARTIFACT_DIR/proof.json"; then
  fail_capability "finalized route proof report failed strict validation"
fi

if ! node "$ROOT/tools/validate-ios-capability-report.mjs" \
  "$ARTIFACT_DIR/capabilities-run1.json" --allow-raw-runtime; then
  fail_capability "raw capability report from launch 1 failed strict validation"
fi
if ! node "$ROOT/tools/validate-ios-capability-report.mjs" \
  "$ARTIFACT_DIR/capabilities-run2.json" --allow-raw-runtime; then
  fail_capability "raw capability report from launch 2 failed strict validation"
fi
if ! cmp -s "$ARTIFACT_DIR/capabilities-run1.json" "$ARTIFACT_DIR/capabilities-run2.json"; then
  fail_capability "capability report bytes differed between simulator launch runs"
fi

if ! node "$ROOT/tools/validate-ios-a11y-report.mjs" \
  "$ARTIFACT_DIR/a11y-run1.json" \
  --repeat "$ARTIFACT_DIR/a11y-run2.json"; then
  fail_capability "raw iOS accessibility runtime reports failed strict validation or byte-repeat comparison"
fi
if ! node "$ROOT/tools/validate-ios-a11y-report.mjs" \
  "$ARTIFACT_DIR/a11y.json"; then
  fail_capability "finalized iOS accessibility runtime report failed strict validation"
fi

node - "$ARTIFACT_DIR/a11y.json" <<'NODE'
const fs = require("node:fs");
const report = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
console.log(`iOS accessibility runtime proof status=${report.status}`);
console.log(`  boundary=${report.evidenceBoundary}`);
if (report.status === "passed") {
  console.log(`  repeatDigest=${report.repeatDigest}`);
  console.log(`  activationTreeUnchanged=${report.observation.activation.treeUnchanged}`);
  console.log(`  queuedActionsAfterActivation=${report.observation.activation.queueAfterCount}`);
} else {
  console.log(`  reason=${report.reason}`);
}
NODE

node - "$ARTIFACT_DIR/ios-ime.json" <<'NODE'
const fs = require("node:fs");
const report = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
console.log(`iOS UIKit UITextInput IME bridge proof status=${report.status}`);
console.log(`  boundary=${report.evidenceBoundary}`);
if (report.status === "passed") {
  console.log(`  observationChecksum=${report.observationChecksum}`);
  console.log(`  repeatDigest=${report.repeatDigest}`);
  console.log(`  runtime=${report.observation.runtime.simulatorRuntimeIdentifier}`);
  console.log(`  device=${report.observation.runtime.simulatorDeviceName}`);
  console.log(`  composition=${report.observation.composition.finalRevision}/${report.observation.composition.commitText}`);
  console.log(`  retainedHandleCount=${report.observation.cleanup.retainedHandleCount}`);
  console.log(`  retainedResponderObjectCount=${report.observation.cleanup.retainedResponderObjectCount}`);
  console.log(`  callbackErrorCount=${report.observation.cleanup.callbackErrorCount}`);
} else {
  console.log(`  reason=${report.reason}`);
}
NODE

set +e
FINALIZE_OUTPUT="$(run_bounded 60 node "$ROOT/scripts/ios/finalize-capability-report.mjs" \
  --capabilities-run1 "$ARTIFACT_DIR/capabilities-run1.json" \
  --capabilities-run2 "$ARTIFACT_DIR/capabilities-run2.json" \
  --proof "$ARTIFACT_DIR/proof.json" \
  --build "$ARTIFACT_DIR/build.json" \
  --device "$DEVICE_JSON_PATH" \
  --out "$ARTIFACT_DIR/capabilities.json" 2>&1)"
FINALIZE_STATUS=$?
set -e
printf '%s\n' "$FINALIZE_OUTPUT"
if [[ "$FINALIZE_STATUS" != "0" ]]; then
  fail_capability "capability report finalization failed; raw simulator reports remain in artifacts/ios/capabilities-run1.json and capabilities-run2.json"
fi

if ! node "$ROOT/tools/validate-ios-capability-report.mjs" \
  "$ARTIFACT_DIR/capabilities.json" \
  --matrix tests/parity/matrix.json; then
  fail_capability "finalized capability report failed schema and boundary validation"
fi

node - "$ARTIFACT_DIR/proof.json" <<'NODE'
const fs = require("node:fs");
const report = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
console.log(`iOS simulator route proof status: ${report.status}`);
console.log(`  expected=${report.expectedChecksum ?? "?"}`);
console.log(`  presented=${report.presentedChecksum ?? "?"}`);
console.log(`  readback=${report.readbackChecksum ?? "?"}`);
console.log(`  coreText=${report.coreTextStatus ?? "?"}`);
if (report.failure) console.log(`  failure=${report.failure}`);
process.exit(report.status === "passed" ? 0 : 1);
NODE

node - "$ARTIFACT_DIR" "$ARTIFACT_DIR/simulator-evidence.json" \
  "$RUN_1_STATUS" "$RUN_2_STATUS" <<'NODE'
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const [artifactDir, outputPath, launchStatus1, launchStatus2] = process.argv.slice(2);
const read = name => fs.readFileSync(path.join(artifactDir, name));
const readJson = name => JSON.parse(read(name).toString("utf8"));
const sha256 = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const canonicalValue = value => {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, canonicalValue(value[key])]),
    );
  }
  return value;
};
const canonicalSha256 = report =>
  crypto.createHash("sha256")
    .update(Buffer.from(JSON.stringify(canonicalValue(report)), "utf8"))
    .digest("hex");

const device = readJson("simulator-device.json");
const routeRun1 = readJson("proof-run1.json");
const routeRun2 = readJson("proof-run2.json");
const routeFinal = readJson("proof.json");
const capabilityRun1 = readJson("capabilities-run1.json");
const capabilityRun2 = readJson("capabilities-run2.json");
const capabilityFinal = readJson("capabilities.json");
const accessibilityRun1 = readJson("a11y-run1.json");
const accessibilityRun2 = readJson("a11y-run2.json");
const accessibilityFinal = readJson("a11y.json");
const imeRun1 = readJson("ios-ime-run1.json");
const imeRun2 = readJson("ios-ime-run2.json");
const imeFinal = readJson("ios-ime.json");
const imeSummary = readJson("ios-ime-summary.json");
const collectionRun1 = readJson("simulator-evidence-run1.json");
const collectionRun2 = readJson("simulator-evidence-run2.json");

const selectedFiles = [
  "build.json",
  "simulator-device.json",
  "proof-run1.json",
  "proof-run2.json",
  "proof.json",
  "capabilities-run1.json",
  "capabilities-run2.json",
  "capabilities.json",
  "a11y-run1.json",
  "a11y-run2.json",
  "a11y.json",
  "ios-ime-run1.json",
  "ios-ime-run2.json",
  "ios-ime.json",
  "ios-ime-summary.json",
  "proof-console-run1.log",
  "proof-console-run2.log",
  "proof-console.log",
  "simulator-evidence-run1.json",
  "simulator-evidence-run2.json",
];
const artifacts = selectedFiles.map(name => {
  const bytes = read(name);
  return { name, bytes: bytes.length, sha256: sha256(bytes) };
});

const launch = (run, status, collection) => ({
  run,
  launchStatus: Number(status),
  consoleLog: `proof-console-run${run}.log`,
  collectionResult: `simulator-evidence-run${run}.json`,
  collectionStatus: collection.status,
  collectionStage: collection.stage,
  resolvedContainer: collection.resolvedContainerPath ?? null,
  documentsPath: collection.documentsPath ?? null,
  rawFiles: collection.files.map(file => ({
    documentName: file.documentName,
    artifact: path.basename(file.artifactPath),
    state: file.state,
    reportStatus: file.reportStatus ?? null,
    bytes: file.bytes,
  })),
});

const repeats = [
  {
    documentName: "ios-proof.json",
    rawRun1: "proof-run1.json",
    rawRun2: "proof-run2.json",
    finalized: "proof.json",
    status: routeFinal.status,
    rawRun1Sha256: sha256(read("proof-run1.json")),
    rawRun2Sha256: sha256(read("proof-run2.json")),
    finalizedSha256: sha256(read("proof.json")),
    bytesIdentical: read("proof-run1.json").equals(read("proof-run2.json")),
    canonicalRun1Sha256: canonicalSha256(routeRun1),
    canonicalRun2Sha256: canonicalSha256(routeRun2),
    canonicalIdentical: canonicalSha256(routeRun1) === canonicalSha256(routeRun2),
  },
  {
    documentName: "ios-capabilities.json",
    rawRun1: "capabilities-run1.json",
    rawRun2: "capabilities-run2.json",
    finalized: "capabilities.json",
    status: capabilityFinal.status,
    rawRun1Sha256: sha256(read("capabilities-run1.json")),
    rawRun2Sha256: sha256(read("capabilities-run2.json")),
    finalizedSha256: sha256(read("capabilities.json")),
    bytesIdentical: read("capabilities-run1.json").equals(read("capabilities-run2.json")),
    canonicalRun1Sha256: canonicalSha256(capabilityRun1),
    canonicalRun2Sha256: canonicalSha256(capabilityRun2),
    canonicalIdentical: canonicalSha256(capabilityRun1) === canonicalSha256(capabilityRun2),
  },
  {
    documentName: "ios-a11y.json",
    rawRun1: "a11y-run1.json",
    rawRun2: "a11y-run2.json",
    finalized: "a11y.json",
    status: accessibilityFinal.status,
    repeatDigest: accessibilityFinal.repeatDigest ?? null,
    evidenceBoundary: accessibilityFinal.evidenceBoundary,
    rawRun1Sha256: sha256(read("a11y-run1.json")),
    rawRun2Sha256: sha256(read("a11y-run2.json")),
    finalizedSha256: sha256(read("a11y.json")),
    bytesIdentical: read("a11y-run1.json").equals(read("a11y-run2.json")),
    canonicalRun1Sha256: canonicalSha256(accessibilityRun1),
    canonicalRun2Sha256: canonicalSha256(accessibilityRun2),
    canonicalIdentical: canonicalSha256(accessibilityRun1) === canonicalSha256(accessibilityRun2),
  },
  {
    documentName: "ios-ime.json",
    rawRun1: "ios-ime-run1.json",
    rawRun2: "ios-ime-run2.json",
    finalized: "ios-ime.json",
    status: imeFinal.status,
    repeatDigest: imeFinal.repeatDigest ?? null,
    observationChecksum: imeFinal.observationChecksum ?? null,
    evidenceBoundary: imeFinal.evidenceBoundary,
    rawRun1Sha256: sha256(read("ios-ime-run1.json")),
    rawRun2Sha256: sha256(read("ios-ime-run2.json")),
    finalizedSha256: sha256(read("ios-ime.json")),
    bytesIdentical: read("ios-ime-run1.json").equals(read("ios-ime-run2.json")),
    canonicalRun1Sha256: canonicalSha256(imeRun1),
    canonicalRun2Sha256: canonicalSha256(imeRun2),
    canonicalIdentical: canonicalSha256(imeRun1) === canonicalSha256(imeRun2),
  },
];

const metadata = {
  schemaVersion: 1,
  kind: "moui-sun-ios-simulator-evidence-summary",
  simulator: {
    simulatorUdid: device.simulatorUdid,
    runtimeIdentifier: device.runtimeIdentifier,
    deviceName: device.deviceName,
    deviceTypeIdentifier: device.deviceTypeIdentifier ?? "",
  },
  launches: [
    launch(1, launchStatus1, collectionRun1),
    launch(2, launchStatus2, collectionRun2),
  ],
  repeats,
  imeEvidence: imeSummary,
  artifacts,
};
fs.writeFileSync(outputPath, `${JSON.stringify(metadata, null, 2)}\n`);
console.log(`MOUI_IOS_REPEAT_METADATA path=${outputPath}`);
for (const repeat of repeats) {
  console.log(
    `MOUI_IOS_REPEAT_REPORT name=${repeat.documentName} status=${repeat.status} bytesIdentical=${repeat.bytesIdentical} canonicalIdentical=${repeat.canonicalIdentical}${repeat.repeatDigest ? ` repeatDigest=${repeat.repeatDigest}` : ""}`,
  );
}
NODE

echo "iOS simulator proof artifacts:"
echo "  $ARTIFACT_DIR/proof.json"
echo "  $ARTIFACT_DIR/capabilities.json"
echo "  $ARTIFACT_DIR/a11y.json"
echo "  $ARTIFACT_DIR/ios-ime.json"
echo "  $ARTIFACT_DIR/ios-ime-summary.json"
echo "  $ARTIFACT_DIR/simulator-device.json"
echo "  $ARTIFACT_DIR/simulator-evidence.json"
