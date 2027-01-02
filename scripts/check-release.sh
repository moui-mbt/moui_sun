#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MOON_BIN="${MOON_BIN:-moon}"
checks=0
skips=0

usage() {
  cat <<'EOF'
Usage: scripts/check-release.sh [--quick|--full|--package-dry-run]

  --quick            Formatting, native check, static validators, core/host/
                     renderer tests, golden, capabilities, IME seams/proofs/
                     routes, and release closure.
  --full             Quick plus text conformance suites, wasm smoke, CPU
                     benchmark smoke, parity/competitive validators, and
                     optional Vulkan.
  --package-dry-run  Side-effect-free packaging checks only when supported.

Every unavailable optional check prints an explicit SKIP: and is not counted as
a pass. Real command failures exit non-zero.
EOF
}

run() {
  printf '\n[check] %s\n' "$*"
  "$@"
  checks=$((checks + 1))
}

skip() {
  printf 'SKIP: %s\n' "$*"
  skips=$((skips + 1))
}

run_quick() {
  run "$MOON_BIN" fmt --check
  run "$MOON_BIN" check --target native
  run node --test tools/validate-release-closure.test.mjs
  run node tools/validate-release-closure.mjs
  run node --test tools/validate-release-readiness.test.mjs
  run node tools/validate-release-readiness.mjs
  run node --test \
    scripts/ime-desktop/validate-report.test.mjs \
    scripts/ime-desktop/run-macos-smoke.test.mjs \
    scripts/ime-android/ime-proof.test.mjs
  run "$MOON_BIN" test \
    moui_sun/graphics \
    moui_sun/text \
    moui_sun/renderer \
    moui_sun/softbuffer \
    moui_sun/host \
    tests/host_adapter \
    --target native
  run "$MOON_BIN" test moui_sun_renderer --target native
  run "$MOON_BIN" test tests/golden --target native
  run "$MOON_BIN" test tools/capabilities --target native
  run "$MOON_BIN" test \
    moui_sun_renderer/input/ime/host_engine \
    moui_sun_renderer/input/ime/android \
    moui_sun_renderer/input/ime/macos \
    moui_sun_renderer/input/ime/windows \
    moui_sun_renderer/input/ime/linux \
    tests/ime_core \
    tests/ime_hosts \
    --target native
  run "$MOON_BIN" run tests/ime_proof --target native -- \
    --out artifacts/ime
  run "$MOON_BIN" run tests/ime_proof --target native -- \
    --out artifacts/ime-repeat
  run cmp artifacts/ime/report.json artifacts/ime-repeat/report.json
  run node scripts/ime-desktop/validate-report.mjs artifacts/ime/report.json
  run "$MOON_BIN" run tests/ime_hosts_proof --target native -- \
    --out artifacts/ime-hosts
  run "$MOON_BIN" run tests/ime_hosts_proof --target native -- \
    --out artifacts/ime-hosts-repeat
  run cmp \
    artifacts/ime-hosts/report.json \
    artifacts/ime-hosts-repeat/report.json
  run node scripts/ime-desktop/validate-report.mjs \
    artifacts/ime-hosts/report.json
  run_ime_pure_c_host_engine
  run_ime_desktop_build
  run_ime_macos_smoke
  run_ime_android_route
}

run_vulkan_smoke() {
  printf '\n[check] node scripts/run-vulkan-smoke.mjs\n'
  if ! node scripts/run-vulkan-smoke.mjs; then
    printf 'FAIL: Vulkan smoke command failed\n' >&2
    return 1
  fi

  local status reason
  status="$(node -p 'require("./artifacts/vulkan-smoke/report.json").status')"
  case "$status" in
    passed)
      checks=$((checks + 1))
      ;;
    skipped)
      reason="$(
        node -p \
          'require("./artifacts/vulkan-smoke/report.json").skipReason ?? "loader or compatible device unavailable"'
      )"
      skip "Vulkan smoke: ${reason}"
      ;;
    *)
      printf 'FAIL: Vulkan smoke reported unexpected status %s\n' "$status" >&2
      return 1
      ;;
  esac
}

