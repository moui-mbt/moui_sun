///|
/// Deterministic in-memory TrueType and COLR/CPAL fixture builders.
///
/// No host font is read. Glyphs use fixed 5/10-unit advances and a 10-unit em
/// square so caret and pixel probes stay stable across runs.

///|
priv struct V2Glyph {
  codepoint : Int32
  advance : Int32
  bytes : Array[Byte]
}

///|
priv struct V2Point {
  x : Int32
  y : Int32
  on_curve : Bool
}

///|
priv struct V2Contour {
  points : Array[V2Point]
}

///|
priv struct V2Outline {
  contours : Array[V2Contour]
  xmin : Int32
  ymin : Int32
  xmax : Int32
  ymax : Int32
}

///|
priv struct V2Color {
  red : Int32
  green : Int32
  blue : Int32
  alpha : Int32
}

///|
fn v2_ttf_for_codes(codepoints : Array[Int32]) -> Bytes {
  let glyphs = []
  for codepoint in codepoints {
    glyphs.push(v2_glyph_for_codepoint(codepoint))
  }
  v2_ttf_with_glyphs(glyphs)
}

///|
fn v2_ttf_with_glyphs(glyphs : Array[V2Glyph]) -> Bytes {
  v2_ttf_with_tables(
    [b"cmap", b"glyf", b"head", b"hhea", b"hmtx", b"loca", b"maxp"],
    [
      v2_cmap_table(glyphs),
      v2_glyf_table(glyphs),
      v2_head_table(),
      v2_hhea_table(glyphs),
      v2_hmtx_table(glyphs),
      v2_loca_table(glyphs),
      v2_maxp_table(glyphs),
    ],
  )
}

///|
fn v2_ttf_with_tables(
  tags : Array[Bytes],
  tables : Array[Array[Byte]],
) -> Bytes {
  let offsets = []
  let mut current = 12 + tags.length() * 16
  for table in tables {
    offsets.push(current)
    current = v2_align4(current + table.length())
  }
  let out : Array[Byte] = []
  v2_append_u32(out, 0x00010000)
  v2_append_u16(out, tags.length())
  v2_append_u16(out, 0)
  v2_append_u16(out, 0)
  v2_append_u16(out, 0)
  for index in 0..<tags.length() {
    v2_append_bytes(out, tags[index])
    v2_append_u32(out, 0)
    v2_append_u32(out, offsets[index])
    v2_append_u32(out, tables[index].length())
  }
  for index in 0..<tables.length() {
    while out.length() < offsets[index] {
      v2_append_byte(out, 0)
    }
    v2_append_array(out, tables[index])
    v2_pad4(out)
  }
  Bytes::from_array(out)
}

///|
fn v2_colr_v0(
  base_glyph : Int32,
  layer_glyphs : Array[Int32],
  palette_indices : Array[Int32],
) -> Array[Byte] {
  let out : Array[Byte] = []
  v2_append_u16(out, 0)
  v2_append_u16(out, 1)
  v2_append_u32(out, 14)
  v2_append_u32(out, 20)
  v2_append_u16(out, layer_glyphs.length())
  v2_append_u16(out, base_glyph)
  v2_append_u16(out, 0)
  v2_append_u16(out, layer_glyphs.length())
  for index in 0..<layer_glyphs.length() {
    v2_append_u16(out, layer_glyphs[index])
    v2_append_u16(out, palette_indices[index])
  }
  out
}

///|
fn v2_cpal_v1(colors : Array[V2Color]) -> Array[Byte] {
  let out : Array[Byte] = []
  let first_color_offset = 12 + 2 + 12
  v2_append_u16(out, 1)
  v2_append_u16(out, colors.length())
  v2_append_u16(out, 1)
  v2_append_u16(out, colors.length())
  v2_append_u32(out, first_color_offset)
  v2_append_u16(out, 0)
  v2_append_u32(out, 0)
  v2_append_u32(out, 0)
  v2_append_u32(out, 0)
  for color in colors {
    v2_append_byte(out, color.blue)
    v2_append_byte(out, color.green)
    v2_append_byte(out, color.red)
    v2_append_byte(out, color.alpha)
  }
  out
}

