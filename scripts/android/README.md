# Android host route

This directory is the checked-in Android NDK route for the shared Sun CPU
renderer, its internal GLES compile/link path, and its proof entry points.

## Requirements

| Input | Value |
|---|---|
| Host | Linux CI (or a Linux/macOS host with the matching NDK prebuilt) |
| NDK | Android NDK 26.3.11579264 (r26d) or a compatible NDK |
| API | `ANDROID_API=28` by default |
| ABIs | `arm64-v8a` and `x86_64` by default |
| MoonBit | the repository's `.moonbit-toolchain` |
| JVM proof | JDK 17+ for `run-jvm-proof.sh`; Android text still requires an Android runtime |

Set `ANDROID_NDK_HOME` to the NDK root. The build also searches
`ANDROID_NDK_ROOT` and `$ANDROID_HOME/ndk/*`. `ANDROID_HOME` is only used for
discovery, not as the NDK path itself.

API 28 is the minimum for this route because the MoonBit native runtime calls
`getentropy`, which Android exposes from API 28. Lower API levels fail at the
runtime compile rather than silently disabling randomness.

## Build

From the repository root:

```sh
ANDROID_NDK_HOME="$HOME/Android/Sdk/ndk/26.3.11579264" bash scripts/android/build.sh
```

The script:

1. builds the shared MoonBit proof package to its portable generated C;
2. compiles the generated proof C with NDK clang and `-fPIC` for each ABI;
3. compiles the MoonBit runtime and the Android adapter with the NDK clang
   driver;
4. compiles `native/android_offscreen.c`, `native/android_host.c`, the
   portable font-discovery helper, `moonlang/x/fs`, and
   `moui_sun_renderer/gles/native/sun_gles.c`;
5. links `libmoui_sun_android_proof-arm64-v8a.so` and
   `libmoui_sun_android_proof-x86_64.so` with NDK system `-lEGL -lGLESv2`, and
   verifies the exported GLES symbols.

Generated evidence is written under `artifacts/android/`:

- `build.json` records `passed`, `skipped`, or `failed`, the NDK version, API,
  ABIs, artifact paths, SHA-256 digests, the evidence boundary, and the GLES
  compile/link route (`gles.status`, `gles.compiled`, `gles.linked`,
  `gles.libraries`, `gles.abis`, and per-artifact `gles.sunGlesObject` and
  `symbols`);
- `build.log` records the exact toolchain commands and errors;

If no NDK is installed, the script writes an explicit `skipped` report and
prints the exact missing-NDK reason. A missing NDK is never reported as a
compile pass.

## Host JVM/JNI proof

```sh
bash scripts/android/run-jvm-proof.sh
```

This builds a Linux host shared library from the MoonBit proof archive and the
small `harness/AndroidProof.java` class, then loads it through JNI. It renders
the shared 96x64 Sun scene at logical 48x32 and scale 2, presents it through the
portable offscreen `ANativeWindow`-equivalent presenter, and checks:

- the presented FNV-1a checksum is `2412021406753178770`;
- the read-back checksum is the same;
- a zero `Surface` handle returns the typed unsupported status (`2`);
- the portable text shim returns a typed failure rather than panicking.

The JVM proof is useful route evidence, but it is explicitly not Android
runtime evidence. The host shim cannot execute `android.text.TextPaint` or
`ANativeWindow_lock`. `jvm-proof.json` therefore keeps Android text at
`skipped` and describes the boundary. On a host without a JDK the script writes
an explicit `skipped` report.

## GLES compile/link and host-simulated smoke

Each ABI step compiles `moui_sun_renderer/gles/native/sun_gles.c` with NDK
clang for `arm64-v8a` and `x86_64`, then links it against the NDK system
`libEGL` and `libGLESv2`. This is compile/link route evidence only; it does not
run on an Android device. The GLES backend remains internal behind
`sun-raster`.

The CI job also runs the deterministic GLES smoke on its Linux runner as a host
simulation:

```sh
EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 \
  MOUI_GLES_EVIDENCE_BOUNDARY=offscreen-gles-android-host-sim \
  node scripts/run-gles-smoke.mjs
```

The wrapper writes `artifacts/gles-smoke/report.json`, requires repeat pixels
and FNV-1a64 checksums to be identical when an EGL context exists, and records
the actual driver/renderer/version/API strings. It prints an explicit `SKIP:`
when no display or context exists. Mesa llvmpipe offscreen output is legitimate
host-simulated evidence; it is not Android runtime, emulator, physical-device,
or physical-desktop L3 proof and it does not promote Android capability cells.

## Observed CI evidence

On 2026-12-19, the `Android NDK and JVM Sun proof` job in
[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) ran on ubuntu-24.04
and observed NDK 26.3.11579264, API 28, both ABI artifacts, and the host
JVM/JNI proof. The build reported SHA-256
`c7df1f6acf6c4652778d3c14ca8ae32ec034964c3c157888954f54240378531e` for
`arm64-v8a` and
`87aafc81b6cb8ab4f61198f60262aa908c1d9224bab6499cf31227e10996c4fe` for
`x86_64`; baseline, presented, and read-back checksums were all
`2412021406753178770`. `textStatus` was `2` (host shim skip), and the job wrote
an explicit `device-proof.json` with status `skipped` because no managed
emulator or physical device was configured. The route therefore remains
`partial`, not `supported`.

The same CI job validates the NDK GLES compile/link report for both
`arm64-v8a` and `x86_64`, requires the `libEGL`/`libGLESv2` system libraries,
requires the produced `sun_gles.o` object and exported GLES symbols, and runs
the host-simulated GLES smoke with boundary
`offscreen-gles-android-host-sim`. These checks are NDK compile/link plus host
simulation evidence; the route remains `partial`, and no Android runtime or
physical-device proof is claimed.

## ABI choice

- `arm64-v8a` uses the `aarch64-linux-android<API>` NDK clang target.
- `x86_64` uses the `x86_64-linux-android<API>` NDK clang target. This is the
  usual emulator ABI on a Linux CI host.

Both ABI artifacts are now observed in CI and can be treated as compile
evidence. Each ABI also compiles and links the GLES native object against system
`libEGL`/`libGLESv2`; that is compile/link evidence only. A physical-device or
managed-emulator run remains a separate proof and is not inferred from the
compile result.
