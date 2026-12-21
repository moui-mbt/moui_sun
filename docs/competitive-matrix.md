# Sun Competitive Evidence Matrix

Observed **2026-12-20** in Asia/Shanghai. This document records what can be
proved from official repositories, pinned documentation, release metadata, and
checked-in local commands. It is not a leaderboard, and a matrix cell is not a
claim that one framework is better than another. It separates source-pinned
facts from `unknown` performance and `not-comparable` measurements.

The machine-readable source of truth is
[`competitive-matrix.json`](competitive-matrix.json). The Markdown and JSON must
describe the same five frameworks and fifty cells. Blog posts, screenshots, and
third-party summaries were not used to establish any `verified` or `partial`
cell.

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

No performance number appears in the capability cells. Competitor performance
remains `unknown` unless the same fixed scene is run locally on comparable
hardware with the protocol in
[Paired Comparison Protocol](#paired-comparison-protocol). Source facts are
`not-comparable` to runtime measurements without that paired evidence.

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
- **MoUI/Sun** is this repository,
  [`moui-mbt/moui_sun`](https://github.com/moui-mbt/moui_sun), used only as the
  current baseline.

| Framework | Repository / site | Language | License | Latest observed release or commit | Observed |
| --- | --- | --- | --- | --- | --- |
| MyGo | [egoist/mygo](https://github.com/egoist/mygo) / [mygo.run](https://mygo.run/) | Go | [MIT](https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/LICENSE) | Release [`v1.0.0-beta.14`](https://github.com/egoist/mygo/releases/tag/v1.0.0-beta.14), published `2026-12-17T19:24:32Z`; tag commit [`de401c2`](https://github.com/egoist/mygo/commit/de401c21db371f73ddabc8e84c596c78105f31ac); main HEAD [`cb201ae`](https://github.com/egoist/mygo/commit/cb201aeca857ae8b5294f90bbc22bb197c1f89eb) | 2026-12-20 |
| NSGo | [nsgo-dev/nsgo](https://github.com/nsgo-dev/nsgo) / [nsgo.dev](https://nsgo.dev/) | Go | [Apache-2.0](https://github.com/nsgo-dev/nsgo/blob/3c429843d31a1581804cc215b47facd290056045/LICENSE) (LICENSE/NOTICE; GitHub detector says `NOASSERTION`) | Release [`v0.7.0`](https://github.com/nsgo-dev/nsgo/releases/tag/v0.7.0), published `2026-12-17T19:46:05Z`; tag object `be764fa`; tag commit [`79fd848`](https://github.com/nsgo-dev/nsgo/commit/79fd848b9186e02fed5d485c0dfa1da4a83e7ee4); main HEAD [`3c42984`](https://github.com/nsgo-dev/nsgo/commit/3c429843d31a1581804cc215b47facd290056045) | 2026-12-20 |
| CPUI | [DEEIX-AI/cpui](https://github.com/DEEIX-AI/cpui) / [cpui.io](https://cpui.io/) | Rust | [Apache-2.0](https://github.com/DEEIX-AI/cpui/blob/a0cc06a4e639190a94c0143399f9997aa976541a/LICENSE) | Release [`v0.4.0`](https://github.com/DEEIX-AI/cpui/releases/tag/v0.4.0), published `2026-12-17T15:38:09Z`; tag object `2408bff`; tag commit [`e8edd7a`](https://github.com/DEEIX-AI/cpui/commit/e8edd7a956eecd9c3a9337678973c05d7eb5bd41); main HEAD [`e8edd7a`](https://github.com/DEEIX-AI/cpui/commit/e8edd7a956eecd9c3a9337678973c05d7eb5bd41); default branch `dev` HEAD [`a0cc06a`](https://github.com/DEEIX-AI/cpui/commit/a0cc06a4e639190a94c0143399f9997aa976541a) | 2026-12-20 |
| GPUI | [zed-industries/gpui](https://github.com/zed-industries/gpui) / [gpui.rs](https://gpui.rs/) | Rust | [Apache-2.0](https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/LICENSE-APACHE) | [`crates.io 0.3.0`](https://crates.io/crates/gpui/0.3.0) created `2026-12-09T17:39:16Z`, SHA-256 `92c8921628e8982138048a3f759d156040a440ca299c99977a8472e4c311035c`; semver tag commit [`531fd5d`](https://github.com/zed-industries/gpui/commit/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9); main HEAD [`b3503fc`](https://github.com/zed-industries/gpui/commit/b3503fcd910f715554969a4750b737d0d81e1654); GitHub also shows non-semver release tags such as [`shaders-metal-d745e2f8fb7d`](https://github.com/zed-industries/gpui/releases/tag/shaders-metal-d745e2f8fb7d), published `2026-12-18T16:41:17Z` at tag ref commit `e2f5d05`, recorded separately from the crate release | 2026-12-20 |
| MoUI/Sun | [moui-mbt/moui_sun](https://github.com/moui-mbt/moui_sun) | MoonBit | [Apache-2.0](https://github.com/moui-mbt/moui_sun/blob/f3d0b7506622a66a8ea6f0bdf5d1a69954c45c7f/LICENSE) | Historical baseline HEAD [`f3d0b75`](https://github.com/moui-mbt/moui_sun/commit/f3d0b7506622a66a8ea6f0bdf5d1a69954c45c7f) (PR #32 merged); current candidate branch modules `wzzc-dev/moui_sun` and `wzzc-dev/moui_sun_renderer` at `0.12.0` over released baseline `0.11.0`; base dependency `wzzc-dev/moui@0.11.2` unchanged; owner approval recorded 2026-12-20; release closure/readiness keep status `unreleased` and `publicationClaimed: false`; `0.12.0` remains unpublished, untagged, and not yet resolved from Mooncakes, with actual publication/tag/release notes pending in owner-approved order `wzzc-dev/moui_sun` -> `wzzc-dev/moui_sun_renderer`, and no Stage 2 publish, tag, GitHub release, or merge | 2026-12-20 |

Release timestamps above are the exact UTC values returned by the official
repository APIs on the observation date. The observation date itself is the ISO
date in Asia/Shanghai.

## Capability Matrix

The matrix has **5 frameworks x 10 capabilities = 50 cells**. Every
`verified` or `partial` cell cites at least one source below. Unknown cells
state the missing evidence rather than borrowing another platform's proof.

| Capability | MyGo | NSGo | CPUI | GPUI | MoUI/Sun |
| --- | --- | --- | --- | --- | --- |
| Desktop targets | **verified** [mygo-desktop] | **verified** [nsgo-platforms] | **verified** [cpui-platforms] | **verified** [gpui-platforms] | **verified** [sun-desktop-route] |
| Mobile targets | **verified** [mygo-mobile] | **verified** [nsgo-platforms] | **partial** [cpui-platforms] | **partial** [gpui-platforms] | **partial** [sun-mobile-gap], [sun-ios-capabilities] |
| Web/WASM | **verified** [mygo-web] | **verified** [nsgo-platforms] | **partial** [cpui-browser] | **verified** [gpui-platforms] | **partial** [sun-browser-smoke], [sun-web-scope] |
| Custom renderer/GPU backend policy | **verified** [mygo-renderer] | **partial** [nsgo-gpu], [nsgo-native-layers] | **verified** [cpui-renderer], [cpui-design] | **verified** [gpui-platforms] | **verified** [sun-backend] |
| Text shaping | **verified** [mygo-text] | **verified** [nsgo-text] | **verified** [cpui-text] | **verified** [gpui-text] | **partial** [sun-text-catalog], [sun-text-conformance], [sun-text-v2], [sun-text-v3] |
| Accessibility | **verified** [mygo-a11y] | **partial** [nsgo-a11y], [nsgo-a11y-yaml] | **verified** [cpui-a11y], [cpui-design] | **verified** [gpui-a11y], [gpui-a11y-example] | **partial** [sun-a11y-core], [sun-a11y-proof], [sun-a11y-hosts], [sun-a11y-host-proof], [sun-a11y-linux-route] |
| Input/IME | **verified** [mygo-ime] | **verified** [nsgo-ime] | **verified** [cpui-ime] | **verified** [gpui-input] | **partial** [sun-ime-core], [sun-ime-hosts], [sun-ime-desktop-routes], [sun-ime-macos-smoke], [sun-ime-smoke] |
| Image loading | **verified** [mygo-images] | **verified** [nsgo-images] | **verified** [cpui-images] | **verified** [gpui-images], [gpui-image-example] | **verified** [sun-images] |
| Layer/compositing | **verified** [mygo-layers] | **partial** [nsgo-native-layers] | **partial** [cpui-offscreen], [cpui-layer-source] | **verified** [gpui-scene] | **verified** [sun-layers], [sun-golden] |
| API stability/release status | **partial** [mygo-release] | **partial** [nsgo-api], [nsgo-release] | **partial** [cpui-api], [cpui-release] | **partial** [gpui-api], [gpui-crate-release] | **partial** [sun-release] |

### Cell Boundaries

- **MyGo API status is partial:** the observed release is
  `v1.0.0-beta.14`, so no stable 1.0 API is claimed.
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
  transform, nested opacity/transform, and a proof-only RGBA8 texture/composite
  path; StopsGradient multi-stop/conic brushes gate-reject to one-shot CPU
  fallback. At merged main `f3d0b75`, fresh CI run `50534867927` observed GPU
  proof contract `4/4`, Linux GLES package `7/7` and smoke pass on Mesa
  25.2.8-0ubuntu0.24.04.5 with legacy checksum `13094778244054615789` and all
  16 features repeat-identical, and Windows D3D12 package `12/12` plus WARP
  smoke pass with legacy checksum `17774717492367158877` and 11 accepted shared
  scenes repeat-identical matching GLES; five strokes reported
  `gate-rejected-cpu-fallback`. Fresh Linux Vulkan smoke skipped with no usable
  physical device, and Windows Vulkan/GLES runtime probes skipped without
  loaders. Hardware-adapter D3D12 proof, strokes on D3D12, and full public GPU
  parity remain partial gaps, not physical-desktop L3.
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
- **Sun mobile is partial:** open PR #34 head
  `04670be17987e01455f2096e612402967f05bcf1` fresh CI run `50600083489` iOS
  job `156132794316` observed Xcode 26.6 / SDK `iphonesimulator 26.5` compiling
  `arm64-apple-ios15.0-simulator`, the route proof on `iOS 26.2` with simulator
  `iPhone 16e` (UDID `9BCEBB3C-0C28-41F3-AB47-A863C2F4A483`, logical `48x32` at
  scale `2`, `96x64` readback), route checksum `2412021406753178770`, CoreText
  status `0`, combined native tests `16/16`, and a repeat-identical 17-capability
  report mapping 13 iOS parity cells `supported` and `Clip`, `TextShaping`,
  `EmojiText`, and `AsyncImage` bounded `partial` under
  `ios-simulator-cpu-coretext-not-physical-device-L3`. This is simulator
  CPU/CoreText/CALayer behavior only, not physical-device L3, iOS Metal, or
  accessibility certification. At merged main `f3d0b75`, fresh CI run
  `50534867927` observed HarmonyOS host tests 9/9 twice with OHOS build skipped
  (`OHOS_NDK_HOME` unset), and Android host 1024/1024, GLES package 12/12
  host-simulated, whitebox 7/7, NDK compile/link, and verified 233966-byte APK
  SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`
  with emulator SKIP before boot on `/dev/kvm`. Android/HarmonyOS capability
  cells remain `unknown`.
  **Sun Web/WASM is partial:** the wasm-gc CPU route passes the Node fake-canvas
  smoke and fresh Linux CI run `50534867927` headless Chrome real DOM Canvas2D
  smoke, with wasm-gc core `813/813` and scene `2/2` tests passing. Expected,
  wasm-reported, presented, and DOM readback checksums all equal
  `2412021406753178770` over 96x64 (6144 pixels), and two runs are
  byte-identical. This proves only the
  `real-browser-canvas2d-dom-not-webgpu` subset: WebGPU is not implemented,
  physical/real-device browser presentation is not observed, mobile wasm hosts
  remain unknown, and the six-target parity contract still excludes Web/WASM.
- **Sun accessibility is partial:** the repository has a portable semantic
  tree, bounded builder, deterministic traversal/hit-testing, typed action
  dispatch, live-region announcements, an immutable structural diff, and a
  revisioned host bridge. Checked-in desktop adapter packages add macOS
  NSAccessibility, Windows UIA COM, and Linux AT-SPI2 D-Bus shims over a shared
  pure-C host engine, with build/link scripts, adapter/seam tests, and a
  byte-stable 60-check proof. Fresh CI run `50534867927` observed build/link
  pass for all three desktop adapters, seams `14/14`, two byte-identical `60/60`
  host-proof runs, and `183/183` engine checks. Fresh runtime probes report
  macOS/Windows code `1` available without an inspector or screen reader, and
  Linux code `2` unavailable because `atspi_init` returned 2. No
  accessibility-inspector, screen-reader, or physical-desktop L3 observation
  exists; announcement/focus behavior is limited to what compiled/tested, and
  iOS UIKit, Android accessibility, and HarmonyOS ArkUI remain future routes.
- **Sun IME is partial:** fresh CI run `50618941578` attempt 2 at code head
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
  IMM32 runtime probes emitted explicit SKIP reasons. No external macOS
  input-method session, real Windows/Linux composition session, TSF/IBus/Gtk
  runtime, candidate-window UI rendering, physical-desktop L3, or mobile IME
  bridge has been observed; compile/link, mapping, probes, and deterministic
  seams are not runtime composition evidence, and `inputIme` stays `partial`.
- **Sun text shaping is partial:** the provider catalog marks `TextShaping`
  partial even though fresh CI run `50534867927` observed all three
  deterministic text suites pass with repeat-identical reports:
  `tests/text_conformance` 30/30, `tests/text_v2` 19/19, and `tests/text_v3`
  23/23.
  `tests/text_conformance` covers CJK, emoji clusters, combining marks, line
  breaks, and fallback; `tests/text_v2` covers the shared bidi plan,
  grapheme-cluster mapping, caret mapping, renderer visual-order consumption,
  and COLR v0/CPAL mask and alpha behavior; `tests/text_v3` covers a bounded
  UAX #9 embedding/override/isolate level subset, level-based reordering,
  canonical Unicode paired-bracket and glyph mirroring, and bounded COLR v1
  solids, gradients, layer lists, glyph clips, transforms, and malformed
  fallback. Full UCD/BN/BD16 UBA resolution, full shaping, variation paints,
  compositing/clip lists, and the full color-emoji contract remain unproved.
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
| Desktop routes | `tests/parity/matrix.json` marks macOS, Windows, and Linux supported; fresh main CI run `50534867927` at `f3d0b75` observed native core `1030/1030` Linux and `1018/1018` macOS/Windows plus route behavior; not physical-desktop L3 | `verified` for route evidence |
| Mobile routes | Open PR #34 head `04670be` fresh CI run `50600083489` iOS job `156132794316` observed route proof and repeat-identical 17-capability report on `iOS 26.2` / `iPhone 16e` with checksum `2412021406753178770`, CoreText 0, combined native `16/16`, mapping 13 iOS cells `supported` and `Clip`, `TextShaping`, `EmojiText`, `AsyncImage` bounded `partial`; at merged main `f3d0b75`, HarmonyOS host 9/9 twice with OHOS build skipped (`OHOS_NDK_HOME` unset); Android host 1024/1024, GLES package 12/12 host-simulated, NDK compile/link, verified 233966-byte APK SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f` with emulator SKIP before boot on `/dev/kvm`; Android/HarmonyOS capability cells remain unknown | `partial` |
| Web/WASM | `tests/wasm_smoke/run.mjs` proves the Node fake-canvas path; fresh CI run `50534867927` observed wasm-gc core `813/813`, scene `2/2`, and `scripts/run-wasm-browser-smoke.mjs` headless Google Chrome `158.0.8127.88` real DOM Canvas2D presentation/readback with checksum `2412021406753178770`, 6144 pixels / 24576 bytes, and byte-identical repeats; boundary `real-browser-canvas2d-dom-not-webgpu`; WebGPU/physical-browser/mobile hosts remain gaps and the six-target parity contract excludes Web/WASM | `partial` |
| Renderer/backend policy | `moui_sun_renderer/backend/selector.mbt` and `selector_test.mbt`; `docs/compatibility.md`; fresh CI run `50534867927` observed GPU proof contract `4/4`, Linux GLES package `7/7` and smoke pass, Windows D3D12 package `12/12` and WARP smoke pass with 11 accepted shared scenes repeat-identical matching GLES, while fresh Linux Vulkan smoke skipped (no usable physical device) and Windows Vulkan/GLES runtime probes skipped (loaders missing); GPU remains partial | `verified` |
| Text shaping | `checks/capabilities.json` marks `TextShaping` partial; fresh CI run `50534867927` observed `tests/text_conformance` 30/30, `tests/text_v2` 19/19, and `tests/text_v3` 23/23 with byte-identical reports across two runs | `partial` |
| Accessibility | `moui_sun/accessibility` provides the portable core plus checked-in macOS NSAccessibility, Windows UIA, and Linux AT-SPI2 adapter packages over a shared deterministic host engine; fresh CI run `50534867927` observed build/link pass for all three, seams 14/14, two byte-identical 60/60 host-proof runs, and host engine 183/183. Fresh runtime probes are macOS/Windows code 1 available without inspector/screen reader, Linux code 2 unavailable (`atspi_init` returned 2). No inspector/screen-reader/physical-desktop L3 observation, and mobile bridges remain future work. | `partial` |
| Input/IME | `moui_sun/input/ime` provides the portable composition core plus checked-in macOS AppKit `NSTextInputClient`, Windows IMM32/WndProc, and Linux GTK IM context adapter packages over a shared pure-C host engine; fresh CI run `50618941578` attempt 2 observed focused tests `20/20`, pure-C engine `127/127`, byte-identical core `9/9` and desktop seam `48/48` proof repeats, Node tooling `18/18`, and all three desktop build/link routes passing. The macOS fixture smoke observed required AppKit markers and the composition visual marker under `behavior-evidence-not-physical-desktop-L3` with candidate UI/L3 flags false; Linux GTK and Windows IMM32 runtime probes explicitly skipped. No external input-method session, candidate UI rendering, physical-desktop L3, or mobile bridge is observed, so `inputIme` remains `partial` | `partial` |
| Image loading | `moui_sun_renderer/renderer_image_codec_test.mbt` and `renderer_image_retry_test.mbt`; fresh CI provider tests 186/186 pass CPU codec/retry/lifecycle coverage | `verified` |
| Layer/compositing | `checks/capabilities.json` marks `LayerCompositing` supported; renderer tests and `tests/golden` (fresh CI 4/4 on Linux, Windows, and macOS) cover layers, masks, blends, filters, caching, and deterministic pixels | `verified` |
| API/release status | Owner-approved candidate modules at `0.12.0` over released baseline `0.11.0`, renderer/core pin pair `0.12.0`, and unchanged exact registry dependency `wzzc-dev/moui@0.11.2`; `checks/release-modules.json`, `docs/compatibility.md`, and the maturity scorecard record an unreleased external lab with `publicationClaimed: false`; `0.12.0` remains unpublished, untagged, and not yet resolved from Mooncakes, with actual publication/tag/release notes pending and no publish, tag, GitHub release, or merge in this candidate PR | `partial` |

The local baseline commands are:

```sh
moon test tools/capabilities --target native
moon test moui_sun_renderer --target native
moon test tests/golden --target native
moon run tests/text_conformance --target native -- --out artifacts/text-conformance
moon run tests/text_v2 --target native -- --out artifacts/text-v2
moon run tests/text_v3 --target native -- --out artifacts/text-v3
moon test moui_sun/accessibility --target native
moon test tests/accessibility --target native
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility
moon test moui_sun/accessibility/host_engine moui_sun/accessibility/macos moui_sun/accessibility/windows moui_sun/accessibility/linux tests/accessibility_hosts --target native
moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts
bash scripts/accessibility-desktop/build-linux.sh
moon test moui_sun/input/ime/host_engine moui_sun/input/ime/macos moui_sun/input/ime/windows moui_sun/input/ime/linux tests/ime_core tests/ime_hosts --target native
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
   levels, level-based reordering, canonical bracket mirroring, line breaking,
   font fallback, COLR/CPAL layer masks, and bounded COLR v1 gradient/transform
   paint. Compare cluster boundaries, caret positions, selection ranges, glyph
   runs, and rendered output.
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

### MoUI/Sun

- `sun-desktop-route` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the checked-in matrix is valid and covers the catalog exactly`; main CI run `50534867927` at commit `f3d0b75` observed native core `1030/1030` on Linux (job `155929363786`), `1018/1018` on macOS (job `155929363850`), and `1018/1018` on Windows (job `155929363640`); native CI route evidence only, not physical-desktop L3
- `sun-mobile-gap` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown`; at merged main `f3d0b75` CI run `50534867927` observed iOS job `155929363469` pass simulator proof (`6/6` host tests, checksum `2412021406753178770`, CoreText status `0`), Android job `155929363730` pass host `1024/1024`, GLES package `12/12` host-simulated, whitebox `7/7`, NDK compile/link both ABIs, and a verified `233966`-byte API-35 APK (SHA-256 `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`) while skipping emulator boot on inaccessible `/dev/kvm`, and HarmonyOS job `155929363667` pass host `9/9` twice while skipping OHOS build because `OHOS_NDK_HOME` is unset; Android/HarmonyOS capability cells remain `unknown`, and the bounded iOS simulator mapping is recorded in `sun-ios-capabilities`
- `sun-ios-capabilities` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown`; open PR #34 head `04670be17987e01455f2096e612402967f05bcf1` CI run `50600083489` iOS job `156132794316` artifact `moui-sun-ios-proof` observed route proof checksum `2412021406753178770`, CoreText status `0`, combined native tests `16/16`, and two byte-identical 17-capability report launches on `iOS 26.2` / `iPhone 16e` at logical `48x32` / scale `2`, mapping 13 iOS cells `supported` and `Clip`, `TextShaping`, `EmojiText`, `AsyncImage` bounded `partial` under boundary `ios-simulator-cpu-coretext-not-physical-device-L3`; simulator CPU/CoreText/CALayer behavior only, with Android/HarmonyOS cells `unknown`, physical-device L3/Metal/accessibility unobserved
- `sun-web-scope` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web, map observed iOS cells, and keep Android/HarmonyOS capability cells unknown`; main CI run `50534867927` Linux job `155929363786` observed wasm-gc core `813/813` and scene `2/2` tests; records that separate wasm-gc partial evidence lives in `wasmWebEvidence` while mobile wasm hosts stay unknown and Android/HarmonyOS capability cells stay `unknown`
- `sun-browser-smoke` — `local` — `scripts/run-wasm-browser-smoke.mjs`; `node scripts/run-wasm-browser-smoke.mjs`; CI step `Run wasm-gc real-browser Canvas2D smoke`; main CI run `50534867927` Linux job `155929363786` artifact `moui-sun-wasm-browser-evidence` observed headless Google Chrome `158.0.8127.88` pass with `putImageData`/`getImageData`, checksum `2412021406753178770` over `6144` pixels / `24576` bytes, and byte-identical repeats; boundary `real-browser-canvas2d-dom-not-webgpu`
- `sun-backend` — `local` — `moui_sun_renderer/backend/selector_test.mbt`; `moon test moui_sun_renderer/backend --target native`; test `macOS with a compatible native surface selects Metal`; supports backend policy behind `sun-raster` (macOS Metal; Linux Vulkan/GLES; Windows D3D12 > Vulkan > GLES; CPU fallback). Main CI run `50534867927` observed GPU proof contract `4/4`, Linux GLES package `7/7` and smoke pass on Mesa `25.2.8-0ubuntu0.24.04.5` with legacy checksum `13094778244054615789` and 16 repeat-identical features, Windows D3D12 package `12/12` and WARP smoke pass with legacy checksum `17774717492367158877` and 11 accepted shared scenes repeat-identical matching GLES; Linux Vulkan smoke skipped with no usable physical device and Windows Vulkan/GLES runtime probes skipped without loaders. GPU coverage remains partial offscreen evidence, not physical-desktop L3
- `sun-text-catalog` — `local` — `tools/capabilities/capabilities_test.mbt`; `moon test tools/capabilities --target native`; test `sun capability catalog is complete and uses the owned labels`; main CI run `50534867927` Linux job `155929363786` observed it pass `3/3`
- `sun-text-conformance` — `local` — `tests/text_conformance/cases.mbt`; `moon run tests/text_conformance --target native -- --out artifacts/text-conformance`; cases `cjk.clusters.mixed_scripts`, `bidi.visual.latin_hebrew`, `emoji.zwj.cluster`; main CI run `50534867927` Linux job `155929363786` observed `30/30` with report and summary byte-identical across two runs
- `sun-text-v2` — `local` — `tests/text_v2/cases.mbt`; `moon run tests/text_v2 --target native -- --out artifacts/text-v2`; cases `bidi.rtl_base.multiple_runs`, `bidi.brackets.display_mirroring`, `color.model.colr_v0_cpal_v1`, `renderer.color.pixels_alpha`, `renderer.pixels.byte_stable`; main CI run `50534867927` Linux job `155929363786` observed `19/19` with byte-identical reports across two runs
- `sun-text-v3` — `local` — `tests/text_v3/cases.mbt`; `moon run tests/text_v3 --target native -- --out artifacts/text-v3`; cases `uba.isolate.nested`, `uba.reorder.level_sample`, `bidi.brackets.nested_canonical`, `color.v1.linear_gradient`, `color.v1.malformed_fallback`; main CI run `50534867927` Linux job `155929363786` observed `23/23` with byte-identical reports across two runs
- `sun-ime-core` — `local` — `tests/ime_proof/main.mbt`; `moon run tests/ime_proof --target native -- --out artifacts/ime`; checks `start-update-commit`, `cancel-selection`, `consecutive-compositions`, `empty-preedit`, `caret-around-preedit`, `grapheme-and-bidi`, `anchor`, `errors-and-limits`, `serialization-and-diff`; fresh CI run `50618941578` attempt 2 at code head `3103bdd` observed `9/9` checks twice per desktop job with byte-identical reports (SHA-256 `324dc6ee6ab287d040f0cba69c0ed3a4b0644f84c6895cce3696d583de447d12`) under boundary `portable-ime-core-deterministic-not-platform-runtime-observation`
- `sun-ime-hosts` — `local` — `tests/ime_hosts_proof/main.mbt`; `moon run tests/ime_hosts_proof --target native -- --out artifacts/ime-hosts`; test `macOS, Windows, and Linux deterministic host seams share the bridge contract`; fresh CI run `50618941578` attempt 2 observed focused MoonBit tests `20/20`, pure-C host-engine checks `127/127`, and `48/48` seam checks twice across 3 platforms with byte-identical reports (SHA-256 `d78b611b18b5eff8e8a67e0321255a7f61de1525d8487bfe57825433d9b3d760`) under boundary `deterministic-host-engine-seam-not-native-ime-runtime-or-physical-desktop-L3`
- `sun-ime-desktop-routes` — `local` — `scripts/ime-desktop/build.sh`; `bash scripts/ime-desktop/build.sh`; test `desktop IME bridge build/link routes emit explicit SKIP when OS SDKs or runtime prerequisites are unavailable`; fresh CI run `50618941578` attempt 2 observed all three desktop bridge build/link routes passing (macOS AppKit `NSTextInputClient`, Windows IMM32/WndProc, Linux GTK IM context), pure-C host-engine `127/127`, and Node IME validator/runner tests `18/18`; runtime probes explicitly skipped under `native-api-probe-only-not-input-method-session-composition-or-candidate-ui-rendering-or-physical-desktop-L3`, and compile/link plus seams are not runtime composition observations
- `sun-ime-macos-smoke` — `local` — `tests/macos_sun_ime_smoke/main.mbt`; `node scripts/ime-desktop/run-macos-smoke.mjs`; test `required AppKit NSTextInputClient markers and composition visual marker`; fresh CI run `50618941578` attempt 2 macOS job `156195088591` observed exit 0, required AppKit markers, and the composition visual marker under boundary `behavior-evidence-not-physical-desktop-L3` with `compositionVisualObserved`, `nativeImeSmokeObserved`, and `imeCompositionObserved` true while `candidateUiRenderingObserved` and `physicalDesktopL3Observed` remain false
- `sun-ime-smoke` — `local` — `tests/macos_sun_ime_smoke/main.mbt`; `moon run tests/macos_sun_ime_smoke --target native`; smoke `native_ime_runtime_smoke=true`; main CI run `50534867927` macOS job `155929363850` observed it pass with exit 0 and `NSTextInputClient` markers under boundary `behavior-evidence-not-physical-desktop-L3`
- `sun-images` — `local` — `moui_sun_renderer/renderer_image_codec_test.mbt`; `moon test moui_sun_renderer --target native`; test `sun renderer decodes jpeg data uri and local files`; main CI run `50534867927` Linux job `155929363786` observed provider `186/186` pass
- `sun-layers` — `local` — `moui_sun_renderer/renderer_test.mbt`; `moon test moui_sun_renderer --target native`; test `sun renderer nested layers with opacity compositing`; main CI run `50534867927` observed native core pass across Linux (job `155929363786`), macOS (job `155929363850`), and Windows (job `155929363640`)
- `sun-golden` — `local` — `tests/golden/golden_test.mbt`; `moon test tests/golden --target native`; test `golden scenes match the checked-in pixel baselines`; main CI run `50534867927` observed `4/4` on Linux, macOS, and Windows desktop jobs
- `sun-a11y-core` — `local` — `tests/accessibility/accessibility_test.mbt`; `moon test tests/accessibility --target native`; tests `role catalog labels every bounded role and exposes default actions`, `builder enforces depth, children, text, bounds, and focus limits`, `all semantic actions dispatch and every action has a stable label`, `structural diff reports added, updated, removed, reordered, and focus changes`; local run observed `12/12` and main CI run `50534867927` Linux core package run observed `1030/1030` including the package
- `sun-a11y-proof` — `local` — `tests/accessibility_proof/main.mbt`; `moon run tests/accessibility_proof --target native -- --out artifacts/accessibility`; checks `tree-preorder`, `focus-order`, `focus-next-wrap`, `focus-previous-wrap`, `hit-test-deepest`, `press-action`, `set-value-action`, `live-region-announcement`, `diff-kinds`; main CI run `50534867927` Linux job `155929363786` observed `9/9` checks twice with byte-identical reports
- `sun-a11y-hosts` — `local` — `tests/accessibility_hosts/accessibility_hosts_test.mbt`; `moon test moui_sun/accessibility/host_engine moui_sun/accessibility/macos moui_sun/accessibility/windows moui_sun/accessibility/linux tests/accessibility_hosts --target native`; tests `macOS, Windows, and Linux deterministic seams share the bridge contract` and per-adapter dispose/idempotence checks; main CI run `50534867927` observed `14/14` across the Linux, macOS, and Windows jobs
- `sun-a11y-host-proof` — `local` — `tests/accessibility_hosts_proof/main.mbt`; `moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts`; main CI run `50534867927` observed `60/60` checks twice across macOS, Windows, and Linux seams with byte-identical reports and `183/183` host-engine checks; boundary `deterministic-host-engine-seam-not-native-runtime-inspector-or-screen-reader`
- `sun-a11y-linux-route` — `local` — `scripts/accessibility-desktop/build-linux.sh`; `bash scripts/accessibility-desktop/build-linux.sh`; main CI run `50534867927` observed build/link pass for all three desktop adapters, Linux AT-SPI2 shim compile/link, `183/183` host-engine checks, and fresh runtime probes: macOS/Windows code `1` available without inspector or screen reader, Linux code `2` unavailable because `atspi_init` returned 2; compile/link and deterministic-route evidence only, not inspector, screen-reader, or physical-desktop L3 proof
- `sun-release` — `local` — `checks/release-modules.json`; `node --test tools/validate-release-closure.test.mjs`; test `the checked-in lab satisfies the release closure`; current candidate modules `wzzc-dev/moui_sun` and `wzzc-dev/moui_sun_renderer` at `0.12.0` over released baseline `0.11.0`, renderer core pin `0.12.0`, unchanged registry dependency `wzzc-dev/moui@0.11.2`, release status `unreleased`, and `publicationClaimed: false`; owner approval recorded 2026-12-20; `0.12.0` remains unpublished, untagged, and not yet resolved from Mooncakes with publication/tag/release notes pending in owner-approved order `wzzc-dev/moui_sun` -> `wzzc-dev/moui_sun_renderer`; historical main CI run `50534867927` Linux job `155929363786` observed the prior `0.11.0` tree's release closure `13/13` and release readiness `11/11` pass

## Remaining Unknowns

- No competitor was installed or executed for this observation. All competitor
  performance results are therefore `unknown`; this document contains no
  competitor timing numbers.
- MyGo, NSGo, CPUI, and GPUI capability cells are source-verified, not locally
  built or run on this Linux worker. Their source claims should be re-run on the
  named platform before making a platform-quality claim.
- MoUI/Sun accessibility is `partial`: the portable core, deterministic host
  engine, and checked-in macOS NSAccessibility, Windows UIA, and Linux AT-SPI2
  desktop adapter routes build and test in CI where platform prerequisites
  exist, with explicit SKIPs otherwise. Fresh runtime probes report macOS and
  Windows code `1` available without an inspector or screen reader, and Linux
  code `2` unavailable because `atspi_init` returned 2. No accessibility inspector or screen-reader
  interaction has been observed, announcement/focus behavior is limited to
  compiled/tested routes, and iOS UIKit, Android accessibility, and HarmonyOS
  ArkUI bridges remain future work.
- MoUI/Sun IME is `partial`: the portable composition core, shared pure-C host
  engine, and checked-in macOS AppKit `NSTextInputClient`, Windows IMM32/WndProc,
  and Linux GTK IM context adapter routes build and test in CI with explicit
  `SKIP:` probes and deterministic seam/proof reports. Fresh CI run
  `50618941578` attempt 2 observed the macOS fixture smoke's required AppKit
  markers and composition visual marker under `behavior-evidence-not-physical-desktop-L3`,
  while Linux GTK and Windows IMM32 runtime probes explicitly skipped. No
  external macOS input-method session, real Windows/Linux composition session,
  TSF or IBus/Gtk runtime session, candidate-window UI rendering, physical-
  desktop L3, or mobile iOS/Android/HarmonyOS IME bridge has been observed;
  compile/link, mapping, probes, and seams are not runtime composition
  observations, `inputIme` remains `partial`, and all 17 parity capability
  cells stay as recorded.
- MoUI/Sun text shaping is `partial`: all three text suites cover the exercised
  CPU cluster, caret, fallback, wrapping, bounded UBA levels/mirroring, and COLR
  v0/CPAL plus bounded COLR v1 paint paths. Full UCD/BN/BD16 UBA resolution,
  full shaping, variable/composite/clip-list COLR paints, and the full
  color-emoji contract remain unproved.
- MoUI/Sun Web/WASM is `partial`: real-browser evidence covers only headless
  Linux Chrome DOM Canvas2D `putImageData`/`getImageData` for the shared 96x64
  smoke scene. WebGPU `GPUQueue.writeBuffer` is not implemented, physical/
  real-device browser presentation is not observed, and mobile wasm hosts remain
  unknown.
- GPUI has both a semver crate release (`0.3.0`) and a later non-semver GitHub
  release tag; they are recorded separately and not merged into one release
  claim.
- NSGo's LICENSE and NOTICE state Apache-2.0, while GitHub's license detector
  reports `NOASSERTION`. The primary repository texts were used.
- CPUI compiles WebAssembly examples but explicitly does not support the
  browser as a target, so Web/WASM is `partial`, not `verified`.
