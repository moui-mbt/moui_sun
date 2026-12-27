///|
pub fn SunRasterRenderer::render_frame(
  self : SunRasterRenderer,
  frame : @core.DrawFrame,
) -> @render.RenderFrameResult {
  self.render_frame_inner(frame) catch {
    err => {
      // A partially updated or rejected surface cannot be used as the basis
      // for sub-rect damage. The next non-empty frame must redraw everything.
      self.surface_initialized = false
      self.record_unsupported_command("RenderFrame", err.message())
      @render.RenderFrameResult::new(
        presented=false,
        diagnostics=sun_unsupported_command_events(self),
      )
    }
  }
}

///|
fn SunRasterRenderer::render_frame_inner(
  self : SunRasterRenderer,
  frame : @core.DrawFrame,
) -> @render.RenderFrameResult raise SunRendererError {
  let profile = sun_profile_enabled()
  self.unsupported_command_count = 0
  self.unsupported_command_diagnostics.clear()
  let stats = SunCachedLayerFrameStats::new()
  match frame.damage {
    Empty =>
      // No pixels changed. Do not clear, replay, or present; diagnostics and
      // per-frame cache counters have already been reset above.
      return stats.to_render_frame_result(
        presented=false,
        diagnostics=sun_unsupported_command_events(self),
      )
    _ => ()
  }
  let mut partial = false
  let mut damage_rects : Array[@sun_graphics.PixelRect] = []
  match frame.damage {
    Rects(rects) =>
      match self.damage_pixel_rects(rects) {
        Some(pixel_rects) => {
          if pixel_rects.is_empty() {
            return stats.to_render_frame_result(
              presented=false,
              diagnostics=sun_unsupported_command_events(self),
            )
          }
          if self.surface_initialized {
            match self.platform_view_draw_fn {
              None => {
                partial = true
                damage_rects = pixel_rects
              }
              Some(_) => ()
            }
          }
        }
        None => ()
      }
    _ => ()
  }
  sun_profile_begin_frame()
  let mut setup_us = 0.0
  let mut replay_us = 0.0
  let mut complete = true
  if partial {
    for rect in damage_rects {
      if profile {
        let setup_start = @bench.monotonic_clock_start()
        self.prepare_canvas_for_frame()
        self.canvas.scale(
          sx=self.metrics.scale_factor,
          sy=self.metrics.scale_factor,
        )
        self.canvas.set_damage_clip(sun_pixel_rect_to_canvas_rect(rect))
        self.canvas.clear_clipped(sun_color(frame.clear_color))
        setup_us = setup_us + @bench.monotonic_clock_end(setup_start)
      } else {
        self.prepare_canvas_for_frame()
        self.canvas.scale(
          sx=self.metrics.scale_factor,
          sy=self.metrics.scale_factor,
        )
        self.canvas.set_damage_clip(sun_pixel_rect_to_canvas_rect(rect))
        self.canvas.clear_clipped(sun_color(frame.clear_color))
      }
      let replay_start = @bench.monotonic_clock_start()
      complete = self.render_frame_command_stream(
        frame.commands,
        stats,
        clear_with_clip=true,
      )
      replay_us = replay_us + @bench.monotonic_clock_end(replay_start)
      if !complete {
        break
      }
    }
  } else {
    let setup_start = @bench.monotonic_clock_start()
    self.prepare_canvas_for_frame()
    self.canvas.clear(sun_color(frame.clear_color))
    self.canvas.scale(
      sx=self.metrics.scale_factor,
      sy=self.metrics.scale_factor,
    )
    if profile {
      setup_us = @bench.monotonic_clock_end(setup_start)
    }
    let replay_start = @bench.monotonic_clock_start()
    complete = self.render_frame_command_stream(
      frame.commands,
      stats,
      clear_with_clip=false,
    )
    replay_us = @bench.monotonic_clock_end(replay_start)
  }
  if !complete {
    self.surface_initialized = false
    return stats.to_render_frame_result(
      presented=false,
      diagnostics=sun_unsupported_command_events(self),
    )
  }
  if !partial {
    let platform_view_start = @bench.monotonic_clock_start()
    match self.platform_view_draw_fn {
      Some(draw_fn) => draw_fn()
      None => ()
    }
    sun_profile_add(30, @bench.monotonic_clock_end(platform_view_start))
  }
  let read_start = @bench.monotonic_clock_start()
  let sun_frame = self.read_frame()
  let read_us = @bench.monotonic_clock_end(read_start)
  self.last_frame = Some(sun_frame)
  let present_start = @bench.monotonic_clock_start()
  let presented = if partial {
    match self.target.present_rects {
      Some(present_rects) => present_rects(sun_frame, damage_rects)
      None => (self.target.present)(sun_frame)
    }
  } else {
    (self.target.present)(sun_frame)
  }
  if presented {
    let present_us = @bench.monotonic_clock_end(present_start)
    self.present_count = self.present_count + 1
    self.surface_initialized = true
    sun_profile_report_frame(
      frame.commands.length(),
      setup_us,
      replay_us,
      read_us,
      present_us,
    )
    stats.to_render_frame_result(
      presented=true,
      diagnostics=sun_unsupported_command_events(self),
    )
  } else {
    self.surface_initialized = false
    raise PresentFailed(self.target.description)
  }
}

