///|
/// Backend-neutral legacy wire lowering for a single `DrawImage` run. Its
/// RGBA8 pixels travel in native texture slot 1, and the quad is emitted here
/// with the same vertex/item/shape layout the Metal route uses for its own
/// image draws. Bounded frames with two images use
/// `sun_texture_wire_geometry_two` below, which binds each run to its own slot
/// in command order (`0`, then `1`). The caller resolves every source to
/// decoded RGBA8 before lowering.
pub fn sun_texture_wire_geometry(
  commands~ : Array[@core.DrawCommand],
  width~ : Double,
  height~ : Double,
  scale_factor~ : Double = 1.0,
  texture_width : Int32,
  texture_height : Int32,
) -> SunVisualWireGeometry {
  let size = @core.Size::new(width~, height~)
  let geometry = MetalFrameGeometry::new(size, scale_factor)
  let mut state = new_metal_paint_state(size)
  let transform_stack : Array[@core.Transform2D] = []
  let opacity_stack : Array[Double] = []
  let clip_stack : Array[@core.Rect] = []
  let mut image_seen = false
  let mut index = 0
  while index < commands.length() {
    let command = commands[index]
    match command {
      @core.Clear(_) => ()
      @core.FillRect(rect, color) =>
        append_metal_box(
          geometry,
          rect,
          0.0,
          @core.Brush::solid(color),
          metal_mode_fill,
          0.0,
          state,
        )
      @core.StrokeRect(rect, color, width) =>
        append_metal_box(
          geometry,
          rect,
          0.0,
          @core.Brush::solid(color),
          metal_mode_stroke,
          width,
          state,
        )
      @core.FillRoundedRect(rounded, color) =>
        append_metal_box(
          geometry,
          rounded.rect,
          rounded.radius,
          @core.Brush::solid(color),
          metal_mode_fill,
          0.0,
          state,
        )
      @core.StrokeRoundedRect(rounded, color, width) =>
        append_metal_box(
          geometry,
          rounded.rect,
          rounded.radius,
          @core.Brush::solid(color),
          metal_mode_stroke,
          width,
          state,
        )
      @core.FillRoundedRectBrush(rounded, brush) =>
        append_metal_box(
          geometry,
          rounded.rect,
          rounded.radius,
          brush,
          metal_mode_fill,
          0.0,
          state,
        )
      @core.StrokeRoundedRectBrush(rounded, brush, width) =>
        append_metal_box(
          geometry,
          rounded.rect,
          rounded.radius,
          brush,
          metal_mode_stroke,
          width,
          state,
        )
      @core.DrawImage(run) =>
        if !image_seen {
          image_seen = true
          append_metal_wire_texture(
            geometry, run, state, texture_width, texture_height,
          )
        }
      @core.PushClip(rect) => {
        clip_stack.push(state.clip)
        state = metal_state_with_clip(state, rect)
      }
      @core.PopClip => state = metal_state_pop_clip(state, clip_stack)
      @core.PushTransform(transform) => {
        transform_stack.push(state.transform)
        state = MetalPaintState::{
          transform: multiply_metal_transform(state.transform, transform),
          opacity: state.opacity,
          clip: state.clip,
        }
      }
      @core.PopTransform =>
        match transform_stack.pop() {
          Some(previous) =>
            state = MetalPaintState::{
              transform: previous,
              opacity: state.opacity,
              clip: state.clip,
            }
          None =>
            state = MetalPaintState::{
              transform: @core.Transform2D::identity(),
              opacity: state.opacity,
              clip: state.clip,
            }
        }
      @core.PushOpacity(value) => {
        opacity_stack.push(state.opacity)
        state = MetalPaintState::{
          transform: state.transform,
          opacity: state.opacity * clamp_metal_unit(value),
          clip: state.clip,
        }
      }
      @core.PopOpacity =>
        match opacity_stack.pop() {
          Some(previous) =>
            state = MetalPaintState::{
              transform: state.transform,
              opacity: previous,
              clip: state.clip,
            }
          None =>
            state = MetalPaintState::{
              transform: state.transform,
              opacity: 1.0,
              clip: state.clip,
            }
        }
      _ => ()
    }
    index = index + 1
  }
  SunVisualWireGeometry::{
    vertices: geometry.vertex_bytes(),
    items: geometry.item_bytes(),
    shapes: geometry.shape_bytes(),
    layers: geometry.layer_bytes(),
  }
}

