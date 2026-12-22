#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
out="artifacts/text-shaping/macos"
mkdir -p "$out/pass1" "$out/pass2" "$out/selection"
report="$out/report.json"
summary="$out/summary.md"
build_log="$out/macos-build.log"
selection_log="$out/macos-font-selection.log"
route="scripts/text-shaping/build-macos.sh"
shim_src="moui_sun/text/shaping/macos/native/coretext_shaping.mm"
fallback_src="moui_sun/text/shaping/macos/native/sun_macos_shaping_unavailable.c"
protocol_dir="moui_sun/text/shaping/native"
shim_obj="$out/macos-coretext-shaping.o"
fallback_obj="$out/macos-coretext-fallback.o"
driver_obj="$out/macos-probe-driver.o"
archive="$out/libmoui_sun_macos_shaping_coretext.a"
driver_bin="$out/macos-shaping-probe"
fallback_bin="$out/macos-shaping-fallback-probe"
probe_json="$out/probe.json"
fallback_json="$out/fallback-probe.json"

platform_version="$(uname -sr 2>/dev/null || echo macOS)"
if command -v sw_vers >/dev/null 2>&1; then
  macos_version="$(sw_vers -productVersion 2>/dev/null | tr -d '\r' || true)"
  if [[ -n "$macos_version" ]]; then
    platform_version="macOS $macos_version ($platform_version)"
  fi
fi
toolchain_version=""
if command -v xcrun >/dev/null 2>&1; then
  toolchain_version="$(
    xcrun clang++ --version 2>/dev/null | head -1 | tr -d '\r' || true
  )"
fi
toolchain_version="${toolchain_version:-unknown}"
fallback_probe_json=""
finish_skip_args=()

write_raw_skipped_report() {
  local reason="$1"
  cat >"$out/manifest.json" <<JSON
{
  "schemaVersion": 1,
  "platform": "macos",
  "backend": "coretext",
  "status": "skipped",
  "reason": "$reason",
  "route": "$route",
  "repeatByteIdentical": false,
  "backendVersion": "",
  "platformVersion": "$platform_version",
  "toolchainVersion": "$toolchain_version",
  "compile": {
    "status": "skipped",
    "compiled": false,
    "linked": false,
    "archive": "",
    "systemLibraries": [],
    "log": "$build_log"
  },
  "runs": [],
  "skippedCases": []
}
JSON
  cat >"$report" <<JSON
{
  "schemaVersion": 1,
  "kind": "moui-sun-text-shaping-proof",
  "platform": "macos",
  "backend": "coretext",
  "status": "skipped",
  "reason": "$reason",
  "route": "$route",
  "runtimeObserved": false,
  "compileOnly": false,
  "repeatByteIdentical": false,
  "backendVersion": "",
  "platformVersion": "$platform_version",
  "toolchainVersion": "$toolchain_version",
  "compile": {
    "status": "skipped",
    "compiled": false,
    "linked": false,
    "archive": "",
    "systemLibraries": [],
    "log": "$build_log"
  },
  "fonts": [],
  "cases": [],
  "skippedCases": [],
  "totals": {
    "cases": 0,
    "glyphs": 0,
    "advances": 0,
    "skippedCases": 0
  },
  "evidenceBoundary": "host-local-system-font-runtime-observation; not cross-platform identical glyph ids and not physical-desktop L3",
  "capabilities": {
    "TextShaping": "partial",
    "EmojiText": "partial"
  },
  "promotions": [],
  "physicalDesktopL3": false,
  "crossPlatformGlyphIdentity": false,
  "colorEmojiObserved": false,
  "checksum": ""
}
JSON
  printf '%s\n' "$reason"
}

emit_report() {
  local manifest="$1"
  local target="$2"
  local md="$3"
  node scripts/text-shaping/assemble-report.mjs \
    --manifest "$manifest" --out "$target" --md "$md"
}

