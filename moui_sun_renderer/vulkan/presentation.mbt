///|
/// Typed result codes for the native-window Vulkan presentation route. The
/// numeric values mirror the C ABI status codes so probes can map host
/// failures without parsing opaque strings.
#derive(Eq, Debug)
pub(all) enum SunVulkanPresentationStatus {
  PresentationReady
  PresentationLoaderMissing
  PresentationIcdMissing
  PresentationSurfaceUnavailable
  PresentationSwapchainUnsupported
  PresentationPresentFailed
  PresentationAcquireTimeout
  PresentationResizeNeeded
  PresentationInitFailed
  PresentationReadbackFailed
  PresentationInvalidTarget
}

///|
pub fn SunVulkanPresentationStatus::label(
  self : SunVulkanPresentationStatus,
) -> String {
  match self {
    PresentationReady => "Vulkan presentation is ready"
    PresentationLoaderMissing => "Vulkan loader not found"
    PresentationIcdMissing =>
      "Vulkan ICD or physical device unavailable for presentation"
    PresentationSurfaceUnavailable => "Vulkan native-window surface unavailable"
    PresentationSwapchainUnsupported => "Vulkan swapchain unsupported"
    PresentationPresentFailed => "Vulkan swapchain present failed"
    PresentationAcquireTimeout => "Vulkan swapchain acquire timed out"
    PresentationResizeNeeded => "Vulkan swapchain resize needed"
    PresentationInitFailed => "Vulkan presentation initialization failed"
    PresentationReadbackFailed => "Vulkan presentation readback failed"
    PresentationInvalidTarget => "Vulkan presentation target invalid"
  }
}

///|
fn sun_vulkan_presentation_status(code : Int32) -> SunVulkanPresentationStatus {
  match code {
    1 => PresentationReady
    10 => PresentationLoaderMissing
    11 => PresentationIcdMissing
    12 => PresentationSurfaceUnavailable
    13 => PresentationSwapchainUnsupported
    14 => PresentationPresentFailed
    15 => PresentationAcquireTimeout
    16 => PresentationResizeNeeded
    17 => PresentationInitFailed
    18 => PresentationReadbackFailed
    19 => PresentationInvalidTarget
    _ => PresentationInitFailed
  }
}

///|
/// Map a native presentation status code and diagnostic to the public contract
/// error family. An unexpected ready code on a failed operation is an init
/// failure rather than a fabricated success.
pub fn vulkan_presentation_error(
  code : Int32,
  diagnostic : String,
) -> @gpu_presentation.GpuPresentationError {
  let message = if diagnostic == "" {
    sun_vulkan_presentation_status(code).label()
  } else {
    diagnostic
  }
  match sun_vulkan_presentation_status(code) {
    PresentationLoaderMissing => @gpu_presentation.LoaderMissing(message)
    PresentationIcdMissing => @gpu_presentation.IcdMissing(message)
    PresentationSurfaceUnavailable =>
      @gpu_presentation.SurfaceUnavailable(message)
    PresentationSwapchainUnsupported =>
      @gpu_presentation.SwapchainUnsupported(message)
    PresentationPresentFailed => @gpu_presentation.PresentFailed(message)
    PresentationAcquireTimeout => @gpu_presentation.AcquireTimeout(message)
    PresentationResizeNeeded => @gpu_presentation.ResizeNeeded(message)
    PresentationReadbackFailed => @gpu_presentation.ReadbackFailed(message)
    PresentationInvalidTarget => @gpu_presentation.InvalidTarget(message)
    PresentationInitFailed | PresentationReady =>
      @gpu_presentation.InitFailed(message)
  }
}

///|
#derive(Eq, Debug)
pub(all) struct SunVulkanPresentationMetadata {
  adapter_name : String
  adapter_kind : String
  driver_name : String
  driver_version : String
  api_version : String
  swapchain_format : String
  window_backend : String
  width : Int32
  height : Int32
  frames_presented : Int32
  resize_count : Int32
}

