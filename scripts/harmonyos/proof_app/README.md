# HarmonyOS ArkTS/NAPI proof skeleton

This directory is a source-only harness skeleton. It has not been compiled by
an OHOS SDK or run on a HarmonyOS device/emulator in this repository's Linux
evidence environment. Do not read it as a runtime pass.

## Files

- `Index.ets` creates an `XComponent` SURFACE, obtains its ArkUI surface id, and
  calls the native `runProof(surfaceId, 2.0)` entry. It displays the surface
  status, text-bridge status, presented checksum, baseline, logical dimensions,
  and scale.
- `ArkUITextBridge.ets` is the synchronous ArkGraphics2D callback object. It
  builds the versioned discovery, face-metrics, UTF-32 measurement, and font
  registration payloads consumed by `moui_sun/host/harmonyos`.
- `index.d.ts` declares the NAPI module exported by
  `libmoui_sun_harmonyos.so`.

## Integration assumptions

- Stage-model ArkUI app, `compileSdkVersion`/`compatibleSdkVersion` 18 or later
  (`OHOS_API_LEVEL=18` in `scripts/harmonyos/build.sh`). The text APIs used here
  are ArkGraphics2D text APIs; the native window path uses the OHOS
  `external_window.h`/`native_buffer.h` APIs.
- ABI: `arm64-v8a` (`aarch64-linux-ohos`). Other ABIs require an explicit
  `OHOS_TARGET` and matching MoonBit archive.
- Native library: place the linked `libmoui_sun_harmonyos.so` in the entry
  module's matching `libs/<abi>/` directory. The module name registered by
  `harmonyos_host.cpp` is `moui_sun_harmonyos`.
- `bindTextBridge` must be called before `runProof`. The callbacks are
  synchronous; returning a Promise is not supported by the NAPI call path.
- `XComponentController.getXComponentSurfaceId()` returns a string. Pass it
  through unchanged so the full 64-bit ArkUI surface id reaches the native
  adapter; the entry also accepts a safe JavaScript number for manual probes.
- The bridge obtains system families from
  `UIContext.getFont().getSystemFontList()`. It deliberately uses
  `arkui:<family>` paths for system faces because ArkUI does not expose system
  font file bytes. Bundled font bytes are written to the app cache and loaded
  with `FontCollection.loadFontSync`.

## What the skeleton still needs

- A real OHOS NDK/MoonBit archive link (`MOON_HARMONYOS_ARCHIVE`) and a DevEco
  build invocation. These are intentionally not faked by `build.sh`.
- A device/emulator run that records the proof status, presented checksum,
  baseline, and ArkGraphics2D text status. Until that is observed, HarmonyOS
  stays `partial` and every capability cell stays `unknown`.
