///|
fn SunRasterRenderer::render_command(
  self : SunRasterRenderer,
  command : @core.DrawCommand,
  canvas_scopes : Array[@render_common.PlanScopeKind],
  opacity_stack : Array[Double],
  blend_mode_stack : Array[@sun_graphics.BlendMode],
  layer_spec_stack : Array[SunLayerScope],
  rounded_clip_transform_stack : Array[@sun_graphics.Transform],
  clear_with_clip~ : Bool,
) -> Unit {
  let opacity = sun_current_opacity(opacity_stack)
  match command {
    Clear(color) =>
      if clear_with_clip {
        self.canvas.clear_clipped(sun_color(color))
      } else {
        self.canvas.clear(sun_color(color))
      }
    FillRect(rect, color) =>
      self.canvas.fill_rect(
        rect.origin.x,
        rect.origin.y,
        rect.size.width,
        rect.size.height,
        sun_paint(color, opacity),
      )
    StrokeRect(rect, color, width) =>
      self.canvas.stroke_rect(
        rect.origin.x,
        rect.origin.y,
        rect.size.width,
        rect.size.height,
        sun_stroke_paint(color, width, opacity),
      )
    FillRoundedRect(rounded, color) =>
      self.fill_rounded_rect(rounded, @core.Brush::solid(color), opacity)
    StrokeRoundedRect(rounded, color, width) =>
      self.stroke_rounded_rect(
        rounded,
        @core.Brush::solid(color),
        width,
        opacity,
      )
    FillRoundedRectBrush(rounded, brush) =>
      self.fill_rounded_rect(rounded, brush, opacity)
    StrokeRoundedRectBrush(rounded, brush, width) =>
      self.stroke_rounded_rect(rounded, brush, width, opacity)
    DrawShadow(shadow) => self.draw_shadow(shadow, opacity)
    DrawText(run) => self.draw_text(run, opacity)
    DrawImage(image) => self.draw_image(image, opacity)
    PushClip(rect) => {
      self.canvas.save()
      canvas_scopes.push(Clip)
      self.canvas.intersect_clip_rect(
        sun_transformed_rect_bounds(self.canvas.get_transform(), rect),
      )
    }
    PopClip => self.pop_canvas_scope(canvas_scopes, opacity_stack, Clip)
    PushPathClip(spec) => {
      // Render children into an offscreen canvas and composite back through
      // a per-pixel NonZero path mask, mirroring PushRoundedClip. An empty
      // path has no interior, so it composites nothing.
      self.path_clip_stack.push(sun_path(spec))
      self.push_transparent_offscreen_canvas()
      canvas_scopes.push(RoundedClip)
    }
    PopPathClip =>
      match canvas_scopes.pop() {
        Some(RoundedClip) => {
          let layer_pixmap = self.canvas.get_pixmap()
          match self.canvas_stack.pop() {
            Some(parent_canvas) =>
              match self.path_clip_stack.pop() {
                Some(path) => {
                  self.canvas = parent_canvas
                  self.composite_path_clip(
                    layer_pixmap,
                    path,
                    self.canvas.get_transform(),
                    opacity,
                  )
                }
                None => {
                  self.canvas = parent_canvas
                  self.record_unsupported_command(
                    "PopPathClip", "PopPathClip has no matching path clip stack entry",
                  )
                }
              }
            None =>
              self.record_unsupported_command(
                "PopPathClip", "PopPathClip has no matching canvas stack entry",
              )
          }
        }
        Some(other) => {
          canvas_scopes.push(other)
          self.record_unsupported_command(
            "PopPathClip",
            "pop did not match active \{@render_common.plan_scope_name(other)} scope",
          )
        }
        None =>
          self.record_unsupported_command(
            "PopPathClip", "pop has no matching push scope",
          )
      }
    PushRoundedClip(rounded) => {
      self.rounded_clip_stack.push(rounded)
      rounded_clip_transform_stack.push(self.canvas.get_transform())
      self.push_transparent_offscreen_canvas()
      canvas_scopes.push(RoundedClip)
    }
    PopRoundedClip =>
      match canvas_scopes.pop() {
        Some(RoundedClip) => {
          let layer_pixmap = self.canvas.get_pixmap()
          match self.canvas_stack.pop() {
            Some(parent_canvas) =>
              match self.rounded_clip_stack.pop() {
                Some(rounded) => {
                  self.canvas = parent_canvas
                  let transform = match rounded_clip_transform_stack.pop() {
                    Some(value) => value
                    None => {
                      self.record_unsupported_command(
                        "PopRoundedClip", "PopRoundedClip has no matching rounded clip transform stack entry",
                      )
                      @sun_graphics.Transform::identity()
                    }
                  }
                  self.composite_rounded_clip(
                    layer_pixmap, rounded, transform, opacity,
                  )
                }
                None => {
                  self.canvas = parent_canvas
                  match rounded_clip_transform_stack.pop() {
                    Some(_) => ()
                    None => ()
                  }
                  self.record_unsupported_command(
                    "PopRoundedClip", "PopRoundedClip has no matching rounded clip stack entry",
                  )
                }
              }
            None =>
              self.record_unsupported_command(
                "PopRoundedClip", "PopRoundedClip has no matching canvas stack entry",
              )
          }
        }
        Some(other) => {
          canvas_scopes.push(other)
          self.record_unsupported_command(
            "PopRoundedClip",
            "pop did not match active \{@render_common.plan_scope_name(other)} scope",
          )
        }
        None =>
          self.record_unsupported_command(
            "PopRoundedClip", "pop has no matching push scope",
          )
      }
    PushTransform(transform) => {
      self.canvas.save()
      canvas_scopes.push(Transform)
      self.canvas.concat_transform(sun_transform(transform))
    }
    PopTransform =>
      self.pop_canvas_scope(canvas_scopes, opacity_stack, Transform)
    PushOpacity(opacity) => {
      canvas_scopes.push(Opacity)
      opacity_stack.push(sun_clamp_unit(opacity))
    }
    PopOpacity => self.pop_canvas_scope(canvas_scopes, opacity_stack, Opacity)
    PushLayer(spec) => {
      blend_mode_stack.push(sun_blend_mode(spec.blend_mode))
      layer_spec_stack.push({ spec, transform: self.canvas.get_transform(), })
      self.push_transparent_offscreen_canvas()
      canvas_scopes.push(Layer)
    }
    PopLayer =>
      match canvas_scopes.pop() {
        Some(Layer) => {
          let layer_pixmap = self.canvas.get_pixmap()
          let layer_dirty_bounds = self.canvas.get_dirty_region().bounds()
          let layer_blend = match blend_mode_stack.pop() {
            Some(m) => m
            None => SourceOver
          }
          let layer_scope = match layer_spec_stack.pop() {
            Some(scope) => scope
            None => {
              self.record_unsupported_command(
                "PopLayer", "PopLayer has no matching layer spec stack entry",
              )
              {
                spec: @core.LayerSpec::new(),
                transform: @sun_graphics.Transform::identity(),
              }
            }
          }
          match self.canvas_stack.pop() {
            Some(parent_canvas) => {
              self.canvas = parent_canvas
              ignore(
                self.composite_layer_pixmap(
                  layer_pixmap, layer_scope, opacity, layer_blend, layer_dirty_bounds,
                ),
              )
            }
            None =>
              self.record_unsupported_command(
                "PopLayer", "PopLayer has no matching canvas stack entry",
              )
          }
        }
        Some(other) => {
          canvas_scopes.push(other)
          self.record_unsupported_command(
            "PopLayer",
            "pop did not match active \{@render_common.plan_scope_name(other)} scope",
          )
        }
        None =>
          self.record_unsupported_command(
            "PopLayer", "pop has no matching push scope",
          )
      }
    PushFilter(effect) => {
      self.filter_stack.push(sun_filter_effect(effect))
      match effect {
        Blur(radius) => self.blur_radius_stack.push(radius.max(0.0))
        _ => self.blur_radius_stack.push(0.0)
      }
      self.push_transparent_offscreen_canvas()
      canvas_scopes.push(Filter)
    }
    PopFilter => {
      let filter = self.filter_stack.pop()
      let blur_radius_entry = self.blur_radius_stack.pop()
      let blur_radius = blur_radius_entry.unwrap_or(0.0)
      match canvas_scopes.pop() {
        Some(Filter) => {
          let layer_pixmap = self.canvas.get_pixmap()
          // Blur radii are logical; the layer pixmap is device-resolution, so
          // scale the kernel by DPR to keep the perceived softness.
          let device_radius = blur_radius * self.metrics.scale_factor
          // Crop the blur to the dirty bounds inflated by 3r when that
          // expanded rectangle covers at most 60% of the layer. Dirty
          // bounds contain every non-zero layer pixel (audited: every
          // Canvas write path inside a filter scope marks the pixels it
          // writes), so outside the expanded rectangle the full blur is
          // all-zero and SourceOver compositing skips those pixels; inside
          // it the crop's clamped edges replicate the same values the
          // full pixmap would read. Any other case keeps the full blur.
          let crop = if device_radius > 0.0 {
            match
              sun_blur_crop_rect(
                self.canvas.get_dirty_region(),
                layer_pixmap.get_width(),
                layer_pixmap.get_height(),
                device_radius,
              ) {
              Some(crop) => Some(crop)
              None => None
            }
          } else {
            None
          }
          let effective_pixmap = match crop {
            Some(crop_rect) =>
              self.sun_box_blur_pixmap(
                sun_crop_pixmap(layer_pixmap, crop_rect),
                device_radius,
              )
            None =>
              if device_radius > 0.0 {
                self.sun_box_blur_pixmap(layer_pixmap, device_radius)
              } else {
                layer_pixmap
              }
          }
          match self.canvas_stack.pop() {
            Some(parent_canvas) => {
              self.canvas = parent_canvas
              // Apply color filter at the pixmap level instead of
              // per-pixel fill_rect calls to avoid w*h Paint allocations
              // and per-pixel clip/transform overhead.
              // Skip the pixmap copy when the filter is identity (common
              // for blur-only PushFilter scopes).
              let composited = match filter {
                Some(paint_filter) =>
                  if paint_filter.is_identity() {
                    effective_pixmap
                  } else {
                    sun_filter_pixmap(effective_pixmap, paint_filter)
                  }
                None => effective_pixmap
              }
              match crop {
                Some(crop_rect) =>
                  self.canvas.draw_pixmap(
                    composited,
                    crop_rect.x,
                    crop_rect.y,
                    @sun_graphics.Paint::new().set_opacity(opacity),
                  )
                None =>
                  self.canvas.draw_pixmap(
                    composited,
                    0,
                    0,
                    @sun_graphics.Paint::new().set_opacity(opacity),
                  )
              }
            }
            None =>
              self.record_unsupported_command(
                "PopFilter", "PopFilter has no matching canvas stack entry",
              )
          }
        }
        Some(other) => {
          canvas_scopes.push(other)
          match filter {
            Some(f) => self.filter_stack.push(f)
            None => ()
          }
          match blur_radius_entry {
            Some(radius) => self.blur_radius_stack.push(radius)
            None => ()
          }
          self.record_unsupported_command(
            "PopFilter",
            "pop did not match active \{@render_common.plan_scope_name(other)} scope",
          )
        }
        None => {
          match filter {
            Some(f) => self.filter_stack.push(f)
            None => ()
          }
          match blur_radius_entry {
            Some(radius) => self.blur_radius_stack.push(radius)
            None => ()
          }
          self.record_unsupported_command(
            "PopFilter", "pop has no matching push scope",
          )
        }
      }
    }
    DrawPath(path) => self.draw_path(path, opacity)
    DrawShaderEffect(spec) => self.draw_shader_effect(spec, opacity)
    BeginRetainedLayer(_) =>
      self.record_unsupported_command(
        "BeginRetainedLayer", "cached layer scope not intercepted by render_cached_command_range",
      )
    EndRetainedLayer(_) =>
      self.record_unsupported_command(
        "EndRetainedLayer", "cached layer scope intercepted by render_cached_command_range",
      )
  }
}

