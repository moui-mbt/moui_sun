# Android host route

The Android route is the mobile counterpart to the iOS CPU host route. It adds
an `AndroidHostSurface` over a Java `Surface`/`ANativeWindow`, an
`AndroidFontSource`, and a JNI bridge to the Android platform text stack. It
does not add a second renderer, a vendor font parser, or a MoonBit text stack.

## Current status

`checks/host-targets.json` records Android as **partial**, not supported. The
adapter, JNI bridge, NDK build script, CI lane, and deterministic host proof are
checked in, together with a managed-emulator Activity/JNI harness, APK builder,
and report runner. Historical merged-main CI run `50534867927` (Android job `155929363730`,
commit `f3d0b75`) observed `1024/1024` host tests, GLES package `12/12`
host-simulated, GLES whitebox `7/7`, compiled both ABI artifacts with NDK
26.3.11579264/API 28, passed the host JVM/JNI proof, and built and verified the
233966-byte x86_64 API-35 proof APK with build-tools 35.0.0 (SHA-256
`51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`). The
historical KVM-only managed-emulator run emitted an explicit `SKIP` before boot
because `/dev/kvm` exists but is not readable/writable by the runner, so that
AVD never booted. The checked-in runner no longer skips solely on KVM absence
or permissions: it probes `/dev/kvm`, uses KVM acceleration (`-accel auto`) when
usable, and otherwise makes a bounded software-emulation TCG attempt
(`-accel off` with `ANDROID_I_WANT_MY_TCG=yes` exported before launch, and one
`-no-accel` retry only if the installed emulator rejects `-accel off`).
Current PR #116 CI run `52689959109` (Android job `163064107846`, head
`83e0a5344a7eb432d920da1da8b1327c1e1448b3`) exercised that software TCG branch:
the emulator launched with `ANDROID_I_WANT_MY_TCG=yes` and `-accel off`, ran
for the bounded `900s` boot deadline, and did not reach
`sys.boot_completed=1` before the deadline expired at `901s`. The
`moui-sun-android-device-proof` artifact recorded status `skipped`,
`bootStatus=timeout`, `accelerationMode=tcg-software`,
`accelerationEnv=ANDROID_I_WANT_MY_TCG=yes`, and null booted checksums,
PixelCopy readback, Activity report, and text metrics under
`android-emulator-software-tcg-not-physical-device-L3`. The cleanup trap
killed the emulator. PR #123 CI run `52742746849` attempt 1 (Android job
`163239805429`, runner `1000005148`, failure `11:42:41Z`-`11:56:25Z`) later
booted under the same TCG flag in `586s` and reached PackageManager readiness
after `6s` under the `60s` bound, but logcat recorded a `Watchdog` kill of
`system_server` at `12-30 11:56:02.879`, `Watchdog: *** GOODBYE!` at
`11:56:03.369`, and `DeadSystemException` at `11:56:11.760`; install failed
with `Failure calling service package: Broken pipe (32)` and `cmd: Can't find
service: package`, leaving all proof fields null. The bounded pre-install
stability gate added here rechecks PackageManager, `sys.boot_completed=1`, and
`pidof system_server` liveness before install and can classify only concrete
software-TCG post-readiness `system_server` death as an honest `SKIP:`. PR #129
CI run `52796236387` attempt 1 (head
`7c06dce61e7da353ecc61c9afcf10df957b22f17`, base
`ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc`, Android job `163421952277`,
runner `1000005454`, success `16:53:09Z`-`17:12:23Z`) exercised the corrected
gate and recorded a bounded software-TCG report: `device-proof.json` status
`passed`, `bootDurationSeconds=730`, `packageServiceStatus=ready` after `2s`
under a `60s` bound, matching baseline/presented/PixelCopy checksums, and
`textStatus=0` with concrete metrics under
`android-emulator-software-tcg-not-physical-device-L3`. The same run's iOS job
`163421952208` failed repo-owned on the MoonBit installer post-check pipeline,
so the overall run was not six-green. The fresh rebased PR #129 CI run
`52817402996` attempt 1 at base
`a6fd6365f58e8757d1c36609296fe7146161245e`, head
`feec6823a33d874842edee175ba863ac826137ac` then passed Linux, HarmonyOS,
Windows, macOS, and Android jobs (Android job `163494231356`, `580s`
software-TCG boot); macOS step 24 accepted an honest `appkit-init` `SKIP`
rather than runtime composition evidence, and the overall run failed only
because iOS job `163494230682` was cancelled in the Apple queue with runner
`0` and zero steps, so it was not six-green. Android remains `partial` because
neither software-TCG emulator report is physical-device L3, hardware-GPU,
mobile parity, timing, gate-pass, or superiority evidence. The shared smoke
scene is route evidence; it is not evidence for every parity capability.

PR #151 CI run `53003354331` attempt 1 (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, head
`8640e62aa6c2465bf5ee1b27de197c948d56e787`, Android job `164114818145`,
failed 2026-12-31T17:09:53Z) booted software TCG in 509s, observed
PackageManager ready after 6s, accepted the stability gate after 17s, and
launched Activity COLD in 16343ms after install. The render proof failed closed
with `surfacePresentationStatus=4`, presented/PixelCopy checksums `0`, 0x0
readback, and `textStatus=0`; both provider passes failed with status `1` and
null observation. A boot-time configuration-change relaunch destroyed the first
Activity's Surface/views while process-wide guards kept proof work on them.
The checked-in lifecycle correction declares the 18-flag `android:configChanges`
set, resets per-Activity surface state, fails closed on stale/detached
Surface/views while preserving the primary failure stage, and surfaces concrete
provider stages. PR #151 CI run `53020865371` attempt 1 (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, head
`176ca87f230b4daa1b0b2e795e5a2e6f8bc3c320`, created 2026-12-31T18:55:30Z,
completed success 19:16:25Z) then passed all six jobs; Android job
`164173490972` succeeded 18:55:33Z-19:16:24Z with all 30 steps green, including
step 19 APK build 19:00:59Z-19:01:12Z and step 21 managed emulator proof
19:01:12Z-19:16:16Z. The emulator run was an honest boot-timeout SKIP, not a
runtime pass: `sys.boot_completed=1` was not reached within 900s
(`bootDurationSeconds=901`, `accelerationMode=tcg-software`), so
`device-proof.json` and `accessibility-proof.json` are both `status: skipped`
with package/activity/checksum/readback/presentation/text fields null and
accessibility `passes: 0`, `rawReportCount: 0`, `runtimeObserved: false`,
`repeatIdentity: null`, and `observation: null`. Artifact
`moui-sun-android-device-proof` `18353661830` (383820 bytes, sha256
`396346378bc4348421210f136c572d9c73662472c0398c75f825437acc57c689`) captures
the SKIP reports; companion `moui-sun-android-proof` `18353766703` (2514922
bytes, sha256 `bb4f7054f97bfe3d7c7a4c319356ba25c294235b09b4304e408a0014a75e833b`)
records build/JVM/APK/GLES passes only. No Android runtime pass, checksum,
presentation, or promotion is claimed.

