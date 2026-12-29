# Rune nine-scene headless CPU probe

This directory records a bounded feasibility probe for `anomalyco/rune`, one
proven deterministic `hello` snapshot, and a partial nine-scene headless CPU
measurement adapter built on Rune's public `CpuPainter`/`Scene`/`Target` API.
Coverage is **partial**: seven scenes are measured, one is partial
(`shadow`), and two are `unsupported`. The Rune-only probe timings in
`probeRun` are not poolable with Sun's `tests/cpu_bench` retained
`SunRasterRenderer::render` timings (different work classes). A separate
**paired cold/full-repaint** measurement on the seven jointly supported
scenes *is* poolable and is recorded in `paired-evidence.json`; its
gate does not pass overall, so no superiority claim is made there
either.

## Files

| file | role |
| --- | --- |
| `probe/rune_nine_scene_probe.rs` | checked-in Rust probe source; copied into the pinned checkout at run time as `crates/rune/examples/rune_nine_scene_probe.rs` |
| `run-probe.sh` | pin/lock-verified driver: builds the probe with `--locked --release`, runs the correctness gate, then the timed protocol |
| `evidence.json` | machine-readable evidence (snapshot proof, probe run, per-scene status) |
| `validate-evidence.mjs` / `.test.mjs` | fail-closed validator and focused tests |
| `sun-paired/` | standalone Sun harness: fresh-renderer cold/full-repaint samples for the seven jointly supported scenes (not in the root `moon.work`) |
| `run-paired.sh` | interleaved paired driver: verifies pins, builds both sides, alternates Sun/Rune order per round, pools raw samples |
| `pool-paired.mjs` / `.test.mjs` | pooled-statistics + gate computation from raw interleaved JSONL, fail-closed on incomplete pairs |
| `paired-evidence.json` | machine-readable paired evidence: raw samples, medians/p95s, ratios, gate outcome, pins, host, commands |
| `validate-paired-evidence.mjs` / `.test.mjs` | fail-closed paired validator (recomputes statistics and gate from raw samples) |

## Identity and pin

Pinned commit `285d8f17119505255758223823419e1d17cfd238`, `Cargo.lock`
`ebe88ea1f6a6a071dc7b58347ec1e79b502d22e9270f9035a7d862bbd1d69f09`
(unchanged before and after every build). Checkout `/tmp/rune-544/repo`,
toolchain `~/.cache/rune-bench` (Rust 1.99.1, `58cf8f9c3`). `run-probe.sh`
re-verifies HEAD and the lock SHA256 before building and again afterwards.
No Sun/MoUI/registry pin, production code, CI workflow, version, or
matrix/scorecard file is changed.

## How the adapter works

The probe does not drive the headless app pipeline. It builds
`rune_paint::Instance` lists directly (the same draw data the renderer
consumes) and paints them through the public `CpuPainter`/`paint` entry
points at 512x512, scale 1.0, release profile, `threads = 1`. Colors are
premultiplied with `Color::premul_srgb` exactly as the runtime does.

Correctness gate (before any timing): two independent cold `CpuPainter`
runs plus the stateless `paint` entry point must be byte-identical;
geometry 512x512, nonblank, at least two distinct colors, and every alpha
byte 255 in the premultiplied BGRA8 target. PNGs are written from the
straight sRGB RGBA8 decode of the captured BGRA buffer with Rune's own
`encode_png_rgba8`.

Timed quantity: one cold full-frame repaint — `CpuPainter::forget()` before
each of 7 samples (after 1 warmup), so every sample repaints every tile.
This is **not** the retained steady-frame damage fast path, and it is not a
Sun-equivalent frame time. The paired benchmark below resolves exactly
this mismatch.

## Equivalence map (Sun `tests/cpu_bench/scenes.mbt` -> Rune public API)

