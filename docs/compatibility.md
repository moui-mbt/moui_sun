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

The base dependency stays `wzzc-dev/moui@0.10.7`. CI pins MoUI at
`47f71a7416b986ee7f5413a82f92ee6c88c28a1b` for blocking jobs. The nightly
drift job may inspect MoUI `main`, but it reports only and does not advance the
pinned base.

## Release boundary

`checks/release-modules.json` is the release ownership catalog for this lab.
Stage 2 has no `moon publish`, release tags, or release automation. Publishing
or creating `wzzc-dev/MoUI-Sun` releases is a later owner decision.

## Evidence boundary

Headless Xvfb, CI, and parity results are behavior evidence. They are not
physical-desktop L3 evidence and must not be labeled as L3. A matching
desktop/device run with the presentation route observed is still required for
an L3 claim.
