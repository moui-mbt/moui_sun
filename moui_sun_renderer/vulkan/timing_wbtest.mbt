///|
fn timing_wb_le_bytes(value : UInt64) -> Bytes {
  Bytes::makei(8, index => (value >> (index * 8)).to_byte())
}

///|
test "timing record tick decoding is little-endian" {
  let bytes = timing_wb_le_bytes(0x0102030405060708UL)
  assert_eq(vulkan_timing_read_u64_le(bytes, 0), 0x0102030405060708UL)
  let tail = timing_wb_le_bytes(42UL)
  let mixed = Bytes::makei(12, index => {
    if index >= 4 {
      tail[index - 4]
    } else {
      (0).to_byte()
    }
  })
  assert_eq(vulkan_timing_read_u64_le(mixed, 4), 42UL)
  assert_eq(vulkan_timing_read_u32_le(mixed, 4), 42)
}

///|
test "timing identity parses the native report and gates llvmpipe CPU" {
  let identity = SunGpuTimingIdentity::parse(
    "llvmpipe (LLVM 20.1.2, 256 bits)\n104865800\n1.4.318\ncpu\n1.000000\n64\n",
  ).unwrap()
  assert_eq(identity.device_type, "cpu")
  assert_eq(identity.timestamp_valid_bits, 64)
  assert_eq(identity.timestamp_period, 1.0)
  assert_eq(identity.is_llvmpipe_cpu(), true)

  let other = SunGpuTimingIdentity::parse(
    "NVIDIA GeForce RTX 4090\n123\n1.3.0\ncpu\n1.0\n64\n",
  ).unwrap()
  assert_eq(other.is_llvmpipe_cpu(), false)

  let zero_period = SunGpuTimingIdentity::parse(
    "llvmpipe (LLVM 20.1.2, 256 bits)\n1\n1.3.0\ncpu\n0.000000\n64\n",
  )
  match zero_period {
    Err(SunGpuTimingNoTimestampSupport) => ()
    _ => fail("zero timestampPeriod must fail closed")
  }
  let zero_bits = SunGpuTimingIdentity::parse(
    "llvmpipe (LLVM 20.1.2, 256 bits)\n1\n1.3.0\ncpu\n1.0\n0\n",
  )
  match zero_bits {
    Err(SunGpuTimingNoTimestampSupport) => ()
    _ => fail("zero timestampValidBits must fail closed")
  }
  let short = SunGpuTimingIdentity::parse("llvmpipe\n1\n")
  match short {
    Err(SunGpuTimingIdentityMismatch) => ()
    _ => fail("short identity report must fail closed")
  }
}

///|
test "timing identity rejects a non-numeric timestamp period" {
  let bad = SunGpuTimingIdentity::parse(
    "llvmpipe\n1\n1.3.0\ncpu\nnot-a-number\n64\n",
  )
  match bad {
    Err(SunGpuTimingIdentityMismatch) => ()
    _ => fail("non-numeric timestampPeriod must fail closed")
  }
}

///|
fn timing_wb_i32le(bytes : Bytes, offset : Int32) -> Int32 {
  let mut value : Int32 = 0
  for index in 0..<4 {
    value = value | (bytes[offset + index].to_int() << (index * 8))
  }
  value
}

///|
fn timing_wb_set_i32(
  bytes : Array[Byte],
  offset : Int32,
  value : Int32,
) -> Unit {
  for index in 0..<4 {
    bytes[offset + index] = ((value >> (index * 8)) & 0xFF).to_byte()
  }
}

///|
fn timing_wb_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
test "timing gate accepts nested blur filters and geometry keeps descending owners" {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.9, g=0.9, b=0.9)),
    @core.DrawCommand::PushFilter(@core.FilterEffect::Blur(8.0)),
    @core.DrawCommand::FillRect(
      timing_wb_rect(16.0, 16.0, 64.0, 64.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0),
    ),
    @core.DrawCommand::PushFilter(@core.FilterEffect::Blur(4.0)),
    @core.DrawCommand::FillRect(
      timing_wb_rect(96.0, 16.0, 64.0, 64.0),
      @core.Color::rgba(r=0.0, g=1.0, b=0.0),
    ),
    @core.DrawCommand::PopFilter,
    @core.DrawCommand::PopFilter,
  ]
  if !vulkan_timing_commands_supported(commands) {
    fail("nested blur filters must pass the timing gate")
  }
  let geometry = @metal.sun_visual_wire_geometry(
    commands~,
    width=256.0,
    height=256.0,
    scale_factor=1.0,
  )
  let layers = geometry.layers()
  let items = geometry.items()
  // Each blur claims its horizontal stage slot before its group slot, so
  // nested blur yields four slots: outer stage, outer group, inner stage,
  // inner group, rendered deepest-first.
  assert_eq(layers.length() / 44, 4)
  assert_eq(items.length() / 36, 6)
  // Slots render deepest-first (3, 2, 1, 0), so every composite samples a
  // slot strictly above its owner, which has already rendered. The inner
  // stage (owner 2) samples the inner group (slot 3), the inner final
  // composite (owner 1) samples the inner stage (slot 2), the outer stage
  // (owner 0) samples the outer group (slot 1), and the outer final
  // composite in the main pass (owner -1) samples the outer stage (slot 0).
  assert_eq(timing_wb_i32le(items, 2 * 36 + 24), 3)
  assert_eq(timing_wb_i32le(items, 2 * 36 + 28), 3)
  assert_eq(timing_wb_i32le(items, 2 * 36 + 32), 2)
  assert_eq(timing_wb_i32le(items, 3 * 36 + 24), 3)
  assert_eq(timing_wb_i32le(items, 3 * 36 + 28), 2)
  assert_eq(timing_wb_i32le(items, 3 * 36 + 32), 1)
  assert_eq(timing_wb_i32le(items, 4 * 36 + 24), 3)
  assert_eq(timing_wb_i32le(items, 4 * 36 + 28), 1)
  assert_eq(timing_wb_i32le(items, 4 * 36 + 32), 0)
  assert_eq(timing_wb_i32le(items, 5 * 36 + 24), 3)
  assert_eq(timing_wb_i32le(items, 5 * 36 + 28), 0)
  assert_eq(timing_wb_i32le(items, 5 * 36 + 32), -1)
}

