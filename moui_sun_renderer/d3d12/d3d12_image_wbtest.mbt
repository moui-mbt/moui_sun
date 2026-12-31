///|
fn d3d12_image_wb_proof_source_two() -> @render.HostImageSource {
  let first = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("D3D12 two-image proof first PNG must decode")
  }
  let second = @base64.decode(
    @proof.sun_gpu_proof_second_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("D3D12 two-image proof second PNG must decode")
  }
  @render.HostImageSource::new(read=source => {
    if source == "quadrants.png" {
      Some(first)
    } else if source == "red_blue.png" {
      Some(second)
    } else {
      None
    }
  })
}

///|
fn d3d12_wb_tamper_i32(source : Bytes, offset : Int32, value : Int32) -> Bytes {
  let bytes = source.to_array()
  for index in 0..<4 {
    bytes[offset + index] = ((value >> (index * 8)) & 0xFF).to_byte()
  }
  Bytes::from_array(bytes)
}

///|
fn d3d12_wb_raw_two(
  context : UInt64,
  vertices : Bytes,
  items : Bytes,
  shapes : Bytes,
  layers : Bytes,
  first : @proof.SunGpuDecodedImage,
  second : @proof.SunGpuDecodedImage,
  output : Bytes,
) -> Int32 {
  @d3d12_engine.d3d12_draw_proof_two_raw(
    context,
    64,
    64,
    1.0,
    1.0,
    1.0,
    1.0,
    vertices,
    vertices.length(),
    items,
    items.length(),
    shapes,
    shapes.length(),
    layers,
    layers.length(),
    first.pixels,
    first.pixels.length(),
    first.width,
    first.height,
    second.pixels,
    second.pixels.length(),
    second.width,
    second.height,
    output,
    output.length(),
  )
}

///|
fn d3d12_wb_assert_rejected(
  context : UInt64,
  vertices : Bytes,
  items : Bytes,
  shapes : Bytes,
  layers : Bytes,
  first : @proof.SunGpuDecodedImage,
  second : @proof.SunGpuDecodedImage,
  label : String,
) -> Unit raise {
  let output = Bytes::make(64 * 64 * 4, 0)
  assert_eq(
    d3d12_wb_raw_two(
      context, vertices, items, shapes, layers, first, second, output,
    ),
    0,
    msg="native validation must reject " + label,
  )
  assert_eq(
    output,
    Bytes::make(64 * 64 * 4, 0),
    msg="rejected payload must not write pixels: " + label,
  )
}

///|
test "D3D12 native two-image validation rejects malformed slots, refs, pipeline, and payloads before pixel write" {
  let probe = d3d12_probe()
  if probe.status != SunD3D12Ready {
    println(
      "SKIP: MoUI D3D12 native two-image validation skipped: " +
      probe.status.label(),
    )
    return
  }
  let context = @d3d12_engine.d3d12_context_create_raw()
  if context == 0UL {
    fail("D3D12 native validation context must initialize")
  }
  let fixture = @proof.sun_gpu_two_image_proof_fixture()
  let decoded = match
    d3d12_resolve_image_frame(
      fixture.commands,
      d3d12_image_wb_proof_source_two(),
    ) {
    Ok(decoded) => decoded
    Err(_) => fail("D3D12 native validation fixture images must resolve")
  }
  assert_eq(decoded.length(), 2)
  let first = decoded[0]
  let second = decoded[1]
  let geometry = @metal.sun_texture_wire_geometry_two(
    commands=fixture.commands,
    width=fixture.width.to_double(),
    height=fixture.height.to_double(),
    first.width,
    first.height,
    second.width,
    second.height,
  )
  let vertices = geometry.vertices()
  let items = geometry.items()
  let shapes = geometry.shapes()
  let layers = geometry.layers()
  let valid_output = Bytes::make(64 * 64 * 4, 0)
  assert_eq(
    d3d12_wb_raw_two(
      context, vertices, items, shapes, layers, first, second, valid_output,
    ),
    1,
    msg="baseline two-image payload must draw",
  )
  assert_true(
    @proof.sun_gpu_proof_non_clear_pixel_count(valid_output, fixture.clear) > 0,
  )
  d3d12_wb_assert_rejected(
    context,
    vertices,
    d3d12_wb_tamper_i32(items, 24, 1),
    shapes,
    layers,
    first,
    second,
    "text pipeline in image payload",
  )
  d3d12_wb_assert_rejected(
    context,
    vertices,
    d3d12_wb_tamper_i32(items, 24, 9),
    shapes,
    layers,
    first,
    second,
    "unknown pipeline",
  )
  d3d12_wb_assert_rejected(
    context,
    vertices,
    d3d12_wb_tamper_i32(items, 28, 1),
    shapes,
    layers,
    first,
    second,
    "first image claimed slot 1",
  )
  d3d12_wb_assert_rejected(
    context,
    vertices,
    d3d12_wb_tamper_i32(items, 28, 2),
    shapes,
    layers,
    first,
    second,
    "out-of-range slot index",
  )
  d3d12_wb_assert_rejected(
    context,
    vertices,
    d3d12_wb_tamper_i32(items, 36 + 28, 0),
    shapes,
    layers,
    first,
    second,
    "duplicate image slot ownership",
  )
  d3d12_wb_assert_rejected(
    context,
    vertices,
    d3d12_wb_tamper_i32(items, 36 + 0, 1000),
    shapes,
    layers,
    first,
    second,
    "out-of-range vertex reference",
  )
  d3d12_wb_assert_rejected(
    context,
    vertices,
    d3d12_wb_tamper_i32(items, 32, 0),
    shapes,
    layers,
    first,
    second,
    "malformed item owner",
  )
  d3d12_wb_assert_rejected(
    context,
    vertices,
    items,
    Bytes::from_array(shapes[:shapes.length() - 1].to_array()),
    layers,
    first,
    second,
    "truncated shape payload",
  )
  d3d12_wb_assert_rejected(
    context,
    Bytes::from_array(vertices[:vertices.length() - 1].to_array()),
    items,
    shapes,
    layers,
    first,
    second,
    "truncated vertex payload",
  )
  d3d12_wb_assert_rejected(
    context,
    vertices,
    items,
    shapes,
    Bytes::from_array([0, 0, 0, 0]),
    first,
    second,
    "unexpected layer records",
  )
  let wrong_texture_length = Bytes::make(64 * 64 * 4, 0)
  assert_eq(
    d3d12_wb_raw_two(
      context,
      vertices,
      items,
      shapes,
      layers,
      @proof.SunGpuDecodedImage::new(
        first.width,
        first.height,
        Bytes::from_array(first.pixels[:first.pixels.length() - 1].to_array()),
      ),
      second,
      wrong_texture_length,
    ),
    0,
    msg="native validation must reject short texture bytes",
  )
  assert_eq(
    wrong_texture_length,
    Bytes::make(64 * 64 * 4, 0),
    msg="short texture payload must not write pixels",
  )
  let wrong_texture_dims = Bytes::make(64 * 64 * 4, 0)
  assert_eq(
    d3d12_wb_raw_two(
      context,
      vertices,
      items,
      shapes,
      layers,
      first,
      @proof.SunGpuDecodedImage::new(
        second.width,
        second.height + 1,
        second.pixels,
      ),
      wrong_texture_dims,
    ),
    0,
    msg="native validation must reject mismatched texture dimensions",
  )
  assert_eq(
    wrong_texture_dims,
    Bytes::make(64 * 64 * 4, 0),
    msg="mismatched texture dimensions must not write pixels",
  )
  @d3d12_engine.d3d12_context_release_raw(context)
}
