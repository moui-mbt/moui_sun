///|
fn gles_wb_pixel(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
) -> (Int32, Int32, Int32, Int32) {
  let index = (y * width + x) * 4
  (
    pixels[index].to_int(),
    pixels[index + 1].to_int(),
    pixels[index + 2].to_int(),
    pixels[index + 3].to_int(),
  )
}

///|
fn gles_wb_rgb_near(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
  red~ : Int32,
  green~ : Int32,
  blue~ : Int32,
  tolerance~ : Int32,
) -> Bool {
  let (r, g, b, _a) = gles_wb_pixel(pixels, width, x, y)
  (r - red).abs() <= tolerance &&
  (g - green).abs() <= tolerance &&
  (b - blue).abs() <= tolerance
}

///|
fn gles_wb_proof_error_label(error : SunGlesProofError) -> String {
  match error {
    SunGlesProofNotReady(status) => status.label()
    SunGlesProofUnsupportedCommands => "unsupported command subset"
    SunGlesProofInvalidSize => "invalid proof size"
    SunGlesProofDrawFailed => "offscreen draw failed"
  }
}

///|
fn gles_wb_visual_commands() -> Array[@core.DrawCommand] {
  [
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    ),
    FillRoundedRect(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=12.0, y=2.0, width=8.0, height=8.0),
        radius=3.0,
      ),
      @core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
    ),
    FillRoundedRectBrush(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=2.0, y=12.0, width=28.0, height=12.0),
        radius=0.0,
      ),
      @core.Brush::linear_gradient(
        start=@core.Point::new(x=2.0, y=12.0),
        end=@core.Point::new(x=30.0, y=12.0),
        start_color=@core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
        end_color=@core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
      ),
    ),
    FillRoundedRectBrush(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=40.0, y=12.0, width=20.0, height=20.0),
        radius=0.0,
      ),
      @core.Brush::radial_gradient(
        center=@core.Point::new(x=50.0, y=22.0),
        radius=9.0,
        center_color=@core.Color::rgba(r=0.0, g=1.0, b=0.0, a=1.0),
        edge_color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=1.0),
      ),
    ),
  ]
}

///|
test "GLES probe reports a typed status and a parseable device record" {
  let probe = gles_probe()
  assert_true(probe.status.label() != "")
  match probe.status {
    SunGlesReady => {
      let report = match SunGlesDeviceReport::parse(probe.info) {
        Some(report) => report
        None => fail("ready probe did not include a device report")
      }
      assert_true(report.vendor != "")
      assert_true(report.renderer != "")
      assert_true(report.version != "")
      assert_eq(report.api, "GLES2")
    }
    SunGlesLoaderMissing =>
      println(
        "SKIP: MoUI GLES whitebox skipped: GLES loader missing" +
        gles_wb_detail(probe.info),
      )
    SunGlesNoDisplay =>
      println(
        "SKIP: MoUI GLES whitebox skipped: no EGL display" +
        gles_wb_detail(probe.info),
      )
    SunGlesNoDevice =>
      println(
        "SKIP: MoUI GLES whitebox skipped: no EGL device/config" +
        gles_wb_detail(probe.info),
      )
    SunGlesUnsupported =>
      println("SKIP: MoUI GLES whitebox skipped: " + probe.status.label())
    SunGlesInitFailed =>
      println(
        "SKIP: MoUI GLES whitebox skipped: GLES initialization failed" +
        gles_wb_detail(probe.info),
      )
  }
}

///|
fn gles_wb_detail(info : String) -> String {
  if info == "" {
    ""
  } else {
    ": " + info
  }
}

///|
test "GLES command gate accepts the visual subset and rejects host-only commands" {
  let visual : Array[@core.DrawCommand] = gles_wb_visual_commands()
  assert_true(gles_commands_supported(visual))
  let shadow : Array[@core.DrawCommand] = [
    DrawShadow(
      @core.ShadowSpec::new(
        rect=@core.RoundedRect::new(
          rect=@core.Rect::new(x=1.0, y=1.0, width=4.0, height=4.0),
        ),
        color=@core.Color::black(),
      ),
    ),
  ]
  assert_true(gles_commands_supported(shadow))
  let image : Array[@core.DrawCommand] = [
    DrawImage(
      @core.ImageRun::new(
        "missing.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
  ]
  assert_true(!gles_commands_supported(image))
  let rounded_clip : Array[@core.DrawCommand] = [
    PushRoundedClip(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=1.0, y=1.0, width=4.0, height=4.0),
      ),
    ),
    Clear(@core.Color::white()),
    PopRoundedClip,
  ]
  assert_true(!gles_commands_supported(rounded_clip))
  let layer : Array[@core.DrawCommand] = [
    PushLayer(@core.LayerSpec::new()),
    Clear(@core.Color::white()),
    PopLayer,
  ]
  assert_true(!gles_commands_supported(layer))
}

