///|
/// Deterministic in-memory COLR v1/CPAL fixture builders for text v4.
///
/// Glyphs use a 10-unit em square and fixed 10-unit base advance. No host font
/// is read, so model descriptors and pixel probes are stable across runs.

///|
priv struct V4Glyph {
  codepoint : Int32
  advance : Int32
  bytes : Array[Byte]
}

///|
priv struct V4Point {
  x : Int32
  y : Int32
  on_curve : Bool
}

///|
priv struct V4Contour {
  points : Array[V4Point]
}

///|
priv struct V4Outline {
  contours : Array[V4Contour]
  xmin : Int32
  ymin : Int32
  xmax : Int32
  ymax : Int32
}

///|
priv struct V4Color {
  red : Int32
  green : Int32
  blue : Int32
  alpha : Int32
}

///|
fn v4_append_byte(out : Array[Byte], value : Int32) -> Unit {
  out.push(value.land(0xFF).to_byte())
}

///|
fn v4_append_u16(out : Array[Byte], value : Int32) -> Unit {
  v4_append_byte(out, value >> 8)
  v4_append_byte(out, value)
}

///|
fn v4_append_i16(out : Array[Byte], value : Int32) -> Unit {
  let unsigned = if value < 0 { value + 65536 } else { value }
  v4_append_u16(out, unsigned)
}

///|
fn v4_append_u24(out : Array[Byte], value : Int32) -> Unit {
  v4_append_byte(out, value >> 16)
  v4_append_byte(out, value >> 8)
  v4_append_byte(out, value)
}

///|
fn v4_append_u32(out : Array[Byte], value : Int32) -> Unit {
  v4_append_byte(out, value >> 24)
  v4_append_byte(out, value >> 16)
  v4_append_byte(out, value >> 8)
  v4_append_byte(out, value)
}

///|
fn v4_append_i32(out : Array[Byte], value : Int32) -> Unit {
  v4_append_u32(out, value)
}

///|
fn v4_append_array(out : Array[Byte], bytes : Array[Byte]) -> Unit {
  for byte in bytes {
    out.push(byte)
  }
}

///|
fn v4_append_zeroes(out : Array[Byte], count : Int32) -> Unit {
  for _ in 0..<count {
    v4_append_byte(out, 0)
  }
}

///|
fn v4_append_bytes(out : Array[Byte], bytes : Bytes) -> Unit {
  for index in 0..<bytes.length() {
    out.push(bytes[index])
  }
}

///|
fn v4_pad4(out : Array[Byte]) -> Unit {
  while out.length() % 4 != 0 {
    v4_append_byte(out, 0)
  }
}

///|
fn v4_align4(value : Int32) -> Int32 {
  if value % 4 == 0 {
    value
  } else {
    value + 4 - value % 4
  }
}

///|
fn v4_align2(value : Int32) -> Int32 {
  if value % 2 == 0 {
    value
  } else {
    value + 1
  }
}

///|
fn v4_simple_glyph(glyph : V4Outline) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_i16(out, glyph.contours.length())
  v4_append_i16(out, glyph.xmin)
  v4_append_i16(out, glyph.ymin)
  v4_append_i16(out, glyph.xmax)
  v4_append_i16(out, glyph.ymax)
  let points : Array[V4Point] = []
  let mut end_point = -1
  for contour in glyph.contours {
    for point in contour.points {
      points.push(point)
      end_point = end_point + 1
    }
    v4_append_u16(out, end_point)
  }
  v4_append_u16(out, 0)
  let flags : Array[Int32] = []
  let x_bytes : Array[Byte] = []
  let y_bytes : Array[Byte] = []
  let mut prev_x = 0
  let mut prev_y = 0
  for point in points {
    let dx = point.x - prev_x
    let dy = point.y - prev_y
    let mut flag = if point.on_curve { 0x01 } else { 0 }
    flag = flag.lor(v4_encode_delta(dx, x_bytes, 0x02, 0x10, 0x12))
    flag = flag.lor(v4_encode_delta(dy, y_bytes, 0x04, 0x20, 0x24))
    flags.push(flag)
    prev_x = point.x
    prev_y = point.y
  }
  for flag in flags {
    v4_append_byte(out, flag)
  }
  v4_append_array(out, x_bytes)
  v4_append_array(out, y_bytes)
  while out.length() % 2 != 0 {
    v4_append_byte(out, 0)
  }
  out
}

