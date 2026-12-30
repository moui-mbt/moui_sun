# Wasm-gc CPU route

Sun now has a wasm-gc CPU route that runs the same MoonBit raster core as the
native CPU renderer. It is a browser-facing host adapter, not a new MoUI
provider family and not a replacement for the native `sun-raster` provider.

## Target split

The workspace keeps `preferred_target = "native"` and adds wasm-gc only where
the code is portable:

| Package | Target restriction | Role |
|---|---|---|
| `moui_sun/graphics` | none | Pure MoonBit raster, paths, gradients, pixmaps |
| `moui_sun/renderer` | none | Shared CPU render and text-mask core |
| `moui_sun/text` | none | Text shaping, layout, font parsing, `TextSystem` |
| `moui_sun/host` | none | `HostSurface`, `AssetSource`, memory adapters |
| `moui_sun/host/web` | `wasm-gc` | Browser asset bridge and `BrowserAssetSource` |
| `moui_sun/host/native` | `native` | File assets and native host surface |
| `moui_sun/text/native` | `native` | File-backed font loaders and font-file APIs |
| `moui_sun/softbuffer` | `native` | Native softbuffer stub/present route |
| `moui_sun_renderer` | root package `native`; module `+native+wasm-gc` | Native MoUI provider |
| `moui_sun_renderer/metal` | `native` | Internal Metal backend |
| `moui_sun_renderer/web` | `wasm-gc` | Canvas2D `HostSurface` and CPU provider |

`moui_sun_renderer/moon.mod` declares `supported_targets = "+native+wasm-gc"`
while the root provider package remains native-only. This keeps the native
MoUI provider behavior unchanged and lets `moui_sun_renderer/web` compile
against the shared core on wasm-gc.

## No file-system I/O in the wasm core

`moonbitlang/x/fs` is imported only by native-only packages:

- `moui_sun/host/native`
- `moui_sun/host/font_query`
- `moui_sun/text/native`
- `moui_sun/softbuffer`

The wasm-compiled `moui_sun/text` and `moui_sun/host` packages no longer import
`@fs`. The old file-backed APIs moved to native subpackages:

- `@host_native.FileAssetSource`
- `@text_native.FileFontLoader`, `@text_native.FontFileSource`
- `@text_native.read_file[_result]`, `write_file`, `file_exists`
- `@text_native.register_font_file[_result]`

Portable code uses the generic `TextSystem::register_font_asset` entry point
with any `AssetSource` implementation. `MemoryAssetSource` is the deterministic
fallback; the browser adapter reads preloaded assets through imports and falls
back to that same memory source when an asset is unavailable.

## Browser host contract

The `sun_web` module is provided by
`moui_sun_renderer/web/runtime.js`. The wasm imports are deliberately scalar
because wasm-gc strings and byte arrays are GC references, not JavaScript
strings or linear-memory pointers.

### Strings and assets

Strings cross the boundary as a JavaScript-side handle:

```text
begin_string() -> handle
string_append_char(handle, code_unit)
finish_string(handle)
```

Assets must be registered before the module starts because `AssetSource` is
synchronous:

```text
asset_bridge_available() -> Bool
asset_has(key_handle) -> Bool
asset_length(key_handle) -> Int
asset_read_word(key_handle, byte_offset) -> Int
```

Bytes are copied in 32-bit words. `BrowserAssetSource::new(fallback)` uses the
JavaScript table when it has the key and otherwise delegates to the supplied
`MemoryAssetSource`. This keeps embedded fonts and images usable without
`moonbitlang/x/fs`.

### Canvas2D presentation

`WebHostSurface` implements the portable `HostSurface` contract:

```text
create_canvas(id_handle, width, height) -> WebCanvas
canvas_is_valid(canvas) -> Bool
resize_canvas(canvas, width, height)
begin_frame(canvas, width, height) -> WebFrame
frame_write_word(frame, byte_offset, word)
present_frame(frame)
```

