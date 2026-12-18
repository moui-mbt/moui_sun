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

## Dependency boundary

The base dependency is the exact published `wzzc-dev/moui@0.11.0` release,
vendored as a complete source snapshot at `vendor/MoUI` and selected by the
root `moon.work` as `./vendor/MoUI/moui`. `vendor/MoUI/VENDOR.md` records the
tag, commit SHA, and snapshot date. There is no live external sibling checkout,
local path override, or MoUI commit pin in blocking CI.

`moui_sun` and `moui_sun_renderer` never import or link `moui_skia` or
`moui_skia_renderer`. Skia is allowed only in the optional, non-default
performance benchmark source (or a future owner-managed parity/reference
package); it is not in runtime closure and not a default CI requirement.
`tools/validate-release-closure.mjs` scans the production workspace manifests,
skips non-workspace modules inside the vendor tree, and fails on a production
Skia dependency. It also rejects a Skia module named directly in the root
`moon.work` and resolves the production runtime closure to confirm it never
reaches a Skia module.

The complete vendor snapshot includes `vendor/MoUI/moui_skia`,
`vendor/MoUI/moui_skia_renderer`, and upstream's workspace file. These are
source references only: `vendor/MoUI/moon.work` is parked as
`vendor/MoUI/moon.work.upstream`, and the root `moon.work` remains the sole
workspace authority.

The example and benchmark directories are outside the default workspace because
the MoUI example modules they import are not selected by the default workspace.
Their direct MoUI dependencies are still pinned to `0.11.0`.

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
