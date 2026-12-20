///|
/// Deterministic in-memory COLR v0 / CPAL v1 fixture for the bounded EmojiText
/// capability scene. It mirrors the checked-in text_v2 color fixture contract:
/// codepoint `A` maps to a base glyph built from two 5x10-unit layer glyphs,
/// one opaque red layer and one 50%-alpha green layer.

///|
priv struct IosCapGlyph {
  codepoint : Int32
  advance : Int32
  bytes : Array[Byte]
}

///|
priv struct IosCapPoint {
  x : Int32
  y : Int32
  on_curve : Bool
}

///|
priv struct IosCapContour {
  points : Array[IosCapPoint]
}

///|
priv struct IosCapOutline {
  contours : Array[IosCapContour]
  xmin : Int32
  ymin : Int32
  xmax : Int32
  ymax : Int32
}

///|
priv struct IosCapPaletteColor {
  red : Int32
  green : Int32
  blue : Int32
  alpha : Int32
}

///|
pub fn ios_capability_colr_cpal_font_bytes() -> Bytes {
  let glyphs = [
    { codepoint: 65, advance: 10, bytes: [], },
    {
      codepoint: 0xE000,
      advance: 0,
      bytes: ios_capability_box_glyph_rect(0, 0, 5, 10),
    },
    {
      codepoint: 0xE001,
      advance: 0,
      bytes: ios_capability_box_glyph_rect(5, 0, 10, 10),
    },
  ]
  let colr = ios_capability_colr_v0(1, [2, 3], [0, 1])
  let cpal = ios_capability_cpal_v1([
    { red: 255, green: 0, blue: 0, alpha: 255, },
    { red: 0, green: 255, blue: 0, alpha: 128, },
  ])
  ios_capability_ttf_with_color_tables(glyphs, colr, cpal)
}

///|
fn ios_capability_ttf_with_color_tables(
  glyphs : Array[IosCapGlyph],
  colr : Array[Byte],
  cpal : Array[Byte],
) -> Bytes {
  let tags : Array[Bytes] = [
    b"cmap", b"COLR", b"CPAL", b"glyf", b"head", b"hhea", b"hmtx", b"loca", b"maxp",
  ]
  let tables = [
    ios_capability_cmap_table(glyphs),
    colr,
    cpal,
    ios_capability_glyf_table(glyphs),
    ios_capability_head_table(),
    ios_capability_hhea_table(glyphs),
    ios_capability_hmtx_table(glyphs),
    ios_capability_loca_table(glyphs),
    ios_capability_maxp_table(glyphs),
  ]
  ios_capability_ttf_with_tables(tags, tables)
}

///|
fn ios_capability_ttf_with_tables(
  tags : Array[Bytes],
  tables : Array[Array[Byte]],
) -> Bytes {
  let offsets = []
  let mut current = 12 + tags.length() * 16
  for table in tables {
    offsets.push(current)
    current = ios_capability_align4(current + table.length())
  }
  let out : Array[Byte] = []
  ios_capability_append_u32(out, 0x00010000)
  ios_capability_append_u16(out, tags.length())
  ios_capability_append_u16(out, 0)
  ios_capability_append_u16(out, 0)
  ios_capability_append_u16(out, 0)
  for index in 0..<tags.length() {
    ios_capability_append_bytes(out, tags[index])
    ios_capability_append_u32(out, 0)
    ios_capability_append_u32(out, offsets[index])
    ios_capability_append_u32(out, tables[index].length())
  }
  for index in 0..<tables.length() {
    while out.length() < offsets[index] {
      ios_capability_append_byte(out, 0)
    }
    ios_capability_append_array(out, tables[index])
    ios_capability_pad4(out)
  }
  Bytes::from_array(out)
}

///|
fn ios_capability_colr_v0(
  base_glyph : Int32,
  layer_glyphs : Array[Int32],
  palette_indices : Array[Int32],
) -> Array[Byte] {
  let out : Array[Byte] = []
  ios_capability_append_u16(out, 0)
  ios_capability_append_u16(out, 1)
  ios_capability_append_u32(out, 14)
  ios_capability_append_u32(out, 20)
  ios_capability_append_u16(out, layer_glyphs.length())
  ios_capability_append_u16(out, base_glyph)
  ios_capability_append_u16(out, 0)
  ios_capability_append_u16(out, layer_glyphs.length())
  for index in 0..<layer_glyphs.length() {
    ios_capability_append_u16(out, layer_glyphs[index])
    ios_capability_append_u16(out, palette_indices[index])
  }
  out
}