///|
fn SunRasterRenderer::fill_rounded_rect(
  self : SunRasterRenderer,
  rounded : @core.RoundedRect,
  brush : @core.Brush,
  opacity : Double,
) -> Unit {
  let rect = rounded.rect
  let start = if sun_profile_enabled() {
    Some(@bench.monotonic_clock_start())
  } else {
    None
  }
  self.canvas.fill_rounded_rect(
    rect.origin.x,
    rect.origin.y,
    rect.size.width,
    rect.size.height,
    rounded.radius,
    sun_brush_paint(brush, opacity),
  )
  match start {
    Some(s) => {
      let bucket = if brush is @core.Brush::Solid(_) { 32 } else { 33 }
      sun_profile_add(bucket, @bench.monotonic_clock_end(s))
    }
    None => ()
  }
}

///|
fn SunRasterRenderer::stroke_rounded_rect(
  self : SunRasterRenderer,
  rounded : @core.RoundedRect,
  brush : @core.Brush,
  width : Double,
  opacity : Double,
) -> Unit {
  let rect = rounded.rect
  self.canvas.stroke_rounded_rect(
    rect.origin.x,
    rect.origin.y,
    rect.size.width,
    rect.size.height,
    rounded.radius,
    sun_brush_stroke_paint(brush, width, opacity),
  )
}

