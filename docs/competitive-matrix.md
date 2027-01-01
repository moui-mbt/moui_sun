# Sun Competitive Evidence Matrix

Observed **2026-12-22** in Asia/Shanghai (Rune and paired Sun/Skia updates
2026-12-27; GPUI paired llvmpipe timing update 2026-12-30; standalone macOS
NSAccessibility delivered-events probe compile/link and honest SKIP update
2027-01-01). This document records what can be
proved from official repositories, pinned documentation, release metadata, and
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
| Web/WASM | **verified** [mygo-web] | **verified** [nsgo-platforms] | **partial** [cpui-browser] | **verified** [gpui-platforms] | **partial** [rune-web], [rune-architecture], [rune-readme] | **partial** [sun-browser-smoke], [sun-web-scope], [sun-webgpu-probe], [sun-webgpu-presentation-probe] |
| Custom renderer/GPU backend policy | **verified** [mygo-renderer] | **partial** [nsgo-gpu], [nsgo-native-layers] | **verified** [cpui-renderer], [cpui-design] | **verified** [gpui-platforms] | **verified** [rune-architecture], [rune-gpu-source] | **verified** [sun-backend], [sun-gpu-presentation-contract], [sun-gpu-presentation-linux-proof], [sun-gpu-presentation-windows-proof], [sun-gpu-presentation-validator] |
| Text shaping | **verified** [mygo-text] | **verified** [nsgo-text] | **verified** [cpui-text] | **verified** [gpui-text] | **verified** [rune-architecture], [rune-docs], [rune-text-source] | **partial** [sun-text-catalog], [sun-text-conformance], [sun-text-v2], [sun-text-v3], [sun-text-shaping-contract], [sun-text-shaping-scripted], [sun-text-shaping-linux], [sun-text-shaping-macos], [sun-text-shaping-windows] |
| Accessibility | **verified** [mygo-a11y] | **partial** [nsgo-a11y], [nsgo-a11y-yaml] | **verified** [cpui-a11y], [cpui-design] | **verified** [gpui-a11y], [gpui-a11y-example] | **verified** [rune-docs], [rune-architecture], [rune-ios], [rune-android], [rune-web], [rune-cargo] | **partial** [sun-a11y-core], [sun-a11y-proof], [sun-a11y-hosts], [sun-a11y-host-proof], [sun-a11y-linux-route], [sun-a11y-macos-delivered-events] |
| Input/IME | **verified** [mygo-ime] | **verified** [nsgo-ime] | **verified** [cpui-ime] | **verified** [gpui-input] | **verified** [rune-docs], [rune-ios], [rune-android], [rune-architecture] | **partial** [sun-ime-core], [sun-ime-hosts], [sun-ime-desktop-routes], [sun-ime-macos-smoke], [sun-ime-smoke] |
| Image loading | **verified** [mygo-images] | **verified** [nsgo-images] | **verified** [cpui-images] | **verified** [gpui-images], [gpui-image-example] | **verified** [rune-architecture], [rune-image-source], [rune-cargo] | **verified** [sun-images] |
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
  `DrawImage`, and a proof-only RGBA8 texture/composite path; StopsGradient
  multi-stop/conic brushes gate-reject to one-shot CPU fallback. A 2026-12-31
  local llvmpipe rerun on the current tree observed repeat-identical Vulkan
  (20 features) and GLES (19 shared features) image fixtures: single-image
  checksum `10335227934734836773` at 256 non-clear pixels/counters `1/1/5`,
  and two-image checksum `2217747097984697381` at 384 non-clear pixels/counters
  `2/2/6`, matching across Vulkan and GLES. D3D12 implements the bounded
  two-image gate, and PR CI run `52866660871` (Windows job `163661522973`,
  artifact `18289495653`) observed both image fixtures repeat-identically on
  WARP with matching Linux Vulkan/GLES checksums and counters. Historical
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
  hardware. Hardware-adapter D3D12 proof, strokes on D3D12, atlas/cache
  lifecycle, async image delivery, transformed texture draws, images beyond
  two per frame, rounded/path clips, text/paths/layers and non-blur filters,
  Windows Vulkan/GLES runtime, macOS Metal swapchain changes, real-display
  resize/present timing, and full public GPU/CPU parity remain partial gaps.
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
  remain unimplemented; hardware GPU, physical/real-device browser L3,
  capability promotion, and mobile wasm hosts remain unclaimed or unknown, and
  the six-target parity contract still
  excludes Web/WASM.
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
  revisioned host bridge. Checked-in desktop adapter packages add macOS
  NSAccessibility, Windows UIA COM, and Linux AT-SPI2 D-Bus shims over a shared
  pure-C host engine, with build/link scripts, adapter/seam tests, and a
  byte-stable 60-check proof. Historical merged-main CI run `50534867927` at
  `f3d0b75` observed build/link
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
  and merged-main CI run `50950272739`. No
  accessibility-inspector, screen-reader, or physical-desktop L3 observation
  exists; announcement/focus behavior is limited to what compiled/tested, and
  iOS UIKit, Android accessibility, and HarmonyOS ArkUI remain future routes.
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
  merged-main run `50950272739`, carrying combined final-tree evidence. No external macOS
  input-method session, real Windows/Linux composition session, TSF/IBus/Gtk
  runtime, candidate-window UI rendering, physical-desktop L3, or mobile IME
  bridge has been observed; compile/link, mapping, probes, and deterministic
  seams are not runtime composition evidence, and `inputIme` stays `partial`.
