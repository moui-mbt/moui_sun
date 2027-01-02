///|
fn wb_pixel(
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
fn wb_rgb_near(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
  red~ : Int32,
  green~ : Int32,
  blue~ : Int32,
  tolerance~ : Int32,
) -> Bool {
  let (r, g, b, _a) = wb_pixel(pixels, width, x, y)
  (r - red).abs() <= tolerance &&
  (g - green).abs() <= tolerance &&
  (b - blue).abs() <= tolerance
}

///|
fn wb_proof_error_label(error : SunVulkanProofError) -> String {
  match error {
    SunVulkanProofNotReady(status) => status.label()
    SunVulkanProofUnsupportedCommands => "unsupported command subset"
    SunVulkanProofInvalidSize => "invalid proof size"
    SunVulkanProofDrawFailed => "offscreen draw failed"
  }
}

///|
fn wb_visual_commands() -> Array[@core.DrawCommand] {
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
  ]
}

///|
test "Vulkan probe reports a typed status and a parseable device record" {
  let probe = vulkan_probe()
  match probe.status {
    SunVulkanReady => {
      let report = match SunVulkanDeviceReport::parse(probe.info) {
        Some(report) => report
        None => fail("ready probe did not include a device report")
      }
      assert_true(report.device_name != "")
      assert_true(report.api_version != "")
      assert_true(report.device_type != "")
    }
    SunVulkanLoaderMissing =>
      println("SKIP: MoUI Vulkan whitebox skipped: Vulkan loader missing")
    SunVulkanNoPhysicalDevice =>
      println("SKIP: MoUI Vulkan whitebox skipped: no Vulkan physical device")
    SunVulkanUnsupported =>
      println(
        "SKIP: MoUI Vulkan whitebox skipped: no RGBA8 offscreen-capable Vulkan device",
      )
    SunVulkanInitFailed =>
      println(
        "SKIP: MoUI Vulkan whitebox skipped: Vulkan initialization failed",
      )
  }
}

///|
test "Vulkan command gate accepts the visual subset and rejects host-only commands" {
  let visual : Array[@core.DrawCommand] = wb_visual_commands()
  assert_true(vulkan_commands_supported(visual))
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
  assert_true(vulkan_commands_supported(shadow))
  let image : Array[@core.DrawCommand] = [
    DrawImage(
      @core.ImageRun::new(
        "missing.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
  ]
  assert_true(!vulkan_commands_supported(image))
}

///|
test "Vulkan gate accepts the shared rotated, skewed, and non-uniform FillRect fixture" {
  let fixtures = @proof.sun_gpu_proof_features().filter(feature => {
    feature.id == "affine_rotation_skew_rect"
  })
  assert_eq(fixtures.length(), 1)
  assert_eq(fixtures[0].probes.length(), 11)
  assert_true(vulkan_commands_supported(fixtures[0].commands))
}

///|
test "Vulkan offscreen proof paints rect, rounded rect, and gradient deterministically" {
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    println("SKIP: MoUI Vulkan proof skipped: " + probe.status.label())
    return
  }
  let width = 32
  let height = 32
  let commands = wb_visual_commands()
  let clear = @core.Color::white()
  let first = match vulkan_proof_pixels(width~, height~, commands~, clear~) {
    Ok(pixels) => pixels
    Err(error) => fail("Vulkan proof failed: " + wb_proof_error_label(error))
  }
  let second = match vulkan_proof_pixels(width~, height~, commands~, clear~) {
    Ok(pixels) => pixels
    Err(_) => fail("Vulkan repeat proof failed")
  }
  assert_eq(first.length(), width * height * 4)
  assert_true(
    wb_rgb_near(first, width, 0, 0, red=255, green=255, blue=255, tolerance=2),
  )
  assert_true(
    wb_rgb_near(first, width, 6, 6, red=255, green=0, blue=0, tolerance=8),
  )
  assert_true(
    wb_rgb_near(first, width, 16, 6, red=0, green=0, blue=255, tolerance=8),
  )
  assert_true(
    wb_rgb_near(first, width, 3, 15, red=255, green=0, blue=0, tolerance=24),
  )
  assert_true(
    wb_rgb_near(first, width, 29, 15, red=0, green=0, blue=255, tolerance=24),
  )
  assert_eq(vulkan_fnv1a64(first), vulkan_fnv1a64(second))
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
    "MoUI Vulkan whitebox proof passed: fnv1a64=" +
    vulkan_fnv1a64(first).to_string(),
  )
}