The NDK route now also compiles and links the internal GLES backend for
`arm64-v8a` and `x86_64` against NDK system `libEGL`/`libGLESv2`, and the CI
job runs the GLES proof as a host simulation labeled
`offscreen-gles-android-host-sim`. GLES is an internal backend behind
`sun-raster`, never a second provider. The compile/link and host-simulated pixels
do not claim an Android runtime or physical-device proof, and the 17 parity
capability cells remain unknown.

HarmonyOS remains a separate source-only `partial` route: historical merged-main CI run
`50534867927` observed `9/9` host tests twice and portable shim checks pass,
while the OHOS build skipped because `OHOS_NDK_HOME` is not set, and no OHOS
presentation or ArkUI text runtime proof has been observed.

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
- `moui_sun/gpu/gles/native/sun_gles.c` is compiled directly by the NDK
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
`moui_sun/gpu/gles/native/sun_gles.c` with NDK clang and links the shared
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

The Android CI job observed the same route in historical merged-main
[run 50534867927](https://github.com/moui-mbt/moui_sun/actions/runs/50534867927)
([job 155929363730](https://github.com/moui-mbt/moui_sun/actions/runs/50534867927/job/155929363730),
commit `f3d0b75`): NDK 26.3.11579264, API 28, status `passed`, both ABI
artifacts present, plus `1024/1024` host tests, GLES package `12/12`
host-simulated, and GLES whitebox `7/7`. The reported SHA-256 digests were
`d3761f31c22c85cbde05b282b9684f06accf0ed179671b3f988b3aa5d6b20c5a` for
`arm64-v8a` and
`3ec261219ec9179375e2382e8afd293ec23a093506440d701e75ef7e3cd08512` for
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

Historical merged-main CI run `50534867927` passed with baseline, presented, and read-back
checksums all `2412021406753178770`, `offscreenStatus` `0`,
`surfaceShimStatus` `2`, and `textStatus` `2` (`skipped`). The same job wrote
`device-proof.json` with status `skipped` because `/dev/kvm` exists but is not
readable/writable by the runner; the AVD never booted, so `bootStatus` is
`not-booted` and runtime checksums, `android.text` metrics, and PixelCopy
evidence are `null`. That is historical KVM-only-runner behavior; the current
runner instead attempts bounded software TCG emulation when KVM is unusable.
On PR #116 CI run `52689959109` (Android job `163064107846`, head
`83e0a5344a7eb432d920da1da8b1327c1e1448b3`), the emulator launched with
`ANDROID_I_WANT_MY_TCG=yes` and `-accel off` at Android emulator 37.3.10.0 and
adb 1.0.41, but the bounded boot deadline expired after `901s` without
`sys.boot_completed=1`; the report remained `skipped` with `bootStatus`
`timeout`, null runtime checksums/text/PixelCopy values, and boundary
`android-emulator-software-tcg-not-physical-device-L3`.

## Managed-emulator harness

The checked-in harness reuses the portable proof entry points and
`android_host.c` bridge rather than creating a second renderer:

- `scripts/android/harness/DeviceProofActivity.java` creates a programmatic
  96x64 `SurfaceView`, waits for `surfaceCreated`/`surfaceChanged`, invokes the
  JNI proof on a background thread, and reads the presented surface back with
  `PixelCopy.request`. Proof start and report emission are guarded by
  process-wide static `AtomicBoolean` compare-and-set flags, so a recreated
  Activity instance in the same process cannot start another proof or emit a
  second `MOUI_ANDROID_PROOF` line; a failure or destroyed surface remains an
  explicit failed report (or no report, which fails the runner). It converts the
  Bitmap to canonical RGBA bytes and computes FNV-1a64 with the native reference
  constants.
- `scripts/android/native/device_proof_jni.c` passes the real Java `Surface`
  jobject as `source_handle` with surface kind `0`, delegates presentation to
  the existing `ANativeWindow_lock`/`unlockAndPost` bridge, and exposes the
  existing baseline/checksum and `android.text` bridge/metrics calls to Java.
- `scripts/android/build-proof-apk.sh` builds an installable x86_64 APK using
  installed SDK/JDK tools (`javac`, `aapt2`, `d8`, `jar`, `zipalign`,
  `apksigner`) and records exact tool paths, versions, native-library hash, and
  APK hash in `proof-apk-build.json`.
- `scripts/android/run-emulator-proof.sh` installs
  `system-images;android-35;google_apis;x86_64` and the emulator package,
  creates a headless AVD, selects KVM (`-accel auto`, default boot budget
  `180s`) or software TCG (`-accel off` with `ANDROID_I_WANT_MY_TCG=yes`,
  default boot budget `900s`), waits for `sys.boot_completed=1`, then polls
  `cmd package list packages` up to `60s` (capped at `60s` and limited by the
  outer deadline) for PackageManager readiness. It then runs a bounded
  pre-install stability gate (`ANDROID_STABILITY_TIMEOUT` defaults to `10s`,
  capped at `15s`, and limited by the outer deadline) that rechecks
  `cmd package list packages`, `sys.boot_completed=1`, `pidof system_server`,
  and emulator PID liveness with bounded per-probe timeouts; an emulator exit
  or absent `system_server` fails before install. Only after the gate passes
  does it run a `10s`-bounded uninstall, a remaining-budget-bounded install,
  and Activity start with the selected `accelerationMode`, then capture one
  `MOUI_ANDROID_PROOF` logcat line into `device-proof.json`. Env overrides for
  boot time are allowed but capped by mode; proof timeout defaults to `90s` and
  is capped at `90s`; package-readiness timeout defaults to `60s` and is capped
  at `60s`; an outer script deadline defaults to boot + proof + `300s`, capped
  at `1740s`, and triggers cleanup. The exit trap runs a `10s`-bounded
  `adb emu kill`, polls, then `SIGTERM`/`SIGKILL` on the emulator PID so
  cleanup runs even on timeout.

On historical merged-main CI run `50534867927` the APK builder passed with build-tools
35.0.0, `aapt2` 2.19-11948202, `d8` 8.6.2-dev, and `apksigner` 0.9; the signer
verified the 233966-byte APK with SHA-256
`51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`. The
x86_64 native library hash was
`3ec261219ec9179375e2382e8afd293ec23a093506440d701e75ef7e3cd08512`.
The emulator runner then skipped before boot because `/dev/kvm` was not
readable/writable by the host user.
On PR #116 CI run `52689959109` (Android job `163064107846`, head
`83e0a5344a7eb432d920da1da8b1327c1e1448b3`, artifact
`moui-sun-android-device-proof`, artifact id `18215049892`) the checked-in TCG
branch launched with `ANDROID_I_WANT_MY_TCG=yes` and `-accel off`, then timed out
at `901s` under the `900s` boot deadline. The report recorded `status=skipped`,
`bootStatus=timeout`, `accelerationMode=tcg-software`,
`accelerationFlag=-accel off`, `accelerationEnv=ANDROID_I_WANT_MY_TCG=yes`,
`sysBootCompleted=null`, `bootDurationSeconds=901`, `activityReportStatus=null`,
`textStatus=null`, `textMetrics=null`, and null `baselineChecksum`,
`presentedChecksum`, and `pixelCopyReadbackChecksum` (expected checksum
`2412021406753178770`). Its exact reason is:
`SKIP: the managed Android emulator did not reach sys.boot_completed=1 within 900s; inspect /home/runner/work/moui_sun/moui_sun/MoUI-Sun/artifacts/android/device-proof-runner.log; accelerationMode=tcg-software; accelerationFlag=-accel off; accelerationEnv=ANDROID_I_WANT_MY_TCG=yes; deadline=900s; elapsed=901s`.
The runner log confirmed the launch command, the `TCG doesn't support requested
feature` notices, and cleanup (`OK: killing emulator, bye bye`); no booted
checksum or runtime proof was observed.
The uploaded `moui-sun-android-device-proof` artifact records both
`proof-apk-build.json` and `device-proof.json`; the separate
`moui-sun-android-proof` artifact records `build.json`, `jvm-proof.json`, and
the host-simulated GLES report.

