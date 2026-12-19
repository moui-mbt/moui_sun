///|
/// Row orientation of an `RgbaFrame` handed to the HarmonyOS surface.
///
/// Sun frames are top-down. `BottomUp` exists so a host buffer with the native
/// window's row origin at the bottom can still be presented right-side up.
#derive(Eq, Debug)
pub(all) enum HarmonyOsFrameOrientation {
  TopDown
  BottomUp
}

///|
pub fn HarmonyOsFrameOrientation::code(
  self : HarmonyOsFrameOrientation,
) -> Int32 {
  match self {
    TopDown => 0
    BottomUp => 1
  }
}

///|
/// CPU presentation surface for an ArkUI `XComponent` surface.
///
/// The adapter stores the ArkUI surface id as an opaque `uint64_t`. The OHOS
/// implementation turns it into an `OHNativeWindow*` with
/// `OH_NativeWindow_CreateNativeWindowFromSurfaceId`, configures an
/// RGBA_8888 CPU-write buffer, and copies the tight `RgbaFrame` rows into the
/// buffer handle's mapped memory before flushing it. The portable fallback
/// rejects every attach on non-OHOS links without inventing a presentation.
///
/// This is a source-only route today: no HarmonyOS SDK, device, or emulator is
/// available on the evidence host, so the surface must not be represented as a
/// runtime-verified or `supported` target.
pub struct HarmonyOsHostSurface {
  surface_id : UInt64
  mut metrics : @host.HostSurfaceMetrics
  orientation : HarmonyOsFrameOrientation
}

///|
extern "C" fn moui_harmonyos_surface_prepare(
  surface_id : UInt64,
  logical_width : Int32,
  logical_height : Int32,
  scale : Double,
  orientation : Int32,
) -> Int32 = "moui_harmonyos_surface_prepare"

///|
extern "C" fn moui_harmonyos_surface_resize(
  surface_id : UInt64,
  logical_width : Int32,
  logical_height : Int32,
  scale : Double,
  orientation : Int32,
) -> Int32 = "moui_harmonyos_surface_resize"

///|
#borrow(pixels)
extern "C" fn moui_harmonyos_surface_present_rgba(
  surface_id : UInt64,
  width : Int32,
  height : Int32,
  row_bytes : Int32,
  pixels : Bytes,
  orientation : Int32,
) -> Int32 = "moui_harmonyos_surface_present_rgba"

///|
extern "C" fn moui_harmonyos_surface_release(surface_id : UInt64) -> Int32 = "moui_harmonyos_surface_release"

///|
fn harmonyos_valid_metrics(metrics : @host.HostSurfaceMetrics) -> Bool {
  let pixels = metrics.pixel_size()
  metrics.get_logical_width() > 0 &&
  metrics.get_logical_height() > 0 &&
  pixels.get_width() > 0 &&
  pixels.get_height() > 0 &&
  metrics.get_scale() > 0.0
}

///|
pub fn HarmonyOsHostSurface::attach(
  surface_id : UInt64,
  metrics : @host.HostSurfaceMetrics,
  orientation~ : HarmonyOsFrameOrientation = TopDown,
) -> Result[HarmonyOsHostSurface, @host.HostError] {
  if surface_id == 0 || !harmonyos_valid_metrics(metrics) {
    return Err(@host.UnsupportedHost("harmonyos"))
  }
  let status = moui_harmonyos_surface_prepare(
    surface_id,
    metrics.get_logical_width(),
    metrics.get_logical_height(),
    metrics.get_scale(),
    orientation.code(),
  )
  match status {
    0 => Ok({ surface_id, metrics, orientation, })
    1 => Err(@host.UnsupportedHost("harmonyos"))
    2 =>
      Err(
        @host.UnsupportedHost(
          "harmonyos: OH_NativeWindow_CreateNativeWindowFromSurfaceId failed",
        ),
      )
    3 =>
      Err(@host.PresentBackendFailed("HarmonyOS buffer geometry setup failed"))
    4 =>
      Err(@host.PresentBackendFailed("HarmonyOS RGBA_8888 format setup failed"))
    5 =>
      Err(
        @host.PresentBackendFailed(
          "HarmonyOS surface id is already attached to a native window",
        ),
      )
    6 =>
      Err(@host.PresentBackendFailed("HarmonyOS surface metrics are invalid"))
    _ =>
      Err(
        @host.PresentBackendFailed(
          "HarmonyOS native window preparation failed (status \{status})",
        ),
      )
  }
}

///|
pub fn HarmonyOsHostSurface::metrics(
  self : HarmonyOsHostSurface,
) -> @host.HostSurfaceMetrics {
  self.metrics
}

///|
pub fn HarmonyOsHostSurface::pixel_size(
  self : HarmonyOsHostSurface,
) -> @host.HostPixelSize {
  self.metrics.pixel_size()
}

