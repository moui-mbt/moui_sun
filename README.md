# MoUI-Sun

External lab for the experimental Sun CPU raster renderer. The renderer,
examples, tests, benchmarks, parity tooling, and release catalog are developed
here. The main [MoUI](https://github.com/wzzc-dev/MoUI) repository keeps only
the public `RendererFamily::Sun` / `RendererBackendKind::SunRasterNative`
compatibility surface plus the CLI module mapping.

## Registry dependencies

MoUI is consumed only from Mooncakes. The workspace pins the published release
exactly; there is no sibling checkout, local path override, or commit pin.

- `wzzc-dev/moui@0.11.0`
- `wzzc-dev/moui_skia@0.11.0`
- `wzzc-dev/moui_skia_renderer@0.11.0`

`moon.work` contains only the Sun core, provider, tests, and tooling. A clean
clone of this repository needs no other checkout:

```sh
git clone https://github.com/moui-mbt/moui_sun.git
cd moui_sun
moon update
moon check --target native
```

The source directories `examples/showcase`, `examples/chrome_demo`, and
`benchmarks/performance_budget` remain in the lab, but are not workspace
members. They import the MoUI example modules `examples/showcase`,
`examples/chrome_demo`, and `examples/excel`, which are not published to
Mooncakes. Those entrypoints cannot be built in a registry-only workspace until
the example modules are published; their direct MoUI dependencies are already
pinned to `0.11.0`. The default workspace and CI do not run them.

## Local commands

Run from this repository's root:

```sh
moon update
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
moon fmt --check
moon check --target native
moon test moui_sun/graphics --target native
moon test moui_sun/text --target native
moon test moui_sun/renderer --target native
moon test moui_sun/softbuffer --target native
moon test moui_sun_renderer --target native
moon test tests/golden --target native
moon test tools/capabilities --target native
```

The explicit package list avoids walking desktop backend packages that only
compile on their matching host. CI covers Linux, macOS, and Windows: Linux runs
metadata, formatting, native checks, Sun tests, and visual parity; macOS runs
the Sun tests plus host smokes; Windows runs the Sun core and provider tests.

## Visual evidence

```sh
node scripts/visual-control-matrix.mjs --renderer sun --out artifacts/vm-sun --keep-rgba
node scripts/visual-control-matrix.mjs --renderer skia --out artifacts/vm-skia --keep-rgba
node scripts/visual-parity-gate.mjs --sun artifacts/vm-sun --skia artifacts/vm-skia \
  --max-avg 3 --max-worst 10 --report artifacts/visual-parity.json
```

Showcase screenshots are not part of the registry-only checks because the
Showcase module that Sun's example entrypoints import is not in the registry.

`artifacts/` is gitignored and is never part of a commit.

## Evidence boundary

Headless Xvfb and CI runner results are behavior evidence. They are not
physical-desktop L3 evidence and must not be labeled as L3. Matching
desktop/device evidence, with the presentation route actually observed, is the
only route to an L3 claim.

## Stage 2 gates

This repository owns the Sun release catalog. Stage 2 does not publish
modules, create release tags, or add release automation. The migration PR stays
unmerged for the owner.
