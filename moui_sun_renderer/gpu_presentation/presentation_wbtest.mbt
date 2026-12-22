///|
/// Deterministic mock presenter and CPU companion used to verify ordering,
/// typed error mapping, resize/rebuild, and one-shot fallback without a GPU.
priv struct MockPresenter {
  trace : Array[String]
  mut fail_at : String?
  mut fail_error : GpuPresentationError?
  metadata : GpuPresentationMetadata
  mut serial : UInt64
  mut disposed_count : Int32
}

///|
priv struct MockCpu {
  trace : Array[String]
  mut submit_count : Int32
  mut dispose_count : Int32
  mut last_full_repaint : Bool
}

///|
fn mock_window() -> GpuPresentationWindow {
  NativeWindow(GpuNativeWindowHandle::{
    display_handle: 1UL,
    window_handle: 2UL,
    width: 64,
    height: 32,
  })
}

///|
fn mock_target(
  backend : GpuPresentationBackend,
  window_kind : GpuPresentationWindowKind,
) -> GpuPresentationTarget {
  GpuPresentationTarget::new(
    backend~,
    window_kind~,
    window=mock_window(),
    logical_width=64,
    logical_height=32,
    scale_factor=1.0,
  )
}

///|
fn mock_presenter() -> MockPresenter {
  {
    trace: [],
    fail_at: None,
    fail_error: None,
    metadata: {
      driver_name: "mock-driver",
      driver_version: "1.0",
      adapter_name: "mock-adapter",
      api_version: "mock-api",
      swapchain_format: "rgba8",
      window_backend: "mock-window",
    },
    serial: 0UL,
    disposed_count: 0,
  }
}

///|
fn mock_cpu() -> MockCpu {
  { trace: [], submit_count: 0, dispose_count: 0, last_full_repaint: false, }
}

///|
fn MockPresenter::maybe_fail(
  self : MockPresenter,
  operation : String,
) -> Result[Unit, GpuPresentationError] {
  if self.fail_at == Some(operation) {
    match self.fail_error {
      Some(error) => Err(error)
      None => Err(InitFailed("mock failure at " + operation))
    }
  } else {
    Ok(())
  }
}

///|
impl GpuPresenter for MockPresenter with fn create_swapchain(self, target) {
  self.trace.push("create:" + target.window_kind.label())
  self.maybe_fail("create")
}

///|
impl GpuPresenter for MockPresenter with fn acquire_frame(self) {
  self.trace.push("acquire")
  match self.maybe_fail("acquire") {
    Err(error) => Err(error)
    Ok(_) => {
      self.serial = self.serial + 1UL
      Ok({ acquired_serial: self.serial, width: 64, height: 32, })
    }
  }
}

///|
impl GpuPresenter for MockPresenter with fn render_frame(self, frame, commands) {
  self.trace.push(
    "render:" +
    frame.acquired_serial.to_string() +
    ":" +
    commands.length().to_string(),
  )
  self.maybe_fail("render")
}

///|
impl GpuPresenter for MockPresenter with fn readback_frame(self, frame) {
  self.trace.push("readback:" + frame.acquired_serial.to_string())
  match self.maybe_fail("readback") {
    Err(error) => Err(error)
    Ok(_) => {
      let pixels = Bytes::from_array([0, 255, 0, 255, 0, 255, 0, 255])
      Ok(
        GpuFrameReadback::new(
          width=frame.width,
          height=frame.height,
          pixels~,
          non_clear_pixels=2,
        ),
      )
    }
  }
}

///|
impl GpuPresenter for MockPresenter with fn present_frame(self, frame) {
  self.trace.push("present:" + frame.acquired_serial.to_string())
  self.maybe_fail("present")
}

///|
impl GpuPresenter for MockPresenter with fn resize(
  self,
  logical_width,
  logical_height,
  scale_factor,
) {
  self.trace.push(
    "resize-rebuild:" +
    logical_width.to_string() +
    "x" +
    logical_height.to_string() +
    "@" +
    scale_factor.to_string(),
  )
  self.maybe_fail("resize")
}

///|
impl GpuPresenter for MockPresenter with fn metadata(self) {
  self.metadata
}

///|
impl GpuPresenter for MockPresenter with fn dispose(self) {
  self.trace.push("dispose")
  self.disposed_count = self.disposed_count + 1
}

///|
impl GpuCpuFallbackPresenter for MockCpu with fn submit_cpu_frame(
  self,
  _commands,
  full_repaint,
) {
  self.trace.push(
    "cpu-submit:" + (if full_repaint { "full" } else { "incremental" }),
  )
  self.submit_count = self.submit_count + 1
  self.last_full_repaint = full_repaint
  true
}

