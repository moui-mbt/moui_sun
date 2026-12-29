# Rune headless CPU feasibility evidence and single-frame snapshot proof

This directory records a bounded feasibility probe for `anomalyco/rune` plus
one proven deterministic snapshot. It is **not a measurement harness or
competitor report**. Rune remains `unmeasured`: no runtime performance claim,
comparison ratio, or superiority claim is made. The nine scenes remain
`unmeasured`; only the `hello` demo frame was executed.

## Scope And Safety

- Only this evidence directory is added. No production behavior, competitive
  matrix, scorecard, CI workflow, version/pin file, Mooncakes dependency, or
  sibling MoUI checkout is changed.
- The probe used a pinned full commit and kept acquisition, build attempts,
  and copied source artifacts under `/tmp/rune-544`; the Rust toolchain lives
  outside the repository at `~/.cache/rune-bench`. Built binaries, target
  directory, and PNG outputs also live under `/tmp/rune-544` only.
- No Moonbit code, Mooncakes dependency, registry pin, tag, release, or merge
  is touched.

## Exact Identity And Drift

| field | recorded value |
| --- | --- |
| official repository | `anomalyco/rune` (`https://github.com/anomalyco/rune`) |
| default branch | `dev` |
| pinned inspected commit | `285d8f17119505255758223823419e1d17cfd238` |
| commit subject | `perf(paint): frame outer shadows around large cutout holes (#12751) (#12756)` |
| commit date | `2026-12-27T23:43:13+11:00` |
| checkout verification | `git rev-parse HEAD` matched the pinned full SHA (re-verified after full-checkout restore on 2026-12-28) |
| previous Sun matrix pin | `86a741dd` |
| live `dev` HEAD at 13:41Z on 2026-12-27 | `d8b8de716c54cd6658c6ed6e928cbd67fc686678` |
| inspected commit position at 12:43Z | third-latest `dev` commit |

The live branch advanced after the inspected commit. This evidence stays pinned
to `285d8f17...` rather than silently re-pinning to live `dev`. GitHub reported
zero releases and zero tags, with only `0.0.0-dev.N` snapshots; all changelog
statements are unreleased dev facts. The built `hello` package version is
`0.0.1`, the workspace version, not a release.

## Pinned Source Verification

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
| `RUNE_CPU_FIRST=only` | When eligible, backend setup creates `HeadlessCpu`, attaches runtime with `RendererKind::Cpu`, and skips GPU initialization | **observed**: exit 0, `gpu init 1.4 ms`, PNG digest `ee6f8413…` |
| unset environment (`Auto`) | Attempts GPU first; eligible no-adapter fallback is allowed when software-GL rescue is disabled. It reports `rune: headless GPU unavailable ({gpu_error}); falling back to CpuPainter` with `SurfaceCpuFallback` | **observed on a GPU-adapter host**: exit 0, `gpu init 447.4 ms`, no fallback diagnostic — fallback **not exercised** |
| `RUNE_CPU_FIRST=off` | Forces the GPU path including software GL and disables CPU fallback | **observed**: exit 0, `gpu init 394.2 ms` |

Hard non-degradable `NeedsGpu` blockers can trigger `promote_cpu_to_gpu`.
Degradable blockers paint a degraded scene with:

```text
rune: headless CpuPainter degraded GPU-only feature {reason} (set RUNE_CPU_FIRST=off to force GPU)
```

These remain source-verified only: `hello` has no GPU-only features, so no
degraded/hard `NeedsGpu` behavior was exercised. `RendererKind` is only set
internally (`HeadlessCpu::attach_runtime` sets `RendererKind::Cpu`;
`publish_runtime_adapter` sets `RendererKind::Gpu`) and is never printed by a
headless run, so CPU/GPU attribution rests on the `gpu init` timing and the
`ensure_pixel_backend` source branches, not a direct observation.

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
  outputs. The GPU readback path passes mapped RGBA8 to the same
  `render::write_png`, which writes the buffer unchanged; with the `png` feature
  it stamps an sRGB chunk (`EncodeOptions` perceptual sRGB intent).
