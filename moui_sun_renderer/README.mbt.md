# MoUI Sun Renderer

Experimental MoonBit-native Sun renderer for `wzzc-dev/moui`. One public
provider, `raster()` with id `sun-raster`, selects between the all-platform
`moui_sun` CPU raster backend and the internal Metal, Vulkan, and GLES backends
at bind time. Selection order is Metal > Vulkan > CPU on macOS, Vulkan > GLES >
CPU on Linux and Windows, and GLES > CPU on Android; Windows is compatible
with a future `D3D12 > Vulkan > GLES > CPU` insertion. CPU fallback reasons
distinguish a missing loader from a failed probe, and any bind or GPU frame
failure falls back to CPU once with a full repaint, never per frame.

GLES uses only system EGL/GLES APIs, renders an offscreen RGBA8 PBuffer target
from the shared 76-byte visual wire geometry, and reads back with
`glReadPixels`; Linux resolves the loader dynamically, Android links NDK system
libraries, and macOS/Windows use a typed loader-missing shim. The evidenced
pixels are limited to clear, rect, rounded rect, and two-stop linear/radial
gradients on the deterministic 64x32 proof scene. Text, images, paths, shadows,
layers, filters, shader effects, rounded/path clips, platform views, and
overlays route to the CPU companion.

The GLES smoke is run with `moon test tests/gles_smoke --target native`,
`EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 moon run tests/gles_smoke
--target native`, and `node scripts/run-gles-smoke.mjs`. The wrapper writes
`artifacts/gles-smoke/report.json`, requires byte-identical repeat pixels and
equal FNV-1a64 checksums when available, records the driver/renderer string,
and labels Linux offscreen evidence `offscreen-gles-not-physical-desktop-L3`
or Android host simulation `offscreen-gles-android-host-sim`. A missing EGL
loader/display prints `SKIP:`; llvmpipe offscreen proof is legitimate runtime
evidence but is not physical-desktop L3, physical Android device proof, or a
swapchain/native-window presentation claim.

The provider and its release catalog live in the external
[MoUI-Sun lab](https://github.com/moui-mbt/moui_sun). The main MoUI repository
keeps `RendererFamily::Sun`, `RendererBackendKind::SunRasterNative`, the
`sun`/`sun-raster-native` labels, and the CLI's `--renderer sun` mapping. The
internal Metal, Vulkan, and GLES backends are not a second MoUI provider and are
not registered in any composition root. GPU maturity remains `partial`.
