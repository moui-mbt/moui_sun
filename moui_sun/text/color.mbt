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
  InvalidColorPaintOffset(Int32, Int32)
  UnsupportedColorPaintFormat(Int32)
  InvalidColorPaintGlyphId(Int32)
  ColorPaintCycle(Int32)
  ColorPaintDepthExceeded(Int32)
  MissingColorPaintGlyphRecord(Int32)
  ColorPaintGlyphCycle(Int32)
  UnsupportedColorCompositeMode(Int32)
  InvalidColorClipListFormat(Int32)
  InvalidColorClipListRecordCount(Int32, Int32)
  InvalidColorClipListWithoutBaseGlyphList
  InvalidColorClipRange(Int32, Int32)
  UnsortedColorClipRecords
  OverlappingColorClipRecords(Int32, Int32)
  InvalidColorClipBoxOffset(Int32, Int32)
  InvalidColorClipBoxFormat(Int32)
  UnsupportedColorClipBoxVariation(Int32)
  InvalidColorClipBoxBounds(Int32, Int32, Int32, Int32)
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
/// COLR v1 Affine2x3 transform in font-unit design coordinates.
///
/// The matrix maps `x' = xx*x + xy*y + dx` and
/// `y' = yx*x + yy*y + dy`.
#derive(Eq, Debug)
pub struct ColorGlyphAffine {
  xx : Double
  yx : Double
  xy : Double
  yy : Double
  dx : Double
  dy : Double
}

///|
pub extend ColorGlyphAffine with Debug::{to_repr}

///|
pub extend ColorGlyphAffine with Eq::{not_equal, equal}

///|
pub fn ColorGlyphAffine::get_xx(self : ColorGlyphAffine) -> Double {
  self.xx
}

///|
pub fn ColorGlyphAffine::get_yx(self : ColorGlyphAffine) -> Double {
  self.yx
}

///|
pub fn ColorGlyphAffine::get_xy(self : ColorGlyphAffine) -> Double {
  self.xy
}

///|
pub fn ColorGlyphAffine::get_yy(self : ColorGlyphAffine) -> Double {
  self.yy
}

///|
pub fn ColorGlyphAffine::get_dx(self : ColorGlyphAffine) -> Double {
  self.dx
}

///|
pub fn ColorGlyphAffine::get_dy(self : ColorGlyphAffine) -> Double {
  self.dy
}

///|
fn color_affine_identity() -> ColorGlyphAffine {
  { xx: 1.0, yx: 0.0, xy: 0.0, yy: 1.0, dx: 0.0, dy: 0.0, }
}

///|
fn color_affine_multiply(
  outer : ColorGlyphAffine,
  inner : ColorGlyphAffine,
) -> ColorGlyphAffine {
  {
    xx: outer.xx * inner.xx + outer.xy * inner.yx,
    yx: outer.yx * inner.xx + outer.yy * inner.yx,
    xy: outer.xx * inner.xy + outer.xy * inner.yy,
    yy: outer.yx * inner.xy + outer.yy * inner.yy,
    dx: outer.xx * inner.dx + outer.xy * inner.dy + outer.dx,
    dy: outer.yx * inner.dx + outer.yy * inner.dy + outer.dy,
  }
}

///|
/// One COLR v1 PaintGlyph clip: a glyph outline sampled with the affine
/// transform active at that PaintGlyph node.
#derive(Eq, Debug)
pub struct ColorGlyphClip {
  glyph_id : Int32
  transform : ColorGlyphAffine
}

///|
pub extend ColorGlyphClip with Debug::{to_repr}

///|
pub extend ColorGlyphClip with Eq::{not_equal, equal}

///|
pub fn ColorGlyphClip::get_glyph_id(self : ColorGlyphClip) -> Int32 {
  self.glyph_id
}

///|
pub fn ColorGlyphClip::get_transform(self : ColorGlyphClip) -> ColorGlyphAffine {
  self.transform
}

///|
/// Static COLR v1 ClipBox format 1 bounds in font design units.
#derive(Eq, Debug)
pub struct ColorGlyphClipBox {
  x_min : Int32
  y_min : Int32
  x_max : Int32
  y_max : Int32
}

///|
pub extend ColorGlyphClipBox with Debug::{to_repr}

///|
pub extend ColorGlyphClipBox with Eq::{not_equal, equal}

///|
pub fn ColorGlyphClipBox::get_x_min(self : ColorGlyphClipBox) -> Int32 {
  self.x_min
}

///|
pub fn ColorGlyphClipBox::get_y_min(self : ColorGlyphClipBox) -> Int32 {
  self.y_min
}

///|
pub fn ColorGlyphClipBox::get_x_max(self : ColorGlyphClipBox) -> Int32 {
  self.x_max
}

///|
pub fn ColorGlyphClipBox::get_y_max(self : ColorGlyphClipBox) -> Int32 {
  self.y_max
}

///|
/// COLR v1 PaintLinearGradient geometry in font-unit design coordinates.
#derive(Eq, Debug)
pub struct ColorGlyphLinearGradient {
  x0 : Double
  y0 : Double
  x1 : Double
  y1 : Double
  x2 : Double
  y2 : Double
}

///|
pub extend ColorGlyphLinearGradient with Debug::{to_repr}

///|
pub extend ColorGlyphLinearGradient with Eq::{not_equal, equal}

///|
pub fn ColorGlyphLinearGradient::get_x0(
  self : ColorGlyphLinearGradient,
) -> Double {
  self.x0
}

///|
pub fn ColorGlyphLinearGradient::get_y0(
  self : ColorGlyphLinearGradient,
) -> Double {
  self.y0
}

///|
pub fn ColorGlyphLinearGradient::get_x1(
  self : ColorGlyphLinearGradient,
) -> Double {
  self.x1
}

///|
pub fn ColorGlyphLinearGradient::get_y1(
  self : ColorGlyphLinearGradient,
) -> Double {
  self.y1
}

///|
pub fn ColorGlyphLinearGradient::get_x2(
  self : ColorGlyphLinearGradient,
) -> Double {
  self.x2
}

///|
pub fn ColorGlyphLinearGradient::get_y2(
  self : ColorGlyphLinearGradient,
) -> Double {
  self.y2
}

///|
/// COLR v1 PaintRadialGradient geometry in font-unit design coordinates.
#derive(Eq, Debug)
pub struct ColorGlyphRadialGradient {
  x0 : Double
  y0 : Double
  radius0 : Double
  x1 : Double
  y1 : Double
  radius1 : Double
}

///|
pub extend ColorGlyphRadialGradient with Debug::{to_repr}

///|
pub extend ColorGlyphRadialGradient with Eq::{not_equal, equal}

///|
pub fn ColorGlyphRadialGradient::get_x0(
  self : ColorGlyphRadialGradient,
) -> Double {
  self.x0
}

///|
pub fn ColorGlyphRadialGradient::get_y0(
  self : ColorGlyphRadialGradient,
) -> Double {
  self.y0
}

///|
pub fn ColorGlyphRadialGradient::get_radius0(
  self : ColorGlyphRadialGradient,
) -> Double {
  self.radius0
}

///|
pub fn ColorGlyphRadialGradient::get_x1(
  self : ColorGlyphRadialGradient,
) -> Double {
  self.x1
}

///|
pub fn ColorGlyphRadialGradient::get_y1(
  self : ColorGlyphRadialGradient,
) -> Double {
  self.y1
}

///|
pub fn ColorGlyphRadialGradient::get_radius1(
  self : ColorGlyphRadialGradient,
) -> Double {
  self.radius1
}

///|
/// COLR v1 PaintSweepGradient geometry with biased F2DOT14 angles already
/// converted to counter-clockwise degrees.
#derive(Eq, Debug)
pub struct ColorGlyphSweepGradient {
  center_x : Double
  center_y : Double
  start_angle : Double
  end_angle : Double
}

///|
pub extend ColorGlyphSweepGradient with Debug::{to_repr}

///|
pub extend ColorGlyphSweepGradient with Eq::{not_equal, equal}