///|
fn SunRasterRenderer::draw_path(
  self : SunRasterRenderer,
  path : @core.PathSpec,
  opacity : Double,
) -> Unit {
  let sun_path = sun_path(path)
  match path.fill {
    Some(brush) =>
      self.canvas.fill_path(sun_path, sun_brush_paint(brush, opacity))
    None => ()
  }
  match path.stroke {
    Some(brush) =>
      self.canvas.stroke_path(
        sun_path,
        sun_brush_stroke_paint(
          brush,
          path.stroke_width,
          opacity,
          cap=path.stroke_cap,
          join=path.stroke_join,
        ),
      )
    None => ()
  }
}

///|
fn SunRasterRenderer::pop_canvas_scope(
  self : SunRasterRenderer,
  canvas_scopes : Array[@render_common.PlanScopeKind],
  opacity_stack : Array[Double],
  expected : @render_common.PlanScopeKind,
) -> Unit {
  match canvas_scopes.pop() {
    Some(actual) =>
      if actual == expected {
        match actual {
          Opacity => ignore(opacity_stack.pop())
          _ => ignore(self.canvas.restore())
        }
      } else {
        canvas_scopes.push(actual)
        self.record_unsupported_command(
          @render_common.plan_scope_pop_command(expected),
          "pop did not match active \{@render_common.plan_scope_name(actual)} scope",
        )
      }
    None =>
      self.record_unsupported_command(
        @render_common.plan_scope_pop_command(expected),
        "pop has no matching push scope",
      )
  }
}

