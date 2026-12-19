import native from 'libmoui_sun_harmonyos.so';
import { ArkUITextBridge } from './ArkUITextBridge';

// Minimal ArkUI proof page. Put this file and ArkUITextBridge.ets into a
// DevEco Stage-model entry module and place libmoui_sun_harmonyos.so under
// entry/libs/arm64-v8a/ or the matching ABI directory.
//
// The XComponent surface id is the ArkUI handle accepted by
// HarmonyOsHostSurface. The native adapter converts it to OHNativeWindow*.

@Entry
@Component
struct Index {
  private controller: XComponentController = new XComponentController();
  @State status: string = 'waiting for ArkUI surface';

  aboutToAppear(): void {
    const cacheDir = getContext(this).cacheDir;
    native.bindTextBridge(new ArkUITextBridge(this.getUIContext(), cacheDir));
  }

  private runProof(): void {
    try {
      const surface = this.controller.getXComponentSurfaceId();
      const surfaceStatus = native.runProof(surface, 2.0);
      const textStatus = native.textBridgeCheck();
      const checksum = native.proofChecksum();
      const baseline = native.proofBaseline();
      const width = native.proofGeometry(0);
      const height = native.proofGeometry(1);
      const scale = native.proofGeometry(2);
      this.status =
        `surface=${surfaceStatus} text=${textStatus} checksum=${checksum} ` +
        `baseline=${baseline} logical=${width}x${height}@${scale}x`;
    } catch (error) {
      this.status = `proof failed: ${error}`;
    }
  }

  build() {
    Column({ space: 12 }) {
      XComponent({
        id: 'sun-proof',
        type: XComponentType.SURFACE,
        controller: this.controller,
      })
        .width('100%')
        .height(240)
        .onLoad(() => this.runProof())
      Text(this.status)
        .fontSize(14)
        .width('100%')
    }
    .width('100%')
    .padding(16)
  }
}