///|
fn wb_feature_probe_mismatches(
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
fn wb_texture_proof(
  fixture : @proof.SunGpuTextureProofFixture,
) -> Result[Bytes, SunVulkanProofError] {
  vulkan_texture_proof_pixels(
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
test "Vulkan gate audit accepts every shared proof fixture command family" {
  for feature in @proof.sun_gpu_proof_features() {
    assert_true(vulkan_commands_supported(feature.commands), msg=feature.id)
  }
  let texture = @proof.sun_gpu_texture_proof_fixture()
  assert_true(vulkan_commands_supported(texture.commands))
  let image : Array[@core.DrawCommand] = [
    DrawImage(
      @core.ImageRun::new(
        "missing.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
  ]
  assert_true(!vulkan_commands_supported(image))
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
      !vulkan_commands_supported([FillRoundedRectBrush(rounded, brush)]),
    )
    assert_true(
      !vulkan_commands_supported([StrokeRoundedRectBrush(rounded, brush, 2.0)]),
    )
  }
}

///|
test "Vulkan shared fixtures paint strokes, rectangular clip, transform, opacity, and texture deterministically" {
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    println(
      "SKIP: MoUI Vulkan whitebox shared proof skipped: " + probe.status.label(),
    )
    return
  }
  for feature in @proof.sun_gpu_proof_features() {
    assert_true(vulkan_commands_supported(feature.commands), msg=feature.id)
    let first = match
      vulkan_proof_pixels(
        width=feature.width,
        height=feature.height,
        commands=feature.commands,
        clear=feature.clear,
      ) {
      Ok(pixels) => pixels
      Err(error) =>
        fail(feature.id + " proof failed: " + wb_proof_error_label(error))
    }
    let second = match
      vulkan_proof_pixels(
        width=feature.width,
        height=feature.height,
        commands=feature.commands,
        clear=feature.clear,
      ) {
      Ok(pixels) => pixels
      Err(error) =>
        fail(
          feature.id + " repeat proof failed: " + wb_proof_error_label(error),
        )
    }
    let mismatches = wb_feature_probe_mismatches(feature, first)
    if mismatches.length() > 0 {
      fail(feature.id + " pixel probe failed: " + mismatches[0])
    }
    assert_eq(first.length(), feature.width * feature.height * 4)
    assert_eq(first.length(), second.length())
    for index in 0..<first.length() {
      assert_eq(first[index], second[index])
    }
    let first_hash = vulkan_fnv1a64(first)
    assert_eq(first_hash, vulkan_fnv1a64(second))
    let painted = @proof.sun_gpu_proof_non_clear_pixel_count(
      first,
      feature.clear,
    )
    assert_true(painted > 0, msg=feature.id)
    println(
      "MoUI Vulkan whitebox feature passed: id=" +
      feature.id +
      " fnv1a64=" +
      first_hash.to_string() +
      " non_clear=" +
      painted.to_string(),
    )
  }
  let fixture = @proof.sun_gpu_texture_proof_fixture()
  assert_true(vulkan_commands_supported(fixture.commands))
  let first = match wb_texture_proof(fixture) {
    Ok(pixels) => pixels
    Err(error) => fail("texture proof failed: " + wb_proof_error_label(error))
  }
  let second = match wb_texture_proof(fixture) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("texture repeat proof failed: " + wb_proof_error_label(error))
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
  let first_hash = vulkan_fnv1a64(first)
  assert_eq(first_hash, vulkan_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, fixture.clear)
  assert_true(painted > 0)
  println(
    "MoUI Vulkan whitebox texture proof passed: fnv1a64=" +
    first_hash.to_string() +
    " non_clear=" +
    painted.to_string(),
  )
}

///|
test "Vulkan texture proof rejects unsupported commands and invalid texture sizes before device work" {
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
    vulkan_texture_proof_pixels(
      width=fixture.width,
      height=fixture.height,
      commands=image,
      clear=fixture.clear,
      texture=fixture.texture,
      texture_width=fixture.texture_width,
      texture_height=fixture.texture_height,
    ) {
    Err(SunVulkanProofUnsupportedCommands) => ()
    Err(_) => fail("unsupported command must fail the gate before device work")
    Ok(_) => fail("unsupported command must not be accepted by Vulkan")
  }
  match
    vulkan_texture_proof_pixels(
      width=fixture.width,
      height=fixture.height,
      commands=fixture.commands,
      clear=fixture.clear,
      texture=fixture.texture,
      texture_width=0,
      texture_height=fixture.texture_height,
    ) {
    Err(SunVulkanProofInvalidSize) => ()
    Err(_) => fail("zero texture width must return InvalidSize")
    Ok(_) => fail("invalid texture size must not render")
  }
}

///|
fn wb_blur_rect(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
) -> @core.Rect {
  @core.Rect::new(x~, y~, width~, height~)
}

///|
fn wb_blur_fill(
  x : Double,
  y : Double,
  width : Double,
  height : Double,
  red : Double,
  green : Double,
  blue : Double,
) -> @core.DrawCommand {
  FillRect(
    wb_blur_rect(x, y, width, height),
    @core.Color::rgba(r=red, g=green, b=blue),
  )
}

///|
test "Vulkan public gate accepts balanced and nested blur over the visual subset" {
  let single : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    PushFilter(@core.FilterEffect::Blur(8.0)),
    wb_blur_fill(16.0, 16.0, 64.0, 64.0, 1.0, 0.0, 0.0),
    PopFilter,
  ]
  assert_true(vulkan_commands_supported(single))
  let nested : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    PushFilter(@core.FilterEffect::Blur(8.0)),
    wb_blur_fill(16.0, 16.0, 64.0, 64.0, 1.0, 0.0, 0.0),
    PushFilter(@core.FilterEffect::Blur(4.0)),
    wb_blur_fill(96.0, 16.0, 64.0, 64.0, 0.0, 1.0, 0.0),
    PopFilter,
    PopFilter,
  ]
  assert_true(vulkan_commands_supported(nested))
  // The shared blur fixture is the public proof scene.
  let fixture = @proof.sun_gpu_blur_proof_fixture()
  assert_eq(fixture.id, "push_filter_blur")
  assert_true(vulkan_commands_supported(fixture.commands))
}

