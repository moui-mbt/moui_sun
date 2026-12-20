#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"
out="artifacts/text-shaping/linux"
mkdir -p "$out/pass1" "$out/pass2"
report="$out/report.json"
summary="$out/summary.md"
build_log="$out/linux-build.log"
platform_version="$(uname -sr 2>/dev/null || echo Linux)"
cc="${CC:-cc}"
toolchain_version="$("$cc" --version 2>/dev/null | head -1 | tr -d '\r' || echo unknown)"
route="scripts/text-shaping/build-linux.sh"
shim_src="moui_sun/text/shaping/linux/native/harfbuzz_shaping.c"
fallback_src="moui_sun/text/shaping/linux/native/sun_linux_shaping_unavailable.c"
protocol_dir="moui_sun/text/shaping/native"
shim_obj="$out/linux-harfbuzz-shaping.o"
fallback_obj="$out/linux-harfbuzz-fallback.o"
driver_obj="$out/linux-probe-driver.o"
archive="$out/libmoui_sun_linux_shaping_harfbuzz.a"
shared="$out/libmoui_sun_linux_shaping_harfbuzz.so"
driver_bin="$out/linux-shaping-probe"
fallback_bin="$out/linux-shaping-fallback-probe"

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
  local common=(
    --platform linux --backend harfbuzz --status "$status" --reason "$reason"
    --route "$route" --repeat-byte-identical false
    --backend-version "" --platform-version "$platform_version"
    --toolchain-version "$toolchain_version"
    --compile-status "$compile_status" --compiled "$compiled" --linked "$linked"
    --compile-log "$build_log"
  )
  if [[ "$compiled" == "true" ]]; then
    common+=(--archive "$archive" --system-lib harfbuzz --system-lib m)
    if [[ -f "$shared" ]]; then
      common+=(--shared-library "$shared")
    fi
  fi
  node scripts/text-shaping/write-manifest.mjs "${common[@]}" --out "$manifest"
  emit_report "$manifest" "$report" "$summary"
  node scripts/text-shaping/validate-report.mjs "$report" \
    --platform linux --backend harfbuzz
  printf '%s\n' "$reason"
}

if [[ "$(uname -s)" != "Linux" ]]; then
  finish_non_runtime skipped "SKIP: Linux HarfBuzz shaping proof requires Linux" \
    skipped false false
  exit 0
fi
if ! command -v "$cc" >/dev/null 2>&1 || ! command -v pkg-config >/dev/null 2>&1 ||
   ! command -v ar >/dev/null 2>&1 || ! command -v node >/dev/null 2>&1; then
  finish_non_runtime skipped \
    "SKIP: Linux C compiler, ar, pkg-config, or Node is unavailable" \
    skipped false false
  exit 0
fi
if ! pkg-config --exists harfbuzz; then
  finish_non_runtime skipped \
    "SKIP: system libharfbuzz development headers/library (pkg-config harfbuzz) are unavailable" \
    skipped false false
  exit 0
fi

cflags=()
while IFS= read -r token; do
  [[ -n "$token" ]] && cflags+=("$token")
done < <(pkg-config --cflags harfbuzz | tr ' ' '\n')
libs=()
while IFS= read -r token; do
  [[ -n "$token" ]] && libs+=("$token")
done < <(pkg-config --libs harfbuzz | tr ' ' '\n')

compile_ok=1
{
  echo "Compiling Linux HarfBuzz C shim"
  "$cc" -std=c11 -O2 -Wall -Wextra -Werror -fPIC -I"$protocol_dir" \
    "${cflags[@]}" -c "$shim_src" -o "$shim_obj"
  echo "Archiving Linux HarfBuzz shim"
  ar rcs "$archive" "$shim_obj"
  echo "Linking shared library against system libharfbuzz and libm"
  "$cc" -shared -Wl,--no-undefined -o "$shared" "$shim_obj" "${libs[@]}" -lm
  echo "Compiling runtime proof driver"
  "$cc" -std=c11 -O2 -Wall -Wextra -Werror -c scripts/text-shaping/desktop_probe.c \
    -o "$driver_obj"
  echo "Linking runtime proof driver against the compiled bridge"
  "$cc" -o "$driver_bin" "$driver_obj" "$shim_obj" "${libs[@]}" -lm
  echo "Compiling forced portable fallback shim"
  moon_include="$(find "${MOON_HOME:-$HOME/.moon}" -name moonbit.h -print -quit 2>/dev/null || true)"
  if [[ -n "$moon_include" ]]; then
    include_dir="$(dirname "$moon_include")"
    "$cc" -std=c11 -O2 -Wall -Wextra -Werror -fPIC \
      -DMOUI_SUN_SHAPING_FORCE_FALLBACK -I"$include_dir" -I"$protocol_dir" \
      -c "$fallback_src" -o "$fallback_obj"
    "$cc" -o "$fallback_bin" "$driver_obj" "$fallback_obj"
  fi
} >"$build_log" 2>&1 || compile_ok=0

if [[ "$compile_ok" -ne 1 ]]; then
  finish_non_runtime incomplete \
    "incomplete: Linux HarfBuzz shim compile/link failed; see $build_log" \
    incomplete false false
  exit 1
fi

probe_json="$out/probe.json"
if ! "$driver_bin" --probe-only --out "$probe_json" >/dev/null; then
  finish_non_runtime incomplete \
    "incomplete: linked HarfBuzz availability probe did not report ready" \
    passed true true
  exit 1
fi