///|
pub fn ColorGlyphSweepGradient::get_center_x(
  self : ColorGlyphSweepGradient,
) -> Double {
  self.center_x
}

///|
pub fn ColorGlyphSweepGradient::get_center_y(
  self : ColorGlyphSweepGradient,
) -> Double {
  self.center_y
}

///|
pub fn ColorGlyphSweepGradient::get_start_angle(
  self : ColorGlyphSweepGradient,
) -> Double {
  self.start_angle
}

///|
pub fn ColorGlyphSweepGradient::get_end_angle(
  self : ColorGlyphSweepGradient,
) -> Double {
  self.end_angle
}

///|
/// Leaf paint geometry supported by the bounded COLR v1 consume path.
#derive(Eq, Debug)
pub(all) enum ColorGlyphPaintGeometry {
  Solid
  LinearGradient(ColorGlyphLinearGradient)
  RadialGradient(ColorGlyphRadialGradient)
  SweepGradient(ColorGlyphSweepGradient)
}

///|
pub extend ColorGlyphPaintGeometry with Debug::{to_repr}

///|
pub extend ColorGlyphPaintGeometry with Eq::{not_equal, equal}

///|
/// ColorLine extend mode.
#derive(Eq, Debug)
pub(all) enum ColorGlyphPaintExtend {
  Pad
  Repeat
  Reflect
}

///|
pub extend ColorGlyphPaintExtend with Debug::{to_repr}

///|
pub extend ColorGlyphPaintExtend with Eq::{not_equal, equal}

///|
/// One resolved COLR v1 color stop. `alpha` is the effective alpha byte after
/// multiplying the COLR F2DOT14 alpha by the CPAL alpha (or the foreground
/// alpha for palette index 0xFFFF).
#derive(Eq, Debug)
pub struct ColorGlyphPaintStop {
  offset : Double
  palette_index : Int32
  alpha : Byte
  color : FontPaletteColor
  uses_foreground : Bool
}

///|
pub extend ColorGlyphPaintStop with Debug::{to_repr}

///|
pub extend ColorGlyphPaintStop with Eq::{not_equal, equal}

///|
pub fn ColorGlyphPaintStop::get_offset(self : ColorGlyphPaintStop) -> Double {
  self.offset
}

///|
pub fn ColorGlyphPaintStop::get_palette_index(
  self : ColorGlyphPaintStop,
) -> Int32 {
  self.palette_index
}

///|
pub fn ColorGlyphPaintStop::get_alpha(self : ColorGlyphPaintStop) -> Byte {
  self.alpha
}

///|
pub fn ColorGlyphPaintStop::get_color(
  self : ColorGlyphPaintStop,
) -> FontPaletteColor {
  self.color
}

///|
pub fn ColorGlyphPaintStop::get_uses_foreground(
  self : ColorGlyphPaintStop,
) -> Bool {
  self.uses_foreground
}

///|
/// One resolved COLR v1 paint leaf. `clips` are ordered from outermost to
/// innermost PaintGlyph regions; `transform` is the accumulated leaf fill
/// transform in font-unit design coordinates.
#derive(Eq, Debug)
pub struct ColorGlyphPaint {
  geometry : ColorGlyphPaintGeometry
  stops : Array[ColorGlyphPaintStop]
  clips : Array[ColorGlyphClip]
  transform : ColorGlyphAffine
  paint_extend : ColorGlyphPaintExtend
  paint_format : Int32
}

///|
pub extend ColorGlyphPaint with Debug::{to_repr}

///|
pub extend ColorGlyphPaint with Eq::{not_equal, equal}

///|
pub fn ColorGlyphPaint::get_geometry(
  self : ColorGlyphPaint,
) -> ColorGlyphPaintGeometry {
  self.geometry
}

///|
pub fn ColorGlyphPaint::get_stops(
  self : ColorGlyphPaint,
) -> Array[ColorGlyphPaintStop] {
  copy_color_paint_stops(self.stops)
}

///|
pub fn ColorGlyphPaint::get_clips(
  self : ColorGlyphPaint,
) -> Array[ColorGlyphClip] {
  copy_color_clips(self.clips)
}

///|
pub fn ColorGlyphPaint::get_transform(
  self : ColorGlyphPaint,
) -> ColorGlyphAffine {
  self.transform
}

///|
pub fn ColorGlyphPaint::get_extend(
  self : ColorGlyphPaint,
) -> ColorGlyphPaintExtend {
  self.paint_extend
}

///|
pub fn ColorGlyphPaint::get_paint_format(self : ColorGlyphPaint) -> Int32 {
  self.paint_format
}

///|
/// One ordered COLR v1 paint operation. `Draw` indexes the flattened leaf
/// paints (`ColorGlyph::get_paints`); `Layers` preserves bottom-up layer
/// ordering; `Composite` preserves grouped source/backdrop evaluation.
#derive(Eq, Debug)
pub struct ColorGlyphCompositePaint {
  mode : Int32
  source : Array[ColorGlyphPaintNode]
  backdrop : Array[ColorGlyphPaintNode]
}

///|
pub extend ColorGlyphCompositePaint with Debug::{to_repr}

///|
pub extend ColorGlyphCompositePaint with Eq::{not_equal, equal}

///|
pub fn ColorGlyphCompositePaint::get_mode(
  self : ColorGlyphCompositePaint,
) -> Int32 {
  self.mode
}

///|
pub fn ColorGlyphCompositePaint::get_source(
  self : ColorGlyphCompositePaint,
) -> Array[ColorGlyphPaintNode] {
  copy_color_paint_nodes(self.source)
}

///|
pub fn ColorGlyphCompositePaint::get_backdrop(
  self : ColorGlyphCompositePaint,
) -> Array[ColorGlyphPaintNode] {
  copy_color_paint_nodes(self.backdrop)
}

///|
#derive(Eq, Debug)
pub(all) enum ColorGlyphPaintNode {
  Draw(Int32)
  Layers(Array[ColorGlyphPaintNode])
  Composite(ColorGlyphCompositePaint)
}

///|
pub extend ColorGlyphPaintNode with Debug::{to_repr}

///|
pub extend ColorGlyphPaintNode with Eq::{not_equal, equal}

///|
/// One COLR composite pixel in straight-alpha sRGB RGBA bytes. Compositing
/// helpers consume and return sRGB bytes; linear-light conversion is internal.
#derive(Eq, Debug)
pub struct ColorGlyphCompositePixel {
  red : Byte
  green : Byte
  blue : Byte
  alpha : Byte
}

///|
pub extend ColorGlyphCompositePixel with Debug::{to_repr}

///|
pub extend ColorGlyphCompositePixel with Eq::{not_equal, equal}

///|
pub fn ColorGlyphCompositePixel::get_red(
  self : ColorGlyphCompositePixel,
) -> Byte {
  self.red
}

///|
pub fn ColorGlyphCompositePixel::get_green(
  self : ColorGlyphCompositePixel,
) -> Byte {
  self.green
}

///|
pub fn ColorGlyphCompositePixel::get_blue(
  self : ColorGlyphCompositePixel,
) -> Byte {
  self.blue
}

///|
pub fn ColorGlyphCompositePixel::get_alpha(
  self : ColorGlyphCompositePixel,
) -> Byte {
  self.alpha
}

///|
/// Construct one straight-alpha sRGB pixel for compositing.
pub fn ColorGlyphCompositePixel::new(
  red~ : Byte,
  green~ : Byte,
  blue~ : Byte,
  alpha~ : Byte,
) -> ColorGlyphCompositePixel {
  ({ red, green, blue, alpha, } : ColorGlyphCompositePixel)
}

