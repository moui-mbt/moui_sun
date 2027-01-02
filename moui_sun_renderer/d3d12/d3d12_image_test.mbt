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
/// The bounded D3D12-local affine-transformed public `DrawImage` fixture.
/// It mirrors the shared image fixture shape without adding to the shared
/// fixture package owned by the cross-backend slice. The repo
/// `Transform2D` convention maps `(x, y)` to
/// `(a*x + c*y + tx, b*x + d*y + ty)`, so this fixture maps local points to
/// `(48 - 2*y, 8 + x)`.
struct D3D12ImageTransformProofFixture {
  id : String
  width : Int32
  height : Int32
  clear : @core.Color
  commands : Array[@core.DrawCommand]
  probes : Array[@proof.SunGpuProofPixelProbe]
  image_count : Int32
  slot_count : Int32
  probe_count : Int32
}

///|
fn d3d12_image_transform_fixture() -> D3D12ImageTransformProofFixture {
  let probes = [
    @proof.sun_gpu_probe(
      "transformed red quadrant",
      28,
      18,
      255,
      0,
      0,
      tolerance=8,
    ),
    @proof.sun_gpu_probe(
      "transformed green quadrant",
      28,
      26,
      0,
      255,
      0,
      tolerance=8,
    ),
    @proof.sun_gpu_probe(
      "transformed blue quadrant",
      12,
      18,
      0,
      0,
      255,
      tolerance=8,
    ),
    @proof.sun_gpu_probe(
      "transformed yellow quadrant",
      12,
      26,
      255,
      255,
      0,
      tolerance=8,
    ),
    @proof.sun_gpu_probe(
      "outside transformed image clear",
      40,
      18,
      255,
      255,
      255,
      tolerance=8,
    ),
  ]
  D3D12ImageTransformProofFixture::{
    id: "draw_image_transform",
    width: 64,
    height: 64,
    clear: @core.Color::white(),
    commands: [
      Clear(@core.Color::white()),
      PushTransform(@core.Transform2D::{
        a: 0.0,
        b: 1.0,
        c: -2.0,
        d: 0.0,
        tx: 48.0,
        ty: 8.0,
      }),
      @core.DrawImage(
        @core.ImageRun::new(
          "transform.png",
          @core.Rect::new(x=8.0, y=8.0, width=16.0, height=16.0),
          fit=@core.Stretch,
        ),
      ),
      PopTransform,
    ],
    probes,
    image_count: 1,
    slot_count: 1,
    probe_count: 5,
  }
}

///|
test "D3D12 affine-transformed image fixture uses repo Transform2D convention and exact probes" {
  let fixture = d3d12_image_transform_fixture()
  assert_eq(fixture.id, "draw_image_transform")
  assert_eq(fixture.width, 64)
  assert_eq(fixture.height, 64)
  assert_eq(fixture.image_count, 1)
  assert_eq(fixture.slot_count, 1)
  assert_eq(fixture.probe_count, 5)
  assert_eq(fixture.probes.length(), fixture.probe_count)
  match fixture.commands {
    [Clear(clear), PushTransform(transform), @core.DrawImage(run), PopTransform] => {
      assert_eq(clear, @core.Color::white())
      assert_eq(
        (
          transform.a,
          transform.b,
          transform.c,
          transform.d,
          transform.tx,
          transform.ty,
        ),
        (0.0, 1.0, -2.0, 0.0, 48.0, 8.0),
      )
      assert_eq(run.source, "transform.png")
      assert_eq(run.frame.origin.x, 8.0)
      assert_eq(run.frame.origin.y, 8.0)
      assert_eq(run.frame.size.width, 16.0)
      assert_eq(run.frame.size.height, 16.0)
      assert_eq(run.fit, @core.Stretch)
    }
    _ => fail("transform fixture commands must be Clear/Transform/Image/Pop")
  }
  let map = fn(x : Double, y : Double) -> (Double, Double) {
    (48.0 - 2.0 * y, 8.0 + x)
  }
  assert_eq(map(8.0, 8.0), (32.0, 16.0))
  assert_eq(map(24.0, 8.0), (32.0, 32.0))
  assert_eq(map(24.0, 24.0), (0.0, 32.0))
  assert_eq(map(8.0, 24.0), (0.0, 16.0))
  let expected_labels = [
    ("transformed red quadrant", 28, 18),
    ("transformed green quadrant", 28, 26),
    ("transformed blue quadrant", 12, 18),
    ("transformed yellow quadrant", 12, 26),
    ("outside transformed image clear", 40, 18),
  ]
  assert_eq(fixture.probes.length(), expected_labels.length())
  for index in 0..<fixture.probes.length() {
    let probe = fixture.probes[index]
    let (label, x, y) = expected_labels[index]
    assert_eq((probe.label, probe.x, probe.y), (label, x, y))
    let local_x = probe.y.to_double() + 0.5 - 8.0
    let local_y = (48.0 - (probe.x.to_double() + 0.5)) / 2.0
    if probe.label.contains("clear") {
      assert_true(local_x >= 8.0 && local_x <= 24.0)
      assert_true(local_y < 8.0)
    } else {
      assert_true(local_x > 8.0 && local_x < 24.0)
      assert_true(local_y > 8.0 && local_y < 24.0)
      let in_left_half = local_x < 16.0
      let in_top_half = local_y < 16.0
      let expected = if in_left_half && in_top_half {
        (255, 0, 0)
      } else if !in_left_half && in_top_half {
        (0, 255, 0)
      } else if in_left_half && !in_top_half {
        (0, 0, 255)
      } else {
        (255, 255, 0)
      }
      assert_eq((probe.red, probe.green, probe.blue), expected)
    }
  }
}

