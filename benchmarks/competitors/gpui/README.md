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

## Boundaries

- **No timings.** No per-scene frame time was measured. Build/process wall
  times, RSS, and shader invocation counts above are host observations only.
  The path renders through a software GPU (llvmpipe/Vulkan); its timings, if
  taken, would still not be comparable with Sun's native CPU raster timings.
- **No Sun equivalence.** The nine Sun 512x512 scenes (`rect`, `rounded`,
  `gradient`, `shadow`, `text`, `image`, `clip`, `transform`, `layer`) are
  mapped only by workload class in `evidence.json`. GPUI scenes differ in size,
  geometry, fonts, and pipeline; `transform` has no GPUI visual-scene
  equivalent. None was executed as a Sun scene.
- **Unmeasured:** hardware-GPU selection, per-scene frame times, WASM/browser
  capture, CJK/emoji fonts (bundled IBM Plex/Lilex only), dark backdrop and
  other scale factors.
- Scope: this directory only. No competitive matrix, scorecard, CI workflow,
  version/pin file, registry dependency (`wzzc-dev/moui@0.11.3`), or sibling
  MoUI checkout was changed. The sibling guard
  `node scripts/check-sibling-mo-ui.mjs --require-pinned` exits 1 because the
  sibling checkout is absent on this host; that boundary is recorded in
  `evidence.json` and nothing was cloned or mutated.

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
