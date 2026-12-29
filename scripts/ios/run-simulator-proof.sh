#!/usr/bin/env bash
# Boot an available iPhone simulator, install the proof app, run the route proof
# and the 17 capability scenes twice, preserve raw reports, and finalize the
# capability evidence artifact. Missing Xcode/simulator/runtime or any proof
# mismatch emits an explicit SKIP or failed report and never fabricates a pass.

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
  "$ARTIFACT_DIR/proof-console.log" \
  "$ARTIFACT_DIR/proof-console-run1.log" \
  "$ARTIFACT_DIR/proof-console-run2.log" \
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
  cat >"$ARTIFACT_DIR/proof.json" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-ios-simulator-proof",
  "status": "skipped",
  "reason": "${reason//\"/\\\"}",
  "evidenceBoundary": "compile-and-simulator-route-not-physical-device-L3"
}
JSON
  printf '%s\n' "$reason" >"$ARTIFACT_DIR/proof-console.log"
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
  LAUNCH_LOG="$(run_bounded "$LAUNCH_TIMEOUT_SECONDS" \
    xcrun simctl launch --console-pty --terminate-running-process \
    "$UDID" "$BUNDLE_ID" 2>&1)"
  LAUNCH_STATUS=$?
  set -e
  printf '%s\n' "$LAUNCH_LOG" >"$ARTIFACT_DIR/proof-console-run${RUN}.log"
  printf 'MOUI_IOS_SIMULATOR_LAUNCH run=%s status=%d\n' \
    "$RUN" "$LAUNCH_STATUS" >>"$ARTIFACT_DIR/proof-console-run${RUN}.log"
  cat "$ARTIFACT_DIR/proof-console-run${RUN}.log"
  if [[ "$RUN" == "1" ]]; then RUN_1_STATUS="$LAUNCH_STATUS"; else RUN_2_STATUS="$LAUNCH_STATUS"; fi

  CONTAINER="$(run_bounded "$CONTAINER_TIMEOUT_SECONDS" \
    xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" data 2>/dev/null || true)"
  PROOF_REPORT="$CONTAINER/Documents/ios-proof.json"
  CAPABILITY_REPORT="$CONTAINER/Documents/ios-capabilities.json"
  A11Y_REPORT="$CONTAINER/Documents/ios-a11y.json"
  if [[ -z "$CONTAINER" || ! -f "$PROOF_REPORT" ]]; then
    write_failure_proof "the proof app did not write Documents/ios-proof.json" \
      "$LAUNCH_STATUS" "launch-${RUN}"
    fail_capability "simulator launch ${RUN} did not write Documents/ios-proof.json (launch status ${LAUNCH_STATUS})"
  fi
  cp "$PROOF_REPORT" "$ARTIFACT_DIR/proof-run${RUN}.json"
  if [[ ! -f "$CAPABILITY_REPORT" ]]; then
    fail_capability "simulator launch ${RUN} did not write Documents/ios-capabilities.json (launch status ${LAUNCH_STATUS})"
  fi
  cp "$CAPABILITY_REPORT" "$ARTIFACT_DIR/capabilities-run${RUN}.json"
  if [[ ! -f "$A11Y_REPORT" ]]; then
    fail_capability "simulator launch ${RUN} did not write Documents/ios-a11y.json (launch status ${LAUNCH_STATUS})"
  fi
  cp "$A11Y_REPORT" "$ARTIFACT_DIR/a11y-run${RUN}.json"
done

{
  echo "=== simulator launch run 1 (launch status $RUN_1_STATUS) ==="
  cat "$ARTIFACT_DIR/proof-console-run1.log"
  echo "=== simulator launch run 2 (launch status $RUN_2_STATUS) ==="
  cat "$ARTIFACT_DIR/proof-console-run2.log"
} >"$ARTIFACT_DIR/proof-console.log"

cp "$ARTIFACT_DIR/proof-run1.json" "$ARTIFACT_DIR/proof.json"

if [[ "$RUN_1_STATUS" != "0" || "$RUN_2_STATUS" != "0" ]]; then
  fail_capability "simulator launches exited with statuses ${RUN_1_STATUS} and ${RUN_2_STATUS}; capability evidence was not finalized"
fi

set +e
PROOF_COMPARE="$(node - "$ARTIFACT_DIR/proof-run1.json" "$ARTIFACT_DIR/proof-run2.json" <<'NODE'
const fs = require("node:fs");
const left = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const right = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
const canonical = value => {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, canonical(value[key])]),
    );
  }
  return value;
};
const equal = JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
console.log(`proofReportsEqual=${equal}`);
console.log(`proofStatus=${left.status ?? "unknown"}`);
console.log(`proofFailure=${left.failure ?? ""}`);
process.exit(equal && left.status === "passed" && right.status === "passed" ? 0 : 1);
NODE
)"
PROOF_COMPARE_STATUS=$?
set -e
printf '%s\n' "$PROOF_COMPARE"
if [[ "$PROOF_COMPARE_STATUS" != "0" ||
      "$PROOF_COMPARE" != $'proofReportsEqual=true\nproofStatus=passed\nproofFailure=' ]]; then
  fail_capability "route proof reports differed between launches or did not pass; see proof-run1.json and proof-run2.json"
fi

if ! cmp -s "$ARTIFACT_DIR/capabilities-run1.json" "$ARTIFACT_DIR/capabilities-run2.json"; then
  fail_capability "capability report bytes differed between simulator launch runs"
fi

cp "$ARTIFACT_DIR/a11y-run1.json" "$ARTIFACT_DIR/a11y.json"
if ! cmp -s "$ARTIFACT_DIR/a11y-run1.json" "$ARTIFACT_DIR/a11y-run2.json"; then
  fail_capability "iOS accessibility proof bytes differed between simulator launch runs"
fi
node - "$ARTIFACT_DIR/a11y.json" <<'NODE'
const fs = require("node:fs");
const report = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
if (report.schemaVersion !== 1 || report.kind !== "moui-sun-ios-a11y-proof") {
  console.error(`iOS accessibility report has an unexpected schema/kind: ${JSON.stringify(report)}`);
  process.exit(1);
}
if (!String(report.evidenceBoundary ?? "").includes("not-voiceover")) {
  console.error("iOS accessibility report must declare its not-VoiceOver evidence boundary");
  process.exit(1);
}
if (report.status === "passed") {
  console.log("iOS accessibility proof: passed (UIKit seam observed; no VoiceOver/inspector claim)");
} else if (report.status === "skipped") {
  if (typeof report.reason !== "string" || !report.reason.startsWith("SKIP:")) {
    console.error("skipped iOS accessibility report must carry an explicit SKIP: reason");
    process.exit(1);
  }
  console.log(`iOS accessibility proof: SKIP: ${report.reason}`);
} else {
  console.error(`iOS accessibility proof status is ${report.status ?? "unknown"}; expected passed or skipped`);
  process.exit(1);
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
  "$ARTIFACT_DIR/capabilities.json"; then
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

echo "iOS simulator proof artifacts:"
echo "  $ARTIFACT_DIR/proof.json"
echo "  $ARTIFACT_DIR/capabilities.json"
echo "  $ARTIFACT_DIR/simulator-device.json"
