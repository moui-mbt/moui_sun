# Android host route

This directory is the checked-in Android NDK route for the shared Sun CPU
renderer, its internal GLES compile/link path, the bounded Android
accessibility provider bridge, and their proof entry points.

## Requirements

| Input | Value |
|---|---|
| Host | Linux CI (or a Linux/macOS host with the matching NDK prebuilt) |
| NDK | Android NDK 26.3.11579264 (r26d) or a compatible NDK |
| API | `ANDROID_API=28` by default |
| ABIs | `arm64-v8a` and `x86_64` by default |
| MoonBit | the repository's `.moonbit-toolchain` |
| JVM proof | JDK 17+ for `run-jvm-proof.sh`; Android text still requires an Android runtime |
| Managed emulator proof | Android SDK build-tools/platforms, emulator package, x86_64 system image, JDK 17+, Node.js; readable/writable `/dev/kvm` selects KVM acceleration, otherwise the runner attempts bounded software TCG CPU emulation with `ANDROID_I_WANT_MY_TCG=yes` |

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
   `moui_sun/gpu/gles/native/sun_gles.c`, plus the shared accessibility engine
   (`moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.c`
   and `accessibility_engine_ffi.c`) and the Android-only
   `moui_sun_renderer/accessibility/android/native/android_accessibility.c`
   provider shim;
5. compiles the native-stub C sources required by the generated proof C
   (`moui_sun/graphics/gradient_kernel.c`, which defines
   `moui_sun_gradient_kernel_try`, and
   `moui_sun/graphics/composite_kernel.c`, which defines
   `moui_sun_composite_kernel_try`, plus the shared accessibility engine
   sources) into each ABI object directory, so the wildcard object link below
   includes them; `run-jvm-proof.sh` uses the host compiler and compiles the
   portable `sun_android_accessibility_unavailable.c` fallback instead of the
   Android-only provider shim;
6. links `libmoui_sun_android_proof-arm64-v8a.so` and
   `libmoui_sun_android_proof-x86_64.so` with NDK system `-lEGL -lGLESv2`, and
   verifies the exported GLES symbols. Native-stub sources are compiled and
   linked by these manual proof scripts because `moon build` to generated C
   does not link them; the build also verifies the shared engine and provider
   JNI/provider symbols, and a missing stub fails the `-Wl,--no-undefined`
   link.
   This is compile/link evidence only — real NDK CI must still confirm the
   Android link/build before any device or runtime claim.

Generated evidence is written under `artifacts/android/`:

- `build.json` records `passed`, `skipped`, or `failed`, the NDK version, API,
  ABIs, artifact paths, SHA-256 digests, the evidence boundary, and the GLES
  compile/link route (`gles.status`, `gles.compiled`, `gles.linked`,
  `gles.libraries`, `gles.abis`, and per-artifact `gles.sunGlesObject` and
  `symbols`), and the accessibility bridge compile/link route
  (`accessibility.status`, `accessibility.compiled`, `accessibility.linked`,
  `accessibility.engineSources`, `accessibility.shimSource`, and per-artifact
  `accessibility.symbols`);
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
an explicit `skipped` report. The host proof compiles the shared accessibility
engine and the portable Android accessibility fallback so the generated proof
C links; that fallback reports a typed unavailable provider seam and never
claims a runtime observation.

## Managed Android emulator proof

The checked-in emulator harness runs the shared Sun CPU proof on a real Android
runtime, records the selected acceleration mode and flag, and labels evidence
honestly. KVM-accelerated runs use boundary
`emulator-route-level-not-physical-device-L3`; software-emulation TCG runs use
`android-emulator-software-tcg-not-physical-device-L3`.

```sh
bash scripts/android/build-proof-apk.sh
bash scripts/android/run-emulator-proof.sh
node scripts/android/check-device-proof.mjs artifacts/android/device-proof.json
node scripts/android/check-accessibility-proof.mjs artifacts/android/accessibility-proof.json
node scripts/android/check-accessibility-events-proof.mjs artifacts/android/accessibility-events-proof.json
```