///|
/// Bounded two-texture wire lowering. Each `DrawImage` receives its own native
/// texture slot in command order (`0`, then `1`) with matching dimensions.
/// Placement, fit, source crop, clip, transform, and opacity semantics are
/// identical to the single-image helper; a backend must validate both slots
/// and bind each item's own descriptor before drawing it.
pub fn sun_texture_wire_geometry_two(
  commands~ : Array[@core.DrawCommand],
  width~ : Double,
  height~ : Double,
  scale_factor~ : Double = 1.0,
  first_texture_width : Int32,
  first_texture_height : Int32,
  second_texture_width : Int32,
  second_texture_height : Int32,
) -> SunVisualWireGeometry {
  let size = @core.Size::new(width~, height~)
  let geometry = MetalFrameGeometry::new(size, scale_factor)
  let mut state = new_metal_paint_state(size)
  let transform_stack : Array[@core.Transform2D] = []
  let opacity_stack : Array[Double] = []
  let clip_stack : Array[@core.Rect] = []
  let mut image_index = 0
  let mut index = 0
  while index < commands.length() {
    let command = commands[index]
    match command {
      @core.Clear(_) => ()
      @core.FillRect(rect, color) =>
        append_metal_box(
          geometry,
          rect,
          0.0,
          @core.Brush::solid(color),
          metal_mode_fill,
          0.0,
          state,
        )
      @core.StrokeRect(rect, color, width) =>
        append_metal_box(
          geometry,
          rect,
          0.0,
          @core.Brush::solid(color),
          metal_mode_stroke,
          width,
          state,
        )
      @core.FillRoundedRect(rounded, color) =>
        append_metal_box(
          geometry,
          rounded.rect,
          rounded.radius,
          @core.Brush::solid(color),
          metal_mode_fill,
          0.0,
          state,
        )
      @core.StrokeRoundedRect(rounded, color, width) =>
        append_metal_box(
          geometry,
          rounded.rect,
          rounded.radius,
          @core.Brush::solid(color),
          metal_mode_stroke,
          width,
          state,
        )
      @core.FillRoundedRectBrush(rounded, brush) =>
        append_metal_box(
          geometry,
          rounded.rect,
          rounded.radius,
          brush,
          metal_mode_fill,
          0.0,
          state,
        )
      @core.StrokeRoundedRectBrush(rounded, brush, width) =>
        append_metal_box(
          geometry,
          rounded.rect,
          rounded.radius,
          brush,
          metal_mode_stroke,
          width,
          state,
        )
      @core.DrawImage(run) => {
        let slot = image_index
        image_index = image_index + 1
        if slot < 2 {
          let (texture_width, texture_height) = if slot == 0 {
            (first_texture_width, first_texture_height)
          } else {
            (second_texture_width, second_texture_height)
          }
          append_metal_wire_texture(
            geometry,
            run,
            state,
            texture_width,
            texture_height,
            texture_key=slot,
          )
        }
      }
      @core.PushClip(rect) => {
        clip_stack.push(state.clip)
        state = metal_state_with_clip(state, rect)
      }
      @core.PopClip => state = metal_state_pop_clip(state, clip_stack)
      @core.PushTransform(transform) => {
        transform_stack.push(state.transform)
        state = MetalPaintState::{
          transform: multiply_metal_transform(state.transform, transform),
          opacity: state.opacity,
          clip: state.clip,
        }
      }
      @core.PopTransform =>
        match transform_stack.pop() {
          Some(previous) =>
            state = MetalPaintState::{
              transform: previous,
              opacity: state.opacity,
              clip: state.clip,
            }
          None =>
            state = MetalPaintState::{
              transform: @core.Transform2D::identity(),
              opacity: state.opacity,
              clip: state.clip,
            }
        }
      @core.PushOpacity(value) => {
        opacity_stack.push(state.opacity)
        state = MetalPaintState::{
          transform: state.transform,
          opacity: state.opacity * clamp_metal_unit(value),
          clip: state.clip,
        }
      }
      @core.PopOpacity =>
        match opacity_stack.pop() {
          Some(previous) =>
            state = MetalPaintState::{
              transform: state.transform,
              opacity: previous,
              clip: state.clip,
            }
          None =>
            state = MetalPaintState::{
              transform: state.transform,
              opacity: 1.0,
              clip: state.clip,
            }
        }
      _ => ()
    }
    index = index + 1
  }
  SunVisualWireGeometry::{
    vertices: geometry.vertex_bytes(),
    items: geometry.item_bytes(),
    shapes: geometry.shape_bytes(),
    layers: geometry.layer_bytes(),
  }
}