///|
pub fn HarmonyOsHostSurface::surface_id(self : HarmonyOsHostSurface) -> UInt64 {
  self.surface_id
}

///|
pub fn HarmonyOsHostSurface::orientation(
  self : HarmonyOsHostSurface,
) -> HarmonyOsFrameOrientation {
  self.orientation
}

///|
pub fn HarmonyOsHostSurface::resize(
  self : HarmonyOsHostSurface,
  metrics : @host.HostSurfaceMetrics,
) -> Result[Unit, @host.HostError] {
  if !harmonyos_valid_metrics(metrics) {
    return Err(@host.UnsupportedHost("harmonyos"))
  }
  let status = moui_harmonyos_surface_resize(
    self.surface_id,
    metrics.get_logical_width(),
    metrics.get_logical_height(),
    metrics.get_scale(),
    self.orientation.code(),
  )
  match status {
    0 => {
      self.metrics = metrics
      Ok(())
    }
    1 =>
      Err(@host.PresentBackendFailed("HarmonyOS native window is not attached"))
    3 =>
      Err(@host.PresentBackendFailed("HarmonyOS buffer geometry setup failed"))
    4 =>
      Err(@host.PresentBackendFailed("HarmonyOS RGBA_8888 format setup failed"))
    6 =>
      Err(@host.PresentBackendFailed("HarmonyOS surface metrics are invalid"))
    _ =>
      Err(
        @host.PresentBackendFailed(
          "HarmonyOS native window resize failed (status \{status})",
        ),
      )
  }
}

///|
pub fn HarmonyOsHostSurface::present_rgba(
  self : HarmonyOsHostSurface,
  frame : @host.RgbaFrame,
) -> Result[Unit, @host.HostError] {
  match @host.validate_rgba_frame(self.metrics, frame) {
    Ok(_) => ()
    Err(error) => return Err(error)
  }
  let status = moui_harmonyos_surface_present_rgba(
    self.surface_id,
    frame.get_width(),
    frame.get_height(),
    frame.get_row_bytes(),
    frame.get_pixels(),
    self.orientation.code(),
  )
  match status {
    0 => Ok(())
    1 =>
      Err(
        @host.PresentBackendFailed(
          "HarmonyOS native window is not attached or the frame is invalid",
        ),
      )
    2 =>
      Err(
        @host.PresentBackendFailed(
          "OH_NativeWindow_NativeWindowRequestBuffer failed",
        ),
      )
    3 =>
      Err(
        @host.PresentBackendFailed(
          "OH_NativeWindow_GetBufferHandleFromNative returned no buffer handle",
        ),
      )
    4 => Err(@host.PresentBackendFailed("HarmonyOS release fence wait failed"))
    5 => Err(@host.PresentBackendFailed("HarmonyOS buffer mapping failed"))
    6 =>
      Err(
        @host.PresentBackendFailed("HarmonyOS native buffer is not RGBA_8888"),
      )
    7 =>
      Err(
        @host.PresentBackendFailed(
          "HarmonyOS native buffer is smaller than the presented frame",
        ),
      )
    8 => Err(@host.PresentBackendFailed("HarmonyOS RGBA row conversion failed"))
    9 => Err(@host.PresentBackendFailed("NativeWindowFlushBuffer failed"))
    10 =>
      Err(
        @host.PresentBackendFailed(
          "HarmonyOS surface received an unsupported frame orientation",
        ),
      )
    _ =>
      Err(
        @host.PresentBackendFailed(
          "HarmonyOS native window present failed (status \{status})",
        ),
      )
  }
}

///|
/// Release the native window created for this surface.
///
/// The ArkUI surface id remains owned by ArkUI. Calling present after release
/// fails with a typed error rather than using a destroyed window.
pub fn HarmonyOsHostSurface::release(
  self : HarmonyOsHostSurface,
) -> Result[Unit, @host.HostError] {
  let status = moui_harmonyos_surface_release(self.surface_id)
  match status {
    0 => Ok(())
    1 =>
      Err(@host.PresentBackendFailed("HarmonyOS native window is not attached"))
    _ =>
      Err(
        @host.PresentBackendFailed(
          "HarmonyOS native window release failed (status \{status})",
        ),
      )
  }
}

///|
pub impl @host.HostSurface for HarmonyOsHostSurface with fn host_metrics(self) {
  self.metrics
}

///|
pub impl @host.HostSurface for HarmonyOsHostSurface with fn host_pixel_size(
  self,
) {
  self.metrics.pixel_size()
}

///|
pub impl @host.HostSurface for HarmonyOsHostSurface with fn host_resize(
  self,
  metrics,
) {
  self.resize(metrics)
}

///|
pub impl @host.HostSurface for HarmonyOsHostSurface with fn host_present_rgba(
  self,
  frame,
) {
  self.present_rgba(frame)
}
