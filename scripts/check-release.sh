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
                     renderer tests, golden, capabilities, and release closure.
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

run_full() {
  run_quick
  run "$MOON_BIN" run tests/text_conformance --target native -- \
    --out artifacts/text-conformance
  run "$MOON_BIN" run tests/text_v2 --target native -- \
    --out artifacts/text-v2
  run "$MOON_BIN" run tests/text_v3 --target native -- \
    --out artifacts/text-v3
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
