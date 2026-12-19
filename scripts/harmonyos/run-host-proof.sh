#!/usr/bin/env bash
# Deterministic host-side HarmonyOS evidence.
#
# Runs the host unit tests, compile-checks the portable shim, and records the
# OHOS build's honest source-only/skipped status. The report is always
# `partial` because no HarmonyOS runtime is observed here.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ARTIFACT_DIR="$ROOT/artifacts/harmonyos"

cd "$ROOT"
mkdir -p "$ARTIFACT_DIR"

echo "Running HarmonyOS host adapter tests"
moon test moui_sun/host/harmonyos tests/harmonyos_proof --target native \
  2>&1 | tee "$ARTIFACT_DIR/host-tests.log"

echo "Compile-checking the portable shim"
bash "$ROOT/scripts/harmonyos/check-shim.sh" \
  2>&1 | tee "$ARTIFACT_DIR/shim-check.log"
SHIM_STATUS="passed"
if grep -q '^SKIP:' "$ARTIFACT_DIR/shim-check.log"; then
  SHIM_STATUS="skipped"
fi

echo "Recording the source-only OHOS build status"
bash "$ROOT/scripts/harmonyos/build.sh" \
  2>&1 | tee "$ARTIFACT_DIR/build.log"

SHIM_STATUS="$SHIM_STATUS" node - "$ARTIFACT_DIR" <<'NODE'
const fs = require("node:fs");
const path = require("node:path");
const artifactDir = process.argv[2];
const build = JSON.parse(fs.readFileSync(path.join(artifactDir, "build.json"), "utf8"));
const shimStatus = process.env.SHIM_STATUS ?? "unknown";
const report = {
  schemaVersion: 1,
  kind: "moui-sun-harmonyos-host-proof",
  status: "partial",
  route: "moui_sun/host/harmonyos",
  evidenceBoundary: "host-side-deterministic-checks-only-no-ohos-runtime-observed",
  verified: {
    hostUnitTests: "passed",
    portableCShim: shimStatus,
    rgbaRowConversion: "passed",
    textPayloadDecoding: "passed",
    sharedSceneChecksum: "passed"
  },
  sourceOnly: [
    "moui_sun/host/harmonyos/native/harmonyos_host.cpp",
    "scripts/harmonyos/proof_app/Index.ets",
    "scripts/harmonyos/proof_app/ArkUITextBridge.ets",
    "scripts/harmonyos/build.sh"
  ],
  unknown: [
    "OHOS NDK compile and shared-library link on this host",
    "OH_NativeWindow presentation or ArkUI surface readback on a device",
    "ArkGraphics2D face metrics, caret enumeration, and font registration at runtime",
    "RGBA_8888 alpha premultiplication convention in OHOS native buffers",
    "HarmonyOS capability parity cells"
  ],
  build,
  commands: [
    "moon test moui_sun/host/harmonyos tests/harmonyos_proof --target native",
    "bash scripts/harmonyos/check-shim.sh",
    "bash scripts/harmonyos/build.sh"
  ]
};
fs.writeFileSync(
  path.join(artifactDir, "report.json"),
  `${JSON.stringify(report, null, 2)}\n`
);
const markdown = `# HarmonyOS host-side proof

Status: **partial** (host checks passed; no HarmonyOS runtime observed)

## Commands

\`\`\`sh
moon test moui_sun/host/harmonyos tests/harmonyos_proof --target native
bash scripts/harmonyos/check-shim.sh
bash scripts/harmonyos/build.sh
\`\`\`

## Verified on this host

- Native HarmonyOS adapter unit tests, including typed portable-shim failures.
- Portable C shim and RGBA converter compile-check: **${shimStatus}**.
- RGBA row conversion with non-tight source stride and bottom-up orientation.
- Version-1 face-metrics and measurement payload decoding, including caret ends.
- The proof package renders the shared 96x64 Sun smoke scene checksum
  \`2412021406753178770\`.

## Source-only or unknown

- The OHOS adapter, NAPI module, ArkTS harness, and DevEco build route were not
  compiled here unless \`OHOS_NDK_HOME\` was explicitly supplied.
- OHOS build status for this run: **${build.status}**.
- Build reason: ${String(build.reason ?? "unknown").replaceAll("\n", " ")}
- Device presentation, ArkUI text runtime behavior, RGBA alpha interpretation,
  and all 17 HarmonyOS capability cells remain unknown.
`;
fs.writeFileSync(path.join(artifactDir, "report.md"), markdown);
console.log(JSON.stringify({ status: report.status, buildStatus: build.status }, null, 2));
NODE

echo "HarmonyOS host proof report: $ARTIFACT_DIR/report.md"