`present_frame` uses a real DOM `CanvasRenderingContext2D.putImageData` when a
document is available. In Node it records the frame on a deterministic fake
canvas so `tests/wasm_smoke/run.mjs` can checksum and encode pixels without a
browser binary. The real-browser harness additionally reads the DOM canvas
back with `getImageData` and compares those bytes with the native reference.
Frame validation is shared across native and browser surfaces through
`@host.validate_rgba_frame`.

Production Sun WebGPU renderer/host surface and GPU geometry rasterization are
not implemented. There is no third-party graphics library and no Skia
dependency in this route. The only
WebGPU code paths are the bounded browser-platform capability probe described
below (adapter, device, queue, `writeBuffer`, shader pipeline, and offscreen
readback), its `GPUQueue.writeBuffer` transfer helper, and the bounded Sun
CPU-frame WebGPU presentation/readback probe described below. None is a
production Sun WebGPU renderer, host surface, or GPU geometry rasterization
route, and the Canvas2D route stays the default and only Sun web presentation
route.

### `GPUQueue.writeBuffer` transfer helper (bounded, fail-closed)

`tests/wasm_webgpu_probe/writebuffer.mjs` implements the first real
WebGPU data-transfer slice. `writeBufferBytes(queue, buffer, byteOffset,
data)` calls only the browser platform `queue.writeBuffer(buffer,
byteOffset, data)` method, normalizes RGBA/byte input to a `Uint8Array`,
validates the offset, length, queue, buffer, and `writeBuffer` presence,
and returns an explicit `{ ok, byteOffset, byteCount, checksum }` success
or `{ ok: false, code, message }` failure. Missing queue/buffer/
`writeBuffer`, negative or fractional offsets, empty data, a range that
overflows `buffer.size`, and a throwing `writeBuffer` all fail closed
without pretending the transfer happened and without silently truncating
or clearing bytes.

`runWriteBufferTransferProbe({ device })` exercises the real path when an
adapter is actually available: it creates a `COPY_DST | MAP_READ` buffer,
writes the deterministic 32-byte pattern (FNV-1a 64 checksum
`2096891117326275824`) at offset 0 through `device.queue.writeBuffer`,
maps the buffer back, and only reports success if the readback bytes
match byte-for-byte and the checksum matches. Deterministic Node tests
with a fake queue and fake buffer
(`tests/wasm_webgpu_probe/writebuffer.test.mjs`) prove the exact
`writeBuffer` arguments, offset + byte preservation, and every fail-closed
case without claiming a real adapter. Fake-queue tests are contract
evidence only: they do not prove a real GPU, a real adapter, or a
hardware queue. The 2026-12-30 headless software Chromium probe below
executes this helper against a browser-platform SwiftShader adapter and
observes byte-identical transfer readback; that remains a software-adapter
capability observation, not a hardware queue or Sun WebGPU route.

### WebGPU availability probe (fail-closed)

A bounded browser-platform probe, not a Sun WebGPU route, checks whether
headless Chrome exposes a usable WebGPU adapter. It uses only the browser
platform API: `navigator.gpu`, `requestAdapter()` (default and low-power),
`requestDevice()`, the `GPUQueue.writeBuffer` transfer probe above, a WGSL
shader pipeline, an offscreen 4x4 render, and a buffer readback of the
deterministic red clear pattern (FNV-1a 64 checksum
`16824045258827521797`). It does not render the Sun scene and never
fabricates adapter, writeBuffer, shader, or pixel observations. A
`passed` report requires a real adapter, device, and queue, an actually
executed `writeBuffer` whose readback matched byte-for-byte, a compiled
shader pipeline, and the red-pattern readback. If `navigator.gpu`,
`requestAdapter`, `requestDevice`, the queue, buffer creation,
`writeBuffer`, or map/readback fails, the probe records the exact stage
(`navigator.gpu`, `requestAdapter`, `requestDevice`, `queue`,
`createBuffer`, `writeBuffer`, `mapAsync`, `getMappedRange`, `unmap`,
`readback-mismatch`, or `checksum-mismatch`) and stays fail-closed.