| scene | status | Rune representation |
| --- | --- | --- |
| `rect` | measured | 64 `Kind::Rect` instances, premultiplied fills, `NO_CLIP`; clear via `Scene` clear color |
| `rounded` | measured | 36 `Kind::Rect` with `radii`, plus border rings (`params.x = 2`) where `(row+col) % 4 == 0` |
| `gradient` | measured | 12 `Kind::Radial` angled-linear stop segments (`uv.z == 0`, `t = 0.5 + dot(q, uv)`, stops at `t=0`/`t=1`) over rounded rects |
| `shadow` | partial | 4 `Kind::Shadow` analytic Gaussian shadows (`sigma = blur_radius / 2`, `y` offset 8) + white fills; the `PushFilter(Blur(8))` strip is unsupported (see below) |
| `text` | unsupported | no public API builds `Kind::Glyph` scenes from text runs; `Scene::needs_gpu` reports `OutlineGlyph` without a populated atlas/outline store |
| `image` | measured | 8 `Kind::Image` over `ImageAtlas::place` of the same 64x64 checkerboard, Sun's integer Cover window `[11,54) x [0,64)`, bilinear, `fill.a = 0.95` |
| `clip` | measured | 72 `Kind::Rect` rows with instance `clip = [x, 8, x+116, 504]` (hard clip, no fade) |
| `transform` | unsupported | general affine/rotation is GPU-only on the CPU painter (`NeedsGpu::TurnedLayer`); only quarter turns of isolated layers are CPU-drawn |
| `layer` | measured | 3 `begin_layer`/`end_layer` scopes, opacity 0.7, `with_blend_mode(Normal/Multiply/Screen)`, isolated, full-surface bounds, gradient card + translucent rounded fill |

Unsupported evidence (source at the pin): `crates/rune-cpu-boot/src/lib.rs`
`glyph_needs_gpu` and `needs_gpu_cause` (`OutlineGlyph`, `TurnedLayer`,
`BackdropBlur`); `crates/rune-paint/src/needs_gpu.rs`; `Instance::turned`
in `crates/rune-paint/src/instance.rs`.

## Results (raw, `threads = 1`, release)

Run `/tmp/rune-544/probe-runs/20261228T044902` (bench JSONL SHA256
`9dc1b2d1b3a994f02f51ad4a7e46101aa9677f3c9deda973bc3d744b6351c4b1`).
Host: Intel Xeon Gold 5218 @ 2.30 GHz, 32 vCPUs, 64 GiB, Linux
6.8.0-147-generic.

| scene | instances | median ns | min ns | max ns | mean ns | PNG SHA256 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `rect` | 64 | 1,226,351 | 1,220,826 | 1,322,081 | 1,247,382 | `d2a00c63…` |
| `rounded` | 45 | 3,835,016 | 3,812,452 | 3,878,114 | 3,839,192 | `1bfa0ea9…` |
| `gradient` | 12 | 17,827,798 | 17,806,708 | 17,870,752 | 17,830,794 | `70ce00a3…` |
| `shadow` | 8 | 7,071,016 | 7,051,110 | 7,192,493 | 7,088,275 | `b1020951…` |
| `clip` | 72 | 1,272,719 | 1,266,359 | 1,280,784 | 1,273,221 | `17c2bdc6…` |
| `layer` | 12 | 22,315,161 | 22,090,878 | 22,379,219 | 22,295,293 | `e43ab140…` |
| `image` | 8 | 13,796,642 | 13,764,363 | 14,160,736 | 13,856,699 | `e19649ae…` |

Full sample lists and PNG digests are in `evidence.json` under `probeRun`.
These numbers describe only the Rune cold full-frame CPU repaint of the
mapped workloads. They are not comparable to Sun timings, and no ratio is
computed.


## Paired cold/full-repaint benchmark (Sun vs Rune)

The Rune-only probe above times `CpuPainter::paint` after `forget()`
(cold full-frame repaint). Sun's `tests/cpu_bench` times
`SunRasterRenderer::render` on a reused renderer after warmup. Those
are different work classes: Rune's retained `paint()` skips raster for
tiles whose content hash is unchanged, while Sun's `render()` always
clears and replays every command. Pooling them would be a false ratio.

The matched class used here is **cold / full repaint on both sides**:

| side | timed quantity |
| --- | --- |
| Sun | `SunRasterRenderer::render(commands)` on a **fresh renderer** per sample: `prepare_canvas_for_frame` allocates a fresh 512x512 canvas, `render` clears and replays every command once. No retained tile, damage, cached-layer, or shadow-cache state crosses samples. Renderer construction is outside the timed window. |
| Rune | `CpuPainter::forget()` + `CpuPainter::paint()` per sample: retained tile hashes are cleared, so every tile is re-rastered (binning + raster). The retained damage fast path is not timed. |

Neither side mixes in an app/layout pipeline. Geometry, colors, and
command order are copied from `tests/cpu_bench/scenes.mbt` at the
stacked base `935ef97`. The paired `shadow` scene is the four
analytic drop shadows plus white fills on **both** sides; the Sun
`PushFilter(Blur(8))` strip has no public Rune CPU equivalent and is
excluded from the paired scene. `text` and `transform` stay
`unsupported`. This is a seven-scene paired measurement, never a
nine-scene pass.

