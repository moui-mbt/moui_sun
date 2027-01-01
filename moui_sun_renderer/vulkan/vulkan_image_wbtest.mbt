///|
fn vulkan_image_proof_source() -> @render.HostImageSource {
  let data = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("Vulkan image proof PNG must decode")
  }
  @render.HostImageSource::new(read=_ => Some(data))
}

///|
fn vulkan_image_proof_source_two() -> @render.HostImageSource {
  let first = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("Vulkan two-image proof first PNG must decode")
  }
  let second = @base64.decode(
    @proof.sun_gpu_proof_second_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("Vulkan two-image proof second PNG must decode")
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
fn vulkan_wb_tamper_i32(source : Bytes, offset : Int32, value : Int32) -> Bytes {
  let bytes = source.to_array()
  for index in 0..<4 {
    bytes[offset + index] = ((value >> (index * 8)) & 0xFF).to_byte()
  }
  Bytes::from_array(bytes)
}

///|
fn vulkan_wb_raw_two(
  context : UInt64,
  vertices : Bytes,
  items : Bytes,
  shapes : Bytes,
  layers : Bytes,
  first : @proof.SunGpuDecodedImage,
  second : @proof.SunGpuDecodedImage,
  output : Bytes,
) -> Int32 {
  @vulkan_engine.vulkan_draw_proof_two_raw(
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
fn vulkan_wb_assert_rejected(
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
    vulkan_wb_raw_two(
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
test "Vulkan DrawImage proof renders the decoded texture twice identically" {
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    println(
      "SKIP: MoUI Vulkan DrawImage proof skipped: " + probe.status.label(),
    )
    return
  }
  let feature = @proof.sun_gpu_image_proof_fixture()
  assert_true(vulkan_image_commands_supported(feature.commands))
  assert_true(!vulkan_commands_supported(feature.commands))
  let frame = @core.DrawFrame::new(
    commands=feature.commands,
    damage=@core.DamageRegion::full("vulkan draw image proof"),
    clear_color=feature.clear,
  )
  assert_true(vulkan_image_frame_supported(frame))
  let first = match
    vulkan_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=vulkan_image_proof_source(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("Vulkan DrawImage proof failed: " + wb_proof_error_label(error))
  }
  let second = match
    vulkan_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=vulkan_image_proof_source(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "Vulkan DrawImage repeat proof failed: " + wb_proof_error_label(error),
      )
  }
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    first,
    feature.width,
    feature.height,
    feature.probes,
  )
  if mismatches.length() > 0 {
    fail("Vulkan DrawImage pixel probe failed: " + mismatches[0])
  }
  assert_eq(first.length(), feature.width * feature.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let first_hash = vulkan_fnv1a64(first)
  assert_eq(first_hash, vulkan_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  assert_true(painted > 0)
  println(
    "MoUI Vulkan whitebox DrawImage proof passed: fnv1a64=" +
    first_hash.to_string() +
    " non_clear=" +
    painted.to_string(),
  )
}

///|
test "Vulkan bounded two-image DrawImage proof samples both slots twice identically" {
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    println(
      "SKIP: MoUI Vulkan two-image DrawImage proof skipped: " +
      probe.status.label(),
    )
    return
  }
  let feature = @proof.sun_gpu_two_image_proof_fixture()
  assert_true(vulkan_image_commands_supported(feature.commands))
  assert_true(!vulkan_commands_supported(feature.commands))
  let frame = @core.DrawFrame::new(
    commands=feature.commands,
    damage=@core.DamageRegion::full("vulkan two-image draw proof"),
    clear_color=feature.clear,
  )
  assert_true(vulkan_image_frame_supported(frame))
  let first = match
    vulkan_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=vulkan_image_proof_source_two(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "Vulkan two-image DrawImage proof failed: " +
        wb_proof_error_label(error),
      )
  }
  let second = match
    vulkan_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=vulkan_image_proof_source_two(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "Vulkan two-image DrawImage repeat proof failed: " +
        wb_proof_error_label(error),
      )
  }
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    first,
    feature.width,
    feature.height,
    feature.probes,
  )
  if mismatches.length() > 0 {
    fail("Vulkan two-image DrawImage pixel probe failed: " + mismatches[0])
  }
  assert_eq(first.length(), feature.width * feature.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let first_hash = vulkan_fnv1a64(first)
  assert_eq(first_hash, vulkan_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  assert_true(painted > 0)
  println(
    "MoUI Vulkan whitebox bounded DrawImage proof passed: fnv1a64=" +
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
test "Vulkan affine-transformed DrawImage gate accepts the public image and renders exact probes" {
  let feature = @proof.sun_gpu_image_transform_proof_fixture()
  assert_eq(feature.id, "draw_image_transform")
  assert_eq(feature.image_count, 1)
  assert_eq(feature.slot_count, 1)
  assert_eq(feature.probe_count, 5)
  assert_true(vulkan_image_commands_supported(feature.commands))
  assert_true(!vulkan_commands_supported(feature.commands))
  let frame = @core.DrawFrame::new(
    commands=feature.commands,
    damage=@core.DamageRegion::full("vulkan transformed draw image proof"),
    clear_color=feature.clear,
  )
  assert_true(vulkan_image_frame_supported(frame))
  let unsupported_scope = feature.commands +
    [@core.PushFilter(@core.FilterEffect::Blur(4.0)), @core.PopFilter]
  assert_true(!vulkan_image_commands_supported(unsupported_scope))
  assert_true(
    !vulkan_image_frame_supported(
      @core.DrawFrame::new(
        commands=unsupported_scope,
        damage=@core.DamageRegion::full("vulkan unsupported mixed scope"),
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
  assert_true(!vulkan_image_commands_supported(three_images))

  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    println(
      "SKIP: MoUI Vulkan transformed DrawImage proof skipped: " +
      probe.status.label(),
    )
    return
  }
  let first = match
    vulkan_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=vulkan_image_proof_source(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "Vulkan transformed DrawImage proof failed: " +
        wb_proof_error_label(error),
      )
  }
  let second = match
    vulkan_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=vulkan_image_proof_source(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "Vulkan transformed DrawImage repeat proof failed: " +
        wb_proof_error_label(error),
      )
  }
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    first,
    feature.width,
    feature.height,
    feature.probes,
  )
  if mismatches.length() > 0 {
    fail("Vulkan transformed DrawImage pixel probe failed: " + mismatches[0])
  }
  assert_eq(first.length(), feature.width * feature.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let first_hash = vulkan_fnv1a64(first)
  assert_eq(first_hash, vulkan_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  assert_true(painted > 0)
  println(
    "MoUI Vulkan whitebox transformed DrawImage proof passed: fnv1a64=" +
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
test "Vulkan image gate accepts two images and rejects bound+1, mixed, malformed, and missing sources" {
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
  assert_true(vulkan_image_commands_supported(two_images))
  let three_images = two_images +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "third.png",
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  assert_true(!vulkan_image_commands_supported(three_images))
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
  assert_true(!vulkan_image_commands_supported(with_text))
  let with_filter = feature.commands +
    [@core.PushFilter(@core.FilterEffect::Blur(4.0)), @core.PopFilter]
  assert_true(!vulkan_image_commands_supported(with_filter))
  match
    vulkan_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=@render.HostImageSource::unavailable(),
    ) {
    Err(SunVulkanProofUnsupportedCommands) => ()
    Err(_) => fail("unavailable image source must fail before device work")
    Ok(_) => fail("unavailable image source must not render")
  }
  let undecodable = @render.HostImageSource::new(read=_ => {
    Some(Bytes::from_array([1, 2, 3, 4]))
  })
  match
    vulkan_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=two_images,
      clear=feature.clear,
      image_source=undecodable,
    ) {
    Err(SunVulkanProofUnsupportedCommands) => ()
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
  assert_true(vulkan_image_commands_supported(duplicate_name))
  match
    vulkan_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=duplicate_name,
      clear=feature.clear,
      image_source=vulkan_image_proof_source(),
    ) {
    Err(SunVulkanProofUnsupportedCommands) => ()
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
    vulkan_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=identical_pixels,
      clear=feature.clear,
      image_source=vulkan_image_proof_source(),
    ) {
    Err(SunVulkanProofUnsupportedCommands) => ()
    Err(_) => fail("identical decoded images must fail closed")
    Ok(_) => fail("identical decoded images must not render")
  }
}

///|
test "Vulkan image resolve decodes before any device work" {
  let feature = @proof.sun_gpu_image_proof_fixture()
  match
    vulkan_resolve_image_frame(
      feature.commands,
      @render.HostImageSource::unavailable(),
    ) {
    Err(SunVulkanProofUnsupportedCommands) => ()
    _ => fail("unavailable image source must resolve as unsupported")
  }
  let decoded = match
    vulkan_resolve_image_frame(feature.commands, vulkan_image_proof_source()) {
    Ok(decoded) => decoded
    Err(_) => fail("proof image source must resolve")
  }
  assert_eq(decoded.length(), 1)
  assert_eq(decoded[0].width, 4)
  assert_eq(decoded[0].height, 4)
  assert_eq(decoded[0].pixels.length(), 4 * 4 * 4)
}

///|
test "Vulkan image decoder reports ready and failed completions" {
  let decoder = vulkan_image_decoder()
  let data = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => fail("Vulkan image decoder PNG must decode")
  }
  let ready = decoder.decode("texture.png", Some(data))
  assert_true(ready.has_decoded_rgba_payload())
  assert_eq(ready.width, 4)
  assert_eq(ready.height, 4)
  let failed = decoder.decode("texture.png", None)
  assert_true(!failed.has_decoded_rgba_payload())
}

///|
test "Vulkan native two-image validation rejects malformed slots, refs, pipeline, and payloads before pixel write" {
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    println(
      "SKIP: MoUI Vulkan native two-image validation skipped: " +
      probe.status.label(),
    )
    return
  }
  let context = @vulkan_engine.vulkan_context_create_raw()
  if context == 0UL {
    fail("Vulkan native validation context must initialize")
  }
  let fixture = @proof.sun_gpu_two_image_proof_fixture()
  let decoded = match
    vulkan_resolve_image_frame(
      fixture.commands,
      vulkan_image_proof_source_two(),
    ) {
    Ok(decoded) => decoded
    Err(_) => fail("native validation fixture images must resolve")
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
    vulkan_wb_raw_two(
      context, vertices, items, shapes, layers, first, second, valid_output,
    ),
    1,
    msg="baseline two-image payload must draw",
  )
  assert_true(
    @proof.sun_gpu_proof_non_clear_pixel_count(valid_output, fixture.clear) > 0,
  )
  vulkan_wb_assert_rejected(
    context,
    vertices,
    vulkan_wb_tamper_i32(items, 24, 1),
    shapes,
    layers,
    first,
    second,
    "text pipeline in image payload",
  )
  vulkan_wb_assert_rejected(
    context,
    vertices,
    vulkan_wb_tamper_i32(items, 24, 9),
    shapes,
    layers,
    first,
    second,
    "unknown pipeline",
  )
  vulkan_wb_assert_rejected(
    context,
    vertices,
    vulkan_wb_tamper_i32(items, 28, 1),
    shapes,
    layers,
    first,
    second,
    "first image claimed slot 1",
  )
  vulkan_wb_assert_rejected(
    context,
    vertices,
    vulkan_wb_tamper_i32(items, 28, 2),
    shapes,
    layers,
    first,
    second,
    "out-of-range slot index",
  )
  vulkan_wb_assert_rejected(
    context,
    vertices,
    vulkan_wb_tamper_i32(items, 36 + 28, 0),
    shapes,
    layers,
    first,
    second,
    "duplicate image slot ownership",
  )
  vulkan_wb_assert_rejected(
    context,
    vertices,
    vulkan_wb_tamper_i32(items, 36 + 0, 1000),
    shapes,
    layers,
    first,
    second,
    "out-of-range vertex reference",
  )
  vulkan_wb_assert_rejected(
    context,
    vertices,
    vulkan_wb_tamper_i32(items, 32, 0),
    shapes,
    layers,
    first,
    second,
    "malformed item owner",
  )
  vulkan_wb_assert_rejected(
    context,
    vertices,
    items,
    Bytes::from_array(shapes[:shapes.length() - 1].to_array()),
    layers,
    first,
    second,
    "truncated shape payload",
  )
  vulkan_wb_assert_rejected(
    context,
    Bytes::from_array(vertices[:vertices.length() - 1].to_array()),
    items,
    shapes,
    layers,
    first,
    second,
    "truncated vertex payload",
  )
  vulkan_wb_assert_rejected(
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
    vulkan_wb_raw_two(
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
    vulkan_wb_raw_two(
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
  @vulkan_engine.vulkan_context_release_raw(context)
}
