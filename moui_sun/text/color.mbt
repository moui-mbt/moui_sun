///|
/// Checked failures from the lazy COLR/CPAL color-glyph parser.
#derive(Eq, Debug)
pub(all) enum ColorGlyphError {
  ColorTableMissing(String)
  UnsupportedColorTableVersion(String, Int32)
  ColorTableTooShort(String, Int32, Int32)
  ColorTableOutOfBounds(String, Int32, Int32, Int32)
  UnsortedColorBaseGlyphRecords
  InvalidColorLayerRange(Int32, Int32, Int32)
  InvalidColorPaletteIndex(Int32, Int32)
  InvalidColorPaletteRange(Int32, Int32, Int32)
  MissingColorPalette
  ColorGlyphMissing(Int32)
  InvalidColorGlyphId(Int32)
}

///|
pub extend ColorGlyphError with Debug::{to_repr}

///|
pub extend ColorGlyphError with Eq::{not_equal, equal}

///|
/// One BGRA palette color from CPAL. The OpenType table stores channels in
/// blue, green, red, alpha order; this model exposes conventional RGBA bytes.
#derive(Eq, Debug)
pub struct FontPaletteColor {
  red : Byte
  green : Byte
  blue : Byte
  alpha : Byte
}

///|
pub extend FontPaletteColor with Debug::{to_repr}

///|
pub extend FontPaletteColor with Eq::{not_equal, equal}

///|
pub fn FontPaletteColor::get_red(self : FontPaletteColor) -> Byte {
  self.red
}

///|
pub fn FontPaletteColor::get_green(self : FontPaletteColor) -> Byte {
  self.green
}

///|
pub fn FontPaletteColor::get_blue(self : FontPaletteColor) -> Byte {
  self.blue
}

///|
pub fn FontPaletteColor::get_alpha(self : FontPaletteColor) -> Byte {
  self.alpha
}

///|
/// One COLR v0 layer. `palette_index == 0xFFFF` means use the text
/// foreground paint instead of a CPAL palette color.
#derive(Eq, Debug)
pub struct ColorGlyphLayer {
  glyph_id : Int32
  palette_index : Int32
  alpha : Byte
  color : FontPaletteColor
  uses_foreground : Bool
}

///|
pub extend ColorGlyphLayer with Debug::{to_repr}

///|
pub extend ColorGlyphLayer with Eq::{not_equal, equal}

///|
pub fn ColorGlyphLayer::get_glyph_id(self : ColorGlyphLayer) -> Int32 {
  self.glyph_id
}

///|
pub fn ColorGlyphLayer::get_palette_index(self : ColorGlyphLayer) -> Int32 {
  self.palette_index
}

///|
pub fn ColorGlyphLayer::get_alpha(self : ColorGlyphLayer) -> Byte {
  self.alpha
}

///|
pub fn ColorGlyphLayer::get_color(self : ColorGlyphLayer) -> FontPaletteColor {
  self.color
}

///|
pub fn ColorGlyphLayer::get_uses_foreground(self : ColorGlyphLayer) -> Bool {
  self.uses_foreground
}

///|
/// Checked COLR v0 color glyph: a base glyph and its ordered layers.
#derive(Eq, Debug)
pub struct ColorGlyph {
  base_glyph_id : Int32
  layers : Array[ColorGlyphLayer]
}

///|
pub extend ColorGlyph with Debug::{to_repr}

///|
pub extend ColorGlyph with Eq::{not_equal, equal}

///|
pub fn ColorGlyph::get_base_glyph_id(self : ColorGlyph) -> Int32 {
  self.base_glyph_id
}

///|
pub fn ColorGlyph::get_layers(self : ColorGlyph) -> Array[ColorGlyphLayer] {
  copy_color_layers(self.layers)
}

///|
/// One rasterized COLR layer, carrying the coverage mask and the paint color
/// the renderer must composite it with.
#derive(Debug)
pub struct ColorGlyphLayerMask {
  layer : ColorGlyphLayer
  mask : CoverageMask
}

///|
pub extend ColorGlyphLayerMask with Debug::{to_repr}

///|
pub fn ColorGlyphLayerMask::get_layer(
  self : ColorGlyphLayerMask,
) -> ColorGlyphLayer {
  self.layer
}

///|
pub fn ColorGlyphLayerMask::get_mask(
  self : ColorGlyphLayerMask,
) -> CoverageMask {
  self.mask
}

///|
#derive(Debug)
priv struct ColrBaseRecord {
  glyph_id : Int32
  first_layer_index : Int32
  layer_count : Int32
}

///|
#derive(Debug)
priv struct ColrLayerRecord {
  glyph_id : Int32
  palette_index : Int32
}

///|
#derive(Debug)
priv struct ColorPaletteTable {
  palette_entries : Int32
  palette_count : Int32
  color_records : Int32
  palette_offsets : Array[Int32]
  colors : Array[FontPaletteColor]
}

