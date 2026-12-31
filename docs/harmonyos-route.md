# HarmonyOS host route

The HarmonyOS route is a CPU `HostSurface` adapter plus an OHOS/ArkUI text
bridge. A sibling source-only accessibility route adds an OHOS/ArkUI
accessibility adapter package over Sun's shared accessibility engine, with a
portable unavailable fallback, deterministic host seam, and host tests. The
route reuses the shared Sun raster renderer and the MoonBit registry dependency;
it does not add a MoUI source snapshot, a second MoonBit text stack, Skia, or
any third-party graphics library.

## Current status

The checked-in host matrix records HarmonyOS as `partial`. The adapter, typed
text bridge, portable shim, host tests, deterministic checksum proof, and an
OHOS/DevEco build route are checked in. The source-only accessibility adapter
package, portable unavailable fallback, deterministic host-engine seam, package
tests, host proof, and source-only OHOS compile/SKIP route are also checked in.
Historical merged-main CI run `50534867927`
(HarmonyOS job `155929363667`, commit `f3d0b75`) observed host tests `9/9`
twice and portable shim, RGBA, text, and shared smoke checks pass, but the OHOS
build skipped because `OHOS_NDK_HOME` is not set and `runtimeObserved` remained
`false`. No OHOS compile/link or HarmonyOS runtime proof has been observed for
the render/text route, and no OHOS compile/link, ArkUI accessibility runtime,
TalkBack/screen-reader delivery, accessibility-tree inspection, or
physical-device L3 proof has been observed for the accessibility route.

HarmonyOS must stay `partial` (or `stub`) until both a real OHOS build and a
device/emulator proof exist. The 17 HarmonyOS parity capability cells remain
`unknown`; the shared 96x64 smoke scene is route evidence, not a per-capability
claim. Android has a separate partial CPU/JNI route with host proof and an
installable proof APK, but its managed-emulator run also skipped before boot;
Android's per-capability cells remain `unknown`.

## What is implemented

`moui_sun/host/harmonyos/` is a native-only package:

- `harmonyos_surface.mbt` implements `HostSurface` over an ArkUI `XComponent`
  surface id. It validates logical metrics, stores the surface id as an opaque
  `uint64_t`, supports `TopDown`/`BottomUp` frames, and maps every native status
  to a typed `HostError`.
- `native/harmonyos_host.cpp` is the source-only OHOS adapter. It creates an
  `OHNativeWindow` with
  `OH_NativeWindow_CreateNativeWindowFromSurfaceId`, configures
  `SET_BUFFER_GEOMETRY`, `NATIVEBUFFER_PIXEL_FMT_RGBA_8888`, and a CPU-write
  usage, requests a buffer, validates the `BufferHandle`, copies RGBA rows into
  the mapped buffer, flushes it, and releases the native window.
- `arkui_text_bridge.mbt` is the typed `HarmonyOsPlatformTextBridge`. It
  discovers platform families, decodes face metrics and UTF-32 measurements,
  registers bundled font bytes, and resolves a system family name. Decoders are
  deterministic and fail closed on malformed payloads.
- `harmonyos_font_source.mbt` implements `HostFontSource` over bundled bytes or
  `bundle_root/<key>`. System faces use an opaque `arkui:<family>` key because
  ArkUI does not expose system font file bytes.
- `native/sun_harmonyos_unavailable.c` is the portable fallback for desktop
  host-test links. It returns typed failures and a valid empty version-3
  discovery payload; it never fabricates a surface or text result.
- `native/sun_harmonyos_rgba.c` is the framework-free RGBA row converter. It
  copies verbatim RGBA rows, honors source stride, and supports bottom-up
  output orientation.
- `native/harmonyos_rgba.h` is shared by the portable converter and OHOS
  adapter.

The text bridge deliberately reuses the accepted
`@font_query.sun_decode_platform_font_payload` protocol. HarmonyOS does not
introduce a separate MoonBit text stack.

### Accessibility bridge

`moui_sun_renderer/accessibility/harmonyos/` mirrors the iOS accessibility
package over the shared deterministic host engine at platform code 5. Its
source-only boundary is explicit: no OHOS build, ArkUI provider runtime,
TalkBack/screen-reader delivery, physical-device L3, or HarmonyOS parity is
claimed.