On PR #123 CI run `52742746849` attempt 1 (Android job `163239805429`, runner
`1000005148`, job failure `11:42:41Z`-`11:56:25Z`, step 19
`11:45:51Z`-`11:56:17Z`), the managed TCG emulator booted in `586s` with
`accelerationMode=tcg-software`, `accelerationFlag=-accel off`, and
`accelerationEnv=ANDROID_I_WANT_MY_TCG=yes`; PackageManager readiness was
`ready` after `6s` under a `60s` bound. Logcat then showed `12-30 11:56:02.879`
`Watchdog: *** WATCHDOG KILLING SYSTEM PROCESS: Blocked in handler on main
thread (main) for 70s`, `11:56:03.369` `Watchdog: *** GOODBYE!`, and
`11:56:11.760` `AndroidRuntime: DeadSystemException: The system died`. The
runner log showed uninstall `Failure [DELETE_FAILED_INTERNAL_ERROR]`, install
`cmd: Failure calling service package: Broken pipe (32)`, and `adb: failed to
install ...: cmd: Can't find service: package`, then cleanup `OK: killing
emulator, bye bye`. `device-proof.json` recorded `status=failed`,
`bootStatus=completed`, `bootDurationSeconds=586`, `sysBootCompleted=1`,
`packageServiceStatus=ready`, `packageServiceWaitSeconds=6`,
`packageServiceWaitBoundSeconds=60`, all checksum/readback/Activity/text fields
null, and boundary `android-emulator-software-tcg-not-physical-device-L3`.
Artifacts were `moui-sun-android-proof` id `18237019538` and
`moui-sun-android-device-proof` id `18237897660`. The new bounded pre-install
stability gate plus bounded install checks are intended to catch this
post-readiness instability before install (or during install) and record an
explicit honest `SKIP` with concrete provenance.

On PR #129 CI run `52781432013` attempt 1 (head
`f6db1ce41b84efd806353ad3895f91b24035aacf`, base
`158f5b1e94564bf1b4ec65f95a2f2f0cc84e67c6`, Android job `163371058725`,
runner `1000005311`, failure `15:31:19Z`-`15:45:49Z`, failing step 19
`15:35:46Z`-`15:45:45Z`), the TCG emulator booted in `581s` and PackageManager
readiness reported `ready` after `1s` under a `60s` bound. The first
pre-install stability cycle observed package probe status `0` after `3s`, boot
probe status `0` after `4s` with `sysBootCompleted=1`, and system_server probe
status `0` after `6s` with `pidof=615`; a second package probe timed out at
elapsed `10s` under the `10s` bound with status `124` and empty output.
The emulator remained alive and logcat showed no Watchdog kill or
`DeadSystemException`. The pre-fix gate classified that deadline-budget
exhaustion as instability and left `device-proof.json` at `status=failed` with
null proof fields under `android-emulator-software-tcg-not-physical-device-L3`
(artifacts `moui-sun-android-proof` id `18254003568`,
`sha256:f2c6a0b06159182d05db391d28aa0a02af135d55d38aeb236582d7b830ae552e`,
and `moui-sun-android-device-proof` id `18255096159`,
`sha256:669074c9edb30e1a45eb43a29607743d3d634f497a7a8de038f41b433064bc1f`).
The corrected gate distinguishes deadline-budget exhaustion from concrete
instability: only a completed successful cycle with a live emulator and no
concrete package-service death, `pidof system_server` absence, or Watchdog/
`DeadSystemException` evidence may accept the boundary timeout and proceed to
install; concrete software-TCG system_server death remains an honest `SKIP`.

On PR #129 CI run `52796236387` attempt 1 (head
`7c06dce61e7da353ecc61c9afcf10df957b22f17`, base
`ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc`, Android job `163421952277`,
runner `1000005454`, success `16:53:09Z`-`17:12:23Z`), the corrected stability
gate booted the TCG emulator in `730s` and observed PackageManager `ready` after
`2s` under a `60s` bound. Its first stability cycle logged package probe
status `0` at `4s`, boot probe status `0` at `6s` with `sysBootCompleted=1`, and
`system_server` probe status `0` at `8s` with `pidof=2080`; the next package
probe exhausted the `10s` budget at elapsed `10s` with status `124` and empty
output while the emulator was alive and no `Watchdog` kill or
`DeadSystemException` appeared. The gate accepted that boundary exhaustion
after the completed successful cycle (`elapsed=12s` under a `10s` bound) and
proceeded to install; install finished status `0` after `47s` under a `537s`
bound, Activity report `passed`, baseline/presented/PixelCopy checksums all
`2412021406753178770`, PixelCopy readback `96x64`,
`surfacePresentationStatus=0`, `textStatus=0` with `width=18`,
`ascent=12.9883`, `descent=3.418`, `height=18.5801`. Artifacts were
`moui-sun-android-proof` id `18261138513`,
`sha256:3438a7e37b06b201a883441e8ed27789af6c675e1a3c55404b77370c5c9a3717`,
and `moui-sun-android-device-proof` id `18261138518`,
`sha256:76e9e2b9454afe0de18b2716ae11b678dae3bc426611648107ab7a3b3dbaae1d`.
The extracted `device-proof.json` (SHA-256
`fcb772ddaec3190c832b12d513ca696184d006ac3f9f08aca9648289e05a42a3`) has status
`passed` under `android-emulator-software-tcg-not-physical-device-L3` and was
validated by `scripts/android/check-device-proof.mjs` with exit `0`. That run's
iOS job `163421952208` failed repo-owned (runner `1000005473`, failure
`17:06:16Z`-`17:06:36Z`) because the installer post-check
`moon version --all | grep -Fq "$version"` closed the pipe and `moon` panicked
with `failed printing to stdout: Broken pipe (os error 32)` under `set -o
pipefail`; the installer now captures output instead of closing stdout early
and has a deterministic regression test. The overall run was not six-green.
Even this passed TCG report is CPU-rendered software-emulator evidence, not
physical Android L3, physical GPU behavior, GLES runtime evidence,
hardware-GPU timing, or per-capability parity.

