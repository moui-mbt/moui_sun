///|
priv struct D3d12HybridTestDevice {
  mut frame_supported : Bool
  present_ok : Bool
  mut submit_calls : Int32
  mut resize_calls : Int32
  mut dispose_calls : Int32
}

///|
impl SunD3D12HybridDevice for D3d12HybridTestDevice with fn d3d12_frame_supported(
  self,
  _frame,
) {
  self.frame_supported
}

///|
impl SunD3D12HybridDevice for D3d12HybridTestDevice with fn d3d12_image_frame_supported(
  _self,
  _frame,
) {
  false
}

///|
impl SunD3D12HybridDevice for D3d12HybridTestDevice with fn d3d12_resize(
  self,
  _metrics,
) {
  self.resize_calls = self.resize_calls + 1
}

///|
impl SunD3D12HybridDevice for D3d12HybridTestDevice with fn d3d12_submit(
  self,
  _frame,
) {
  self.submit_calls = self.submit_calls + 1
  @render.RenderFrameResult::new(presented=self.present_ok)
}

///|
impl SunD3D12HybridDevice for D3d12HybridTestDevice with fn d3d12_dispose(self) {
  self.dispose_calls = self.dispose_calls + 1
}

///|
fn d3d12_hybrid_test_metrics() -> @core.SurfaceMetrics {
  @core.SurfaceMetrics::from_logical(
    size=@core.Size::new(width=16.0, height=16.0),
  )
}

///|
fn d3d12_hybrid_test_cpu(
  presented : Ref[Int32],
) -> SunCpuBackend raise SunRendererError {
  let target = SunPresentTarget::new(
    description="d3d12 hybrid test CPU fallback",
    present=_frame => {
      presented.val = presented.val + 1
      true
    },
  )
  SunCpuBackend::new(
    d3d12_hybrid_test_metrics(),
    target,
    async_image_loading=false,
  )
}

///|
fn d3d12_hybrid_supported_frame() -> @core.DrawFrame {
  @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      FillRect(
        @core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
        @core.Color::rgba(r=1.0, g=0.0, b=0.0),
      ),
    ],
    damage=@core.DamageRegion::full("d3d12 hybrid supported"),
    clear_color=@core.Color::white(),
  )
}

///|
fn d3d12_hybrid_unsupported_frame() -> @core.DrawFrame {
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
    damage=@core.DamageRegion::full("d3d12 hybrid unsupported"),
    clear_color=@core.Color::white(),
  )
}

///|
test "D3D12 hybrid renders a supported GPU frame then gates unsupported commands to CPU once" {
  let cpu_presented = Ref(0)
  let device = D3d12HybridTestDevice::{
    frame_supported: true,
    present_ok: true,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = d3d12_hybrid_test_cpu(cpu_presented)
  let hybrid = SunD3D12HybridBackend::new_with_device(
    device as &SunD3D12HybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=d3d12_hybrid_supported_frame(),
    ),
  )
  assert_true(first.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(cpu_presented.val, 0)
  assert_eq(session.present_count(), 1)
  assert_true(!session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 0)

  device.frame_supported = false
  let gated = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=d3d12_hybrid_unsupported_frame(),
    ),
  )
  assert_true(gated.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(device.dispose_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 2)
  assert_true(!hybrid.fallback_pending_repaint)

  device.frame_supported = true
  let after_fallback = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=2),
      frame=d3d12_hybrid_supported_frame(),
    ),
  )
  assert_true(after_fallback.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(cpu_presented.val, 2)
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 3)
  session.dispose()
}

