///|
/// The renderer-owned visual command stream, exposed so the Vulkan adapter can
/// consume the exact same vertex/item/shape/layer bytes as Metal. This is not a
/// provider entry point: it builds CPU-side wire data only and never touches a
/// Metal device or a native surface.
pub struct SunVisualWireGeometry {
  vertices : Bytes
  items : Bytes
  shapes : Bytes
  layers : Bytes
}

///|
pub fn SunVisualWireGeometry::vertices(self : SunVisualWireGeometry) -> Bytes {
  self.vertices
}

///|
pub fn SunVisualWireGeometry::items(self : SunVisualWireGeometry) -> Bytes {
  self.items
}

///|
pub fn SunVisualWireGeometry::shapes(self : SunVisualWireGeometry) -> Bytes {
  self.shapes
}

///|
pub fn SunVisualWireGeometry::layers(self : SunVisualWireGeometry) -> Bytes {
  self.layers
}

///|
/// Build the neutral wire layout through the same Metal geometry walk used by
/// `metal_proof_pixels`. Visual primitives and the shared scissor/transform
/// rules are therefore identical on both backends; text and image runs are
/// represented only when the caller supplies their caches, so the Vulkan proof
/// deliberately passes a noop text engine and no host image source.
pub fn sun_visual_wire_geometry(
  commands~ : Array[@core.DrawCommand],
  width~ : Double,
  height~ : Double,
  scale_factor~ : Double = 1.0,
) -> SunVisualWireGeometry {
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
      cache: @native_text.NativeTextCache::new_with_engine(
        native_noop_text_engine(),
      ),
      atlas: new_metal_glyph_atlas(),
      images: new_metal_image_cache(),
      image_source: @render.HostImageSource::unavailable(),
      context: 0UL,
      async_images: false,
      image_budget_bytes: METAL_IMAGE_MAX_RESIDENT_BYTES,
      retained: new_metal_retained_cache(),
    },
  )
  SunVisualWireGeometry::{
    vertices: geometry.vertex_bytes(),
    items: geometry.item_bytes(),
    shapes: geometry.shape_bytes(),
    layers: geometry.layer_bytes(),
  }
}