///|
fn sun_vulkan_parse_decimal(text : String) -> Int32 {
  let trimmed = text.trim()
  if trimmed == "" {
    return -1
  }
  let mut value = 0
  for ch in trimmed {
    let code = ch.to_int()
    if code < 48 || code > 57 {
      return -1
    }
    value = value * 10 + (code - 48)
  }
  value
}

///|
fn sun_vulkan_info_field(fields : Array[StringView], index : Int32) -> String {
  if index >= 0 && index < fields.length() {
    fields[index].to_owned()
  } else {
    ""
  }
}

///|
fn sun_vulkan_info_number(fields : Array[StringView], index : Int32) -> Int32 {
  let parsed = sun_vulkan_parse_decimal(sun_vulkan_info_field(fields, index))
  if parsed < 0 {
    0
  } else {
    parsed
  }
}

///|
pub fn SunVulkanPresentationMetadata::parse(
  info : String,
) -> SunVulkanPresentationMetadata? {
  let fields = info.split("\n").to_array()
  guard fields.length() >= 11 else { return None }
  guard fields[0] != "" && fields[2] != "" && fields[5] != "" else {
    return None
  }
  Some({
    adapter_name: fields[0].to_owned(),
    driver_version: fields[1].to_owned(),
    api_version: fields[2].to_owned(),
    adapter_kind: fields[3].to_owned(),
    swapchain_format: fields[4].to_owned(),
    window_backend: fields[5].to_owned(),
    driver_name: fields[6].to_owned(),
    width: sun_vulkan_info_number(fields, 7),
    height: sun_vulkan_info_number(fields, 8),
    frames_presented: sun_vulkan_info_number(fields, 9),
    resize_count: sun_vulkan_info_number(fields, 10),
  })
}

///|
fn sun_vulkan_read_i32_le(bytes : Bytes, offset : Int32) -> Int32 {
  bytes[offset].to_int() |
  (bytes[offset + 1].to_int() << 8) |
  (bytes[offset + 2].to_int() << 16) |
  (bytes[offset + 3].to_int() << 24)
}

///|
pub struct SunVulkanX11Window {
  priv handle : UInt64
  priv mut disposed : Bool
}

