///|
/// Linux/Windows Vulkan proof smoke. It creates the real offscreen context,
/// paints a deterministic visual scene twice, and prints the FNV-1a checksums.
/// Missing loaders/devices are an explicit SKIP, never a pass.
fn smoke_skip(reason : String) -> Unit {
  println("SKIP: \{reason}")
}

///|
fn smoke_fail(reason : String) -> Unit {
  println("FAIL: \{reason}")
  @env.exit(1)
}

///|
fn proof_error_label(error : @vulkan.SunVulkanProofError) -> String {
  match error {
    @vulkan.SunVulkanProofNotReady(status) => status.label()
    @vulkan.SunVulkanProofUnsupportedCommands => "unsupported visual command"
    @vulkan.SunVulkanProofInvalidSize => "invalid proof size"
    @vulkan.SunVulkanProofDrawFailed => "offscreen draw failed"
  }
}

///|
fn image_proof_source() -> @render.HostImageSource {
  let data = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("Vulkan smoke image proof PNG must decode")
  }
  @render.HostImageSource::new(read=_ => Some(data))
}

///|
fn image_proof_source_two() -> @render.HostImageSource {
  let first = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("Vulkan smoke two-image proof first PNG must decode")
  }
  let second = @base64.decode(
    @proof.sun_gpu_proof_second_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("Vulkan smoke two-image proof second PNG must decode")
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
fn pixel_at(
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
fn assert_rgb_near(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
  red~ : Int32,
  green~ : Int32,
  blue~ : Int32,
  tolerance~ : Int32,
) -> Unit {
  let (r, g, b, a) = pixel_at(pixels, width, x, y)
  if (r - red).abs() > tolerance ||
    (g - green).abs() > tolerance ||
    (b - blue).abs() > tolerance {
    smoke_fail(
      "pixel (\{x}, \{y}) was rgba(\{r}, \{g}, \{b}, \{a}); expected near (\{red}, \{green}, \{blue})",
    )
  }
}

///|
fn smoke_scene() -> Array[@core.DrawCommand] {
  let gradient = @core.Brush::linear_gradient(
    start=@core.Point::new(x=2.0, y=12.0),
    end=@core.Point::new(x=30.0, y=12.0),
    start_color=@core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    end_color=@core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
  )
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
      gradient,
    ),
  ]
}

///|
fn check_proof_scene(pixels : Bytes, width : Int32, height : Int32) -> Unit {
  if pixels.length() != width * height * 4 {
    smoke_fail("proof returned an unexpected pixel buffer length")
  }
  assert_rgb_near(
    pixels,
    width,
    0,
    0,
    red=255,
    green=255,
    blue=255,
    tolerance=2,
  )
  assert_rgb_near(pixels, width, 6, 6, red=255, green=0, blue=0, tolerance=8)
  assert_rgb_near(pixels, width, 16, 6, red=0, green=0, blue=255, tolerance=8)
  assert_rgb_near(pixels, width, 3, 15, red=255, green=0, blue=0, tolerance=24)
  assert_rgb_near(pixels, width, 29, 15, red=0, green=0, blue=255, tolerance=24)
}

///|
fn non_clear_pixel_count(pixels : Bytes, clear : @core.Color) -> Int32 {
  let clear_red = (clear.r * 255.0).to_int()
  let clear_green = (clear.g * 255.0).to_int()
  let clear_blue = (clear.b * 255.0).to_int()
  let clear_alpha = (clear.a * 255.0).to_int()
  let mut count = 0
  for index in 0..<(pixels.length() / 4) {
    let offset = index * 4
    if pixels[offset].to_int() != clear_red ||
      pixels[offset + 1].to_int() != clear_green ||
      pixels[offset + 2].to_int() != clear_blue ||
      pixels[offset + 3].to_int() != clear_alpha {
      count = count + 1
    }
  }
  count
}

///|
fn check_feature_pixels(
  label : String,
  pixels : Bytes,
  width : Int32,
  height : Int32,
  probes : Array[@proof.SunGpuProofPixelProbe],
) -> Unit {
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    pixels, width, height, probes,
  )
  if mismatches.length() > 0 {
    smoke_fail(label + " pixel probe failed: " + mismatches[0])
  }
}

///|
fn check_repeat_pixels(
  label : String,
  first : Bytes,
  second : Bytes,
  first_hash : UInt64,
  second_hash : UInt64,
) -> Unit {
  if first_hash != second_hash {
    smoke_fail(label + " repeat proof checksum changed")
  }
  if first.length() != second.length() {
    smoke_fail(label + " repeat proof buffer length changed")
  }
  for index in 0..<first.length() {
    if first[index] != second[index] {
      smoke_fail(label + " repeat proof pixels changed at byte \{index}")
    }
  }
}