///|
#derive(Debug)
priv struct ColorTable {
  base_records : Array[ColrBaseRecord]
  layer_records : Array[ColrLayerRecord]
  cpal : ColorPaletteTable?
}

///|
/// Shared lazy cache cell.
#derive(Debug)
struct ColorGlyphCache {
  mut parsed : Bool
  mut table : ColorTable?
  mut error : ColorGlyphError?
}

///|
fn ColorGlyphCache::new() -> ColorGlyphCache {
  { parsed: false, table: None, error: None, }
}

///|
fn Font::get_color_table(self : Font) -> Result[ColorTable, ColorGlyphError] {
  let cache = self.color_cache[0]
  if cache.parsed {
    match cache.table {
      Some(table) => return Ok(table)
      None =>
        match cache.error {
          Some(error) => return Err(error)
          None => return Err(ColorTableMissing("COLR"))
        }
    }
  }
  let result = parse_color_tables(self)
  cache.parsed = true
  match result {
    Ok(table) => {
      cache.table = Some(table)
      Ok(table)
    }
    Err(error) => {
      cache.error = Some(error)
      Err(error)
    }
  }
}

///|
fn parse_color_tables(font : Font) -> Result[ColorTable, ColorGlyphError] {
  let colr = match font.colr {
    Some(table) => table
    None => return Err(ColorTableMissing("COLR"))
  }
  let cpal : TableRecord? = font.cpal
  let colr_table = match parse_colr(font.data, colr) {
    Ok(table) => table
    Err(error) => return Err(error)
  }
  let cpal_table = match cpal {
    Some(table) =>
      match parse_cpal(font.data, table) {
        Ok(table) => Some(table)
        Err(error) => return Err(error)
      }
    None => None
  }
  Ok({
    base_records: colr_table.base_records,
    layer_records: colr_table.layer_records,
    cpal: cpal_table,
  })
}

///|
priv struct ParsedColr {
  base_records : Array[ColrBaseRecord]
  layer_records : Array[ColrLayerRecord]
}