///|
test "D3D12 affine-transformed DrawImage gate accepts public frame and rejects boundary violations" {
  let feature = d3d12_image_transform_fixture()
  assert_true(@d3d12.d3d12_image_commands_supported(feature.commands))
  assert_true(!@d3d12.d3d12_commands_supported(feature.commands))
  let frame = @core.DrawFrame::new(
    commands=feature.commands,
    damage=@core.DamageRegion::full("d3d12 transformed draw image proof"),
    clear_color=feature.clear,
  )
  assert_true(@d3d12.d3d12_image_frame_supported(frame))
  assert_true(!@d3d12.d3d12_frame_supported(frame))
  let overlay_frame = @core.DrawFrame::new(
    commands=feature.commands,
    overlay_bounds=Some(@core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0)),
    damage=@core.DamageRegion::full("d3d12 transformed overlay"),
    clear_color=feature.clear,
  )
  assert_true(!@d3d12.d3d12_image_frame_supported(overlay_frame))

  let unsupported_scope = feature.commands +
    [@core.PushFilter(@core.FilterEffect::Blur(4.0)), @core.PopFilter]
  assert_true(!@d3d12.d3d12_image_commands_supported(unsupported_scope))
  assert_true(
    !@d3d12.d3d12_image_frame_supported(
      @core.DrawFrame::new(
        commands=unsupported_scope,
        damage=@core.DamageRegion::full("d3d12 transformed unsupported scope"),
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
  assert_true(!@d3d12.d3d12_image_commands_supported(three_images))

  match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=@render.HostImageSource::unavailable(),
    ) {
    Err(@d3d12.SunD3D12ProofUnsupportedCommands) => ()
    Err(_) => fail("missing transformed image source must fail closed")
    Ok(_) => fail("missing transformed image source must not render")
  }
  let undecodable = @render.HostImageSource::new(read=_ => {
    Some(Bytes::from_array([1, 2, 3, 4]))
  })
  match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      image_source=undecodable,
    ) {
    Err(@d3d12.SunD3D12ProofUnsupportedCommands) => ()
    Err(_) => fail("undecodable transformed image source must fail closed")
    Ok(_) => fail("undecodable transformed image source must not render")
  }
  let duplicate_payload = feature.commands +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "transform-copy.png",
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  assert_true(@d3d12.d3d12_image_commands_supported(duplicate_payload))
  match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=duplicate_payload,
      clear=feature.clear,
      image_source=d3d12_image_proof_source(),
    ) {
    Err(@d3d12.SunD3D12ProofUnsupportedCommands) => ()
    Err(_) => fail("duplicate transformed image payload must fail closed")
    Ok(_) => fail("duplicate transformed image payload must not render")
  }
  let duplicate_source = feature.commands +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "transform.png",
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  assert_true(@d3d12.d3d12_image_commands_supported(duplicate_source))
  match
    @d3d12.d3d12_image_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=duplicate_source,
      clear=feature.clear,
      image_source=d3d12_image_proof_source(),
    ) {
    Err(@d3d12.SunD3D12ProofUnsupportedCommands) => ()
    Err(_) => fail("duplicate transformed image source must fail closed")
    Ok(_) => fail("duplicate transformed image source must not render")
  }
}

///|
test "D3D12 affine-transformed DrawImage proof renders twice identically with exact probes" {
  let feature = d3d12_image_transform_fixture()
  let probe = @d3d12.d3d12_probe()
  if probe.status != @d3d12.SunD3D12Ready {
    println(
      "SKIP: MoUI D3D12 transformed DrawImage proof skipped: " +
      probe.status.label(),
    )
    return
  }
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
      fail(
        "D3D12 transformed DrawImage proof failed: " +
        d3d12_wb_proof_error_label(error),
      )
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
        "D3D12 transformed DrawImage repeat proof failed: " +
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
    fail("D3D12 transformed DrawImage pixel probe failed: " + mismatches[0])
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
    "MoUI D3D12 whitebox transformed DrawImage proof passed: fnv1a64=" +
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