///|
impl GpuCpuFallbackPresenter for MockCpu with fn resize_cpu(
  self,
  logical_width,
  logical_height,
  scale_factor,
) {
  self.trace.push(
    "cpu-resize:" +
    logical_width.to_string() +
    "x" +
    logical_height.to_string() +
    "@" +
    scale_factor.to_string(),
  )
}

///|
impl GpuCpuFallbackPresenter for MockCpu with fn dispose_cpu(self) {
  self.trace.push("cpu-dispose")
  self.dispose_count = self.dispose_count + 1
}

///|
fn mock_commands() -> Array[GpuPresentationCommand] {
  [
    Clear(GpuPresentationColor::{ red: 1.0, green: 1.0, blue: 1.0, alpha: 1.0, }),
    FillRect(
      GpuPresentationRect::{ x: 2.0, y: 2.0, width: 8.0, height: 8.0, },
      GpuPresentationColor::{ red: 1.0, green: 0.0, blue: 0.0, alpha: 1.0, },
    ),
  ]
}

///|
test "host mock presenter observes exact acquire render readback present resize dispose order" {
  let presenter = mock_presenter()
  let cpu = mock_cpu()
  let controller = GpuPresentationController::new(
    presenter as &GpuPresenter,
    cpu as &GpuCpuFallbackPresenter,
    mock_target(GpuVulkan, X11Window),
  )
  assert_eq(controller.initialize(), GpuReady)
  match controller.present_frame(mock_commands()) {
    GpuPresented(readback) => {
      assert_eq(readback.checksum, gpu_presentation_fnv1a64(readback.pixels))
      assert_eq(readback.non_clear_pixels, 2)
    }
    _ => fail("expected GPU presentation")
  }
  assert_eq(
    controller.present_frame(mock_commands()),
    GpuPresented(
      GpuFrameReadback::new(
        width=64,
        height=32,
        pixels=Bytes::from_array([0, 255, 0, 255, 0, 255, 0, 255]),
        non_clear_pixels=2,
      ),
    ),
  )
  assert_eq(controller.resize(128, 64, 1.5), GpuResized)
  controller.dispose()
  controller.dispose()
  assert_eq(presenter.trace, [
    "create:x11", "acquire", "render:1:2", "readback:1", "present:1", "acquire",
    "render:2:2", "readback:2", "present:2", "resize-rebuild:128x64@1.5", "dispose",
  ])
  assert_eq(cpu.trace, ["cpu-resize:128x64@1.5", "cpu-dispose"])
  assert_eq(controller.fallback_count(), 0)
  assert_eq(controller.gpu_attempts(), 2)
  assert_eq(presenter.disposed_count, 1)
  assert_eq(cpu.dispose_count, 1)
}

///|
test "present failure activates pre-bound CPU fallback once and never retries GPU per frame" {
  let presenter = mock_presenter()
  presenter.fail_at = Some("present")
  presenter.fail_error = Some(PresentFailed("swapchain present returned error"))
  let cpu = mock_cpu()
  let controller = GpuPresentationController::new(
    presenter as &GpuPresenter,
    cpu as &GpuCpuFallbackPresenter,
    mock_target(GpuGles, X11Window),
  )
  assert_eq(controller.initialize(), GpuReady)
  match controller.present_frame(mock_commands()) {
    FallbackToCpu(error) => {
      assert_eq(error.kind(), GpuPresentationErrorKind::ErrorKindPresentFailed)
      assert_eq(error.diagnostic(), "swapchain present returned error")
    }
    _ => fail("expected FallbackToCpu on present failure")
  }
  assert_true(controller.fallback_active())
  assert_true(!controller.gpu_active())
  assert_eq(controller.fallback_count(), 1)
  assert_eq(controller.recovery_count(), 1)
  assert_eq(controller.gpu_attempts(), 1)
  assert_true(controller.presenter_disposed())
  assert_true(presenter.disposed_count == 1)
  assert_true(cpu.last_full_repaint)
  assert_eq(cpu.submit_count, 1)
  match controller.recover() {
    @render.RecoverySucceeded => ()
    _ => fail("expected RecoverySucceeded after fallback")
  }
  assert_eq(controller.present_frame(mock_commands()), CpuFallbackPresented)
  assert_eq(controller.present_frame(mock_commands()), CpuFallbackPresented)
  assert_eq(controller.fallback_count(), 1)
  assert_eq(controller.gpu_attempts(), 1)
  assert_eq(cpu.submit_count, 3)
  assert_eq(presenter.trace, [
    "create:x11", "acquire", "render:1:2", "readback:1", "present:1", "dispose",
  ])
  assert_eq(cpu.trace, [
    "cpu-submit:full", "cpu-submit:incremental", "cpu-submit:incremental",
  ])
  controller.dispose()
  assert_eq(presenter.disposed_count, 1)
  assert_eq(cpu.dispose_count, 1)
  assert_eq(controller.fallback_count(), 1)
}

