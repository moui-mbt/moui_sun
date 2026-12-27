# MyGo headless CPU benchmark

Standalone, reproducible headless CPU measurement harness for
[`egoist/mygo`](https://github.com/egoist/mygo) at the registry-pinned release
`v1.0.0-beta.14` (tag commit
`de401c21db371f73ddabc8e84c596c78105f31ac`). It runs equivalents of Sun's nine
512x512 CPU benchmark scenes through MyGo's headless CPU render path and keeps
the results separate from published Sun/Skia renderer-frame-work-only evidence.

This directory is self-contained. It does not modify MoUI, the MoUI registry
dependency, any version or pin file, or the competitive matrix. The only
upstream identity used is the already-pinned MyGo beta.14 module in `go.mod`.

## Workload boundary (read first)

MyGo timings are **full headless render pipeline** measurements: each timed
`ui.Render(view, 512, 512, 1)` call mounts and lays out a fresh UI tree,
constructs Painter commands through public MyGo APIs, rasterizes on CPU, and
allocates a fresh 512x512 `*image.RGBA`. Published Sun and Skia numbers in
`baseline-context.json` are **renderer-frame-work-only** measurements for a
prebuilt draw-command batch. These are different workload classes: display
them side by side under their own labels only. Never pool the data, compute
ratios, or infer superiority from them.

A second, separate method exists for a fair same-workload comparison: the
**paired raster** mode (`--paired`, protocol `mygo-paired-raster-512-v1`).
Each scene is built exactly once with the public `ui.NewTester` entry point,
which mounts, lays out, and paints the identical UI tree the full-pipeline
gate measured. Timing then calls only `Tester.Image()`, which rasterizes
the prebuilt display list on the CPU (`MYGO_GPU=0`) and allocates a fresh
512x512 `*image.RGBA` — the same workload class as Sun's
`SunRasterRenderer.render` over a prebuilt draw-command batch. Mount, layout,
paint-command construction, and presentation are excluded on both sides.
Paired mode is fixed at warmup 1, 7 samples, 1 iteration, 512x512, and
produces kind `moui-sun-mygo-paired-cpu-bench`. It is still not a ratio:
comparing MyGo paired numbers with a Sun number requires running both
harnesses interleaved on the same host under the same protocol, which the
paired driver in this directory does not do by itself.

## Pin rationale

The competitive registry entry pins `v1.0.0-beta.14`. This harness keeps that
pin for an auditable measurement rather than silently adopting a newer tag.
Official tags `v1.0.0-beta.15`, `v1.0.0-beta.16`, and `v1.0.0-beta.17` exist
after beta.14 and are recorded in each report's `mygo.newerTags` with their
commits and publish times; beta.17 is not benchmarked here and no API or
performance equivalence is asserted. Both beta.14 and beta.17 declare Go
`1.27.3` as the minimum, but beta.17's module metadata adds direct
compression/media dependencies absent from beta.14's direct requirements.

## Scenes

All scenes use a 512x512 physical surface at scale factor 1.0 with
`MYGO_GPU=0`, `CGO_ENABLED=0`, and `GOTOOLCHAIN=local`.

| id | status | representative work |
| --- | --- | --- |
| `rect` | measured | clear plus a 64-cell opaque/translucent `FillRect` grid |
| `rounded` | measured | 36 rounded fills with mixed fills and one stroked ring |
| `gradient` | measured | four large diagonal rounded gradients plus eight gradient bars |
| `shadow` | measured | four cached rounded shadows plus one live full-surface blur filter |
| `text` | measured | eight 32 px text runs with a warm glyph-mask cache |
| `image` | measured | eight bilinear-scaled PNG image draws |
| `clip` | measured | four narrow clip bands over 72 oversized rounded rows |
| `transform` | measured | scaled rounded grid plus two rotated linear-gradient cards |
| `layer` | **unavailable** | three full-surface layers with opacity and `SourceOver`/`Multiply`/`Screen` blending |

`layer` is explicitly unavailable: beta.14 exposes grouped element opacity and
masks, but no public full-surface layer/compositing API equivalent to Sun's
`PushLayer(opacity, SourceOver|Multiply|Screen)` stack. No timing or checksum
is invented for it.

## Correctness gate

Before any timing, every measured scene is rendered twice through headless
`ui.Render` and must produce byte-identical frames with identical SHA-256
checksums. The gate also requires the exact 512x512 dimensions, all-255
alpha, the expected clear color, non-blank output inside per-scene coverage
bounds, scene-specific pixel evidence (shadow blur band, text line bands,
image destination regions, clip band regions, coverage bounds), the expected
painter count, and full root draw bounds. The shadow scene additionally
renders a no-blur control: the blurred frame must differ materially and
deterministically. Timed and warmup renders must match the gate frame.

In paired mode the same `ui.Render` gate runs first and is unchanged. The
Tester-built scene must then reproduce the gate frame byte-for-byte, and
every warmup/timed `Tester.Image()` call must match it too. The harness also
asserts that `Tester.Image()` is pure rasterization by comparing
`Tester.Stats()` before and after raster calls: any mount, layout, or paint
work during timing fails the run closed.

## Environment requirements

- Go `>= 1.27.3` (verified minimum for MyGo beta.14), used with
  `GOTOOLCHAIN=local` so the recorded toolchain is exactly the installed one.
- `MYGO_BENCH_GO_BIN` pointing at the absolute `go` binary (required when the
  harness is built with `-trimpath`, because `runtime.GOROOT()` is then empty).
- `MYGO_GPU=0`, `CGO_ENABLED=0`, `GOTOOLCHAIN=local` at build and run time.
- Go module/build caches and the built binary outside the repository, e.g.
  under `~/.cache/mygo-bench/`. The harness refuses to start on a dirty
  working tree, so commit the harness before measuring.
- Network access for the first `go build` (module downloads); afterwards the
  module cache is used.

## Run

```sh
export GOPATH="$HOME/.cache/mygo-bench/gopath"
export GOMODCACHE="$HOME/.cache/mygo-bench/gomodcache"
export GOCACHE="$HOME/.cache/mygo-bench/gocache"
export GOTOOLCHAIN=local CGO_ENABLED=0 MYGO_GPU=0
export MYGO_BENCH_GO_BIN="$HOME/.local/go/bin/go"
export PATH="$HOME/.local/go/bin:$PATH"

cd benchmarks/competitors/mygo
go build -trimpath -buildvcs=false -o "$HOME/.cache/mygo-bench/build/mygo-bench" .

# Full profile: 2 warmup, 21 sample batches, 1 fresh render per sample.
# The harness refuses a dirty working tree, so stage outputs under /tmp and
# copy them into evidence/ only after all runs finish; otherwise each run
# records a different repository head and repeat consistency fails.
mkdir -p /tmp/mygo-bench-out
"$HOME/.cache/mygo-bench/build/mygo-bench" \
  --json-out /tmp/mygo-bench-out/run1.json --md-out /tmp/mygo-bench-out/run1.md
"$HOME/.cache/mygo-bench/build/mygo-bench" \
  --json-out /tmp/mygo-bench-out/run2.json --md-out /tmp/mygo-bench-out/run2.md
mkdir -p evidence
cp /tmp/mygo-bench-out/run1.* /tmp/mygo-bench-out/run2.* evidence/

# Bounded smoke profile: 1 warmup, 5 samples, 1 iteration.
"$HOME/.cache/mygo-bench/build/mygo-bench" --smoke \
  --json-out /tmp/mygo-bench-out/smoke.json --md-out /tmp/mygo-bench-out/smoke.md
cp /tmp/mygo-bench-out/smoke.* evidence/

# Paired raster profile: 1 warmup, 7 samples, 1 iteration. Builds each
# scene once with ui.NewTester and times only Tester.Image() rasterization
# of the prebuilt display list. layer remains explicitly unavailable.
"$HOME/.cache/mygo-bench/build/mygo-bench" --paired \
  --json-out /tmp/mygo-bench-out/paired.json --md-out /tmp/mygo-bench-out/paired.md
cp /tmp/mygo-bench-out/paired.* evidence/
```

Validate a report and compare two runs for repeat consistency:

```sh
node validate-report.mjs evidence/run1.json evidence/run1.md
node validate-report.mjs evidence/run2.json evidence/run2.md
node validate-report.mjs --paired evidence/paired.json evidence/paired.md
node repeat-consistency.mjs \
  --run1 evidence/run1.json --run2 evidence/run2.json \
  --json-out evidence/repeat-consistency.json \
  --md-out evidence/repeat-consistency.md
```

Repeat consistency validates both reports, requires stable metadata
(host excluding load average, toolchain, repository, harness fingerprint,
MyGo identity, baseline-context reference, workload boundary, correctness
gate) to be identical, requires per-scene frames, coverage, checksums, and
gates to be identical, and reports run 1 and run 2 timings in separate
columns without pooling. Raw `samplesMs` are retained in the JSON evidence.

## Tests

```sh
go test ./...
go vet ./...
node --test validate-report.test.mjs repeat-consistency.test.mjs
```

The Node tests use synthetic fixtures only; they never fabricate measured
evidence. `validate-report.mjs` recomputes every statistic from `samplesMs`
and checks the Markdown tables against the JSON.

## Evidence layout

- `evidence/run1.json`, `evidence/run1.md` — first full run.
- `evidence/run2.json`, `evidence/run2.md` — second full run.
- `evidence/repeat-consistency.json`, `evidence/repeat-consistency.md` —
  comparison of the two runs.
- `evidence/smoke.json`, `evidence/smoke.md` — bounded smoke run.
- `evidence/paired.json`, `evidence/paired.md` — paired raster run
  (prebuilt display list only; see the workload contract above).

Reports record host, toolchain (including Go and harness binary SHA-256),
repository head/branch/clean-start, harness fingerprint over the listed
source files, MyGo identity and newer-tag drift, and the published Sun/Skia
baseline-context reference. Published baseline numbers live only in
`baseline-context.json` / `baseline-context.md`, labeled separately.
