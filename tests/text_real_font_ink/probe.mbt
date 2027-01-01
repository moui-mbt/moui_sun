///|
let text_real_font_ink_fixture_text : String = "Sun"

///|
let text_real_font_ink_fixture_point_size : Double = 16.0

///|
let text_real_font_ink_fixture_phase_x : Double = 0.0

///|
let text_real_font_ink_fixture_phase_y : Double = 0.0

///|
let text_real_font_ink_fixture_layout : String = "LayoutConfig::new()"

///|
pub let text_real_font_ink_pass_boundary : String = "host-local-real-font-glyph-mask-ink-not-cross-platform-glyph-identity-not-full-shaping-not-physical-desktop-L3"

///|
pub let text_real_font_ink_skip_boundary : String = "host-local-real-font-glyph-mask-ink-not-run-on-host"

///|
pub let text_real_font_ink_command : String = "moon run tests/text_real_font_ink --target native"

///|
let text_real_font_ink_linux_candidate : String = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

///|
let text_real_font_ink_macos_candidate : String = "/System/Library/Fonts/Supplemental/Arial.ttf"

///|
let text_real_font_ink_windows_candidate : String = "C:\\Windows\\Fonts\\arial.ttf"

///|
pub struct RealFontInkGlyph {
  text : String
  code_point : Int32
  glyph_id : Int32
}

///|
pub struct RealFontInkFontFacts {
  path : String
  name : String
  bytes : Int32
  sha256 : String
}

///|
pub struct RealFontInkMetricsFacts {
  units_per_em : Int32
  ascent : Int32
  descent : Int32
}

///|
pub struct RealFontInkMaskFacts {
  width : Int32
  height : Int32
  offset_x : Int32
  offset_y : Int32
  pixel_count : Int32
  ink_pixel_count : Int32
  zero_pixel_count : Int32
  partial_pixel_count : Int32
  max_coverage : Int32
  checksum : String
  pixels : FixedArray[Byte]
  ink_probe_x : Int32
  ink_probe_y : Int32
  background_probe_x : Int32
  background_probe_y : Int32
}

///|
pub struct RealFontInkObservation {
  font : RealFontInkFontFacts
  metrics : RealFontInkMetricsFacts
  glyph_id : Int32
  glyphs : Array[RealFontInkGlyph]
  mask : RealFontInkMaskFacts
}

///|
pub struct RealFontInkProbeOutcome {
  status : String
  reason : String
  boundary : String
  platform : String
  arch : String
  observation : RealFontInkObservation?
}

///|
pub fn text_real_font_ink_mask_checksum(
  width : Int32,
  height : Int32,
  offset_x : Int32,
  offset_y : Int32,
  pixels : FixedArray[Byte],
) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  let words : Array[UInt32] = [
    width.reinterpret_as_uint(),
    height.reinterpret_as_uint(),
    offset_x.reinterpret_as_uint(),
    offset_y.reinterpret_as_uint(),
  ]
  for word in words {
    for byte_index in 0..<4 {
      let shift = byte_index * 8
      let byte = ((word >> shift) & 0xFFU).to_uint64()
      hash = (hash ^ byte) * 1099511628211UL
    }
  }
  for pixel in pixels {
    hash = (hash ^ pixel.to_uint64()) * 1099511628211UL
  }
  hash
}

///|
fn text_real_font_ink_file_name(path : String) -> String {
  let chars = path.to_array()
  let mut start = 0
  for index, ch in chars {
    if ch == '/' || ch == '\\' {
      start = index + 1
    }
  }
  let name : Array[Char] = []
  for index in start..<chars.length() {
    name.push(chars[index])
  }
  String::from_array(name)
}

