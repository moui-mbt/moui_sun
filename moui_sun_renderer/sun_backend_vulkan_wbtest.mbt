///|
fn vulkan_test_surface(presented : Ref[Bool]) -> @render.HostSurface {
  @render.HostSurface::new(
    surface_id="vulkan-hybrid-test",
    metrics=@core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=32.0, height=32.0),
    ),
    cpu_present=Some(
      @render.PresentTarget::new(description="vulkan hybrid test presenter", present=frame => {
        if frame.width() != 32 || frame.height() != 32 {
          return false
        }
        presented.val = true
        true
      }),
    ),
  )
}

///|
test "Vulkan hybrid falls back to its pre-bound CPU session once when an image source is unavailable" {
  let probe = @vulkan.vulkan_probe()
  if probe.status != @vulkan.SunVulkanReady {
    println("SKIP: MoUI Vulkan hybrid test skipped: " + probe.status.label())
    return
  }
  let presented = Ref(false)
  let surface = vulkan_test_surface(presented)
  let vulkan = match
    @vulkan.SunVulkanBackend::bind_with_probe(surface, probe~) {
    Ok(vulkan) => vulkan
    Err(message) => fail("Vulkan test bind failed: " + message)
  }
  let cpu = SunCpuBackend::new(
    surface.metrics(),
    SunPresentTarget::new(description="vulkan hybrid CPU fallback", present=_frame => {
      presented.val = true
      true
    }),
    async_image_loading=false,
  ) catch {
    err => fail("CPU fallback bind failed: " + err.message())
  }
  let session = SunVulkanHybridBackend::new(vulkan, cpu).to_renderer_session()
  let supported = @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      FillRect(
        @core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
        @core.Color::rgba(r=1.0, g=0.0, b=0.0),
      ),
    ],
    damage=@core.DamageRegion::full("vulkan hybrid supported"),
    clear_color=@core.Color::white(),
  )
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=supported,
    ),
  )
  assert_true(first.presented)
  assert_true(!session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 0)
  let unsupported = @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      DrawImage(
        @core.ImageRun::new(
          "missing.png",
          @core.Rect::new(x=4.0, y=4.0, width=8.0, height=8.0),
        ),
      ),
    ],
    damage=@core.DamageRegion::full("vulkan hybrid gate-rejected image"),
    clear_color=@core.Color::white(),
  )
  assert_true(!@vulkan.vulkan_frame_supported(unsupported))
  // The image gate accepts the single run, but this backend was bound with
  // no image source, so the submit fails and the one-shot CPU fallback fires.
  assert_true(@vulkan.vulkan_image_frame_supported(unsupported))
  let second = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=unsupported,
    ),
  )
  assert_true(second.presented)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  let third = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=2),
      frame=supported,
    ),
  )
  assert_true(third.presented)
  assert_eq(session.gpu_recovery_count(), 1)
  session.dispose()
}

///|
test "Vulkan hybrid falls back to its pre-bound CPU session once on gate-rejected multi-stop conic brush" {
  let probe = @vulkan.vulkan_probe()
  if probe.status != @vulkan.SunVulkanReady {
    println(
      "SKIP: MoUI Vulkan hybrid conic test skipped: " + probe.status.label(),
    )
    return
  }
  let presented = Ref(false)
  let surface = vulkan_test_surface(presented)
  let vulkan = match
    @vulkan.SunVulkanBackend::bind_with_probe(surface, probe~) {
    Ok(vulkan) => vulkan
    Err(message) => fail("Vulkan test bind failed: " + message)
  }
  let cpu = SunCpuBackend::new(
    surface.metrics(),
    SunPresentTarget::new(description="vulkan hybrid conic CPU fallback", present=_frame => {
      presented.val = true
      true
    }),
    async_image_loading=false,
  ) catch {
    err => fail("CPU fallback bind failed: " + err.message())
  }
  let session = SunVulkanHybridBackend::new(vulkan, cpu).to_renderer_session()
  let supported = @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      FillRect(
        @core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
        @core.Color::rgba(r=1.0, g=0.0, b=0.0),
      ),
    ],
    damage=@core.DamageRegion::full("vulkan hybrid conic supported"),
    clear_color=@core.Color::white(),
  )
  let conic = @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      FillRoundedRectBrush(
        @core.RoundedRect::new(
          rect=@core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
          radius=4.0,
        ),
        @core.Brush::conic(center=@core.Point::new(x=8.0, y=8.0), stops=[
          @core.GradientStop::new(
            color=@core.Color::rgba(r=1.0, g=0.0, b=0.0),
            at=0.0,
          ),
          @core.GradientStop::new(
            color=@core.Color::rgba(r=0.0, g=0.0, b=1.0),
            at=0.5,
          ),
          @core.GradientStop::new(
            color=@core.Color::rgba(r=0.0, g=1.0, b=0.0),
            at=1.0,
          ),
        ]),
      ),
    ],
    damage=@core.DamageRegion::full("vulkan hybrid gate-rejected conic brush"),
    clear_color=@core.Color::white(),
  )
  assert_true(!@vulkan.vulkan_frame_supported(conic))
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=conic,
    ),
  )
  assert_true(first.presented)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  let second = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=supported,
    ),
  )
  assert_true(second.presented)
  assert_eq(session.gpu_recovery_count(), 1)
  session.dispose()
}