- `harness/DeviceProofActivity.java` creates a programmatic 96x64
  `SurfaceView` with no XML or resource dependency, waits for
  `SurfaceHolder.surfaceCreated` and `surfaceChanged`, and invokes the native
  proof on a background thread. Proof start and report emission use process-wide
  static `AtomicBoolean` compare-and-set guards, so a recreated Activity
  instance in the same process cannot execute another proof or emit another
  `MOUI_ANDROID_PROOF` line. The manifest declares
  `keyboard|keyboardHidden|navigation|orientation|screenLayout|screenSize|smallestScreenSize|uiMode|density|fontScale|locale|layoutDirection|mcc|mnc|touchscreen|colorMode|fontWeightAdjustment|grammaticalGender`
  in `android:configChanges`, so these configuration changes do not relaunch
  `DeviceProofActivity`. Per-Activity `activeSurface` and
  `surfaceDestroyedDuringProof` state resets on `onCreate`/`surfaceCreated`/
  `surfaceChanged`; a destroyed/recreated/detached Surface or detached host View
  fails closed while preserving the primary failure stage. A failed proof
  remains an explicit failed report (or no report, which fails the runner)
  rather than a fabricated pass.
- `harness/SunAccessibilityNodeProvider.java` extends the real Android
  `AccessibilityNodeProvider`, attaches it through a real
  `View.AccessibilityDelegate`, and returns real `AccessibilityNodeInfo`
  objects backed by the shared engine snapshot. Supported Android actions are
  Click (`16`), AccessibilityFocus (`64`), and SetText (`2097152`); unsupported
  actions, disabled nodes, stale revisions, and missing SetText values fail
  closed through the shared engine without fabricating success. Announcement
  and focus calls use real View methods and record attempts only
  (`deliveryClaimed: false`). Two sequential in-process passes on distinct
  fresh invisible Views emit `MOUI_ANDROID_A11Y_RAW_1`,
  `MOUI_ANDROID_A11Y_RAW_2`, and `MOUI_ANDROID_A11Y_PROOF`; process-wide guards
  prevent Activity recreation from duplicating them. The render proof remains
  the separate exactly-one `MOUI_ANDROID_PROOF` line. Provider status `1`
  failures preserve the first setup or post-observation stage (for example
  `publish`, `attach_view`, `stats.*`, `action_queue`, or `portable_tree`) and
  include the concrete rejection/observed value; Java failure reasons include
  the raw provider report rather than collapsing to a generic provider status.
- `harness/SunAccessibilityEventsService.java` extends the real Android
  `AccessibilityService` and is declared exported with
  `android.permission.BIND_ACCESSIBILITY_SERVICE`,
  `android.accessibilityservice.AccessibilityService`, and
  `res/xml/accessibility_service_config.xml` (announcement plus
  accessibility-focus event types, `feedbackGeneric`,
  `flagReportViewIds`, timeout `100` ms). It records
  real `onAccessibilityEvent` callbacks (event type/name, text, content
  description, package name, class name, event time, ordering, callback
  errors) in bounded synchronized state capped at 64 retained records; it
  does not implement TalkBack or claim screen-reader delivery.
- `harness/SunAccessibilityEventsProofActivity.java` posts one announcement
  through `View.announceForAccessibility` and one focus event through
  `View.sendAccessibilityEvent(TYPE_VIEW_ACCESSIBILITY_FOCUSED)` on visible
  source Views, waits with explicit bounded registration/pump/delivery
  timeouts (`10s` each), checks `AccessibilityManager` installed/enabled
  service facts and the service snapshot, then emits exactly one tagged raw
  report (`MOUI_ANDROID_A11Y_EVENTS_RAW_1` or `RAW_2`) before detaching the
  posted Views and clearing retained records. Missing service registration
  or absent callbacks emit an honest SKIP with null observation/checksum/event
  facts; wrong payload/provenance/order/counts, callback errors, overflow, or
  retained cleanup fail closed.
- The delivered-events phase of `run-emulator-proof.sh` enables the harness
  service through the emulator's real secure settings
  (`enabled_accessibility_services`, `accessibility_enabled=1`), verifies
  the settings and `dumpsys accessibility` registration within five bounded
  checks, runs two independent observation launches, then restores settings,
  checks service removal and force-stops the app. Unreadable/rejected secure
  settings, unverifiable enablement, launch failure, absent callbacks, or a
  timeout produce an explicit honest SKIP with null runtime facts; retained
  settings or cleanup state fail the run with exit `1`.
- `write-accessibility-events-proof.mjs` assembles
  `artifacts/android/accessibility-events-proof.json` from runner metadata and
  the two raw reports; `check-accessibility-events-proof.mjs` rejects
  malformed, null, missing, wrong-count, callback-error, overflow,
  non-repeat-identical, unexpected-provenance, forbidden-claim, and cleanup
  evidence. The pass boundary is
  `android-emulator-accessibility-service-delivered-announcement-focus-events-not-talkback-not-inspector-not-physical-device-L3`;
  the honest SKIP boundary is
  `android-emulator-accessibility-service-delivered-events-not-observed-on-host`.
  Accessibility remains `partial`; a pass does not claim TalkBack, an
  inspector, physical-device L3, hardware GPU, timing/`presentMs`, quiet-host,
  gate pass, competitor parity/superiority, promotion, or release approval.
