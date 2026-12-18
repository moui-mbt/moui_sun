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
  two warmups and 21 samples on Linux x86_64. Its `history` object records the
  pre- and post-optimization medians from three independent 7-sample runs.

The benchmark is intentionally a CPU raster benchmark. It does not claim GPU,
presentation-latency, or physical-desktop performance.

## Recorded baseline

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