///|
fn ios_capability_cpal_v1(colors : Array[IosCapPaletteColor]) -> Array[Byte] {
  let out : Array[Byte] = []
  let first_color_offset = 12 + 2 + 12
  ios_capability_append_u16(out, 1)
  ios_capability_append_u16(out, colors.length())
  ios_capability_append_u16(out, 1)
  ios_capability_append_u16(out, colors.length())
  ios_capability_append_u32(out, first_color_offset)
  ios_capability_append_u16(out, 0)
  ios_capability_append_u32(out, 0)
  ios_capability_append_u32(out, 0)
  ios_capability_append_u32(out, 0)
  for color in colors {
    ios_capability_append_byte(out, color.blue)
    ios_capability_append_byte(out, color.green)
    ios_capability_append_byte(out, color.red)
    ios_capability_append_byte(out, color.alpha)
  }
  out
}

///|
fn ios_capability_head_table() -> Array[Byte] {
  let out : Array[Byte] = []
  ios_capability_append_u32(out, 0x00010000)
  ios_capability_append_u32(out, 0)
  ios_capability_append_u32(out, 0)
  ios_capability_append_u32(out, 0x5F0F3CF5)
  ios_capability_append_u16(out, 0)
  ios_capability_append_u16(out, 10)
  ios_capability_append_zeroes(out, 16)
  ios_capability_append_i16(out, 0)
  ios_capability_append_i16(out, 0)
  ios_capability_append_i16(out, 10)
  ios_capability_append_i16(out, 10)
  ios_capability_append_u16(out, 0)
  ios_capability_append_u16(out, 0)
  ios_capability_append_i16(out, 2)
  ios_capability_append_i16(out, 0)
  ios_capability_append_i16(out, 0)
  out
}

