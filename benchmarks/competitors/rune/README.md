# Rune headless CPU feasibility evidence

This directory records a bounded feasibility probe for `anomalyco/rune`. It is
**not a measurement harness or competitor report**. Rune remains `unmeasured`:
no runtime performance claim, comparison ratio, or superiority claim is made.

## Scope And Safety

- Only this evidence directory is added. No production behavior, competitive
  matrix, scorecard, CI workflow, version/pin file, Mooncakes dependency, or
  sibling MoUI checkout is changed.
- The probe used a pinned full commit and kept acquisition, build attempts, and
  copied source artifacts under `/tmp/rune-544`; the Rust toolchain lives
  outside the repository at `~/.cache/rune-bench`.
- No Rune binary was produced, no headless app ran, and no snapshot was
  generated. Source semantics below are read-only observations, not runtime
  verification.

## Exact Identity And Drift

| field | recorded value |
| --- | --- |
| official repository | `anomalyco/rune` (`https://github.com/anomalyco/rune`) |
| default branch | `dev` |
| pinned inspected commit | `285d8f17119505255758223823419e1d17cfd238` |
| commit subject | `perf(paint): frame outer shadows around large cutout holes (#12751) (#12756)` |
| commit date | `2026-12-27T23:43:13+11:00` |
| checkout verification | `git rev-parse HEAD` matched the pinned full SHA |
| previous Sun matrix pin | `86a741dd` |
| live `dev` HEAD at 13:41Z on 2026-12-27 | `d8b8de716c54cd6658c6ed6e928cbd67fc686678` |
| inspected commit position at 12:43Z | third-latest `dev` commit |

The live branch advanced after the inspected commit. This evidence stays pinned
to `285d8f17...` rather than silently re-pinning to live `dev`. GitHub reported
zero releases and zero tags, with only `0.0.0-dev.N` snapshots; all changelog
statements are unreleased dev facts.

## Pinned Source Verification Only

Read-only source inspection covered:

- `crates/rune-host/src/app/headless.rs`: `App::headless_runtime`,
  `headless_runtime_with_on_ready`, `headless_stepper`, and
  `headless_stepper_with_gpu`.
- `crates/rune-devtools/src/tooling/headless.rs`: `run_headless_app`,
  `try_headless_multi`, `headless`, and `try_headless`.
- `crates/rune-devtools/src/tooling/headless/run_pool.rs`:
  `run_headless_pool`.
- `crates/rune-devtools/src/tooling/headless/frame.rs`:
  `HeadlessLoop::ensure_pixel_backend`, `promote_cpu_to_gpu`, and
  `capture_last_frame_srgb_rgba8`.
- `crates/rune-devtools/src/tooling/headless/frame/cpu.rs`: retained
  `HeadlessCpu`, `CpuPainter::paint(&Scene, &mut Target)`, premultiplied BGRA8
  buffer, capture answering, BGRA composition, and straight sRGB RGBA8
  conversion.
- `crates/rune-cpu-boot`: painter/rasterizer core.

### Selection Semantics

`CpuFirst` has `Auto`, `Gpu`, `Only`, and `Off`, defaulting to `Auto`.
`RUNE_CPU_FIRST` overrides the builder value when recognized:

| value | mode |
| --- | --- |
| `0` or `off` | `Off` |
| `only` | `Only` |
| `auto` | `Auto` |
| `gpu` or `prefer-gpu` | `Gpu` |

Unknown or empty values leave the builder value intact. No CLI `--cpu-first`
flag was found; parsing trims and folds recognized values case-insensitively.
`--cpu-boot` is a separate CPU boot path and disqualifies
retained `HeadlessCpu`; it is not the flag that forces retained headless CPU
rendering. Headless CPU eligibility requires the `cpu-boot` feature and excludes
hard GPU-only compositors, `GpuFrameSink`, initial/caller GPU, `--cpu-boot`, and
HDR capture.

| selection case | source-verified behavior | runtime observation |
| --- | --- | --- |
| `RUNE_CPU_FIRST=only` | When eligible, backend setup creates `HeadlessCpu`, attaches runtime with `RendererKind::Cpu`, and skips GPU initialization | not run |
| unset environment (`Auto`) | Attempts GPU first; eligible no-adapter fallback is allowed when software-GL rescue is disabled. It reports `rune: headless GPU unavailable ({gpu_error}); falling back to CpuPainter` with `SurfaceCpuFallback` | not run; fallback occurrence unobserved |
| `RUNE_CPU_FIRST=off` | Forces the GPU path including software GL and disables CPU fallback | not run |

Hard non-degradable `NeedsGpu` blockers can trigger `promote_cpu_to_gpu`.
Degradable blockers paint a degraded scene with:

