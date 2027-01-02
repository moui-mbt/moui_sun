///|
fn gpu_options_or_none(args : Array[String]) -> GpuSoakOptions? {
  let options = gpu_parse_options(args) catch { _ => return None }
  Some(options)
}

///|
test "fixed GPU offscreen scene uses deterministic gate-accepted commands" {
  let commands = gpu_scene_commands()
  let mut clears = 0
  let mut rects = 0
  let mut rounded_solid = 0
  let mut rounded_linear = 0
  let mut rounded_radial = 0
  let mut rounded_other = 0
  let mut push_transforms = 0
  let mut pop_transforms = 0
  let mut push_opacities = 0
  let mut pop_opacities = 0
  let transforms : Array[@core.Transform2D] = []
  let opacities : Array[Double] = []
  for command in commands {
    match command {
      @core.DrawCommand::Clear(_) => clears = clears + 1
      @core.DrawCommand::FillRect(_, _) => rects = rects + 1
      @core.DrawCommand::FillRoundedRectBrush(_, brush) =>
        match brush {
          @core.Brush::Solid(_) => rounded_solid = rounded_solid + 1
          @core.Brush::LinearGradient(_) => rounded_linear = rounded_linear + 1
          @core.Brush::RadialGradient(_) => rounded_radial = rounded_radial + 1
          _ => rounded_other = rounded_other + 1
        }
      @core.DrawCommand::PushTransform(matrix) => {
        push_transforms = push_transforms + 1
        transforms.push(matrix)
      }
      @core.DrawCommand::PopTransform => pop_transforms = pop_transforms + 1
      @core.DrawCommand::PushOpacity(value) => {
        push_opacities = push_opacities + 1
        opacities.push(value)
      }
      @core.DrawCommand::PopOpacity => pop_opacities = pop_opacities + 1
      _ => ()
    }
  }

  assert_eq(commands.length(), 29)
  assert_eq(clears, 1)
  assert_eq(rects, 4)
  assert_eq(rounded_solid, 12)
  assert_eq(rounded_linear, 1)
  assert_eq(rounded_radial, 1)
  assert_eq(rounded_other, 0)
  assert_eq(push_transforms, 2)
  assert_eq(pop_transforms, 2)
  assert_eq(push_opacities, 3)
  assert_eq(pop_opacities, 3)
  assert_true(@vulkan.vulkan_commands_supported(commands))
  assert_eq(transforms[0], @core.Transform2D::{
    a: 0.8660254037844386,
    b: 0.5,
    c: -0.5,
    d: 0.8660254037844386,
    tx: 352.0,
    ty: 112.0,
  })
  assert_eq(transforms[1], @core.Transform2D::{
    a: 1.25,
    b: 0.0,
    c: 0.0,
    d: 1.25,
    tx: 148.0,
    ty: 116.0,
  })
  for opacity in opacities {
    assert_eq(opacity, 0.5)
  }
}

///|
test "fixed GPU offscreen scene uses shared proof probes" {
  let probes = gpu_scene_probes()
  assert_eq(probes.length(), 10)
  assert_eq(probes[0].label, "clear corner")
  assert_eq(probes[0].alpha, 255)
  assert_true(probes[0].tolerance > 0)
  assert_eq(probes[9].label, "solid grid card")
  for probe in probes {
    assert_true(probe.label.length() > 0)
    assert_true(probe.tolerance > 0)
    assert_true(probe.x >= 0 && probe.x < 512)
    assert_true(probe.y >= 0 && probe.y < 512)
  }
}

///|
test "GPU offscreen options reject invalid durations and accept bounded windows" {
  let default_options = match gpu_options_or_none(["main"]) {
    Some(options) => options
    None => abort("default GPU soak options must parse")
  }
  assert_eq(default_options.duration_seconds, gpu_default_duration_seconds)

  let short_options = match
    gpu_options_or_none(["main", "--duration-seconds", "2"]) {
    Some(options) => options
    None => abort("positive bounded GPU soak duration must parse")
  }
  assert_eq(short_options.duration_seconds, 2.0)

  let invalid_values = [
    ["main", "--duration-seconds", "0"],
    ["main", "--duration-seconds", "-1"],
    ["main", "--duration-seconds", "3601"],
    ["main", "--duration-seconds", "NaN"],
    ["main", "--duration-seconds"],
    ["main", "--unknown"],
  ]
  for args in invalid_values {
    match gpu_options_or_none(args) {
      None => ()
      Some(_) => abort("invalid GPU soak arguments must fail closed")
    }
  }
  assert_true(gpu_soak_usage().contains("--duration-seconds"))
  assert_true(gpu_soak_usage().contains("1800"))
}

///|
test "GPU offscreen workload RSS probe reads a real positive process value" {
  let rss = current_rss_bytes() catch {
    error => abort("real RSS probe failed: \{error.message()}")
  }
  assert_true(rss > 0)
}
