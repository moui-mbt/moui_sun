# Paired Sun vs NSGo evidence (item 570)

Same-host, interleaved, release-only measurements of the matched
raster-playback intersection. Raw reports are kept verbatim; `summary.json`
is generated from them by `../paired/build-summary.mjs` and checked by
`../paired/validate_paired.mjs` (fail-closed: every derived number is
recomputed from the raw reports).

## Protocol

- Host: Intel(R) Xeon(R) Gold 5218 CPU @ 2.30GHz (2294.608 MHz reported),
  linux/x86_64, no battery present, power mode `ac`, shared host with load
  average ~7.5–9.8 during the runs.
- Toolchains: Go `go1.27.5` (`GOTOOLCHAIN=local`), MoonBit
  `moon 0.1.20261126` / `moonc v1.0.0-rc1+3c0520448`, Node `v26.13.0`.
- Sun: `moon run tests/cpu_bench --target native --release -- --warmup 1
  --samples 7 --iterations 1`. Timed boundary: `SunRasterRenderer::render`
  over a prebuilt `DrawCommand` batch on a retained renderer.
- NSGo: `go build -trimpath -ldflags='-s -w'` then
  `nsgo-bench --playback --build-mode release --warmup 1 --samples 7 …`.
  Timed boundary: `nsgotest.Render` over a `Drawing` built once before
  timing (layer offscreen `Source()` recorded once), so Drawing
  construction is excluded. `nsgotest.Render` does not consume the
  recorded ops — re-rendering one `Drawing` is byte-identical (verified
  directly against the pinned module).
- Interleaving: round 1 runs NSGo first, then Sun; round 2 reverses the
  order. Correctness gates run before any timing on both sides.
- Pins verified before and after the runs: NSGo tag
  `v0.7.1-nightly.20261227` (tag object
  `cd4cd4ed6ed5ce11dc68026dbee44f3641695715` dereferences to
  `06aaa171e966189e5dfdf5729cbfae9d06911d65`, checked with
  `git ls-remote`), NSGo `go.mod` floor `go 1.27.5`, and font SHA-256
  `5c1247acef7f2b8522a31742c76d6adcb5569bacc0be7ceaa4dc39dd252ce895`
  (also enforced fail-closed inside the harness).

## Matched intersection and gate

Eight scenes execute the same recorded-op raster work on both sides:
`rect`, `rounded`, `gradient`, `text`, `image`, `clip`, `transform`,
`layer`. Checksums are per-side only and are never required to agree
across implementations. The gate is **Sun p95 ≤ 1.1× NSGo p95 in every
round**; it was evaluated honestly and **failed** on 7 of 8 scenes:

| scene | Sun p95 (ms) | NSGo p95 (ms) | Sun/NSGo | gate |
| --- | ---: | ---: | ---: | --- |
| rect | 1.869, 2.518 | 2.458, 2.215 | 0.760, 1.137 | failed (round 2) |
| rounded | 6.507, 6.686 | 4.014, 4.011 | 1.621, 1.667 | failed |
| gradient | 9.036, 10.912 | 7.317, 6.954 | 1.235, 1.569 | failed |
| text | 3.648, 3.855 | 4.962, 4.741 | 0.735, 0.813 | passed |
| image | 6.128, 6.492 | 3.144, 2.885 | 1.949, 2.250 | failed |
| clip | 6.478, 6.795 | 2.635, 2.480 | 2.458, 2.740 | failed |
| transform | 7.891, 8.134 | 3.373, 3.297 | 2.340, 2.467 | failed |
| layer | 32.317, 33.638 | 15.684, 22.703 | 2.061, 1.482 | failed |

No superiority claim is made. The only passing scene (`text`) shows Sun
faster in both rounds, but a single-scene pass is not a toolkit claim.

## Non-matched boundaries (no ratio computed)

- `shadow` (Sun) vs `shadow-cards-only` (NSGo): Sun draws four cached
  `DrawShadow` commands plus a live `PushFilter(Blur(8.0))` over three
  cards; NSGo expresses only the four `SetShadow` cards and has no
  public blur-filter equivalent. Sun p95 24.011 / 23.495 ms and NSGo
  cards-only p95 12.495 / 13.780 ms are recorded for reference only.
- Full NSGo app / GTK4-GSK frames: no displayless capture path
  (`Scope.Capture` returns `CodeUnavailable`); a display-backed run is
  required before any native-frame claim.
- The default (build+render) NSGo mode, which also times `Drawing`
  construction, is a different work class from Sun's prebuilt-batch
  timing and is never pooled with it. The earlier nine-scene debug
  report in `testdata/example-report.json` stays probe evidence only.

## Semantic equivalence notes

Geometry, colors, counts, and blend modes are ported per scene, but the
two rasterizers still differ internally: Sun interpolates gradients in
8-bit byte space (`lerp_color`) and samples images bilinearly in
premultiplied space; Cairo interpolates gradient stops as doubles and
samples image surfaces with its default (good-quality) filter. Sun's
text uses its own shaper over a family-less `FontSpec{size, weight}`,
while NSGo pins DejaVu Sans Bold through Pango. Those differences are
why this is a raster-playback comparison of equivalent scene work, not a
pixel-identity or "same renderer" claim.