///|
fn SunRasterRenderer::record_unsupported_command(
  self : SunRasterRenderer,
  command : String,
  reason : String,
) -> Unit {
  self.unsupported_command_count = self.unsupported_command_count + 1
  self.unsupported_command_diagnostics.push({ command, reason, })
}

///|
fn sun_dim_to_int(value : Double) -> Int32 {
  value.ceil().max(1.0).to_int()
}

///|
fn sun_color(color : @core.Color) -> @sun_graphics.Color {
  @sun_graphics.Color::new(
    r=sun_channel(color.r),
    g=sun_channel(color.g),
    b=sun_channel(color.b),
    a=sun_channel(color.a),
  )
}

///|
fn sun_channel(value : Double) -> Byte {
  (sun_clamp_unit(value) * 255.0 + 0.5).to_int().max(0).min(255).to_byte()
}

///|
fn sun_clamp_unit(value : Double) -> Double {
  guard value == value else { return 0.0 }
  if value < 0.0 {
    0.0
  } else if value > 1.0 {
    1.0
  } else {
    value
  }
}

///|
fn sun_current_opacity(opacity_stack : Array[Double]) -> Double {
  let mut opacity = 1.0
  for item in opacity_stack {
    opacity = opacity * item
  }
  opacity
}

///|
fn sun_paint(color : @core.Color, opacity : Double) -> @sun_graphics.Paint {
  @sun_graphics.Paint::new().set_color(sun_color(color)).set_opacity(opacity)
}

///|
fn sun_stroke_paint(
  color : @core.Color,
  width : Double,
  opacity : Double,
) -> @sun_graphics.Paint {
  sun_paint(color, opacity).set_style(Stroke).set_stroke_width(width)
}

///|
fn sun_brush_paint(
  brush : @core.Brush,
  opacity : Double,
) -> @sun_graphics.Paint {
  let paint = @sun_graphics.Paint::new().set_opacity(opacity)
  match brush {
    Solid(color) => paint.set_color(sun_color(color))
    LinearGradient(gradient) =>
      paint
      .set_color(sun_color(gradient.start_color))
      .set_shader(
        @sun_graphics.PaintShader::linear_gradient(
          x0=gradient.start.x,
          y0=gradient.start.y,
          x1=gradient.end.x,
          y1=gradient.end.y,
          start_color=sun_color(gradient.start_color),
          end_color=sun_color(gradient.end_color),
        ),
      )
    RadialGradient(gradient) =>
      paint
      .set_color(sun_color(gradient.center_color))
      .set_shader(
        @sun_graphics.PaintShader::radial_gradient(
          cx=gradient.center.x,
          cy=gradient.center.y,
          radius=gradient.radius,
          start_color=sun_color(gradient.center_color),
          end_color=sun_color(gradient.edge_color),
        ),
      )
    StopsGradient(spec) => {
      let stops = spec
        .srgb_stops()
        .map(stop => {
          @sun_graphics.PaintGradientStop::new(
            offset=stop.at,
            color=sun_color(stop.color),
          )
        })
      let (first, _) = spec.edge_colors()
      let base = paint.set_color(sun_color(first))
      match spec.axis {
        @core.LinearAxis(start, end) =>
          base.set_shader(
            @sun_graphics.PaintShader::linear_gradient_stops(
              x0=start.x,
              y0=start.y,
              x1=end.x,
              y1=end.y,
              stops~,
            ),
          )
        @core.RadialAxis(center, radius) =>
          base.set_shader(
            @sun_graphics.PaintShader::radial_gradient_stops(
              cx=center.x,
              cy=center.y,
              radius~,
              stops~,
            ),
          )
        @core.ConicAxis(center, angle_degrees) => {
          let start_angle = angle_degrees * @math.PI / 180.0 - @math.PI / 2.0
          base.set_shader(
            @sun_graphics.PaintShader::sweep_gradient_stops(
              cx=center.x,
              cy=center.y,
              start_angle~,
              sweep_angle=2.0 * @math.PI,
              stops~,
            ),
          )
        }
      }
    }
  }
}

