# Host target matrix

The machine-readable matrix is
[`checks/host-targets.json`](../checks/host-targets.json). It records an
explicit claim for every target instead of inferring support from a package
that merely compiles.

| Target | Kind | Status | Route artifact |
|---|---|---|---|
| macOS | desktop | supported | `moui_sun/softbuffer/native_renderer.c` |
| iOS | mobile | supported | `scripts/ios/build.sh` |
| Android | mobile | partial | `scripts/android/build.sh` |
| HarmonyOS | mobile | partial | `scripts/harmonyos/build.sh` |
| Windows | desktop | supported | `moui_sun/softbuffer/native_renderer.c` |
| Linux | desktop | supported | `moui_sun_renderer/binding_factory.mbt` |

`supported` means the named checked-in build or present route exists and has
been observed. `partial` means a route is checked in but evidence is still
incomplete. `routeArtifact` is required for a supported or partial target and
must be absent for a stub or planned target.

## GPU accelerator status

The supported host cells above remain `supported` because the CPU route is
present and is the guaranteed fallback. GPU support is recorded separately so
a compile-only or probe-only path never promotes a host cell:

| Host | Internal accelerator | Current status | Evidence |
|---|---|---|---|
| macOS | Metal | partial | Metal package tests, direct-GPU command lowering, and the macOS smoke lane |
| Linux | Vulkan | partial | Offscreen rect + rounded rect + gradient proof with RGBA8 readback on a real Vulkan device; text/images/paths/shadows/layers/filters still fall back to CPU |
| Linux | GLES | partial | Offscreen clear/rect/rounded-rect/two-stop linear and radial gradient proof with RGBA8 `glReadPixels` readback and repeat byte-identical checksums when an EGL display/context exists; llvmpipe offscreen is legitimate runtime evidence; the rest falls back to CPU once |
| Windows | D3D12 | partial | Offscreen clear/rect/rounded-rect/two-stop linear and radial gradient proof plus the shared fill/clip/transform/opacity/proof-only texture fixtures with R8G8B8A8 GPU readback and repeat checksums when a system loader/compiler/adapter exists; fresh main CI run `50534867927` (job `155929363640`, commit `f3d0b75`) observed D3D12 package tests `12/12` and a passing WARP run on `Microsoft Basic Render Driver` with feature level `11.0`, legacy FNV-1a64 checksum `17774717492367158877`, and repeat-identical checksums for all 11 accepted shared scenes matching GLES; five stroke fixtures report `gate-rejected-cpu-fallback`; WARP evidence is labeled `offscreen-warp-not-physical-desktop-L3`, hardware evidence `offscreen-d3d12-proof-not-physical-desktop-L3`, and the rest falls back to CPU once |
| Windows | Vulkan | partial | Portable stub and native CI compile/probe coverage; no Windows Vulkan device proof yet |
| Windows | GLES | partial | Portable unavailable shim compiles and tests; Windows selection is D3D12 > Vulkan > GLES > CPU; no Windows runtime GLES proof yet |
| Android | GLES | partial | NDK route compiles/links `sun_gles.c` for `arm64-v8a` and `x86_64` against system `libEGL`/`libGLESv2`; host-simulated smoke is labeled `offscreen-gles-android-host-sim`; no Android runtime or physical-device proof |

Selection order is bind-time policy: macOS selects Metal when a compatible
native surface and Metal probe succeed, then Vulkan when its probe succeeds,
then CPU. Windows selects D3D12, then Vulkan, then GLES, then CPU. Linux selects
Vulkan, then GLES, then CPU. Android selects GLES, then CPU. CPU fallback
reasons distinguish missing Vulkan/GLES/D3D12 loaders or shader compiler from
failed probes.

Linux and Windows select Vulkan only when the bind-time probe reports a
compatible physical device. The probe enumerates devices, requires RGBA8
color-attachment/transfer/sample support, prefers a discrete or integrated GPU,
and accepts a CPU Vulkan device such as Mesa lavapipe as CI evidence. A missing
loader, no physical device, unsupported format, or initialization failure is a
typed probe result and selects CPU.

GLES probes the system EGL/GLES loader and reports `Ready`, `LoaderMissing`,
`NoDisplay`, `NoDevice`, `Unsupported`, or `InitFailed`. Linux resolves
`libEGL`/`libGLESv2` at runtime; Android links the NDK system libraries; macOS
and Windows return a typed missing-loader shim failure. A ready GLES bind pairs
the internal backend with a pre-bound CPU companion. Unsupported commands,
failed submission, or injected context loss activate CPU once with a full
repaint; recovery count is observable, disposal is idempotent, and later frames
never retry GLES.

