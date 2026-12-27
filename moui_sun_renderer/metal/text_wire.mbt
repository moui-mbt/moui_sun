///|
/// Backend-neutral wire lowering for the single-atlas `DrawText` path.
/// The Vulkan text proof builds exactly one glyph atlas page from the
/// caller-supplied text engine and lowers visual commands plus a single
/// `DrawText` run through the same geometry walk Metal uses, so placement
/// (align, baseline, bearing), rect clip scissor, affine transform and
/// vertex opacity resolve identically on every backend; only the native
/// texture upload differs. The caller gates the frame first: a run whose
/// layout or any glyph fails to resolve reports `lowered=false` and the
/// frame stays on the one-shot CPU fallback instead of drawing a partial
/// glyph set. Color (RGBA) glyphs, a second atlas page, layers and filters
/// are outside this path and are rejected by the Vulkan gate before lowering.
pub struct SunTextWireGeometry {
  vertices : Bytes
  items : Bytes
  shapes : Bytes
  layers : Bytes
  /// RGBA8 coverage page bytes: `atlas_width * atlas_height * 4`.
  atlas : Bytes
  atlas_width : Int32
  atlas_height : Int32
  /// True only when the single `DrawText` run lowered completely: layout
  /// resolved, every glyph rasterized, packed on page 0, and at least one
  /// pipeline-1 item was emitted.
  lowered : Bool
}

///|
/// The visual wire bytes of a lowered text frame, for backends whose native
/// draw consumes the shared vertex/item/shape/layer buffers plus one
/// texture. The atlas travels separately through `SunTextWireGeometry`.
pub fn SunTextWireGeometry::visual_wire(
  self : SunTextWireGeometry,
) -> SunVisualWireGeometry {
  SunVisualWireGeometry::{
    vertices: self.vertices,
    items: self.items,
    shapes: self.shapes,
    layers: self.layers,
  }
}

///|
pub fn SunTextWireGeometry::vertices(self : SunTextWireGeometry) -> Bytes {
  self.vertices
}

///|
pub fn SunTextWireGeometry::items(self : SunTextWireGeometry) -> Bytes {
  self.items
}

///|
pub fn SunTextWireGeometry::shapes(self : SunTextWireGeometry) -> Bytes {
  self.shapes
}

///|
pub fn SunTextWireGeometry::layers(self : SunTextWireGeometry) -> Bytes {
  self.layers
}

///|
pub fn SunTextWireGeometry::atlas(self : SunTextWireGeometry) -> Bytes {
  self.atlas
}

///|
pub fn SunTextWireGeometry::atlas_width(self : SunTextWireGeometry) -> Int32 {
  self.atlas_width
}

///|
pub fn SunTextWireGeometry::atlas_height(self : SunTextWireGeometry) -> Int32 {
  self.atlas_height
}

///|
pub fn SunTextWireGeometry::lowered(self : SunTextWireGeometry) -> Bool {
  self.lowered
}

///|
/// Lower visual commands plus exactly one `DrawText` run into the shared
/// wire layout with a single atlas page. The atlas is page 0 only: when a
/// glyph would spill to a second page the walk reports the run dropped,
/// which `lowered` surfaces as false. `text_engine` supplies layout and
/// rasterization; a noop or failing engine lowers nothing.
pub fn sun_text_wire_geometry(
  commands~ : Array[@core.DrawCommand],
  width~ : Double,
  height~ : Double,
  scale_factor~ : Double = 1.0,
  text_engine~ : @native_text.NativeTextEngine,
) -> SunTextWireGeometry {
  let atlas = new_metal_glyph_atlas()
  let geometry = build_metal_geometry(
    commands,
    @core.SurfaceMetrics::new(
      logical_size=@core.Size::new(width~, height~),
      physical_size=@core.Size::new(
        width=width * scale_factor,
        height=height * scale_factor,
      ),
      scale_factor~,
    ),
    MetalFrameContext::{
      cache: @native_text.NativeTextCache::new_with_engine(text_engine),
      atlas,
      images: new_metal_image_cache(),
      image_source: @render.HostImageSource::unavailable(),
      context: 0UL,
      async_images: false,
      image_budget_bytes: METAL_IMAGE_MAX_RESIDENT_BYTES,
      retained: new_metal_retained_cache(),
    },
  )
  let lowered = geometry.text_runs_dropped == 0 &&
    geometry.text_dropped_glyphs == 0 &&
    metal_glyph_atlas_page_count(atlas) == 1 &&
    geometry.item_count > 0 &&
    sun_text_wire_has_text_item(geometry.item_bytes())
  SunTextWireGeometry::{
    vertices: geometry.vertex_bytes(),
    items: geometry.item_bytes(),
    shapes: geometry.shape_bytes(),
    layers: geometry.layer_bytes(),
    atlas: metal_glyph_atlas_page_bytes(atlas, 0),
    atlas_width: METAL_ATLAS_SIZE,
    atlas_height: METAL_ATLAS_SIZE,
    lowered,
  }
}

///|
/// True when the lowered item stream carries a pipeline-1 (text) item.
fn sun_text_wire_has_text_item(items : Bytes) -> Bool {
  let item_bytes = 9 * 4
  if items.length() < item_bytes || items.length() % item_bytes != 0 {
    return false
  }
  let mut offset = 0
  while offset < items.length() {
    if i32_le(items, offset + 24) == metal_pipeline_text {
      return true
    }
    offset = offset + item_bytes
  }
  false
}
