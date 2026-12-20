# Competitive benchmark harness

`run.mjs` runs the checked-in Sun CPU raster benchmark and compares it only
against an explicit, local competitor adapter report. It is a measurement
template, not a leaderboard.

## Safety And Scope

- The harness never downloads, installs, discovers, or executes a competitor
  binary. Competitor data enters only through `--competitor-report <path>`.
- With no competitor report, the output records every named competitor scene as
  `unknown`. It does not invent timings.
- The Sun side is the checked-in `tests/cpu_bench` program in this repository.
- A single paired run produces raw timings and ratios only. It does not establish
  a ranking or superiority claim. See
  [Paired Comparison Protocol](../../docs/competitive-matrix.md#paired-comparison-protocol).

## Run The Sun Side

From the repository root:

```sh
node tools/competitive-bench/run.mjs \
  --out artifacts/competitive-bench/report.json
```

This runs:

```sh
moon run --target native --release tests/cpu_bench -- \
  --warmup 1 \
  --samples 7 \
  --iterations 1 \
  --json-out <temporary>/sun.json \
  --md-out <temporary>/sun.md \
  --compare-baseline tests/cpu_bench/baseline.json
```

The default report includes the Sun baseline and four `unknown` comparison rows
for MyGo, NSGo, CPUI, and GPUI. Each row has nine `unknown` scenes.

To reuse an existing Sun report without rerunning the benchmark:

```sh
node tools/competitive-bench/run.mjs \
  --sun-report artifacts/cpu-bench/report.json \
  --build-mode release \
  --out artifacts/competitive-bench/report.json
```

The Sun report format does not record build mode. Pass `--build-mode` explicitly
when using `--sun-report`, and make it match how that report was produced.

## Options

| option | purpose |
| --- | --- |
| `--out <path>` | JSON output path; default `artifacts/competitive-bench/report.json` |
| `--md-out <path>` | optional Markdown summary |
| `--sun-report <path>` | use an existing `tests/cpu_bench` JSON report |
| `--competitor-report <path>` | explicit competitor adapter report; repeatable |
| `--sun-baseline <path>` | Sun checksum baseline; default `tests/cpu_bench/baseline.json` |
| `--warmup <n>` | Sun warmup iterations; default `1` |
| `--samples <n>` | Sun measured samples; default `7`, minimum `5` |
| `--iterations <n>` | render iterations per sample; default `1` |
| `--build-mode <release\|debug>` | Sun build mode; default `release` |
| `--host-cpu <label>` | Sun host CPU label used for pairing |
| `--host-gpu <label>` | Sun host GPU label used for pairing |
| `--power-mode <label>` | Sun power-mode label used for pairing |
| `--sun-only` | accepted explicitly; this is the default without a competitor report |

The Sun report provides the operating system and architecture. CPU, GPU, and
power mode cannot be inferred safely from it; pass real local labels for those
three fields when a paired comparison is intended.

## Fixed Protocol

The default Sun protocol is a 512x512 physical surface at scale factor 1.0,
one warmup, seven measured samples, one iteration per sample, and release mode.
Raw samples, median, p95, checksum, and unsupported-command count are retained.

The nine fixed scenes are defined in
[`tests/cpu_bench/scenes.mbt`](../../tests/cpu_bench/scenes.mbt):

| scene | representative work |
| --- | --- |
| `rect` | 64-cell grid of opaque and translucent `FillRect` commands |
| `rounded` | 36 rounded fills with mixed paints and outline rings |
| `gradient` | four large diagonal gradients and eight gradient bars |
| `shadow` | four rounded drop shadows and one live blur filter |
| `text` | eight 32 px text runs with a warm glyph-mask cache |
| `image` | eight bilinear-scaled PNG draws |
| `clip` | four narrow clip bands over oversized rounded rows |
| `transform` | a scaled rounded grid and two rotated gradient cards |
| `layer` | three full-surface layers with opacity, blending, gradients, and rounded content |

The adapter must use the same scene geometry, colors, fonts, image inputs,
surface size, scale factor, warmup, sample count, iteration count, and build
intent. A competitor cannot satisfy the pairing gates by copying only scene IDs.

## Competitor Adapter

The machine-readable contract is
[`competitor-report.schema.json`](competitor-report.schema.json). The placeholder
shape below is a template, not a measurement:

```json
{
  "schemaVersion": 1,
  "kind": "moui-sun-competitive-bench-report",
  "observedAt": "<YYYY-MM-DD in Asia/Shanghai>",
  "timezone": "Asia/Shanghai",
  "framework": {
    "id": "<stable lowercase id>",
    "name": "<exact project name>",
    "version": "<exact release or tag>",
    "commit": "<exact commit>",
    "repository": "<official repository>",
    "binarySha256": "<optional local binary hash>"
  },
  "hardware": {
    "os": "<os>",
    "arch": "<architecture>",
    "cpu": "<exact CPU model>",
    "gpu": "<exact GPU model or none>",
    "powerMode": "<observed power mode>"
  },
  "methodology": {
    "sceneWidth": 512,
    "sceneHeight": 512,
    "scaleFactor": 1,
    "warmup": 1,
    "samples": 7,
    "iterations": 1,
    "buildMode": "release",
    "clock": "<clock description>",
    "statistic": "<statistic description>"
  },
  "scenes": [
    {
      "id": "<fixed scene id>",
      "size": { "width": 512, "height": 512 },
      "iterations": 1,
      "sampleCount": 7,
      "checksum": "<framework-specific frame checksum>",
      "unsupportedCommands": 0,
      "correctness": {
        "gate": "passed",
        "reference": "<reference or diff procedure>"
      },
      "statistics": {
        "medianMs": "<measured number>",
        "p95Ms": "<measured number>",
        "minMs": "<measured number>",
        "maxMs": "<measured number>",
        "samplesMs": ["<raw measured samples>"]
      }
    }
  ]
}
```

All nine fixed scene IDs are required exactly once. `samplesMs` must contain
exactly `sampleCount` finite positive values. `sampleCount` must equal
`methodology.samples`. The checksum is framework-specific; it is recorded, not
assumed equal to Sun's pixels. Correctness is a separate gate with a named
reference procedure.

## Pairing Gates

Ratios are emitted only when every gate passes:

| gate | requirement |
| --- | --- |
| `framework-identity` | the competitor is not the Sun baseline |
| `scene-set` | both reports contain the same nine fixed scenes |
| `surface` | 512x512 scenes and scale factor 1.0 on both sides |
| `methodology` | identical warmup, sample count, and iterations per sample |
| `build-mode` | identical release or debug intent |
| `hardware` | matching OS, architecture, CPU, GPU, and power mode; unknown metadata fails |
| `samples` | scene sample counts match the declared methodology on both sides |
| `correctness` | every competitor scene passed its correctness gate with zero unsupported commands |

If a gate fails, the comparison is marked `rejected`, every scene is `unpaired`,
and no ratio is computed. Raw competitor timings may still be shown for audit,
but they are not a comparison result.

When all gates pass, each scene reports the Sun and competitor medians, p95,
raw samples, and two time ratios. A ratio from one run remains a measurement,
not a superiority claim.

## Manual Competitor Procedure

No MyGo, NSGo, CPUI, or GPUI adapter is shipped here. A valid measurement needs
a locally installed framework and a framework-specific adapter:

1. Resolve the exact repository identity and release/commit recorded in
   `docs/competitive-matrix.json`. Do not merge another project with the same
   name.
2. Build or install the competitor from its official source on the measurement
   machine. Record the exact version, commit, build flags, and binary hash.
   The harness does not do this and must not run an unknown binary.
3. Implement an adapter that issues the same nine fixed scene batches through
   the competitor's public API. Use the same colors, fonts, image assets,
   dimensions, scale factor, and correctness reference.
4. Run the correctness gate before timing. Set `correctness.gate` to `passed`
   only after the reference procedure passes. A wrapper that silently drops
   unsupported effects must fail.
5. Run the same warmup, sample count, iterations, and build intent on the same
   machine, with the same OS, architecture, CPU, GPU, and power mode.
6. Write the adapter report using the schema above, then pass it explicitly:

```sh
node tools/competitive-bench/run.mjs \
  --sun-report artifacts/cpu-bench/report.json \
  --competitor-report artifacts/competitive-bench/mygo.json \
  --host-cpu "exact local CPU" \
  --host-gpu "exact local GPU or none" \
  --power-mode "observed power mode" \
  --build-mode release \
  --out artifacts/competitive-bench/report.json \
  --md-out artifacts/competitive-bench/report.md
```

Repeat the paired protocol, preferably with alternating run order, before
making any superiority statement. Retain raw samples and report dispersion.

## Validation

```sh
node --test tools/competitive-bench/run.test.mjs
node tools/competitive-bench/run.mjs --out artifacts/competitive-bench/report.json
```

## Limits

This harness measures CPU raster draw batches. It does not establish GPU
compositing, present latency, physical-desktop behavior, text shaping quality,
input method behavior, accessibility, memory efficiency, or startup time.
Those need separate paired scenarios and correctness gates.