///|
fn run_visual_feature(feature : @proof.SunGpuProofFeature) -> Unit {
  if feature.id == "push_filter_blur" &&
    !@vulkan.vulkan_commands_supported(feature.commands) {
    smoke_fail("push_filter_blur must pass the public Vulkan proof gate")
  }
  if !@vulkan.vulkan_commands_supported(feature.commands) {
    println(
      "MoUI Vulkan feature: id=\{feature.id} status=gate-rejected-cpu-fallback",
    )
    return
  }
  let first = match
    @vulkan.vulkan_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
    ) {
    Ok(pixels) => pixels
    Err(error) => {
      smoke_fail(
        feature.id + " proof render failed: " + proof_error_label(error),
      )
      Bytes::make(0, 0)
    }
  }
  let second = match
    @vulkan.vulkan_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
    ) {
    Ok(pixels) => pixels
    Err(error) => {
      smoke_fail(
        feature.id + " repeat proof render failed: " + proof_error_label(error),
      )
      Bytes::make(0, 0)
    }
  }
  check_feature_pixels(
    feature.id,
    first,
    feature.width,
    feature.height,
    feature.probes,
  )
  let first_hash = @vulkan.vulkan_fnv1a64(first)
  let second_hash = @vulkan.vulkan_fnv1a64(second)
  check_repeat_pixels(feature.id, first, second, first_hash, second_hash)
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  if painted <= 0 {
    smoke_fail(feature.id + " rendered no non-clear pixels")
  }
  if feature.id == "push_filter_blur" {
    let mut tolerant_painted = 0
    for index in 0..<(first.length() / 4) {
      let offset = index * 4
      if (first[offset].to_int() - 242).abs() > 8 ||
        (first[offset + 1].to_int() - 242).abs() > 8 ||
        (first[offset + 2].to_int() - 245).abs() > 8 {
        tolerant_painted = tolerant_painted + 1
      }
    }
    if tolerant_painted <= 0 || tolerant_painted >= first.length() / 4 {
      smoke_fail(
        "push_filter_blur painted " +
        tolerant_painted.to_string() +
        " tolerant non-clear pixels",
      )
    }
  }
  let probe_suffix = if feature.id == "affine_rotation_skew_rect" ||
    feature.id == "affine_rotation_skew_rounded_stroke_shadow" {
    " probe_count=\{feature.probes.length()}"
  } else {
    ""
  }
  println(
    "MoUI Vulkan feature: id=\{feature.id} status=passed non_clear=\{painted} fnv1a64_a=\{first_hash} fnv1a64_b=\{second_hash} repeat_identical=true" +
    probe_suffix,
  )
}

///|
fn run_texture_feature() -> Unit {
  let fixture = @proof.sun_gpu_texture_proof_fixture()
  if !@vulkan.vulkan_commands_supported(fixture.commands) {
    println(
      "MoUI Vulkan feature: id=texture_composite status=gate-rejected-cpu-fallback",
    )
    return
  }
  let render = () => {
    match
      @vulkan.vulkan_texture_proof_pixels(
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
      ) {
      Ok(pixels) => pixels
      Err(error) => {
        smoke_fail(
          "texture_composite proof render failed: " + proof_error_label(error),
        )
        Bytes::make(0, 0)
      }
    }
  }
  let first = render()
  let second = render()
  check_feature_pixels(
    "texture_composite",
    first,
    fixture.width,
    fixture.height,
    fixture.probes,
  )
  let first_hash = @vulkan.vulkan_fnv1a64(first)
  let second_hash = @vulkan.vulkan_fnv1a64(second)
  check_repeat_pixels(
    "texture_composite", first, second, first_hash, second_hash,
  )
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, fixture.clear)
  if painted <= 0 {
    smoke_fail("texture_composite rendered no non-clear pixels")
  }
  println(
    "MoUI Vulkan feature: id=texture_composite status=passed non_clear=\{painted} fnv1a64_a=\{first_hash} fnv1a64_b=\{second_hash} repeat_identical=true",
  )
}