On the fresh rebased PR #129 CI run `52817402996` attempt 1 (run number `435`,
base `a6fd6365f58e8757d1c36609296fe7146161245e`, head
`feec6823a33d874842edee175ba863ac826137ac`, created
`2026-12-30T18:52:34Z`, completed failure `2026-12-30T19:09:33Z`), the PR
test-merge commit `10ba6b472c47a03840e0a15b4f22064606589c67` exercised PR #135's
macOS cleanup-by-identity fix together with the rebased PR #129 diff. Linux job
`163494231170` (runner `1000005570`) succeeded `18:52:37Z`-`18:57:13Z`; its
step 7 `Test MoonBit installer pipeline safety` succeeded
`18:53:41Z`-`18:53:42Z`, exercising the MoonBit installer output-drain fix
`b0a22147db741b15e36ddf5e5262452ae6dba032`. HarmonyOS job `163494231314`
(runner `1000005571`) succeeded `18:52:37Z`-`18:53:49Z`; Windows job
`163494231279` (runner `1000005572`) succeeded `18:52:39Z`-`18:57:32Z`. macOS
job `163494231271` (runner `1000005577`) succeeded
`18:58:52Z`-`19:01:31Z`; step 24 succeeded
`19:00:43Z`-`19:00:50Z` through an accepted honest `appkit-init` `SKIP`
(`status=skipped`, checksum and observation null; raw cleanup had
`firstResponderCleared=true`, `cleanupComplete=true`, and
`leakedProcesses=0`) in artifact `moui-sun-macos-ime-evidence` id
`18267994252`,
`sha256:86df15107e8108a00f9f06fbfd4f484a55b24dda18a5f75b92d21d26fcc4f510`.
This accepted `SKIP` confirms the cleanup fix but is not a macOS runtime
composition pass.
Android job `163494231356` (runner `1000005569`) succeeded
`18:52:38Z`-`19:09:32Z`; step 19 `Run the managed Android emulator proof`
succeeded `18:57:06Z`-`19:09:23Z`, and step 20 `Require an honest passed
emulator proof or explicit SKIP` succeeded `19:09:23Z`-`19:09:24Z`. The
software-TCG emulator booted in `580s`; PackageManager readiness reported
`ready` after `7s` under a `60s` bound. The stability cycle logged package
probe status `0` at `4s`, boot probe status `0` at `5s` with
`sysBootCompleted=1`, and `system_server` probe status `0` at `6s` with
`pidof=630`; the next package probe exhausted the `10s` gate budget at
elapsed `10s` with status `124` and empty output, and the gate accepted
completed-cycle deadline exhaustion after `12s` under the `10s` bound before
install. Install finished status `0` after `100s` under a `684s` bound.
Activity report `passed`, baseline/presented/PixelCopy checksums all
`2412021406753178770`, PixelCopy readback `96x64`,
`surfacePresentationStatus=0`, `textStatus=0`, and text metrics had
`width=18`, `ascent=12.9883`, `descent=3.418`, and `height=18.5801` under
`android-emulator-software-tcg-not-physical-device-L3`. Fresh artifacts were
`moui-sun-android-proof` id `18269322316`,
`sha256:f7cbbab82771dfb98dc4ccd02ea3ce267a74c3ea998e444e9f7d01e7f85e5706`,
and `moui-sun-android-device-proof` id `18268374459`,
`sha256:74d456e7ef5a4f41bae31857ba20f3113037e1ccaf713f5505b5260550316a38`;
the extracted `device-proof.json` (SHA-256
`52a930ad841206bcd1eb905c4d8185ddc2470dc29183a7de7faf3c100037030b`)
validated with `status=passed` by `scripts/android/check-device-proof.mjs`.
Only iOS job `163494230682` failed, as an Apple queue cancellation with
runner ID `0`, empty runner name, zero steps, and `18:52:35Z`-`19:07:36Z`; it
was not repo-owned and was not rerun. All five repo-owned jobs passed, so the
run had no repo-owned failure but was not six-green. Even this fresh bounded
TCG report is software-emulator evidence, not physical-device L3, hardware
GPU, Android runtime parity, timing, gate-pass, or superiority evidence.

`device-proof.json` records `accelerationMode` (`kvm`, `tcg-software`, or
`unknown`), `accelerationFlag`, `accelerationEnv` (`none` or
`ANDROID_I_WANT_MY_TCG=yes`), `accelerationReason`, `packageServiceStatus`,
`packageServiceWaitSeconds`, and `packageServiceWaitBoundSeconds`.
KVM-accelerated runs keep boundary
`emulator-route-level-not-physical-device-L3`; software TCG runs use
`android-emulator-software-tcg-not-physical-device-L3`. No KVM absence or
permission failure is a pre-launch skip. The runner writes an explicit `SKIP:`
with `accelerationMode=`, `accelerationFlag=`, `accelerationEnv=`, exact
`deadline=<seconds>s`, and `elapsed=<seconds>s` and exits zero only for
concrete prerequisites or bounded
timeouts (missing Node.js/SDK/`avdmanager`, uninstallable emulator/platform
tools/image, AVD or APK creation failure, immediate emulator exit or unsupported
acceleration, expired boot deadline, or packageService unavailable within the
bounded interval after a completed boot). An expired outer deadline after boot
remains a failure. Post-boot skips record `bootStatus: "completed"`,
`sysBootCompleted: "1"`, `packageServiceStatus: "unavailable"`, measured
`packageServiceWaitSeconds` and `packageServiceWaitBoundSeconds`, null
checksums/readback/text fields, boot/package provenance tokens, and the existing
software-TCG boundary. PackageManager readiness expiry is one skip class; the
other is concrete post-readiness software-TCG `system_server` death with
package-service failure (`Can't find service: package` or `Failure calling
service package: Broken pipe`) or empty `pidof system_server` while the
emulator remained alive, plus logcat `Watchdog` kill or `DeadSystemException`
evidence and the bounded stability/install stage seconds. That instability skip
requires `accelerationMode=tcg-software`, `accelerationFlag=-accel off` or
`-no-accel`, `accelerationEnv=ANDROID_I_WANT_MY_TCG=yes`, and is never allowed
for KVM runs. Install-stage skips require concrete package-service death and
reject unrelated `INSTALL_FAILED_*`, permission/space, APK, Activity,
presentation, checksum, readback, or `android.text` failures. Every genuine
post-readiness install, Activity, presentation, `android.text`, PixelCopy
readback, checksum, or missing `MOUI_ANDROID_PROOF` report failure remains
`failed` and exits nonzero. Deadline-budget exhaustion in the stability gate is
not a skip: after a completed successful cycle without concrete death evidence
it accepts that cycle and proceeds to install, while a pre-deadline timeout,
a timeout without a completed cycle, emulator exit, KVM instability, or
concrete system_server death follows the failure or concrete-TCG-skip path
described above. A passing report
requires booted `sysBootCompleted` `"1"`, `packageServiceStatus: "ready"` with a
bounded wait at most `60s`, all baseline/presented/PixelCopy checksums to equal
`2412021406753178770`, `surfacePresentationStatus` `0`, `textStatus` `0`, and
concrete positive text metrics, plus emulator/adb versions. The CI gate accepts
only validator-clean passed reports or honest explicit `SKIP`s; failed reports
and mismatches exit nonzero. Even a passing TCG report is CPU-rendered
software-emulator evidence, not physical Android L3, physical GPU behavior, GLES
runtime evidence, hardware-GPU timing, or per-capability parity.

