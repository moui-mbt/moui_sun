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
fn sun_wire_frame_geometry(
  commands~ : Array[@core.DrawCommand],
  width~ : Double,
  height~ : Double,
  scale_factor~ : Double = 1.0,
) -> MetalFrameGeometry {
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
  geometry
}

///|
pub fn sun_visual_wire_geometry(
  commands~ : Array[@core.DrawCommand],
  width~ : Double,
  height~ : Double,
  scale_factor~ : Double = 1.0,
) -> SunVisualWireGeometry {
  let geometry = sun_wire_frame_geometry(
    commands~,
    width~,
    height~,
    scale_factor~,
  )
  SunVisualWireGeometry::{
    vertices: geometry.vertex_bytes(),
    items: geometry.item_bytes(),
    shapes: geometry.shape_bytes(),
    layers: geometry.layer_bytes(),
  }
}

///|
/// Build the shared visual wire plus two backend-native texture draws: an image
/// copy at a known offset and a composite copy that applies layer opacity. The
/// proof-only texture upload uses the same vertex/item/shape layout as visual
/// commands so Vulkan, GLES and D3D12 consume one backend-neutral fixture.
pub fn sun_proof_wire_geometry(
  commands~ : Array[@core.DrawCommand],
  width~ : Double,
  height~ : Double,
  scale_factor~ : Double = 1.0,
  image_x~ : Double = 8.0,
  image_y~ : Double = 8.0,
  image_width~ : Double = 8.0,
  image_height~ : Double = 8.0,
  composite_x~ : Double = 20.0,
  composite_y~ : Double = 8.0,
  composite_width~ : Double = 8.0,
  composite_height~ : Double = 8.0,
  composite_opacity~ : Double = 0.5,
  proof_clip~ : Bool = false,
) -> SunVisualWireGeometry {
  let geometry = sun_wire_frame_geometry(
    commands~,
    width~,
    height~,
    scale_factor~,
  )
  let image_start = geometry.vertex_count
  let image_corners = [
    (image_x, image_y, 0.0, 0.0, 0.0, 0.0),
    (image_x + image_width, image_y, image_width, 0.0, 1.0, 0.0),
    (
      image_x + image_width,
      image_y + image_height,
      image_width,
      image_height,
      1.0,
      1.0,
    ),
    (image_x, image_y, 0.0, 0.0, 0.0, 0.0),
    (
      image_x + image_width,
      image_y + image_height,
      image_width,
      image_height,
      1.0,
      1.0,
    ),
    (image_x, image_y + image_height, 0.0, image_height, 0.0, 1.0),
  ]
  for corner in image_corners {
    let (corner_x, corner_y, local_x, local_y, u, v) = corner
    push_metal_uv_vertex(
      geometry,
      corner_x,
      corner_y,
      local_x,
      local_y,
      u,
      v,
      @core.Color::rgba(r=1.0, g=1.0, b=1.0, a=1.0),
    )
  }
  push_metal_draw(
    geometry,
    image_start,
    @core.Rect::new(
      x=image_x,
      y=image_y,
      width=image_width,
      height=image_height,
    ),
    metal_pipeline_image,
    metal_box_shape(image_width, image_height, 0.0, 0.0),
    texture_key=1,
  )
  let composite_start = geometry.vertex_count
  let composite_corners = [
    (composite_x, composite_y, 0.0, 0.0, 0.0, 0.0),
    (composite_x + composite_width, composite_y, composite_width, 0.0, 1.0, 0.0),
    (
      composite_x + composite_width,
      composite_y + composite_height,
      composite_width,
      composite_height,
      1.0,
      1.0,
    ),
    (composite_x, composite_y, 0.0, 0.0, 0.0, 0.0),
    (
      composite_x + composite_width,
      composite_y + composite_height,
      composite_width,
      composite_height,
      1.0,
      1.0,
    ),
    (
      composite_x,
      composite_y + composite_height,
      0.0,
      composite_height,
      0.0,
      1.0,
    ),
  ]
  for corner in composite_corners {
    let (corner_x, corner_y, local_x, local_y, u, v) = corner
    push_metal_uv_vertex(
      geometry,
      corner_x,
      corner_y,
      local_x,
      local_y,
      u,
      v,
      @core.Color::rgba(r=1.0, g=1.0, b=1.0, a=1.0),
    )
  }
  let composite_shape = MetalShapePayload::{
    width: composite_width,
    height: composite_height,
    radius: 0.0,
    mode: metal_mode_composite,
    stroke_width: 0.0,
    blur_radius: 0.0,
    effect_kind: metal_effect_none,
    effect_amount: 0.0,
    layer_opacity: composite_opacity,
    mask_kind: metal_mask_none,
    mask_radius: 0.0,
    filter_kind: metal_filter_none,
    filter_amount: 0.0,
    texel_x: 0.0,
    texel_y: 0.0,
    matrix: metal_identity_color_matrix(),
  }
  push_metal_draw(
    geometry,
    composite_start,
    @core.Rect::new(
      x=composite_x,
      y=composite_y,
      width=composite_width,
      height=composite_height,
    ),
    metal_pipeline_composite,
    composite_shape,
    texture_key=1,
  )
  if proof_clip {
    let clip_x = composite_x
    let clip_y = composite_y + composite_height + 16.0
    let clip_start = geometry.vertex_count
    let clip_corners = [
      (clip_x, clip_y, 0.0, 0.0, 0.0, 0.0),
      (clip_x + image_width, clip_y, image_width, 0.0, 1.0, 0.0),
      (
        clip_x + image_width,
        clip_y + image_height,
        image_width,
        image_height,
        1.0,
        1.0,
      ),
      (clip_x, clip_y, 0.0, 0.0, 0.0, 0.0),
      (
        clip_x + image_width,
        clip_y + image_height,
        image_width,
        image_height,
        1.0,
        1.0,
      ),
      (clip_x, clip_y + image_height, 0.0, image_height, 0.0, 1.0),
    ]
    for corner in clip_corners {
      let (corner_x, corner_y, local_x, local_y, u, v) = corner
      push_metal_uv_vertex(
        geometry,
        corner_x,
        corner_y,
        local_x,
        local_y,
        u,
        v,
        @core.Color::rgba(r=1.0, g=1.0, b=1.0, a=1.0),
      )
    }
    push_metal_draw(
      geometry,
      clip_start,
      @core.Rect::new(
        x=clip_x + image_width * 0.5,
        y=clip_y + image_height * 0.5,
        width=image_width * 0.5,
        height=image_height * 0.5,
      ),
      metal_pipeline_image,
      metal_box_shape(image_width, image_height, 0.0, 0.0),
      texture_key=1,
    )
  }
  SunVisualWireGeometry::{
    vertices: geometry.vertex_bytes(),
    items: geometry.item_bytes(),
    shapes: geometry.shape_bytes(),
    layers: geometry.layer_bytes(),
  }
}
