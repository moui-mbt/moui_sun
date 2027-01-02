///|
test "shared GPU proof contract covers every supported visual command family" {
  let features = sun_gpu_proof_features()
  assert_eq(features.length(), 18)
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
  assert_true(ids.contains("affine_rotation_skew_rect"))
  assert_true(ids.contains("opacity_nested"))
  assert_true(ids.contains("nested_opacity_transform"))
  assert_true(ids.contains("shadow"))
  assert_true(ids.contains("affine_rotation_skew_rounded_stroke_shadow"))
  for feature in features {
    assert_true(feature.commands.length() > 0)
    assert_true(feature.probes.length() > 0)
    if feature.id == "affine_rotation_skew_rounded_stroke_shadow" {
      assert_eq(feature.width, 128)
      assert_eq(feature.height, 128)
    } else {
      assert_eq(feature.width, 64)
      assert_eq(feature.height, 64)
    }
  }
}

///|
test "affine rotation skew proof pins exact axis-aligned FillRect geometry" {
  let fixtures = sun_gpu_proof_features().filter(feature => {
    feature.id == "affine_rotation_skew_rect"
  })
  assert_eq(fixtures.length(), 1)
  let feature = fixtures[0]
  assert_eq(feature.width, 64)
  assert_eq(feature.height, 64)
  assert_eq(feature.clear, @core.Color::white())
  assert_eq(feature.commands.length(), 11)
  assert_eq(feature.probes.length(), 11)

  match feature.commands[1] {
    PushTransform(transform) => {
      assert_eq(transform.a, 0.8)
      assert_eq(transform.b, 0.6)
      assert_eq(transform.c, -0.6)
      assert_eq(transform.d, 0.8)
      assert_eq(transform.tx, 20.0)
      assert_eq(transform.ty, 8.0)
    }
    _ => fail("second command must push the rigid rotation")
  }
  match feature.commands[2] {
    FillRect(rect, color) => {
      assert_eq(rect.origin.x, 0.0)
      assert_eq(rect.origin.y, 0.0)
      assert_eq(rect.size.width, 20.0)
      assert_eq(rect.size.height, 10.0)
      assert_eq(color, @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0))
    }
    _ => fail("third command must fill the rotated red rect")
  }
  match feature.commands[4] {
    PushTransform(transform) => {
      assert_eq(transform.a, 1.0)
      assert_eq(transform.b, 0.5)
      assert_eq(transform.c, 0.0)
      assert_eq(transform.d, 1.0)
      assert_eq(transform.tx, 4.0)
      assert_eq(transform.ty, 40.0)
    }
    _ => fail("fifth command must push the skew")
  }
  match feature.commands[5] {
    FillRect(rect, color) => {
      assert_eq(rect.origin.x, 0.0)
      assert_eq(rect.origin.y, 0.0)
      assert_eq(rect.size.width, 16.0)
      assert_eq(rect.size.height, 6.0)
      assert_eq(color, @core.Color::rgba(r=0.0, g=1.0, b=0.0, a=1.0))
    }
    _ => fail("sixth command must fill the skewed green rect")
  }
  match feature.commands[7] {
    PushTransform(transform) => {
      assert_eq(transform.a, 2.0)
      assert_eq(transform.b, 0.0)
      assert_eq(transform.c, 0.0)
      assert_eq(transform.d, 3.0)
      assert_eq(transform.tx, 40.0)
      assert_eq(transform.ty, 4.0)
    }
    _ => fail("eighth command must push the non-uniform scale")
  }
  match feature.commands[8] {
    FillRect(rect, color) => {
      assert_eq(rect.origin.x, 0.0)
      assert_eq(rect.origin.y, 0.0)
      assert_eq(rect.size.width, 6.0)
      assert_eq(rect.size.height, 4.0)
      assert_eq(color, @core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0))
    }
    _ => fail("ninth command must fill the scaled blue rect")
  }
  match feature.commands[10] {
    FillRect(rect, color) => {
      assert_eq(rect.origin.x, 56.0)
      assert_eq(rect.origin.y, 40.0)
      assert_eq(rect.size.width, 4.0)
      assert_eq(rect.size.height, 4.0)
      assert_eq(color, @core.Color::rgba(r=0.0, g=1.0, b=0.0, a=1.0))
    }
    _ => fail("final command must fill the restored green rect")
  }

  let transform_count = feature.commands
    .filter(command => command is PushTransform(_))
    .length()
  let pop_count = feature.commands
    .filter(command => command is PopTransform)
    .length()
  let fill_rect_count = feature.commands
    .filter(command => command is FillRect(_, _))
    .length()
  assert_eq(transform_count, 3)
  assert_eq(pop_count, 3)
  assert_eq(fill_rect_count, 4)

  let labels = feature.probes.map(probe => probe.label)
  for
    label in [
      "rotation centre red", "rotation second red", "rotation bounding-box corner clear",
      "rotation outside clear", "skew centre green", "skew untransformed corner clear",
      "skew outside clear", "nonuniform scale blue discriminator", "nonuniform scale blue",
      "nonuniform scale outside clear", "popped transform restore green",
    ] {
    assert_true(labels.contains(label))
  }

  let probes = feature.probes
  let expected = [
    (25, 18, 255, 0, 0),
    (29, 21, 255, 0, 0),
    (15, 9, 255, 255, 255),
    (30, 10, 255, 255, 255),
    (12, 47, 0, 255, 0),
    (18, 41, 255, 255, 255),
    (24, 48, 255, 255, 255),
    (46, 14, 0, 0, 255),
    (43, 6, 0, 0, 255),
    (54, 10, 255, 255, 255),
    (58, 42, 0, 255, 0),
  ]
  assert_eq(probes.length(), expected.length())
  for index, (x, y, red, green, blue) in expected {
    let probe = probes[index]
    assert_eq(probe.x, x)
    assert_eq(probe.y, y)
    assert_eq(probe.red, red)
    assert_eq(probe.green, green)
    assert_eq(probe.blue, blue)
    assert_eq(probe.alpha, 255)
    assert_eq(probe.tolerance, 8)
  }
}

