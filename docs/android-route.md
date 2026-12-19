# Android host route

The Android route is the mobile counterpart to the iOS CPU host route. It adds
an `AndroidHostSurface` over a Java `Surface`/`ANativeWindow`, an
`AndroidFontSource`, and a JNI bridge to the Android platform text stack. It
does not add a second renderer, a vendor font parser, or a MoonBit text stack.

## Current status

`checks/host-targets.json` records Android as **partial**, not supported. The
adapter, JNI bridge, NDK build script, CI lane, and deterministic host proof are
checked in. On 2026-12-19 the Android CI job compiled both ABI artifacts with
NDK 26.3.11579264/API 28 and passed the host JVM/JNI proof; this Linux host
still has no Android runtime proof. The route must not move to `supported`
until a managed emulator or physical-device presentation/text run is observed.
The shared smoke scene is route evidence; it is not evidence for every parity
capability.

The NDK route now also compiles and links the internal GLES backend for
`arm64-v8a` and `x86_64` against NDK system `libEGL`/`libGLESv2`, and the CI
job runs the GLES proof as a host simulation labeled
`offscreen-gles-android-host-sim`. GLES is an internal backend behind
`sun-raster`, never a second provider. The compile/link and host-simulated pixels
do not claim an Android runtime or physical-device proof, and the 17 parity
capability cells remain unknown.

HarmonyOS remains a separate source-only `partial` route with no observed OHOS
presentation or ArkUI text runtime proof.

## Native adapter

`moui_sun/host/android/` contains:

- `android_surface.mbt` implements `HostSurface`. It accepts a `Surface` or
  native-window handle as an opaque `uint64_t`, reports the caller's
  `HostSurfaceMetrics`, and validates every frame before native presentation.
  The source reference is not retained after attach.
- `android_text_bridge.mbt` is the typed JNI text boundary. It decodes the
  accepted version-3 platform-font discovery payload, resolves face metrics,
  measures UTF-32 text with caret positions, and resolves the system font name.
  Every malformed or failed native result becomes a `HostError`.
- `android_font_source.mbt` reads explicit bundled font bytes (or an extracted
  bundle root) and asks the platform bridge for system font discovery. A system
  key is never turned into fabricated font bytes.
- `native/android_host.c` is compiled by the NDK. It owns the `ANativeWindow`
  reference, configures `WINDOW_FORMAT_RGBA_8888`, copies top-down or
  bottom-up rows into the locked buffer, and calls
  `ANativeWindow_unlockAndPost`.
- `native/android_offscreen.c` is the portable proof presenter. It is an
  `ANativeWindow`-equivalent heap-backed surface with the same frame upload
  contract and explicit read-back.
- `native/sun_android_unavailable.c` is the portable shim used by desktop,
  wasm, and ordinary native links. It defines typed failures only; the NDK
  link excludes it and links `android_host.c` instead.
- `moui_sun_renderer/gles/native/sun_gles.c` is compiled directly by the NDK
  route when `__ANDROID__` is defined. It uses the NDK system headers
  `<EGL/egl.h>` and `<GLES2/gl2.h>`, creates an offscreen RGBA8 PBuffer target,
  reads back with `glReadPixels`, and links against system `libEGL` and
  `libGLESv2`. `moui_sun/host/native/sun_host_platform.c` reports host code `4`
  for `__ANDROID__`, so bind-time selection chooses `GLES > CPU` on Android.

The JNI bridge resolves `JNI_OnLoad`'s `JavaVM`, attaches a current thread when
needed, and maps exceptions, missing classes, allocation failures, invalid
handles, and failed `ANativeWindow` operations to zero-length payloads or
integer statuses. It never raises a MoonBit panic from native failure paths.

### Text bridge payloads

The accepted platform font discovery payload is version 3:

```text
i32 version (3)
i32 match_count
  per match: i32 role, i32 weight, path_len/path bytes, family_len/family bytes
i32 list_count
  per entry: path_len/path bytes, family_len/family bytes
```

Face metrics use a version-1, 56-byte little-endian payload. Measurement uses a
version-1 payload with `count`, line height, baseline, and `count + 1` caret
positions. The bridge deliberately reports Android generic families as
`sans-serif`, `monospace`, `serif`, and a symbol-family fallback; readable
`/system/fonts` paths are included only when `access(..., R_OK)` succeeds.
Otherwise the path is an explicit opaque `android:<family>` key. This keeps
discovery honest on different vendor images.

Android text uses `android.text.TextPaint` and `android.graphics.Typeface` /
`Paint` methods (`getFontMetrics`, `measureText`, `getTextBounds`). It does not
parse or shape fonts in MoonBit.

## Build route

```sh
ANDROID_NDK_HOME=/path/to/android-ndk-r26d bash scripts/android/build.sh
```

The script defaults to API 28 and builds both `arm64-v8a` and `x86_64`. It
supports `ANDROID_API` and `ANDROID_ABIS` overrides. See
[`scripts/android/README.md`](../scripts/android/README.md) for the full
environment contract.

In addition to the CPU proof JNI library, each ABI step compiles
`moui_sun_renderer/gles/native/sun_gles.c` with NDK clang and links the shared
library with `-lEGL -lGLESv2`. The build verifies that the library exports the
`moui_gles_probe`, `moui_gles_context_create`, `moui_gles_context_info`,
`moui_gles_draw_proof`, `moui_gles_context_release`, and
`moui_android_gles_*` proof symbols. `build.json` records top-level `gles`
status plus per-artifact `gles.compiled`, `gles.linked`, `gles.libraries`
(`libEGL`, `libGLESv2`), `sunGlesObject`, and symbol names. This is NDK
cross-compile/link evidence only, not an Android runtime proof.