D3D12 probes only the Windows system APIs (`d3d12.dll`, `dxgi.dll`, and
`d3dcompiler_47.dll`) and reports `Ready`, `LoaderMissing`, `NoAdapter`,
`Unsupported`, or `InitFailed`. HLSL is compiled by system `D3DCompile`;
missing DLLs or symbols are typed loader failures. Adapter selection enumerates
DXGI adapters, prefers hardware, and obtains WARP explicitly through
`IDXGIFactory4::EnumWarpAdapter`; `adapter: "warp"` is recorded only when WARP
or a software-flagged Basic Render Driver is actually observed. A ready
context owns the device/queue/command-list/resource lifecycle and an offscreen
R8G8B8A8 target. It reads pixels back through a GPU buffer and presents through
the host CPU presenter. Unsupported commands, failed submission, or injected
context loss activate the pre-bound CPU companion once with a full repaint;
recovery count is observable, disposal is idempotent, and later frames never
retry D3D12.

Observed Windows CI evidence for D3D12 is recorded in
[`tests/parity/matrix.json`](../tests/parity/matrix.json) under
`d3d12Evidence.observedWindowsRun`: fresh main CI run `50534867927`
([Windows job `155929363640`](https://github.com/moui-mbt/moui_sun/actions/runs/50534867927/job/155929363640),
commit `f3d0b75`) passed with `adapter: "warp"`, device
`Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`), feature
level `11.0`, plus `12/12` D3D12 package tests. The legacy proof had 436
non-clear pixels at FNV-1a64 checksum
`17774717492367158877`, and all 11 accepted shared fill/clip/transform/opacity/
proof-only texture scenes were repeat-identical and matched GLES checksums; the
five stroke fixtures reported `gate-rejected-cpu-fallback`. Windows Vulkan and
Windows GLES runtime probes reported `SKIP` because their loaders were missing.
The evidence boundary is `offscreen-warp-not-physical-desktop-L3`: this is
offscreen WARP runtime evidence, not physical-desktop L3 or native-window
presentation; hardware-adapter runtime evidence is still unobserved, and hosts
without a loader/compiler/adapter still record an explicit `SKIP`.

Run the Linux proof directly:

```sh
moon run tests/vulkan_smoke --target native
node scripts/run-vulkan-smoke.mjs
```

The second command writes `artifacts/vulkan-smoke/report.json`. A host without
a Vulkan loader or physical device reports `SKIP:` and a report status of
`skipped`; it does not report a pass. The proof is offscreen behavior evidence,
not physical-desktop L3 evidence, and it does not claim a swapchain or native
window presentation route.

## D3D12 proof

Run the D3D12 proof directly:

```sh
moon test moui_sun_renderer/d3d12 --target native
moon test tests/d3d12_smoke --target native
moon run tests/d3d12_smoke --target native
node scripts/run-d3d12-smoke.mjs
```

The wrapper writes `artifacts/d3d12-smoke/report.json` and
`artifacts/d3d12-smoke/d3d12-smoke.log`, and requires two byte-identical renders
with equal FNV-1a64 checksums when D3D12 is available. An observed WARP run
records `adapter: "warp"` and boundary
`offscreen-warp-not-physical-desktop-L3`; an observed hardware-adapter run uses
`offscreen-d3d12-proof-not-physical-desktop-L3`; a host without a system
loader/compiler/adapter prints `SKIP:` and records
`offscreen-d3d12-not-run-on-host` with no adapter or proof fields. A malformed
report or checksum mismatch fails.

WARP offscreen rendering is legitimate runtime evidence for the proven
clear/rect/rounded/two-stop-gradient pixels, and the report must say so. It is
not physical-desktop L3 evidence and does not prove native-window presentation.
Hardware-adapter offscreen output is likewise offscreen behavior evidence, not
an L3 presentation claim. Linux and macOS compile the portable
`sun_d3d12_unavailable.c` shim and return a loader-missing `SKIP:`; Windows CI
runs the D3D12 package, exactly one D3D12 proof step, and uploads
`artifacts/d3d12-smoke/`.

## GLES proof

Run the GLES proof directly:

```sh
EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 moon run tests/gles_smoke --target native
node scripts/run-gles-smoke.mjs
```

