///|
/// The Vulkan proof route owns only the visual command subset. The guaranteed
/// CPU backend is bound alongside it so text measurement, image resources,
/// platform views, and the one-shot fallback all stay on the already-proven
/// raster path. Nothing here retries Vulkan after a fallback.
priv struct SunVulkanHybridBackend {
  vulkan : @vulkan.SunVulkanBackend
  cpu : SunCpuBackend
  mut fallback_active : Bool
  mut vulkan_disposed : Bool
  mut recovery_count : Int32
  mut present_count : Int32
}

///|
fn SunVulkanHybridBackend::new(
  vulkan : @vulkan.SunVulkanBackend,
  cpu : SunCpuBackend,
) -> SunVulkanHybridBackend {
  {
    vulkan,
    cpu,
    fallback_active: false,
    vulkan_disposed: false,
    recovery_count: 0,
    present_count: 0,
  }
}

///|
fn SunVulkanHybridBackend::dispose_vulkan(
  self : SunVulkanHybridBackend,
) -> Unit {
  if !self.vulkan_disposed {
    self.vulkan_disposed = true
    @backend.SunBackend::sun_backend_dispose(self.vulkan)
  }
}

///|
fn SunVulkanHybridBackend::activate_fallback(
  self : SunVulkanHybridBackend,
) -> Unit {
  if !self.fallback_active {
    self.fallback_active = true
    self.recovery_count = self.recovery_count + 1
  }
  self.dispose_vulkan()
}

///|
fn SunVulkanHybridBackend::fallback_frame(
  frame : @core.DrawFrame,
) -> @core.DrawFrame {
  // The CPU canvas may not contain pixels Vulkan painted before this failure.
  // Force a full-surface repaint so the fallback frame is self-contained rather
  // than an incremental patch over an empty canvas.
  @core.DrawFrame::new(
    commands=frame.commands,
    platform_views=frame.platform_views,
    overlay_bounds=frame.overlay_bounds,
    damage=@core.DamageRegion::full("vulkan fallback"),
    clear_color=frame.clear_color,
    semantics=frame.semantics,
  )
}

///|
fn SunVulkanHybridBackend::submit(
  self : SunVulkanHybridBackend,
  frame : @core.DrawFrame,
) -> @render.RenderFrameResult {
  if self.fallback_active {
    let result = @backend.SunBackend::sun_backend_submit(self.cpu, frame)
    if result.presented {
      self.present_count = self.present_count + 1
    }
    return result
  }
  if !@vulkan.vulkan_frame_supported(frame) &&
    !@vulkan.vulkan_image_frame_supported(frame) {
    self.activate_fallback()
    let result = @backend.SunBackend::sun_backend_submit(
      self.cpu,
      SunVulkanHybridBackend::fallback_frame(frame),
    )
    if result.presented {
      self.present_count = self.present_count + 1
    }
    return result
  }
  let result = @backend.SunBackend::sun_backend_submit(self.vulkan, frame)
  if result.presented {
    self.present_count = self.present_count + 1
    return result
  }
  self.activate_fallback()
  let fallback = @backend.SunBackend::sun_backend_submit(
    self.cpu,
    SunVulkanHybridBackend::fallback_frame(frame),
  )
  if fallback.presented {
    self.present_count = self.present_count + 1
  }
  fallback
}

///|
fn SunVulkanHybridBackend::to_renderer_session(
  self : SunVulkanHybridBackend,
) -> @render.RendererSession {
  @render.RendererSession::new(
    resize=metrics => {
      if !self.fallback_active {
        @backend.SunBackend::sun_backend_resize(self.vulkan, metrics)
      }
      @backend.SunBackend::sun_backend_resize(self.cpu, metrics)
    },
    render_frame=submission => self.submit(submission.frame()),
    text_system=() => self.cpu.renderer.text_system(),
    present_count=() => self.present_count,
    recover=_reason => {
      if self.fallback_active {
        @render.RecoverySucceeded
      } else {
        self.activate_fallback()
        @render.FallbackToCpu
      }
    },
    dispose=() => {
      self.dispose_vulkan()
      @backend.SunBackend::sun_backend_dispose(self.cpu)
    },
    image_records=() => self.cpu.renderer.image_resources(),
    apply_image_load_completion=completion => {
      self.cpu.renderer.apply_image_resource_load_completion(completion)
    },
    image_source=self.cpu.image_source,
    image_decoder=self.cpu.image_decoder,
    platform_view=@render.RendererPlatformViewCapability::new(
      draw_platform_view_pixels=fn(
        pixels,
        src_width,
        src_height,
        src_stride,
        dst_x,
        dst_y,
        dst_width,
        dst_height,
      ) {
        self.cpu.renderer.draw_platform_view_pixels(
          pixels, src_width, src_height, src_stride, dst_x, dst_y, dst_width, dst_height,
        )
      },
      set_platform_view_draw_fn=draw_fn => {
        self.cpu.renderer.set_platform_view_draw_fn(draw_fn)
      },
    ),
    gpu_recovery=@render.RendererGpuRecoveryCapability::new(
      inject_context_loss=() => self.activate_fallback(),
      gpu_recovery_count=() => self.recovery_count,
      gpu_fallback_active=() => self.fallback_active,
    ),
  )
}
