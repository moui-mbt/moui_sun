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
  renders the evidenced rect/rounded/gradient subset, reads RGBA8 back through
  a host-visible buffer, and uses a pre-bound CPU companion for text, images,
  unsupported commands, and one-shot recovery.
- `sun_gles` is the internal Linux/Android offscreen visual backend. It uses
  only system EGL/GLES APIs (`libEGL`, `libGLESv2`/`libGLESv3`), creates an
  offscreen RGBA8 PBuffer target, reads pixels back with `glReadPixels`, and
  presents through the host CPU route. It reuses the shared 76-byte visual wire
  geometry and proves clear, rect, rounded rect, and two-stop linear/radial
  gradients; macOS and Windows link a portable typed-failure shim and never
  select it. Text, images, paths, shadows, layers, filters, shader effects,
  rounded/path clips, platform views, and overlays take the one-shot CPU
  companion.

Selection happens once at bind time. On macOS, Sun prefers Metal when the host
surface has a compatible native surface and the Metal device probe succeeds;
otherwise Vulkan when its probe succeeds; otherwise CPU. On Linux and Windows,
Sun prefers Vulkan, then GLES, then CPU. Windows keeps `d3d12_probe_ok`
reserved and is compatible with `D3D12 > Vulkan > GLES > CPU` after the parallel
D3D12 branch lands. Android prefers GLES, then CPU. CPU fallback reasons
distinguish a missing Vulkan/GLES loader from a failed probe.

If a Metal, Vulkan, or GLES bind fails, Sun binds CPU once and returns that CPU
session. A bound Vulkan or GLES session activates its pre-bound CPU companion
once for an unsupported command, failed submission, or injected context loss;
GLES requires a full repaint on fallback and exposes the recovery count. There
is no per-frame backend switch and no repeated per-frame retry; disposal is
idempotent.

Linux and Windows presentation is supplied by the host through
`HostSurface.cpu_present` / `PresentTarget`; Vulkan frames also finish through
that host-owned route after readback, and GLES frames finish through it after
`glReadPixels` readback. This is not a swapchain or native-window presentation
claim and no physical Android device proof is claimed. The regression test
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
- `wzzc-dev/moui_sun@0.11.0` (workspace module; Sun release version)
- `wzzc-dev/moui_sun_renderer@0.11.0` (workspace module; Sun release version)

The Sun modules remain at `0.11.0`; their version bump belongs to a separate
Sun release rather than this MoUI dependency update.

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
moon fmt --check
moon check --target native
moon test moui_sun/graphics --target native
moon test moui_sun/text --target native
moon test moui_sun/renderer --target native
moon test moui_sun/softbuffer --target native
moon test moui_sun/host --target native
moon test moui_sun/accessibility --target native
moon test tests/accessibility --target native
moon test tests/host_adapter --target native
moon test moui_sun_renderer --target native
moon test moui_sun_renderer/metal --target native
moon test moui_sun_renderer/vulkan --target native
moon test moui_sun_renderer/gles --target native
moon test tests/golden --target native
moon test tools/capabilities --target native
moon run tests/vulkan_smoke --target native
node scripts/run-vulkan-smoke.mjs
moon test tests/gles_smoke --target native
moon run tests/gles_smoke --target native
node scripts/run-gles-smoke.mjs
moon run tests/accessibility_proof --target native -- --out artifacts/accessibility
```

`scripts/check-release.sh --quick` is the bounded local pull-request gate.
`--full` adds text conformance, wasm, CPU benchmark, parity/competitive, and
optional Vulkan/GLES evidence. A host without a Vulkan or EGL loader/device/
display prints an explicit `SKIP:` and never records a pass.
`--package-dry-run` prints a `SKIP:` with the toolchain limitation when
`moon package --dry-run` is not implemented.

The GLES wrapper writes `artifacts/gles-smoke/report.json`, defaults to
`EGL_PLATFORM=surfaceless` and `LIBGL_ALWAYS_SOFTWARE=1`, records the observed
driver/renderer strings, and requires two byte-identical renders with equal
FNV-1a64 checksums when GLES is available. Its Linux boundary is
`offscreen-gles-not-physical-desktop-L3`; the Android host-simulated run uses
`offscreen-gles-android-host-sim`. Mesa llvmpipe offscreen rendering is
legitimate runtime evidence and must be labeled as such, never as
physical-desktop L3 or physical Android device proof. The Android NDK route
compiles and links the GLES native object for `arm64-v8a` and `x86_64` against
system `libEGL`/`libGLESv2`; that is compile/link evidence, not Android runtime
or physical-device proof.

Metal tests that need a device compile on every host through the portable C
stub and skip at runtime when `MTLCreateSystemDefaultDevice` finds no device.
The macOS smoke is executable evidence for a real device:

```sh
moon run tests/macos_metal_smoke --target native
```

The explicit package list avoids walking desktop backend packages that only
compile on their matching host. CI covers Linux, macOS, and Windows: Linux runs
metadata, formatting, native checks, Sun tests, golden scenes, and the Sun
control matrix plus the Vulkan package/proof, GLES package/smoke-source tests,
and exactly one `scripts/run-gles-smoke.mjs` proof step whose report and log
are uploaded; macOS runs Sun tests, golden scenes, the Metal smoke, and the
host smokes; Windows runs Sun core, provider, Vulkan package, GLES portable
shim, and golden tests, including the cross-platform CPU-present regression.
The Android job runs host tests, compiles/links the GLES native object for both
ABIs, validates the per-ABI GLES fields in `build.json`, and runs the
host-simulated GLES smoke with the Android boundary. A host without a Vulkan
loader/device or EGL display reports an explicit `SKIP`; it is never recorded as
a pass.

Accessibility remains `partial`: the portable core and deterministic proof are
checked in, while native NSAccessibility, UIA, AT-SPI, UIKit, Android, and ArkUI
bridges and real screen-reader observations are future work. See
[docs/accessibility.md](docs/accessibility.md) for the model, host contract,
proof report, and remaining platform routes.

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
only route to an L3 claim. The GLES proof labels offscreen llvmpipe/CI evidence
`offscreen-gles-not-physical-desktop-L3` or
`offscreen-gles-android-host-sim`; neither label is an L3 or physical Android
device claim.

## Release gates

This repository owns the Sun release catalog. Stage 2 does not publish
modules, create release tags, or add release automation. The migration PR stays
unmerged for the owner.

The release-hardening layer is documented in
[`CHANGELOG.md`](CHANGELOG.md), [`docs/releases/README.md`](docs/releases/README.md),
[`docs/releases/0.12.0-checklist.md`](docs/releases/0.12.0-checklist.md), and
[`docs/api-stability.md`](docs/api-stability.md). The machine-readable maturity
status is [`checks/maturity-scorecard.json`](checks/maturity-scorecard.json).
The modules remain at `0.11.0`; `0.12.0` is a recommended owner-approved
minor and has not been released, tagged, or published.

The single local gate is:

```sh
scripts/check-release.sh --quick
scripts/check-release.sh --full
scripts/check-release.sh --package-dry-run
```

`tools/validate-release-readiness.mjs` checks changelog/version consistency,
the exact base dependency, root workspace membership, release documentation,
the Skia-free runtime boundary, and the maturity scorecard. Publishing remains
an owner decision.
