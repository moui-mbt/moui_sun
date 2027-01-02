///|
/// Deterministic in-memory COLR v1 ClipList/ClipBox fixtures for text v5.
///
/// Glyphs use a 10-unit em square and fixed 10-unit base advance. No host font
/// is read, so model descriptors and pixel probes are stable across runs.

///|
priv struct V5Glyph {
  codepoint : Int32
  advance : Int32
  bytes : Array[Byte]
}

///|
priv struct V5Point {
  x : Int32
  y : Int32
  on_curve : Bool
}

///|
priv struct V5Contour {
  points : Array[V5Point]
}

///|
priv struct V5Outline {
  contours : Array[V5Contour]
  xmin : Int32
  ymin : Int32
  xmax : Int32
  ymax : Int32
}

///|
priv struct V5Color {
  red : Int32
  green : Int32
  blue : Int32
  alpha : Int32
}

///|
priv struct V5Clip {
  start_glyph_id : Int32
  end_glyph_id : Int32
  box_bytes : Array[Byte]
  offset_override : Int32
}

///|
fn v5_append_byte(out : Array[Byte], value : Int32) -> Unit {
  out.push(value.land(0xFF).to_byte())
}

///|
fn v5_append_u16(out : Array[Byte], value : Int32) -> Unit {
  v5_append_byte(out, value >> 8)
  v5_append_byte(out, value)
}

///|
fn v5_append_i16(out : Array[Byte], value : Int32) -> Unit {
  let unsigned = if value < 0 { value + 65536 } else { value }
  v5_append_u16(out, unsigned)
}

///|
fn v5_append_u24(out : Array[Byte], value : Int32) -> Unit {
  v5_append_byte(out, value >> 16)
  v5_append_byte(out, value >> 8)
  v5_append_byte(out, value)
}

///|
fn v5_append_u32(out : Array[Byte], value : Int32) -> Unit {
  v5_append_byte(out, value >> 24)
  v5_append_byte(out, value >> 16)
  v5_append_byte(out, value >> 8)
  v5_append_byte(out, value)
}

///|
fn v5_append_i32(out : Array[Byte], value : Int32) -> Unit {
  v5_append_u32(out, value)
}

///|
fn v5_append_array(out : Array[Byte], bytes : Array[Byte]) -> Unit {
  for byte in bytes {
    out.push(byte)
  }
}

///|
fn v5_append_zeroes(out : Array[Byte], count : Int32) -> Unit {
  for _ in 0..<count {
    v5_append_byte(out, 0)
  }
}

///|
fn v5_append_bytes(out : Array[Byte], bytes : Bytes) -> Unit {
  for index in 0..<bytes.length() {
    out.push(bytes[index])
  }
}

///|
fn v5_pad4(out : Array[Byte]) -> Unit {
  while out.length() % 4 != 0 {
    v5_append_byte(out, 0)
  }
}

///|
fn v5_align4(value : Int32) -> Int32 {
  if value % 4 == 0 {
    value
  } else {
    value + 4 - value % 4
  }
}

///|
fn v5_align2(value : Int32) -> Int32 {
  if value % 2 == 0 {
    value
  } else {
    value + 1
  }
}

///|
fn v5_simple_glyph(glyph : V5Outline) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_i16(out, glyph.contours.length())
  v5_append_i16(out, glyph.xmin)
  v5_append_i16(out, glyph.ymin)
  v5_append_i16(out, glyph.xmax)
  v5_append_i16(out, glyph.ymax)
  let points : Array[V5Point] = []
  let mut end_point = -1
  for contour in glyph.contours {
    for point in contour.points {
      points.push(point)
      end_point = end_point + 1
    }
    v5_append_u16(out, end_point)
  }
  v5_append_u16(out, 0)
  let flags : Array[Int32] = []
  let x_bytes : Array[Byte] = []
  let y_bytes : Array[Byte] = []
  let mut prev_x = 0
  let mut prev_y = 0
  for point in points {
    let dx = point.x - prev_x
    let dy = point.y - prev_y
    let mut flag = if point.on_curve { 0x01 } else { 0 }
    flag = flag.lor(v5_encode_delta(dx, x_bytes, 0x02, 0x10, 0x12))
    flag = flag.lor(v5_encode_delta(dy, y_bytes, 0x04, 0x20, 0x24))
    flags.push(flag)
    prev_x = point.x
    prev_y = point.y
  }
  for flag in flags {
    v5_append_byte(out, flag)
  }
  v5_append_array(out, x_bytes)
  v5_append_array(out, y_bytes)
  while out.length() % 2 != 0 {
    v5_append_byte(out, 0)
  }
  out
}