///|
test "Vulkan public gate rejects non-blur filters, unbalanced scopes, and other offscreen scopes" {
  let rect = wb_blur_rect(16.0, 16.0, 32.0, 32.0)
  for
    filter in [
      @core.FilterEffect::Saturate(0.5),
      @core.FilterEffect::Brightness(1.2),
      @core.FilterEffect::Contrast(1.2),
      @core.FilterEffect::ColorMatrix([1.0, 0.0, 0.0, 0.0]),
    ] {
    assert_true(
      !vulkan_commands_supported([
        PushFilter(filter),
        FillRect(rect, @core.Color::white()),
        PopFilter,
      ]),
    )
  }
  // Unbalanced in both directions, and a blur group around a rejected child.
  assert_true(
    !vulkan_commands_supported([
      PushFilter(@core.FilterEffect::Blur(4.0)),
      FillRect(rect, @core.Color::white()),
    ]),
  )
  assert_true(!vulkan_commands_supported([PopFilter]))
  assert_true(
    !vulkan_commands_supported([
      PushFilter(@core.FilterEffect::Blur(4.0)),
      DrawImage(@core.ImageRun::new("missing.png", rect)),
      PopFilter,
    ]),
  )
  // Layers, retained layers, rounded/path clips, paths, shader effects and
  // text stay rejected even inside or beside a blur scope.
  let layer : Array[@core.DrawCommand] = [
    PushLayer(@core.LayerSpec::new(mask=@core.LayerMask::NoMask)),
    FillRect(rect, @core.Color::white()),
    PopLayer,
  ]
  assert_true(!vulkan_commands_supported(layer))
  let retained : Array[@core.DrawCommand] = [
    BeginRetainedLayer(
      @core.RetainedLayerSpec::new(key="layer", frame=rect, content_revision=0),
    ),
    EndRetainedLayer("layer"),
  ]
  assert_true(!vulkan_commands_supported(retained))
  assert_true(
    !vulkan_commands_supported([
      PushRoundedClip(@core.RoundedRect::new(rect~, radius=4.0)),
      FillRect(rect, @core.Color::white()),
      PopRoundedClip,
    ]),
  )
  assert_true(
    !vulkan_commands_supported([
      PushPathClip(
        @core.PathSpec::new(
          verbs=[
            @core.MoveTo(@core.Point::new(x=0.0, y=0.0)),
            @core.LineTo(@core.Point::new(x=32.0, y=0.0)),
            @core.LineTo(@core.Point::new(x=32.0, y=32.0)),
            @core.Close,
          ],
          fill=None,
        ),
      ),
      FillRect(rect, @core.Color::white()),
      PopPathClip,
    ]),
  )
  assert_true(
    !vulkan_commands_supported([
      PushFilter(@core.FilterEffect::Blur(4.0)),
      DrawPath(
        @core.PathSpec::new(
          verbs=[
            @core.MoveTo(@core.Point::new(x=0.0, y=0.0)),
            @core.LineTo(@core.Point::new(x=32.0, y=0.0)),
            @core.LineTo(@core.Point::new(x=32.0, y=32.0)),
            @core.Close,
          ],
          fill=None,
        ),
      ),
      PopFilter,
    ]),
  )
  assert_true(
    !vulkan_commands_supported([
      DrawShaderEffect(@core.ShaderEffectSpec::new(name="glow", frame=rect)),
    ]),
  )
  assert_true(
    !vulkan_commands_supported([
      DrawText(
        @core.TextRun::new(
          text="hi",
          frame=rect,
          font=@core.FontSpec::new(size=16.0),
          color=@core.Color::black(),
        ),
      ),
    ]),
  )
  // A stop-gradient brush inside a blur scope is still rejected.
  let rounded = @core.RoundedRect::new(rect~, radius=0.0)
  let stops = [
    @core.GradientStop::new(
      color=@core.Color::rgba(r=1.0, g=0.0, b=0.0),
      at=0.0,
    ),
    @core.GradientStop::new(
      color=@core.Color::rgba(r=0.0, g=0.0, b=1.0),
      at=1.0,
    ),
  ]
  assert_true(
    !vulkan_commands_supported([
      PushFilter(@core.FilterEffect::Blur(4.0)),
      FillRoundedRectBrush(
        rounded,
        @core.Brush::linear_stops(
          start=@core.Point::new(x=0.0, y=0.0),
          end=@core.Point::new(x=32.0, y=0.0),
          stops~,
        ),
      ),
      PopFilter,
    ]),
  )
}

