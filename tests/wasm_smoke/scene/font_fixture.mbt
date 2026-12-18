///|
/// Minimal deterministic TTF fixture with box-outline glyphs for `A`, `B`, and
/// a space. It is generated in MoonBit so the smoke owns no binary font
/// dependency and the same bytes are used natively and through the browser
/// asset bridge.
pub fn smoke_font_bytes() -> Bytes {
  let glyphs = [
    smoke_font_glyph(65, 10, true),
    smoke_font_glyph(66, 10, true),
    smoke_font_glyph(32, 5, false),
  ]
  smoke_font_with_glyphs(glyphs)
}

///|
priv struct SmokeFontGlyph {
  codepoint : Int32
  advance : Int32
  bytes : Array[Byte]
}

///|
priv struct SmokeFontPoint {
  x : Int32
  y : Int32
  on_curve : Bool
}

///|
priv struct SmokeFontContour {
  points : Array[SmokeFontPoint]
}

///|
priv struct SmokeFontOutline {
  contours : Array[SmokeFontContour]
  xmin : Int32
  ymin : Int32
  xmax : Int32
  ymax : Int32
}

///|
fn smoke_font_glyph(
  codepoint : Int32,
  advance : Int32,
  outlined : Bool,
) -> SmokeFontGlyph {
  let bytes = if outlined { smoke_font_box_glyph() } else { [] }
  { codepoint, advance, bytes, }
}

///|
fn smoke_font_with_glyphs(glyphs : Array[SmokeFontGlyph]) -> Bytes {
  let tags : Array[Bytes] = [
    b"OS/2", b"cmap", b"glyf", b"head", b"hhea", b"hmtx", b"loca", b"maxp", b"name",
    b"post",
  ]
  let tables = [
    smoke_font_os2_table(),
    smoke_font_cmap_table(glyphs),
    smoke_font_glyf_table(glyphs),
    smoke_font_head_table(),
    smoke_font_hhea_table(glyphs),
    smoke_font_hmtx_table(glyphs),
    smoke_font_loca_table(glyphs),
    smoke_font_maxp_table(glyphs),
    smoke_font_name_table(),
    smoke_font_post_table(),
  ]
  let offsets = []
  let mut current = 12 + tags.length() * 16
  for table in tables {
    offsets.push(current)
    current = smoke_font_align4(current + table.length())
  }

  let out : Array[Byte] = []
  smoke_font_append_u32(out, 0x00010000)
  smoke_font_append_u16(out, tags.length())
  let mut search_power = 1
  let mut entry_selector = 0
  while search_power * 2 <= tags.length() {
    search_power = search_power * 2
    entry_selector = entry_selector + 1
  }
  smoke_font_append_u16(out, search_power * 16)
  smoke_font_append_u16(out, entry_selector)
  smoke_font_append_u16(out, tags.length() * 16 - search_power * 16)
  let checksums : Array[UInt32] = []
  for table in tables {
    checksums.push(smoke_font_checksum(table))
  }
  for i in 0..<tags.length() {
    smoke_font_append_bytes(out, tags[i])
    smoke_font_append_u32_uint(out, checksums[i])
    smoke_font_append_u32(out, offsets[i])
    smoke_font_append_u32(out, tables[i].length())
  }
  let mut directory_checksum = smoke_font_checksum(out)
  for checksum in checksums {
    directory_checksum = directory_checksum + checksum
  }
  let check_sum_adjustment = 0xB1B0AFBAU - directory_checksum
  for i in 0..<tables.length() {
    while out.length() < offsets[i] {
      smoke_font_append_byte(out, 0)
    }
    smoke_font_append_array(out, tables[i])
    smoke_font_pad4(out)
  }
  smoke_font_write_u32(out, offsets[3] + 8, check_sum_adjustment)
  Bytes::from_array(out)
}

///|
fn smoke_font_head_table() -> Array[Byte] {
  let out : Array[Byte] = []
  smoke_font_append_u32(out, 0x00010000)
  smoke_font_append_u32(out, 0)
  smoke_font_append_u32(out, 0)
  smoke_font_append_u32(out, 0x5F0F3CF5)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 10)
  smoke_font_append_zeroes(out, 16)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 10)
  smoke_font_append_i16(out, 10)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 0)
  smoke_font_append_i16(out, 2)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 0)
  out
}

