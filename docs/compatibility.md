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

The only MoUI provider is `sun-raster` from `moui_sun_renderer::raster()`.
`sun_cpu` is the existing `moui_sun` raster renderer behind the internal
backend contract. `sun_metal` is the direct-Metal implementation imported from
MoUI's former `wzzc-dev/moui_metal_renderer` package at
`40333db40c4e94ee57227625e1e526f3fe4b4efb`; its source remains under the
`wzzc-dev` namespace but is no longer a separately published provider.

Backend selection is bind-time policy:

- macOS + compatible native surface + successful Metal probe: `sun_metal`
- any Metal bind failure: bind `sun_cpu` once, no per-frame retry
- Linux and Windows: `sun_cpu`

Recovery from a Metal presentation failure is reported as `FallbackToCpu` so
the provider can bind CPU for the next session. Backends never swap inside a
frame.

## Presentation boundary

On Linux and Windows, frames reach the MoUI host through
`HostSurface.cpu_present` and `PresentTarget`. The cross-platform regression in
`moui_sun_renderer/sun_provider_wbtest.mbt` constructs that host-style CPU
present target and asserts a complete frame is presented on Linux, macOS, and
Windows CI.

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
documented in [ios-route.md](ios-route.md). The host matrix keeps iOS `partial`
until CI observes the simulator proof, and the route does not claim an iOS
Metal backend.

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

## Evidence boundary

Headless Xvfb, CI, and parity results are behavior evidence. They are not
physical-desktop L3 evidence and must not be labeled as L3. A matching
desktop/device run with the presentation route observed is still required for
an L3 claim.