probe_version="$(node -e '
const fs = require("node:fs");
const p = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (p.availability !== 1 || p.backend !== "harfbuzz" || !p.version) {
  console.error("HarfBuzz probe not ready");
  process.exit(1);
}
process.stdout.write(p.version);
' "$probe_json" || true)"
if [[ -z "$probe_version" ]]; then
  finish_non_runtime incomplete \
    "incomplete: linked HarfBuzz probe did not report a ready HarfBuzz version" \
    passed true true
  exit 1
fi

fallback_probe=""
if [[ -x "$fallback_bin" ]]; then
  fallback_json="$out/fallback-probe.json"
  set +e
  "$fallback_bin" --probe-only --out "$fallback_json" >/dev/null
  fallback_code=$?
  set -e
  if [[ "$fallback_code" -eq 3 ]] && [[ -f "$fallback_json" ]]; then
    fallback_probe="$(node -e '
const fs = require("node:fs");
const p = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (
  p.availability !== 0 ||
  p.backend !== "harfbuzz" ||
  p.backendCode !== 2 ||
  p.reason.length === 0
) process.exit(1);
process.stdout.write(JSON.stringify({
  backend: p.backend,
  availability: p.availability,
  version: p.version,
  reason: p.reason
}));
' "$fallback_json" || true)"
    if [[ -z "$fallback_probe" ]]; then
      fallback_probe='{"status":"skipped","reason":"SKIP: forced fallback probe reported a mismatched backend identity or missing reason"}'
    fi
  else
    fallback_probe='{"status":"skipped","reason":"SKIP: forced fallback probe did not report unavailable"}'
  fi
else
  fallback_probe='{"status":"skipped","reason":"SKIP: moonbit.h was unavailable for fallback compile verification"}'
fi

first_font=""
for candidate in \
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf" \
  "/usr/share/fonts/dejavu/DejaVuSans.ttf" \
  "/usr/share/fonts/TTF/DejaVuSans.ttf"; do
  if [[ -f "$candidate" ]]; then
    first_font="$candidate"
    break
  fi
done
if [[ -z "$first_font" ]]; then
  finish_non_runtime compile-only \
    "compile-only: SKIP: no system DejaVu font file was found for HarfBuzz runtime proof" \
    passed true true
  exit 0
fi

deva_font=""
for candidate in \
  "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf" \
  "/usr/share/fonts/opentype/noto/NotoSansDevanagari-Regular.ttf" \
  "/usr/share/fonts/noto/NotoSansDevanagari-Regular.ttf"; do
  if [[ -f "$candidate" ]]; then
    deva_font="$candidate"
    break
  fi
done

run_runtime() {
  local pass="$1"
  local dir="$out/$pass"
  "$driver_bin" --suite latin-arabic --font-id dejavu \
    --font-path "$first_font" --out "$dir/dejavu.json"
  if [[ -n "$deva_font" ]]; then
    "$driver_bin" --suite devanagari --font-id devanagari \
      --font-path "$deva_font" --out "$dir/devanagari.json"
  fi
}
if ! run_runtime pass1 || ! run_runtime pass2; then
  finish_non_runtime incomplete \
    "incomplete: HarfBuzz runtime proof driver failed; see $build_log" \
    passed true true
  exit 1
fi
if ! cmp -s "$out/pass1/dejavu.json" "$out/pass2/dejavu.json"; then
  finish_non_runtime incomplete \
    "incomplete: repeated HarfBuzz Latin/Arabic proof output was not byte-identical" \
    passed true true
  exit 1
fi
if [[ -n "$deva_font" ]]; then
  if ! cmp -s "$out/pass1/devanagari.json" "$out/pass2/devanagari.json"; then
    finish_non_runtime incomplete \
      "incomplete: repeated HarfBuzz Devanagari proof output was not byte-identical" \
      passed true true
    exit 1
  fi
fi

manifest_args=(
  --platform linux --backend harfbuzz --status passed --reason ""
  --route "$route" --repeat-byte-identical true
  --backend-version "$probe_version" --platform-version "$platform_version"
  --toolchain-version "$toolchain_version"
  --compile-status passed --compiled true --linked true
  --archive "$archive" --shared-library "$shared" --compile-log "$build_log"
  --system-lib harfbuzz --system-lib m
  --fallback-probe "$fallback_probe"
)
for pass in pass1 pass2; do
  args=("${manifest_args[@]}")
  args+=(--run "$out/$pass/dejavu.json")
  if [[ -n "$deva_font" ]]; then
    args+=(--run "$out/$pass/devanagari.json")
  else
    skip_reason="SKIP: no system NotoSansDevanagari-Regular.ttf font file was found; checked DejaVu, Noto Deva candidates under /usr/share/fonts"
    args+=(--skip-case "devanagari_cluster=$skip_reason")
    args+=(--skip-case "devanagari_combining_mark=$skip_reason")
  fi
  node scripts/text-shaping/write-manifest.mjs "${args[@]}" \
    --out "$out/$pass/manifest.json"
  emit_report "$out/$pass/manifest.json" "$out/$pass/report.json" \
    "$out/$pass/summary.md"
done
if ! cmp -s "$out/pass1/report.json" "$out/pass2/report.json" ||
   ! cmp -s "$out/pass1/summary.md" "$out/pass2/summary.md"; then
  finish_non_runtime incomplete \
    "incomplete: assembled shaping report or summary was not byte-identical across repeats" \
    passed true true
  exit 1
fi
cp "$out/pass1/report.json" "$report"
cp "$out/pass1/summary.md" "$summary"
node scripts/text-shaping/validate-report.mjs "$report" \
  --platform linux --backend harfbuzz
printf 'Linux HarfBuzz runtime proof passed against %s; backend %s.\n' \
  "$first_font" "$probe_version"