```text
rune: headless CpuPainter degraded GPU-only feature {reason} (set RUNE_CPU_FIRST=off to force GPU)
```

These are source-verified behaviors only. Actual `RendererKind::Cpu`, fallback
diagnostics, degraded `NeedsGpu`, and GPU-control behavior were not observed at
runtime.

### Snapshot Contract

The end-to-end snapshot entry point is an application binary using
`rune-devtools::tooling::headless::run_headless_app`, with `--snap <path>`.
The documented example is `cargo run -p hello -- --snap target/hello.png`. The
`rune` CLI parser does not expose `--snap`; `rune capture` handles `.runecap`
bundles, and no screenshot/PNG or headless CPU subcommand was found. Do not
invent a CLI flag.

- PNG output is gated by the `rune-devtools` `png` feature, enabling
  `rune-codecs`, `rune-image/png`, `rune-transfer/png`, and `rune-host/png`;
  `capture.rs` calls `render::write_png`.
- `HeadlessCpu::answer_captures` answers `Tx::capture_frame` requests through
  `frame::capture::capture_cpu_buffer` using the retained buffer, pixel size,
  stride `width * 4`, and scale. `--until-idle` can capture through
  `capture_last_frame_srgb_rgba8`.
- Pixel dimensions follow `round(logical size * scale).max(1)` per axis.
- Retained pixels are premultiplied BGRA8. `to_srgb_rgba8` calls `compose_bgra`,
  applies optional overlay opacity/compositing, decodes with
  `decode_readback_to_srgb_rgba8(raw, Bgra8Unorm, true)`, and unpremultiplies via
  `premul_to_straight_rgba` to straight sRGB RGBA8 for PNG/video/strip/FrameSink
  outputs.
- `RUNE_HEADLESS_WAIT=SECS` delays startup for profiler attachment; it is not a
  CPU-selection control.

Runtime checks for PNG output, dimensions, channel/alpha orientation, nonblank
pixels, repeat digest identity, renderer kind, and all three selection cases are
`not-run`.

## Toolchain And Bounded Build Probes

### Acquisition

The pinned SHA was acquired with a bounded partial clone
(`--filter=blob:none`, shallow checkout, HTTP/1.1). The trace recorded
`git fetch origin --no-tags --no-write-fetch-head --recurse-submodules=no --filter=blob:none --stdin`,
and checkout `HEAD` matched `285d8f17119505255758223823419e1d17cfd238`.

| artifact | recorded observation |
| --- | --- |
| CPU test closure fetch | 1,608 source/build files, 30,415,125 bytes, 171.2 s, 41 batches, 1 binary fallback, 0 failed files |
| additional target fetch | 131 files, 27.6 s, 4 batches, 0 binary fallbacks, 0 failures |
| unified source closure | 4,906 source/build files across 37 crate directories |
| sparse tree scan | 16,809 entries |
| lock package count | 319 packages |
| checkout / copied sources | 45 MB repo; 544 KB copied source snippets; no target directory created |

The recorded observed counts are 143 workspace members and 16,809 tree entries;
these differ from the preliminary prompt counts (144 and 18,909) and the
evidence records the observed values.

### Toolchain

Rust/cargo `1.99.1` (`58cf8f9c3 2026-10-13`) is installed outside the repo under
`~/.cache/rune-bench` (738 MB total: 21 MB cargo, 716 MB rustup). Components are
`cargo`, `rustc`, `clippy`, and `rustfmt`; installed targets include
`x86_64-unknown-linux-gnu` and `wasm32-unknown-unknown`.

`rust-toolchain.toml` pins `1.99.1` with clippy, rustfmt, and
`wasm32-unknown-unknown`; the workspace uses edition `2024`, `rust-version =
"1.99"`, and `.cargo/config.toml` forces `RUNE_PAINT_KEEP_STRICT=1`
(overridable with `RUNE_PAINT_KEEP_STRICT=0`). `rune-devtools` default features
are `cpu-boot,devtools,headless,json,media,png`; `rune-host` Linux dependencies
include `rune-unix`, Wayland/window support, and optional DBus/X11 support.
Linux packages and runtime dependencies were not verified because no build
completed.

### Build Attempts

| command | outcome | wall time / RSS | blocker |
| --- | --- | --- | --- |
| `cargo metadata --locked --no-deps --format-version 1` | succeeded twice; 143 packages/members, `resolve: null` | 0.11 s / 30,976 KB; 0.12 s / 30,720 KB | none |
| `cargo test --locked -p rune-cpu-boot --lib` (first attempt) | blocked, exit 101 | 0.13 s / 30,976 KB | sparse acquisition omitted manifest-declared tests/examples across many members, causing manifest parsing failure |
| `cargo test --locked -p rune-cpu-boot --lib` (second attempt) | timed out, exit 124 | 240 s; RSS not recorded | stuck updating the crates.io index and git repository `https://github.com/anomalyco/psychoscript`; no tests executed |
| `cargo check --locked -p rune-devtools --no-default-features --features cpu-boot,headless,png` | timed out, exit 124 | 60 s; RSS not recorded | stuck updating the crates.io index and `psychoscript`; captured a low-speed network warning (<10 bytes/sec over 30 s); no compilation or binary produced |

