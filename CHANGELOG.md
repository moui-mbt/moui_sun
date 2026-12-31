# Changelog

MoUI-Sun is pre-1.0 lab software. This file records verified repository
changes, not inferred publication dates. The current module versions and the
release boundary are defined by `moui_sun/moon.mod`,
`moui_sun_renderer/moon.mod`, and `checks/release-modules.json`.

## 0.12.2

`0.12.2` was released and published to Mooncakes in the owner-approved order
`wzzc-dev/moui_sun` -> `wzzc-dev/moui_sun_renderer`. Owner approval for
`0.12.2` was recorded on 2026-12-31 (owner instruction on item 617), and both
public modules and the renderer/core pin pair are `0.12.2` over the released
`0.12.1` baseline. The MoUI pin remains unchanged at the already-published
registry release `wzzc-dev/moui@0.11.3`; no new MoUI publication was
required. See [the release index](docs/releases/README.md) and
[the 0.12.2 checklist](docs/releases/0.12.2-checklist.md).

The annotated tag `0.12.2` points to commit
`dd47a89af14a6ac5123a4709083880d0277a4650`. GitHub release `MoUI-Sun 0.12.2`
is live at `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.2`
(non-draft, non-prerelease, Latest), published `2026-12-31T10:13:41Z`.
Registry verification on 2026-12-31 via `moon search` reports
`wzzc-dev/moui_sun@0.12.2` and `wzzc-dev/moui_sun_renderer@0.12.2`, with the
exact dependency still `wzzc-dev/moui@0.11.3`. A clean temporary consumer
resolved both exact modules from Mooncakes with no local path override and
passed `moon check --target native` and `moon test --target native`.

### Added