///|
fn smoke_font_hhea_table(glyphs : Array[SmokeFontGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  smoke_font_append_u32(out, 0x00010000)
  smoke_font_append_i16(out, 10)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 0)
  smoke_font_append_u16(out, 10)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 10)
  smoke_font_append_i16(out, 1)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 0)
  smoke_font_append_zeroes(out, 8)
  smoke_font_append_i16(out, 0)
  smoke_font_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn smoke_font_hmtx_table(glyphs : Array[SmokeFontGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  smoke_font_append_u16(out, 0)
  smoke_font_append_i16(out, 0)
  for glyph in glyphs {
    smoke_font_append_u16(out, glyph.advance)
    smoke_font_append_i16(out, 0)
  }
  out
}

///|
fn smoke_font_maxp_table(glyphs : Array[SmokeFontGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  smoke_font_append_u32(out, 0x00010000)
  smoke_font_append_u16(out, glyphs.length() + 1)
  smoke_font_append_u16(out, 4)
  smoke_font_append_u16(out, 1)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 1)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 0)
  out
}

///|
/// A minimal Windows-platform `name` table. CoreText requires a PostScript
/// name (name ID 6) before it can register the fixture as a platform font.
fn smoke_font_name_table() -> Array[Byte] {
  let out : Array[Byte] = []
  let name_ids : Array[Int32] = [1, 2, 4, 6]
  let names : Array[String] = [
    "SunSmoke", "Regular", "SunSmoke Regular", "SunSmoke",
  ]
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, name_ids.length())
  smoke_font_append_u16(out, 6 + name_ids.length() * 12)
  let mut string_offset = 0
  for index in 0..<name_ids.length() {
    let name = names[index]
    smoke_font_append_u16(out, 3)
    smoke_font_append_u16(out, 1)
    smoke_font_append_u16(out, 0x0409)
    smoke_font_append_u16(out, name_ids[index])
    smoke_font_append_u16(out, name.length() * 2)
    smoke_font_append_u16(out, string_offset)
    string_offset = string_offset + name.length() * 2
  }
  for name in names {
    for ch in name {
      smoke_font_append_byte(out, 0)
      smoke_font_append_byte(out, ch.to_int())
    }
  }
  out
}

///|
/// Version 3 `post` table (no glyph names). The fixture's glyph identities
/// live in `cmap` and `glyf`; this table keeps the sfnt valid for CoreText.
fn smoke_font_post_table() -> Array[Byte] {
  let out : Array[Byte] = []
  smoke_font_append_u32(out, 0x00030000)
  smoke_font_append_u32(out, 0)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 0)
  smoke_font_append_u32(out, 0)
  smoke_font_append_u32(out, 0)
  smoke_font_append_u32(out, 0)
  smoke_font_append_u32(out, 0)
  smoke_font_append_u32(out, 0)
  out
}

