///|
fn d3d12_image_proof_source() -> @render.HostImageSource {
  let data = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("D3D12 image proof PNG must decode")
  }
  @render.HostImageSource::new(read=_ => Some(data))
}

///|
test "D3D12 DrawImage proof renders the decoded texture twice identically" {
  let probe = @d3d12.d3d12_probe()
  if probe.status != @d3d12.SunD3D12Ready {
    println("SKIP: MoUI D3D12 DrawImage proof skipped: " + probe.status.label())
    return
  }
  let feature = @proof.sun_gpu_image_proof_fixture()
  assert_true(@d3d12.d3d12_image_commands_supported(feature.commands))
  assert_true(!@d3d12.d3d12_commands_supported(feature.commands))
  let frame = @core.DrawFrame::new(
    commands=feature.commands,
    damage=@core.DamageRegion::full("d3d12 draw image proof"),
    clear_color=feature.clear,
  )
  assert_true(@d3d12.d3d12_image_frame_supported(frame))
  let first = match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=d3d12_image_proof_source(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("D3D12 DrawImage proof failed: " + d3d12_wb_proof_error_label(error))
  }
  let second = match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=d3d12_image_proof_source(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "D3D12 DrawImage repeat proof failed: " +
        d3d12_wb_proof_error_label(error),
      )
  }
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    first,
    feature.width,
    feature.height,
    feature.probes,
  )
  if mismatches.length() > 0 {
    fail("D3D12 DrawImage pixel probe failed: " + mismatches[0])
  }
  assert_eq(first.length(), feature.width * feature.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let first_hash = @d3d12.d3d12_fnv1a64(first)
  assert_eq(first_hash, @d3d12.d3d12_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  assert_true(painted > 0)
  println(
    "MoUI D3D12 whitebox DrawImage proof passed: fnv1a64=" +
    first_hash.to_string() +
    " non_clear=" +
    painted.to_string(),
  )
}

///|
test "D3D12 image gate rejects second images, text, and missing sources" {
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
  assert_true(!@d3d12.d3d12_image_commands_supported(two_images))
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
  assert_true(!@d3d12.d3d12_image_commands_supported(with_text))
  match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=@render.HostImageSource::unavailable(),
    ) {
    Err(@d3d12.SunD3D12ProofUnsupportedCommands) => ()
    Err(@d3d12.SunD3D12ProofNotReady(_)) => ()
    Err(_) => fail("unavailable image source must not render")
    Ok(_) => fail("unavailable image source must not render")
  }
}

///|
test "D3D12 image decoder reports ready and failed completions" {
  let decoder = @d3d12.d3d12_image_decoder()
  let data = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => fail("D3D12 image decoder PNG must decode")
  }
  let ready = decoder.decode("texture.png", Some(data))
  assert_true(ready.has_decoded_rgba_payload())
  assert_eq(ready.width, 4)
  assert_eq(ready.height, 4)
  let failed = decoder.decode("texture.png", None)
  assert_true(!failed.has_decoded_rgba_payload())
}
