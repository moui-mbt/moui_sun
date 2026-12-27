# NSGo headless Cairo drawing harness

Lab-only, self-contained probe for NSGo's displayless Linux path. It measures
`nsgotest.Render` (which delegates to `internal/platform/linux.RenderDrawing`)
on the public `core.Drawing` API — Cairo image-surface raster with Pango text.
It does **not** measure GTK4/GSK native frames, a live app, presentation, or
the full NSGo toolkit pipeline, and it must not be pooled with Sun frame
timings or used as a superiority claim.

## Pin

- Repository: `nsgo-dev/nsgo` (default branch `main`)
- Tag: `v0.7.1-nightly.20261227` (annotated; tag object
  `cd4cd4ed6ed5ce11dc68026dbee44f3641695715`), dereferencing to
  `06aaa171e966189e5dfdf5729cbfae9d06911d65`
- Stable release observed: `v0.7.0` at `79fd848b9186e02fed5d485c0dfa1da4a83e7ee4`
  (published 2026-12-17T19:46:05Z). This harness pins the nightly because
  that is the tag whose module cache and probe evidence were verified.
- NSGo `go.mod` declares `go 1.27.5`; the harness requires Go 1.27.5+,
  installed outside the repo (see `docs/cpu_benchmark.md` / `docs/go-versions.md`
  in NSGo). The local `go.mod` here intentionally does **not** use a `replace`
  directive — CI/lab hosts resolve the module from the proxy cache.
- Runtime libraries: `libglib2.0`, `libgobject-2.0`, `libpango-1.0`,
  `libpangocairo-1.0`, `libcairo2` (loaded via purego, no cgo). A pinned
  DejaVu Sans Bold font is required and hashed into every report.

## Scenes

Fixed 512×512 at scale 1, mirroring `tests/cpu_bench/scenes.mbt` geometry
and colors where the public API expresses them:

| id | coverage |
| --- | --- |
| `rect` | 64 opaque/translucent `FillRect` cells |
| `rounded` | 36 rounded fills, some stroked |
| `gradient` | 4 diagonal gradient cards + 8 gradient bars |
| `shadow-cards-only` | 4 rounded cards with `SetShadow` only (see below) |
| `text` | 8 × 32 px Pango text runs, pinned font |
| `image` | 8 cover-cropped scaled 64×64 PNG draws |
| `clip` | 4 clip bands over 72 oversized rounded rows |
| `transform` | identity grid + 2 rotated gradient cards |
| `layer` | 3 full-surface offscreen layers (opacity, multiply/screen) |

Unsupported, recorded in every report: the full `shadow` scene (Sun's live
full-surface blur filter has no public NSGo `Drawing` equivalent), native
GTK4 frames (no displayless capture path; `Scope.Capture` returns
`CodeUnavailable`), and `app.CaptureSurface` (a test hook returning arbitrary
bytes — rejected as evidence). A display-backed GTK4 run is required before
any native scene can be claimed.

## Run

```sh
export PATH="$HOME/.cache/nsgo-bench/go1.27.5/bin:$PATH" \
  GOCACHE="$HOME/.cache/nsgo-bench/gocache" \
  GOMODCACHE="$HOME/.cache/nsgo-bench/modcache"
cd benchmarks/competitors/nsgo
go build -o /tmp/nsgo-bench ./cmd/nsgo-bench
/tmp/nsgo-bench --warmup 1 --samples 7 \
  --host-cpu "$(grep -m1 'Model name' /proc/cpuinfo | cut -d: -f2- | xargs)" \
  --host-gpu 'none (headless Cairo)' --power-mode 'ac' \
  --json-out artifacts/nsgo/report.json --md-out artifacts/nsgo/report.md
node validate_report.mjs artifacts/nsgo/report.json artifacts/nsgo/report.md --expect-all
```

Hardware labels are never inferred; pass real values. The runner fails
closed if `PlatformTextEngine()` returns nil, the font cannot be read or
registered, any render errors, repeat digests differ, pixels are not
premultiplied RGBA, output is blank/uniform, or PNG round-trip bounds differ.
Timings include `Drawing` construction plus `Render`; warmup and measured
samples are per scene; median and nearest-rank p95 are reported with all raw
samples.

## Compatibility with `tools/competitive-bench`

The JSON shape matches the competitor-adapter schema except for two
deliberate boundaries: `shadow-cards-only` is not one of the nine schema
scene ids, and `workloadClass` is `headless-cairo-drawing`. Feed a report
only to `tools/competitive-bench` after renaming the shadow scene and
confirming the pairing gates still reject the workload-class difference —
this harness is lab evidence, not a paired Sun comparison.

## Tests

```sh
node --test benchmarks/competitors/nsgo/validate_report.test.mjs
```

The validator tests use the checked-in `testdata/example-report.json`, a
real observed run from 2026-12-28 on the pinned tag (Xeon Gold 5218,
Go 1.27.5, debug build, 1 warmup / 7 samples). Timings are single-host
evidence only; regenerate rather than editing the fixture by hand.

Observed medians (ms) from that run: rect 2.097, rounded 3.842,
gradient 6.713, shadow-cards-only 14.038, text 4.894, image 3.586,
clip 2.555, transform 2.838, layer 16.486. A second independent full run
reproduced every scene checksum and PNG SHA-256 exactly; medians moved by
at most ~35% on the heaviest scene (layer 22.092 ms), so these numbers are
bounded, noisy single-host observations — not a ranking.