///|
test "Vulkan public blur proof renders deterministically with spill outside the child bounds" {
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    println("SKIP: MoUI Vulkan blur proof skipped: " + probe.status.label())
    return
  }
  let fixture = @proof.sun_gpu_blur_proof_fixture()
  let first = match
    vulkan_proof_pixels(
      width=fixture.width,
      height=fixture.height,
      commands=fixture.commands,
      clear=fixture.clear,
    ) {
    Ok(pixels) => pixels
    Err(error) => fail("blur proof failed: " + wb_proof_error_label(error))
  }
  let second = match
    vulkan_proof_pixels(
      width=fixture.width,
      height=fixture.height,
      commands=fixture.commands,
      clear=fixture.clear,
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("blur repeat proof failed: " + wb_proof_error_label(error))
  }
  assert_eq(first.length(), fixture.width * fixture.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  assert_eq(vulkan_fnv1a64(first), vulkan_fnv1a64(second))
  let mismatches = wb_feature_probe_mismatches(fixture, first)
  if mismatches.length() > 0 {
    fail("blur pixel probe failed: " + mismatches[0])
  }
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, fixture.clear)
  assert_true(painted > 0, msg="blur proof painted nothing")
  // The clear colour (0.95, 0.95, 0.96) rounds to 242,242,245 on readback,
  // so an exact-match count would flag every pixel. Count pixels that differ
  // from clear by more than the clear rounding instead: the cards, shadows
  // and blur spill must still paint a positive, sub-surface number.
  let mut tolerant_painted = 0
  for index in 0..<(first.length() / 4) {
    let offset = index * 4
    if (first[offset].to_int() - 242).abs() > 8 ||
      (first[offset + 1].to_int() - 242).abs() > 8 ||
      (first[offset + 2].to_int() - 245).abs() > 8 {
      tolerant_painted = tolerant_painted + 1
    }
  }
  assert_true(
    tolerant_painted > 0,
    msg="blur proof painted no tolerant non-clear pixels",
  )
  assert_true(
    tolerant_painted < first.length() / 4,
    msg="blur proof painted every pixel beyond clear tolerance",
  )
  // Spill: the pixel just above the first strip (y=278, strip top y=280)
  // must be tinted by the blur, while a pixel well above it stays clear.
  let (spill_r, spill_g, spill_b, _) = wb_pixel(first, fixture.width, 135, 278)
  assert_true(
    spill_b > spill_r && spill_b > 200 && spill_r < 240,
    msg="expected blur spill above strip, got rgba(" +
      spill_r.to_string() +
      ", " +
      spill_g.to_string() +
      ", " +
      spill_b.to_string() +
      ")",
  )
  let (clear_r, clear_g, clear_b, _) = wb_pixel(first, fixture.width, 135, 268)
  assert_true(
    (clear_r - 242).abs() <= 12 &&
    (clear_g - 242).abs() <= 12 &&
    (clear_b - 245).abs() <= 12,
    msg="expected clear pixel above blur reach, got rgba(" +
      clear_r.to_string() +
      ", " +
      clear_g.to_string() +
      ", " +
      clear_b.to_string() +
      ")",
  )
  println(
    "MoUI Vulkan blur proof passed: fnv1a64=" +
    vulkan_fnv1a64(first).to_string() +
    " non_clear=" +
    painted.to_string(),
  )
}

