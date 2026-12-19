///|
test "Vulkan smoke scene covers clear, rect, rounded rect, and linear gradient" {
  let commands = smoke_scene()
  assert_eq(commands.length(), 4)
  match commands[0] {
    Clear(_) => ()
    _ => fail("first command must be Clear")
  }
  match commands[1] {
    FillRect(rect, _) => {
      assert_eq(rect.origin.x, 2.0)
      assert_eq(rect.origin.y, 2.0)
      assert_eq(rect.size.width, 8.0)
      assert_eq(rect.size.height, 8.0)
    }
    _ => fail("second command must be FillRect")
  }
  match commands[2] {
    FillRoundedRect(rounded, _) => assert_eq(rounded.radius, 3.0)
    _ => fail("third command must be FillRoundedRect")
  }
  match commands[3] {
    FillRoundedRectBrush(rounded, brush) => {
      assert_eq(rounded.radius, 0.0)
      match brush {
        LinearGradient(_) => ()
        _ => fail("fourth command must use a linear gradient brush")
      }
    }
    _ => fail("fourth command must be FillRoundedRectBrush")
  }
}

///|
test "Vulkan smoke pixel helpers count non-clear pixels and label typed errors" {
  let white = @core.Color::white()
  let blank = Bytes::from_array(Array::make(32 * 32 * 4, 255))
  assert_eq(non_clear_pixel_count(blank, white), 0)
  assert_eq(pixel_at(blank, 32, 6, 6), (255, 255, 255, 255))
  let two_pixels = Bytes::from_array([255, 255, 255, 255, 255, 0, 0, 255])
  assert_eq(non_clear_pixel_count(two_pixels, white), 1)
  assert_eq(pixel_at(two_pixels, 2, 1, 0), (255, 0, 0, 255))
  assert_eq(
    proof_error_label(
      @vulkan.SunVulkanProofNotReady(@vulkan.SunVulkanLoaderMissing),
    ),
    "Vulkan loader not found",
  )
  assert_eq(
    proof_error_label(@vulkan.SunVulkanProofUnsupportedCommands),
    "unsupported visual command",
  )
  assert_eq(
    proof_error_label(@vulkan.SunVulkanProofInvalidSize),
    "invalid proof size",
  )
  assert_eq(
    proof_error_label(@vulkan.SunVulkanProofDrawFailed),
    "offscreen draw failed",
  )
}