///|
fn v5_encode_delta(
  delta : Int32,
  out : Array[Byte],
  negative_flag : Int32,
  zero_flag : Int32,
  positive_flag : Int32,
) -> Int32 {
  if delta == 0 {
    zero_flag
  } else if delta.abs() <= 255 {
    v5_append_byte(out, delta.abs())
    if delta > 0 {
      positive_flag
    } else {
      negative_flag
    }
  } else {
    v5_append_i16(out, delta)
    0
  }
}

///|
fn v5_box_glyph_rect(
  xmin : Int32,
  ymin : Int32,
  xmax : Int32,
  ymax : Int32,
) -> Array[Byte] {
  v5_simple_glyph({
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
fn v5_cmap_table(glyphs : Array[V5Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_u16(out, 0)
  v5_append_u16(out, 1)
  v5_append_u16(out, 3)
  v5_append_u16(out, 10)
  v5_append_u32(out, 12)
  v5_append_u16(out, 12)
  v5_append_u16(out, 0)
  v5_append_u32(out, 16 + glyphs.length() * 12)
  v5_append_u32(out, 0)
  v5_append_u32(out, glyphs.length())
  for index in 0..<glyphs.length() {
    v5_append_u32(out, glyphs[index].codepoint)
    v5_append_u32(out, glyphs[index].codepoint)
    v5_append_u32(out, index + 1)
  }
  out
}

///|
fn v5_head_table() -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_u32(out, 0x00010000)
  v5_append_u32(out, 0)
  v5_append_u32(out, 0)
  v5_append_u32(out, 0x5F0F3CF5)
  v5_append_u16(out, 0)
  v5_append_u16(out, 10)
  v5_append_zeroes(out, 16)
  v5_append_i16(out, 0)
  v5_append_i16(out, 0)
  v5_append_i16(out, 10)
  v5_append_i16(out, 10)
  v5_append_u16(out, 0)
  v5_append_u16(out, 0)
  v5_append_i16(out, 2)
  v5_append_i16(out, 0)
  v5_append_i16(out, 0)
  out
}

///|
fn v5_hhea_table(glyphs : Array[V5Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_u32(out, 0x00010000)
  v5_append_i16(out, 10)
  v5_append_i16(out, 0)
  v5_append_i16(out, 0)
  v5_append_u16(out, 10)
  v5_append_i16(out, 0)
  v5_append_i16(out, 0)
  v5_append_i16(out, 10)
  v5_append_i16(out, 1)
  v5_append_i16(out, 0)
  v5_append_i16(out, 0)
  v5_append_zeroes(out, 8)
  v5_append_i16(out, 0)
  v5_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn v5_hmtx_table(glyphs : Array[V5Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_u16(out, 0)
  v5_append_i16(out, 0)
  for glyph in glyphs {
    v5_append_u16(out, glyph.advance)
    v5_append_i16(out, 0)
  }
  out
}

///|
fn v5_maxp_table(glyphs : Array[V5Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_u32(out, 0x00010000)
  v5_append_u16(out, glyphs.length() + 1)
  out
}

///|
fn v5_loca_table(glyphs : Array[V5Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_u16(out, 0)
  let mut offset = 0
  for glyph in glyphs {
    v5_append_u16(out, offset / 2)
    offset = v5_align2(offset + glyph.bytes.length())
  }
  v5_append_u16(out, offset / 2)
  out
}

///|
fn v5_glyf_table(glyphs : Array[V5Glyph]) -> Array[Byte] {
  let out : Array[Byte] = []
  for glyph in glyphs {
    v5_append_array(out, glyph.bytes)
    while out.length() % 2 != 0 {
      v5_append_byte(out, 0)
    }
  }
  out
}

///|
fn v5_cpal_v1(colors : Array[V5Color]) -> Array[Byte] {
  let out : Array[Byte] = []
  let first_color_offset = 12 + 2 + 12
  v5_append_u16(out, 1)
  v5_append_u16(out, colors.length())
  v5_append_u16(out, 1)
  v5_append_u16(out, colors.length())
  v5_append_u32(out, first_color_offset)
  v5_append_u16(out, 0)
  v5_append_u32(out, 0)
  v5_append_u32(out, 0)
  v5_append_u32(out, 0)
  for color in colors {
    v5_append_byte(out, color.blue)
    v5_append_byte(out, color.green)
    v5_append_byte(out, color.red)
    v5_append_byte(out, color.alpha)
  }
  out
}

///|
fn v5_ttf_with_tables(
  tags : Array[Bytes],
  tables : Array[Array[Byte]],
) -> Bytes {
  let offsets = []
  let mut current = 12 + tags.length() * 16
  for table in tables {
    offsets.push(current)
    current = v5_align4(current + table.length())
  }
  let out : Array[Byte] = []
  v5_append_u32(out, 0x00010000)
  v5_append_u16(out, tags.length())
  v5_append_u16(out, 0)
  v5_append_u16(out, 0)
  v5_append_u16(out, 0)
  for index in 0..<tags.length() {
    v5_append_bytes(out, tags[index])
    v5_append_u32(out, 0)
    v5_append_u32(out, offsets[index])
    v5_append_u32(out, tables[index].length())
  }
  for index in 0..<tables.length() {
    while out.length() < offsets[index] {
      v5_append_byte(out, 0)
    }
    v5_append_array(out, tables[index])
    v5_pad4(out)
  }
  Bytes::from_array(out)
}

///|
fn v5_ttf_with_color_tables(
  glyphs : Array[V5Glyph],
  colr : Array[Byte],
  cpal : Array[Byte],
) -> Bytes {
  v5_ttf_with_tables(
    [
      b"cmap", b"COLR", b"CPAL", b"glyf", b"head", b"hhea", b"hmtx", b"loca", b"maxp",
    ],
    [
      v5_cmap_table(glyphs),
      colr,
      cpal,
      v5_glyf_table(glyphs),
      v5_head_table(),
      v5_hhea_table(glyphs),
      v5_hmtx_table(glyphs),
      v5_loca_table(glyphs),
      v5_maxp_table(glyphs),
    ],
  )
}

///|
fn v5_colr_v1_header(
  base_glyph_list_offset : Int32,
  layer_list_offset : Int32,
  clip_list_offset : Int32,
) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_u16(out, 1)
  v5_append_u16(out, 0)
  v5_append_u32(out, 0)
  v5_append_u32(out, 0)
  v5_append_u16(out, 0)
  v5_append_u32(out, base_glyph_list_offset)
  v5_append_u32(out, layer_list_offset)
  v5_append_u32(out, clip_list_offset)
  v5_append_u32(out, 0)
  v5_append_u32(out, 0)
  out
}

///|
fn v5_colr_v1_build(
  base_glyph_ids : Array[Int32],
  root_paint : Array[Byte],
  clips : Array[V5Clip],
  clip_list_format : Int32,
  declared_num_clips : Int32,
  with_clip_list : Bool,
) -> Array[Byte] {
  let base_list_offset = 34
  let num_base = base_glyph_ids.length()
  let root_paint_rel = 4 + num_base * 6
  let root_paint_offset = base_list_offset + root_paint_rel
  let clip_list_offset = if with_clip_list {
    root_paint_offset + root_paint.length()
  } else {
    0
  }
  let out = v5_colr_v1_header(base_list_offset, 0, clip_list_offset)
  v5_append_u32(out, num_base)
  for glyph_id in base_glyph_ids {
    v5_append_u16(out, glyph_id)
    v5_append_u32(out, root_paint_rel)
  }
  v5_append_array(out, root_paint)
  if with_clip_list {
    v5_append_byte(out, clip_list_format)
    v5_append_u32(out, declared_num_clips)
    let box_offsets = []
    let mut box_rel = 5 + clips.length() * 7
    for clip in clips {
      box_offsets.push(box_rel)
      box_rel = box_rel + clip.box_bytes.length()
    }
    for index in 0..<clips.length() {
      let clip = clips[index]
      v5_append_u16(out, clip.start_glyph_id)
      v5_append_u16(out, clip.end_glyph_id)
      let clip_offset = if clip.offset_override >= 0 {
        clip.offset_override
      } else {
        box_offsets[index]
      }
      v5_append_u24(out, clip_offset)
    }
    for clip in clips {
      v5_append_array(out, clip.box_bytes)
    }
  }
  out
}

///|
fn v5_colr_v1_base_only(
  base_glyph_ids : Array[Int32],
  root_paint : Array[Byte],
) -> Array[Byte] {
  v5_colr_v1_build(base_glyph_ids, root_paint, [], 1, 0, false)
}

///|
fn v5_colr_v1_clip_without_base(clips : Array[V5Clip]) -> Array[Byte] {
  let clip_list_offset = 34
  let out = v5_colr_v1_header(0, 0, clip_list_offset)
  v5_append_byte(out, 1)
  v5_append_u32(out, clips.length())
  let box_offsets = []
  let mut box_rel = 5 + clips.length() * 7
  for clip in clips {
    box_offsets.push(box_rel)
    box_rel = box_rel + clip.box_bytes.length()
  }
  for index in 0..<clips.length() {
    let clip = clips[index]
    v5_append_u16(out, clip.start_glyph_id)
    v5_append_u16(out, clip.end_glyph_id)
    v5_append_u24(out, box_offsets[index])
  }
  for clip in clips {
    v5_append_array(out, clip.box_bytes)
  }
  out
}

///|
fn v5_colr_v1_clip_list(
  base_glyph_ids : Array[Int32],
  root_paint : Array[Byte],
  clips : Array[V5Clip],
  clip_list_format : Int32,
  declared_num_clips : Int32,
) -> Array[Byte] {
  v5_colr_v1_build(
    base_glyph_ids, root_paint, clips, clip_list_format, declared_num_clips, true,
  )
}

///|
fn v5_clip(
  start_glyph_id : Int32,
  end_glyph_id : Int32,
  box_bytes : Array[Byte],
) -> V5Clip {
  { start_glyph_id, end_glyph_id, box_bytes, offset_override: -1, }
}

///|
fn v5_clip_with_offset(
  start_glyph_id : Int32,
  end_glyph_id : Int32,
  box_bytes : Array[Byte],
  offset_override : Int32,
) -> V5Clip {
  { start_glyph_id, end_glyph_id, box_bytes, offset_override, }
}

///|
fn v5_clip_box_1(
  x_min : Int32,
  y_min : Int32,
  x_max : Int32,
  y_max : Int32,
) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_byte(out, 1)
  v5_append_i16(out, x_min)
  v5_append_i16(out, y_min)
  v5_append_i16(out, x_max)
  v5_append_i16(out, y_max)
  out
}

///|
fn v5_clip_box_2(
  x_min : Int32,
  y_min : Int32,
  x_max : Int32,
  y_max : Int32,
  var_index_base : Int32,
) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_byte(out, 2)
  v5_append_i16(out, x_min)
  v5_append_i16(out, y_min)
  v5_append_i16(out, x_max)
  v5_append_i16(out, y_max)
  v5_append_u32(out, var_index_base)
  out
}

///|
fn v5_clip_box_unknown_format(
  format : Int32,
  x_min : Int32,
  y_min : Int32,
  x_max : Int32,
  y_max : Int32,
) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_byte(out, format)
  v5_append_i16(out, x_min)
  v5_append_i16(out, y_min)
  v5_append_i16(out, x_max)
  v5_append_i16(out, y_max)
  out
}

///|
fn v5_clip_box_truncated(x_min : Int32, y_min : Int32) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_byte(out, 1)
  v5_append_i16(out, x_min)
  v5_append_i16(out, y_min)
  out
}

///|
fn v5_paint_solid(palette_index : Int32, alpha_raw : Int32) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_byte(out, 2)
  v5_append_u16(out, palette_index)
  v5_append_i16(out, alpha_raw)
  out
}

///|
fn v5_paint_glyph(glyph_id : Int32, child : Array[Byte]) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_byte(out, 10)
  v5_append_u24(out, 6)
  v5_append_u16(out, glyph_id)
  v5_append_array(out, child)
  out
}

///|
fn v5_paint_transform(
  child : Array[Byte],
  xx_raw : Int32,
  yx_raw : Int32,
  xy_raw : Int32,
  yy_raw : Int32,
  dx_raw : Int32,
  dy_raw : Int32,
) -> Array[Byte] {
  let out : Array[Byte] = []
  v5_append_byte(out, 12)
  v5_append_u24(out, 7)
  v5_append_u24(out, 7 + child.length())
  v5_append_array(out, child)
  v5_append_i32(out, xx_raw)
  v5_append_i32(out, yx_raw)
  v5_append_i32(out, xy_raw)
  v5_append_i32(out, yy_raw)
  v5_append_i32(out, dx_raw)
  v5_append_i32(out, dy_raw)
  out
}

///|
fn v5_cpal() -> Array[Byte] {
  v5_cpal_v1([
    { red: 255, green: 0, blue: 0, alpha: 255, },
    { red: 0, green: 255, blue: 0, alpha: 255, },
    { red: 0, green: 0, blue: 255, alpha: 255, },
  ])
}

///|
fn v5_color_font(colr : Array[Byte]) -> Bytes {
  let glyphs = [
    { codepoint: 65, advance: 10, bytes: v5_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 0xE000, advance: 0, bytes: v5_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 0xE001, advance: 0, bytes: v5_box_glyph_rect(0, 0, 5, 10), },
    { codepoint: 0xE002, advance: 0, bytes: v5_box_glyph_rect(2, 0, 8, 10), },
    { codepoint: 0xE003, advance: 0, bytes: v5_box_glyph_rect(5, 0, 10, 10), },
  ]
  v5_ttf_with_color_tables(glyphs, colr, v5_cpal())
}

///|
fn v5_color_font_multi(colr : Array[Byte]) -> Bytes {
  let glyphs = [
    { codepoint: 65, advance: 10, bytes: v5_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 66, advance: 10, bytes: v5_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 67, advance: 10, bytes: v5_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 68, advance: 10, bytes: v5_box_glyph_rect(0, 0, 10, 10), },
    { codepoint: 69, advance: 10, bytes: v5_box_glyph_rect(0, 0, 10, 10), },
  ]
  v5_ttf_with_color_tables(glyphs, colr, v5_cpal())
}

///|
fn v5_font_spec(family : String, font_size : Double) -> @core.FontSpec {
  @core.FontSpec::new(
    families=@core.FontFamilyStack::new([@core.FontFamily::Name(family)]),
    size=font_size,
  )
}

///|
fn v5_render_text_frames(
  family : String,
  bytes : Bytes,
  text : String,
  font_size : Double,
) -> (Array[@sun_renderer.SunPixelFrame], Int32) raise {
  v5_render_text_frames_width(family, bytes, text, font_size, 48.0)
}

///|
fn v5_render_text_frames_width(
  family : String,
  bytes : Bytes,
  text : String,
  font_size : Double,
  frame_width : Double,
) -> (Array[@sun_renderer.SunPixelFrame], Int32) raise {
  let frames : Array[@sun_renderer.SunPixelFrame] = []
  let renderer = @sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=48.0, height=16.0),
    ),
    @sun_renderer.SunPresentTarget::new(description="tests/text_v5", present=frame => {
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
        font=v5_font_spec(family, font_size),
        color=@core.Color::black(),
        align=@core.TextAlign::TextStart,
      ),
    ),
  ]
  renderer.render(commands)
  (frames, renderer.unsupported_command_count())
}

