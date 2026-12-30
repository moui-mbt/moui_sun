# Sun Metal backend (internal)

Internal macOS backend for the single public Sun provider. This module is not a
second MoUI renderer provider and is not registered in a composition root. It
is selected behind `wzzc-dev/moui_sun_renderer::raster()` only when the host is
macOS, the `HostSurface` has a compatible native surface, and the Metal device
probe succeeds. A failed Metal bind falls back to the CPU backend once.
Binding succeeds only with a CPU presenter on the same surface: the session
is a Metal hybrid, and a frame carrying a `backdrop-blur` material is gated
before submission to the pre-bound CPU companion once, after which the
session stays on CPU. A surface without a CPU presenter cannot bind the
hybrid, so the provider falls back to CPU exactly as a failed Metal bind
does.

The direct-Metal implementation, Objective-C++ bridge, embedded shaders, text
cache integration, capabilities, and native smoke were imported from MoUI's
former `moui_metal_renderer/` package. See `PROVENANCE.md` for the exact source
commit and path mapping. There is no `metal()` provider and no public
`metal-direct` provider id; the only public identity is `sun-raster`.

Where to read the code: `provider.mbt` owns the backend lifecycle and
`RendererSession` bridge, `renderer.mbt` owns frame presentation,
`metal_geometry.mbt` walks the plan into the frame's buffers,
`metal_geometry_wire.mbt` is the byte layout and the code values MSL interprets,
`metal_geometry_scopes.mbt` the clip/filter/layer stack and pass slots,
`metal_text.mbt` and `metal_image.mbt` the two caches, and
`native/metal_renderer.mm` + `native/metal_shaders.h` the Metal bridge and its
embedded shader source. `coretext_text.mbt` and `text_protocol.mbt` keep the
text-provider protocol local to this backend, so Sun does not add a text-provider
runtime dependency.

The public provider is used like this:

```moonbit nocheck
@runtime.run_app("MoUI Showcase", runtime)
  .render(@render_sun.raster())
  .backend(@macos.entry())
  .run()
```

Evidence commands on macOS:

```sh
moon test moui_sun_renderer/metal --target native
moon run tests/macos_metal_smoke --target native
```

On Linux and Windows the package compiles only the portable C fallback
(`native/sun_metal_unavailable.c`); the macOS prebuild in
`moui_sun_renderer/build.mbtx` compiles and links the Objective-C++/Metal
sources only on Darwin. Device-backed tests skip at runtime on hosts without a
Metal device.
