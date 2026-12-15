# Source provenance

This internal backend is derived from the MoUI main-branch package
`wzzc-dev/moui_metal_renderer` owned by `wzzc-dev/MoUI`.

- Source repository: `wzzc-dev/MoUI`
- Source commit: `40333db40c4e94ee57227625e1e526f3fe4b4efb`
- Source directory: `moui_metal_renderer/`
- Destination: `moui_sun_renderer/metal/` in `moui-mbt/moui_sun`

The MoonBit implementation, Objective-C++ bridge, embedded Metal shaders,
presentation smoke, capabilities, text cache integration, and whitebox tests
were copied from that source. `native_text_engine.mbt` and
`text_protocol.mbt` retain their original `wzzc-dev` namespace provenance; the
protocol was copied from `moui_text_providers/text_protocol/text_protocol.mbt`
and the CoreText provider from `moui_text_providers/coretext/coretext_text.mbt`
at the same MoUI commit so the backend no longer imports a separate text
provider package at runtime.

Local changes made during the import:

- removed the public `metal()` provider and `metal-direct` identity;
- implemented the internal `SunBackend` contract as `SunMetalBackend`;
- added a portable C-only fallback for Linux/Windows;
- added the macOS-only prebuild and link configuration;
- added runtime device skips for device-backed tests;
- added the executable `tests/macos_metal_smoke` smoke;
- updated stale package paths in capability notes and this README.

The source remains under the `wzzc-dev/*` package namespace and keeps the
upstream Apache-2.0 licensing.
