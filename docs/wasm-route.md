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
| `moui_sun_renderer/web/webgpu` | `wasm-gc` | Bounded Sun-owned WebGPU geometry/image-draw sessions, scalar bridge, and platform adapters |
| `moui_sun_renderer/web/webgpu/contract` | `+native+wasm-gc` | Bounded WebGPU geometry/image-draw subset scene contract, validation, encoding, CPU reference, and parity |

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

The first bounded Sun-owned WebGPU geometry slice now exists under
`moui_sun_renderer/web/webgpu` and `moui_sun_renderer/web/webgpu/contract` for
an opaque solid-color rectangle and a two-stop linear-gradient rectangle over a
fixed background. MoonBit validates and encodes the scene, a checked-in WGSL
geometry pipeline draws MoonBit-encoded vertex/index buffers on the browser
WebGPU platform, the offscreen readback is checked against the Sun CPU
reference, and mapped GPU-rendered pixels present through the real DOM Canvas2D
host. Unsupported scenes and any platform failure fail closed to the existing
`WebHostSurface` Canvas2D route. A second bounded slice extends the same
Sun-owned route with one axis-aligned 16x16 RGBA8 texture image draw over the
fixed background, retaining the legacy geometry fixture and evidence as a
separate baseline. Full Sun WebGPU renderer/host surface, swapchain, and GPU
rasterization beyond these bounded geometry and image-draw subsets remain
unimplemented; there is no third-party graphics library or Skia dependency in
this route, and Canvas2D stays the default production presentation route and
fallback. The bounded browser-platform capability probe described below
(adapter, device, queue, `writeBuffer`, shader pipeline, and offscreen
readback), its `GPUQueue.writeBuffer` transfer helper, and the bounded Sun
CPU-frame WebGPU presentation/readback probe remain separate test-only
observations; the CPU-frame presentation probe uploads a Sun CPU-rendered frame
and is not the geometry or image-draw slice.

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
gate-pass, or capability-promotion evidence; it does not establish the Sun
geometry or image-draw slices, and full Sun WebGPU renderer/host surface and
GPU rasterization beyond the bounded geometry and image-draw sections remain
unimplemented.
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
rasterizing Sun geometry on the GPU through this CPU-frame probe, a production
Sun WebGPU renderer or host surface, a full Sun WebGPU route, a hardware
GPU/Metal result, physical-browser L3, quiet-host timing, gate pass, parity, or
superiority. The separate Sun-owned geometry slice below is the only bounded
geometry observation; the Canvas2D route remains the default production
presentation route and fallback.

### Sun-owned WebGPU geometry slice (bounded, fail-closed)

`moui_sun_renderer/web/webgpu/` is the first production-facing Sun-owned WebGPU
renderer slice, not another proof harness. Its portable
`moui_sun_renderer/web/webgpu/contract` package (`+native+wasm-gc`) owns the
public subset contract and deterministic decisions, while the `wasm-gc`
`moui_sun_renderer/web/webgpu` package owns scene validation, scalar encoding,
route selection, CPU-reference/parity checks, and fallback decisions:

- The public subset is a fixed opaque background with `FillSolidRect` and
  `FillLinearGradientRect` commands. Scenes are bounded to 256x256, a multiple
  of 64 pixels wide, 16 commands, opaque RGBA8 colours, in-bounds positive
  rectangles, and non-degenerate in-bounds two-stop linear gradients. The
  bounded image-draw subset is one standalone axis-aligned `DrawImage` command
  over the fixed background whose rectangle is in bounds and whose texture is
  a deterministic 16x16 fully opaque RGBA8 image; image and geometry commands
  cannot be mixed, and only one image draw is accepted. Rounded rectangles,
  paths, text, transforms, layers, filters, clips, strokes, and images outside
  this bounded opaque 16x16 scene are explicit unsupported commands and take
  the Canvas2D fallback.
- MoonBit encodes each rectangle as four 64-byte vertices laid out in NDC plus
  colour, gradient origin/direction/length-squared, and mode scalars, with
  two triangles per rectangle as `uint32` indices. `sun_webgpu` crosses only
  scalar words, vertex/index word writes, draw descriptors, submit/present/
  cleanup calls, and stage codes; wasm-gc string and byte references never
  cross the boundary. The existing `sun_web` scalar bridge stays backward
  compatible, and Canvas2D presentation now reports a status code so
  `WebHostSurface` fails closed when DOM presentation fails.
