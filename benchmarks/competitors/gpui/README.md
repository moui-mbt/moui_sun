# GPUI headless capture evidence (lab-only)

Bounded feasibility and capture evidence for `zed-industries/gpui`. This
directory is **not a benchmark and not a comparison with Sun**. It records
that GPUI's displayless capture path runs, exactly which backend it selected,
and that its output is byte-repeatable. No frame time is recorded, no Sun
scene was executed on GPUI, and no superiority or CPU-comparison claim is made.

## Backend classification

| field | observed value |
| --- | --- |
| classification | `wgpu_headless + software_vulkan_lavapipe` |
| Linux renderer | `gpui_renderer_wgpu::WgpuHeadlessRenderer` via `gpui_platform::current_headless_renderer()` (`headless-renderer` feature) |
| adapter | `llvmpipe (LLVM 20.1.2, 256 bits)`, vendor 65541, device 0, `DeviceType::Cpu`, driver `llvmpipe`, Mesa 25.2.8, backend Vulkan (second adapter: same llvmpipe via GL) |
| `GPUI_DEVICE_ID` | unset |
| hardware GPU | no |
| native CPU raster | **no** — llvmpipe is a software *GPU* (Vulkan) rasterizer, not a CPU raster path |
| WASM | no — `current_headless_renderer()` has no wasm branch |
| display / native window | not required (headless window in `TestAppContext`) |

GPUI itself logs this selection as an error when `bench-support` is on:

```text
Headless renderer selected software adapter "llvmpipe (LLVM 20.1.2, 256 bits)";
benchmark results measure CPU software rendering, not hardware GPU rendering
```

`GPUI_HEADLESS` / `gpui_platform::headless()` is a no-op lifecycle path with no
pixels and was not used. `VisualTestAppContext` window capture needs
Wayland/X11 and was not used for displayless measurements. WASM/browser is a
separate WebGPU/WebGL2 backend; Chromium SwiftShader/CDP captures page
compositing, not a direct BGRA framebuffer.

## Identity

| field | value |
| --- | --- |
| official repo | `zed-industries/gpui`, default branch `main` |
| pinned commit | `dae5f99965b8da7f845223060411f6ad9058de72` (2026-12-26) — live `main` HEAD at probe time |
| workspace version | `0.3.0`, edition 2024, Rust `1.100.0` |
| `Cargo.lock` | 700 packages, resolved offline via rsproxy-sparse |
| tag `v0.3.0` | `531fd5df2f7fb9c6f8406f885c5254dfa5755ba9` (2026-12-09) |

Tag `v0.3.0` is **not** sufficient for this route: it has no
`crates/gpui_visual_tests` and no `render_scenes` binary, and its
`current_headless_renderer()` returns `None` on non-macOS/Linux. The pinned
`main` HEAD is therefore required. GPUI is unpublished on crates.io
(`publish = false`; the crates.io API returns 404), so only a git checkout at
the pinned commit was used. Full details and checksums are in `evidence.json`.

## Capture route

```sh
cargo run --locked --release --offline -p gpui_visual_tests --features test-support \
  --bin render_scenes -- \
  --out <OUT> \
  --scene quad_corners --scene quad_borders --scene gradients --scene shadows \
  --scene opacity_blend --scene image_fit --scene text_sizes --scene text_contrast \
  --scene content_masks --scene path_geometry \
  --backdrop light --scale 1.0
```

`render_scenes` opens a headless window, renders each scene through the WGPU
headless renderer, converts the BGRA readback to RGBA, and writes one PNG per
scene plus a `manifest.json`. Ten scenes were captured (light backdrop, 1.0x).

## Observed results

- Cold release build of `render_scenes`: **136.65 s** wall (includes first
  crate downloads/compile). Warm re-render of all 10 scenes: **2.47 s** wall,
  202,320 KiB max RSS (process observation only, not a frame time).
- Three independent runs (run1/run2/run3, 2026-12-28) are **byte-identical**:
  `diff -r` clean and all 10 PNG SHA-256 values match (see `evidence.json`).
- GPUI's own invariant test passes: `rendering_a_scene_twice_gives_identical_images`
  (1 passed, 6.93 s). `cargo test -p gpui_platform --test renderer`: 15 passed.