///|
test "GLES gate accepts the shared rotated, skewed, and non-uniform FillRect fixture" {
  let fixtures = @proof.sun_gpu_proof_features().filter(feature => {
    feature.id == "affine_rotation_skew_rect"
  })
  assert_eq(fixtures.length(), 1)
  assert_eq(fixtures[0].probes.length(), 11)
  assert_true(gles_commands_supported(fixtures[0].commands))
}

///|
test "GLES frame gate rejects platform views and overlays before drawing" {
  let visual_frame = @core.DrawFrame::new(
    commands=gles_wb_visual_commands(),
    damage=@core.DamageRegion::full("gles frame gate visual"),
    clear_color=@core.Color::white(),
  )
  assert_true(gles_frame_supported(visual_frame))
  let platform_frame = @core.DrawFrame::new(
    commands=[Clear(@core.Color::white())],
    platform_views=[
      @core.PlatformViewPlacement::new(
        id="webview-1",
        kind="webview",
        frame=@core.Rect::new(x=4.0, y=4.0, width=12.0, height=8.0),
      ),
    ],
    damage=@core.DamageRegion::full("gles frame gate platform view"),
    clear_color=@core.Color::white(),
  )
  assert_true(!gles_frame_supported(platform_frame))
  let overlay_frame = @core.DrawFrame::new(
    commands=[Clear(@core.Color::white())],
    overlay_bounds=Some(@core.Rect::new(x=0.0, y=0.0, width=16.0, height=8.0)),
    damage=@core.DamageRegion::full("gles frame gate overlay"),
    clear_color=@core.Color::white(),
  )
  assert_true(!gles_frame_supported(overlay_frame))
  let shadow_frame = @core.DrawFrame::new(
    commands=[
      DrawShadow(
        @core.ShadowSpec::new(
          rect=@core.RoundedRect::new(
            rect=@core.Rect::new(x=2.0, y=2.0, width=4.0, height=4.0),
          ),
          color=@core.Color::black(),
        ),
      ),
    ],
    damage=@core.DamageRegion::full("gles frame gate shadow"),
    clear_color=@core.Color::white(),
  )
  assert_true(gles_frame_supported(shadow_frame))
  let unsupported_frame = @core.DrawFrame::new(
    commands=[
      DrawPath(
        @core.PathSpec::new(
          verbs=[
            @core.MoveTo(@core.Point::new(x=0.0, y=0.0)),
            @core.LineTo(@core.Point::new(x=4.0, y=0.0)),
            @core.Close,
          ],
          fill=Some(@core.Brush::solid(@core.Color::black())),
        ),
      ),
    ],
    damage=@core.DamageRegion::full("gles frame gate unsupported"),
    clear_color=@core.Color::white(),
  )
  assert_true(!gles_frame_supported(unsupported_frame))
}