///|
fn smoke_font_loca_table(glyphs : Array[SmokeFontGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  smoke_font_append_u16(out, 0)
  let mut offset = 0
  for glyph in glyphs {
    smoke_font_append_u16(out, offset / 2)
    offset = smoke_font_align2(offset + glyph.bytes.length())
  }
  smoke_font_append_u16(out, offset / 2)
  out
}

///|
fn smoke_font_glyf_table(glyphs : Array[SmokeFontGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  for glyph in glyphs {
    smoke_font_append_array(out, glyph.bytes)
    while out.length() % 2 != 0 {
      smoke_font_append_byte(out, 0)
    }
  }
  out
}

///|
fn smoke_font_box_glyph() -> Array[Byte] {
  smoke_font_simple_glyph({
    contours: [
      {
        points: [
          { x: 0, y: 10, on_curve: true, },
          { x: 10, y: 10, on_curve: true, },
          { x: 10, y: 0, on_curve: true, },
          { x: 0, y: 0, on_curve: true, },
        ],
      },
    ],
    xmin: 0,
    ymin: 0,
    xmax: 10,
    ymax: 10,
  })
}

///|
fn smoke_font_simple_glyph(glyph : SmokeFontOutline) -> Array[Byte] {
  let out : Array[Byte] = []
  smoke_font_append_i16(out, glyph.contours.length())
  smoke_font_append_i16(out, glyph.xmin)
  smoke_font_append_i16(out, glyph.ymin)
  smoke_font_append_i16(out, glyph.xmax)
  smoke_font_append_i16(out, glyph.ymax)

  let points : Array[SmokeFontPoint] = []
  let mut end_point = -1
  for contour in glyph.contours {
    for point in contour.points {
      points.push(point)
      end_point = end_point + 1
    }
    smoke_font_append_u16(out, end_point)
  }
  smoke_font_append_u16(out, 0)

  let flags : Array[Int32] = []
  let x_bytes : Array[Byte] = []
  let y_bytes : Array[Byte] = []
  let mut prev_x = 0
  let mut prev_y = 0
  for point in points {
    let dx = point.x - prev_x
    let dy = point.y - prev_y
    let mut flag = if point.on_curve { 0x01 } else { 0 }
    flag = flag.lor(smoke_font_encode_x_delta(dx, x_bytes))
    flag = flag.lor(smoke_font_encode_y_delta(dy, y_bytes))
    flags.push(flag)
    prev_x = point.x
    prev_y = point.y
  }
  for flag in flags {
    smoke_font_append_byte(out, flag)
  }
  smoke_font_append_array(out, x_bytes)
  smoke_font_append_array(out, y_bytes)
  while out.length() % 2 != 0 {
    smoke_font_append_byte(out, 0)
  }
  out
}

///|
fn smoke_font_encode_x_delta(delta : Int32, out : Array[Byte]) -> Int32 {
  if delta == 0 {
    0x10
  } else if delta.abs() <= 255 {
    smoke_font_append_byte(out, delta.abs())
    if delta > 0 {
      0x12
    } else {
      0x02
    }
  } else {
    smoke_font_append_i16(out, delta)
    0
  }
}

///|
fn smoke_font_encode_y_delta(delta : Int32, out : Array[Byte]) -> Int32 {
  if delta == 0 {
    0x20
  } else if delta.abs() <= 255 {
    smoke_font_append_byte(out, delta.abs())
    if delta > 0 {
      0x24
    } else {
      0x04
    }
  } else {
    smoke_font_append_i16(out, delta)
    0
  }
}

///|
/// Version 4 `OS/2` table with Windows metrics for a minimal regular face.
/// CoreText expects these metrics when the sfnt is registered as a platform
/// font.
fn smoke_font_os2_table() -> Array[Byte] {
  let out : Array[Byte] = []
  smoke_font_append_u16(out, 4)
  smoke_font_append_i16(out, 5)
  smoke_font_append_u16(out, 400)
  smoke_font_append_u16(out, 5)
  smoke_font_append_u16(out, 0)
  smoke_font_append_i16(out, 10)
  smoke_font_append_i16(out, 10)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 10)
  smoke_font_append_i16(out, 10)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 10)
  smoke_font_append_i16(out, 5)
  smoke_font_append_i16(out, 0)
  smoke_font_append_zeroes(out, 10)
  smoke_font_append_u32(out, 0)
  smoke_font_append_u32(out, 0)
  smoke_font_append_u32(out, 0)
  smoke_font_append_u32(out, 0)
  smoke_font_append_bytes(out, b"MOUI")
  smoke_font_append_u16(out, 0x40)
  smoke_font_append_u16(out, 0x20)
  smoke_font_append_u16(out, 0x42)
  smoke_font_append_i16(out, 10)
  smoke_font_append_i16(out, 0)
  smoke_font_append_i16(out, 0)
  smoke_font_append_u16(out, 10)
  smoke_font_append_u16(out, 10)
  smoke_font_append_u32(out, 1)
  smoke_font_append_u32(out, 0)
  smoke_font_append_i16(out, 10)
  smoke_font_append_i16(out, 10)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 0x20)
  smoke_font_append_u16(out, 1)
  out
}