///|
fn parse_colr(
  data : Bytes,
  table : TableRecord,
) -> Result[ParsedColr, ColorGlyphError] {
  let table_length = table.length.reinterpret_as_int()
  match color_table_bounds(data, table, "COLR") {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  match require_color_bytes(table_length, 0, 14, "COLR") {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let base_offset = table.offset.reinterpret_as_int()
  let version = read_u16_be_at(data, base_offset).to_int()
  guard version is 0 else {
    return Err(UnsupportedColorTableVersion("COLR", version))
  }
  let num_base_records = read_u16_be_at(data, base_offset + 2).to_int()
  let offset_base_records = read_u32_be_at(data, base_offset + 4).reinterpret_as_int()
  let offset_layer_records = read_u32_be_at(data, base_offset + 8).reinterpret_as_int()
  let num_layer_records = read_u16_be_at(data, base_offset + 12).to_int()

  match
    require_color_bytes(
      table_length,
      offset_base_records,
      num_base_records * 6,
      "COLR",
    ) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  match
    require_color_bytes(
      table_length,
      offset_layer_records,
      num_layer_records * 4,
      "COLR",
    ) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }

  let base_records = []
  let mut previous_glyph = -1
  for index in 0..<num_base_records {
    let pos = base_offset + offset_base_records + index * 6
    let glyph_id = read_u16_be_at(data, pos).to_int()
    let first_layer_index = read_u16_be_at(data, pos + 2).to_int()
    let layer_count = read_u16_be_at(data, pos + 4).to_int()
    guard glyph_id > previous_glyph else {
      return Err(UnsortedColorBaseGlyphRecords)
    }
    previous_glyph = glyph_id
    guard first_layer_index >= 0 &&
      layer_count >= 0 &&
      first_layer_index + layer_count <= num_layer_records else {
      return Err(
        InvalidColorLayerRange(
          first_layer_index, layer_count, num_layer_records,
        ),
      )
    }
    base_records.push({ glyph_id, first_layer_index, layer_count, })
  }

  let layer_records = []
  for index in 0..<num_layer_records {
    let pos = base_offset + offset_layer_records + index * 4
    layer_records.push({
      glyph_id: read_u16_be_at(data, pos).to_int(),
      palette_index: read_u16_be_at(data, pos + 2).to_int(),
    })
  }
  Ok({ base_records, layer_records, })
}

///|
fn parse_cpal(
  data : Bytes,
  table : TableRecord,
) -> Result[ColorPaletteTable, ColorGlyphError] {
  let table_length = table.length.reinterpret_as_int()
  match color_table_bounds(data, table, "CPAL") {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  match require_color_bytes(table_length, 0, 12, "CPAL") {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let base_offset = table.offset.reinterpret_as_int()
  let version = read_u16_be_at(data, base_offset).to_int()
  guard version is 0 || version is 1 else {
    return Err(UnsupportedColorTableVersion("CPAL", version))
  }
  let palette_entries = read_u16_be_at(data, base_offset + 2).to_int()
  let palette_count = read_u16_be_at(data, base_offset + 4).to_int()
  let color_records = read_u16_be_at(data, base_offset + 6).to_int()
  let first_color_offset = read_u32_be_at(data, base_offset + 8).reinterpret_as_int()

  match require_color_bytes(table_length, 12, palette_count * 2, "CPAL") {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  if version is 1 {
    match
      require_color_bytes(table_length, 12 + palette_count * 2, 12, "CPAL") {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
  }
  match
    require_color_bytes(
      table_length,
      first_color_offset,
      color_records * 4,
      "CPAL",
    ) {
    Err(error) => return Err(error)
    Ok(_) => ()
  }

  let palette_offsets = []
  for index in 0..<palette_count {
    let palette_offset = read_u16_be_at(data, base_offset + 12 + index * 2).to_int()
    guard palette_offset >= 0 &&
      palette_entries >= 0 &&
      palette_offset + palette_entries <= color_records else {
      return Err(
        InvalidColorPaletteRange(palette_offset, palette_entries, color_records),
      )
    }
    palette_offsets.push(palette_offset)
  }

  let colors = []
  for index in 0..<color_records {
    let pos = base_offset + first_color_offset + index * 4
    colors.push({
      blue: data[pos],
      green: data[pos + 1],
      red: data[pos + 2],
      alpha: data[pos + 3],
    })
  }
  Ok({ palette_entries, palette_count, color_records, palette_offsets, colors, })
}

///|
fn Font::get_color_glyph_result(
  self : Font,
  glyph_id : Int32,
) -> Result[ColorGlyph, ColorGlyphError] {
  let table = match self.get_color_table() {
    Ok(table) => table
    Err(error) => return Err(error)
  }
  let mut base_record : ColrBaseRecord? = None
  for record in table.base_records {
    if record.glyph_id == glyph_id {
      base_record = Some(record)
      break
    }
  }
  let base = match base_record {
    Some(record) => record
    None => return Err(ColorGlyphMissing(glyph_id))
  }
  let layers = []
  for
    index in base.first_layer_index..<(base.first_layer_index + base.layer_count) {
    let record = table.layer_records[index]
    guard record.glyph_id >= 0 && record.glyph_id < self.glyph_count else {
      return Err(InvalidColorGlyphId(record.glyph_id))
    }
    let (color, uses_foreground) = if record.palette_index is 0xFFFF {
      ({ red: 0, green: 0, blue: 0, alpha: 255, }, true)
    } else {
      let cpal = match table.cpal {
        Some(cpal) => cpal
        None => return Err(MissingColorPalette)
      }
      guard record.palette_index >= 0 &&
        record.palette_index < cpal.palette_entries else {
        return Err(
          InvalidColorPaletteIndex(record.palette_index, cpal.palette_entries),
        )
      }
      let color = cpal_color(cpal, 0, record.palette_index)
      (color, false)
    }
    layers.push({
      glyph_id: record.glyph_id,
      palette_index: record.palette_index,
      alpha: color.alpha,
      color,
      uses_foreground,
    })
  }
  Ok({ base_glyph_id: glyph_id, layers, })
}

///|
fn cpal_color(
  cpal : ColorPaletteTable,
  palette_number : Int32,
  palette_index : Int32,
) -> FontPaletteColor {
  let palette_offset = cpal.palette_offsets[palette_number]
  cpal.colors[palette_offset + palette_index]
}

///|
fn Font::get_color_palette_result(
  self : Font,
  palette_number : Int32,
) -> Result[Array[FontPaletteColor], ColorGlyphError] {
  let table = match self.get_color_table() {
    Ok(table) => table
    Err(error) => return Err(error)
  }
  let cpal = match table.cpal {
    Some(cpal) => cpal
    None => return Err(MissingColorPalette)
  }
  guard palette_number >= 0 && palette_number < cpal.palette_count else {
    return Err(
      InvalidColorPaletteRange(
        palette_number,
        cpal.palette_count,
        cpal.palette_count,
      ),
    )
  }
  let colors = []
  let start = cpal.palette_offsets[palette_number]
  for index in start..<(start + cpal.palette_entries) {
    colors.push(cpal.colors[index])
  }
  Ok(colors)
}

///|
fn Font::has_color_glyph(self : Font, glyph_id : Int32) -> Bool {
  match self.get_color_glyph_result(glyph_id) {
    Ok(_) => true
    Err(_) => false
  }
}

///|
fn Font::has_color_glyphs(self : Font) -> Bool {
  match self.get_color_table() {
    Ok(table) => !table.base_records.is_empty()
    Err(_) => false
  }
}

///|
fn Font::has_valid_color_glyph(self : Font) -> Bool {
  match self.get_color_table() {
    Ok(table) => {
      for record in table.base_records {
        match self.get_color_glyph_result(record.glyph_id) {
          Ok(_) => return true
          Err(_) => ()
        }
      }
      false
    }
    Err(_) => false
  }
}

///|
fn Font::color_glyph_count(self : Font) -> Int32 {
  match self.get_color_table() {
    Ok(table) => table.base_records.length()
    Err(_) => 0
  }
}

///|
fn Font::color_palette_count(self : Font) -> Int32 {
  match self.get_color_table() {
    Ok(table) =>
      match table.cpal {
        Some(cpal) => cpal.palette_count
        None => 0
      }
    Err(_) => 0
  }
}

///|
fn color_table_bounds(
  data : Bytes,
  table : TableRecord,
  tag : String,
) -> Result[Unit, ColorGlyphError] {
  let offset = table.offset.reinterpret_as_int()
  let length = table.length.reinterpret_as_int()
  guard offset >= 0 &&
    length >= 0 &&
    offset <= data.length() &&
    length <= data.length() - offset else {
    return Err(ColorTableOutOfBounds(tag, offset, length, data.length()))
  }
  Ok(())
}

///|
fn require_color_bytes(
  table_length : Int32,
  pos : Int32,
  required : Int32,
  tag : String,
) -> Result[Unit, ColorGlyphError] {
  guard pos >= 0 &&
    required >= 0 &&
    pos <= table_length &&
    required <= table_length - pos else {
    return Err(ColorTableTooShort(tag, table_length, pos + required))
  }
  Ok(())
}

///|
fn copy_color_layers(layers : Array[ColorGlyphLayer]) -> Array[ColorGlyphLayer] {
  let copied = []
  for layer in layers {
    copied.push(layer)
  }
  copied
}

///|
/// Rasterize all COLR layers of one glyph into a common tight pixel box.
///
/// `origin_x` and `baseline_y` are device-space coordinates. Each returned
/// mask carries the same device-space offset box and the layer's palette
/// color, so the renderer can composite the layers with a solid paint while
/// preserving CPAL alpha and clipping. A malformed color glyph returns a typed
/// error; callers must keep the ordinary monochrome coverage path as fallback.
pub fn render_color_glyph_layer_masks(
  face : FontFace,
  glyph_id : Int32,
  origin_x : Double,
  baseline_y : Double,
  config : LayoutConfig,
) -> Result[Array[ColorGlyphLayerMask], ColorGlyphError] {
  let font = face.get_font()
  let glyph = match font.get_color_glyph_result(glyph_id) {
    Ok(glyph) => glyph
    Err(error) => return Err(error)
  }
  let scale = config.font_size / face.get_units_per_em().to_double()
  let mut min_x = 0.0
  let mut min_y = 0.0
  let mut max_x = 0.0
  let mut max_y = 0.0
  let mut has_bounds = false
  for layer in glyph.layers {
    match font.get_glyph(layer.glyph_id) {
      Simple(simple) =>
        if simple.contours.length() > 0 {
          let glyph_min_x = origin_x + simple.xmin.to_double() * scale
          let glyph_max_x = origin_x + simple.xmax.to_double() * scale
          let glyph_min_y = baseline_y - simple.ymax.to_double() * scale
          let glyph_max_y = baseline_y - simple.ymin.to_double() * scale
          if !has_bounds {
            min_x = glyph_min_x
            max_x = glyph_max_x
            min_y = glyph_min_y
            max_y = glyph_max_y
            has_bounds = true
          } else {
            min_x = min_x.min(glyph_min_x)
            max_x = max_x.max(glyph_max_x)
            min_y = min_y.min(glyph_min_y)
            max_y = max_y.max(glyph_max_y)
          }
        }
      _ => ()
    }
  }
  if !has_bounds {
    return Ok([])
  }
  let left = floor_to_int(min_x) - 1
  let top = floor_to_int(min_y) - 1
  let width = ceil_to_int(max_x) + 1 - left
  let height = ceil_to_int(max_y) + 1 - top
  if width <= 0 || height <= 0 || width > 16384 || height > 4096 {
    return Ok([])
  }

  let masks = []
  for layer in glyph.layers {
    let rasterizer = Rasterizer::new(width, height)
    match font.get_glyph(layer.glyph_id) {
      Simple(simple) =>
        if simple.contours.length() > 0 {
          rasterizer.rasterize_glyph(
            simple,
            origin_x - left.to_double(),
            baseline_y - top.to_double(),
            scale,
          )
        }
      _ => ()
    }
    masks.push({ layer, mask: rasterizer.to_mask_at(left, top), })
  }
  Ok(masks)
}