- The provider and delivered-events Activities emit raw report JSON through
  bounded base64 chunks under the same `MOUI_ANDROID_A11Y_*` tag used by the
  legacy single-line capture. Each `MOUI_A11Y_XPORT_V1|` frame carries declared
  UTF-8 byte length, SHA-256, 1-based chunk index, chunk count, and at most
  1024 base64 characters, bounded to 64 KiB and 128 chunks. The runner invokes
  `reassemble-accessibility-logcat.mjs` before the writers; it rebuilds the
  exact legacy `TAG: {json}` filtered-log line only after validating chunk
  completeness, duplicate/out-of-range indices, canonical base64, declared
  length, SHA-256, UTF-8, and JSON-object shape. Missing or malformed transport
  drops the report and leaves writer fail-closed behavior intact; raw report
  fields, checksums, provider semantics, boundaries, and honest SKIP behavior
  are unchanged.
- `native/device_proof_jni.c` is a thin wrapper over the existing
  `moui_android_proof_run_surface`, `moui_android_proof_checksum`,
  `moui_android_proof_baseline`, `moui_android_proof_text_check`, and
  `android_host.c` bridge. It passes the real `android.view.Surface` jobject
  as `source_handle` with surface kind 0 and exposes concrete `android.text`
  face metrics and UTF-32 measurement to Java.
- Presentation goes through `ANativeWindow_lock`/`unlockAndPost` in the
  existing bridge. The Activity reads the presented surface back with
  `PixelCopy.request`, converts the Bitmap to canonical RGBA bytes, and computes
  FNV-1a64 using the same constants as the native reference.
- `build-proof-apk.sh` uses only installed SDK/JDK tools (`javac`, `aapt2`,
  `d8`, `jar`, `zipalign`, `apksigner`) and reports exact tool paths and
  versions. Missing JDK, SDK, build-tools, or native library tooling writes an
  explicit `skipped` APK report; a present toolchain whose build fails is a
  failure.
- `run-emulator-proof.sh` sources `scripts/android/acceleration.sh`, probes
  `/dev/kvm` readability/writability, and selects `kvm` (`-accel auto`, boot
  deadline `180s`) when usable or `tcg-software` (`-accel off`, boot deadline
  `900s`, with `ANDROID_I_WANT_MY_TCG=yes` exported before emulator launch)
  otherwise. `ANDROID_BOOT_TIMEOUT` overrides are capped by mode;
  `ANDROID_PROOF_TIMEOUT` defaults to `90s` and is capped at `90s`; the outer
  `ANDROID_SCRIPT_TIMEOUT` watchdog defaults to boot + proof + `300s` and is
  capped at `1740s`; `ANDROID_PACKAGE_READINESS_TIMEOUT` defaults to `60s` and
  is capped at `60s`; `ANDROID_STABILITY_TIMEOUT` defaults to `15s` and is
  capped at `15s`. If the installed emulator rejects `-accel off`, the runner
  retries once with `-no-accel` and records the exact flag used.
- The runner installs the emulator package and
  `system-images;android-35;google_apis;x86_64` when missing, creates a fresh
  headless AVD, boots with
  `-no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect`,
  waits for `sys.boot_completed=1`, then polls `cmd package list packages` for
  a bounded interval (also limited by the outer deadline) until the
  PackageManager service is ready. After readiness it runs a bounded
  pre-install stability gate that checks emulator PID liveness and repeatedly
  probes `cmd package list packages`, `sys.boot_completed=1`, and
  `pidof system_server`; each probe timeout and the gate deadline are bounded
  by the remaining outer script budget. A completed successful probe cycle
  establishes PackageManager readiness, `sys.boot_completed=1`, and a live
  `system_server`; if a later probe only exhausts the stability deadline budget
  with the emulator still alive and no concrete package-service death,
  `pidof system_server` absence, or Watchdog/`DeadSystemException` evidence,
  the gate accepts that completed cycle and proceeds to install. A timeout
  before the deadline, a timeout without a completed cycle, an emulator exit,
  KVM instability, or concrete system_server death fails or follows the
  concrete software-TCG instability-skip path below. Only after the gate
  completes does it run
  a `10s`-bounded uninstall, an install bounded by the remaining script budget,
  and Activity start, passing `--es accelerationMode "$ACCELERATION_MODE"` and
  capturing the single `MOUI_ANDROID_PROOF` logcat line into
  `artifacts/android/device-proof.json` and reassembling the filtered
  accessibility chunk transport into `artifacts/android/accessibility-proof.json`.
