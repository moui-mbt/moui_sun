///|
fn gles_image_proof_source() -> @render.HostImageSource {
  let data = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("GLES image proof PNG must decode")
  }
  @render.HostImageSource::new(read=_ => Some(data))
}

///|
fn gles_image_proof_source_two() -> @render.HostImageSource {
  let first = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("GLES two-image proof first PNG must decode")
  }
  let second = @base64.decode(
    @proof.sun_gpu_proof_second_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("GLES two-image proof second PNG must decode")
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
test "GLES DrawImage proof renders the decoded texture twice identically" {
  let probe = gles_probe()
  if probe.status != SunGlesReady {
    println("SKIP: MoUI GLES DrawImage proof skipped: " + probe.status.label())
    return
  }
  let feature = @proof.sun_gpu_image_proof_fixture()
  assert_true(gles_image_commands_supported(feature.commands))
  assert_true(!gles_commands_supported(feature.commands))
  let frame = @core.DrawFrame::new(
    commands=feature.commands,
    damage=@core.DamageRegion::full("gles draw image proof"),
    clear_color=feature.clear,
  )
  assert_true(gles_image_frame_supported(frame))
  let first = match
    gles_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=gles_image_proof_source(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("GLES DrawImage proof failed: " + gles_wb_proof_error_label(error))
  }
  let second = match
    gles_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=gles_image_proof_source(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "GLES DrawImage repeat proof failed: " +
        gles_wb_proof_error_label(error),
      )
  }
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    first,
    feature.width,
    feature.height,
    feature.probes,
  )
  if mismatches.length() > 0 {
    fail("GLES DrawImage pixel probe failed: " + mismatches[0])
  }
  assert_eq(first.length(), feature.width * feature.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let first_hash = gles_fnv1a64(first)
  assert_eq(first_hash, gles_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  assert_true(painted > 0)
  println(
    "MoUI GLES whitebox DrawImage proof passed: fnv1a64=" +
    first_hash.to_string() +
    " non_clear=" +
    painted.to_string(),
  )
}

///|
test "GLES bounded two-image DrawImage proof samples both slots twice identically" {
  let probe = gles_probe()
  if probe.status != SunGlesReady {
    println(
      "SKIP: MoUI GLES two-image DrawImage proof skipped: " +
      probe.status.label(),
    )
    return
  }
  let feature = @proof.sun_gpu_two_image_proof_fixture()
  assert_true(gles_image_commands_supported(feature.commands))
  assert_true(!gles_commands_supported(feature.commands))
  let frame = @core.DrawFrame::new(
    commands=feature.commands,
    damage=@core.DamageRegion::full("gles two-image draw proof"),
    clear_color=feature.clear,
  )
  assert_true(gles_image_frame_supported(frame))
  let first = match
    gles_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=gles_image_proof_source_two(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "GLES two-image DrawImage proof failed: " +
        gles_wb_proof_error_label(error),
      )
  }
  let second = match
    gles_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=gles_image_proof_source_two(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "GLES two-image DrawImage repeat proof failed: " +
        gles_wb_proof_error_label(error),
      )
  }
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    first,
    feature.width,
    feature.height,
    feature.probes,
  )
  if mismatches.length() > 0 {
    fail("GLES two-image DrawImage pixel probe failed: " + mismatches[0])
  }
  assert_eq(first.length(), feature.width * feature.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let first_hash = gles_fnv1a64(first)
  assert_eq(first_hash, gles_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  assert_true(painted > 0)
  println(
    "MoUI GLES whitebox bounded DrawImage proof passed: fnv1a64=" +
    first_hash.to_string() +
    " non_clear=" +
    painted.to_string() +
    " image_count=" +
    feature.image_count.to_string() +
    " slot_count=" +
    feature.slot_count.to_string(),
  )
}

///|
test "GLES affine-transformed DrawImage gate accepts the public image and renders exact probes" {
  let feature = @proof.sun_gpu_image_transform_proof_fixture()
  assert_eq(feature.id, "draw_image_transform")
  assert_eq(feature.image_count, 1)
  assert_eq(feature.slot_count, 1)
  assert_eq(feature.probe_count, 5)
  assert_true(gles_image_commands_supported(feature.commands))
  assert_true(!gles_commands_supported(feature.commands))
  let frame = @core.DrawFrame::new(
    commands=feature.commands,
    damage=@core.DamageRegion::full("gles transformed draw image proof"),
    clear_color=feature.clear,
  )
  assert_true(gles_image_frame_supported(frame))
  let unsupported_scope = feature.commands +
    [@core.PushFilter(@core.FilterEffect::Blur(4.0)), @core.PopFilter]
  assert_true(!gles_image_commands_supported(unsupported_scope))
  assert_true(
    !gles_image_frame_supported(
      @core.DrawFrame::new(
        commands=unsupported_scope,
        damage=@core.DamageRegion::full("gles unsupported mixed scope"),
        clear_color=feature.clear,
      ),
    ),
  )
  let three_images = feature.commands +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "second.png",
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
      @core.DrawImage(
        @core.ImageRun::new(
          "third.png",
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  assert_true(!gles_image_commands_supported(three_images))

  let probe = gles_probe()
  if probe.status != SunGlesReady {
    println(
      "SKIP: MoUI GLES transformed DrawImage proof skipped: " +
      probe.status.label(),
    )
    return
  }
  let first = match
    gles_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=gles_image_proof_source(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "GLES transformed DrawImage proof failed: " +
        gles_wb_proof_error_label(error),
      )
  }
  let second = match
    gles_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=gles_image_proof_source(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "GLES transformed DrawImage repeat proof failed: " +
        gles_wb_proof_error_label(error),
      )
  }
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    first,
    feature.width,
    feature.height,
    feature.probes,
  )
  if mismatches.length() > 0 {
    fail("GLES transformed DrawImage pixel probe failed: " + mismatches[0])
  }
  assert_eq(first.length(), feature.width * feature.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let first_hash = gles_fnv1a64(first)
  assert_eq(first_hash, gles_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  assert_true(painted > 0)
  println(
    "MoUI GLES whitebox transformed DrawImage proof passed: fnv1a64=" +
    first_hash.to_string() +
    " non_clear=" +
    painted.to_string() +
    " image_count=" +
    feature.image_count.to_string() +
    " slot_count=" +
    feature.slot_count.to_string() +
    " probe_count=" +
    feature.probe_count.to_string(),
  )
}

///|
test "GLES image gate accepts two images and rejects bound+1, mixed, malformed, and missing sources" {
  let feature = @proof.sun_gpu_image_proof_fixture()
  let two_images = feature.commands +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "second.png",
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  assert_true(gles_image_commands_supported(two_images))
  let three_images = two_images +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "third.png",
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  assert_true(!gles_image_commands_supported(three_images))
  let with_text = feature.commands +
    [
      @core.DrawText(
        @core.TextRun::new(
          text="x",
          frame=@core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
          font=@core.FontSpec::new(size=12.0),
          color=@core.Color::black(),
        ),
      ),
    ]
  assert_true(!gles_image_commands_supported(with_text))
  let with_filter = feature.commands +
    [@core.PushFilter(@core.FilterEffect::Blur(4.0)), @core.PopFilter]
  assert_true(!gles_image_commands_supported(with_filter))
  match
    gles_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=@render.HostImageSource::unavailable(),
    ) {
    Err(SunGlesProofUnsupportedCommands) => ()
    Err(_) => fail("unavailable image source must fail before device work")
    Ok(_) => fail("unavailable image source must not render")
  }
  let undecodable = @render.HostImageSource::new(read=_ => {
    Some(Bytes::from_array([1, 2, 3, 4]))
  })
  match
    gles_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=two_images,
      clear=feature.clear,
      image_source=undecodable,
    ) {
    Err(SunGlesProofUnsupportedCommands) => ()
    Err(_) => fail("undecodable image source must fail closed")
    Ok(_) => fail("undecodable image source must not render")
  }
  let duplicate_name = [
    @core.DrawImage(
      @core.ImageRun::new(
        "texture.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
    @core.DrawImage(
      @core.ImageRun::new(
        "texture.png",
        @core.Rect::new(x=4.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
  ]
  assert_true(gles_image_commands_supported(duplicate_name))
  match
    gles_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=duplicate_name,
      clear=feature.clear,
      image_source=gles_image_proof_source(),
    ) {
    Err(SunGlesProofUnsupportedCommands) => ()
    Err(_) => fail("duplicate image sources must fail closed")
    Ok(_) => fail("duplicate image sources must not render")
  }
  let identical_pixels = [
    @core.DrawImage(
      @core.ImageRun::new(
        "a.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
    @core.DrawImage(
      @core.ImageRun::new(
        "b.png",
        @core.Rect::new(x=4.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
  ]
  match
    gles_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=identical_pixels,
      clear=feature.clear,
      image_source=gles_image_proof_source(),
    ) {
    Err(SunGlesProofUnsupportedCommands) => ()
    Err(_) => fail("identical decoded images must fail closed")
    Ok(_) => fail("identical decoded images must not render")
  }
}

///|
test "GLES image resolve decodes before any device work" {
  let feature = @proof.sun_gpu_image_proof_fixture()
  match
    gles_resolve_image_frame(
      feature.commands,
      @render.HostImageSource::unavailable(),
    ) {
    Err(SunGlesProofUnsupportedCommands) => ()
    _ => fail("unavailable image source must resolve as unsupported")
  }
  let decoded = match
    gles_resolve_image_frame(feature.commands, gles_image_proof_source()) {
    Ok(decoded) => decoded
    Err(_) => fail("proof image source must resolve")
  }
  assert_eq(decoded.length(), 1)
  assert_eq(decoded[0].width, 4)
  assert_eq(decoded[0].height, 4)
  assert_eq(decoded[0].pixels.length(), 4 * 4 * 4)
}

///|
test "GLES image decoder reports ready and failed completions" {
  let decoder = gles_image_decoder()
  let data = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => fail("GLES image decoder PNG must decode")
  }
  let ready = decoder.decode("texture.png", Some(data))
  assert_true(ready.has_decoded_rgba_payload())
  assert_eq(ready.width, 4)
  assert_eq(ready.height, 4)
  let failed = decoder.decode("texture.png", None)
  assert_true(!failed.has_decoded_rgba_payload())
}

///|
fn gles_wb_tamper_i32(source : Bytes, offset : Int32, value : Int32) -> Bytes {
  let bytes = source.to_array()
  for index in 0..<4 {
    bytes[offset + index] = ((value >> (index * 8)) & 0xFF).to_byte()
  }
  Bytes::from_array(bytes)
}

///|
fn gles_wb_raw_two(
  context : UInt64,
  vertices : Bytes,
  items : Bytes,
  shapes : Bytes,
  layers : Bytes,
  first : @proof.SunGpuDecodedImage,
  second : @proof.SunGpuDecodedImage,
  output : Bytes,
) -> Int32 {
  @gles_engine.gles_draw_proof_two_raw(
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
fn gles_wb_assert_rejected(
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
    gles_wb_raw_two(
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
test "GLES native two-image validation rejects malformed slots, refs, pipeline, and payloads before pixel write" {
  let probe = gles_probe()
  if probe.status != SunGlesReady {
    println(
      "SKIP: MoUI GLES native two-image validation skipped: " +
      probe.status.label(),
    )
    return
  }
  let context = @gles_engine.gles_context_create_raw()
  if context == 0UL {
    fail("GLES native validation context must initialize")
  }
  let fixture = @proof.sun_gpu_two_image_proof_fixture()
  let decoded = match
    gles_resolve_image_frame(fixture.commands, gles_image_proof_source_two()) {
    Ok(decoded) => decoded
    Err(_) => fail("GLES native validation fixture images must resolve")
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
    gles_wb_raw_two(
      context, vertices, items, shapes, layers, first, second, valid_output,
    ),
    1,
    msg="baseline two-image payload must draw",
  )
  assert_true(
    @proof.sun_gpu_proof_non_clear_pixel_count(valid_output, fixture.clear) > 0,
  )
  gles_wb_assert_rejected(
    context,
    vertices,
    gles_wb_tamper_i32(items, 24, 1),
    shapes,
    layers,
    first,
    second,
    "text pipeline in image payload",
  )
  gles_wb_assert_rejected(
    context,
    vertices,
    gles_wb_tamper_i32(items, 24, 9),
    shapes,
    layers,
    first,
    second,
    "unknown pipeline",
  )
  gles_wb_assert_rejected(
    context,
    vertices,
    gles_wb_tamper_i32(items, 28, 1),
    shapes,
    layers,
    first,
    second,
    "first image claimed slot 1",
  )
  gles_wb_assert_rejected(
    context,
    vertices,
    gles_wb_tamper_i32(items, 28, 2),
    shapes,
    layers,
    first,
    second,
    "out-of-range slot index",
  )
  gles_wb_assert_rejected(
    context,
    vertices,
    gles_wb_tamper_i32(items, 36 + 28, 0),
    shapes,
    layers,
    first,
    second,
    "duplicate image slot ownership",
  )
  gles_wb_assert_rejected(
    context,
    vertices,
    gles_wb_tamper_i32(items, 36 + 0, 1000),
    shapes,
    layers,
    first,
    second,
    "out-of-range vertex reference",
  )
  gles_wb_assert_rejected(
    context,
    vertices,
    gles_wb_tamper_i32(items, 32, 0),
    shapes,
    layers,
    first,
    second,
    "malformed item owner",
  )
  gles_wb_assert_rejected(
    context,
    vertices,
    items,
    Bytes::from_array(shapes[:shapes.length() - 1].to_array()),
    layers,
    first,
    second,
    "truncated shape payload",
  )
  gles_wb_assert_rejected(
    context,
    Bytes::from_array(vertices[:vertices.length() - 1].to_array()),
    items,
    shapes,
    layers,
    first,
    second,
    "truncated vertex payload",
  )
  gles_wb_assert_rejected(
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
    gles_wb_raw_two(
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
    gles_wb_raw_two(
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
  @gles_engine.gles_context_release_raw(context)
}