///|
/// Emit one `DrawImage` run against one decoded texture slot.
/// Placement (`fit`, `src_rect` crop) and UV mapping reuse the same helpers
/// the Metal route applies, so a given run resolves identically on every
/// backend; `texture_key` selects slot 0 or 1 in a bounded frame and only the
/// native texture upload/binding differs.
fn append_metal_wire_texture(
  geometry : MetalFrameGeometry,
  run : @core.ImageRun,
  state : MetalPaintState,
  texture_width : Int32,
  texture_height : Int32,
  texture_key~ : Int32 = 1,
) -> Unit {
  if state.opacity <= 0.0 ||
    run.opacity <= 0.0 ||
    texture_width <= 0 ||
    texture_height <= 0 {
    geometry.clipped_away_ops = geometry.clipped_away_ops + 1
    return
  }
  let image_size = @core.Size::new(
    width=texture_width.to_double(),
    height=texture_height.to_double(),
  )
  match metal_image_uv(run, image_size) {
    None => geometry.image_ops_unresolved = geometry.image_ops_unresolved + 1
    Some((u0, v0, u1, v1)) => {
      let box = metal_image_frame(run, image_size)
      if state.clip
        .intersection(metal_transformed_bounds(box, state.transform))
        .unwrap_or(empty_metal_rect())
        .is_empty() {
        geometry.clipped_away_ops = geometry.clipped_away_ops + 1
        return
      }
      let opacity = clamp_metal_unit(run.opacity) * state.opacity
      let colour = @core.Color::rgba(r=1.0, g=1.0, b=1.0, a=opacity)
      let start = geometry.vertex_count
      let corners = [
        (box.origin.x, box.origin.y, 0.0, 0.0, u0, v0),
        (
          box.origin.x + box.size.width,
          box.origin.y,
          box.size.width,
          0.0,
          u1,
          v0,
        ),
        (
          box.origin.x + box.size.width,
          box.origin.y + box.size.height,
          box.size.width,
          box.size.height,
          u1,
          v1,
        ),
        (box.origin.x, box.origin.y, 0.0, 0.0, u0, v0),
        (
          box.origin.x + box.size.width,
          box.origin.y + box.size.height,
          box.size.width,
          box.size.height,
          u1,
          v1,
        ),
        (
          box.origin.x,
          box.origin.y + box.size.height,
          0.0,
          box.size.height,
          u0,
          v1,
        ),
      ]
      for corner in corners {
        let (corner_x, corner_y, local_x, local_y, u, v) = corner
        let point = transform_metal_point(state.transform, corner_x, corner_y)
        push_metal_uv_vertex(
          geometry,
          point.x,
          point.y,
          local_x,
          local_y,
          u,
          v,
          colour,
        )
      }
      push_metal_draw(
        geometry,
        start,
        state.clip,
        metal_pipeline_image,
        metal_box_shape(box.size.width, box.size.height, 0.0, 0.0),
        texture_key~,
      )
    }
  }
}