///|
fn SunRasterRenderer::render_frame_command_stream(
  self : SunRasterRenderer,
  commands : Array[@core.DrawCommand],
  stats : SunCachedLayerFrameStats,
  clear_with_clip~ : Bool,
) -> Bool {
  let canvas_scopes : Array[@render_common.PlanScopeKind] = []
  let opacity_stack : Array[Double] = []
  let blend_mode_stack : Array[@sun_graphics.BlendMode] = []
  let layer_spec_stack : Array[SunLayerScope] = []
  let rounded_clip_transform_stack : Array[@sun_graphics.Transform] = []
  // The command stream is interpreted directly; scope balance is validated in
  // this traversal (canvas scope stack + unclosed-scope report below).
  let complete = self.render_cached_command_range(
    commands,
    0,
    commands.length(),
    canvas_scopes,
    opacity_stack,
    blend_mode_stack,
    layer_spec_stack,
    rounded_clip_transform_stack,
    stats,
    clear_with_clip~,
  )
  if !canvas_scopes.is_empty() {
    for scope in canvas_scopes {
      self.record_unsupported_command(
        @render_common.plan_scope_push_command(scope),
        "command stream ended with an open \{@render_common.plan_scope_name(scope)} scope",
      )
    }
    while !self.canvas_stack.is_empty() {
      match self.canvas_stack.pop() {
        Some(parent_canvas) => self.canvas = parent_canvas
        None => ()
      }
    }
    self.filter_stack.clear()
    self.blur_radius_stack.clear()
    self.rounded_clip_stack.clear()
    self.path_clip_stack.clear()
    rounded_clip_transform_stack.clear()
    while !blend_mode_stack.is_empty() {
      ignore(blend_mode_stack.pop())
    }
    while !layer_spec_stack.is_empty() {
      ignore(layer_spec_stack.pop())
    }
  }
  complete
}

///|
/// Convert logical frame damage to conservative device-pixel rectangles.
///
/// Returns `None` when two rounded device rectangles overlap. Replaying
/// overlapping damage would composite translucent commands twice, so that
/// case falls back to a full redraw instead.
fn SunRasterRenderer::damage_pixel_rects(
  self : SunRasterRenderer,
  rects : Array[@core.Rect],
) -> Array[@sun_graphics.PixelRect]? {
  let width = self.canvas.get_pixmap().get_width()
  let height = self.canvas.get_pixmap().get_height()
  let out : Array[@sun_graphics.PixelRect] = []
  for rect in rects {
    match
      sun_damage_pixel_rect(rect, self.metrics.scale_factor, width, height) {
      Some(pixel_rect) =>
        if !out.any(existing => existing == pixel_rect) {
          out.push(pixel_rect)
        }
      None => ()
    }
  }
  for index in 0..<out.length() {
    for other in (index + 1)..<out.length() {
      if out[index].intersects(out[other]) {
        return None
      }
    }
  }
  Some(out)
}

///|
fn sun_damage_pixel_rect(
  rect : @core.Rect,
  scale : Double,
  surface_width : Int32,
  surface_height : Int32,
) -> @sun_graphics.PixelRect? {
  let left = sun_floor_to_int(rect.origin.x * scale).max(0)
  let top = sun_floor_to_int(rect.origin.y * scale).max(0)
  let right = sun_ceil_to_int((rect.origin.x + rect.size.width) * scale).min(
    surface_width,
  )
  let bottom = sun_ceil_to_int((rect.origin.y + rect.size.height) * scale).min(
    surface_height,
  )
  guard left < right && top < bottom else { return None }
  Some(
    @sun_graphics.PixelRect::new(
      x=left,
      y=top,
      width=right - left,
      height=bottom - top,
    ),
  )
}

///|
fn sun_pixel_rect_to_canvas_rect(
  rect : @sun_graphics.PixelRect,
) -> @sun_graphics.Rect {
  @sun_graphics.Rect::new(
    x=rect.x().to_double(),
    y=rect.y().to_double(),
    width=rect.width().to_double(),
    height=rect.height().to_double(),
  )
}

///|
fn sun_unsupported_command_events(
  renderer : SunRasterRenderer,
) -> Array[@diagnostics.DiagnosticEvent] {
  renderer.unsupported_command_diagnostics.map(diagnostic => {
    @diagnostics.DiagnosticEvent::new(
      code="renderer.unsupported_command",
      severity=@diagnostics.DiagnosticSeverity::Warning,
      domain=@diagnostics.DiagnosticDomain::Render,
      message=diagnostic.reason(),
      source=diagnostic.command(),
    )
  })
}
