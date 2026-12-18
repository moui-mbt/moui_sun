# Sun CPU raster benchmark

`tests/cpu_bench` is a deterministic native benchmark for the public Sun CPU
raster stack. It builds representative `moui` draw-command batches and renders
them through `SunRasterRenderer`; it does not time a private micro-kernel. The
benchmark stays inside the workspace `tests` member, consumes the registry MoUI
package, and never links Skia or a vendored MoUI checkout.

## Run it

From the workspace root:

```sh
moon run tests/cpu_bench --target native -- \
  --json-out artifacts/cpu-bench/report.json \
  --md-out artifacts/cpu-bench/report.md
```

Useful options:

```text
--warmup <n>             untimed iterations before sampling (default 1)
--samples <n>            measured samples per scene (default 7, minimum 5)
--iterations <n>         render iterations inside each sample (default 1)
--json-out <path>        machine-readable report
--md-out <path>          compact Markdown table
--compare-baseline <p>   structural and checksum comparison
--smoke                  CI mode: 1 warmup, 5 samples, 1 iteration
```

Compare a run with the checked-in baseline:

```sh
moon run tests/cpu_bench --target native -- \
  --json-out artifacts/cpu-bench/report.json \
  --md-out artifacts/cpu-bench/report.md \
  --compare-baseline tests/cpu_bench/baseline.json
```

The comparison prints `current / baseline` ratios per scene. It exits non-zero
only for unreadable or malformed baseline data, missing scenes, NaN statistics,
unsupported renderer commands, or a changed frame checksum. Wall-clock ratios
are evidence, not a merge gate.

For the bounded CI smoke:

```sh
moon run tests/cpu_bench --target native -- \
  --smoke \
  --json-out artifacts/cpu-bench/smoke.json \
  --md-out artifacts/cpu-bench/smoke.md
node tests/cpu_bench/validate_report.mjs \
  artifacts/cpu-bench/smoke.json \
  artifacts/cpu-bench/smoke.md \
  --smoke
```

`validate_report.mjs` checks the schema, fixed 512x512 scene size, complete
scene set, finite statistics, sample counts, checksums, and Markdown rows. It
does not compare absolute timings.

## Scenes

All scenes use a 512x512 physical surface at scale factor 1.0. Each scene starts
with a clear and then issues a fixed draw-command batch.

| id | representative work |
| --- | --- |
| `rect` | 64-cell grid of opaque and translucent axis-aligned `FillRect` |
| `rounded` | 36 rounded fills with mixed solid/brush paints and outline rings |
| `gradient` | four large diagonal linear-gradient rounded cards and eight bars |
| `shadow` | four rounded drop shadows plus a full-surface live blur filter |
| `text` | eight 32 px text runs with a warm glyph-mask cache |
| `image` | eight bilinear-scaled PNG image draws |
| `clip` | four narrow clip bands over 72 oversized rounded rows |
| `transform` | scaled rounded grid plus two rotated linear-gradient cards |
| `layer` | three full-surface layers with opacity, blending, gradients, and rounded content |

The scene batches are fixed geometry and colors. Do not change their size,
iteration count, or contents to make a noisy result look better.

## Methodology

- The clock is `moonbitlang/core/bench`'s native monotonic clock.
- A warmup batch runs before sampling. The default is one warmup.
- Each measured sample reports one iteration unless `--iterations` is greater
  than one; per-iteration values are used for statistics.
- The default run takes seven samples per scene. Five are the required minimum.
- `median_ms` is the per-iteration median. `p95_ms` uses nearest rank; `min_ms`,
  `max_ms`, `mean_ms`, `elapsed_ms`, raw samples, and `iterations_per_second`
  are also reported.
- Every result includes the scene id, description, fixed size, sample count,
  unsupported-command count, and an FNV-1a checksum of the presented RGBA frame.
- The committed baseline at `tests/cpu_bench/baseline.json` was recorded with
  two warmups and 21 samples on Linux x86_64. Its `history` object keeps every
  optimization round: round 1 records three independent 7-sample runs, and
  round 2 records six pre-change and three post-change 21-sample runs.

The benchmark is intentionally a CPU raster benchmark. It does not claim GPU,
presentation-latency, or physical-desktop performance.

## Round 1: gradient and transform

Medians below are the median of three independent 7-sample runs on the Linux
x86_64 development host. Ratios are `after / before`; speedups are
`before / after`.

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 5.466900 | 5.512434 | 1.0083 | 0.99x |
| `rounded` | 28.300609 | 28.262126 | 0.9986 | 1.00x |
| `gradient` | 151.564995 | 73.123682 | 0.4825 | 2.07x |
| `shadow` | 95.202002 | 91.055100 | 0.9564 | 1.05x |
| `text` | 7.802087 | 7.720104 | 0.9895 | 1.01x |
| `image` | 108.638030 | 105.961875 | 0.9754 | 1.03x |
| `clip` | 34.188378 | 33.201510 | 0.9711 | 1.03x |
| `transform` | 482.859039 | 36.464936 | 0.0755 | 13.24x |
| `layer` | 202.412272 | 195.676660 | 0.9667 | 1.03x |

