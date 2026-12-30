///|
/// Blur the pixels already painted (the backdrop) and redraw them inside the
/// material frame, then tone with the fallback brush. With a nonzero
/// corner_radius (uniforms[1]) both the blurred backdrop and the fallback
/// tint are masked to the rounded frame; with corner_radius <= 0 the
/// rectangular clip / fill_rect behaviour is preserved.
fn SunRasterRenderer::draw_backdrop_blur_effect(
  self : SunRasterRenderer,
  frame : @core.Rect,
  spec : @core.ShaderEffectSpec,
  opacity : Double,
) -> Unit {
  let blur = spec.uniforms.get(0).unwrap_or(16.0)
  let corner_radius = spec.uniforms
    .get(1)
    .unwrap_or(0.0)
    .max(0.0)
    .min(frame.size.width * 0.5)
    .min(frame.size.height * 0.5)
    .max(0.0)
  let transform = self.canvas.get_transform()
  let device = sun_transformed_rect_bounds(transform, frame)
  let x = device.x.to_int()
  let y = device.y.to_int()
  let width = device.width.to_int()
  let height = device.height.to_int()
  if blur > 0.0 && width > 0 && height > 0 {
    let pixmap = self.canvas.get_pixmap()
    // Blur uniforms are logical; the backdrop pixmap is device-resolution.
    let blurred = self.sun_box_blur_pixmap(
      pixmap,
      blur * self.metrics.scale_factor,
    )
    if corner_radius > 0.0 {
      let rounded = @core.RoundedRect::new(rect=frame, radius=corner_radius)
      self.canvas.draw_pixmap(
        sun_rounded_masked_pixmap(blurred, rounded, transform),
        0,
        0,
        @sun_graphics.Paint::new(),
      )
    } else {
      self.canvas.save()
      self.canvas.intersect_clip_rect(
        @sun_graphics.Rect::new(
          x=x.to_double(),
          y=y.to_double(),
          width=width.to_double(),
          height=height.to_double(),
        ),
      )
      self.canvas.draw_pixmap(blurred, 0, 0, @sun_graphics.Paint::new())
      ignore(self.canvas.restore())
    }
  }
  if corner_radius > 0.0 {
    self.canvas.fill_rounded_rect(
      frame.origin.x,
      frame.origin.y,
      frame.size.width,
      frame.size.height,
      corner_radius,
      sun_paint(spec.fallback.fallback_color(), opacity),
    )
  } else {
    self.canvas.fill_rect(
      device.x,
      device.y,
      device.width,
      device.height,
      sun_paint(spec.fallback.fallback_color(), opacity),
    )
  }
}
