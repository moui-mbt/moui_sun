///|
priv struct GlesHybridTestDevice {
  frame_supported : Bool
  present_ok : Bool
  mut submit_calls : Int32
  mut resize_calls : Int32
  mut dispose_calls : Int32
}

///|
impl SunGlesHybridDevice for GlesHybridTestDevice with fn gles_frame_supported(
  self,
  _frame,
) {
  self.frame_supported
}

///|
impl SunGlesHybridDevice for GlesHybridTestDevice with fn gles_image_frame_supported(
  _self,
  _frame,
) {
  false
}

///|
impl SunGlesHybridDevice for GlesHybridTestDevice with fn gles_resize(
  self,
  _metrics,
) {
  self.resize_calls = self.resize_calls + 1
}

///|
impl SunGlesHybridDevice for GlesHybridTestDevice with fn gles_submit(
  self,
  _frame,
) {
  self.submit_calls = self.submit_calls + 1
  @render.RenderFrameResult::new(presented=self.present_ok)
}

///|
impl SunGlesHybridDevice for GlesHybridTestDevice with fn gles_dispose(self) {
  self.dispose_calls = self.dispose_calls + 1
}

///|
fn gles_hybrid_test_metrics() -> @core.SurfaceMetrics {
  @core.SurfaceMetrics::from_logical(
    size=@core.Size::new(width=16.0, height=16.0),
  )
}

///|
fn gles_hybrid_test_cpu(
  presented : Ref[Int32],
) -> SunCpuBackend raise SunRendererError {
  let target = SunPresentTarget::new(
    description="gles hybrid test CPU fallback",
    present=_frame => {
      presented.val = presented.val + 1
      true
    },
  )
  SunCpuBackend::new(
    gles_hybrid_test_metrics(),
    target,
    async_image_loading=false,
  )
}

///|
fn gles_hybrid_supported_frame() -> @core.DrawFrame {
  @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      FillRect(
        @core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
        @core.Color::rgba(r=1.0, g=0.0, b=0.0),
      ),
    ],
    damage=@core.DamageRegion::full("gles hybrid supported"),
    clear_color=@core.Color::white(),
  )
}

///|
fn gles_hybrid_unsupported_frame() -> @core.DrawFrame {
  @core.DrawFrame::new(
    commands=[
      DrawPath(
        @core.PathSpec::new(
          verbs=[
            @core.MoveTo(@core.Point::new(x=0.0, y=0.0)),
            @core.LineTo(@core.Point::new(x=4.0, y=0.0)),
            @core.LineTo(@core.Point::new(x=4.0, y=4.0)),
            @core.Close,
          ],
          fill=Some(@core.Brush::solid(@core.Color::black())),
        ),
      ),
    ],
    damage=@core.DamageRegion::full("gles hybrid unsupported"),
    clear_color=@core.Color::white(),
  )
}

///|
test "GLES hybrid failed GPU submission activates CPU once and never retries GLES per frame" {
  let cpu_presented = Ref(0)
  let device = GlesHybridTestDevice::{
    frame_supported: true,
    present_ok: false,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = gles_hybrid_test_cpu(cpu_presented)
  let hybrid = SunGlesHybridBackend::new_with_device(
    device as &SunGlesHybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=gles_hybrid_supported_frame(),
    ),
  )
  assert_true(first.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 1)
  assert_true(hybrid.gles_disposed)
  assert_eq(device.dispose_calls, 1)
  assert_true(!hybrid.fallback_pending_repaint)
  let second = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=gles_hybrid_supported_frame(),
    ),
  )
  assert_true(second.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(cpu_presented.val, 2)
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 2)
  session.dispose()
}

