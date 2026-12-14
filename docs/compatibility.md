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

The core module names and versions stay fixed:

| Module | Version | Role |
|---|---|---|
| `wzzc-dev/moui_sun` | `0.10.7` | CPU raster stack |
| `wzzc-dev/moui_sun_renderer` | `0.10.7` | MoUI renderer provider |

The base dependency is the exact published registry release
`wzzc-dev/moui@0.11.0`. Sun tests that exercise the reference path pin
`wzzc-dev/moui_skia_renderer@0.11.0`, and the benchmark source pins
`wzzc-dev/moui_skia@0.11.0`. There is no sibling checkout, local path override,
or MoUI commit pin in blocking CI.

The example and benchmark directories are outside the default workspace because
the MoUI example modules they import are not published to Mooncakes. Their
direct MoUI dependencies are still pinned to `0.11.0` for when those modules
become available.

## Release boundary

`checks/release-modules.json` is the release ownership catalog for this lab.
Stage 2 has no `moon publish`, release tags, or release automation. Publishing
or creating `moui-mbt/moui_sun` releases is a later owner decision.

## Evidence boundary

Headless Xvfb, CI, and parity results are behavior evidence. They are not
physical-desktop L3 evidence and must not be labeled as L3. A matching
desktop/device run with the presentation route observed is still required for
an L3 claim.
