///|
/// How an `AndroidHostSurface` obtains its native window.
///
/// `JniSurface` carries a `jobject` for `android.view.Surface` and resolves it
/// with `ANativeWindow_fromSurface`. `NativeWindow` carries an already-acquired
/// `ANativeWindow*`. `Offscreen` is the deterministic proof presenter: it keeps
/// an RGBA buffer that accepts the same frame upload contract, so the shared Sun
/// scene can be hashed without an emulator or device.
#derive(Eq, Debug)
pub(all) enum AndroidSurfaceKind {
  JniSurface
  NativeWindow
  Offscreen
}

///|
pub fn AndroidSurfaceKind::code(self : AndroidSurfaceKind) -> Int32 {
  match self {
    JniSurface => 0
    NativeWindow => 1
    Offscreen => 2
  }
}

///|
/// Row orientation of an `RgbaFrame` handed to the Android surface.
#derive(Eq, Debug)
pub(all) enum AndroidFrameOrientation {
  TopDown
  BottomUp
}

///|
pub fn AndroidFrameOrientation::code(self : AndroidFrameOrientation) -> Int32 {
  match self {
    TopDown => 0
    BottomUp => 1
  }
}

///|
/// CPU presentation surface over an Android `Surface`/`ANativeWindow`.
///
/// The adapter owns only the opaque native surface handle created by the JNI
/// bridge. It never retains a Java local reference. Every presentation is
/// validated against the host metrics before it reaches native code, and all
/// native failures are mapped back to a typed `HostError`.
pub struct AndroidHostSurface {
  mut surface_handle : UInt64
  source_handle : UInt64
  kind : AndroidSurfaceKind
  mut metrics : @host.HostSurfaceMetrics
  orientation : AndroidFrameOrientation
}

///|
/// Resolve a Java `Surface` or `ANativeWindow` into an owned native surface.
///
/// Returns `0` when the handle cannot be resolved or the buffers geometry
/// cannot be configured as RGBA_8888. The returned handle is released by
/// `moui_android_surface_release`.
extern "C" fn moui_android_surface_attach(
  source_handle : UInt64,
  kind : Int32,
  pixel_width : Int32,
  pixel_height : Int32,
) -> UInt64 = "moui_android_surface_attach"

///|
extern "C" fn moui_android_surface_resize(
  surface_handle : UInt64,
  pixel_width : Int32,
  pixel_height : Int32,
) -> Int32 = "moui_android_surface_resize"

///|
#borrow(pixels)
extern "C" fn moui_android_surface_present_rgba(
  surface_handle : UInt64,
  width : Int32,
  height : Int32,
  row_bytes : Int32,
  pixels : Bytes,
  orientation : Int32,
) -> Int32 = "moui_android_surface_present_rgba"

///|
extern "C" fn moui_android_surface_release(surface_handle : UInt64) -> Unit = "moui_android_surface_release"

///|
extern "C" fn moui_android_offscreen_surface_create(
  pixel_width : Int32,
  pixel_height : Int32,
) -> UInt64 = "moui_android_offscreen_surface_create"

///|
#borrow(pixels)
extern "C" fn moui_android_offscreen_surface_present_rgba(
  surface_handle : UInt64,
  width : Int32,
  height : Int32,
  row_bytes : Int32,
  pixels : Bytes,
  orientation : Int32,
) -> Int32 = "moui_android_offscreen_surface_present_rgba"

///|
extern "C" fn moui_android_offscreen_surface_read_rgba(
  surface_handle : UInt64,
) -> Bytes = "moui_android_offscreen_surface_read_rgba"

///|
extern "C" fn moui_android_offscreen_surface_release(
  surface_handle : UInt64,
) -> Unit = "moui_android_offscreen_surface_release"

///|
fn android_metrics_are_valid(metrics : @host.HostSurfaceMetrics) -> Bool {
  let pixels = metrics.pixel_size()
  metrics.get_logical_width() > 0 &&
  metrics.get_logical_height() > 0 &&
  pixels.get_width() > 0 &&
  pixels.get_height() > 0 &&
  metrics.get_scale() > 0.0
}

