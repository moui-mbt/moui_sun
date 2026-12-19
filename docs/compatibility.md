# Compatibility boundary

MoUI-Sun owns the experimental Sun implementation and release catalog. The
main MoUI repository retains the public compatibility surface:

- `RendererFamily::Sun`
- `RendererBackendKind::SunRasterNative`
- the `sun` and `sun-raster-native` labels
- the MoUI CLI `--renderer sun` mapping to `wzzc-dev/moui_sun_renderer`
- the desktop `sun` target suffix

Nothing in this repository changes those names or removes Sun from the MoUI
public API. `checks/api-freeze.json` in MoUI is intentionally untouched.

## Module boundary

The public module names and release versions are pinned:

| Module | Version | Role |
|---|---|---|
| `wzzc-dev/moui` | `0.11.2` | Mooncakes base dependency |
| `wzzc-dev/moui_sun` | `0.11.0` | CPU raster stack |
| `wzzc-dev/moui_sun_renderer` | `0.11.0` | MoUI renderer provider |
| `wzzc-dev/moui_sun_renderer/backend` | internal subpackage | `SunBackend` contract and selection |
| `wzzc-dev/moui_sun_renderer/metal` | internal subpackage | macOS `sun_metal` backend |
| `wzzc-dev/moui_sun_renderer/vulkan` | internal subpackage | Linux/Windows offscreen Vulkan visual backend |

The only MoUI provider is `sun-raster` from `moui_sun_renderer::raster()`.
`sun_cpu` is the existing `moui_sun` raster renderer behind the internal
backend contract. `sun_metal` is the direct-Metal implementation imported from
MoUI's former `wzzc-dev/moui_metal_renderer` package at
`40333db40c4e94ee57227625e1e526f3fe4b4efb`; its source remains under the
`wzzc-dev` namespace but is no longer a separately published provider.

Backend selection is bind-time policy:

- macOS + compatible native surface + successful Metal probe: `sun_metal`
- Linux or Windows + successful Vulkan probe: internal `sun_vulkan`, paired with
  the pre-bound CPU backend for text/image resources and one-shot recovery
- otherwise: `sun_cpu`, with a typed reason for a missing surface, failed Metal
  probe, missing Vulkan loader, or failed Vulkan probe
- any Metal or Vulkan bind failure: bind `sun_cpu` once, no per-frame retry

D3D12 and GLES probe facts are reserved but do not participate in selection
yet. D3D12 will outrank Vulkan on Windows in the follow-up item; GLES is
reserved for the Linux/Android follow-up.

Recovery from a Metal or Vulkan presentation failure is reported as
`FallbackToCpu`. A Vulkan session activates its pre-bound CPU companion once
for an unsupported command or failed present, then stays on CPU. Backends never
swap per frame.

### Vulkan visual subset

The internal Vulkan backend is an offscreen visual accelerator, not a second
provider and not yet a replacement for the CPU renderer. Its command gate
accepts `Clear`, `FillRect`, `StrokeRect`, `FillRoundedRect`,
`StrokeRoundedRect`, `FillRoundedRectBrush`, `StrokeRoundedRectBrush`, and the
rectangular clip/transform/opacity scope stack. The deterministic proof
actually verifies clear, rect, rounded rect, and gradient pixels; clip,
transform, and opacity remain partial without dedicated end-to-end pixel
evidence. Geometry comes from the same visual wire format as the Metal backend.

Text, images, paths, shadows, layers, filters, shader effects, rounded/path
clips, platform-view pixels, and runtime overlays are not implemented in the
Vulkan pass. A frame containing any of them takes the one-shot CPU fallback.
The capability catalog reports only rect, rounded rect, and gradient as
supported for Vulkan; clip/transform/opacity are partial and the remainder are
explicit gaps.