///|
fn smoke_font_cmap_table(glyphs : Array[SmokeFontGlyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  let groups : Array[(Int32, Int32)] = []
  for i in 0..<glyphs.length() {
    groups.push((glyphs[i].codepoint, i + 1))
  }
  groups.sort_by((left, right) => left.0.compare(right.0))
  smoke_font_append_u16(out, 0)
  smoke_font_append_u16(out, 1)
  smoke_font_append_u16(out, 3)
  smoke_font_append_u16(out, 10)
  smoke_font_append_u32(out, 12)
  smoke_font_append_u16(out, 12)
  smoke_font_append_u16(out, 0)
  smoke_font_append_u32(out, 16 + glyphs.length() * 12)
  smoke_font_append_u32(out, 0)
  smoke_font_append_u32(out, glyphs.length())
  for group in groups {
    smoke_font_append_u32(out, group.0)
    smoke_font_append_u32(out, group.0)
    smoke_font_append_u32(out, group.1)
  }
  out
}

///|
fn smoke_font_append_u16(out : Array[Byte], value : Int32) -> Unit {
  smoke_font_append_byte(out, value >> 8)
  smoke_font_append_byte(out, value)
}

///|
fn smoke_font_append_i16(out : Array[Byte], value : Int32) -> Unit {
  let unsigned = if value < 0 { value + 65536 } else { value }
  smoke_font_append_u16(out, unsigned)
}

///|
fn smoke_font_append_u32(out : Array[Byte], value : Int32) -> Unit {
  smoke_font_append_byte(out, value >> 24)
  smoke_font_append_byte(out, value >> 16)
  smoke_font_append_byte(out, value >> 8)
  smoke_font_append_byte(out, value)
}

///|
fn smoke_font_append_u32_uint(out : Array[Byte], value : UInt32) -> Unit {
  out.push((value >> 24).to_byte())
  out.push((value >> 16).to_byte())
  out.push((value >> 8).to_byte())
  out.push(value.to_byte())
}

///|
fn smoke_font_write_u32(
  out : Array[Byte],
  offset : Int32,
  value : UInt32,
) -> Unit {
  out[offset] = (value >> 24).to_byte()
  out[offset + 1] = (value >> 16).to_byte()
  out[offset + 2] = (value >> 8).to_byte()
  out[offset + 3] = value.to_byte()
}

///|
fn smoke_font_checksum(data : Array[Byte]) -> UInt32 {
  let mut checksum : UInt32 = 0
  let mut index = 0
  while index < data.length() {
    let mut word : UInt32 = 0
    for offset in 0..<4 {
      word = word << 8
      let byte_index = index + offset
      if byte_index < data.length() {
        word = word | data[byte_index].to_uint()
      }
    }
    checksum = checksum + word
    index = index + 4
  }
  checksum
}

///|
fn smoke_font_append_byte(out : Array[Byte], value : Int32) -> Unit {
  out.push(value.land(0xFF).to_byte())
}

///|
fn smoke_font_append_bytes(out : Array[Byte], bytes : Bytes) -> Unit {
  for i in 0..<bytes.length() {
    out.push(bytes[i])
  }
}

///|
fn smoke_font_append_array(out : Array[Byte], bytes : Array[Byte]) -> Unit {
  for byte in bytes {
    out.push(byte)
  }
}

///|
fn smoke_font_append_zeroes(out : Array[Byte], count : Int32) -> Unit {
  for _ in 0..<count {
    smoke_font_append_byte(out, 0)
  }
}

///|
fn smoke_font_pad4(out : Array[Byte]) -> Unit {
  while out.length() % 4 != 0 {
    smoke_font_append_byte(out, 0)
  }
}

///|
fn smoke_font_align4(value : Int32) -> Int32 {
  if value % 4 == 0 {
    value
  } else {
    value + 4 - value % 4
  }
}

///|
fn smoke_font_align2(value : Int32) -> Int32 {
  if value % 2 == 0 {
    value
  } else {
    value + 1
  }
}