The wrapper defaults to Mesa's surfaceless EGL platform and llvmpipe software
rendering, writes `artifacts/gles-smoke/report.json`, records the
driver/renderer/version/API strings, and requires two byte-identical renders
with equal FNV-1a64 checksums when GLES is available. The Linux boundary is
`offscreen-gles-not-physical-desktop-L3`; an Android host-simulated run sets
`MOUI_GLES_EVIDENCE_BOUNDARY=offscreen-gles-android-host-sim`. A malformed
report or checksum mismatch fails. A host without an EGL display, loader, or
RGBA8 PBuffer config prints `SKIP:` and never reports a pass.

Mesa llvmpipe offscreen rendering is legitimate runtime evidence for the
proven clear/rect/rounded/two-stop-gradient pixels, and the report must say so.
It is not physical-desktop L3 evidence and is not physical Android device proof.
GLES frames end through the host CPU presenter after `glReadPixels` readback;
there is no GLES swapchain or native-window presentation claim. Linux CI runs
exactly one GLES proof step and uploads `artifacts/gles-smoke/`; the Android CI
job compiles/links the GLES native object for both ABIs and runs the
host-simulated smoke separately.

## Wasm web route

Wasm/web is not a seventh P0 target cell in this desktop/mobile matrix; the
matrix validator intentionally keeps the six native targets above. The
separate wasm-gc CPU route is recorded under `wasmWeb` in
[`checks/host-targets.json`](../checks/host-targets.json) and documented in
[wasm-route.md](wasm-route.md).

Its current status is `partial`: the shared core, browser asset adapter, and
canvas2d `HostSurface` compile and pass the Node fake-canvas smoke, and fresh
main CI run `50534867927` (Linux job `155929363786`, commit `f3d0b75`) observed
wasm-gc core tests `813/813`, scene tests `2/2`, and headless Google Chrome
`158.0.8127.88` presenting the same 96x64 scene through a real DOM `<canvas>`
with `putImageData` and reading it back with `getImageData`. Expected,
wasm-reported, presented, and DOM readback checksums all equal
`2412021406753178770` over 6144 pixels / 24576 bytes; two fresh runs produced
byte-identical pixels. The browser runner writes
`artifacts/wasm-browser-smoke/report.json` and `summary.md`, is validated by
`tools/validate-wasm-browser-report.mjs`, and uploads
`moui-sun-wasm-browser-evidence` with boundary
`real-browser-canvas2d-dom-not-webgpu`.

WebGPU is not implemented, and physical/real-device browser presentation is not
observed; current browser evidence is headless Linux CI behavior only. This is
not a mobile route, so iOS, Android, and HarmonyOS mobile wasm hosts stay
`unknown`; the separate iOS CPU/CoreText simulator capability report does not
promote any mobile wasm host.

## Accessibility route

Accessibility is a partial route family, not a seventh host-target cell and
not a claim that a live platform accessibility API has been certified.
`moui_sun/accessibility` provides the bounded semantic tree, traversal,
actions, announcements, structural diff, and revisioned `AccessibilityHost` /
`AccessibilityBridge[H]` contract. On top of that core, checked-in desktop
adapter packages add macOS NSAccessibility, Windows UIA COM, and Linux AT-SPI2
D-Bus shims over a shared deterministic pure-C host engine, each with a
portable unavailable fallback and typed probe. The route is documented in
[accessibility.md](accessibility.md) and remains `partial`.

Fresh main CI run `50534867927` at commit `f3d0b75` installs system
AT-SPI2/GLib/D-Bus headers and compiles/links the Linux shim; the macOS and
Windows jobs compile/link their native shims where the SDK exists. All three
jobs run the deterministic host-engine test (`183/183`), the
`tests/accessibility_hosts` bridge seams (`14/14`), and two byte-identical
`tests/accessibility_hosts_proof` runs (`60/60` each). Fresh runtime probes
observed Linux unavailable (`code 2`, `atspi_init returned 2`) and macOS/Windows
available (`code 1`); no inspector or screen reader was run. No accessibility
inspector or screen-reader result has been observed, announcement/focus
behavior remains limited to the compiled/tested desktop routes, and iOS UIKit,
Android accessibility, and HarmonyOS ArkUI bridges remain future work.

Do not use the portable core proof or desktop compile/seam evidence to promote
any host-target or parity platform cell; accessibility stays `partial`.

```sh
moon test moui_sun/accessibility --target native
moon test tests/accessibility --target native
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility
moon test moui_sun/accessibility/host_engine \
  moui_sun/accessibility/macos \
  moui_sun/accessibility/windows \
  moui_sun/accessibility/linux \
  tests/accessibility_hosts --target native
moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts
bash scripts/accessibility-desktop/build-linux.sh
```