///|
test "timing gate rejects non-blur filters and unbalanced filter scopes" {
  let saturated : Array[@core.DrawCommand] = [
    @core.DrawCommand::PushFilter(@core.FilterEffect::Saturate(0.5)),
    @core.DrawCommand::FillRect(
      timing_wb_rect(16.0, 16.0, 32.0, 32.0),
      @core.Color::rgba(r=1.0, g=1.0, b=1.0),
    ),
    @core.DrawCommand::PopFilter,
  ]
  if vulkan_timing_commands_supported(saturated) {
    fail("non-blur filter must stay rejected by the timing gate")
  }
  let unbalanced : Array[@core.DrawCommand] = [
    @core.DrawCommand::PushFilter(@core.FilterEffect::Blur(4.0)),
    @core.DrawCommand::FillRect(
      timing_wb_rect(16.0, 16.0, 32.0, 32.0),
      @core.Color::rgba(r=1.0, g=1.0, b=1.0),
    ),
  ]
  if vulkan_timing_commands_supported(unbalanced) {
    fail("unclosed blur filter must stay rejected by the timing gate")
  }
  let stray_pop : Array[@core.DrawCommand] = [@core.DrawCommand::PopFilter]
  if vulkan_timing_commands_supported(stray_pop) {
    fail("unmatched PopFilter must stay rejected by the timing gate")
  }
}

///|
fn timing_wb_nested_geometry() -> @metal.SunVisualWireGeometry {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.9, g=0.9, b=0.9)),
    @core.DrawCommand::PushFilter(@core.FilterEffect::Blur(8.0)),
    @core.DrawCommand::FillRect(
      timing_wb_rect(16.0, 16.0, 64.0, 64.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0),
    ),
    @core.DrawCommand::PushFilter(@core.FilterEffect::Blur(4.0)),
    @core.DrawCommand::FillRect(
      timing_wb_rect(96.0, 16.0, 64.0, 64.0),
      @core.Color::rgba(r=0.0, g=1.0, b=0.0),
    ),
    @core.DrawCommand::PopFilter,
    @core.DrawCommand::PopFilter,
  ]
  @metal.sun_visual_wire_geometry(
    commands~,
    width=256.0,
    height=256.0,
    scale_factor=1.0,
  )
}

///|
test "nested blur geometry keeps every owner inside its own slot range" {
  let geometry = timing_wb_nested_geometry()
  let layers = geometry.layers()
  let items = geometry.items()
  // The owner-range invariant the native validator enforces: every item
  // with owner >= 0 lies inside its own slot's child range. A slot's range
  // may hold nested owners, so the converse (range implies owner) is not
  // required.
  for index in 0..<(items.length() / 36) {
    let owner = timing_wb_i32le(items, index * 36 + 32)
    if owner >= 0 {
      let child_first = timing_wb_i32le(layers, owner * 44 + 16)
      let child_count = timing_wb_i32le(layers, owner * 44 + 20)
      assert_eq(index >= child_first && index < child_first + child_count, true)
    }
  }
  // Re-tagging item 0 (owner 1, range 0..4) as slot 3 (range 1..2) puts it
  // outside that slot's range: an orphan payload the native validator
  // rejects. The original geometry stays valid; the tamper is the only
  // difference.
  let tampered = items.to_array()
  timing_wb_set_i32(tampered, 0 * 36 + 32, 3)
  assert_eq(timing_wb_i32le(Bytes::from_array(tampered), 0 * 36 + 32), 3)
  assert_eq(timing_wb_i32le(items, 0 * 36 + 32), 1)
}
