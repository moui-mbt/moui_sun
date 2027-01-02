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
moon test tests/macos_metal_stroke_smoke --target native
moon run tests/macos_metal_stroke_smoke --target native
node --test scripts/run-macos-metal-stroke-proof.test.mjs
node scripts/run-macos-metal-stroke-proof.mjs
```

On Linux and Windows the package compiles only the portable C fallback
(`native/sun_metal_unavailable.c`); the macOS prebuild in
`moui_sun_renderer/build.mbtx` compiles and links the Objective-C++/Metal
sources only on Darwin. Device-backed tests skip at runtime on hosts without a
Metal device.

The hosted GitHub Actions macOS runner observed the internal Metal offscreen
path render all five shared stroke fixtures twice in PR #170 CI run
`53096454506` (macOS job `164419431992`, implementation head
`a59535fef7e52e6f6053ff89eecba12d914f117b`, fresh base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) under boundary
`macos-hosted-runner-metal-offscreen-stroke-proof-not-physical-hardware-not-physical-desktop-L3`.
Report status was `passed`, every feature had `probe_count=4`, positive
non-clear pixels, byte-identical repeat pixels, equal repeat FNV-1a64
checksums, zero probe mismatches, and identical fresh-run feature lines:
`stroke_rect` 816 /
`2479298538802297477`, `stroke_rounded_rect` 664 /
`17467140342602808685`, `stroke_rounded_rect_brush_solid` 832 /
`9000933066968507829`, `stroke_rounded_rect_brush_linear` 832 /
`11052276977107967181`, and `stroke_rounded_rect_brush_radial` 520 /
`8584552081798433317`. The uploaded
`moui-sun-macos-metal-stroke-evidence` artifact ID `18384247376` had API size
2359 bytes and digest
`sha256:0cfd2a74c90b158f651e03917c9244ca35a5d5c8f07131d613b1672d9562b2cf`,
matching the downloaded zip bytes; exact canonical lines and CI facts are in
`docs/parity.md` (Metal offscreen stroke proof). Metal's stroke lowering is an
inside-only SDF ring, so these observed checksums are recorded only and are
not compared with Vulkan/GLES/D3D12 tessellation checksums. This is virtualized
hosted-runner Metal offscreen evidence only, not physical GPU hardware,
physical-desktop L3, presentation, timing/presentMs, full stroke parity,
cross-driver byte equality, competitor comparison, gate pass, or promotion;
GPU and desktop remain partial. Without a Metal device, the smoke emits the
exact `SKIP:` line and null proof fields, never a pass. Local Linux runs
cannot claim macOS Metal pixels.