///|
pub fn SunVulkanX11Window::create(
  width~ : Int32,
  height~ : Int32,
) -> Result[Self, @gpu_presentation.GpuPresentationError] {
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let handle = vulkan_x11_window_create_raw(
    width,
    height,
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  if handle == 0UL || code != 1 {
    Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  } else {
    Ok({ handle, disposed: false, })
  }
}

///|
pub fn SunVulkanX11Window::display(self : SunVulkanX11Window) -> UInt64 {
  if self.disposed {
    0UL
  } else {
    vulkan_x11_window_display_raw(self.handle)
  }
}

///|
pub fn SunVulkanX11Window::window_id(self : SunVulkanX11Window) -> UInt64 {
  if self.disposed {
    0UL
  } else {
    vulkan_x11_window_id_raw(self.handle)
  }
}

///|
pub fn SunVulkanX11Window::resize(
  self : SunVulkanX11Window,
  width~ : Int32,
  height~ : Int32,
) -> Result[Unit, @gpu_presentation.GpuPresentationError] {
  if self.disposed {
    return Err(@gpu_presentation.InvalidTarget("Vulkan X11 window is disposed"))
  }
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let ok = vulkan_x11_window_resize_raw(
    self.handle,
    width,
    height,
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  if ok != 1 || code != 1 {
    Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  } else {
    Ok(())
  }
}

///|
pub fn SunVulkanX11Window::dispose(self : SunVulkanX11Window) -> Unit {
  if !self.disposed {
    self.disposed = true
    vulkan_x11_window_dispose_raw(self.handle)
  }
}

///|
/// XCB-backed native X11 window for hosts that expose XCB rather than Xlib.
/// The handle exposes the system `xcb_connection_t` and `xcb_window_t`; no XCB
/// library is vendored and the native C ABI resolves system symbols only.
pub struct SunVulkanXcbWindow {
  priv handle : UInt64
  priv mut disposed : Bool
}

///|
pub fn SunVulkanXcbWindow::create(
  width~ : Int32,
  height~ : Int32,
) -> Result[Self, @gpu_presentation.GpuPresentationError] {
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let handle = vulkan_xcb_window_create_raw(
    width,
    height,
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  if handle == 0UL || code != 1 {
    Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  } else {
    Ok({ handle, disposed: false, })
  }
}

///|
pub fn SunVulkanXcbWindow::connection(self : SunVulkanXcbWindow) -> UInt64 {
  if self.disposed {
    0UL
  } else {
    vulkan_xcb_window_connection_raw(self.handle)
  }
}

///|
pub fn SunVulkanXcbWindow::window_id(self : SunVulkanXcbWindow) -> UInt64 {
  if self.disposed {
    0UL
  } else {
    vulkan_xcb_window_id_raw(self.handle)
  }
}

///|
pub fn SunVulkanXcbWindow::resize(
  self : SunVulkanXcbWindow,
  width~ : Int32,
  height~ : Int32,
) -> Result[Unit, @gpu_presentation.GpuPresentationError] {
  if self.disposed {
    return Err(@gpu_presentation.InvalidTarget("Vulkan XCB window is disposed"))
  }
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let ok = vulkan_xcb_window_resize_raw(
    self.handle,
    width,
    height,
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  if ok != 1 || code != 1 {
    Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  } else {
    Ok(())
  }
}

///|
pub fn SunVulkanXcbWindow::dispose(self : SunVulkanXcbWindow) -> Unit {
  if !self.disposed {
    self.disposed = true
    vulkan_xcb_window_dispose_raw(self.handle)
  }
}

///|
/// Hidden Win32 HWND wrapper for the Vulkan `VK_KHR_win32_surface` route.
/// The native C ABI uses the system user32/kernel32 APIs only; hosts without
/// Win32 return a typed surface-unavailable error.
pub struct SunVulkanWin32Window {
  priv handle : UInt64
  priv mut disposed : Bool
}

///|
pub fn SunVulkanWin32Window::create(
  width~ : Int32,
  height~ : Int32,
) -> Result[Self, @gpu_presentation.GpuPresentationError] {
  if width <= 0 || height <= 0 {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan hidden Win32 HWND size must be positive",
      ),
    )
  }
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let handle = vulkan_win32_window_create_raw(
    width,
    height,
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  if handle == 0UL || code != 1 {
    Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  } else {
    Ok({ handle, disposed: false, })
  }
}

///|
pub fn SunVulkanWin32Window::hwnd(self : SunVulkanWin32Window) -> UInt64 {
  if self.disposed {
    0UL
  } else {
    vulkan_win32_window_hwnd_raw(self.handle)
  }
}

///|
pub fn SunVulkanWin32Window::resize(
  self : SunVulkanWin32Window,
  width~ : Int32,
  height~ : Int32,
) -> Result[Unit, @gpu_presentation.GpuPresentationError] {
  if self.disposed {
    return Err(
      @gpu_presentation.InvalidTarget("Vulkan hidden HWND is disposed"),
    )
  }
  if width <= 0 || height <= 0 {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan hidden HWND resize extent must be positive",
      ),
    )
  }
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let ok = vulkan_win32_window_resize_raw(
    self.handle,
    width,
    height,
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  if ok != 1 || code != 1 {
    Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  } else {
    Ok(())
  }
}

///|
pub fn SunVulkanWin32Window::dispose(self : SunVulkanWin32Window) -> Unit {
  if !self.disposed {
    self.disposed = true
    vulkan_win32_window_dispose_raw(self.handle)
  }
}

///|
priv enum SunVulkanSurfaceRoute {
  SurfaceXlib
  SurfaceXcb
  SurfaceWin32
}

///|
pub struct SunVulkanPresenter {
  priv mut session : UInt64
  priv mut target : @gpu_presentation.GpuPresentationTarget?
  priv mut info : String
  priv mut disposed : Bool
  priv mut frame_serial : UInt64
  priv mut active_frame : UInt64
  priv mut active_clear : @gpu_presentation.GpuPresentationColor
  priv mut frames_presented : Int32
  priv mut resize_count : Int32
}

///|
pub fn SunVulkanPresenter::new() -> SunVulkanPresenter {
  {
    session: 0UL,
    target: None,
    info: "",
    disposed: false,
    frame_serial: 0UL,
    active_frame: 0UL,
    active_clear: { red: 0.0, green: 0.0, blue: 0.0, alpha: 1.0, },
    frames_presented: 0,
    resize_count: 0,
  }
}

///|
fn SunVulkanPresenter::initialize_swapchain(
  self : SunVulkanPresenter,
  target : @gpu_presentation.GpuPresentationTarget,
  route : SunVulkanSurfaceRoute,
) -> Result[Unit, @gpu_presentation.GpuPresentationError] {
  if self.disposed {
    return Err(@gpu_presentation.InitFailed("Vulkan presenter is disposed"))
  }
  if self.session != 0UL {
    return Err(
      @gpu_presentation.InitFailed("Vulkan presentation is already initialized"),
    )
  }
  if target.backend != @gpu_presentation.GpuVulkan {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan presenter rejects non-Vulkan presentation targets",
      ),
    )
  }
  if !target.valid() {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan presentation target has a non-positive physical size",
      ),
    )
  }
  match route {
    SurfaceXcb =>
      if target.window_kind !=
        @gpu_presentation.GpuPresentationWindowKind::X11Window {
        return Err(
          @gpu_presentation.InvalidTarget(
            "Vulkan XCB presentation requires an X11 window target",
          ),
        )
      }
    SurfaceXlib =>
      if target.window_kind !=
        @gpu_presentation.GpuPresentationWindowKind::X11Window {
        return Err(
          @gpu_presentation.InvalidTarget(
            "Vulkan Xlib presentation requires an X11 window target",
          ),
        )
      }
    SurfaceWin32 =>
      if target.window_kind !=
        @gpu_presentation.GpuPresentationWindowKind::HiddenWin32Hwnd {
        return Err(
          @gpu_presentation.InvalidTarget(
            "Vulkan Win32 presentation requires a hidden Win32 HWND target",
          ),
        )
      }
  }
  let (window_error, display_handle, window_handle) = sun_vulkan_native_window_handles(
    target,
  )
  match window_error {
    Some(error) => return Err(error)
    None => ()
  }
  let physical_width = target.physical_width()
  let physical_height = target.physical_height()
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let handle = match route {
    SurfaceXcb =>
      vulkan_xcb_presentation_create_raw(
        display_handle,
        window_handle,
        physical_width,
        physical_height,
        status,
        diag,
        diag.length(),
      )
    SurfaceXlib =>
      vulkan_xlib_presentation_create_raw(
        display_handle,
        window_handle,
        physical_width,
        physical_height,
        status,
        diag,
        diag.length(),
      )
    SurfaceWin32 =>
      vulkan_win32_presentation_create_raw(
        display_handle,
        window_handle,
        physical_width,
        physical_height,
        status,
        diag,
        diag.length(),
      )
  }
  let code = sun_vulkan_read_i32_le(status, 0)
  if handle == 0UL || code != 1 {
    return Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  }
  self.session = handle
  self.target = Some(target)
  self.disposed = false
  self.frame_serial = 0UL
  self.active_frame = 0UL
  self.frames_presented = 0
  self.resize_count = 0
  sun_vulkan_presenter_refresh_info(self)
  Ok(())
}

