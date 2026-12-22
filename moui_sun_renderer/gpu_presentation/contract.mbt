///|
/// Backend-neutral native-window presentation contract for the internal GPU
/// routes. It is deliberately separate from the offscreen proof contract and
/// never exposes another MoUI provider.
#derive(Eq, Debug)
pub(all) enum GpuPresentationBackend {
  GpuVulkan
  GpuGles
  GpuD3d12
}

///|
pub fn GpuPresentationBackend::label(self : GpuPresentationBackend) -> String {
  match self {
    GpuVulkan => "vulkan"
    GpuGles => "gles"
    GpuD3d12 => "d3d12"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum GpuPresentationWindowKind {
  X11Window
  HiddenWin32Hwnd
  HostSurfaceDescriptor
}

///|
pub fn GpuPresentationWindowKind::label(
  self : GpuPresentationWindowKind,
) -> String {
  match self {
    X11Window => "x11"
    HiddenWin32Hwnd => "hidden-win32-hwnd"
    HostSurfaceDescriptor => "host-surface"
  }
}

///|
#derive(Eq, Debug)
pub(all) struct GpuNativeWindowHandle {
  display_handle : UInt64
  window_handle : UInt64
  width : Int32
  height : Int32
}

///|
#derive(Eq, Debug)
pub(all) struct GpuHostSurfaceDescriptor {
  surface_id : String
  width : Int32
  height : Int32
}

///|
#derive(Eq, Debug)
pub(all) enum GpuPresentationWindow {
  NativeWindow(GpuNativeWindowHandle)
  HostSurface(GpuHostSurfaceDescriptor)
}

///|
pub fn GpuPresentationWindow::label(self : GpuPresentationWindow) -> String {
  match self {
    NativeWindow(handle) =>
      if handle.window_handle == 0UL {
        "native-window-unbound"
      } else if handle.display_handle == 0UL {
        "native-window-headless"
      } else {
        "native-window"
      }
    HostSurface(descriptor) => "host-surface:" + descriptor.surface_id
  }
}

///|
#derive(Eq, Debug)
pub(all) struct GpuPresentationTarget {
  backend : GpuPresentationBackend
  window_kind : GpuPresentationWindowKind
  window : GpuPresentationWindow
  logical_width : Int32
  logical_height : Int32
  scale_factor : Double
}

///|
pub fn GpuPresentationTarget::new(
  backend~ : GpuPresentationBackend,
  window_kind~ : GpuPresentationWindowKind,
  window~ : GpuPresentationWindow,
  logical_width~ : Int32,
  logical_height~ : Int32,
  scale_factor~ : Double,
) -> GpuPresentationTarget {
  { backend, window_kind, window, logical_width, logical_height, scale_factor, }
}

///|
pub fn GpuPresentationTarget::with_logical_size(
  self : GpuPresentationTarget,
  width : Int32,
  height : Int32,
  scale_factor : Double,
) -> GpuPresentationTarget {
  GpuPresentationTarget::new(
    backend=self.backend,
    window_kind=self.window_kind,
    window=self.window,
    logical_width=width,
    logical_height=height,
    scale_factor~,
  )
}

///|
pub fn GpuPresentationTarget::physical_width(
  self : GpuPresentationTarget,
) -> Int32 {
  (self.logical_width.to_double() * self.scale_factor).to_int()
}

///|
pub fn GpuPresentationTarget::physical_height(
  self : GpuPresentationTarget,
) -> Int32 {
  (self.logical_height.to_double() * self.scale_factor).to_int()
}

///|
pub fn GpuPresentationTarget::valid(self : GpuPresentationTarget) -> Bool {
  self.logical_width > 0 &&
  self.logical_height > 0 &&
  self.scale_factor > 0.0 &&
  self.physical_width() > 0 &&
  self.physical_height() > 0
}

///|
#derive(Eq, Debug)
pub(all) enum GpuPresentationErrorKind {
  ErrorKindLoaderMissing
  ErrorKindIcdMissing
  ErrorKindSurfaceUnavailable
  ErrorKindSwapchainUnsupported
  ErrorKindPresentFailed
  ErrorKindAcquireTimeout
  ErrorKindResizeNeeded
  ErrorKindReadbackFailed
  ErrorKindInitFailed
  ErrorKindInvalidTarget
}

///|
pub fn GpuPresentationErrorKind::label(
  self : GpuPresentationErrorKind,
) -> String {
  match self {
    ErrorKindLoaderMissing => "loader-missing"
    ErrorKindIcdMissing => "icd-missing"
    ErrorKindSurfaceUnavailable => "surface-unavailable"
    ErrorKindSwapchainUnsupported => "swapchain-unsupported"
    ErrorKindPresentFailed => "present-failed"
    ErrorKindAcquireTimeout => "acquire-timeout"
    ErrorKindResizeNeeded => "resize-needed"
    ErrorKindReadbackFailed => "readback-failed"
    ErrorKindInitFailed => "init-failed"
    ErrorKindInvalidTarget => "invalid-target"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum GpuPresentationError {
  LoaderMissing(String)
  IcdMissing(String)
  SurfaceUnavailable(String)
  SwapchainUnsupported(String)
  PresentFailed(String)
  AcquireTimeout(String)
  ResizeNeeded(String)
  ReadbackFailed(String)
  InitFailed(String)
  InvalidTarget(String)
}

///|
pub fn GpuPresentationError::kind(
  self : GpuPresentationError,
) -> GpuPresentationErrorKind {
  match self {
    LoaderMissing(_) => ErrorKindLoaderMissing
    IcdMissing(_) => ErrorKindIcdMissing
    SurfaceUnavailable(_) => ErrorKindSurfaceUnavailable
    SwapchainUnsupported(_) => ErrorKindSwapchainUnsupported
    PresentFailed(_) => ErrorKindPresentFailed
    AcquireTimeout(_) => ErrorKindAcquireTimeout
    ResizeNeeded(_) => ErrorKindResizeNeeded
    ReadbackFailed(_) => ErrorKindReadbackFailed
    InitFailed(_) => ErrorKindInitFailed
    InvalidTarget(_) => ErrorKindInvalidTarget
  }
}

///|
pub fn GpuPresentationError::diagnostic(self : GpuPresentationError) -> String {
  match self {
    LoaderMissing(message) => message
    IcdMissing(message) => message
    SurfaceUnavailable(message) => message
    SwapchainUnsupported(message) => message
    PresentFailed(message) => message
    AcquireTimeout(message) => message
    ResizeNeeded(message) => message
    ReadbackFailed(message) => message
    InitFailed(message) => message
    InvalidTarget(message) => message
  }
}

///|
pub fn GpuPresentationError::label(self : GpuPresentationError) -> String {
  self.kind().label() + ": " + self.diagnostic()
}

///|
pub fn GpuPresentationError::is_skip_error(self : GpuPresentationError) -> Bool {
  match self.kind() {
    ErrorKindLoaderMissing | ErrorKindIcdMissing => true
    _ => false
  }
}

///|
#derive(Eq, Debug)
pub(all) struct GpuPresentationColor {
  red : Double
  green : Double
  blue : Double
  alpha : Double
}

///|
#derive(Eq, Debug)
pub(all) struct GpuPresentationRect {
  x : Double
  y : Double
  width : Double
  height : Double
}

///|
#derive(Eq, Debug)
pub(all) enum GpuPresentationCommand {
  Clear(GpuPresentationColor)
  FillRect(GpuPresentationRect, GpuPresentationColor)
  FillRoundedRect(GpuPresentationRect, Double, GpuPresentationColor)
  FillLinearGradient(
    GpuPresentationRect,
    Double,
    GpuPresentationColor,
    GpuPresentationColor,
  )
}

///|
#derive(Eq, Debug)
pub(all) struct GpuAcquiredFrame {
  acquired_serial : UInt64
  width : Int32
  height : Int32
}

///|
#derive(Eq, Debug)
pub(all) struct GpuFrameReadback {
  width : Int32
  height : Int32
  pixels : Bytes
  checksum : UInt64
  non_clear_pixels : Int32
}

///|
#derive(Eq, Debug)
pub(all) struct GpuPresentationMetadata {
  driver_name : String
  driver_version : String
  adapter_name : String
  api_version : String
  swapchain_format : String
  window_backend : String
}

///|
/// Typed seam implemented by the internal Vulkan, GLES, and D3D12 routes as
/// well as deterministic host mocks. Every call is explicit; no presenter may
/// silently retry a failed GPU operation on the next frame.
pub(open) trait GpuPresenter {
  fn create_swapchain(Self, target : GpuPresentationTarget) -> Result[
    Unit,
    GpuPresentationError,
  ]
  fn acquire_frame(Self) -> Result[GpuAcquiredFrame, GpuPresentationError]
  fn render_frame(
    Self,
    frame : GpuAcquiredFrame,
    commands : Array[GpuPresentationCommand],
  ) -> Result[Unit, GpuPresentationError]
  fn readback_frame(Self, frame : GpuAcquiredFrame) -> Result[
    GpuFrameReadback,
    GpuPresentationError,
  ]
  fn present_frame(Self, frame : GpuAcquiredFrame) -> Result[
    Unit,
    GpuPresentationError,
  ]
  fn resize(
    Self,
    logical_width : Int32,
    logical_height : Int32,
    scale_factor : Double,
  ) -> Result[Unit, GpuPresentationError]
  fn metadata(Self) -> GpuPresentationMetadata
  fn dispose(Self) -> Unit
}

///|
/// Deterministic FNV-1a 64-bit frame checksum used by mock and native reports.
pub fn gpu_presentation_fnv1a64(pixels : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<pixels.length() {
    hash = hash ^ pixels[index].to_uint64()
    hash = hash * 1099511628211UL
  }
  hash
}

///|
pub fn GpuFrameReadback::new(
  width~ : Int32,
  height~ : Int32,
  pixels~ : Bytes,
  non_clear_pixels~ : Int32,
) -> GpuFrameReadback {
  {
    width,
    height,
    pixels,
    checksum: gpu_presentation_fnv1a64(pixels),
    non_clear_pixels,
  }
}
