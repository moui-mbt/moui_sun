///|
test "shared GPU proof contract covers every supported visual command family" {
  let features = sun_gpu_proof_features()
  assert_eq(features.length(), 16)
  let ids = features.map(feature => feature.id)
  assert_true(ids.contains("fill_rect"))
  assert_true(ids.contains("fill_rounded_rect"))
  assert_true(ids.contains("fill_rounded_rect_brush_solid"))
  assert_true(ids.contains("fill_rounded_rect_brush_linear"))
  assert_true(ids.contains("fill_rounded_rect_brush_radial"))
  assert_true(ids.contains("stroke_rect"))
  assert_true(ids.contains("stroke_rounded_rect"))
  assert_true(ids.contains("stroke_rounded_rect_brush_solid"))
  assert_true(ids.contains("stroke_rounded_rect_brush_linear"))
  assert_true(ids.contains("stroke_rounded_rect_brush_radial"))
  assert_true(ids.contains("rect_clip"))
  assert_true(ids.contains("clip_under_transform"))
  assert_true(ids.contains("affine_transform"))
  assert_true(ids.contains("opacity_nested"))
  assert_true(ids.contains("nested_opacity_transform"))
  assert_true(ids.contains("shadow"))
  for feature in features {
    assert_true(feature.commands.length() > 0)
    assert_true(feature.probes.length() > 0)
    assert_eq(feature.width, 64)
    assert_eq(feature.height, 64)
  }
}

///|
test "shared texture pattern is a deterministic 4x4 RGBA8 quadrant map" {
  let fixture = sun_gpu_texture_proof_fixture()
  assert_eq(fixture.texture_width, 4)
  assert_eq(fixture.texture_height, 4)
  assert_eq(fixture.texture.length(), 64)
  assert_true(fixture.proof_clip)
  assert_eq(
    (
      fixture.texture[0].to_int(),
      fixture.texture[1].to_int(),
      fixture.texture[2].to_int(),
    ),
    (255, 0, 0),
  )
  assert_eq(
    (
      fixture.texture[12].to_int(),
      fixture.texture[13].to_int(),
      fixture.texture[14].to_int(),
    ),
    (0, 255, 0),
  )
  assert_eq(
    (
      fixture.texture[32].to_int(),
      fixture.texture[33].to_int(),
      fixture.texture[34].to_int(),
    ),
    (0, 0, 255),
  )
  assert_eq(
    (
      fixture.texture[44].to_int(),
      fixture.texture[45].to_int(),
      fixture.texture[46].to_int(),
    ),
    (255, 255, 0),
  )
}

///|
test "shared probe checker reports representative pixels and size mismatches" {
  let white = Bytes::from_array(Array::make(4 * 4 * 4, 255))
  assert_eq(
    sun_gpu_proof_pixel_mismatches(white, 4, 4, [
      sun_gpu_probe("white", 1, 1, 255, 255, 255),
    ]).length(),
    0,
  )
  let mismatches = sun_gpu_proof_pixel_mismatches(white, 4, 4, [
    sun_gpu_probe("red", 1, 1, 255, 0, 0),
  ])
  assert_eq(mismatches.length(), 1)
  assert_true(mismatches[0].contains("expected rgba(255, 0, 0, 255)"))
  assert_eq(sun_gpu_proof_pixel_mismatches(white, 8, 8, []).length(), 1)
}

///|
test "shared non-clear counter matches the clear color exactly" {
  let white = @core.Color::white()
  let blank = Bytes::from_array(Array::make(64, 255))
  assert_eq(sun_gpu_proof_non_clear_pixel_count(blank, white), 0)
  let mixed = Bytes::from_array([255, 255, 255, 255, 255, 0, 0, 255])
  assert_eq(sun_gpu_proof_non_clear_pixel_count(mixed, white), 1)
}

///|
test "the DrawImage proof PNG decodes to the shared texture pattern" {
  let data = @base64.decode(
    sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => fail("DrawImage proof PNG base64 must decode")
  }
  match sun_gpu_decode_image_bytes(data) {
    Some(decoded) => {
      assert_eq(decoded.width, 4)
      assert_eq(decoded.height, 4)
      assert_eq(decoded.pixels, sun_gpu_proof_texture_pattern())
    }
    None => fail("DrawImage proof PNG must decode to RGBA8")
  }
}

///|
test "single-image detection requires exactly one DrawImage run" {
  let feature = sun_gpu_image_proof_fixture()
  match sun_gpu_single_image_frame(feature.commands) {
    Some(run) => assert_eq(run.source, "texture.png")
    None => fail("the DrawImage fixture must yield exactly one run")
  }
  let two = [
    @core.DrawImage(
      @core.ImageRun::new(
        "a.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
    @core.DrawImage(
      @core.ImageRun::new(
        "b.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
  ]
  assert_eq(sun_gpu_single_image_frame(two), None)
  assert_eq(sun_gpu_single_image_frame([Clear(@core.Color::white())]), None)
}

///|
test "undecodable image bytes stay off the GPU path" {
  assert_eq(sun_gpu_decode_image_bytes(Bytes::from_array([1, 2, 3, 4])), None)
  assert_eq(sun_gpu_decode_image_bytes(Bytes::make(0, 0)), None)
}

///|
test "text proof fixture carries exactly one DrawText run" {
  let feature = sun_gpu_text_proof_fixture()
  assert_eq(feature.id, "draw_text_glyph_atlas")
  assert_eq(feature.width, 64)
  assert_eq(feature.height, 64)
  match sun_gpu_single_text_frame(feature.commands) {
    Some(run) => assert_eq(run.text, "i")
    None => fail("the text fixture must yield exactly one run")
  }
  let two = [
    @core.DrawText(
      @core.TextRun::new(
        text="a",
        frame=@core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        font=@core.FontSpec::new(size=12.0),
        color=@core.Color::black(),
      ),
    ),
    @core.DrawText(
      @core.TextRun::new(
        text="b",
        frame=@core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        font=@core.FontSpec::new(size=12.0),
        color=@core.Color::black(),
      ),
    ),
  ]
  assert_eq(sun_gpu_single_text_frame(two), None)
  assert_eq(sun_gpu_single_text_frame([Clear(@core.Color::white())]), None)
}