The Linux proof creates a real Vulkan device, renders a deterministic 32x32
rect + rounded-rect + gradient scene, and copies RGBA8 pixels back through a
host-visible buffer. The probe is honest: a missing loader, no physical device,
no RGBA8 offscreen-capable device, or initialization failure returns a typed
status and selects CPU. Linux/Windows CI runs the proof; a host without a
loader or device reports an explicit `SKIP` and never a fabricated pass.

## Presentation boundary

On Linux and Windows, CPU frames reach the MoUI host through
`HostSurface.cpu_present` and `PresentTarget`. Vulkan frames also finish through
that host-owned CPU presenter after an explicit GPU readback; there is no
swapchain or native-window presentation claim yet. The cross-platform
regression in `moui_sun_renderer/sun_provider_wbtest.mbt` constructs that
host-style CPU present target and asserts a complete frame is presented on
Linux, macOS, and Windows CI.

Sun's `moui_sun/softbuffer/native_renderer.c` Win32 and macOS presenters are
standalone Sun host-smoke helpers, not the production MoUI route. The Linux
branch of that helper is a no-op; production Linux presentation remains the
host CPU present target.

The CPU renderer's host seam is `moui_sun/host`: a surface/presenter contract,
a keyed asset source, and a font source with deterministic in-memory
implementations. `moui_sun/host/native` delegates to `NativeSurface`, the
macOS probe, and the platform font-query bridge. Present and asset failures
stay typed instead of raising through the renderer. The boundary is described
in [host-adapter.md](host-adapter.md), and the honest desktop/mobile matrix is
[host-targets.md](host-targets.md).

### iOS presentation boundary

`moui_sun/host/ios` adds a CPU-only `HostSurface` for a `UIView` and
`CALayer`. It presents an `RgbaFrame` through `CALayer.contents` as a
premultiplied RGBA `CGImage`, with the logical size, scale factor, and
top-down/bottom-up orientation handled explicitly. Its CoreText bridge reuses
the accepted native CoreText implementation behind `TARGET_OS_IPHONE`
conditionals; iOS does not introduce a separate MoonBit text stack. The route
is compiled by `scripts/ios/build.sh` against the iPhone simulator SDK and is
documented in [ios-route.md](ios-route.md). The macOS CI job observed a passing
simulator proof on 2026-12-19, so the host matrix records iOS as `supported` at
the build/present-route level. Individual renderer capabilities remain
`unknown` on iOS, and the route does not claim an iOS Metal backend or
physical-device L3.

### HarmonyOS presentation boundary

`moui_sun/host/harmonyos` adds a CPU-only `HostSurface` over an ArkUI
`XComponent` surface id. The source-only OHOS adapter creates an
`OHNativeWindow`, configures an RGBA_8888 CPU-write buffer through the
`OH_NativeWindow`/`OH_NativeBuffer` path, copies the validated `RgbaFrame`
rows, and flushes the buffer. Its typed ArkGraphics2D bridge discovers platform
families, decodes face metrics and UTF-32 measurements, registers bundled font
bytes, and resolves a system family name; HarmonyOS does not introduce a
separate MoonBit text stack.

The route is documented in [harmonyos-route.md](harmonyos-route.md). This Linux
host has no HarmonyOS SDK, device, or emulator, so the host matrix records
HarmonyOS as `partial`: only the portable shim, RGBA converter, payload
decoders, host tests, and shared smoke-scene checksum are observed. The OHOS
compile/link, `OHNativeWindow` presentation, ArkUI text runtime behavior, and
all 17 HarmonyOS capability cells remain unknown. HarmonyOS is not supported
and does not claim an OHOS GPU backend.

### Android presentation boundary

`moui_sun/host/android` adds a CPU-only `HostSurface` over a Java `Surface` or
native `ANativeWindow`. The JNI adapter acquires the window with
`ANativeWindow_fromSurface` or an explicit acquire, configures
`WINDOW_FORMAT_RGBA_8888`, and presents with
`ANativeWindow_lock`/`ANativeWindow_unlockAndPost`; logical size and scale are
applied when the buffers geometry is configured. The Android text bridge uses
the platform `android.text.TextPaint`/`android.graphics.Paint` stack and does
not introduce a second MoonBit text stack.