- `RUNE_HEADLESS_WAIT=SECS` delays startup for profiler attachment; it is not a
  CPU-selection control.
- Release builds parse headless flags only with the `rune/tooling` (or `hot`)
  feature, or debug `devtools`. The `rune` default feature set has `devtools`
  but not `tooling`, so a plain release `hello` ignores `--snap` and attempts
  OS windowing. The snapshot build below adds `--features rune/tooling`.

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
| sparse checkout / copied sources | 45 MB repo; 544 KB copied source snippets; no target directory created |

On 2026-12-28 the existing partial clone was restored in place
(`git sparse-checkout disable` then `git checkout -f HEAD`, 480 s budget each)
without refetching: `HEAD` still matched the pinned SHA, 16,809 files, 478 MB
checkout. The recorded observed counts are 143 workspace members and 16,809
tree entries; these differ from the preliminary prompt counts (144 and 18,909)
and the evidence records the observed values.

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

### Build Attempts

The first bounded probes were blocked before compilation (sparse-tree manifest
failure, then crates.io/`psychoscript` index timeouts). A bounded 20-minute
recovery run on 2026-12-28 (budget started 03:11:32, snapshot phase done by
03:20:08 Asia/Shanghai) superseded those blockers: network to crates.io and
`psychoscript` answered, and every build completed. All probes are recorded
verbatim in `evidence.json`; the decisive ones:

| command | outcome | wall time / RSS | notes |
| --- | --- | --- | --- |
| `cargo metadata --locked --no-deps --format-version 1` | succeeded twice | 0.11 s / 30,976 KB; 0.12 s / 30,720 KB | 143 packages/members, `resolve: null` |
| `cargo test --locked -p rune-cpu-boot --lib` (first attempt) | blocked, exit 101 | 0.13 s / 30,976 KB | sparse acquisition omitted manifest-declared tests/examples |
| `cargo test --locked -p rune-cpu-boot --lib` (second attempt) | timed out, exit 124 | 240 s | stuck updating crates.io index and `psychoscript`; no tests executed |
| `cargo check --locked -p rune-devtools --no-default-features --features cpu-boot,headless,png` | timed out, exit 124 | 60 s | stuck on index/`psychoscript`; no compilation or binary |
| `cargo build --locked -p rune-cpu-boot --lib` | succeeded | 34.22 s / 398,672 KB | first successful compilation |
| `cargo build --locked --release -p hello` | succeeded but unusable for snapshots | 259.16 s / 3,113,316 KB | binary `f7f362ee…`; no `tooling` feature, so `--snap` was ignored and it failed on missing Wayland/X11 |
| `cargo build --locked --release -p hello --features rune/tooling` | succeeded | 178.71 s / 3,186,844 KB | binary `62f955d6…`, 45,080,896 bytes |
| `cargo test --locked -p rune-cpu-boot --lib` | succeeded | 72.58 s / 1,382,352 KB | 187 passed, 0 failed |

Cargo.lock remained unchanged throughout:

```text
sha256sum /tmp/rune-544/repo/Cargo.lock
ebe88ea1f6a6a071dc7b58347ec1e79b502d22e9270f9035a7d862bbd1d69f09
```

The built `hello` links only `linux-vdso`, `libgcc_s`, `libm`, and `libc`
(`ldd`), and the headless runs need no display server. No package-manager
audit was performed; Linux runtime dependencies are verified only by successful
link, `ldd`, and headless runs.

## Snapshot Proof

Command (all three selection cases, plus a forced-CPU repeat):

