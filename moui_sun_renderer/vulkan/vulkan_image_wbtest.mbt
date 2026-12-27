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
test "Vulkan image gate rejects second images, text, and missing sources" {
  let feature = @proof.sun_gpu_image_proof_fixture()
  let two_images = feature.commands +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "texture.png",
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  assert_true(!vulkan_image_commands_supported(two_images))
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
  assert_eq(decoded.width, 4)
  assert_eq(decoded.height, 4)
  assert_eq(decoded.pixels.length(), 4 * 4 * 4)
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