///|
fn v2_ttf_with_color_tables(
  glyphs : Array[V2Glyph],
  colr : Array[Byte],
  cpal : Array[Byte],
) -> Bytes {
  v2_ttf_with_tables(
    [
      b"cmap", b"COLR", b"CPAL", b"glyf", b"head", b"hhea", b"hmtx", b"loca", b"maxp",
    ],
    [
      v2_cmap_table(glyphs),
      colr,
      cpal,
      v2_glyf_table(glyphs),
      v2_head_table(),
      v2_hhea_table(glyphs),
      v2_hmtx_table(glyphs),
      v2_loca_table(glyphs),
      v2_maxp_table(glyphs),
    ],
  )
}

///|
fn v2_glyph_for_codepoint(codepoint : Int32) -> V2Glyph {
  let bytes = if codepoint is 0x20 { [] } else { v2_box_glyph() }
  { codepoint, advance: if codepoint is 0x20 { 5 } else { 10 }, bytes, }
}

///|
fn v2_head_table() -> Array[Byte] {
  let out : Array[Byte] = []
  v2_append_u32(out, 0x00010000)
  v2_append_u32(out, 0)
  v2_append_u32(out, 0)
  v2_append_u32(out, 0x5F0F3CF5)
  v2_append_u16(out, 0)
  v2_append_u16(out, 10)
  v2_append_zeroes(out, 16)
  v2_append_i16(out, 0)
  v2_append_i16(out, 0)
  v2_append_i16(out, 10)
  v2_append_i16(out, 10)
  v2_append_u16(out, 0)
  v2_append_u16(out, 0)
  v2_append_i16(out, 2)
  v2_append_i16(out, 0)
  v2_append_i16(out, 0)
  out
}