run_ime_pure_c_host_engine() {
  local platform compiler
  local engine_obj test_obj test_bin report log
  case "$(uname -s)" in
    Linux)
      platform="linux"
      ;;
    Darwin)
      platform="macos"
      ;;
    *)
      skip "IME pure-C host-engine test: C compiler route is unavailable on this host"
      return 0
      ;;
  esac

  compiler="${CC:-}"
  if [[ -z "$compiler" ]]; then
    if command -v cc >/dev/null 2>&1; then
      compiler="cc"
    elif command -v clang >/dev/null 2>&1; then
      compiler="clang"
    elif command -v gcc >/dev/null 2>&1; then
      compiler="gcc"
    else
      skip "IME pure-C host-engine test: C compiler unavailable"
      return 0
    fi
  fi
  if ! command -v "$compiler" >/dev/null 2>&1; then
    skip "IME pure-C host-engine test: configured compiler ${compiler} unavailable"
    return 0
  fi

  mkdir -p artifacts/ime-desktop
  printf '\n[check] %s pure-C IME host-engine compile/test\n' "$compiler"
  engine_obj="artifacts/ime-desktop/pure-c-ime-engine.o"
  test_obj="artifacts/ime-desktop/pure-c-host-engine-test.o"
  test_bin="artifacts/ime-desktop/pure-c-host-engine-test"
  report="artifacts/ime-desktop/host-engine-pure-c.json"
  log="artifacts/ime-desktop/pure-c-host-engine.log"
  if ! "$compiler" -std=c11 -O2 -Wall -Wextra -Werror \
    -I moui_sun_renderer/input/ime/host_engine/native \
    -c moui_sun_renderer/input/ime/host_engine/native/ime_engine.c \
    -o "$engine_obj"; then
    printf 'FAIL: pure-C IME host-engine compile failed\n' >&2
    return 1
  fi
  if ! "$compiler" -std=c11 -O2 -Wall -Wextra -Werror \
    -I moui_sun_renderer/input/ime/host_engine/native \
    -c scripts/ime-desktop/host_engine_test.c -o "$test_obj"; then
    printf 'FAIL: pure-C IME host-engine test compile failed\n' >&2
    return 1
  fi
  if ! "$compiler" -o "$test_bin" "$engine_obj" "$test_obj" -lm; then
    printf 'FAIL: pure-C IME host-engine test link failed\n' >&2
    return 1
  fi
  if ! "$test_bin" "$platform" "$report" >"$log" 2>&1; then
    printf 'FAIL: pure-C IME host-engine test failed; see %s\n' "$log" >&2
    return 1
  fi
  cat "$log"
  node scripts/ime-desktop/validate-report.mjs "$report" \
    --platform "$platform" || return 1
  checks=$((checks + 1))
}

run_ime_desktop_build() {
  local platform report status reason
  case "$(uname -s)" in
    Linux)
      platform="linux"
      report="artifacts/ime-desktop/linux-build.json"
      printf '\n[check] bash scripts/ime-desktop/build-linux.sh\n'
      if ! bash scripts/ime-desktop/build-linux.sh; then
        printf 'FAIL: Linux IME desktop build route failed\n' >&2
        return 1
      fi
      ;;
    Darwin)
      platform="macos"
      report="artifacts/ime-desktop/macos-build.json"
      printf '\n[check] bash scripts/ime-desktop/build-macos.sh\n'
      if ! bash scripts/ime-desktop/build-macos.sh; then
        printf 'FAIL: macOS IME desktop build route failed\n' >&2
        return 1
      fi
      ;;
    *)
      if [[ "${OS:-}" == "Windows_NT" ]] && command -v pwsh >/dev/null 2>&1; then
        platform="windows"
        report="artifacts/ime-desktop/windows-build.json"
        printf '\n[check] pwsh -File scripts/ime-desktop/build-windows.ps1\n'
        if ! pwsh -File scripts/ime-desktop/build-windows.ps1; then
          printf 'FAIL: Windows IME desktop build route failed\n' >&2
          return 1
        fi
      else
        skip "IME desktop build route requires Linux, macOS, or Windows PowerShell"
        return 0
      fi
      ;;
  esac

  if [[ ! -f "$report" ]]; then
    printf 'FAIL: IME desktop build route did not write %s\n' "$report" >&2
    return 1
  fi
  node scripts/ime-desktop/validate-report.mjs "$report" \
    --platform "$platform" || return 1
  status="$(node -p "require('./${report}').status")"
  case "$status" in
    passed)
      checks=$((checks + 1))
      ;;
    skipped)
      reason="$(
        node -p \
          "require('./${report}').reason ?? 'IME desktop prerequisites unavailable'"
      )"
      skip "IME desktop build route (${platform}): ${reason}"
      ;;
    *)
      printf 'FAIL: IME desktop build route reported status %s\n' "$status" >&2
      return 1
      ;;
  esac
}

run_ime_macos_smoke() {
  local report status reason
  if [[ "$(uname -s)" != "Darwin" ]]; then
    skip "macOS native IME smoke requires macOS on this host"
    return 0
  fi
  report="artifacts/ime-desktop/macos-smoke.json"
  printf '\n[check] node scripts/ime-desktop/run-macos-smoke.mjs\n'
  if ! node scripts/ime-desktop/run-macos-smoke.mjs; then
    printf 'FAIL: macOS native IME smoke command failed\n' >&2
    return 1
  fi
  node scripts/ime-desktop/validate-report.mjs "$report" \
    --platform macos || return 1
  status="$(node -p "require('./${report}').status")"
  case "$status" in
    passed)
      checks=$((checks + 1))
      ;;
    skipped)
      reason="$(
        node -p \
          "require('./${report}').reason ?? 'macOS desktop session unavailable'"
      )"
      skip "macOS native IME smoke: ${reason}"
      ;;
    *)
      printf 'FAIL: macOS native IME smoke reported status %s\n' "$status" >&2
      return 1
      ;;
  esac
}

