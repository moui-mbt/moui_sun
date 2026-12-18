# Host target matrix

The machine-readable matrix is
[`checks/host-targets.json`](../checks/host-targets.json). It records an
explicit claim for every target instead of inferring support from a package
that merely compiles.

| Target | Kind | Status | Route artifact |
|---|---|---|---|
| macOS | desktop | supported | `moui_sun/softbuffer/native_renderer.c` |
| iOS | mobile | stub | none |
| Android | mobile | stub | none |
| HarmonyOS | mobile | stub | none |
| Windows | desktop | supported | `moui_sun/softbuffer/native_renderer.c` |
| Linux | desktop | supported | `moui_sun_renderer/binding_factory.mbt` |

`supported` means the named checked-in build or present route exists.
`routeArtifact` is required for a supported target and must be absent for a
stub or planned target.

## GPU accelerator status

The six host cells above remain `supported` because the CPU route is present
and is the guaranteed fallback. GPU support is recorded separately so a
compile-only or probe-only path never promotes a host cell:

| Host | Internal accelerator | Current status | Evidence |
|---|---|---|---|
| macOS | Metal | partial | Metal package tests, direct-GPU command lowering, and the macOS smoke lane |
| Linux | Vulkan | partial | Offscreen rect + rounded rect + gradient proof with RGBA8 readback on a real Vulkan device; text/images/paths/shadows/layers/filters still fall back to CPU |
| Windows | Vulkan | partial | Portable stub and native CI compile/probe coverage; no Windows Vulkan device proof yet |

Linux and Windows select Vulkan only when the bind-time probe reports a
compatible physical device. The probe enumerates devices, requires RGBA8
color-attachment/transfer/sample support, prefers a discrete or integrated GPU,
and accepts a CPU Vulkan device such as Mesa lavapipe as CI evidence. A missing
loader, no physical device, unsupported format, or initialization failure is a
typed probe result and selects CPU.

Run the Linux proof directly:

```sh
moon run tests/vulkan_smoke --target native
node scripts/run-vulkan-smoke.mjs
```

The second command writes `artifacts/vulkan-smoke/report.json`. A host without
a Vulkan loader or physical device reports `SKIP:` and a report status of
`skipped`; it does not report a pass. The proof is offscreen behavior evidence,
not physical-desktop L3 evidence, and it does not claim a swapchain or native
window presentation route.

## Wasm web route

Wasm/web is not a seventh P0 target cell in this desktop/mobile matrix; the
matrix validator intentionally keeps the six native targets above. The
separate wasm-gc CPU route is recorded under `wasmWeb` in
[`checks/host-targets.json`](../checks/host-targets.json) and documented in
[wasm-route.md](wasm-route.md).

Its current status is `partial`: the shared core, browser asset adapter, and
canvas2d `HostSurface` compile and pass the Node smoke, and the smoke output is
pixel-identical to the native reference. Real browser DOM presentation and
WebGPU are not verified. This is not a mobile route; iOS, Android, and
HarmonyOS cells stay `unknown`.

The iOS, Android, and HarmonyOS entries are compile-time adapter stubs. Their
constructors return `UnsupportedHost`, and they are not wired into the renderer
provider. A mobile entry may become `supported` only together with a real
build, presentation route, and route artifact; compiling the stub is not
evidence of a shipping mobile renderer.

`checks/host-targets.json` is checked by both the MoonBit descriptor validation
in `moui_sun/host` and the fail-closed Node validator:

```sh
node --test tools/validate-release-closure.test.mjs
node tools/validate-release-closure.mjs
moon test moui_sun/host --target native
```

The Node validator rejects duplicate or missing targets, unsupported target
ids, false `supported` claims (including every mobile target), missing route
artifacts, and route paths that do not exist.

Behavior evidence from CI is not a physical-device L3 claim. A mobile target
still needs an observed device route before this matrix changes.