Correctness gate before timing, on every sample: Sun — two
independent fresh renderers byte-identical, 512x512, nonblank, >=2
distinct colors, zero unsupported commands, at least one drawn pixel
differing from the clear color. Rune — two independent cold painters
plus the stateless `paint` entry point byte-identical, 512x512,
nonblank, >=2 distinct colors, every alpha byte 255. Checksums are
deterministic per implementation only and are never compared across
implementations.

Sampling: same host, 7 rounds per scene; odd rounds measure Sun then
Rune, even rounds Rune then Sun. One warmup and one timed sample per
side per round, iterations 1, 512x512, scale 1.0, threads 1.
Raw samples are kept in the artifact directory and hashed in
`paired-evidence.json`.

### Results (canonical run `/tmp/rune-544/paired-runs/manual-2`)

Host: Intel Xeon Gold 5218 @ 2.30 GHz, 32 vCPUs, 64 GiB, Linux
6.8.0-147-generic. Sun commit `935ef97b8223c1211871e39d36525ed32ab5dc4c`
(the stacked base head), Rune pin
`285d8f17119505255758223823419e1d17cfd238`, `Cargo.lock`
`ebe88ea1f6a6a071dc7b58347ec1e79b502d22e9270f9035a7d862bbd1d69f09`
(verified before and after the run). A second independent run
(`manual-1`) gave identical gate outcomes and ratio directions on
every scene. Raw samples are in `paired-evidence.json`.

| scene | Sun median ns | Sun p95 ns | Rune median ns | Rune p95 ns | median ratio (Rune/Sun) | gate (Sun p95 <= 1.1x Rune p95) |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| `rect` | 1,820,687 | 3,322,674 | 1,252,748 | 2,236,613 | 0.688 | **sun-slower** |
| `rounded` | 6,608,355 | 7,019,565 | 4,028,816 | 6,147,511 | 0.610 | **sun-slower** |
| `gradient` | 8,978,911 | 17,656,713 | 17,936,857 | 18,257,586 | 1.996 | pass |
| `shadow` | 12,136,388 | 16,548,904 | 7,008,410 | 7,188,657 | 0.578 | **sun-slower** |
| `image` | 7,594,824 | 11,591,268 | 13,850,858 | 14,140,904 | 1.824 | pass |
| `clip` | 6,489,445 | 13,967,962 | 1,291,500 | 2,314,697 | 0.199 | **sun-slower** |
| `layer` | 32,067,954 | 35,763,034 | 22,779,149 | 23,445,860 | 0.710 | **sun-slower** |

**Gate outcome: not passed.** Sun is slower (by this gate) on five of
seven scenes; it passes only on `gradient` and `image`. There is no
superiority claim. Occasional samples run roughly 2x the scene
median on both sides (shared-host contention, load average ~9);
medians and the predeclared p95 gate report them honestly rather
than dropping them.

### Run it

```sh
benchmarks/competitors/rune/run-paired.sh            # builds both sides, interleaves, pools
node benchmarks/competitors/rune/pool-paired.mjs <samples.jsonl> <pooled.json>
node benchmarks/competitors/rune/validate-paired-evidence.mjs
node --test benchmarks/competitors/rune/pool-paired.test.mjs \
  benchmarks/competitors/rune/validate-paired-evidence.test.mjs
```

The Sun harness is a standalone MoonBit module under `sun-paired/`
(deliberately outside the root `moon.work`, so the root check does
not build it) and resolves `wzzc-dev/moui@0.11.3` and
`wzzc-dev/moui_sun_renderer@0.12.0` from the registry, exactly like
the checked-in probes.

## Run it

```sh
export PATH=$HOME/.cache/rune-bench/cargo/bin:$PATH \
  CARGO_HOME=$HOME/.cache/rune-bench/cargo \
  RUSTUP_HOME=$HOME/.cache/rune-bench/rustup \
  RUSTUP_TOOLCHAIN=1.99.1-x86_64-unknown-linux-gnu
benchmarks/competitors/rune/run-probe.sh --threads 1          # check + bench
benchmarks/competitors/rune/run-probe.sh --threads 1 --check-only
node benchmarks/competitors/rune/validate-evidence.mjs
node --test benchmarks/competitors/rune/validate-evidence.test.mjs
```

## Boundaries

- The `hello` snapshot proof, selection semantics, and build-probe history
  from the parent probe are retained in `evidence.json` unchanged in
  substance; only the status wording and the new probe sections were added.
- The probe example is installed into the pinned checkout under `/tmp`
  only. The checked-in source is the copy of record; the checkout is not
  part of this repository and is never committed.
- `shadow` is partial by design: measuring only the drop shadows while
  silently dropping the blur strip would misstate the workload, so the
  strip is recorded unsupported and the scene status stays `partial`.
- No merge, tag, publish, or release is performed by this work.