///|
fn sun_stroke_cap(cap : @core.StrokeCap) -> @sun_graphics.StrokeCap {
  match cap {
    @core.Butt => @sun_graphics.Butt
    @core.Round => @sun_graphics.Round
    @core.Square => @sun_graphics.Square
  }
}

///|
fn sun_stroke_join(join : @core.StrokeJoin) -> @sun_graphics.StrokeJoin {
  match join {
    @core.Miter => @sun_graphics.Miter
    @core.Round => @sun_graphics.Round
    @core.Bevel => @sun_graphics.Bevel
  }
}

///|
fn sun_brush_stroke_paint(
  brush : @core.Brush,
  width : Double,
  opacity : Double,
  cap~ : @core.StrokeCap? = None,
  join~ : @core.StrokeJoin? = None,
) -> @sun_graphics.Paint {
  let paint = sun_brush_paint(brush, opacity)
    .set_style(Stroke)
    .set_stroke_width(width)
    .set_stroke_cap(
      match cap {
        Some(cap) => sun_stroke_cap(cap)
        None => Round
      },
    )
    .set_stroke_join(
      match join {
        Some(join) => sun_stroke_join(join)
        None => Round
      },
    )
  paint
}

///|
fn sun_transform(transform : @core.Transform2D) -> @sun_graphics.Transform {
  @sun_graphics.Transform::affine(
    a=transform.a,
    b=transform.b,
    c=transform.c,
    d=transform.d,
    tx=transform.tx,
    ty=transform.ty,
  )
}

///|
fn sun_path(path : @core.PathSpec) -> @sun_graphics.Path {
  let out = @sun_graphics.Path::new()
  for verb in path.verbs {
    match verb {
      MoveTo(point) => ignore(out.move_to(point.x, point.y))
      LineTo(point) => ignore(out.line_to(point.x, point.y))
      QuadTo(control, point) =>
        ignore(out.quad_to(control.x, control.y, point.x, point.y))
      CubicTo(control1, control2, point) =>
        ignore(
          out.cubic_to(
            control1.x,
            control1.y,
            control2.x,
            control2.y,
            point.x,
            point.y,
          ),
        )
      Close => ignore(out.close())
    }
  }
  out
}

///|
fn SunRasterRenderer::draw_shader_effect(
  self : SunRasterRenderer,
  spec : @core.ShaderEffectSpec,
  opacity : Double,
) -> Unit {
  let frame = spec.frame
  match spec.name {
    "solid" => self.fill_shader_effect_frame(frame, spec.fallback, opacity)
    "checker" =>
      self.draw_checker_effect(frame, spec.fallback, spec.uniforms, opacity)
    "linear-gradient-debug" =>
      self.canvas.fill_rect(
        frame.origin.x,
        frame.origin.y,
        frame.size.width,
        frame.size.height,
        sun_linear_gradient_debug_paint(frame, spec.fallback, opacity),
      )
    "vignette" =>
      self.draw_vignette_effect(frame, spec.fallback, spec.uniforms, opacity)
    "backdrop-blur" => self.draw_backdrop_blur_effect(frame, spec, opacity)
    _ => {
      let fallback_paint = sun_brush_paint(spec.fallback, opacity)
      self.canvas.fill_rect(
        frame.origin.x,
        frame.origin.y,
        frame.size.width,
        frame.size.height,
        fallback_paint,
      )
      self.record_unsupported_command(
        "DrawShaderEffect",
        "unknown shader effect '\{spec.name}' used fallback brush",
      )
    }
  }
}