- JavaScript `moui_sun_renderer/web/webgpu/platform.js` owns only platform
  calls: real `navigator.gpu` adapter/device/queue acquisition, vertex/index
  buffer creation and upload, WGSL module and render-pipeline creation, a
  render pass with the MoonBit-encoded indexed draws into an offscreen
  `rgba8unorm` texture (usage `RENDER_ATTACHMENT|COPY_SRC`), copy to a
  `MAP_READ` readback buffer, `mapAsync`/mapped-range readback, and DOM Canvas2D
  presentation. It never uploads a Sun CPU-rendered RGBA frame as an input
  texture and never runs a fullscreen copy/`textureLoad` shader for this route.
  JavaScript `moui_sun_renderer/web/webgpu/image-platform.js` owns the separate
  image-draw platform calls: it creates the 16x16 `rgba8unorm` input texture,
  uploads the MoonBit-encoded texture through `queue.writeTexture` with
  256-byte padded rows over 16 rows, creates a nearest-filter clamp-to-edge
  sampler and bind group, builds 64-byte stride-16 vertex and 24-byte `uint32`
  index buffers, creates the WGSL image pipeline, executes one indexed image
  draw into the offscreen target, copies and maps 12288 bytes, and presents
  through DOM Canvas2D. It does not use the CPU-frame upload path or a
  fullscreen `textureLoad` copy.
- MoonBit renders the same subset through the shared `@sun_renderer` CPU core
  as the reference, computes FNV-1a64 over the 64x48 RGBA frame, classifies
  background/opaque/gradient pixels and seven probes, checks readback byte
  count and pixel parity, and rejects any mismatch. The 64x48 frame has 3072
  pixels / 12288 RGBA bytes and 256-byte rows.
- MoonBit renders the standalone image scene through the shared `@sun_renderer`
  CPU core, computes the same FNV-1a64 checksum, classifies background and
  image pixels, checks nine probes at corners, edges, center, and interior, and
  checks the encoded 16x16 RGBA8 texture upload bytes and exact per-channel
  parity between the CPU reference and 12288-byte readback. Background pixels must match exactly, image pixels must
  match exactly with max channel delta 0, and all probes must match.
- Fail-closed stages are numbered and reported exactly: `navigator.gpu` (1),
  `requestAdapter` (2), `requestDevice` (3), `queue` (4), `buffer` (5),
  `texture` (6), `shader` (7), `pipeline` (8), `draw` (9), `copy` (10),
  `map` (11), `readback` (12), `checksum` (13), `present` (14),
  `fallbackPresent` (15), `sceneValidation` (16), `encoding` (17), and
  `cpuReference` (18). Route codes are submitted (0), WebGPU passed (1),
  Canvas2D fallback (2), and failed (3). Unsupported or invalid scenes fall
  back at `sceneValidation`; GPU failures fall back to
  `WebHostSurface -> WebCpuRenderer -> Canvas2D` with the failing GPU stage
  recorded; a fallback presentation failure is retained as
  `fallbackPresent`/failed and never reported as a GPU pass. Only a fully
  executed WebGPU geometry draw/copy/readback/checksum/present sequence reports
  WebGPU passed. The image path retains those stages and adds exact
  `textureUpload` (19), `sampler` (20), `bindGroup` (21), and `imageDraw` (22)
  fail-closed stages; missing upload/sampler/bind-group/image-draw evidence,
  wrong counters, CPU-frame uploads, or mismatched pixels fail closed.

Deterministic Node tests cover the scalar bridge, subset decisions, buffer
layout, CPU-reference/checksum/parity, present counters, and every fail-closed
stage with injected fake WebGPU objects. Fake tests are contract evidence,
never a GPU pass. The browser runner serves the checked-in wasm-gc module,
WebGPU platform/runtime modules, WGSL shader, and DOM page; it searches the
existing system Chrome/Chromium candidates and launches headless Chrome over
CDP with the six WebGPU SwiftShader/Vulkan flags and no `--disable-gpu`. A
missing system browser produces an honest `skipped` report instead of a pass.
The validator rejects fabricated success, CPU-frame texture upload, fullscreen
copy masquerading, missing draw/copy/pipeline/readback/present counters,
mismatched checksums/probes, unobserved routes, wrong launch flags or boundary,
and overbroad hardware/GPU/L3/timing/performance/gate-pass/superiority claims;
honest `unavailable`/`skipped` forms record exact stages and remain absence
evidence only.