///|
fn v4_encode_delta(
  delta : Int32,
  out : Array[Byte],
  negative_flag : Int32,
  zero_flag : Int32,
  positive_flag : Int32,
) -> Int32 {
  if delta == 0 {
    zero_flag
  } else if delta.abs() <= 255 {
    v4_append_byte(out, delta.abs())
    if delta > 0 {
      positive_flag
    } else {
      negative_flag
    }
  } else {
    v4_append_i16(out, delta)
    0
  }
}

///|
fn v4_box_glyph_rect(
  xmin : Int32,
  ymin : Int32,
  xmax : Int32,
  ymax : Int32,
) -> Array[Byte] {
  v4_simple_glyph({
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
fn v4_cmap_table(glyphs : Array[V4Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_u16(out, 0)
  v4_append_u16(out, 1)
  v4_append_u16(out, 3)
  v4_append_u16(out, 10)
  v4_append_u32(out, 12)
  v4_append_u16(out, 12)
  v4_append_u16(out, 0)
  v4_append_u32(out, 16 + glyphs.length() * 12)
  v4_append_u32(out, 0)
  v4_append_u32(out, glyphs.length())
  for index in 0..<glyphs.length() {
    v4_append_u32(out, glyphs[index].codepoint)
    v4_append_u32(out, glyphs[index].codepoint)
    v4_append_u32(out, index + 1)
  }
  out
}

///|
fn v4_head_table() -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_u32(out, 0x00010000)
  v4_append_u32(out, 0)
  v4_append_u32(out, 0)
  v4_append_u32(out, 0x5F0F3CF5)
  v4_append_u16(out, 0)
  v4_append_u16(out, 10)
  v4_append_zeroes(out, 16)
  v4_append_i16(out, 0)
  v4_append_i16(out, 0)
  v4_append_i16(out, 10)
  v4_append_i16(out, 10)
  v4_append_u16(out, 0)
  v4_append_u16(out, 0)
  v4_append_i16(out, 2)
  v4_append_i16(out, 0)
  v4_append_i16(out, 0)
  out
}

///|
fn v4_hhea_table(glyphs : Array[V4Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_u32(out, 0x00010000)
  v4_append_i16(out, 10)
  v4_append_i16(out, 0)
  v4_append_i16(out, 0)
  v4_append_u16(out, 10)
  v4_append_i16(out, 0)
  v4_append_i16(out, 0)
  v4_append_i16(out, 10)
  v4_append_i16(out, 1)
  v4_append_i16(out, 0)
  v4_append_i16(out, 0)
  v4_append_zeroes(out, 8)
  v4_append_i16(out, 0)
  v4_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn v4_hmtx_table(glyphs : Array[V4Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_u16(out, 0)
  v4_append_i16(out, 0)
  for glyph in glyphs {
    v4_append_u16(out, glyph.advance)
    v4_append_i16(out, 0)
  }
  out
}

///|
fn v4_maxp_table(glyphs : Array[V4Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_u32(out, 0x00010000)
  v4_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn v4_loca_table(glyphs : Array[V4Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_u16(out, 0)
  let mut offset = 0
  for glyph in glyphs {
    v4_append_u16(out, offset / 2)
    offset = v4_align2(offset + glyph.bytes.length())
  }
  v4_append_u16(out, offset / 2)
  out
}

///|
fn v4_glyf_table(glyphs : Array[V4Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  for glyph in glyphs {
    v4_append_array(out, glyph.bytes)
    while out.length() % 2 != 0 {
      v4_append_byte(out, 0)
    }
  }
  out
}

///|
fn v4_cpal_v1(colors : Array[V4Color]) -> Array[Byte] {
  let out : Array[Byte] = []
  let first_color_offset = 12 + 2 + 12
  v4_append_u16(out, 1)
  v4_append_u16(out, colors.length())
  v4_append_u16(out, 1)
  v4_append_u16(out, colors.length())
  v4_append_u32(out, first_color_offset)
  v4_append_u16(out, 0)
  v4_append_u32(out, 0)
  v4_append_u32(out, 0)
  v4_append_u32(out, 0)
  for color in colors {
    v4_append_byte(out, color.blue)
    v4_append_byte(out, color.green)
    v4_append_byte(out, color.red)
    v4_append_byte(out, color.alpha)
  }
  out
}

///|
fn v4_ttf_with_tables(
  tags : Array[Bytes],
  tables : Array[Array[Byte]],
) -> Bytes {
  let offsets = []
  let mut current = 12 + tags.length() * 16
  for table in tables {
    offsets.push(current)
    current = v4_align4(current + table.length())
  }
  let out : Array[Byte] = []
  v4_append_u32(out, 0x00010000)
  v4_append_u16(out, tags.length())
  v4_append_u16(out, 0)
  v4_append_u16(out, 0)
  v4_append_u16(out, 0)
  for index in 0..<tags.length() {
    v4_append_bytes(out, tags[index])
    v4_append_u32(out, 0)
    v4_append_u32(out, offsets[index])
    v4_append_u32(out, tables[index].length())
  }
  for index in 0..<tables.length() {
    while out.length() < offsets[index] {
      v4_append_byte(out, 0)
    }
    v4_append_array(out, tables[index])
    v4_pad4(out)
  }
  Bytes::from_array(out)
}

///|
fn v4_colr_v1_header(
  base_glyph_list_offset : Int32,
  layer_list_offset : Int32,
) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_u16(out, 1)
  v4_append_u16(out, 0)
  v4_append_u32(out, 0)
  v4_append_u32(out, 0)
  v4_append_u16(out, 0)
  v4_append_u32(out, base_glyph_list_offset)
  v4_append_u32(out, layer_list_offset)
  v4_append_u32(out, 0)
  v4_append_u32(out, 0)
  v4_append_u32(out, 0)
  out
}

///|
fn v4_colr_v1_root_paint(root_paint : Array[Byte]) -> Array[Byte] {
  let out = v4_colr_v1_header(34, 0)
  v4_append_u32(out, 1)
  v4_append_u16(out, 1)
  v4_append_u32(out, 10)
  v4_append_array(out, root_paint)
  out
}

///|
fn v4_color_line(
  extend_mode : Int32,
  stops : Array[(Int32, Int32, Int32)],
) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, extend_mode)
  v4_append_u16(out, stops.length())
  for stop in stops {
    let (offset_raw, palette_index, alpha_raw) = stop
    v4_append_i16(out, offset_raw)
    v4_append_u16(out, palette_index)
    v4_append_i16(out, alpha_raw)
  }
  out
}

///|
fn v4_paint_solid(palette_index : Int32, alpha_raw : Int32) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, 2)
  v4_append_u16(out, palette_index)
  v4_append_i16(out, alpha_raw)
  out
}

///|
fn v4_paint_glyph(glyph_id : Int32, child : Array[Byte]) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, 10)
  v4_append_u24(out, 6)
  v4_append_u16(out, glyph_id)
  v4_append_array(out, child)
  out
}

///|
fn v4_paint_transform(
  child : Array[Byte],
  xx_raw : Int32,
  yx_raw : Int32,
  xy_raw : Int32,
  yy_raw : Int32,
  dx_raw : Int32,
  dy_raw : Int32,
) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, 12)
  v4_append_u24(out, 7)
  v4_append_u24(out, 7 + child.length())
  v4_append_array(out, child)
  v4_append_i32(out, xx_raw)
  v4_append_i32(out, yx_raw)
  v4_append_i32(out, xy_raw)
  v4_append_i32(out, yy_raw)
  v4_append_i32(out, dx_raw)
  v4_append_i32(out, dy_raw)
  out
}

///|
fn v4_paint_linear(
  x0 : Int32,
  y0 : Int32,
  x1 : Int32,
  y1 : Int32,
  x2 : Int32,
  y2 : Int32,
  extend_mode : Int32,
  stops : Array[(Int32, Int32, Int32)],
) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, 4)
  v4_append_u24(out, 16)
  v4_append_i16(out, x0)
  v4_append_i16(out, y0)
  v4_append_i16(out, x1)
  v4_append_i16(out, y1)
  v4_append_i16(out, x2)
  v4_append_i16(out, y2)
  v4_append_array(out, v4_color_line(extend_mode, stops))
  out
}