///|
fn text_real_font_ink_font_parse_error_text(
  error : @text.FontParseError,
) -> String {
  match error {
    UnexpectedEndOfData(first, second, third) =>
      "UnexpectedEndOfData(\{first}, \{second}, \{third})"
    InvalidFontHeader(value) => "InvalidFontHeader(\{value})"
    UnsupportedFontIndex(value) => "UnsupportedFontIndex(\{value})"
    MissingTable(name) => "MissingTable(\{name})"
    TableOutOfBounds(name, first, second, third) =>
      "TableOutOfBounds(\{name}, \{first}, \{second}, \{third})"
    TableTooShort(name, first, second) =>
      "TableTooShort(\{name}, \{first}, \{second})"
    UnsupportedIndexToLocFormat(value) =>
      "UnsupportedIndexToLocFormat(\{value})"
    MissingHorizontalMetrics => "MissingHorizontalMetrics"
    UnsortedLocaOffsets => "UnsortedLocaOffsets"
    UnsortedGlyphContourEndpoints => "UnsortedGlyphContourEndpoints"
    GlyphFlagRepeatOverflow => "GlyphFlagRepeatOverflow"
    UnsupportedCmapVersion(value) => "UnsupportedCmapVersion(\{value})"
    InvalidCmapSegmentCount(value) => "InvalidCmapSegmentCount(\{value})"
    InvalidCmapSegmentRange(first, second) =>
      "InvalidCmapSegmentRange(\{first}, \{second})"
    InvalidCmapGroupRange(first, second) =>
      "InvalidCmapGroupRange(\{first}, \{second})"
  }
}

///|
fn text_real_font_ink_skipped_outcome(
  platform : String,
  arch : String,
  reason : String,
) -> RealFontInkProbeOutcome {
  {
    status: "skipped",
    reason: "SKIP: " + reason,
    boundary: text_real_font_ink_skip_boundary,
    platform,
    arch,
    observation: None,
  }
}

///|
fn text_real_font_ink_failed_outcome(
  platform : String,
  arch : String,
  reason : String,
) -> RealFontInkProbeOutcome {
  {
    status: "failed",
    reason: "failed: " + reason,
    boundary: text_real_font_ink_pass_boundary,
    platform,
    arch,
    observation: None,
  }
}

///|
fn text_real_font_ink_candidate_for_platform(platform : String) -> String? {
  match platform {
    "linux" => Some(text_real_font_ink_linux_candidate)
    "macos" => Some(text_real_font_ink_macos_candidate)
    "windows" => Some(text_real_font_ink_windows_candidate)
    _ => None
  }
}

///|
fn text_real_font_ink_mask_facts(
  mask : @text.CoverageMask,
) -> RealFontInkMaskFacts {
  let width = mask.get_width()
  let height = mask.get_height()
  let offset_x = mask.get_offset_x()
  let offset_y = mask.get_offset_y()
  let pixels = mask.get_pixels()
  let pixel_count = width * height
  let mut ink_pixel_count = 0
  let mut zero_pixel_count = 0
  let mut partial_pixel_count = 0
  let mut max_coverage = 0
  let mut ink_probe_x = -1
  let mut ink_probe_y = -1
  let mut background_probe_x = -1
  let mut background_probe_y = -1
  if width > 0 && height > 0 {
    for y in 0..<height {
      for x in 0..<width {
        let index = y * width + x
        if index < pixels.length() {
          let coverage = pixels[index].to_int()
          if coverage > 0 {
            ink_pixel_count += 1
          } else {
            zero_pixel_count += 1
            if background_probe_x < 0 {
              background_probe_x = x
              background_probe_y = y
            }
          }
          if coverage > 0 && coverage < 255 {
            partial_pixel_count += 1
          }
          if coverage > max_coverage {
            max_coverage = coverage
            ink_probe_x = x
            ink_probe_y = y
          }
        }
      }
    }
  }
  let checksum = text_real_font_ink_mask_checksum(
    width, height, offset_x, offset_y, pixels,
  )
  {
    width,
    height,
    offset_x,
    offset_y,
    pixel_count,
    ink_pixel_count,
    zero_pixel_count,
    partial_pixel_count,
    max_coverage,
    checksum: checksum.to_string(),
    pixels,
    ink_probe_x,
    ink_probe_y,
    background_probe_x,
    background_probe_y,
  }
}