On 2027-01-01 (Asia/Shanghai), against verified `origin/main`
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, two independent bounded local runs
using Google Chrome for Testing `161.0.8219.4` under `--headless=new` via CDP
(exposed through the temporary `/tmp/moui-chrome-path/chrome` `PATH` symlink)
passed. They reported a fallback adapter (`vendor: google`, `architecture:
swiftshader`, `isFallbackAdapter: true`, 21 features, 31 limits), one WGSL
geometry pipeline with `vertex_main`/`fragment_main`, vertex/index buffers
(512 bytes stride 64 and 48 bytes `uint32`), one offscreen render pass with two
indexed draws (`{firstIndex:0,indexCount:6}` and `{firstIndex:6,indexCount:6}`
over clear `[248,250,252,255]`), one copy with 256-byte rows and 48 rows, and a
mapped 12288-byte readback. The CPU reference, mapped readback, and DOM
Canvas2D readback checksums are all `11816418221334217621`, byte-identical;
observed non-clear/opaque/gradient pixel counts are 1048/280/768, all seven
probes match, and gradient parity is exact with max channel delta 0. Counters
record 3 buffers, 2 writes, 1 texture, 1 shader module, 1 pipeline, 1 render
pass, 2 draw calls, 1 copy, 1 map call, 1 submitted command buffer, 1 present
call, 0 texture uploads, and 0 CPU-frame texture uploads, followed by cleanup
of 3 buffers, 1 texture, and 1 device. The two reports validate as `passed`,
match on every evidence field except `generatedAt` and
`browser.remoteDebuggingPort`, and are checked in as summaries, repeat record,
and compact stable-field JSON under `tests/wasm_webgpu_geometry_probe/evidence/`
(canonical full reports remain in local/CI artifacts). The host is shared,
busy, and has no hardware GPU; no timing was measured.

This observation proves only the bounded 64x48 opaque-rectangle plus
two-stop linear-gradient rectangle geometry route on the reported headless
SwiftShader software adapter, with readback/presentation through a real DOM
Canvas2D context. It does not establish hardware GPU, physical-browser L3,
presentMs, timing, performance, a full Sun WebGPU renderer/host surface,
rounded rectangles or paths/text/layers/transforms/filters/clips/strokes, images
outside the separate bounded image-draw observation, parity beyond the recorded
subset, an ADR 0084 gate pass, competitor parity, or superiority under boundary
`webgpu-swiftshader-software-adapter-sun-geometry-rect-linear-gradient-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing`.
The Canvas2D route remains the production default and fallback.