///|
test "swapchain creation failure activates CPU fallback once on init" {
  let presenter = mock_presenter()
  presenter.fail_at = Some("create")
  presenter.fail_error = Some(
    SwapchainUnsupported("CreateSwapChainForHwnd failed"),
  )
  let cpu = mock_cpu()
  let controller = GpuPresentationController::new(
    presenter as &GpuPresenter,
    cpu as &GpuCpuFallbackPresenter,
    mock_target(GpuD3d12, HiddenWin32Hwnd),
  )
  match controller.initialize() {
    FallbackToCpu(error) => {
      assert_eq(
        error.kind(),
        GpuPresentationErrorKind::ErrorKindSwapchainUnsupported,
      )
      assert_eq(error.diagnostic(), "CreateSwapChainForHwnd failed")
    }
    _ => fail("expected init FallbackToCpu")
  }
  assert_true(controller.fallback_active())
  assert_eq(controller.fallback_count(), 1)
  assert_eq(presenter.disposed_count, 1)
  assert_eq(controller.gpu_attempts(), 0)
  match controller.present_frame(mock_commands()) {
    CpuFallbackPresented => ()
    _ => fail("expected permanent CPU presentation")
  }
  assert_eq(controller.gpu_attempts(), 0)
  assert_eq(presenter.trace, ["create:hidden-win32-hwnd", "dispose"])
  assert_eq(cpu.trace, ["cpu-submit:incremental"])
  controller.dispose()
  assert_eq(presenter.disposed_count, 1)
  assert_eq(cpu.dispose_count, 1)
}

///|
test "acquire timeout and readback failure map to typed fallback without GPU retry" {
  let presenter = mock_presenter()
  presenter.fail_at = Some("acquire")
  presenter.fail_error = Some(AcquireTimeout("vkAcquireNextImageKHR timed out"))
  let cpu = mock_cpu()
  let controller = GpuPresentationController::new(
    presenter as &GpuPresenter,
    cpu as &GpuCpuFallbackPresenter,
    mock_target(GpuVulkan, X11Window),
  )
  assert_eq(controller.initialize(), GpuReady)
  match controller.present_frame(mock_commands()) {
    FallbackToCpu(error) => {
      assert_eq(error.kind(), GpuPresentationErrorKind::ErrorKindAcquireTimeout)
      assert_eq(
        error.label(),
        "acquire-timeout: vkAcquireNextImageKHR timed out",
      )
    }
    _ => fail("expected acquire timeout fallback")
  }
  assert_eq(controller.gpu_attempts(), 1)
  assert_eq(controller.present_frame(mock_commands()), CpuFallbackPresented)
  assert_eq(controller.gpu_attempts(), 1)
  assert_eq(presenter.trace, ["create:x11", "acquire", "dispose"])
  controller.dispose()

  let presenter2 = mock_presenter()
  presenter2.fail_at = Some("readback")
  presenter2.fail_error = Some(
    ReadbackFailed("glReadPixels returned no pixels"),
  )
  let cpu2 = mock_cpu()
  let controller2 = GpuPresentationController::new(
    presenter2 as &GpuPresenter,
    cpu2 as &GpuCpuFallbackPresenter,
    mock_target(GpuGles, X11Window),
  )
  assert_eq(controller2.initialize(), GpuReady)
  match controller2.present_frame(mock_commands()) {
    FallbackToCpu(error) =>
      assert_eq(error.kind(), GpuPresentationErrorKind::ErrorKindReadbackFailed)
    _ => fail("expected readback failure fallback")
  }
  assert_eq(controller2.gpu_attempts(), 1)
  assert_eq(presenter2.trace, [
    "create:x11", "acquire", "render:1:2", "readback:1", "dispose",
  ])
  controller2.dispose()
}