///|
test "Vulkan public nested blur proof renders deterministically" {
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    println(
      "SKIP: MoUI Vulkan nested blur proof skipped: " + probe.status.label(),
    )
    return
  }
  let commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::rgba(r=0.9, g=0.9, b=0.9)),
    PushFilter(@core.FilterEffect::Blur(8.0)),
    wb_blur_fill(16.0, 16.0, 64.0, 64.0, 1.0, 0.0, 0.0),
    PushFilter(@core.FilterEffect::Blur(4.0)),
    wb_blur_fill(96.0, 16.0, 64.0, 64.0, 0.0, 1.0, 0.0),
    PopFilter,
    PopFilter,
  ]
  let first = match
    vulkan_proof_pixels(
      width=256,
      height=256,
      commands~,
      clear=@core.Color::rgba(r=0.9, g=0.9, b=0.9),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("nested blur proof failed: " + wb_proof_error_label(error))
  }
  let second = match
    vulkan_proof_pixels(
      width=256,
      height=256,
      commands~,
      clear=@core.Color::rgba(r=0.9, g=0.9, b=0.9),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("nested blur repeat proof failed: " + wb_proof_error_label(error))
  }
  assert_eq(vulkan_fnv1a64(first), vulkan_fnv1a64(second))
  assert_true(
    @proof.sun_gpu_proof_non_clear_pixel_count(
      first,
      @core.Color::rgba(r=0.9, g=0.9, b=0.9),
    ) >
    0,
  )
  // The inner green rect survives inside the outer blur; the outer red rect
  // centre stays red-ish.
  let (inner_r, inner_g, inner_b, _) = wb_pixel(first, 256, 128, 48)
  assert_true(
    inner_g > inner_r && inner_g > inner_b,
    msg="expected green inner blur, got rgba(" +
      inner_r.to_string() +
      ", " +
      inner_g.to_string() +
      ", " +
      inner_b.to_string() +
      ")",
  )
  let (outer_r, outer_g, outer_b, _) = wb_pixel(first, 256, 48, 48)
  assert_true(
    outer_r > outer_g && outer_r > outer_b,
    msg="expected red outer blur, got rgba(" +
      outer_r.to_string() +
      ", " +
      outer_g.to_string() +
      ", " +
      outer_b.to_string() +
      ")",
  )
  println(
    "MoUI Vulkan nested blur proof passed: fnv1a64=" +
    vulkan_fnv1a64(first).to_string(),
  )
}