///|
fn v5_pixel(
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
fn v5_pixel_text(
  frame : @sun_renderer.SunPixelFrame,
  x : Int32,
  y : Int32,
) -> String {
  let (red, green, blue, alpha) = v5_pixel(frame, x, y)
  red.to_string() +
  "," +
  green.to_string() +
  "," +
  blue.to_string() +
  "," +
  alpha.to_string()
}

///|
fn v5_frames_equal(
  left : @sun_renderer.SunPixelFrame,
  right : @sun_renderer.SunPixelFrame,
) -> Bool {
  if left.width() != right.width() || left.height() != right.height() {
    return false
  }
  let left_pixels = left.pixels()
  let right_pixels = right.pixels()
  let mut index = 0
  while index < left_pixels.length() {
    if left_pixels[index].to_int() != right_pixels[index].to_int() {
      return false
    }
    index = index + 1
  }
  true
}

///|
fn v5_frame_grayscale(frame : @sun_renderer.SunPixelFrame) -> Bool {
  let pixels = frame.pixels()
  let count = frame.width() * frame.height()
  for index in 0..<count {
    let offset = index * 4
    let red = pixels[offset].to_int()
    let green = pixels[offset + 1].to_int()
    let blue = pixels[offset + 2].to_int()
    if red != green || green != blue {
      return false
    }
  }
  true
}

///|
fn v5_fixed_raw(value : Double) -> Int32 {
  (value * 65536.0).round().to_int()
}