```sh
node scripts/run-wasm-webgpu-probe.mjs
node tools/validate-wasm-webgpu-probe-report.mjs artifacts/wasm-webgpu-probe/report.json
node --test tests/wasm_webgpu_probe/writebuffer.test.mjs
node --test tools/validate-wasm-webgpu-probe-report.test.mjs
node --test scripts/run-wasm-webgpu-probe.test.mjs
```

The runner launches a system Chrome/Chromium binary with
`--enable-unsafe-swiftshader`, `--enable-unsafe-webgpu`,
`--use-angle=swiftshader`, `--use-vulkan=swiftshader`,
`--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU`, and
`--disable-vulkan-surface` (never `--disable-gpu`, which would suppress the
probe itself), serves `tests/wasm_webgpu_probe/probe.*` over localhost, and
drives it over CDP.
The validator accepts exactly three evidence forms: `passed` (real adapter,
executed `writeBuffer` with byte-identical readback, shader pipeline, and
red-pattern readback bytes), `unavailable` (the exact stage where the
platform stopped, with no writeBuffer, shader, or render evidence beyond
it), and `skipped` (no system browser binary in `PATH`). `failed` reports
are rejected as evidence, and an `unavailable` report carrying writeBuffer
or render evidence is rejected. The runner exits 0 for both `passed` and honest `unavailable`;
CI uploads `moui-sun-wasm-webgpu-probe-evidence` and validates the report.

On 2026-12-30 (Asia/Shanghai), two independent bounded runs using the locally
cached Google Chrome for Testing `161.0.8219.4` binary at
`/home/chuang/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome`
passed. The binary was exposed through a temporary `PATH` symlink
`/tmp/moui-chrome-path/chrome` as candidate `chrome`, so no runner override
was needed and the system-search contract stayed unchanged. Both runs used
the six flags above, omitted `--disable-gpu`, and reported `Chrome/161.0.8219.4`
at `--headless=new`. The reports were generated at
`2026-12-29T20:28:54.703Z` and `2026-12-29T20:29:20.353Z` and are identical
except for `generatedAt` and `browser.remoteDebuggingPort`. Checked-in
evidence is in `tests/wasm_webgpu_probe/evidence/2026-12-30-run1.json`,
`2026-12-30-run2.json`, the matching summaries and browser logs, and
`2026-12-30-repeat.md`.

The observed adapter reports `vendor: google`, `architecture: swiftshader`,
`isFallbackAdapter: true`, `infoSource: adapter.info`, 21 feature names, and
31 limits. `device.present`, `shader.compiled`, and `shader.pipelineCreated`
are true. The queue writes the deterministic 32-byte pattern at offset 0 and
reads it back byte-identically with checksum `2096891117326275824`. The
offscreen 4x4 render uses a 256-byte row stride and reads back all opaque red
pixels with checksum `16824045258827521797`. Both reports validate as
`passed` with boundary
`webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`.

This proves only a bounded WebGPU adapter, device, queue `writeBuffer`,
shader pipeline, offscreen render, and readback observation on headless
software Chromium (SwiftShader/Vulkan) on this shared, busy host. It is not
hardware-GPU, physical-browser L3, quiet-host, performance, paired-timing,
gate-pass, or capability-promotion evidence; a production Sun WebGPU
renderer/host surface and GPU geometry rasterization remain unimplemented.
Earlier local trials on 2026-12-28 with
Chrome for Testing `161.0.8219.4` and Google Chrome `159.0.8154.112` returned
`null` from `requestAdapter()` for both preferences and remain historical
absence evidence only under boundary
`webgpu-unavailable-headless-chrome-not-hardware-gpu`. The ordinary host
`PATH` still contains no system browser candidate, so a default local run
records the explicit `skipped` stage (`no-system-browser-binary`); the runner
continues to fail closed rather than fabricate a pass.

### WebGPU presentation/readback probe (bounded, test-only)