`scripts/android/build.sh` and the Android CI job compile the adapter for
`arm64-v8a` and `x86_64`; the CI job observed both artifacts and the host
JVM/JNI checksum proof on 2026-12-19 (NDK 26.3.11579264, API 28). The route is
still `partial`: the Linux host can run only the deterministic offscreen/JVM
proof, not an Android `ANativeWindow` or `android.text` call. A managed emulator
or physical-device proof is required before Android can become `supported`.
HarmonyOS remains a separate source-only `partial` route. See
[android-route.md](android-route.md).

### Wasm-gc presentation boundary

`moui_sun_renderer/moon.mod` includes `wasm-gc` while the native provider
package keeps `preferred_target = "native"`. The wasm-only
`moui_sun_renderer/web` package owns a `HostSurface` implementation over a
`sun_web` canvas2d bridge (`putImageData`) and a browser `AssetSource` over
preloaded assets with `MemoryAssetSource` fallback. It does not import
`softbuffer`, native softbuffer stubs, Metal, or `moonbitlang/x/fs`.

File-backed APIs now live in native-only subpackages
(`@host_native.FileAssetSource`, `@text_native.FileFontLoader`, and the
`@text_native` font-file helpers). Portable text code registers fonts through
`TextSystem::register_font_asset` and any `AssetSource`; the browser adapter and
embedded memory fonts therefore avoid `@fs` entirely. The route and its
verified/partial/unknown cells are documented in [wasm-route.md](wasm-route.md).

## Dependency boundary

The base dependency is the exact published `wzzc-dev/moui@0.11.2` Mooncakes
release. The root `moon.work` contains only the Sun workspace modules, so there
is no live external sibling checkout, local path override, committed source
snapshot, or MoUI commit pin in blocking CI. Never copy MoUI source into this
repository; if a source pin ever becomes unavoidable, use a Git submodule,
never committed code.

`moui_sun` and `moui_sun_renderer` never import or link `moui_skia` or
`moui_skia_renderer`. Skia is allowed only in the optional, non-default
performance benchmark source (or a future owner-managed parity/reference
package); it is not in runtime closure and not a default CI requirement.
`tools/validate-release-closure.mjs` scans the production workspace manifests
and fails on a production Skia dependency. It also rejects a Skia module named
directly in the root `moon.work` and resolves the production runtime closure to
confirm it never reaches a Skia module.

The example and benchmark directories are outside the default workspace because
the MoUI example modules they import are not selected by the default workspace.
Their direct MoUI dependencies are pinned to `0.11.2`.

## Release boundary

`checks/release-modules.json` is the release ownership catalog for this lab.
It records the Sun runtime closure, forbidden Skia runtime dependencies, and
the optional Skia benchmark directory. Stage 2 has no `moon publish`, release
tags, or release automation. Publishing or creating `moui-mbt/moui_sun`
releases is a later owner decision.

The owner path is documented in [`CHANGELOG.md`](../CHANGELOG.md),
[`docs/releases/README.md`](releases/README.md),
[`docs/releases/0.12.0-checklist.md`](releases/0.12.0-checklist.md), and
[`docs/api-stability.md`](api-stability.md). Both modules remain at `0.11.0`;
`0.12.0` is a recommendation and has not been released, tagged, or published.
The exact version, dependency, root workspace, and maturity claims are checked
by [`tools/validate-release-readiness.mjs`](../tools/validate-release-readiness.mjs)
and the local gate [`scripts/check-release.sh`](../scripts/check-release.sh).

## Evidence boundary

Headless Xvfb, CI, and parity results are behavior evidence. They are not
physical-desktop L3 evidence and must not be labeled as L3. A matching
desktop/device run with the presentation route observed is still required for
an L3 claim.