- **Sun text shaping is partial:** the provider catalog marks `TextShaping`
  partial even though historical merged-main CI run `50534867927` at `f3d0b75`
  observed all three
  deterministic text suites pass with repeat-identical reports:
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
  glyph clips, transforms, and malformed fallback. Local double runs on
  2026-12-30 at base `b72d9530` additionally observed `tests/text_conformance`
  33/33, `tests/text_v2` 19/19, and `tests/text_v3` 27/27 with byte-identical
  reports and summaries. Full non-BN UCD/UBA property tables, multi-paragraph
  base direction, full shaping/paragraph layout, COLR v1
  variation/compositing/clip-list behavior, cross-platform glyph-id identity,
  physical-desktop L3, and the full color-emoji contract remain unproved;
  `TextShaping` stays `partial`.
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
| GPU bounded multi-image frame | The shared `draw_image_two_stretch` fixture decodes two distinct PNG sources into explicit texture slots 0 and 1 and proves overlapping placement, clip, half-opacity probes, 384 non-clear pixels, counters `2/2/6`, and repeat-identical FNV-1a64 checksum `2217747097984697381`; `draw_image_stretch` remains byte-identical at 256 non-clear pixels, counters `1/1/5`, and checksum `10335227934734836773`. A 2026-12-31 local llvmpipe rerun observed the 19 shared fixtures on GLES and 20 features (including Vulkan-only `push_filter_blur`) on Vulkan with matching image checksums under offscreen boundaries; D3D12 implements the same bounded gate, and PR CI run `52866660871` (Windows job `163661522973`, artifact `18289495653`) observed both fixtures repeat-identically on WARP with matching Linux checksums and counters. | `partial` |
| Desktop routes | `tests/parity/matrix.json` marks macOS, Windows, and Linux supported; historical merged-main CI run `50534867927` at `f3d0b75` observed native core `1030/1030` Linux and `1018/1018` macOS/Windows plus route behavior. Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed all six jobs pass and re-observed native core `1030/1030` on Linux (job `156314066959`), `1018/1018` on macOS (job `156314066970`) and Windows (job `156314066876`), plus bounded virtual X11 and hidden-HWND presentation proofs under `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3` and `hidden-hwnd-warp-not-physical-desktop-L3`; that run predates PR #36 and is not physical-desktop L3. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`, carrying final presentation evidence | `verified` for route and virtual-window evidence |
| Mobile routes | Historical pre-final PR #34 head `04670be` CI run `50600083489` (overall cancelled; iOS job `156132794316` passed) observed route proof and repeat-identical 17-capability report on `iOS 26.2` / `iPhone 16e` with checksum `2412021406753178770`, CoreText 0, combined native `16/16`, mapping 13 iOS cells `supported` and `Clip`, `TextShaping`, `EmojiText`, `AsyncImage` bounded `partial`; PR #34 later merged as `363e609` after final head `9a1df22` passed PR CI run `50604487556` attempt 1 and merged-main CI run `50606046050` attempt 1. Historical merged-main CI run `50534867927` at `f3d0b75` observed HarmonyOS host 9/9 twice with OHOS build skipped (`OHOS_NDK_HOME` unset), Android host 1024/1024, GLES package 12/12 host-simulated, NDK compile/link, and verified 233966-byte APK SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f` with emulator SKIP before boot on `/dev/kvm`. Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed iOS combined native `16/16` and capability validator `13/13` while emitting `SKIP: CoreSimulator has no available devices; install an iOS simulator runtime in Xcode`; Android host `1024/1024`, GLES package `12/12`, presentation white-box `11/11` host-simulated/compile-only, device-proof gate `9/9`, verified API-35 proof APK (SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`), and `SKIP: /dev/kvm exists but is not readable/writable by runner; KVM acceleration is unavailable to this host user` under `emulator-route-level-not-physical-device-L3`; HarmonyOS host `9/9` twice with `SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host (SKIP: no OHOS build observed)` on that pre-rebase tree only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. Android/HarmonyOS capability cells remain unknown | `partial` |
| Web/WASM | `tests/wasm_smoke/run.mjs` proves the Node fake-canvas path; historical merged-main CI run `50534867927` at `f3d0b75` observed wasm-gc core `813/813`, scene `2/2`, and `scripts/run-wasm-browser-smoke.mjs` headless Google Chrome `158.0.8127.88` real DOM Canvas2D presentation/readback with checksum `2412021406753178770`, 6144 pixels / 24576 bytes, and byte-identical repeats; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed wasm-gc core `813/813`, scene `2/2`, browser validator `11/11`, smoke runner `4/4`, and the same Chrome DOM readback checksum with two stable runs on that pre-rebase tree only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. Canvas2D boundary `real-browser-canvas2d-dom-not-webgpu`; separately, two local headless software Chromium `161.0.8219.4` runs passed the bounded adapter/device/`queue.writeBuffer`/shader-pipeline/offscreen-readback probe under `webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3` (`tests/wasm_webgpu_probe/evidence/2026-12-30-run1.json`, `2026-12-30-run2.json`). A separate local bounded two-run headless software Chromium `161.0.8219.4` WebGPU presentation/readback probe on 2026-12-31 against verified `origin/main` `e385c03806efa15ee46fa81dde50d554b3d20554` passed with the Sun CPU-rendered 96x64 frame (6144 pixels / 24576 unpadded bytes), 384->512 padded upload, compiled `textureLoad` fullscreen-quad pipeline, offscreen `rgba8unorm` render/copy, and 24576-byte readback checksum `2412021406753178770` byte-identical to the CPU frame (`tests/wasm_webgpu_presentation_probe/evidence/2026-12-31-run1.md`, `2026-12-31-run2.md`, `2026-12-31-repeat.md`) under `webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`. Full Sun WebGPU renderer/host surface and GPU geometry rasterization remain unimplemented; hardware GPU, physical-browser L3, presentMs, and mobile hosts remain gaps/unknown, and the six-target parity contract excludes Web/WASM | `partial` |
| Renderer/backend policy | `moui_sun_renderer/backend/selector_test.mbt`; `moui_sun_renderer/gpu_presentation`; `docs/compatibility.md`; historical merged-main CI run `50534867927` at `f3d0b75` observed GPU proof contract `4/4`, Linux GLES package `7/7` and smoke pass, Windows D3D12 package `12/12` and WARP smoke pass with 11 accepted shared scenes repeat-identical matching GLES, while Linux Vulkan smoke skipped (no usable physical device) and Windows Vulkan/GLES runtime probes emitted exact loader SKIPs (`SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`, `SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`, `SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`, `SKIP: MoUI GLES proof skipped: GLES loader not found`). Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed presentation contract `11/11`, report validator `8/8`, Linux Vulkan package `13/13` with passing offscreen smoke (legacy checksum `6107042109939097997`, 16 features repeat-identical), Linux GLES package `11/11` and offscreen smoke (legacy checksum `13094778244054615789`, 16 features repeat-identical), Windows Vulkan package `13/13`, GLES shim `11/11`, D3D12 package `16/16`, D3D12 smoke `2/2` (legacy checksum `17774717492367158877`, 11 accepted shared scenes repeat-identical matching GLES, five strokes `gate-rejected-cpu-fallback`), and D3D12 presentation `3/3` on that pre-rebase tree only; both Linux virtual X11 routes and Windows hidden-HWND WARP route passed twice byte-identically with 4 frames, readback/repeat checksum `6107042109939097997`, resize `40x24` checksum `16119681303077079437`, zero fallback events, and virtual-only boundaries. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`, carrying final presentation evidence. GPU remains `partial`; virtual-window and offscreen behavior evidence only, not physical-desktop L3 or physical GPU hardware | `partial` |
| Text shaping | `checks/capabilities.json` marks `TextShaping` partial; historical merged-main CI run `50534867927` at `f3d0b75` observed `tests/text_conformance` 30/30, `tests/text_v2` 19/19, and `tests/text_v3` 23/23 with byte-identical reports across two runs; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed the same `30/30`, `19/19`, and `23/23` with byte-identical reports and summaries on that pre-rebase tree only. Historical pre-final PR #38 head `706b1c8` CI run `50768363811` observed the contract/wrapper tests, scripted proof 16/16 (`runtimeObserved=false`, `backend=scripted-fixture`), and host-local Linux HarfBuzz/CoreText/DirectWrite reports (7 cases each; 13/13/15 glyphs, 11/12/13 advances; repeat byte-identical) on that pre-final tree only; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2, carrying final shaping evidence. PR #37 also merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. Missing prerequisites emit explicit SKIP/compile-only status; no cross-platform glyph-id identity, full shaping, or physical-desktop L3 claim | `partial` |
| Accessibility | `moui_sun_renderer/accessibility` provides the portable core plus checked-in macOS NSAccessibility, Windows UIA, and Linux AT-SPI2 adapter packages over a shared deterministic host engine; historical merged-main CI run `50534867927` at `f3d0b75` observed build/link pass for all three, seams 14/14, two byte-identical 60/60 host-proof runs, and host engine 183/183. Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed seams `14/14`, host adapters `13/13`, two byte-identical `60/60` host-proof runs across Linux, macOS, and Windows, `accessibility_proof` `9/9` twice, and runtime probes macOS/Windows code `1` available without inspector/screen reader, Linux code `2` unavailable (`atspi_init` returned 2) on that pre-rebase tree only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. No inspector/screen-reader/physical-desktop L3 observation, and mobile bridges remain future work. | `partial` |
| Input/IME | `moui_sun_renderer/input/ime` provides the portable composition core plus checked-in macOS AppKit `NSTextInputClient`, Windows IMM32/WndProc, and Linux GTK IM context adapter packages over a shared pure-C host engine; historical pre-final PR #36 CI run `50618941578` attempt 2 at code head `3103bdd` observed focused tests `20/20`, pure-C engine `127/127`, byte-identical core `9/9` and desktop seam `48/48` proof repeats, Node tooling `18/18`, and all three desktop build/link routes passing on that pre-final tree only. PR #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975`; merged-main CI run `50790605648` was cancelled in macOS job `156739603226` while five jobs passed. The macOS fixture smoke observed required AppKit markers and the composition visual marker under `behavior-evidence-not-physical-desktop-L3` with candidate UI/L3 flags false; Linux GTK and Windows IMM32 runtime probes explicitly skipped. Historical merged-main CI run `50534867927` macOS job `155929363850` at `f3d0b75` and historical pre-rebase PR #37 CI run `50657952269` macOS job `156314066970` at code commit `0c82cbd` on old base `c576cfb` observed the earlier macOS-only fixture smoke; the latter predates the portable IME suite and is not cross-platform evidence. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`, carrying combined final-tree evidence. No external input-method session, candidate UI rendering, physical-desktop L3, or mobile bridge is observed, so `inputIme` remains `partial` | `partial` |
| Image loading | `moui_sun_renderer/renderer_image_codec_test.mbt` and `renderer_image_retry_test.mbt`; historical merged-main CI run `50534867927` at `f3d0b75` observed provider tests 186/186 pass for CPU codec/retry/lifecycle coverage; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed provider tests 186/186 on Linux (job `156314066959`), Windows (job `156314066876`), and macOS (job `156314066970`) on that pre-rebase tree only. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. CPU image-loading evidence only, not GPU image parity | `verified` |
| Layer/compositing | `checks/capabilities.json` marks `LayerCompositing` supported; renderer tests and `tests/golden` (historical merged-main CI run `50534867927` at `f3d0b75` observed 4/4 on Linux, Windows, and macOS) cover layers, masks, blends, filters, caching, and deterministic pixels. Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed native core 1030/1030 on Linux, 1018/1018 on macOS and Windows, and golden 4/4 across all three desktop jobs on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. | `verified` |
| API/release status | Released tag `0.12.2` points to commit `dd47a89`; GitHub release `MoUI-Sun 0.12.2` is live at `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.2`, published `2026-12-31T10:13:41Z`. Both public modules and the renderer/core pin pair are released at `0.12.2` over the released `0.12.1` baseline with the MoUI pin unchanged at the already-published registry release `wzzc-dev/moui@0.11.3`; the previous `0.12.1` release used the exact registry dependency `wzzc-dev/moui@0.11.3` unchanged at that release; owner approval for `0.12.2` was recorded 2026-12-31. Registry verification on 2026-12-31 via `moon search` reports `wzzc-dev/moui_sun@0.12.2` and `wzzc-dev/moui_sun_renderer@0.12.2`; a clean temporary consumer resolved both exact modules with no local path override and passed `moon check --target native` and `moon test --target native`. `checks/release-modules.json`, the maturity scorecard, release closure `17/17`, and readiness `46/46` validate the released state with `publicationClaimed: true`. Main CI run `52941214890` at commit `dd47a89` passed all six jobs; local `scripts/check-release.sh --full` passed 32 checks with 2 explicit SKIP. API stability remains `partial` because the release is pre-1.0 and makes no stable-API claim; no partial or unknown capability is promoted | `partial` |