///|
test "GLES offscreen proof paints rect, rounded rect, linear and radial gradients deterministically" {
  let probe = gles_probe()
  if probe.status != SunGlesReady {
    println("SKIP: MoUI GLES proof skipped: " + probe.status.label())
    return
  }
  let width = 64
  let height = 32
  let commands = gles_wb_visual_commands()
  let clear = @core.Color::white()
  let first = match gles_proof_pixels(width~, height~, commands~, clear~) {
    Ok(pixels) => pixels
    Err(error) => fail("GLES proof failed: " + gles_wb_proof_error_label(error))
  }
  let second = match gles_proof_pixels(width~, height~, commands~, clear~) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("GLES repeat proof failed: " + gles_wb_proof_error_label(error))
  }
  assert_eq(first.length(), width * height * 4)
  assert_eq(second.length(), first.length())
  assert_true(
    gles_wb_rgb_near(
      first,
      width,
      0,
      0,
      red=255,
      green=255,
      blue=255,
      tolerance=2,
    ),
    msg="clear pixel",
  )
  assert_true(
    gles_wb_rgb_near(first, width, 6, 6, red=255, green=0, blue=0, tolerance=8),
    msg="axis-aligned red rect",
  )
  assert_true(
    gles_wb_rgb_near(
      first,
      width,
      12,
      2,
      red=255,
      green=255,
      blue=255,
      tolerance=12,
    ),
    msg="rounded rect clear corner",
  )
  assert_true(
    gles_wb_rgb_near(first, width, 16, 6, red=0, green=0, blue=255, tolerance=8),
    msg="rounded rect blue centre",
  )
  assert_true(
    gles_wb_rgb_near(
      first,
      width,
      3,
      15,
      red=255,
      green=0,
      blue=0,
      tolerance=24,
    ),
    msg="linear gradient red start",
  )
  assert_true(
    gles_wb_rgb_near(
      first,
      width,
      29,
      15,
      red=0,
      green=0,
      blue=255,
      tolerance=24,
    ),
    msg="linear gradient blue end",
  )
  assert_true(
    gles_wb_rgb_near(
      first,
      width,
      50,
      22,
      red=0,
      green=235,
      blue=0,
      tolerance=24,
    ),
    msg="radial gradient green centre",
  )
  assert_true(
    gles_wb_rgb_near(first, width, 59, 22, red=0, green=0, blue=0, tolerance=8),
    msg="radial gradient black edge",
  )
  assert_true(
    gles_wb_rgb_near(
      first,
      width,
      62,
      14,
      red=255,
      green=255,
      blue=255,
      tolerance=2,
    ),
    msg="outside radial rect remains clear",
  )
  let (r_left, _, b_left, _) = gles_wb_pixel(first, width, 3, 15)
  let (r_right, _, b_right, _) = gles_wb_pixel(first, width, 29, 15)
  assert_true(r_left > b_left, msg="linear gradient starts red")
  assert_true(b_right > r_right, msg="linear gradient ends blue")
  assert_eq(gles_fnv1a64(first), gles_fnv1a64(second))
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let mut painted = 0
  for index in 0..<(first.length() / 4) {
    let offset = index * 4
    if first[offset] != 255 ||
      first[offset + 1] != 255 ||
      first[offset + 2] != 255 ||
      first[offset + 3] != 255 {
      painted = painted + 1
    }
  }
  assert_true(painted > 0)
  println(
    "MoUI GLES whitebox proof passed: fnv1a64=" +
    gles_fnv1a64(first).to_string() +
    " non_clear=" +
    painted.to_string(),
  )
}

///|
fn gles_wb_feature_probe_mismatches(
  feature : @proof.SunGpuProofFeature,
  pixels : Bytes,
) -> Array[String] {
  @proof.sun_gpu_proof_pixel_mismatches(
    pixels,
    feature.width,
    feature.height,
    feature.probes,
  )
}

///|
fn gles_wb_texture_proof(
  fixture : @proof.SunGpuTextureProofFixture,
) -> Result[Bytes, SunGlesProofError] {
  gles_texture_proof_pixels(
    width=fixture.width,
    height=fixture.height,
    commands=fixture.commands,
    clear=fixture.clear,
    texture=fixture.texture,
    texture_width=fixture.texture_width,
    texture_height=fixture.texture_height,
    image_x=fixture.image_x,
    image_y=fixture.image_y,
    image_width=fixture.image_width,
    image_height=fixture.image_height,
    composite_x=fixture.composite_x,
    composite_y=fixture.composite_y,
    composite_width=fixture.composite_width,
    composite_height=fixture.composite_height,
    composite_opacity=fixture.composite_opacity,
    proof_clip=fixture.proof_clip,
  )
}