- The exit trap runs a `10s`-bounded `adb emu kill`, polls, then
  `SIGTERM`/`SIGKILL`s the
  emulator PID so timed-out runs leave no orphan; the outer-deadline watchdog
  triggers the same cleanup.
- Missing or inaccessible `/dev/kvm` is never a pre-launch skip. The runner
  writes `status: "skipped"` with a concrete `SKIP:` reason and exits zero only
  for concrete prerequisites or timeouts: unavailable Node.js or SDK tooling,
  an emulator/package/system-image that cannot be installed, unavailable
  `avdmanager`, AVD or proof-APK creation failure, an emulator that exits
  immediately or reports acceleration unsupported, or an expired bounded
  boot deadline. Once the emulator boots, an expired outer deadline, failed
  install, Activity start, presentation, checksum mismatch, missing readback
  or `MOUI_ANDROID_PROOF` report, or failed `android.text` check writes
  `status: "failed"` and exits nonzero. Post-boot honest skips are limited to
  PackageManager readiness and concrete software-TCG `system_server` death.
  PackageManager readiness records `bootStatus: "completed"`,
  `sysBootCompleted: "1"`, `packageServiceStatus: "unavailable"`, measured
  `packageServiceWaitSeconds` and bounded `packageServiceWaitBoundSeconds`
  after the readiness bound expires. Post-readiness instability skips require
  software-TCG mode/flag/env, a live emulator, concrete package-service death
  (`Can't find service: package` or `Failure calling service package:
  Broken pipe`) or empty `pidof system_server` while the emulator remained
  alive, and logcat `Watchdog` kill or `DeadSystemException` evidence. An
  install-stage skip additionally requires package-service death and rejects
  hidden `INSTALL_FAILED_*`, permission/space, APK/missing-file, Activity,
  checksum, presentation, readback, or `android.text` failures. KVM runs and
  genuine failures never use the instability skip. In every skip, checksums,
  readback, Activity, and text proof fields are null.
- `device-proof.json` keeps emulator API/image/ABI, AVD name, boot status and
  duration, `sysBootCompleted`, emulator/adb versions, and adds
  `accelerationMode` (`kvm`, `tcg-software`, or `unknown`), `accelerationFlag`,
  `accelerationEnv` (`none` or `ANDROID_I_WANT_MY_TCG=yes`),
  `accelerationReason`, `packageServiceStatus`, `packageServiceWaitSeconds`,
  and `packageServiceWaitBoundSeconds`. Passing reports require booted
  `sysBootCompleted` `"1"`, `packageServiceStatus: "ready"` with a bounded wait
  at most `60s`, baseline/presented/PixelCopy readback checksums equal to
  `2412021406753178770`, `surfacePresentationStatus` `0`, `textStatus` `0`,
  and concrete positive width/ascent/descent/height metrics. Skipped reasons
  record `accelerationMode=`, `accelerationFlag=`, `accelerationEnv=`, exact
  `deadline=<seconds>s`, and `elapsed=<seconds>s`; package-readiness skips also
  require `packageService unavailable`, `bootStatus=completed`,
  `sysBootCompleted=1`, `bootDurationSeconds=`, `packageServiceStatus=`,
  `packageWaitSeconds=`, and `packageWaitBoundSeconds=` matching the report
  fields. Post-readiness instability skips additionally require `system_server`
  evidence, logcat `Watchdog`/`DeadSystemException`, package-service death or
  emulator-alive `pidof system_server` absence, `stabilityGateBoundSeconds=`
  and `stabilityGateElapsedSeconds=`, plus `installBoundSeconds=` and
  `installElapsedSeconds=` for install-stage skips; `deadline`/`elapsed` must
  match the stage bound. `check-device-proof.mjs` accepts only a
  validator-clean passed report or explicit honest `SKIP` (printed as
  `Android device proof honest SKIP`); failed reports, ready-status completed
  boot skips, KVM instability skips, missing tokens, and mismatched wait/bound
  fields exit nonzero.