- `host.mbt` wraps the shared accessibility engine and native FFI with typed
  availability probes (`PortableFallback`, `DeterministicSeam`,
  `RuntimeUnavailable`, `Disposed`), publish/publish-rollback, announcement,
  focus, action, runtime-observation, cleanup, and disposal functions.
- The platform code-5 mapping covers all 16 canonical roles through a HarmonyOS
  component-type token table. Only Press (`CLICK`), Focus
  (`GAIN_ACCESSIBILITY_FOCUS`), and Scroll (`SCROLL_FORWARD`) are admitted as
  provider actions; Toggle, SetValue, Increment, Decrement, ShowMenu, and Dismiss
  fail closed with typed `UnsupportedAction` rejections.
- Announcements are queued by the engine and posted/queued by the source-only
  adapter as asynchronous attempts only, never claimed delivered. Focus
  requests are validated and attempted only, with typed results; rejected
  actions leave the portable tree unchanged and roll back the engine queue.
- Native handles stay opaque numeric values. Source-only adapter cleanup reports
  bridge, element, event, and container retention counts; deterministic disposal
  releases bridge/shared-engine handles and clears published state and queues,
  while native provider/container cleanup is unobserved at runtime.
- `native/harmonyos_arkui_accessibility.cpp` is the source-only OHOS/ArkUI
  accessibility provider adapter. It compiles only when the OHOS NDK sysroot,
  NAPI, and ArkUI accessibility headers are supplied. Gathered element/event
  declarations are emitted as source-only extern prototypes where SDK header
  revisions may omit them; real ArkUI component-name acceptance, callback
  signatures, element-ID semantics, and provider-link behavior remain
  unverified until an OHOS build and device/emulator runtime proof exist.
- `native/sun_harmonyos_accessibility_unavailable.c` is the portable fallback
  compiled on every host. It returns typed unavailable results and lets the
  MoonBit deterministic seam exercise the shared engine without fabricating an
  ArkUI provider.
- `scripts/harmonyos/accessibility_syntax_stubs/` contains declaration-only
  headers used by the syntax gate; the stubs do not stand in for an OHOS build.

## ABI and API choice

| Input | Choice |
|---|---|
| ABI | `arm64-v8a` / `aarch64-linux-ohos` |
| Minimum API | 18 (`OHOS_API_LEVEL=18`) |
| DevEco SDK | stage-model ArkUI with OHOS NAPI and ArkGraphics2D |
| Native surface API | `native_window/external_window.h` and `native_buffer/native_buffer.h` |
| Pixel format | `NATIVEBUFFER_PIXEL_FMT_RGBA_8888` |
| Buffer usage | CPU write |
| Text bridge | synchronous ArkGraphics2D/ArkUI callbacks through NAPI |
| Accessibility adapter | OHOS NDK/NAPI/ArkUI headers (`native_interface_accessibility.h`, `native_interface_xcomponent.h`), API 18; source-only mapping with unverified component-name and callback acceptance |

The API level is an explicit build input, not a measured device fact. The
actual availability of the selected native-window, text, and ArkUI
accessibility APIs on a given DevEco/SDK combination remains `unknown` until the
build is compiled and run.

## Build route

The build route is checked in at `scripts/harmonyos/build.sh`. It never writes a
`passed` status.

Required for an OHOS compile:

```sh
OHOS_NDK_HOME=/path/to/ohos/sdk
OHOS_TOOLCHAIN_BIN=/path/to/ohos/sdk/toolchains/llvm/prebuilt/linux-x86_64/bin
OHOS_NDK_SYSROOT=/path/to/ohos/sdk/sysroot
OHOS_NAPI_INCLUDE=/path/to/ohos/sdk/napi/include
OHOS_TARGET=aarch64-linux-ohos
OHOS_API_LEVEL=18
```

`OHOS_TOOLCHAIN_BIN` and `OHOS_NAPI_INCLUDE` are optional overrides.
`OHOS_TARGET` and `OHOS_API_LEVEL` default to the values above. `MOON_HOME`
defaults to `$HOME/.moon`.

Run the source-only compile:

```sh
OHOS_NDK_HOME=/path/to/ohos/sdk \
OHOS_NDK_SYSROOT=/path/to/ohos/sdk/sysroot \
OHOS_NAPI_INCLUDE=/path/to/ohos/sdk/napi/include \
  bash scripts/harmonyos/build.sh
```

This compiles `harmonyos_host.cpp` and `sun_harmonyos_rgba.c` and writes
`artifacts/harmonyos/build.json` with `status: "source-compiled"` and
`runtimeObserved: false`.

To link a shared library, also supply a MoonBit OHOS archive:

```sh
OHOS_NDK_HOME=/path/to/ohos/sdk \
OHOS_NDK_SYSROOT=/path/to/ohos/sdk/sysroot \
OHOS_NAPI_INCLUDE=/path/to/ohos/sdk/napi/include \
MOON_HARMONYOS_ARCHIVE=/path/to/moonbit-ohos.a \
  bash scripts/harmonyos/build.sh
```

The script extracts the archive, excludes the portable fallback and duplicate
objects, and writes `status: "source-linked"` for
`artifacts/harmonyos/libmoui_sun_harmonyos.so`. This is still source-only
evidence: `runtimeObserved` remains `false`.

If `OHOS_NDK_HOME` is absent, the script writes:

```text
status: skipped
reason: OHOS_NDK_HOME is not set; ... (SKIP: no OHOS build observed)
```

The skip is a first-class result, not a pass. There is no public MoonBit OHOS
target in this workspace, so the build cannot fabricate a MoonBit archive from
the desktop native output.

The source-only accessibility build route is
`scripts/harmonyos/build-accessibility.sh`:

```sh
OHOS_NDK_HOME=/path/to/ohos/sdk \
OHOS_NDK_SYSROOT=/path/to/ohos/sdk/sysroot \
OHOS_NAPI_INCLUDE=/path/to/ohos/sdk/napi/include \
  bash scripts/harmonyos/build-accessibility.sh
node scripts/harmonyos/validate-accessibility-build.mjs \
  artifacts/harmonyos/accessibility-build.json
bash scripts/harmonyos/check-accessibility-shim.sh
```

It compiles `harmonyos_arkui_accessibility.cpp` against the OHOS NDK sysroot,
NAPI, and ArkUI accessibility headers, and compiles the portable C fallback as
a separate translation unit under the provider build macro. It links a shared
library only when a real MoonBit OHOS archive is supplied. The report in
`artifacts/harmonyos/accessibility-build.json` uses status `source-compiled`,
`source-linked`, or `skipped`, never `passed`, and always records
`runtimeObserved: false`. When `OHOS_NDK_HOME` or headers are absent, the script
writes an explicit `SKIP:` reason and exits 0 without fabricating an OHOS build
or MoonBit OHOS archive. A broken adapter compile or validator failure exits
nonzero.

The ArkTS/NAPI proof skeleton lives in `scripts/harmonyos/proof_app/`. It is
source-only and has not been compiled by DevEco or run on a HarmonyOS
device/emulator. See its README for the XComponent surface-id flow, synchronous
bridge contract, `libmoui_sun_harmonyos.so` module name, and library placement.

## Host-side evidence

The host-testable portion is deterministic and runs without OHOS:

```sh
moon test moui_sun/host/harmonyos tests/harmonyos_proof --target native
bash scripts/harmonyos/check-shim.sh
bash scripts/harmonyos/run-host-proof.sh

moon test moui_sun_renderer/accessibility/harmonyos tests/accessibility_hosts --target native
moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts
moon run tests/accessibility_hosts_proof --target native -- --out artifacts/accessibility-hosts-repeat
cmp artifacts/accessibility-hosts/report.json artifacts/accessibility-hosts-repeat/report.json
node scripts/accessibility-desktop/validate-report.mjs artifacts/accessibility-hosts/report.json
bash scripts/harmonyos/check-accessibility-shim.sh
bash scripts/harmonyos/build-accessibility.sh
node scripts/harmonyos/validate-accessibility-build.mjs artifacts/harmonyos/accessibility-build.json
node --test tests/accessibility_harmonyos/validate-accessibility-build.test.mjs
```

Historical merged-main CI run `50534867927` observed these host-side checks pass: `9/9` host
tests twice, plus portable shim, RGBA converter, text decoding, and shared
smoke-scene checks. `run-host-proof.sh` writes
`artifacts/harmonyos/report.json` and `report.md` with status `partial`, the
exact commands, and explicit unknown fields. The report is not committed;
`artifacts/` is gitignored.