Cargo.lock remained unchanged:

```text
sha256sum /tmp/rune-544/repo/Cargo.lock
ebe88ea1f6a6a071dc7b58347ec1e79b502d22e9270f9035a7d862bbd1d69f09
```

The same digest was observed before and after the probes. The exact blocker is
dependency-index/`psychoscript` timeout after the sparse-tree manifest failure;
there is no compiled Rune binary, no Linux headless runtime verification, no
selection-case observation, and no snapshot/digest evidence.

## Nine-Scene Workload Boundary

The Sun protocol remains fixed at 512x512, scale 1.0, warmup 1, seven samples,
one iteration per sample, and release build intent, with the nine scenes from
`tests/cpu_bench/scenes.mbt`. The PR #42 paired protocol in
`docs/competitive-matrix.md#paired-comparison-protocol` and the existing MyGo
competitor adapter/correctness convention in
`tools/competitive-bench/README.md` were read read-only; that harness ships no
MyGo adapter, and no Rune adapter exists. Rune's headless render-pipeline timings
are not equivalent to or poolable with Sun raster draw-batch frame timings.

| scene | Sun representative work | Rune candidate status |
| --- | --- | --- |
| `rect` | 64-cell grid of opaque/translucent `FillRect` commands | rectangle primitive area only; adapter and correctness reference not implemented |
| `rounded` | 36 rounded fills, mixed paints, outline rings | rounded primitive area only; exact geometry/parity unimplemented |
| `gradient` | four diagonal gradients and eight bars | gradient primitive area only; exact geometry/parity unimplemented |
| `shadow` | four rounded drop shadows and one live blur | outer-shadow source mention only; equivalent effect adapter unimplemented |
| `text` | eight 32 px runs with warm glyph-mask cache | text/glyph path exists; exact runs/font/cache/parity unimplemented |
| `image` | eight bilinear-scaled PNG draws | image path exists; exact assets/scaling/parity unimplemented |
| `clip` | four narrow clip bands over rounded rows | clip path not adapted or proven |
| `transform` | scaled rounded grid and two rotated gradient cards | transform path not adapted or proven |
| `layer` | three full-surface layers with opacity/blending/gradients/rounded content | layer path not adapted or proven |

All nine rows are `unmeasured`; no adapter exists, no scene executed, and no
timing or comparison ratio is recorded. A valid future measurement needs a
framework-specific adapter that reproduces the geometry, colors, fonts, images,
surface, protocol, and correctness gate before the paired protocol can run.

## Sibling Baseline Guard Boundary

`node scripts/check-sibling-mo-ui.mjs --require-pinned` is read-only and fails
closed:

- Default sibling `/home/chuang/orca/workspaces/MoUI-Sun/MoUI` is missing.
- Explicit `/home/chuang/Code/MoUI` HEAD is
  `884e892dc348cea1222fb52f5923e7965ed0f55d`, while the expected pin is
  `47f71a7416b986ee7f5413a82f92ee6c88c28a1b`. The pinned object is present and
  module identity is `wzzc-dev/moui` at `0.11.3`, but HEAD drift still fails
  `--require-pinned`.

The guard never checks out, fetches, or mutates the sibling. This boundary is
recorded, not repaired.

## Validation

```sh
node benchmarks/competitors/rune/validate-evidence.mjs \
  benchmarks/competitors/rune/evidence.json
node --test benchmarks/competitors/rune/validate-evidence.test.mjs
```

The validator fails closed on identity drift, measured/performance claims,
timing statistics or ratios, false runtime/snapshot observations, missing
compile blockers, unmeasured scene claims, lock changes, sibling mutations, or
scope changes. Passing validation confirms only that this evidence is honestly
unmeasured; it does not prove Rune runtime performance.

## Remaining Gaps

1. Compile and run `rune-cpu-boot` tests past dependency resolution.
2. Verify Linux headless runtime packages and produce a runnable binary.
3. Run forced CPU (`only`), automatic fallback/no env, and GPU control (`off`),
   observing `RendererKind::Cpu`, diagnostics, and degraded/`NeedsGpu` behavior.
4. Execute `--snap`, check PNG dimensions/channel/alpha/nonblank pixels, and
   compare repeat digests.
5. Implement an equivalent-workload adapter and correctness gate for all nine
   scenes, then follow the paired protocol with raw samples.