- Metal hybrid text measurement and drawing now share the engine that
  paints: layout is measured with the engine used for drawing instead of
  mixing CoreText and CPU measurements (PR #142).
- Bounded two-image public `DrawImage` frames proved on GPU paths (PR
  #139), including Windows WARP CI evidence.
- iOS UIKit accessibility runtime query/action round-trip proof (PR
  #137).
- Bounded macOS AppKit external input-method probe attempt with strict
  report validation (PR #131), and a bounded Sun wasm-gc WebGPU
  presentation probe (PR #134).

### Changed

- GPU native engines are split into MoUI-free packages under
  `moui_sun/gpu/*`; the renderer keeps DrawCommand gates, wire/geometry
  lowering, presentation glue, and public APIs, and the accessibility and
  IME adapters now live in `moui_sun_renderer` so the core module no
  longer depends on MoUI (PR #140).

### Fixed

- macOS drag-smoke activation is bounded and fails closed; focus retention
  after bounded activation is preserved in CI (PR #141, PR #123).
- Android device proof emission is guarded process-wide so a recreated
  activity cannot emit a second report (PR #136), and the pre-install
  stability gate is bounded with an honest TCG `system_server` `SKIP:`
  (PR #129). The pre-install stability probe budget carried by PR #142
  raises the single `cmd package list packages` probe cap from 5s to 10s
  and the default `ANDROID_STABILITY_TIMEOUT` from 10s to 15s within the
  existing 15s cap, keeping the deadline-budget exhaustion and
  fail-closed contracts unchanged; local Android script tests pass
  (68/68).
- macOS IME probe client cleanup is proved by identity (PR #135).

### Evidence

- PR #144 merged as `dd47a89` after CI run `52937688161` passed all six
  jobs; main CI run `52941214890` on `dd47a89` passed all six jobs
  (macOS `163918294129`, HarmonyOS `163918296203`, Linux `163918296773`,
  Android `163918345310`, Windows `163918351273`, iOS `163918370139`).
  The first attempt failed on a macOS drag-smoke flake and the macOS
  rerun passed with frames=40.
- Local release gates on the release branch: `scripts/check-release.sh
  --full` PASS (32 checks, 2 explicit SKIP), with core 1115/1115, renderer
  228/228, golden 4/4, capabilities 4/4, IME focused 20/20, pure-C 127/127,
  IME core 9/9 twice byte-identical, IME hosts 48/48 twice byte-identical,
  text conformance 33/33, text-v2 19/19, text-v3 27/27, release closure
  17/17, readiness 46/46, and Vulkan offscreen 20 features checksum
  `6107042109939097997` repeat-identical; every explicit `SKIP:` reason
  is recorded in the 0.12.2 checklist and is never treated as a pass.

## 0.12.1

`0.12.1` was released and published to Mooncakes in the owner-approved order
`wzzc-dev/moui_sun` -> `wzzc-dev/moui_sun_renderer`. Owner approval for
`0.12.1` was recorded on 2026-12-30 (owner instruction on item 617), and both
public modules and the renderer/core pin pair are `0.12.1` over the released
`0.12.0` baseline. The MoUI pin remains unchanged at the already-published
registry release `wzzc-dev/moui@0.11.3`; no new MoUI publication was
required. See [the release index](docs/releases/README.md) and
[the 0.12.1 checklist](docs/releases/0.12.1-checklist.md).

The annotated tag `0.12.1` points to commit
`ba116e70fc29dee9cca3505f0fd8e3e2d1db9acc`. GitHub release `MoUI-Sun 0.12.1`
is live at `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.1`
(non-draft, non-prerelease, Latest), published `2026-12-30T16:08:54Z`.
Registry verification on 2026-12-30 via `moon search` reports
`wzzc-dev/moui_sun@0.12.1` and `wzzc-dev/moui_sun_renderer@0.12.1`, with the
exact dependency still `wzzc-dev/moui@0.11.3`. A clean temporary consumer
resolved both exact modules from Mooncakes with no local path override and
passed `moon check --target native` and `moon test --target native`.

### Added

- Metal/CoreText multi-run layout anchored to the CTLine origin (PR #124):
  glyph positions now add the run origin back instead of painting second and
  later runs over the first run, and codepoints are decoded from the UTF-16
  source string index rather than glyph order.
- BD16 canonical brackets and Unicode 16 BN classes for text shaping (#127).
- Linux GTK3 C-shim real IBus composition probe (#120), Windows hidden-window
  IMM32 composition probe, bounded Linux GTK/IBus composition probe (#108).
- macOS NSAccessibility runtime round-trip probe (#110), Linux AT-SPI2
  round-trip probe (#106), Windows UIA in-process provider query/invoke
  round-trip probe, iOS UIKit accessibility seam (#58).
- Vulkan single-atlas DrawText glyph path (#56), GLES single-atlas DrawText
  glyph path (#62), D3D12 single-atlas DrawText glyph path (#66), DrawShadow
  in Vulkan/GLES/D3D12 proof gates (#69), DrawImage texture command for
  Vulkan, GLES, D3D12 (#52), and GPU DrawText/PopFilter blur proof paths.
- Bounded headless software WebGPU probe (#105) and GPUQueue.writeBuffer
  transfer probe (#89); fail-closed WebGPU availability probe (#60).
- Android bounded software TCG emulator proof; PackageManager readiness bound
  with honest post-boot `SKIP:`.
- Lab-only soak harness with bounded smoke (#43) and a bounded real-process
  observation recorded 2026-12-30 (#122).
- Paired Sun vs Rune benchmark (#71), NSGo raster-playback evidence (#74),
  CPUI protocol (#75), GPUI llvmpipe timing (#95), and Sun vs Skia
  re-measurements at merged tips.

### Changed

- The MoUI pin is the already-published registry release
  `wzzc-dev/moui@0.11.3` (#41); manifests and `checks/release-modules.json`
  agree on `0.11.3`. The released `0.12.0` state was verified with
  `wzzc-dev/moui@0.11.2`; this pin upgrade does not change `0.12.0` facts.
- CPU and GPU raster performance work: native SIMD gradient row kernel (#100),
  layer opaque Multiply/Screen composite kernel (#111), transparent-destination
  layer gradient kernel, dirty-bounds layer compositing, clip-collapsed
  uniform-span pre-check for rounded fills, fringe-fusion and active-edge
  gradient path hot paths, row-stepped rotated gradients, opaque-destination
  LUT for solid rects, and solid draw_mask fast paths.

### Fixed

- macOS Metal: mixed-font text (Latin plus CJK fallback, emoji, symbols)
  painted second and later CoreText runs over the first run because
  `CTRunGetPositions` returns run-relative coordinates; run origins are now
  recovered from the first glyph's string index via
  `CTLineGetOffsetForStringIndex` (PR #124).
- Text: complex-script marks stay atomic in the simplified shaping fallback
  (#65); COLR v1 radial gradients render from both circles (#63).
- iOS: AsyncImage scheduling/completion/readback discrimination fails closed
  (#68); EmojiText COLR layer boundary discrimination fails closed (#67);
  nested and transformed path clips are proved (#76); path clips are masked
  by path interior, not bounds (#57); TextShaping glyph ink and exact caret
  geometry are verified (#61).
- Android: gradient native stub link in manual proof builds (#102).

### Evidence

- PR #124 CI evidence on the merge commit `158f5b1` (macOS/iOS compile
  failure fixed by deriving the run origin without the undeclared
  `CTRunGetPosition`; Android emulator proof failure was an install-stage
  infrastructure `SKIP:`-equivalent, not a product failure).
- PR #132 merged as `ba116e7` after CI run `52784317960` passed all six
  jobs (Android `163380981353`, iOS `163380981453`, Windows `163380981536`,
  HarmonyOS `163380981586`, Linux `163380981643`, macOS `163380981654`).
- Local release gates on the release branch: `scripts/check-release.sh
  --full` PASS (32 checks, 2 explicit SKIP), with core 1115/1115, renderer
  216/216, golden 4/4, capabilities 4/4, IME focused 20/20, pure-C 127/127,
  IME core 9/9 twice byte-identical, IME hosts 48/48 twice byte-identical,
  text conformance 33/33, text-v2 19/19, text-v3 27/27, release closure
  16/16, readiness 46/46, and Vulkan offscreen 16 features checksum
  `6107042109939097997` repeat-identical; every explicit `SKIP:` reason is
  recorded in the 0.12.1 checklist and is never treated as a pass.

## 0.12.0 baseline

`0.12.0` was released and published to Mooncakes in the owner-approved order
`wzzc-dev/moui_sun` -> `wzzc-dev/moui_sun_renderer`. Owner approval for
`0.12.0` was recorded on 2026-12-20, and both public modules and the
renderer/core pin pair are `0.12.0` over the previous `0.11.0` baseline. The
MoUI pin remains unchanged at the already-published registry release
`wzzc-dev/moui@0.11.2`; no new MoUI publication was required. See
[the release index](docs/releases/README.md) and
[the 0.12.0 checklist](docs/releases/0.12.0-checklist.md).

The annotated tag `0.12.0` points to commit
`dc3d8e3a5200e1ab96607599363667cf4af9c671`. Full `0.12.0` release evidence
(tag, release URL, publication timestamp, registry verification, and CI) is
retained in the 0.12.0 checklist.

### Added

- An explicit host-adapter boundary with surface/present, asset, and font
  contracts, deterministic in-memory adapters, and native probes.
- A 17-capability by 6-platform parity evidence matrix and a local Node
  harness that refuses to turn missing evidence into a pass.
- A deterministic text-conformance suite covering CJK, emoji clusters, bidi,
  combining marks, line breaking, and fallback with generated faces.
- A deterministic text-v2 suite covering shared bidi plans, grapheme-cluster
  mapping, paired ASCII bracket mirroring, renderer visual order and caret
  mapping, lazy COLR v0/CPAL v0-v1 layer masks, alpha compositing,
  malformed/absent fallback, diagnostics, and byte-stable pixels.
- A deterministic text-v3 suite covering bounded UAX #9 embedding, override,
  and isolate levels, level-based reordering, canonical Unicode paired-bracket
  and glyph mirroring, renderer caret consumption, and bounded COLR v1 solids,
  gradients, layer lists, glyph clips, transforms, foreground paint, alpha,
  malformed fallback, and byte-stable JSON/Markdown reports.
- A bounded portable shaping contract with typed errors, availability probes,
  shaped-run advances/offsets/clusters/caret geometry, SHA-256 helpers, and a
  simplified fallback explicitly tagged with its `SKIP:` reason; renderer text
  drawing consumes shaped advances and cluster geometry.
- Checked-in desktop shaping bridges over matching-host system libraries only:
  HarfBuzz on Linux, CoreText (`CTFont`/`CTLine`/`CTRun`) on macOS through the
  existing prebuild hook while preserving the NSAccessibility route, and
  DirectWrite (`DWriteCreateFactory`, font loader/face, analyzer, glyph ids and
  placements) on Windows through MSVC and system `DWrite` link flags.
  Non-matching hosts use portable unavailable shims with typed reasons; no
  MoUI source copy, Skia, or third-party graphics/window/input wrapper is added.
- A deterministic 16-case scripted shaping proof, match-host proof drivers,
  report assembler, schema validator, and explicit `passed`, `skipped`,
  `compile-only`, and `incomplete` status handling. Backend, platform,
  toolchain, library, font, SHA-256, and checksum metadata are recorded only
  when observed; scripted reports keep `runtimeObserved=false` and
  `backend=scripted-fixture`.
- A nine-scene CPU benchmark, bounded smoke report, and source-backed
  competitive evidence matrix.
- A wasm-gc CPU/browser route with a canvas2d host surface, a native-checksum
  comparison Node smoke, and a checked-in real-browser DOM Canvas2D smoke
  (`scripts/run-wasm-browser-smoke.mjs` plus `tests/wasm_smoke/browser.*`) driven
  through system Chrome CDP using Node's built-in HTTP/WebSocket.
- A strict `tools/validate-wasm-browser-report.mjs` validator and unit tests
  that accept a complete passing report or explicit no-browser SKIP while
  rejecting fabricated passes, mismatched checksums, missing fields, and WebGPU
  or physical-device promotion.
- An internal Vulkan visual backend for the proved offscreen rect,
  rounded-rect, and gradient subset, with one-shot CPU fallback.
- An internal GLES visual backend for Linux and Android using only system
  EGL/GLES APIs: typed probe status, EGL offscreen RGBA8 PBuffer lifecycle,
  `glReadPixels` readback, the shared visual wire geometry, deterministic
  clear/rect/rounded/two-stop-gradient proof, and one-shot CPU recovery with a
  full repaint. macOS and Windows link portable typed loader-missing shims.
- A backend-neutral GPU proof contract consumed by Vulkan, GLES, and D3D12
  entry points, with deterministic pixel probes and repeat-identical FNV-1a64
  checksums for 15 visual command fixtures (rect/rounded fills, solid and
  two-stop linear/radial brush fills, rect/rounded/brush strokes, nested
  rectangular clips, clip under transform, affine transform, nested opacity,
  and nested opacity under transform) plus a proof-only RGBA8 texture
  upload/composite fixture with a clipped case.
- Internal backend-native RGBA8 texture upload, sampling, alpha compositing,
  and rectangular-clipped composite proof paths in Vulkan, GLES, and D3D12.
  These are internal proof-only paths; public `DrawImage` remains gate-rejected
  and takes the one-shot CPU fallback.
- A backend-neutral internal GPU native-window presentation contract in
  `moui_sun_renderer/gpu_presentation`: a typed `GpuPresentationTarget` and
  `GpuPresenter` seam for native-window handles or host-surface descriptors,
  logical size and scale, swapchain creation, acquire/render/readback/present,
  resize/rebuild, dispose, driver/adapter/API metadata, typed loader/ICD/
  surface/swapchain/present/timeout/resize/readback errors, deterministic
  canonical JSON report serialization, and evidence boundary labels
  `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3` and
  `hidden-hwnd-warp-not-physical-desktop-L3`. White-box mock-host tests verify
  acquire/readback/present/resize/dispose ordering, typed error mapping, and
  one-shot irreversible CPU fallback on swapchain-init or present failure with
  no per-frame GPU retry.
- Native-window presentation routes for the internal GPU backends while keeping
  the offscreen paths and the single public `sun-raster` provider unchanged:
  Vulkan system-loader `VkSurfaceKHR`/`VkSwapchainKHR` creation for X11 and
  hidden Win32 windows with swapchain render/present/readback/resize; GLES EGL
  display/config selection (`EGL_PLATFORM=x11` or default),
  `eglCreateWindowSurface`, `eglMakeCurrent`, render, `eglSwapBuffers`,
  readback, and resize; and D3D12 DXGI `CreateSwapChainForHwnd` on a hidden
  HWND with a WARP device, descriptor heaps/root/simple PSO, fence-synced
  Present, swapchain-buffer readback, and resize. The Windows D3D12 archive
  links only system import libraries `d3d12.lib`, `dxgi.lib`, `user32.lib`,
  and `kernel32.lib`; `d3d12.dll`, `dxgi.dll`, and `d3dcompiler_47.dll` are
  resolved at runtime, and `d3dcompiler_47.lib` is not linked because the
  Windows runner lacks it. Portable unavailable shims keep typed unavailable
  errors.
- Bounded Linux and Windows presentation proof runners:
  `scripts/run-gpu-presentation-linux.mjs` starts or reuses Xvfb (`:99`, screen
  `320x240x24` in CI), sets `DISPLAY`, `VK_DRIVER_FILES`/`VK_ICD_FILENAMES`,
  `EGL_PLATFORM=x11`, and `LIBGL_ALWAYS_SOFTWARE=1` without a separate ICD
  preflight, and runs the Vulkan and GLES X11 presentation proofs twice;
  `scripts/run-gpu-presentation-windows.mjs` runs the hidden-HWND WARP D3D12
  proof twice. Both emit deterministic JSON reports, enforce report-line,
  checksum, metadata, and repeat parity, upload report/log artifacts, and emit
  explicit `SKIP:` outcomes when loaders, ICDs, EGL, or surfaces are missing.
  `scripts/gpu-presentation-report.test.mjs` validates schema, status,
  boundary, driver/font/window metadata, repeat parity, and rejection of
  fabricated physical-L3 claims.
- iOS CPU/CoreText, Android CPU/JNI, and source-only HarmonyOS host routes with
  checked-in proof or host-check routes and explicit evidence boundaries.
- A deterministic 17-capability iOS simulator proof/report suite on the CPU/
  CoreText/UIKit `CALayer` route, with bounded per-capability scenes, FNV-1a64
  checksums, probes, commands/features, explicit partial reasons, repeat
  equality, a Node schema/parity validator, and explicit `SKIP:` reports when
  simulator prerequisites are absent. Historical pre-final PR #34 head `04670be`
  CI run `50600083489` (overall cancelled; iOS job `156132794316` passed)
  observed 13 capabilities and 4 bounded partials (`Clip`, `TextShaping`,
  `EmojiText`, `AsyncImage`) on `iOS 26.2` / `iPhone 16e` under
  `ios-simulator-cpu-coretext-not-physical-device-L3`, mapping iOS parity cells
  only from simulator evidence while Android/HarmonyOS cells remain unknown and
  physical-device L3, iOS Metal, and accessibility certification remain
  unobserved. PR #34 later merged in commit `363e609`; its final PR head
  `9a1df22` CI run `50604487556` and merged-main CI run `50606046050` carry the
  final simulator capability evidence.
- A managed Android emulator proof harness that reuses the portable CPU proof
  and JNI bridge, passes the real Java `Surface` jobject into
  `ANativeWindow_lock`/`unlockAndPost`, checks PixelCopy readback and
  `android.text` metrics, and emits one deterministic report line; checked-in
  SDK-only APK builder, headless emulator runner, fail-closed report gate, and
  explicit KVM/install/boot `SKIP` handling.
- A portable `moui_sun/input/ime` composition core with immutable session state,
  typed start/update/commit/cancel/caret/selection/anchor commands,
  grapheme-cluster and shared bidi visual snapping, bounded limits with typed
  errors, deterministic JSON serialization, revisioned diffs, and typed anchor
  absence/invalidity/presence without invented geometry.
- Checked-in desktop IME adapter packages and build routes for macOS
  Objective-C++ `NSTextInputClient`, Windows C++ IMM32/WndProc, and Linux C
  GTK3 IM context over a shared deterministic pure-C host engine, each with a
  portable unavailable shim, typed availability probe, explicit `SKIP:`
  reporting, and deterministic seam tests using only system OS APIs, SDK
  headers, and system libraries.
- A byte-stable nine-check portable IME proof, a byte-stable 48-check
  cross-platform host-seam proof, strict Node report/smoke validators and
  runner tests, and bounded CI steps on Linux, macOS, and Windows without
  claiming platform runtime composition or physical-desktop L3.
- Repeatable local release and capability validation through the release
  closure validator, the release-readiness validator, and
  `scripts/check-release.sh`.

### Changed

- MoUI is consumed only as the exact Mooncakes package
  `wzzc-dev/moui@0.11.2`; the earlier vendored source snapshot was removed.
- The root `moon.work` remains exactly the Sun core, renderer provider, tests,
  and tools members.
- Gradient and transform raster paths, frame-damage handling, layer
  compositing, shadow blur, and font startup work were optimized with
  checksum-preserving evidence.
- The single public provider remains `raster()` with provider id `sun-raster`;
  CPU, Metal, Vulkan, and GLES selection stays behind that single provider.
- Bind-time selection is now Metal > Vulkan > CPU on macOS, Vulkan > GLES > CPU
  on Linux, D3D12 > Vulkan > GLES > CPU on Windows, and GLES > CPU on Android.
  The public provider identity remains `sun-raster`.
- CPU fallback reasons distinguish a missing Vulkan/GLES loader from a failed
  probe, and GLES hybrid recovery activates CPU once with a full repaint,
  observable recovery count, idempotent disposal, and no per-frame retry.
- The Vulkan, GLES, and D3D12 command gates are audited fail-closed against the
  shared proof fixtures: Vulkan and GLES accept only commands with dedicated
  offscreen pixel evidence, D3D12 rejects strokes and routes them to CPU once,
  multi-stop linear/radial and conic `StopsGradient` brushes are rejected by
  all three gates to the one-shot CPU fallback, and smoke wrappers validate
  per-feature status and checksums instead of treating an accepted command as a
  pass.
- GPU native-window presentation selection stays bind-time. A swapchain-init,
  present, acquire-timeout, readback, or resize failure activates the pre-bound
  CPU fallback once and leaves the session permanently on CPU, with no
  per-frame GPU retry; existing offscreen GPU smokes and CPU golden/parity
  regressions are unchanged.

### Fixed

- Caret, selection, line-breaking, and fallback handling now snap to grapheme
  clusters for the exercised combining, emoji, and CJK cases.
- Text layout and drawing consume the shared `BidiPlan` for visual order and
  caret mapping, and color glyphs composite COLR v0 layers with CPAL alpha
  while malformed or absent tables fall back to the monochrome coverage mask.
- Text layout now computes bounded per-character embedding/override/isolate
  levels and resolved directions, reorders by level, and applies canonical
  Unicode paired-bracket and glyph mirroring; the renderer consumes the same
  levels for visual order, drawing, and caret boundary mapping.
- Color text consumes bounded COLR v1 PaintSolid, linear/radial/sweep gradient,
  PaintColrLayers, PaintGlyph, and PaintTransform graphs with transforms,
  clips, CPAL alpha, and foreground paint, falling back to monochrome when a
  paint graph is malformed or unsupported.
- CJK fallback and cache invariants were added so committed IME text does not
  silently fall back to placeholder glyphs.
- Image decoding, retry, async lifecycle, and cached-layer behavior gained
  executable regression coverage.
- D3D12 texture sampling now binds its RGBA8 image through a shader-visible
  CBV/SRV/UAV descriptor heap and SRV descriptor table instead of an invalid
  root SRV descriptor, fixing Windows graphics-pipeline creation for the
  proof-only texture path.
- Previously gate-accepted stroke, clip, transform, and opacity commands now
  have shared pixel evidence on Vulkan and GLES, while D3D12 strokes and public
  GPU `DrawImage` frames fall back to CPU once instead of being silently
  accepted without proof.

### Evidence

- Production modules and their runtime closure remain Skia-free. Skia is
  confined to the optional, non-default performance benchmark and future
  owner-managed reference tooling.
- Merged history and release evidence: PR #34 merged in
  `363e6096d1412bf27e5889ae21bd4c1f6c88aacc` (final PR head `9a1df22`, PR CI
  run `50604487556`, merged-main CI run `50606046050`); PR #36 IME merged in
  `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` (final PR head `398a16f`, CI run
  `50629631975` passed all six jobs, while merged-main push run `50790605648`
  was cancelled in macOS job `156739603226`); PR #37 GPU presentation merged
  as `af2812dbe7091ba88bd418297c32b64d556a9c62` (final rebased PR head
  `915d744`, PR CI run `50794680033`, merged-main CI run `50950272739`, both
  passing all six jobs); PR #38 shaping merged as
  `dc3d8e3a5200e1ab96607599363667cf4af9c671` (final PR head `fc58d11`, PR CI
  run `50951682866` attempt 2 with iOS rerun, merged-main CI run `50953386546`
  attempt 2, both passing all six jobs); and PR #39 merged as
  `6667f367389f2b4efe9db0d4ec4875646ea864aa` (final PR head `27d8543`, PR CI
  run `50966212095` attempt 3, merged-main CI run `50973162793` attempt 2,
  both passing all six jobs).
- Main CI run `50953386546` at commit
  `dc3d8e3a5200e1ab96607599363667cf4af9c671` passed all six jobs: macOS
  `157303829141`, Windows `157303831132`, HarmonyOS `157303832518`, Android
  `157303897420`, Linux `157303898875`, and iOS `157303915300`. The first
  attempt hung in macOS host-smoke; that attempt was cancelled, and the macOS
  rerun passed, leaving all six jobs green. Artifact names include
  `moui-sun-linux-text-shaping-evidence`,
  `moui-sun-macos-text-shaping-evidence`,
  `moui-sun-windows-text-shaping-evidence`, `moui-sun-linux-ime-evidence`,
  `moui-sun-macos-ime-evidence`, `moui-sun-windows-ime-evidence`,
  `moui-sun-ios-proof`, `moui-sun-android-device-proof`,
  `moui-sun-harmonyos-host-evidence`, `moui-sun-wasm-browser-evidence`, and
  accessibility/behavior evidence bundles.
- Local `scripts/check-release.sh --full` PASS (31 checks, 2 explicit SKIP):
  core `1028/1028`, renderer `190/190`, golden `4/4`, capabilities `3/3`, IME
  focused `20/20`, pure-C `127/127`, IME core `9/9` twice byte-identical, IME
  hosts `48/48` twice byte-identical, text conformance `30/30`, text-v2
  `19/19`, text-v3 `23/23`, parity `24/24`, competitive `17/17`, release
  closure `15/15`, readiness `29/29`, and Vulkan offscreen 16 features checksum
  `6107042109939097997` repeat-identical. Observed SKIP lines:
  `SKIP: MoUI GLES hybrid test skipped: no EGL display`;
  `SKIP: system GTK3/GLib development headers are unavailable` (Linux IME
  desktop build route); `SKIP: macOS native IME smoke requires macOS on this
  host`. Package dry-run PASS with 0 checks and 1 explicit toolchain SKIP:
  `SKIP: moon package --dry-run is unsupported by this MoonBit toolchain
  (moon)`.
- Release boundaries remain unchanged: GPU, TextShaping, EmojiText, inputIme,
  accessibility, and mobile/web stay partial or unknown exactly as recorded. No
  physical-desktop L3, hardware GPU, full shaping/color-emoji parity, paired
  competitor performance, or superiority claim is made.
- Historical pre-final PR #36 CI run `50618941578` attempt 2 (code head
  `3103bddf81aaa43a01165f49c6d053bf245d4fc3`, Linux job `156195088929`, macOS
  job `156195088591`, Windows job `156195089218`) observed focused MoonBit IME
  tests `20/20`, pure-C host-engine checks `127/127`, portable core proof `9/9`
  twice with byte-identical reports (SHA-256
  `324dc6ee6ab287d040f0cba69c0ed3a4b0644f84c6895cce3696d583de447d12`),
  desktop seam proof `48/48` twice with byte-identical reports (SHA-256
  `d78b611b18b5eff8e8a67e0321255a7f61de1525d8487bfe57825433d9b3d760`), Node
  IME validator/runner tests `18/18`, and all three desktop bridge build/link
  routes passing with only system AppKit/Foundation/objc/c++/c++abi,
  GTK/GLib, or Win32 IMM32/User32/Kernel32 libraries. The macOS fixture smoke
  observed required AppKit `NSTextInputClient` markers and the composition
  visual marker under `behavior-evidence-not-physical-desktop-L3` with
  candidate UI and physical-desktop L3 flags false; Linux GTK and Windows IMM32
  runtime probes emitted explicit `SKIP:` reasons without an input-method,
  display-server, or HWND session. Compile/link, mapping, probes, and
  deterministic seams are not runtime IME composition observations; `inputIme`
  remains partial, all 17 parity capability cells stay unchanged, and no mobile
  IME bridge is claimed. PR #36 later merged in commit `4fe0a15`; the final PR
  head `398a16f` CI run `50629631975` passed all six jobs, while merged-main CI
  run `50790605648` at `4fe0a15` was cancelled in the macOS job and is not
  counted as six-job green evidence.
- Historical merged-main CI run `50534867927` (Linux job `155929363786`,
  commit `f3d0b75`)
  observed text conformance `30/30`, text-v2 `19/19`, and text-v3 `23/23`,
  with two byte-identical report/summary runs for all three suites while
  preserving the existing golden gate. `tests/text_v3` emits
  `artifacts/text-v3/report.json` and `summary.md` for 23 deterministic bidi
  and bounded COLR v1 cases.
- Historical pre-final PR #38 head
  `706b1c8d03971a711bc0c6ec5921010fc9442170` CI run `50768363811` observed all
  six jobs pass and the desktop shaping artifacts upload. The portable
  shaping/wrapper tests passed, the twice-run scripted proof produced
  byte-identical 16/16 reports and summaries with
  `runtimeObserved=false` / `backend=scripted-fixture`, and native host-local
  proofs passed with byte-identical repeats: Linux HarfBuzz `8.3.0` (7 cases,
  13 glyphs, 11 advances), macOS CoreText (7 cases, 13 glyphs, 12 advances),
  and Windows DirectWrite DLL `6.2.20348.6016` (7 cases, 15 glyphs, 13
  advances). Observed font SHA-256, platform/toolchain, system-library, and
  report checksum metadata is recorded in `docs/text-conformance.md` and the
  evidence matrices. Missing CoreText/DirectWrite/HarfBuzz SDK, runtime, or
  font prerequisites must emit an exact `SKIP:` or `compile-only:` status;
  host-local fixtures do not prove cross-platform glyph-id identity,
  physical-desktop L3, or full shaping/color-emoji parity, and `TextShaping`
  and `EmojiText` remain `partial`. PR #38 later merged as `dc3d8e3`; final PR
  head `fc58d11` CI run `50951682866` attempt 2 with the iOS rerun and merged-main
  CI run `50953386546` attempt 2 at `dc3d8e3` carry the final shaping evidence
  with the same observed reports.
- CI and local Vulkan output distinguish `SKIP:` from success; a missing
  loader or device never becomes a pass.
- Historical merged-main CI run `50534867927` (Linux job `155929363786`,
  commit `f3d0b75`)
  observed wasm-gc core `813/813` and scene `2/2` tests, and headless Google
  Chrome `158.0.8127.88` pass the real DOM Canvas2D wasm smoke: expected,
  wasm-reported, presented, and `getImageData` readback checksums all equal
  `2412021406753178770` over 96x64 pixels (6144 pixels / 24576 bytes), with
  two byte-identical runs. The evidence boundary is
  `real-browser-canvas2d-dom-not-webgpu`; WebGPU, physical/real-device
  browsers, and mobile wasm hosts remain unobserved.
- The wasm browser smoke uses a system/CI Chrome binary and Node built-ins only,
  writes `artifacts/wasm-browser-smoke/report.json` and `summary.md`, emits an
  explicit SKIP with a concrete reason when no browser binary exists, and is
  validated and uploaded in the bounded Linux Sun lab CI step. Chrome shutdown
  waits for the process tree and retries transient `ENOTEMPTY`/`EBUSY` profile
  cleanup races so the runner exits promptly instead of leaving a child or
  localhost server alive.
- Local Linux llvmpipe Vulkan and GLES runs observed
  `llvmpipe (LLVM 20.1.2, 256 bits)` with legacy checksums
  `6107042109939097997` (Vulkan, 460 non-clear pixels) and
  `13094778244054615789` (GLES, 860 non-clear pixels); all 16 shared feature
  checksums (15 visual command fixtures plus `texture_composite`) were
  repeat-identical across both backends and are recorded under
  `offscreen-vulkan-proof-not-physical-desktop-L3` and
  `offscreen-gles-not-physical-desktop-L3`.
- Historical merged-main CI run `50534867927` (Windows job `155929363640`, commit
  `f3d0b75`) observed D3D12 package tests `12/12` and the WARP proof with the
  legacy checksum `17774717492367158877` and repeat-identical checksums for all
  11 accepted shared fill/clip/transform/opacity/proof-only texture scenes,
  matching GLES; the five stroke fixtures reported
  `gate-rejected-cpu-fallback`. Windows Vulkan and Windows GLES runtime probes
  reported `SKIP` because loaders were missing. Local Linux host runs still report
  `SKIP: D3D12 loader or shader compiler missing: D3D12 loader missing (portable shim)`
  with boundary `offscreen-d3d12-not-run-on-host`, and observed WARP runs use
  boundary `offscreen-warp-not-physical-desktop-L3` rather than claiming
  physical-desktop L3 or hardware-adapter runtime evidence.
- Linux CI runs the GLES package/smoke-source tests and exactly one
  `scripts/run-gles-smoke.mjs` proof step, uploading
  `artifacts/gles-smoke/`; missing EGL displays report explicit `SKIP:` and the
  report labels llvmpipe/offscreen evidence
  `offscreen-gles-not-physical-desktop-L3`.
- The Android NDK route compiles and links the GLES native object for
  `arm64-v8a` and `x86_64` against system `libEGL`/`libGLESv2`, records
  per-ABI fields in `build.json`, and runs the host-simulated smoke labeled
  `offscreen-gles-android-host-sim`; no Android runtime or physical-device
  proof is claimed.
- Historical merged-main CI run `50534867927` (Android job `155929363730`,
  commit
  `f3d0b75`) observed `1024/1024` host tests, GLES package `12/12`
  host-simulated, GLES whitebox `7/7`, compiled both CPU ABIs, observed the
  host JVM/JNI checksum proof, and built/verified a 233966-byte x86_64 API-35
  proof APK using SDK build-tools 35.0.0 (SHA-256
  `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`). The
  managed-emulator runner then emitted an explicit `SKIP` before boot because
  `/dev/kvm` exists but is not readable/writable by the runner; no
  presentation, PixelCopy, `android.text` runtime result, or runtime checksum
  proof was observed, so Android remains `partial`.
- Historical merged-main CI run `50534867927` at commit `f3d0b75` observed
  accessibility
  host-engine checks `183/183`, bridge seams `14/14`, and two byte-identical
  host-proof runs at `60/60`. Observed runtime probes recorded Linux unavailable
  (`code 2`, `atspi_init returned 2`) and macOS/Windows available (`code 1`);
  no inspector, screen reader, or physical-desktop L3 behavior is claimed, so
  accessibility remains `partial`.
- The competitive matrix and maturity scorecard were refreshed against merged
  main `f3d0b75` and CI run `50534867927`: Sun cells carry merged evidence
  metadata and `evidenceCheckedAt`; competitor cells stay source-pinned facts
  with unknown performance; summaries separate fact, unknown, and
  not-comparable results without superiority claims. The scorecard records
  desktop, mobile, web, GPU, text, accessibility, input/image, performance, and
  release dimensions; for the released state it records `release` status
  `released`, `currentVersion` and `releasedVersion` at `0.12.0`, previous
  `releasedBaseline` at `0.11.0`, `publicationClaimed: true`, tag/release and
  registry facts, and unchanged partial/unknown capability dimensions.
- Historical pre-rebase PR #37 CI run `50657952269` at head
  `0c82cbd492edaf9e7bcb0fdbbcf0a4dbd75d01b3` (based on then-`origin/main`
  `c576cfb9825f0cc7c89a1bb74370e77d465a2a3c`; that
  run predates PR #36's merge and is not CI evidence for the combined rebased tree)
  observed all six jobs pass: Linux job
  `156314066959`, macOS job `156314066970`, Windows job `156314066876`, iOS job
  `156314066661`, Android job `156314067014`, and HarmonyOS job
  `156314066976`. Exact historical pre-rebase counts included Linux Vulkan package `13/13`,
  GLES package `11/11`, GPU presentation contract `11/11`, report validator
  `8/8`, proof contract `4/4`, renderer `186/186`, core `1030/1030`, golden
  `4/4`, parity `24/24`, closure `15/15`, readiness `29/29`, accessibility
  seams `14/14`, host adapters `13/13`, D3D12
  Linux portable/smoke/presentation `21/21`, Metal stub `90/90`, wasm core
  `813/813`, scene `2/2`, browser validator `11/11`, and smoke runner `4/4`;
  Windows core `1018/1018`, Vulkan package `13/13`, GLES shim package `11/11`,
  D3D12 package `16/16`, D3D12 smoke `2/2`, D3D12 presentation `3/3`, GPU
  presentation contract `11/11`, proof contract `4/4`, renderer `186/186`, and
  golden `4/4`; macOS core `1018/1018`, renderer `186/186`, Metal `90/90`, and
  golden `4/4`; iOS combined native `16/16` and capability validator `13/13`;
  Android host `1024/1024`, GLES package `12/12`, presentation white-box
  `11/11` host-simulated/compile-only, device-proof gate `9/9`, and verified
  APK; and HarmonyOS host `9/9` twice. PR #37 later merged as
  `af2812dbe7091ba88bd418297c32b64d556a9c62`; its final rebased head `915d744`
  passed PR CI run `50794680033` and merged-main CI run `50950272739`, carrying
  the final GPU presentation evidence. Historical pre-rebase run `50657952269`
  remains distinct and is not evidence for the combined or final tree.
- Historical pre-rebase PR #37 Linux CI Xvfb `:99` (`320x240x24`) proofs passed twice byte-identically
  under virtual boundary `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`,
  not physical-desktop L3. Vulkan: driver `llvmpipe`, driver version `104865800`,
  adapter `llvmpipe (LLVM 20.1.2, 256 bits)` with adapter kind
  `cpu-software-rasterizer`, API `Vulkan 1.4.318`, window `x11-window`, logical
  `32x32` at scale `1`, format `bgra8-unorm-swizzle-rgba8`, font not exercised
  (`visual-subset-only-no-text-shaping`), 4 frames presented, readback checksum
  `6107042109939097997`, resize `40x24` checksum `16119681303077079437`,
  counters `frames_presented=4 resize_count=1 gpu_attempts=4 fallback_count=0`,
  canonical report SHA-256
  `10f8d99a6f8c1a36219f099ebac66a7fc6cd2f0e83a54fd29ed1b0b623106381` (791
  bytes). GLES: driver version `OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`,
  API `GLES 2.0 / EGL 1.5`, window `x11-egl-window`, format
  `egl-window-rgba8`, same checksums and counters, report SHA-256
  `b73a2fcbe2e7835340174f1d31582e895a94e7df2e9c0ec66ece9d8b521253e8` (821
  bytes). The final PR #37 head and merged-main artifacts matched these two
  report hashes and checksums.
- Historical pre-rebase PR #37 Windows CI hidden-HWND WARP proof passed twice byte-identically under
  `hidden-hwnd-warp-not-physical-desktop-L3`, not physical-desktop L3 or
  hardware-adapter evidence. Adapter `Microsoft Basic Render Driver` (WARP
  vendor `0x1414`, device `0x008c`), API `Direct3D 12 feature level 11_0`,
  window `hidden-win32-hwnd`, logical `32x32` at scale `1`, format
  `dxgi-bgra8-unorm`, font not exercised, 4 frames presented, readback checksum
  `6107042109939097997`, resize `40x24` checksum `16119681303077079437`,
  counters `frames_presented=4 resize_count=1 gpu_attempts=4 fallback_count=0`,
  and report SHA-256
  `00c4dd84a4a322ed2790d530cb222bf1501bbcc7c95752f92c91d0eafde1bd7b` (817
  bytes). The final PR #37 head and merged-main artifacts matched this report
  hash and checksums.
- Historical pre-rebase PR #37 CI run `50657952269` re-observed the offscreen GPU smokes alongside
  presentation: Linux job `156314066959` passed Vulkan offscreen smoke on
  llvmpipe (driver `104865800`, API `Vulkan 1.4.318`, legacy checksum
  `6107042109939097997`, all 16 features repeat-identical) and GLES offscreen
  smoke (legacy checksum `13094778244054615789`, all 16 features
  repeat-identical) under `offscreen-vulkan-proof-not-physical-desktop-L3` and
  `offscreen-gles-not-physical-desktop-L3`; Windows job `156314066876` passed
  D3D12 package `16/16`, D3D12 smoke `2/2`, and D3D12 presentation `3/3`, and
  re-observed the offscreen WARP smoke legacy checksum
  `17774717492367158877`, 11 accepted shared scenes repeat-identical matching
  GLES, and five strokes `gate-rejected-cpu-fallback` under
  `offscreen-warp-not-physical-desktop-L3`. Windows Vulkan and GLES portable
  runtime probes emitted exact loader SKIPs:
  `SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`,
  `SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`,
  `SKIP: MoUI Vulkan whitebox shared proof skipped: Vulkan loader not found`,
  `SKIP: MoUI Vulkan hybrid test skipped: Vulkan loader not found`,
  `SKIP: MoUI Vulkan hybrid conic test skipped: Vulkan loader not found`,
  `SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`,
  `SKIP: MoUI GLES proof skipped: GLES loader not found`,
  `SKIP: MoUI GLES whitebox shared proof skipped: GLES loader not found`, and
  `SKIP: MoUI GLES hybrid test skipped: GLES loader not found`. Historical main
  CI run `50534867927`'s Linux Vulkan offscreen smoke SKIP (no usable physical
  device) remains recorded separately.
- Historical pre-rebase PR #37 mobile evidence preserved bounded behavior without promotion: iOS
  combined native `16/16` and capability validator `13/13`, while the simulator
  proof emitted explicit
  `SKIP: CoreSimulator has no available devices; install an iOS simulator
  runtime in Xcode` under
  `ios-simulator-cpu-coretext-not-physical-device-L3`; Android host
  `1024/1024`, GLES package `12/12`, presentation white-box `11/11`
  host-simulated/compile-only, device-proof gate `9/9`, and verified API-35
  proof APK (SHA-256
  `51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`), with
  emulator `SKIP:` because `/dev/kvm` exists but is not readable/writable by
  the runner; HarmonyOS host `9/9` twice and explicit
  `SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is
  unavailable on this host (SKIP: no OHOS build observed)`. Historical
  pre-final PR #34 head `04670be` CI run `50600083489` (overall cancelled; iOS
  job `156132794316` passed) simulator evidence remains recorded separately; no
  physical-device claim is made.
- Historical pre-rebase PR #37 Linux job `156314066959` also observed wasm-gc core `813/813`,
  scene `2/2`, browser validator `11/11`, and smoke runner `4/4`; the headless
  Google Chrome `158.0.8127.88` real DOM Canvas2D report remained passed with
  checksum `2412021406753178770` and two byte-identical runs under
  `real-browser-canvas2d-dom-not-webgpu`, not WebGPU or physical-browser
  evidence.
- Evidence boundary summary: Xvfb llvmpipe and hidden-HWND WARP prove only
  virtual/headless native-window present/readback/resize behavior. No
  physical-desktop L3, physical GPU hardware, real-display present/resize timing,
  Windows Vulkan/GLES runtime, D3D12 hardware-adapter, macOS Metal swapchain
  change, public image/atlas, rounded/path clips, text/path/shadows/filters/
  layers, cross-driver CPU parity, or performance win is claimed. GPU remains
  `partial` and capability cells are unchanged; the `0.12.0` publication, tag,
  and GitHub release were completed outside the release gates, and this
  post-release docs sync performs no publish, tag, release, or merge.
- The repository-owned release gates and CI do not call `moon publish`,
  `mooncake`, `git tag`, or `gh release`, and add no release automation.
  Publication, annotated tag creation, and GitHub release for `0.12.0` were
  owner-authorized actions completed before this post-release docs sync; this
  docs sync performs no publish, tag, release, or merge.

## 0.11.0 baseline

The repository tag `0.11.0` points to commit `580cd26` and is the changelog
baseline for the external Sun lab.

### Added

- `wzzc-dev/moui_sun@0.11.0`, the experimental MoonBit-native CPU raster and
  text stack.
- `wzzc-dev/moui_sun_renderer@0.11.0`, with one public MoUI provider
  `raster()` (`sun-raster`) and bind-time CPU/Metal backend selection.

### Dependencies

- At the `0.11.0` tag, the renderer pinned the exact registry release
  `wzzc-dev/moui@0.11.0`. The later exact pin is
  `wzzc-dev/moui@0.11.2`, recorded under the `0.12.0` release section.
