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
test "GLES image gate rejects second images, text, and missing sources" {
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
  assert_true(!gles_image_commands_supported(two_images))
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
  assert_eq(decoded.width, 4)
  assert_eq(decoded.height, 4)
  assert_eq(decoded.pixels.length(), 4 * 4 * 4)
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