///|
fn sun_filter_effect(effect : @core.FilterEffect) -> @sun_graphics.PaintFilter {
  match effect {
    Blur(_) => @sun_graphics.PaintFilter::identity()
    Saturate(factor) => @sun_graphics.PaintFilter::saturate(factor)
    Brightness(factor) => @sun_graphics.PaintFilter::brightness(factor)
    Contrast(factor) => @sun_graphics.PaintFilter::contrast(factor)
    ColorMatrix(values) => @sun_graphics.PaintFilter::color_matrix(values)
  }
}

///|
let sun_blur_scratch_byte_cap : Int64 = 4L * 1024L * 1024L

///|
/// The expanded dirty-bounds rectangle to blur instead of the full layer
/// pixmap, or `None` to keep the full-pixmap blur.
///
/// The rectangle is the dirty bounds inflated by `3 * r`, where `r` is the
/// device-space blur radius truncated the same way `sun_box_blur_pixmap`
/// truncates it; the three box passes can reach at most `3r` from a
/// non-zero input pixel. The expansion is clamped to the layer, and the
/// crop only applies when the layer is non-empty, the radius truncates to
/// at least one, the dirty region is non-empty, and the expanded area is
/// at most 60% of the layer area (compared as `5 * crop_area <=
/// 3 * layer_area` so the boundary is exact integer arithmetic).
fn sun_blur_crop_rect(
  dirty_region : @sun_graphics.DirtyRegion,
  layer_width : Int32,
  layer_height : Int32,
  device_radius : Double,
) -> @sun_graphics.PixelRect? {
  guard layer_width > 0 && layer_height > 0 else { return None }
  let r = device_radius.max(0.0).to_int()
  guard r > 0 else { return None }
  guard !dirty_region.is_empty() else { return None }
  match dirty_region.bounds() {
    None => None
    Some(bounds) => {
      let margin = 3 * r
      let x = (bounds.x - margin).max(0)
      let y = (bounds.y - margin).max(0)
      let right = (bounds.right() + margin).min(layer_width)
      let bottom = (bounds.bottom() + margin).min(layer_height)
      guard x < right && y < bottom else { return None }
      let crop_area = (right - x).to_int64() * (bottom - y).to_int64()
      let layer_area = layer_width.to_int64() * layer_height.to_int64()
      guard 5L * crop_area <= 3L * layer_area else { return None }
      Some(
        @sun_graphics.PixelRect::new(x~, y~, width=right - x, height=bottom - y),
      )
    }
  }
}

///|
/// Copy one axis-aligned rectangle of a pixmap into a fresh pixmap of
/// exactly that rectangle's size, row by row.
fn sun_crop_pixmap(
  src : @sun_graphics.Pixmap,
  rect : @sun_graphics.PixelRect,
) -> @sun_graphics.Pixmap {
  let crop = @sun_graphics.Pixmap::new(rect.width, rect.height)
  let src_pixels = src.get_pixels()
  let dst_pixels = crop.get_pixels()
  let src_stride = src.get_width().to_int() * 4
  let dst_stride = rect.width.to_int() * 4
  let row_bytes = rect.width.to_int() * 4
  for row in 0..<rect.height.to_int() {
    FixedArray::unsafe_blit(
      dst_pixels,
      row * dst_stride,
      src_pixels,
      (rect.y.to_int() + row) * src_stride + rect.x.to_int() * 4,
      row_bytes,
    )
  }
  crop
}

///|
fn SunRasterRenderer::sun_box_blur_pixmap(
  self : SunRasterRenderer,
  src : @sun_graphics.Pixmap,
  radius : Double,
) -> @sun_graphics.Pixmap {
  let r = radius.max(0.0).to_int()
  guard r > 0 else { return src }
  let w = src.get_width()
  let h = src.get_height()
  guard w > 0 && h > 0 else { return src }
  // Three-pass box blur approximates a Gaussian kernel, producing much smoother
  // falloff than a single pass while keeping the same effective blur spread.
  // All six directional passes run over the raw interleaved byte buffer with
  // integer sliding windows and a sum → channel lookup table. The fresh output
  // is owned by the caller (and can be retained in a shadow cache); the
  // intermediate scratch is reused across calls when its device size matches
  // and stays under a small byte cap. Large full-window scratches are
  // allocated for that call only instead of pinning tens of megabytes.
  let k = 2 * r + 1
  let lut = sun_blur_lut(k, r)
  let scratch = if w.to_int64() * h.to_int64() * 4L <= sun_blur_scratch_byte_cap {
    match self.blur_scratch {
      Some(cached) =>
        if cached.get_width() == w && cached.get_height() == h {
          cached
        } else {
          let created = @sun_graphics.Pixmap::new(w, h)
          self.blur_scratch = Some(created)
          self.blur_scratch_allocation_count = self.blur_scratch_allocation_count +
            1
          created
        }
      None => {
        let created = @sun_graphics.Pixmap::new(w, h)
        self.blur_scratch = Some(created)
        self.blur_scratch_allocation_count = self.blur_scratch_allocation_count +
          1
        created
      }
    }
  } else {
    @sun_graphics.Pixmap::new(w, h)
  }
  let output = @sun_graphics.Pixmap::new(w, h)
  let a = scratch.get_pixels()
  let b = output.get_pixels()
  let mut source = src.get_pixels()
  for _pass in 0..<3 {
    sun_box_blur_horizontal(source, a, w, h, r, lut)
    sun_box_blur_vertical(a, b, w, h, r, lut)
    source = b
  }
  output
}