`tests/wasm_webgpu_presentation_probe/` adds a test-only presentation probe
for the shared Sun wasm-gc CPU frame. It is not a Sun WebGPU renderer, host
surface, or GPU geometry rasterization route. The browser page executes the
existing wasm smoke scene with the real browser asset/config and the real DOM
Canvas2D host, retains the Sun-presented 96x64 RGBA frame (6144 pixels /
24576 unpadded bytes, 384-byte source rows), and keeps that CPU frame for
WebGPU. It requires real `navigator.gpu`, `requestAdapter`, and
`requestDevice`; there is no fabricated adapter, pipeline, or pixel result.
Fail-closed stages are `navigator.gpu`, `requestAdapter`, `requestDevice`,
`queue`, `textureUpload`, `shader`, `pipeline`, `render`, `copy`, `map`,
`readback`, and `checksum`. An honest `unavailable` report records the exact
stage where the platform stopped before a real adapter/device or pipeline
exists, and `skipped` is emitted when no system browser binary is found in
`PATH`; neither form becomes a passed claim.

When an adapter and device exist, the probe uploads the Sun CPU frame to a
96x64 `rgba8unorm` texture with usage `COPY_DST|TEXTURE_BINDING` through
`queue.writeTexture`, padding each 384-byte source row to a 512-byte stride
(128 padding bytes per row, 32768 padded bytes). It creates a WGSL module and
render pipeline, draws a fullscreen `textureLoad` quad (6 vertices) copying
texels into an offscreen 96x64 `rgba8unorm` target with usage
`RENDER_ATTACHMENT|COPY_SRC`, copies that target into a `MAP_READ|COPY_DST`
buffer with 512-byte `bytesPerRow` and `rowsPerImage` 64 (32768 bytes), maps
and reads back, strips the 128 padding bytes per row to 24576 unpadded bytes,
and computes FNV-1a64. A passed result requires a real adapter and device, a
compiled module and created render pipeline, an actually executed render pass
and copy, readback byte count 24576, checksum exactly
`2412021406753178770`, readback bytes byte-identical to the Sun CPU frame, and
the boundary
`webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`.
The report records adapter info and flags, browser version, bytes/checksum and
base64, pipeline/pass/copy counters, and repeat evidence honestly.

```sh
node scripts/run-wasm-webgpu-presentation-probe.mjs
node tools/validate-wasm-webgpu-presentation-report.mjs artifacts/wasm-webgpu-presentation-probe/report.json
node --test tests/wasm_webgpu_presentation_probe/contract.test.mjs
node --test tools/validate-wasm-webgpu-presentation-report.test.mjs
node --test scripts/run-wasm-webgpu-presentation-probe.test.mjs
```

The runner reuses the system-browser search, six WebGPU launch flags, CDP
launch, and bounded cleanup helpers. It refuses missing browser binaries with
`skipped`, launches `--headless=new` Chrome with
`--enable-unsafe-swiftshader`, `--enable-unsafe-webgpu`,
`--use-angle=swiftshader`, `--use-vulkan=swiftshader`,
`--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan,WebGPU`, and
`--disable-vulkan-surface` (never `--disable-gpu`), serves the wasm smoke and
asset fixtures over localhost, and writes `report.json`, `summary.md`, and
`presentation-probe.log` under
`artifacts/wasm-webgpu-presentation-probe/`. `failed` reports are rejected by
either the validator or the fail-closed CI sequence. The validator accepts
only `passed`, honest `unavailable`, or `skipped` evidence; it rejects a wrong
checksum/length/bytes, missing or fabricated adapter/device/pipeline/pass/copy
or readback evidence, wrong stride/padding, missing required launch flags,
`--disable-gpu`, a non-headless/non-CDP claim, wrong boundary, or a report
that claims full Sun WebGPU rendering, hardware GPU, physical-browser L3,
timing, parity, or superiority. Deterministic Node tests with fake WebGPU and
fake queue objects are labeled contract-only and never assert a real adapter
or hardware result.

