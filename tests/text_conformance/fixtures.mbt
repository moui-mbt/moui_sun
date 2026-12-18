///|
/// Deterministic in-memory TrueType fixture builder.
///
/// The suite never asks the host for fonts. Every test face is generated here
/// from an explicit code-point list, with fixed 5/10 em advances and a fixed
/// 10-unit em square.

///|
struct TestTableRecord {
  tag : String
  offset : Int32
  length : Int32
}

///|
fn fixture_table_record(
  tag : String,
  offset : Int32,
  length : Int32,
) -> TestTableRecord {
  { tag, offset, length, }
}

///|
fn fixture_font_directory(tables : Array[TestTableRecord]) -> Array[Byte] {
  let out = []
  fixture_append_u32(out, 0x00010000)
  fixture_append_u16(out, tables.length())
  fixture_append_u16(out, 0)
  fixture_append_u16(out, 0)
  fixture_append_u16(out, 0)
  for table in tables {
    fixture_append_tag(out, table.tag)
    fixture_append_u32(out, 0)
    fixture_append_u32(out, table.offset)
    fixture_append_u32(out, table.length)
  }
  out
}

///|
fn fixture_head_table() -> Array[Byte] {
  let out = []
  fixture_append_u32(out, 0x00010000)
  fixture_append_u32(out, 0)
  fixture_append_u32(out, 0)
  fixture_append_u32(out, 0x5F0F3CF5)
  fixture_append_u16(out, 0)
  fixture_append_u16(out, 10)
  fixture_append_zeroes(out, 16)
  fixture_append_u16(out, 0)
  fixture_append_u16(out, 0)
  fixture_append_u16(out, 10)
  fixture_append_u16(out, 10)
  fixture_append_u16(out, 0)
  fixture_append_u16(out, 0)
  fixture_append_u16(out, 2)
  fixture_append_i16(out, 0)
  fixture_append_u16(out, 0)
  out
}

///|
fn fixture_hhea_table(metrics_count : Int32) -> Array[Byte] {
  let out = []
  fixture_append_u32(out, 0x00010000)
  fixture_append_i16(out, 10)
  fixture_append_i16(out, 0)
  fixture_append_i16(out, 0)
  fixture_append_u16(out, 10)
  fixture_append_u16(out, 0)
  fixture_append_u16(out, 0)
  fixture_append_u16(out, 10)
  fixture_append_u16(out, 1)
  fixture_append_u16(out, 0)
  fixture_append_u16(out, 0)
  fixture_append_zeroes(out, 8)
  fixture_append_u16(out, 0)
  fixture_append_u16(out, metrics_count)
  out
}

///|
fn fixture_hmtx_table(glyph_count : Int32) -> Array[Byte] {
  let out = []
  for _ in 0..<glyph_count {
    fixture_append_u16(out, 5)
    fixture_append_i16(out, 0)
  }
  out
}

///|
fn fixture_maxp_table(glyph_count : Int32) -> Array[Byte] {
  let out = []
  fixture_append_u32(out, 0x00010000)
  fixture_append_u16(out, glyph_count)
  out
}

///|
fn fixture_loca_table(glyph_count : Int32) -> Array[Byte] {
  let out = []
  for _ in 0..<(glyph_count + 1) {
    fixture_append_u16(out, 0)
  }
  out
}

///|
fn fixture_cmap_table(codepoints : Array[Int32]) -> Array[Byte] {
  let out = []
  fixture_append_u16(out, 0) // version
  fixture_append_u16(out, 1) // numTables
  fixture_append_u16(out, 3) // platform
  fixture_append_u16(out, 10) // encoding
  fixture_append_u32(out, 12) // subtable offset
  fixture_append_u16(out, 12) // format 12
  fixture_append_u16(out, 0) // reserved
  fixture_append_u32(out, 16 + 12 * codepoints.length()) // length
  fixture_append_u32(out, 0) // language
  fixture_append_u32(out, codepoints.length()) // nGroups
  for index in 0..<codepoints.length() {
    let codepoint = codepoints[index]
    fixture_append_u32(out, codepoint)
    fixture_append_u32(out, codepoint)
    fixture_append_u32(out, index + 1)
  }
  out
}