///|
/// Create an XCB-backed swapchain presentation session. The connection and
/// window handles come from `SunVulkanXcbWindow`; metadata reports the exact
/// `x11-xcb-window` host backend.
pub fn SunVulkanPresenter::create_swapchain_xcb(
  self : SunVulkanPresenter,
  target : @gpu_presentation.GpuPresentationTarget,
) -> Result[Unit, @gpu_presentation.GpuPresentationError] {
  self.initialize_swapchain(target, SurfaceXcb)
}

///|
/// Create a Win32-backed swapchain presentation session from a hidden HWND.
/// Hosts without Win32 return a typed surface-unavailable error.
pub fn SunVulkanPresenter::create_swapchain_win32(
  self : SunVulkanPresenter,
  target : @gpu_presentation.GpuPresentationTarget,
) -> Result[Unit, @gpu_presentation.GpuPresentationError] {
  self.initialize_swapchain(target, SurfaceWin32)
}

///|
fn sun_vulkan_presenter_refresh_info(presenter : SunVulkanPresenter) -> Unit {
  if presenter.session == 0UL {
    presenter.info = ""
    return
  }
  let buffer = Bytes::make(768, 0)
  let length = vulkan_presentation_info_raw(
    presenter.session,
    buffer,
    buffer.length(),
  )
  if length <= 0 {
    presenter.info = ""
  } else {
    presenter.info = @utf8.decode_lossy(buffer[:length], ignore_bom=false)
  }
}

