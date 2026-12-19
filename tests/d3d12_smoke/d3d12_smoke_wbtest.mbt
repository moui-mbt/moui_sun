///|
test "D3D12 smoke scene covers clear, rect, rounded rect, and two-stop gradients" {
  let commands = smoke_scene()
  assert_eq(commands.length(), 5)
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
  match commands[4] {
    FillRoundedRectBrush(_rounded, brush) =>
      match brush {
        RadialGradient(_) => ()
        _ => fail("fifth command must use a radial gradient brush")
      }
    _ => fail("fifth command must be FillRoundedRectBrush")
  }
}

///|
test "D3D12 smoke pixel helpers count non-clear pixels and label typed errors" {
  let white = @core.Color::white()
  let blank = Bytes::from_array(Array::make(64 * 32 * 4, 255))
  assert_eq(non_clear_pixel_count(blank, white), 0)
  assert_eq(pixel_at(blank, 64, 6, 6), (255, 255, 255, 255))
  let two_pixels = Bytes::from_array([255, 255, 255, 255, 255, 0, 0, 255])
  assert_eq(non_clear_pixel_count(two_pixels, white), 1)
  assert_eq(pixel_at(two_pixels, 2, 1, 0), (255, 0, 0, 255))
  assert_eq(
    proof_error_label(@d3d12.SunD3D12ProofNotReady(@d3d12.SunD3D12NoAdapter)),
    "no D3D12 hardware or WARP adapter is available",
  )
  assert_eq(
    proof_error_label(@d3d12.SunD3D12ProofUnsupportedCommands),
    "unsupported visual command",
  )
  assert_eq(
    proof_error_label(@d3d12.SunD3D12ProofInvalidSize),
    "invalid proof size",
  )
  assert_eq(
    proof_error_label(@d3d12.SunD3D12ProofDrawFailed("")),
    "offscreen D3D12 draw failed",
  )
  assert_eq(
    proof_error_label(
      @d3d12.SunD3D12ProofDrawFailed(
        "ID3D12Resource::Map readback hr=0x00000000 mapped=0",
      ),
    ),
    "offscreen D3D12 draw failed: ID3D12Resource::Map readback hr=0x00000000 mapped=0",
  )
}