Deadline-budget exhaustion during the stability gate is never itself a
post-boot skip. After a full successful cycle, a boundary timeout with no
concrete death evidence accepts the completed cycle and proceeds to install;
it does not synthesize proof fields or establish runtime proof. Concrete
software-TCG `system_server` death remains the only post-readiness instability
skip class. A timeout before the gate deadline, a timeout without a completed
cycle, emulator exit, KVM instability, generic install/Activity/presentation/
checksum/readback/`android.text` failure, or missing `MOUI_ANDROID_PROOF`
report remains `status: "failed"` with a nonzero exit.

PR #151 CI run `53003354331` attempt 1 (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, head
`8640e62aa6c2465bf5ee1b27de197c948d56e787`, Android job `164114818145`,
failed 2026-12-31T17:09:53Z) booted software TCG in 509s, observed
PackageManager ready after 6s, accepted the stability gate after 17s, ran the
uninstall (`DELETE_FAILED_INTERNAL_ERROR`) and incremental install (`Success`
in 126553ms), and launched Activity COLD in 16343ms. The render proof failed
with `surfacePresentationStatus=4`, `presentedChecksum=0`,
`pixelCopyReadbackChecksum=0` (expected `2412021406753178770`), 0x0 readback
(expected 96x64), and `textStatus=0`; both accessibility passes failed with
provider status 1, generic setup/engine text, `repeatIdentity=false`,
`runtimeObserved=false`, and null observation. Artifact
`moui-sun-android-device-proof` `18345699071` (413975 bytes, sha256
`8b16b49d32ff3732d6c15944e24895f15be88f9640d640a7a1a3bd10a5671538`) and
artifact `moui-sun-android-proof` `18346312315` (2504646 bytes, sha256
`162db0679476380feb520c0a6393a4b1cb5fb496d342c15935e81cce8bf122aa`) captured
that failed run. A boot-time configuration-change relaunch destroyed the first
Activity's Surface and views while the process-wide guards kept proof work on
them; the relaunch-safe route above corrects that lifecycle failure.

PR #151 CI run `53020865371` attempt 1 at the corrected head
`176ca87f230b4daa1b0b2e795e5a2e6f8bc3c320` (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) completed success
2026-12-31T19:16:25Z with all six jobs green; Android job `164173490972`
succeeded 18:55:33Z-19:16:24Z with all 30 steps success, including step 19 APK
build 19:00:59Z-19:01:12Z and step 21 managed emulator proof 19:01:12Z-19:16:16Z.
The emulator run timed out before boot after 901s (`sys.boot_completed=1` not
reached within 900s, `accelerationMode=tcg-software`), so it is an honest
boot-timeout SKIP, not a runtime pass. Artifact `moui-sun-android-device-proof`
`18353661830` (383820 bytes, sha256
`396346378bc4348421210f136c572d9c73662472c0398c75f825437acc57c689`, created
19:16:20Z) contains `device-proof.json` (1642 bytes, sha256
`78e45757db0e309c0d54c4217d9e2c9dbd48df00611bd7794c49b4458021c9ef`, status
`skipped`, boot timeout, null checksum/readback/presentation/text fields) and
`accessibility-proof.json` (1380 bytes, sha256
`fb9d190a0d2272fd394bc0a69fb29954825b8efa50ff597eda66299df3012ab9`, status
`skipped`, `passes: 0`, `rawReportCount: 0`, `runtimeObserved: false`,
`repeatIdentity: null`, `observation: null`); `accessibility-proof.logcat-filtered.txt`
is 0 bytes (sha256
`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`) and both
device logcat files are 66814 bytes (sha256
`18efbb93009846d2a36db89cd60628c27f9c14a2020620b19bae274d723ea145`). Companion
artifact `moui-sun-android-proof` `18353766703` (2514922 bytes, sha256
`bb4f7054f97bfe3d7c7a4c319356ba25c294235b09b4304e408a0014a75e833b`, created
19:16:18Z) records build/JVM/APK/GLES passes only, not emulator presentation or
accessibility runtime evidence. No Android runtime pass, repeat identity,
presentation, or promotion is claimed; accessibility remains `partial`.

