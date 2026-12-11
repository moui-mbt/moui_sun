# MoUI-Sun

External lab for the experimental Sun CPU raster renderer. The renderer,
examples, tests, benchmarks, parity tooling, and release catalog are developed
here. The main [MoUI](https://github.com/wzzc-dev/MoUI) repository keeps only
the public `RendererFamily::Sun` / `RendererBackendKind::SunRasterNative`
compatibility surface plus the CLI module mapping.

## Sibling MoUI checkout

The workspace intentionally depends on MoUI through a sibling checkout. Clone
the two repositories so this exact relative path exists:

```text
parent/
  MoUI/
  MoUI-Sun/
```

From `MoUI-Sun`'s parent directory:

```sh
git clone https://github.com/wzzc-dev/MoUI.git MoUI
git -C MoUI checkout 47f71a7416b986ee7f5413a82f92ee6c88c28a1b
git clone https://github.com/wzzc-dev/MoUI-Sun.git MoUI-Sun
```

`moon.work` uses `../MoUI/moui`, `../MoUI/moui_skia`,
`../MoUI/moui_skia_renderer`, and the sibling example modules. If `../MoUI` is
missing, fail closed with:

```sh
node scripts/check-sibling-mo-ui.mjs --require-pinned
```

The message names the exact expected path and the missing modules. CI checks
out MoUI at the pinned commit; the nightly drift job may use `main` but only
reports, it does not advance the pin.

## Local commands

Run from this repository's root:

```sh
node scripts/check-sibling-mo-ui.mjs --require-pinned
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

The explicit package list avoids walking sibling desktop backend packages that
only compile on their matching host.

## Visual evidence

```sh
node scripts/visual-control-matrix.mjs --renderer sun --out artifacts/vm-sun --keep-rgba
node scripts/visual-control-matrix.mjs --renderer skia --out artifacts/vm-skia --keep-rgba
node scripts/visual-parity-gate.mjs --sun artifacts/vm-sun --skia artifacts/vm-skia \
  --max-avg 3 --max-worst 10 --report artifacts/visual-parity.json
bash scripts/capture-showcase-sun.sh --out artifacts/showcase-sun.png --section 0
```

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