///|
fn v4_paint_radial(
  x0 : Int32,
  y0 : Int32,
  radius0 : Int32,
  x1 : Int32,
  y1 : Int32,
  radius1 : Int32,
  extend_mode : Int32,
  stops : Array[(Int32, Int32, Int32)],
) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, 6)
  v4_append_u24(out, 16)
  v4_append_i16(out, x0)
  v4_append_i16(out, y0)
  v4_append_u16(out, radius0)
  v4_append_i16(out, x1)
  v4_append_i16(out, y1)
  v4_append_u16(out, radius1)
  v4_append_array(out, v4_color_line(extend_mode, stops))
  out
}

///|
fn v4_paint_sweep(
  center_x : Int32,
  center_y : Int32,
  start_raw : Int32,
  end_raw : Int32,
  extend_mode : Int32,
  stops : Array[(Int32, Int32, Int32)],
) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, 8)
  v4_append_u24(out, 12)
  v4_append_i16(out, center_x)
  v4_append_i16(out, center_y)
  v4_append_i16(out, start_raw)
  v4_append_i16(out, end_raw)
  v4_append_array(out, v4_color_line(extend_mode, stops))
  out
}

///|
fn v4_paint_colr_layers(paint_leafs : Array[Array[Byte]]) -> Array[Byte] {
  let out = v4_colr_v1_header(34, 44)
  let num_layers = paint_leafs.length()
  let root_offset = 44 + 4 + num_layers * 4
  let root_paint_offset_from_list = root_offset - 34
  v4_append_u32(out, 1)
  v4_append_u16(out, 1)
  v4_append_u32(out, root_paint_offset_from_list)
  let layer_offsets = []
  let mut paint_offset = root_offset + 6
  for paint in paint_leafs {
    layer_offsets.push(paint_offset - 44)
    paint_offset = paint_offset + paint.length()
  }
  v4_append_u32(out, num_layers)
  for offset in layer_offsets {
    v4_append_u32(out, offset)
  }
  v4_append_byte(out, 1)
  v4_append_byte(out, num_layers)
  v4_append_u32(out, 0)
  for paint in paint_leafs {
    v4_append_array(out, paint)
  }
  out
}

