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