///|
/// Return how many reusable blur scratch pixmaps this renderer allocated.
pub fn SunRasterRenderer::blur_scratch_allocation_count(
  self : SunRasterRenderer,
) -> Int32 {
  self.blur_scratch_allocation_count
}

///|
/// Window sum → rounded channel byte, clamped to `0 .. 255`.
///
/// The old per-pixel path computed `floor(sum / k + 0.5)` in doubles. For a
/// non-negative integer sum and odd `k = 2r + 1`, `floor(sum / k + 0.5)` equals
/// the integer division `(sum + r) / k`, so the table is bit-exact for every
/// reachable sum (`0 .. 255 * k`).
fn sun_blur_lut(k : Int32, half : Int32) -> FixedArray[Byte] {
  let size = 255 * k + 1
  let lut : FixedArray[Byte] = FixedArray::make(size, 0)
  for sum in 0..<size {
    lut[sum] = ((sum + half) / k).to_byte()
  }
  lut
}

///|
/// Horizontal box-blur pass: per row, a sliding window over raw RGBA bytes.
///
/// Every index is inside `src`, `dst`, or `lut` by construction (the window
/// endpoints are clamped to the row), so the byte accesses use the unchecked
/// intrinsic: the sampled bounds checks dominated the pass otherwise.
fn sun_box_blur_horizontal(
  src : FixedArray[Byte],
  dst : FixedArray[Byte],
  w : Int32,
  h : Int32,
  r : Int32,
  lut : FixedArray[Byte],
) -> Unit {
  let last_x = w - 1
  for y in 0..<h {
    let row = y * w * 4
    let mut sum_r = 0
    let mut sum_g = 0
    let mut sum_b = 0
    let mut sum_a = 0
    for dx in (0 - r)..<(r + 1) {
      let offset = row + dx.max(0).min(last_x) * 4
      sum_r = sum_r + src.unsafe_get(offset).to_int()
      sum_g = sum_g + src.unsafe_get(offset + 1).to_int()
      sum_b = sum_b + src.unsafe_get(offset + 2).to_int()
      sum_a = sum_a + src.unsafe_get(offset + 3).to_int()
    }
    let mut out = row
    dst.unsafe_set(out, lut.unsafe_get(sum_r))
    dst.unsafe_set(out + 1, lut.unsafe_get(sum_g))
    dst.unsafe_set(out + 2, lut.unsafe_get(sum_b))
    dst.unsafe_set(out + 3, lut.unsafe_get(sum_a))
    for x in 1..<w {
      let leave = row + (x - 1 - r).max(0) * 4
      let enter = row + (x + r).min(last_x) * 4
      sum_r = sum_r +
        src.unsafe_get(enter).to_int() -
        src.unsafe_get(leave).to_int()
      sum_g = sum_g +
        src.unsafe_get(enter + 1).to_int() -
        src.unsafe_get(leave + 1).to_int()
      sum_b = sum_b +
        src.unsafe_get(enter + 2).to_int() -
        src.unsafe_get(leave + 2).to_int()
      sum_a = sum_a +
        src.unsafe_get(enter + 3).to_int() -
        src.unsafe_get(leave + 3).to_int()
      out = row + x * 4
      dst.unsafe_set(out, lut.unsafe_get(sum_r))
      dst.unsafe_set(out + 1, lut.unsafe_get(sum_g))
      dst.unsafe_set(out + 2, lut.unsafe_get(sum_b))
      dst.unsafe_set(out + 3, lut.unsafe_get(sum_a))
    }
  }
}