///|
test "Vulkan hybrid renders single and bounded two-image DrawImage on the GPU and falls back once at bound+1" {
  let probe = @vulkan.vulkan_probe()
  if probe.status != @vulkan.SunVulkanReady {
    println(
      "SKIP: MoUI Vulkan hybrid image test skipped: " + probe.status.label(),
    )
    return
  }
  let presented = Ref(false)
  let surface = vulkan_test_surface(presented)
  let png = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => fail("Vulkan hybrid image PNG must decode")
  }
  let second_png = @base64.decode(
    @proof.sun_gpu_proof_second_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => fail("Vulkan hybrid second image PNG must decode")
  }
  let image_source = @render.HostImageSource::new(read=source => {
    if source == "second.png" {
      Some(second_png)
    } else {
      Some(png)
    }
  })
  let vulkan = match
    @vulkan.SunVulkanBackend::bind_with_probe(surface, probe~, image_source~) {
    Ok(vulkan) => vulkan
    Err(message) => fail("Vulkan test bind failed: " + message)
  }
  let cpu = SunCpuBackend::new(
    surface.metrics(),
    SunPresentTarget::new(description="vulkan hybrid image CPU fallback", present=_frame => {
      presented.val = true
      true
    }),
    async_image_loading=false,
  ) catch {
    err => fail("CPU fallback bind failed: " + err.message())
  }
  let session = SunVulkanHybridBackend::new(vulkan, cpu).to_renderer_session()
  let image_frame = @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      DrawImage(
        @core.ImageRun::new(
          "texture.png",
          @core.Rect::new(x=4.0, y=4.0, width=16.0, height=16.0),
          fit=@core.Stretch,
        ),
      ),
    ],
    damage=@core.DamageRegion::full("vulkan hybrid single image"),
    clear_color=@core.Color::white(),
  )
  assert_true(@vulkan.vulkan_image_frame_supported(image_frame))
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=image_frame,
    ),
  )
  assert_true(first.presented)
  assert_true(!session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 0)
  assert_eq(session.present_count(), 1)
  let two_images = @core.DrawFrame::new(
    commands=image_frame.commands +
      [
        DrawImage(
          @core.ImageRun::new(
            "second.png",
            @core.Rect::new(x=20.0, y=4.0, width=8.0, height=8.0),
            fit=@core.Stretch,
          ),
        ),
      ],
    damage=@core.DamageRegion::full("vulkan hybrid two images"),
    clear_color=@core.Color::white(),
  )
  let second = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=two_images,
    ),
  )
  assert_true(second.presented)
  assert_true(@vulkan.vulkan_image_frame_supported(two_images))
  assert_true(!session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 0)
  assert_eq(session.present_count(), 2)
  let three_images = @core.DrawFrame::new(
    commands=two_images.commands +
      [
        DrawImage(
          @core.ImageRun::new(
            "third.png",
            @core.Rect::new(x=28.0, y=20.0, width=4.0, height=4.0),
            fit=@core.Stretch,
          ),
        ),
      ],
    damage=@core.DamageRegion::full("vulkan hybrid three images"),
    clear_color=@core.Color::white(),
  )
  assert_true(!@vulkan.vulkan_image_frame_supported(three_images))
  let third = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=2),
      frame=three_images,
    ),
  )
  assert_true(third.presented)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  session.dispose()
}