///|
test "resize needed error activates fallback once and CPU resize remains only path" {
  let presenter = mock_presenter()
  presenter.fail_at = Some("resize")
  presenter.fail_error = Some(
    ResizeNeeded("swapchain is stale after window resize"),
  )
  let cpu = mock_cpu()
  let controller = GpuPresentationController::new(
    presenter as &GpuPresenter,
    cpu as &GpuCpuFallbackPresenter,
    mock_target(GpuD3d12, HiddenWin32Hwnd),
  )
  assert_eq(controller.initialize(), GpuReady)
  match controller.resize(96, 48, 2.0) {
    FallbackToCpu(error) =>
      assert_eq(error.kind(), GpuPresentationErrorKind::ErrorKindResizeNeeded)
    _ => fail("expected resize fallback")
  }
  assert_eq(controller.target().logical_width, 96)
  assert_eq(controller.target().logical_height, 48)
  assert_eq(controller.target().scale_factor, 2.0)
  assert_eq(controller.fallback_count(), 1)
  assert_eq(controller.resize(32, 16, 1.0), CpuFallbackResized)
  assert_eq(controller.fallback_count(), 1)
  assert_eq(presenter.trace, [
    "create:hidden-win32-hwnd", "resize-rebuild:96x48@2", "dispose",
  ])
  assert_eq(cpu.trace, ["cpu-resize:96x48@2", "cpu-resize:32x16@1"])
  controller.dispose()
}

///|
test "typed errors map skip, unavailable, and init failure categories" {
  let loader = GpuPresentationError::LoaderMissing("libvulkan.so.1 not found")
  let icd = GpuPresentationError::IcdMissing("lvp_icd.json missing")
  let surface = GpuPresentationError::SurfaceUnavailable(
    "XOpenDisplay returned null",
  )
  let unsupported = GpuPresentationError::SwapchainUnsupported(
    "VK_KHR_surface extension unavailable",
  )
  let present = GpuPresentationError::PresentFailed(
    "eglSwapBuffers returned EGL_FALSE",
  )
  let timeout = GpuPresentationError::AcquireTimeout(
    "acquire fence wait exceeded",
  )
  let resize = GpuPresentationError::ResizeNeeded(
    "rebuild swapchain at new size",
  )
  let readback = GpuPresentationError::ReadbackFailed(
    "glReadPixels returned null",
  )
  let init = GpuPresentationError::InitFailed("device creation failed")
  let invalid = GpuPresentationError::InvalidTarget(
    "zero-sized surface descriptor",
  )
  assert_true(loader.is_skip_error())
  assert_true(icd.is_skip_error())
  assert_true(!surface.is_skip_error())
  assert_eq(
    unsupported.kind(),
    GpuPresentationErrorKind::ErrorKindSwapchainUnsupported,
  )
  assert_eq(present.kind(), GpuPresentationErrorKind::ErrorKindPresentFailed)
  assert_eq(timeout.kind(), GpuPresentationErrorKind::ErrorKindAcquireTimeout)
  assert_eq(resize.kind(), GpuPresentationErrorKind::ErrorKindResizeNeeded)
  assert_eq(readback.kind(), GpuPresentationErrorKind::ErrorKindReadbackFailed)
  assert_eq(init.kind(), GpuPresentationErrorKind::ErrorKindInitFailed)
  assert_eq(invalid.kind(), GpuPresentationErrorKind::ErrorKindInvalidTarget)
  assert_eq(surface.label(), "surface-unavailable: XOpenDisplay returned null")
  assert_eq(
    unsupported.label(),
    "swapchain-unsupported: VK_KHR_surface extension unavailable",
  )
  assert_eq(
    present.label(),
    "present-failed: eglSwapBuffers returned EGL_FALSE",
  )
}

///|
test "invalid target fails init and activates fallback once without entering GPU" {
  let presenter = mock_presenter()
  let cpu = mock_cpu()
  let target = GpuPresentationTarget::new(
    backend=GpuVulkan,
    window_kind=X11Window,
    window=mock_window(),
    logical_width=0,
    logical_height=32,
    scale_factor=1.0,
  )
  let controller = GpuPresentationController::new(
    presenter as &GpuPresenter,
    cpu as &GpuCpuFallbackPresenter,
    target,
  )
  match controller.initialize() {
    FallbackToCpu(error) =>
      assert_eq(error.kind(), GpuPresentationErrorKind::ErrorKindInvalidTarget)
    _ => fail("expected invalid-target fallback")
  }
  assert_eq(controller.fallback_count(), 1)
  assert_eq(presenter.trace, ["dispose"])
  assert_eq(controller.gpu_attempts(), 0)
  controller.dispose()
  assert_eq(presenter.disposed_count, 1)
}