///|
/// Checked COLR v0 color glyph: a base glyph and its ordered layers.
#derive(Eq, Debug)
pub struct ColorGlyph {
  base_glyph_id : Int32
  layers : Array[ColorGlyphLayer]
  paints : Array[ColorGlyphPaint]
  paint_nodes : Array[ColorGlyphPaintNode]
  is_v1 : Bool
  has_composite : Bool
  clip_box : ColorGlyphClipBox?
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
/// Get the resolved COLR v1 paint leaves in z-order.
pub fn ColorGlyph::get_paints(self : ColorGlyph) -> Array[ColorGlyphPaint] {
  copy_color_paints(self.paints)
}

///|
/// Get the ordered COLR v1 paint operation plan. Layer lists and composite
/// nodes retain their grouping; `Draw` entries index `get_paints()`.
pub fn ColorGlyph::get_paint_nodes(
  self : ColorGlyph,
) -> Array[ColorGlyphPaintNode] {
  copy_color_paint_nodes(self.paint_nodes)
}

///|
/// Return whether this color glyph plan contains a PaintComposite node.
pub fn ColorGlyph::has_color_composites(self : ColorGlyph) -> Bool {
  self.has_composite
}

///|
/// Return whether this glyph resolved from a COLR v1 BaseGlyphList record.
pub fn ColorGlyph::is_paint_glyph(self : ColorGlyph) -> Bool {
  self.is_v1
}

///|
/// Return the matched ClipList ClipBox for this glyph, when present.
pub fn ColorGlyph::get_clip_box(self : ColorGlyph) -> ColorGlyphClipBox? {
  self.clip_box
}

///|
/// One rasterized COLR layer, carrying the coverage mask and the paint color
/// the renderer must composite it with.
#derive(Debug)
pub struct ColorGlyphLayerMask {
  layer : ColorGlyphLayer
  paint : ColorGlyphPaint?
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
/// Return the COLR v1 paint descriptor when this mask came from a paint
/// graph, or None for a COLR v0 solid layer mask.
pub fn ColorGlyphLayerMask::get_paint(
  self : ColorGlyphLayerMask,
) -> ColorGlyphPaint? {
  self.paint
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
priv struct ColrV1BaseGlyphRecord {
  glyph_id : Int32
  paint_offset : Int32
}

///|
#derive(Debug)
priv struct ColrV1ClipRecord {
  start_glyph_id : Int32
  end_glyph_id : Int32
  clip_box_offset : Int32
  clip_box : ColorGlyphClipBox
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
  version : Int32
  base_records : Array[ColrBaseRecord]
  layer_records : Array[ColrLayerRecord]
  v1_base_glyph_list_offset : Int32
  v1_layer_list_offset : Int32
  v1_clip_list_offset : Int32
  v1_base_records : Array[ColrV1BaseGlyphRecord]
  v1_layer_paint_offsets : Array[Int32]
  v1_clip_records : Array[ColrV1ClipRecord]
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
    version: colr_table.version,
    base_records: colr_table.base_records,
    layer_records: colr_table.layer_records,
    v1_base_glyph_list_offset: colr_table.v1_base_glyph_list_offset,
    v1_layer_list_offset: colr_table.v1_layer_list_offset,
    v1_clip_list_offset: colr_table.v1_clip_list_offset,
    v1_base_records: colr_table.v1_base_records,
    v1_layer_paint_offsets: colr_table.v1_layer_paint_offsets,
    v1_clip_records: colr_table.v1_clip_records,
    cpal: cpal_table,
  })
}

///|
priv struct ParsedColr {
  version : Int32
  base_records : Array[ColrBaseRecord]
  layer_records : Array[ColrLayerRecord]
  v1_base_glyph_list_offset : Int32
  v1_layer_list_offset : Int32
  v1_clip_list_offset : Int32
  v1_base_records : Array[ColrV1BaseGlyphRecord]
  v1_layer_paint_offsets : Array[Int32]
  v1_clip_records : Array[ColrV1ClipRecord]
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
  guard version is 0 || version is 1 else {
    return Err(UnsupportedColorTableVersion("COLR", version))
  }
  // A v1 header is 34 bytes. Keep the legacy text-v2 malformed fixture's
  // typed diagnostic stable when a v0-sized table is relabeled as version 1.
  if version is 1 {
    match require_color_bytes(table_length, 0, 34, "COLR") {
      Err(_) => return Err(UnsupportedColorTableVersion("COLR", version))
      Ok(_) => ()
    }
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

  let v1_base_glyph_list_offset = if version is 1 {
    read_u32_be_at(data, base_offset + 14).reinterpret_as_int()
  } else {
    0
  }
  let v1_layer_list_offset = if version is 1 {
    read_u32_be_at(data, base_offset + 18).reinterpret_as_int()
  } else {
    0
  }
  let v1_clip_list_offset = if version is 1 {
    read_u32_be_at(data, base_offset + 22).reinterpret_as_int()
  } else {
    0
  }
  if version is 1 && v1_clip_list_offset != 0 && v1_base_glyph_list_offset == 0 {
    return Err(InvalidColorClipListWithoutBaseGlyphList)
  }
  let v1_base_records = if version is 1 {
    match
      parse_colr_v1_base_glyph_list(
        data, base_offset, table_length, v1_base_glyph_list_offset,
      ) {
      Err(error) => return Err(error)
      Ok(records) => records
    }
  } else {
    []
  }
  let v1_layer_paint_offsets = if version is 1 {
    match
      parse_colr_v1_layer_list(
        data, base_offset, table_length, v1_layer_list_offset,
      ) {
      Err(error) => return Err(error)
      Ok(offsets) => offsets
    }
  } else {
    []
  }
  let v1_clip_records = if version is 1 {
    match
      parse_colr_v1_clip_list(
        data, base_offset, table_length, v1_clip_list_offset,
      ) {
      Err(error) => return Err(error)
      Ok(records) => records
    }
  } else {
    []
  }
  Ok({
    version,
    base_records,
    layer_records,
    v1_base_glyph_list_offset,
    v1_layer_list_offset,
    v1_clip_list_offset,
    v1_base_records,
    v1_layer_paint_offsets,
    v1_clip_records,
  })
}

///|
fn parse_colr_v1_base_glyph_list(
  data : Bytes,
  colr_offset : Int32,
  table_length : Int32,
  list_offset : Int32,
) -> Result[Array[ColrV1BaseGlyphRecord], ColorGlyphError] {
  let records = []
  if list_offset != 0 {
    match require_color_bytes(table_length, list_offset, 4, "COLR") {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
    let list_abs = colr_offset + list_offset
    let count = read_u32_be_at(data, list_abs).reinterpret_as_int()
    guard count >= 0 && count <= (table_length - list_offset - 4) / 6 else {
      return Err(
        ColorTableTooShort("COLR", table_length, list_offset + 4 + count * 6),
      )
    }
    let mut previous_glyph = -1
    for index in 0..<count {
      let pos_rel = list_offset + 4 + index * 6
      let pos = colr_offset + pos_rel
      let glyph_id = read_u16_be_at(data, pos).to_int()
      let paint_offset_rel = read_u32_be_at(data, pos + 2).reinterpret_as_int()
      guard glyph_id > previous_glyph else {
        return Err(UnsortedColorBaseGlyphRecords)
      }
      previous_glyph = glyph_id
      guard paint_offset_rel > 0 &&
        list_offset + paint_offset_rel < table_length else {
        return Err(InvalidColorPaintOffset(paint_offset_rel, table_length))
      }
      let paint_offset = list_offset + paint_offset_rel
      records.push({ glyph_id, paint_offset, })
    }
  }
  Ok(records)
}

///|
fn parse_colr_v1_layer_list(
  data : Bytes,
  colr_offset : Int32,
  table_length : Int32,
  list_offset : Int32,
) -> Result[Array[Int32], ColorGlyphError] {
  let offsets = []
  if list_offset != 0 {
    match require_color_bytes(table_length, list_offset, 4, "COLR") {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
    let list_abs = colr_offset + list_offset
    let count = read_u32_be_at(data, list_abs).reinterpret_as_int()
    guard count >= 0 && count <= (table_length - list_offset - 4) / 4 else {
      return Err(
        ColorTableTooShort("COLR", table_length, list_offset + 4 + count * 4),
      )
    }
    for index in 0..<count {
      let pos = list_abs + 4 + index * 4
      let paint_offset_rel = read_u32_be_at(data, pos).reinterpret_as_int()
      guard paint_offset_rel > 0 &&
        list_offset + paint_offset_rel < table_length else {
        return Err(InvalidColorPaintOffset(paint_offset_rel, table_length))
      }
      offsets.push(list_offset + paint_offset_rel)
    }
  }
  Ok(offsets)
}

///|
fn parse_colr_v1_clip_list(
  data : Bytes,
  colr_offset : Int32,
  table_length : Int32,
  list_offset : Int32,
) -> Result[Array[ColrV1ClipRecord], ColorGlyphError] {
  let records = []
  if list_offset == 0 {
    return Ok(records)
  }
  match require_color_bytes(table_length, list_offset, 5, "COLR") {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let list_abs = colr_offset + list_offset
  let format = data[list_abs].to_int()
  guard format == 1 else { return Err(InvalidColorClipListFormat(format)) }
  let num_clips = read_u32_be_at(data, list_abs + 1).reinterpret_as_int()
  let capacity = (table_length - list_offset - 5) / 7
  guard num_clips >= 0 && num_clips <= capacity else {
    return Err(InvalidColorClipListRecordCount(num_clips, capacity))
  }
  let mut previous_start = -1
  let mut previous_end = -1
  for index in 0..<num_clips {
    let record_rel = list_offset + 5 + index * 7
    let record_abs = colr_offset + record_rel
    let start_glyph_id = read_u16_be_at(data, record_abs).to_int()
    let end_glyph_id = read_u16_be_at(data, record_abs + 2).to_int()
    let clip_box_offset = read_u24_be_at(data, record_abs + 4)
    guard start_glyph_id <= end_glyph_id else {
      return Err(InvalidColorClipRange(start_glyph_id, end_glyph_id))
    }
    if index > 0 {
      guard start_glyph_id >= previous_start else {
        return Err(UnsortedColorClipRecords)
      }
      guard start_glyph_id > previous_end else {
        return Err(OverlappingColorClipRecords(previous_end, start_glyph_id))
      }
    }
    previous_start = start_glyph_id
    previous_end = end_glyph_id
    guard clip_box_offset > 0 && list_offset + clip_box_offset < table_length else {
      return Err(InvalidColorClipBoxOffset(clip_box_offset, table_length))
    }
    let box_rel = list_offset + clip_box_offset
    match require_color_bytes(table_length, box_rel, 1, "COLR") {
      Err(error) => return Err(error)
      Ok(_) => ()
    }
    let box_format = data[colr_offset + box_rel].to_int()
    let clip_box : ColorGlyphClipBox = match box_format {
      1 => {
        match require_color_bytes(table_length, box_rel, 9, "COLR") {
          Err(error) => return Err(error)
          Ok(_) => ()
        }
        let box_abs = colr_offset + box_rel
        let x_min = read_i16_be_at(data, box_abs + 1).to_int()
        let y_min = read_i16_be_at(data, box_abs + 3).to_int()
        let x_max = read_i16_be_at(data, box_abs + 5).to_int()
        let y_max = read_i16_be_at(data, box_abs + 7).to_int()
        guard x_min <= x_max && y_min <= y_max else {
          return Err(InvalidColorClipBoxBounds(x_min, y_min, x_max, y_max))
        }
        { x_min, y_min, x_max, y_max, }
      }
      2 => {
        match require_color_bytes(table_length, box_rel, 13, "COLR") {
          Err(error) => return Err(error)
          Ok(_) => ()
        }
        return Err(UnsupportedColorClipBoxVariation(box_format))
      }
      _ => return Err(InvalidColorClipBoxFormat(box_format))
    }
    records.push({ start_glyph_id, end_glyph_id, clip_box_offset, clip_box, })
  }
  Ok(records)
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

  let colors : Array[FontPaletteColor] = []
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
fn read_u24_be_at(data : Bytes, offset : Int32) -> Int32 {
  (data[offset].to_int() << 16) |
  (data[offset + 1].to_int() << 8) |
  data[offset + 2].to_int()
}

///|
fn read_i32_be_at(data : Bytes, offset : Int32) -> Int32 {
  read_u32_be_at(data, offset).reinterpret_as_int()
}

///|
fn color_alpha_unit(value : Double) -> Double {
  guard value == value else { return 0.0 }
  value.max(0.0).min(1.0)
}

///|
fn resolved_color_alpha(base_alpha : Byte, unit : Double) -> Byte {
  let alpha = color_alpha_unit(unit) * (base_alpha.to_int().to_double() / 255.0)
  (alpha * 255.0).round().max(0.0).min(255.0).to_int().to_byte()
}

///|
fn resolve_color_paint_stop(
  table : ColorTable,
  palette_index : Int32,
  alpha_unit : Double,
  offset : Double,
) -> Result[ColorGlyphPaintStop, ColorGlyphError] {
  if palette_index is 0xFFFF {
    let foreground_color : FontPaletteColor = {
      red: 0,
      green: 0,
      blue: 0,
      alpha: 255,
    }
    Ok({
      offset,
      palette_index,
      alpha: resolved_color_alpha(b"\xff"[0], alpha_unit),
      color: foreground_color,
      uses_foreground: true,
    })
  } else {
    let cpal = match table.cpal {
      Some(cpal) => cpal
      None => return Err(MissingColorPalette)
    }
    guard palette_index >= 0 && palette_index < cpal.palette_entries else {
      return Err(InvalidColorPaletteIndex(palette_index, cpal.palette_entries))
    }
    let color = cpal_color(cpal, 0, palette_index)
    Ok({
      offset,
      palette_index,
      alpha: resolved_color_alpha(color.alpha, alpha_unit),
      color,
      uses_foreground: false,
    })
  }
}

///|
fn sort_color_paint_stops(stops : Array[ColorGlyphPaintStop]) -> Unit {
  let mut index = 1
  while index < stops.length() {
    let value = stops[index]
    let mut slot = index
    while slot > 0 && stops[slot - 1].offset > value.offset {
      stops[slot] = stops[slot - 1]
      slot = slot - 1
    }
    stops[slot] = value
    index = index + 1
  }
}

///|
fn parse_color_line(
  data : Bytes,
  table : ColorTable,
  colr_offset : Int32,
  table_length : Int32,
  paint_offset : Int32,
  color_line_rel : Int32,
) -> Result[
  (Array[ColorGlyphPaintStop], ColorGlyphPaintExtend),
  ColorGlyphError,
] {
  guard color_line_rel > 0 && paint_offset + color_line_rel < table_length else {
    return Err(InvalidColorPaintOffset(color_line_rel, table_length))
  }
  let line_abs = paint_offset + color_line_rel
  match require_color_bytes(table_length, line_abs, 3, "COLR") {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let line_pos = colr_offset + line_abs
  let paint_extend = match data[line_pos].to_int() {
    1 => Repeat
    2 => Reflect
    _ => Pad
  }
  let num_stops = read_u16_be_at(data, line_pos + 1).to_int()
  match require_color_bytes(table_length, line_abs, 3 + num_stops * 6, "COLR") {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let stops = []
  for index in 0..<num_stops {
    let pos = line_pos + 3 + index * 6
    let raw_offset = read_i16_be_at(data, pos).to_double() / 16384.0
    let offset = raw_offset.max(0.0).min(1.0)
    let palette_index = read_u16_be_at(data, pos + 2).to_int()
    let alpha_unit = read_i16_be_at(data, pos + 4).to_double() / 16384.0
    match resolve_color_paint_stop(table, palette_index, alpha_unit, offset) {
      Err(error) => return Err(error)
      Ok(stop) => stops.push(stop)
    }
  }
  sort_color_paint_stops(stops)
  Ok((stops, paint_extend))
}

///|
fn copy_color_clips(clips : Array[ColorGlyphClip]) -> Array[ColorGlyphClip] {
  let copied = []
  for clip in clips {
    copied.push(clip)
  }
  copied
}

///|
fn copy_color_paint_stops(
  stops : Array[ColorGlyphPaintStop],
) -> Array[ColorGlyphPaintStop] {
  let copied = []
  for stop in stops {
    copied.push(stop)
  }
  copied
}

///|
fn copy_color_paints(paints : Array[ColorGlyphPaint]) -> Array[ColorGlyphPaint] {
  let copied = []
  for paint in paints {
    copied.push({
      geometry: paint.geometry,
      stops: copy_color_paint_stops(paint.stops),
      clips: copy_color_clips(paint.clips),
      transform: paint.transform,
      paint_extend: paint.paint_extend,
      paint_format: paint.paint_format,
    })
  }
  copied
}

///|
fn copy_color_paint_nodes(
  nodes : Array[ColorGlyphPaintNode],
) -> Array[ColorGlyphPaintNode] {
  let copied = []
  for node in nodes {
    match node {
      Draw(index) => copied.push(Draw(index))
      Layers(children) => copied.push(Layers(copy_color_paint_nodes(children)))
      Composite(composite) =>
        copied.push(
          Composite({
            mode: composite.mode,
            source: copy_color_paint_nodes(composite.source),
            backdrop: copy_color_paint_nodes(composite.backdrop),
          }),
        )
    }
  }
  copied
}

///|
fn color_paint_nodes_have_composite(nodes : Array[ColorGlyphPaintNode]) -> Bool {
  for node in nodes {
    match node {
      Draw(_) => ()
      Layers(children) =>
        if color_paint_nodes_have_composite(children) {
          return true
        }
      Composite(_) => return true
    }
  }
  false
}

///|
fn composite_unit(value : Double) -> Double {
  guard value == value else { return 0.0 }
  value.max(0.0).min(1.0)
}

///|
fn composite_srgb_byte_unit(value : Byte) -> Double {
  value.to_int().to_double() / 255.0
}

///|
fn composite_srgb_to_linear(value : Byte) -> Double {
  let encoded = composite_unit(composite_srgb_byte_unit(value))
  if encoded <= 0.04045 {
    encoded / 12.92
  } else {
    @math.pow((encoded + 0.055) / 1.055, 2.4)
  }
}

///|
fn composite_linear_to_srgb_unit(value : Double) -> Double {
  let linear = composite_unit(value)
  if linear <= 0.0031308 {
    composite_unit(12.92 * linear)
  } else {
    composite_unit(1.055 * @math.pow(linear, 1.0 / 2.4) - 0.055)
  }
}

///|
fn composite_unit_to_byte(value : Double) -> Byte {
  let quantized = composite_unit(value) * 255.0 + 0.5
  composite_clamp_byte(@math.floor(quantized).to_int())
}

///|
fn composite_clamp_byte(value : Int32) -> Byte {
  value.max(0).min(255).to_byte()
}

///|
fn composite_transparent_pixel() -> ColorGlyphCompositePixel {
  { red: 0, green: 0, blue: 0, alpha: 0, }
}

///|
fn composite_porter_duff_pixel(
  mode : Int32,
  backdrop : ColorGlyphCompositePixel,
  source : ColorGlyphCompositePixel,
) -> ColorGlyphCompositePixel {
  let source_alpha = composite_unit(composite_srgb_byte_unit(source.alpha))
  let backdrop_alpha = composite_unit(composite_srgb_byte_unit(backdrop.alpha))
  let source_factor = match mode {
    0 | 2 | 6 | 8 => 0.0
    1 | 3 | 12 => 1.0
    5 | 9 => backdrop_alpha
    4 | 7 | 10 | 11 => 1.0 - backdrop_alpha
    _ => 0.0
  }
  let backdrop_factor = match mode {
    0 | 1 | 5 | 7 => 0.0
    2 | 4 | 12 => 1.0
    6 | 10 => source_alpha
    3 | 8 | 9 | 11 => 1.0 - source_alpha
    _ => 0.0
  }
  let out_alpha = composite_unit(
    source_alpha * source_factor + backdrop_alpha * backdrop_factor,
  )
  guard out_alpha > 0.0 else { return composite_transparent_pixel() }

  let source_red = composite_srgb_to_linear(source.red)
  let source_green = composite_srgb_to_linear(source.green)
  let source_blue = composite_srgb_to_linear(source.blue)
  let backdrop_red = composite_srgb_to_linear(backdrop.red)
  let backdrop_green = composite_srgb_to_linear(backdrop.green)
  let backdrop_blue = composite_srgb_to_linear(backdrop.blue)

  // For COMPOSITE_PLUS (12) both factors are one and the premultiplied sum is
  // clamped to [0, 1] before un-premultiplying by the clamped alpha sum.
  let premultiplied_red = composite_unit(
    source_alpha * source_factor * source_red +
    backdrop_alpha * backdrop_factor * backdrop_red,
  )
  let premultiplied_green = composite_unit(
    source_alpha * source_factor * source_green +
    backdrop_alpha * backdrop_factor * backdrop_green,
  )
  let premultiplied_blue = composite_unit(
    source_alpha * source_factor * source_blue +
    backdrop_alpha * backdrop_factor * backdrop_blue,
  )
  let alpha_byte = composite_unit_to_byte(out_alpha)
  guard alpha_byte.to_int() > 0 else { return composite_transparent_pixel() }
  {
    red: composite_unit_to_byte(
      composite_linear_to_srgb_unit(premultiplied_red / out_alpha),
    ),
    green: composite_unit_to_byte(
      composite_linear_to_srgb_unit(premultiplied_green / out_alpha),
    ),
    blue: composite_unit_to_byte(
      composite_linear_to_srgb_unit(premultiplied_blue / out_alpha),
    ),
    alpha: alpha_byte,
  }
}

///|
/// Composite one straight-alpha sRGB source pixel into a backdrop pixel using
/// the bounded COLR v1 Porter-Duff mode set 0..12.
///
/// Channels are converted with the inverse sRGB transfer function to
/// linear-light RGB, premultiplied by coverage alpha, combined with the
/// mode's Porter-Duff factors, clamped to [0, 1], un-premultiplied, converted
/// back through the sRGB transfer function, and rounded half-up to bytes.
/// NaN inputs or intermediates yield zero; fully transparent output is
/// canonical transparent black. Modes 13..27 return a typed unsupported
/// error; unrecognized values outside 0..27 act as COMPOSITE_CLEAR per the
/// OpenType rule.
pub fn composite_color_glyph_pixel(
  mode : Int32,
  backdrop : ColorGlyphCompositePixel,
  source : ColorGlyphCompositePixel,
) -> Result[ColorGlyphCompositePixel, ColorGlyphError] {
  guard mode >= 13 && mode <= 27 else {
    let normalized = if mode >= 0 && mode <= 27 { mode } else { 0 }
    Ok(composite_porter_duff_pixel(normalized, backdrop, source))
  }
  Err(UnsupportedColorCompositeMode(mode))
}

///|
priv struct ColrPaintPath {
  offsets : Array[Int32]
  glyphs : Array[Int32]
}

///|
fn colr_paint_path() -> ColrPaintPath {
  { offsets: [], glyphs: [], }
}

///|
fn color_paint_path_with(
  path : ColrPaintPath,
  paint_offset : Int32,
) -> ColrPaintPath {
  let next = []
  for entry in path.offsets {
    next.push(entry)
  }
  next.push(paint_offset)
  let glyphs = []
  for entry in path.glyphs {
    glyphs.push(entry)
  }
  { offsets: next, glyphs, }
}

///|
fn color_paint_glyph_path_with(
  path : ColrPaintPath,
  glyph_id : Int32,
) -> ColrPaintPath {
  let offsets = []
  for entry in path.offsets {
    offsets.push(entry)
  }
  let glyphs = []
  for entry in path.glyphs {
    glyphs.push(entry)
  }
  glyphs.push(glyph_id)
  { offsets, glyphs, }
}

///|
priv struct ColrPaintContext {
  data : Bytes
  table : ColorTable
  font : Font
  colr_offset : Int32
  table_length : Int32
}

///|
fn traverse_colr_paint(
  ctx : ColrPaintContext,
  paint_offset : Int32,
  transform : ColorGlyphAffine,
  clips : Array[ColorGlyphClip],
  depth : Int32,
  path : ColrPaintPath,
  out : Array[ColorGlyphPaint],
) -> Result[Array[ColorGlyphPaintNode], ColorGlyphError] {
  guard depth < 32 else { return Err(ColorPaintDepthExceeded(depth)) }
  guard paint_offset > 0 && paint_offset < ctx.table_length else {
    return Err(InvalidColorPaintOffset(paint_offset, ctx.table_length))
  }
  guard !path.offsets.contains(paint_offset) else {
    return Err(ColorPaintCycle(paint_offset))
  }
  match require_color_bytes(ctx.table_length, paint_offset, 1, "COLR") {
    Err(error) => return Err(error)
    Ok(_) => ()
  }
  let pos = ctx.colr_offset + paint_offset
  let format = ctx.data[pos].to_int()
  let next_path = color_paint_path_with(path, paint_offset)

  match format {
    1 => {
      // PaintColrLayers: layer indices select paint offsets from LayerList.
      match require_color_bytes(ctx.table_length, paint_offset, 6, "COLR") {
        Err(error) => return Err(error)
        Ok(_) => ()
      }
      let num_layers = ctx.data[pos + 1].to_int()
      let first_layer_index = read_u32_be_at(ctx.data, pos + 2).reinterpret_as_int()
      guard first_layer_index >= 0 &&
        num_layers >= 0 &&
        first_layer_index + num_layers <=
        ctx.table.v1_layer_paint_offsets.length() else {
        return Err(
          InvalidColorLayerRange(
            first_layer_index,
            num_layers,
            ctx.table.v1_layer_paint_offsets.length(),
          ),
        )
      }
      let children = []
      for index in first_layer_index..<(first_layer_index + num_layers) {
        let child_offset = ctx.table.v1_layer_paint_offsets[index]
        match
          traverse_colr_paint(
            ctx,
            child_offset,
            transform,
            copy_color_clips(clips),
            depth + 1,
            next_path,
            out,
          ) {
          Err(error) => return Err(error)
          Ok(child_nodes) =>
            for node in child_nodes {
              children.push(node)
            }
        }
      }
      return Ok([Layers(children)])
    }
    2 => {
      // PaintSolid: palette index plus F2DOT14 alpha.
      match require_color_bytes(ctx.table_length, paint_offset, 5, "COLR") {
        Err(error) => return Err(error)
        Ok(_) => ()
      }
      let palette_index = read_u16_be_at(ctx.data, pos + 1).to_int()
      let alpha_unit = read_i16_be_at(ctx.data, pos + 3).to_double() / 16384.0
      let stop = match
        resolve_color_paint_stop(ctx.table, palette_index, alpha_unit, 0.0) {
        Err(error) => return Err(error)
        Ok(stop) => stop
      }
      out.push({
        geometry: Solid,
        stops: [stop],
        clips: copy_color_clips(clips),
        transform,
        paint_extend: Pad,
        paint_format: format,
      })
      return Ok([Draw(out.length() - 1)])
    }
    4 => {
      // PaintLinearGradient: p0->p1 define the color line; p2 is retained as
      // metadata but not consumed by the bounded renderer path.
      match require_color_bytes(ctx.table_length, paint_offset, 16, "COLR") {
        Err(error) => return Err(error)
        Ok(_) => ()
      }
      let color_line_rel = read_u24_be_at(ctx.data, pos + 1)
      let (stops, paint_extend) = match
        parse_color_line(
          ctx.data,
          ctx.table,
          ctx.colr_offset,
          ctx.table_length,
          paint_offset,
          color_line_rel,
        ) {
        Err(error) => return Err(error)
        Ok(result) => result
      }
      out.push({
        geometry: LinearGradient({
          x0: read_i16_be_at(ctx.data, pos + 4).to_double(),
          y0: read_i16_be_at(ctx.data, pos + 6).to_double(),
          x1: read_i16_be_at(ctx.data, pos + 8).to_double(),
          y1: read_i16_be_at(ctx.data, pos + 10).to_double(),
          x2: read_i16_be_at(ctx.data, pos + 12).to_double(),
          y2: read_i16_be_at(ctx.data, pos + 14).to_double(),
        }),
        stops,
        clips: copy_color_clips(clips),
        transform,
        paint_extend,
        paint_format: format,
      })
      return Ok([Draw(out.length() - 1)])
    }
    6 => {
      // PaintRadialGradient records both circles; rendering consumes the
      // interpolated two-circle family, so the inner circle is not dropped.
      match require_color_bytes(ctx.table_length, paint_offset, 16, "COLR") {
        Err(error) => return Err(error)
        Ok(_) => ()
      }
      let color_line_rel = read_u24_be_at(ctx.data, pos + 1)
      let (stops, paint_extend) = match
        parse_color_line(
          ctx.data,
          ctx.table,
          ctx.colr_offset,
          ctx.table_length,
          paint_offset,
          color_line_rel,
        ) {
        Err(error) => return Err(error)
        Ok(result) => result
      }
      out.push({
        geometry: RadialGradient({
          x0: read_i16_be_at(ctx.data, pos + 4).to_double(),
          y0: read_i16_be_at(ctx.data, pos + 6).to_double(),
          radius0: read_u16_be_at(ctx.data, pos + 8).to_double(),
          x1: read_i16_be_at(ctx.data, pos + 10).to_double(),
          y1: read_i16_be_at(ctx.data, pos + 12).to_double(),
          radius1: read_u16_be_at(ctx.data, pos + 14).to_double(),
        }),
        stops,
        clips: copy_color_clips(clips),
        transform,
        paint_extend,
        paint_format: format,
      })
      return Ok([Draw(out.length() - 1)])
    }
    8 => {
      // PaintSweepGradient: biased F2DOT14 angles become CCW degrees.
      match require_color_bytes(ctx.table_length, paint_offset, 12, "COLR") {
        Err(error) => return Err(error)
        Ok(_) => ()
      }
      let color_line_rel = read_u24_be_at(ctx.data, pos + 1)
      let (stops, paint_extend) = match
        parse_color_line(
          ctx.data,
          ctx.table,
          ctx.colr_offset,
          ctx.table_length,
          paint_offset,
          color_line_rel,
        ) {
        Err(error) => return Err(error)
        Ok(result) => result
      }
      let start_angle = (
          read_i16_be_at(ctx.data, pos + 8).to_double() / 16384.0 + 1.0
        ) *
        180.0
      let end_angle = (
          read_i16_be_at(ctx.data, pos + 10).to_double() / 16384.0 + 1.0
        ) *
        180.0
      out.push({
        geometry: SweepGradient({
          center_x: read_i16_be_at(ctx.data, pos + 4).to_double(),
          center_y: read_i16_be_at(ctx.data, pos + 6).to_double(),
          start_angle,
          end_angle,
        }),
        stops,
        clips: copy_color_clips(clips),
        transform,
        paint_extend,
        paint_format: format,
      })
      return Ok([Draw(out.length() - 1)])
    }
    10 => {
      // PaintGlyph: outline clip at the current transform, then descend.
      match require_color_bytes(ctx.table_length, paint_offset, 6, "COLR") {
        Err(error) => return Err(error)
        Ok(_) => ()
      }
      let child_rel = read_u24_be_at(ctx.data, pos + 1)
      let glyph_id = read_u16_be_at(ctx.data, pos + 4).to_int()
      guard glyph_id >= 0 && glyph_id < ctx.font.glyph_count else {
        return Err(InvalidColorPaintGlyphId(glyph_id))
      }
      let child_offset = paint_offset + child_rel
      let next_clips = copy_color_clips(clips)
      next_clips.push({ glyph_id, transform, })
      match
        traverse_colr_paint(
          ctx,
          child_offset,
          transform,
          next_clips,
          depth + 1,
          next_path,
          out,
        ) {
        Err(error) => return Err(error)
        Ok(child_nodes) => return Ok(child_nodes)
      }
    }
    11 => {
      // PaintColrGlyph: uint8 format, then uint16 glyphID with no reserved
      // byte. Resolve the target through BaseGlyphPaintRecord and traverse its
      // root under the current transform and clip stack. Layout metrics still
      // come from the outer base glyph, never from the referenced component.
      match require_color_bytes(ctx.table_length, paint_offset, 3, "COLR") {
        Err(error) => return Err(error)
        Ok(_) => ()
      }
      let glyph_id = read_u16_be_at(ctx.data, pos + 1).to_int()
      guard glyph_id >= 0 && glyph_id < ctx.font.glyph_count else {
        return Err(InvalidColorPaintGlyphId(glyph_id))
      }
      guard !path.glyphs.contains(glyph_id) else {
        return Err(ColorPaintGlyphCycle(glyph_id))
      }
      let mut target_record : ColrV1BaseGlyphRecord? = None
      for record in ctx.table.v1_base_records {
        if record.glyph_id == glyph_id {
          target_record = Some(record)
          break
        }
      }
      let target = match target_record {
        Some(record) => record
        None => return Err(MissingColorPaintGlyphRecord(glyph_id))
      }
      let glyph_path = color_paint_glyph_path_with(next_path, glyph_id)
      match
        traverse_colr_paint(
          ctx,
          target.paint_offset,
          transform,
          copy_color_clips(clips),
          depth + 1,
          glyph_path,
          out,
        ) {
        Err(error) => return Err(error)
        Ok(child_nodes) => return Ok(child_nodes)
      }
    }
    12 => {
      // PaintTransform: Affine2x3 is fixed 16.16 and composes with ancestors.
      match require_color_bytes(ctx.table_length, paint_offset, 7, "COLR") {
        Err(error) => return Err(error)
        Ok(_) => ()
      }
      let child_rel = read_u24_be_at(ctx.data, pos + 1)
      let transform_rel = read_u24_be_at(ctx.data, pos + 4)
      guard child_rel > 0 &&
        transform_rel > 0 &&
        paint_offset + transform_rel < ctx.table_length else {
        return Err(InvalidColorPaintOffset(transform_rel, ctx.table_length))
      }
      let transform_abs = paint_offset + transform_rel
      match require_color_bytes(ctx.table_length, transform_abs, 24, "COLR") {
        Err(error) => return Err(error)
        Ok(_) => ()
      }
      let affine_pos = ctx.colr_offset + transform_abs
      let child_affine : ColorGlyphAffine = {
        xx: read_i32_be_at(ctx.data, affine_pos).to_double() / 65536.0,
        yx: read_i32_be_at(ctx.data, affine_pos + 4).to_double() / 65536.0,
        xy: read_i32_be_at(ctx.data, affine_pos + 8).to_double() / 65536.0,
        yy: read_i32_be_at(ctx.data, affine_pos + 12).to_double() / 65536.0,
        dx: read_i32_be_at(ctx.data, affine_pos + 16).to_double() / 65536.0,
        dy: read_i32_be_at(ctx.data, affine_pos + 20).to_double() / 65536.0,
      }
      let composed = color_affine_multiply(transform, child_affine)
      match
        traverse_colr_paint(
          ctx,
          paint_offset + child_rel,
          composed,
          copy_color_clips(clips),
          depth + 1,
          next_path,
          out,
        ) {
        Err(error) => return Err(error)
        Ok(child_nodes) => return Ok(child_nodes)
      }
    }
    32 => {
      // PaintComposite: format, Offset24 source, uint8 mode, Offset24
      // backdrop. Offsets are relative to the start of this paint table.
      match require_color_bytes(ctx.table_length, paint_offset, 8, "COLR") {
        Err(error) => return Err(error)
        Ok(_) => ()
      }
      let source_rel = read_u24_be_at(ctx.data, pos + 1)
      let mode = ctx.data[pos + 4].to_int()
      let backdrop_rel = read_u24_be_at(ctx.data, pos + 5)
      guard source_rel > 0 &&
        backdrop_rel > 0 &&
        paint_offset + source_rel < ctx.table_length &&
        paint_offset + backdrop_rel < ctx.table_length else {
        let invalid_rel = if source_rel <= 0 {
          source_rel
        } else {
          backdrop_rel
        }
        return Err(InvalidColorPaintOffset(invalid_rel, ctx.table_length))
      }
      guard !(mode >= 13 && mode <= 27) else {
        return Err(UnsupportedColorCompositeMode(mode))
      }
      // Unrecognized numeric modes outside the enum act as COMPOSITE_CLEAR.
      let normalized_mode = if mode >= 0 && mode <= 27 { mode } else { 0 }
      let source_offset = paint_offset + source_rel
      let backdrop_offset = paint_offset + backdrop_rel
      // Backdrop is evaluated before source, and both subgraphs share the
      // inherited transform and clip stack.
      let backdrop_nodes = match
        traverse_colr_paint(
          ctx,
          backdrop_offset,
          transform,
          copy_color_clips(clips),
          depth + 1,
          next_path,
          out,
        ) {
        Err(error) => return Err(error)
        Ok(nodes) => nodes
      }
      let source_nodes = match
        traverse_colr_paint(
          ctx,
          source_offset,
          transform,
          copy_color_clips(clips),
          depth + 1,
          next_path,
          out,
        ) {
        Err(error) => return Err(error)
        Ok(nodes) => nodes
      }
      return Ok([
        Composite({
          mode: normalized_mode,
          source: source_nodes,
          backdrop: backdrop_nodes,
        }),
      ])
    }
    _ => return Err(UnsupportedColorPaintFormat(format))
  }
}

///|
fn Font::resolve_colr_v1_glyph_result(
  self : Font,
  glyph_id : Int32,
  table : ColorTable,
) -> Result[ColorGlyph, ColorGlyphError] {
  let mut base_record : ColrV1BaseGlyphRecord? = None
  for record in table.v1_base_records {
    if record.glyph_id == glyph_id {
      base_record = Some(record)
      break
    }
  }
  let base = match base_record {
    Some(record) => record
    None => return Err(ColorGlyphMissing(glyph_id))
  }
  guard base.glyph_id >= 0 && base.glyph_id < self.glyph_count else {
    return Err(InvalidColorGlyphId(base.glyph_id))
  }
  let colr = match self.colr {
    Some(table) => table
    None => return Err(ColorTableMissing("COLR"))
  }
  let ctx : ColrPaintContext = {
    data: self.data,
    table,
    font: self,
    colr_offset: colr.offset.reinterpret_as_int(),
    table_length: colr.length.reinterpret_as_int(),
  }
  let paints = []
  let root_path = color_paint_glyph_path_with(colr_paint_path(), glyph_id)
  let paint_nodes = match
    traverse_colr_paint(
      ctx,
      base.paint_offset,
      color_affine_identity(),
      [],
      0,
      root_path,
      paints,
    ) {
    Err(error) => return Err(error)
    Ok(nodes) => nodes
  }
  let has_composite = color_paint_nodes_have_composite(paint_nodes)
  let clip_box = find_color_clip_box(table, glyph_id)
  Ok({
    base_glyph_id: glyph_id,
    layers: [],
    paints,
    paint_nodes,
    is_v1: true,
    has_composite,
    clip_box,
  })
}

///|
fn find_color_clip_box(
  table : ColorTable,
  glyph_id : Int32,
) -> ColorGlyphClipBox? {
  for record in table.v1_clip_records {
    if glyph_id >= record.start_glyph_id && glyph_id <= record.end_glyph_id {
      return Some(record.clip_box)
    }
  }
  None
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
  if table.version is 1 {
    let mut has_v1_record = false
    for record in table.v1_base_records {
      if record.glyph_id == glyph_id {
        has_v1_record = true
        break
      }
    }
    if has_v1_record {
      return match self.resolve_colr_v1_glyph_result(glyph_id, table) {
        Err(error) => Err(error)
        Ok(glyph) => Ok(glyph)
      }
    }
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
      let foreground_color : FontPaletteColor = {
        red: 0,
        green: 0,
        blue: 0,
        alpha: 255,
      }
      (foreground_color, true)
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
  Ok({
    base_glyph_id: glyph_id,
    layers,
    paints: [],
    paint_nodes: [],
    is_v1: false,
    has_composite: false,
    clip_box: None,
  })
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
    Ok(table) =>
      !table.base_records.is_empty() || !table.v1_base_records.is_empty()
    Err(_) => false
  }
}

///|
fn Font::has_valid_color_glyph(self : Font) -> Bool {
  match self.get_color_table() {
    Ok(table) => {
      for record in table.v1_base_records {
        match self.get_color_glyph_result(record.glyph_id) {
          Ok(_) => return true
          Err(_) => ()
        }
      }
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
    Ok(table) => {
      let mut count = table.base_records.length()
      for v1_record in table.v1_base_records {
        let mut legacy_duplicate = false
        for legacy_record in table.base_records {
          if legacy_record.glyph_id == v1_record.glyph_id {
            legacy_duplicate = true
            break
          }
        }
        if !legacy_duplicate {
          count = count + 1
        }
      }
      count
    }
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
fn copy_mask_pixels(src : FixedArray[Byte]) -> FixedArray[Byte] {
  let dst = FixedArray::make(src.length(), b"\x00"[0])
  for index in 0..<src.length() {
    dst[index] = src[index]
  }
  dst
}

///|
fn color_affine_point(
  affine : ColorGlyphAffine,
  x : Double,
  y : Double,
) -> (Double, Double) {
  (
    affine.xx * x + affine.xy * y + affine.dx,
    affine.yx * x + affine.yy * y + affine.dy,
  )
}

///|
fn glyph_transformed_device_bounds(
  font : Font,
  glyph_id : Int32,
  affine : ColorGlyphAffine,
  origin_x : Double,
  baseline_y : Double,
  scale : Double,
) -> (Double, Double, Double, Double)? {
  match font.get_glyph(glyph_id) {
    Simple(simple) =>
      if simple.contours.length() == 0 {
        None
      } else {
        let mut min_x = 1.0e30
        let mut min_y = 1.0e30
        let mut max_x = -1.0e30
        let mut max_y = -1.0e30
        let mut has_point = false
        for contour in simple.contours {
          for point in contour.points {
            let (design_x, design_y) = color_affine_point(
              affine,
              point.x.to_double(),
              point.y.to_double(),
            )
            let device_x = origin_x + design_x * scale
            let device_y = baseline_y - design_y * scale
            min_x = min_x.min(device_x)
            min_y = min_y.min(device_y)
            max_x = max_x.max(device_x)
            max_y = max_y.max(device_y)
            has_point = true
          }
        }
        if has_point {
          Some((min_x, min_y, max_x, max_y))
        } else {
          None
        }
      }
    _ => None
  }
}

///|
fn clip_box_device_bounds(
  box : ColorGlyphClipBox,
  origin_x : Double,
  baseline_y : Double,
  scale : Double,
) -> (Double, Double, Double, Double) {
  let x_a = origin_x + box.x_min.to_double() * scale
  let x_b = origin_x + box.x_max.to_double() * scale
  let y_a = baseline_y - box.y_max.to_double() * scale
  let y_b = baseline_y - box.y_min.to_double() * scale
  (x_a.min(x_b), y_a.min(y_b), x_a.max(x_b), y_a.max(y_b))
}

///|
fn intersect_clip_mask(
  combined : FixedArray[Byte]?,
  part : FixedArray[Byte],
) -> FixedArray[Byte] {
  match combined {
    None => copy_mask_pixels(part)
    Some(current) => {
      for index in 0..<current.length() {
        if part[index].to_int() < current[index].to_int() {
          current[index] = part[index]
        }
      }
      current
    }
  }
}

///|
fn placeholder_color_layer(paint : ColorGlyphPaint) -> ColorGlyphLayer {
  let mut glyph_id = 0
  if paint.clips.length() > 0 {
    glyph_id = paint.clips[0].glyph_id
  }
  let mut palette_index = 0
  let mut alpha = b"\x00"[0]
  let mut color : FontPaletteColor = { red: 0, green: 0, blue: 0, alpha: 0, }
  let mut uses_foreground = false
  if paint.stops.length() > 0 {
    let stop = paint.stops[0]
    palette_index = stop.palette_index
    alpha = stop.alpha
    color = stop.color
    uses_foreground = stop.uses_foreground
  }
  { glyph_id, palette_index, alpha, color, uses_foreground, }
}

///|
fn render_colr_v1_paint_masks(
  font : Font,
  glyph : ColorGlyph,
  origin_x : Double,
  baseline_y : Double,
  scale : Double,
) -> Array[ColorGlyphLayerMask] {
  let masks = []
  for paint in glyph.paints {
    let has_clip_box = match glyph.clip_box {
      Some(_) => true
      None => false
    }
    guard paint.clips.length() > 0 || has_clip_box else { continue }
    let mut min_x = 0.0
    let mut min_y = 0.0
    let mut max_x = 0.0
    let mut max_y = 0.0
    let mut has_bounds = false
    for clip in paint.clips {
      match
        glyph_transformed_device_bounds(
          font,
          clip.glyph_id,
          clip.transform,
          origin_x,
          baseline_y,
          scale,
        ) {
        Some((x0, y0, x1, y1)) =>
          if !has_bounds {
            min_x = x0
            max_x = x1
            min_y = y0
            max_y = y1
            has_bounds = true
          } else {
            min_x = min_x.min(x0)
            min_y = min_y.min(y0)
            max_x = max_x.max(x1)
            max_y = max_y.max(y1)
          }
        None => ()
      }
    }
    match glyph.clip_box {
      Some(box) => {
        let (x0, y0, x1, y1) = clip_box_device_bounds(
          box, origin_x, baseline_y, scale,
        )
        if !has_bounds {
          min_x = x0
          min_y = y0
          max_x = x1
          max_y = y1
          has_bounds = true
        } else {
          min_x = min_x.min(x0)
          min_y = min_y.min(y0)
          max_x = max_x.max(x1)
          max_y = max_y.max(y1)
        }
      }
      None => ()
    }
    guard has_bounds else { continue }
    let left = floor_to_int(min_x) - 1
    let top = floor_to_int(min_y) - 1
    let width = ceil_to_int(max_x) + 1 - left
    let height = ceil_to_int(max_y) + 1 - top
    guard width > 0 && height > 0 && width <= 16384 && height <= 4096 else {
      continue
    }

    let mut combined : FixedArray[Byte]? = None
    for clip in paint.clips {
      let rasterizer = Rasterizer::new(width, height)
      match font.get_glyph(clip.glyph_id) {
        Simple(simple) =>
          if simple.contours.length() > 0 {
            rasterizer.rasterize_glyph_transformed(
              simple,
              clip.transform,
              origin_x - left.to_double(),
              baseline_y - top.to_double(),
              scale,
            )
          }
        _ => ()
      }
      combined = Some(intersect_clip_mask(combined, rasterizer.get_pixels()))
    }
    match glyph.clip_box {
      Some(box) => {
        let (x0, y0, x1, y1) = clip_box_device_bounds(
          box, origin_x, baseline_y, scale,
        )
        let rasterizer = Rasterizer::new(width, height)
        rasterizer.rasterize_clip_rect(
          x0 - left.to_double(),
          y0 - top.to_double(),
          x1 - left.to_double(),
          y1 - top.to_double(),
        )
        combined = Some(intersect_clip_mask(combined, rasterizer.get_pixels()))
      }
      None => ()
    }
    let pixels = match combined {
      Some(pixels) => pixels
      None => FixedArray::make(width * height, b"\x00"[0])
    }
    masks.push({
      layer: placeholder_color_layer(paint),
      paint: Some(paint),
      mask: CoverageMask::new_at(width, height, pixels, left, top),
    })
  }
  masks
}

///|
/// Rasterize all COLR layers of one glyph into a common tight pixel box.
///
/// `origin_x` and `baseline_y` are device-space coordinates. Each returned
/// mask carries a device-space offset box. COLR v0 masks carry a solid palette
/// layer; COLR v1 masks carry a resolved paint leaf (solid or gradient,
/// accumulated clips, transform, and extend mode). A malformed color glyph
/// returns a typed error; callers must keep the ordinary monochrome coverage
/// path as fallback.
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
  if glyph.is_paint_glyph() {
    return Ok(
      render_colr_v1_paint_masks(font, glyph, origin_x, baseline_y, scale),
    )
  }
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
    masks.push({ layer, paint: None, mask: rasterizer.to_mask_at(left, top), })
  }
  Ok(masks)
}
