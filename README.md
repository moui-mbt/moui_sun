# MoUI-Sun

External lab for the experimental Sun renderer implementation. The renderer,
examples, tests, benchmarks, parity tooling, and release catalog are developed
here. The main [MoUI](https://github.com/wzzc-dev/MoUI) repository keeps only
the public `RendererFamily::Sun` / `RendererBackendKind::SunRasterNative`
compatibility surface plus the CLI module mapping.

## Public surface and internal backends

`wzzc-dev/moui_sun_renderer` exposes one MoUI renderer provider:
`raster()`, with the stable provider id `sun-raster`. There is no second
`metal()` provider and no separate public `moui_metal_renderer` module.

The provider owns backend negotiation behind `sun-raster`:

- `sun_cpu` wraps the existing `moui_sun` CPU raster implementation and is the
  all-platform fallback.
- `sun_metal` is the internal direct-Metal backend imported from MoUI's former
  `moui_metal_renderer/` package. It is never published as a MoUI provider.
- `sun_vulkan` is the internal Linux/Windows offscreen visual backend. It
  renders the evidenced rect/rounded/linear-gradient subset plus the shared
  backend-neutral fixtures for solid/two-stop brushes, strokes, rectangular
  clip, affine transform, nested opacity, and an internal proof-only RGBA8
  texture/composite path; it reads RGBA8 back through a host-visible buffer and
  uses a pre-bound CPU companion for public images, text, `StopsGradient`
  multi-stop/conic brushes, unsupported commands, and one-shot recovery. A
  separate Linux X11 `VkSurfaceKHR`/`VkSwapchainKHR` presentation route renders
  the same clear/rect/rounded/gradient proof subset into a real swapchain and
  reads back before/after Present; Windows checks in a hidden Win32 surface
  compile/probe route but has no runtime Vulkan device proof yet.
- `sun_d3d12` is the internal Windows-first offscreen visual backend. It
  resolves `d3d12.dll`, `dxgi.dll`, and `d3dcompiler_47.dll` at runtime, links
  only the system import libraries `d3d12.lib`, `dxgi.lib`, `user32.lib`, and
  `kernel32.lib` (`d3dcompiler_47.lib` is absent on the Windows runner and not
  linked), owns a device/queue/context lifecycle, renders clear, rect,
  rounded rect, and
  two-stop linear/radial gradients through the shared 76-byte visual wire
  geometry, and reads R8G8B8A8 pixels back through a GPU buffer. Its
  gate-audited shared fixtures accept five fills, rectangular clip/transform/
  opacity, and the internal proof-only texture/composite path, and fresh main
  CI run `50534867927` (Windows job `155929363640`, commit `f3d0b75`) observed
  `12/12` D3D12 package tests and repeat-identical checksums for all 11
  accepted scenes matching GLES; five stroke fixtures report
  `gate-rejected-cpu-fallback`. Strokes, `StopsGradient` multi-stop/conic
  brushes, public `DrawImage`, text, paths, shadows, layers, filters, shader
  effects, rounded/path clips, platform views, overlays, and unsupported
  commands take the one-shot CPU companion. WARP evidence is recorded only when
  WARP is explicitly observed; Linux and macOS link a portable typed-failure
  shim. A separate hidden-HWND WARP DXGI swapchain route creates
  `IDXGISwapChain`, renders the clear/rect/rounded/gradient proof subset with
  descriptor heaps/root signature/simple PSO, fence-syncs Present, verifies
  swapchain-buffer readback, and covers resize; missing WARP swapchain/Present
  support records a compile-only or unavailable `SKIP:`.
- `sun_gles` is the internal Linux/Android offscreen visual backend. It uses
  only system EGL/GLES APIs (`libEGL`, `libGLESv2`/`libGLESv3`), creates an
  offscreen RGBA8 PBuffer target, reads pixels back with `glReadPixels`, and
  presents through the host CPU route. It reuses the shared 76-byte visual wire
  geometry and proves clear, rect, rounded rect, solid/two-stop linear/radial
  brush payloads, strokes, rectangular clip, affine transform, nested opacity,
  and the proof-only RGBA8 texture/composite path; macOS and Windows link a
  portable typed-failure shim and never select it. Public images, text,
  `StopsGradient` multi-stop/conic brushes, paths, shadows, layers, filters,
  shader effects, rounded/path clips, platform views, and overlays take the
  one-shot CPU companion. A separate Linux EGL X11 window-surface route uses
  `eglCreateWindowSurface`/`eglMakeCurrent`, reads back with `glReadPixels`, and
  presents with `eglSwapBuffers`; it is Linux-only virtual-display evidence, not
  Android runtime or physical-device proof.

Selection happens once at bind time. On macOS, Sun prefers Metal when the host
surface has a compatible native surface and the Metal device probe succeeds;
otherwise Vulkan when its probe succeeds; otherwise CPU. On Windows, Sun
prefers D3D12, then Vulkan, then GLES, then CPU. On Linux, Sun prefers Vulkan,
then GLES, then CPU. Android prefers GLES, then CPU. CPU fallback reasons
distinguish a missing Vulkan/GLES/D3D12 loader or shader compiler from a failed
probe.

If a Metal, Vulkan, GLES, or D3D12 bind fails, Sun binds CPU once and returns
that CPU session. A bound Vulkan, GLES, or D3D12 session activates its pre-bound CPU companion
once for a gate-rejected command, failed submission, or injected context loss;
GLES and D3D12 require a full repaint on fallback and expose the recovery count.
There is no per-frame backend switch and no repeated per-frame retry; disposal
is idempotent.

The public host presentation path for offscreen GPU frames is supplied through
`HostSurface.cpu_present` / `PresentTarget`; Vulkan frames also finish through
that host-owned route after readback; GLES frames finish through it after
`glReadPixels` readback; D3D12 frames finish through it after GPU readback. This
offscreen CPU-present path is not itself a swapchain or native-window claim; the
separate internal `moui_sun_renderer/gpu_presentation` contract owns native
window/swapchain presentation proofs for X11 Vulkan, EGL X11 GLES, and hidden-HWND
WARP D3D12. No physical Android/iOS device proof or physical-desktop L3 claim is
made. The regression test
builds that host-style surface and asserts a complete frame is presented. Sun's
own `moui_sun/softbuffer/native_renderer.c` Win32 and macOS presenters are only
for standalone Sun host smokes. The Linux branch of that standalone presenter
is a no-op; production Linux presentation goes through the MoUI host CPU
present target.

The reusable host seam is `moui_sun/host`: surface/present, asset, and font
contracts with deterministic in-memory adapters, plus a native implementation
that delegates to `NativeSurface` and the existing platform probes. See
[docs/host-adapter.md](docs/host-adapter.md) and the
[host target matrix](docs/host-targets.md) before claiming support for a new
desktop or mobile host.

## Registry dependencies

MoUI is consumed from Mooncakes as the exact published
`wzzc-dev/moui@0.11.2` release. The root workspace does not list any MoUI
module; `moon.work` contains only the Sun core, provider, tests, and tooling,
so module resolution uses the published registry release rather than a
sibling checkout, local path override, or commit pin.

- `wzzc-dev/moui@0.11.2` (Mooncakes dependency)
- `wzzc-dev/moui_sun@0.12.0` (workspace module; released Sun 0.12.0)
- `wzzc-dev/moui_sun_renderer@0.12.0` (workspace module; released Sun 0.12.0)

Owner approval for `0.12.0` was recorded on 2026-12-20. Both Sun modules and
the renderer/core pin pair now hold the released `0.12.0` over the previous
`0.11.0` baseline while the MoUI dependency remains unchanged at the already
published `wzzc-dev/moui@0.11.2` registry release. `0.12.0` was released and
published in the owner-approved order `wzzc-dev/moui_sun` ->
`wzzc-dev/moui_sun_renderer`; the annotated tag `0.12.0` points to commit
`dc3d8e3a5200e1ab96607599363667cf4af9c671`, and GitHub release `MoUI-Sun
0.12.0` is live at
`https://github.com/moui-mbt/moui_sun/releases/tag/0.12.0`, published
`2026-12-22T02:53:08Z`.

The optional, non-default performance benchmark source pins
`wzzc-dev/moui_skia@0.11.2` and `wzzc-dev/moui_skia_renderer@0.11.2`. That
benchmark is not a workspace member, is not part of Sun's runtime dependency
closure, and is not run by default CI. Sun production modules must not import
or link Skia; `tools/validate-release-closure.mjs` enforces that boundary.

Never copy MoUI source into this repository. If a source pin ever becomes
unavoidable, use a Git submodule, never committed code. There is no submodule
today; the registry pin is sufficient.

`moon.work` contains only the Sun core, provider, tests, and tooling. A clean
clone of this repository needs no other checkout:

```sh
git clone https://github.com/moui-mbt/moui_sun.git
cd moui_sun
moon update
moon check --target native
```

To update the MoUI dependency, publish MoUI first, bump the exact
`wzzc-dev/moui` pin in the Sun manifests, and run:

```sh
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
node --test tools/validate-release-readiness.test.mjs
node tools/validate-release-readiness.mjs
moon update
moon check --target native
```

The source directories `examples/showcase`, `examples/chrome_demo`, and
`benchmarks/performance_budget` remain in the lab, but are not workspace
members. They import the MoUI example modules `examples/showcase`,
`examples/chrome_demo`, and `examples/excel`, which are not selected by the
default workspace. Their direct MoUI dependencies are pinned to `0.11.2`.
The default workspace and CI do not run them.

## Local commands

Run from this repository's root:

```sh
moon update
scripts/check-release.sh --quick
scripts/check-release.sh --full
scripts/check-release.sh --package-dry-run
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
node --test tools/validate-release-readiness.test.mjs
node tools/validate-release-readiness.mjs
node --test tools/validate-wasm-browser-report.test.mjs
node --test scripts/run-wasm-browser-smoke.test.mjs
moon fmt --check
moon check --target native
moon test moui_sun/graphics --target native
moon test moui_sun/text --target native
moon test moui_sun/renderer --target native
moon test moui_sun/softbuffer --target native
moon test moui_sun/host --target native
moon test moui_sun/accessibility --target native
moon test tests/accessibility --target native
moon test tests/accessibility_hosts --target native
moon test tests/host_adapter --target native
moon test moui_sun_renderer --target native
moon test moui_sun_renderer/metal --target native
moon test moui_sun_renderer/vulkan --target native
moon test moui_sun_renderer/gles --target native
moon test moui_sun_renderer/d3d12 --target native
moon test moui_sun_renderer/gpu_proof_contract --target native
moon test moui_sun_renderer/gpu_presentation --target native
moon test tests/golden --target native
moon test tools/capabilities --target native
moon test tests/vulkan_smoke --target native
moon run tests/vulkan_smoke --target native
node scripts/run-vulkan-smoke.mjs
moon test tests/vulkan_presentation --target native
node scripts/run-gpu-presentation-linux.mjs --backend vulkan
moon test tests/gles_smoke --target native
moon run tests/gles_smoke --target native
node scripts/run-gles-smoke.mjs
moon test tests/gles_presentation --target native
node scripts/run-gpu-presentation-linux.mjs --backend gles
moon test tests/d3d12_smoke --target native
moon run tests/d3d12_smoke --target native
node scripts/run-d3d12-smoke.mjs
moon test tests/d3d12_presentation --target native
node scripts/run-gpu-presentation-windows.mjs
node --test scripts/gpu-presentation-report.test.mjs
node tests/wasm_smoke/run.mjs
node scripts/run-wasm-browser-smoke.mjs
node tools/validate-wasm-browser-report.mjs artifacts/wasm-browser-smoke/report.json
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility
moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts
moon test moui_sun/text/shaping moui_sun/text/shaping/linux \
  moui_sun/text/shaping/macos moui_sun/text/shaping/windows \
  tests/text_shaping --target native
node --test scripts/text-shaping/validate-report.test.mjs
moon run tests/text_shaping --target native -- --out artifacts/text-shaping-scripted
node scripts/text-shaping/validate-scripted-report.mjs \
  artifacts/text-shaping-scripted/report.json
bash scripts/text-shaping/build-linux.sh
node scripts/text-shaping/validate-report.mjs \
  artifacts/text-shaping/linux/report.json --platform linux --backend harfbuzz
```

`scripts/check-release.sh --quick` is the bounded local pull-request gate.
`--full` adds text conformance, wasm, CPU benchmark, parity/competitive, and
optional Vulkan/GLES evidence. A host without a Vulkan or EGL loader/device/
display, X11 window surface, or a Windows D3D12 loader/compiler/adapter or WARP
swapchain, prints an explicit `SKIP:` and never records a pass.
`--package-dry-run` prints a `SKIP:` with the toolchain limitation when
`moon package --dry-run` is not implemented.

The Vulkan wrapper writes `artifacts/vulkan-smoke/report.json` and
`artifacts/vulkan-smoke/vulkan-smoke.log`, records the device/driver/API strings,
and requires two byte-identical renders with equal FNV-1a64 checksums for the
legacy proof and every shared feature when Vulkan is available. Its boundary is
`offscreen-vulkan-proof-not-physical-desktop-L3`; a host without a Vulkan loader
or compatible RGBA8 offscreen device prints an explicit `SKIP:` and records no
fabricated feature pass. The shared contract has 15 visual command fixtures
(fills, solid/two-stop brush payloads, strokes, rectangular clip, affine
transform, nested opacity/transform) plus `texture_composite`; all 16 are
gate-accepted and repeat-checked on Vulkan and GLES, while multi-stop linear/
radial and conic `StopsGradient` brush payloads are gate-rejected to CPU once.
On this Linux host, llvmpipe (`LLVM 20.1.2, 256 bits`)
with driver `104865800` and API `1.4.318` reported 460 non-clear legacy pixels
at FNV-1a64 `6107042109939097997`; the repeat-identical shared feature
checksums are recorded in `tests/parity/matrix.json`.

The Vulkan presentation wrapper runs the checked-in proof twice under Xvfb,
validates canonical report bytes and repeat parity, and writes
`artifacts/gpu-presentation-linux/vulkan/`. Candidate CI run `50657952269`
(Linux job `156314066959`, code commit `0c82cbd`) observed the route pass with
driver `llvmpipe`, version `104865800`, adapter `llvmpipe (LLVM 20.1.2, 256 bits)`,
API `Vulkan 1.4.318`, window `x11-window`, format
`bgra8-unorm-swizzle-rgba8`, 4 presented frames, checksum `6107042109939097997`,
and resize `40x24` checksum `16119681303077079437` under
`xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`. Missing loader/ICD/X11
surface support reports explicit `SKIP:` under `unavailable-no-runtime-evidence`.

The GLES wrapper writes `artifacts/gles-smoke/report.json`, defaults to
`EGL_PLATFORM=surfaceless` and `LIBGL_ALWAYS_SOFTWARE=1`, records the observed
driver/renderer strings, and requires two byte-identical renders with equal
FNV-1a64 checksums for the legacy proof and every shared feature when GLES is
available. Its Linux boundary is
`offscreen-gles-not-physical-desktop-L3`; the Android host-simulated run uses
`offscreen-gles-android-host-sim`. Mesa llvmpipe offscreen rendering is
legitimate runtime evidence and must be labeled as such, never as
physical-desktop L3 or physical Android device proof. The Android NDK route
compiles and links the GLES native object for `arm64-v8a` and `x86_64` against
system `libEGL`/`libGLESv2`; that is compile/link evidence, not Android runtime
or physical-device proof. Fresh main CI run `50534867927` (Linux job
`155929363786`, commit `f3d0b75`) observed GLES package tests `7/7` and a smoke
pass on Mesa `llvmpipe (LLVM 20.1.2, 256 bits)` with version
`OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, API `GLES2`, 860 non-clear
legacy pixels at FNV-1a64 `13094778244054615789`, and all 16 features
repeat-identical. A historical local run on Mesa `25.2.8-0ubuntu0.24.04.4`
observed the same legacy checksum and shared checksums and is retained in
`tests/parity/matrix.json` with boundary
`historical-local-run-not-fresh-ci`; the fresh CI observation is
`glesEvidence.ciObservation`. Windows Vulkan and Windows GLES runtime probes
emitted exact loader SKIPs including
`SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing`,
`SKIP: MoUI Vulkan proof skipped: Vulkan loader not found`,
`SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`, and
`SKIP: MoUI GLES proof skipped: GLES loader not found`.

The GLES presentation wrapper runs the Linux EGL X11 window-surface proof twice
under Xvfb and writes `artifacts/gpu-presentation-linux/gles/`. Candidate CI run
`50657952269` (Linux job `156314066959`, code commit `0c82cbd`) observed driver
version `OpenGL ES 3.2 Mesa 25.2.8-0ubuntu0.24.04.5`, API `GLES 2.0 / EGL 1.5`,
window `x11-egl-window`, format `egl-window-rgba8`, 4 frames, checksum
`6107042109939097997`, resize checksum `16119681303077079437`, and byte-identical
repeat reports under `xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`.
Missing EGL/X11 surface support reports explicit `SKIP:`.

The D3D12 wrapper writes `artifacts/d3d12-smoke/report.json` and
`artifacts/d3d12-smoke/d3d12-smoke.log`, and requires two byte-identical renders
with equal FNV-1a64 checksums plus per-feature statuses when D3D12 is
available; the five stroke fixtures must report
`gate-rejected-cpu-fallback`, not a fabricated pixel pass, while the five fills,
rectangular clip/transform/opacity, and proof-only texture fixtures must report
repeat-identical pixel passes when the Windows runtime device is ready. An observed
WARP run records `adapter: "warp"` and uses boundary
`offscreen-warp-not-physical-desktop-L3`; an observed hardware adapter uses
`offscreen-d3d12-proof-not-physical-desktop-L3`; an unavailable loader,
compiler, or adapter prints `SKIP:` with its observed stage diagnostic and
records `offscreen-d3d12-not-run-on-host`. WARP offscreen rendering is legitimate
runtime evidence for the proven clear/rect/rounded/two-stop-gradient subset and
must say so, but it is not physical-desktop L3 evidence or hidden-HWND
presentation. A separate hidden-HWND WARP DXGI swapchain wrapper runs the proof
twice, fence-syncs Present, verifies swapchain-buffer readback/resize, and
writes `artifacts/gpu-presentation-windows/`; candidate CI run `50657952269`
(Windows job `156314066876`, code commit `0c82cbd`) observed boundary
`hidden-hwnd-warp-not-physical-desktop-L3`, driver `warp`, adapter
`Microsoft Basic Render Driver`, feature level `11_0`, 4 frames, checksum
`6107042109939097997`, resize checksum `16119681303077079437`, and byte-identical
repeat reports. Missing WARP swapchain/Present support records compile-only or
unavailable `SKIP:`. On this Linux host the portable shim reports
`SKIP: D3D12 loader or shader compiler missing: D3D12 loader missing (portable shim)`.
Linux and macOS compile the portable loader-missing shim and report an explicit
`SKIP:`; malformed reports or checksum mismatches fail.

The wasm browser wrapper writes `artifacts/wasm-browser-smoke/report.json`,
`summary.md`, and `browser-smoke.log`, locates only a system
Chrome/Chromium binary in `PATH`, and drives headless Chrome over CDP with
Node's built-in HTTP/WebSocket. It executes the shared scene twice against a
real DOM Canvas2D canvas with `putImageData` and `getImageData`, writes an
explicit `SKIP` with a reason when no browser binary is available, fails on
checksum or byte mismatches, and validates its report with
`tools/validate-wasm-browser-report.mjs`. Chrome shutdown waits for the
process tree and retries transient profile-removal races so failures exit
promptly. Fresh main CI run `50534867927` (Linux job `155929363786`, commit
`f3d0b75`) observed wasm-gc core tests `813/813`, scene tests `2/2`, and
headless Google Chrome `158.0.8127.88` pass with all checksums at
`2412021406753178770` over 6144 pixels / 24576 bytes; its boundary is
`real-browser-canvas2d-dom-not-webgpu`.

Fresh main CI run `50534867927` (Windows job `155929363640` at commit
`f3d0b75`) observed `12/12` D3D12 package tests and a passing offscreen D3D12
WARP run on `Microsoft Basic Render Driver` (vendor `0x1414`, device
`0x008c`), feature level `11.0`. The legacy proof had 436 non-clear pixels and
repeat renders at FNV-1a64 checksum `17774717492367158877`; all 11 accepted
shared fill/clip/transform/opacity/proof-only texture scenes were
repeat-identical and matched GLES checksums, while five stroke fixtures
reported `gate-rejected-cpu-fallback`. Windows Vulkan and Windows GLES runtime
probes reported `SKIP` because loaders were missing; the exact observed lines
include `SKIP: MoUI Vulkan proof skipped: Vulkan loader not found` and
`SKIP: MoUI GLES whitebox skipped: GLES loader missing: system EGL/GLES backend is not compiled for this host`,
alongside whitebox, shared-proof, and provider-hybrid loader-not-found `SKIP:`
lines. Its boundary is
`offscreen-warp-not-physical-desktop-L3`: this is offscreen runtime evidence,
not physical-desktop L3, hardware-adapter runtime evidence, or presentation
evidence; unavailable hosts remain explicit `SKIP`. The historical offscreen
boundary remains separate from the candidate presentation observation and does
not promote GPU capability.

Metal tests that need a device compile on every host through the portable C
stub and skip at runtime when `MTLCreateSystemDefaultDevice` finds no device.
The macOS smoke is executable evidence for a real device:

```sh
moon run tests/macos_metal_smoke --target native
```

The explicit package list avoids walking desktop backend packages that only
compile on their matching host. CI covers Linux, macOS, and Windows: Linux runs
metadata, formatting, native checks, Sun tests, golden scenes, and the Sun
control matrix plus the Vulkan package/proof, shared GPU proof contract, Vulkan
smoke-source tests, GLES package/smoke-source tests, and exactly one
`scripts/run-gles-smoke.mjs` proof step whose report and log are uploaded, plus
the GPU presentation contract `11/11`, report validator tests `8/8`, and bounded
twice-run Xvfb proofs for Vulkan and GLES (using Mesa lavapipe ICD and system
X11/EGL packages), whose reports and logs are uploaded under
`artifacts/gpu-presentation-linux/`; the
bounded wasm-gc fake-canvas and real-browser Canvas2D steps whose reports,
summaries, and logs are uploaded; macOS runs Sun tests, golden scenes, the Metal
smoke, and the host smokes; Windows runs Sun core, provider, Vulkan package,
shared GPU proof contract, Vulkan smoke-source, GLES portable shim, D3D12
package/smoke/presentation tests, the GPU presentation contract, and golden
tests, including the cross-platform CPU-present regression, plus exactly one
D3D12 offscreen proof step and the bounded twice-run hidden-HWND WARP
presentation proof whose reports and logs are uploaded. Linux and macOS compile
the D3D12 portable shim.
The Android job runs host tests, builds both CPU ABIs with NDK, validates the
per-ABI GLES fields in `build.json`, runs the host-simulated GLES smoke with
the Android boundary, builds/verifies the x86_64 proof APK, and runs the
managed-emulator proof with a bounded timeout. Fresh main CI run `50534867927`
(Android job `155929363730`, commit `f3d0b75`) observed `1024/1024` host
tests, GLES package `12/12` host-simulated, whitebox `7/7`, NDK and APK builds
pass (233966-byte APK, SHA-256
`51d859d4675bcabb0ab3d5ee6d9a7fb2e7734bec957f4a0dcacb5c0c9c32ca5f`), but the
emulator runner emitted an explicit `SKIP` before boot because `/dev/kvm` was
not readable/writable by the runner. A host without a Vulkan loader/device,
EGL display, or D3D12 loader/compiler/adapter reports an explicit `SKIP`; it is
never recorded as a pass.

The iOS job builds the UIKit/CALayer adapter and CoreText bridge for
`arm64-apple-ios15.0-simulator`, runs the simulator route proof plus 17
deterministic CPU/CoreText capability scenes twice, validates
`artifacts/ios/capabilities.json`, and applies strict parity validation when
the report was runtime-executed. Open PR #34 head
`04670be17987e01455f2096e612402967f05bcf1` fresh CI run `50600083489` (iOS job
`156132794316`) observed Xcode 26.6 / SDK `iphonesimulator 26.5`, runtime
`iOS 26.2` with simulator `iPhone 16e`, logical `48x32` at scale `2`, route
checksums `2412021406753178770`, CoreText status `0`, combined native tests
`16/16`, and two byte-identical capability report launches. The finalized
report records `13` observed capabilities mapped to `supported` iOS parity
cells and `4` bounded partials (`Clip`, `TextShaping`, `EmojiText`,
`AsyncImage`) under boundary
`ios-simulator-cpu-coretext-not-physical-device-L3`; Android and HarmonyOS
capability cells remain `unknown`. On a non-macOS host the build/proof scripts
print and write explicit `SKIP:` reasons for missing Xcode/iPhone simulator
SDK/CoreSimulator, and never fabricate iOS runtime evidence. This is simulator
CPU/CoreText/UIKit `CALayer` behavior evidence only: it is not physical-device
L3, a physical iPhone/iPad or App Store runtime claim, an iOS Metal/physical
GPU backend, or screen-reader/accessibility certification.

Accessibility remains `partial`: the portable core, deterministic host-engine
state/mapping engine, and checked-in macOS NSAccessibility, Windows UIA, and
Linux AT-SPI2 desktop adapter packages are present with compile/link scripts
and deterministic seam proofs. Fresh main CI run `50534867927` at commit
`f3d0b75` observed host-engine checks `183/183`, bridge seams `14/14`, and two
byte-identical host-proof runs at `60/60`; fresh runtime probes observed Linux
unavailable (`code 2`, `atspi_init returned 2`) and macOS/Windows available
(`code 1`). No platform accessibility inspector or screen-reader interaction
has been observed, announcement/focus behavior is limited to what the desktop
routes compiled/tested, and iOS UIKit, Android accessibility, and HarmonyOS
ArkUI bridges remain future work. Missing SDK or runtime prerequisites emit
explicit `SKIP:` reports rather than fabricated passes. See
[docs/accessibility.md](docs/accessibility.md) for the model, host contract,
desktop routes, proof reports, evidence boundary, and remaining platform
routes.

## Text shaping evidence

`moui_sun/text/shaping` defines a bounded portable shaped-run contract with
typed errors, availability probes, advances, offsets, cluster/caret geometry,
SHA-256 helpers, and a simplified fallback that carries an explicit `SKIP:`
reason and is never relabeled as a native backend. Checked-in desktop bridges
link only matching-host system libraries:

- Linux HarfBuzz: `hb_shape` over system HarfBuzz, linked through
  `moui_sun/build.mbtx` with `pkg-config harfbuzz` and `harfbuzz`/`m`.
- macOS CoreText: `CTFont`/`CTLine`/`CTRun`, advances, positions, string
  indices, and UTF-16 cluster snapping through the existing prebuild hook,
  preserving the NSAccessibility archive/link route.
- Windows DirectWrite: `DWriteCreateFactory`, bounded font loader/face,
  script analysis, glyph ids, placements, advances, offsets, and cluster
  mapping through MSVC/system `DWrite.lib` and companion system libraries.

`tests/text_shaping` writes a deterministic 16-case scripted report with
`runtimeObserved=false` and `backend=scripted-fixture`. Matching-host proof
scripts write `artifacts/text-shaping/<platform>/report.json` plus repeated
intermediates and are validated by `scripts/text-shaping/report_schema.mjs`.
Report status distinguishes `passed`, `skipped`, `compile-only`, and
`incomplete`; backend/version, platform/toolchain, system library, font path,
size, SHA-256, and report checksum values are recorded only when observed.
Non-matching hosts or missing SDK/runtime/font prerequisites emit an exact
`SKIP:` or `compile-only:` status instead of a fabricated pass.

Open PR #38 head `706b1c8d03971a711bc0c6ec5921010fc9442170`, CI run
`50768363811`, observed all three desktop native proofs pass and upload
dedicated artifacts (`moui-sun-linux-text-shaping-evidence` id `17422957915`,
`moui-sun-macos-text-shaping-evidence` id `17422658824`, and
`moui-sun-windows-text-shaping-evidence` id `17423484825`). The observed
reports were Linux HarfBuzz `8.3.0` (7 cases, 13 glyphs, 11 advances), macOS
CoreText on macOS `26.7.3` (7 cases, 13 glyphs, 12 advances), and Windows
DirectWrite DLL `6.2.20348.6016` (7 cases, 15 glyphs, 13 advances), all with
`runtimeObserved=true`, `compileOnly=false`, zero skipped cases, byte-identical
repeats, and host-local font SHA-256 metadata. The scripted proof produced
byte-identical 16/16 reports and summaries on all three jobs.

The evidence boundary is `host-local-system-font-runtime-observation`, not
cross-platform glyph-id identity, full paragraph shaping, physical-desktop L3,
or full color-emoji parity. `TextShaping` and `EmojiText` remain `partial`.
See [docs/text-conformance.md](docs/text-conformance.md) for exact font
checksums, APIs, commands, schemas, and remaining gaps.

## Visual evidence

The default visual evidence is Sun-only:

```sh
node scripts/visual-control-matrix.mjs --renderer sun --out artifacts/vm-sun --keep-rgba
node scripts/visual-parity-gate.mjs --self-test
```

The Skia control matrix and Sun-vs-Skia gate remain opt-in reference tooling
for an owner-managed parity environment. They require an explicitly built Skia
provider and are not default CI requirements:

```sh
node scripts/visual-control-matrix.mjs --renderer skia --out artifacts/vm-skia --keep-rgba
node scripts/visual-parity-gate.mjs --sun artifacts/vm-sun --skia artifacts/vm-skia \
  --max-avg 3 --max-worst 10 --report artifacts/visual-parity.json
```

Showcase screenshots are not part of the default checks because the Showcase
module that Sun's example entrypoints import is not a workspace member.

`artifacts/` is gitignored and is never part of a commit.

## Evidence boundary

Headless Xvfb and CI runner results are behavior evidence. They are not
physical-desktop L3 evidence and must not be labeled as L3. Matching
desktop/device evidence, with the presentation route actually observed, is the
only route to an L3 claim. The Vulkan proof labels offscreen llvmpipe/CI evidence
`offscreen-vulkan-proof-not-physical-desktop-L3`; the GLES proof labels offscreen llvmpipe/CI evidence
`offscreen-gles-not-physical-desktop-L3` or
`offscreen-gles-android-host-sim`; neither label is an L3 or physical Android
device claim. The D3D12 proof labels observed WARP offscreen evidence
`offscreen-warp-not-physical-desktop-L3`, hardware offscreen evidence
`offscreen-d3d12-proof-not-physical-desktop-L3`, and skipped runs
`offscreen-d3d12-not-run-on-host`; none is physical-desktop L3 or swapchain/
native-window presentation evidence. Candidate CI run `50657952269` (code
commit `0c82cbd`) observed separate presentation evidence: Linux Vulkan X11 and
GLES EGL X11 under boundary
`xvfb-llvmpipe-virtual-window-not-physical-desktop-L3`, and Windows hidden-HWND
WARP under boundary `hidden-hwnd-warp-not-physical-desktop-L3`. Missing
loader/ICD/display/surface or WARP swapchain support records
`unavailable-no-runtime-evidence` or `compile-only-no-runtime-evidence` with an
explicit `SKIP:`. These labels are virtual/headless behavior evidence, not
physical-desktop L3, real-display resize/present timing, physical GPU hardware,
or physical Android/iOS device claims.
The desktop shaping proofs label their observed fixtures
`host-local-system-font-runtime-observation`; scripted output is explicitly
`runtimeObserved=false` and `backend=scripted-fixture`, never a native result.
Missing shaping SDK/runtime/font prerequisites report exact `SKIP:` or
`compile-only:` status, and host-local fixtures are not physical-desktop L3,
cross-platform glyph-id identity, or full color-emoji evidence.
The wasm browser proof labels its observed subset
`real-browser-canvas2d-dom-not-webgpu`; headless Linux Chrome behavior is not
physical/real-device browser L3, WebGPU, or mobile wasm evidence.

The Android managed-emulator proof has boundary
`emulator-route-level-not-physical-device-L3`, and would still be CPU-rendered
route evidence rather than physical Android L3 or GPU behavior. Fresh main CI
run `50534867927` built and verified the 233966-byte x86_64 proof APK, but
skipped before emulator boot because `/dev/kvm` exists yet was not
readable/writable by the runner. Therefore no
`ANativeWindow_lock`/`unlockAndPost`, PixelCopy readback, `android.text`
runtime result, or runtime checksum result has been observed, and Android
remains `partial`. Candidate CI run `50657952269` observed host `1024/1024`,
GLES package `12/12`, presentation whitebox `11/11` on the host-simulated or
compile-only route, and emitted
`SKIP: /dev/kvm exists but is not readable/writable by runner; KVM acceleration is unavailable to this host user`
before emulator boot. Candidate iOS job `156314066661` emitted
`SKIP: CoreSimulator has no available devices; install an iOS simulator runtime in Xcode`
after combined native tests `16/16`, and HarmonyOS job `156314066976` emitted
`SKIP: OHOS_NDK_HOME is not set; the HarmonyOS NDK/DevEco toolchain is unavailable on this host (SKIP: no OHOS build observed)`
after host tests `9/9` twice; no mobile runtime capability is promoted.

## Release gates

This repository owns the Sun release catalog. The release gates and CI do not
publish modules, create release tags, add release automation, or merge.
Publication, annotated tag creation, and GitHub release publication for
`0.12.0` were completed separately as owner-authorized actions in the recorded
order.

The release-hardening layer is documented in
[`CHANGELOG.md`](CHANGELOG.md), [`docs/releases/README.md`](docs/releases/README.md),
[`docs/releases/0.12.0-checklist.md`](docs/releases/0.12.0-checklist.md), and
[`docs/api-stability.md`](docs/api-stability.md). The machine-readable maturity
status is [`checks/maturity-scorecard.json`](checks/maturity-scorecard.json).
Owner approval for `0.12.0` was recorded on 2026-12-20; both public modules and
the renderer/core pin pair now hold the released `0.12.0` over the previous
`0.11.0` baseline. The MoUI pin remains unchanged at the already-published
registry release `wzzc-dev/moui@0.11.2`. `0.12.0` was released and published to
Mooncakes in the owner-approved order `wzzc-dev/moui_sun` ->
`wzzc-dev/moui_sun_renderer`; the annotated tag `0.12.0` points to commit
`dc3d8e3a5200e1ab96607599363667cf4af9c671`, and GitHub release `MoUI-Sun 0.12.0`
is live at `https://github.com/moui-mbt/moui_sun/releases/tag/0.12.0`, published
`2026-12-22T02:53:08Z`. Registry verification on 2026-12-22 via `moon search`
reports `wzzc-dev/moui_sun@0.12.0` and `wzzc-dev/moui_sun_renderer@0.12.0`; a
clean temporary consumer resolved both modules with no local path override and
passed `moon check --target native`. This post-release docs sync must not
publish, tag, release, or merge.

The single local gate is:

```sh
scripts/check-release.sh --quick
scripts/check-release.sh --full
scripts/check-release.sh --package-dry-run
```

`tools/validate-release-readiness.mjs` checks changelog/version consistency,
the exact base dependency, root workspace membership, release documentation,
the Skia-free runtime boundary, forbidden release commands, and the maturity
scorecard. Publication, annotated tag creation, GitHub release publication, and
merge remain outside the repository gates; this post-release docs sync performs
no publish, tag, release, or merge.