run_ime_android_route() {
  local report status reason
  report="artifacts/android/build.json"
  printf '\n[check] bash scripts/android/build.sh\n'
  if ! bash scripts/android/build.sh; then
    printf 'FAIL: Android IME bridge build route failed\n' >&2
    return 1
  fi
  if [[ ! -f "$report" ]]; then
    printf 'FAIL: Android IME bridge build route did not write %s\n' "$report" >&2
    return 1
  fi
  status="$(node -p "require('./${report}').status")"
  case "$status" in
    passed)
      node --input-type=module -e '
const fs = await import("node:fs");
const report = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (report.ime?.status !== "passed" ||
    report.ime?.compiled !== true ||
    report.ime?.linked !== true ||
    report.ime?.portableStubLinked !== false) {
  console.error("Android NDK build report lacks passed shared-engine/bridge compile-link facts");
  process.exit(1);
}
if (!Array.isArray(report.artifacts) || report.artifacts.length === 0) {
  console.error("Android NDK build report has no ABI artifacts");
  process.exit(1);
}
for (const artifact of report.artifacts) {
  if (!artifact.ime || artifact.ime.compiled !== true ||
      artifact.ime.linked !== true || artifact.ime.portableStubLinked !== false) {
    console.error(`Android IME bridge compile-link facts missing for ${artifact.abi}`);
    process.exit(1);
  }
}
' "$report" || return 1
      checks=$((checks + 1))
      ;;
    skipped)
      reason="$(node -p "require('./${report}').reason ?? 'Android NDK unavailable'")"
      skip "Android NDK InputConnection IME bridge compile/link: ${reason}"
      ;;
    *)
      printf 'FAIL: Android IME bridge build route reported status %s\n' "$status" >&2
      return 1
      ;;
  esac
  skip "Android InputConnection IME emulator runtime proof requires managed-emulator CI; local host reports no Android runtime evidence"
}

run_full() {
  run_quick
  run "$MOON_BIN" run tests/text_conformance --target native -- \
    --out artifacts/text-conformance
  run "$MOON_BIN" run tests/text_v2 --target native -- \
    --out artifacts/text-v2
  run "$MOON_BIN" run tests/text_v3 --target native -- \
    --out artifacts/text-v3
  run "$MOON_BIN" run tests/text_v4 --target native -- \
    --out artifacts/text-v4
  run "$MOON_BIN" run tests/text_v5 --target native -- \
    --out artifacts/text-v5
  run node tests/wasm_smoke/run.mjs
  mkdir -p artifacts/cpu-bench
  run "$MOON_BIN" run tests/cpu_bench --target native -- \
    --smoke \
    --json-out artifacts/cpu-bench/smoke.json \
    --md-out artifacts/cpu-bench/smoke.md
  run node tests/cpu_bench/validate_report.mjs \
    artifacts/cpu-bench/smoke.json \
    artifacts/cpu-bench/smoke.md \
    --smoke
  run node --test \
    tests/parity/matrix.test.mjs \
    tests/parity/report.test.mjs \
    tests/parity/baseline.test.mjs
  run node --test benchmarks/competitors/nsgo/validate_report.test.mjs
  run node --test tools/validate-competitive-matrix.test.mjs
  run node tools/validate-competitive-matrix.mjs
  run_vulkan_smoke
}

run_package_dry_run() {
  local output status
  set +e
  output="$(
    cd "$ROOT/moui_sun" &&
      "$MOON_BIN" package --dry-run 2>&1
  )"
  status=$?
  set -e

  if grep -qi 'dry-run is not implemented for package' <<<"$output"; then
    skip "moon package --dry-run is unsupported by this MoonBit toolchain (${MOON_BIN})"
    return 0
  fi

  printf '\n[check] %s package --dry-run (moui_sun)\n' "$MOON_BIN"
  printf '%s\n' "$output"
  if [[ "$status" -ne 0 ]]; then
    printf 'FAIL: moon package --dry-run failed for moui_sun\n' >&2
    return 1
  fi
  checks=$((checks + 1))

  printf '\n[check] %s package --dry-run (moui_sun_renderer)\n' "$MOON_BIN"
  (
    cd "$ROOT/moui_sun_renderer" &&
      "$MOON_BIN" package --dry-run
  )
  checks=$((checks + 1))
}

mode="--quick"
mode_set=0
for argument in "$@"; do
  case "$argument" in
    --quick|--full|--package-dry-run)
      if [[ "$mode_set" -eq 1 && "$mode" != "$argument" ]]; then
        printf 'Conflicting release gate modes: %s and %s\n' "$mode" "$argument" >&2
        usage >&2
        exit 2
      fi
      mode="$argument"
      mode_set=1
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      printf 'Unknown argument: %s\n' "$argument" >&2
      usage >&2
      exit 2
      ;;
  esac
done

cd "$ROOT"
case "$mode" in
  --quick)
    run_quick
    ;;
  --full)
    run_full
    ;;
  --package-dry-run)
    run_package_dry_run
    ;;
esac

printf '\nRelease gate %s: PASS (%d checks, %d explicit SKIP)\n' \
  "$mode" "$checks" "$skips"