///|
test "affine rounded stroke shadow fixture pins matrices and derived probes" {
  let features = sun_gpu_proof_features()
  let mut found : SunGpuProofFeature? = None
  for feature in features {
    if feature.id == "affine_rotation_skew_rounded_stroke_shadow" {
      found = Some(feature)
    }
  }
  let fixture = match found {
    Some(feature) => feature
    None => fail("affine rounded/stroke/shadow fixture must be present")
  }
  assert_eq(fixture.width, 128)
  assert_eq(fixture.height, 128)
  assert_eq(fixture.commands.length(), 11)
  assert_eq(fixture.probes.length(), 14)
  match fixture.commands[0] {
    @core.Clear(_) => ()
    _ => fail("fixture must clear before transformed cases")
  }
  match fixture.commands[1] {
    @core.PushTransform(transform) => {
      assert_eq(transform.a, 3.0 / 5.0)
      assert_eq(transform.b, 4.0 / 5.0)
      assert_eq(transform.c, -4.0 / 5.0)
      assert_eq(transform.d, 3.0 / 5.0)
      assert_eq(transform.tx, 40.0)
      assert_eq(transform.ty, 8.0)
    }
    _ => fail("rotation case must start with PushTransform")
  }
  match fixture.commands[2] {
    @core.FillRoundedRect(rounded, _) => {
      assert_eq(rounded.rect.size.width, 40.0)
      assert_eq(rounded.rect.size.height, 40.0)
      assert_eq(rounded.radius, 10.0)
    }
    _ => fail("rotation case must paint FillRoundedRect")
  }
  match fixture.commands[3] {
    @core.PopTransform => ()
    _ => fail("rotation case must end with PopTransform")
  }
  match fixture.commands[4] {
    @core.PushTransform(transform) => {
      assert_eq(transform.a, 1.0)
      assert_eq(transform.b, 0.0)
      assert_eq(transform.c, 1.0 / 2.0)
      assert_eq(transform.d, 1.0)
      assert_eq(transform.tx, 63.5)
      assert_eq(transform.ty, 59.5)
    }
    _ => fail("skew case must start with PushTransform")
  }
  match fixture.commands[5] {
    @core.StrokeRoundedRect(stroked, _, width) => {
      assert_eq(stroked.rect.size.width, 24.0)
      assert_eq(stroked.rect.size.height, 36.0)
      assert_eq(stroked.radius, 6.0)
      assert_eq(width, 4.0)
    }
    _ => fail("skew case must paint StrokeRoundedRect")
  }
  match fixture.commands[6] {
    @core.PopTransform => ()
    _ => fail("skew case must end with PopTransform")
  }
  match fixture.commands[7] {
    @core.PushTransform(transform) => {
      assert_eq(transform.a, 2.0)
      assert_eq(transform.b, 0.0)
      assert_eq(transform.c, 0.0)
      assert_eq(transform.d, 1.0 / 2.0)
      assert_eq(transform.tx, 8.5)
      assert_eq(transform.ty, 94.25)
    }
    _ => fail("non-uniform scale case must start with PushTransform")
  }
  match fixture.commands[8] {
    @core.DrawShadow(shadow) => {
      assert_eq(shadow.rect.rect.size.width, 16.0)
      assert_eq(shadow.rect.rect.size.height, 24.0)
      assert_eq(shadow.rect.radius, 4.0)
      assert_eq(shadow.blur_radius, 2.0)
      assert_eq(shadow.spread, 1.0)
    }
    _ => fail("scale case must paint DrawShadow")
  }
  match fixture.commands[9] {
    @core.PopTransform => ()
    _ => fail("scale case must end with PopTransform")
  }
  match fixture.commands[10] {
    @core.FillRect(rect, _) => {
      assert_eq((rect.origin.x, rect.origin.y), (104.0, 4.0))
      assert_eq((rect.size.width, rect.size.height), (16.0, 12.0))
    }
    _ => fail("fixture must finish with untransformed FillRect restore")
  }
  let positions = fixture.probes.map(probe => (probe.x, probe.y))
  assert_eq(positions, [
    (36, 32),
    (39, 11),
    (62, 10),
    (4, 20),
    (76, 61),
    (84, 77),
    (64, 94),
    (120, 52),
    (25, 100),
    (41, 100),
    (44, 100),
    (52, 100),
    (60, 100),
    (108, 8),
  ])
  assert_eq((fixture.probes[0].red, fixture.probes[0].green), (255, 0))
  assert_eq((fixture.probes[4].green, fixture.probes[4].red), (255, 0))
  assert_eq(fixture.probes[8].red, 140)
  assert_eq(fixture.probes[9].red, 220)
  assert_eq(fixture.probes[10].red, 241)
  assert_eq((fixture.probes[13].blue, fixture.probes[13].red), (255, 0))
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
test "bounded image detection preserves one or two runs in command order" {
  let one = [
    @core.DrawImage(
      @core.ImageRun::new(
        "a.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
  ]
  match sun_gpu_bounded_image_frame(one) {
    Some(frame) => {
      assert_eq(frame.runs().length(), 1)
      assert_eq(frame.runs()[0].source, "a.png")
    }
    None => fail("one DrawImage run must be accepted")
  }
  let two = one +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "b.png",
          @core.Rect::new(x=4.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  match sun_gpu_bounded_image_frame(two) {
    Some(frame) => {
      assert_eq(frame.runs().length(), 2)
      assert_eq(frame.runs()[0].source, "a.png")
      assert_eq(frame.runs()[1].source, "b.png")
    }
    None => fail("two DrawImage runs must be accepted in command order")
  }
  assert_eq(sun_gpu_bounded_image_frame([]), None)
  let three = two +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "c.png",
          @core.Rect::new(x=8.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  assert_eq(sun_gpu_bounded_image_frame(three), None)
}

///|
test "second image proof PNG decodes to distinct red/blue columns" {
  let data = @base64.decode(
    sun_gpu_proof_second_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => fail("second DrawImage proof PNG base64 must decode")
  }
  match sun_gpu_decode_image_bytes(data) {
    Some(decoded) => {
      assert_eq(decoded.width, 4)
      assert_eq(decoded.height, 4)
      assert_eq(decoded.pixels.length(), 64)
      for row in 0..<4 {
        for column in 0..<4 {
          let index = (row * 4 + column) * 4
          let (red, green, blue, alpha) = (
            decoded.pixels[index].to_int(),
            decoded.pixels[index + 1].to_int(),
            decoded.pixels[index + 2].to_int(),
            decoded.pixels[index + 3].to_int(),
          )
          if column < 2 {
            assert_eq((red, green, blue, alpha), (255, 0, 0, 255))
          } else {
            assert_eq((red, green, blue, alpha), (0, 0, 255, 255))
          }
        }
      }
    }
    None => fail("second DrawImage proof PNG must decode to RGBA8")
  }
}

///|
test "two-image proof fixture carries ordered runs, probes, and slot counters" {
  let fixture = sun_gpu_two_image_proof_fixture()
  assert_eq(fixture.width, 64)
  assert_eq(fixture.height, 64)
  assert_eq(fixture.image_count, 2)
  assert_eq(fixture.slot_count, 2)
  assert_eq(fixture.probes.length(), 6)
  let runs = match sun_gpu_bounded_image_frame(fixture.commands) {
    Some(frame) => frame.runs()
    None => fail("two-image fixture must yield a bounded image frame")
  }
  assert_eq(runs.length(), 2)
  assert_eq(runs[0].source, "quadrants.png")
  assert_eq(runs[1].source, "red_blue.png")
  let labels = fixture.probes.map(probe => probe.label)
  assert_true(labels.contains("second texture red over first yellow"))
  assert_true(labels.contains("second texture blue over white"))
  assert_true(labels.contains("clip hides lower second draw"))
  assert_true(labels.contains("outside both images clear"))
}

///|
test "image transform fixture verifies its exact affine map and quadrant probes" {
  let fixture = sun_gpu_image_transform_proof_fixture()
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
