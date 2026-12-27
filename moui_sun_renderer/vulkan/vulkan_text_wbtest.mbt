///|
/// Synthetic coverage engine for the Vulkan text proof: one 6x8 alpha mask,
/// half covered, with the glyph placed at the run origin. The layout and
/// raster are fixed, so the proof pins wire placement, clip and opacity
/// against the native draw instead of against a host font.
fn vulkan_text_glyph_raster() -> @native_text.NativeRasterGlyph {
  let source : Array[Byte] = Array::make(6 * 8, b'\x00')
  for index in 0..<24 {
    source[index] = b'\xff'
  }
  @native_text.NativeRasterGlyph::new(
    width=6,
    height=8,
    bearing_x=0,
    bearing_y=-8,
    format=@native_text.NativeRasterGlyphFormat::AlphaMask,
    pixels=Bytes::from_array(source),
  )
}

///|
fn vulkan_text_layout() -> @native_text.NativeTextLayout {
  @native_text.NativeTextLayout::new(
    size=@core.Size::new(width=6.0, height=8.0),
    baseline=8.0,
    glyphs=[
      @native_text.NativeGlyphPlacement::new(
        key=@native_text.native_platform_glyph_key(
          cache_key="vulkan-text-glyph",
          payload=Bytes::make(0, 0),
        ),
        x=0.0,
      ),
    ],
  )
}

///|
fn vulkan_text_engine() -> @native_text.NativeTextEngine {
  @native_text.native_platform_text_engine(
    @native_text.NativePlatformTextProvider::new(
      id="vulkan-text",
      measure=_input => Some(vulkan_text_layout()),
      layout_run=(_run, _scale_factor) => Some(vulkan_text_layout()),
      raster_glyph=(_cache_key, _payload) => Some(vulkan_text_glyph_raster()),
    ),
  )
}

///|
test "Vulkan text gate accepts one run over the visual subset and rejects the rest" {
  let feature = @proof.sun_gpu_text_proof_fixture()
  assert_true(vulkan_text_commands_supported(feature.commands))
  assert_true(!vulkan_commands_supported(feature.commands))
  let frame = @core.DrawFrame::new(
    commands=feature.commands,
    damage=@core.DamageRegion::full("vulkan text proof"),
    clear_color=feature.clear,
  )
  assert_true(vulkan_text_frame_supported(frame))
  let two_runs = feature.commands +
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
  assert_true(!vulkan_text_commands_supported(two_runs))
  let with_image = feature.commands +
    [
      @core.DrawImage(
        @core.ImageRun::new(
          "texture.png",
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
      ),
    ]
  assert_true(!vulkan_text_commands_supported(with_image))
  let with_layer = feature.commands +
    [
      @core.PushLayer(@core.LayerSpec::new(mask=@core.LayerMask::NoMask)),
      @core.PopLayer,
    ]
  assert_true(!vulkan_text_commands_supported(with_layer))
}

///|
test "Vulkan text resolve lowers the fixture and rejects a noop engine" {
  let feature = @proof.sun_gpu_text_proof_fixture()
  match
    vulkan_resolve_text_frame(
      feature.commands,
      feature.width,
      feature.height,
      1.0,
      vulkan_text_engine(),
    ) {
    Ok(geometry) => {
      assert_true(geometry.lowered())
      assert_eq(geometry.atlas_width(), 1024)
      assert_eq(geometry.atlas_height(), 1024)
      assert_eq(geometry.atlas().length(), 1024 * 1024 * 4)
    }
    Err(error) =>
      fail("text fixture must lower: " + wb_proof_error_label(error))
  }
  match
    vulkan_resolve_text_frame(
      feature.commands,
      feature.width,
      feature.height,
      1.0,
      @native_text.native_noop_text_engine(),
    ) {
    Err(SunVulkanProofUnsupportedCommands) => ()
    _ => fail("a noop engine must not lower a text frame")
  }
}

///|
test "Vulkan text proof honors clip scissor and vertex opacity" {
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    println(
      "SKIP: MoUI Vulkan text clip proof skipped: " + probe.status.label(),
    )
    return
  }
  let feature = @proof.sun_gpu_text_proof_fixture()
  let run = match @proof.sun_gpu_single_text_frame(feature.commands) {
    Some(run) => run
    None => fail("text fixture must carry one run")
  }
  let commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    PushOpacity(0.5),
    PushClip(@core.Rect::new(x=10.0, y=30.0, width=4.0, height=4.0)),
    @core.DrawText(run),
    PopClip,
    PopOpacity,
  ]
  assert_true(vulkan_text_commands_supported(commands))
  let pixels = match
    vulkan_text_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands~,
      clear=feature.clear,
      text_engine=vulkan_text_engine(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("Vulkan text clip proof failed: " + wb_proof_error_label(error))
  }
  // Glyph quad lands at (8, 28) with the first four rows fully covered, so
  // (12, 31) is inside the clip and half-opacity black over white.
  assert_true(
    wb_rgb_near(
      pixels,
      feature.width,
      12,
      31,
      red=128,
      green=128,
      blue=128,
      tolerance=4,
    ),
  )
  // (8, 29) is covered ink outside the clip; (12, 36) is below the clip.
  assert_true(
    wb_rgb_near(
      pixels,
      feature.width,
      8,
      29,
      red=255,
      green=255,
      blue=255,
      tolerance=2,
    ),
  )
  assert_true(
    wb_rgb_near(
      pixels,
      feature.width,
      12,
      36,
      red=255,
      green=255,
      blue=255,
      tolerance=2,
    ),
  )
}

///|
test "Vulkan text proof paints the glyph twice identically" {
  let probe = vulkan_probe()
  if probe.status != SunVulkanReady {
    println("SKIP: MoUI Vulkan text proof skipped: " + probe.status.label())
    return
  }
  let feature = @proof.sun_gpu_text_proof_fixture()
  let first = match
    vulkan_text_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      text_engine=vulkan_text_engine(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("Vulkan text proof failed: " + wb_proof_error_label(error))
  }
  let second = match
    vulkan_text_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
      text_engine=vulkan_text_engine(),
    ) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("Vulkan text repeat proof failed: " + wb_proof_error_label(error))
  }
  assert_eq(first.length(), feature.width * feature.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let hash = vulkan_fnv1a64(first)
  assert_eq(hash, vulkan_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  assert_true(painted > 0)
  println(
    "MoUI Vulkan whitebox text proof passed: fnv1a64=" +
    hash.to_string() +
    " non_clear=" +
    painted.to_string(),
  )
}
