///|
priv struct MetalHybridTestDevice {
  mut frame_supported : Bool
  present_ok : Bool
  mut submit_calls : Int32
  mut resize_calls : Int32
  mut dispose_calls : Int32
}

///|
impl SunMetalHybridDevice for MetalHybridTestDevice with fn metal_frame_supported(
  self,
  _frame,
) {
  self.frame_supported
}

///|
impl SunMetalHybridDevice for MetalHybridTestDevice with fn metal_resize(
  self,
  _metrics,
) {
  self.resize_calls = self.resize_calls + 1
}

///|
impl SunMetalHybridDevice for MetalHybridTestDevice with fn metal_submit(
  self,
  _frame,
) {
  self.submit_calls = self.submit_calls + 1
  @render.RenderFrameResult::new(presented=self.present_ok)
}

///|
impl SunMetalHybridDevice for MetalHybridTestDevice with fn metal_dispose(self) {
  self.dispose_calls = self.dispose_calls + 1
}

///|
impl SunMetalHybridDevice for MetalHybridTestDevice with fn metal_native_surface(
  _self,
) {
  None
}

///|
impl SunMetalHybridDevice for MetalHybridTestDevice with fn metal_text_system(
  _self,
) {
  None
}

///|
/// Device that defers the gate decision to the real `metal_frame_supported`,
/// so the backdrop-blur routing is exercised through production code, not a
/// stubbed flag.
priv struct MetalGateHybridTestDevice {
  mut submit_calls : Int32
  mut dispose_calls : Int32
}

///|
impl SunMetalHybridDevice for MetalGateHybridTestDevice with fn metal_frame_supported(
  _self,
  frame,
) {
  @metal.metal_frame_supported(frame)
}

///|
impl SunMetalHybridDevice for MetalGateHybridTestDevice with fn metal_resize(
  _self,
  _metrics,
) {
  ()
}

///|
impl SunMetalHybridDevice for MetalGateHybridTestDevice with fn metal_submit(
  self,
  _frame,
) {
  self.submit_calls = self.submit_calls + 1
  @render.RenderFrameResult::new(presented=false)
}

///|
impl SunMetalHybridDevice for MetalGateHybridTestDevice with fn metal_dispose(
  self,
) {
  self.dispose_calls = self.dispose_calls + 1
}

///|
impl SunMetalHybridDevice for MetalGateHybridTestDevice with fn metal_native_surface(
  _self,
) {
  None
}

///|
impl SunMetalHybridDevice for MetalGateHybridTestDevice with fn metal_text_system(
  _self,
) {
  None
}

///|
fn metal_hybrid_test_metrics() -> @core.SurfaceMetrics {
  @core.SurfaceMetrics::from_logical(
    size=@core.Size::new(width=16.0, height=16.0),
  )
}

///|
fn metal_hybrid_test_cpu(
  presented : Ref[Int32],
) -> SunCpuBackend raise SunRendererError {
  let target = SunPresentTarget::new(
    description="metal hybrid test CPU fallback",
    present=_frame => {
      presented.val = presented.val + 1
      true
    },
  )
  SunCpuBackend::new(
    metal_hybrid_test_metrics(),
    target,
    async_image_loading=false,
  )
}

///|
fn metal_hybrid_supported_frame() -> @core.DrawFrame {
  @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      FillRect(
        @core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
        @core.Color::rgba(r=1.0, g=0.0, b=0.0),
      ),
    ],
    damage=@core.DamageRegion::full("metal hybrid supported"),
    clear_color=@core.Color::white(),
  )
}

///|
fn metal_hybrid_backdrop_blur_frame() -> @core.DrawFrame {
  @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::white()),
      @core.DrawShaderEffect(
        @core.ShaderEffectSpec::new(
          name="backdrop-blur",
          frame=@core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
          uniforms=[6.0, 4.0],
          fallback=@core.Brush::solid(
            @core.Color::rgba(r=0.5, g=0.5, b=0.5, a=0.5),
          ),
        ),
      ),
    ],
    damage=@core.DamageRegion::full("metal hybrid backdrop-blur"),
    clear_color=@core.Color::white(),
  )
}

///|
fn metal_hybrid_submit(
  session : @render.RendererSession,
  frame : @core.DrawFrame,
  sequence : Int32,
) -> @render.RenderFrameResult {
  session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence~),
      frame~,
    ),
  )
}