///|
fn v2_hhea_table(glyphs : Array[V2Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v2_append_u32(out, 0x00010000)
  v2_append_i16(out, 10)
  v2_append_i16(out, 0)
  v2_append_i16(out, 0)
  v2_append_u16(out, 10)
  v2_append_i16(out, 0)
  v2_append_i16(out, 0)
  v2_append_i16(out, 10)
  v2_append_i16(out, 1)
  v2_append_i16(out, 0)
  v2_append_i16(out, 0)
  v2_append_zeroes(out, 8)
  v2_append_i16(out, 0)
  v2_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn v2_hmtx_table(glyphs : Array[V2Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v2_append_u16(out, 0)
  v2_append_i16(out, 0)
  for glyph in glyphs {
    v2_append_u16(out, glyph.advance)
    v2_append_i16(out, 0)
  }
  out
}

///|
fn v2_maxp_table(glyphs : Array[V2Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v2_append_u32(out, 0x00010000)
  v2_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn v2_loca_table(glyphs : Array[V2Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v2_append_u16(out, 0)
  let mut offset = 0
  for glyph in glyphs {
    v2_append_u16(out, offset / 2)
    offset = v2_align2(offset + glyph.bytes.length())
  }
  v2_append_u16(out, offset / 2)
  out
}

///|
fn v2_glyf_table(glyphs : Array[V2Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  for glyph in glyphs {
    v2_append_array(out, glyph.bytes)
    while out.length() % 2 != 0 {
      v2_append_byte(out, 0)
    }
  }
  out
}

///|
fn v2_box_glyph() -> Array[Byte] {
  v2_box_glyph_rect(0, 0, 10, 10)
}

///|
fn v2_box_glyph_rect(
  xmin : Int32,
  ymin : Int32,
  xmax : Int32,
  ymax : Int32,
) -> Array[Byte] {
  v2_simple_glyph({
    contours: [
      {
        points: [
          { x: xmin, y: ymax, on_curve: true, },
          { x: xmax, y: ymax, on_curve: true, },
          { x: xmax, y: ymin, on_curve: true, },
          { x: xmin, y: ymin, on_curve: true, },
        ],
      },
    ],
    xmin,
    ymin,
    xmax,
    ymax,
  })
}

///|
fn v2_color_ttf(second_alpha : Int32) -> Bytes {
  v2_color_ttf_for_codepoint(65, second_alpha)
}

///|
fn v2_color_ttf_for_codepoint(codepoint : Int32, second_alpha : Int32) -> Bytes {
  let glyphs = [
    { codepoint, advance: 10, bytes: [], },
    { codepoint: 0xE000, advance: 0, bytes: v2_box_glyph_rect(0, 0, 5, 10), },
    { codepoint: 0xE001, advance: 0, bytes: v2_box_glyph_rect(5, 0, 10, 10), },
  ]
  let colr = v2_colr_v0(1, [2, 3], [0, 1])
  let cpal = v2_cpal_v1([
    { red: 255, green: 0, blue: 0, alpha: 255, },
    { red: 0, green: 255, blue: 0, alpha: second_alpha, },
  ])
  v2_ttf_with_color_tables(glyphs, colr, cpal)
}

///|
fn v2_color_ttf_with_foreground() -> Bytes {
  let glyphs = [
    { codepoint: 65, advance: 10, bytes: [], },
    { codepoint: 0xE000, advance: 0, bytes: v2_box_glyph_rect(0, 0, 5, 10), },
  ]
  let colr = v2_colr_v0(1, [2], [0xFFFF])
  let cpal = v2_cpal_v1([{ red: 255, green: 0, blue: 0, alpha: 255, }])
  v2_ttf_with_color_tables(glyphs, colr, cpal)
}

///|
fn v2_broken_color_ttf() -> Bytes {
  let glyphs = [
    { codepoint: 65, advance: 10, bytes: v2_box_glyph(), },
    { codepoint: 0xE000, advance: 0, bytes: v2_box_glyph_rect(0, 0, 5, 10), },
    { codepoint: 0xE001, advance: 0, bytes: v2_box_glyph_rect(5, 0, 10, 10), },
  ]
  let colr = v2_colr_v0(1, [2, 3], [0, 1])
  colr[1] = b"\x01"[0]
  let cpal = v2_cpal_v1([
    { red: 255, green: 0, blue: 0, alpha: 255, },
    { red: 0, green: 255, blue: 0, alpha: 255, },
  ])
  v2_ttf_with_color_tables(glyphs, colr, cpal)
}

///|
fn v2_bidi_fixture_bytes() -> Bytes {
  v2_ttf_for_codes([
    0x20, 0x28, 0x29, 0x31, 0x32, 0x33, 0x3C, 0x3E, 0x41, 0x42, 0x43, 0x5B, 0x5D,
    0x65, 0x78, 0x7B, 0x7D, 0x0301, 0x05D0, 0x05D1, 0x05D2, 0x05D3, 0x05D4, 0x05D5,
    0x0627, 0x0645,
  ])
}

///|
fn v2_simple_glyph(glyph : V2Outline) -> Array[Byte] {
  let out : Array[Byte] = []
  v2_append_i16(out, glyph.contours.length())
  v2_append_i16(out, glyph.xmin)
  v2_append_i16(out, glyph.ymin)
  v2_append_i16(out, glyph.xmax)
  v2_append_i16(out, glyph.ymax)
  let points : Array[V2Point] = []
  let mut end_point = -1
  for contour in glyph.contours {
    for point in contour.points {
      points.push(point)
      end_point = end_point + 1
    }
    v2_append_u16(out, end_point)
  }
  v2_append_u16(out, 0)
  let flags : Array[Int32] = []
  let x_bytes : Array[Byte] = []
  let y_bytes : Array[Byte] = []
  let mut prev_x = 0
  let mut prev_y = 0
  for point in points {
    let dx = point.x - prev_x
    let dy = point.y - prev_y
    let mut flag = if point.on_curve { 0x01 } else { 0 }
    flag = flag.lor(v2_encode_x_delta(dx, x_bytes))
    flag = flag.lor(v2_encode_y_delta(dy, y_bytes))
    flags.push(flag)
    prev_x = point.x
    prev_y = point.y
  }
  for flag in flags {
    v2_append_byte(out, flag)
  }
  v2_append_array(out, x_bytes)
  v2_append_array(out, y_bytes)
  while out.length() % 2 != 0 {
    v2_append_byte(out, 0)
  }
  out
}

///|
fn v2_encode_x_delta(delta : Int32, out : Array[Byte]) -> Int32 {
  if delta == 0 {
    0x10
  } else if delta.abs() <= 255 {
    v2_append_byte(out, delta.abs())
    if delta > 0 {
      0x12
    } else {
      0x02
    }
  } else {
    v2_append_i16(out, delta)
    0
  }
}

///|
fn v2_encode_y_delta(delta : Int32, out : Array[Byte]) -> Int32 {
  if delta == 0 {
    0x20
  } else if delta.abs() <= 255 {
    v2_append_byte(out, delta.abs())
    if delta > 0 {
      0x24
    } else {
      0x04
    }
  } else {
    v2_append_i16(out, delta)
    0
  }
}

///|
fn v2_cmap_table(glyphs : Array[V2Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v2_append_u16(out, 0)
  v2_append_u16(out, 1)
  v2_append_u16(out, 3)
  v2_append_u16(out, 10)
  v2_append_u32(out, 12)
  v2_append_u16(out, 12)
  v2_append_u16(out, 0)
  v2_append_u32(out, 16 + glyphs.length() * 12)
  v2_append_u32(out, 0)
  v2_append_u32(out, glyphs.length())
  for index in 0..<glyphs.length() {
    v2_append_u32(out, glyphs[index].codepoint)
    v2_append_u32(out, glyphs[index].codepoint)
    v2_append_u32(out, index + 1)
  }
  out
}

///|
fn v2_append_u16(out : Array[Byte], value : Int32) -> Unit {
  v2_append_byte(out, value >> 8)
  v2_append_byte(out, value)
}

///|
fn v2_append_i16(out : Array[Byte], value : Int32) -> Unit {
  let unsigned = if value < 0 { value + 65536 } else { value }
  v2_append_u16(out, unsigned)
}

///|
fn v2_append_u32(out : Array[Byte], value : Int32) -> Unit {
  v2_append_byte(out, value >> 24)
  v2_append_byte(out, value >> 16)
  v2_append_byte(out, value >> 8)
  v2_append_byte(out, value)
}

///|
fn v2_append_byte(out : Array[Byte], value : Int32) -> Unit {
  out.push(value.land(0xFF).to_byte())
}

///|
fn v2_append_bytes(out : Array[Byte], bytes : Bytes) -> Unit {
  for index in 0..<bytes.length() {
    out.push(bytes[index])
  }
}

///|
fn v2_append_array(out : Array[Byte], bytes : Array[Byte]) -> Unit {
  for byte in bytes {
    out.push(byte)
  }
}

///|
fn v2_append_zeroes(out : Array[Byte], count : Int32) -> Unit {
  for _ in 0..<count {
    v2_append_byte(out, 0)
  }
}

///|
fn v2_pad4(out : Array[Byte]) -> Unit {
  while out.length() % 4 != 0 {
    v2_append_byte(out, 0)
  }
}

///|
fn v2_align4(value : Int32) -> Int32 {
  if value % 4 == 0 {
    value
  } else {
    value + 4 - value % 4
  }
}

///|
fn v2_align2(value : Int32) -> Int32 {
  if value % 2 == 0 {
    value
  } else {
    value + 1
  }
}

///|
fn v2_string_from_codepoints(codepoints : Array[Int32]) -> String {
  let out = StringBuilder(capacity=codepoints.length())
  for codepoint in codepoints {
    out.write_char(codepoint.unsafe_to_char())
  }
  out.to_string()
}

///|
fn v2_font_spec(family : String) -> @core.FontSpec {
  @core.FontSpec::new(
    families=@core.FontFamilyStack::new([@core.FontFamily::Name(family)]),
    size=10.0,
  )
}

///|
fn v2_pixel(
  frame : @sun_renderer.SunPixelFrame,
  x : Int32,
  y : Int32,
) -> (Int32, Int32, Int32, Int32) {
  let offset = (y * frame.width() + x) * 4
  (
    frame.pixels()[offset].to_int(),
    frame.pixels()[offset + 1].to_int(),
    frame.pixels()[offset + 2].to_int(),
    frame.pixels()[offset + 3].to_int(),
  )
}

///|
fn v2_dark_pixel_count(
  frame : @sun_renderer.SunPixelFrame,
  row_start~ : Int32,
  row_end~ : Int32,
) -> Int32 {
  let start = row_start.max(0).min(frame.height())
  let end = row_end.max(start).min(frame.height())
  let mut count = 0
  for row in start..<end {
    for column in 0..<frame.width() {
      let offset = (row * frame.width() + column) * 4
      let red = frame.pixels()[offset].to_int()
      let green = frame.pixels()[offset + 1].to_int()
      let blue = frame.pixels()[offset + 2].to_int()
      if red < 220 && green < 220 && blue < 220 {
        count += 1
      }
    }
  }
  count
}

///|
fn v2_fnv1a64_bytes(bytes : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<bytes.length() {
    hash = (hash ^ bytes[index].to_uint64()) * 1099511628211UL
  }
  hash
}