///|
/// Attach to an Android `Surface` jobject or an `ANativeWindow*`.
///
/// `source_handle` is the opaque `uintptr_t` value supplied by the JNI caller.
/// The Java local reference may be dropped as soon as this function returns;
/// the adapter keeps only the native surface it acquired.
pub fn AndroidHostSurface::attach(
  source_handle : UInt64,
  metrics : @host.HostSurfaceMetrics,
  kind~ : AndroidSurfaceKind = JniSurface,
  orientation~ : AndroidFrameOrientation = TopDown,
) -> Result[AndroidHostSurface, @host.HostError] {
  if source_handle == 0UL ||
    kind == Offscreen ||
    !android_metrics_are_valid(metrics) {
    return Err(@host.UnsupportedHost("android"))
  }
  let pixels = metrics.pixel_size()
  let surface_handle = moui_android_surface_attach(
    source_handle,
    kind.code(),
    pixels.get_width(),
    pixels.get_height(),
  )
  if surface_handle == 0UL {
    return Err(@host.UnsupportedHost("android"))
  }
  Ok({ surface_handle, source_handle, kind, metrics, orientation, })
}

///|
/// Create the deterministic offscreen presenter used by host and JVM proofs.
///
/// This is an `ANativeWindow`-equivalent surface: it accepts the same RGBA
/// frame upload and supports an explicit read-back, but it owns a heap buffer
/// instead of a compositor buffer.
pub fn AndroidHostSurface::create_offscreen(
  metrics : @host.HostSurfaceMetrics,
  orientation~ : AndroidFrameOrientation = TopDown,
) -> Result[AndroidHostSurface, @host.HostError] {
  if !android_metrics_are_valid(metrics) {
    return Err(@host.UnsupportedHost("android"))
  }
  let pixels = metrics.pixel_size()
  let surface_handle = moui_android_offscreen_surface_create(
    pixels.get_width(),
    pixels.get_height(),
  )
  if surface_handle == 0UL {
    return Err(@host.UnsupportedHost("android"))
  }
  Ok({
    surface_handle,
    source_handle: 0UL,
    kind: Offscreen,
    metrics,
    orientation,
  })
}

///|
pub fn AndroidHostSurface::metrics(
  self : AndroidHostSurface,
) -> @host.HostSurfaceMetrics {
  self.metrics
}

///|
pub fn AndroidHostSurface::pixel_size(
  self : AndroidHostSurface,
) -> @host.HostPixelSize {
  self.metrics.pixel_size()
}

///|
pub fn AndroidHostSurface::surface_handle(self : AndroidHostSurface) -> UInt64 {
  self.surface_handle
}

///|
pub fn AndroidHostSurface::source_handle(self : AndroidHostSurface) -> UInt64 {
  self.source_handle
}

///|
pub fn AndroidHostSurface::kind(
  self : AndroidHostSurface,
) -> AndroidSurfaceKind {
  self.kind
}

///|
pub fn AndroidHostSurface::orientation(
  self : AndroidHostSurface,
) -> AndroidFrameOrientation {
  self.orientation
}

///|
pub fn AndroidHostSurface::resize(
  self : AndroidHostSurface,
  metrics : @host.HostSurfaceMetrics,
) -> Result[Unit, @host.HostError] {
  if !android_metrics_are_valid(metrics) {
    return Err(@host.UnsupportedHost("android"))
  }
  let pixels = metrics.pixel_size()
  let status = match self.kind {
    Offscreen => 0
    _ =>
      moui_android_surface_resize(
        self.surface_handle,
        pixels.get_width(),
        pixels.get_height(),
      )
  }
  if status != 0 {
    return Err(
      @host.PresentBackendFailed(
        "Android ANativeWindow buffers geometry resize failed (status \{status})",
      ),
    )
  }
  if self.kind == Offscreen {
    // The portable offscreen buffer is fixed-size. Re-create it so a resize
    // keeps the proof surface honest instead of silently accepting a frame
    // that the old buffer cannot hold.
    moui_android_offscreen_surface_release(self.surface_handle)
    let handle = moui_android_offscreen_surface_create(
      pixels.get_width(),
      pixels.get_height(),
    )
    if handle == 0UL {
      return Err(@host.UnsupportedHost("android"))
    }
    self.surface_handle = handle
  }
  self.metrics = metrics
  Ok(())
}