///|
fn ios_capability_hhea_table(glyphs : Array[IosCapGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  ios_capability_append_u32(out, 0x00010000)
  ios_capability_append_i16(out, 10)
  ios_capability_append_i16(out, 0)
  ios_capability_append_i16(out, 0)
  ios_capability_append_u16(out, 10)
  ios_capability_append_i16(out, 0)
  ios_capability_append_i16(out, 0)
  ios_capability_append_i16(out, 10)
  ios_capability_append_i16(out, 1)
  ios_capability_append_i16(out, 0)
  ios_capability_append_i16(out, 0)
  ios_capability_append_zeroes(out, 8)
  ios_capability_append_i16(out, 0)
  ios_capability_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn ios_capability_hmtx_table(glyphs : Array[IosCapGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  ios_capability_append_u16(out, 0)
  ios_capability_append_i16(out, 0)
  for glyph in glyphs {
    ios_capability_append_u16(out, glyph.advance)
    ios_capability_append_i16(out, 0)
  }
  out
}

///|
fn ios_capability_maxp_table(glyphs : Array[IosCapGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  ios_capability_append_u32(out, 0x00010000)
  ios_capability_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn ios_capability_loca_table(glyphs : Array[IosCapGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  ios_capability_append_u16(out, 0)
  let mut offset = 0
  for glyph in glyphs {
    ios_capability_append_u16(out, offset / 2)
    offset = ios_capability_align2(offset + glyph.bytes.length())
  }
  ios_capability_append_u16(out, offset / 2)
  out
}

///|
fn ios_capability_glyf_table(glyphs : Array[IosCapGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  for glyph in glyphs {
    ios_capability_append_array(out, glyph.bytes)
    while out.length() % 2 != 0 {
      ios_capability_append_byte(out, 0)
    }
  }
  out
}

///|
fn ios_capability_box_glyph_rect(
  xmin : Int32,
  ymin : Int32,
  xmax : Int32,
  ymax : Int32,
) -> Array[Byte] {
  ios_capability_simple_glyph({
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
fn ios_capability_simple_glyph(glyph : IosCapOutline) -> Array[Byte] {
  let out : Array[Byte] = []
  ios_capability_append_i16(out, glyph.contours.length())
  ios_capability_append_i16(out, glyph.xmin)
  ios_capability_append_i16(out, glyph.ymin)
  ios_capability_append_i16(out, glyph.xmax)
  ios_capability_append_i16(out, glyph.ymax)
  let points : Array[IosCapPoint] = []
  let mut end_point = -1
  for contour in glyph.contours {
    for point in contour.points {
      points.push(point)
      end_point = end_point + 1
    }
    ios_capability_append_u16(out, end_point)
  }
  ios_capability_append_u16(out, 0)
  let flags : Array[Int32] = []
  let x_bytes : Array[Byte] = []
  let y_bytes : Array[Byte] = []
  let mut prev_x = 0
  let mut prev_y = 0
  for point in points {
    let dx = point.x - prev_x
    let dy = point.y - prev_y
    let mut flag = if point.on_curve { 0x01 } else { 0 }
    flag = flag.lor(ios_capability_encode_x_delta(dx, x_bytes))
    flag = flag.lor(ios_capability_encode_y_delta(dy, y_bytes))
    flags.push(flag)
    prev_x = point.x
    prev_y = point.y
  }
  for flag in flags {
    ios_capability_append_byte(out, flag)
  }
  ios_capability_append_array(out, x_bytes)
  ios_capability_append_array(out, y_bytes)
  while out.length() % 2 != 0 {
    ios_capability_append_byte(out, 0)
  }
  out
}

///|
fn ios_capability_encode_x_delta(delta : Int32, out : Array[Byte]) -> Int32 {
  if delta == 0 {
    0x10
  } else if delta.abs() <= 255 {
    ios_capability_append_byte(out, delta.abs())
    if delta > 0 {
      0x12
    } else {
      0x02
    }
  } else {
    ios_capability_append_i16(out, delta)
    0
  }
}

///|
fn ios_capability_encode_y_delta(delta : Int32, out : Array[Byte]) -> Int32 {
  if delta == 0 {
    0x20
  } else if delta.abs() <= 255 {
    ios_capability_append_byte(out, delta.abs())
    if delta > 0 {
      0x24
    } else {
      0x04
    }
  } else {
    ios_capability_append_i16(out, delta)
    0
  }
}

///|
fn ios_capability_cmap_table(glyphs : Array[IosCapGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  ios_capability_append_u16(out, 0)
  ios_capability_append_u16(out, 1)
  ios_capability_append_u16(out, 3)
  ios_capability_append_u16(out, 10)
  ios_capability_append_u32(out, 12)
  ios_capability_append_u16(out, 12)
  ios_capability_append_u16(out, 0)
  ios_capability_append_u32(out, 16 + glyphs.length() * 12)
  ios_capability_append_u32(out, 0)
  ios_capability_append_u32(out, glyphs.length())
  for index in 0..<glyphs.length() {
    ios_capability_append_u32(out, glyphs[index].codepoint)
    ios_capability_append_u32(out, glyphs[index].codepoint)
    ios_capability_append_u32(out, index + 1)
  }
  out
}

///|
fn ios_capability_append_u16(out : Array[Byte], value : Int32) -> Unit {
  ios_capability_append_byte(out, value >> 8)
  ios_capability_append_byte(out, value)
}

///|
fn ios_capability_append_i16(out : Array[Byte], value : Int32) -> Unit {
  let unsigned = if value < 0 { value + 65536 } else { value }
  ios_capability_append_u16(out, unsigned)
}

///|
fn ios_capability_append_u32(out : Array[Byte], value : Int32) -> Unit {
  ios_capability_append_byte(out, value >> 24)
  ios_capability_append_byte(out, value >> 16)
  ios_capability_append_byte(out, value >> 8)
  ios_capability_append_byte(out, value)
}

///|
fn ios_capability_append_byte(out : Array[Byte], value : Int32) -> Unit {
  out.push(value.land(0xFF).to_byte())
}

///|
fn ios_capability_append_bytes(out : Array[Byte], bytes : Bytes) -> Unit {
  for index in 0..<bytes.length() {
    out.push(bytes[index])
  }
}

///|
fn ios_capability_append_array(out : Array[Byte], bytes : Array[Byte]) -> Unit {
  for byte in bytes {
    out.push(byte)
  }
}

///|
fn ios_capability_append_zeroes(out : Array[Byte], count : Int32) -> Unit {
  for _ in 0..<count {
    ios_capability_append_byte(out, 0)
  }
}

///|
fn ios_capability_pad4(out : Array[Byte]) -> Unit {
  while out.length() % 4 != 0 {
    ios_capability_append_byte(out, 0)
  }
}

///|
fn ios_capability_align4(value : Int32) -> Int32 {
  if value % 4 == 0 {
    value
  } else {
    value + 4 - value % 4
  }
}

///|
fn ios_capability_align2(value : Int32) -> Int32 {
  if value % 2 == 0 {
    value
  } else {
    value + 1
  }
}