## Bounded Android accessibility provider observation

`moui_sun_renderer/accessibility/android` wraps the shared accessibility host
engine for the Android platform. Its `host.mbt` uses the same revisioned bridge
contract as the desktop and iOS packages; `native/android_accessibility.c` is
compiled by `scripts/android/build.sh` for `arm64-v8a` and `x86_64`, while
`native/sun_android_accessibility_unavailable.c` keeps non-Android builds
linkable with typed unavailable fields. The NDK shim exposes the shared-engine
nodes to `scripts/android/harness/SunAccessibilityNodeProvider.java`, a real
Android `AccessibilityNodeProvider` attached through a real
`View.AccessibilityDelegate`. Its `createAccessibilityNodeInfo` returns real
`AccessibilityNodeInfo` objects for the engine snapshot (labels, bounds,
enabled/visible/focused/selected/checked states, child ordering, focus, and
values), and `performAction` routes only Press/Click (`16`),
Focus/AccessibilityFocus (`64`), and SetValue/SetText (`2097152`) into the
shared engine action queue. Unsupported, disabled, stale, or missing-value
actions fail closed and never fabricate a provider success.
Android API 35 `AccessibilityNodeInfo` exposes no busy-state getter or setter,
so the shared engine's busy state is represented as unsupported
(`busyStateSupported: false`, `busyState: null`) instead of fabricated state.

`DeviceProofActivity` performs two independent fresh-View in-process passes
under process-wide `AtomicBoolean` guards, emitting one raw line per pass
(`MOUI_ANDROID_A11Y_RAW_1`, `MOUI_ANDROID_A11Y_RAW_2`) and one final line
(`MOUI_ANDROID_A11Y_PROOF`) in the filtered log artifacts. The render tag `MOUI_ANDROID_PROOF` remains
distinct, process-guarded, and exactly-one with unchanged
`2412021406753178770` checksums, 96x64 readback, and status `0` text contract.
Announcement and focus calls are recorded as posted/attempted with delivery
explicitly false; cleanup detaches the delegated View and releases provider and
node state with zero retained objects. `scripts/android/write-accessibility-proof.mjs`
requires byte-identical normalized raw reports, repeat digest and SHA-256
identity, unchanged portable tree, real provider node fields, action queue
delta, posted-only notification attempts, and clean disposal.
`scripts/android/check-accessibility-proof.mjs` accepts only a validator-clean
passed report or an explicit honest emulator/provider-unavailable `SKIP`; it
rejects validation/runtime failures, mismatched repeats, and recursive claims
named `talkback`, `serviceBinding`, `inspector`, `screenReader`,
`physicalDeviceL3`, `mobileAccessibilityParity`, or `accessibilitySupported`.
The passed boundary is
`android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3`.

Raw provider and delivered-events report JSON is transported as bounded
base64 chunks under the same `MOUI_ANDROID_A11Y_*` tag because Android logcat
truncates single log lines near 4 KiB. Each `MOUI_A11Y_XPORT_V1|` frame carries
declared UTF-8 byte length, SHA-256, 1-based chunk index, chunk count, and at
most 1024 base64 characters, bounded to 64 KiB and 128 chunks.
`scripts/android/reassemble-accessibility-logcat.mjs` rebuilds the exact legacy
`TAG: {json}` filtered-log line only after fail-closed validation of chunk
completeness, duplicate/out-of-range indices, canonical base64, declared
length, SHA-256, UTF-8, and JSON-object shape. Missing or malformed transport
drops the report and leaves the writers' failure/SKIP boundaries unchanged;
raw report fields, checksums, provider semantics, and honest SKIP behavior are
not altered by this transport fix.

PR #151 CI run `53003354331` attempt 1 (Android job `164114818145`, head
`8640e62aa6c2465bf5ee1b27de197c948d56e787`) compiled the provider into the
proof APK, launched the Activity, and produced artifacts
`moui-sun-android-device-proof` `18345699071` (sha256
`8b16b49d32ff3732d6c15944e24895f15be88f9640d640a7a1a3bd10a5671538`) and
`moui-sun-android-proof` `18346312315` (sha256
`162db0679476380feb520c0a6393a4b1cb5fb496d342c15935e81cce8bf122aa`), but both
the render proof and the two accessibility passes failed closed after the
relaunch lifecycle fault described above. The resulting report had provider
status `1`, `repeatIdentity=false`, `runtimeObserved=false`, and null
observation; no passed pair, runtime checksum, or repeat identity exists yet.
At the relaunch-corrected head `176ca87f230b4daa1b0b2e795e5a2e6f8bc3c320`,
PR #151 CI run `53020865371` attempt 1 passed all six jobs at 19:16:25Z; Android
job `164173490972` succeeded at 19:16:24Z with all 30 steps green, including
step 19 APK build and step 21 managed emulator proof. Step 21 was an honest
boot-timeout SKIP (`sys.boot_completed=1` not reached within 900s, 901s
elapsed, `tcg-software`), not runtime evidence: device `1642` bytes (sha256
`78e45757db0e309c0d54c4217d9e2c9dbd48df00611bd7794c49b4458021c9ef`) and
accessibility `1380` bytes (sha256
`fb9d190a0d2272fd394bc0a69fb29954825b8efa50ff597eda66299df3012ab9`) are both
`status: skipped`; accessibility has `passes: 0`, `rawReportCount: 0`,
`runtimeObserved: false`, `repeatIdentity: null`, and `observation: null`, while
device checksum/presentation/readback/text fields remain null. Artifact
`moui-sun-android-device-proof` `18353661830` (sha256
`396346378bc4348421210f136c572d9c73662472c0398c75f825437acc57c689`) captures
those SKIP reports, and companion `moui-sun-android-proof` `18353766703`
(sha256 `bb4f7054f97bfe3d7c7a4c319356ba25c294235b09b4304e408a0014a75e833b`)
records build/JVM/APK/GLES passes only. It does not claim TalkBack,
AccessibilityService binding, Accessibility Inspector/XCTest UI automation,
screen-reader delivery, physical-device L3, or full mobile accessibility
parity.

