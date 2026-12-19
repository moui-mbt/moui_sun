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

`present_frame` uses `CanvasRenderingContext2D.putImageData` when a real
document is available. In Node it records the frame on a deterministic fake
canvas so the smoke can checksum and encode the pixels without a browser
binary. Frame validation is shared across native and browser surfaces through
`@host.validate_rgba_frame`.

WebGPU is not implemented. There is no `GPUQueue.writeBuffer` path, no
third-party graphics library, and no Skia dependency in this route.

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

Useful focused commands:

```sh
moon check --target wasm-gc
moon test moui_sun/graphics moui_sun/text moui_sun/host --target wasm-gc
moon check moui_sun_renderer/web --target wasm-gc
moon test tests/wasm_smoke/scene --target wasm-gc
moon test tests/wasm_smoke_native_test --target native
```

## Honest status

| Cell | Status | Evidence / reason |
|---|---|---|
| wasm-gc core compile | verified | `moon check --target wasm-gc` passes |
| graphics/text/host wasm-gc unit tests | verified | 802 tests pass on wasm-gc |
| shared scene/raster/font/image on wasm-gc | verified | `tests/wasm_smoke/scene` has 2 passing wasm-gc tests |
| wasm `WebHostSurface` present path in Node fake canvas | verified | `node tests/wasm_smoke/run.mjs` passes with a presented 96x64 frame |
| native-to-wasm pixel parity for the smoke scene | verified | checksums are identical: `2412021406753178770` |
| real browser DOM `putImageData` | unknown | the same runtime code is present, but this lab has no browser DOM run in CI |
| WebGPU `GPUQueue.writeBuffer` | not implemented | no provider or evidence |
| iOS / Android / HarmonyOS | unknown | mobile capability cells remain `unknown`; iOS has a separate CPU/CALayer route with observed simulator route evidence and HarmonyOS has a source-only CPU/ArkUI route, but there is no mobile wasm host; Android has no route |

The Node smoke verifies the import contract, asset transfer, frame transfer,
checksum, and PNG encoding. It does not claim a physical-browser L3 result or
promote any mobile capability cell from the shared wasm smoke; iOS route
evidence is separate.
