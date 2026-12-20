///|
/// Windows hidden-HWND WARP D3D12 swapchain presentation proof. It is virtual /
/// headless behavior evidence only, never physical-desktop L3 or physical-GPU
/// hardware evidence. Missing loader/HWND/surface gets an explicit SKIP; a WARP
/// swapchain unavailable on the runner gets an explicit compile-only SKIP.
priv struct ProofCpuFallback {
  mut submit_count : Int32
  mut resize_count : Int32
  mut dispose_count : Int32
  mut last_full_repaint : Bool
}

///|
fn ProofCpuFallback::new() -> ProofCpuFallback {
  {
    submit_count: 0,
    resize_count: 0,
    dispose_count: 0,
    last_full_repaint: false,
  }
}

///|
impl @gpu_presentation.GpuCpuFallbackPresenter for ProofCpuFallback with fn submit_cpu_frame(
  self,
  _commands,
  full_repaint,
) {
  self.submit_count = self.submit_count + 1
  self.last_full_repaint = full_repaint
  true
}

///|
impl @gpu_presentation.GpuCpuFallbackPresenter for ProofCpuFallback with fn resize_cpu(
  self,
  _logical_width,
  _logical_height,
  _scale_factor,
) {
  self.resize_count = self.resize_count + 1
}

///|
impl @gpu_presentation.GpuCpuFallbackPresenter for ProofCpuFallback with fn dispose_cpu(
  self,
) {
  self.dispose_count = self.dispose_count + 1
}

///|
fn presentation_scene() -> Array[@gpu_presentation.GpuPresentationCommand] {
  let white = @gpu_presentation.GpuPresentationColor::{
    red: 1.0,
    green: 1.0,
    blue: 1.0,
    alpha: 1.0,
  }
  let red = @gpu_presentation.GpuPresentationColor::{
    red: 1.0,
    green: 0.0,
    blue: 0.0,
    alpha: 1.0,
  }
  let blue = @gpu_presentation.GpuPresentationColor::{
    red: 0.0,
    green: 0.0,
    blue: 1.0,
    alpha: 1.0,
  }
  let rect = @gpu_presentation.GpuPresentationRect::{
    x: 2.0,
    y: 2.0,
    width: 8.0,
    height: 8.0,
  }
  let rounded = @gpu_presentation.GpuPresentationRect::{
    x: 12.0,
    y: 2.0,
    width: 8.0,
    height: 8.0,
  }
  let gradient_rect = @gpu_presentation.GpuPresentationRect::{
    x: 2.0,
    y: 12.0,
    width: 28.0,
    height: 12.0,
  }
  [
    @gpu_presentation.Clear(white),
    @gpu_presentation.FillRect(rect, red),
    @gpu_presentation.FillRoundedRect(rounded, 3.0, blue),
    @gpu_presentation.FillLinearGradient(gradient_rect, 0.0, red, blue),
  ]
}

///|
fn presentation_pixel_at(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
) -> (Int32, Int32, Int32, Int32) {
  let index = (y * width + x) * 4
  (
    pixels[index].to_int(),
    pixels[index + 1].to_int(),
    pixels[index + 2].to_int(),
    pixels[index + 3].to_int(),
  )
}

///|
fn presentation_rgb_near(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
  red~ : Int32,
  green~ : Int32,
  blue~ : Int32,
  tolerance~ : Int32,
) -> Bool {
  let (r, g, b, _a) = presentation_pixel_at(pixels, width, x, y)
  (r - red).abs() <= tolerance &&
  (g - green).abs() <= tolerance &&
  (b - blue).abs() <= tolerance
}