CI runs Node unit tests for the probe, builds the wasm smoke fixtures, runs
the probe twice independently in bounded runs, validates each report, compares
the two reports with `--repeat` (allowing only `generatedAt`,
`browser.remoteDebuggingPort`, and optional volatile browser diagnostics to
differ), and uploads `moui-sun-wasm-webgpu-presentation-evidence`. A failed
report fails the job; honest `unavailable`/`skipped` forms remain validated
absence evidence and do not become passed claims.

On 2026-12-31 (Asia/Shanghai), against verified `origin/main`
`e385c03806efa15ee46fa81dde50d554b3d20554`, two independent bounded runs using
the locally cached Google Chrome for Testing `161.0.8219.4` binary at
`/home/chuang/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome`
(exposed through the temporary `PATH` symlink
`/tmp/moui-chrome-path/chrome`) passed. Reports were generated at
`2026-12-30T17:41:37.708Z` and `2026-12-30T17:42:03.872Z`; the runs recorded
Chrome `161.0.8219.4` under `--headless=new` via CDP, a fallback adapter
(`vendor: google`, `architecture: swiftshader`, `isFallbackAdapter: true`,
21 features, 31 limits, `infoSource: adapter.info`), and a real device and
queue. The observed upload used `rgba8unorm` usage 6, 384-byte source rows
padded to 512-byte stride (128 padding bytes/row, 32768 padded bytes); the
compiled WGSL module reported 0 errors and entry points `vertex_main` /
`fragment_main`; the created pipeline rendered one 6-vertex `textureLoad`
fullscreen quad into the offscreen `rgba8unorm` target (usage 17); one copy
went to a 32768-byte readback buffer (usage 9, `bytesPerRow` 512,
`rowsPerImage` 64); and after stripping 128 bytes/row the readback contained
24576 bytes with checksum `2412021406753178770`, byte-identical to the Sun
CPU frame. Observed counters were one upload, shader module, pipeline, render
pass, draw call, copy, and submitted command buffer. Both reports validate as
`passed` under the exact presentation probe boundary; they match on every
evidence field except `generatedAt` and `browser.remoteDebuggingPort` (the
repeat comparator also ignores optional volatile browser diagnostics).
Checked-in summaries, runner logs, the repeat record, and a compact stable-field
repeat summary are in `tests/wasm_webgpu_presentation_probe/evidence/` (dated
2026-12-31); canonical full reports remain in the local artifacts directory
and CI artifact. The host is shared and busy and has no hardware GPU.

This bounded observation proves only that the Sun wasm-gc CPU-rendered frame
can be uploaded to WebGPU, copied through a `textureLoad` quad into an
offscreen `rgba8unorm` target, copied back, and read byte-identically on the
reported headless SwiftShader/Vulkan software adapter. It does not prove
rasterizing Sun geometry on the GPU, a production Sun WebGPU renderer or host
surface, a full Sun WebGPU route, a hardware GPU/Metal result, physical-browser
L3, quiet-host timing, gate pass, parity, or superiority. The Canvas2D route
remains the only production Sun web presentation route.

## Build and run

The reproducible smoke is one Node command:

```sh
node tests/wasm_smoke/run.mjs
```

It performs these steps:

1. Runs `moon run tests/wasm_smoke_reference --target native -- --dump-assets
   artifacts/wasm-smoke/assets` and parses the native checksum. The native
   reference also writes the generated font and RGBA image fixtures.
2. Runs `moon build tests/wasm_smoke --target wasm-gc`.
3. Instantiates
   `_build/wasm-gc/debug/build/wzzc-dev/moui_sun_tests/wasm_smoke/wasm_smoke.wasm`
   with `sun_web` and `sun_smoke` imports.
4. Registers the font and image in the browser asset table, renders the scene
   (rect, rounded rect, linear gradient, RGBA image, text), presents through
   the fake Canvas2D surface, and reports the checksum.
5. Compares the native checksum, the wasm-reported checksum, and an independent
   JavaScript checksum of the presented frame.