The accessibility cell also cites `[sun-a11y-macos-delivered-events]`.
On 2027-01-01, PR #178 first-head CI run `53137350639` macOS job
`164547108800` compiled and linked the standalone macOS NSAccessibility
delivered-events probe against the shared pure-C engine and checked-in
adapter shim; the adapter announcement priority mapping was corrected to
public AppKit constants. Both runtime runs exited 0 at stage `window-session`
with an explicit SKIP because `NSApplication` could not establish a visible
key `NSWindow`, and normalized reports carried null observer/event fields with
all claims false; no delivered announcement/focus callback, observer
registration, payload, provenance, callback error, screen-reader delivery,
inspector observation, OS focus, physical-desktop L3, parity, timing, gate
pass, or superiority is claimed. Accessibility remains `partial`.

Continuation head `2e8025d7a41c705a4d84ca826498bef33ff72a22` (PR #178, task
`task_4b0b0faac182`, dispatch `ctx_5017c8f8b0c1`, base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) ported the hosted-runner
activation pattern: Regular policy with original/after capture and cleanup
restore, centered on-screen `320x180` frame from the main/available `NSScreen
visibleFrame` with 40 px margin, `alphaValue = 1.0`,
`NSRunningApplication activateWithOptions:(AllWindows | IgnoringOtherApps)`,
`[app activateIgnoringOtherApps:YES]`, `[window orderFrontRegardless]`,
`[window makeKeyAndOrderFront:nil]`, and a bounded `[app run]` monitor/deadline
pump (`pumpMaxMs=10000`, `monitorIntervalMs=150`, `maxAttempts=128`,
`diagnosticsCap=12`) reporting readiness only when `window.isVisible &&
window.isKeyWindow && app.keyWindow == window` is observed, with a bounded
pre-action recheck of the same predicate. PR CI run `53179760009` (run 557,
attempt 1, `pull_request`, created `2027-01-01T18:21:13Z`, completed
`2027-01-01T18:41:07Z`) passed all six jobs: macOS Sun lab `164680543081`
`18:21:15Z–18:24:21Z`, HarmonyOS `164680543388` `18:21:15Z–18:22:33Z`,
Windows `164680543404` `18:21:15Z–18:24:45Z`, Linux `164680543408`
`18:21:15Z–18:25:56Z`, iOS simulator `164680543432`
`18:31:16Z–18:34:12Z`, and Android `164680543449`
`18:21:15Z–18:41:06Z`; macOS step 18 build/run was
`18:22:48Z–18:23:07Z` and step 33 upload was `18:24:12Z–18:24:13Z`.
Artifact `moui-sun-macos-accessibility-events-evidence` (`18418270512`,
234656 bytes, API digest
`sha256:e058d93ebb44c3e12c2b13cb7f70299bffb2cf5bcad7a37658adffc3bc2bd238`)
matched size and SHA-256 on download; build status was `passed` for the
engine, checked-in shim, and probe with AppKit, Foundation,
ApplicationServices, CoreGraphics, objc, c++, and c++abi, with the macOS 14
`NSApplicationActivateIgnoringOtherApps` deprecation warning at probe line 1664
and duplicate `-lc++` linker warning. Extracted SHA-256 values were
`report.json` `a236361a15f67fb3cd34b91b001de1143a6bc26cd3911fbbaa3706c7fe3ea916`,
`repeat-report.json`
`2f858b9f9d416b7db7682929209c50787c3b38023a7f5e0d6253daf7e4ca4a50`,
`summary.json`
`d557adccaff644d163f2a08a8136d8aa1cf6aebc4ababf8b30b5a51e55fc56c8`,
`build/build-status.json`
`3c2a359cafed91ecbefe10ca57a887a4301dff0a885b74b1c2996e557cd3a691`,
`build/build.log`
`7e0f946e1012b8abd554c98ac2158841b24124233f1d1163f009070910934879`,
`run-1.log`
`14fbd7910376ae28ea39e22c1b5bbb58aa5f594e8aec57dee7aab80f81e264f5`, and
`run-2.log`
`64d180bbe9761ede0ef8b3d07d069e20682b7480943abb08f335fe5675d14a99`.
Both runs exited 0 with raw probe code `2` and normalized `skipped` at stage
`delivered-events-unobserved` with exact reason `SKIP: In-process self-pid
AXObserver callbacks did not observe any delivered Sun announcement/focus
notification within the bounded CFRunLoop pump; posted notifications were not
delivered to the registered observer on this runner`. Activation telemetry
observed `activationPolicyOriginal=prohibited`,
`activationPolicyAfter=regular`, `windowOnScreen=true`, `windowAlphaOne=true`,
`attemptCount=1`, `elapsedMs=400/349`, `diagnosticsEmitted=1`,
`diagnosticsSuppressed=0`, `budgetExhausted=false`, `activationFailed=false`,
`timerMonitorScheduled=true`, `deadlineTimerScheduled=true`,
`appRunExecuted=true`, `keyWindowReadyObserved=true`, and pre-action
`keyWindowRecheckAttemptCount=1`, `keyWindowRecheckElapsedMs=2/4`,
`keyWindowRecheckBudgetExhausted=false`, `keyWindowRecheckReady=true`; initial
diagnostics recorded `windowVisible=true`, `windowKey=false`,
`keyWindowMatches=false`, `ready=false` at `elapsedMs=153/127` before the pump
observed readiness. Reports carry observed skip boundary
`macos-nsaccessibility-adapter-delivered-events-not-observed-on-host`,
`observation=null`, `checksum=null`, `failureEvidence=null`, and all claims
false. Cleanup reached observer setup: adapter/engine/observer created and
disposed, observer notifications and run-loop source removed, observer
released, bridge detach verified, window created/closed, activation policy
restored, activation monitor invalidated, retained elements before/after
dispose `3` and `0`. Summary records `repeatStable=true`, `repeatChecksum=null`,
`repeatMismatch=null`, and `exitCode=0`; canonical activation/skip facts repeat
identically while run-local `runId`, `generatedAt`, and elapsed telemetry
differ. The declared pass boundary was not achieved; no delivered
announcement/focus callback, observer notification name, callback-error count,
payload, provenance, screen-reader delivery, inspector observation, OS focus,
physical-desktop L3, parity, timing, gate pass, or superiority is claimed.
Accessibility remains `partial`.