- Every PNG is non-blank (293–7038 distinct colors; background fraction
  0.467–0.957 of pure white).
- `harness/adapter-probe` (a lab-only copy of the probe used during the
  investigation; replace the `<PINNED_GPUI_CHECKOUT>` path placeholders with
  the pinned checkout before building) enumerates WGPU adapters and renders one
  32x32 red quad: `64x64`, 16,384 BGRA bytes, 1,024 non-background pixels,
  center `[0, 0, 255, 255]`, and `take_gpu_stats` reports
  `vertex_shader_invocations=[8]`, `fragment_shader_invocations=[1024]`.
  Two runs were identical. These are shader invocation counts for one quad,
  not timings.

## Scene timing (GPUI-only snapshot + first paired llvmpipe subset)

`harness/scene-timing` (lab-only, pinned checkout path placeholders like
`harness/adapter-probe`) builds Sun-geometry 512x512 scenes directly as GPUI
`Scene` primitives and separates three costs that PR #49 did not:

- **`frameMs`** — `PlatformHeadlessRenderer::render_scene` + `take_gpu_stats`
  (`GpuStats.frame_times`, wgpu `TIMESTAMP_QUERY`, GPU-side). `render_scene`
  does not wait on GPU completion or read back.
- **`captureMs`** — wall time of `render_scene_to_image`, which renders and
  blocks on `copy_texture_to_buffer`/`map_async` readback. Never mixed with
  `frameMs`.
- **`cpuSubmitMs`** — `Instant` around `render_scene` only (encode + submit).

Correctness gates run first per scene: two `render_scene_to_image` captures
must be byte-identical (SHA-256), non-blank, 512x512 at scale 1. Protocol:
warmup 1, 7 samples per run, iterations 1, two runs on the same host; raw
samples, medians and nearest-rank p95 are in `timing-evidence.json` and
checked by `validate-timing-evidence.mjs` (fail-closed on any paired ratio,
superiority claim, hardware/CPU-raster reclassification, or scene promotion).

| scene | median frameMs (pooled n=14) | p95 | capture repeat (ms) | status |
| --- | ---: | ---: | ---: | --- |
| rect | 1.305 | 1.975 | ~2.7–3.5 | measured-gpui-only |
| rounded | 1.449 | 2.065 | ~2.5–3.0 | measured-gpui-only |
| gradient | 1.675 | 2.087 | ~2.5–3.5 | measured-gpui-only |
| shadow | 1.998 | 2.657 | ~2.9 | partial (no blur-filter primitive) |
| clip | 1.591 | 1.755 | ~2.2–2.4 | partial (bounds mask only) |
| layer | 1.453 | 1.655 | ~2.3 | partial (no blend modes) |
| transform | 1.245 | 1.332 | ~2.0–2.6 | unsupported (identity grid only) |
| path | 1.333 | 1.793 | ~2.3–2.8 | measured-gpui-only (GPUI-only) |

The table above is the dated 2026-12-28 GPUI-only snapshot in
`timing-evidence.json` (now marked `resolved` for the Sun route; see below).
Sun CPU raster remains a different backend class from llvmpipe software
Vulkan, so GPUI `frameMs` must never be presented against Sun CPU timings as
a paired CPU comparison or superiority claim. `text` and `image` have no
headless GPUI `Scene` equivalent at all (text/image live in Window/atlas
paint paths); `transform` is GPUI-unsupported for pairing (identity grid
only).

### Paired llvmpipe Vulkan timing (2026-12-30, base `502f076` / PR #90)