6. Writes `artifacts/wasm-smoke/checksum.json` and
   `artifacts/wasm-smoke/frame.png`.

The checked-in native reference checksum is
`2412021406753178770` (FNV-1a 64 over the 96x64 RGBA scene). The wasm smoke
currently matches it exactly. `frame.png` is encoded with Node's `zlib`; it is
generated evidence and is not committed.

### Real-browser DOM Canvas2D harness

`node scripts/run-wasm-browser-smoke.mjs` proves the same route in a real
browser DOM canvas, not only the Node fake canvas. It builds the existing wasm
smoke and native assets, serves the repository over localhost HTTP, locates a
system Chrome/Chromium binary in `PATH` (`google-chrome`,
`google-chrome-stable`, `chromium`, `chromium-browser`, or `chrome`), launches
headless Chrome with remote debugging, and drives it over CDP with Node's
built-in HTTP and WebSocket. No npm browser-automation package or production
dependency is used.

`tests/wasm_smoke/browser.html` and `browser.mjs` import the real
`moui_sun_renderer/web/runtime.js`, register `smoke-font.ttf` and
`smoke-image.rgba`, and execute the shared scene twice with fresh wasm
instances. Each run presents through `putImageData` into the real DOM
`<canvas>` and reads pixels back with `getImageData`; Node independently
decodes and hashes the canonical RGBA bytes. The runner writes
`artifacts/wasm-browser-smoke/report.json`, `summary.md`, and
`browser-smoke.log`, validates the report with
`tools/validate-wasm-browser-report.mjs`, and exits nonzero on mismatch or
failure. Chrome shutdown terminates the process tree, and profile removal
retries transient `ENOTEMPTY`/`EBUSY` races before exiting. Only when no
system browser binary exists does it emit `status: "skipped"` with a concrete
`skipReason` and exit 0.

The Linux Sun lab job runs this as a bounded step and uploads
`moui-sun-wasm-browser-evidence`. Historical merged-main CI run `50534867927` (Linux job
`155929363786`, commit `f3d0b75`) observed wasm-gc core tests `813/813`, scene
tests `2/2`, and headless Google Chrome `158.0.8127.88` pass with expected,
wasm-reported, presented, and DOM readback checksums all equal
`2412021406753178770` over 6144 pixels / 24576 bytes, and byte-identical
repeats. The observed evidence boundary is
`real-browser-canvas2d-dom-not-webgpu`.

Useful focused commands:

```sh
moon check --target wasm-gc
moon test moui_sun/graphics moui_sun/text moui_sun/host --target wasm-gc
moon check moui_sun_renderer/web --target wasm-gc
moon test tests/wasm_smoke/scene --target wasm-gc
moon test tests/wasm_smoke_native_test --target native
node scripts/run-wasm-browser-smoke.mjs
node tools/validate-wasm-browser-report.mjs artifacts/wasm-browser-smoke/report.json
node --test tools/validate-wasm-browser-report.test.mjs
node --test scripts/run-wasm-browser-smoke.test.mjs
```

## Honest status