A bounded repair continuation at head
`f89ad7064af5c6ffa879396715a36e3d860063ab` (task item 610, base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`) fixes the observer callback-context
defect by passing the stable `&callbackContext` pointer instead of `NULL` to
both `AXObserverAddNotification` calls; `callbackContext` is declared before
observer creation and remains alive through registration, the bounded
`CFRunLoop` pump, validation, and cleanup, while the callback's null-refcon
guard remains in place and cannot reach delivered-event success. The focus
payload contract now requires a present empty info dictionary without
message/priority/raw keys, without weakening notification names, ordering,
provenance, or validator fields. PR CI run `53201889242` (attempt 3,
`pull_request`, all six jobs success) at head
`f89ad7064af5c6ffa879396715a36e3d860063ab` passed macOS job `164765572278`
(runner `GitHub Actions 1000006572`) `2027-01-01T22:09:40Z–22:11:14Z`; steps
8 formatting `22:09:56Z–22:09:58Z`, 9 core tests `22:09:58Z–22:10:11Z`, 14
macOS NSAccessibility bridge build `22:10:16Z–22:10:18Z`, 15 build report
`22:10:18Z`, 16 seam tests/proof twice `22:10:18Z–22:10:21Z`, 17 runtime
query/action twice `22:10:21Z–22:10:22Z`, 18 delivered-events build/run twice
`22:10:22Z–22:10:29Z`, and 33 upload `22:11:07Z–22:11:08Z` all succeeded.
Artifact `moui-sun-macos-accessibility-events-evidence` (`18427789265`,
241111 bytes, GitHub digest
`sha256:029f58934c2746b6b94190dc7d489d8db35ab2938dd9b624e9d62babe49fb9bf`,
created `2027-01-01T22:11:08Z`) matched on downloaded ZIP SHA-256. Runtime
host facts were macOS `26.7.3` build `25G342` arm64, AppKit
`com.apple.AppKit` `2685.70.102` (`6.9`), WindowServer available,
`AXIsProcessTrusted=true`; activation telemetry repeated
`activationPolicyOriginal=prohibited`, `activationPolicyAfter=regular`,
`windowOnScreen/windowAlphaOne/windowVisible/windowKey/windowKeyMatches=true`,
`keyWindowReadyObserved=true`, `keyWindowRecheckReady=true`,
`attemptCount=1`, `elapsedMs=343`/`340`, `diagnosticsEmitted=1`,
`diagnosticsSuppressed=0`, `budgetExhausted=false`, and
`activationFailed=false`. The self observer registrations
`AXAnnouncementRequested` and `AXFocusedUIElementChanged` both succeeded on
the application element; both runs passed with `callbackCount=2`,
`callbackErrorCount=0`, order announcement then focus. The announcement
payload carried `Status ready`, priority `50` medium, raw keys
`AXAnnouncementKey`/`AXPriorityKey`, and self-pid `AXApplication` provenance;
the focus payload carried a present empty info dictionary, no message or
priority, and retained self-pid `AXButton` provenance `Save`/`Save changes`/
`AXFocused=true`. Cleanup removed notifications and run-loop source, released
the observer, verified bridge detach, restored activation policy, invalidated
the monitor, retained elements went `3` to `0`, all retained handles were
false, and publish/announce/focus statuses were `0` accepted. Summary
observation and repeat checksum are SHA-256
`8f550d4bd90ecde9cd555fd372c83e15ba6c6a9490f359e060cc2266a905b6db`,
`repeatStable=true`, `repeatMismatch=null`, `exitCode=0`; both reports
validated as `valid`/`passed` with no explicit SKIP. Build status was `passed`
with `deliveredEventsObserved=false` only as its build-only boundary and
probe status `not-run-by-build-script`; the build log carried the macOS 14
`NSApplicationActivateIgnoringOtherApps` warning at probe line 1665 and
duplicate `-lc++` warning. The bounded pass boundary
`macos-hosted-runner-sun-nsaccessibility-adapter-delivered-announcement-focus-notifications-not-voiceover-not-inspector-not-os-focus-not-physical-desktop-L3`
was achieved by delivered callbacks, payload/provenance, repeat identity,
cleanup zero-retained, and validator success. Accessibility remains `partial`;
no VoiceOver/screen-reader delivery, Accessibility Inspector/XCTest
observation, OS keyboard focus, physical-desktop L3, accessibility parity,
timing, hardware GPU, quiet host, ADR 0084 gate pass, competitor superiority,
promotion, or release approval is claimed. The preceding skip paragraph and
bullet record historical heads only.

The local baseline commands are:

```sh
moon test tools/capabilities --target native
moon test moui_sun_renderer --target native
moon test tests/golden --target native
moon run tests/text_conformance --target native -- --out artifacts/text-conformance
moon run tests/text_v2 --target native -- --out artifacts/text-v2
moon run tests/text_v3 --target native -- --out artifacts/text-v3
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
   `tests/text_v3/cases.mbt`: CJK clusters and fallback, combining marks, emoji
   ZWJ sequences, shared bidi plans, bounded UBA embedding/override/isolate
   levels, level-based reordering, canonical bracket mirroring, BD16
   canonical-equivalent bracket pairing, Unicode 16 BN/LRM/RLM/ALM classes,
   line breaking, font fallback, COLR/CPAL layer masks, and bounded COLR v1
   gradient/transform paint. Compare cluster boundaries, caret positions,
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

- `sun-pr37-prerebase-head` — `repository` — <https://github.com/moui-mbt/moui_sun/commit/0c82cbd492edaf9e7bcb0fdbbcf0a4dbd75d01b3>; supports observed pre-rebase PR #37 code commit `0c82cbd492edaf9e7bcb0fdbbcf0a4dbd75d01b3`, based on then-`origin/main` `c576cfb9825f0cc7c89a1bb74370e77d465a2a3c` before PR #36 merged; CI run `50657952269` observed that pre-rebase head and the original evidence-docs commit followed it, but the run is not CI evidence for the combined rebased tree. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`, carrying final combined-tree evidence without overwriting merged PR #32/#34 evidence; historical merged baseline `f3d0b7506622a66a8ea6f0bdf5d1a69954c45c7f` remains recorded separately
- `sun-desktop-route` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the checked-in matrix is valid and covers the catalog exactly`; historical merged-main CI run `50534867927` at commit `f3d0b75` observed native core `1030/1030` on Linux (job `155929363786`), `1018/1018` on macOS (job `155929363850`), and `1018/1018` on Windows (job `155929363640`); historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed all six jobs pass, with native core `1030/1030` Linux (job `156314066959`) and `1018/1018` macOS (job `156314066970`) and Windows (job `156314066876`), plus bounded virtual-window proofs recorded separately on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`; native CI route evidence only, not physical-desktop L3
- `sun-mobile-gap` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown`; historical merged-main CI run `50534867927` at commit `f3d0b75` observed iOS job `155929363469` pass simulator proof (`6/6` host tests, checksum `2412021406753178770`, CoreText status `0`), Android job `155929363730` pass host `1024/1024`, GLES package `12/12` host-simulated, whitebox `7/7`, NDK compile/link both ABIs, and a verified `233966`-byte API-35 APK (SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`) while skipping emulator boot on inaccessible `/dev/kvm`, and HarmonyOS job `155929363667` pass host `9/9` twice while skipping OHOS build because `OHOS_NDK_HOME` is unset; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed iOS combined native `16/16` and capability validator `13/13` plus `SKIP: CoreSimulator has no available devices; install an iOS simulator runtime in Xcode`; Android host `1024/1024`, GLES package `12/12`, presentation white-box `11/11` host-simulated/compile-only, device-proof gate `9/9`, verified proof APK SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`, and `SKIP: /dev/kvm exists but is not readable/writable by runner; KVM acceleration is unavailable to this host user`; HarmonyOS host `9/9` twice plus `SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host (SKIP: no OHOS build observed)` on that pre-rebase tree only; PR #34 later merged as `363e6096d1412bf27e5889ae21bd4c1f6c88aacc` with final head `9a1df22e1ed1faa12677483b875ac92adae90c87` passing PR CI run `50604487556` and merged-main CI run `50606046050`, PR #36 merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` with final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passing PR CI run `50629631975` while merged-main CI run `50790605648` attempt 1 cancelled in macOS job `156739603226` and passed the other five jobs, PR #37 merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` with final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passing PR CI run `50794680033` and merged-main CI run `50950272739`, and PR #38 merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` with final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passing PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2; Android/HarmonyOS capability cells remain `unknown`, and the bounded iOS simulator mapping is recorded in `sun-ios-capabilities`
- `sun-ios-capabilities` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown`; historical pre-final PR #34 head `04670be17987e01455f2096e612402967f05bcf1` CI run `50600083489` (attempt 1 cancelled overall; iOS job `156132794316` passed) artifact `moui-sun-ios-proof` observed route proof checksum `2412021406753178770`, CoreText status `0`, combined native tests `16/16`, and two byte-identical 17-capability report launches on `iOS 26.2` runtime / `iPhone 16e` (`UDID 9BCEBB3C-0C28-41F3-AB47-A863C2F4A483`) at logical `48x32` / scale `2`, mapping 13 iOS cells `supported` and `Clip`, `TextShaping`, `EmojiText`, `AsyncImage` bounded `partial` under boundary `ios-simulator-cpu-coretext-not-physical-device-L3`; simulator CPU/CoreText/CALayer behavior only. PR #34 later merged as `363e6096d1412bf27e5889ae21bd4c1f6c88aacc` after final head `9a1df22e1ed1faa12677483b875ac92adae90c87` passed PR CI run `50604487556` and merged-main CI run `50606046050`, but the capability mapping remains the historical simulator observation from head `04670be`; with Android/HarmonyOS cells `unknown`, physical-device L3/Metal/accessibility unobserved
- `sun-web-scope` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown`; historical merged-main CI run `50534867927` Linux job `155929363786` observed wasm-gc core `813/813` and scene `2/2` tests; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed wasm-gc core `813/813` and scene `2/2` on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`; records that separate wasm-gc partial evidence lives in `wasmWebEvidence` while mobile wasm hosts stay unknown and Android/HarmonyOS capability cells stay `unknown`
- `sun-browser-smoke` — `local` — `scripts/run-wasm-browser-smoke.mjs`; `node scripts/run-wasm-browser-smoke.mjs`; CI step `Run wasm-gc real-browser Canvas2D smoke`; historical merged-main CI run `50534867927` Linux job `155929363786` artifact `moui-sun-wasm-browser-evidence` observed headless Google Chrome `158.0.8127.88` pass with `putImageData`/`getImageData`, checksum `2412021406753178770` over `6144` pixels / `24576` bytes, and byte-identical repeats; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed browser validator `11/11`, smoke runner `4/4`, Chrome `158.0.8127.88`, checksum `2412021406753178770`, and two byte-identical runs on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`; boundary `real-browser-canvas2d-dom-not-webgpu`
- `sun-webgpu-probe` — `local` — `tests/wasm_webgpu_probe/evidence/2026-12-30-run1.json` and `tests/wasm_webgpu_probe/evidence/2026-12-30-run2.json`; `node scripts/run-wasm-webgpu-probe.mjs` with temporary `PATH` symlink `chrome` to Playwright Google Chrome for Testing `161.0.8219.4`; test `accepts both checked-in Chromium 161 repeat reports with pinned passed evidence`; two bounded local runs on 2026-12-30 observed fallback SwiftShader adapter (vendor `google`, architecture `swiftshader`, two-run repeat-identical adapter/device/shader/render/readback evidence), byte-identical `GPUQueue.writeBuffer` checksum `2096891117326275824`, compiled shader and created render pipeline, and 4x4 all-red offscreen readback checksum `16824045258827521797`; reports match except `generatedAt` and `browser.remoteDebuggingPort`; boundary `webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`; browser-platform capability observation on headless software Chromium (SwiftShader/Vulkan) on this shared, busy host only, not hardware GPU, physical-browser L3, presentMs, paired performance, gate pass, capability promotion, or full Sun WebGPU rendering/presentation
- `sun-webgpu-presentation-probe` — `local` — `tests/wasm_webgpu_presentation_probe/evidence/2026-12-31-run1.md`, `2026-12-31-run2.md`, and `2026-12-31-repeat.md`; `node scripts/run-wasm-webgpu-presentation-probe.mjs` with temporary `PATH` symlink `chrome` to Playwright Google Chrome for Testing `161.0.8219.4`, validated with `tools/validate-wasm-webgpu-presentation-report.mjs` and `--repeat`; test `accepts passed, honest unavailable, and skipped evidence forms and rejects fabricated presentation claims`; two bounded local runs on 2026-12-31 against verified base `e385c03806efa15ee46fa81dde50d554b3d20554` (reports generated `2026-12-30T17:41:37.708Z` and `2026-12-30T17:42:03.872Z`) observed the real DOM Canvas2D wasm smoke supplying the Sun CPU-rendered 96x64 frame (6144 pixels / 24576 unpadded bytes, 384-byte source rows), a fallback SwiftShader adapter, real device/queue, 384->512 padded `writeTexture` upload (128 padding bytes/row, 32768 padded bytes), compiled WGSL `textureLoad` fullscreen-quad module (0 errors, `vertex_main`/`fragment_main`) and created render pipeline, one executed render pass and draw into an offscreen `rgba8unorm` target (usage 17), one copy (`bytesPerRow` 512, `rowsPerImage` 64, 32768-byte readback buffer usage 9), mapped readback stripped to 24576 bytes with checksum `2412021406753178770` byte-identical to the Sun CPU frame, and counters of one upload/shader module/pipeline/render pass/draw call/copy/submitted command buffer; reports match except `generatedAt` and `browser.remoteDebuggingPort`; boundary `webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`; bounded WebGPU presentation/readback of the Sun CPU frame on headless software Chromium (SwiftShader/Vulkan) on this shared, busy host only, not a production Sun WebGPU renderer or host surface, GPU geometry rasterization, hardware GPU, physical-browser L3, quiet-host timing, gate pass, parity, capability promotion, or ranking evidence
- `sun-backend` — `local` — `moui_sun_renderer/backend/selector_test.mbt`; `moon test moui_sun_renderer/backend --target native`; test `macOS with a compatible native surface selects Metal`; supports backend policy behind `sun-raster` (macOS Metal; Linux Vulkan/GLES; Windows D3D12 > Vulkan > GLES; CPU fallback). Historical merged-main CI run `50534867927` at commit `f3d0b75` observed GPU proof contract `4/4`, Linux GLES package `7/7` and smoke pass on Mesa `25.2.8-0ubuntu0.24.04.5` with legacy checksum `13094778244054615789` and 16 repeat-identical features, Windows D3D12 package `12/12` and WARP smoke pass with legacy checksum `17774717492367158877` and 11 accepted shared scenes repeat-identical matching GLES; Linux Vulkan smoke skipped with no usable physical device and Windows Vulkan/GLES runtime probes emitted exact loader SKIPs (`SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`, `SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`, `SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`, `SKIP: MoUI GLES proof skipped: GLES loader not found`). Historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed GPU proof contract `4/4`, Linux Vulkan package `13/13` and offscreen smoke pass on llvmpipe with legacy checksum `6107042109939097997` and 16 repeat-identical features, Linux GLES package `11/11` and offscreen smoke pass with legacy checksum `13094778244054615789` and 16 repeat-identical features, Windows Vulkan package `13/13`, GLES shim package `11/11`, D3D12 package `16/16`, D3D12 smoke `2/2` with WARP legacy checksum `17774717492367158877`, 11 accepted shared scenes repeat-identical matching GLES, and five strokes `gate-rejected-cpu-fallback` on that pre-rebase tree only; virtual-window presentation is cited separately. PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`. GPU coverage remains partial offscreen and virtual-window evidence, not physical-desktop L3 or physical GPU hardware
- `sun-gpu-presentation-contract` — `local` — `moui_sun_renderer/gpu_presentation/presentation_wbtest.mbt`; `moon test moui_sun_renderer/gpu_presentation --target native`; test `host mock presenter observes exact acquire render readback present resize dispose order`; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` observed `11/11` presentation contract/report tests on Linux job `156314066959` and Windows job `156314066876` on that pre-rebase tree only; covers typed loader-missing, ICD-missing, surface-unavailable, swapchain-unsupported, present-failed, acquire-timeout, resize-needed, readback-failed, init-failed, and invalid-target errors, deterministic report serialization and boundaries, exact acquire/render/readback/present/resize/dispose ordering, and one-shot permanent CPU fallback without per-frame GPU retry; deterministic host-mock evidence only, not GPU runtime; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-gpu-presentation-validator` — `local` — `scripts/gpu-presentation-report.test.mjs`; `node --test scripts/gpu-presentation-report.test.mjs`; test `validator accepts passed reports for all three backends and virtual boundaries`; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` observed `8/8` on that pre-rebase tree only; enforces deterministic report schema field order, `passed`/`skipped`/`compile-only`/`incomplete` statuses, allowed virtual/unavailable/compile-only boundaries, driver/font/window metadata, frames/readback/repeat checksum parity, fallback counters, explicit SKIP/failure reasons, and rejection of fabricated physical-desktop L3 or physical GPU hardware claims; deterministic schema/parser evidence only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-gpu-presentation-linux-proof` — `local` — `scripts/run-gpu-presentation-linux.mjs`; `node scripts/run-gpu-presentation-linux.mjs --backend vulkan` and `node scripts/run-gpu-presentation-linux.mjs --backend gles`; CI steps `Run Vulkan native-window presentation proof twice under Xvfb` and `Run GLES native-window presentation proof twice under Xvfb`; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` observed both pass twice byte-identically under Xvfb `:99` screen `320x240x24` on that pre-rebase tree only. Vulkan reported driver `llvmpipe`, driver version `104865800`, adapter `llvmpipe (LLVM 20.1.2, 256 bits)`, adapter kind `cpu-software-rasterizer`, API `Vulkan 1.4.318`, window `x11-window`, format `bgra8-unorm-swizzle-rgba8`, 4 presented frames, readback/repeat checksum `6107042109939097997`, resize `40x24` checksum `16119681303077079437`, zero fallback events, canonical report SHA-256 `10f8d99a6f8c1a36219f099ebac66a7fc6cd2f0e83a54fd29ed1b0b623106381`; GLES reported driver `llvmpipe`, driver version `OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, adapter `llvmpipe (LLVM 20.1.2, 256 bits)`, API `GLES 2.0 / EGL 1.5`, window `x11-egl-window`, format `egl-window-rgba8`, 4 frames, same checksums and resize counters, zero fallback events, canonical report SHA-256 `b73a2fcbe2e7835340174f1d31582e895a94e7df2e9c0ec66ece9d8b521253e8`; boundary `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`; virtual-window behavior evidence only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-gpu-presentation-windows-proof` — `local` — `scripts/run-gpu-presentation-windows.mjs`; `node scripts/run-gpu-presentation-windows.mjs`; CI step `Run D3D12 hidden-HWND presentation proof twice`; historical pre-rebase PR #37 CI run `50657952269` Windows job `156314066876` at code commit `0c82cbd` on old base `c576cfb` observed the hidden Win32 HWND + DXGI `CreateSwapChainForHwnd` route pass twice byte-identically under `hidden-hwnd-warp-not-physical-desktop-L3` on that pre-rebase tree only: driver `warp`, driver version `DXGI adapter vendor=0x1414 device=0x008c; feature level 11_0`, adapter `Microsoft Basic Render Driver`, API `Direct3D 12 feature level 11_0`, window `hidden-win32-hwnd`, format `dxgi-bgra8-unorm`, 4 presented frames, readback/repeat checksum `6107042109939097997`, resize `40x24` checksum `16119681303077079437`, zero fallback events, canonical report SHA-256 `00c4dd84a4a322ed2790d530cb222bf1501bbcc7c95752f92c91d0eafde1bd7b`; hidden-HWND WARP virtual/headless behavior evidence only, with compile-only or unavailable SKIP when swapchain/Present support is absent; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-text-catalog` — `local` — `tools/capabilities/capabilities_test.mbt`; `moon test tools/capabilities --target native`; test `sun capability catalog is complete and uses the owned labels`; historical merged-main CI run `50534867927` Linux job `155929363786` observed it pass `3/3`; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` re-observed `3/3` on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-text-conformance` — `local` — `tests/text_conformance/cases.mbt`; `moon run tests/text_conformance --target native -- --out artifacts/text-conformance`; cases `cjk.clusters.mixed_scripts`, `bidi.visual.latin_hebrew`, `emoji.zwj.cluster`; historical merged-main CI run `50534867927` Linux job `155929363786` observed `30/30` with report and summary byte-identical across two runs; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` re-observed `30/30` with byte-identical reports and summaries across two runs on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-text-v2` — `local` — `tests/text_v2/cases.mbt`; `moon run tests/text_v2 --target native -- --out artifacts/text-v2`; cases `bidi.rtl_base.multiple_runs`, `bidi.brackets.display_mirroring`, `color.model.colr_v0_cpal_v1`, `renderer.color.pixels_alpha`, `renderer.pixels.byte_stable`; historical merged-main CI run `50534867927` Linux job `155929363786` observed `19/19` with byte-identical reports across two runs; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` re-observed `19/19` with byte-identical reports and summaries on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-text-v3` — `local` — `tests/text_v3/cases.mbt`; `moon run tests/text_v3 --target native -- --out artifacts/text-v3`; cases `uba.isolate.nested`, `uba.reorder.level_sample`, `bidi.brackets.nested_canonical`, `color.v1.linear_gradient`, `color.v1.malformed_fallback`; historical merged-main CI run `50534867927` Linux job `155929363786` observed `23/23` with byte-identical reports across two runs; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` re-observed `23/23` with byte-identical reports and summaries on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final rebased head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-ime-core` — `local` — `tests/ime_proof/main.mbt`; `moon run tests/ime_proof --target native -- --out artifacts/ime`; checks `start-update-commit`, `cancel-selection`, `consecutive-compositions`, `empty-preedit`, `caret-around-preedit`, `grapheme-and-bidi`, `anchor`, `errors-and-limits`, `serialization-and-diff`; historical pre-final PR #36 CI run `50618941578` attempt 2 at code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3` observed `9/9` checks twice per desktop job with byte-identical reports (SHA-256 `324dc6ee6ab287d040f0cba69c0ed3a4b0644f84c6895cce3696d583de447d12`) under boundary `portable-ime-core-deterministic-not-platform-runtime-observation`; PR #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975`, with merged-main CI run `50790605648` attempt 1 cancelled in macOS job `156739603226` while the other five jobs passed; this run records the historical pre-final tree only
- `sun-ime-hosts` — `local` — `tests/ime_hosts_proof/main.mbt`; `moon run tests/ime_hosts_proof --target native -- --out artifacts/ime-hosts`; test `macOS, Windows, and Linux deterministic host seams share the bridge contract`; historical pre-final PR #36 CI run `50618941578` attempt 2 at code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3` observed focused MoonBit tests `20/20`, pure-C host-engine checks `127/127`, and `48/48` seam checks twice across 3 platforms with byte-identical reports (SHA-256 `d78b611b18b5eff8e8a67e0321255a7f61de1525d8487bfe57825433d9b3d760`) under boundary `deterministic-host-engine-seam-not-native-ime-runtime-or-physical-desktop-L3` on that pre-final tree only; PR #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975` (merged-main CI run `50790605648` attempt 1 cancelled in macOS job `156739603226`, other five jobs passed)
- `sun-ime-desktop-routes` — `local` — `scripts/ime-desktop/build.sh`; `bash scripts/ime-desktop/build.sh`; test `desktop IME bridge build/link routes emit explicit SKIP when OS SDKs or runtime prerequisites are unavailable`; historical pre-final PR #36 CI run `50618941578` attempt 2 at code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3` observed all three desktop bridge build/link routes passing (macOS AppKit `NSTextInputClient`, Windows IMM32/WndProc, Linux GTK IM context), pure-C host-engine `127/127`, and Node IME validator/runner tests `18/18` on that pre-final tree only; runtime probes explicitly skipped under `native-api-probe-only-not-input-method-session-composition-or-candidate-ui-rendering-or-physical-desktop-L3`, and compile/link plus seams are not runtime composition observations; PR #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975` (merged-main CI run `50790605648` attempt 1 cancelled in macOS job `156739603226`, other five jobs passed)
- `sun-ime-macos-smoke` — `local` — `tests/macos_sun_ime_smoke/main.mbt`; `node scripts/ime-desktop/run-macos-smoke.mjs`; test `required AppKit NSTextInputClient markers and composition visual marker`; historical pre-final PR #36 CI run `50618941578` attempt 2 macOS job `156195088591` at code head `3103bddf81aaa43a01165f49c6d053bf245d4fc3` observed exit 0, required AppKit markers, and the composition visual marker under boundary `behavior-evidence-not-physical-desktop-L3` with `compositionVisualObserved`, `nativeImeSmokeObserved`, and `imeCompositionObserved` true while `candidateUiRenderingObserved` and `physicalDesktopL3Observed` remain false on that pre-final tree only; PR #36 later merged as `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` after final head `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` passed PR CI run `50629631975` (merged-main CI run `50790605648` attempt 1 cancelled in macOS job `156739603226`, other five jobs passed)
- `sun-text-shaping-contract` — `local` — `tests/text_shaping/text_shaping_test.mbt`; `moon test moui_sun/text/shaping moui_sun/text/shaping/linux moui_sun/text/shaping/macos moui_sun/text/shaping/windows tests/text_shaping --target native`; test `text shaping runner yields deterministic passing scripted cases`; historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` attempt 2 observed the contract/wrapper step pass on Linux job `156671902800`, macOS job `156671848115`, and Windows job `156671946802`, with 16/16 scripted cases and explicit `runtimeObserved=false`/`backend=scripted-fixture` on that pre-final tree only; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2
- `sun-text-shaping-scripted` — `local` — `tests/text_shaping/main.mbt`; `moon run tests/text_shaping --target native -- --out artifacts/text-shaping-scripted`; test `text shaping report and summary are repeat-identical`; historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` attempt 2 observed 16/16 cases, 21 glyphs, 18 advances, report/summary byte-identical across repeats on all desktop jobs, report checksum `c123a6254e779b9df280c23c8befa537faf3e94bf3cdc4f810ef6a88eb15f5d7`, report SHA-256 `8726efdcd25555f449582a26d441d91fa5fb26b55b7557ff28d4a030071b8d0b`, summary SHA-256 `b964f81084b3226afc6726b2db946c6e63019424fe118233c38d1f8719cebc62` on that pre-final tree only; boundary `scripted-contract-fixtures`; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2
- `sun-text-shaping-linux` — `local` — `scripts/text-shaping/build-linux.sh`; `bash scripts/text-shaping/build-linux.sh`; historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` attempt 2 Linux job `156671902800` artifact `moui-sun-linux-text-shaping-evidence` observed HarfBuzz `8.3.0` on Linux `7.0.0-1020-azure`, 7 cases, 13 glyphs, 11 advances, 0 skipped, repeat byte-identical, report checksum `1063fa411b757055439089104db0d6eb30db2e0046dc59df515df702f8a8802b`, report SHA-256 `90d2819fa9cf569e6a5d99ea999ac21b094bd6e463d0053d1fc592d10e7a5213`, and observed DejaVuSans.ttf/NotoSansDevanagari-Regular.ttf SHA-256 metadata on that pre-final tree only; boundary `host-local-system-font-runtime-observation; not cross-platform identical glyph ids and not physical-desktop L3`; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2
- `sun-text-shaping-macos` — `local` — `scripts/text-shaping/build-macos.sh`; `bash scripts/text-shaping/build-macos.sh`; historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` attempt 2 macOS job `156671848115` artifact `moui-sun-macos-text-shaping-evidence` observed CoreText system framework on macOS `26.7.3`, 7 cases, 13 glyphs, 12 advances, 0 skipped, repeat byte-identical, report checksum `7f184861903a016291028d22b1f0f33cc799de7c7d9d604dfdbd3dc04205f6f9`, report SHA-256 `50f87f6bf3676fd73580f189d2d5fa97680594a4f7107a4d25a52ff90dbd38c7`, and observed Helvetica/GeezaPro/ITFDevanagari font SHA-256 metadata on that pre-final tree only; boundary `host-local-system-font-runtime-observation; not cross-platform identical glyph ids and not physical-desktop L3`; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2
- `sun-text-shaping-windows` — `local` — `scripts/text-shaping/build-windows.ps1`; `pwsh -NoProfile -File scripts/text-shaping/build-windows.ps1`; historical pre-final PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` attempt 2 Windows job `156671946802` artifact `moui-sun-windows-text-shaping-evidence` observed DirectWrite DLL `6.2.20348.6016` on Windows NT `10.0.20348.0`, 7 cases, 15 glyphs, 13 advances, 0 skipped, repeat byte-identical, report checksum `717556c58bb115422a893b9792a936d895d62c7990778b7eb6334a737a0fa1aa`, report SHA-256 `34743494de9aa2a850e2ebb13296a17ca5b89f37e78a59b9f22475023a823b05`, and observed calibri/segoeui/Nirmala font SHA-256 metadata on that pre-final tree only; boundary `host-local-system-font-runtime-observation; not cross-platform identical glyph ids and not physical-desktop L3`; PR #38 later merged as `dc3d8e3a5200e1ab96607599363667cf4af9c671` after final head `fc58d11fc6843e375f74b5feadb236fa3c50ce56` passed PR CI run `50951682866` attempt 2 and merged-main CI run `50953386546` attempt 2
- `sun-ime-smoke` — `local` — `tests/macos_sun_ime_smoke/main.mbt`; `moon run tests/macos_sun_ime_smoke --target native`; smoke `native_ime_runtime_smoke=true`; historical merged-main CI run `50534867927` macOS job `155929363850` observed it pass with exit 0 and `NSTextInputClient` markers under boundary `behavior-evidence-not-physical-desktop-L3`; historical pre-rebase PR #37 CI run `50657952269` macOS job `156314066970` at code commit `0c82cbd` on old base `c576cfb` re-observed `macos_sun_ime_smoke: passed` with exit 0 on that pre-rebase tree only, but that run predates PR #36's portable IME suite and is not cross-platform IME evidence; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-images` — `local` — `moui_sun_renderer/renderer_image_codec_test.mbt`; `moon test moui_sun_renderer --target native`; test `sun renderer decodes jpeg data uri and local files`; historical merged-main CI run `50534867927` Linux job `155929363786` observed provider `186/186` pass; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed provider `186/186` on Linux job `156314066959`, Windows job `156314066876`, and macOS job `156314066970` on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-layers` — `local` — `moui_sun_renderer/renderer_test.mbt`; `moon test moui_sun_renderer --target native`; test `sun renderer nested layers with opacity compositing`; historical merged-main CI run `50534867927` observed native core pass across Linux (job `155929363786`), macOS (job `155929363850`), and Windows (job `155929363640`); historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed native core `1030/1030` Linux and `1018/1018` macOS/Windows on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-golden` — `local` — `tests/golden/golden_test.mbt`; `moon test tests/golden --target native`; test `golden scenes match the checked-in pixel baselines`; historical merged-main CI run `50534867927` observed `4/4` on Linux, macOS, and Windows desktop jobs; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed `4/4` on Linux job `156314066959`, macOS job `156314066970`, and Windows job `156314066876` on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-a11y-core` — `local` — `tests/accessibility/accessibility_test.mbt`; `moon test tests/accessibility --target native`; tests `role catalog labels every bounded role and exposes default actions`, `builder enforces depth, children, text, bounds, and focus limits`, `all semantic actions dispatch and every action has a stable label`, `structural diff reports added, updated, removed, reordered, and focus changes`; local run observed `12/12` and historical merged-main CI run `50534867927` Linux core package run observed `1030/1030` including the package; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed core `1030/1030` Linux and `1018/1018` macOS/Windows including the package on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-a11y-proof` — `local` — `tests/accessibility_proof/main.mbt`; `moon run tests/accessibility_proof --target native -- --out artifacts/accessibility`; checks `tree-preorder`, `focus-order`, `focus-next-wrap`, `focus-previous-wrap`, `hit-test-deepest`, `press-action`, `set-value-action`, `live-region-announcement`, `diff-kinds`; historical merged-main CI run `50534867927` Linux job `155929363786` observed `9/9` checks twice with byte-identical reports; historical pre-rebase PR #37 CI run `50657952269` Linux job `156314066959` at code commit `0c82cbd` on old base `c576cfb` re-observed `9/9` twice on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-a11y-hosts` — `local` — `tests/accessibility_hosts/accessibility_hosts_test.mbt`; `moon test moui_sun_renderer/accessibility/host_engine moui_sun_renderer/accessibility/macos moui_sun_renderer/accessibility/windows moui_sun_renderer/accessibility/linux tests/accessibility_hosts --target native`; tests `macOS, Windows, and Linux deterministic seams share the bridge contract` and per-adapter dispose/idempotence checks; historical merged-main CI run `50534867927` observed `14/14` across the Linux, macOS, and Windows jobs; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed seams `14/14` and host adapters `13/13` across desktop jobs on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-a11y-host-proof` — `local` — `tests/accessibility_hosts_proof/main.mbt`; `moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts`; historical merged-main CI run `50534867927` observed `60/60` checks twice across macOS, Windows, and Linux seams with byte-identical reports and `183/183` host-engine checks; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed `60/60` twice with byte-identical reports across Linux, macOS, and Windows (the `183/183` host-engine count remains historical main evidence only) on that pre-rebase tree only; boundary `deterministic-host-engine-seam-not-native-runtime-inspector-or-screen-reader`; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`
- `sun-a11y-linux-route` — `local` — `scripts/accessibility-desktop/build-linux.sh`; `bash scripts/accessibility-desktop/build-linux.sh`; historical merged-main CI run `50534867927` observed build/link pass for all three desktop adapters, Linux AT-SPI2 shim compile/link, `183/183` host-engine checks, and runtime probes: macOS/Windows code `1` available without inspector or screen reader, Linux code `2` unavailable because `atspi_init` returned 2; historical pre-rebase PR #37 CI run `50657952269` at code commit `0c82cbd` on old base `c576cfb` re-observed runtime probes macOS/Windows code `1` available without inspector or screen reader and Linux code `2` unavailable because `atspi_init` returned 2 on that pre-rebase tree only; PR #37 later merged as `af2812dbe7091ba88bd418297c32b64d556a9c62` after final head `915d74415722ac4daa990a36b8f1c1a3c9488df0` passed PR CI run `50794680033` and merged-main CI run `50950272739`; compile/link and deterministic-route evidence only, not inspector, screen-reader, or physical-desktop L3 proof
- `sun-release` — `local` — `checks/release-modules.json`; `node --test tools/validate-release-closure.test.mjs`; test `the checked-in lab satisfies the release closure`; released tag `0.12.1` at commit `ba116e7`, GitHub release `MoUI-Sun 0.12.1` live at `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.1` published `2026-12-30T16:08:54Z`, both modules `wzzc-dev/moui_sun` and `wzzc-dev/moui_sun_renderer` at `0.12.1` over the released `0.12.0` baseline, renderer core pin `0.12.1`, unchanged registry dependency `wzzc-dev/moui@0.11.3`, release status `released`, and `publicationClaimed: true`; owner approval recorded 2026-12-30; registry verification on 2026-12-30 via `moon search` with clean consumer resolution and native check; main CI run `52784317960` passed all six jobs; local full gate 32 checks with 2 explicit SKIP, closure `16/16`, readiness `46/46`; historical main CI run `50534867927` Linux job `155929363786` observed the prior `0.11.0` tree's release closure `13/13` and release readiness `11/11` pass

