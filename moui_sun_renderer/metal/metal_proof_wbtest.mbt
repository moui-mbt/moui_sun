///|
fn proof_wb_i32le(bytes : Bytes, offset : Int32) -> Int32 {
  let mut value : Int32 = 0
  for index in 0..<4 {
    value = value | (bytes[offset + index].to_int() << (index * 8))
  }
  value
}

///|
fn proof_wb_bytes_identical(first : Bytes, second : Bytes) -> Bool {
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
test "Metal proof hashes bytes with standard FNV-1a 64" {
  assert_eq(metal_fnv1a64(Bytes::make(0, 0)), 14695981039346656037UL)
  assert_eq(metal_fnv1a64(Bytes::from_array([97])), 12638187200555641996UL)
  assert_eq(
    metal_fnv1a64(Bytes::from_array([0, 1, 255])),
    15657387632538499263UL,
  )
}

///|
test "proof-only texture wire carries a composite with zero layer records" {
  let geometry = sun_proof_wire_geometry(
    commands=[Clear(@core.Color::white())],
    width=64.0,
    height=64.0,
    image_x=8.0,
    image_y=8.0,
    image_width=16.0,
    image_height=16.0,
    composite_x=32.0,
    composite_y=8.0,
    composite_width=16.0,
    composite_height=16.0,
    composite_opacity=0.5,
    proof_clip=true,
  )
  assert_eq(geometry.layers().length(), 0)
  let items = geometry.items()
  assert_eq(items.length(), 3 * 36)
  assert_eq((proof_wb_i32le(items, 24), proof_wb_i32le(items, 28)), (2, 1))
  assert_eq(
    (proof_wb_i32le(items, 36 + 24), proof_wb_i32le(items, 36 + 28)),
    (3, 1),
  )
  assert_eq(
    (proof_wb_i32le(items, 72 + 24), proof_wb_i32le(items, 72 + 28)),
    (2, 1),
  )
  assert_eq(proof_wb_i32le(items, 36 + 32), -1)
}

///|
test "proof-only texture helper renders the shared fixture twice identically" {
  if metal_test_skip_without_device() {
    return
  }
  let fixture = @proof.sun_gpu_texture_proof_fixture()
  let render = fn() -> Bytes? {
    metal_texture_proof_pixels(
      width=fixture.width,
      height=fixture.height,
      commands=fixture.commands,
      clear=fixture.clear,
      texture=fixture.texture,
      texture_width=fixture.texture_width,
      texture_height=fixture.texture_height,
      image_x=fixture.image_x,
      image_y=fixture.image_y,
      image_width=fixture.image_width,
      image_height=fixture.image_height,
      composite_x=fixture.composite_x,
      composite_y=fixture.composite_y,
      composite_width=fixture.composite_width,
      composite_height=fixture.composite_height,
      composite_opacity=fixture.composite_opacity,
      proof_clip=fixture.proof_clip,
    )
  }
  let first = match render() {
    Some(pixels) => pixels
    None => abort("proof-only texture render failed")
  }
  let second = match render() {
    Some(pixels) => pixels
    None => abort("proof-only texture repeat render failed")
  }
  assert_eq(
    @proof.sun_gpu_proof_pixel_mismatches(
      first,
      fixture.width,
      fixture.height,
      fixture.probes,
    ).length(),
    0,
  )
  assert_true(
    @proof.sun_gpu_proof_non_clear_pixel_count(first, fixture.clear) > 0,
  )
  assert_eq(metal_fnv1a64(first), metal_fnv1a64(second))
  assert_true(proof_wb_bytes_identical(first, second))
}