| Cell | Status | Evidence / reason |
|---|---|---|
| wasm-gc core compile | verified | `moon check --target wasm-gc` passes |
| graphics/text/host wasm-gc unit tests | verified | historical merged-main CI run `50534867927` observed `813/813` wasm-gc core tests pass |
| shared scene/raster/font/image on wasm-gc | verified | `tests/wasm_smoke/scene` has 2 passing wasm-gc tests |
| wasm `WebHostSurface` present path in Node fake canvas | verified | `node tests/wasm_smoke/run.mjs` passes with a presented 96x64 frame |
| native-to-wasm pixel parity for the smoke scene | verified | checksums are identical: `2412021406753178770` |
| real browser DOM Canvas2D `putImageData` / `getImageData` (headless Linux Chrome) | verified for the shared smoke scene | historical merged-main CI run `50534867927` observed Google Chrome `158.0.8127.88` present and read back 96x64 pixels with all checksums at `2412021406753178770` over 6144 pixels / 24576 bytes and byte-identical repeat runs |
| WebGPU `GPUQueue.writeBuffer` transfer helper | implemented and observed in bounded software probe | `tests/wasm_webgpu_probe/writebuffer.mjs` calls the platform `queue.writeBuffer` and fails closed; fake-queue contract tests prove argument/byte semantics; the 2026-12-30 headless software Chromium probe observed byte-identical transfer readback, not a hardware queue |
| WebGPU adapter/writeBuffer/shader/readback probe (headless Chrome) | observed in bounded headless software Chromium | two Chromium `161.0.8219.4` runs on 2026-12-30 (`SwiftShader/Vulkan`) passed with adapter, device, queue `writeBuffer`, shader pipeline, and 4x4 red readback evidence; boundary `webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`; 2026-12-28 null-adapter trials remain historical absence evidence, and an ordinary no-browser `PATH` still records explicit `skipped` |
| WebGPU presentation/readback probe for the Sun CPU frame (test-only) | observed in bounded headless software Chromium | two Chromium `161.0.8219.4` runs on 2026-12-31 passed with the real DOM Canvas2D Sun frame (96x64, 6144 pixels / 24576 unpadded bytes), 384->512 padded `writeTexture` upload, compiled WGSL `textureLoad` fullscreen quad, offscreen `rgba8unorm` render/copy, and 24576-byte readback checksum `2412021406753178770` byte-identical to the CPU frame; boundary `webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`; honest no-browser `PATH` still records explicit `skipped` |
| Full Sun WebGPU renderer/host surface and GPU geometry rasterization | not implemented | no production WebGPU renderer, host surface, swapchain, or GPU Sun scene route exists; the bounded probe uploads a Sun CPU-rendered frame, and Canvas2D remains the default and only production web presentation route |
| real-device browser presentation | unknown | headless Linux CI Chrome Canvas2D and local headless software Chromium WebGPU probe evidence are behavior evidence only; no physical-desktop/device browser L3 result is claimed |
| iOS / Android / HarmonyOS mobile wasm hosts | unknown | none has a mobile wasm host; iOS has a separate CPU/CoreText/UIKit `CALayer` simulator route whose bounded 17-capability report maps simulator-only iOS cells as 13 `supported` and 4 `partial` under boundary `ios-simulator-cpu-coretext-not-physical-device-L3`, Android has a partial CPU/JNI host-proof and APK route with host-simulated GLES only, and HarmonyOS has host-side checks with OHOS build/runtime unobserved; separate mobile routes do not promote a mobile wasm host |

The Node smoke verifies the import contract, asset transfer, frame transfer,
checksum, and PNG encoding. The browser smoke verifies the real DOM Canvas2D
present/readback subset in headless Linux Chrome and uses the
`real-browser-canvas2d-dom-not-webgpu` boundary. The separate headless
software Chromium 161 WebGPU probe verifies only browser-platform adapter,
`writeBuffer`, shader pipeline, and offscreen readback under
`webgpu-headless-swiftshader-vulkan-software-adapter-not-hardware-gpu-not-physical-browser-L3`.
The bounded presentation/readback probe verifies only the Sun CPU frame's
upload, `textureLoad` offscreen render, copy, and byte-identical readback under
`webgpu-presentation-headless-swiftshader-vulkan-software-adapter-sun-wasm-cpu-frame-not-hardware-gpu-not-physical-browser-L3-not-full-webgpu-renderer`.
None of these routes claims physical-browser L3, hardware GPU, full Sun WebGPU
rendering, a production Sun WebGPU renderer/host surface, GPU geometry
rasterization, or mobile wasm hosts, and none promotes any capability cell from
the shared wasm smoke. The `GPUQueue.writeBuffer` helper, the headless software
capability probe, and the presentation/readback probe are bounded
browser-platform observations only; they do not promote the web dimension
beyond `partial`. The iOS parity cells are
mapped only from the separate iOS CPU/CoreText simulator capability report;
Android and HarmonyOS capability cells remain `unknown`.
