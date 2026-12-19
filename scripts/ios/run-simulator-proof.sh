#!/usr/bin/env bash
# Boot an available iPhone simulator, install the proof app, run it, and verify
# the JSON report written to the app's Documents directory. The job fails on a
# checksum or CoreText mismatch, and reports an explicit skipped status when no
# simulator runtime is available.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/ios"
APP_DIR="$ARTIFACT_DIR/MoUISunIosProof.app"
BUNDLE_ID="com.moui.sun.iosproof"

mkdir -p "$ARTIFACT_DIR"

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
  echo "SKIP: $reason" >&2
  exit 0
}

if [[ "$(uname -s)" != "Darwin" ]]; then
  write_skip "iOS simulator proof requires macOS with Xcode and CoreSimulator"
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

DEVICE_JSON="$(xcrun simctl list devices available --json 2>/dev/null || true)"
if [[ -z "$DEVICE_JSON" ]]; then
  write_skip "CoreSimulator has no available devices; install an iOS simulator runtime in Xcode"
fi

SIM_LINE="$(node -e '
const data = JSON.parse(process.argv[1]);
for (const [runtime, devices] of Object.entries(data.devices ?? {})) {
  if (!runtime.includes("iOS")) continue;
  for (const device of devices) {
    if (device.availability !== "(available)" && device.isAvailable !== true) continue;
    process.stdout.write(`${device.udid} ${runtime.replaceAll(" ", "_")} ${device.name.replaceAll(" ", "_")}\n`);
    process.exit(0);
  }
}
process.exit(1);
' "$DEVICE_JSON" 2>/dev/null || true)"

if [[ -z "$SIM_LINE" ]]; then
  write_skip "no available iPhone simulator runtime was found"
fi
read -r UDID RUNTIME_NAME MODEL_NAME <<<"$SIM_LINE"

if [[ -z "${UDID:-}" ]]; then
  write_skip "no available iPhone simulator runtime was found"
fi

echo "Booting simulator $MODEL_NAME ($UDID)"
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" -b

xcrun simctl uninstall "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
xcrun simctl install "$UDID" "$APP_DIR"

set +e
LAUNCH_LOG="$(xcrun simctl launch --console-pty --terminate-running-process "$UDID" "$BUNDLE_ID" 2>&1)"
LAUNCH_STATUS=$?
set -e
printf '%s\n' "$LAUNCH_LOG" | tee "$ARTIFACT_DIR/proof-console.log"

CONTAINER="$(xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" data 2>/dev/null || true)"
REPORT="$CONTAINER/Documents/ios-proof.json"
if [[ -z "$CONTAINER" || ! -f "$REPORT" ]]; then
  cat >"$ARTIFACT_DIR/proof.json" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-ios-simulator-proof",
  "status": "failed",
  "reason": "the proof app did not write Documents/ios-proof.json",
  "launchStatus": $LAUNCH_STATUS,
  "simulator": "$MODEL_NAME",
  "udid": "$UDID",
  "evidenceBoundary": "compile-and-simulator-route-not-physical-device-L3"
}
JSON
  echo "iOS proof failed: no report file" >&2
  exit 1
fi

cp "$REPORT" "$ARTIFACT_DIR/proof.json"
node -e '
const fs = require("node:fs");
const path = process.argv[1];
const report = JSON.parse(fs.readFileSync(path, "utf8"));
console.log(`iOS simulator proof status: ${report.status}`);
console.log(`  expected=${report.expectedChecksum ?? "?"}`);
console.log(`  presented=${report.presentedChecksum ?? "?"}`);
console.log(`  readback=${report.readbackChecksum ?? "?"}`);
console.log(`  coreText=${report.coreTextStatus ?? "?"}`);
if (report.failure) console.log(`  failure=${report.failure}`);
process.exit(report.status === "passed" ? 0 : 1);
' "$ARTIFACT_DIR/proof.json"

echo "Uploading simulator device metadata is handled by the CI artifact step."