PR #90 added the displayless Sun Vulkan timestamp-query timing route
(`tests/gpu_timing`, six scenes). The first paired measurement ran on the
same host in block-alternated order (GPUI run 1, Sun runs 1–2, GPUI run 2;
not per-sample interleaved — the Sun harness enforces `--runs >= 2` in one
invocation and the GPUI harness takes all scenes per process), release
builds, 512x512, scale 1.0, warmup 1, 7 samples per run, iterations 1.
Both sides selected `llvmpipe (LLVM 20.1.2, 256 bits)` (Vulkan, `Cpu`,
timestamp query supported; Sun `timestampPeriod` 1, 64 valid bits). Only
the honestly shared subset **`rect`, `rounded`, `gradient`** is paired;
`shadow` (GPUI-partial, no PushFilter blur), `clip` (GPUI-partial, bounds
mask only), `transform` (GPUI-unsupported), `layer`/`path`/`text`/`image`
are fenced out. Sun `gpu_ns` (timestamp-query delta scaled by
`timestampPeriod`) and GPUI `frame_ms` (`GpuStats.frame_times`) are both
GPU-side; `cpu_submit` and `capture` stay separate on both sides. Raw
inputs, pooled statistics, and per-scene ratios are in
`paired-evidence/paired-evidence.json`, fail-closed-checked by
`paired-evidence/validate-paired.mjs` (recomputes every median/p95/ratio
from raw samples and re-derives GPUI/Sun samples from the checked-in raw
logs/report); reproduce with `paired-evidence/run-paired.mjs`.

| scene | Sun pooled median (ms) | GPUI pooled median (ms) | Sun/GPUI median ratio | Sun/GPUI p95 ratio | slower side |
| --- | ---: | ---: | ---: | ---: | --- |
| rect | 2.494 | 1.244 | 2.0059 | 1.9895 | Sun |
| rounded | 2.188 | 1.274 | 1.7176 | 1.5759 | Sun |
| gradient | 1.242 | 1.534 | 0.8097 | 0.4606 | GPUI |

Sun is slower on two of three shared scenes and faster on gradient. No
aggregate ratio is reported (it would hide the per-scene losses), no
documented paired gate exists, and **overall GPU superiority is not proven
in either direction**. These are llvmpipe software-Vulkan timestamp-query
measurements only: not hardware GPU, not native CPU raster, and no
`presentMs`/window/presentation measurement. Gradient caveat: GPUI uses a
CSS-angle convention (Sun diagonal is 135°, horizontal bars 90°) with
two-stop sRGB gradients, while Sun uses endpoint gradients with two-stop
linear bars; pixels are not byte-identical across implementations, but
each side's internal repeat correctness and nonblank/coverage invariants
hold.

## Boundaries

- **Capture evidence above is not a benchmark.** Build/process wall times,
  RSS, and shader invocation counts in the capture section are host
  observations only. The timing table above is the dated GPUI-only snapshot;
  the paired subset above is software-Vulkan timestamp-query evidence only.
- **No Sun equivalence.** The nine Sun 512x512 scenes are mapped by workload
  class in `evidence.json` and by executable status in
  `timing-evidence.json`. GPUI-native visual scenes differ in size, geometry,
  fonts, and pipeline; `transform` has no GPUI visual-scene equivalent.
- **Unmeasured:** hardware-GPU selection, WASM/browser capture, CJK/emoji
  fonts (bundled IBM Plex/Lilex only), dark backdrop and other scale factors,
  `presentMs`/window/presentation timing, and paired timing for
  `shadow`/`clip`/`transform`/`layer`/`path`/`text`/`image`.
- Scope: this PR changes only the paired-timing evidence, the GPUI timing
  validators, `docs/competitive-matrix.{md,json}` and
  `checks/maturity-scorecard.json` (GPU dimension stays `partial`; no
  capability cell is promoted), and one CI validator step. No MoUI, Sun/MoUI
  version, pin, manifest, registry, tag, release, production dependency, or
  renderer production code was changed.

## Reproduce

All build artifacts stay outside the repository (e.g.
`~/.cache/gpui-bench/`). Install Rust 1.100.0 and the Linux dependencies from
GPUI's `.github/actions/linux-deps/action.yml` (`build-essential`,
`libfontconfig-dev`, `libwayland-dev`, `libx11-xcb-dev`, `libxcb-randr0-dev`,
`libxcb-xfixes0-dev`, `libxkbcommon-dev`, `libxkbcommon-x11-dev`,
`mesa-vulkan-drivers`, `pkg-config`), then run the capture command above from
a checkout of `dae5f99965b8da7f845223060411f6ad9058de72`, followed by
`diff -r` between two output directories and
`node benchmarks/competitors/gpui/validate-evidence.mjs`.