Fresh transport-corrected PR #151 CI run `53223094436` attempt 1 at head
`0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63` (base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, created 2027-01-02T00:29:28Z,
completed `failure` at 00:45:04Z) exercised the bounded base64-chunk raw
report transport end to end. The overall run failed only in macOS job
`164818225460` (step 29 `Run macOS Sun host smokes` timed out after 95092 ms
in an unrelated drag-smoke step); Linux, Windows, iOS, HarmonyOS, and Android
jobs succeeded. Android job `164818225282` succeeded 00:29:31Z-00:45:03Z with
all 31 steps success, including step 19 APK build (00:35:30Z-00:35:38Z),
step 21 managed emulator proof (00:35:38Z-00:44:53Z), step 22 device gate,
step 23 report, and steps 24-26 artifact uploads. The software-TCG emulator
booted in 432s (`sysBootCompleted=1`); `device-proof.json` (1678 bytes, sha256
`e2bb00fa31a952d1237835307d9813f9df617d319b256e081022c7d9ce2358f1`) passed
with baseline/presented/expected/pixelCopy checksums all `2412021406753178770`,
96x64 readback, `surfacePresentationStatus: 0`, and `textStatus: 0`. The 24
`MOUI_A11Y_XPORT_V1` frames reassembled the 5924-byte raw provider report
intact: both raw reports are byte-identical and parse cleanly (sha256
`7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`); the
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
at `skippedStage: service-enable-verification`: 5 bounded enable checks left
`enabledServices: null`, `accessibilityEnabled: 0`, `settingsVerified: 0`, and
`dumpsysObserved: 0`, while `AccessibilitySecurityPolicy` logged the service
as disallowed by AppOps; event facts, observation, raw reports, repeat digest,
and repeat identity are null and `runtimeObserved: false`; cleanup restored
settings/accessibility, removed the service from dumpsys, and force-stopped
the app. No AppOps bypass or fabricated callbacks exist; delivered
announcement/focus events remain unobserved and accessibility remains
`partial`.

`write-accessibility-proof.mjs` requires exactly one raw tag per pass and one
final tag, validates the provider observation, and accepts a pass or an honest
skip only when both passes are byte-identical. Provider-unavailable runs are
recorded as `skipped`; validation errors, runtime failures, mismatched repeat
digests, or claimed `talkback`, `serviceBinding`, `inspector`, `screenReader`,
`physicalDeviceL3`, `mobileAccessibilityParity`, or `accessibilitySupported`
capability are rejected by `check-accessibility-proof.mjs` with a nonzero
exit. The passing runtime boundary is
`android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3`.
No hosted CI Android provider pass, artifact ID, or runtime checksum is
recorded on this branch yet; only a validator-clean passed report or an
explicit honest provider/emulator `SKIP` is accepted, and neither form promotes
the Android accessibility capability cell or claims TalkBack,
AccessibilityService, inspector, screen-reader, or physical-device L3
observation.

This is a CPU-rendered emulator route-level proof. It does not claim a physical
Android device, physical GPU behavior, GLES runtime evidence, or L3 maturity.

## GLES compile/link and host-simulated smoke

Each ABI step compiles `moui_sun/gpu/gles/native/sun_gles.c` with NDK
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

On historical merged-main CI run `50534867927` (job `155929363730`, commit `f3d0b75`), the
`Android NDK, JVM, and managed-emulator Sun proof` job in
[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) ran on ubuntu-24.04
and observed `1024/1024` host tests, GLES package `12/12` host-simulated, GLES
whitebox `7/7`, NDK 26.3.11579264, API 28, both ABI artifacts, and the host
JVM/JNI proof. The build reported SHA-256
`d3761f31c22c85cbde05b282b9684f06accf0ed179671b3f988b3aa5d6b20c5a` for
`arm64-v8a` and
`3ec261219ec9179375e2382e8afd293ec23a093506440d701e75ef7e3cd08512` for
`x86_64`; baseline, presented, and read-back checksums were all
`2412021406753178770` (`offscreenStatus` 0, `surfaceShimStatus` 2,
`textStatus` 2 host shim skip). The host-simulated GLES run reported legacy
checksum `13094778244054615789` over 860 non-clear pixels and all 16 features
repeat-identical. The APK builder also passed with build-tools 35.0.0
(`aapt2` 2.19-11948202, `d8` 8.6.2-dev, `apksigner` 0.9, JDK 17.0.21.1) and
produced a verified 233966-byte x86_64 API-35 APK with SHA-256
`51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`.
The managed-emulator runner wrote `device-proof.json` with status `skipped`,
`bootStatus` `not-booted`, and the exact reason
`SKIP: /dev/kvm exists but is not readable/writable by runner; KVM acceleration is unavailable to this host user`,
under boundary `emulator-route-level-not-physical-device-L3`. The uploaded
`moui-sun-android-device-proof` artifact contains both `proof-apk-build.json`
and `device-proof.json`. No runtime presentation, PixelCopy readback, or
`android.text` metrics result was observed.

