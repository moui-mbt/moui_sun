///|
test "presentation scene uses the proven clear rect rounded gradient subset" {
  let commands = presentation_scene()
  assert_eq(commands.length(), 4)
  match commands[0] {
    @gpu_presentation.Clear(color) => {
      assert_eq(color.red, 1.0)
      assert_eq(color.green, 1.0)
      assert_eq(color.blue, 1.0)
      assert_eq(color.alpha, 1.0)
    }
    _ => fail("first command must clear white")
  }
  match commands[2] {
    @gpu_presentation.FillRoundedRect(rect, radius, color) => {
      assert_eq(rect.x, 12.0)
      assert_eq(radius, 3.0)
      assert_eq(color.blue, 1.0)
    }
    _ => fail("third command must paint a rounded blue rect")
  }
  match commands[3] {
    @gpu_presentation.FillLinearGradient(rect, radius, start, finish) => {
      assert_eq(rect.width, 28.0)
      assert_eq(radius, 0.0)
      assert_eq(start.red, 1.0)
      assert_eq(finish.blue, 1.0)
    }
    _ => fail("fourth command must paint a two-stop linear gradient")
  }
}

///|
test "presentation pixel probes detect the proven scene and reject blank frames" {
  let width = 32
  let height = 32
  let blank = Bytes::from_array(Array::make(width * height * 4, 255))
  assert_true(check_presentation_scene(blank, width, height) is Some(_))
  let values : Array[Byte] = Array::make(width * height * 4, 255)
  for y in 2..<10 {
    for x in 2..<10 {
      let index = (y * width + x) * 4
      values[index] = 255
      values[index + 1] = 0
      values[index + 2] = 0
      values[index + 3] = 255
    }
  }
  for y in 2..<10 {
    for x in 12..<20 {
      let index = (y * width + x) * 4
      values[index] = 0
      values[index + 1] = 0
      values[index + 2] = 255
      values[index + 3] = 255
    }
  }
  for y in 12..<24 {
    for x in 2..<30 {
      let index = (y * width + x) * 4
      let t = ((x - 2).to_double() / 28.0 * 255.0 + 0.5).to_int()
      values[index] = (255 - t).to_byte()
      values[index + 1] = 0
      values[index + 2] = t.to_byte()
      values[index + 3] = 255
    }
  }
  let pixels = Bytes::from_array(values)
  assert_eq(check_presentation_scene(pixels, width, height), None)
  assert_eq(presentation_pixel_at(pixels, width, 3, 15).2, 9)
  assert_eq(presentation_pixel_at(pixels, width, 29, 15).2, 246)
  assert_true(bytes_identical(pixels, pixels))
}

///|
test "presentation errors carry validator-compatible typed prefixes" {
  let loader = @gpu_presentation.LoaderMissing("d3d12.dll missing")
  let surface = @gpu_presentation.SurfaceUnavailable("hidden HWND unavailable")
  let swapchain = @gpu_presentation.SwapchainUnsupported(
    "WARP CreateSwapChainForHwnd unsupported",
  )
  let present = @gpu_presentation.PresentFailed(
    "IDXGISwapChain::Present failed",
  )
  assert_eq(typed_error(loader), loader.label())
  assert_eq(typed_error(surface), surface.label())
  assert_eq(typed_error(swapchain), swapchain.label())
  assert_eq(typed_error(present), present.label())
  assert_eq(typed_error(loader), "loader-missing: d3d12.dll missing")
  assert_true(presentation_error_is_skip(loader))
  assert_true(presentation_error_is_skip(surface))
  assert_true(presentation_error_is_skip(swapchain))
  assert_true(presentation_error_is_compile_only(swapchain))
  assert_true(!presentation_error_is_compile_only(present))
  assert_true(!presentation_error_is_skip(present))
}