- `sun-a11y-macos-delivered-events` — `local` — `scripts/macos-accessibility-events/macos-accessibility-events-probe.mjs`; `bash scripts/macos-accessibility-events/build-macos.sh && node scripts/macos-accessibility-events/macos-accessibility-events-probe.mjs --out artifacts/macos-accessibility-events --runs 2 --binary artifacts/macos-accessibility-events/build/macos-accessibility-events-probe-macos && node scripts/macos-accessibility-events/validate-report.mjs artifacts/macos-accessibility-events/report.json --repeat artifacts/macos-accessibility-events/repeat-report.json --summary artifacts/macos-accessibility-events/summary.json`; tests include macOS adapter announcement priority constants mapping to public AppKit priority values, strict delivered-event validator/runner positive and negative fixtures, and deterministic probe-source shape tests for Regular policy, on-screen visible-frame setup, alpha 1.0, explicit order/raise/activate sequence, bounded activation pump, and null observation on skip/failure; PR #178 first-head CI run `53137350639` macOS job `164547108800` at head `4bf772618c51f02566fe9cfae7fa0852a11473ba` base `acc9bb467b2064b569204d518ddd2aa26f5c18e0` observed build/link pass for the shared engine, checked-in macOS shim, and observer harness, and both probe runs exited 0 at stage `window-session` with explicit reason `SKIP: NSApplication could not establish a visible key NSWindow (app.keyWindow match=false, window.isKeyWindow=false, window.isVisible=true) in the macOS GUI session/WindowServer context within the bounded activation budget`; normalized reports and summary carry skip boundary `macos-nsaccessibility-adapter-delivered-events-not-observed-on-host`, null observation/checksum/event fields, repeat stability over identical skip facts, false claims, window created/closed, adapter/engine/observer not created, and zero retained elements; continuation head `2e8025d7a41c705a4d84ca826498bef33ff72a22` CI run `53179760009` (run 557 attempt 1, all six jobs success) observed artifact `moui-sun-macos-accessibility-events-evidence` `18418270512` (234656 bytes, API/download SHA-256 match `e058d93ebb44c3e12c2b13cb7f70299bffb2cf5bcad7a37658adffc3bc2bd238`) and build/link pass, with `activationPolicyOriginal=prohibited`, `activationPolicyAfter=regular`, `windowOnScreen=true`, `windowAlphaOne=true`, `attemptCount=1`, `elapsedMs=400/349`, `diagnosticsCap=12`, `budgetExhausted=false`, `activationFailed=false`, `keyWindowReadyObserved=true`, and pre-action `keyWindowRecheckElapsedMs=2/4`, `keyWindowRecheckReady=true`; both runs still exited 0 at `delivered-events-unobserved` with `observation=null`, `checksum=null`, `failureEvidence=null`, false claims, and cleanup completed after reaching observer setup (adapter/engine/observer created and disposed, notifications/run-loop source removed, observer released, bridge detach verified, window created/closed, activation policy restored, activation monitor invalidated, retained elements `3` and `0`), with `repeatStable=true`, `repeatChecksum=null`, `repeatMismatch=null`, and `exitCode=0`; no delivered announcement/focus callback, observer notification name, callback-error count, payload, or provenance is observed; not delivered announcement/focus, not VoiceOver or another screen reader, not Accessibility Inspector/XCTest, not OS keyboard focus, not physical-desktop L3, not parity, timing, gate pass, or superiority