On PR #116 CI run `52689959109` (Android job `163064107846`, head
`83e0a5344a7eb432d920da1da8b1327c1e1448b3`, artifact id `18215049892`,
artifact name `moui-sun-android-device-proof`), the checked-in TCG branch
launched with `ANDROID_I_WANT_MY_TCG=yes` and `-accel off` but timed out at
`901s` under the `900s` boot deadline. `device-proof.json` was `skipped` with
`bootStatus` `timeout`, `accelerationMode` `tcg-software`, `accelerationEnv`
`ANDROID_I_WANT_MY_TCG=yes`, `sysBootCompleted` null, `bootDurationSeconds`
`901`, null `activityReportStatus`, `textStatus`/`textMetrics`, and null
baseline/presented/PixelCopy checksums under
`android-emulator-software-tcg-not-physical-device-L3`; the cleanup trap killed
the emulator. No booted runtime proof was observed.

On PR #123 CI run `52742746849` attempt 1 (Android job `163239805429`, runner
`1000005148`, job failure `11:42:41Z`-`11:56:25Z`, failing step 19
`11:45:51Z`-`11:56:17Z`), the managed TCG emulator booted in `586s` with
`tcg-software`, `-accel off`, and `ANDROID_I_WANT_MY_TCG=yes`; PackageManager
readiness reported `ready` after `6s` under a `60s` bound. The logcat then
recorded `12-30 11:56:02.879` `Watchdog: *** WATCHDOG KILLING SYSTEM PROCESS`,
`11:56:03.369` `Watchdog: *** GOODBYE!`, and `11:56:11.760`
`AndroidRuntime: DeadSystemException: The system died`. The install printed
`Failure calling service package: Broken pipe (32)` and `cmd: Can't find
service: package`. `device-proof.json` was `status: "failed"` with all proof
fields `null` under `android-emulator-software-tcg-not-physical-device-L3`
(artifact `moui-sun-android-device-proof` id `18237897660`; companion
`moui-sun-android-proof` id `18237019538`). The bounded pre-install stability
gate now rechecks PackageManager, `sys.boot_completed=1`, and
`system_server` liveness before install so this post-readiness instability is
detected and recorded as an explicit honest `SKIP:` with stage bounds rather
than a generic failed install; it never synthesizes proof fields or claims a
passed runtime proof.

On PR #129 CI run `52781432013` attempt 1 (head
`f6db1ce41b84efd806353ad3895f91b24035aacf`, base
`158f5b1e94564bf1b4ec65f95a2f2f0cc84e67c6`, Android job `163371058725`,
runner `1000005311`, job failure `15:31:19Z`-`15:45:49Z`, failing step 19
`15:35:46Z`-`15:45:45Z`, exit `1`), the managed TCG emulator booted in `581s`
with `tcg-software`, `-accel off`, and `ANDROID_I_WANT_MY_TCG=yes`;
PackageManager readiness reported `ready` after `1s` under a `60s` bound. The
10s stability gate completed its first cycle with package probe status `0`
after `3s`, boot probe status `0` after `4s` (`sysBootCompleted=1`), and
`system_server` probe status `0` after `6s` (`pidof=615`). A second package
probe timed out at elapsed `10s` under the `10s` bound with status `124` and
empty output while the emulator remained alive; no Watchdog kill or
`DeadSystemException` appeared. The pre-fix gate misclassified that
deadline-budget exhaustion as unstable and wrote `status: "failed"` with null
proof fields under `android-emulator-software-tcg-not-physical-device-L3`
(artifacts `moui-sun-android-proof` id `18254003568`,
`sha256:f2c6a0b06159182d05db391d28aa0a02af135d55d38aeb236582d7b830ae552e`,
and `moui-sun-android-device-proof` id `18255096159`,
`sha256:669074c9edb30e1a45eb43a29607743d3d634f497a7a8de038f41b433064bc1f`).
The corrected gate accepts deadline-budget exhaustion only after a completed
successful cycle with the emulator alive and no concrete death evidence, then
proceeds to install; concrete software-TCG death remains an honest `SKIP`, and
pre-deadline timeouts, KVM instability, emulator exit, or ordinary install/
Activity/checksum failures remain failed.