///|
test "GLES gate audit accepts every shared proof fixture command family" {
  for feature in @proof.sun_gpu_proof_features() {
    assert_true(gles_commands_supported(feature.commands), msg=feature.id)
  }
  let texture = @proof.sun_gpu_texture_proof_fixture()
  assert_true(gles_commands_supported(texture.commands))
  let image : Array[@core.DrawCommand] = [
    DrawImage(
      @core.ImageRun::new(
        "missing.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
  ]
  assert_true(!gles_commands_supported(image))
  let rounded = @core.RoundedRect::new(
    rect=@core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
    radius=4.0,
  )
  let stops = [
    @core.GradientStop::new(
      color=@core.Color::rgba(r=1.0, g=0.0, b=0.0),
      at=0.0,
    ),
    @core.GradientStop::new(
      color=@core.Color::rgba(r=0.0, g=0.0, b=1.0),
      at=0.5,
    ),
    @core.GradientStop::new(
      color=@core.Color::rgba(r=0.0, g=1.0, b=0.0),
      at=1.0,
    ),
  ]
  let stop_brushes = [
    @core.Brush::linear_stops(
      start=@core.Point::new(x=0.0, y=0.0),
      end=@core.Point::new(x=16.0, y=0.0),
      stops~,
    ),
    @core.Brush::radial_stops(
      center=@core.Point::new(x=8.0, y=8.0),
      radius=8.0,
      stops~,
    ),
    @core.Brush::conic(center=@core.Point::new(x=8.0, y=8.0), stops~),
  ]
  for brush in stop_brushes {
    assert_true(
      !gles_commands_supported([FillRoundedRectBrush(rounded, brush)]),
    )
    assert_true(
      !gles_commands_supported([StrokeRoundedRectBrush(rounded, brush, 2.0)]),
    )
  }
}

///|
test "GLES shared fixtures paint strokes, rectangular clip, transform, opacity, and texture deterministically" {
  let probe = gles_probe()
  if probe.status != SunGlesReady {
    println(
      "SKIP: MoUI GLES whitebox shared proof skipped: " + probe.status.label(),
    )
    return
  }
  for feature in @proof.sun_gpu_proof_features() {
    assert_true(gles_commands_supported(feature.commands), msg=feature.id)
    let first = match
      gles_proof_pixels(
        width=feature.width,
        height=feature.height,
        commands=feature.commands,
        clear=feature.clear,
      ) {
      Ok(pixels) => pixels
      Err(error) =>
        fail(feature.id + " proof failed: " + gles_wb_proof_error_label(error))
    }
    let second = match
      gles_proof_pixels(
        width=feature.width,
        height=feature.height,
        commands=feature.commands,
        clear=feature.clear,
      ) {
      Ok(pixels) => pixels
      Err(error) =>
        fail(
          feature.id +
          " repeat proof failed: " +
          gles_wb_proof_error_label(error),
        )
    }
    let mismatches = gles_wb_feature_probe_mismatches(feature, first)
    if mismatches.length() > 0 {
      fail(feature.id + " pixel probe failed: " + mismatches[0])
    }
    assert_eq(first.length(), feature.width * feature.height * 4)
    assert_eq(first.length(), second.length())
    for index in 0..<first.length() {
      assert_eq(first[index], second[index])
    }
    let first_hash = gles_fnv1a64(first)
    assert_eq(first_hash, gles_fnv1a64(second))
    let painted = @proof.sun_gpu_proof_non_clear_pixel_count(
      first,
      feature.clear,
    )
    assert_true(painted > 0, msg=feature.id)
    println(
      "MoUI GLES whitebox feature passed: id=" +
      feature.id +
      " fnv1a64=" +
      first_hash.to_string() +
      " non_clear=" +
      painted.to_string(),
    )
  }
  let fixture = @proof.sun_gpu_texture_proof_fixture()
  assert_true(gles_commands_supported(fixture.commands))
  let first = match gles_wb_texture_proof(fixture) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("texture proof failed: " + gles_wb_proof_error_label(error))
  }
  let second = match gles_wb_texture_proof(fixture) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("texture repeat proof failed: " + gles_wb_proof_error_label(error))
  }
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    first,
    fixture.width,
    fixture.height,
    fixture.probes,
  )
  if mismatches.length() > 0 {
    fail("texture pixel probe failed: " + mismatches[0])
  }
  assert_eq(first.length(), fixture.width * fixture.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let first_hash = gles_fnv1a64(first)
  assert_eq(first_hash, gles_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, fixture.clear)
  assert_true(painted > 0)
  println(
    "MoUI GLES whitebox texture proof passed: fnv1a64=" +
    first_hash.to_string() +
    " non_clear=" +
    painted.to_string(),
  )
}

///|
test "GLES texture proof rejects unsupported commands and invalid texture sizes before device work" {
  let fixture = @proof.sun_gpu_texture_proof_fixture()
  let image : Array[@core.DrawCommand] = [
    DrawImage(
      @core.ImageRun::new(
        "missing.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
  ]
  match
    gles_texture_proof_pixels(
      width=fixture.width,
      height=fixture.height,
      commands=image,
      clear=fixture.clear,
      texture=fixture.texture,
      texture_width=fixture.texture_width,
      texture_height=fixture.texture_height,
    ) {
    Err(SunGlesProofUnsupportedCommands) => ()
    Err(_) => fail("unsupported command must fail the gate before device work")
    Ok(_) => fail("unsupported command must not be accepted by GLES")
  }
  match
    gles_texture_proof_pixels(
      width=fixture.width,
      height=fixture.height,
      commands=fixture.commands,
      clear=fixture.clear,
      texture=fixture.texture,
      texture_width=fixture.texture_width,
      texture_height=0,
    ) {
    Err(SunGlesProofInvalidSize) => ()
    Err(_) => fail("zero texture height must return InvalidSize")
    Ok(_) => fail("invalid texture size must not render")
  }
}