///|
pub fn SunVulkanPresenter::presentation_metadata(
  self : SunVulkanPresenter,
) -> SunVulkanPresentationMetadata? {
  sun_vulkan_presenter_refresh_info(self)
  SunVulkanPresentationMetadata::parse(self.info)
}

///|
fn sun_vulkan_core_color(
  color : @gpu_presentation.GpuPresentationColor,
) -> @core.Color {
  @core.Color::rgba(r=color.red, g=color.green, b=color.blue, a=color.alpha)
}

///|
fn sun_vulkan_core_rect(
  rect : @gpu_presentation.GpuPresentationRect,
) -> @core.Rect {
  @core.Rect::new(x=rect.x, y=rect.y, width=rect.width, height=rect.height)
}

///|
fn sun_vulkan_clear_color(
  commands : Array[@gpu_presentation.GpuPresentationCommand],
) -> @gpu_presentation.GpuPresentationColor {
  let mut clear : @gpu_presentation.GpuPresentationColor = {
    red: 0.0,
    green: 0.0,
    blue: 0.0,
    alpha: 1.0,
  }
  for command in commands {
    match command {
      @gpu_presentation.Clear(color) => clear = color
      _ => ()
    }
  }
  clear
}

///|
fn sun_vulkan_core_commands(
  commands : Array[@gpu_presentation.GpuPresentationCommand],
) -> Array[@core.DrawCommand] {
  let lowered : Array[@core.DrawCommand] = []
  for command in commands {
    match command {
      @gpu_presentation.Clear(color) =>
        lowered.push(@core.Clear(sun_vulkan_core_color(color)))
      @gpu_presentation.FillRect(rect, color) =>
        lowered.push(
          @core.FillRect(
            sun_vulkan_core_rect(rect),
            sun_vulkan_core_color(color),
          ),
        )
      @gpu_presentation.FillRoundedRect(rect, radius, color) =>
        lowered.push(
          @core.FillRoundedRect(
            @core.RoundedRect::new(rect=sun_vulkan_core_rect(rect), radius~),
            sun_vulkan_core_color(color),
          ),
        )
      @gpu_presentation.FillLinearGradient(rect, radius, start_color, end_color) =>
        lowered.push(
          @core.FillRoundedRectBrush(
            @core.RoundedRect::new(rect=sun_vulkan_core_rect(rect), radius~),
            @core.Brush::linear_gradient(
              start=@core.Point::new(x=rect.x, y=rect.y),
              end=@core.Point::new(x=rect.x + rect.width, y=rect.y),
              start_color=sun_vulkan_core_color(start_color),
              end_color=sun_vulkan_core_color(end_color),
            ),
          ),
        )
    }
  }
  lowered
}

///|
fn sun_vulkan_count_non_clear_pixels(
  pixels : Bytes,
  width : Int32,
  height : Int32,
  clear : @gpu_presentation.GpuPresentationColor,
) -> Int32 {
  let clear_red = (clear.red * 255.0 + 0.5).to_int()
  let clear_green = (clear.green * 255.0 + 0.5).to_int()
  let clear_blue = (clear.blue * 255.0 + 0.5).to_int()
  let clear_alpha = (clear.alpha * 255.0 + 0.5).to_int()
  let mut count = 0
  for index in 0..<(width * height) {
    let offset = index * 4
    if pixels[offset].to_int() != clear_red ||
      pixels[offset + 1].to_int() != clear_green ||
      pixels[offset + 2].to_int() != clear_blue ||
      pixels[offset + 3].to_int() != clear_alpha {
      count = count + 1
    }
  }
  count
}

