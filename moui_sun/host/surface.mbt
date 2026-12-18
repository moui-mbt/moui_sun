///|
/// Surface/presenter seam used by the CPU renderer and its host adapters.
///
/// Implementations own the logical size, scale factor, pixel conversion, and
/// upload. A desktop adapter may wrap a native surface; a test adapter may
/// record frames in memory.
pub(open) trait HostSurface {
  fn host_metrics(Self) -> HostSurfaceMetrics
  fn host_pixel_size(Self) -> HostPixelSize
  fn host_resize(Self, HostSurfaceMetrics) -> Result[Unit, HostError]
  fn host_present_rgba(Self, RgbaFrame) -> Result[Unit, HostError]
}

///|
/// Deterministic in-memory surface for adapter tests.
pub struct MemorySurface {
  mut metrics : HostSurfaceMetrics
  mut present_count : Int32
  mut fail_present : HostError?
}

///|
pub fn MemorySurface::new(metrics : HostSurfaceMetrics) -> MemorySurface {
  { metrics, present_count: 0, fail_present: None, }
}

///|
/// Make the next present fail with a caller-supplied typed error.
pub fn MemorySurface::with_present_error(
  self : MemorySurface,
  error : HostError,
) -> MemorySurface {
  self.fail_present = Some(error)
  self
}

///|
pub fn MemorySurface::present_count(self : MemorySurface) -> Int32 {
  self.present_count
}

///|
pub fn MemorySurface::pixel_size(self : MemorySurface) -> HostPixelSize {
  self.metrics.pixel_size()
}

///|
pub fn MemorySurface::resize(
  self : MemorySurface,
  metrics : HostSurfaceMetrics,
) -> Result[Unit, HostError] {
  self.metrics = metrics
  Ok(())
}

///|
pub fn MemorySurface::present_rgba(
  self : MemorySurface,
  frame : RgbaFrame,
) -> Result[Unit, HostError] {
  HostSurface::host_present_rgba(self, frame)
}

///|
pub impl HostSurface for MemorySurface with fn host_metrics(self) {
  self.metrics
}

///|
pub impl HostSurface for MemorySurface with fn host_pixel_size(self) {
  self.metrics.pixel_size()
}

///|
pub impl HostSurface for MemorySurface with fn host_resize(self, metrics) {
  self.metrics = metrics
  Ok(())
}

///|
pub impl HostSurface for MemorySurface with fn host_present_rgba(self, frame) {
  match self.fail_present {
    Some(error) => {
      self.fail_present = None
      Err(error)
    }
    None => {
      match validate_rgba_frame(self.metrics, frame) {
        Ok(_) => ()
        Err(error) => return Err(error)
      }
      self.present_count = self.present_count + 1
      Ok(())
    }
  }
}

///|
/// Validate an RGBA frame against the pixel size promised by a host surface.
///
/// Native and browser presenters share this check so a size, stride, or
/// buffer-shortage failure is reported as the same typed `HostError` on every
/// route.
pub fn validate_rgba_frame(
  metrics : HostSurfaceMetrics,
  frame : RgbaFrame,
) -> Result[Unit, HostError] {
  let pixels = metrics.pixel_size()
  if frame.width <= 0 || frame.height <= 0 {
    return Err(
      PresentFailed(
        @graphics.PresentError::InvalidDimensions(frame.width, frame.height),
      ),
    )
  }
  if frame.width != pixels.width || frame.height != pixels.height {
    return Err(
      PresentFailed(
        @graphics.PresentError::SizeMismatch(
          pixels.width,
          pixels.height,
          frame.width,
          frame.height,
        ),
      ),
    )
  }
  if frame.row_bytes < frame.width * 4 {
    return Err(
      PresentFailed(
        @graphics.PresentError::InvalidRowBytes(
          frame.row_bytes,
          frame.width * 4,
        ),
      ),
    )
  }
  let required = frame.row_bytes * frame.height
  if frame.pixels.length() < required {
    return Err(
      PresentFailed(
        @graphics.PresentError::PixelBufferTooSmall(
          frame.pixels.length(),
          required,
        ),
      ),
    )
  }
  Ok(())
}