The host checks verify:

- portable-shim attach/resize/present/release failures map to `HostError`;
- RGBA conversion with non-tight source stride and bottom-up orientation;
- face-metrics and UTF-32 measurement payload decoding, including caret ends;
- bundled font bytes and typed system-key failures;
- typed bridge failures when the ArkUI bridge is absent;
- the shared 96x64 Sun smoke scene checksum `2412021406753178770` at logical
  size 48x32 and scale 2.

The accessibility host route adds:

- HarmonyOS package tests `11/11` covering probe/disposal, portable fallback,
  publish acceptance and stale-revision rejection, typed attachment rejection,
  direct engine publish/action-queue rollback invariants, posted/queued-only
  announcements, attempted-only focus, supported/unsupported actions, invalid
  revision/node/action rejection, all 16 canonical role mappings, and
  deterministic disposal clearing bridge/shared-engine handles, published state,
  and queues; native adapter provider/container cleanup reports are source-only
  and runtime-unobserved;
- shared host suite `6/6` covering the bridge contract and per-adapter
  dispose/idempotence paths, including HarmonyOS provider-action limits;
- the deterministic five-platform host proof reporting `100/100` checks
  (20 per platform) on two byte-identical runs, carrying
  `harmonyos-portable-host-engine-seam-not-runtime-arkui-not-physical-device-L3`;
- Node validator tests `9/9`, the adapter syntax gate over the declaration
  stubs, and a source-only OHOS compile route that emits an explicit `SKIP:`
  report with `runtimeObserved=false` when `OHOS_NDK_HOME` or headers are
  absent.

The checks do not compile the OHOS C++ adapter, create an `OHNativeWindow`, call
ArkGraphics2D, present to a device, or observe RGBA alpha/premultiplication
behavior in OHOS native buffers. The accessibility host checks likewise do not
compile the OHOS ArkUI accessibility adapter, attach an ArkUI provider, observe
accessibility focus or announcement delivery, inspect a live accessibility tree,
or run TalkBack or a physical device.

## Evidence boundary

| Area | Status |
|---|---|
| MoonBit HarmonyOS package and host tests | verified by historical merged-main CI run `50534867927`: `9/9` twice |
| portable C shim and RGBA converter | verified by historical merged-main CI host checks |
| shared smoke-scene checksum | verified by historical merged-main CI host checks |
| HarmonyOS accessibility package and host tests | checked in; local Linux host run reports `11/11` package tests, shared suite `6/6`, and `100/100` five-platform proof runs repeated byte-identically |
| HarmonyOS accessibility portable fallback and source-only adapter syntax | portable fallback compiles on hosts; source-only adapter syntax-checked over declaration stubs; no OHOS compile/link observed |
| HarmonyOS source-only OHOS accessibility compile/link | explicit `SKIP:` with `runtimeObserved=false` when NDK/headers absent; `source-compiled`/`source-linked` never `passed`, no OHOS compile/link observed |
| ArkUI accessibility provider runtime | unknown |
| TalkBack/screen-reader accessibility delivery | unknown |
| Accessibility-tree inspection and physical-device L3 | unknown |
| `harmonyos_host.cpp` OHOS compile/link | source-only, not observed |
| ArkTS/NAPI proof harness | source-only, not observed |
| `OHNativeWindow` presentation | unknown |
| ArkUI discovery, metrics, carets, registration | unknown |
| RGBA_8888 alpha/premultiplication convention | unknown |
| HarmonyOS device/emulator L3 | unknown |
| 17 HarmonyOS parity capability cells | unknown |

The route remains a CPU host adapter; it does not claim an OHOS GPU backend.
The accessibility route remains source-only adapter and host-engine seam
evidence; it does not claim ArkUI runtime, TalkBack/screen-reader delivery,
accessibility-tree inspection, physical-device L3, or HarmonyOS parity.
CI observed compile-checking the portable shim and running the host unit tests;
the OHOS build stage emitted an explicit skip because `OHOS_NDK_HOME` was
absent. It must not pretend that an absent OHOS toolchain produced a HarmonyOS
build.
