# Sun Competitive Evidence Matrix

Observed **2026-12-22** in Asia/Shanghai (Rune and paired Sun/Skia updates
2026-12-27; GPUI paired llvmpipe timing update 2026-12-30; D3D12 shared stroke
proof, Linux native adapter event updates, and Unicode 16 grapheme boundary
evidence added 2027-01-01; Unicode 16 UAX #14 line-break opportunity evidence
added 2027-01-02). This document records what can be proved from
official repositories, pinned documentation, release metadata, and
checked-in local commands. It is not a leaderboard, and a matrix cell is not a
claim that one framework is better than another. It separates source-pinned
facts from `unknown` performance and `not-comparable` measurements.

The machine-readable source of truth is
[`competitive-matrix.json`](competitive-matrix.json). The Markdown and JSON must
describe the same six frameworks and sixty cells. Blog posts, screenshots, and
third-party summaries were not used to establish any `verified` or `partial` cell.

## How To Read This

| Status | Meaning in this matrix |
| --- | --- |
| `verified` | A current first-party repository source, official documentation, release page, or reproducible local test establishes the claim at the scope named in the cell. |
| `partial` | A source establishes only a scoped subset, an experimental path, or an explicit limitation. The full capability is not claimed. |
| `unknown` | No sufficient source or reproducible local command was found. This does not prove the capability is absent. |
| `not-applicable` | A first-party target contract explicitly excludes the capability from scope. |

Pinned repository documents are used instead of mutable project websites where
the exact release tag or commit matters. `sourceKind` records the kind of source
used, not a trust score. `verified` means verified at the **cell's stated
scope**; it does not mean independently certified, production-grade, or
superior.