///|
test "D3D12 hybrid failed GPU submission activates CPU once with a full repaint and never retries" {
  let cpu_presented = Ref(0)
  let device = D3d12HybridTestDevice::{
    frame_supported: true,
    present_ok: false,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = d3d12_hybrid_test_cpu(cpu_presented)
  let hybrid = SunD3D12HybridBackend::new_with_device(
    device as &SunD3D12HybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=d3d12_hybrid_supported_frame(),
    ),
  )
  assert_true(first.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(device.dispose_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 1)
  assert_true(!hybrid.fallback_pending_repaint)

  let second = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=d3d12_hybrid_supported_frame(),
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
test "D3D12 hybrid context loss activates fallback once and forces a full repaint" {
  let cpu_presented = Ref(0)
  let device = D3d12HybridTestDevice::{
    frame_supported: true,
    present_ok: true,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = d3d12_hybrid_test_cpu(cpu_presented)
  let hybrid = SunD3D12HybridBackend::new_with_device(
    device as &SunD3D12HybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=d3d12_hybrid_supported_frame(),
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
  match session.recover("injected D3D12 context loss") {
    @render.RecoverySucceeded => ()
    _ => fail("an already active CPU fallback must report recovery success")
  }
  let next = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=1),
      frame=d3d12_hybrid_supported_frame(),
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
test "D3D12 hybrid fallback frame replaces partial damage with a full repaint" {
  let partial = @core.DrawFrame::new(
    commands=[Clear(@core.Color::black())],
    damage=@core.DamageRegion::from_rects(
      [@core.Rect::new(x=1.0, y=1.0, width=4.0, height=4.0)],
      @core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
    ),
    clear_color=@core.Color::black(),
  )
  let fallback = SunD3D12HybridBackend::fallback_frame(partial)
  assert_eq(fallback.damage.kind(), "full")
  assert_eq(fallback.damage.full_reason(), "d3d12 fallback")
  assert_eq(fallback.clear_color, partial.clear_color)
  assert_eq(fallback.commands, partial.commands)
}

///|
test "D3D12 hybrid disposal releases GPU and CPU once and is idempotent" {
  let cpu_presented = Ref(0)
  let device = D3d12HybridTestDevice::{
    frame_supported: true,
    present_ok: true,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = d3d12_hybrid_test_cpu(cpu_presented)
  let hybrid = SunD3D12HybridBackend::new_with_device(
    device as &SunD3D12HybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  session.dispose()
  assert_eq(device.dispose_calls, 1)
  assert_true(hybrid.cpu_disposed)
  session.dispose()
  assert_eq(device.dispose_calls, 1)
  assert_true(hybrid.cpu_disposed)
}

///|
priv struct D3d12GateHybridTestDevice {
  mut submit_calls : Int32
  mut dispose_calls : Int32
}

///|
impl SunD3D12HybridDevice for D3d12GateHybridTestDevice with fn d3d12_frame_supported(
  _self,
  frame,
) {
  @d3d12.d3d12_frame_supported(frame)
}

///|
impl SunD3D12HybridDevice for D3d12GateHybridTestDevice with fn d3d12_image_frame_supported(
  _self,
  frame,
) {
  @d3d12.d3d12_image_frame_supported(frame)
}

///|
impl SunD3D12HybridDevice for D3d12GateHybridTestDevice with fn d3d12_resize(
  _self,
  _metrics,
) {
  ()
}

///|
impl SunD3D12HybridDevice for D3d12GateHybridTestDevice with fn d3d12_submit(
  self,
  _frame,
) {
  self.submit_calls = self.submit_calls + 1
  @render.RenderFrameResult::new(presented=false)
}

///|
impl SunD3D12HybridDevice for D3d12GateHybridTestDevice with fn d3d12_dispose(
  self,
) {
  self.dispose_calls = self.dispose_calls + 1
}

///|
test "D3D12 gate-rejected strokes take the CPU fallback once and never retry the GPU" {
  let cpu_presented = Ref(0)
  let device = D3d12GateHybridTestDevice::{ submit_calls: 0, dispose_calls: 0, }
  let cpu = d3d12_hybrid_test_cpu(cpu_presented)
  let hybrid = SunD3D12HybridBackend::new_with_device(
    device as &SunD3D12HybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let stroke_frame = @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      StrokeRect(
        @core.Rect::new(x=4.0, y=4.0, width=8.0, height=8.0),
        @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
        2.0,
      ),
    ],
    damage=@core.DamageRegion::full("d3d12 gate-rejected stroke"),
    clear_color=@core.Color::white(),
  )
  assert_true(!@d3d12.d3d12_frame_supported(stroke_frame))
  let first = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame=stroke_frame,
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
      frame=stroke_frame,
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

///|
test "D3D12 gate-rejected multi-stop conic brush takes the CPU fallback once and never retries" {
  let cpu_presented = Ref(0)
  let device = D3d12GateHybridTestDevice::{ submit_calls: 0, dispose_calls: 0, }
  let cpu = d3d12_hybrid_test_cpu(cpu_presented)
  let hybrid = SunD3D12HybridBackend::new_with_device(
    device as &SunD3D12HybridDevice,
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
    damage=@core.DamageRegion::full("d3d12 gate-rejected conic brush"),
    clear_color=@core.Color::white(),
  )
  assert_true(!@d3d12.d3d12_frame_supported(conic_frame))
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
      frame=d3d12_hybrid_supported_frame(),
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

///|
test "D3D12 bounded two-image DrawImage is GPU-accepted and bound+1 falls back once" {
  let cpu_presented = Ref(0)
  let device = D3d12GateHybridTestDevice::{ submit_calls: 0, dispose_calls: 0, }
  let cpu = d3d12_hybrid_test_cpu(cpu_presented)
  let hybrid = SunD3D12HybridBackend::new_with_device(
    device as &SunD3D12HybridDevice,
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
    damage=@core.DamageRegion::full("d3d12 single image"),
    clear_color=@core.Color::white(),
  )
  assert_true(!@d3d12.d3d12_frame_supported(single_image))
  assert_true(@d3d12.d3d12_image_frame_supported(single_image))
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
    damage=@core.DamageRegion::full("d3d12 two images"),
    clear_color=@core.Color::white(),
  )
  assert_true(@d3d12.d3d12_image_frame_supported(two_images))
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
    damage=@core.DamageRegion::full("d3d12 three images"),
    clear_color=@core.Color::white(),
  )
  assert_true(!@d3d12.d3d12_image_frame_supported(three_images))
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
      frame=d3d12_hybrid_supported_frame(),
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