///|
test "GLES hybrid gates unsupported commands before submission and repaints fully on CPU" {
  let cpu_presented = Ref(0)
  let device = GlesHybridTestDevice::{
    frame_supported: false,
    present_ok: true,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = gles_hybrid_test_cpu(cpu_presented)
  let hybrid = SunGlesHybridBackend::new_with_device(
    device as &SunGlesHybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let result = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=gles_hybrid_unsupported_frame(),
    ),
  )
  assert_true(result.presented)
  assert_eq(device.submit_calls, 0)
  assert_eq(device.dispose_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  assert_true(!hybrid.fallback_pending_repaint)
  let partial = @core.DrawFrame::new(
    commands=[Clear(@core.Color::black())],
    damage=@core.DamageRegion::from_rects(
      [@core.Rect::new(x=1.0, y=1.0, width=4.0, height=4.0)],
      @core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
    ),
    clear_color=@core.Color::black(),
  )
  let fallback = SunGlesHybridBackend::fallback_frame(partial)
  assert_eq(fallback.damage.kind(), "full")
  assert_eq(fallback.damage.full_reason(), "gles fallback")
  assert_eq(fallback.clear_color, partial.clear_color)
  assert_eq(fallback.commands, partial.commands)
  session.dispose()
}

///|
test "GLES hybrid context loss activates fallback once and requires a full repaint" {
  let cpu_presented = Ref(0)
  let device = GlesHybridTestDevice::{
    frame_supported: true,
    present_ok: true,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = gles_hybrid_test_cpu(cpu_presented)
  let hybrid = SunGlesHybridBackend::new_with_device(
    device as &SunGlesHybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=gles_hybrid_supported_frame(),
    ),
  )
  assert_true(first.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(cpu_presented.val, 0)
  assert_eq(session.gpu_recovery_count(), 0)
  session.inject_context_loss()
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(device.dispose_calls, 1)
  assert_true(hybrid.fallback_pending_repaint)
  session.inject_context_loss()
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(device.dispose_calls, 1)
  match session.recover("injected GLES context loss") {
    @render.RecoverySucceeded => ()
    _ => fail("an already active CPU fallback must report recovery success")
  }
  let next = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=gles_hybrid_supported_frame(),
    ),
  )
  assert_true(next.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 2)
  assert_true(!hybrid.fallback_pending_repaint)
  session.dispose()
}

///|
test "GLES hybrid disposal releases GLES once and is idempotent" {
  let cpu_presented = Ref(0)
  let device = GlesHybridTestDevice::{
    frame_supported: true,
    present_ok: true,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = gles_hybrid_test_cpu(cpu_presented)
  let session = SunGlesHybridBackend::new_with_device(
    device as &SunGlesHybridDevice,
    cpu,
  ).to_renderer_session()
  session.dispose()
  assert_eq(device.dispose_calls, 1)
  session.dispose()
  assert_eq(device.dispose_calls, 1)
}

///|
fn real_gles_hybrid_surface(presented : Ref[Int32]) -> @render.HostSurface {
  @render.HostSurface::new(
    surface_id="gles-real-hybrid-test",
    metrics=gles_hybrid_test_metrics(),
    cpu_present=Some(
      @render.PresentTarget::new(
        description="gles real hybrid test presenter",
        present=_frame => {
          presented.val = presented.val + 1
          true
        },
      ),
    ),
  )
}

///|
test "real GLES hybrid paints a supported frame, falls back once, and disposes idempotently" {
  let probe = @gles.gles_probe()
  if probe.status != @gles.SunGlesReady {
    println("SKIP: MoUI GLES hybrid test skipped: " + probe.status.label())
    return
  }
  let presented = Ref(0)
  let surface = real_gles_hybrid_surface(presented)
  let gles = match @gles.SunGlesBackend::bind_with_probe(surface, probe~) {
    Ok(gles) => gles
    Err(message) => fail("GLES test bind failed: " + message)
  }
  let target = SunPresentTarget::new(
    description="gles real hybrid CPU fallback",
    present=_frame => {
      presented.val = presented.val + 1
      true
    },
  )
  let cpu = SunCpuBackend::new(
    surface.metrics(),
    target,
    async_image_loading=false,
  ) catch {
    err => fail("CPU fallback bind failed: " + err.message())
  }
  let session = SunGlesHybridBackend::new(gles, cpu).to_renderer_session()
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=gles_hybrid_supported_frame(),
    ),
  )
  assert_true(first.presented)
  assert_eq(presented.val, 1)
  assert_eq(session.gpu_recovery_count(), 0)
  assert_true(!session.gpu_fallback_active())
  let second = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=gles_hybrid_unsupported_frame(),
    ),
  )
  assert_true(second.presented)
  assert_eq(presented.val, 2)
  assert_eq(session.gpu_recovery_count(), 1)
  assert_true(session.gpu_fallback_active())
  let third = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=2),
      frame=gles_hybrid_supported_frame(),
    ),
  )
  assert_true(third.presented)
  assert_eq(presented.val, 3)
  assert_eq(session.gpu_recovery_count(), 1)
  session.dispose()
  session.dispose()
}

///|
priv struct GlesGateHybridTestDevice {
  mut submit_calls : Int32
  mut dispose_calls : Int32
}

///|
impl SunGlesHybridDevice for GlesGateHybridTestDevice with fn gles_frame_supported(
  _self,
  frame,
) {
  @gles.gles_frame_supported(frame)
}