///|
fn text_real_font_ink_mask_failure_reason(
  facts : RealFontInkMaskFacts,
) -> String? {
  if facts.width <= 0 || facts.height <= 0 || facts.pixel_count <= 0 {
    return Some("empty coverage mask")
  }
  if facts.pixels.length() != facts.pixel_count {
    return Some("coverage mask pixel count is inconsistent with width*height")
  }
  if facts.ink_pixel_count <= 0 {
    return Some("coverage mask has zero ink pixels")
  }
  if facts.zero_pixel_count <= 0 {
    return Some("coverage mask has no zero-coverage background pixel")
  }
  if facts.partial_pixel_count <= 0 {
    return Some("coverage mask has no partial coverage pixel")
  }
  if facts.max_coverage <= 0 {
    return Some("coverage mask max coverage is zero")
  }
  if facts.checksum == "0" {
    return Some("coverage mask checksum is zero")
  }
  None
}

///|
fn text_real_font_ink_glyphs(face : @text.FontFace) -> Array[RealFontInkGlyph] {
  let glyphs : Array[RealFontInkGlyph] = []
  for char in text_real_font_ink_fixture_text {
    let code_point = char.to_int()
    let glyph_id = face.char_to_glyph(code_point)
    glyphs.push({ text: String::from_array([char]), code_point, glyph_id, })
  }
  glyphs
}

///|
pub fn text_real_font_ink_probe(
  font_path_override : String?,
) -> RealFontInkProbeOutcome {
  let platform = text_real_font_ink_host_platform()
  let arch = text_real_font_ink_host_arch()
  let selected_path = match font_path_override {
    Some(path) => Some(path)
    None => text_real_font_ink_candidate_for_platform(platform)
  }
  if selected_path is None {
    return text_real_font_ink_skipped_outcome(
      platform,
      arch,
      "unsupported host platform \{platform} has no documented TrueType candidate",
    )
  }
  let path = match selected_path {
    Some(value) => value
    None => ""
  }
  if !@fs.path_exists(path) {
    return text_real_font_ink_skipped_outcome(
      platform,
      arch,
      "host-local TrueType font candidate unavailable at \{path}",
    )
  }
  let bytes_result : Bytes? = Some(@fs.read_file_to_bytes(path)) catch {
    _ => None
  }
  let bytes = match bytes_result {
    Some(value) => value
    None =>
      return text_real_font_ink_failed_outcome(
        platform,
        arch,
        "font bytes unreadable at \{path}",
      )
  }
  let sha256 = @shaping.sha256_bytes(bytes)
  let face = match @text.FontFace::from_bytes(bytes) {
    Ok(value) => value
    Err(error) =>
      return text_real_font_ink_failed_outcome(
        platform,
        arch,
        "FontFace::from_bytes rejected \{path}: \{text_real_font_ink_font_parse_error_text(error)}",
      )
  }
  let glyphs = text_real_font_ink_glyphs(face)
  for glyph in glyphs {
    if glyph.glyph_id <= 0 || !face.has_glyph_for_char(glyph.code_point) {
      return text_real_font_ink_failed_outcome(
        platform,
        arch,
        "missing glyph for fixture scalar \{glyph.text} (U+\{glyph.code_point})",
      )
    }
  }
  let metrics = face.get_metrics()
  let config = @text.LayoutConfig::new()
  let mask = @text.render_text_mask_face_tight(
    face, text_real_font_ink_fixture_text, text_real_font_ink_fixture_phase_x, text_real_font_ink_fixture_phase_y,
    config,
  )
  let mask_facts = text_real_font_ink_mask_facts(mask)
  match text_real_font_ink_mask_failure_reason(mask_facts) {
    Some(reason) =>
      return text_real_font_ink_failed_outcome(platform, arch, reason)
    None => ()
  }
  {
    status: "passed",
    reason: "",
    boundary: text_real_font_ink_pass_boundary,
    platform,
    arch,
    observation: Some({
      font: {
        path,
        name: text_real_font_ink_file_name(path),
        bytes: bytes.length(),
        sha256,
      },
      metrics: {
        units_per_em: metrics.units_per_em,
        ascent: metrics.ascent,
        descent: metrics.descent,
      },
      glyph_id: glyphs[0].glyph_id,
      glyphs,
      mask: mask_facts,
    }),
  }
}