///|
fn fixture_font_bytes(codepoints : Array[Int32]) -> Bytes {
  let glyph_count = codepoints.length() + 1
  let tables = [
    fixture_table_record("head", 0, 0),
    fixture_table_record("hhea", 0, 0),
    fixture_table_record("hmtx", 0, 0),
    fixture_table_record("maxp", 0, 0),
    fixture_table_record("cmap", 0, 0),
    fixture_table_record("loca", 0, 0),
    fixture_table_record("glyf", 0, 0),
  ]
  let data = [
    fixture_head_table(),
    fixture_hhea_table(glyph_count),
    fixture_hmtx_table(glyph_count),
    fixture_maxp_table(glyph_count),
    fixture_cmap_table(codepoints),
    fixture_loca_table(glyph_count),
    [],
  ]
  let mut offset = 12 + tables.length() * 16
  for index in 0..<tables.length() {
    tables[index] = {
      tag: tables[index].tag,
      offset,
      length: data[index].length(),
    }
    offset = offset + data[index].length()
  }
  let out = fixture_font_directory(tables)
  for table in data {
    fixture_append_array(out, table)
  }
  Bytes::from_array(out)
}

///|
fn fixture_bytes_for_codepoints(codepoints : Array[Int32]) -> Bytes {
  let sorted = []
  for codepoint in codepoints {
    sorted.push(codepoint)
  }
  sorted.sort()
  let unique = []
  for codepoint in sorted {
    if unique.is_empty() || unique[unique.length() - 1] != codepoint {
      unique.push(codepoint)
    }
  }
  fixture_font_bytes(unique)
}

///|
fn fixture_append_tag(out : Array[Byte], tag : String) -> Unit {
  for index in 0..<4 {
    let byte = if index < tag.length() {
      tag.code_unit_at(index).to_int()
    } else {
      0
    }
    fixture_append_byte(out, byte)
  }
}

///|
fn fixture_append_i16(out : Array[Byte], value : Int32) -> Unit {
  let unsigned = if value < 0 { value + 65536 } else { value }
  fixture_append_u16(out, unsigned)
}

///|
fn fixture_append_u16(out : Array[Byte], value : Int32) -> Unit {
  fixture_append_byte(out, value >> 8)
  fixture_append_byte(out, value)
}

///|
fn fixture_append_u32(out : Array[Byte], value : Int32) -> Unit {
  fixture_append_byte(out, value >> 24)
  fixture_append_byte(out, value >> 16)
  fixture_append_byte(out, value >> 8)
  fixture_append_byte(out, value)
}

///|
fn fixture_append_array(out : Array[Byte], bytes : Array[Byte]) -> Unit {
  for byte in bytes {
    out.push(byte)
  }
}

///|
fn fixture_append_byte(out : Array[Byte], value : Int32) -> Unit {
  out.push(value.land(0xFF).to_byte())
}

///|
fn fixture_append_zeroes(out : Array[Byte], count : Int32) -> Unit {
  for _ in 0..<count {
    fixture_append_byte(out, 0)
  }
}

///|
fn fixture_codepoints(ascii_range : Bool, extra : Array[Int32]) -> Array[Int32] {
  let codepoints = []
  if ascii_range {
    for codepoint in 0x0020..<=0x007E {
      codepoints.push(codepoint)
    }
  }
  for codepoint in extra {
    codepoints.push(codepoint)
  }
  codepoints
}

///|
fn fixture_latin_face() -> Array[Int32] {
  fixture_codepoints(true, [])
}

///|
fn fixture_cjk_face() -> Array[Int32] {
  fixture_codepoints(true, [
    0x3046, 0x304A, 0x304B, 0x306A, 0x30AB, 0x30CA, 0x30E1, 0x5B57, 0x6F22,
  ])
}

///|
fn fixture_hangul_face() -> Array[Int32] {
  fixture_codepoints(true, [0xAE00, 0xB2E4, 0xD55C])
}

///|
fn fixture_emoji_face() -> Array[Int32] {
  fixture_codepoints(true, [
    0x200D, 0x20E3, 0x2764, 0xFE0F, 0x1F1E8, 0x1F1F3, 0x1F1FA, 0x1F1F8, 0x1F3FB,
    0x1F3FD, 0x1F44D, 0x1F466, 0x1F467, 0x1F469, 0x1F600,
  ])
}

///|
fn fixture_unicode_face() -> Array[Int32] {
  fixture_codepoints(true, [
    0x0301, 0x0308, 0x05D0, 0x05D1, 0x05D2, 0x0627, 0x0628, 0x062D, 0x0631, 0x0645,
    0x3046, 0x304A, 0x304B, 0x306A, 0x30AB, 0x30CA, 0x30E1, 0x5B57, 0x6F22, 0xAE00,
    0xB2E4, 0xD55C, 0x200D, 0x20E3, 0x2764, 0xFE0F, 0x1F1E8, 0x1F1F3, 0x1F1FA, 0x1F1F8,
    0x1F3FB, 0x1F3FD, 0x1F44D, 0x1F466, 0x1F467, 0x1F469, 0x1F600,
  ])
}