///|
fn check_presentation_scene(
  pixels : Bytes,
  width : Int32,
  height : Int32,
) -> String? {
  if pixels.length() != width * height * 4 {
    return Some("readback returned an unexpected pixel buffer length")
  }
  if !presentation_rgb_near(
      pixels,
      width,
      0,
      0,
      red=255,
      green=255,
      blue=255,
      tolerance=2,
    ) {
    return Some("clear pixel probe failed at (0, 0)")
  }
  if !presentation_rgb_near(
      pixels,
      width,
      6,
      6,
      red=255,
      green=0,
      blue=0,
      tolerance=8,
    ) {
    return Some("fill-rect pixel probe failed at (6, 6)")
  }
  if !presentation_rgb_near(
      pixels,
      width,
      16,
      6,
      red=0,
      green=0,
      blue=255,
      tolerance=8,
    ) {
    return Some("rounded-rect pixel probe failed at (16, 6)")
  }
  if !presentation_rgb_near(
      pixels,
      width,
      3,
      15,
      red=255,
      green=0,
      blue=0,
      tolerance=24,
    ) {
    return Some("linear-gradient start pixel probe failed at (3, 15)")
  }
  if !presentation_rgb_near(
      pixels,
      width,
      29,
      15,
      red=0,
      green=0,
      blue=255,
      tolerance=24,
    ) {
    return Some("linear-gradient end pixel probe failed at (29, 15)")
  }
  None
}

///|
fn bytes_identical(first : Bytes, second : Bytes) -> Bool {
  if first.length() != second.length() {
    return false
  }
  for index in 0..<first.length() {
    if first[index] != second[index] {
      return false
    }
  }
  true
}

///|
fn presentation_error_is_skip(
  error : @gpu_presentation.GpuPresentationError,
) -> Bool {
  match error.kind() {
    @gpu_presentation.ErrorKindLoaderMissing => true
    @gpu_presentation.ErrorKindSurfaceUnavailable => true
    @gpu_presentation.ErrorKindSwapchainUnsupported => true
    _ => false
  }
}

///|
fn presentation_error_is_compile_only(
  error : @gpu_presentation.GpuPresentationError,
) -> Bool {
  match error.kind() {
    @gpu_presentation.ErrorKindSwapchainUnsupported => true
    _ => false
  }
}

///|
fn typed_error(error : @gpu_presentation.GpuPresentationError) -> String {
  error.label()
}

///|
fn emit_presentation_report(
  report : @gpu_presentation.GpuPresentationReport,
) -> Unit {
  println("MoUI D3D12 presentation report: " + report.to_json())
}

///|
fn finish_skip(error : @gpu_presentation.GpuPresentationError) -> Unit {
  let reason = typed_error(error)
  println("SKIP: \{reason}")
  let report = if presentation_error_is_compile_only(error) {
    @gpu_presentation.GpuPresentationReport::compile_only(
      backend=@gpu_presentation.GpuPresentationBackend::GpuD3d12,
      evidence_boundary=@gpu_presentation.GpuEvidenceBoundary::CompileOnlyNoRuntimeEvidence,
      reason~,
    )
  } else {
    @gpu_presentation.GpuPresentationReport::skipped(
      backend=@gpu_presentation.GpuPresentationBackend::GpuD3d12,
      evidence_boundary=@gpu_presentation.GpuEvidenceBoundary::UnavailableNoRuntimeEvidence,
      compile_route=true,
      reason~,
    )
  }
  emit_presentation_report(report)
}

///|
fn finish_incomplete_typed(reason : String) -> Unit {
  println("FAIL: \{reason}")
  emit_presentation_report(
    @gpu_presentation.GpuPresentationReport::incomplete(
      backend=@gpu_presentation.GpuPresentationBackend::GpuD3d12,
      evidence_boundary=@gpu_presentation.GpuEvidenceBoundary::UnavailableNoRuntimeEvidence,
      compile_route=true,
      reason~,
    ),
  )
  @env.exit(1)
}

///|
fn finish_incomplete(prefix : String, detail : String) -> Unit {
  finish_incomplete_typed(prefix + ": " + detail)
}

