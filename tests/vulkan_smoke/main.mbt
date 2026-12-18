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
  println("MoUI Vulkan proof passed")
}