No performance number appears in the capability cells. A competitor
timing is only comparable under the same fixed scene, on comparable
hardware, with the protocol in
[Paired Comparison Protocol](#paired-comparison-protocol); otherwise it is
`not-comparable`. Merged competitor evidence now exists, recorded outside
the capability cells, in separate bounded workload classes on a Linux
Xeon Gold 5218 host: MyGo paired prebuilt-display-list raster
(`benchmarks/competitors/mygo/evidence/paired/comparison.json`,
`v1.0.0-beta.14`, 8 of 9 scenes, `layer` unavailable), NSGo paired
raster-playback (`benchmarks/competitors/nsgo/paired-evidence/summary.json`,
8 matched scenes, `shadow` cards-only), CPUI paired on matched
`rect`/`rounded`/`clip` only (`tools/cpui-probe/evidence/paired/evidence.json`,
`v0.4.3`), Rune paired cold/full-repaint on 7 jointly supported scenes
(`benchmarks/competitors/rune/paired-evidence.json`, gate not passed
overall), and GPUI headless capture plus GPUI-only scene timing
(`benchmarks/competitors/gpui/evidence.json`, `timing-evidence.json`,
llvmpipe software Vulkan), plus the first paired llvmpipe Vulkan
timestamp-query timing on the shared `rect`/`rounded`/`gradient` subset
only (`benchmarks/competitors/gpui/paired-evidence/paired-evidence.json`,
2026-12-30, base `502f076` / PR #90): Sun pooled-median ratios vs GPUI
2.0059x (rect, Sun slower), 1.7176x (rounded, Sun slower), 0.8097x
(gradient, Sun faster); no aggregate ratio, no documented paired gate, no
superiority claim in either direction, and `shadow`/`clip`/`transform`/
`layer`/`path`/`text`/`image` remain fenced out. Where the workload
class differs from the Sun/Skia renderer-frame-work protocol, no paired
ratio or superiority claim follows; Sun's matched-class paired gates
against these competitors also do not pass overall. The paired Sun/Skia
evidence is the first paired frameMs evidence in this repository: the
2026-12-27 run in
[`benchmarks/paired/evidence/2026-12-27-paired.json`](../benchmarks/paired/evidence/2026-12-27-paired.json)
**fails** the ADR 0084 gate (Sun p95 <= 1.1x Skia p95) on 7 of 9 scenes,
and `presentMs` was unmeasured on both sides; a second independent run
repeats the same failure on the same 7 scenes with identical frame
checksums. Re-measurements at merged tips `840b906` (2026-12-28, 7 of 9
in both runs) and `20741d0` (2026-12-30, 4 of 9 in both runs, the same
failing set) also fail the gate. No superiority claim follows in either
direction, and no capability status below is changed by this evidence.

The standalone MyGo full-pipeline headless CPU harness in
`benchmarks/competitors/mygo/` additionally measured `v1.0.0-beta.14`
on 2026-12-28 with 8 of the 9 fixed scenes (`layer` explicitly
unavailable). Those numbers are a full headless render pipeline
(mount, layout, Painter construction, CPU rasterization, fresh RGBA
allocation), a different workload class from the renderer-frame-work-only Sun
and Skia baselines, so they remain `not-comparable` side-by-side labels and do
not change any capability status or any superiority claim. See
[docs/cpu_benchmark.md](cpu_benchmark.md#mygo-headless-cpu-evidence-separate-workload-class)
and `benchmarks/competitors/mygo/evidence/`.

## Exact Identities

Ambiguous names were resolved to these exact projects:

- **MyGo** is [`egoist/mygo`](https://github.com/egoist/mygo), the Go native UI
  framework documented at <https://mygo.run/>. It is not another project merely
  named MyGo.
- **NSGo** is [`nsgo-dev/nsgo`](https://github.com/nsgo-dev/nsgo), documented at
  <https://nsgo.dev/>.
- **CPUI** is [`DEEIX-AI/cpui`](https://github.com/DEEIX-AI/cpui), documented at
  <https://cpui.io/>.
- **GPUI** is [`zed-industries/gpui`](https://github.com/zed-industries/gpui),
  documented at <https://gpui.rs/>.
- **Rune** is [`anomalyco/rune`](https://github.com/anomalyco/rune), the official
  Rust native UI framework whose default branch is `dev`.
- **MoUI/Sun** is this repository,
  [`moui-mbt/moui_sun`](https://github.com/moui-mbt/moui_sun), used only as the
  current baseline.

| Framework | Repository / site | Language | License | Latest observed release or commit | Observed |
| --- | --- | --- | --- | --- | --- |
| MyGo | [egoist/mygo](https://github.com/egoist/mygo) / [mygo.run](https://mygo.run/) | Go | [MIT](https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/LICENSE) | Release [`v1.0.0-beta.14`](https://github.com/egoist/mygo/releases/tag/v1.0.0-beta.14), published `2026-12-17T19:24:32Z`; tag commit [`de401c2`](https://github.com/egoist/mygo/commit/de401c21db371f73ddabc8e84c596c78105f31ac); main HEAD [`cb201ae`](https://github.com/egoist/mygo/commit/cb201aeca857ae8b5294f90bbc22bb197c1f89eb) | 2026-12-20 |
| NSGo | [nsgo-dev/nsgo](https://github.com/nsgo-dev/nsgo) / [nsgo.dev](https://nsgo.dev/) | Go | [Apache-2.0](https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/LICENSE) (LICENSE/NOTICE; GitHub detector says `NOASSERTION`) | Release [`v0.7.0`](https://github.com/nsgo-dev/nsgo/releases/tag/v0.7.0), published `2026-12-17T19:46:05Z`; tag object `be764fa`; tag commit [`79fd848`](https://github.com/nsgo-dev/nsgo/commit/79fd848b9186e02fed5d485c0dfa1da4a83e7ee4); main HEAD [`3c42984`](https://github.com/nsgo-dev/nsgo/commit/3c429843d31a1581804cc215b47facd290056045) | 2026-12-20 |
| CPUI | [DEEIX-AI/cpui](https://github.com/DEEIX-AI/cpui) / [cpui.io](https://cpui.io/) | Rust | [Apache-2.0](https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/LICENSE) | Release [`v0.4.0`](https://github.com/DEEIX-AI/cpui/releases/tag/v0.4.0), published `2026-12-17T15:38:09Z`; tag object `2408bff`; tag commit [`e8edd7a`](https://github.com/DEEIX-AI/cpui/commit/e8edd7a956eecd9c3a9337678973c05d7eb5bd41); main HEAD [`e8edd7a`](https://github.com/DEEIX-AI/cpui/commit/e8edd7a956eecd9c3a9337678973c05d7eb5bd41); default branch `dev` HEAD [`a0cc06a`](https://github.com/DEEIX-AI/cpui/commit/a0cc06a4e639190a94c0143399f9997aa976541a) | 2026-12-20 |
| GPUI | [zed-industries/gpui](https://github.com/zed-industries/gpui) / [gpui.rs](https://gpui.rs/) | Rust | [Apache-2.0](https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/LICENSE-APACHE) | [`crates.io 0.3.0`](https://crates.io/crates/gpui/0.3.0) created `2026-12-09T17:39:16Z`, SHA-256 `92c8921628e8982138048a3f759d156040a440ca299c99977a8472e4c311035c`; semver tag commit [`531fd5d`](https://github.com/zed-industries/gpui/commit/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9); main HEAD [`b3503fc`](https://github.com/zed-industries/gpui/commit/b3503fcd910f715554969a4750b737d0d81e1654); GitHub also shows non-semver release tags such as [`shaders-metal-d745e2f8fb7d`](https://github.com/zed-industries/gpui/releases/tag/shaders-metal-d745e2f8fb7d), published `2026-12-18T16:41:17Z` at tag ref commit `e2f5d05`, recorded separately from the crate release | 2026-12-20 |
| Rune | [anomalyco/rune](https://github.com/anomalyco/rune) | Rust | [MIT](https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/LICENSE) | Default branch `dev` HEAD [`86a741d`](https://github.com/anomalyco/rune/commit/86a741dd6a5555b234ee59ce659445e1140ee330), commit timestamp `2026-12-27T09:02:49Z`; GitHub releases and tags APIs returned empty lists and the crates.io API returned crate `rune-ui` does not exist on 2026-12-27; the root README declares Rune pre-release, recommends pinning a dev revision, and documents maintainer-staged `0.0.0-dev.N` snapshots under `rune-ui` | 2026-12-27 |
| MoUI/Sun | [moui-mbt/moui_sun](https://github.com/moui-mbt/moui_sun) | MoonBit | [Apache-2.0](https://github.com/moui-mbt/moui_sun/blob/f3d0b7506622a66a8ea6f0bdf5d1a69954c45c7f/LICENSE) | Released tag [`0.12.2`](https://github.com/moui-mbt/moui_sun/releases/tag/0.12.2) published `2026-12-31T10:13:41Z` at tag commit [`dd47a89`](https://github.com/moui-mbt/moui_sun/commit/dd47a89af14a6ac5123a4709083880d0277a4650); GitHub release `MoUI-Sun 0.12.2` is non-draft, non-prerelease, Latest. Both modules `wzzc-dev/moui_sun` and `wzzc-dev/moui_sun_renderer` are released at `0.12.2` over the released `0.12.1` baseline; the MoUI pin remains unchanged at the already-published registry release `wzzc-dev/moui@0.11.3`; the previous release `0.12.1` used the exact registry dependency `wzzc-dev/moui@0.11.3` unchanged at that release; owner approval for `0.12.2` was recorded 2026-12-31. Historical merged baseline HEAD [`f3d0b75`](https://github.com/moui-mbt/moui_sun/commit/f3d0b7506622a66a8ea6f0bdf5d1a69954c45c7f) (PR #32 merged) and pre-rebase PR #37 code HEAD [`0c82cbd`](https://github.com/moui-mbt/moui_sun/commit/0c82cbd492edaf9e7bcb0fdbbcf0a4dbd75d01b3) (CI run `50657952269`) remain recorded as historical route evidence only | 202026-12-30

Release and commit timestamps above are the exact UTC values returned by the
official repository APIs on the observation date. The observation dates
themselves are the ISO dates in Asia/Shanghai.

## Capability Matrix

The matrix has **6 frameworks x 10 capabilities = 60 cells**. Every
`verified` or `partial` cell cites at least one source below. Unknown cells
state the missing evidence rather than borrowing another platform's proof.

| Capability | MyGo | NSGo | CPUI | GPUI | Rune | MoUI/Sun |
| --- | --- | --- | --- | --- | --- | --- |
| Desktop targets | **verified** [mygo-desktop] | **verified** [nsgo-platforms] | **verified** [cpui-platforms] | **verified** [gpui-platforms] | **verified** [rune-readme], [rune-architecture] | **verified** [sun-desktop-route], [sun-gpu-presentation-linux-proof], [sun-gpu-presentation-windows-proof] |
| Mobile targets | **verified** [mygo-mobile] | **verified** [nsgo-platforms] | **partial** [cpui-platforms] | **partial** [gpui-platforms] | **verified** [rune-readme], [rune-ios], [rune-android], [rune-architecture] | **partial** [sun-mobile-gap], [sun-ios-capabilities] |
| Web/WASM | **verified** [mygo-web] | **verified** [nsgo-platforms] | **partial** [cpui-browser] | **verified** [gpui-platforms] | **partial** [rune-web], [rune-architecture], [rune-readme] | **partial** [sun-browser-smoke], [sun-web-scope], [sun-webgpu-probe], [sun-webgpu-presentation-probe], [sun-webgpu-image-probe] |
| Custom renderer/GPU backend policy | **verified** [mygo-renderer] | **partial** [nsgo-gpu], [nsgo-native-layers] | **verified** [cpui-renderer], [cpui-design] | **verified** [gpui-platforms] | **verified** [rune-architecture], [rune-gpu-source] | **verified** [sun-backend], [sun-gpu-transformed-image], [sun-d3d12-transform-image-proof], [sun-gpu-presentation-contract], [sun-gpu-presentation-linux-proof], [sun-gpu-presentation-windows-proof], [sun-gpu-presentation-validator], [sun-macos-metal-stroke-proof], [sun-metal-shared-features-proof], [sun-gpu-offscreen-soak] |
| Text shaping | **verified** [mygo-text] | **verified** [nsgo-text] | **verified** [cpui-text] | **verified** [gpui-text] | **verified** [rune-architecture], [rune-docs], [rune-text-source] | **partial** [sun-text-catalog], [sun-text-conformance], [sun-text-v2], [sun-text-v3], [sun-text-v3-bd16], [sun-text-bidi-official-conformance], [sun-text-v4], [sun-text-v5], [sun-text-linebreak], [sun-text-normalization], [sun-text-shaping-contract], [sun-text-shaping-scripted], [sun-text-shaping-linux], [sun-text-shaping-macos], [sun-text-shaping-windows], [sun-text-real-font-ink] |
| Accessibility | **verified** [mygo-a11y] | **partial** [nsgo-a11y], [nsgo-a11y-yaml] | **verified** [cpui-a11y], [cpui-design] | **verified** [gpui-a11y], [gpui-a11y-example] | **verified** [rune-docs], [rune-architecture], [rune-ios], [rune-android], [rune-web], [rune-cargo] | **partial** [sun-a11y-core], [sun-a11y-proof], [sun-a11y-hosts], [sun-a11y-host-proof], [sun-a11y-linux-route], [sun-a11y-linux-native-events], [sun-a11y-android-route], [sun-a11y-android-provider-runtime], [sun-a11y-android-delivered-events], [sun-a11y-windows-delivered-events], [sun-a11y-macos-delivered-events] |
| Input/IME | **verified** [mygo-ime] | **verified** [nsgo-ime] | **verified** [cpui-ime] | **verified** [gpui-input] | **verified** [rune-docs], [rune-ios], [rune-android], [rune-architecture] | **partial** [sun-ime-core], [sun-ime-hosts], [sun-ime-desktop-routes], [sun-ime-macos-smoke], [sun-ime-smoke], [sun-ime-ios-bridge], [sun-android-ime-inputconnection] |
| Image loading | **verified** [mygo-images] | **verified** [nsgo-images] | **verified** [cpui-images] | **verified** [gpui-images], [gpui-image-example] | **verified** [rune-architecture], [rune-image-source], [rune-cargo] | **verified** [sun-images], [sun-gpu-transformed-image], [sun-d3d12-transform-image-proof] |
| Layer/compositing | **verified** [mygo-layers] | **partial** [nsgo-native-layers] | **partial** [cpui-offscreen], [cpui-layer-source] | **verified** [gpui-scene] | **verified** [rune-architecture], [rune-docs], [rune-paint-source], [rune-compose-source] | **verified** [sun-layers], [sun-golden] |
| API stability/release status | **partial** [mygo-release] | **partial** [nsgo-api], [nsgo-release] | **partial** [cpui-api], [cpui-release] | **partial** [gpui-api], [gpui-crate-release] | **partial** [rune-readme], [rune-release-status], [rune-crates-ui] | **partial** [sun-release] |

### Cell Boundaries

- **MyGo API status is partial:** the observed release is
  `v1.0.0-beta.14`, so no stable 1.0 API is claimed.
- **Sun API/release status is partial:** `0.12.0` was released and published to
  Mooncakes, with annotated tag `0.12.0` at commit `dc3d8e3` and GitHub release
  `MoUI-Sun 0.12.0` live at the recorded release URL, but Sun remains pre-1.0
  lab software with no stable-API promise; release completion does not promote
  GPU, text shaping, emoji, input/IME, accessibility, mobile, or web cells.
- **NSGo renderer policy is partial:** the platform-native renderer and
  fragment shader path exist, while the general GPU-view API is explicitly
  described as design, not implemented.
- **NSGo accessibility is partial:** the machine-checked matrix includes
  partial Windows canvas actions and Linux support, and real screen-reader
  verification remains pending.
- **NSGo layer/compositing is partial:** layer-backed native views and retained
  native trees are documented, but no portable public layer-stack compositor
  was found in the pinned sources.
- **Sun renderer policy is verified only at the backend-selection scope:** the
  provider keeps one `sun-raster` identity and selects compatible macOS Metal,
  internal Vulkan/GLES on Linux, internal D3D12 > Vulkan > GLES on Windows, and
  CPU fallback. Shared offscreen Vulkan/GLES/D3D12 proof fixtures cover five
  fills, solid/two-stop brush payloads, strokes, rectangular clip, affine
  transform, nested opacity/transform, `shadow`, bounded one-/two-image public
  `DrawImage`, the bounded one-image affine-transformed `draw_image_transform`
  public `DrawImage` fixture on Vulkan and GLES, and a proof-only RGBA8
  texture/composite path; StopsGradient
  multi-stop/conic brushes gate-reject to one-shot CPU fallback. A 2026-12-31
  local llvmpipe rerun on the current tree observed repeat-identical Vulkan
  (20 features) and GLES (19 shared features) image fixtures: single-image
  checksum `10335227934734836773` at 256 non-clear pixels/counters `1/1/5`,
  and two-image checksum `2217747097984697381` at 384 non-clear pixels/counters
  `2/2/6`, matching across Vulkan and GLES. A fresh 2027-01-01 llvmpipe run
  observed repeat-identical Vulkan (21 features) and GLES (20 features), with
  `draw_image_transform` reporting 512 non-clear pixels, counters `1/1/5`,
  exact red `(28,18)`, green `(28,26)`, blue `(12,18)`, yellow `(12,26)`, and
  clear outside `(40,18)` probes, and FNV-1a64 checksum
  `17444585789374368037` on both software adapters. A D3D12-local bounded
  affine fixture observed the same 512 non-clear pixels, counters `1/1/5`,
  and checksum `17444585789374368037` on WARP in PR CI run `53134774232`
  (Windows job `164539053064`, artifact `18400595009`) with
  `transformedTextureDraws: false`; this proves only the bounded D3D12-local
  fixture. D3D12 implements the bounded
  two-image gate, and PR CI run `52866660871` (Windows job `163661522973`,
  artifact `18289495653`) observed both image fixtures repeat-identically on
  WARP with matching Linux Vulkan/GLES checksums and counters. Historical
  PR CI run `53075719699` at implementation head `60653ca328815d0311c0c5449e091a26b7d8303f`
  (Windows job `164353507489`, artifact `18375187807`, 17004 bytes) observed
  D3D12 package `26/26`, D3D12 smoke `2/2`, and all 19 shared fixtures
  repeat-identically on WARP `Microsoft Basic Render Driver` (vendor `0x1414`,
  device `0x008c`, feature level `11.0`) under
  `offscreen-warp-not-physical-desktop-L3`. The five stroke fixtures passed
  with 4 representative probes each: `stroke_rect` 816 non-clear pixels /
  `2479298538802297477`; `stroke_rounded_rect` 664 /
  `17467140342602808685`; `stroke_rounded_rect_brush_solid` 832 /
  `9000933066968507829`; `stroke_rounded_rect_brush_linear` 832 /
  `587507862511133733`; and `stroke_rounded_rect_brush_radial` 520 /
  `60727741960030949`. Every fixture repeated byte-identically, and the five
  stroke checksums and non-clear counts exactly matched the recorded Vulkan
  and GLES baselines. The same run's Android managed-emulator job
  `164353507503` failed at step 20 with `ANativeWindow` presentation status
  `4`, zero presented/PixelCopy checksums, and `0x0` PixelCopy dimensions;
  Android runtime remains an observed failure, not a pass or accepted SKIP.
  Historical
  merged-main CI run `50534867927` at `f3d0b75` observed GPU
  proof contract `4/4`, Linux GLES package `7/7` and smoke pass on Mesa
  `25.2.8-0ubuntu0.24.04.5` with legacy checksum `13094778244054615789` and all
  16 features repeat-identical, and Windows D3D12 package `12/12` plus WARP
  smoke pass with legacy checksum `17774717492367158877` and 11 accepted shared
  scenes repeat-identical matching GLES; five strokes reported
  `gate-rejected-cpu-fallback`. On that historical merged-main tree, Linux
  Vulkan smoke skipped with no usable physical device, and Windows Vulkan/GLES
  runtime probes emitted exact loader
  SKIPs including `SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`,
  `SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`,
  `SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`,
  and `SKIP: MoUI GLES proof skipped: GLES loader not found`. Historical
  pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base
  `c576cfb` observed GPU
  presentation contract `11/11` and report validator `8/8`, Linux Vulkan
  package `13/13` with a passing llvmpipe offscreen smoke (legacy checksum
  `6107042109939097997`, all 16 features repeat-identical) and GLES package
  `11/11` with a passing offscreen smoke (legacy checksum `13094778244054615789`,
  all 16 features repeat-identical), Windows Vulkan package `13/13`, GLES shim
  package `11/11`, D3D12 package `16/16`, D3D12 smoke `2/2` (legacy checksum
  `17774717492367158877`, 11 accepted shared scenes repeat-identical matching
  GLES, five strokes `gate-rejected-cpu-fallback`), and D3D12 presentation
  `3/3`. Internal virtual-window routes passed twice byte-identically under
  `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3` for Linux Vulkan
  (`llvmpipe`, driver `104865800`, API `Vulkan 1.4.318`, window
  `x11-window`, format `bgra8-unorm-swizzle-rgba8`) and GLES (`OpenGL ES 3.2
  Mesa 25.2.8-0ubuntu0.24.04.5`, API `GLES 2.0 / EGL 1.5`, window
  `x11-egl-window`, format `egl-window-rgba8`) with 4 frames, readback/repeat
  checksum `6107042109939097997`, resize `40x24` checksum
  `16119681303077079437`, and zero fallback events; Windows D3D12 passed twice
  under `hidden-hwnd-warp-not-physical-desktop-L3` on WARP `Microsoft Basic
  Render Driver` (vendor `0x1414`, device `0x008c`, feature level `11_0`,
  window `hidden-win32-hwnd`, format `dxgi-bgra8-unorm`) with the same 4
  frames, checksum, resize checksum, and zero fallback events on that
  pre-rebase tree only. PR #37 later merged as
  `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head
  `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033`
  and merged-main CI run `50950272739`, and the final PR and merged-main
  presentation artifacts match the recorded checksums and report hashes. These are
  virtual/headless behavior proofs, not physical-desktop L3 or physical GPU
  hardware. Hardware-adapter D3D12 proof, D3D12 stroke coverage beyond the
  five shared fixtures, multi-stop/conic stroke brushes, atlas/cache
  lifecycle, async image delivery, transformed texture draws, images beyond
  two per frame, rounded/path clips, text/paths/layers and non-blur filters,
  Windows Vulkan/GLES runtime, macOS Metal swapchain changes, real-display
  resize/present timing, and full public GPU/CPU parity remain partial gaps.
- **Sun D3D12 transformed-image proof is bounded and does not promote Image:**
  the D3D12-local `draw_image_transform` fixture observed one decoded 4x4
  RGBA8 quadrant PNG through public `DrawImage` under a non-identity affine
  `PushTransform` at 64x64 with five probes, 512 non-clear pixels, repeat-
  identical FNV-1a64 checksum `17444585789374368037`, and counters `1/1/5`.
  PR CI run `53134774232` Windows job `164539053064` artifact `18400595009`
  observed it under `offscreen-warp-not-physical-desktop-L3` on WARP
  `Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`, feature
  level `11.0`), with all report claim flags false including
  `transformedTextureDraws`. Broader rotated/skewed/non-uniform transforms,
  multi-image transformed frames, layer/path/filter interactions,
  atlas/cache lifecycle, async delivery, full transformed-texture or image
  parity, hardware GPU, physical-desktop L3, presentMs, competitor parity,
  ADR 0084 gate pass, promotion, and release approval remain partial or
  unknown; Image and GPU remain `partial`.
- **Sun GPU offscreen soak is bounded and does not promote GPU:** one bounded
  real-process GPU offscreen stability observation on 2027-01-01 at revision
  `7695f50860a5a2d1efc6fbba4b71767d993defb7` rendered a fixed deterministic
  512x512 gate-accepted scene through public `@vulkan.vulkan_proof_pixels`
  offscreen calls on software adapter `llvmpipe (LLVM 20.1.2, 256 bits)`
  (driver `104865800`, API `1.4.318`, device type `cpu`) for `1800.582`
  seconds (1800 requested), exiting 0 with `18851` rendered frames, `1721`
  RSS samples, zero crash events, and every later frame matching FNV-1a64
  checksum `2802790257287744407`. `framesPresented=0` and
  `presentationObserved=false` keep the observation offscreen. Recomputed
  `frameMs` median/p95 were `89.973`/`98.861` ms under
  `offscreen-context-create-render-readback-release` scope (stability
  observation only, not `presentMs` or performance), and RSS grew from
  `71323648` to `360534016` bytes. Host-load disclosure records `census.exe`
  at `99.9%` CPU before/during/after, four defunct `qemu-system-x86` rows
  throughout, five sibling-worktree `moonc` link-core processes at `100%`–`102%`
  CPU during, expected workload `gpu-workload.exe` at `134%` CPU during, and
  Orca/Magpie/Codex/esbuild throughout; it is a busy shared-host observation,
  not a quiet-host claim. Only `crash-termination`, `frame-timing`, and
  `memory-growth` are observed under
  `lab-only-real-process-bounded-gpu-offscreen-soak-not-72h-not-hardware-GPU-not-physical-desktop-L3`;
  dropped/failed present, GPU device loss, CPU fallback, real-window
  presentation, physical GPU, physical-desktop L3, `presentMs`, 72-hour
  stability, paired timing, gate qualification, performance promotion,
  competitor parity/superiority, and release approval remain unknown or
  unclaimed.
- **CPUI mobile is partial:** iOS and Android are experimental and verified only
  in simulator or emulator. **CPUI Web/WASM is partial:** examples compile to
  WebAssembly, but the browser is explicitly not a supported target.
- **CPUI layer/compositing is partial:** public offscreen targets and internal
  scaled-layer blending exist, but the pinned sources do not document a public
  retained layer-stack API.
- **CPUI renderer policy is verified at source scope:** `cpui-render` composes
  on the CPU without creating a GPU context and presents through IOSurface,
  ANativeWindow, a DXGI flip-model swap chain on Windows, or softbuffer
  elsewhere. This is a policy claim, not a paired performance comparison.
- **GPUI mobile is partial:** iOS is experimental in the official README;
  Android is not listed in the observed identity.
- **Rune non-partial cells are verified at pinned source/documentation scope:**
  the claims come from the repository at commit `86a741d`, not from a local
  Rune build or runtime run on this worker.
- **Rune Web/WASM is partial:** `WEB.md` calls the web target experimental,
  documents WebGPU and CPU fallback paths, and records retirement of the
  WebGL2 GPU renderer with `rune/webgl` as a deprecated no-op alias.
- **Rune API status is partial:** no GitHub release or tag or crates.io
  `rune-ui` crate was observed on 2026-12-27; the README declares Rune
  pre-release and directs consumers to pin a `dev` revision while documenting
  maintainer-staged `0.0.0-dev.N` snapshots under `rune-ui`.
- **Sun mobile is partial:** historical pre-final PR #34 head
  `04670be17987e01455f2096e612402967f05bcf1` CI run `50600083489` (overall
  cancelled; iOS job `156132794316` passed) observed Xcode 26.6 / SDK
  `iphonesimulator 26.5` compiling
  `arm64-apple-ios15.0-simulator`, the route proof on `iOS 26.2` with simulator
  `iPhone 16e` (UDID `9BCEBB3C-0C28-41F3-AB47-A863C2F4A483`, logical `48x32` at
  scale `2`, `96x64` readback), route checksum `2412021406753178770`, CoreText
  status `0`, combined native tests `16/16`, and a repeat-identical 17-capability
  report mapping 13 iOS parity cells `supported` and `Clip`, `TextShaping`,
  `EmojiText`, and `AsyncImage` bounded `partial` under
  `ios-simulator-cpu-coretext-not-physical-device-L3`. This is simulator
  CPU/CoreText/CALayer behavior only, not physical-device L3, iOS Metal, or
  accessibility certification. PR #34 later merged as
  `363e6096d1412bf27e5889ae21bd4c1f6c88aacc` after final PR head
  `9a1df22e1ed1faa12677483b875ac92adae90c87` passed PR CI run `50604487556`
  attempt 1 and merged-main CI run `50606046050` attempt 1, carrying final
  simulator evidence. Historical merged-main CI run `50534867927` at `f3d0b75`
  observed HarmonyOS host tests 9/9 twice with OHOS build skipped
  (`OHOS_NDK_HOME` unset), and Android host 1024/1024, GLES package 12/12
  host-simulated, whitebox 7/7, NDK compile/link, and verified 233966-byte APK
  SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`
  with emulator SKIP before boot on `/dev/kvm`. Historical pre-rebase PR #37 CI
  run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed iOS
  combined native `16/16` and capability
  validator `13/13`, while the simulator proof emitted
  `SKIP: CoreSimulator has no available devices; install an iOS simulator
  runtime in Xcode`; Android host `1024/1024`, GLES package `12/12`,
  presentation white-box `11/11` on the host-simulated/compile-only route,
  device-proof gate `9/9`, and a verified API-35 proof APK (SHA-256
  `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`), then
  emitted `SKIP: /dev/kvm exists but is not readable/writable by runner; KVM
  acceleration is unavailable to this host user` under
  `emulator-route-level-not-physical-device-L3`; HarmonyOS host `9/9` twice
  and explicit `SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco
  toolchain is unavailable on this host (SKIP: no OHOS build observed)` on that
  pre-rebase tree only. PR #37 later merged as
  `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head
  `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033`
  and merged-main CI run `50950272739`. Android/HarmonyOS capability cells
  remain `unknown`.
  **Sun Web/WASM is partial:** the wasm-gc CPU route passes the Node fake-canvas
  smoke and historical merged-main Linux CI run `50534867927` headless Chrome
  real DOM Canvas2D
  smoke, with wasm-gc core `813/813` and scene `2/2` tests passing. Expected,
  wasm-reported, presented, and DOM readback checksums all equal
  `2412021406753178770` over 96x64 (6144 pixels), and two runs are
  byte-identical. That Canvas2D evidence proves only the
  `real-browser-canvas2d-dom-not-webgpu` subset. Separately, two bounded local
  runs on headless software Chromium `161.0.8219.4` (SwiftShader/Vulkan on a
  shared, busy host) observed a fallback adapter, device, byte-identical
  `GPUQueue.writeBuffer`, shader/render pipeline creation, and 4x4 all-red
  offscreen readback under
  `webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`.
  A separate local bounded two-run headless software Chromium `161.0.8219.4`
  WebGPU presentation/readback probe on 2026-12-31 (verified base
  `e385c03806efa15ee46fa81dde50d554b3d20554`, reports generated
  `2026-12-30T17:41:37.708Z` and `2026-12-30T17:42:03.872Z`) executed the real
  wasm smoke scene through the DOM Canvas2D host, retained the Sun CPU-rendered
  96x64 frame (6144 pixels / 24576 unpadded bytes), uploaded it with a 512-byte
  row stride after padding 384-byte rows, compiled a WGSL `textureLoad`
  fullscreen-quad pipeline, rendered into an offscreen `rgba8unorm` target,
  copied to a mapped readback buffer, stripped padding, and matched checksum
  `2412021406753178770` byte-identically under
  `webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`.
  Production Sun WebGPU renderer/host surface and GPU geometry rasterization
  beyond the bounded geometry and image-draw slices remain unimplemented;
  hardware GPU, physical/real-device browser L3,
  capability promotion, and mobile wasm hosts remain unclaimed or unknown, and
  the six-target parity contract still
  excludes Web/WASM.
  A separate bounded two-run Linux Sun lab CI observation dated 2027-01-02
  (run `53258102819`, Linux job `164930674736`, artifact
  `moui-sun-wasm-webgpu-image-evidence` ID `18449337758`, size `26618`, digest
  `sha256:77eb865675c7e75a5af0edd5a14dc00310876185879a2e2ba25f0e74f395eede`
  matching the local ZIP SHA-256) on code head
  `23b57885d823bc22d3698c64e98f3fe409ae7f37` over verified base
  `acc9bb467b2064b569204d518ddd2aa26f5c18e0` observed headless Google Chrome
  `158.0.8127.88` on a fallback SwiftShader adapter (vendor `google`,
  architecture `swiftshader`, `isFallbackAdapter: true`, 21 features, 31
  limits). It drew one axis-aligned 16x16 textured quad at `(16,12)` over clear
  `[248,250,252,255]` in a 64x48 scene (3072 pixels / 12288 bytes, 256-byte
  rows), uploading a deterministic 16x16 `rgba8unorm` texture of 1024 source
  bytes as 4096 padded bytes with 256-byte rows over 16 rows via one
  `queue.writeTexture` (1 texture upload, 0 CPU-frame uploads), with a
  nearest-filter clamp-to-edge sampler and bind group, `image.wgsl`
  `vertex_main`/`fragment_main` pipeline and one `textureSampleLevel` call,
  64-byte stride-16 vertex and 24-byte `uint32` index buffers, one indexed image
  draw (`{firstIndex:0,indexCount:6}`), one copy (256-byte rows / 48 rows), and
  a mapped 12288-byte readback. CPU reference, mapped readback, and DOM Canvas2D
  readback checksums all equal `15469735122773431621` byte-identically; 256
  image pixels, image parity is exact with max channel delta 0, all nine probes
  match, cleanup reports no warnings, and both reports match except volatile
  fields. This observes only the bounded axis-aligned image-draw scene on the
  reported shared, busy software adapter, not transforms/clips/rounded
  rectangles/strokes/paths/text/emoji/atlas-cache/async-decode/animation/layers/
  filters, hardware GPU, physical-browser L3, presentMs/timing, a full Sun
  WebGPU renderer/host surface, or capability promotion. An earlier run
  `53256502548` on code head `df7ec05` had its Android job end `cancelled` when
  a newer push applied job concurrency and is not passed CI evidence.
  Historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959`
  at code commit `0c82cbd` on old base `c576cfb` re-observed wasm-gc core
  `813/813`, scene `2/2`, browser validator `11/11`, smoke runner `4/4`,
  and headless Google Chrome `158.0.8127.88` real DOM Canvas2D
  presentation/readback with checksum `2412021406753178770` and two stable
  runs on that pre-rebase tree only. PR #37 later merged as
  `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head
  `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033`
  and merged-main CI run `50950272739`.
- **Sun accessibility is partial:** the repository has a portable semantic
  tree, bounded builder, deterministic traversal/hit-testing, typed action
  dispatch, live-region announcements, an immutable structural diff, and a
  revisioned host bridge. Checked-in adapter packages add macOS NSAccessibility,
  Windows UIA COM, Linux AT-SPI2 D-Bus, iOS UIKit, Android
  `AccessibilityNodeProvider`, and a source-only HarmonyOS ArkUI package over a
  shared pure-C host engine, with build/link scripts, adapter/seam tests,
  portable unavailable fallbacks, and a byte-stable six-platform proof. The
  checked-in host engine runs `243/243` deterministic checks, HarmonyOS package
  tests `11/11`, the shared host suite `7/7`, and the six-platform proof repeats
  identically at `120/120` (`20/20` per platform). Historical merged-main CI run
  `50534867927` at `f3d0b75`
  observed build/link
  pass for all three desktop adapters, seams `14/14`, two byte-identical `60/60`
  host-proof runs, and `183/183` engine checks. Historical pre-rebase PR #37 CI
  run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed
  seams `14/14`, host adapters `13/13`, two
  byte-identical `60/60` host-proof runs across Linux, macOS, and Windows, and
  `accessibility_proof` `9/9` twice; runtime probes on that pre-rebase tree
  report macOS/Windows code `1` available without an inspector or screen reader
  and Linux code `2` unavailable because `atspi_init` returned 2. PR #37 later
  merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head
  `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033`
  and merged-main CI run `50950272739`. PR #137 CI run `52857493344` observed
  the bounded in-process iOS simulator UIKit query/action round trip. The real
  Android `AccessibilityNodeProvider` Java route, NDK shim, portable fallback,
  distinct two-pass report writer/validator, and fail-closed emulator wiring are
  checked in. PR #151 CI run `53003354331` attempt 1 built/launched the proof
  APK but failed closed after a boot-time configuration-change relaunch
  destroyed the first Activity's Surface/views: render status was `4` with 0x0
  PixelCopy and both provider passes returned status `1` (Android job
  `164114818145`, artifacts `moui-sun-android-device-proof` `18345699071` and
  `moui-sun-android-proof` `18346312315`). Corrected-head PR CI run
  `53020865371` attempt 1 (head `176ca87f230b4daa1b0b2e795e5a2e6f8bc3c320` on
  base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`, completed success
  2026-12-31T19:16:25Z) passed all six jobs including Android job
  `164173490972` with all 30 steps success, but its managed emulator run timed
  out before boot (`sys.boot_completed=1` not reached within 900s, 901s
  `tcg-software`), producing honest `status: skipped` device and accessibility
  reports with accessibility `passes: 0`, `runtimeObserved: false`,
  `repeatIdentity: null`, null observation/checksum/presentation/readback/text
  (artifact `moui-sun-android-device-proof` `18353661830`). Later PR #151 CI run
  `53223094436` observed the bounded node-provider runtime pass (96x64 readback
  checksum `2412021406753178770`, byte-identical raw provider reports, repeat
  digest `fnv1a64:10227736361887306560`, `runtimeObserved: true`, `passes: 2`);
  the separate AccessibilityService delivered-events probe remains honest
  skipped at `service-enable-verification` under AppOps. Fresh PR CI run
  `53021181019` observed a bounded attached-host-HWND separate-client Windows
  UIA loopback (checksum `1167786735211930401`, repeat-stable, distinct
  host/client executables and PIDs, complete cleanup).
  PR CI run `53141347713` at head
  `329f4503df231e621c77041ceaa758c46259f4f4` over base
  `acc9bb467b2064b569204d518ddd2aa26f5c18e0` (Windows job `164559586000`,
  artifact `moui-sun-windows-accessibility-events-evidence` `18402202000`,
  size `973478` bytes, SHA-256
  `3cdeb719763d5e91d9bab055f822842ad369ecf4e5450d4b94fd8c6a9482fcb9`)
  observed a separate `windows-uia-delivered-events-client.exe` attach through
  `IUIAutomation::ElementFromHandle` (`S_OK`) to a hidden host HWND created by
  `windows-uia-delivered-events-host.exe`, with distinct host/client executables
  and PIDs. The host attached the bounded provider root with
  `UiaReturnRawElementProvider` (provider return key
  `0x0000000000010000`, decimal `65536`; `WM_GETOBJECT` observed; attach code
  `0`) and waited for client `REGISTERED` before actions. The client registered
  `IUIAutomation5::AddNotificationEventHandler` (`S_OK`, subtree),
  `IUIAutomation::AddFocusChangedEventHandler` (`S_OK`, global), and
  `IUIAutomation::AddPropertyChangedEventHandler` (`S_OK`, subtree), then
  received notification event `20035` through
  `IUIAutomationNotificationEventHandler::HandleNotificationEvent` with sender
  `root` / `MoUI Sun bounded UIA event host`, kind `2` (`ActionCompleted`),
  processing `2` (`All`), display string
  `MoUI Sun polite live-region announcement: Saved`, activity id
  `moui.sun.accessibility.Announcement`, and callback/sender HRESULTs `S_OK`;
  it also received focus-state property event `20004` through
  `IUIAutomationPropertyChangedEventHandler::HandlePropertyChangedEvent` for
  `focus-target` / `Focus target`, property `30008` (`HasKeyboardFocus`),
  boolean `true`, and callback/sender HRESULTs `S_OK`. Notification/focus-changed/
  focus-state callback counts were `1/0/1` with zero callback or cleanup errors;
  one unrelated global focus event `20005` from `Text Area` was retained as a
  typed diagnostic and excluded from Sun counts. `AutoSetFocus` was false and no
  explicit `SetFocus` was called; this is provider-raised automation
  notification/focus-state delivery on a hidden host HWND, not OS keyboard
  focus, screen-reader delivery or certification, inspector observation,
  window presentation, physical-desktop L3, hardware GPU, accessibility parity,
  or promotion. Host/client exited `0` with clean provider, handler, COM, HWND,
  and window-class cleanup; Node runner/validator tests passed `18/18`; both
  normalized reports repeated identically at `8909` bytes with SHA-256
  `46efc3c969396491fe6cdec8a82c35d9f4c2011e6e35b1e82fb5d1a70d89f098` under
  boundary
  `windows-hosted-runner-sun-uia-adapter-delivered-notification-focus-events-not-screen-reader-not-inspector-not-physical-desktop-L3`
  and skip boundary
  `windows-uia-adapter-delivered-events-not-observed-on-host`. A bounded local Linux
  AT-SPI2 query, button-action, and live delivered-event observation was
  recorded 2027-01-01 under Xvfb and a private D-Bus session (checksum
  `8419143321331506454`, delivered probe-label `accessible-name` and Text
  delete/insert events matching `idle` -> `activated`, no state/focus event). A separate bounded local Linux observation on 2027-01-01 attached Sun's checked-in Linux adapter through `LinuxAccessibilityHost::new()` to the shared pure-C host engine under `xvfb-run` and a private `dbus-run-session` and delivered `StateChanged` focused-state and polite `Announcement` object events to a separate pre-subscribed listener (sender `:1.3`, repeat-identical canonical facts, canonical checksum `dd4d2c56adca8d4a`, callback errors and unexpected Sun events empty, three unrelated bus/registry signals recorded as provenance); that is adapter-event delivery only, not OS keyboard focus, screen-reader delivery, or accessibility parity.
  No accessibility-inspector, TalkBack/AccessibilityService binding,
  screen-reader delivery or certification, OS keyboard focus, window
  presentation, physical-desktop, or physical-device L3 observation exists;
  beyond the bounded Linux adapter-event delivery and the bounded Windows
  separate-client delivered-events observation (provider-raised notification
  event `20035` and focus-state property event `20004` received on a hidden host
  HWND only), announcement/focus behavior is limited to compiled/tested routes
  and posted-only attempts. HarmonyOS remains source-only: 11/11 package tests,
  7/7 shared host suite, 120/120 six-platform proof, deterministic host seam,
  and explicit OHOS compile/SKIP route with no OHOS compile/link or ArkUI
  runtime claim.
- **Sun Android provider runtime update:** PR #151 CI run `53223094436` attempt 1
  at head `0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63` (base
  `acc9bb467b2064b569204d518ddd2aa26f5c18e0`, Android job `164818225282`,
  success 00:29:31Z-00:45:03Z, all 31 steps, software-TCG boot 432s,
  `sysBootCompleted=1`) observed the bounded node-provider runtime pass with
  evidence entries `sun-a11y-android-provider-runtime` and
  `sun-a11y-android-delivered-events`:
  `accessibility-proof.json` was `status: passed` with `passes: 2`,
  byte-identical 5924-byte raw reports (sha256
  `7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`),
  `repeatDigest: fnv1a64:10227736361887306560`, `repeatIdentity: true`,
  `runtimeObserved: true`, non-null observation, and the unchanged provider
  boundary, while `device-proof.json` passed with checksums
  `2412021406753178770`. The separate harness `AccessibilityService`
  delivered-events probe emitted honest `status: skipped` under
  `android-emulator-accessibility-service-delivered-events-not-observed-on-host`
  (`skippedStage: service-enable-verification`) because 5 bounded enable checks
  left `enabledServices: null` and `AccessibilitySecurityPolicy` logged the
  service as disallowed by AppOps; event facts, observation, raw reports,
  repeat digest, and repeat identity are null and `runtimeObserved: false`.
  No AppOps bypass or fabricated callbacks exist; delivered announcement/focus
  events remain unobserved, TalkBack/inspector/screen-reader/physical-device
  L3 remain unclaimed, and accessibility stays `partial`.
- **Sun IME is partial:** historical pre-final PR #36 CI run `50618941578`
  attempt 2 at code head
  `3103bdd` observed focused MoonBit IME tests `20/20`, pure-C host-engine checks
  `127/127`, the portable core proof `9/9` twice with byte-identical reports,
  the desktop seam proof `48/48` twice across macOS, Windows, and Linux with
  byte-identical reports, Node IME validator/runner tests `18/18`, and all three
  desktop native bridge build/link routes passing across Linux job
  `156195088929`, macOS job `156195088591`, and Windows job `156195089218`
  (macOS AppKit `NSTextInputClient`, Windows IMM32/WndProc, Linux GTK IM
  context). The portable core provides typed start/update/commit/cancel/caret/
  selection/anchor commands, grapheme-cluster snapping, shared bidi visual
  mapping, bounded limits with typed errors, deterministic JSON, and revisioned
  diffs. The macOS fixture smoke observed required AppKit markers and the
  composition visual marker under `behavior-evidence-not-physical-desktop-L3`
  with candidate UI and physical-desktop L3 false, while Linux GTK and Windows
  IMM32 runtime probes emitted explicit SKIP reasons. Historical main CI run
  `50534867927` macOS job `155929363850` observed the earlier macOS-only fixture
  smoke pass with `NSTextInputClient` markers and exit 0 under the same
  boundary; the pre-rebase PR #37 CI run `50657952269` macOS job
  `156314066970` at code commit `0c82cbd` on old base `c576cfb` re-observed
  `macos_sun_ime_smoke` exit 0, but that run predates PR #36's portable IME
  suite and is not cross-platform IME evidence. PR #36 merged as
  `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head
  `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975`
  while merged-main run `50790605648` was cancelled in macOS job
  `156739603226` and five jobs passed; PR #37 merged as
  `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head
  `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed run `50794680033` and
  merged-main run `50950272739`, carrying combined final-tree evidence. On
  2027-01-01, fresh-base branch `wzzc-dev/ios-uikit-ime-bridge-acc9bb4` at code
  head `0629b3e886f60a9d073a2ff1ee96a6db98083f90` passed exact-head CI run
  `53208989464`; iOS job `164773307114` compiled the UIKit `UITextInput`
  bridge, excluded the portable stub, preserved the CPU/CoreText and
  accessibility proofs, and validated two launch reports on the iOS 26.2
  simulator runtime. Artifact `moui-sun-ios-ime-evidence` ID `18429497990`
  recorded repeat-identical in-process composition facts, checksums
  `fnv1a64:404225164164305194` and `fnv1a64:15118638128340577010`, mapped
  callback counts, shared host-engine platform `ios-4`, caret/selection and
  `UITextInput.firstRectForCharacterRange` anchor geometry, and zero callback
  errors with zero retained/disposed handles. That evidence is bounded to
  `ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`;
  when UIKit prerequisites are unavailable the route reports
  `ios-uikit-text-input-ime-runtime-not-observed-on-host`. HarmonyOS mobile IME remains absent, while Android has a bounded partial
  Sun-owned InputConnection/EditorInfo adapter over shared platform code 5/raw
  callback codes 400-410 and an additive managed-emulator proof route described
  below; no external macOS
  input-method session, real Windows/Linux composition session, system
  keyboard/external IME delivery, candidate-window UI rendering, VoiceOver,
  OS keyboard focus, physical-device L3, timing, gate pass, competitor
  parity/superiority, or full mobile input parity is observed; `inputIme`
  stays `partial`.
  Two later fresh-base PR #188 runs record the final CI state. Run
  `53215080233` at head `729b171172df0fbc5248e533accda23adad53e2a`
  (`2027-01-01T23:17:18Z`-`23:37:41Z`) was six-green: Android
  `164792546368`, HarmonyOS `164792546260`, Linux `164792546364`, Windows
  `164792546373`, macOS `164792546445`, and iOS `164792546072` all passed.
  Its iOS `moui-sun-ios-ime-evidence` artifact ID `18431552213` had API and
  downloaded-zip SHA-256
  `sha256:99ca0ee3c488b53cb7fa152b5772906bf84f3da0db18853684bb62a92d3e9844`;
  `moui-sun-ios-proof` artifact ID `18431327703` matched
  `sha256:5d07155f5eb595c7563ff594883d8e506da79b7a0b11945ee9b73177a82b1da0`.
  Final exact-head run `53218252583` at head
  `f9459953729db1486705a4be40c34f3eade6a119`
  (`2027-01-01T23:45:30Z`-`2027-01-02T00:10:06Z`) concluded `failure` and is
  not six-green. iOS `164802574052`, HarmonyOS `164802573814`, Linux
  `164802573987`, and Windows `164802574003` passed; Android `164802574091`
  failed at SDK preparation because preparing Android Emulator hit
  `Error on ZipFile unknown archive`, and macOS `164802574271` failed because
  the pre-existing drag smoke reported focus-retention failure after
  `95123 ms`. The final-head iOS artifacts were
  `moui-sun-ios-ime-evidence` ID `18433830617` with matching SHA-256
  `sha256:49431f83a63d5127f2a61b617bb94de0eaebbfc44331fb1fa0475e7eca0ea82c`
  and `moui-sun-ios-proof` ID `18432869563` with matching SHA-256
  `sha256:3c773408dfe356d9dca438ef73d426913f8b1a207fed87e5639696f90bed3092`,
  and their build/runtime/composition/anchor/checksum/repeat/cleanup and
  preserved CPU/CoreText/accessibility facts were identical to the prior run.
  Explicit SKIPs covered unavailable HarmonyOS build toolchain, Linux GTK
  IM-context runtime, macOS native/external input-method prerequisites, and
  Windows native IMM32/TSF prerequisites; Android's failure produced no
  Android runtime evidence. The `729b171` to `f945995` code difference was
  only trailing-blank-line removal in six `scripts/ime-ios/*.mjs` files.
  PR #188 remains open and unmerged with no rerun/cancel/force-push/revert;
  `inputIme` and `inputImage` remain `partial`, all 17 parity cells stay
  unchanged, and none of the final-head failures is claimed as iOS evidence.
  Android additionally has a bounded partial Sun-owned InputConnection/EditorInfo
  IME adapter over the shared IME core and pure-C host engine (platform code 5,
  raw callback codes 400-410; iOS UIKit uses shared platform code 4 and the
  cross-platform code reconciliation is complete), an additive in-process managed-emulator
  composition proof route using a real EditText/TextView, Editable, and actual
  InputConnection, and scripts/ime-android fail-closed two-run runner/validator/
  schema. Local Linux checks cover portable fallback, raw mapping, range/buffer
  validation, stale revision rejection, cleanup, validator fixtures, and
  focused package/seam tests only; Android runtime/emulator composition is
  unobserved locally and may be claimed only from two validated repeat-identical
  hosted managed-emulator runs under
  android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3
  or fail closed to status skipped with null observation/checksum under
  android-inputconnection-ime-runtime-not-observed-on-host. No system keyboard/
  external IME delivery, candidate-window UI, physical-device/emulator
  hardware-GPU, timing, gate pass, competitive ranking, or full mobile input
  parity is claimed; software-TCG acceleration is not physical hardware, and
  inputIme still stays partial.
- **Sun text shaping is partial:** the provider catalog marks `TextShaping`
  partial even though historical merged-main CI run `50534867927` at `f3d0b75`
  observed the then-existing three deterministic text suites pass with
  repeat-identical reports:
  `tests/text_conformance` 30/30, `tests/text_v2` 19/19, and `tests/text_v3`
  23/23. Historical pre-rebase PR #37 CI run `50657952269` Linux job
  `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed
  the same suites at `30/30`, `19/19`, and `23/23` with byte-identical reports
  and summaries across two runs on that pre-rebase tree only. Historical
  pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run
  `50768363811` also observed the portable shaping contract and wrapper
  tests pass, the scripted report at 16/16 with `runtimeObserved=false` and
  `backend=scripted-fixture`, and passing host-local system-font proof reports:
  Linux HarfBuzz `8.3.0` (7 cases, 13 glyphs, 11 advances), macOS CoreText
  (7 cases, 13 glyphs, 12 advances), and Windows DirectWrite DLL
  `6.2.20348.6016` (7 cases, 15 glyphs, 13 advances), with byte-identical
  repeats and observed font SHA-256 metadata on that pre-final tree only.
  PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after
  final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run
  `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2,
  carrying final text-shaping artifacts whose downloaded hashes match these
  recorded values. PR #37 also merged as
  `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head
  `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033`
  and merged-main CI run `50950272739`. Missing SDK/runtime/font
  prerequisites emit explicit `SKIP:` or compile-only status rather than a
  fabricated pass; these host-local fixtures do not claim cross-platform
  glyph-id identity or physical-desktop L3.
  `tests/text_conformance` covers CJK, emoji clusters, combining marks, line
  breaks, fallback, Unicode 16 BN removal, and corrected LRM/RLM/ALM classes;
  `tests/text_v2` covers the shared bidi plan,
  grapheme-cluster mapping, caret mapping, renderer visual-order consumption,
  and COLR v0/CPAL mask and alpha behavior; `tests/text_v3` covers a bounded
  UAX #9 embedding/override/isolate level subset, level-based reordering,
  canonical Unicode paired-bracket and glyph mirroring, BD16
  canonical-equivalent angle-bracket pairing, Unicode 16 BN removal and
  LRM/RLM/ALM classes, and bounded COLR v1 solids, gradients, layer lists,
  glyph clips, transforms, and malformed fallback; `tests/text_v4` covers
  bounded COLR v1 `PaintColrGlyph` format 11 reuse and `PaintComposite` format
  32 Porter-Duff modes 0..12 including Plus, ordered backdrop/source
  evaluation, inherited clips/transforms, nested layer z-order, typed
  malformed/unsupported failures, and monochrome fallback; `tests/text_v5` covers
  bounded static COLR v1 ClipList format 1 and ClipBox format 1 clipping,
  inclusive glyph ranges, subtree clip intersection with PaintGlyph outlines,
  PaintTransform movement and outer frame clips, exact integer and partial
  pixel boundaries, unchanged glyphs outside all ranges, and typed fail-closed
  errors including unsupported ClipBox format 2 variable bounds. Local double runs on
  2026-12-30 at base `b72d9530` additionally observed `tests/text_conformance`
  33/33, `tests/text_v2` 19/19, and `tests/text_v3` 27/27 with byte-identical
  reports and summaries. Fresh-base local runs on 2027-01-01 at
  `acc9bb467b2064b569204d518ddd2aa26f5c18e0`, with implementation/test commit
  `f24351c` and CI wiring `5913e2f`, observed `tests/text_v4` 26/26 and the
  unchanged `tests/text_conformance` 33/33, `tests/text_v2` 19/19, and
  `tests/text_v3` 27/27 counts and report hashes; exact-head Linux CI run
  `53052471398` (Linux job `164277911476`) completed `success` with the v4
  repeat byte compare and artifact `moui-sun-text-v4-evidence`. Fresh local
  bounded-slice evidence on 2027-01-01 over base
  `acc9bb467b2064b569204d518ddd2aa26f5c18e0` with implementation commit
  `9e48e65b009de5c1b7c60f165297dd6add161a4b` observed `tests/text_v5` 18/18
  with byte-identical report and summary repeats (report SHA-256
  `a98407eb257ac5cac00d43a33e57b984d457dd5322e30c1ebf753ef1760154f6`,
  summary SHA-256
  `87b4a5d9780e50a0fa378ef57c2b811618dd67d0454115c33b75fd4f495908cd`),
  while `tests/text_conformance` 33/33, `tests/text_v2` 19/19, and
  `tests/text_v3` 27/27 stayed byte-identical. ClipBox format 2 variable
  bounds fail closed as `UnsupportedColorClipBoxVariation`. Full non-BN
  UCD/UBA property tables, multi-paragraph base direction, full
  shaping/paragraph layout, COLR v1 variation store and full compositing parity,
  variable ClipBox format 2 bounds, composite-glyph clips, composite color blend modes
  13..27, linear p2 rendering, exact two-circle radial interpolation, GPU color
  text, real-font color-glyph ink, cross-platform glyph-id identity,
  physical-desktop L3, and the full color-emoji contract remain unproved;
  `TextShaping` stays `partial`; fresh exact-head CI facts for text_v5 are
  recorded in PR #164. Fresh local double runs on 2027-01-01 over
  base `acc9bb4` observed `tests/text_conformance` 33/33, `tests/text_v2`
  19/19, and `tests/text_v3` 30/30 (22 bidi, 8 color) with byte-identical
  report and summary pairs. The text-v3 report SHA-256 is
  `0882024643f205d578acff3cf813ab74772d7bd2648b519872a17b3ea52189f8`
  (14008 bytes), and the summary SHA-256 is
  `3418e2d70185423336e6b6ecb353261c8b904ef22104cdb098a87df314a52b0b`
  (12337 bytes). Canonical bracket normalization and normalized close matching
  already existed at `acc9bb4`, so the cross-pair cases are explicit regression
  coverage that pass on the pre-change base. The newly implemented bounded
  BD16 stack limit accepts 63 stacked openings and aborts on the 64th by
  clearing pairs collected earlier in that isolating run sequence, leaving
  neutral-rule resolution; the overflow fixture is newly discriminating and
  fails on the pre-change base. Full non-BN UCD/UBA property tables, BN
  completeness, multi-paragraph base direction, and full UBA resolution remain
  unproved.
- **Sun official Unicode 16 bidi fixture conformance is bounded:** local double
  runs on 2027-01-02 over base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`
  passed `BidiTest.txt` 770,241/770,241 and `BidiCharacterTest.txt`
  91,707/91,707 with zero failures, checksum `62a9f7d6d67bd39e`, and
  repeat-identical native stdout SHA-256
  `66b9086c8602841149ee497a786cd1c5b6c77db8d58b13addb2ba3c03857ac3e`.
  The generated table matched 1,114,112/1,114,112 DerivedBidiClass codepoints
  with zero mismatches across 1,239 ranges and carries 128 brackets, 428
  mirrors, and 32 merged BN ranges (4,016 codepoints). The fail-closed runner
  and validator passed for both artifact directories, with repeat-identical
  report SHA-256
  `e188fd5110ef3bbbeeb8180cca9ccbe476cb7e58bd3f45c49df089dee68f377d`
  and summary SHA-256
  `0bd7544b292f58c4d53c544a81342e195d3803d2f7991d1727296e91e9c9cb75`.
  This proves single-paragraph, single-line fixture levels/reordering/base/
  class through L2 only; multi-paragraph P1-P3, unexercised X5a-X5c/X6a-X6b
  overflow edges, L3/L4 glyph rendering, shaping/paragraph layout, COLR and
  emoji text, host glyph identity, ICU/HarfBuzz parity, physical-desktop L3,
  timing, gate pass, promotion, and competitor parity remain unproved.
- **Accessibility `verified` scope:** where used, it means first-party
  documentation or source establishes an accessibility integration. It is not a
  blanket claim of independent screen-reader certification. MyGo's official
  guide names platform screen readers; NSGo's guide explicitly marks manual
  verification pending.

## MoUI/Sun Baseline

This section is deliberately separate from the competitor rows. It records only
what this repository can prove about its own renderer, tests, platform routes,
and release boundary.

| Baseline capability | Evidence in this repository | Status |
| --- | --- | --- |
| Unicode 16 UAX #14 line-break conformance | `tests/text_linebreak` and `scripts/text-linebreak/`; local fresh-base `acc9bb4` runs used generated Unicode 16.0.0 `Line_Break`, `EastAsianWidth`, Mn/Mc, and `Extended_Pictographic` tables and passed all 16672 official `LineBreakTest.txt` cases (`passed=16672`, `failed=0`, FNV-1a64 checksum `aedee57cad35ae3d`), with byte-identical executable and fail-closed Node runner repeats and byte-identical generated tables/fixture; `layout.mbt` intersects opportunities with grapheme boundaries while preserving explicit space/newline tokens. This proves official-fixture line-break opportunity conformance only under `unicode-16-uax14-line-break-opportunity-conformance-official-fixture-only-not-full-shaping-not-physical-desktop-L3`, not full shaping, paragraph layout, ICU/HarfBuzz parity, grapheme conformance from this slice, physical-desktop L3, hardware GPU, timing, quiet-host behavior, competitor parity, ADR 0084 gate pass, promotion, or release; `TextShaping` remains `partial` | `partial` |
| GPU bounded multi-image frame | The shared `draw_image_two_stretch` fixture decodes two distinct PNG sources into explicit texture slots 0 and 1 and proves overlapping placement, clip, half-opacity probes, 384 non-clear pixels, counters `2/2/6`, and repeat-identical FNV-1a64 checksum `2217747097984697381`; `draw_image_stretch` remains byte-identical at 256 non-clear pixels, counters `1/1/5`, and checksum `10335227934734836773`. A 2026-12-31 local llvmpipe rerun observed the 19 shared fixtures on GLES and 20 features (including Vulkan-only `push_filter_blur`) on Vulkan with matching image checksums under offscreen boundaries; D3D12 implements the same bounded gate, and PR CI run `52866660871` (Windows job `163661522973`, artifact `18289495653`) observed both fixtures repeat-identically on WARP with matching Linux checksums and counters. | `partial` |
| GPU bounded image frames | The shared `draw_image_transform` fixture draws one decoded 4x4 four-quadrant RGBA8 image through public `DrawImage` under an active affine transform mapping local `(x, y)` to destination `(48 - 2*y, 8 + x)` for the local `(8, 8, 16x16)` quad; fresh 2027-01-01 llvmpipe Vulkan and GLES runs observed exact red `(28,18)`, green `(28,26)`, blue `(12,18)`, yellow `(12,26)`, and clear outside `(40,18)` probes, 512 non-clear pixels, counters `1/1/5`, repeat-identical pixels, and FNV-1a64 checksum `17444585789374368037`. Vulkan ran 21 features and GLES 20 features with fresh wrapper report SHA-256 `4c2a66cbdf251f40dafdf253a70581f71b6ff9ce65087e14eaec7784cd1276d3` and `48de7138dee4692ac177475a55f32d7a20b57a13cc3b135a7f5590f588a6fb1e`, both under offscreen software-adapter boundaries. A D3D12-local `draw_image_transform` fixture draws one decoded 4x4 RGBA8 quadrant PNG through public `DrawImage` at 64x64 under a non-identity affine `PushTransform`, checks five red/green/blue/yellow/outside-clear probes at tolerance 8, and PR CI run `53134774232` (Windows job `164539053064`, artifact `18400595009`) observed status passed on WARP `Microsoft Basic Render Driver` under `offscreen-warp-not-physical-desktop-L3` with 512 non-clear pixels, counters `1/1/5`, repeat-identical checksum `17444585789374368037`, all claim flags false, and `transformedTextureDraws: false`; this proves only the bounded D3D12-local affine fixture. The shared `draw_image_two_stretch` fixture decodes two distinct PNG sources into explicit texture slots 0 and 1 and proves overlapping placement, clip, half-opacity probes, 384 non-clear pixels, counters `2/2/6`, and repeat-identical FNV-1a64 checksum `2217747097984697381`; `draw_image_stretch` remains byte-identical at 256 non-clear pixels, counters `1/1/5`, and checksum `10335227934734836773`. D3D12 implements the bounded one-/two-image gate, and PR CI run `52866660871` (Windows job `163661522973`, artifact `18289495653`) observed both shared fixtures repeat-identically on WARP with matching Linux checksums and counters. | `partial` |
| Desktop routes | `tests/parity/matrix.json` marks macOS, Windows, and Linux supported; historical merged-main CI run `50534867927` at `f3d0b75` observed native core `1030/1030` Linux and `1018/1018` macOS/Windows plus route behavior. Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed all six jobs pass and re-observed native core `1030/1030` on Linux (job `156314066959`), `1018/1018` on macOS (job `156314066970`) and Windows (job `156314066876`), plus bounded virtual X11 and hidden-HWND presentation proofs under `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3` and `hidden-hwnd-warp-not-physical-desktop-L3`; that run predates PR #36 and is not physical-desktop L3. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`, carrying final presentation evidence | `verified` for route and virtual-window evidence |
| Mobile routes | Historical pre-final PR #34 head `04670be` CI run `50600083489` (overall cancelled; iOS job `156132794316` passed) observed route proof and repeat-identical 17-capability report on `iOS 26.2` / `iPhone 16e` with checksum `2412021406753178770`, CoreText 0, combined native `16/16`, mapping 13 iOS cells `supported` and `Clip`, `TextShaping`, `EmojiText`, `AsyncImage` bounded `partial`; PR #34 later merged as `363e609` after final head `9a1df22` passed PR CI run `50604487556` attempt 1 and merged-main CI run `50606046050` attempt 1. Historical merged-main CI run `50534867927` at `f3d0b75` observed HarmonyOS host 9/9 twice with OHOS build skipped (`OHOS_NDK_HOME` unset), Android host 1024/1024, GLES package 12/12 host-simulated, NDK compile/link, and verified 233966-byte APK SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f` with emulator SKIP before boot on `/dev/kvm`. Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed iOS combined native `16/16` and capability validator `13/13` while emitting `SKIP: CoreSimulator has no available devices; install an iOS simulator runtime in Xcode`; Android host `1024/1024`, GLES package `12/12`, presentation white-box `11/11` host-simulated/compile-only, device-proof gate `9/9`, verified API-35 proof APK (SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`), and `SKIP: /dev/kvm exists but is not readable/writable by runner; KVM acceleration is unavailable to this host user` under `emulator-route-level-not-physical-device-L3`; HarmonyOS host `9/9` twice with `SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host (SKIP: no OHOS build observed)` on that pre-rebase tree only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. Android/HarmonyOS capability cells remain unknown | `partial` |
| Web/WASM | `tests/wasm_smoke/run.mjs` proves the Node fake-canvas path; historical merged-main CI run `50534867927` at `f3d0b75` observed wasm-gc core `813/813`, scene `2/2`, and `scripts/run-wasm-browser-smoke.mjs` headless Google Chrome `158.0.8127.88` real DOM Canvas2D presentation/readback with checksum `2412021406753178770`, 6144 pixels / 24576 bytes, and byte-identical repeats; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed wasm-gc core `813/813`, scene `2/2`, browser validator `11/11`, smoke runner `4/4`, and the same Chrome DOM readback checksum with two stable runs on that pre-rebase tree only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. Canvas2D boundary `real-browser-canvas2d-dom-not-webgpu`; separately, two local headless software Chromium `161.0.8219.4` runs passed the bounded adapter/device/`queue.writeBuffer`/shader-pipeline/offscreen-readback probe under `webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3` (`tests/wasm_webgpu_probe/evidence/2026-12-30-run1.json`, `2026-12-30-run2.json`). A separate local bounded two-run headless software Chromium `161.0.8219.4` WebGPU presentation/readback probe on 2026-12-31 against verified `origin/main` `e385c03806efa15ee46fa81dde50d554b3d20554` passed with the Sun CPU-rendered 96x64 frame (6144 pixels / 24576 unpadded bytes), 384->512 padded upload, compiled `textureLoad` fullscreen-quad pipeline, offscreen `rgba8unorm` render/copy, and 24576-byte readback checksum `2412021406753178770` byte-identical to the CPU frame (`tests/wasm_webgpu_presentation_probe/evidence/2026-12-31-run1.md`, `2026-12-31-run2.md`, `2026-12-31-repeat.md`) under `webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`. The bounded Sun-owned rect/linear-gradient geometry baseline was observed in two local Chromium `161.0.8219.4` runs on 2027-01-01 with checksum `11816418221334217621` byte-identical across CPU reference, mapped readback, and DOM Canvas2D (`tests/wasm_webgpu_geometry_probe/evidence/2027-01-01-run1.md`, `2027-01-01-run2.md`, `2027-01-01-repeat.md`) under `webgpu-swiftshader-software-adapter-sun-geometry-rect-linear-gradient-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing`. A separate bounded two-run Linux Sun lab CI observation dated 2027-01-02 (run `53258102819`, Linux job `164930674736`, artifact `moui-sun-wasm-webgpu-image-evidence` ID `18449337758`, size `26618`, digest `sha256:77eb865675c7e75a5af0edd5a14dc00310876185879a2e2ba25f0e74f395eede` matching the local ZIP SHA-256) on code head `23b5788` over verified base `acc9bb4` observed headless Google Chrome `158.0.8127.88` fallback SwiftShader adapter, one axis-aligned 16x16 textured quad over the fixed 64x48 scene, a deterministic 16x16 `rgba8unorm` texture of 1024 bytes uploaded as 4096 padded bytes with 256-byte rows over 16 rows via one `queue.writeTexture` (0 CPU-frame uploads), nearest sampler and bind group, `image.wgsl` pipeline, 1 indexed image draw, 1 copy, 1 map, mapped 12288-byte readback checksum `15469735122773431621` byte-identical to CPU reference and DOM Canvas2D, 256 image pixels, exact image parity max delta 0, all nine probes match, repeat-identical reports except volatile fields, and full cleanup (`tests/wasm_webgpu_geometry_probe/evidence/2027-01-02-run1.md`, `2027-01-02-run2.md`, `2027-01-02-repeat.md`, `2027-01-02-repeat.json`) under `webgpu-swiftshader-software-adapter-sun-geometry-image-draw-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing`. Full Sun WebGPU renderer/host surface and GPU rasterization beyond the bounded geometry/image-draw slices remain unimplemented; transforms, clips, rounded rectangles, strokes, paths, text, emoji/color fonts, atlas/cache lifecycle, async decode, animation, layers, filters, hardware GPU, physical-browser L3, presentMs/timing, competitor parity, superiority, promotion, and release approval remain gaps, and the six-target parity contract excludes Web/WASM | `partial` |
| Renderer/backend policy | `moui_sun_renderer/backend/selector_test.mbt`; `moui_sun_renderer/gpu_presentation`; `moui_sun_renderer/gpu_proof_contract/fixtures.mbt`; `docs/compatibility.md`; fresh PR CI run `53075719699` at implementation head `60653ca328815d0311c0c5449e091a26b7d8303f` (Windows job `164353507489`, artifact `18375187807`, 17004 bytes) observed D3D12 package `26/26`, D3D12 smoke `2/2`, and all 19 shared fixtures repeat-identically on WARP `Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`, feature level `11.0`) under `offscreen-warp-not-physical-desktop-L3`; the five stroke fixtures passed with 4 probes each and checksums/non-clear counts matching recorded Vulkan/GLES values. A fresh 2027-01-01 local llvmpipe run observed the bounded `draw_image_transform` fixture repeat-identically on Vulkan (21 features) and GLES (20 features): 512 non-clear pixels, counters `1/1/5`, exact quadrant probes, and FNV-1a64 checksum `17444585789374368037`, with fresh wrapper report SHA-256 `4c2a66cbdf251f40dafdf253a70581f71b6ff9ce65087e14eaec7784cd1276d3` and `48de7138dee4692ac177475a55f32d7a20b57a13cc3b135a7f5590f588a6fb1e`; a D3D12-local bounded affine fixture observed the same 512 non-clear pixels, counters `1/1/5`, and checksum `17444585789374368037` on WARP in PR CI run `53134774232` (Windows job `164539053064`, artifact `18400595009`) with `transformedTextureDraws: false`, proving only the bounded local fixture. Historical merged-main CI run `50534867927` at `f3d0b75` observed GPU proof contract `4/4`, Linux GLES package `7/7` and smoke pass, Windows D3D12 package `12/12` and WARP smoke pass with 11 accepted shared scenes repeat-identical matching GLES, while Linux Vulkan smoke skipped (no usable physical device) and Windows Vulkan/GLES runtime probes emitted exact loader SKIPs (`SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`, `SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`, `SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`, `SKIP: MoUI GLES proof skipped: GLES loader not found`). Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed presentation contract `11/11`, report validator `8/8`, Linux Vulkan package `13/13` with passing offscreen smoke (legacy checksum `6107042109939097997`, 16 features repeat-identical), Linux GLES package `11/11` and offscreen smoke (legacy checksum `13094778244054615789`, 16 features repeat-identical), Windows Vulkan package `13/13`, GLES shim `11/11`, D3D12 package `16/16`, D3D12 smoke `2/2` (legacy checksum `17774717492367158877`, 11 accepted shared scenes repeat-identical matching GLES, five strokes `gate-rejected-cpu-fallback`), and D3D12 presentation `3/3` on that pre-rebase tree only; both Linux virtual X11 routes and Windows hidden-HWND WARP route passed twice byte-identically with 4 frames, readback/repeat checksum `6107042109939097997`, resize `40x24` checksum `16119681303077079437`, zero fallback events, and virtual-only boundaries. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`, carrying final presentation evidence. GPU remains `partial`; virtual-window and offscreen behavior evidence only, not physical-desktop L3 or physical GPU hardware | `partial` |
| Accessibility | `moui_sun_renderer/accessibility` provides the portable core plus checked-in macOS NSAccessibility, Windows UIA, Linux AT-SPI2, iOS UIKit, Android `AccessibilityNodeProvider`, and source-only HarmonyOS ArkUI adapter packages over a shared deterministic host engine. Local checked-in evidence reports host engine `243/243`, HarmonyOS package tests `11/11`, shared host suite `7/7`, and six-platform proof `120/120` twice byte-identically. Historical merged-main CI run `50534867927` at `f3d0b75` observed build/link pass for all three desktop adapters, seams 14/14, two byte-identical 60/60 host-proof runs, and host engine 183/183. Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed seams `14/14`, host adapters `13/13`, two byte-identical `60/60` host-proof runs across Linux, macOS, and Windows, `accessibility_proof` `9/9` twice, and runtime probes macOS/Windows code `1` available without inspector/screen reader, Linux code `2` unavailable (`atspi_init` returned 2) on that pre-rebase tree only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. PR #137 CI run `52857493344` observed the bounded in-process iOS simulator UIKit query/action round trip. Fresh PR CI run `53021181019` observed a bounded attached-host-HWND separate-client Windows UIA loopback (checksum `1167786735211930401`, repeat-stable, complete cleanup). PR CI run `53141347713` at head `329f4503df231e621c77041ceaa758c46259f4f4` over base `acc9bb467b2064b569204d518ddd2aa26f5c18e0` observed a separate client attach via `IUIAutomation::ElementFromHandle` `S_OK` to a hidden host HWND, provider return key `0x0000000000010000` decimal `65536` with `WM_GETOBJECT` observed, client `REGISTERED` before actions, and delivered notification event `20035` via `IUIAutomationNotificationEventHandler::HandleNotificationEvent` (sender `root` / `MoUI Sun bounded UIA event host`, kind `2` `ActionCompleted`, processing `2` `All`, display string `MoUI Sun polite live-region announcement: Saved`, activity `moui.sun.accessibility.Announcement`, callback/sender `S_OK`) plus focus-state property event `20004` via `IUIAutomationPropertyChangedEventHandler::HandlePropertyChangedEvent` (`focus-target` / `Focus target`, property `30008` `HasKeyboardFocus`, boolean `true`, callback/sender `S_OK`). Notification/focus-changed/focus-state callback counts were `1/0/1` with no callback or cleanup errors; one unrelated global focus `20005` callback from `Text Area` was a typed diagnostic excluded from Sun counts. Both independent double-run invocations repeated identically at `8909` normalized bytes with SHA-256 `46efc3c969396491fe6cdec8a82c35d9f4c2011e6e35b1e82fb5d1a70d89f098`, artifact `moui-sun-windows-accessibility-events-evidence` `18402202000` size `973478` bytes SHA-256 `3cdeb719763d5e91d9bab055f822842ad369ecf4e5450d4b94fd8c6a9482fcb9`. Focus is provider-raised automation focus/focus-state notification rather than OS keyboard focus; no inspector/screen-reader/physical-desktop L3 observation or promotion A bounded local Linux AT-SPI2 query, button-action, and live delivered-event observation recorded 2027-01-01 delivered probe-label accessible-name and Text delete/insert events matching idle -> activated (checksum `8419143321331506454`, no state/focus event). PR #151 CI runs `53003354331` (failed closed on relaunch lifecycle), `53020865371` (boot-timeout SKIP), and `53223094436` (bounded node-provider runtime pass: 96x64 readback checksum `2412021406753178770`, `passes: 2`, byte-identical raw reports, repeatDigest `fnv1a64:10227736361887306560`) cover the Android route; the separate AccessibilityService delivered-events probe remains honest skipped at `service-enable-verification` under AppOps. HarmonyOS remains source-only with explicit OHOS compile/SKIP and no OHOS compile/link or ArkUI runtime claim. No inspector/screen-reader/physical-desktop/physical-device/TalkBack/AccessibilityService-binding L3 observation exists. | `partial` |
| Text shaping | `checks/capabilities.json` marks `TextShaping` partial; historical merged-main CI run `50534867927` at `f3d0b75` observed `tests/text_conformance` 30/30, `tests/text_v2` 19/19, and `tests/text_v3` 23/23 with byte-identical reports across two runs; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed the same `30/30`, `19/19`, and `23/23` with byte-identical reports and summaries on that pre-rebase tree only. Historical pre-final PR #38 head `706b1c8` CI run `50768363811` observed the contract/wrapper tests, scripted proof 16/16 (`runtimeObserved=false`, `backend=scripted-fixture`), and host-local Linux HarfBuzz/CoreText/DirectWrite reports (7 cases each; 13/13/15 glyphs, 11/12/13 advances; repeat byte-identical) on that pre-final tree only; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2, carrying final shaping evidence. PR #37 also merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. Fresh local double runs on 2027-01-01 over base `acc9bb4` observed `tests/text_conformance` 33/33, `tests/text_v2` 19/19, and `tests/text_v3` 30/30 (22 bidi, 8 color) with byte-identical report and summary pairs; canonical bracket normalization and cross-pair matching already existed at `acc9bb4`, while the 63-element stack limit and fail-closed overflow are newly implemented and bounded. Missing prerequisites emit explicit SKIP/compile-only status; no cross-platform glyph-id identity, full shaping, or physical-desktop L3 claim | `partial` |
| Input/IME | `moui_sun_renderer/input/ime` provides the portable composition core plus checked-in macOS AppKit `NSTextInputClient`, Windows IMM32/WndProc, and Linux GTK IM context adapter packages over a shared pure-C host engine; historical pre-final PR #36 CI run `50618941578` attempt 2 at code head `3103bdd` observed focused tests `20/20`, pure-C engine `127/127`, byte-identical core `9/9` and desktop seam `48/48` proof repeats, Node tooling `18/18`, and all three desktop build/link routes passing on that pre-final tree only. PR #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975`; merged-main CI run `50790605648` was cancelled in macOS job `156739603226` while five jobs passed. The macOS fixture smoke observed required AppKit markers and the composition visual marker under `behavior-evidence-not-physical-desktop-L3` with candidate UI/L3 flags false; Linux GTK and Windows IMM32 runtime probes explicitly skipped. Historical merged-main CI run `50534867927` macOS job `155929363850` at `f3d0b75` and historical pre-rebase PR #37 CI run `50657952269` macOS job `156314066970` at code commit `0c82cbd` on old base `c576cfb` observed the earlier macOS-only fixture smoke; the latter predates the portable IME suite and is not cross-platform evidence. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`, carrying combined final-tree evidence. No external macOS input-method session, real Windows/Linux runtime composition session, system keyboard/external IME delivery, VoiceOver, candidate-window UI rendering, OS keyboard focus, physical-desktop L3, timing, gate pass, competitor parity/superiority, or full mobile input parity is claimed. iOS now has a bounded hosted-simulator in-process UIKit `UITextInput` bridge over shared platform code `4` (CI run `53208989464` iOS job `164773307114`, artifact `moui-sun-ios-ime-evidence` ID `18429497990`; boundary `ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`, honest skip `ios-uikit-text-input-ime-runtime-not-observed-on-host`). HarmonyOS mobile IME remains absent. Android additionally has a bounded partial Sun-owned InputConnection/EditorInfo IME adapter over the shared IME core and pure-C host engine (platform code 5, raw callback codes 400-410; iOS uses code 4), an additive in-process managed-emulator composition proof route using a real EditText/TextView/Editable/InputConnection, and scripts/ime-android fail-closed two-run runner/validator/schema. Android runtime/emulator composition is unobserved locally and requires two validated repeat-identical hosted managed-emulator runs under `android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3` or fails closed to `android-inputconnection-ime-runtime-not-observed-on-host`; software-TCG acceleration is not physical hardware; `inputIme` remains `partial` | `partial` |
| Image loading | `moui_sun_renderer/renderer_image_codec_test.mbt` and `renderer_image_retry_test.mbt`; historical merged-main CI run `50534867927` at `f3d0b75` observed provider tests 186/186 pass for CPU codec/retry/lifecycle coverage; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed provider tests 186/186 on Linux (job `156314066959`), Windows (job `156314066876`), and macOS (job `156314066970`) on that pre-rebase tree only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. Separately, fresh 2027-01-01 llvmpipe Vulkan and GLES runs prove the bounded public `draw_image_transform` frame with 512 non-clear pixels, counters `1/1/5`, exact quadrant and outside probes, repeat-identical pixels, and FNV-1a64 checksum `17444585789374368037`; `draw_image_stretch` and `draw_image_two_stretch` retain 256/384 non-clear pixels with counters `1/1/5` and `2/2/6` and checksums `10335227934734836773` and `2217747097984697381`. These bounded fixtures do not claim broader transformed texture draws, atlas/cache lifecycle, async delivery, full image parity, hardware GPU evidence, or physical-desktop L3 | `verified` |
| Layer/compositing | `checks/capabilities.json` marks `LayerCompositing` supported; renderer tests and `tests/golden` (historical merged-main CI run `50534867927` at `f3d0b75` observed 4/4 on Linux, Windows, and macOS) cover layers, masks, blends, filters, caching, and deterministic pixels. Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed native core 1030/1030 on Linux, 1018/1018 on macOS and Windows, and golden 4/4 across all three desktop jobs on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. | `verified` |
| API/release status | Released tag `0.12.2` points to commit `dd47a89`; GitHub release `MoUI-Sun 0.12.2` is live at `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.2`, published `2026-12-31T10:13:41Z`. Both public modules and the renderer/core pin pair are released at `0.12.2` over the released `0.12.1` baseline with the MoUI pin unchanged at the already-published registry release `wzzc-dev/moui@0.11.3`; the previous `0.12.1` release used the exact registry dependency `wzzc-dev/moui@0.11.3` unchanged at that release; owner approval for `0.12.2` was recorded 2026-12-31. Registry verification on 2026-12-31 via `moon search` reports `wzzc-dev/moui_sun@0.12.2` and `wzzc-dev/moui_sun_renderer@0.12.2`; a clean temporary consumer resolved both exact modules with no local path override and passed `moon check --target native` and `moon test --target native`. `checks/release-modules.json`, the maturity scorecard, release closure `17/17`, and readiness `46/46` validate the released state with `publicationClaimed: true`. Main CI run `52941214890` at commit `dd47a89` passed all six jobs; local `scripts/check-release.sh --full` passed 32 checks with 2 explicit SKIP. API stability remains `partial` because the release is pre-1.0 and makes no stable-API claim; no partial or unknown capability is promoted | `partial` |
| Grapheme boundary conformance | `tests/text_grapheme` and `scripts/text-grapheme/`; 2027-01-01 local runs at base `acc9bb4` used generated Unicode 16.0.0 GCB/InCB/Extended_Pictographic tables from the official sources and passed all 1093 official `GraphemeBreakTest.txt` cases with failed `0`, FNV-1a64 checksum `163423ceabdfb015`, byte-identical canonical stdout SHA-256 `c2bd46212086bb79bcc37ff58b36741e57b74f8ca1781a651d5b0dfa28aeb58e`, and report SHA-256 `7f60f3aad5e063eef71297f23a50fa8a8e493501bfb47e64314b911adaf4b2a9`. Generator outputs reproduced byte-identically, targeted grapheme tests cover GB9a/GB9b/GB9c/GB11/GB12-GB13 and controls, and Node validator tests passed 9/9. Fresh-base comparisons kept `tests/text_conformance` 33/33, `tests/text_v2` 19/19, and scripted `tests/text_shaping` unchanged; `tests/text_v3` reports 26/27 and `moui_sun/text` 184/185 because PR #169-owned fixtures retain stale BN-control cluster expectations, and those files were not edited. This verifies official grapheme boundary conformance only; `TextShaping` remains `partial`, with no full shaping, paragraph, ICU/HarfBuzz, full line-breaking, physical-desktop L3, hardware GPU, timing, competitor parity, ADR 0084 gate, promotion, or release claim | `partial` |

Fresh Android accessibility runtime update: PR #151 CI run `53223094436`
attempt 1 at head `0bf4e1ad4ac2c8adf28aa605f7337a57589b9f63` (Android job
`164818225282`, success 00:29:31Z-00:45:03Z, all 31 steps, software-TCG boot
432s, `sysBootCompleted=1`) provides `sun-a11y-android-provider-runtime` and
`sun-a11y-android-delivered-events`; it observed the bounded node-provider pass with
`passes: 2`, byte-identical 5924-byte raw reports (sha256
`7ecd02340059f9738edecf7663e87890d8f38dbed727983b467ccac0f33be8ed`),
`repeatDigest: fnv1a64:10227736361887306560`, `repeatIdentity: true`,
`runtimeObserved: true`, non-null observation, and unchanged provider
boundary, alongside device proof checksums `2412021406753178770`. The separate
harness `AccessibilityService` delivered-events probe emitted honest `status: skipped` under
`android-emulator-accessibility-service-delivered-events-not-observed-on-host`
(`skippedStage: service-enable-verification`) because 5 bounded enable checks
left `enabledServices: null` and `AccessibilitySecurityPolicy` logged the
service as disallowed by AppOps; event facts, observation, raw reports, repeat
digest, and repeat identity are null and `runtimeObserved: false`. This
supersedes the earlier "no passed provider artifact/checksum exists" wording
for the bounded provider route only; delivered announcement/focus remains
unobserved, TalkBack/inspector/screen-reader/physical-device L3 remain
unclaimed, accessibility stays `partial`, and no platform capability cell is
promoted. The overall run failed only in unrelated macOS drag-smoke job
`164818225460`.

Local Unicode 16.0.0 UAX #15 normalization evidence added on 2027-01-02 at base `acc9bb4` under [sun-text-normalization] runs all 19965 official `NormalizationTest.txt` cases across c1..c5: Part 1 17085, Part 2 1868 canonical-order, Part 3 194, Part 4 735, Part 5 38; canonical-order 1868/1868; failed 0; FNV-1a64 checksum `eac82221a052bdb6`; executable and Node runner reports byte-identical across repeats. This is official-fixture NFC/NFD/NFKC/NFKD conformance on Linux only, not full UAX #9/#29/#14 coverage beyond existing slices, full shaping/ICU/HarfBuzz/CoreText/DirectWrite paragraph parity, paragraph layout parity, Emoji/COLR parity, cross-platform glyph identity, keyboard/IME, accessibility, physical-desktop L3 or devices, hardware GPU, quiet host, timing/presentMs, competitor parity/superiority/ranking, ADR 0084 gate pass, promotion, or release approval; other hosts remain not run (`unicode-16-uax15-normalization-conformance-not-run-on-host`) and `TextShaping` remains `partial`.

The local baseline commands are:

```sh
moon test tools/capabilities --target native
moon test moui_sun_renderer --target native
moon test tests/golden --target native
moon run tests/text_conformance --target native -- --out artifacts/text-conformance
moon run tests/text_v2 --target native -- --out artifacts/text-v2
moon run tests/text_v3 --target native -- --out artifacts/text-v3
moon run tests/text_linebreak --target native
node scripts/text-linebreak/run-conformance.mjs --out artifacts/text-linebreak-conformance
moon run tests/text_v4 --target native -- --out artifacts/text-v4
moon run tests/text_normalization --target native
node scripts/text-normalization/run-conformance.mjs --out artifacts/text-normalization-conformance
moon test moui_sun/text/shaping moui_sun/text/shaping/linux moui_sun/text/shaping/macos moui_sun/text/shaping/windows tests/text_shaping --target native
moon run tests/text_shaping --target native -- --out artifacts/text-shaping-scripted
node scripts/text-shaping/validate-scripted-report.mjs artifacts/text-shaping-scripted/report.json
bash scripts/text-shaping/build-linux.sh
node scripts/text-shaping/validate-report.mjs artifacts/text-shaping/linux/report.json --platform linux --backend harfbuzz
moon test moui_sun_renderer/accessibility --target native
moon test tests/accessibility --target native
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility
moon test moui_sun_renderer/accessibility/host_engine moui_sun_renderer/accessibility/macos moui_sun_renderer/accessibility/windows moui_sun_renderer/accessibility/linux tests/accessibility_hosts --target native
moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts
bash scripts/accessibility-desktop/build-linux.sh
moon test moui_sun_renderer/input/ime/host_engine moui_sun_renderer/input/ime/macos moui_sun_renderer/input/ime/windows moui_sun_renderer/input/ime/linux tests/ime_core tests/ime_hosts --target native
moon run tests/ime_proof --target native -- --out artifacts/ime
moon run tests/ime_hosts_proof --target native -- --out artifacts/ime-hosts
bash scripts/ime-desktop/build.sh
node scripts/ime-desktop/validate-report.mjs artifacts/ime/report.json
node scripts/ime-desktop/validate-report.mjs artifacts/ime-hosts/report.json
node --test scripts/ime-desktop/validate-report.test.mjs scripts/ime-desktop/run-macos-smoke.test.mjs
node tests/wasm_smoke/run.mjs
node scripts/run-wasm-browser-smoke.mjs
node --test tools/validate-wasm-browser-report.test.mjs
node tools/validate-wasm-browser-report.mjs artifacts/wasm-browser-smoke/report.json
moon test moui_sun_renderer/gpu_presentation --target native
moon test moui_sun_renderer/gpu_proof_contract --target native
moon test tests/vulkan_presentation --target native
moon test tests/gles_presentation --target native
moon test tests/d3d12_presentation --target native
node scripts/run-vulkan-smoke.mjs
node scripts/run-gles-smoke.mjs
node scripts/run-d3d12-smoke.mjs
node scripts/run-gpu-presentation-linux.mjs --backend vulkan
node scripts/run-gpu-presentation-linux.mjs --backend gles
node scripts/run-gpu-presentation-windows.mjs
node --test scripts/gpu-presentation-report.test.mjs
node --test tests/parity/matrix.test.mjs
node --test tools/validate-release-closure.test.mjs
```

The canonical CPU baseline measurement is:

```sh
moon run tests/cpu_bench --target native -- \
  --json-out artifacts/cpu-bench/report.json \
  --md-out artifacts/cpu-bench/report.md \
  --compare-baseline tests/cpu_bench/baseline.json
```

The macOS-only fixture IME smoke and strict wrapper are:

```sh
moon run tests/macos_sun_ime_smoke --target native
node scripts/ime-desktop/run-macos-smoke.mjs
node scripts/ime-desktop/validate-report.mjs \
  artifacts/ime-desktop/macos-smoke.json --platform macos
```

The wrapper passes only when required AppKit `NSTextInputClient` behavior
markers are observed, emits an explicit `SKIP:` when the runner lacks a desktop
session, and never claims candidate-window UI rendering or physical-desktop L3.
The CPU benchmark fixes all scenes at 512x512 physical pixels and scale factor
1.0. It reports a checksum, unsupported-command count, raw samples, median,
p95, minimum, maximum, mean, and iterations per second. The checked-in baseline
was recorded with two warmups and 21 samples. The benchmark is CPU raster
evidence; it does not claim GPU, presentation-latency, or physical-desktop
performance. CI, Xvfb, and headless runs are behavior evidence, not L3
physical-desktop evidence.

The reproducible local comparison wrapper is:

```sh
node tools/competitive-bench/run.mjs \
  --out artifacts/competitive-bench/report.json
```

With no `--competitor-report`, it emits `unknown` for the competitor side and
never installs, downloads, or executes a competitor binary. See
[`tools/competitive-bench/README.md`](../tools/competitive-bench/README.md) for
the adapter contract and fixed-scene procedure.

Validate this matrix and the unchanged release closure with:

```sh
node tools/validate-competitive-matrix.mjs
node --test tools/validate-competitive-matrix.test.mjs
node tools/validate-release-closure.mjs
node --test tools/validate-release-closure.test.mjs
```

## Paired Comparison Protocol

Documentation alone does not rank one framework over another. Reporting a
paired runtime ratio requires a reproducible comparison that passes correctness
gates first.

### Concrete Scenarios

1. **Fixed CPU raster scenes.** Run all nine scenes in
   `tests/cpu_bench/scenes.mbt` on both sides: `rect`, `rounded`, `gradient`,
   `shadow`, `text`, `image`, `clip`, `transform`, and `layer`. Use the same
   draw commands, colors, fonts, images, 512x512 physical surface, scale factor
   1.0, warmup count, sample count, and iterations per sample.
2. **Text correctness.** Use the case families in
   `tests/text_conformance/cases.mbt`, `tests/text_v2/cases.mbt`, and
   `tests/text_v3/cases.mbt`, plus `tests/text_v4/cases.mbt`: CJK clusters and fallback, combining marks, emoji
   ZWJ sequences, shared bidi plans, bounded UBA embedding/override/isolate
   levels, level-based reordering, canonical bracket mirroring, BD16
   canonical-equivalent bracket pairing, Unicode 16 BN/LRM/RLM/ALM classes,
   line breaking, font fallback, COLR/CPAL layer masks, and bounded COLR v1
   gradient/transform paint, PaintColrGlyph reuse, and PaintComposite
   Porter-Duff modes 0..12. Compare cluster boundaries, caret positions,
   selection ranges, glyph runs, and rendered output.
3. **Input and IME.** Run the same text field, multiline field, and custom
   canvas editor through platform input methods on macOS, Windows, and Linux.
   Check preedit ranges, composition underlines, candidate placement, commit,
   cancel, blur, and caret movement.
4. **Accessibility.** Build the same semantic tree with buttons, checkboxes,
   text fields, sliders, lists, dialogs, and live regions. Verify roles, names,
   values, states, focus traversal, actions, and announcements in the target
   platform's accessibility inspector and with a real screen reader.
5. **Resource lifecycle.** Repeat image load/retry/dispose, retained-layer
   hit/miss/resize/dispose, shadow-cache budget, and repeated frame rendering.
   Record peak resident memory, allocations, cache hit rates, and stale-resource
   diagnostics.
6. **Platform route proof.** Run the same app on a physical macOS, Windows, and
   Linux desktop with the presentation route observed. A headless test does not
   establish a physical-desktop route.

### Correctness Gates

A paired runtime comparison is invalid unless both sides pass these gates:

- **Geometry gate:** expected pixels or an agreed reference diff for every
  fixed scene, with anti-aliasing tolerance predeclared.
- **Determinism gate:** repeated fresh instances produce identical output; a
  second render through the same instance remains pixel-stable.
- **Command gate:** unsupported commands are zero; omitted or substituted
  effects fail the comparison rather than being treated as a fast path.
- **Text gate:** every conformance case passes on both sides using the same
  fonts and locale inputs.
- **Input/IME gate:** composition and commit traces match the required behavior.
- **Accessibility gate:** semantic-tree inspection and real screen-reader runs
  pass; an API wrapper alone is insufficient.
- **Resource gate:** no leaked layers, images, textures, or stale completion
  callbacks after repeated cycles.

### Performance Methodology

- Use the same machine, CPU model, GPU model when applicable, operating system
  build, architecture, power mode, and background-load conditions. Different
  hardware is not a paired comparison.
- Build both sides in release mode with the same optimization intent. Record the
  exact compiler, framework commit/tag, build flags, and dependency versions.
- Use the same fixed scenes, input data, fonts, image assets, resolution, scale
  factor, warmup, sample count, and iterations per sample.
- Alternate or randomize the run order between the two frameworks to reduce
  thermal and ordering bias. Preserve raw samples; report median, p95, and
  dispersion, not one best run.
- Compare per-scene paired ratios only after correctness passes. Report the
  protocol, raw data, and any excluded run; never convert a single unpaired
  measurement into an absolute claim.
- Predeclare the practical-significance threshold before measuring. A result
  that does not clear both the correctness gate and the repeatable paired
  threshold remains `unknown`, not a ranked outcome.
- Treat startup, steady-state frame time, text shaping, image decode,
  compositing, memory, and input latency as separate scenarios. A measured
  result in one scenario does not generalize to another.

### Paired Sun vs Skia implementation (2026-12-27)

The CPU-raster scenario above is implemented lab-only in
[`benchmarks/paired/`](../benchmarks/paired/README.md):
`lab/run-paired.mjs` runs interleaved Sun (`tests/cpu_bench`) and Skia
(C++ raster adapter against a local `wzzc-dev/skia` prebuilt, never
downloaded) rounds, pools raw `frameMs` samples, recomputes median/p95
nearest-rank, and evaluates the ADR 0084 gate per scene. `lab/validate-paired.mjs`
is fail-closed: a missing Skia side yields `status: "skip"` with stage
diagnostics and `gate.status: "unmeasured"`, never a pass.
Observed on 2026-12-27 (Linux x86_64, Intel Xeon Gold 5218 @ 2.30 GHz,
power mode `balanced`, Sun `239973f`, Skia `dev-6d73578a36`, 1 round,
7 samples): gate **fail** — `rect` 2.17x, `rounded` 3.35x, `gradient`
1.56x, `text` 3.47x, `clip` 4.76x, `transform` 7.51x, `layer` 7.89x;
`shadow` 0.73x and `image` 1.08x pass. `presentMs` is null on both
sides (no window/swapchain in this CPU lab) and is reported separately.
A second independent run (Sun `d17df57`, harness/docs only; same host,
protocol, and Skia identity) repeats the failure on the same 7 scenes —
`rect` 2.06x, `rounded` 3.81x, `gradient` 1.81x, `text` 3.43x,
`clip` 4.56x, `transform` 5.32x, `layer` 5.13x; `shadow` 0.74x and
`image` 1.00x pass — with all 18 side-scene frame checksums identical
across runs (`benchmarks/paired/evidence/2026-12-27-repeat.md`).
Competitor adapters for Rune, MyGo, GPUI, and NSGo are recorded as
`unknown` with exact identities, blockers, and workload mappings in
[`benchmarks/paired/lab/competitors/competitor-adapters.json`](../benchmarks/paired/lab/competitors/competitor-adapters.json);
no Go/Rust toolchain was present on the observation host.

## Evidence Key

These IDs are the same IDs used by `competitive-matrix.json`. URLs marked
`repository` or `release` are first-party sources pinned to the observed tag or
commit where possible. Local entries include a repository-relative path, a
command, and a test or case name.

### MyGo

- `mygo-main` — `repository` — <https://github.com/egoist/mygo/commit/cb201aeca857ae8b5294f90bbc22bb197c1f89eb>
- `mygo-desktop` — `repository` — <https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/docs/getting-started.md>
- `mygo-mobile` — `repository` — <https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/docs/mobile/README.md>
- `mygo-web` — `repository` — <https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/docs/ui/browsers.md>
- `mygo-renderer` — `repository` — <https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/docs/ui/rendering.md>
- `mygo-text` — `repository` — <https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/docs/ui/text.md>
- `mygo-a11y` — `repository` — <https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/docs/ui/accessibility.md>
- `mygo-ime` — `repository` — <https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/docs/ui/text-input.md>
- `mygo-images` — `repository` — <https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/docs/ui/image.md>
- `mygo-layers` — `repository` — <https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/docs/ui/shaders.md>
- `mygo-release` — `release` — <https://github.com/egoist/mygo/releases/tag/v1.0.0-beta.14>

### NSGo

- `nsgo-platforms` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/README.md>
- `nsgo-gpu` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/docs/architecture/gpu.md>
- `nsgo-native-layers` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/docs/architecture/layers.md>
- `nsgo-text` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/docs/architecture/text.md>
- `nsgo-a11y` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/docs/architecture/accessibility.md>
- `nsgo-a11y-yaml` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/accessibility-capabilities.yaml>
- `nsgo-ime` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/docs/architecture/text.md>
- `nsgo-images` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/docs/architecture/images.md>
- `nsgo-api` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/docs/architecture/api-stability.md>
- `nsgo-release` — `release` — <https://github.com/nsgo-dev/nsgo/releases/tag/v0.7.0>

### CPUI

- `cpui-platforms` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/README.md>
- `cpui-browser` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/docs/design.md>
- `cpui-renderer` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/crates/cpui-render/README.md>
- `cpui-design` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/docs/design.md>
- `cpui-text` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/CHANGELOG.md>
- `cpui-a11y` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/CHANGELOG.md>
- `cpui-ime` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/CHANGELOG.md>
- `cpui-images` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/docs/guide.md>
- `cpui-offscreen` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/docs/guide.md>
- `cpui-layer-source` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/crates/cpui-render/src/draw/canvas/layer.rs>
- `cpui-api` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/docs/versioning.md>
- `cpui-release` — `release` — <https://github.com/DEEIX-AI/cpui/releases/tag/v0.4.0>

### GPUI

- `gpui-main` — `repository` — <https://github.com/zed-industries/gpui/commit/b3503fcd910f715554969a4750b737d0d81e1654>
- `gpui-platforms` — `repository` — <https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/README.md>
- `gpui-text` — `repository` — <https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/crates/gpui/src/text_system.rs>
- `gpui-a11y` — `repository` — <https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/docs/src/app/accessibility.md>
- `gpui-a11y-example` — `repository` — <https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/crates/gpui/examples/a11y.rs>
- `gpui-input` — `repository` — <https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/crates/gpui/src/input.rs>
- `gpui-images` — `repository` — <https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/crates/gpui/src/elements/image_cache.rs>
- `gpui-image-example` — `repository` — <https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/crates/gpui/examples/image_loading.rs>
- `gpui-scene` — `repository` — <https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/crates/gpui/src/scene.rs>; source tests `layers_are_drawn_in_paint_order` and `nested_layers_are_drawn_above_their_parents`
- `gpui-api` — `repository` — <https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/docs/src/reference/versioning.md>
- `gpui-crate-release` — `release` — <https://crates.io/crates/gpui/0.3.0>

### Rune

- `rune-repo` — `repository` — <https://github.com/anomalyco/rune>; default branch `dev`, Rust, MIT, not archived
- `rune-main` — `repository` — <https://github.com/anomalyco/rune/commit/86a741dd6a5555b234ee59ce659445e1140ee330>; observed `2026-12-27T09:02:49Z`
- `rune-license` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/LICENSE>
- `rune-readme` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/README.md>
- `rune-architecture` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/ARCHITECTURE.md>
- `rune-docs` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/crates/rune/README.md>
- `rune-ios` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/IOS.md>
- `rune-android` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/ANDROID.md>
- `rune-web` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/WEB.md>
- `rune-gpu-source` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/crates/rune-gpu/src/lib.rs>
- `rune-text-source` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/crates/rune-text/src/lib.rs>
- `rune-image-source` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/crates/rune-image/src/lib.rs>
- `rune-cargo` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/crates/rune/Cargo.toml>
- `rune-paint-source` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/crates/rune-paint/src/lib.rs>
- `rune-compose-source` — `repository` — <https://github.com/anomalyco/rune/blob/86a741dd6a5555b234ee59ce659445e1140ee330/crates/rune-host/src/compose.rs>
- `rune-release-status` — `release` — <https://api.github.com/repos/anomalyco/rune/releases> and <https://api.github.com/repos/anomalyco/rune/tags>; both APIs returned empty lists on 2026-12-27
- `rune-crates-ui` — `release` — <https://crates.io/api/v1/crates/rune-ui>; crates.io API returned HTTP 404 on 2026-12-27

### MoUI/Sun

- `sun-text-bidi-official-conformance` — `local` — `tests/text_bidi_conformance/main.mbt`; `moon run tests/text_bidi_conformance --target native`; test official Unicode 16 `BidiTest.txt` and `BidiCharacterTest.txt` fixture conformance; local double runs on 2027-01-02 over base `acc9bb467b2064b569204d518ddd2aa26f5c18e0` observed `BidiTest.txt` 770,241/770,241 and `BidiCharacterTest.txt` 91,707/91,707 with zero failures, checksum `62a9f7d6d67bd39e`, repeat-identical native stdout SHA-256 `66b9086c8602841149ee497a786cd1c5b6c77db8d58b13addb2ba3c03857ac3e`, and repeat-identical artifact files; DerivedBidiClass table 1,114,112/1,114,112 matched with zero mismatches across 1,239 ranges; 128 brackets, 428 mirrors, 32 merged BN ranges covering 4,016 codepoints; provenance SHA-256 `5d61f70f8b45144d398f41df0be2ab4b9c975a3422f733540da15c65d29ca190`; artifact report SHA-256 `e188fd5110ef3bbbeeb8180cca9ccbe476cb7e58bd3f45c49df089dee68f377d` and summary SHA-256 `0bd7544b292f58c4d53c544a81342e195d3803d2f7991d1727296e91e9c9cb75`; boundary `unicode-16-uax9-biditest-bidicharactertest-official-fixture-conformance-levels-reorder-base-class-not-multi-paragraph-not-l3-l4-graphics-not-full-text-parity`; not multi-paragraph P1-P3, unexercised overflow edges, L3/L4 glyph rendering, shaping/paragraph layout, COLR/emoji, host glyph identity, ICU/HarfBuzz parity, physical-desktop L3, timing, gate pass, promotion, or competitor parity
- `sun-a11y-linux-native-events` — `local` — `scripts/linux-atspi-native-events/linux-native-events-probe.mjs`; `node --test tests/linux_atspi_native_events_runner/validate-report.test.mjs` and `node scripts/linux-atspi-native-events/linux-native-events-probe.mjs --out artifacts/linux-atspi-native-events`, validated with `node scripts/linux-atspi-native-events/validate-report.mjs --report artifacts/linux-atspi-native-events/report.json --repeat artifacts/linux-atspi-native-events/repeat-report.json --summary artifacts/linux-atspi-native-events/summary.json`; focused tests `11/11`; local observation on 2027-01-01 attached Sun's checked-in Linux adapter through `LinuxAccessibilityHost::new()` to the shared pure-C host engine, published root/native-focus-button/native-status at revision 1, focused the enabled focusable button, announced `Sun native announcement ready` on the polite live-region status node, and disposed with zero retained nodes; a separate listener subscribed before probe actions received delivered `StateChanged` detail `focused` with state bitset `1124079872` including focused state at `/org/a11y/atspi/accessible/moui/2f46ec8fbd3e27d8` and `Announcement` with exact message `Sun native announcement ready` and polite `live=1` at `/org/a11y/atspi/accessible/moui/63407abb871381a1`, both `org.a11y.atspi.Event.Object` with signature `(siiva{sv})` and sender `:1.3` matching the probe-reported sender; callback errors and unexpected Sun events were empty, three unrelated signals (two `org.freedesktop.DBus` `NameOwnerChanged` at `/org/freedesktop/DBus`, one `org.a11y.atspi.Registry` `EventListenerDeregistered` from `:1.1` at `/org/a11y/atspi/registry`) were recorded only as provenance, cleanup removed the private runtime with zero leftover PIDs, and repeat identity held with canonical checksum `dd4d2c56adca8d4a`; boundary `xvfb-private-dbus-sun-linux-atspi-native-adapter-delivered-focus-state-and-announcement-events-not-screen-reader-not-inspector-not-physical-desktop-L3`; not OS keyboard focus, screen-reader delivery or certification, Accessibility Inspector/XCTest observation, physical-desktop L3, accessibility parity, accessibility promotion, timing, gate pass, superiority, release approval, or quiet-host evidence
- `sun-pr37-prerebase-head` — `repository` — <https://github.com/moui-mbt/moui_sun/commit/0c82cbd492edaf9e7bcb0fdbbcf0a4dbd75d01b3>; supports observed pre-rebase PR #37 code commit `0c82cbd492edaf9e7bcb0fdbbcf0a4dbd75d01b3`, based on then-`origin/main` `c576cfb9825f0cc7c89a1bb74370e77d465a2a3c` before PR #36 merged; CI run `50657952269` observed that pre-rebase head and the original evidence-docs commit followed it, but the run is not CI evidence for the combined rebased tree. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`, carrying final combined-tree evidence without overwriting merged PR #32/#34 evidence; historical merged baseline `f3d0b7506622a66a8ea6f0bdf5d1a69954c45c7f` remains recorded separately
- `sun-desktop-route` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the checked-in matrix is valid and covers the catalog exactly`; historical merged-main CI run `50534867927` at commit `f3d0b75` observed native core `1030/1030` on Linux (job `155929363786`), `1018/1018` on macOS (job `155929363850`), and `1018/1018` on Windows (job `155929363640`); historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed all six jobs pass, with native core `1030/1030` Linux (job `156314066959`) and `1018/1018` macOS (job `156314066970`) and Windows (job `156314066876`), plus bounded virtual-window proofs recorded separately on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`; native CI route evidence only, not physical-desktop L3
- `sun-mobile-gap` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown`; historical merged-main CI run `50534867927` at commit `f3d0b75` observed iOS job `155929363469` pass simulator proof (`6/6` host tests, checksum `2412021406753178770`, CoreText status `0`), Android job `155929363730` pass host `1024/1024`, GLES package `12/12` host-simulated, whitebox `7/7`, NDK compile/link both ABIs, and a verified `233966`-byte API-35 APK (SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`) while skipping emulator boot on inaccessible `/dev/kvm`, and HarmonyOS job `155929363667` pass host `9/9` twice while skipping OHOS build because `OHOS_NDK_HOME` is unset; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed iOS combined native `16/16` and capability validator `13/13` plus `SKIP: CoreSimulator has no available devices; install an iOS simulator runtime in Xcode`; Android host `1024/1024`, GLES package `12/12`, presentation white-box `11/11` host-simulated/compile-only, device-proof gate `9/9`, verified proof APK SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`, and `SKIP: /dev/kvm exists but is not readable/writable by runner; KVM acceleration is unavailable to this host user`; HarmonyOS host `9/9` twice plus `SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host (SKIP: no OHOS build observed)` on that pre-rebase tree only; PR #34 later merged as `363e6096d1412bf27e5889ae21bd4c1f6c88aacc` with final head `9a1df22e1ed1faa12677483b875ac92adae90c87` passing PR CI run `50604487556` and merged-main CI run `50606046050`, PR #36 merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` with final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passing PR CI run `50629631975` while merged-main CI run `50790605648` attempt 1 cancelled in macOS job `156739603226` and passed the other five jobs, PR #37 merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` with final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passing PR CI run `50794680033` and merged-main CI run `50950272739`, and PR #38 merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` with final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passing PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2; Android/HarmonyOS capability cells remain `unknown`, and the bounded iOS simulator mapping is recorded in `sun-ios-capabilities`
- `sun-ios-capabilities` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown`; historical pre-final PR #34 head `04670be17987e01455f2096e612402967f05bcf1` CI run `50600083489` (attempt 1 cancelled overall; iOS job `156132794316` passed) artifact `moui-sun-ios-proof` observed route proof checksum `2412021406753178770`, CoreText status `0`, combined native tests `16/16`, and two byte-identical 17-capability report launches on `iOS 26.2` runtime / `iPhone 16e` (`UDID 9BCEBB3C-0C28-41F3-AB47-A863C2F4A483`) at logical `48x32` / scale `2`, mapping 13 iOS cells `supported` and `Clip`, `TextShaping`, `EmojiText`, `AsyncImage` bounded `partial` under boundary `ios-simulator-cpu-coretext-not-physical-device-L3`; simulator CPU/CoreText/CALayer behavior only. PR #34 later merged as `363e6096d1412bf27e5889ae21bd4c1f6c88aacc` after final head `9a1df22e1ed1faa12677483b875ac92adae90c87` passed PR CI run `50604487556` and merged-main CI run `50606046050`, carrying the historical simulator artifact. The current checked-in mapping promotes only the bounded simulator CPU/CoreText `AsyncImage` cell to `supported` after the deterministic in-memory lifecycle gate passes the fresh exact-head CI run recorded in the change PR body, leaving `Clip`, `TextShaping`, and `EmojiText` partial; with Android/HarmonyOS cells `unknown`, physical-device L3/Metal/accessibility and real host async I/O unobserved
- `sun-web-scope` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown`; historical merged-main CI run `50534867927` Linux job `155929363786` observed wasm-gc core `813/813` and scene `2/2` tests; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed wasm-gc core `813/813` and scene `2/2` on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`; records that separate wasm-gc partial evidence lives in `wasmWebEvidence` while mobile wasm hosts stay unknown and Android/HarmonyOS capability cells stay `unknown`
- `sun-browser-smoke` — `local` — `scripts/run-wasm-browser-smoke.mjs`; `node scripts/run-wasm-browser-smoke.mjs`; CI step `Run wasm-gc real-browser Canvas2D smoke`; historical merged-main CI run `50534867927` Linux job `155929363786` artifact `moui-sun-wasm-browser-evidence` observed headless Google Chrome `158.0.8127.88` pass with `putImageData`/`getImageData`, checksum `2412021406753178770` over `6144` pixels / `24576` bytes, and byte-identical repeats; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed browser validator `11/11`, smoke runner `4/4`, Chrome `158.0.8127.88`, checksum `2412021406753178770`, and two byte-identical runs on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`; boundary `real-browser-canvas2d-dom-not-webgpu`
- `sun-webgpu-probe` — `local` — `tests/wasm_webgpu_probe/evidence/2026-12-30-run1.json` and `tests/wasm_webgpu_probe/evidence/2026-12-30-run2.json`; `node scripts/run-wasm-webgpu-probe.mjs` with temporary `PATH` symlink `chrome` to Playwright Google Chrome for Testing `161.0.8219.4`; test `accepts both checked-in Chromium 161 repeat reports with pinned passed evidence`; two bounded local runs on 2026-12-30 observed fallback SwiftShader adapter (vendor `google`, architecture `swiftshader`, two-run repeat-identical adapter/device/shader/render/readback evidence), byte-identical `GPUQueue.writeBuffer` checksum `2096891117326275824`, compiled shader and created render pipeline, and 4x4 all-red offscreen readback checksum `16824045258827521797`; reports match except `generatedAt` and `browser.remoteDebuggingPort`; boundary `webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`; browser-platform capability observation on headless software Chromium (SwiftShader/Vulkan) on this shared, busy host only, not hardware GPU, physical-browser L3, presentMs, paired performance, gate pass, capability promotion, or full Sun WebGPU rendering/presentation
- `sun-webgpu-presentation-probe` — `local` — `tests/wasm_webgpu_presentation_probe/evidence/2026-12-31-run1.md`, `2026-12-31-run2.md`, and `2026-12-31-repeat.md`; `node scripts/run-wasm-webgpu-presentation-probe.mjs` with temporary `PATH` symlink `chrome` to Playwright Google Chrome for Testing `161.0.8219.4`, validated with `tools/validate-wasm-webgpu-presentation-report.mjs` and `--repeat`; test `accepts passed, honest unavailable, and skipped evidence forms and rejects fabricated presentation claims`; two bounded local runs on 2026-12-31 against verified base `e385c03806efa15ee46fa81dde50d554b3d20554` (reports generated `2026-12-30T17:41:37.708Z` and `2026-12-30T17:42:03.872Z`) observed the real DOM Canvas2D wasm smoke supplying the Sun CPU-rendered 96x64 frame (6144 pixels / 24576 unpadded bytes, 384-byte source rows), a fallback SwiftShader adapter, real device/queue, 384->512 padded `writeTexture` upload (128 padding bytes/row, 32768 padded bytes), compiled WGSL `textureLoad` fullscreen-quad module (0 errors, `vertex_main`/`fragment_main`) and created render pipeline, one executed render pass and draw into an offscreen `rgba8unorm` target (usage 17), one copy (`bytesPerRow` 512, `rowsPerImage` 64, 32768-byte readback buffer usage 9), mapped readback stripped to 24576 bytes with checksum `2412021406753178770` byte-identical to the Sun CPU frame, and counters of one upload/shader module/pipeline/render pass/draw call/copy/submitted command buffer; reports match except `generatedAt` and `browser.remoteDebuggingPort`; boundary `webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`; bounded WebGPU presentation/readback of the Sun CPU frame on headless software Chromium (SwiftShader/Vulkan) on this shared, busy host only, not a production Sun WebGPU renderer or host surface, GPU geometry rasterization, hardware GPU, physical-browser L3, quiet-host timing, gate pass, parity, capability promotion, or ranking evidence
- `sun-backend` — `local` — `moui_sun_renderer/backend/selector_test.mbt`; `moon test moui_sun_renderer/backend --target native`; test `macOS with a compatible native surface selects Metal`; supports backend policy behind `sun-raster` (macOS Metal; Linux Vulkan/GLES; Windows D3D12 > Vulkan > GLES; CPU fallback). Fresh PR CI run `53075719699` at implementation head `60653ca328815d0311c0c5449e091a26b7d8303f` (Windows job `164353507489`, artifact `18375187807`, 17004 bytes) observed D3D12 package `26/26`, D3D12 smoke `2/2`, and all 19 shared fixtures repeat-identically on WARP `Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`, feature level `11.0`) under `offscreen-warp-not-physical-desktop-L3`, including the five stroke fixtures whose checksums and non-clear counts exactly matched recorded Vulkan and GLES values. Historical merged-main CI run `50534867927` at commit `f3d0b75` observed GPU proof contract `4/4`, Linux GLES package `7/7` and smoke pass on Mesa `25.2.8-0ubuntu0.24.04.5` with legacy checksum `13094778244054615789` and 16 repeat-identical features, Windows D3D12 package `12/12` and WARP smoke pass with legacy checksum `17774717492367158877` and 11 accepted shared scenes repeat-identical matching GLES; Linux Vulkan smoke skipped with no usable physical device and Windows Vulkan/GLES runtime probes emitted exact loader SKIPs (`SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`, `SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`, `SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`, `SKIP: MoUI GLES proof skipped: GLES loader not found`). Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed GPU proof contract `4/4`, Linux Vulkan package `13/13` and offscreen smoke pass on llvmpipe with legacy checksum `6107042109939097997` and 16 repeat-identical features, Linux GLES package `11/11` and offscreen smoke pass with legacy checksum `13094778244054615789` and 16 repeat-identical features, Windows Vulkan package `13/13`, GLES shim package `11/11`, D3D12 package `16/16`, D3D12 smoke `2/2` with WARP legacy checksum `17774717492367158877`, 11 accepted shared scenes repeat-identical matching GLES, and five strokes `gate-rejected-cpu-fallback` on that pre-rebase tree only; virtual-window presentation is cited separately. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. GPU coverage remains partial offscreen and virtual-window evidence, not physical-desktop L3 or physical GPU hardware
- `sun-gpu-presentation-contract` — `local` — `moui_sun_renderer/gpu_presentation/presentation_wbtest.mbt`; `moon test moui_sun_renderer/gpu_presentation --target native`; test `host mock presenter observes exact acquire render readback present resize dispose order`; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed `11/11` presentation contract/report tests on Linux job `156314066959` and Windows job `156314066876` on that pre-rebase tree only; covers typed loader-missing, ICD-missing, surface-unavailable, swapchain-unsupported, present-failed, acquire-timeout, resize-needed, readback-failed, init-failed, and invalid-target errors, deterministic report serialization and boundaries, exact acquire/render/readback/present/resize/dispose ordering, and one-shot permanent CPU fallback without per-frame GPU retry; deterministic host-mock evidence only, not GPU runtime; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-gpu-presentation-validator` — `local` — `scripts/gpu-presentation-report.test.mjs`; `node --test scripts/gpu-presentation-report.test.mjs`; test `validator accepts passed reports for all three backends and virtual boundaries`; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` observed `8/8` on that pre-rebase tree only; enforces deterministic report schema field order, `passed`/`skipped`/`compile-only`/`incomplete` statuses, allowed virtual/unavailable/compile-only boundaries, driver/font/window metadata, frames/readback/repeat checksum parity, fallback counters, explicit SKIP/failure reasons, and rejection of fabricated physical-desktop L3 or physical GPU hardware claims; deterministic schema/parser evidence only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-gpu-presentation-linux-proof` — `local` — `scripts/run-gpu-presentation-linux.mjs`; `node scripts/run-gpu-presentation-linux.mjs --backend vulkan` and `node scripts/run-gpu-presentation-linux.mjs --backend gles`; CI steps `Run Vulkan native-window presentation proof twice under Xvfb` and `Run GLES native-window presentation proof twice under Xvfb`; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` observed both pass twice byte-identically under Xvfb `:99` screen `320x240x24` on that pre-rebase tree only. Vulkan reported driver `llvmpipe`, driver version `104865800`, adapter `llvmpipe (LLVM 20.1.2, 256 bits)`, adapter kind `cpu-software-rasterizer`, API `Vulkan 1.4.318`, window `x11-window`, format `bgra8-unorm-swizzle-rgba8`, 4 presented frames, readback/repeat checksum `6107042109939097997`, resize `40x24` checksum `16119681303077079437`, zero fallback events, canonical report SHA-256 `10f8d99a6f8c1a36219f099ebac66a7fc6cd2f0e83a54fd29ed1b0b623106381`; GLES reported driver `llvmpipe`, driver version `OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, adapter `llvmpipe (LLVM 20.1.2, 256 bits)`, API `GLES 2.0 / EGL 1.5`, window `x11-egl-window`, format `egl-window-rgba8`, 4 frames, same checksums and resize counters, zero fallback events, canonical report SHA-256 `b73a2fcbe2e7835340174f1d31582e895a94e7df2e9c0ec66ece9d8b521253e8`; boundary `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`; virtual-window behavior evidence only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-gpu-presentation-windows-proof` — `local` — `scripts/run-gpu-presentation-windows.mjs`; `node scripts/run-gpu-presentation-windows.mjs`; CI step `Run D3D12 hidden-HWND presentation proof twice`; historical pre-rebase PR #37 CI run `50657952269` Windows job `156314066876` at code commit `0c82cbd` on old base `c576cfb` observed the hidden Win32 HWND + DXGI `CreateSwapChainForHwnd` route pass twice byte-identically under `hidden-hwnd-warp-not-physical-desktop-L3` on that pre-rebase tree only: driver `warp`, driver version `DXGI adapter vendor=0x1414 device=0x008c; feature level 11_0`, adapter `Microsoft Basic Render Driver`, API `Direct3D 12 feature level 11_0`, window `hidden-win32-hwnd`, format `dxgi-bgra8-unorm`, 4 presented frames, readback/repeat checksum `6107042109939097997`, resize `40x24` checksum `16119681303077079437`, zero fallback events, canonical report SHA-256 `00c4dd84a4a322ed2790d530cb222bf1501bbcc7c95752f92c91d0eafde1bd7b`; hidden-HWND WARP virtual/headless behavior evidence only, with compile-only or unavailable SKIP when swapchain/Present support is absent; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-macos-metal-stroke-proof` — `local` — `scripts/run-macos-metal-stroke-proof.mjs`; `node scripts/run-macos-metal-stroke-proof.mjs`; test `Run macOS Metal shared-stroke offscreen proof twice`; PR #170 CI run `53096454506` at implementation head `a59535fef7e52e6f6053ff89eecba12d914f117b` over fresh base `acc9bb467b2064b569204d518ddd2aa26f5c18e0` reached terminal success for all six jobs; macOS job `164419431992` passed the existing Metal tests/smokes, the new Metal shared-stroke proof step, and artifact upload, while Linux job `164419432038` passed Node validator tests `16/16`; the internal Metal offscreen path rendered all five shared stroke fixtures twice with zero probe mismatches, positive non-clear pixels, `probe_count=4`, byte-identical repeat pixels, equal repeat FNV-1a64 checksums, identical fresh-run feature lines, report status `passed`, both exits `0`, signal null, and timed out false: `stroke_rect` `816` / `2479298538802297477`, `stroke_rounded_rect` `664` / `17467140342602808685`, `stroke_rounded_rect_brush_solid` `832` / `9000933066968507829`, `stroke_rounded_rect_brush_linear` `832` / `11052276977107967181`, and `stroke_rounded_rect_brush_radial` `520` / `8584552081798433317`; downloaded `moui-sun-macos-metal-stroke-evidence` artifact ID `18384247376` matched API size `2359` bytes and digest `sha256:0cfd2a74c90b158f651e03917c9244ca35a5d5c8f07131d613b1672d9562b2cf` and contained `report.json`, `run1.log`, and `run2.log`; the Android job succeeded while its managed-emulator device proof emitted an honest SKIP after the software-TCG emulator did not reach `sys.boot_completed=1` within `900s`; boundary `macos-hosted-runner-metal-offscreen-stroke-proof-not-physical-hardware-not-physical-desktop-L3`; Metal stroke lowering is an inside-only SDF ring, so observed checksums are recorded only and are not compared with Vulkan/GLES/D3D12 tessellation checksums; virtualized hosted-runner offscreen evidence only, not physical GPU hardware, physical-desktop L3, window presentation, presentMs/timing, physical hardware identity, full stroke parity, cross-driver byte equality, competitor parity or superiority, ADR 0084 gate pass, or promotion
- `sun-gpu-transformed-image` — `local` — `moui_sun_renderer/gpu_proof_contract/fixtures.mbt`; `node scripts/run-vulkan-smoke.mjs` and `EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 node scripts/run-gles-smoke.mjs`; test `draw_image_transform renders twice byte-identically with exact quadrant probes, image/slot/probe counters, and equal FNV-1a64 checksums`; fresh local Linux llvmpipe runs on 2027-01-01 observed 512 non-clear pixels, counters `1/1/5`, exact red `(28,18)`, green `(28,26)`, blue `(12,18)`, yellow `(12,26)`, and clear outside `(40,18)` probes, repeat-identical pixels, and FNV-1a64 checksum `17444585789374368037` on Vulkan (21 features) and GLES (20 features), with wrapper report SHA-256 `4c2a66cbdf251f40dafdf253a70581f71b6ff9ce65087e14eaec7784cd1276d3` and `48de7138dee4692ac177475a55f32d7a20b57a13cc3b135a7f5590f588a6fb1e`; boundaries `offscreen-vulkan-proof-not-physical-desktop-L3` and `offscreen-gles-not-physical-desktop-L3`; bounded one-image affine fixture only, not D3D12 acceptance, broader transformed-texture parity, full image/GPU parity, hardware GPU, physical-desktop L3, `presentMs`, competitor parity, ADR 0084 gate pass, or release approval
- `sun-gpu-offscreen-soak` — `local` — `tools/soak/evidence/2027-01-01-bounded-gpu-offscreen-soak/report.json`; exact lab command `SOAK_REVISION=7695f50860a5a2d1efc6fbba4b71767d993defb7 SOAK_BUILD=moon-native-lab node tools/soak/run.mjs --config tools/soak/evidence/2027-01-01-bounded-gpu-offscreen-soak/config.json --out artifacts/soak-gpu-offscreen -- moon run tools/soak/gpu-workload --target native -- --duration-seconds 1800`; validator `node tools/soak/validate.mjs --expect-mode bounded-soak tools/soak/evidence/2027-01-01-bounded-gpu-offscreen-soak/report.json`; tests `node --test tools/soak/gpu-offscreen.test.mjs tools/soak/run.test.mjs tools/soak/validate.test.mjs tools/soak/bounded-soak.test.mjs` and `moon test tools/soak/gpu-workload --target native`; one bounded real-process observation on shared host `ubunutu2404/linux/x64` at revision `7695f50860a5a2d1efc6fbba4b71767d993defb7` observed real public offscreen Vulkan renders on software adapter `llvmpipe (LLVM 20.1.2, 256 bits)` (driver `104865800`, API `1.4.318`, device type `cpu`) for `1800.582` seconds (1800 requested), exit `0`, `18851` rendered frames, `1721` RSS samples, zero crash events, repeat-matching FNV-1a64 checksum `2802790257287744407`, `framesPresented=0`, `presentationObserved=false`, frameMs median/p95 `89.973`/`98.861` ms under `offscreen-context-create-render-readback-release` scope, RSS first `71323648`/last `360534016`/growth `289210368` bytes, and `windowAssessment.verdict=covered`; boundary `lab-only-real-process-bounded-gpu-offscreen-soak-not-72h-not-hardware-GPU-not-physical-desktop-L3`; busy shared-host disclosure includes `census.exe` at `99.9%` CPU before/during/after, four defunct `qemu-system-x86` rows throughout, five sibling-worktree `moonc` link-core processes at `100%`–`102%` CPU during, the expected workload at `134%` during, and Orca/Magpie/Codex/esbuild throughout. Only `crash-termination`, `frame-timing`, and `memory-growth` are observed; dropped/failed present, GPU device loss, CPU fallback, real-window presentation, physical GPU, physical-desktop L3, `presentMs`, 72-hour stability, quiet-host timing, paired timing, ADR 0084 gate pass, competitor parity/superiority, performance or capability promotion, and release approval are unknown or unclaimed
- `sun-text-catalog` — `local` — `tools/capabilities/capabilities_test.mbt`; `moon test tools/capabilities --target native`; test `sun capability catalog is complete and uses the owned labels`; historical merged-main CI run `50534867927` Linux job `155929363786` observed it pass `3/3`; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` re-observed `3/3` on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-text-conformance` — `local` — `tests/text_conformance/cases.mbt`; `moon run tests/text_conformance --target native -- --out artifacts/text-conformance`; cases `cjk.clusters.mixed_scripts`, `bidi.visual.latin_hebrew`, `emoji.zwj.cluster`; historical merged-main CI run `50534867927` Linux job `155929363786` observed `30/30` with report and summary byte-identical across two runs; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` re-observed `30/30` with byte-identical reports and summaries across two runs on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-text-v2` — `local` — `tests/text_v2/cases.mbt`; `moon run tests/text_v2 --target native -- --out artifacts/text-v2`; cases `bidi.rtl_base.multiple_runs`, `bidi.brackets.display_mirroring`, `color.model.colr_v0_cpal_v1`, `renderer.color.pixels_alpha`, `renderer.pixels.byte_stable`; historical merged-main CI run `50534867927` Linux job `155929363786` observed `19/19` with byte-identical reports across two runs; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` re-observed `19/19` with byte-identical reports and summaries on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-text-v3` — `local` — `tests/text_v3/cases.mbt`; `moon run tests/text_v3 --target native -- --out artifacts/text-v3`; cases `uba.isolate.nested`, `uba.reorder.level_sample`, `bidi.brackets.nested_canonical`, `color.v1.linear_gradient`, `color.v1.malformed_fallback`; historical merged-main CI run `50534867927` Linux job `155929363786` observed `23/23` with byte-identical reports across two runs; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` re-observed `23/23` with byte-identical reports and summaries on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-text-v4` — `local` — `tests/text_v4/cases.mbt`; `moon run tests/text_v4 --target native -- --out artifacts/text-v4`; cases `color.v4.colr_glyph.reuse`, `color.v4.porter_duff.mode00`, `color.v4.porter_duff.mode01`, `color.v4.porter_duff.mode02`, `color.v4.porter_duff.mode03`, `color.v4.porter_duff.mode04`, `color.v4.porter_duff.mode05`, `color.v4.porter_duff.mode06`, `color.v4.porter_duff.mode07`, `color.v4.porter_duff.mode08`, `color.v4.porter_duff.mode09`, `color.v4.porter_duff.mode10`, `color.v4.porter_duff.mode11`, `color.v4.porter_duff.mode12`, `color.v4.layers.src_out`, `color.v4.composite.clip_transform`, `color.v4.colr_glyph.composite_component`, `color.v4.unsupported.mode13`, `color.v4.unsupported.mode27`, `color.v4.repeatability`; fresh-base local double runs on 2027-01-01 at base `acc9bb467b2064b569204d518ddd2aa26f5c18e0` with implementation/test commit `f24351c` and CI wiring `5913e2f` observed `26/26` with byte-identical report and summary (report SHA-256 `01f491635eba719be55a2427981a2a0bbd3ac9e68b67ba4a738dd250cf2272fd`, summary `e6898af734672f904ee4c35744b642007bcb26351c43a93e331492aede739594`); exact-head Linux CI run `53052471398` Linux job `164277911476` completed `success` with artifact `moui-sun-text-v4-evidence`; bounded generated-fixture CPU evidence only, no full COLR v1, modes 13..27 color blend, GPU color text, real-font ink, or full color-emoji claim
- `sun-text-v3-bd16` — `local` — `tests/text_v3/cases.mbt`; `moon run tests/text_v3 --target native -- --out artifacts/text-v3`; cases `bidi.brackets.canonical_equiv_open_2329_close_3009`, `bidi.brackets.canonical_equiv_open_3008_close_232a`, `bidi.brackets.bd16_stack_limit_63`; fresh local double runs on 2027-01-01 over base `acc9bb467b2064b569204d518ddd2aa26f5c18e0` observed `30/30` (22 bidi, 8 color) with byte-identical reports and summaries, text-v3 report SHA-256 `0882024643f205d578acff3cf813ab74772d7bd2648b519872a17b3ea52189f8` (14008 bytes) and summary SHA-256 `3418e2d70185423336e6b6ecb353261c8b904ef22104cdb098a87df314a52b0b` (12337 bytes). Both canonical cross-pair fixtures resolve the bracket pair in the discriminating N0 context but already pass on the pre-change base because normalization and normalized close matching existed at `acc9bb4`; the overflow fixture is newly discriminating and fails on the pre-change base, showing that 63 stacked openings remain allowed while the 64th aborts BD16 and clears an earlier pair. Boundary `bounded-uax9-cpu-deterministic-fixtures-not-full-uba-not-shaping-parity`
- `sun-ime-core` — `local` — `tests/ime_proof/main.mbt`; `moon run tests/ime_proof --target native -- --out artifacts/ime`; checks `start-update-commit`, `cancel-selection`, `consecutive-compositions`, `empty-preedit`, `caret-around-preedit`, `grapheme-and-bidi`, `anchor`, `errors-and-limits`, `serialization-and-diff`; historical pre-final PR #36 CI run `50618941578` attempt 2 at code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3` observed `9/9` checks twice per desktop job with byte-identical reports (SHA-256 `324dc6ee6ab287d040f0cba69c0ed3a4b0644f84c6895cce3696d583de447d12`) under boundary `portable-ime-core-deterministic-not-platform-runtime-observation`; PR #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975`, with merged-main CI run `50790605648` attempt 1 cancelled in macOS job `156739603226` while the other five jobs passed; this run records the historical pre-final tree only
- `sun-ime-hosts` — `local` — `tests/ime_hosts_proof/main.mbt`; `moon run tests/ime_hosts_proof --target native -- --out artifacts/ime-hosts`; test `macOS, Windows, and Linux deterministic host seams share the bridge contract`; historical pre-final PR #36 CI run `50618941578` attempt 2 at code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3` observed focused MoonBit tests `20/20`, pure-C host-engine checks `127/127`, and `48/48` seam checks twice across 3 platforms with byte-identical reports (SHA-256 `d78b611b18b5eff8e8a67e0321255a7f61de1525d8487bfe57825433d9b3d760`) under boundary `deterministic-host-engine-seam-not-native-ime-runtime-or-physical-desktop-L3` on that pre-final tree only; PR #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975` (merged-main CI run `50790605648` attempt 1 cancelled in macOS job `156739603226`, other five jobs passed)
- `sun-ime-desktop-routes` — `local` — `scripts/ime-desktop/build.sh`; `bash scripts/ime-desktop/build.sh`; test `desktop IME bridge build/link routes emit explicit SKIP when OS SDKs or runtime prerequisites are unavailable`; historical pre-final PR #36 CI run `50618941578` attempt 2 at code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3` observed all three desktop bridge build/link routes passing (macOS AppKit `NSTextInputClient`, Windows IMM32/WndProc, Linux GTK IM context), pure-C host-engine `127/127`, and Node IME validator/runner tests `18/18` on that pre-final tree only; runtime probes explicitly skipped under `native-api-probe-only-not-input-method-session-composition-or-candidate-ui-rendering-or-physical-desktop-L3`, and compile/link plus seams are not runtime composition observations; PR #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975` (merged-main CI run `50790605648` attempt 1 cancelled in macOS job `156739603226`, other five jobs passed)
- `sun-ime-macos-smoke` — `local` — `tests/macos_sun_ime_smoke/main.mbt`; `node scripts/ime-desktop/run-macos-smoke.mjs`; test `required AppKit NSTextInputClient markers and composition visual marker`; historical pre-final PR #36 CI run `50618941578` attempt 2 macOS job `156195088591` at code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3` observed exit 0, required AppKit markers, and the composition visual marker under boundary `behavior-evidence-not-physical-desktop-L3` with `compositionVisualObserved`, `nativeImeSmokeObserved`, and `imeCompositionObserved` true while `candidateUiRenderingObserved` and `physicalDesktopL3Observed` remain false on that pre-final tree only; PR #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975` (merged-main CI run `50790605648` attempt 1 cancelled in macOS job `156739603226`, other five jobs passed)
- `sun-ime-ios-bridge` — `local` — `scripts/ime-ios/validate-report.mjs`; `node --test scripts/ime-ios/validate-report.test.mjs scripts/ime-ios/run-simulator-evidence.test.mjs`; test `strict fail-closed validation and collection of two independent iOS simulator UITextInput IME reports`; fresh-base branch `wzzc-dev/ios-uikit-ime-bridge-acc9bb4` at code head `0629b3e886f60a9d073a2ff1ee96a6db98083f90` passed exact-head CI run `53208989464` iOS job `164773307114`, artifact `moui-sun-ios-ime-evidence` ID `18429497990`, with validator/runner tests `44/44`, preserved MoonBit proof tests `29/29`, iOS/host-engine/IME-host tests `17/17`, and two launch reports status `0` on CoreSimulator iOS 26.2 runtime `com.apple.CoreSimulator.SimRuntime.iOS-26-2` / iPhone 16e UDID `9BCEBB3C-0C28-41F3-AB47-A863C2F4A483`; reports repeat identically with observation checksum `fnv1a64:404225164164305194`, repeat digest `fnv1a64:15118638128340577010`, raw/finalized SHA-256 `765e9697508b9a62a01941c5534ee746117bdda922e555f17f785f60f9b02e36`, and canonical SHA-256 `67d3842e7d5391597dbda05fde19268be1aca2ae43c0461afe73094818720818`; observed in-process preedit `ni`/`nihao` and `yo` cancel through `unmarkText`, commit `hello nihao` through `insertText:`, marked/selected-range queries, final revision `9`, caret/selection `11`/`[11,11]`, empty final preedit, shared host engine `ios-4`, mapped callback counts, and `UITextInput.firstRectForCharacterRange` local `[10,20,40,18]` / screen `[110,70,40,18]` anchor on surface `[100,50,720]`; cleanup recorded zero callback errors, zero retained/disposed handles, adapter created/disposed, bridge attached/detached, registry removed, bridge disposed, and candidate UI rendered false under declared boundary `ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3`, with honest skip boundary `ios-uikit-text-input-ime-runtime-not-observed-on-host`; bounded hosted-simulator in-process protocol composition only, not system keyboard/external IME delivery, candidate-window UI, VoiceOver, OS keyboard focus, physical-device L3, timing, ADR 0084 gate pass, competitor parity/superiority, hardware GPU, quiet host, full mobile input parity, or release approval
- `sun-text-shaping-contract` — `local` — `tests/text_shaping/text_shaping_test.mbt`; `moon test moui_sun/text/shaping moui_sun/text/shaping/linux moui_sun/text/shaping/macos moui_sun/text/shaping/windows tests/text_shaping --target native`; test `text shaping runner yields deterministic passing scripted cases`; historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` attempt 2 observed the contract/wrapper step pass on Linux job `156671902800`, macOS job `156671848115`, and Windows job `156671946802`, with 16/16 scripted cases and explicit `runtimeObserved=false`/`backend=scripted-fixture` on that pre-final tree only; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2
- `sun-text-shaping-scripted` — `local` — `tests/text_shaping/main.mbt`; `moon run tests/text_shaping --target native -- --out artifacts/text-shaping-scripted`; test `text shaping report and summary are repeat-identical`; historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` attempt 2 observed 16/16 cases, 21 glyphs, 18 advances, report/summary byte-identical across repeats on all desktop jobs, report checksum `c123a6254e779b9df280c23c8befa537faf3e94bf3cdc4f810ef6a88eb15f5d7`, report SHA-256 `8726efdcd25555f449582a26d441d91fa5fb26b55b7557ff28d4a030071b8d0b`, summary SHA-256 `b964f81084b3226afc6726b2db946c6e63019424fe118233c38d1f8719cebc62` on that pre-final tree only; boundary `scripted-contract-fixtures`; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2
- `sun-text-shaping-linux` — `local` — `scripts/text-shaping/build-linux.sh`; `bash scripts/text-shaping/build-linux.sh`; historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` attempt 2 Linux job `156671902800` artifact `moui-sun-linux-text-shaping-evidence` observed HarfBuzz `8.3.0` on Linux `7.0.0-1020-azure`, 7 cases, 13 glyphs, 11 advances, 0 skipped, repeat byte-identical, report checksum `1063fa411b757055439089104db0d6eb30db2e0046dc59df515df702f8a8802b`, report SHA-256 `90d2819fa9cf569e6a5d99ea999ac21b094bd6e463d0053d1fc592d10e7a5213`, and observed DejaVuSans.ttf/NotoSansDevanagari-Regular.ttf SHA-256 metadata on that pre-final tree only; boundary `host-local-system-font-runtime-observation; not cross-platform identical glyph ids and not physical-desktop L3`; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2
- `sun-text-shaping-macos` — `local` — `scripts/text-shaping/build-macos.sh`; `bash scripts/text-shaping/build-macos.sh`; historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` attempt 2 macOS job `156671848115` artifact `moui-sun-macos-text-shaping-evidence` observed CoreText system framework on macOS `26.7.3`, 7 cases, 13 glyphs, 12 advances, 0 skipped, repeat byte-identical, report checksum `7f184861903a016291028d22b1f0f33cc799de7c7d9d604dfdbd3dc04205f6f9`, report SHA-256 `50f87f6bf3676fd73580f189d2d5fa97680594a4f7107a4d25a52ff90dbd38c7`, and observed Helvetica/GeezaPro/ITFDevanagari font SHA-256 metadata on that pre-final tree only; boundary `host-local-system-font-runtime-observation; not cross-platform identical glyph ids and not physical-desktop L3`; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2
- `sun-text-shaping-windows` — `local` — `scripts/text-shaping/build-windows.ps1`; `pwsh -NoProfile -File scripts/text-shaping/build-windows.ps1`; historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` attempt 2 Windows job `156671946802` artifact `moui-sun-windows-text-shaping-evidence` observed DirectWrite DLL `6.2.20348.6016` on Windows NT `10.0.20348.0`, 7 cases, 15 glyphs, 13 advances, 0 skipped, repeat byte-identical, report checksum `717556c58bb115422a893b9792a936d895d62c7990778b7eb6334a737a0fa1aa`, report SHA-256 `34743494de9aa2a850e2ebb13296a17ca5b89f37e78a59b9f22475023a823b05`, and observed calibri/segoeui/Nirmala font SHA-256 metadata on that pre-final tree only; boundary `host-local-system-font-runtime-observation; not cross-platform identical glyph ids and not physical-desktop L3`; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2
- `sun-ime-smoke` — `local` — `tests/macos_sun_ime_smoke/main.mbt`; `moon run tests/macos_sun_ime_smoke --target native`; smoke `native_ime_runtime_smoke=true`; historical merged-main CI run `50534867927` macOS job `155929363850` observed it pass with exit 0 and `NSTextInputClient` markers under boundary `behavior-evidence-not-physical-desktop-L3`; historical pre-rebase PR #37 CI run `50657952269` macOS job `156314066970` at code commit `0c82cbd` on old base `c576cfb` re-observed `macos_sun_ime_smoke: passed` with exit 0 on that pre-rebase tree only, but that run predates PR #36's portable IME suite and is not cross-platform IME evidence; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-android-ime-inputconnection` — `local` — `scripts/ime-android/validate-report.mjs`; `node --test scripts/ime-android/ime-proof.test.mjs`; test `Android InputConnection/EditorInfo portable fallback, shared host-engine Android mapping, deterministic seam, range/buffer and stale-revision validation, cleanup, and fail-closed two-run validator/schema fixtures without Android runtime`; local Linux deterministic checks only; Android runtime and managed-emulator composition are hosted managed-emulator CI evidence under boundary `android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3` or fail closed to honest skip boundary `android-inputconnection-ime-runtime-not-observed-on-host`; no Android runtime, system keyboard/external IME delivery, candidate-window UI, physical-device/emulator hardware-GPU, timing, gate pass, competitive ranking, or full mobile parity is claimed
- `sun-images` — `local` — `moui_sun_renderer/renderer_image_codec_test.mbt`; `moon test moui_sun_renderer --target native`; test `sun renderer decodes jpeg data uri and local files`; historical merged-main CI run `50534867927` Linux job `155929363786` observed provider `186/186` pass; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed provider `186/186` on Linux job `156314066959`, Windows job `156314066876`, and macOS job `156314066970` on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-layers` — `local` — `moui_sun_renderer/renderer_test.mbt`; `moon test moui_sun_renderer --target native`; test `sun renderer nested layers with opacity compositing`; historical merged-main CI run `50534867927` observed native core pass across Linux (job `155929363786`), macOS (job `155929363850`), and Windows (job `155929363640`); historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed native core `1030/1030` Linux and `1018/1018` macOS/Windows on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-golden` — `local` — `tests/golden/golden_test.mbt`; `moon test tests/golden --target native`; test `golden scenes match the checked-in pixel baselines`; historical merged-main CI run `50534867927` observed `4/4` on Linux, macOS, and Windows desktop jobs; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed `4/4` on Linux job `156314066959`, macOS job `156314066970`, and Windows job `156314066876` on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-a11y-core` — `local` — `tests/accessibility/accessibility_test.mbt`; `moon test tests/accessibility --target native`; tests `role catalog labels every bounded role and exposes default actions`, `builder enforces depth, children, text, bounds, and focus limits`, `all semantic actions dispatch and every action has a stable label`, `structural diff reports added, updated, removed, reordered, and focus changes`; local run observed `12/12` and historical merged-main CI run `50534867927` Linux core package run observed `1030/1030` including the package; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed core `1030/1030` Linux and `1018/1018` macOS/Windows including the package on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-a11y-proof` — `local` — `tests/accessibility_proof/main.mbt`; `moon run tests/accessibility_proof --target native -- --out artifacts/accessibility`; checks `tree-preorder`, `focus-order`, `focus-next-wrap`, `focus-previous-wrap`, `hit-test-deepest`, `press-action`, `set-value-action`, `live-region-announcement`, `diff-kinds`; historical merged-main CI run `50534867927` Linux job `155929363786` observed `9/9` checks twice with byte-identical reports; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed `9/9` twice on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-a11y-hosts` — `local` — `tests/accessibility_hosts/accessibility_hosts_test.mbt`; `moon test moui_sun_renderer/accessibility/host_engine moui_sun_renderer/accessibility/macos moui_sun_renderer/accessibility/windows moui_sun_renderer/accessibility/linux moui_sun_renderer/accessibility/ios moui_sun_renderer/accessibility/android tests/accessibility_hosts --target native`; tests `macOS, Windows, Linux, iOS, and Android deterministic seams share the bridge contract` plus per-adapter dispose/idempotence checks; local checked-in evidence reports `tests/accessibility_hosts` `6/6` and Android package `5/5`; historical merged-main CI run `50534867927` observed `14/14` across the Linux, macOS, and Windows jobs; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed desktop seams `14/14` and host adapters `13/13` on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-a11y-host-proof` — `local` — `tests/accessibility_hosts_proof/main.mbt`; `moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts`; local checked-in evidence reports `100/100` checks twice across macOS, Windows, Linux, iOS, and Android seams with byte-identical reports and `243/243` host-engine checks; historical merged-main CI run `50534867927` observed `60/60` checks twice across the three desktop seams and `183/183` host-engine checks; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed desktop `60/60` twice on that pre-rebase tree only; boundary `deterministic-host-engine-seam-not-native-runtime-inspector-or-screen-reader`; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`; Android is deterministic seam/mapping evidence only, not native provider runtime
- `sun-a11y-linux-route` — `local` — `scripts/accessibility-desktop/build-linux.sh`; `bash scripts/accessibility-desktop/build-linux.sh`; historical merged-main CI run `50534867927` observed build/link pass for all three desktop adapters, Linux AT-SPI2 shim compile/link, `183/183` host-engine checks, and runtime probes: macOS/Windows code `1` available without inspector or screen reader, Linux code `2` unavailable because `atspi_init` returned 2; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed runtime probes macOS/Windows code `1` available without inspector or screen reader and Linux code `2` unavailable because `atspi_init` returned 2 on that pre-rebase tree only; current checked-in `host_engine_test.c` reports `243/243` host-engine checks including Android mapping; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`; compile/link and deterministic-route evidence only, not inspector, screen-reader, TalkBack, AccessibilityService, physical-desktop L3, or mobile runtime proof
- `sun-a11y-android-route` — `local` — `moui_sun_renderer/accessibility/android/host.mbt`; `moon test moui_sun_renderer/accessibility/android tests/accessibility_hosts --target native`, `moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts`, and Node accessibility writer/runner checks; tests `Android deterministic seam publishes, queues, and rejects through the bridge`, `Android deterministic seam never fabricates provider runtime observations`, and `passed two-pass raw provider report is byte-identical and validates`; checked-in package, typed non-Android fallback, NDK C/JNI shim, real Java `AccessibilityNodeProvider`/`AccessibilityNodeInfo` route, distinct two-pass report writer/validator, and fail-closed emulator wiring; local deterministic tests include Android and PR #151 CI run `53003354331` built/launched the provider APK but failed closed on relaunch lifecycle evidence (Android job `164114818145`, artifacts `18345699071`/`18346312315`, provider status `1`, null observation), while corrected-head PR #151 CI run `53020865371` passed all 30 Android steps including APK build but timed out before boot after 901s `tcg-software` with `status: skipped`, `passes: 0`, `rawReportCount: 0`, `runtimeObserved: false`, `repeatIdentity: null`, and null observation, so no passed provider report, runtime checksum, or repeat identity exists yet; boundary `android-emulator-accessibility-node-provider-in-process-query-action-not-talkback-not-accessibility-service-not-inspector-not-physical-device-L3`; not TalkBack, AccessibilityService binding, inspector, screen-reader delivery, physical-device L3, or full mobile parity
- `sun-a11y-windows-delivered-events` — `local` — `scripts/windows-accessibility-events/windows-uia-delivery-probe.mjs`; `pwsh -File scripts/windows-accessibility-events/build-windows-events.ps1 && node scripts/windows-accessibility-events/windows-uia-delivery-probe.mjs --runs 2`; PR CI run `53141347713` (Windows job `164559586000`, head `329f4503df231e621c77041ceaa758c46259f4f4`, base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`, artifact `moui-sun-windows-accessibility-events-evidence` `18402202000`, size `973478` bytes, SHA-256 `3cdeb719763d5e91d9bab055f822842ad369ecf4e5450d4b94fd8c6a9482fcb9`) observed distinct host/client executables and PIDs, client attach via `IUIAutomation::ElementFromHandle` `S_OK`, host provider return key `0x0000000000010000` decimal `65536` with `WM_GETOBJECT` observed, client `REGISTERED` before actions, notification event `20035` via `IUIAutomationNotificationEventHandler::HandleNotificationEvent` with exact display string `MoUI Sun polite live-region announcement: Saved`, activity id `moui.sun.accessibility.Announcement`, kind `2` (`ActionCompleted`), processing `2` (`All`), sender `root` / `MoUI Sun bounded UIA event host`, and focus-state property event `20004` via `IUIAutomationPropertyChangedEventHandler::HandlePropertyChangedEvent` for `focus-target` / `Focus target`, property `30008` (`HasKeyboardFocus`), boolean `true`; callback counts `1/0/1`, callback/cleanup errors empty, and both double-run invocations repeat-identically at `8909` normalized bytes with SHA-256 `46efc3c969396491fe6cdec8a82c35d9f4c2011e6e35b1e82fb5d1a70d89f098`; boundary `windows-hosted-runner-sun-uia-adapter-delivered-notification-focus-events-not-screen-reader-not-inspector-not-physical-desktop-L3`, skip boundary `windows-uia-adapter-delivered-events-not-observed-on-host`; provider-raised automation notification/focus-state delivery on a hidden host HWND only, not OS keyboard focus, screen-reader delivery/certification, inspector observation, window presentation, physical-desktop L3, hardware GPU, accessibility parity, or promotion
- `sun-release` — `local` — `checks/release-modules.json`; `node --test tools/validate-release-closure.test.mjs`; test `the checked-in lab satisfies the release closure`; released tag `0.12.1` at commit `ba116e7`, GitHub release `MoUI-Sun 0.12.1` live at `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.1` published `2026-12-30T16:08:54Z`, both modules `wzzc-dev/moui_sun` and `wzzc-dev/moui_sun_renderer` at `0.12.1` over the released `0.12.0` baseline, renderer core pin `0.12.1`, unchanged registry dependency `wzzc-dev/moui@0.11.3`, release status `released`, and `publicationClaimed: true`; owner approval recorded 2026-12-30; registry verification on 2026-12-30 via `moon search` with clean consumer resolution and native check; main CI run `52784317960` passed all six jobs; local full gate 32 checks with 2 explicit SKIP, closure `16/16`, readiness `46/46`; historical main CI run `50534867927` Linux job `155929363786` observed the prior `0.11.0` tree's release closure `13/13` and release readiness `11/11` pass
- `sun-text-real-font-ink` — `local` — `tests/text_real_font_ink/probe.mbt`; `node scripts/text-real-font-ink/run.mjs --out artifacts/text-real-font-ink`; tests `mask checksum covers dimensions offsets and coverage bytes` and `missing candidate path yields an honest skip with null observation`; a local Linux x86_64 worktree observation on 2027-01-01 based on fresh base `acc9bb467b2064b569204d518ddd2aa26f5c18e0` parsed host-local `/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf` (`759720` bytes, SHA-256 `ae7b7855e115a5966d8b1b3f80f254ccc117ec86f9965e202ee2940453837280`) with Sun's `FontFace`, then rasterized the bounded `Sun` fixture at point size `16` through `render_text_mask_face_tight`. Parsed face metrics were `unitsPerEm=2048`, `ascent=1901`, `descent=-483`; host-local glyph ids were `S=54 (U+83)`, `u=88 (U+117)`, and `n=81 (U+110)`. The `31x16` mask at offset `(0,1)` recorded `496` pixels, `158` ink pixels, `338` zero pixels, `116` partial pixels, max coverage `255`, deterministic ink probe `(4,2)=255`, background probe `(0,0)=0`, and FNV-1a-64 checksum `17772363669674973341`; two independent probe invocations produced identical facts, checksum, probes, and report bytes. A missing font candidate emitted an explicit skipped outcome with null observation and exit 0, and a malformed font emitted an explicit failed outcome with null observation and exit 1. Boundary `host-local-real-font-glyph-mask-ink-not-cross-platform-glyph-identity-not-full-shaping-not-physical-desktop-L3`; host-local glyph ids, metrics, probes, and checksums are not cross-platform expectations, and cross-platform glyph identity, full shaping, kerning/ligatures, complex-script shaping, COLR/emoji ink parity, full font coverage, physical-desktop L3, hardware GPU, timing, gate pass, promotion, superiority, and release claims are not made

- `sun-metal-shared-features-proof` — `local` — `tests/macos_metal_shared_features_smoke/main.mbt`; `node scripts/run-macos-metal-shared-features-proof.mjs`; test `MoUI Metal shared-features proof: status=passed boundary=macos-hosted-runner-metal-offscreen-shared-features-proof-not-physical-hardware-not-physical-desktop-L3`; PR #173 code head `62ee63bc0b0ff50b2c77df242fa57609e18191d8` CI run `53114361436` (macOS job `164475157492`) observed two fresh Metal runs with `unsupported_commands=0`, `freshRunIdentical=true`, all 12 claim flags false, and all 11 canonical fixtures passing with representative probes, positive non-clear pixels, byte-identical repeats, and equal observed FNV-1a64 checksums under boundary `macos-hosted-runner-metal-offscreen-shared-features-proof-not-physical-hardware-not-physical-desktop-L3`; `fill_rect`, `fill_rounded_rect`, solid/linear/radial rounded-rect brushes, `rect_clip`, `clip_under_transform`, `affine_transform`, `opacity_nested`, `nested_opacity_transform`, and `texture_composite` are recorded. The texture mechanism is `proof-rgba-upload` through a bounded proof-only engine branch; production frames carrying layer records remain unchanged. Artifact `moui-sun-macos-metal-shared-features-evidence` (`18390703777`) is `2981` bytes with matching API/downloaded-zip SHA-256 `84097bdf812b4599e339da9f9c0b292c6c6e17ba3470eb8d7cecf42bd78b9035`; per-feature non-clear/FNV-1a64/probe-count facts are in `docs/parity.md#metal-proof` and `checks/maturity-scorecard.json`. This is offscreen pixel proof for the named eleven shared non-stroke fixtures on a hosted/virtualized runner Metal device only, not physical GPU hardware, physical-desktop L3, presentMs/timing, full GPU parity, cross-driver byte equality, competitor parity/superiority, ADR 0084 gate pass, or release approval; strokes (PR #170) and shadow are excluded, and GPU/desktop remain partial
- `sun-d3d12-transform-image-proof` — `local` — `tests/d3d12_smoke/main.mbt`; `node scripts/run-d3d12-smoke.mjs`; test `D3D12 draw_image_transform renders twice identically with five probes and counters 1/1/5`; PR CI run `53134774232` (exact head `001995738cdc0f6374b2a0731541e10899130882`, Windows job `164539053064`, artifact `moui-sun-windows-behavior-evidence` ID `18400595009`, API size `16907` bytes, API digest and downloaded zip SHA-256 `0c4eef90567e31422cffcf658a6afc01c56170cc55f7675aff2febe7a873200b`) observed status passed under `offscreen-warp-not-physical-desktop-L3` on WARP `Microsoft Basic Render Driver` (vendor `0x1414`, device `0x008c`, feature level `11.0`): one decoded 4x4 RGBA8 quadrant PNG through public `DrawImage` at 64x64 under non-identity affine `PushTransform` with five probes, 512 non-clear pixels, repeat-identical FNV-1a64 checksum `17444585789374368037`, counters `1/1/5`, canonical line `MoUI D3D12 feature: id=draw_image_transform status=passed non_clear=512 fnv1a64_a=17444585789374368037 fnv1a64_b=17444585789374368037 repeat_identical=true image_count=1 slot_count=1 probe_count=5`, and all report claim flags false including `transformedTextureDraws`. This proves only one bounded affine-transformed public `DrawImage` fixture on an observed offscreen WARP adapter; broader rotated/skewed/non-uniform or multi-image transformed draws, layer/path/filter interactions, atlas/cache lifecycle, async delivery, full image/transformed-texture/GPU parity, hardware GPU, physical-desktop L3, window presentation, presentMs/timing, quiet host, competitor parity/superiority, ADR 0084 gate pass, promotion, and release approval remain partial or unknown

- `sun-a11y-macos-delivered-events` — `local` — `scripts/macos-accessibility-events/macos-accessibility-events-probe.mjs`; `bash scripts/macos-accessibility-events/build-macos.sh && node scripts/macos-accessibility-events/macos-accessibility-events-probe.mjs --out artifacts/macos-accessibility-events --runs 2 --binary artifacts/macos-accessibility-events/build/macos-accessibility-events-probe-macos && node scripts/macos-accessibility-events/validate-report.mjs artifacts/macos-accessibility-events/report.json --repeat artifacts/macos-accessibility-events/repeat-report.json --summary artifacts/macos-accessibility-events/summary.json`; PR CI run `53201889242` attempt 3 (macOS job `164765572278`, head `f89ad7064af5c6ffa879396715a36e3d860063ab`, base `acc9bb467b2064b569204d518ddd2aa26f5c18e0`, artifact `moui-sun-macos-accessibility-events-evidence` `18427789265`, size `241111` bytes, SHA-256 `029f58934c2746b6b94190dc7d489d8db35ab2938dd9b624e9d62babe49fb9bf`) passed both delivered-events runs and validator checks. On macOS `26.7.3` build `25G342` arm64 with AppKit `com.apple.AppKit 2685.70.102 (6.9)`, WindowServer available, and `AXIsProcessTrusted=true`, activation moved from `prohibited` to `regular`; the window was visible/key with `keyWindowReadyObserved=true` and pre-action `keyWindowRecheckReady=true`; observer registrations for `AXAnnouncementRequested` and `AXFocusedUIElementChanged` both succeeded. `callbackCount=2` with `callbackErrorCount=0`, announcement before focus; announcement payload had message `Status ready`, priority `50` medium, raw keys `AXAnnouncementKey`/`AXPriorityKey`, and self-pid AXApplication provenance; focus payload was present-empty without message/priority and retained self-pid AXButton `Save`/`Save changes`/`AXFocused=true` provenance; cleanup removed notifications and run-loop source, released observer, verified bridge detach, restored policy, invalidated monitor, and released retained elements `3` to `0`; summary observation/repeat SHA-256 was `8f550d4bd90ecde9cd555fd372c83e15ba6c6a9490f359e060cc2266a905b6db`, repeatStable true, repeatMismatch null, exitCode 0, with no explicit SKIP. Earlier PR #178 heads `53137350639` and `53179760009` remain historical window-session and delivered-events-unobserved SKIPs. Boundary `macos-hosted-runner-sun-nsaccessibility-adapter-delivered-announcement-focus-notifications-not-voiceover-not-inspector-not-os-focus-not-physical-desktop-L3`; accessibility remains partial, and no VoiceOver/screen-reader delivery/certification, Accessibility Inspector/XCTest observation, OS keyboard focus, physical-desktop L3, accessibility parity, timing, hardware GPU, quiet host, ADR 0084 gate pass, competitor superiority, promotion, or release approval is claimed
- `sun-text-grapheme` — `local` — `tests/text_grapheme/main.mbt`; `node scripts/text-grapheme/run.mjs --out artifacts/text-grapheme-conformance`; two 2027-01-01 local runs at base `acc9bb4` walked all 1093 official Unicode 16.0.0 `GraphemeBreakTest.txt` cases, observed `passed=1093`, `failed=0`, FNV-1a64 checksum `163423ceabdfb015`, repeat byte-identical canonical stdout SHA-256 `c2bd46212086bb79bcc37ff58b36741e57b74f8ca1781a651d5b0dfa28aeb58e`, and report SHA-256 `7f60f3aad5e063eef71297f23a50fa8a8e493501bfb47e64314b911adaf4b2a9`; source identity `unicode-16.0.0-uax29`; boundary `unicode-16.0.0-uax29 grapheme boundary conformance under official GraphemeBreakTest.txt only; text remains partial`
- `sun-text-grapheme-generator` — `local` — `scripts/text-grapheme/generate.mjs`; `node scripts/text-grapheme/generate.mjs`; verifies the four official Unicode 16.0.0 source URLs, dates, line counts, and SHA-256 values recorded in `scripts/text-grapheme/provenance.json`, excludes Unicode comment/license headers from the normalized fixture, and reproduced byte-identical outputs across two runs: `moui_sun/text/grapheme_tables.mbt` SHA-256 `3b1b0997c21def7b2287b497e2344bfc5d6c375886e20ad54aec3e2d065be007`, `tests/text_grapheme/cases_generated.mbt` SHA-256 `052917e7778c37d0ec11420249d2d91bbbf9edc61a9bb65861d6ff0b2f6167e5`, `tests/text_grapheme/provenance_generated.mbt` SHA-256 `5f81e4899b4533c43f9207bdd3f8b5b1658783822072a18fb213d39ac822bb04`, and `scripts/text-grapheme/provenance.json` SHA-256 `e8bc5824e8ac782b908e16b28a15d0989aa6bd59da2b18c62ac24f88e9ad520e`; boundary `generated-property-table-provenance-only; raw Unicode files are not committed`
- `sun-text-grapheme-unit` — `local` — `moui_sun/text/grapheme_test.mbt`; `moon test moui_sun/text --target native`; targeted tests cover GB9a SpacingMark, GB9b Prepend, GB9c Indic conjunct context, GB11 Extended_Pictographic context, GB12/GB13 regional-indicator parity, control precedence, ZWJ-not-Extended_Pictographic context, and boundary/snap helpers; fresh base `acc9bb4` observed `moui_sun/text` 178/178, while this slice reports 184/185 because PR #169-owned `moui_sun/text/bidi_test.mbt` retains a stale BN-control cluster expectation and was not edited; `is_combining_mark_codepoint` retains its legacy broad combining-mark contract while segmentation uses generated GCB tables
- `sun-text-v3-stale-bidi` — `local` — `tests/text_v3/cases.mbt`; `moon run tests/text_v3 --target native -- --out artifacts/text-v3`; fresh base `acc9bb4` reports 27/27 with report SHA-256 `7efd53d0b2361ee55b069880d8c7c03c08ddcdc9c75c2a3822e070634ea0bdb6`, while this slice reports 26/27 with SHA-256 `11e3b28afc3bed9a198fda8714641454a1b9a9778842c3358a1abc2148fdaf92`; the failing PR #169-owned `bidi.bd16.bn_classes` expectation reports `extend_sequence_ok=false`, `extend_base_ok=false`, `w1=false`, and `n0_nsm=false` because full UAX #29 control boundaries split sequences that the stale fixture joined; the owned file was not edited

- `sun-text-linebreak` — `local` — `tests/text_linebreak/conformance.mbt`; `moon run tests/text_linebreak --target native` and `node scripts/text-linebreak/run-conformance.mjs --out artifacts/text-linebreak-conformance`; all 16672 official Unicode 16.0.0 `LineBreakTest.txt` cases pass through the generated LB1-LB31 scanner (`passed=16672`, `failed=0`, FNV-1a64 checksum `aedee57cad35ae3d`), with two byte-identical executable runs and two byte-identical fail-closed Node runner reports; boundary `unicode-16-uax14-line-break-opportunity-conformance-official-fixture-only-not-full-shaping-not-physical-desktop-L3`; official-fixture line-break opportunity evidence only, not full shaping/paragraph/ICU/HarfBuzz parity, grapheme conformance, physical-desktop L3, hardware GPU, timing, quiet-host behavior, competitor parity/superiority, ADR 0084 gate pass, promotion, or release

- `sun-text-normalization` — `local` — `tests/text_normalization/conformance.mbt`; `moon run tests/text_normalization --target native`; `node scripts/text-normalization/run-conformance.mjs --out artifacts/text-normalization-conformance`; all 19965 official Unicode 16.0.0 UAX #15 `NormalizationTest.txt` cases pass NFC/NFD/NFKC/NFKD invariants across c1..c5 (Part 1 17085, Part 2 1868 canonical-order, Part 3 194, Part 4 735, Part 5 38; failed 0; canonical-order 1868/1868; FNV-1a64 checksum `eac82221a052bdb6`), with two executable runs and two Node runner reports byte-identical; boundary `unicode-16-uax15-normalization-conformance-official-fixture-only-not-full-text-shaping-not-physical-desktop-L3`; no full UAX #9/#29/#14 coverage beyond existing slices, full shaping/ICU/HarfBuzz/CoreText/DirectWrite paragraph parity, paragraph layout parity, Emoji/COLR parity, cross-platform glyph identity, keyboard/IME, accessibility, physical-desktop L3 or devices, hardware GPU, quiet host, timing/presentMs, competitor parity/superiority/ranking, ADR 0084 gate pass, promotion, or release approval; other hosts were not run (`unicode-16-uax15-normalization-conformance-not-run-on-host`) and `text`/`TextShaping` remain `partial`.

- Final PR #188 CI history for `sun-ime-ios-bridge`: prior run `53215080233` at head `729b171172df0fbc5248e533accda23adad53e2a` was six-green (`2027-01-01T23:17:18Z`-`23:37:41Z`) with iOS job `164792546072` passing and uploading `moui-sun-ios-ime-evidence` ID `18431552213`; final exact-head run `53218252583` at head `f9459953729db1486705a4be40c34f3eade6a119` (`2027-01-01T23:45:30Z`-`2027-01-02T00:10:06Z`) was not six-green: iOS job `164802574052`, HarmonyOS job `164802573814`, Linux job `164802573987`, and Windows job `164802574003` passed; Android job `164802574091` failed at SDK preparation on an Android Emulator archive error, and macOS job `164802574271` failed on the pre-existing drag-smoke focus-retention check after `95123 ms`. The final iOS job uploaded `moui-sun-ios-ime-evidence` ID `18433830617` and `moui-sun-ios-proof` ID `18432869563`, matched their downloaded-zip SHA-256 digests, and produced the same bounded UITextInput composition, anchor, checksum, repeat, zero-retention cleanup, and preserved proof facts. PR #188 remains open and unmerged; `inputIme` and `inputImage` stay `partial`

## Remaining Unknowns

- Competitor performance evidence is now merged, but only in bounded,
  workload-class-specific form: MyGo, NSGo, CPUI, and Rune have matched-class
  paired measurements (paths, dates, and heads in the introduction above) and
  GPUI has headless capture plus the first paired llvmpipe Vulkan timing on
  three shared scenes (rect/rounded/gradient) with mixed per-scene results
  and no superiority gate. The
  matched-class paired gates do not pass overall against any of them, the
  workload classes differ from the Sun/Skia renderer-frame-work protocol, and
  `presentMs` remains unmeasured for every competitor pair; superiority
  remains unproven in either direction and no capability cell above is
  promoted. Unpaired full-pipeline numbers (for example MyGo `ui.Render`)
  remain `not-comparable` side-by-side labels.
- MyGo, NSGo, CPUI, GPUI, and Rune capability cells are source-verified
  for the capability claims they state; the performance evidence listed
  above is bounded probe/harness evidence, not a full local build or run of
  each framework's application pipeline on this Linux worker. Their source
  claims should be re-run on the named platform before making a
  platform-quality claim.
- Rune is pinned at commit `86a741dd6a5555b234ee59ce659445e1140ee330`
  (`2026-12-27T09:02:49Z`) for the capability observation; no GitHub
  release or tag and no crates.io `rune-ui` crate were observed on that
  date. Its root README describes maintainer-staged `0.0.0-dev.N`
  snapshots and directs consumers to pin a `dev` revision. Web/WASM remains
  `partial` because `WEB.md` marks the target experimental. A separate
  Rune paired cold/full-repaint benchmark at pinned commit `285d8f1`
  (`benchmarks/competitors/rune/paired-evidence.json`, 2026-12-28) exists;
  its gate does not pass overall (2 of 7 scenes), so no superiority claim
  follows.
- MoUI/Sun accessibility is `partial`: the portable core, deterministic host
  engine, checked-in macOS NSAccessibility, Windows UIA, Linux AT-SPI2, iOS
  UIKit, Android `AccessibilityNodeProvider`, and source-only HarmonyOS ArkUI
  adapter/host seams build and test where platform prerequisites exist, with
  explicit SKIPs otherwise. Historical runtime probes from merged-main CI run
  `50534867927` and pre-rebase PR #37 CI run `50657952269` report macOS and
  Windows code `1` available without an inspector or screen reader, and Linux
  code `2` unavailable because `atspi_init` returned 2.
  PR CI run `53141347713`
  observed a separate Windows UIA client receive notification event `20035`
  (`MoUI Sun polite live-region announcement: Saved`, activity id
  `moui.sun.accessibility.Announcement`, kind `2` `ActionCompleted`, processing
  `2` `All`) and focus-state property event `20004` (`focus-target` / `Focus
  target`, `HasKeyboardFocus` boolean `true`) from Sun's adapter on a hidden host
  HWND, repeat-identically with callback counts `1/0/1` and no errors under
  boundary
  `windows-hosted-runner-sun-uia-adapter-delivered-notification-focus-events-not-screen-reader-not-inspector-not-physical-desktop-L3`.
  This is provider-raised automation notification/focus-state delivery, not
  OS keyboard focus, screen-reader delivery or certification, inspector
  observation, window presentation, physical-desktop L3, hardware GPU,
  accessibility parity, or promotion. A bounded local Linux
  AT-SPI2 query, button-action, and live delivered-event observation recorded
  on 2027-01-01 under Xvfb and a private D-Bus session delivered probe-label
  `accessible-name` and Text delete/insert events matching `idle` ->
  `activated` (checksum `8419143321331506454`, no state/focus event). A separate 2027-01-01 bounded local Linux observation attached Sun's checked-in Linux adapter through the shared host engine and delivered focused `StateChanged` and polite `Announcement` object events to a separate pre-subscribed listener (canonical repeat checksum `dd4d2c56adca8d4a`, sender `:1.3`, callback errors/unexpected Sun events empty, zero retained nodes/PIDs); that is adapter-event delivery only, not OS keyboard focus or screen-reader delivery. No
  accessibility inspector or screen-reader interaction/certification, OS
  keyboard focus, window presentation, delivered screen-reader announcement, OS
  focus delivery, or physical-desktop L3 has been observed; beyond the bounded
  Linux adapter-event delivery and the bounded Windows separate-client
  delivered-events observation (provider-raised notification event `20035` and
  focus-state property event `20004` received on a hidden host HWND only),
  announcement/focus behavior is limited to compiled/tested routes and
  posted-only attempts. The iOS simulator UIKit
  query/action route is bounded-observed. The Android provider route is
  checked in and PR #151 run `53223094436` observed a bounded node-provider
  runtime pass (`passes: 2`, byte-identical raw reports, repeatDigest
  `fnv1a64:10227736361887306560`), superseding the earlier no-runtime-pass
  statement for that route only; earlier runs `53003354331` failed closed on
  relaunch lifecycle and `53020865371` ended in an honest 901s boot-timeout
  SKIP (both reports `status: skipped`, `runtimeObserved: false`). The separate
  AccessibilityService delivered-events probe remains honest skipped at
  `service-enable-verification` under AppOps.
  TalkBack, AccessibilityService binding, Accessibility Inspector/XCTest UI
  automation, screen-reader delivery, physical-device L3, full mobile
  accessibility parity, and HarmonyOS OHOS compile/link/ArkUI runtime remain
  unobserved; HarmonyOS source-only adapter/host seam evidence covers 11/11
  package tests, 7/7 shared host suite, and 120/120 six-platform proof.
- MoUI/Sun IME is `partial`: the portable composition core, shared pure-C host
  engine, and checked-in macOS AppKit `NSTextInputClient`, Windows IMM32/WndProc,
  and Linux GTK IM context adapter routes build and test in CI with explicit
  `SKIP:` probes and deterministic seam/proof reports. Historical pre-final PR #36 CI run
  `50618941578` attempt 2 at code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3`
  observed the macOS fixture smoke's required AppKit markers and composition visual
  marker under `behavior-evidence-not-physical-desktop-L3`, while Linux GTK and
  Windows IMM32 runtime probes explicitly skipped on that pre-final tree only; PR
  #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head
  `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975`
  (merged-main CI run `50790605648` attempt 1 cancelled in macOS job
  `156739603226`, other five jobs passed). No
  external macOS input-method session, real Windows/Linux composition session,
  TSF or IBus/Gtk runtime session, system keyboard/external IME delivery,
  candidate-window UI rendering, VoiceOver, OS keyboard focus, physical-desktop
  L3, or full mobile input parity has been observed. iOS now has a bounded
  hosted-simulator in-process UIKit `UITextInput` bridge over shared host-engine
  platform code `4`; CI run `53208989464` iOS job `164773307114` built the
  Objective-C++ bridge for `arm64-apple-ios15.0-simulator`, excluded the
  portable stub, and validated two repeat-identical reports from real
  `UITextInput` responder/bridge composition with clean handles and unchanged
  CPU/CoreText and accessibility proof outputs. HarmonyOS mobile IME remains absent. Android has a bounded partial
  Sun-owned InputConnection/EditorInfo adapter over shared platform code 5/raw
  callback codes 400-410 and an additive managed-emulator proof route; Android
  runtime composition may only be claimed from two validated repeat-identical
  hosted managed-emulator runs under
  android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3
  or fail closed to android-inputconnection-ime-runtime-not-observed-on-host.
  Compile/link, mapping, deterministic seams, and
  this bounded in-process simulator protocol exercise are not system-keyboard
  runtime observations; `inputIme` remains `partial`, and all 17 parity
  capability cells stay as recorded.
  Android additionally has a bounded partial Sun-owned InputConnection/EditorInfo
  adapter and additive in-process managed-emulator composition proof route with
  real EditText/TextView/Editable/InputConnection state and fail-closed
  scripts/ime-android two-run validation; local Linux checks cover deterministic
  seams, portable fallback, raw mapping, range/buffer validation, stale revision
  rejection, cleanup, and validator fixtures only. Android runtime/emulator
  composition remains unobserved locally and requires two validated
  repeat-identical hosted managed-emulator runs under
  android-emulator-software-tcg-sun-inputconnection-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3
  or fail closed to the honest skip boundary
  android-inputconnection-ime-runtime-not-observed-on-host; no system keyboard/
  external IME delivery, candidate-window UI, physical-device/emulator
  hardware-GPU, timing, gate pass, competitive ranking, or full mobile parity
  is claimed, and software-TCG acceleration is not physical hardware.
- MoUI/Sun text shaping is `partial`: all three text suites cover the exercised
  CPU cluster, caret, fallback, wrapping, bounded UBA levels/mirroring, BD16
  canonical-equivalent angle-bracket pairing, Unicode 16 BN removal and
  corrected LRM/RLM/ALM classes, and COLR v0/CPAL plus bounded COLR v1 paint
  paths; the scripted contract and
  host-local HarfBuzz/CoreText/DirectWrite proofs cover only the bounded
  shaped-run protocol and matching-host system-font fixtures, with explicit
  SKIP/compile-only handling when prerequisites are missing. Full non-BN
  UCD/UBA property tables, multi-paragraph base direction, full paragraph
  shaping, cross-platform glyph-id identity, COLR v1
  variation/compositing/clip-list paints, physical-desktop L3, and the full
  color-emoji contract remain unproved.
  Separately, the checked-in generated Unicode 16.0.0 GCB/InCB/
  Extended_Pictographic tables and full UAX #29 boundary implementation passed
  all 1093 official `GraphemeBreakTest.txt` cases on 2027-01-01 local double
  runs at base `acc9bb4`, with checksum `163423ceabdfb015`, repeat byte-identical
  canonical stdout SHA-256
  `c2bd46212086bb79bcc37ff58b36741e57b74f8ca1781a651d5b0dfa28aeb58e`, and
  report SHA-256 `7f60f3aad5e063eef71297f23a50fa8a8e493501bfb47e64314b911adaf4b2a9`.
  This verifies official grapheme boundary conformance only and leaves
  `TextShaping` `partial`; PR #169-owned stale BN-control expectations remain
  disclosed rather than edited.
- MoUI/Sun Web/WASM is `partial`: real-browser evidence covers headless Linux
  Chrome DOM Canvas2D `putImageData`/`getImageData` for the shared 96x64 smoke
  scene and a separate bounded two-run headless software Chromium
  `161.0.8219.4` adapter/device/`GPUQueue.writeBuffer`/shader-pipeline/offscreen
  readback observation under
  `webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`.
  A separate bounded two-run headless software Chromium `161.0.8219.4`
  presentation/readback probe on 2026-12-31 (verified base
  `e385c03806efa15ee46fa81dde50d554b3d20554`) uploaded the real Sun CPU frame,
  compiled a WGSL `textureLoad` fullscreen-quad pipeline, rendered and copied
  into an offscreen `rgba8unorm` target, and read back checksum
  `2412021406753178770` byte-identically under
  `webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`.
  Full Sun WebGPU renderer/host surface and GPU rasterization beyond the bounded
  geometry and image-draw slices remain unimplemented; hardware GPU,
  physical/real-device browser L3, `presentMs`,
  capability promotion, and mobile wasm hosts remain unclaimed or unknown.
  A separate bounded two-run Linux Sun lab CI observation dated 2027-01-02
  (run `53258102819`, job `164930674736`, artifact
  `moui-sun-wasm-webgpu-image-evidence`, digest matched locally) on head
  `23b5788` over base `acc9bb4` observed headless Google Chrome `158.0.8127.88`
  and a fallback SwiftShader adapter drawing one axis-aligned 16x16 textured quad
  over the fixed 64x48 background. A deterministic 16x16 `rgba8unorm` source
  texture (1024 bytes) was uploaded as 4096 padded bytes with 256-byte rows over
  16 rows via one `queue.writeTexture` (0 CPU-frame uploads); a nearest sampler,
  bind group, and `image.wgsl` pipeline executed one indexed image draw, one
  copy, and a mapped 12288-byte readback whose checksum
  `15469735122773431621` is byte-identical to the CPU reference and DOM Canvas2D
  readback, with 256 image pixels, exact parity max delta 0, nine matching
  probes, repeat-identical reports except volatile fields, and full cleanup.
  Transforms, clips, rounded rectangles, strokes, paths, text, emoji/color
  fonts, atlas/cache lifecycle, async decode, animation, layers, filters,
  hardware GPU, physical-browser L3, presentMs/timing, full renderer/host
  surface, parity beyond this recorded subset, gate pass, competitor parity,
  ranking, promotion, and release approval remain unestablished. An earlier CI
  run `53256502548` on `df7ec05` had its Android job end `cancelled` due newer-push
  job concurrency and is not used as passed evidence.
- MoUI/Sun GPU is `partial`: virtual-window presentation now passes twice
  byte-identically in CI for Linux Vulkan/X11 and GLES/EGL X11 under Xvfb
  llvmpipe and for Windows D3D12 on a hidden-HWND WARP DXGI swapchain, with
  shared 4-frame readback/repeat checksum `6107042109939097997` and resize
  checksum `16119681303077079437` under boundaries
  `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3` and
  `hidden-hwnd-warp-not-physical-desktop-L3`. Those are virtual/headless
  behavior proofs, not physical-desktop L3 or physical GPU hardware evidence.
  Bounded one-/two-image public `DrawImage` frames are implemented on Vulkan,
  GLES, and D3D12 and locally proved on llvmpipe Vulkan/GLES with matching
  repeat-identical checksums (`10335227934734836773` for the 256-pixel
  single-image fixture and `2217747097984697381` for the 384-pixel two-image
  fixture). Fresh 2027-01-01 llvmpipe Vulkan and GLES runs also prove the
  bounded one-image affine-transformed public `draw_image_transform` fixture,
  observing 512 non-clear pixels, counters `1/1/5`, exact red `(28,18)`, green
  `(28,26)`, blue `(12,18)`, yellow `(12,26)`, and clear outside `(40,18)`
  probes, repeat-identical pixels, and FNV-1a64 checksum
  `17444585789374368037` with wrapper report SHA-256
  `4c2a66cbdf251f40dafdf253a70581f71b6ff9ce65087e14eaec7784cd1276d3`
  (Vulkan) and `48de7138dee4692ac177475a55f32d7a20b57a13cc3b135a7f5590f588a6fb1e`
  (GLES). A D3D12-local bounded affine observation on WARP in PR CI run
  `53134774232` (Windows job `164539053064`, artifact `18400595009`)
  recorded five probes, counters `1/1/5`, 512 non-clear pixels, and
  repeat-identical checksum `17444585789374368037` with
  `transformedTextureDraws: false`; that proves only the bounded local
  fixture. PR CI run
  `52866660871` (Windows job `163661522973`, artifact
  `18289495653`) observed both fixtures repeat-identically on Windows WARP.
  Windows
  Vulkan/GLES runtime, D3D12 hardware-adapter evidence, macOS Metal swapchain
  changes, real-display resize/present timing, atlas/cache lifecycle, async
  delivery, broader transformed texture draws, multi-image transformed frames,
  images beyond two, full image parity,
  rounded/path clips, D3D12 stroke coverage beyond the five shared fixtures,
  multi-stop/conic stroke brushes, text/paths/layers and non-blur filters,
  and cross-driver CPU parity remain open gaps.
- A D3D12-local bounded affine-transformed `DrawImage` fixture observed one
  decoded quadrant PNG under `PushTransform` on WARP with five probes,
  counters `1/1/5`, and repeat-identical checksum `17444585789374368037`;
  this closes only that bounded fixture gap and leaves broader transformed
  texture draws, multi-image transforms, atlas/cache lifecycle, async
  delivery, full image/GPU parity, hardware GPU, physical-desktop L3,
  presentMs, gate pass, competitor parity, promotion, and release approval
  unclaimed, with `transformedTextureDraws` false.
- GPUI has both a semver crate release (`0.3.0`) and a later non-semver GitHub
  release tag; they are recorded separately and not merged into one release
  claim.
- NSGo's LICENSE and NOTICE state Apache-2.0, while GitHub's license detector
  reports `NOASSERTION`. The primary repository texts were used.
- CPUI compiles WebAssembly examples but explicitly does not support the
  browser as a target, so Web/WASM is `partial`, not `verified`.

## Reconciliation appended 2027-01-02

The stale BN-control failure statements recorded above are historical and now
superseded. PR #181 updated only the base expectation regions in
`moui_sun/text/bidi_test.mbt` and `tests/text_v3/cases.mbt` with exact Unicode
16 cluster structure and bidi checks; all prior BN removal, level, direction,
mirroring, aggregate-boolean, and visual assertions were retained, and PR
#169's additive fixture regions remain byte-intact.

The #181-only tree passes `moui_sun/text` 185/185 and `tests/text_v3` 27/27
with report SHA-256
`7efd53d0b2361ee55b069880d8c7c03c08ddcdc9c75c2a3822e070634ea0bdb6`. The full
#181+#169 combined tree passes `moui_sun/text` 187/187 and `tests/text_v3`
30/30 with report SHA-256
`0882024643f205d578acff3cf813ab74772d7bd2648b519872a17b3ea52189f8`.

Official grapheme conformance remains 1093/1093 with checksum
`163423ceabdfb015` and byte-identical repeats; generated tables and grapheme
rules are unchanged. `TextShaping` remains `partial`, and all shaping,
paragraph, ICU/HarfBuzz, line-break, physical-desktop L3, hardware GPU,
timing, competitor parity, ADR 0084 gate, promotion, and release non-claims
recorded above remain in force.