Fresh transport-corrected PR #151 CI run `53223094436` attempt 1 (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, head
`0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63`, pull_request, created
2027-01-02T00:29:28Z, completed `failure` at 00:45:04Z) exercised bounded
base64-chunk raw-report reassembly end to end. The overall run failed only in
macOS job `164818225460`, whose step 29 `Run macOS Sun host smokes` timed out
after 95092 ms in an unrelated drag-smoke step; Linux, Windows, iOS, HarmonyOS,
and Android jobs succeeded. Android job `164818225282` succeeded
00:29:31Z-00:45:03Z with all 31 steps success, including step 19 APK build
(00:35:30Z-00:35:38Z), step 21 managed emulator proof (00:35:38Z-00:44:53Z),
step 22 device gate, step 23 report, and steps 24-26 artifact uploads. The
software-TCG emulator booted in 432s (`sysBootCompleted=1`); `device-proof.json`
(1678 bytes, sha256
`e2bb00fa31a952d1237835307d9813f9df617d319b256e081022c7d9ce2358f1`) passed
with baseline/presented/expected/pixelCopy checksums all `2412021406753178770`,
96x64 readback, `surfacePresentationStatus: 0`, and `textStatus: 0`. The 24
`MOUI_A11Y_XPORT_V1` frames reassembled the 5924-byte raw provider report
intact: both raw reports are byte-identical and parse cleanly (sha256
`7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`), and the
filtered log is 17850 bytes (sha256
`949addad8fd3f47e1553333942b27b987f3ebec5a6274369a01a1461c61e77d8`).
`accessibility-proof.json` (20708 bytes, sha256
`8db4792fb81566fa44fc9939dd5d7bb0c69c2293fe9872e9cf2ad3ce8f9d4b08`) is
`status: passed` with `passes: 2`, `rawReportCount: 2`,
`rawReportsByteIdentical: true`, `repeatDigest: fnv1a64:10227736361887306560`,
`repeatIdentity: true`, `runtimeObserved: true`, non-null observation, and the
unchanged provider boundary. Artifacts: `moui-sun-android-proof` `18436175670`
(2672369 bytes, sha256
`0935d3e63b51eb7a5e8200ec63f6dd806c5ef747a1ad9082cc8f4f46cb289d64`),
`moui-sun-android-device-proof` `18435906585` (429483 bytes, sha256
`36409524e8e5834864e00039426f9c0758ed1aced8503cdc36d7a4da1a12f9df`), and
`moui-sun-android-accessibility-events-evidence` `18436310125` (485585 bytes,
sha256 `452d3cebdf60a563763b4d15ba8c44f59d334f59bb516bfbbd3ffa906bc1a167`);
downloaded ZIP SHA-256 hashes match the API digests. The separate
delivered-events report (2613 bytes, sha256
`2acf6de57681c8e733852933359f5dedee02ce7d7b262da2c96c959740565a83`) is
honest `status: skipped` under
`android-emulator-accessibility-service-delivered-events-not-observed-on-host`
at `skippedStage: service-enable-verification`: 5 bounded enable attempts left
`enabledServices: null`, `accessibilityEnabled: 0`, `settingsVerified: 0`, and
`dumpsysObserved: 0`, while the full log records `AccessibilitySecurityPolicy: Skipping accessibility service com.moui.sun.proof/.SunAccessibilityEventsService: disallowed by AppOps` twice. `eventFacts`, `eventFactsChecksum`, `observation`,
`observationChecksum`, `rawReportCount` (0), `rawReportSha256s`,
`rawReportsByteIdentical`, `repeatDigest`, and `repeatIdentity` are null;
`runtimeObserved: false`; cleanup restored settings/accessibility, removed the
service from dumpsys, and force-stopped the app. No AppOps or permission policy
was bypassed and no callbacks were fabricated; delivered announcement/focus
events remain unobserved and accessibility remains `partial`.

## Host-simulated GLES proof

The GLES proof is the deterministic 64x32 scene used by `tests/gles_smoke`:
clear, filled rect, rounded rect, two-stop linear gradient, and two-stop radial
gradient, plus the current 20-fixture shared pass (16 visual command fixtures,
`shadow`, bounded `draw_image_stretch` and `draw_image_two_stretch`, and the
proof-only RGBA8 texture/composite path, including the shared-contract-only
`affine_rotation_skew_rect` fixture), rendered twice through the system
EGL/GLES route with byte-identical pixels and equal FNV-1a64 checksums when
available.

On the Android CI runner, the host-simulated run is:

```sh
EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 \
  MOUI_GLES_EVIDENCE_BOUNDARY=offscreen-gles-android-host-sim \
  node scripts/run-gles-smoke.mjs
```

It writes `artifacts/gles-smoke/report.json` and records the actual vendor,
renderer, version, and API strings plus the checksum and non-clear pixel count.
Historical merged-main CI run `50534867927` observed the GLES package `12/12`, whitebox
`7/7`, legacy checksum `13094778244054615789` over 860 non-clear pixels, and
all 16 features repeat-identical on the historical tree, under boundary
`offscreen-gles-android-host-sim`. An absent EGL display/loader/context is an
explicit `SKIP:`. Mesa llvmpipe offscreen output on the Linux runner is
legitimate host-simulated runtime evidence, but it is not Android runtime,
emulator, or physical-device proof and it does not promote Android capability
cells. The bounded 1-2 image fixtures are shared-contract coverage only here;
no Android two-image runtime observation is claimed. The 2026-12-31 local
llvmpipe Vulkan/GLES proof is separate Linux host evidence and does not add
Android runtime observation. The NDK build validates the actual Android
cross-compile/link route separately in `build.json`.

## Managed-emulator software-GLES offscreen proof (observed in fresh CI under explicit boundary)

PR #166 adds a bounded Android emulator GLES proof without changing the
existing CPU `DeviceProofActivity`/`device-proof.json` contract or the GLES
algorithm/proof scene/thresholds. `scripts/android/harness/GlesProofActivity.java`
is registered in `AndroidManifest.xml` and launched on the same booted emulator
only after the CPU `device-proof.json` is captured and validated as passed.
`scripts/android/native/device_proof_jni.c` is a thin JNI adapter for the
existing `moui_android_gles_probe_status`, `moui_gles_probe`, and
`moui_android_gles_run_proof`/checksum/non-clear symbols, initializing the
MoonBit runtime once with a shared `pthread_once` guard and deterministic
cleanup. The Activity emits exactly one `MOUI_ANDROID_GLES_PROOF` JSON line with
the canonical schema (`kind: moui-sun-android-gles-proof`, `schemaVersion: 1`,
`status`, `reason`, `probeStatus`, `runStatus`, `glesChecksum`, `nonClearPixels`,
`repeatCount`, `repeatEqual`, `driverInfo`, `accelerationMode`,
`evidenceBoundary`) and the exact boundary
`android-emulator-software-gles-offscreen-not-physical-device-not-hardware-gpu-L3`.
`scripts/android/write-gles-proof.mjs` assembles and validates the tagged line,
and `scripts/android/check-gles-proof.mjs` is the CI fail-closed gate: it accepts
only a validator-clean passed report (`probeStatus=1`, `runStatus=0`, nonzero
checksum, `nonClearPixels>0`, `repeatCount=2`, `repeatEqual=true`, complete
vendor/renderer/version `driverInfo`, exact boundary) or a typed unavailable
`SKIP` (`probeStatus` 2..6 with mapped reason and null proof fields). Ready-context
proof failures 7..13, zero checksum/non-clear, repeat mismatch, missing driver,
unknown status, contradictory reason, duplicate/missing/malformed tagged lines,
and false claim fields fail closed; no expected GLES checksum is hard-coded.

The same-boot runner preserves CPU skip/failure semantics and cleanup: if the
CPU proof skips or fails before boot/launch, GLES is unobserved and no GLES
report is written. Local host validation observed the bounded Node validator/
runner tests (31/31 write/check/acceleration, 19/19 full emulator runner,
55/55 CPU device-proof/check/acceleration), `bash -n`, `moon fmt --check`,
`moon check --target native`, Android host `android_proof` 12/12 with honest
host `SKIP` probe status 3 (no EGL display), GLES `gles_smoke` 23/23 with honest
host `SKIP` (no EGL display), and the Linux host-simulated GLES smoke under its
own non-Android boundary. Local Android SDK/NDK/emulator/JVM tooling is absent,
so no local Android runtime evidence is claimed; fresh CI is the runtime gate.