///|
test "Metal hybrid renders a supported GPU frame then gates a backdrop-blur frame to CPU once" {
  let cpu_presented = Ref(0)
  let device = MetalHybridTestDevice::{
    frame_supported: true,
    present_ok: true,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = metal_hybrid_test_cpu(cpu_presented)
  let hybrid = SunMetalHybridBackend::new_with_device(
    device as &SunMetalHybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let first = metal_hybrid_submit(session, metal_hybrid_supported_frame(), 0)
  assert_true(first.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(cpu_presented.val, 0)
  assert_eq(session.present_count(), 1)
  assert_true(!session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 0)

  device.frame_supported = false
  let gated = metal_hybrid_submit(
    session,
    metal_hybrid_backdrop_blur_frame(),
    1,
  )
  assert_true(gated.presented)
  // The gate fires before submission: no second GPU call, Metal released once.
  assert_eq(device.submit_calls, 1)
  assert_eq(device.dispose_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 2)
  assert_true(!hybrid.fallback_pending_repaint)

  // Later frames stay on CPU even if the gate would accept them again.
  device.frame_supported = true
  let after_fallback = metal_hybrid_submit(
    session,
    metal_hybrid_supported_frame(),
    2,
  )
  assert_true(after_fallback.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(cpu_presented.val, 2)
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 3)
  session.dispose()
}

///|
/// A device that reports a distinct Metal-side text system, so the session's
/// measure/draw pairing can be asserted without a real Metal device.
priv struct MetalTextSystemHybridTestDevice {
  mut frame_supported : Bool
  mut submit_calls : Int32
  mut dispose_calls : Int32
}

///|
impl SunMetalHybridDevice for MetalTextSystemHybridTestDevice with fn metal_frame_supported(
  self,
  _frame,
) {
  self.frame_supported
}

///|
impl SunMetalHybridDevice for MetalTextSystemHybridTestDevice with fn metal_resize(
  _self,
  _metrics,
) {
  ()
}

///|
impl SunMetalHybridDevice for MetalTextSystemHybridTestDevice with fn metal_submit(
  self,
  _frame,
) {
  self.submit_calls = self.submit_calls + 1
  @render.RenderFrameResult::new(presented=true)
}

///|
impl SunMetalHybridDevice for MetalTextSystemHybridTestDevice with fn metal_dispose(
  self,
) {
  self.dispose_calls = self.dispose_calls + 1
}

///|
impl SunMetalHybridDevice for MetalTextSystemHybridTestDevice with fn metal_native_surface(
  _self,
) {
  None
}

///|
impl SunMetalHybridDevice for MetalTextSystemHybridTestDevice with fn metal_text_system(
  _self,
) {
  Some(
    @core.TextSystem::new(id="test-metal-text-system", measure=_input => {
      size: @core.Size::new(width=42.0, height=10.0),
      baseline: 8.0,
      caret_positions: [],
    }),
  )
}

///|
test "Metal hybrid session measures with the GPU text system until fallback, then the CPU one" {
  let cpu_presented = Ref(0)
  let device = MetalTextSystemHybridTestDevice::{
    frame_supported: true,
    submit_calls: 0,
    dispose_calls: 0,
  }
  let cpu = metal_hybrid_test_cpu(cpu_presented)
  let hybrid = SunMetalHybridBackend::new_with_device(
    device as &SunMetalHybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  // While Metal paints, layout must use the same engine that draws.
  assert_eq(session.text_system().id(), "test-metal-text-system")
  let first = metal_hybrid_submit(session, metal_hybrid_supported_frame(), 0)
  assert_true(first.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(session.text_system().id(), "test-metal-text-system")

  // A gate rejection flips the session to the CPU companion, and layout must
  // follow the engine that will paint from now on.
  device.frame_supported = false
  let gated = metal_hybrid_submit(
    session,
    metal_hybrid_backdrop_blur_frame(),
    1,
  )
  assert_true(gated.presented)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.text_system().id(), "sun-raster-text-system")
  session.dispose()
}

///|
test "Metal hybrid real gate rejects backdrop-blur without a GPU submission" {
  let cpu_presented = Ref(0)
  let device = MetalGateHybridTestDevice::{ submit_calls: 0, dispose_calls: 0, }
  let cpu = metal_hybrid_test_cpu(cpu_presented)
  let hybrid = SunMetalHybridBackend::new_with_device(
    device as &SunMetalHybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let backdrop_blur = metal_hybrid_backdrop_blur_frame()
  assert_true(!@metal.metal_frame_supported(backdrop_blur))
  let first = metal_hybrid_submit(session, backdrop_blur, 0)
  assert_true(first.presented)
  assert_eq(device.submit_calls, 0)
  assert_eq(device.dispose_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 1)
  assert_true(!hybrid.fallback_pending_repaint)

  // A builtin-effect frame is GPU-accepted by the real gate, but the session
  // has already fallen back, so it must not be retried on the GPU either.
  let builtin = @core.DrawFrame::new(
    commands=[
      @core.DrawShaderEffect(
        @core.ShaderEffectSpec::new(
          name="checker",
          frame=@core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
          uniforms=[2.0],
          fallback=@core.Brush::solid(@core.Color::white()),
        ),
      ),
    ],
    damage=@core.DamageRegion::full("metal hybrid builtin after fallback"),
    clear_color=@core.Color::white(),
  )
  assert_true(@metal.metal_frame_supported(builtin))
  let second = metal_hybrid_submit(session, builtin, 1)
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
test "Metal hybrid failed GPU submission activates CPU once with a full repaint and never retries" {
  let cpu_presented = Ref(0)
  let device = MetalHybridTestDevice::{
    frame_supported: true,
    present_ok: false,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = metal_hybrid_test_cpu(cpu_presented)
  let hybrid = SunMetalHybridBackend::new_with_device(
    device as &SunMetalHybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let first = metal_hybrid_submit(session, metal_hybrid_supported_frame(), 0)
  assert_true(first.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(device.dispose_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_true(session.gpu_fallback_active())
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 1)
  assert_true(!hybrid.fallback_pending_repaint)

  let second = metal_hybrid_submit(session, metal_hybrid_supported_frame(), 1)
  assert_true(second.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(cpu_presented.val, 2)
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 2)
  session.dispose()
}

///|
test "Metal hybrid context loss activates fallback once and forces a full repaint" {
  let cpu_presented = Ref(0)
  let device = MetalHybridTestDevice::{
    frame_supported: true,
    present_ok: true,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = metal_hybrid_test_cpu(cpu_presented)
  let hybrid = SunMetalHybridBackend::new_with_device(
    device as &SunMetalHybridDevice,
    cpu,
  )
  let session = hybrid.to_renderer_session()
  let first = metal_hybrid_submit(session, metal_hybrid_supported_frame(), 0)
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
  match session.recover("injected Metal context loss") {
    @render.RecoverySucceeded => ()
    _ => fail("an already active CPU fallback must report recovery success")
  }
  let next = metal_hybrid_submit(session, metal_hybrid_supported_frame(), 1)
  assert_true(next.presented)
  assert_eq(device.submit_calls, 1)
  assert_eq(cpu_presented.val, 1)
  assert_eq(session.gpu_recovery_count(), 1)
  assert_eq(session.present_count(), 2)
  assert_true(!hybrid.fallback_pending_repaint)
  session.dispose()
}

///|
test "Metal hybrid fallback frame replaces partial damage with a full repaint" {
  let partial = @core.DrawFrame::new(
    commands=[Clear(@core.Color::black())],
    damage=@core.DamageRegion::from_rects(
      [@core.Rect::new(x=1.0, y=1.0, width=4.0, height=4.0)],
      @core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
    ),
    clear_color=@core.Color::black(),
  )
  let fallback = SunMetalHybridBackend::fallback_frame(partial)
  assert_eq(fallback.damage.kind(), "full")
  assert_eq(fallback.damage.full_reason(), "metal fallback")
  assert_eq(fallback.clear_color, partial.clear_color)
  assert_eq(fallback.commands, partial.commands)
}

///|
test "Metal hybrid disposal releases GPU and CPU once and is idempotent" {
  let cpu_presented = Ref(0)
  let device = MetalHybridTestDevice::{
    frame_supported: true,
    present_ok: true,
    submit_calls: 0,
    resize_calls: 0,
    dispose_calls: 0,
  }
  let cpu = metal_hybrid_test_cpu(cpu_presented)
  let hybrid = SunMetalHybridBackend::new_with_device(
    device as &SunMetalHybridDevice,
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