///|
fn sun_vulkan_native_window_handles(
  target : @gpu_presentation.GpuPresentationTarget,
) -> (@gpu_presentation.GpuPresentationError?, UInt64, UInt64) {
  match target.window {
    @gpu_presentation.NativeWindow(handle) =>
      (None, handle.display_handle, handle.window_handle)
    @gpu_presentation.HostSurface(_) =>
      (
        Some(
          @gpu_presentation.InvalidTarget(
            "Vulkan native-window presentation requires a native window handle",
          ),
        ),
        0UL,
        0UL,
      )
  }
}

///|
pub impl @gpu_presentation.GpuPresenter for SunVulkanPresenter with fn create_swapchain(
  self,
  target,
) {
  match target.window_kind {
    @gpu_presentation.GpuPresentationWindowKind::X11Window =>
      self.initialize_swapchain(target, SurfaceXlib)
    @gpu_presentation.GpuPresentationWindowKind::HiddenWin32Hwnd =>
      self.initialize_swapchain(target, SurfaceWin32)
    @gpu_presentation.GpuPresentationWindowKind::HostSurfaceDescriptor =>
      Err(
        @gpu_presentation.InvalidTarget(
          "Vulkan native-window presentation requires a native window handle",
        ),
      )
  }
}

///|
pub impl @gpu_presentation.GpuPresenter for SunVulkanPresenter with fn acquire_frame(
  self,
) {
  if self.session == 0UL || self.disposed {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan presentation session is unavailable",
      ),
    )
  }
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let image_index = vulkan_presentation_acquire_raw(
    self.session,
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  let width = sun_vulkan_read_i32_le(status, 4)
  let height = sun_vulkan_read_i32_le(status, 8)
  if image_index < 0 || code != 1 || width <= 0 || height <= 0 {
    return Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  }
  self.frame_serial = self.frame_serial + 1UL
  self.active_frame = self.frame_serial
  Ok(@gpu_presentation.GpuAcquiredFrame::{
    acquired_serial: self.frame_serial,
    width,
    height,
  })
}

///|
pub impl @gpu_presentation.GpuPresenter for SunVulkanPresenter with fn render_frame(
  self,
  frame,
  commands,
) {
  if self.session == 0UL ||
    self.disposed ||
    frame.acquired_serial != self.active_frame {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan render requires the currently acquired frame",
      ),
    )
  }
  let target = match self.target {
    Some(target) => target
    None =>
      return Err(
        @gpu_presentation.InvalidTarget(
          "Vulkan presentation target is not initialized",
        ),
      )
  }
  if frame.width != target.physical_width() ||
    frame.height != target.physical_height() {
    return Err(
      @gpu_presentation.ResizeNeeded(
        "Vulkan frame extent does not match the requested native window size",
      ),
    )
  }
  let clear = sun_vulkan_clear_color(commands)
  let geometry = @metal.sun_visual_wire_geometry(
    commands=sun_vulkan_core_commands(commands),
    width=target.logical_width.to_double(),
    height=target.logical_height.to_double(),
    scale_factor=target.scale_factor,
  )
  let vertices = geometry.vertices()
  let items = geometry.items()
  let shapes = geometry.shapes()
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let ok = vulkan_presentation_render_raw(
    self.session,
    frame.width,
    frame.height,
    clear.red,
    clear.green,
    clear.blue,
    clear.alpha,
    vertices,
    vertices.length(),
    items,
    items.length(),
    shapes,
    shapes.length(),
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  if ok != 1 || code != 1 {
    return Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  }
  self.active_clear = clear
  Ok(())
}

