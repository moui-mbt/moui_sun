///|
/// Platform font discovery for the Sun CPU raster renderer.
///
/// Linux draws with the same explicit family candidates the Skia fontconfig
/// provider tries, in the same order, and accepts a candidate only when
/// `fc-match` echoes a face carrying that family back (a weak alias such as
/// Arial -> Nimbus Sans is skipped, exactly as Skia skips it). The generic
/// sans-serif/monospace/serif query is the fallback for a host where no
/// candidate resolves; `fc-list` backs the glyph fallback stack.
/// Windows resolves the faces DirectWrite hands Skia (Segoe UI, Consolas, Times
/// New Roman, then Arial/Georgia/Courier New) from the Windows Fonts directory,
/// plus Segoe UI Symbol so a glyph the text families do not cover draws its
/// outline instead of the .notdef box. Discovery happens in the native stub
/// (`renderer_platform_font_query.c`) and arrives here as one versioned payload;
/// this file only decodes it and remembers unreadable paths so a missing
/// bundled macOS face is not probed on every lookup.
///
/// Payload layout (little-endian i32 lengths):
///   i32 version (3)
///   i32 match_count
///     per match: i32 role, i32 weight, i32 path_len, path bytes,
///                i32 family_len, family bytes
///   i32 list_count
///     per list entry: i32 path_len, path bytes, i32 family_len, family
///
/// role: 0 = sans, 1 = monospace, 2 = serif, 3 = symbol. `weight` is the CSS
/// weight bucket the face was matched for (100/300/400/600/700/800), which is
/// the same quantisation the Skia fontconfig provider applies, so both
/// renderers pick a bold face at the same weight. Version 3 added the symbol
/// role; a host that resolves no symbol face simply omits it.
pub(all) enum SunPlatformFontRole {
  Sans
  Monospace
  Serif
  Symbol
}

///|
pub(all) struct SunPlatformFontMatch {
  role : SunPlatformFontRole
  /// CSS weight bucket this face was matched for; 400 is the regular bucket.
  weight : Int32
  path : String
  family : String
}

///|
pub(all) struct SunPlatformFontListEntry {
  path : String
  family : String
}

///|
pub(all) struct SunPlatformFontDiscovery {
  matches : Array[SunPlatformFontMatch]
  entries : Array[SunPlatformFontListEntry]
}

///|
extern "C" fn sun_platform_font_payload() -> Bytes = "moui_sun_platform_font_payload"

///|
/// Paths already known to be unreadable. Raw font bytes are deliberately not
/// retained here: the parsed face keeps the file bytes it needs for lazy glyph
/// decoding, and a process-global byte cache would keep a second copy alive for
/// every face for the lifetime of the process.
priv struct SunPlatformFontFileCache {
  missing : Map[String, Unit]
}

///|
let sun_platform_font_file_cache : Ref[SunPlatformFontFileCache] = Ref({
  missing: Map([]),
})

///|
/// Read a discovered font file. Unreadable paths are remembered as missing and
/// yield `None`; they never raise. Callers that register multiple aliases of
/// the same path read it once and pass the parsed face to every alias.
pub fn sun_platform_font_file_data(path : String) -> Bytes? {
  let cache = sun_platform_font_file_cache.val
  if cache.missing.contains(path) {
    return None
  }
  if !@fs.path_exists(path) {
    cache.missing.set(path, ())
    return None
  }
  let data : Bytes? = Some(@fs.read_file_to_bytes(path)) catch { _ => None }
  match data {
    Some(data) => Some(data)
    None => {
      cache.missing.set(path, ())
      None
    }
  }
}

///|
pub fn sun_platform_font_read_string(
  payload : Bytes,
  offset : Int32,
) -> (String, Int32)? {
  if offset < 0 || offset + 4 > payload.length() {
    return None
  }
  let length = sun_platform_font_read_i32_le(payload, offset)
  if length < 0 || length > payload.length() - offset - 4 {
    return None
  }
  let start = offset + 4
  let end = start + length
  Some((@utf8.decode_lossy(payload[start:end], ignore_bom=false), end))
}

///|
fn sun_platform_font_read_i32_le(payload : Bytes, offset : Int32) -> Int32 {
  let b0 = payload[offset].to_uint()
  let b1 = payload[offset + 1].to_uint()
  let b2 = payload[offset + 2].to_uint()
  let b3 = payload[offset + 3].to_uint()
  (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)).reinterpret_as_int()
}

///|
pub fn sun_platform_font_role(code : Int32) -> SunPlatformFontRole? {
  match code {
    0 => Some(Sans)
    1 => Some(Monospace)
    2 => Some(Serif)
    3 => Some(Symbol)
    _ => None
  }
}

///|
/// Decode the native discovery payload. `None` means the payload itself is
/// malformed (wrong version, truncated lengths); a well-formed payload with no
/// matches decodes to empty arrays, which is the "no fontconfig" case.
pub fn sun_decode_platform_font_payload(
  payload : Bytes,
) -> SunPlatformFontDiscovery? {
  if payload.length() < 8 {
    return None
  }
  let version = sun_platform_font_read_i32_le(payload, 0)
  if version != 3 {
    return None
  }
  let match_count = sun_platform_font_read_i32_le(payload, 4)
  // One role × weight slot per discovery; 4 roles × 6 weights caps a payload
  // that claims more matches than the layout can hold.
  if match_count < 0 || match_count > 24 {
    return None
  }
  let matches : Array[SunPlatformFontMatch] = []
  let mut offset = 8
  for _ in 0..<match_count {
    if offset + 4 > payload.length() {
      return None
    }
    let role_code = sun_platform_font_read_i32_le(payload, offset)
    offset += 4
    match sun_platform_font_role(role_code) {
      None => return None
      Some(role) => {
        if offset + 4 > payload.length() {
          return None
        }
        let weight = sun_platform_font_read_i32_le(payload, offset)
        offset += 4
        if !sun_platform_font_weight_is_known(weight) {
          return None
        }
        let path_result = sun_platform_font_read_string(payload, offset)
        guard path_result is Some(result) else { return None }
        let (path, after_path) = result
        offset = after_path
        let family_result = sun_platform_font_read_string(payload, offset)
        guard family_result is Some(result) else { return None }
        let (family, after_family) = result
        offset = after_family
        matches.push({ role, weight, path, family, })
      }
    }
  }
  if offset + 4 > payload.length() {
    return None
  }
  let list_count = sun_platform_font_read_i32_le(payload, offset)
  offset += 4
  if list_count < 0 {
    return None
  }
  let entries : Array[SunPlatformFontListEntry] = []
  for _ in 0..<list_count {
    let path_result = sun_platform_font_read_string(payload, offset)
    guard path_result is Some(result) else { return None }
    let (path, after_path) = result
    offset = after_path
    let family_result = sun_platform_font_read_string(payload, offset)
    guard family_result is Some(result) else { return None }
    let (family, after_family) = result
    offset = after_family
    entries.push({ path, family, })
  }
  if offset != payload.length() {
    return None
  }
  Some({ matches, entries, })
}

///|
/// CSS weight buckets the native stub queries, in ascending order. Keeping the
/// list here (not just in the stub) lets the decoder reject a payload from a
/// stub that drifted, instead of silently mis-registering faces.
pub fn sun_platform_font_weight_is_known(weight : Int32) -> Bool {
  weight == 100 ||
  weight == 300 ||
  weight == 400 ||
  weight == 600 ||
  weight == 700 ||
  weight == 800
}

///|
pub fn sun_platform_font_discovery() -> SunPlatformFontDiscovery? {
  sun_decode_platform_font_payload(sun_platform_font_payload())
}