///|
/// Vertical box-blur pass: a rolling window per column, walked row by row.
///
/// The arithmetic is the same clamped sliding window as the former
/// column-major pass, so every output byte is identical. Visiting one output
/// row at a time keeps source rows and the four per-column sums contiguous in
/// cache instead of touching one column down a 2048-byte stride per iteration:
/// a full-surface blur used to run six column-major passes over the frame.
fn sun_box_blur_vertical(
  src : FixedArray[Byte],
  dst : FixedArray[Byte],
  w : Int32,
  h : Int32,
  r : Int32,
  lut : FixedArray[Byte],
) -> Unit {
  let last_y = h - 1
  let stride = w * 4
  let sums_r : FixedArray[Int32] = FixedArray::make(w, 0)
  let sums_g : FixedArray[Int32] = FixedArray::make(w, 0)
  let sums_b : FixedArray[Int32] = FixedArray::make(w, 0)
  let sums_a : FixedArray[Int32] = FixedArray::make(w, 0)
  // Seed y = 0 with the clamped top edge repeated for negative dy.
  for dy in (0 - r)..<(r + 1) {
    let row = dy.max(0).min(last_y) * stride
    for x in 0..<w {
      let offset = row + x * 4
      sums_r.unsafe_set(
        x,
        sums_r.unsafe_get(x) + src.unsafe_get(offset).to_int(),
      )
      sums_g.unsafe_set(
        x,
        sums_g.unsafe_get(x) + src.unsafe_get(offset + 1).to_int(),
      )
      sums_b.unsafe_set(
        x,
        sums_b.unsafe_get(x) + src.unsafe_get(offset + 2).to_int(),
      )
      sums_a.unsafe_set(
        x,
        sums_a.unsafe_get(x) + src.unsafe_get(offset + 3).to_int(),
      )
    }
  }
  for y in 0..<h {
    let out_row = y * stride
    for x in 0..<w {
      let out = out_row + x * 4
      dst.unsafe_set(out, lut.unsafe_get(sums_r.unsafe_get(x)))
      dst.unsafe_set(out + 1, lut.unsafe_get(sums_g.unsafe_get(x)))
      dst.unsafe_set(out + 2, lut.unsafe_get(sums_b.unsafe_get(x)))
      dst.unsafe_set(out + 3, lut.unsafe_get(sums_a.unsafe_get(x)))
    }
    if y + 1 < h {
      let leave_row = (y - r).max(0).min(last_y) * stride
      let enter_row = (y + r + 1).max(0).min(last_y) * stride
      for x in 0..<w {
        let leave = leave_row + x * 4
        let enter = enter_row + x * 4
        sums_r.unsafe_set(
          x,
          sums_r.unsafe_get(x) +
          src.unsafe_get(enter).to_int() -
          src.unsafe_get(leave).to_int(),
        )
        sums_g.unsafe_set(
          x,
          sums_g.unsafe_get(x) +
          src.unsafe_get(enter + 1).to_int() -
          src.unsafe_get(leave + 1).to_int(),
        )
        sums_b.unsafe_set(
          x,
          sums_b.unsafe_get(x) +
          src.unsafe_get(enter + 2).to_int() -
          src.unsafe_get(leave + 2).to_int(),
        )
        sums_a.unsafe_set(
          x,
          sums_a.unsafe_get(x) +
          src.unsafe_get(enter + 3).to_int() -
          src.unsafe_get(leave + 3).to_int(),
        )
      }
    }
  }
}

///|
fn sun_filter_pixmap(
  src : @sun_graphics.Pixmap,
  filter : @sun_graphics.PaintFilter,
) -> @sun_graphics.Pixmap {
  let w = src.get_width()
  let h = src.get_height()
  let dst = @sun_graphics.Pixmap::new(w, h)
  let pixels = src.get_pixels()
  for y in 0..<h {
    for x in 0..<w {
      let offset = (y * w + x) * 4
      let src_color = @sun_graphics.Color::new(
        r=pixels[offset],
        g=pixels[offset + 1],
        b=pixels[offset + 2],
        a=pixels[offset + 3],
      )
      dst.set_pixel(x, y, filter.apply(src_color))
    }
  }
  dst
}

///|
fn sun_blend_mode(mode : @core.BlendMode) -> @sun_graphics.BlendMode {
  match mode {
    SourceOver => SourceOver
    Multiply => Multiply
    Screen => Screen
    Overlay => Overlay
    Darken => Darken
    Lighten => Lighten
    Add => Add
    Difference => Difference
    Exclusion => Exclusion
    HardLight => HardLight
    SoftLight => SoftLight
    ColorDodge => ColorDodge
    ColorBurn => ColorBurn
    Source => Source
  }
}