On 2027-01-02, Linux Sun lab CI run `53258102819` job `164930674736` passed at
code head `23b57885d823bc22d3698c64e98f3fe409ae7f37` over verified base
`acc9bb467b2064b569204d518ddd2aa26f5c18e0`, repeating the image-draw probe
twice. Both runs used headless Google Chrome `158.0.8127.88` over CDP with the
required SwiftShader/Vulkan flags and no `--disable-gpu`, and reported a
fallback adapter (`vendor: google`, `architecture: swiftshader`,
`isFallbackAdapter: true`, 21 features, 31 limits). The 64x48 scene
(3072 pixels / 12288 bytes, 256-byte rows) rendered one axis-aligned 16x16
textured quad at `(16,12)` over clear `[248,250,252,255]`. The deterministic
16x16 `rgba8unorm` source is 1024 bytes and was uploaded in padded form as 4096
bytes with 256-byte rows over 16 rows using one `queue.writeTexture`/texture
upload (CPU-frame uploads 0), bound to one nearest-filter clamp-to-edge sampler
and bind group. The checked-in WGSL image pipeline has `vertex_main` /
`fragment_main`, one `textureSampleLevel` call, no fullscreen quad, and no
CPU-frame texture upload. It consumed a 64-byte stride-16 vertex buffer and
24-byte `uint32` index buffer, executed one indexed image draw
(`{firstIndex:0,indexCount:6}`), copied with 256-byte rows / 48 rows, and mapped
12288 bytes. CPU reference, mapped readback, and DOM Canvas2D readback
checksums are all `15469735122773431621`, byte-identical; observed non-clear
and image pixel counts are 256/256, background and image parity are exact with
max channel delta 0, and all nine probes match. Counters record 3 buffers, 2
writes, 2 textures, 1 sampler, 1 bind group, 1 shader, 1 pipeline, 1 render
pass, 1 draw/image draw, 1 copy, 1 map, 1 submitted command buffer, 1 present,
1 texture upload, and 0 CPU-frame uploads, followed by cleanup of 3 buffers,
2 textures, and 1 device with no warnings. Both reports validate as `passed`
and match except `generatedAt`, `browser.remoteDebuggingPort`, and optional
`browser.diagnostics`/`stdout`/`stderr`; their checked-in summaries are
byte-identical and the CI artifact
`moui-sun-wasm-webgpu-image-evidence` (ID `18449337758`, size `26618`, digest
`sha256:77eb865675c7e75a5af0edd5a14dc00310876185879a2e2ba25f0e74f395eede`)
matches the local ZIP SHA-256. The host is shared, busy, and has no hardware
GPU; no timing was measured. An earlier run `53256502548` at code head
`df7ec05c2af199d90d5164ea89b76eac3cf65e39` had its Android job end `cancelled`
when a newer push applied job concurrency; it is not used as passed CI
evidence.

This image-draw observation proves only the bounded 64x48 axis-aligned
texture-sampled image scene on the reported headless SwiftShader software
adapter, with readback/presentation through a real DOM Canvas2D context. It
does not establish transforms, clips, rounded rectangles, strokes, paths,
text, emoji/color fonts, atlas/cache lifecycle, async decode, animation,
layers, filters, hardware GPU, physical-browser L3, presentMs/timing,
performance, a full Sun WebGPU renderer/host surface or swapchain, parity
beyond this recorded subset, competitor parity, superiority, promotion,
release approval, or an ADR 0084 gate pass under boundary
`webgpu-swiftshader-software-adapter-sun-geometry-image-draw-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing`.
The legacy geometry baseline checksum `11816418221334217621` and its
2027-01-01 evidence remain byte-intact; Canvas2D remains the production default
and fallback for all unsupported scenes.

