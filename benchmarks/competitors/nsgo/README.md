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
go build -trimpath -ldflags='-s -w' -o /tmp/nsgo-bench-release ./cmd/nsgo-bench
/tmp/nsgo-bench-release --playback --build-mode release --warmup 1 --samples 7 \
  --host-cpu "$(grep -m1 -i 'Model name' /proc/cpuinfo | cut -d: -f2- | xargs)" \
  --host-gpu 'none (headless Cairo)' --power-mode 'ac' \
  --json-out artifacts/nsgo/report.json --md-out artifacts/nsgo/report.md
node validate_report.mjs artifacts/nsgo/report.json artifacts/nsgo/report.md --expect-all
node --test paired/validate_paired.test.mjs
```

`--build-mode` is required (`debug` or `release`) and recorded verbatim;
the harness refuses to guess a profile. The pinned font SHA-256 and the
pinned tag identity are checked fail-closed before any render, and the
NSGo tag object (`cd4cd4ed6ed5ce11dc68026dbee44f3641695715`) must
dereference to `06aaa171e966189e5dfdf5729cbfae9d06911d65`
(`git ls-remote`).

### Playback mode (`--playback`)

By default the harness builds a fresh `Drawing` inside the timer and
times `Drawing` construction plus `nsgotest.Render`. `--playback` builds
each `Drawing` once (the layer scene's offscreen `Source()` is recorded
once) and times only `nsgotest.Render`. That matches Sun's
`tests/cpu_bench`, which times `SunRasterRenderer::render(commands)`
over a prebuilt batch on a retained renderer: both sides then execute
recorded ops only, with construction excluded. `nsgotest.Render` does
not consume the recorded ops — re-rendering one `Drawing` is
byte-identical — and a clean offscreen `Source()` returns the recorded
snapshot without re-running its draw callback.

Only `--playback` reports may enter a paired comparison, and only for
the eight matched scenes (`rect`, `rounded`, `gradient`, `text`,
`image`, `clip`, `transform`, `layer`). The full `shadow` scene stays
unpaired: Sun adds a live full-surface blur filter that NSGo cannot
express. See `paired-evidence/README.md` for the measured rounds and
`paired/validate_paired.mjs` for the fail-closed gate check. The
default build+render mode remains probe evidence only.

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
node --test benchmarks/competitors/nsgo/validate_report.test.mjs \
  benchmarks/competitors/nsgo/paired/validate_paired.test.mjs
export PATH="$HOME/.cache/nsgo-bench/go1.27.5/bin:$PATH" \
  GOCACHE="$HOME/.cache/nsgo-bench/gocache" \
  GOMODCACHE="$HOME/.cache/nsgo-bench/modcache" GOTOOLCHAIN=local
cd benchmarks/competitors/nsgo && go test ./cmd/nsgo-bench/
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

## Paired result (item 570)

Two interleaved release rounds on one host (NSGo first, then Sun; then
Sun first, then NSGo) under `--playback` are recorded in
`paired-evidence/` with a generated `summary.json` and a fail-closed
validator. The CPU gate (Sun p95 ≤ 1.1× NSGo p95 in every round) **failed
on 7 of 8 matched scenes** — only `text` passed — so no superiority
claim is made. NSGo's Cairo/Pango raster path was faster in these rounds
on `rounded`, `gradient`, `image`, `clip`, `transform`, and `layer`;
Sun was faster on `text` and on `rect` in round 1. `shadow` was not
paired. These are single-host, two-round observations under a shared
load; treat them as bounded evidence, not a ranking.
