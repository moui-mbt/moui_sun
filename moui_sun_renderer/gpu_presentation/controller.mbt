///|
/// Pre-bound CPU companion contract for presentation fallback. The CPU route
/// receives full repaint frames after a GPU presentation failure and is the
/// only route called after fallback becomes permanent.
pub(open) trait GpuCpuFallbackPresenter {
  fn submit_cpu_frame(
    Self,
    commands : Array[GpuPresentationCommand],
    full_repaint : Bool,
  ) -> Bool
  fn resize_cpu(
    Self,
    logical_width : Int32,
    logical_height : Int32,
    scale_factor : Double,
  ) -> Unit
  fn dispose_cpu(Self) -> Unit
}

///|
/// Bind/init outcome reports `FallbackToCpu` with the typed presentation error.
#derive(Eq, Debug)
pub(all) enum GpuPresentationInitOutcome {
  GpuReady
  FallbackToCpu(GpuPresentationError)
}

///|
/// One-frame outcome. After the first GPU failure every later frame uses the
/// permanent CPU route; the GPU presenter is never invoked again.
#derive(Eq, Debug)
pub(all) enum GpuPresentationFrameOutcome {
  GpuPresented(GpuFrameReadback)
  FallbackToCpu(GpuPresentationError)
  CpuFallbackPresented
  CpuFallbackFailed(GpuPresentationError)
}

///|
#derive(Eq, Debug)
pub(all) enum GpuPresentationResizeOutcome {
  GpuResized
  FallbackToCpu(GpuPresentationError)
  CpuFallbackResized
}

///|
pub struct GpuPresentationController {
  priv presenter : &GpuPresenter
  priv cpu : &GpuCpuFallbackPresenter
  priv mut target : GpuPresentationTarget
  priv fallback : @backend.SunGpuFallback
  priv mut fallback_events : Int32
  priv mut gpu_attempts : Int32
  priv mut cpu_submits : Int32
  priv mut cpu_dispose_count : Int32
  priv mut disposed : Bool
  priv mut pending_full_repaint : Bool
}

///|
pub fn GpuPresentationController::new(
  presenter : &GpuPresenter,
  cpu : &GpuCpuFallbackPresenter,
  target : GpuPresentationTarget,
) -> GpuPresentationController {
  {
    presenter,
    cpu,
    target,
    fallback: @backend.SunGpuFallback::new(),
    fallback_events: 0,
    gpu_attempts: 0,
    cpu_submits: 0,
    cpu_dispose_count: 0,
    disposed: false,
    pending_full_repaint: false,
  }
}

///|
pub fn GpuPresentationController::target(
  self : GpuPresentationController,
) -> GpuPresentationTarget {
  self.target
}

///|
pub fn GpuPresentationController::gpu_active(
  self : GpuPresentationController,
) -> Bool {
  self.fallback.should_submit_gpu()
}

///|
pub fn GpuPresentationController::fallback_active(
  self : GpuPresentationController,
) -> Bool {
  self.fallback.active()
}

///|
pub fn GpuPresentationController::fallback_count(
  self : GpuPresentationController,
) -> Int32 {
  self.fallback_events
}

///|
pub fn GpuPresentationController::gpu_attempts(
  self : GpuPresentationController,
) -> Int32 {
  self.gpu_attempts
}

///|
pub fn GpuPresentationController::cpu_submit_count(
  self : GpuPresentationController,
) -> Int32 {
  self.cpu_submits
}

///|
pub fn GpuPresentationController::presenter_disposed(
  self : GpuPresentationController,
) -> Bool {
  self.fallback.disposed()
}

///|
pub fn GpuPresentationController::recovery_count(
  self : GpuPresentationController,
) -> Int32 {
  self.fallback.recovery_count()
}

///|
fn GpuPresentationController::activate_fallback(
  self : GpuPresentationController,
) -> Unit {
  let transitioned = self.fallback.activate()
  if transitioned {
    self.fallback_events = self.fallback_events + 1
    self.pending_full_repaint = true
    if self.fallback.mark_disposed() {
      self.presenter.dispose()
    }
  }
}

///|
fn GpuPresentationController::submit_cpu(
  self : GpuPresentationController,
  commands : Array[GpuPresentationCommand],
  full_repaint : Bool,
) -> Bool {
  self.cpu_submits = self.cpu_submits + 1
  let presented = self.cpu.submit_cpu_frame(commands, full_repaint)
  presented
}