///|
pub impl @gpu_presentation.GpuPresenter for SunVulkanPresenter with fn readback_frame(
  self,
  frame,
) {
  if self.session == 0UL ||
    self.disposed ||
    frame.acquired_serial != self.active_frame {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan readback requires the currently acquired frame",
      ),
    )
  }
  let required_bytes = frame.width * frame.height * 4
  if required_bytes <= 0 {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan readback frame extent must be positive",
      ),
    )
  }
  let output = Bytes::make(required_bytes, 0)
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let written = vulkan_presentation_readback_raw(
    self.session,
    output,
    output.length(),
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  if written != required_bytes || code != 1 {
    let diagnostic = if code == 1 {
      "Vulkan readback returned a mismatched pixel byte count"
    } else {
      nul_terminated_utf8(diag)
    }
    return Err(
      vulkan_presentation_error(if code == 1 { 18 } else { code }, diagnostic),
    )
  }
  let pixels = output[:written].to_owned()
  let non_clear_pixels = sun_vulkan_count_non_clear_pixels(
    pixels,
    frame.width,
    frame.height,
    self.active_clear,
  )
  Ok(
    @gpu_presentation.GpuFrameReadback::new(
      width=frame.width,
      height=frame.height,
      pixels~,
      non_clear_pixels~,
    ),
  )
}

///|
pub impl @gpu_presentation.GpuPresenter for SunVulkanPresenter with fn present_frame(
  self,
  frame,
) {
  if self.session == 0UL ||
    self.disposed ||
    frame.acquired_serial != self.active_frame {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan present requires the currently acquired frame",
      ),
    )
  }
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let ok = vulkan_presentation_present_raw(
    self.session,
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  if ok != 1 || code != 1 {
    return Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  }
  self.active_frame = 0UL
  self.frames_presented = self.frames_presented + 1
  sun_vulkan_presenter_refresh_info(self)
  Ok(())
}

///|
pub impl @gpu_presentation.GpuPresenter for SunVulkanPresenter with fn resize(
  self,
  logical_width,
  logical_height,
  scale_factor,
) {
  if self.session == 0UL || self.disposed {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan presentation session is unavailable",
      ),
    )
  }
  let target = match self.target {
    Some(target) => target
    None =>
      return Err(
        @gpu_presentation.InvalidTarget(
          "Vulkan presentation target is not initialized",
        ),
      )
  }
  let updated = target.with_logical_size(
    logical_width, logical_height, scale_factor,
  )
  if !updated.valid() {
    return Err(
      @gpu_presentation.InvalidTarget(
        "Vulkan resize target has a non-positive physical size",
      ),
    )
  }
  let status = Bytes::make(12, 0)
  let diag = Bytes::make(256, 0)
  let ok = vulkan_presentation_resize_raw(
    self.session,
    updated.physical_width(),
    updated.physical_height(),
    status,
    diag,
    diag.length(),
  )
  let code = sun_vulkan_read_i32_le(status, 0)
  if ok != 1 || code != 1 {
    return Err(vulkan_presentation_error(code, nul_terminated_utf8(diag)))
  }
  self.target = Some(updated)
  self.active_frame = 0UL
  self.resize_count = self.resize_count + 1
  sun_vulkan_presenter_refresh_info(self)
  Ok(())
}

///|
pub impl @gpu_presentation.GpuPresenter for SunVulkanPresenter with fn metadata(
  self,
) {
  match self.presentation_metadata() {
    Some(metadata) =>
      {
        driver_name: metadata.driver_name,
        driver_version: metadata.driver_version,
        adapter_name: metadata.adapter_name,
        api_version: metadata.api_version,
        swapchain_format: metadata.swapchain_format,
        window_backend: metadata.window_backend,
      }
    None =>
      {
        driver_name: "",
        driver_version: "",
        adapter_name: "",
        api_version: "",
        swapchain_format: "",
        window_backend: "",
      }
  }
}

///|
pub impl @gpu_presentation.GpuPresenter for SunVulkanPresenter with fn dispose(
  self,
) {
  if !self.disposed {
    self.disposed = true
    if self.session != 0UL {
      let session = self.session
      self.session = 0UL
      vulkan_presentation_dispose_raw(session)
    }
  }
}

