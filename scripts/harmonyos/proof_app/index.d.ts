// NAPI surface exported by libmoui_sun_harmonyos.so.
//
// `bindTextBridge` is called synchronously from ArkTS after the native module
// loads. Every bridge method must return synchronously; native NAPI cannot
// await a Promise from the MoonBit FFI path.

interface MouiSunHarmonyOsTextBridge {
  discoverFonts(): ArrayBuffer;
  faceMetrics(
    family: string,
    size: number,
    weight: number,
    style: number,
  ): ArrayBuffer;
  measureUtf32(
    utf32: ArrayBuffer,
    fontSpec: ArrayBuffer,
    sizeKey: number,
    style: number,
  ): ArrayBuffer;
  registerFontData(family: string, data: ArrayBuffer): number;
  systemFontName(size: number, weight: number, style: number): string;
}

declare const moui_sun_harmonyos: {
  bindTextBridge(bridge: MouiSunHarmonyOsTextBridge): boolean;
  runProof(surfaceId: string | number, scale: number): number;
  textBridgeCheck(): number;
  proofChecksum(): string;
  proofBaseline(): string;
  proofGeometry(selector: number): number;
};

export default moui_sun_harmonyos;