///|
pub fn AndroidHostSurface::present_rgba(
  self : AndroidHostSurface,
  frame : @host.RgbaFrame,
) -> Result[Unit, @host.HostError] {
  match @host.validate_rgba_frame(self.metrics, frame) {
    Ok(_) => ()
    Err(error) => return Err(error)
  }
  let status = match self.kind {
    Offscreen =>
      moui_android_offscreen_surface_present_rgba(
        self.surface_handle,
        frame.get_width(),
        frame.get_height(),
        frame.get_row_bytes(),
        frame.get_pixels(),
        self.orientation.code(),
      )
    _ =>
      moui_android_surface_present_rgba(
        self.surface_handle,
        frame.get_width(),
        frame.get_height(),
        frame.get_row_bytes(),
        frame.get_pixels(),
        self.orientation.code(),
      )
  }
  match status {
    0 => Ok(())
    1 =>
      Err(
        @host.PresentBackendFailed(
          "Android surface is not attached or the frame is invalid",
        ),
      )
    2 =>
      Err(
        @host.PresentBackendFailed(
          "ANativeWindow_lock failed for the presented frame",
        ),
      )
    3 =>
      Err(
        @host.PresentBackendFailed(
          "ANativeWindow did not expose an RGBA_8888 buffer",
        ),
      )
    4 => Err(@host.PresentBackendFailed("ANativeWindow_unlockAndPost failed"))
    5 => Err(@host.PresentBackendFailed("Android offscreen allocation failed"))
    6 =>
      Err(
        @host.PresentBackendFailed(
          "Android surface received an unsupported frame orientation",
        ),
      )
    _ =>
      Err(
        @host.PresentBackendFailed(
          "Android surface present failed (status \{status})",
        ),
      )
  }
}

///|
/// Read the offscreen surface back as tightly packed top-down RGBA.
///
/// Only `Offscreen` surfaces expose read-back; a real compositor surface has
/// no host-side pixel read unless the caller supplies a consumer.
pub fn AndroidHostSurface::read_rgba(
  self : AndroidHostSurface,
) -> Result[Bytes, @host.HostError] {
  if self.kind != Offscreen {
    return Err(
      @host.UnsupportedHost(
        "android pixel read-back is only available for offscreen surfaces",
      ),
    )
  }
  let pixels = moui_android_offscreen_surface_read_rgba(self.surface_handle)
  if pixels.length() == 0 {
    return Err(@host.PresentBackendFailed("Android offscreen read-back failed"))
  }
  Ok(pixels)
}

///|
pub fn AndroidHostSurface::release(self : AndroidHostSurface) -> Unit {
  match self.kind {
    Offscreen => moui_android_offscreen_surface_release(self.surface_handle)
    _ => moui_android_surface_release(self.surface_handle)
  }
}

///|
pub impl @host.HostSurface for AndroidHostSurface with fn host_metrics(self) {
  self.metrics
}

///|
pub impl @host.HostSurface for AndroidHostSurface with fn host_pixel_size(self) {
  self.metrics.pixel_size()
}

///|
pub impl @host.HostSurface for AndroidHostSurface with fn host_resize(
  self,
  metrics,
) {
  self.resize(metrics)
}

///|
pub impl @host.HostSurface for AndroidHostSurface with fn host_present_rgba(
  self,
  frame,
) {
  self.present_rgba(frame)
}