///|
/// Create the swapchain/surface once. A failure activates CPU fallback exactly
/// once and releases the GPU presenter; it never returns GpuReady afterwards.
pub fn GpuPresentationController::initialize(
  self : GpuPresentationController,
) -> GpuPresentationInitOutcome {
  if self.disposed {
    return FallbackToCpu(InitFailed("presentation controller is disposed"))
  }
  if self.fallback.active() {
    return FallbackToCpu(InitFailed("presentation fallback is already active"))
  }
  if !self.target.valid() {
    let error = InvalidTarget(
      "logical size or scale does not produce a positive physical surface",
    )
    self.activate_fallback()
    return FallbackToCpu(error)
  }
  match self.presenter.create_swapchain(self.target) {
    Ok(_) => GpuReady
    Err(error) => {
      self.activate_fallback()
      FallbackToCpu(error)
    }
  }
}

///|
/// Submit one frame through acquire -> render -> readback -> present. Any
/// presentation failure activates the CPU companion once, forces a full
/// repaint, and makes CPU permanent for all later frames.
pub fn GpuPresentationController::present_frame(
  self : GpuPresentationController,
  commands : Array[GpuPresentationCommand],
) -> GpuPresentationFrameOutcome {
  if self.fallback.active() {
    let presented = self.submit_cpu(commands, false)
    if presented {
      CpuFallbackPresented
    } else {
      CpuFallbackFailed(InitFailed("CPU fallback presenter returned false"))
    }
  } else if self.disposed {
    let error = InitFailed("presentation controller is disposed")
    FallbackToCpu(error)
  } else {
    self.gpu_attempts = self.gpu_attempts + 1
    let operation : Result[GpuFrameReadback, GpuPresentationError] = match
      self.presenter.acquire_frame() {
      Err(error) => Err(error)
      Ok(frame) =>
        match self.presenter.render_frame(frame, commands) {
          Err(error) => Err(error)
          Ok(_) =>
            match self.presenter.readback_frame(frame) {
              Err(error) => Err(error)
              Ok(readback) =>
                match self.presenter.present_frame(frame) {
                  Err(error) => Err(error)
                  Ok(_) => Ok(readback)
                }
            }
        }
    }
    match operation {
      Ok(readback) => GpuPresented(readback)
      Err(error) => {
        self.activate_fallback()
        let full_repaint = self.pending_full_repaint
        self.pending_full_repaint = false
        let presented = self.submit_cpu(commands, full_repaint)
        if presented {
          FallbackToCpu(error)
        } else {
          CpuFallbackFailed(error)
        }
      }
    }
  }
}

///|
pub fn GpuPresentationController::resize(
  self : GpuPresentationController,
  logical_width : Int32,
  logical_height : Int32,
  scale_factor : Double,
) -> GpuPresentationResizeOutcome {
  self.target = self.target.with_logical_size(
    logical_width, logical_height, scale_factor,
  )
  self.cpu.resize_cpu(logical_width, logical_height, scale_factor)
  if self.fallback.active() {
    return CpuFallbackResized
  }
  match self.presenter.resize(logical_width, logical_height, scale_factor) {
    Ok(_) => GpuResized
    Err(error) => {
      self.activate_fallback()
      FallbackToCpu(error)
    }
  }
}

///|
/// Session-level recovery mirrors the existing hybrid backends. A GPU context
/// loss activates CPU once and reports `FallbackToCpu`; once active, recovery
/// reports success and never re-enables the GPU route.
pub fn GpuPresentationController::recover(
  self : GpuPresentationController,
) -> @render.RecoveryResult {
  if self.fallback.active() {
    @render.RecoverySucceeded
  } else {
    self.activate_fallback()
    @render.FallbackToCpu
  }
}

///|
/// Dispose is idempotent. GPU disposal happens at most once, including when a
/// prior failure already released the GPU presenter.
pub fn GpuPresentationController::dispose(
  self : GpuPresentationController,
) -> Unit {
  if self.disposed {
    return
  }
  self.disposed = true
  if self.fallback.mark_disposed() {
    self.presenter.dispose()
  }
  self.cpu.dispose_cpu()
  self.cpu_dispose_count = self.cpu_dispose_count + 1
}

///|
pub fn GpuPresentationController::cpu_dispose_count(
  self : GpuPresentationController,
) -> Int32 {
  self.cpu_dispose_count
}
