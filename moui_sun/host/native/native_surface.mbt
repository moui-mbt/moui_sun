///|
/// Native surface adapter. It owns logical size and scale, converts to pixels,
/// and delegates uploads and validation to `@softbuffer.NativeSurface`.
pub struct NativeHostSurface {
  native : @softbuffer.NativeSurface
  mut metrics : @host.HostSurfaceMetrics
}

///|
pub fn NativeHostSurface::new(
  handle : UInt64,
  metrics : @host.HostSurfaceMetrics,
) -> NativeHostSurface {
  let pixels = metrics.pixel_size()
  {
    native: @softbuffer.NativeSurface::new(handle, pixels.width, pixels.height),
    metrics,
  }
}

///|
pub fn NativeHostSurface::from_pixels(
  handle : UInt64,
  width : Int32,
  height : Int32,
) -> NativeHostSurface {
  NativeHostSurface::new(
    handle,
    @host.HostSurfaceMetrics::new(
      logical_width=width,
      logical_height=height,
      scale=1.0,
    ),
  )
}

///|
pub fn NativeHostSurface::handle(self : NativeHostSurface) -> UInt64 {
  self.native.handle()
}

///|
pub fn NativeHostSurface::native_width(self : NativeHostSurface) -> Int32 {
  self.native.get_width()
}

///|
pub fn NativeHostSurface::native_height(self : NativeHostSurface) -> Int32 {
  self.native.get_height()
}

///|
pub fn NativeHostSurface::pixel_size(
  self : NativeHostSurface,
) -> @host.HostPixelSize {
  self.metrics.pixel_size()
}

///|
pub fn NativeHostSurface::resize(
  self : NativeHostSurface,
  metrics : @host.HostSurfaceMetrics,
) -> Result[Unit, @host.HostError] {
  let pixels = metrics.pixel_size()
  self.native.resize(pixels.width, pixels.height)
  self.metrics = metrics
  Ok(())
}

///|
pub fn NativeHostSurface::present_rgba(
  self : NativeHostSurface,
  frame : @host.RgbaFrame,
) -> Result[Unit, @host.HostError] {
  self.native.present_host_frame(frame)
}

///|
pub impl @host.HostSurface for NativeHostSurface with fn host_metrics(self) {
  self.metrics
}

///|
pub impl @host.HostSurface for NativeHostSurface with fn host_pixel_size(self) {
  self.metrics.pixel_size()
}

///|
pub impl @host.HostSurface for NativeHostSurface with fn host_resize(
  self,
  metrics,
) {
  self.resize(metrics)
}

///|
pub impl @host.HostSurface for NativeHostSurface with fn host_present_rgba(
  self,
  frame,
) {
  self.present_rgba(frame)
}