///|
priv struct V4BasePaint {
  glyph_id : Int32
  paint : Array[Byte]
}

///|
/// Encode a COLR v1 table with arbitrary sorted BaseGlyphPaintRecords and an
/// optional global LayerList. Base paint payloads live after the BaseGlyphList
/// records; layer payloads live after the LayerList offsets.
fn v4_colr_v1_multi(
  base_records : Array[V4BasePaint],
  layer_paints : Array[Array[Byte]],
) -> Array[Byte] {
  let base_list_offset = 34
  let base_count = base_records.length()
  let base_payload_start = base_list_offset + 4 + base_count * 6
  let mut base_payload_len = 0
  for record in base_records {
    base_payload_len = base_payload_len + record.paint.length()
  }
  let layer_count = layer_paints.length()
  let layer_list_offset = if layer_count > 0 {
    base_payload_start + base_payload_len
  } else {
    0
  }
  let layer_payload_start = layer_list_offset + 4 + layer_count * 4
  let out = v4_colr_v1_header(base_list_offset, layer_list_offset)
  v4_append_u32(out, base_count)
  let mut base_cursor = 0
  for record in base_records {
    let paint_abs = base_payload_start + base_cursor
    v4_append_u16(out, record.glyph_id)
    v4_append_u32(out, paint_abs - base_list_offset)
    base_cursor = base_cursor + record.paint.length()
  }
  for record in base_records {
    v4_append_array(out, record.paint)
  }
  if layer_count > 0 {
    v4_append_u32(out, layer_count)
    let mut layer_cursor = 0
    for paint in layer_paints {
      let paint_abs = layer_payload_start + layer_cursor
      v4_append_u32(out, paint_abs - layer_list_offset)
      layer_cursor = layer_cursor + paint.length()
    }
    for paint in layer_paints {
      v4_append_array(out, paint)
    }
  }
  out
}

///|
fn v4_paint_colr_glyph(glyph_id : Int32) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, 11)
  v4_append_u16(out, glyph_id)
  out
}

///|
fn v4_paint_composite(
  mode : Int32,
  source : Array[Byte],
  backdrop : Array[Byte],
) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, 32)
  v4_append_u24(out, 8)
  v4_append_byte(out, mode)
  v4_append_u24(out, 8 + source.length())
  v4_append_array(out, source)
  v4_append_array(out, backdrop)
  out
}

///|
fn v4_paint_composite_raw(
  mode : Int32,
  source_rel : Int32,
  backdrop_rel : Int32,
  source : Array[Byte],
  backdrop : Array[Byte],
) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, 32)
  v4_append_u24(out, source_rel)
  v4_append_byte(out, mode)
  v4_append_u24(out, backdrop_rel)
  v4_append_array(out, source)
  v4_append_array(out, backdrop)
  out
}

///|
fn v4_paint_colr_layers_ref(
  first_layer_index : Int32,
  num_layers : Int32,
) -> Array[Byte] {
  let out : Array[Byte] = []
  v4_append_byte(out, 1)
  v4_append_byte(out, num_layers)
  v4_append_u32(out, first_layer_index)
  out
}