Every non-optimized scene remains within 5% of the pre-optimization baseline.
The `rect` ratio is the only slower result and is 0.8% above the recorded
median, inside the guard band and within the host's run-to-run noise.

The two recorded optimizations are:

- `gradient`: hoist the linear-gradient geometry constants into the draw
  sampler and use an exact opaque-destination SourceOver coverage blend.
- `transform`: precompute path-edge ray intersections once per 4x4 sample row
  instead of recomputing them for every pixel sample.

Both changes keep the rendered frame checksums identical for all nine scenes.

## Round 2: layer compositing and shadow blur

Medians below are the median of six independent pre-change 21-sample runs
(three from the task worktree before editing and three from a clean worktree at
`de576fe`) and three independent post-change 21-sample runs on the same Linux
x86_64 host. Every run used two warmups, 21 samples, and one iteration per
sample. Ratios are `after / before`; speedups are `before / after`.

| scene | before ms | after ms | ratio | speedup |
| --- | ---: | ---: | ---: | ---: |
| `rect` | 5.436620 | 5.356801 | 0.9853 | 1.01x |
| `rounded` | 27.734528 | 28.765060 | 1.0372 | 0.96x |
| `gradient` | 74.415333 | 75.037513 | 1.0084 | 0.99x |
| `shadow` | 92.139972 | 56.693136 | 0.6153 | 1.63x |
| `text` | 8.240096 | 7.836733 | 0.9510 | 1.05x |
| `image` | 107.187734 | 106.442846 | 0.9931 | 1.01x |
| `clip` | 32.896150 | 34.508645 | 1.0490 | 0.95x |
| `transform` | 35.706822 | 37.379266 | 1.0468 | 0.96x |
| `layer` | 194.360002 | 103.752791 | 0.5338 | 1.87x |

The two optimized scenes clear the round-2 targets: `layer` is 1.87x faster
and `shadow` is 1.63x faster. Every other scene stays within 5% of its
pre-change median; the two closest non-target scenes are `clip` at +4.90% and
`transform` at +4.68%.

The round-2 changes are:

- `layer`: `Canvas::draw_pixmap` and `Canvas::draw_pixmap_rect` now dispatch
  no-filter, no-mask Multiply and Screen composites to a row-wise pixel-buffer
  loop instead of the per-pixel guarded blend path. The new
  `Pixmap::blend_pixmap_multiply_screen` hoists the opacity LUT, source and
  destination row offsets, and dirty-rectangle tracking out of the pixel loop,
  and uses a 256x256 rounded byte-product table for both blend modes. The exact
  alpha compositing arithmetic and rounding are unchanged; SourceOver and
  masked composites still use the general path.
- `shadow`: the vertical separable box-blur pass walks output rows with one
  rolling window sum per column instead of walking columns down a 2048-byte
  stride. Both horizontal and vertical passes use unchecked in-bounds byte
  accesses. The three-pass Gaussian approximation, kernel LUT, and byte
  rounding are unchanged. The shadow mask cache was confirmed to hit for the
  four equal-footprint shadows: the benchmark records one miss and three hits
  per frame.

The rendered frame checksums are identical to round 1 for all nine scenes:

| scene | checksum |
| --- | --- |
| `rect` | `fnv1a32:1441775045` |
| `rounded` | `fnv1a32:4159197229` |
| `gradient` | `fnv1a32:1248592228` |
| `shadow` | `fnv1a32:1010380470` |
| `text` | `fnv1a32:3370805912` |
| `image` | `fnv1a32:2153114261` |
| `clip` | `fnv1a32:753448133` |
| `transform` | `fnv1a32:1044765007` |
| `layer` | `fnv1a32:1582491690` |

White-box coverage for round 2:

- `moui_sun/graphics/canvas_layer_blend_wbtest.mbt` compares the optimized
  Multiply and Screen rect composites against a per-pixel reference across
  opacity values, offsets, and dirty rectangles.
- `moui_sun_renderer/renderer_blur_wbtest.mbt` compares the optimized
  three-pass blur against a reference implementation over multiple sizes and
  radii.
- `moui_sun_renderer/renderer_shadow_cache_wbtest.mbt` checks that four
  equal-footprint shadows produce one cache entry with one miss and three hits,
  and that the counters remain correct on a second frame.

## Correctness checks

The benchmark's checksum is a tripwire, not the complete pixel proof. Before
landing a raster change, run:

```sh
moon test moui_sun/graphics moui_sun/text moui_sun/renderer --target native
moon test moui_sun_renderer --target native
moon test tests/golden --target native
```

White-box tests in `moui_sun/graphics/canvas_shape_source_over_wbtest.mbt`
compare the SourceOver coverage shortcut against the general blend path for
opaque and non-opaque destinations, and compare the scanline path fill against
a direct implementation of the former 4x4 sample loop for both fill rules and
an affine transform.
