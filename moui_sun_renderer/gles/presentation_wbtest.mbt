///|
test "GLES presentation status codes map to typed contract errors" {
  let cases : Array[(Int32, @gpu_presentation.GpuPresentationErrorKind)] = [
    (20, @gpu_presentation.ErrorKindLoaderMissing),
    (21, @gpu_presentation.ErrorKindSurfaceUnavailable),
    (22, @gpu_presentation.ErrorKindSwapchainUnsupported),
    (23, @gpu_presentation.ErrorKindPresentFailed),
    (24, @gpu_presentation.ErrorKindAcquireTimeout),
    (25, @gpu_presentation.ErrorKindResizeNeeded),
    (27, @gpu_presentation.ErrorKindReadbackFailed),
    (28, @gpu_presentation.ErrorKindInvalidTarget),
    (26, @gpu_presentation.ErrorKindInitFailed),
    (1, @gpu_presentation.ErrorKindInitFailed),
  ]
  for case in cases {
    assert_eq(gles_presentation_error(case.0, "").kind(), case.1)
  }
  assert_eq(
    gles_presentation_error(20, "no libEGL.so.1").diagnostic(),
    "no libEGL.so.1",
  )
}

///|
test "GLES presentation metadata parses driver window frames and resize fields" {
  let info = "llvmpipe (LLVM 20.1.2, 256 bits)\n104865800\nGLES 2.0 / EGL 1.5\ncpu\negl-window-rgba8\nx11-egl-window\nllvmpipe\n32\n32\n4\n1\n"
  let metadata = match SunGlesPresentationMetadata::parse(info) {
    Some(metadata) => metadata
    None => abort("sample presentation metadata must parse")
  }
  assert_eq(metadata.adapter_name, "llvmpipe (LLVM 20.1.2, 256 bits)")
  assert_eq(metadata.driver_version, "104865800")
  assert_eq(metadata.api_version, "GLES 2.0 / EGL 1.5")
  assert_eq(metadata.adapter_kind, "cpu")
  assert_eq(metadata.swapchain_format, "egl-window-rgba8")
  assert_eq(metadata.window_backend, "x11-egl-window")
  assert_eq(metadata.driver_name, "llvmpipe")
  assert_eq(metadata.width, 32)
  assert_eq(metadata.height, 32)
  assert_eq(metadata.frames_presented, 4)
  assert_eq(metadata.resize_count, 1)
  assert_eq(SunGlesPresentationMetadata::parse("short\nreport"), None)
}

///|
test "GLES presenter rejects invalid targets before native calls and stays disposed" {
  let presenter = SunGlesPresenter::new()
  let wrong_backend = @gpu_presentation.GpuPresentationTarget::new(
    backend=@gpu_presentation.GpuPresentationBackend::GpuVulkan,
    window_kind=@gpu_presentation.GpuPresentationWindowKind::X11Window,
    window=@gpu_presentation.NativeWindow(@gpu_presentation.GpuNativeWindowHandle::{
      display_handle: 1UL,
      window_handle: 2UL,
      width: 32,
      height: 32,
    }),
    logical_width=32,
    logical_height=32,
    scale_factor=1.0,
  )
  match
    @gpu_presentation.GpuPresenter::create_swapchain(presenter, wrong_backend) {
    Err(error) =>
      assert_eq(error.kind(), @gpu_presentation.ErrorKindInvalidTarget)
    Ok(_) => fail("GLES presenter must reject a non-GLES backend")
  }
  let host_surface = @gpu_presentation.GpuPresentationTarget::new(
    backend=@gpu_presentation.GpuPresentationBackend::GpuGles,
    window_kind=@gpu_presentation.GpuPresentationWindowKind::HostSurfaceDescriptor,
    window=@gpu_presentation.HostSurface(@gpu_presentation.GpuHostSurfaceDescriptor::{
      surface_id: "surface-1",
      width: 32,
      height: 32,
    }),
    logical_width=32,
    logical_height=32,
    scale_factor=1.0,
  )
  match
    @gpu_presentation.GpuPresenter::create_swapchain(presenter, host_surface) {
    Err(error) =>
      assert_eq(error.kind(), @gpu_presentation.ErrorKindInvalidTarget)
    Ok(_) => fail("GLES presenter must require a native window handle")
  }
  @gpu_presentation.GpuPresenter::dispose(presenter)
  match
    @gpu_presentation.GpuPresenter::create_swapchain(presenter, wrong_backend) {
    Err(error) => assert_eq(error.kind(), @gpu_presentation.ErrorKindInitFailed)
    Ok(_) => fail("disposed GLES presenter must reject initialization")
  }
  assert_eq(presenter.presentation_metadata(), None)
}

///|
test "GLES presentation command lowering keeps the proven visual subset" {
  let commands = [
    @gpu_presentation.Clear(@gpu_presentation.GpuPresentationColor::{
      red: 1.0,
      green: 1.0,
      blue: 1.0,
      alpha: 1.0,
    }),
    @gpu_presentation.FillRect(
      @gpu_presentation.GpuPresentationRect::{
        x: 2.0,
        y: 2.0,
        width: 8.0,
        height: 8.0,
      },
      @gpu_presentation.GpuPresentationColor::{
        red: 1.0,
        green: 0.0,
        blue: 0.0,
        alpha: 1.0,
      },
    ),
    @gpu_presentation.FillRoundedRect(
      @gpu_presentation.GpuPresentationRect::{
        x: 12.0,
        y: 2.0,
        width: 8.0,
        height: 8.0,
      },
      3.0,
      @gpu_presentation.GpuPresentationColor::{
        red: 0.0,
        green: 0.0,
        blue: 1.0,
        alpha: 1.0,
      },
    ),
    @gpu_presentation.FillLinearGradient(
      @gpu_presentation.GpuPresentationRect::{
        x: 2.0,
        y: 12.0,
        width: 28.0,
        height: 12.0,
      },
      0.0,
      @gpu_presentation.GpuPresentationColor::{
        red: 1.0,
        green: 0.0,
        blue: 0.0,
        alpha: 1.0,
      },
      @gpu_presentation.GpuPresentationColor::{
        red: 0.0,
        green: 0.0,
        blue: 1.0,
        alpha: 1.0,
      },
    ),
  ]
  assert_eq(commands.length(), 4)
  let lowered = sun_gles_core_commands(commands)
  assert_eq(lowered.length(), 4)
  let clear = sun_gles_clear_color(commands)
  assert_eq(clear.red, 1.0)
  assert_eq(clear.alpha, 1.0)
  let wire = @metal.sun_visual_wire_geometry(
    commands=lowered,
    width=32.0,
    height=32.0,
    scale_factor=1.0,
  )
  assert_true(wire.vertices().length() > 0)
  assert_true(wire.items().length() > 0)
  assert_true(wire.shapes().length() > 0)
}
