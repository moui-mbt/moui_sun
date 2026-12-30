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
fn d3d12_image_proof_source_two() -> @render.HostImageSource {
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
test "D3D12 bounded two-image DrawImage proof samples both slots twice identically" {
  let probe = @d3d12.d3d12_probe()
  if probe.status != @d3d12.SunD3D12Ready {
    println(
      "SKIP: MoUI D3D12 two-image DrawImage proof skipped: " +
      probe.status.label(),
    )
    return
  }
  let feature = @proof.sun_gpu_two_image_proof_fixture()
  assert_true(@d3d12.d3d12_image_commands_supported(feature.commands))
  assert_true(!@d3d12.d3d12_commands_supported(feature.commands))
  let frame = @core.DrawFrame::new(
    commands=feature.commands,
    damage=@core.DamageRegion::full("d3d12 two-image draw proof"),
    clear_color=feature.clear,
  )
  assert_true(@d3d12.d3d12_image_frame_supported(frame))
  let first = match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=d3d12_image_proof_source_two(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "D3D12 two-image DrawImage proof failed: " +
        d3d12_wb_proof_error_label(error),
      )
  }
  let second = match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=d3d12_image_proof_source_two(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail(
        "D3D12 two-image DrawImage repeat proof failed: " +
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
    fail("D3D12 two-image DrawImage pixel probe failed: " + mismatches[0])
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
    "MoUI D3D12 whitebox bounded DrawImage proof passed: fnv1a64=" +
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
test "D3D12 image gate accepts two images and rejects bound+1, mixed, malformed, and missing sources" {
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
  assert_true(@d3d12.d3d12_image_commands_supported(two_images))
  let three_images = two_images +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "third.png",
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  assert_true(!@d3d12.d3d12_image_commands_supported(three_images))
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
  let with_filter = feature.commands +
    [@core.PushFilter(@core.FilterEffect::Blur(4.0)), @core.PopFilter]
  assert_true(!@d3d12.d3d12_image_commands_supported(with_filter))
  match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=@render.HostImageSource::unavailable(),
    ) {
    Err(@d3d12.SunD3D12ProofUnsupportedCommands) => ()
    Err(_) => fail("unavailable image source must not render")
    Ok(_) => fail("unavailable image source must not render")
  }
  let undecodable = @render.HostImageSource::new(read=_ => {
    Some(Bytes::from_array([1, 2, 3, 4]))
  })
  match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=two_images,
      clear=feature.clear,
      image_source=undecodable,
    ) {
    Err(@d3d12.SunD3D12ProofUnsupportedCommands) => ()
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
  assert_true(@d3d12.d3d12_image_commands_supported(duplicate_name))
  match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=duplicate_name,
      clear=feature.clear,
      image_source=d3d12_image_proof_source(),
    ) {
    Err(@d3d12.SunD3D12ProofUnsupportedCommands) => ()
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
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=identical_pixels,
      clear=feature.clear,
      image_source=d3d12_image_proof_source(),
    ) {
    Err(@d3d12.SunD3D12ProofUnsupportedCommands) => ()
    Err(_) => fail("identical decoded images must fail closed")
    Ok(_) => fail("identical decoded images must not render")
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