API 28 is the route minimum because the MoonBit native runtime calls
`getentropy`, which exists from Android API 28; lower levels fail at compile
time rather than silently disabling randomness.

MoonBit exposes no public Android target triple. The route builds the checked-in
proof package to its portable generated C, then compiles that C, the MoonBit
runtime, and the Android adapter with the NDK clang target
(`aarch64-linux-android28` or `x86_64-linux-android28`). This is a build route,
not an Android publish target; both modules stay on native/wasm/iOS as
documented.

The resulting Android shared libraries are:

```text
artifacts/android/libmoui_sun_android_proof-arm64-v8a.so
artifacts/android/libmoui_sun_android_proof-x86_64.so
```

`artifacts/android/build.json` records the NDK version, API, ABI triples,
artifact hashes, and `passed`/`skipped`/`failed` status. The CI job requires
`passed`; a missing NDK on a local host produces an explicit `SKIP` reason and
never a fabricated pass. The CI check also requires the GLES compile/link flag
for both ABIs, the two system libraries, the produced `sun_gles.o` object, and
the ABI list in the top-level `gles` report.

Local verification on 2026-12-19 with NDK 26.3.11579264 (r26d), API 28, and
MoonBit 0.1.20261126 produced both shared libraries with status `passed`; the
ARM64 artifact is an AArch64 ELF and the x86_64 artifact is an x86-64 ELF. The
exact hashes are recorded in the generated (gitignored) `build.json`.

The Android CI job observed the same route on 2026-12-19 in
[run 50427728550](https://github.com/moui-mbt/moui_sun/actions/runs/50427728550):
NDK 26.3.11579264, API 28, status `passed`, both ABI artifacts present. The
reported SHA-256 digests were
`c7df1f6acf6c4652778d3c14ca8ae32ec034964c3c157888954f54240378531e` for
`arm64-v8a` and
`87aafc81b6cb8ab4f61198f60262aa908c1d9224bab6499cf31227e10996c4fe` for
`x86_64`.

## Deterministic host/JVM proof

The shared Sun scene is 96×64 pixels (logical 48×32 at scale 2). The native
baseline FNV-1a checksum is:

```text
2412021406753178770
```

Run the host proof after building:

```sh
bash scripts/android/run-jvm-proof.sh
```

The Java harness loads the host JNI library, calls `moonbit_init`, renders the
shared scene, presents it through the portable offscreen presenter, and checks
the presented and read-back checksums. It also checks that a zero Surface
handle returns the typed unsupported status. This is host JVM/JNI evidence for
the adapter entry points and offscreen presenter. It is not an `ANativeWindow`
or Android text pass; `jvm-proof.json` labels the text status `skipped` for the
host shim.

The observed CI run passed with baseline, presented, and read-back checksums
all `2412021406753178770`, `offscreenStatus` `0`, `surfaceShimStatus` `2`, and
`textStatus` `2` (`skipped`). The same job wrote `device-proof.json` with
status `skipped` because no managed emulator or physical device was available.

## Host-simulated GLES proof

The GLES proof is the same deterministic 64x32 scene used by
`tests/gles_smoke`: clear, filled rect, rounded rect, two-stop linear gradient,
and two-stop radial gradient, rendered twice through the system EGL/GLES route
with byte-identical pixels and equal FNV-1a64 checksums when available.

On the Android CI runner, the host-simulated run is:

```sh
EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 \
  MOUI_GLES_EVIDENCE_BOUNDARY=offscreen-gles-android-host-sim \
  node scripts/run-gles-smoke.mjs
```

It writes `artifacts/gles-smoke/report.json` and records the actual vendor,
renderer, version, and API strings plus the checksum and non-clear pixel count.
An absent EGL display/loader/context is an explicit `SKIP:`. Mesa llvmpipe
offscreen output on the Linux runner is legitimate host-simulated runtime
evidence, but it is not Android runtime, emulator, or physical-device proof and
it does not promote Android capability cells. The NDK build validates the
actual Android cross-compile/link route separately in `build.json`.

## Evidence boundary and remaining work

The following cells remain intentionally open:

- CI observed the checked-in job pass on 2026-12-19: both ABI artifacts
  compiled and the host JVM/JNI proof matched the expected checksum. This is
  compile-plus-host-JVM evidence, not an Android runtime proof.
- The NDK build compiles/links `sun_gles.c` for `arm64-v8a` and `x86_64`
  against system `libEGL`/`libGLESv2`; this is compile/link evidence only.
- The GLES smoke runs on the Linux Android runner as host simulation labeled
  `offscreen-gles-android-host-sim`; Mesa llvmpipe/offscreen output is allowed
  as host-simulated evidence but is not an Android runtime or physical-device
  proof.
- No managed emulator or physical-device proof is implied by the JVM proof.
  `ANativeWindow_lock`/`unlockAndPost`, Java `Surface` ownership, and
  `android.text` metrics/measurement still need a real Android runtime.
- The 17 parity capability cells remain `unknown` with `gap-android`. The
  shared smoke scene is route evidence, not per-capability text, image,
  blending, filter, or native-swapchain evidence.
- HarmonyOS remains a source-only `partial` route; its OHOS presentation and
  ArkUI text behavior are still unobserved.

CI installs the NDK and runs the Android host/proof tests, the GLES package host
tests, the NDK build, the host-simulated GLES smoke with boundary
`offscreen-gles-android-host-sim`, and the JVM proof. The observed run wrote an
explicit device-proof `SKIP` report because no emulator or physical device was
available. Android remains `partial`; that is the intended honest status for
this Linux-hosted step, and GPU maturity remains `partial`.
