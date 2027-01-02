# MoUI-Sun

**Language:** [简体中文](README.zh-CN.md)

MoUI-Sun is the external lab for the Sun renderer implementation. This
repository owns the `moui_sun` CPU raster core and MoUI-free GPU engine
packages, the public `moui_sun_renderer` provider and adapter packages,
examples, tests, benchmarks, parity tooling, and the Sun release catalog.

## Relationship to MoUI

The main [MoUI](https://github.com/wzzc-dev/MoUI) repository owns the
framework and keeps only the public `RendererFamily::Sun` /
`RendererBackendKind::SunRasterNative` compatibility surface plus the CLI
module mapping. MoUI-Sun consumes MoUI as a published Mooncakes dependency only
in `moui_sun_renderer`; the `moui_sun` module itself does not import MoUI. It
does not vendor, copy, or submodule MoUI source.

`moui_sun` owns the MoUI-free GPU engine packages under
`moui_sun/gpu/{metal,vulkan,gles,d3d12}`: native ABI exports that accept handles
and wire `Bytes`. `moui_sun_renderer` owns the MoUI-dependent GPU adapters,
which run one DrawCommand-to-wire lowering pass and call those engines
unchanged. The macOS accessibility and IME adapters also live in
`moui_sun_renderer`.

## Install, use, and clean-clone workflow

To consume the released renderer from a downstream MoonBit project, add
`wzzc-dev/moui_sun_renderer@0.12.0` and check it:

```sh
moon add wzzc-dev/moui_sun_renderer@0.12.0
moon update
moon check --target native
```

Use `moui_sun_renderer::raster()`; its stable provider id is `sun-raster`. This
consumer flow needs no MoUI-Sun checkout or local MoUI override.

A clean clone of this repository needs no sibling MoUI checkout either. The
default workspace resolves MoUI from the registry and contains only
`moui_sun`, `moui_sun_renderer`, `tests`, and `tools`:

```sh
git clone https://github.com/moui-mbt/moui_sun.git
cd moui_sun
moon update
moon check --target native
```

For a bounded release build, run:

```sh
scripts/check-release.sh --quick
```

The `examples/showcase`, `examples/chrome_demo`, and
`benchmarks/performance_budget` directories remain lab-only entrypoints and
are not root workspace members. Their direct MoUI dependencies are pinned to
`0.11.3`, and default CI does not run them.

## Public surface and internal backends

`moui_sun_renderer` exposes one public renderer provider: `raster()`, with the
stable provider id `sun-raster`. There is no separate public `metal()` provider
or `moui_metal_renderer` module. Backend negotiation is internal:

- `sun_cpu` wraps the `moui_sun` CPU raster implementation and is the
  all-platform fallback.
- `sun_metal` is the internal macOS-first direct-Metal backend, imported from
  MoUI's former `moui_metal_renderer/` package and never published as a second
  provider.
- `sun_vulkan` is the internal Linux/Windows offscreen visual backend. It
  covers the evidenced clear, rect, rounded-rect, and linear-gradient subset
  plus shared fills, solid/two-stop brushes, strokes, rectangular clip, affine
  transform, nested opacity, and a proof-only RGBA8 texture/composite path. A
  separate Linux X11 `VkSurfaceKHR`/`VkSwapchainKHR` proof exercises virtual
  presentation; the Windows hidden-Win32 route is compile/probe only and has
  no runtime Vulkan device proof.
- `sun_gles` is the internal Linux/Android offscreen visual backend. It uses
  system EGL/GLES APIs, an offscreen RGBA8 PBuffer, and `glReadPixels`; a Linux
  EGL X11 route exercises virtual window presentation. macOS and Windows link
  a typed-failure shim and never select it. Android evidence is host-simulated
  or compile/link only, not runtime EGL presentation.
- `sun_d3d12` is the internal Windows-first offscreen visual backend. It
  resolves D3D12/DXGI/compiler DLLs at runtime, renders the evidenced clear,
  rect, rounded-rect, two-stop linear/radial gradient, and shared accepted
  fixtures, and reads R8G8B8A8 pixels back through a GPU buffer. WARP is
  recorded only when explicitly observed. A separate hidden-HWND WARP DXGI
  swapchain route exercises virtual presentation; unavailable hosts emit
  explicit `SKIP:` diagnostics.

Backend selection happens once at bind time:

- macOS: Metal, then Vulkan, then CPU.
- Windows: D3D12, then Vulkan, then GLES, then CPU.
- Linux: Vulkan, then GLES, then CPU.
- Android: GLES, then CPU.

If a GPU bind fails, Sun binds CPU once and returns that CPU session. A bound
GPU session uses its pre-bound CPU companion once for a gate-rejected command,
failed submission, or injected context loss. GLES and D3D12 require a full
repaint on fallback and expose the recovery count. There is no per-frame
backend switch, no repeated per-frame retry, and disposal is idempotent.

Public offscreen GPU frames finish through `HostSurface.cpu_present` /
`PresentTarget`; that host CPU-present path is not itself a swapchain or
native-window claim. Native-window/swapchain proofs live in the internal
`moui_sun_renderer/gpu_presentation` contract and are virtual/headless
behavior evidence only. The reusable host seam is `moui_sun/host`; see
[host adapter](docs/host-adapter.md) and the
[host target matrix](docs/host-targets.md).

## Platform and capability status

These statuses are deliberately conservative. A supported host route does not
promote every renderer capability, and an explicit `SKIP:` never counts as a
pass.

| Area | Status | Evidenced scope | Remaining unknown / unproven |
|---|---|---|---|
| Desktop host routes (macOS, Windows, Linux) | Supported | Native CPU host route, backend selection policy, core tests, golden scenes, and deterministic host seams on all three desktop CI jobs. | Physical-desktop L3, hardware-GPU capability, D3D12 hardware-adapter proof, and Metal physical-device claims are not established. |
| iOS route | Supported | Simulator CPU/UIKit `CALayer`/CoreText route; 14 simulator capability cells supported (`AsyncImage` only for bounded deterministic in-memory lifecycle checks) and `Clip`, `TextShaping`, `EmojiText` bounded partial. | Physical iPhone/iPad or App Store runtime, physical-device L3, iOS Metal/physical GPU, accessibility certification, and real host async I/O scheduling, retry/cancellation, or threaded delivery remain unproven. |
| Android route | Partial | Host tests, JNI/JVM route, both NDK CPU ABIs, host-simulated GLES, compile/link GLES, and proof APK build/verify; managed-emulator runner attempts KVM or bounded software TCG. | Runtime `ANativeWindow`/PixelCopy/`android.text`, booted emulator proof, Android runtime GLES presentation, physical-device L3, and all 17 capability cells remain unknown; historical CI runs skipped before boot under the old KVM-only runner. |
| HarmonyOS route | Partial | Source-only host tests, portable shim, RGBA/text/shared smoke checks, and typed ArkGraphics2D bridge source. | OHOS build/link, device/emulator runtime, `runtimeObserved=true`, and all HarmonyOS capability cells remain unknown because `OHOS_NDK_HOME` was unavailable in CI. |
| Web/WASM route | Partial | Node fake-canvas path, headless Linux Chrome DOM Canvas2D `putImageData`/`getImageData` proof, and a bounded two-run headless software Chromium 161 WebGPU adapter/`writeBuffer`/shader/offscreen-readback probe. | Full Sun WebGPU rendering/presentation is not implemented; hardware GPU, physical/real-device browser presentation, mobile WASM hosts, and parity cells remain unknown. |
| GPU backends (`sun_metal`, `sun_vulkan`, `sun_gles`, `sun_d3d12`) | Partial | Scoped offscreen subsets, shared fixtures, one-shot CPU fallback, and virtual X11/hidden-HWND presentation proofs. | Physical GPU hardware, physical-desktop L3, real-display present/resize timing, full cross-driver parity, and broad command coverage remain unproven. |
| Text shaping and emoji | Partial | Host-local HarfBuzz/CoreText/DirectWrite fixture reports, scripted shaping contract, bounded UAX #9/bidi/COLR/CPAL coverage, and explicit SKIP/compile-only paths. | Full paragraph shaping, full UBA/COLR v1, cross-platform glyph-id identity, full color-emoji parity, variation paints/compositing, and physical-desktop L3 remain unproven. |
| Accessibility | Partial | Portable semantic core, deterministic pure-C host engine, macOS NSAccessibility, Windows UIA, and Linux AT-SPI2 build/seam proofs. | Inspector or screen-reader interaction, accessibility certification, physical-desktop L3, and iOS/Android/HarmonyOS bridges remain unobserved. |
| Input / IME | Partial | Portable composition core, pure-C host engine, deterministic desktop seams, desktop bridge build/link, and macOS fixture smoke markers. | External input-method sessions, real Windows/Linux composition, candidate-window UI rendering, physical-desktop L3, and mobile IME bridges remain unobserved. |
| Image loading | Partial | CPU image codec, retry, and async lifecycle tests. | GPU image parity and real host async I/O remain unproven. |
| Non-claims | Unknown / no claim | None. | Physical desktop L3, hardware GPU, physical Android/iOS/HarmonyOS devices, full Sun WebGPU rendering/presentation, competitor superiority, and paired performance are not claimed. |

## Release and dependency policy

- The public modules are published at `0.12.0`: `wzzc-dev/moui_sun@0.12.0` and
  `wzzc-dev/moui_sun_renderer@0.12.0`. The annotated tag `0.12.0` points to
  commit `dc3d8e3a5200e1ab96607599363667cf4af9c671`; GitHub release
  `MoUI-Sun 0.12.0` is live at
  `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.0`, published
  `2026-12-22T02:53:08Z`. Registry verification on 2026-12-22 with
  `moon search` resolved both modules and a clean consumer passed
  `moon check --target native` with no local path override.
- The current authoritative build/runtime dependency is the published Mooncakes
  release `wzzc-dev/moui@0.11.3`, pinned in every MoUI-consuming `moon.mod` in
  this repository. The released `0.12.0` state recorded above was verified with
  `0.11.2`, and this framework pin upgrade leaves MoUI-Sun's own `0.12.0`
  module versions unchanged. `moon.work` contains exactly `./moui_sun`,
  `./moui_sun_renderer`, `./tests`, and `./tools`; it does not include MoUI, a
  sibling checkout, a local path override, or a commit pin.
- There is no vendored MoUI source and no submodule today. If a source pin ever
  becomes unavoidable, use a Git submodule rather than committing copied
  source.
- Sun's production dependency closure is Skia-free. The optional, non-default
  benchmark tooling pins `wzzc-dev/moui_skia@0.11.3` and
  `wzzc-dev/moui_skia_renderer@0.11.3`; it is outside the root workspace,
  runtime closure, and default CI. `tools/validate-release-closure.mjs`
  enforces this boundary.
- Owner approval for `0.12.0` was recorded on 2026-12-20. Publication,
  annotated tag creation, and GitHub release publication were completed
  separately in the owner-approved order `wzzc-dev/moui_sun` ->
  `wzzc-dev/moui_sun_renderer`; repository checks never publish, tag, release,
  or merge.

See the [release index](docs/releases/README.md),
[0.12.0 checklist](docs/releases/0.12.0-checklist.md),
[API stability policy](docs/api-stability.md), and
[CHANGELOG.md](CHANGELOG.md).

## Local validation and evidence map

Run from the repository root:

```sh
moon update
moon fmt --check
moon check --target native
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
node --test tools/validate-release-readiness.test.mjs
node tools/validate-release-readiness.mjs
node --test tests/parity/matrix.test.mjs
node tools/validate-competitive-matrix.mjs
node --test tools/soak/run.test.mjs tools/soak/validate.test.mjs tools/soak/bounded-soak.test.mjs
node tools/soak/run.mjs --config tools/soak/bounded-smoke.json --deterministic --out artifacts/soak
node tools/soak/validate.mjs --expect-mode bounded-smoke artifacts/soak/report.json
node --test scripts/check-sibling-mo-ui.test.mjs
scripts/check-release.sh --quick
scripts/check-release.sh --full
scripts/check-release.sh --package-dry-run
```

`scripts/check-release.sh --quick` is the bounded local pull-request gate.
`--full` adds text conformance, WASM, CPU benchmark, parity/competitive, and
optional Vulkan evidence. `--package-dry-run` prints an explicit `SKIP:` when
the toolchain cannot provide a side-effect-free packaging check. Unavailable
loader, device, SDK, display, or emulator prerequisites likewise emit an
explicit `SKIP:` and are never recorded as passes.

### Verified merged history

| Change | Merge commit | Final branch head | PR CI run | Merged-main CI |
|---|---|---|---|---|
| PR #34 — iOS simulator capability evidence | `363e6096d1412bf27e5889ae21bd4c1f6c88aacc` | `9a1df22e1ed1faa12677483b875ac92adae90c87` | `50604487556` (attempt 1) | `50606046050` (attempt 1) |
| PR #36 — portable IME composition contract and desktop bridges | `4fe0a15f074b7308f4b3d7ba056313dbadefbf6d` | `398a16fb770d030ac69cc8f6c9ccf85e25208ae3` | `50629631975` (attempt 1, success) | `50790605648` (attempt 1; macOS job `156739603226` cancelled, other five jobs passed) |
| PR #37 — GPU presentation route | `af2812dbe7091ba88bd418297c32b64d556a9c62` | `915d74415722ac4daa990a36b8f1c1a3c9488df0` | `50794680033` (attempt 1) | `50950272739` (attempt 1) |
| PR #38 — text shaping evidence and release | `dc3d8e3a5200e1ab96607599363667cf4af9c671` | `fc58d11fc6843e375f74b5feadb236fa3c50ce56` | `50951682866` (attempt 2) | `50953386546` (attempt 2) |
| PR #39 — post-release docs sync | `6667f367389f2b4efe9db0d4ec4875646ea864aa` | `27d85438557f47f2abf34eb18c59b1a36876b435` | `50966212095` (attempt 3) | `50973162793` (attempt 2) |

Earlier runs retained in detailed evidence are labeled for the exact
pre-final or pre-rebase head/tree they observed. In particular, PR #34 run
`50600083489`, PR #36 run `50618941578`, PR #37 run `50657952269`, and PR #38
run `50768363811` are historical observations only and are never evidence for
a later final tree.

Detailed evidence lives in:

- [Parity matrix and evidence](docs/parity.md)
- [Compatibility boundaries](docs/compatibility.md)
- [Competitive matrix](docs/competitive-matrix.md)
- [Host target matrix](docs/host-targets.md)
- [Host adapter seam](docs/host-adapter.md)
- [Text conformance](docs/text-conformance.md)
- [IME](docs/ime.md)
- [Accessibility](docs/accessibility.md)
- [Android route](docs/android-route.md)
- [HarmonyOS route](docs/harmonyos-route.md)
- [iOS route](docs/ios-route.md)
- [WASM route](docs/wasm-route.md)
- [Soak stability harness](docs/soak.md)
- [Release index](docs/releases/README.md)
- [0.12.0 checklist](docs/releases/0.12.0-checklist.md)
- [API stability policy](docs/api-stability.md)
- [CHANGELOG.md](CHANGELOG.md)
- [Sun lab tooling](tools/README.md)

## Sibling MoUI historical baseline diagnostic (local only)

`scripts/check-sibling-mo-ui.mjs` is a **local historical sibling-baseline
diagnostic**. The authoritative Sun build/runtime dependency remains the
published Mooncakes release `wzzc-dev/moui@0.11.3`; the default clean-clone and
CI flow neither requires nor uses a sibling checkout. Run
`node scripts/check-sibling-mo-ui.mjs --require-pinned` before any
sibling-based blocking comparison.

Fresh main CI run `53075719699` at implementation head `60653ca` (Windows job
`164353507489`, artifact `moui-sun-windows-behavior-evidence` id `18375187807`,
17004 bytes) observed `26/26` D3D12 package tests, `2/2` D3D12 smoke tests,
and `13/13` Windows smoke checks on `Microsoft Basic Render Driver` (vendor
`0x1414`, device `0x008c`), feature level `11.0`. The legacy proof had 436
non-clear pixels and repeat renders at FNV-1a64 checksum
`17774717492367158877`; all 19 shared fixtures passed repeat-identically,
including the five stroke fixtures with four pixel probes each, whose
checksums and non-clear counts exactly matched recorded Vulkan and GLES
values. Historical merged-main CI run `50534867927` (Windows job
`155929363640` at commit `f3d0b75`) observed `12/12` D3D12 package tests and
the earlier 16-feature tree's 11 accepted shared scenes repeat-identical,
while its five stroke fixtures reported `gate-rejected-cpu-fallback`. Windows
Vulkan and Windows GLES runtime probes reported `SKIP` because loaders were
missing; the exact observed lines include
`SKIP: MoUI Vulkan proof skipped: Vulkan loader not found` and
`SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`,
alongside whitebox, shared-proof, and provider-hybrid loader-not-found `SKIP:`
lines. The fresh run's overall conclusion was `failure` because Android job
`164353507503` step 20 returned `ANativeWindow` status `4` with zero
presented/PixelCopy checksums and `0x0` readback; that Android runtime failure
is recorded honestly and is not a pass or SKIP-as-pass. The offscreen boundary
is `offscreen-warp-not-physical-desktop-L3`: this is software-adapter offscreen
runtime evidence, not physical-desktop L3, hardware-adapter runtime evidence,
or presentation evidence; unavailable hosts remain explicit `SKIP`. It does
not promote GPU capability.

A separate bounded WebGPU capability probe (`scripts/run-wasm-webgpu-probe.mjs`
plus `tests/wasm_webgpu_probe/probe.*`) checks only the browser platform API
(`navigator.gpu`, `requestAdapter()`, a bounded `GPUQueue.writeBuffer`
transfer with byte-identical readback, shader pipeline, offscreen 4x4
readback) with `--enable-unsafe-swiftshader`, `--enable-unsafe-webgpu`,
`--use-angle=swiftshader`, `--use-vulkan=swiftshader`,
`--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU`, and
`--disable-vulkan-surface`, and never `--disable-gpu`. The
`GPUQueue.writeBuffer` helper in `tests/wasm_webgpu_probe/writebuffer.mjs`
fails closed on missing queue/buffer/`writeBuffer` and remains covered by
deterministic fake-queue tests. On 2026-12-30, two independent bounded runs
against locally cached Playwright Chromium `161.0.8219.4` (exposed through a
temporary `PATH` symlink as candidate `chrome`) passed and validated with a
fallback SwiftShader adapter, device present, byte-identical `writeBuffer`
readback (checksum `2096891117326275824`), compiled shader and render
pipeline, and 4x4 opaque-red offscreen readback (checksum
`16824045258827521797`) under boundary
`webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`.
The checked-in reports, summaries, browser logs, and repeat record are under
`tests/wasm_webgpu_probe/evidence/`; the reports match except timestamps and
the remote debugging port. This is browser-platform capability evidence on a
shared, busy host only: it is not hardware GPU, physical-browser L3,
quiet-host, `presentMs`, performance, gate pass, capability promotion, or a
Sun WebGPU route, and it does not render the Sun scene. Earlier 2026-12-28
trials returned `null` from `requestAdapter()` on Chrome for Testing
161.0.8219.4 and Google Chrome 159.0.8154.112 and remain historical absence
evidence under boundary `webgpu-unavailable-headless-chrome-not-hardware-gpu`.
The Canvas2D route remains the only Sun web presentation route.

The guard checks the historical pinned sibling commit
`47f71a7416b986ee7f5413a82f92ee6c88c28a1b`, validates that the checkout's root
`moon.work` includes `./moui` and `moui/moon.mod` identifies as
`wzzc-dev/moui`, and performs read-only Git inspection. Its default sibling
path is `repoRoot/../MoUI`; `--sibling <path>` selects an explicit checkout for
diagnostics or tests. Without `--require-pinned`, missing, incomplete, wrong
identity, or non-Git siblings fail, while HEAD drift is a warning with strict
usage guidance. With `--require-pinned`, drift fails closed. It prints
observed HEAD, remediation, and whether the pinned commit object exists in the
sibling Git object database, and it never fetches, checks out, or mutates the
sibling. `scripts/check-sibling-mo-ui.test.mjs` covers these cases with
synthetic temporary Git fixtures. The guard is deliberately not wired into
default CI or `scripts/check-release.sh`.

## Evidence boundaries and non-claims

This repository does not claim:

- physical-desktop L3 behavior, real-display present/resize timing, or
  physical GPU hardware;
- physical Android, iOS, or HarmonyOS device behavior, App Store runtime
  behavior, or an emulator-as-device claim;
- full shaping, cross-platform glyph-id identity, full paragraph shaping, or
  full color-emoji parity;
- accessibility certification, inspector observation, screen-reader
  interaction, or mobile accessibility bridges;
- full Sun WebGPU rendering/presentation, hardware-GPU support, mobile WASM
  host support, or physical/real-device browser behavior;
- 72-hour soak stability: the lab harness runs a deterministic bounded smoke
  in CI and includes a lab-only bounded real-process soak mode; one authorized
  bounded real-process CPU observation was recorded on 2026-12-30 (1800s
  requested / 1804.104s actual, 40,858 frames, 1,766 RSS samples, exit 0,
  evidence under `tools/soak/evidence/2026-12-30-bounded-soak/`). The
  maturity scorecard records `stability: partial` for that bounded CPU scope,
  while a real 72-hour observation, real-window presentation, physical GPU,
  and GPU device loss remain unknown; no 72h, quiet-host, timing/gate,
  competitor-parity, or superiority claim is made;
- competitor superiority, paired performance, or hardware-GPU performance.

Headless Xvfb, hosted CI runners, simulator, emulator, and browser proof
reports are behavior evidence only. Offscreen GPU evidence retains its
`offscreen-...-not-physical-desktop-L3` boundary; presentation proofs retain
their virtual/headless boundaries; iOS retains
`ios-simulator-cpu-coretext-not-physical-device-L3`; WASM Canvas2D browsing
retains `real-browser-canvas2d-dom-not-webgpu`; the bounded headless software
Chromium WebGPU probe retains
`webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`;
and emulator route evidence retains
`emulator-route-level-not-physical-device-L3` for KVM runs or
`android-emulator-software-tcg-not-physical-device-L3` for software TCG runs
forced with `ANDROID_I_WANT_MY_TCG=yes`.
Missing prerequisites must
produce an explicit `SKIP:`, never a fabricated pass. Capability cells that
lack matching evidence remain `unknown`, and maturity dimensions remain
`partial` where their evidenced scope is limited.