finish_non_runtime() {
  local status="$1"
  local reason="$2"
  local compile_status="$3"
  local compiled="$4"
  local linked="$5"
  local manifest="$out/manifest.json"
  if ! command -v node >/dev/null 2>&1; then
    write_raw_skipped_report "SKIP: macOS Node runtime is unavailable"
    exit 0
  fi
  local args=(
    --platform macos --backend coretext --status "$status" --reason "$reason"
    --route "$route" --repeat-byte-identical false
    --backend-version "" --platform-version "$platform_version"
    --toolchain-version "$toolchain_version"
    --compile-status "$compile_status" --compiled "$compiled" --linked "$linked"
    --compile-log "$build_log"
  )
  if [[ "$compiled" == "true" ]]; then
    args+=(--archive "$archive")
    args+=(
      --system-lib CoreText --system-lib CoreFoundation
      --system-lib Foundation --system-lib AppKit
      --system-lib objc --system-lib c++ --system-lib c++abi
    )
    if [[ -n "$fallback_probe_json" ]]; then
      args+=(--fallback-probe "$fallback_probe_json")
    fi
  fi
  if [[ "$status" == "compile-only" || "$status" == "passed" ]]; then
    if ((${#finish_skip_args[@]} > 0)); then
      args+=("${finish_skip_args[@]}")
    fi
  fi
  node scripts/text-shaping/write-manifest.mjs "${args[@]}" --out "$manifest"
  emit_report "$manifest" "$report" "$summary"
  node scripts/text-shaping/validate-report.mjs "$report" \
    --platform macos --backend coretext
  printf '%s\n' "$reason"
}

if [[ "$(uname -s)" != "Darwin" ]]; then
  finish_non_runtime skipped \
    "SKIP: macOS CoreText shaping proof requires macOS" \
    skipped false false
  exit 0
fi
if ! command -v xcrun >/dev/null 2>&1; then
  finish_non_runtime skipped \
    "SKIP: macOS Xcode command-line tools (xcrun) are unavailable" \
    skipped false false
  exit 0
fi
sdk_path="$(xcrun --sdk macosx --show-sdk-path 2>/dev/null || true)"
if [[ -z "$sdk_path" ]] ||
   [[ ! -f "$sdk_path/System/Library/Frameworks/CoreText.framework/Headers/CTLine.h" ]] ||
   [[ ! -f "$sdk_path/System/Library/Frameworks/CoreFoundation.framework/Headers/CoreFoundation.h" ]] ||
   [[ ! -f "$sdk_path/System/Library/Frameworks/Foundation.framework/Headers/Foundation.h" ]] ||
   [[ ! -f "$sdk_path/System/Library/Frameworks/AppKit.framework/Headers/AppKit.h" ]]; then
  finish_non_runtime skipped \
    "SKIP: macOS CoreText SDK headers and framework routes are unavailable" \
    skipped false false
  exit 0
fi
if ! xcrun --find clang++ >/dev/null 2>&1 ||
   ! xcrun --find clang >/dev/null 2>&1 || ! command -v ar >/dev/null 2>&1; then
  finish_non_runtime skipped \
    "SKIP: macOS Objective-C++ compiler, C compiler, or ar is unavailable" \
    skipped false false
  exit 0
fi
if ! command -v node >/dev/null 2>&1; then
  write_raw_skipped_report "SKIP: macOS Node runtime is unavailable"
  exit 0
fi

compile_ok=1
fallback_built=0
{
  echo "Compiling macOS CoreText Objective-C++ shim against system SDK $sdk_path"
  xcrun clang++ -x objective-c++ -std=c++17 -O2 -fobjc-arc -Wall -Wextra \
    -isysroot "$sdk_path" -I"$protocol_dir" \
    -c "$shim_src" -o "$shim_obj"
  echo "Archiving macOS CoreText shim"
  ar rcs "$archive" "$shim_obj"
  echo "Compiling runtime proof driver for the CoreText backend"
  xcrun clang -std=c11 -O2 -Wall -Wextra -Werror \
    -DMOUI_SHAPING_BACKEND_CODE=MOUI_SHAPING_BACKEND_CORETEXT \
    -DMOUI_SHAPING_PROBE_SYMBOL=moui_macos_shaping_probe \
    -DMOUI_SHAPING_SHAPE_SYMBOL=moui_macos_shaping_shape \
    -c scripts/text-shaping/desktop_probe.c -o "$driver_obj"
  echo "Linking proof driver against the archived CoreText bridge and system frameworks"
  xcrun clang++ -o "$driver_bin" "$driver_obj" "$archive" \
    -framework CoreText -framework CoreFoundation -framework Foundation \
    -framework AppKit -lobjc -lc++ -lc++abi
  moon_include="$(find "${MOON_HOME:-$HOME/.moon}" -name moonbit.h -print -quit 2>/dev/null || true)"
  if [[ -n "$moon_include" ]]; then
    include_dir="$(dirname "$moon_include")"
    echo "Compiling forced portable fallback CoreText shim"
    xcrun clang -std=c11 -O2 -Wall -Wextra -Werror -fPIC \
      -DMOUI_SUN_SHAPING_FORCE_FALLBACK -I"$include_dir" -I"$protocol_dir" \
      -c "$fallback_src" -o "$fallback_obj"
    echo "Linking forced fallback probe driver"
    xcrun clang -o "$fallback_bin" "$driver_obj" "$fallback_obj"
  else
    echo "SKIP: moonbit.h was unavailable for CoreText fallback compile verification"
  fi
} >"$build_log" 2>&1 || compile_ok=0

if [[ "$compile_ok" -ne 1 ]]; then
  finish_non_runtime incomplete \
    "incomplete: macOS CoreText shim compile/link failed; see $build_log" \
    incomplete false false
  exit 1
fi
if [[ -x "$fallback_bin" ]]; then
  fallback_built=1
fi

if [[ "$fallback_built" -eq 1 ]]; then
  set +e
  "$fallback_bin" --probe-only --out "$fallback_json" >/dev/null
  fallback_code=$?
  set -e
  if [[ "$fallback_code" -eq 3 ]] && [[ -f "$fallback_json" ]]; then
    fallback_probe_json="$(node -e '
const fs = require("node:fs");
const p = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (
  p.availability !== 0 ||
  p.backend !== "coretext" ||
  p.backendCode !== 3 ||
  !p.reason ||
  p.reason.trim().length === 0
) process.exit(1);
process.stdout.write(JSON.stringify({
  backend: p.backend,
  availability: p.availability,
  version: p.version,
  reason: p.reason
}));
' "$fallback_json" 2>/dev/null || true)"
    if [[ -z "$fallback_probe_json" ]]; then
      fallback_probe_json='{"status":"skipped","reason":"SKIP: forced fallback probe reported a mismatched backend identity or missing reason"}'
    fi
  else
    fallback_probe_json='{"status":"skipped","reason":"SKIP: forced fallback probe did not report unavailable"}'
  fi
else
  fallback_probe_json='{"status":"skipped","reason":"SKIP: moonbit.h was unavailable for fallback compile verification"}'
fi

set +e
"$driver_bin" --probe-only --out "$probe_json" >"$out/probe-driver.log" 2>&1
probe_exit=$?
set -e
probe_decision="$out/probe-decision.json"
node -e '
const fs = require("node:fs");
const exitCode = Number(process.argv[2]);
let decision = {
  state: "incomplete",
  detail: "linked CoreText probe output was missing or malformed",
};
try {
  const probe = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  const identity =
    probe.backend === "coretext" && probe.backendCode === 3;
  const version = String(probe.version ?? "").trim();
  const reason = String(probe.reason ?? "").trim();
  if (exitCode === 0 && identity && probe.availability === 1 &&
      version.length > 0) {
    decision = {
      state: "ready",
      version,
      detail: "",
    };
  } else if (exitCode === 3 && identity &&
             (probe.availability === 0 || probe.availability === 2) &&
             reason.length > 0) {
    decision = {
      state: "unavailable",
      version: "",
      detail: reason,
    };
  } else if (identity && probe.availability !== 1) {
    decision = {
      state: "incomplete",
      detail: "linked CoreText probe did not report ready availability or a typed unavailable reason",
    };
  } else if (probe.availability === 1 && version.length === 0) {
    decision = {
      state: "incomplete",
      detail: "linked CoreText probe reported ready availability without a backend version",
    };
  } else {
    decision = {
      state: "incomplete",
      detail: "linked CoreText probe reported a mismatched backend identity",
    };
  }
} catch (error) {
  decision.detail = `linked CoreText probe output was malformed: ${error.message}`;
}
fs.writeFileSync(process.argv[3], JSON.stringify(decision) + "\n", "utf8");
' "$probe_json" "$probe_exit" "$probe_decision"
probe_state="$(node -e '
const fs = require("node:fs");
const p = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
process.stdout.write(String(p.state ?? "incomplete"));
' "$probe_decision")"
probe_version="$(node -e '
const fs = require("node:fs");
const p = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
process.stdout.write(String(p.version ?? ""));
' "$probe_decision")"
probe_detail="$(node -e '
const fs = require("node:fs");
const p = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
process.stdout.write(String(p.detail ?? ""));
' "$probe_decision")"

if [[ "$probe_state" == "unavailable" ]]; then
  finish_non_runtime compile-only \
    "compile-only: SKIP: $probe_detail" \
    passed true true
  exit 0
fi
if [[ "$probe_state" != "ready" ]] || [[ -z "$probe_version" ]]; then
  finish_non_runtime incomplete \
    "incomplete: ${probe_detail:-linked CoreText probe did not report a ready backend version}" \
    passed true true
  exit 1
fi

latin_candidates=(
  "/System/Library/Fonts/Helvetica.ttc"
  "/System/Library/Fonts/Supplemental/Helvetica.ttc"
  "/System/Library/Fonts/Supplemental/Arial.ttf"
  "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
  "/Library/Fonts/Arial Unicode.ttf"
  "/Library/Fonts/Arial.ttf"
  "/System/Library/Fonts/Supplemental/Georgia.ttf"
  "/System/Library/Fonts/Supplemental/Palatino.ttc"
)
arabic_candidates=(
  "/System/Library/Fonts/GeezaPro.ttc"
  "/System/Library/Fonts/Supplemental/GeezaPro.ttc"
  "/System/Library/Fonts/Supplemental/Baghdad.ttc"
  "/System/Library/Fonts/Supplemental/Damascus.ttc"
  "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
  "/System/Library/Fonts/Supplemental/Tahoma.ttf"
  "/Library/Fonts/Arial Unicode.ttf"
  "/Library/Fonts/Arial.ttf"
)
devanagari_candidates=(
  "/System/Library/Fonts/Supplemental/Kohinoor.ttc"
  "/System/Library/Fonts/Supplemental/KohinoorDevanagari.ttc"
  "/System/Library/Fonts/Supplemental/ITFDevanagari.ttc"
  "/System/Library/Fonts/Supplemental/ITF Devanagari.ttc"
  "/System/Library/Fonts/Supplemental/Devanagari Sangam MN.ttc"
  "/System/Library/Fonts/Supplemental/DevanagariMT.ttc"
  "/System/Library/Fonts/Kohinoor.ttc"
  "/System/Library/Fonts/ITFDevanagari.ttc"
  "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
  "/Library/Fonts/Arial Unicode.ttf"
)

select_suite() {
  local suite="$1"
  local font_id="$2"
  shift 2
  local found_any=0
  local candidate
  for candidate in "$@"; do
    if [[ ! -f "$candidate" ]]; then
      continue
    fi
    found_any=1
    printf 'Trying font %s for CoreText suite %s\n' "$candidate" "$suite" \
      >>"$selection_log"
    set +e
    "$driver_bin" --suite "$suite" --font-id "$font_id" \
      --font-path "$candidate" --out "$out/selection/$suite.json" \
      >>"$selection_log" 2>&1
    local code=$?
    set -e
    if [[ "$code" -eq 0 ]]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  if [[ "$found_any" -eq 0 ]]; then
    return 1
  fi
  return 2
}

latin_font=""
arabic_font=""
deva_font=""
latin_state=""
arabic_state=""
deva_state=""

if latin_font="$(select_suite latin latin "${latin_candidates[@]}")"; then
  latin_state="passed"
else
  select_code=$?
  if [[ "$select_code" -eq 1 ]]; then
    latin_state="absent"
  else
    latin_state="failed"
  fi
fi
if arabic_font="$(select_suite arabic arabic "${arabic_candidates[@]}")"; then
  arabic_state="passed"
else
  select_code=$?
  if [[ "$select_code" -eq 1 ]]; then
    arabic_state="absent"
  else
    arabic_state="failed"
  fi
fi
if deva_font="$(select_suite devanagari devanagari "${devanagari_candidates[@]}")"; then
  deva_state="passed"
else
  select_code=$?
  if [[ "$select_code" -eq 1 ]]; then
    deva_state="absent"
  else
    deva_state="failed"
  fi
fi

failed_suites=()
if [[ "$latin_state" == "failed" ]]; then
  failed_suites+=("latin")
fi
if [[ "$arabic_state" == "failed" ]]; then
  failed_suites+=("arabic")
fi
if [[ "$deva_state" == "failed" ]]; then
  failed_suites+=("devanagari")
fi
if ((${#failed_suites[@]} > 0)); then
  finish_non_runtime incomplete \
    "incomplete: installed macOS system font candidates did not satisfy CoreText proof for suites: ${failed_suites[*]}; see $selection_log" \
    passed true true
  exit 1
fi

latin_skip_reason="SKIP: no macOS system font file was found for CoreText Latin proof; checked Helvetica, Arial Unicode, Arial, Georgia, and Palatino candidates under /System/Library/Fonts, /Library/Fonts, and Supplemental directories"
arabic_skip_reason="SKIP: no macOS system font file was found for CoreText Arabic proof; checked GeezaPro, Baghdad, Damascus, Arial Unicode, and Tahoma candidates under /System/Library/Fonts, /Library/Fonts, and Supplemental directories"
deva_skip_reason="SKIP: no macOS system font file was found for CoreText Devanagari proof; checked Kohinoor, ITF Devanagari, Devanagari Sangam MN, DevanagariMT, and Arial Unicode candidates under /System/Library/Fonts, /Library/Fonts, and Supplemental directories"

selected_suites=()
if [[ "$latin_state" == "passed" ]]; then
  selected_suites+=("latin")
  cp "$out/selection/latin.json" "$out/pass1/latin.json"
fi
if [[ "$arabic_state" == "passed" ]]; then
  selected_suites+=("arabic")
  cp "$out/selection/arabic.json" "$out/pass1/arabic.json"
fi
if [[ "$deva_state" == "passed" ]]; then
  selected_suites+=("devanagari")
  cp "$out/selection/devanagari.json" "$out/pass1/devanagari.json"
fi
if ((${#selected_suites[@]} == 0)); then
  finish_skip_args=(
    --skip-case "latin_ligature=$latin_skip_reason"
    --skip-case "latin_combining=$latin_skip_reason"
    --skip-case "empty_text=$latin_skip_reason"
    --skip-case "arabic_contextual=$arabic_skip_reason"
    --skip-case "arabic_mark=$arabic_skip_reason"
    --skip-case "devanagari_cluster=$deva_skip_reason"
    --skip-case "devanagari_combining_mark=$deva_skip_reason"
  )
  finish_non_runtime compile-only \
    "compile-only: SKIP: no macOS system font files were found for CoreText Latin, Arabic, or Devanagari proof" \
    passed true true
  exit 0
fi

skip_args_for_manifest=()
if [[ "$latin_state" == "absent" ]]; then
  skip_args_for_manifest+=(
    --skip-case "latin_ligature=$latin_skip_reason"
    --skip-case "latin_combining=$latin_skip_reason"
    --skip-case "empty_text=$latin_skip_reason"
  )
fi
if [[ "$arabic_state" == "absent" ]]; then
  skip_args_for_manifest+=(
    --skip-case "arabic_contextual=$arabic_skip_reason"
    --skip-case "arabic_mark=$arabic_skip_reason"
  )
fi
if [[ "$deva_state" == "absent" ]]; then
  skip_args_for_manifest+=(
    --skip-case "devanagari_cluster=$deva_skip_reason"
    --skip-case "devanagari_combining_mark=$deva_skip_reason"
  )
fi

run_pass2() {
  local suite="$1"
  local font_id="$2"
  local font_path="$3"
  local target="$out/pass2/$suite.json"
  if ! "$driver_bin" --suite "$suite" --font-id "$font_id" \
      --font-path "$font_path" --out "$target" >>"$selection_log" 2>&1; then
    finish_non_runtime incomplete \
      "incomplete: repeated CoreText $suite proof run failed; see $selection_log" \
      passed true true
    exit 1
  fi
  if ! cmp -s "$out/pass1/$suite.json" "$target"; then
    finish_non_runtime incomplete \
      "incomplete: repeated CoreText $suite proof output was not byte-identical" \
      passed true true
    exit 1
  fi
}
for suite in "${selected_suites[@]}"; do
  case "$suite" in
    latin) run_pass2 latin latin "$latin_font" ;;
    arabic) run_pass2 arabic arabic "$arabic_font" ;;
    devanagari) run_pass2 devanagari devanagari "$deva_font" ;;
  esac
done

manifest_args=(
  --platform macos --backend coretext --status passed --reason ""
  --route "$route" --repeat-byte-identical true
  --backend-version "$probe_version" --platform-version "$platform_version"
  --toolchain-version "$toolchain_version"
  --compile-status passed --compiled true --linked true
  --archive "$archive" --compile-log "$build_log"
  --system-lib CoreText --system-lib CoreFoundation
  --system-lib Foundation --system-lib AppKit
  --system-lib objc --system-lib c++ --system-lib c++abi
  --fallback-probe "$fallback_probe_json"
)
for pass in pass1 pass2; do
  args=("${manifest_args[@]}")
  for suite in "${selected_suites[@]}"; do
    args+=(--run "$out/$pass/$suite.json")
  done
  if ((${#skip_args_for_manifest[@]} > 0)); then
    args+=("${skip_args_for_manifest[@]}")
  fi
  node scripts/text-shaping/write-manifest.mjs "${args[@]}" \
    --out "$out/$pass/manifest.json"
  emit_report "$out/$pass/manifest.json" "$out/$pass/report.json" \
    "$out/$pass/summary.md"
  node scripts/text-shaping/validate-report.mjs "$out/$pass/report.json" \
    --platform macos --backend coretext
done
if ! cmp -s "$out/pass1/report.json" "$out/pass2/report.json" ||
   ! cmp -s "$out/pass1/summary.md" "$out/pass2/summary.md"; then
  finish_non_runtime incomplete \
    "incomplete: assembled CoreText report or summary was not byte-identical across repeats" \
    passed true true
  exit 1
fi
cp "$out/pass1/report.json" "$report"
cp "$out/pass1/summary.md" "$summary"
node scripts/text-shaping/validate-report.mjs "$report" \
  --platform macos --backend coretext
printf 'macOS CoreText runtime proof passed for %s; backend %s.\n' \
  "${selected_suites[*]}" "$probe_version"
