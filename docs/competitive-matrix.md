# Sun Competitive Evidence Matrix

Observed **2026-12-19** in Asia/Shanghai. This document records what can be
proved from official repositories, pinned documentation, release metadata, and
checked-in local commands. It is not a leaderboard, and a matrix cell is not a
claim that one framework is better than another.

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
[What Would Prove Superiority](#what-would-prove-superiority).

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
| MyGo | [egoist/mygo](https://github.com/egoist/mygo) / [mygo.run](https://mygo.run/) | Go | [MIT](https://github.com/egoist/mygo/blob/de401c21db371f73ddabc8e84c596c78105f31ac/LICENSE) | Release [`v1.0.0-beta.14`](https://github.com/egoist/mygo/releases/tag/v1.0.0-beta.14), published `2026-12-17T19:24:32Z`; tag commit [`de401c2`](https://github.com/egoist/mygo/commit/de401c21db371f73ddabc8e84c596c78105f31ac); main HEAD [`803ebee`](https://github.com/egoist/mygo/commit/803ebeeab94e8a0a4ded12d805ee9d74a377f69b) | 2026-12-19 |
| NSGo | [nsgo-dev/nsgo](https://github.com/nsgo-dev/nsgo) / [nsgo.dev](https://nsgo.dev/) | Go | [Apache-2.0](https://github.com/nsgo-dev/nsgo/blob/a00386746194bf6720082379faadab2b2d822a0e/LICENSE) (LICENSE/NOTICE; GitHub detector says `NOASSERTION`) | Release [`v0.7.0`](https://github.com/nsgo-dev/nsgo/releases/tag/v0.7.0), published `2026-12-17T19:46:05Z`; tag object `be764fa`; tag commit [`79fd848`](https://github.com/nsgo-dev/nsgo/commit/79fd848b9186e02fed5d485c0dfa1da4a83e7ee4); main HEAD [`a003867`](https://github.com/nsgo-dev/nsgo/commit/a00386746194bf6720082379faadab2b2d822a0e) | 2026-12-19 |
| CPUI | [DEEIX-AI/cpui](https://github.com/DEEIX-AI/cpui) / [cpui.io](https://cpui.io/) | Rust | [Apache-2.0](https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/LICENSE) | Release [`v0.4.0`](https://github.com/DEEIX-AI/cpui/releases/tag/v0.4.0), published `2026-12-17T15:38:09Z`; tag object `2408bff`; tag commit [`e8edd7a`](https://github.com/DEEIX-AI/cpui/commit/e8edd7a956eecd9c3a9337678973c05d7eb5bd41); main HEAD [`94b8bce`](https://github.com/DEEIX-AI/cpui/commit/94b8bceba0b63baa50e8d17d9b64105c73dea143) | 2026-12-19 |
| GPUI | [zed-industries/gpui](https://github.com/zed-industries/gpui) / [gpui.rs](https://gpui.rs/) | Rust | [Apache-2.0](https://github.com/zed-industries/gpui/blob/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9/LICENSE-APACHE) | [`crates.io 0.3.0`](https://crates.io/crates/gpui/0.3.0) created `2026-12-09T17:39:16Z`; semver tag commit [`531fd5d`](https://github.com/zed-industries/gpui/commit/531fd5df2f7fb9c6f8406f885c5254dfa5755ba9); main HEAD [`edf25d5`](https://github.com/zed-industries/gpui/commit/edf25d5cdbacf1faa3eaf9cd4923fc40fde7d798); GitHub also shows non-semver release tag [`shaders-metal-d745e2f8fb7d`](https://github.com/zed-industries/gpui/releases/tag/shaders-metal-d745e2f8fb7d), published `2026-12-18T16:41:17Z`, recorded separately from the crate release | 2026-12-19 |
| MoUI/Sun | [moui-mbt/moui_sun](https://github.com/moui-mbt/moui_sun) | MoonBit | [Apache-2.0](https://github.com/moui-mbt/moui_sun/blob/de576fea2a3b72768518304b4477e79d8ef21ea6/LICENSE) | HEAD [`de576fe`](https://github.com/moui-mbt/moui_sun/commit/de576fea2a3b72768518304b4477e79d8ef21ea6); `wzzc-dev/moui_sun` and `wzzc-dev/moui_sun_renderer` at `0.11.0`; base dependency `wzzc-dev/moui@0.11.2`; no Stage 2 publish or release tag | 2026-12-19 |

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
| Mobile targets | **verified** [mygo-mobile] | **verified** [nsgo-platforms] | **partial** [cpui-platforms] | **partial** [gpui-platforms] | **partial** [sun-mobile-gap] |
| Web/WASM | **verified** [mygo-web] | **verified** [nsgo-platforms] | **partial** [cpui-browser] | **verified** [gpui-platforms] | **partial** [sun-browser-smoke], [sun-web-scope] |
| Custom renderer/GPU backend policy | **verified** [mygo-renderer] | **partial** [nsgo-gpu], [nsgo-native-layers] | **verified** [cpui-renderer], [cpui-design] | **verified** [gpui-platforms] | **verified** [sun-backend] |
| Text shaping | **verified** [mygo-text] | **verified** [nsgo-text] | **verified** [cpui-text] | **verified** [gpui-text] | **partial** [sun-text-catalog], [sun-text-conformance], [sun-text-v2], [sun-text-v3] |
| Accessibility | **verified** [mygo-a11y] | **partial** [nsgo-a11y], [nsgo-a11y-yaml] | **verified** [cpui-a11y], [cpui-design] | **verified** [gpui-a11y], [gpui-a11y-example] | **partial** [sun-a11y-core], [sun-a11y-proof] |
| Input/IME | **verified** [mygo-ime] | **verified** [nsgo-ime] | **verified** [cpui-ime] | **verified** [gpui-input] | **partial** [sun-ime-smoke] |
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
  fallback. Local llvmpipe checksums exist for Vulkan/GLES and match Windows CI
  run 50530984081 checksums for the 11 accepted D3D12 scenes, while
  hardware-adapter D3D12 proof, strokes on D3D12, and full public GPU parity
  remain partial gaps, not physical-desktop L3.
- **CPUI mobile is partial:** iOS and Android are experimental and verified only
  in simulator or emulator. **CPUI Web/WASM is partial:** examples compile to
  WebAssembly, but the browser is explicitly not a supported target.
- **CPUI layer/compositing is partial:** public offscreen targets and internal
  scaled-layer blending exist, but the pinned sources do not document a public
  retained layer-stack API.
- **GPUI mobile is partial:** iOS is experimental in the official README;
  Android is not listed in the observed identity.
- **Sun mobile is partial:** iOS has a CPU/CALayer host route and CoreText
  bridge whose simulator build/proof passed in CI, so that route is supported;
  HarmonyOS has a source-only CPU/ArkUI adapter and host checks but no observed
  OHOS build or runtime proof, so it stays partial; Android has a partial
  CPU/JNI route plus a checked-in managed-emulator harness and APK builder, but
  CI run 50505320853 built/verified the APK and then skipped before emulator
  boot because `/dev/kvm` was not readable/writable by the runner, and all
  mobile per-capability cells remain unknown.
  **Sun Web/WASM is partial:** the wasm-gc CPU route passes the Node fake-canvas
  smoke and Linux CI headless Chrome real DOM Canvas2D smoke. Expected,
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
  byte-stable 60-check proof. Linux compile/link and `183/183` engine checks
  were observed locally; macOS/Windows build routes depend on CI SDKs and emit
  explicit `SKIP:` reasons when unavailable. No accessibility-inspector or
  screen-reader interaction has been observed, announcement/focus behavior is
  limited to what compiled/tested, and iOS UIKit, Android accessibility, and
  HarmonyOS ArkUI remain future routes.
- **Sun IME is partial:** only a checked-in macOS native-IME smoke is present.
- **Sun text shaping is partial:** the provider catalog marks `TextShaping`
  partial even though the repository has three deterministic text suites.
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
| Desktop routes | `tests/parity/matrix.json` marks macOS, Windows, and Linux supported; checked-in CI covers native lab jobs | `verified` for route evidence |
| Mobile routes | `tests/parity/matrix.json` marks the iOS CPU/CALayer route supported after the CI-observed simulator proof; HarmonyOS is a source-only partial CPU/ArkUI route; Android is a partial CPU/JNI route whose APK build was CI-observed but whose managed-emulator proof explicitly skipped before boot on KVM permissions; mobile capability cells remain unknown | `partial` |
| Web/WASM | `tests/wasm_smoke/run.mjs` proves the Node fake-canvas path; `scripts/run-wasm-browser-smoke.mjs` and Linux CI run `50496837523` prove headless Google Chrome `158.0.8127.88` real DOM Canvas2D presentation/readback with checksum `2412021406753178770`; boundary `real-browser-canvas2d-dom-not-webgpu`; WebGPU/physical-browser/mobile hosts remain gaps and the six-target parity contract excludes Web/WASM | `partial` |
| Renderer/backend policy | `moui_sun_renderer/backend/selector.mbt` and `selector_test.mbt`; `docs/compatibility.md`; shared 16-fixture offscreen GPU proof contract and smoke checksums keep GPU status partial | `verified` |
| Text shaping | `checks/capabilities.json` marks `TextShaping` partial; `tests/text_conformance` covers CJK, emoji clusters, combining marks, line breaks, and fallback, `tests/text_v2` covers shared bidi plans, bracket mirroring, caret mapping, COLR/CPAL masks, and malformed fallback, and `tests/text_v3` covers bounded UBA levels/isolates, level reordering, canonical mirroring, and bounded COLR v1 gradients/transforms/fallback | `partial` |
| Accessibility | `moui_sun/accessibility` provides the portable core plus checked-in macOS NSAccessibility, Windows UIA, and Linux AT-SPI2 adapter packages over a shared deterministic host engine; build/link scripts, `tests/accessibility_hosts`, and `tests/accessibility_hosts_proof` exercise the routes and seams deterministically. Linux compile/link and 183/183 engine checks were observed locally; macOS/Windows compile/link steps use explicit SKIP when SDK/runtime is unavailable. No inspector or screen-reader observation, and mobile bridges remain future work. | `partial` |
| Input/IME | `tests/macos_sun_ime_smoke/main.mbt` uses `native_ime_runtime_smoke=true`; macOS-only | `partial` |
| Image loading | `moui_sun_renderer/renderer_image_codec_test.mbt` and `renderer_image_retry_test.mbt` | `verified` |
| Layer/compositing | `checks/capabilities.json` marks `LayerCompositing` supported; renderer tests and `tests/golden` cover layers, masks, blends, filters, caching, and deterministic pixels | `verified` |
| API/release status | Modules at `0.11.0`; `checks/release-modules.json` and `docs/compatibility.md` record an experimental external lab with no Stage 2 publish | `partial` |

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

The macOS-only IME smoke is:

```sh
moon run tests/macos_sun_ime_smoke --target native
```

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

## What Would Prove Superiority

No framework wins a capability row from documentation alone. A superiority
claim needs a paired, reproducible comparison that passes correctness gates
first.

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

A performance comparison is invalid unless both sides pass these gates:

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
  threshold remains `unknown`, not a win.
- Treat startup, steady-state frame time, text shaping, image decode,
  compositing, memory, and input latency as separate scenarios. A win in one
  scenario does not imply a win in another.

## Evidence Key

These IDs are the same IDs used by `competitive-matrix.json`. URLs marked
`repository` or `release` are first-party sources pinned to the observed tag or
commit where possible. Local entries include a repository-relative path, a
command, and a test or case name.

### MyGo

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

- `nsgo-platforms` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/a00386746194bf6720082379faadab2b2d822a0e/README.md>
- `nsgo-gpu` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/a00386746194bf6720082379faadab2b2d822a0e/docs/architecture/gpu.md>
- `nsgo-native-layers` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/a00386746194bf6720082379faadab2b2d822a0e/docs/architecture/layers.md>
- `nsgo-text` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/a00386746194bf6720082379faadab2b2d822a0e/docs/architecture/text.md>
- `nsgo-a11y` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/a00386746194bf6720082379faadab2b2d822a0e/docs/architecture/accessibility.md>
- `nsgo-a11y-yaml` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/a00386746194bf6720082379faadab2b2d822a0e/accessibility-capabilities.yaml>
- `nsgo-ime` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/a00386746194bf6720082379faadab2b2d822a0e/docs/architecture/text.md>
- `nsgo-images` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/a00386746194bf6720082379faadab2b2d822a0e/docs/architecture/images.md>
- `nsgo-api` — `repository` — <https://github.com/nsgo-dev/nsgo/blob/a00386746194bf6720082379faadab2b2d822a0e/docs/architecture/api-stability.md>
- `nsgo-release` — `release` — <https://github.com/nsgo-dev/nsgo/releases/tag/v0.7.0>

### CPUI

- `cpui-platforms` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/README.md>
- `cpui-browser` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/docs/design.md>
- `cpui-renderer` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/crates/cpui-render/README.md>
- `cpui-design` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/docs/design.md>
- `cpui-text` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/CHANGELOG.md>
- `cpui-a11y` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/CHANGELOG.md>
- `cpui-ime` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/CHANGELOG.md>
- `cpui-images` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/docs/guide.md>
- `cpui-offscreen` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/docs/guide.md>
- `cpui-layer-source` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/crates/cpui-render/src/draw/canvas/layer.rs>
- `cpui-api` — `repository` — <https://github.com/DEEIX-AI/cpui/blob/94b8bceba0b63baa50e8d17d9b64105c73dea143/docs/versioning.md>
- `cpui-release` — `release` — <https://github.com/DEEIX-AI/cpui/releases/tag/v0.4.0>

### GPUI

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

- `sun-desktop-route` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the checked-in matrix is valid and covers the catalog exactly`
- `sun-mobile-gap` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web and keep mobile capability cells unknown`
- `sun-web-scope` — `local` — `tests/parity/matrix.json`; `node --test tests/parity/matrix.test.mjs`; test `the six target platforms exclude WASM/web and keep mobile capability cells unknown`; records that separate wasm-gc partial evidence lives in `wasmWebEvidence` while mobile cells stay unknown
- `sun-browser-smoke` — `local` — `scripts/run-wasm-browser-smoke.mjs`; `node scripts/run-wasm-browser-smoke.mjs`; CI step `Run wasm-gc real-browser Canvas2D smoke`; Linux CI run `50496837523` artifact `moui-sun-wasm-browser-evidence` observed headless Google Chrome `158.0.8127.88` pass with `putImageData`/`getImageData`, checksum `2412021406753178770`, and byte-identical repeats; boundary `real-browser-canvas2d-dom-not-webgpu`
- `sun-backend` — `local` — `moui_sun_renderer/backend/selector_test.mbt`; `moon test moui_sun_renderer/backend --target native`; test `macOS with a compatible native surface selects Metal`; supports backend policy behind `sun-raster` (macOS Metal; Linux Vulkan/GLES; Windows D3D12 > Vulkan > GLES; CPU fallback), with shared 16-fixture offscreen proofs keeping GPU coverage partial
- `sun-text-catalog` — `local` — `tools/capabilities/capabilities_test.mbt`; `moon test tools/capabilities --target native`; test `sun capability catalog is complete and uses the owned labels`
- `sun-text-conformance` — `local` — `tests/text_conformance/cases.mbt`; `moon run tests/text_conformance --target native -- --out artifacts/text-conformance`; cases `cjk.clusters.mixed_scripts`, `bidi.visual.latin_hebrew`, `emoji.zwj.cluster`
- `sun-text-v2` — `local` — `tests/text_v2/cases.mbt`; `moon run tests/text_v2 --target native -- --out artifacts/text-v2`; cases `bidi.rtl_base.multiple_runs`, `bidi.brackets.display_mirroring`, `color.model.colr_v0_cpal_v1`, `renderer.color.pixels_alpha`, `renderer.pixels.byte_stable`
- `sun-text-v3` — `local` — `tests/text_v3/cases.mbt`; `moon run tests/text_v3 --target native -- --out artifacts/text-v3`; cases `uba.isolate.nested`, `uba.reorder.level_sample`, `bidi.brackets.nested_canonical`, `color.v1.linear_gradient`, `color.v1.malformed_fallback`
- `sun-ime-smoke` — `local` — `tests/macos_sun_ime_smoke/main.mbt`; `moon run tests/macos_sun_ime_smoke --target native`; smoke `native_ime_runtime_smoke=true`
- `sun-images` — `local` — `moui_sun_renderer/renderer_image_codec_test.mbt`; `moon test moui_sun_renderer --target native`; test `sun renderer decodes jpeg data uri and local files`
- `sun-layers` — `local` — `moui_sun_renderer/renderer_test.mbt`; `moon test moui_sun_renderer --target native`; test `sun renderer nested layers with opacity compositing`
- `sun-golden` — `local` — `tests/golden/golden_test.mbt`; `moon test tests/golden --target native`; test `golden scenes match the checked-in pixel baselines`
- `sun-a11y-core` — `local` — `tests/accessibility/accessibility_test.mbt`; `moon test tests/accessibility --target native`; tests `role catalog labels every bounded role and exposes default actions`, `builder enforces depth, children, text, bounds, and focus limits`, `all semantic actions dispatch and every action has a stable label`, `structural diff reports added, updated, removed, reordered, and focus changes`
- `sun-a11y-proof` — `local` — `tests/accessibility_proof/main.mbt`; `moon run tests/accessibility_proof --target native -- --out artifacts/accessibility`; checks `tree-preorder`, `focus-order`, `focus-next-wrap`, `focus-previous-wrap`, `hit-test-deepest`, `press-action`, `set-value-action`, `live-region-announcement`, `diff-kinds`
- `sun-a11y-hosts` — `local` — `tests/accessibility_hosts/accessibility_hosts_test.mbt`; `moon test moui_sun/accessibility/host_engine moui_sun/accessibility/macos moui_sun/accessibility/windows moui_sun/accessibility/linux tests/accessibility_hosts --target native`; tests `macOS, Windows, and Linux deterministic seams share the bridge contract` and per-adapter dispose/idempotence checks
- `sun-a11y-host-proof` — `local` — `tests/accessibility_hosts_proof/main.mbt`; `moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts`; 60/60 checks across macOS, Windows, and Linux seams; boundary `deterministic-host-engine-seam-not-native-runtime-inspector-or-screen-reader`
- `sun-a11y-linux-route` — `local` — `scripts/accessibility-desktop/build-linux.sh`; `bash scripts/accessibility-desktop/build-linux.sh`; Linux AT-SPI2/GLib/D-Bus shim compile/link, 183/183 host-engine checks, native runtime probe code `1` (bus reachable); compile/link route evidence only, not inspector or screen-reader proof
- `sun-release` — `local` — `checks/release-modules.json`; `node --test tools/validate-release-closure.test.mjs`; test `the checked-in lab satisfies the release closure`

## Remaining Unknowns

- No competitor was installed or executed for this observation. All competitor
  performance results are therefore `unknown`; this document contains no
  competitor timing numbers.
- MyGo, NSGo, CPUI, and GPUI capability cells are source-verified, not locally
  built or run on this Linux worker. Their source claims should be re-run on the
  named platform before making a platform-quality claim.
- MoUI/Sun accessibility is `partial`: the portable core, deterministic host
  engine, and checked-in macOS NSAccessibility, Windows UIA, and Linux AT-SPI2
  desktop adapter routes compile/test where platform prerequisites exist, with
  explicit SKIPs otherwise. No accessibility inspector or screen-reader
  interaction has been observed, announcement/focus behavior is limited to
  compiled/tested routes, and iOS UIKit, Android accessibility, and HarmonyOS
  ArkUI bridges remain future work.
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
