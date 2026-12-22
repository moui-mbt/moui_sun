///|
test "Vulkan presentation status codes map to typed contract errors" {
  let cases : Array[(Int32, @gpu_presentation.GpuPresentationErrorKind)] = [
    (10, @gpu_presentation.ErrorKindLoaderMissing),
    (11, @gpu_presentation.ErrorKindIcdMissing),
    (12, @gpu_presentation.ErrorKindSurfaceUnavailable),
    (13, @gpu_presentation.ErrorKindSwapchainUnsupported),
    (14, @gpu_presentation.ErrorKindPresentFailed),
    (15, @gpu_presentation.ErrorKindAcquireTimeout),
    (16, @gpu_presentation.ErrorKindResizeNeeded),
    (18, @gpu_presentation.ErrorKindReadbackFailed),
    (19, @gpu_presentation.ErrorKindInvalidTarget),
    (17, @gpu_presentation.ErrorKindInitFailed),
    (1, @gpu_presentation.ErrorKindInitFailed),
  ]
  for case in cases {
    assert_eq(vulkan_presentation_error(case.0, "").kind(), case.1)
  }
  assert_eq(
    vulkan_presentation_error(10, "no libvulkan.so.1").diagnostic(),
    "no libvulkan.so.1",
  )
}

///|
test "Vulkan presentation metadata parses driver window frames and resize fields" {
  let info = "llvmpipe (LLVM 20.1.2, 256 bits)\n104865800\n1.4.318\ncpu\nbgra8-unorm-swizzle-rgba8\nx11-window\nllvmpipe\n32\n32\n4\n1\n"
  let metadata = match SunVulkanPresentationMetadata::parse(info) {
    Some(metadata) => metadata
    None => abort("sample presentation metadata must parse")
  }
  assert_eq(metadata.adapter_name, "llvmpipe (LLVM 20.1.2, 256 bits)")
  assert_eq(metadata.driver_version, "104865800")
  assert_eq(metadata.api_version, "1.4.318")
  assert_eq(metadata.adapter_kind, "cpu")
  assert_eq(metadata.swapchain_format, "bgra8-unorm-swizzle-rgba8")
  assert_eq(metadata.window_backend, "x11-window")
  assert_eq(metadata.driver_name, "llvmpipe")
  assert_eq(metadata.width, 32)
  assert_eq(metadata.height, 32)
  assert_eq(metadata.frames_presented, 4)
  assert_eq(metadata.resize_count, 1)
  assert_eq(SunVulkanPresentationMetadata::parse("short\nreport"), None)
  let xcb_info = "llvmpipe (LLVM 20.1.2, 256 bits)\n104865800\n1.4.318\ncpu\nbgra8-unorm-swizzle-rgba8\nx11-xcb-window\nllvmpipe\n32\n32\n1\n0\n"
  let xcb_metadata = match SunVulkanPresentationMetadata::parse(xcb_info) {
    Some(metadata) => metadata
    None => abort("sample XCB presentation metadata must parse")
  }
  assert_eq(xcb_metadata.window_backend, "x11-xcb-window")
  assert_eq(xcb_metadata.frames_presented, 1)
  let win32_info = "llvmpipe (LLVM 20.1.2, 256 bits)\n104865800\n1.4.318\ncpu\nbgra8-unorm-swizzle-rgba8\nwin32-hwnd\nllvmpipe\n32\n32\n2\n1\n"
  let win32_metadata = match SunVulkanPresentationMetadata::parse(win32_info) {
    Some(metadata) => metadata
    None => abort("sample Win32 presentation metadata must parse")
  }
  assert_eq(win32_metadata.window_backend, "win32-hwnd")
  assert_eq(win32_metadata.frames_presented, 2)
  assert_eq(win32_metadata.resize_count, 1)
}

