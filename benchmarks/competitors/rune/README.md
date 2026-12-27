# Rune nine-scene headless CPU probe

This directory records a bounded feasibility probe for `anomalyco/rune`, one
proven deterministic `hello` snapshot, and a partial nine-scene headless CPU
measurement adapter built on Rune's public `CpuPainter`/`Scene`/`Target` API.
Coverage is **partial**: seven scenes are measured, one is partial
(`shadow`), and two are `unsupported`. No runtime performance claim,
comparison ratio, or superiority claim is made. Rune's `CpuPainter::paint`
cold full-frame times are not poolable with Sun's draw-batch frame timings.

## Files

| file | role |
| --- | --- |
| `probe/rune_nine_scene_probe.rs` | checked-in Rust probe source; copied into the pinned checkout at run time as `crates/rune/examples/rune_nine_scene_probe.rs` |
| `run-probe.sh` | pin/lock-verified driver: builds the probe with `--locked --release`, runs the correctness gate, then the timed protocol |
| `evidence.json` | machine-readable evidence (snapshot proof, probe run, per-scene status) |
| `validate-evidence.mjs` / `.test.mjs` | fail-closed validator and focused tests |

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
Sun-equivalent frame time.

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