///|
fn run_image_feature(
  id : String,
  width : Int32,
  height : Int32,
  clear : @core.Color,
  commands : Array[@core.DrawCommand],
  probes : Array[@proof.SunGpuProofPixelProbe],
  image_source : @render.HostImageSource,
  image_count : Int32,
  slot_count : Int32,
) -> Unit {
  if !@vulkan.vulkan_image_commands_supported(commands) {
    println("MoUI Vulkan feature: id=\{id} status=gate-rejected-cpu-fallback")
    return
  }
  let render = () => {
    match
      @vulkan.vulkan_image_proof_pixels(
        width~,
        height~,
        commands~,
        clear~,
        image_source~,
      ) {
      Ok(pixels) => pixels
      Err(error) => {
        smoke_fail(
          id + " image proof render failed: " + proof_error_label(error),
        )
        Bytes::make(0, 0)
      }
    }
  }
  let first = render()
  let second = render()
  check_feature_pixels(id, first, width, height, probes)
  let first_hash = @vulkan.vulkan_fnv1a64(first)
  let second_hash = @vulkan.vulkan_fnv1a64(second)
  check_repeat_pixels(id, first, second, first_hash, second_hash)
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, clear)
  if painted <= 0 {
    smoke_fail(id + " rendered no non-clear pixels")
  }
  println(
    "MoUI Vulkan feature: id=\{id} status=passed non_clear=\{painted} fnv1a64_a=\{first_hash} fnv1a64_b=\{second_hash} repeat_identical=true image_count=\{image_count} slot_count=\{slot_count} probe_count=\{probes.length()}",
  )
}

///|
fn main {
  let probe = @vulkan.vulkan_probe()
  match probe.status {
    @vulkan.SunVulkanLoaderMissing => {
      smoke_skip("Vulkan loader missing")
      return
    }
    @vulkan.SunVulkanNoPhysicalDevice => {
      smoke_skip(
        if probe.info == "" {
          "no Vulkan physical device"
        } else {
          "no Vulkan physical device: " + probe.info
        },
      )
      return
    }
    @vulkan.SunVulkanUnsupported => {
      smoke_skip(probe.status.label())
      return
    }
    @vulkan.SunVulkanInitFailed => {
      smoke_fail(
        probe.status.label() +
        (if probe.info == "" { "" } else { ": " + probe.info }),
      )
      return
    }
    @vulkan.SunVulkanReady => ()
  }
  let report = match @vulkan.SunVulkanDeviceReport::parse(probe.info) {
    Some(report) => report
    None => {
      smoke_fail("Vulkan probe returned ready without a device report")
      return
    }
  }
  println(
    "MoUI Vulkan probe: device=\{report.device_name} driver=\{report.driver_version} api=\{report.api_version} type=\{report.device_type}",
  )
  let width = 32
  let height = 32
  let clear = @core.Color::white()
  let commands = smoke_scene()
  let first = match
    @vulkan.vulkan_proof_pixels(width~, height~, commands~, clear~) {
    Ok(pixels) => pixels
    Err(error) => {
      smoke_fail("proof render failed: " + proof_error_label(error))
      return
    }
  }
  let second = match
    @vulkan.vulkan_proof_pixels(width~, height~, commands~, clear~) {
    Ok(pixels) => pixels
    Err(error) => {
      smoke_fail("repeat proof render failed: " + proof_error_label(error))
      return
    }
  }
  check_proof_scene(first, width, height)
  let first_hash = @vulkan.vulkan_fnv1a64(first)
  let second_hash = @vulkan.vulkan_fnv1a64(second)
  if first_hash != second_hash {
    smoke_fail("repeat proof checksum changed")
  }
  if first.length() != second.length() {
    smoke_fail("repeat proof buffer length changed")
  }
  for index in 0..<first.length() {
    if first[index] != second[index] {
      smoke_fail("repeat proof pixels changed at byte \{index}")
    }
  }
  let painted = non_clear_pixel_count(first, clear)
  if painted <= 0 {
    smoke_fail("proof rendered no non-clear pixels")
  }
  println("MoUI Vulkan proof: non_clear=\{painted}")
  println("MoUI Vulkan proof: fnv1a64_a=\{first_hash}")
  println("MoUI Vulkan proof: fnv1a64_b=\{second_hash}")
  println("MoUI Vulkan proof: pixels_identical=true")
  for feature in @proof.sun_gpu_proof_features() {
    run_visual_feature(feature)
  }
  run_visual_feature(@proof.sun_gpu_blur_proof_fixture())
  let single_image = @proof.sun_gpu_image_proof_fixture()
  run_image_feature(
    single_image.id,
    single_image.width,
    single_image.height,
    single_image.clear,
    single_image.commands,
    single_image.probes,
    image_proof_source(),
    1,
    1,
  )
  let transformed_image = @proof.sun_gpu_image_transform_proof_fixture()
  run_image_feature(
    transformed_image.id,
    transformed_image.width,
    transformed_image.height,
    transformed_image.clear,
    transformed_image.commands,
    transformed_image.probes,
    image_proof_source(),
    transformed_image.image_count,
    transformed_image.slot_count,
  )
  let two_images = @proof.sun_gpu_two_image_proof_fixture()
  run_image_feature(
    two_images.id,
    two_images.width,
    two_images.height,
    two_images.clear,
    two_images.commands,
    two_images.probes,
    image_proof_source_two(),
    two_images.image_count,
    two_images.slot_count,
  )
  run_texture_feature()
  println("MoUI Vulkan proof passed")
}