///|
test "Vulkan XCB presenter rejects invalid and disposed targets before native calls" {
  let presenter = SunVulkanPresenter::new()
  let host_surface = @gpu_presentation.GpuPresentationTarget::new(
    backend=@gpu_presentation.GpuPresentationBackend::GpuVulkan,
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
  match presenter.create_swapchain_xcb(host_surface) {
    Err(error) =>
      assert_eq(error.kind(), @gpu_presentation.ErrorKindInvalidTarget)
    Ok(_) => fail("Vulkan XCB presenter must reject a host surface descriptor")
  }
  @gpu_presentation.GpuPresenter::dispose(presenter)
  let native_x11 = @gpu_presentation.GpuPresentationTarget::new(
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
  match presenter.create_swapchain_xcb(native_x11) {
    Err(error) => assert_eq(error.kind(), @gpu_presentation.ErrorKindInitFailed)
    Ok(_) => fail("disposed Vulkan XCB presenter must reject initialization")
  }
}

///|
test "Vulkan Win32 hidden HWND wrapper and route validate targets before native calls" {
  match SunVulkanWin32Window::create(width=0, height=32) {
    Err(error) =>
      assert_eq(error.kind(), @gpu_presentation.ErrorKindInvalidTarget)
    Ok(_) => fail("Vulkan hidden HWND must reject a non-positive width")
  }
  match SunVulkanWin32Window::create(width=32, height=-1) {
    Err(error) =>
      assert_eq(error.kind(), @gpu_presentation.ErrorKindInvalidTarget)
    Ok(_) => fail("Vulkan hidden HWND must reject a non-positive height")
  }
  let presenter = SunVulkanPresenter::new()
  let x11 = @gpu_presentation.GpuPresentationTarget::new(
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
  match presenter.create_swapchain_win32(x11) {
    Err(error) =>
      assert_eq(error.kind(), @gpu_presentation.ErrorKindInvalidTarget)
    Ok(_) => fail("Vulkan Win32 presenter must reject an X11 window target")
  }
  let tiny_hidden = @gpu_presentation.GpuPresentationTarget::new(
    backend=@gpu_presentation.GpuPresentationBackend::GpuVulkan,
    window_kind=@gpu_presentation.GpuPresentationWindowKind::HiddenWin32Hwnd,
    window=@gpu_presentation.NativeWindow(@gpu_presentation.GpuNativeWindowHandle::{
      display_handle: 0UL,
      window_handle: 1UL,
      width: 0,
      height: 32,
    }),
    logical_width=0,
    logical_height=32,
    scale_factor=1.0,
  )
  match
    @gpu_presentation.GpuPresenter::create_swapchain(presenter, tiny_hidden) {
    Err(error) =>
      assert_eq(error.kind(), @gpu_presentation.ErrorKindInvalidTarget)
    Ok(_) => fail("Vulkan Win32 presenter must reject a non-positive extent")
  }
  @gpu_presentation.GpuPresenter::dispose(presenter)
}

///|
test "Vulkan hidden HWND route reports typed surface-unavailable on non-Windows hosts" {
  let os = match @env.get_env_var("OS") {
    Some(value) => value.to_lower()
    None => ""
  }
  if os != "windows_nt" {
    match SunVulkanWin32Window::create(width=32, height=32) {
      Ok(window) => {
        window.dispose()
        fail("non-Windows host must not create a Vulkan hidden HWND")
      }
      Err(error) =>
        assert_eq(error.kind(), @gpu_presentation.ErrorKindSurfaceUnavailable)
    }
  }
}

///|
test "Vulkan presenter rejects invalid targets before native calls and stays disposed" {
  let presenter = SunVulkanPresenter::new()
  let wrong_backend = @gpu_presentation.GpuPresentationTarget::new(
    backend=@gpu_presentation.GpuPresentationBackend::GpuGles,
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
    Ok(_) => fail("Vulkan presenter must reject a non-Vulkan backend")
  }
  let host_surface = @gpu_presentation.GpuPresentationTarget::new(
    backend=@gpu_presentation.GpuPresentationBackend::GpuVulkan,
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
    Ok(_) => fail("Vulkan presenter must require a native window handle")
  }
  @gpu_presentation.GpuPresenter::dispose(presenter)
  match
    @gpu_presentation.GpuPresenter::create_swapchain(presenter, wrong_backend) {
    Err(error) => assert_eq(error.kind(), @gpu_presentation.ErrorKindInitFailed)
    Ok(_) => fail("disposed Vulkan presenter must reject initialization")
  }
  assert_eq(presenter.presentation_metadata(), None)
}

///|
test "Vulkan presentation command lowering keeps the proven visual subset" {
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
  let lowered = sun_vulkan_core_commands(commands)
  assert_eq(lowered.length(), 4)
  let clear = sun_vulkan_clear_color(commands)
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