On PR #129 CI run `52796236387` attempt 1 (head
`7c06dce61e7da353ecc61c9afcf10df957b22f17`, base
`ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc`, Android job `163421952277`,
runner `1000005454`, success `16:53:09Z`-`17:12:23Z`), the corrected gate
booted the TCG emulator in `730s` and observed PackageManager ready after `2s`
under a `60s` bound. The first stability cycle logged package probe status `0`
at `4s`, boot probe status `0` at `6s` with `sysBootCompleted=1`, and
`system_server` probe status `0` at `8s` with `pidof=2080`; the next package
probe exhausted the `10s` budget at elapsed `10s` with status `124` and empty
output while the emulator was alive and no Watchdog/`DeadSystemException`
evidence appeared. The gate accepted that boundary exhaustion after the
completed successful cycle (`elapsed=12s` under a `10s` bound) and installed
the APK; install finished status `0` after `47s` under a `537s` bound,
Activity report `passed`, baseline/presented/PixelCopy checksums all
`2412021406753178770`, PixelCopy readback `96x64`,
`surfacePresentationStatus=0`, and `textStatus=0` with metrics `width=18`,
`ascent=12.9883`, `descent=3.418`, `height=18.5801`. Artifacts were
`moui-sun-android-proof` id `18261138513`
(`sha256:3438a7e37b06b201a883441e8ed27789af6c675e1a3c55404b77370c5c9a3717`) and
`moui-sun-android-device-proof` id `18261138518`
(`sha256:76e9e2b9454afe0de18b2716ae11b678dae3bc426611648107ab7a3b3dbaae1d`);
extracted `device-proof.json` SHA-256
`fcb772ddaec3190c832b12d513ca696184d006ac3f9f08aca9648289e05a42a3` validated
with exit `0` and status `passed` under
`android-emulator-software-tcg-not-physical-device-L3`. That run's iOS job
`163421952208` failed repo-owned because `moon version --all | grep -Fq` closed
the pipe and `moon` panicked with `failed printing to stdout: Broken pipe`
under `set -o pipefail`; the installer was fixed to capture output and the
overall run was not six-green.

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
honest `appkit-init` `SKIP` in artifact `moui-sun-macos-ime-evidence` id
`18267994252`
(`sha256:86df15107e8108a00f9f06fbfd4f484a55b24dda18a5f75b92d21d26fcc4f510`)
and not providing runtime composition evidence; and Android job `163494231356`
succeeded `18:52:38Z`-`19:09:32Z`, with step 19
`Run the managed Android emulator proof` succeeding `18:57:06Z`-`19:09:23Z`
and step 20 `Require an honest passed emulator proof or explicit SKIP`
succeeding `19:09:23Z`-`19:09:24Z`.
The software-TCG emulator booted in `580s`; PackageManager readiness reported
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
`moui-sun-android-proof` id `18269322316`
(`sha256:f7cbbab82771dfb98dc4ccd02ea3ce267a74c3ea998e444e9f7d01e7f85e5706`)
and `moui-sun-android-device-proof` id `18268374459`
(`sha256:74d456e7ef5a4f41bae31857ba20f3113037e1ccaf713f5505b5260550316a38`);
extracted `device-proof.json` SHA-256
`52a930ad841206bcd1eb905c4d8185ddc2470dc29183a7de7faf3c100037030b`
validated with exit `0` and status `passed`. Only iOS job `163494230682` was
cancelled in the Apple queue (`18:52:35Z`-`19:07:36Z`, runner ID `0`, zero
steps); all five repo-owned jobs passed, so the run had no repo-owned failure
but the overall run was not six-green because of that queue cancellation.

Android therefore remains `partial`, not `supported`. The checked-in managed
emulator harness and APK gate replace the old configured-device assumption and
have recorded bounded software-TCG emulator passes, including the fresh rebased
run `52817402996`, with matching checksums and concrete `android.text` metrics,
but this is not physical-device L3, hardware GPU, Android runtime parity,
timing, gate-pass, or superiority evidence. The 17 parity capability cells
remain `unknown`.
The Android CI job timeout is `75` minutes and the managed-emulator proof step
timeout is `30` minutes, so the bounded 900s TCG boot and cleanup are not cut
off by job-timeout-only cancellation.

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
  usual emulator ABI on a Linux CI host. Historical merged-main CI run `50534867927` built
  and verified that proof APK, but the old runner skipped before boot when KVM
  was inaccessible; the acceleration-aware runner now makes a bounded TCG
  software-emulation attempt on such hosts.

Both ABI artifacts are observed in CI as compile evidence, and the x86_64 proof
APK is observed as installable-artifact evidence. Each ABI also compiles and
links the GLES native object against system `libEGL`/`libGLESv2`; that is
compile/link evidence only. A physical-device or managed-emulator runtime proof
remains separate and is not inferred from the compile or APK result.