```sh
node --test tests/wasm_webgpu_geometry_probe/contract.test.mjs
node --test tests/wasm_webgpu_geometry_probe/wasm-harness.test.mjs
node --test tools/validate-wasm-webgpu-geometry-report.test.mjs
node --test scripts/run-wasm-webgpu-geometry-probe.test.mjs
node --test tests/wasm_webgpu_geometry_probe/image-wasm-harness.test.mjs
node --test tools/validate-wasm-webgpu-image-report.test.mjs
node --test scripts/run-wasm-webgpu-image-probe.test.mjs
moon check moui_sun_renderer/web/webgpu moui_sun_renderer/web/webgpu/contract tests/wasm_webgpu_geometry_probe --target wasm-gc
moon test moui_sun_renderer/web/webgpu/contract --target wasm-gc
moon test moui_sun_renderer/web/webgpu/contract --target native
node scripts/run-wasm-webgpu-geometry-probe.mjs
node tools/validate-wasm-webgpu-geometry-report.mjs artifacts/wasm-webgpu-geometry-probe/report.json
node tools/validate-wasm-webgpu-geometry-report.mjs artifacts/wasm-webgpu-geometry-probe/run1/report.json --repeat artifacts/wasm-webgpu-geometry-probe/run2/report.json
node scripts/run-wasm-webgpu-image-probe.mjs
node tools/validate-wasm-webgpu-image-report.mjs artifacts/wasm-webgpu-image-probe/report.json
node tools/validate-wasm-webgpu-image-report.mjs artifacts/wasm-webgpu-image-probe/run1/report.json --repeat artifacts/wasm-webgpu-image-probe/run2/report.json
```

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
| Bounded Sun-owned WebGPU geometry slice (opaque rect + linear gradient) | implemented and observed in bounded headless software Chromium | `moui_sun_renderer/web/webgpu` validates/encodes/decides/checks parity in MoonBit and draws two indexed geometry quads through a checked-in WGSL pipeline; local two-run Chromium `161.0.8219.4` evidence on 2027-01-01 against base `acc9bb467b2064b569204d518ddd2aa26f5c18e0` observed SwiftShader adapter, 64x48 / 3072 pixels / 12288 bytes, checksum `11816418221334217621` byte-identical across CPU reference/GPU readback/DOM Canvas2D, gradient exact max delta 0, 2 indexed draws, 1 copy, 1 present, 0 texture uploads, and cleanup under boundary `webgpu-swiftshader-software-adapter-sun-geometry-rect-linear-gradient-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing`; honest no-browser `PATH` records explicit `skipped`; fake-GPU Node tests are contract evidence only |
| Bounded Sun-owned WebGPU image draw (axis-aligned 16x16 RGBA8 texture over fixed background) | implemented and observed in bounded headless software Chromium | CI run `53258102819` Linux job `164930674736` on code head `23b5788` over base `acc9bb4` observed headless Google Chrome `158.0.8127.88` fallback SwiftShader adapter, 64x48 / 3072 pixels / 12288 bytes, one axis-aligned textured quad, 16x16 `rgba8unorm` 1024-source-byte texture uploaded as 4096 padded bytes with 256-byte rows over 16 rows via `queue.writeTexture` (1 upload, 0 CPU-frame uploads), nearest clamp-to-edge sampler and bind group, WGSL `image.wgsl` texture sampler pipeline, 64-byte stride-16 vertex and 24-byte `uint32` index buffers, 1 render pass / 1 indexed image draw / 1 copy / 1 map, CPU reference/mapped readback/DOM Canvas2D checksum `15469735122773431621` byte-identical, 256 image pixels, image parity exact max delta 0, all nine probes match, full cleanup, repeat-identical reports except volatile fields, and artifact `moui-sun-wasm-webgpu-image-evidence` digest matched locally under boundary `webgpu-swiftshader-software-adapter-sun-geometry-image-draw-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing`; fake-GPU tests are contract evidence only |
| Full Sun WebGPU renderer/host surface and GPU rasterization beyond the bounded rect/gradient/image-draw slices | not implemented | no production WebGPU host surface, swapchain, full renderer, or GPU Sun scene route beyond `FillSolidRect`/`FillLinearGradientRect` and the bounded standalone 16x16 opaque axis-aligned `DrawImage` exists; rounded rectangles, paths, text, transforms, layers, filters, clips, strokes, and images outside that bounded image-draw scene are explicitly unsupported and fall back to Canvas2D; the bounded CPU-frame presentation probe is test-only and uploads a Sun CPU-rendered frame, and Canvas2D remains the default production presentation route and fallback |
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
The bounded Sun-owned geometry slice verifies only opaque-rectangle and
two-stop linear-gradient geometry draw/readback/presentation under
`webgpu-swiftshader-software-adapter-sun-geometry-rect-linear-gradient-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing`.
The bounded Sun-owned image-draw slice verifies only one axis-aligned 16x16
RGBA8 texture-sampled image draw over the fixed background under
`webgpu-swiftshader-software-adapter-sun-geometry-image-draw-not-hardware-gpu-not-physical-browser-L3-not-full-renderer-not-timing`.
None of these routes claims physical-browser L3, hardware GPU, full Sun WebGPU
rendering, a production Sun WebGPU host surface/swapchain, parity beyond the
recorded bounded subset, presentMs, timing, performance, gate pass, competitor
parity, or superiority, and none promotes any capability cell from the shared
wasm smoke or moves `web` beyond `partial`. The `GPUQueue.writeBuffer` helper,
the headless software capability probe, the presentation/readback probe, and the
bounded geometry/image-draw slices are bounded software-adapter observations only; the iOS
parity cells are
mapped only from the separate iOS CPU/CoreText simulator capability report;
Android and HarmonyOS capability cells remain `unknown`.
