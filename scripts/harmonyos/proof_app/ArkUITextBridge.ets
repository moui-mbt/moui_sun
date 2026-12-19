import { text, drawing } from '@kit.ArkGraphics2D';
import { fileIo as fs } from '@kit.CoreFileKit';

// Synchronous ArkUI/ArkGraphics2D callback object installed into the native
// adapter. Payloads use the same little-endian, versioned layouts as the
// accepted native text bridge:
//   discovery: version 3, match_count 0, entry list (font_query layout)
//   face metrics: 56 bytes, version 1 + six f64 fields
//   measurement: 24 + (scalar_count + 1) * 8 bytes, version 1
//   registration: the native side passes family + bytes to this object
//
// API choice: ArkGraphics2D text is supported from API 18; this harness uses
// the synchronous Paragraph/TextLine APIs so native NAPI can consume results
// without awaiting a Promise. Device behavior is not claimed until observed.

function writeI32(view: DataView, offset: number, value: number): void {
  view.setInt32(offset, value, true);
}

function writeF64(view: DataView, offset: number, value: number): void {
  view.setFloat64(offset, value, true);
}

function readI32(view: DataView, offset: number): number {
  return view.getInt32(offset, true);
}

function utf8Encode(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function utf32BytesToText(bytes: ArrayBuffer): string {
  const view = new DataView(bytes);
  let result = '';
  for (let offset = 0; offset + 4 <= bytes.byteLength; offset += 4) {
    const code = view.getUint32(offset, true);
    result += String.fromCodePoint(code);
  }
  return result;
}

function utf32ScalarCount(bytes: ArrayBuffer): number {
  return Math.floor(bytes.byteLength / 4);
}

function parseFontSpec(bytes: ArrayBuffer): string {
  const view = new DataView(bytes);
  if (bytes.byteLength < 20 || readI32(view, 0) !== 1) {
    throw new Error('invalid font spec');
  }
  const familyCount = readI32(view, 16);
  if (familyCount <= 0) {
    throw new Error('font spec has no family');
  }
  const familyLength = readI32(view, 20);
  if (familyLength <= 0 || 24 + familyLength > bytes.byteLength) {
    throw new Error('font spec family is truncated');
  }
  const decoder = new TextDecoder();
  return decoder.decode(new Uint8Array(bytes, 24, familyLength));
}

export class ArkUITextBridge {
  private uiContext: UIContext;
  private cacheDir: string;
  private registeredFontPath: string = '';

  constructor(uiContext: UIContext, cacheDir: string) {
    this.uiContext = uiContext;
    this.cacheDir = cacheDir;
  }

  private systemFonts(): string[] {
    return this.uiContext.getFont().getSystemFontList();
  }

  discoverFonts(): ArrayBuffer {
    const fonts = this.systemFonts();
    let byteLength = 12;
    for (const family of fonts) {
      const familyBytes = utf8Encode(family);
      const pathBytes = utf8Encode(`arkui:${family}`);
      byteLength += 4 + pathBytes.length + 4 + familyBytes.length;
    }
    const buffer = new ArrayBuffer(byteLength);
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    let offset = 0;
    writeI32(view, offset, 3);
    offset += 4;
    writeI32(view, offset, 0);
    offset += 4;
    writeI32(view, offset, fonts.length);
    offset += 4;
    for (const family of fonts) {
      const familyBytes = utf8Encode(family);
      // ArkUI does not expose system font file bytes. The opaque arkui:
      // key gives the host a stable family identity without pretending a
      // system face is an embedded file.
      const path = utf8Encode(`arkui:${family}`);
      writeI32(view, offset, path.length);
      offset += 4;
      bytes.set(path, offset);
      offset += path.length;
      writeI32(view, offset, familyBytes.length);
      offset += 4;
      bytes.set(familyBytes, offset);
      offset += familyBytes.length;
    }
    return buffer;
  }

  faceMetrics(family: string, size: number, weight: number, style: number): ArrayBuffer {
    const fontCollection = new text.FontCollection();
    const paragraphStyle = new text.ParagraphStyle({
      textStyle: new text.TextStyle({
        fontFamilies: [family],
        fontSize: size,
        fontWeight: weight,
        fontStyle: style === 1 ? text.FontStyle.ITALIC : text.FontStyle.REGULAR,
      }),
    });
    const builder = new text.ParagraphBuilder(paragraphStyle, fontCollection);
    builder.pushStyle(new text.TextStyle({
      fontFamilies: [family],
      fontSize: size,
      fontWeight: weight,
      fontStyle: style === 1 ? text.FontStyle.ITALIC : text.FontStyle.REGULAR,
    }));
    builder.addText('Hg');
    const paragraph = builder.build();
    paragraph.layoutSync(4096);
    const lines = paragraph.getTextLines();
    if (lines.length === 0) {
      return new ArrayBuffer(0);
    }
    const metrics = lines[0].getLineMetrics();
    const ascent = Math.abs(metrics.ascent);
    const descent = Math.abs(metrics.descent);
    const height = Math.abs(metrics.height);
    const leading = Math.max(0, height - ascent - descent);
    let capHeight = 0;
    let xHeight = 0;
    try {
      const font = new drawing.Font();
      font.setSize(size);
      const fontMetrics = font.getMetrics();
      capHeight = Math.abs(fontMetrics.capHeight);
      xHeight = Math.abs(fontMetrics.xHeight);
    } catch (_error) {
      // Face cap/x metrics are optional in v1; zero is an explicit unknown,
      // not an invented positive value.
    }
    const buffer = new ArrayBuffer(56);
    const view = new DataView(buffer);
    writeI32(view, 0, 1);
    writeI32(view, 4, 0);
    writeF64(view, 8, ascent);
    writeF64(view, 16, descent);
    writeF64(view, 24, leading);
    writeF64(view, 32, capHeight);
    writeF64(view, 40, xHeight);
    writeF64(view, 48, height);
    return buffer;
  }

  measureUtf32(
    utf32: ArrayBuffer,
    fontSpec: ArrayBuffer,
    sizeKey: number,
    style: number,
  ): ArrayBuffer {
    const view = new DataView(fontSpec);
    const family = parseFontSpec(fontSpec);
    const size = sizeKey / 64;
    const weight = readI32(view, 8);
    const scalarCount = utf32ScalarCount(utf32);
    const value = utf32BytesToText(utf32);
    const fontCollection = new text.FontCollection();
    const paragraphStyle = new text.ParagraphStyle({
      textStyle: new text.TextStyle({
        fontFamilies: [family],
        fontSize: size,
        fontWeight: weight,
        fontStyle: style === 1 ? text.FontStyle.ITALIC : text.FontStyle.REGULAR,
      }),
    });
    const builder = new text.ParagraphBuilder(paragraphStyle, fontCollection);
    builder.pushStyle(new text.TextStyle({
      fontFamilies: [family],
      fontSize: size,
      fontWeight: weight,
      fontStyle: style === 1 ? text.FontStyle.ITALIC : text.FontStyle.REGULAR,
    }));
    builder.addText(value);
    const paragraph = builder.build();
    paragraph.layoutSync(1 << 20);
    const lines = paragraph.getTextLines();
    if (lines.length === 0) {
      return new ArrayBuffer(0);
    }
    const carets = new Array<number>(scalarCount + 1).fill(0);
    lines[0].enumerateCaretOffsets((offset: text.CaretOffset) => {
      if (offset.index >= 0 && offset.index < carets.length) {
        carets[offset.index] = offset.position;
      }
    });
    for (let index = 1; index < carets.length; index++) {
      if (carets[index] < carets[index - 1]) {
        carets[index] = carets[index - 1];
      }
    }
    const metrics = lines[0].getLineMetrics();
    const buffer = new ArrayBuffer(24 + carets.length * 8);
    const out = new DataView(buffer);
    writeI32(out, 0, scalarCount);
    writeI32(out, 4, 1);
    writeF64(out, 8, Math.abs(metrics.height));
    writeF64(out, 16, Math.abs(metrics.ascent));
    for (let index = 0; index < carets.length; index++) {
      writeF64(out, 24 + index * 8, carets[index]);
    }
    return buffer;
  }

  registerFontData(family: string, data: ArrayBuffer): number {
    try {
      const path = `${this.cacheDir}/moui-sun-${Date.now()}.ttf`;
      const file = fs.openSync(path, fs.OpenMode.CREATE | fs.OpenMode.READ_WRITE);
      try {
        fs.writeSync(file.fd, data);
      } finally {
        fs.closeSync(file);
      }
      const fontCollection = new text.FontCollection();
      fontCollection.loadFontSync(family, path);
      this.registeredFontPath = path;
      return 0;
    } catch (_error) {
      return 1;
    }
  }

  systemFontName(size: number, weight: number, style: number): string {
    const fonts = this.systemFonts();
    // ArkUI does not expose a resolved system-face name query. Returning the
    // first platform family is an explicit skeleton choice; the proof then
    // measures that family through ArkGraphics2D rather than inventing a
    // private font identity.
    if (fonts.length === 0) {
      return '';
    }
    return fonts[0];
  }
}
