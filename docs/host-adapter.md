# Host adapter boundary

`moui_sun/host` is the portable seam between the Sun CPU renderer and a
desktop, mobile, embedded, or test host. It contains contracts and deterministic
in-memory implementations only; it does not import a native windowing or
third-party graphics library.

## Contracts

- `HostSurface` owns logical metrics, pixel-size conversion, resize, and RGBA
  present. `HostSurfaceMetrics` keeps logical size and scale together, and
  `RgbaFrame` carries the row stride explicitly.
- `AssetSource` reads keyed bytes and returns `MissingAsset` or
  `UnreadableAsset` instead of raising through the renderer.
- `HostFontSource` resolves font bytes and platform font discovery. Missing or
  unreadable files use `AssetError`; a failed platform query uses
  `PlatformFontQueryFailed`.
- Present failures keep the existing typed `PresentError` inside
  `HostError::PresentFailed`; backend-specific present failures use
  `HostError::PresentBackendFailed`. Adapters do not flatten errors to an
  untyped panic, and font registration failures use
  `HostError::PlatformFontRegisterFailed`.

`MemorySurface`, `MemoryAssetSource`, and `MemoryFontSource` provide
deterministic success and failure paths for tests and embedded hosts.

## Native adapters

`moui_sun/host/native` is the desktop implementation:

- `FileAssetSource` lives in `moui_sun/host/native`; the portable host package
  no longer imports `moonbitlang/x/fs`.
- `NativeHostSurface` converts logical metrics to pixels and delegates present
  validation and upload to `moui_sun/softbuffer`'s `NativeSurface`.
- `NativeFontSource` delegates to the checked-in
  `moui_sun/host/font_query` platform bridge and returns typed asset errors for
  missing or unreadable font files.
- `host_is_macos()` delegates to the existing runtime macOS probe.
- `host_os_code()` delegates to the same dependency-free C shim and returns
  `1` macOS, `2` Linux, `3` Windows, or `0` other for bind-time backend
  negotiation.

The native package is the only host package that imports `softbuffer`. The
portable `moui_sun/host` package remains usable by tests and future non-native
hosts without that dependency.

## Consumers

- `NativeSurface::present_host_frame` accepts a `RgbaFrame` and returns
  `Result[Unit, HostError]`; `NativeHostSurface` uses that path.
- `moui_sun/text` exposes the portable `TextSystem::register_font_asset` entry
  point over any `AssetSource`; `moui_sun/text/native` keeps the native
  `read_file_result`, file loader, and `register_font_file` helpers.
- `moui_sun/host/web` provides `BrowserAssetSource` over the `sun_web` asset
  bridge with `MemoryAssetSource` fallback. `moui_sun_renderer/web` provides
  the canvas2d `HostSurface` and CPU provider.
- The renderer provider and text resolver consume the moved public platform
  font-query bridge instead of owning their own native stub.

`moui_sun/host/ios` is a native-only iOS adapter. `IosHostSurface` presents
Rgba frames through `CALayer.contents`, and `IosFontSource` plus the typed
CoreText bridge provide platform font discovery and measurement. Its portable
fallback returns typed failures on non-iOS links. The route is compiled by
`scripts/ios/build.sh`; see [ios-route.md](ios-route.md).

The portable `android_host_surface` constructor in `moui_sun/host` remains a
typed `UnsupportedHost` fallback. The native Android route lives in
`moui_sun/host/android`: `AndroidHostSurface` presents through a JNI
`ANativeWindow` bridge and `AndroidFontSource` uses the `android.text` platform
bridge. `scripts/android/build.sh` compiles both `arm64-v8a` and `x86_64`; see
[android-route.md](android-route.md). `moui_sun/host/harmonyos` adds a
source-only OHOS/ArkUI CPU adapter and typed ArkGraphics2D text bridge; see
[harmonyos-route.md](harmonyos-route.md). It is not wired into
`moui_sun_renderer::raster()` or treated as a shipping provider, and no OHOS
build or runtime proof has been observed.

The checked-in support matrix is
[`checks/host-targets.json`](../checks/host-targets.json), described in
[host-targets.md](host-targets.md).