Fresh PR #166 CI run `53082692185` on head
`bb626a64fe26c300be865d8688691154c46eb82b` (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) completed successfully with all
six jobs green. Android job `164375896521` ran
`2027-01-01T03:32:13Z`-`2027-01-01T03:47:44Z`: the software-TCG emulator booted
in `460s` with `sys.boot_completed=1`, PackageManager was ready after `5s`
under a `60s` bound, and the CPU proof passed with `accelerationMode=tcg-software`
(`-accel off`, `ANDROID_I_WANT_MY_TCG=yes`). The CPU report preserved baseline,
presented, and PixelCopy checksums `2412021406753178770`, PixelCopy readback
`96x64`, `surfacePresentationStatus=0`, `textStatus=0`, and concrete
`android.text` metrics under `android-emulator-software-tcg-not-physical-device-L3`
(`device-proof.json` SHA-256
`ab0dc7747016657343627909aceda7f5d2087f957145df73baa40d09fdaddf82`,
validated `check-device-proof.mjs` exit `0`).

After that validated CPU pass, `GlesProofActivity` was launched on the same
booted emulator (`emulator-5554`) and the single tagged
`MOUI_ANDROID_GLES_PROOF` line was observed at `01-01 03:47:27.570`. The GLES
report is a validator-clean **pass**: `probeStatus=1`, `runStatus=0`,
`glesChecksum="15544606566162315565"`, `nonClearPixels=860`, `repeatCount=2`,
`repeatEqual=true`, and driver info vendor `"Google (Google Inc.)"`, renderer
`"Android Emulator OpenGL ES Translator (Google SwiftShader)"`, version
`"OpenGL ES 3.0 (OpenGL ES 3.0 SwiftShader 4.0.0.1)"` under
`android-emulator-software-gles-offscreen-not-physical-device-not-hardware-gpu-L3`.
The CI gate step accepted that report (`check-gles-proof.mjs` exit `0`).
Artifacts: `moui-sun-android-device-proof` `18379252178`
(`sha256:1cbe55ee354b6db8f104f0ed180c32ddc3dd4827706275b69945e2612dea2671`),
`moui-sun-android-emulator-software-gles-offscreen-proof` `18379566248`
(`sha256:f546de2833bf2a2719994433e1f289fb6486a5d560b545da606e2535be0eb5aa`;
extracted `gles-proof.json` SHA-256
`622229e01b90d13f35d530c1395e730a3a027bb14b05f80dac3a9598164a9807`), and
`moui-sun-android-proof` `18378634166`
(`sha256:18866ca464ca8d3d5ff7ec2841e77c107b6df52d2e2174c657fa7bd73f5c752a`).
Current CI Node checks passed `24/24` GPU smoke validators and `88/88`
device/GLES proof report-gate tests. An earlier run `53080003497` at head
`978493b2` timed out at `900s` before boot and left GLES unobserved; the final
head above observed the bounded emulator software-GLES offscreen pass.

This observation establishes Android emulator software-GLES offscreen proof
only under the exact boundary above. It is not a physical-device L3 result,
not hardware GPU evidence, not Surface/window presentation, not full backend
parity, not timing/presentMs, not a gate pass, and not competitor
parity/superiority or promotion; Android mobile and GPU maturity remain
`partial`.

## Evidence boundary and remaining work

The following cells remain intentionally open:

- Historical merged-main CI run `50534867927` observed the checked-in job pass: both ABI
  artifacts compiled, `1024/1024` host tests passed, the host JVM/JNI proof
  matched the expected checksum, and the 233966-byte x86_64 API-35 proof APK
  built and verified. This is compile/APK plus host-JVM evidence, not an
  Android runtime proof.
- The NDK build compiles/links `sun_gles.c` for `arm64-v8a` and `x86_64`
  against system `libEGL`/`libGLESv2`; this is compile/link evidence only.
- The GLES smoke runs on the Linux Android runner as host simulation labeled
  `offscreen-gles-android-host-sim`; Mesa llvmpipe/offscreen output is allowed
  as host-simulated evidence but is not an Android runtime or physical-device
  proof.
- The managed-emulator harness and runner are checked in, but historical merged-main CI run
  `50534867927` emitted an explicit KVM-permission `SKIP` before boot. No
  managed-emulator presentation/readback/text result exists for that historical
  run. The current runner makes a bounded TCG attempt instead of skipping
  pre-launch on KVM-inaccessible hosts; PR #123 CI run `52742746849` booted in
  `586s` and reached PackageManager readiness in `6s`, but its TCG
  `system_server` was killed by `Watchdog` before install. PR #129 CI run
  `52781432013` booted in `581s`, reached PackageManager readiness in `1s`, and
  completed one pre-install stability cycle before the next package probe
  exhausted its `10s` deadline budget with status `124` and empty output; no
  Watchdog/`DeadSystemException` death evidence appeared, and the pre-fix gate
  misclassified that boundary timeout as instability. The corrected gate
  accepts only boundary exhaustion after a completed cycle with no concrete
  death evidence and proceeds to install. PR #129 CI run `52796236387` booted the
  TCG emulator in `730s`, observed PackageManager ready after `2s` under a `60s`
  bound, accepted the completed-cycle `10s` boundary exhaustion, and recorded
  `device-proof.json` status `passed` with Activity `passed`, baseline/
  presented/PixelCopy checksums all `2412021406753178770`, `PixelCopy` readback
  `96x64`, `surfacePresentationStatus=0`, `textStatus=0`, and concrete text
  metrics under `android-emulator-software-tcg-not-physical-device-L3`; its
  Android job was success but the same run failed repo-owned on the iOS MoonBit
  installer pipeline, so no six-green claim is made. Fresh PR #129 CI run
  `52817402996` attempt 1 then booted the software-TCG emulator in `580s`,
  recorded a bounded `passed` report with fresh artifacts `18269322316` and
  `18268374459`, and passed all five repo-owned jobs; macOS step 24 remained
  an accepted honest `appkit-init` `SKIP` (not runtime composition) and iOS
  job `163494230682` was cancelled in the Apple queue with runner `0` and zero
  steps, so the overall run was not six-green and no six-green claim is made.
- The 17 parity capability cells remain `unknown` with `gap-android`. The
  shared smoke scene is route evidence, not per-capability text, image,
  blending, filter, or native-swapchain evidence.
- The bounded managed-emulator software-GLES offscreen proof path is checked in
  (`GlesProofActivity`, JNI adapter, same-boot runner, writer/validator/gate,
  Node tests) under
  `android-emulator-software-gles-offscreen-not-physical-device-not-hardware-gpu-L3`.
  Fresh PR #166 CI run `53082692185` observed the Android emulator
  software-GLES offscreen pass with SwiftShader driver data, checksum
  `15544606566162315565`, `860` non-clear pixels, and repeat-identical rendering
  after the CPU proof passed; physical-device L3, hardware GPU, Surface/window
  presentation, full parity, timing/presentMs, gate-pass, or superiority
  remain unclaimed.