///|
fn frame_failure(
  outcome : @gpu_presentation.GpuPresentationFrameOutcome,
) -> String? {
  match outcome {
    @gpu_presentation.GpuPresented(_) => None
    @gpu_presentation.FallbackToCpu(error) =>
      Some(
        typed_error(error) +
        " (presentation failed and activated one-shot CPU fallback)",
      )
    @gpu_presentation.CpuFallbackPresented =>
      Some(
        "present-failed: presentation unexpectedly used CPU fallback without GPU proof",
      )
    @gpu_presentation.CpuFallbackFailed(error) =>
      Some(typed_error(error) + " (CPU fallback also failed)")
  }
}

///|
fn main {
  let initial_width = 32
  let initial_height = 32
  let resized_width = 40
  let resized_height = 24
  let commands = presentation_scene()

  let window = match
    @d3d12.SunD3D12HiddenWin32Hwnd::create(
      width=initial_width,
      height=initial_height,
    ) {
    Ok(window) => window
    Err(error) => {
      if presentation_error_is_skip(error) {
        finish_skip(error)
      } else {
        finish_incomplete_typed(typed_error(error))
      }
      return
    }
  }
  let hwnd = window.hwnd()
  if hwnd == 0UL {
    finish_incomplete(
      "init-failed", "D3D12 hidden Win32 HWND returned a null window handle",
    )
    window.dispose()
    return
  }
  let target = @gpu_presentation.GpuPresentationTarget::new(
    backend=@gpu_presentation.GpuPresentationBackend::GpuD3d12,
    window_kind=@gpu_presentation.GpuPresentationWindowKind::HiddenWin32Hwnd,
    window=@gpu_presentation.NativeWindow(@gpu_presentation.GpuNativeWindowHandle::{
      display_handle: 0UL,
      window_handle: hwnd,
      width: initial_width,
      height: initial_height,
    }),
    logical_width=initial_width,
    logical_height=initial_height,
    scale_factor=1.0,
  )
  let presenter = @d3d12.SunD3D12Presenter::new()
  let cpu = ProofCpuFallback::new()
  let controller = @gpu_presentation.GpuPresentationController::new(
    presenter as &@gpu_presentation.GpuPresenter,
    cpu as &@gpu_presentation.GpuCpuFallbackPresenter,
    target,
  )

  match controller.initialize() {
    @gpu_presentation.GpuReady => ()
    @gpu_presentation.FallbackToCpu(error) => {
      controller.dispose()
      window.dispose()
      if presentation_error_is_skip(error) {
        finish_skip(error)
      } else {
        finish_incomplete(
          error.kind().label(),
          "D3D12 swapchain initialization failed and activated one-shot CPU fallback: " +
          error.diagnostic(),
        )
      }
      return
    }
  }

  let initial_metadata = match presenter.presentation_metadata() {
    Some(metadata) => metadata
    None => {
      controller.dispose()
      window.dispose()
      finish_incomplete(
        "init-failed", "D3D12 presentation metadata was unavailable",
      )
      return
    }
  }
  if initial_metadata.driver_name != "warp" ||
    initial_metadata.adapter_kind != "warp" {
    controller.dispose()
    window.dispose()
    finish_incomplete(
      "init-failed",
      "expected the D3D12 WARP adapter boundary, got adapter " +
      initial_metadata.adapter_name +
      " kind " +
      initial_metadata.adapter_kind +
      " driver " +
      initial_metadata.driver_name,
    )
    return
  }
  if initial_metadata.window_backend != "hidden-win32-hwnd" ||
    initial_metadata.swapchain_format != "dxgi-bgra8-unorm" {
    controller.dispose()
    window.dispose()
    finish_incomplete(
      "init-failed",
      "expected a hidden Win32 HWND BGRA8 swapchain, got window " +
      initial_metadata.window_backend +
      " format " +
      initial_metadata.swapchain_format,
    )
    return
  }

  let mut first_pixels = Bytes::make(0, 0)
  let mut second_pixels = Bytes::make(0, 0)
  let mut first_checksum = 0UL
  let mut second_checksum = 0UL
  let mut initial_non_clear = 0

  for repeat_index in 0..<2 {
    let outcome = controller.present_frame(commands)
    match frame_failure(outcome) {
      Some(reason) => {
        controller.dispose()
        window.dispose()
        finish_incomplete_typed(reason)
        return
      }
      None => ()
    }
    let readback = match outcome {
      @gpu_presentation.GpuPresented(readback) => readback
      _ => abort("unreachable presentation outcome")
    }
    match
      check_presentation_scene(readback.pixels, initial_width, initial_height) {
      Some(reason) => {
        controller.dispose()
        window.dispose()
        finish_incomplete(
          "readback-failed",
          reason + " (initial D3D12 presentation frame)",
        )
        return
      }
      None => ()
    }
    if readback.width != initial_width ||
      readback.height != initial_height ||
      readback.non_clear_pixels <= 0 {
      controller.dispose()
      window.dispose()
      finish_incomplete(
        "readback-failed", "initial D3D12 presentation frame had an unexpected extent or no painted pixels",
      )
      return
    }
    if repeat_index == 0 {
      first_pixels = readback.pixels
      first_checksum = readback.checksum
      initial_non_clear = readback.non_clear_pixels
    } else {
      second_pixels = readback.pixels
      second_checksum = readback.checksum
    }
  }

  if first_checksum != second_checksum ||
    !bytes_identical(first_pixels, second_pixels) {
    controller.dispose()
    window.dispose()
    finish_incomplete(
      "readback-failed", "two sequential D3D12 presentation frames were not byte-identical",
    )
    return
  }

  match window.resize(width=resized_width, height=resized_height) {
    Err(error) => {
      controller.dispose()
      window.dispose()
      finish_incomplete_typed(
        typed_error(error) + " (D3D12 hidden HWND resize failed)",
      )
      return
    }
    Ok(_) => ()
  }
  match controller.resize(resized_width, resized_height, 1.0) {
    @gpu_presentation.GpuResized => ()
    @gpu_presentation.FallbackToCpu(error) => {
      controller.dispose()
      window.dispose()
      finish_incomplete_typed(
        typed_error(error) +
        " (D3D12 swapchain resize failed and activated one-shot CPU fallback)",
      )
      return
    }
    @gpu_presentation.CpuFallbackResized => {
      controller.dispose()
      window.dispose()
      finish_incomplete(
        "resize-needed", "D3D12 swapchain resize unexpectedly used CPU fallback without GPU proof",
      )
      return
    }
  }

  let mut resized_first_checksum = 0UL
  let mut resized_second_checksum = 0UL
  let mut resized_non_clear = 0
  for repeat_index in 0..<2 {
    let outcome = controller.present_frame(commands)
    match frame_failure(outcome) {
      Some(reason) => {
        controller.dispose()
        window.dispose()
        finish_incomplete_typed(reason)
        return
      }
      None => ()
    }
    let readback = match outcome {
      @gpu_presentation.GpuPresented(readback) => readback
      _ => abort("unreachable resized presentation outcome")
    }
    if readback.width != resized_width ||
      readback.height != resized_height ||
      readback.pixels.length() != resized_width * resized_height * 4 ||
      readback.non_clear_pixels <= 0 {
      controller.dispose()
      window.dispose()
      finish_incomplete(
        "resize-needed", "resized D3D12 presentation frame had an unexpected extent or no painted pixels",
      )
      return
    }
    match
      check_presentation_scene(readback.pixels, resized_width, resized_height) {
      Some(reason) => {
        controller.dispose()
        window.dispose()
        finish_incomplete(
          "readback-failed",
          "resized D3D12 frame pixel probe failed: " + reason,
        )
        return
      }
      None => ()
    }
    if repeat_index == 0 {
      resized_first_checksum = readback.checksum
      resized_non_clear = readback.non_clear_pixels
    } else {
      resized_second_checksum = readback.checksum
    }
  }
  if resized_first_checksum != resized_second_checksum {
    controller.dispose()
    window.dispose()
    finish_incomplete(
      "readback-failed", "two sequential resized D3D12 presentation frames did not match",
    )
    return
  }

  let frames_presented = presenter.frames_presented()
  let final_metadata = match presenter.presentation_metadata() {
    Some(metadata) => metadata
    None => {
      controller.dispose()
      window.dispose()
      finish_incomplete(
        "init-failed", "D3D12 presentation metadata after resize was unavailable",
      )
      return
    }
  }
  let fallback_active = controller.fallback_active()
  let fallback_count = controller.fallback_count()
  let gpu_attempts = controller.gpu_attempts()
  controller.dispose()
  window.dispose()

  if fallback_active || fallback_count != 0 || gpu_attempts != 4 {
    finish_incomplete(
      "init-failed",
      "D3D12 proof observed fallback active=" +
      fallback_active.to_string() +
      " count=" +
      fallback_count.to_string() +
      " gpu_attempts=" +
      gpu_attempts.to_string(),
    )
    return
  }
  if frames_presented != 4 ||
    final_metadata.frames_presented != 4 ||
    final_metadata.resize_count != 1 ||
    final_metadata.width != resized_width ||
    final_metadata.height != resized_height {
    finish_incomplete(
      "init-failed",
      "D3D12 presentation counters disagreed: frames=" +
      frames_presented.to_string() +
      " metadata_frames=" +
      final_metadata.frames_presented.to_string() +
      " resizes=" +
      final_metadata.resize_count.to_string(),
    )
    return
  }
  if cpu.submit_count != 0 ||
    cpu.last_full_repaint ||
    cpu.resize_count != 1 ||
    cpu.dispose_count != 1 {
    finish_incomplete(
      "init-failed", "CPU fallback companion observed unexpected counts on the GPU route",
    )
    return
  }

  println(
    "MoUI D3D12 presentation probe: driver=\{initial_metadata.driver_name} driver_version=\{initial_metadata.driver_version} adapter=\{initial_metadata.adapter_name} adapter_kind=\{initial_metadata.adapter_kind} api=\{initial_metadata.api_version} window=\{initial_metadata.window_backend} format=\{initial_metadata.swapchain_format}",
  )
  println(
    "MoUI D3D12 presentation frame: size=\{initial_width}x\{initial_height} non_clear=\{initial_non_clear} fnv1a64_a=\{first_checksum} fnv1a64_b=\{second_checksum} pixels_identical=true",
  )
  println(
    "MoUI D3D12 presentation resize: size=\{resized_width}x\{resized_height} non_clear=\{resized_non_clear} fnv1a64_a=\{resized_first_checksum} fnv1a64_b=\{resized_second_checksum} pixels_identical=true",
  )
  println(
    "MoUI D3D12 presentation counters: frames_presented=\{frames_presented} resize_count=\{final_metadata.resize_count} fallback_active=false fallback_count=0 gpu_attempts=\{gpu_attempts}",
  )
  emit_presentation_report(
    @gpu_presentation.GpuPresentationReport::passed(
      backend=@gpu_presentation.GpuPresentationBackend::GpuD3d12,
      evidence_boundary=@gpu_presentation.GpuEvidenceBoundary::HiddenHwndWarpNotPhysicalDesktopL3,
      driver=@gpu_presentation.GpuPresentationDriverMetadata::{
        driver_name: initial_metadata.driver_name,
        driver_version: initial_metadata.driver_version,
        adapter_name: initial_metadata.adapter_name,
        adapter_kind: initial_metadata.adapter_kind,
        api_version: initial_metadata.api_version,
      },
      window=@gpu_presentation.GpuPresentationWindowMetadata::{
        window_backend: initial_metadata.window_backend,
        logical_width: initial_width,
        logical_height: initial_height,
        scale_factor: 1.0,
        swapchain_format: initial_metadata.swapchain_format,
      },
      font=@gpu_presentation.GpuPresentationFontMetadata::visual_subset_only(),
      frames_presented=4,
      readback_checksum=first_checksum.to_string(),
      repeat_checksum=second_checksum.to_string(),
      repeat_stable=true,
      pixels_identical=true,
      fallback=@gpu_presentation.GpuPresentationFallbackMetadata::{
        active: false,
        count: 0,
      },
    ),
  )
  println("MoUI D3D12 presentation passed")
}