## IME route

IME composition is a partial route family, not a seventh host-target cell and
not a promotion of `inputIme` or any parity capability cell. `moui_sun/input/ime`
provides the portable composition state, typed commands, grapheme-cluster and
shared bidi snapping, typed anchor absence/invalidity/presence, limits, typed
errors, deterministic JSON, and revisioned diff contract. Checked-in desktop
adapter packages add macOS Objective-C++ `NSTextInputClient`, Windows C++
IMM32/WndProc, and Linux C GTK3 IM context shims over a shared deterministic
pure-C host engine, each with a portable unavailable fallback, typed
availability probe, build route, and deterministic seams. The route uses only
system OS APIs and SDK headers; no vendored SDK, downloaded binary, MoUI source
copy, Skia, or third-party IME/input wrapper is added. It is documented in
[ime.md](ime.md), and descriptive route metadata lives under `imeRoutes` in
[`checks/host-targets.json`](../checks/host-targets.json); `inputIme` remains
`partial`.

Fresh CI run
[`50618941578`](https://github.com/moui-mbt/moui_sun/actions/runs/50618941578)
(attempt 2, code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3`, 2026-12-20)
observed Linux job `156195088929`, macOS job `156195088591`, and Windows job
`156195089218` pass focused MoonBit IME tests `20/20`, pure-C host-engine checks
`127/127`, the core proof `9/9` twice with byte-identical reports, the desktop
seam proof `48/48` twice with byte-identical reports, and Node IME
validator/runner tests `18/18`. All three desktop build/link routes passed in
their CI jobs: macOS linked system AppKit/Foundation/`objc`/`c++`/`c++abi`,
Linux linked system `gtk+-3.0`/`glib-2.0`/`m`/`pthread`, and Windows linked
system `Imm32.lib`/`User32.lib`/`Kernel32.lib`. The macOS smoke wrapper observed
the existing fixture's required AppKit `NSTextInputClient` markers and its
composition visual marker under boundary
`behavior-evidence-not-physical-desktop-L3`, with candidate UI and
physical-desktop L3 flags false. The Linux GTK runtime probe explicitly skipped
because GTK initialization failed without a display server or usable IM context
runtime; the Windows IMM32 runtime probe explicitly skipped because its
IMM32/User32 DLL probe was unavailable on the host, under
`native-api-probe-only-not-input-method-session-composition-or-candidate-ui-rendering-or-physical-desktop-L3`.

No external macOS input-method session, real Windows or Linux input-method
composition session, TSF composition path, IBus/Gtk runtime session,
candidate-window UI rendering, physical-desktop L3, or iOS/Android/HarmonyOS
IME bridge has been observed. Do not use the portable core proof, deterministic
seams, compile/link routes, or fixture-hosted macOS smoke to promote any
host-target or parity platform cell; `inputIme` stays `partial`.

```sh
moon test moui_sun/input/ime/host_engine \
  moui_sun/input/ime/macos \
  moui_sun/input/ime/windows \
  moui_sun/input/ime/linux \
  tests/ime_core tests/ime_hosts --target native
moon run tests/ime_proof --target native -- --out artifacts/ime
moon run tests/ime_hosts_proof --target native -- --out artifacts/ime-hosts
bash scripts/ime-desktop/build.sh
node scripts/ime-desktop/validate-report.mjs artifacts/ime/report.json
node scripts/ime-desktop/validate-report.mjs artifacts/ime-hosts/report.json
node --test scripts/ime-desktop/validate-report.test.mjs scripts/ime-desktop/run-macos-smoke.test.mjs
```

Android now has a checked-in `AndroidHostSurface`/`AndroidFontSource`, a JNI
`ANativeWindow` and `android.text` bridge, an NDK build route, a host JVM/JNI
offscreen proof, and a managed-emulator Activity/JNI proof harness with APK
builder and runner. Fresh main CI run `50534867927` (Android job
`155929363730`, commit `f3d0b75`) observed `1024/1024` host tests, GLES package
`12/12` host-simulated, GLES whitebox `7/7`, the NDK build for both
`arm64-v8a` and `x86_64`, and the host JVM/JNI proof (NDK 26.3.11579264, API 28;
baseline, presented, and readback checksums all `2412021406753178770`), then
built/verified the 233966-byte x86_64 API-35 proof APK (build-tools 35.0.0;
SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`).
The managed-emulator proof emitted an explicit `SKIP` because `/dev/kvm` exists
but is not readable/writable by the runner; the AVD never booted. The matrix
keeps Android `partial` because `ANativeWindow_lock`/`unlockAndPost`, PixelCopy
readback, and Android text context remain unobserved. The route claims neither
a physical-device nor emulator runtime pass, and the shared smoke scene is not
per-capability Android evidence. See [android-route.md](android-route.md).

The Android NDK route also compiles and links
`moui_sun_renderer/gles/native/sun_gles.c` for `arm64-v8a` and `x86_64` against
NDK system `libEGL` and
`libGLESv2`, with per-ABI evidence in `artifacts/android/build.json`. The
Android CI job runs the GLES smoke on the Linux runner with the
`offscreen-gles-android-host-sim` boundary. Both are compile/link and host-sim
route evidence only; they do not promote Android capability cells or claim an
Android runtime, emulator, or physical-device proof.

iOS has a checked-in UIKit/CALayer CPU adapter, CoreText bridge, `scripts/ios/build.sh`
build route, and `scripts/ios/run-simulator-proof.sh` route/capability proof
runner. Open PR #34 head `04670be17987e01455f2096e612402967f05bcf1` fresh CI
run `50600083489` (iOS job `156132794316`) observed Xcode 26.6 / SDK
`iphonesimulator 26.5` compiling `arm64-apple-ios15.0-simulator`, passing the
simulator route proof and two byte-identical 17-capability report launches on
runtime `iOS 26.2` with device `iPhone 16e` (UDID
`9BCEBB3C-0C28-41F3-AB47-A863C2F4A483`), logical `48x32` at scale `2`, and
`96x64` top-down readback. Expected, presented, and CALayer readback checksums
all equal `2412021406753178770`, CoreText status is `0`, and combined native
tests passed `16/16` (`moui_sun/host/ios` `4/4`, `tests/ios_proof` `12/12`).
The finalized report records `13` observed capabilities mapped to `supported`
iOS parity cells and `4` bounded partials (`Clip`, `TextShaping`, `EmojiText`,
`AsyncImage`) under boundary `ios-simulator-cpu-coretext-not-physical-device-L3`;
`0` capabilities are unsupported or skipped. The route-level target is
therefore `supported`, and the 17 capability cells are mapped only from this
simulator artifact. This is CPU/CoreText/UIKit `CALayer` behavior evidence only;
it is not physical-device L3, not a physical iPhone/iPad or App Store runtime
claim, not an iOS Metal/physical GPU backend, and not screen-reader or
accessibility certification. Android and HarmonyOS capability cells remain
unknown. See [ios-route.md](ios-route.md) for the exact per-capability scenes,
partial reasons, and evidence boundary.

HarmonyOS has a checked-in OHOS/ArkUI CPU adapter, typed ArkGraphics2D text
bridge, portable shim, and `scripts/harmonyos/build.sh` route. Fresh main CI run
`50534867927` (HarmonyOS job `155929363667`, commit `f3d0b75`) observed `9/9`
host tests twice and portable shim/RGBA/text/shared smoke checks pass, but the
OHOS build skipped because `OHOS_NDK_HOME` is not set and `runtimeObserved`
remained false. The route stays `partial`; OHOS compile/link, `OHNativeWindow`
presentation, ArkUI text runtime behavior, and all 17 capability cells remain
unobserved. Physical-device L3 remains unobserved. See
[harmonyos-route.md](harmonyos-route.md) for the exact environment variables,
ABI/API choice, and evidence boundary.

`checks/host-targets.json` is checked by both the MoonBit descriptor validation
in `moui_sun/host` and the fail-closed Node validator:

```sh
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
moon test moui_sun/host --target native
```

The Node validator rejects duplicate or missing targets, unsupported target
ids, false `supported` or `partial` claims that lack a route artifact,
route-backed claims whose artifact paths do not exist, and route artifacts
attached to stubs or planned targets. Android is `partial` with a checked-in
NDK route; HarmonyOS is a source-only `partial` route. The descriptive
`imeRoutes` metadata records the IME adapter routes, build scripts, proofs,
fixture smoke, and explicit runtime-probe SKIPs without adding a seventh host
target or changing any target status.

Behavior evidence from CI is not a physical-device L3 claim. A mobile target
still needs an observed build/present route before it can move beyond
`partial` to `supported`; physical-device L3 remains a separate claim.