- HarmonyOS remains a source-only `partial` route: historical merged-main CI observed host checks
  `9/9` twice, but the OHOS build skipped (`OHOS_NDK_HOME` unset); its OHOS
  presentation and ArkUI text behavior are still unobserved.

CI installs the NDK and runs the Android host/proof tests, the GLES package host
tests, the NDK build, the host-simulated GLES smoke with boundary
`offscreen-gles-android-host-sim`, and the JVM proof, then builds the proof APK
and runs the managed-emulator proof with a bounded timeout. Historical merged-main CI run
`50534867927` observed `1024/1024` host tests, GLES package `12/12`, whitebox
`7/7`, built/verified the APK, and wrote an explicit device-proof `SKIP` report
because `/dev/kvm` was inaccessible to the runner under the old KVM-only logic.
The Android job timeout is `75` minutes and the emulator proof step timeout is
`30` minutes; PR #116 CI run `52689959109` (Android job `163064107846`)
completed within those bounds after the checked-in runner made the bounded TCG
attempt and recorded `skipped` / `bootStatus=timeout` at `901s` under the `900s`
deadline, with no booted presentation, PixelCopy, or `android.text` evidence.
PR #123 CI run `52742746849` attempt 1 (Android job `163239805429`, runner
`1000005148`) then booted the TCG emulator in `586s`, observed PackageManager
ready at `6s` under the `60s` bound, but the `system_server` Watchdog kill and
install `Can't find service: package` failure left `device-proof.json` at
`status=failed` with null proof fields; its artifacts were
`moui-sun-android-proof` `18237019538` and `moui-sun-android-device-proof`
`18237897660`. PR #129 CI run `52781432013` attempt 1 (Android job
`163371058725`, runner `1000005311`) booted the TCG emulator in `581s`,
observed PackageManager ready at `1s` under the `60s` bound, completed a first
stability cycle with `sysBootCompleted=1` and `pidof system_server` `615`, and
then timed out on the next package probe at the `10s`/`10s` gate budget with
status `124` and empty output while the emulator was alive and no Watchdog
kill/`DeadSystemException` appeared; the pre-fix gate misclassified it as
failed, leaving `status=failed` with null proof fields and artifacts
`moui-sun-android-proof` `18254003568` and `moui-sun-android-device-proof`
`18255096159`. PR #129 CI run `52796236387` attempt 1 (Android job
`163421952277`, runner `1000005454`, success `16:53:09Z`-`17:12:23Z`) then
booted the TCG emulator in `730s`, observed PackageManager ready at `2s` under
the `60s` bound, completed a first stability cycle with `sysBootCompleted=1`
and `pidof system_server` `2080`, and accepted the next probe's `10s` boundary
exhaustion after that completed cycle with no concrete death evidence; install
finished status `0` after `47s` under a `537s` bound, Activity report
`passed`, and baseline/presented/PixelCopy checksums matched
`2412021406753178770` with PixelCopy readback `96x64`, `textStatus=0`, and text
metrics `width=18`, `ascent=12.9883`, `descent=3.418`, `height=18.5801`.
Artifacts were `moui-sun-android-proof` `18261138513`
(`sha256:3438a7e37b06b201a883441e8ed27789af6c675e1a3c55404b77370c5c9a3717`) and
`moui-sun-android-device-proof` `18261138518`
(`sha256:76e9e2b9454afe0de18b2716ae11b678dae3bc426611648107ab7a3b3dbaae1d`);
extracted `device-proof.json` SHA-256
`fcb772ddaec3190c832b12d513ca696184d006ac3f9f08aca9648289e05a42a3` validated
with exit `0` and status `passed` under
`android-emulator-software-tcg-not-physical-device-L3`. The overall run failed
on the iOS MoonBit installer post-check pipe panic, so it is not six-green.
On the fresh rebased PR #129 CI run `52817402996` attempt 1 (base
`a6fd6365f58e8757d1c36609296fe7146161245e`, head
`feec6823a33d874842edee175ba863ac826137ac` at that run, PR test-merge commit
`10ba6b472c47a03840e0a15b4f22064606589c67`), Linux job `163494231170`
succeeded `18:52:37Z`-`18:57:13Z`, with step 7
`Test MoonBit installer pipeline safety` succeeding
`18:53:41Z`-`18:53:42Z` and exercising the installer output-drain fix
`b0a2214`; HarmonyOS job `163494231314` succeeded
`18:52:37Z`-`18:53:49Z`; Windows job `163494231279` succeeded
`18:52:39Z`-`18:57:32Z`; macOS job `163494231271` succeeded
`18:58:52Z`-`19:01:31Z`, with step 24 `19:00:43Z`-`19:00:50Z` accepting an
honest `appkit-init` `SKIP` in artifact `18267994252` and not providing
runtime composition evidence; Android job `163494231356` succeeded
`18:52:38Z`-`19:09:32Z`, with step 19 `18:57:06Z`-`19:09:23Z` booting the
software-TCG emulator in `580s`, observing PackageManager ready after `7s`
under a `60s` bound, matching all baseline/presented/PixelCopy checksums
`2412021406753178770`, PixelCopy readback `96x64`, `textStatus=0`, and fresh
artifacts `moui-sun-android-proof` `18269322316`
(`sha256:f7cbbab82771dfb98dc4ccd02ea3ce267a74c3ea998e444e9f7d01e7f85e5706`)
and `moui-sun-android-device-proof` `18268374459`
(`sha256:74d456e7ef5a4f41bae31857ba20f3113037e1ccaf713f5505b5260550316a38`);
extracted `device-proof.json` SHA-256
`52a930ad841206bcd1eb905c4d8185ddc2470dc29183a7de7faf3c100037030b`
validated with exit `0` and status `passed` under
`android-emulator-software-tcg-not-physical-device-L3`. Only iOS job
`163494230682` was cancelled in the Apple queue (`18:52:35Z`-`19:07:36Z`,
runner ID `0`, zero steps); all five repo-owned jobs passed, so the run had no
repo-owned failure but was not six-green.
Fresh PR #166 CI run `53082692185` on head
`bb626a64fe26c300be865d8688691154c46eb82b` (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) completed successfully with all six
jobs green. Its Android job `164375896521`
(`2027-01-01T03:32:13Z`-`2027-01-01T03:47:44Z`) booted the software-TCG
emulator in `460s`, passed the CPU proof with checksum `2412021406753178770`
and PixelCopy/text checks, then observed the `MOUI_ANDROID_GLES_PROOF` line on
the same booted instance. The validated GLES report is a bounded emulator
software-GLES offscreen pass with `probeStatus=1`, `runStatus=0`, checksum
`15544606566162315565`, `860` non-clear pixels, repeat count `2`/equal `true`,
and SwiftShader driver info; fresh artifacts `moui-sun-android-device-proof`
`18379252178`, `moui-sun-android-emulator-software-gles-offscreen-proof`
`18379566248`, and `moui-sun-android-proof` `18378634166` are recorded above.
This observation does not claim physical-device L3, hardware GPU, Surface/window
presentation, full Android parity, timing/presentMs, gate-pass, competitor
parity/superiority, or promotion. Android and GPU maturity remain `partial`.