```sh
export CARGO_HOME=$HOME/.cache/rune-bench/cargo RUSTUP_HOME=$HOME/.cache/rune-bench/rustup
export CARGO_TARGET_DIR=/tmp/rune-544/target CARGO_JOBS=32
cargo build --locked --release -p hello --features rune/tooling

RUNE_CPU_FIRST=only /tmp/rune-544/target/release/hello \
  --size 512x512 --scale 1 --snap /tmp/rune-544/out/hello-only-512.png --until-idle 5
env -u RUNE_CPU_FIRST /tmp/rune-544/target/release/hello \
  --size 512x512 --scale 1 --snap /tmp/rune-544/out/hello-auto-512.png --until-idle 5
RUNE_CPU_FIRST=off /tmp/rune-544/target/release/hello \
  --size 512x512 --scale 1 --snap /tmp/rune-544/out/hello-off-512.png --until-idle 5
```

`hello` defaults to 320×200 and headless scale defaults to 2.0; `--size
512x512 --scale 1` makes the pixel dimensions `round(512*1) = 512` per axis.
`--until-idle 5` takes a required numeric value (seconds).

| case | exit | wall / RSS | `gpu init` | PNG digest |
| --- | --- | --- | --- | --- |
| `only` (run 1) | 0 | 0.04 s / 31,980 KB | 1.4 ms | `ee6f8413b56ff586bec73aebbfbce80b59fafae45e32f89798f31967f5fcde2e` |
| `only` (repeat) | 0 | 0.04 s / 31,712 KB | 1.4 ms | identical (`cmp` byte-identical) |
| unset (`Auto`) | 0 | 3.17 s / 206,564 KB | 447.4 ms | identical |
| `off` | 0 | 0.46 s / 157,304 KB | 394.2 ms | identical |

All four runs printed `302 frames` and the headless notice; none printed a
`SurfaceCpuFallback`/`falling back to CpuPainter` diagnostic. The `only` case
skips GPU initialization (1.4 ms), while `Auto` and `Off` initialise a real GPU
adapter (394.2–447.4 ms) because this host has Vulkan adapters (lavapipe and
Intel ICDs installed). The NoAdapter → CPU fallback path is therefore still
source-verified only.

Decoded PNG evidence (Python `zlib` decode of the IDAT stream):

- 4,307 bytes; `IHDR` 512×512, bit depth 8, color type 6 (RGBA),
  non-interlaced; `sRGB` chunk present.
- All 262,144 pixels are nonblank (not `0,0,0,0`) and fully opaque
  (`alpha = 255` for every pixel); 147 distinct RGBA colors; background
  `121314ff` at 260,973 pixels.
- Channel orientation: the PNG carries the straight sRGB RGBA8 buffer that
  `render::write_png` writes unchanged (CPU path: premultiplied BGRA8 decoded
  via `decode_readback_to_srgb_rgba8(..., Bgra8Unorm, true)` and
  `premul_to_straight_rgba`; GPU path: mapped RGBA8 readback). The identical
  digest across the CPU-only and GPU runs corroborates pixel identity.

The `gpu init` / `frame cpu` lines are Rune headless pipeline diagnostics for
the `hello` demo only. They are **not benchmark samples**, are **not pooled**
with Sun draw-batch frame timings, and support no performance or superiority
claim. Logs are preserved under `/tmp/rune-544/*.log`; the PNGs and target
directory stay outside the repository.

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
closed. Re-verified 2026-12-28 with identical observed values:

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
timing statistics or ratios, false runtime/snapshot observations, lock changes,
sibling mutations, or scope changes. Passing validation confirms the recorded
snapshot facts and that the nine scenes remain honestly `unmeasured`; it does
not prove Rune runtime performance.

## Remaining Gaps

1. Exercise the NoAdapter automatic fallback (`SurfaceCpuFallback`) in an
   adapter-less environment; this host's Vulkan adapters took the GPU path.
2. Observe `RendererKind` directly (headless runs never print it) or accept the
   `gpu init` timing + `ensure_pixel_backend` branch attribution recorded here.
3. Exercise degraded/hard `NeedsGpu` blockers, `promote_cpu_to_gpu`, and the
   degraded diagnostic with a GPU-only feature.
4. Perform a Linux package-manager audit (runtime deps currently verified only
   by link/`ldd`/headless runs).
5. Implement an equivalent-workload adapter and correctness gate for all nine
   scenes, then follow the paired protocol with raw samples.