The repair continuation at head `f89ad7064af5c6ffa879396715a36e3d860063ab`
adds deterministic source-shape and validator regressions for non-null refcon
registration, null-refcon guard ordering, callback-context lifetime,
announcement/focus posting versus observer registration semantics, and the
present-empty focus info dictionary. Local Node tooling totals were `67/67`
focused macOS accessibility tests, `24/24` parity tests, `17/17` competitive
matrix validator tests, and `46/46` readiness validator tests; the competitive
matrix validator passed with 6 frameworks/10 capabilities/60 cells/110 evidence
entries; release readiness passed with accessibility `partial`; shell syntax,
`moon fmt --check`, `moon check --target native`, and `git diff --check` passed;
`scripts/check-release.sh --quick` passed 21 checks with 2 explicit SKIP.
PR CI run `53201889242` at that head produced artifact `18427789265`
(downloaded ZIP SHA-256 matched GitHub digest
`sha256:029f58934c2746b6b94190dc7d489d8db35ab2938dd9b624e9d62babe49fb9bf`;
extracted `report.json`
`4aecd071db2e995d9361af4cf526c518b0e89e43eb83771108ac5b1f20fa5f35`,
`repeat-report.json`
`347a714f6d022ff4c7d9894b17a5c9e21349c377127d07fe08b9dc4854214941`,
`summary.json`
`408bdfd93f4e26c872fd99e5d8dfee1330cc3e4232e48e02ed6a1b932e3f620e`,
`build/build-status.json`
`3c2a359cafed91ecbefe10ca57a887a4301dff0a885b74b1c2996e557cd3a691`,
`run-1.log`
`10cc04f7836184c979eca767bb121d7f5133f4c3445aeb1f60b8cbc3106f301c`,
and `run-2.log`
`ae8c6867df8499430fd9c78c6f903c758b17a8e5b80df73f62590759ddf50760`) and
two passed runs with delivered announcement/focus callbacks, exact payload and
provenance, zero callback errors, cleanup retained elements `3` to `0`, no
explicit SKIP, and repeat-identical SHA-256 checksum
`8f550d4bd90ecde9cd555fd372c83e15ba6c6a9490f359e060cc2266a905b6db` under
`macos-hosted-runner-sun-nsaccessibility-adapter-delivered-announcement-focus-notifications-not-voiceover-not-inspector-not-os-focus-not-physical-desktop-L3`.
This continuation makes the earlier unobserved statements historical; the
bounded slice is still not VoiceOver/screen-reader delivery, Accessibility
Inspector/XCTest observation, OS keyboard focus, physical-desktop L3,
accessibility parity, timing, hardware GPU, quiet host, gate pass,
superiority, promotion, or release approval, and accessibility stays `partial`.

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
  engine, and checked-in macOS NSAccessibility, Windows UIA, and Linux AT-SPI2
  desktop adapter routes build and test in CI where platform prerequisites
  exist, with explicit SKIPs otherwise. Historical runtime probes from merged-main CI run
  `50534867927` and pre-rebase PR #37 CI run `50657952269` report macOS and
  Windows code `1` available without an inspector or screen reader, and Linux
  code `2` unavailable because `atspi_init` returned 2. No accessibility inspector or screen-reader
  interaction has been observed, announcement/focus behavior is limited to
  compiled/tested routes, and iOS UIKit, Android accessibility, and HarmonyOS
  ArkUI bridges remain future work. On 2027-01-01, the standalone macOS
  NSAccessibility delivered-events probe compiled and linked against the shared
  engine and checked-in shim in PR #178 CI run `53137350639`; both runs emitted
  the explicit `window-session` SKIP with null observer/event fields, so
  observer-delivered announcement/focus notifications, payload,
  retained-element provenance, observer registration facts, and callback
  errors remain unobserved until a repeat-identical passed macOS CI pair is
  recorded.
  Continuation at head `2e8025d7a41c705a4d84ca826498bef33ff72a22` (task
  `task_4b0b0faac182`, dispatch `ctx_5017c8f8b0c1`) ported the hosted-runner
  activation pattern to the macOS delivered-events probe; PR CI run
  `53179760009` passed all six jobs and observed `activationPolicyOriginal=prohibited`,
  `activationPolicyAfter=regular`, `windowOnScreen=true`, `windowAlphaOne=true`,
  `keyWindowReadyObserved=true`, and pre-action `keyWindowRecheckReady=true`
  with `attemptCount=1`, `elapsedMs=400/349`, `diagnosticsCap=12`,
  `budgetExhausted=false`, and `activationFailed=false`. Both runs still exited
  0 at the `delivered-events-unobserved` SKIP with `observation=null`,
  `checksum=null`, `failureEvidence=null`, all claims false, and cleanup
  completed after reaching observer setup (adapter/engine/observer created and
  disposed, notifications/run-loop source removed, observer released, bridge
  detach verified, window created/closed, activation policy restored, activation
  monitor invalidated, retained elements `3` and `0`). No delivered
  announcement/focus callback, observer notification name, callback-error
  count, payload, or provenance is observed; `accessibility` remains `partial`
  and the declared pass boundary was not achieved.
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
  TSF or IBus/Gtk runtime session, candidate-window UI rendering, physical-
  desktop L3, or mobile iOS/Android/HarmonyOS IME bridge has been observed;
  compile/link, mapping, probes, and seams are not runtime composition
  observations, `inputIme` remains `partial`, and all 17 parity capability
  cells stay as recorded.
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
  Full Sun WebGPU renderer/host surface and GPU geometry rasterization remain
  unimplemented; hardware GPU, physical/real-device browser L3, `presentMs`,
  capability promotion, and mobile wasm hosts remain unclaimed or unknown.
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
  fixture), and PR CI run `52866660871` (Windows job `163661522973`, artifact
  `18289495653`) observed both fixtures repeat-identically on Windows WARP.
  Windows
  Vulkan/GLES runtime, D3D12 hardware-adapter evidence, macOS Metal swapchain
  changes, real-display resize/present timing, atlas/cache lifecycle, async
  delivery, transformed texture draws, images beyond two, full image parity,
  rounded/path clips, D3D12 strokes, text/paths/layers and non-blur filters,
  and cross-driver CPU parity remain open gaps.
- GPUI has both a semver crate release (`0.3.0`) and a later non-semver GitHub
  release tag; they are recorded separately and not merged into one release
  claim.
- NSGo's LICENSE and NOTICE state Apache-2.0, while GitHub's license detector
  reports `NOASSERTION`. The primary repository texts were used.
- CPUI compiles WebAssembly examples but explicitly does not support the
  browser as a target, so Web/WASM is `partial`, not `verified`.