///|
pub fn SunVulkanPresenter::frames_presented(self : SunVulkanPresenter) -> Int32 {
  self.frames_presented
}

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_x11_window_create_raw(
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> UInt64 = "moui_vulkan_x11_window_create"

///|
extern "C" fn vulkan_x11_window_display_raw(handle : UInt64) -> UInt64 = "moui_vulkan_x11_window_display"

///|
extern "C" fn vulkan_x11_window_id_raw(handle : UInt64) -> UInt64 = "moui_vulkan_x11_window_id"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_x11_window_resize_raw(
  handle : UInt64,
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_vulkan_x11_window_resize"

///|
extern "C" fn vulkan_x11_window_dispose_raw(handle : UInt64) -> Unit = "moui_vulkan_x11_window_dispose"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_xcb_window_create_raw(
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> UInt64 = "moui_vulkan_xcb_window_create"

///|
extern "C" fn vulkan_xcb_window_connection_raw(handle : UInt64) -> UInt64 = "moui_vulkan_xcb_window_display"

///|
extern "C" fn vulkan_xcb_window_id_raw(handle : UInt64) -> UInt64 = "moui_vulkan_xcb_window_id"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_xcb_window_resize_raw(
  handle : UInt64,
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_vulkan_xcb_window_resize"

///|
extern "C" fn vulkan_xcb_window_dispose_raw(handle : UInt64) -> Unit = "moui_vulkan_xcb_window_dispose"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_win32_window_create_raw(
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> UInt64 = "moui_vulkan_win32_window_create"

///|
extern "C" fn vulkan_win32_window_hwnd_raw(handle : UInt64) -> UInt64 = "moui_vulkan_win32_window_hwnd"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_win32_window_resize_raw(
  handle : UInt64,
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_vulkan_win32_window_resize"

///|
extern "C" fn vulkan_win32_window_dispose_raw(handle : UInt64) -> Unit = "moui_vulkan_win32_window_dispose"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_xlib_presentation_create_raw(
  display_handle : UInt64,
  window_handle : UInt64,
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> UInt64 = "moui_vulkan_xlib_presentation_create"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_xcb_presentation_create_raw(
  connection_handle : UInt64,
  window_handle : UInt64,
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> UInt64 = "moui_vulkan_xcb_presentation_create"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_win32_presentation_create_raw(
  display_handle : UInt64,
  window_handle : UInt64,
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> UInt64 = "moui_vulkan_win32_presentation_create"

///|
#borrow(out)
extern "C" fn vulkan_presentation_info_raw(
  handle : UInt64,
  out : Bytes,
  out_bytes : Int32,
) -> Int32 = "moui_vulkan_presentation_info"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_presentation_acquire_raw(
  handle : UInt64,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_vulkan_presentation_acquire"

///|
#borrow(vertices, items, shapes, out_status, out_diag)
extern "C" fn vulkan_presentation_render_raw(
  handle : UInt64,
  width : Int32,
  height : Int32,
  red : Double,
  green : Double,
  blue : Double,
  alpha : Double,
  vertices : Bytes,
  vertex_bytes : Int32,
  items : Bytes,
  item_bytes : Int32,
  shapes : Bytes,
  shape_bytes : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_vulkan_presentation_render"

///|
#borrow(output, out_status, out_diag)
extern "C" fn vulkan_presentation_readback_raw(
  handle : UInt64,
  output : Bytes,
  output_bytes : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_vulkan_presentation_readback"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_presentation_present_raw(
  handle : UInt64,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_vulkan_presentation_present"

///|
#borrow(out_status, out_diag)
extern "C" fn vulkan_presentation_resize_raw(
  handle : UInt64,
  width : Int32,
  height : Int32,
  out_status : Bytes,
  out_diag : Bytes,
  out_diag_bytes : Int32,
) -> Int32 = "moui_vulkan_presentation_resize"

///|
extern "C" fn vulkan_presentation_dispose_raw(handle : UInt64) -> Unit = "moui_vulkan_presentation_dispose"
