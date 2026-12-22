///|
test "D3D12 presentation status codes map to typed contract errors" {
  let cases : Array[(Int32, @gpu_presentation.GpuPresentationErrorKind)] = [
    (30, @gpu_presentation.ErrorKindLoaderMissing),
    (31, @gpu_presentation.ErrorKindSurfaceUnavailable),
    (32, @gpu_presentation.ErrorKindSwapchainUnsupported),
    (33, @gpu_presentation.ErrorKindPresentFailed),
    (34, @gpu_presentation.ErrorKindAcquireTimeout),
    (35, @gpu_presentation.ErrorKindResizeNeeded),
    (37, @gpu_presentation.ErrorKindReadbackFailed),
    (38, @gpu_presentation.ErrorKindInvalidTarget),
    (36, @gpu_presentation.ErrorKindInitFailed),
    (1, @gpu_presentation.ErrorKindInitFailed),
  ]
  for case in cases {
    assert_eq(d3d12_presentation_error(case.0, "").kind(), case.1)
  }
  assert_eq(
    d3d12_presentation_error(30, "d3d12.dll missing").diagnostic(),
    "d3d12.dll missing",
  )
}

///|
test "D3D12 presentation metadata parses WARP hidden HWND fields" {
  let info = "Microsoft Basic Render Driver\nDXGI adapter vendor=0x1414 device=0x008c; feature level 11_0\nDirect3D 12 feature level 11_0\nwarp\ndxgi-bgra8-unorm\nhidden-win32-hwnd\nwarp\n32\n32\n4\n1\n"
  let metadata = match SunD3D12PresentationMetadata::parse(info) {
    Some(metadata) => metadata
    None => abort("sample presentation metadata must parse")
  }
  assert_eq(metadata.adapter_name, "Microsoft Basic Render Driver")
  assert_eq(
    metadata.driver_version,
    "DXGI adapter vendor=0x1414 device=0x008c; feature level 11_0",
  )
  assert_eq(metadata.api_version, "Direct3D 12 feature level 11_0")
  assert_eq(metadata.adapter_kind, "warp")
  assert_eq(metadata.swapchain_format, "dxgi-bgra8-unorm")
  assert_eq(metadata.window_backend, "hidden-win32-hwnd")
  assert_eq(metadata.driver_name, "warp")
  assert_eq(metadata.width, 32)
  assert_eq(metadata.height, 32)
  assert_eq(metadata.frames_presented, 4)
  assert_eq(metadata.resize_count, 1)
  assert_eq(SunD3D12PresentationMetadata::parse("short\nreport"), None)
}

///|
test "D3D12 presenter rejects invalid targets before native calls and stays disposed" {
  let presenter = SunD3D12Presenter::new()
  let wrong_backend = @gpu_presentation.GpuPresentationTarget::new(
    backend=@gpu_presentation.GpuPresentationBackend::GpuVulkan,
    window_kind=@gpu_presentation.GpuPresentationWindowKind::HiddenWin32Hwnd,
    window=@gpu_presentation.NativeWindow(@gpu_presentation.GpuNativeWindowHandle::{
      display_handle: 0UL,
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
    Ok(_) => fail("D3D12 presenter must reject a non-D3D12 backend")
  }
  let host_surface = @gpu_presentation.GpuPresentationTarget::new(
    backend=@gpu_presentation.GpuPresentationBackend::GpuD3d12,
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
    Ok(_) => fail("D3D12 presenter must require a native hidden HWND")
  }
  let x11_display = @gpu_presentation.GpuPresentationTarget::new(
    backend=@gpu_presentation.GpuPresentationBackend::GpuD3d12,
    window_kind=@gpu_presentation.GpuPresentationWindowKind::HiddenWin32Hwnd,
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
    @gpu_presentation.GpuPresenter::create_swapchain(presenter, x11_display) {
    Err(error) =>
      assert_eq(error.kind(), @gpu_presentation.ErrorKindInvalidTarget)
    Ok(_) => fail("D3D12 presenter must reject an X11 display handle")
  }
  @gpu_presentation.GpuPresenter::dispose(presenter)
  match
    @gpu_presentation.GpuPresenter::create_swapchain(presenter, wrong_backend) {
    Err(error) => assert_eq(error.kind(), @gpu_presentation.ErrorKindInitFailed)
    Ok(_) => fail("disposed D3D12 presenter must reject initialization")
  }
  assert_eq(presenter.presentation_metadata(), None)
}

///|
test "D3D12 presentation command lowering keeps the proven visual subset" {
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
  let lowered = sun_d3d12_core_commands(commands)
  assert_eq(lowered.length(), 4)
  let clear = sun_d3d12_clear_color(commands)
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