///|
impl SunGlesHybridDevice for GlesGateHybridTestDevice with fn gles_image_frame_supported(
  _self,
  frame,
) {
  @gles.gles_image_frame_supported(frame)
}

///|
impl SunGlesHybridDevice for GlesGateHybridTestDevice with fn gles_resize(
  _self,
  _metrics,
) {
  ()
}

///|
impl SunGlesHybridDevice for GlesGateHybridTestDevice with fn gles_submit(
  self,
  _frame,
) {
  self.submit_calls = self.submit_calls + 1
  @render.RenderFrameResult::new(presented=false)
}

///|
impl SunGlesHybridDevice for GlesGateHybridTestDevice with fn gles_dispose(self) {
  self.dispose_calls = self.dispose_calls + 1
}

///|
test "GLES bounded two-image DrawImage is GPU-accepted and bound+1 falls back once" {
  let cpu_presented = Ref(0)
  let device = GlesGateHybridTestDevice::{ submit_calls: 0, dispose_calls: 0, }
  let cpu = gles_hybrid_test_cpu(cpu_presented)
  let hybrid = SunGlesHybridBackend::new_with_device(
    device as &SunGlesHybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let single_image = @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      DrawImage(
        @core.ImageRun::new(
          "missing.png",
          @core.Rect::new(x=4.0, y=4.0, width=8.0, height=8.0),
        ),
      ),
    ],
    damage=@core.DamageRegion::full("gles single image"),
    clear_color=@core.Color::white(),
  )
  assert_true(!@gles.gles_frame_supported(single_image))
  assert_true(@gles.gles_image_frame_supported(single_image))
  assert_true(!session.gpu_fallback_active())
  let two_images = @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      DrawImage(
        @core.ImageRun::new(
          "first.png",
          @core.Rect::new(x=4.0, y=4.0, width=8.0, height=8.0),
        ),
      ),
      DrawImage(
        @core.ImageRun::new(
          "second.png",
          @core.Rect::new(x=12.0, y=4.0, width=8.0, height=8.0),
        ),
      ),
    ],
    damage=@core.DamageRegion::full("gles two images"),
    clear_color=@core.Color::white(),
  )
  assert_true(@gles.gles_image_frame_supported(two_images))
  let three_images = @core.DrawFrame::new(
    commands=two_images.commands +
      [
        DrawImage(
          @core.ImageRun::new(
            "third.png",
            @core.Rect::new(x=20.0, y=4.0, width=8.0, height=8.0),
          ),
        ),
      ],
    damage=@core.DamageRegion::full("gles three images"),
    clear_color=@core.Color::white(),
  )
  assert_true(!@gles.gles_image_frame_supported(three_images))
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=three_images,
    ),
  )
  assert_true(first.presented)
  assert_eq(device.submit_calls, 0)
  assert_eq(device.dispose_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 1)
  let second = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=gles_hybrid_supported_frame(),
    ),
  )
  assert_true(second.presented)
  assert_eq(device.submit_calls, 0)
  assert_eq(device.dispose_calls, 1)
  assert_eq(cpu_presented.val, 2)
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 2)
  session.dispose()
  assert_eq(device.dispose_calls, 1)
}

///|
test "GLES gate-rejected multi-stop conic brush takes the CPU fallback once and never retries" {
  let cpu_presented = Ref(0)
  let device = GlesGateHybridTestDevice::{ submit_calls: 0, dispose_calls: 0, }
  let cpu = gles_hybrid_test_cpu(cpu_presented)
  let hybrid = SunGlesHybridBackend::new_with_device(
    device as &SunGlesHybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let conic_frame = @core.DrawFrame::new(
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
    damage=@core.DamageRegion::full("gles gate-rejected conic brush"),
    clear_color=@core.Color::white(),
  )
  assert_true(!@gles.gles_frame_supported(conic_frame))
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=conic_frame,
    ),
  )
  assert_true(first.presented)
  assert_eq(device.submit_calls, 0)
  assert_eq(device.dispose_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 1)
  assert_true(!hybrid.fallback_pending_repaint)
  let second = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=gles_hybrid_supported_frame(),
    ),
  )
  assert_true(second.presented)
  assert_eq(device.submit_calls, 0)
  assert_eq(device.dispose_calls, 1)
  assert_eq(cpu_presented.val, 2)
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 2)
  assert_true(!hybrid.fallback_pending_repaint)
  session.dispose()
  assert_eq(device.dispose_calls, 1)
}