///|
/// Composite cycle fixture: the root composite sits after the LayerList, and
/// its source PaintColrLayers selects a layer offset that points back at the
/// root composite itself.
fn v4_colr_v1_composite_cycle(
  mode : Int32,
  backdrop_leaf : Array[Byte],
) -> Array[Byte] {
  let root_abs = 52
  let source = v4_paint_colr_layers_ref(0, 1)
  let composite = v4_paint_composite(mode, source, backdrop_leaf)
  let out = v4_colr_v1_header(34, 44)
  v4_append_u32(out, 1)
  v4_append_u16(out, 1)
  v4_append_u32(out, root_abs - 34)
  v4_append_u32(out, 1)
  v4_append_u32(out, root_abs - 44)
  v4_append_array(out, composite)
  out
}

///|
fn v4_color_font(colr : Array[Byte]) -> Bytes {
  let glyphs = [
    { codepoint: 65, advance: 10, bytes: v4_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 66, advance: 10, bytes: v4_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 0xE000, advance: 0, bytes: v4_box_glyph_rect(0, 0, 5, 10), },
    { codepoint: 0xE001, advance: 0, bytes: v4_box_glyph_rect(5, 0, 10, 10), },
    { codepoint: 0xE002, advance: 0, bytes: v4_box_glyph_rect(2, 0, 8, 10), },
    { codepoint: 0xE003, advance: 0, bytes: v4_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 0xE004, advance: 0, bytes: v4_box_glyph_rect(0, 0, 3, 10), },
    { codepoint: 0xE005, advance: 0, bytes: v4_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 0xE006, advance: 0, bytes: v4_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 0xE007, advance: 0, bytes: v4_box_glyph_rect(0, 0, 10, 10), },
  ]
  let cpal = v4_cpal_v1([
    { red: 255, green: 0, blue: 0, alpha: 255, },
    { red: 0, green: 255, blue: 0, alpha: 255, },
    { red: 0, green: 0, blue: 255, alpha: 255, },
  ])
  v4_ttf_with_color_tables(glyphs, colr, cpal)
}

///|
fn v4_ttf_with_color_tables(
  glyphs : Array[V4Glyph],
  colr : Array[Byte],
  cpal : Array[Byte],
) -> Bytes {
  v4_ttf_with_tables(
    [
      b"cmap", b"COLR", b"CPAL", b"glyf", b"head", b"hhea", b"hmtx", b"loca", b"maxp",
    ],
    [
      v4_cmap_table(glyphs),
      colr,
      cpal,
      v4_glyf_table(glyphs),
      v4_head_table(),
      v4_hhea_table(glyphs),
      v4_hmtx_table(glyphs),
      v4_loca_table(glyphs),
      v4_maxp_table(glyphs),
    ],
  )
}

///|
fn v4_font_spec(family : String) -> @core.FontSpec {
  @core.FontSpec::new(
    families=@core.FontFamilyStack::new([@core.FontFamily::Name(family)]),
    size=10.0,
  )
}

///|

///|
fn v4_render_text_frames(
  family : String,
  bytes : Bytes,
  text : String,
  frame_width : Double,
) -> (Array[@sun_renderer.SunPixelFrame], Int32) raise {
  let frames : Array[@sun_renderer.SunPixelFrame] = []
  let renderer = @sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    @sun_renderer.SunPresentTarget::new(description="tests/text_v4", present=frame => {
      frames.push(frame.snapshot())
      true
    }),
  )
  renderer.register_font_bytes(family, bytes)
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::white()),
    @core.DrawCommand::DrawText(
      @core.TextRun::new(
        text~,
        frame=@core.Rect::new(x=0.0, y=0.0, width=frame_width, height=16.0),
        font=v4_font_spec(family),
        color=@core.Color::black(),
        align=@core.TextAlign::TextStart,
      ),
    ),
  ]
  renderer.render(commands)
  (frames, renderer.unsupported_command_count())
}

///|
fn v4_pixel(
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
fn v4_pixel_text(
  frame : @sun_renderer.SunPixelFrame,
  x : Int32,
  y : Int32,
) -> String {
  let (red, green, blue, alpha) = v4_pixel(frame, x, y)
  red.to_string() +
  "," +
  green.to_string() +
  "," +
  blue.to_string() +
  "," +
  alpha.to_string()
}
