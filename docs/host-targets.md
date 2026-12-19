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
| Windows | Vulkan | partial | Portable stub and native CI compile/probe coverage; no Windows Vulkan device proof yet |

Linux and Windows select Vulkan only when the bind-time probe reports a
compatible physical device. The probe enumerates devices, requires RGBA8
color-attachment/transfer/sample support, prefers a discrete or integrated GPU,
and accepts a CPU Vulkan device such as Mesa lavapipe as CI evidence. A missing
loader, no physical device, unsupported format, or initialization failure is a
typed probe result and selects CPU.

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

## Wasm web route

Wasm/web is not a seventh P0 target cell in this desktop/mobile matrix; the
matrix validator intentionally keeps the six native targets above. The
separate wasm-gc CPU route is recorded under `wasmWeb` in
[`checks/host-targets.json`](../checks/host-targets.json) and documented in
[wasm-route.md](wasm-route.md).

Its current status is `partial`: the shared core, browser asset adapter, and
canvas2d `HostSurface` compile and pass the Node smoke, and the smoke output is
pixel-identical to the native reference. Real browser DOM presentation and
WebGPU are not verified. This is not a mobile route; iOS, Android, and
HarmonyOS cells stay `unknown`.

## Accessibility route

Accessibility is a portable core route, not a seventh host-target cell and not
a claim that a platform accessibility API is wired. `moui_sun/accessibility`
provides the bounded semantic tree, traversal, actions, announcements,
structural diff, and revisioned mock host contract; the route is documented in
[accessibility.md](accessibility.md). Its status is `partial`.

There is no macOS NSAccessibility, Windows UIA, Linux AT-SPI, iOS UIKit,
Android accessibility, or HarmonyOS ArkUI adapter yet, and no accessibility
inspector or screen-reader result has been observed. Do not use the portable
core proof to promote any host-target or parity platform cell.

```sh
moon test moui_sun/accessibility --target native
moon test tests/accessibility --target native
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility
```

Android now has a checked-in `AndroidHostSurface`/`AndroidFontSource`, a JNI
`ANativeWindow` and `android.text` bridge, an NDK build route, and a host
JVM/JNI offscreen proof. On 2026-12-19 the Android CI job in
`.github/workflows/ci.yml` observed the NDK build for both `arm64-v8a` and
`x86_64` and the host JVM/JNI proof (NDK 26.3.11579264, API 28; baseline,
presented, and readback checksums all `2412021406753178770`). The matrix keeps
Android `partial` because the Linux host cannot run `ANativeWindow_lock`/
`unlockAndPost` or Android text; the CI run wrote an explicit device-proof
`SKIP`. The route does not claim a physical-device or emulator run, and the
shared smoke scene is not per-capability Android evidence. See
[android-route.md](android-route.md).

iOS has a checked-in UIKit/CALayer CPU adapter, CoreText bridge, and
`scripts/ios/build.sh` simulator route. On 2026-12-19, the macOS CI job in
`.github/workflows/ci.yml` compiled it for
`arm64-apple-ios15.0-simulator` with Xcode 26.6 and observed the simulator proof
pass (`expected`, `presented`, and CALayer readback checksums all
`2412021406753178770`; CoreText status `0`). The route-level target is therefore
`supported`. This does not promote the per-capability parity cells: the shared
smoke scene is not evidence for each of the 17 renderer capabilities. See
[ios-route.md](ios-route.md) for the exact evidence boundary. The route is CPU
presentation only; it does not imply an iOS Metal backend or physical-device
L3.

HarmonyOS has a checked-in OHOS/ArkUI CPU adapter, typed ArkGraphics2D text
bridge, portable shim, and `scripts/harmonyos/build.sh` route. Host-side tests
verify the portable failure mapping, RGBA conversion, payload decoding, and the
shared smoke-scene checksum. This Linux host has no HarmonyOS SDK, device, or
emulator, so the matrix keeps HarmonyOS `partial`; the OHOS compile/link,
`OHNativeWindow` presentation, ArkUI text behavior, and all 17 capability cells
remain unobserved. See [harmonyos-route.md](harmonyos-route.md) for the exact
environment variables, ABI/API choice, and evidence boundary.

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
NDK route; HarmonyOS is a source-only `partial` route.

Behavior evidence from CI is not a physical-device L3 claim. A mobile target
still needs an observed build/present route before it can move beyond
`partial` to `supported`; physical-device L3 remains a separate claim.
