///|
test "macOS Metal timing scenes keep the shared six-scene order and command counts" {
  let scenes = gpu_timing_scenes()
  assert_eq(scenes.map(scene => scene.id), [
    "rect", "rounded", "gradient", "shadow", "clip", "transform",
  ])
  assert_eq(scenes.map(scene => scene.commands.length()), [
    65, 46, 13, 14, 81, 16,
  ])
  for scene in scenes {
    match macos_metal_timing_scene_clear(scene) {
      Ok(_) => ()
      Err(message) => fail("scene \{scene.id} clear: \{message}")
    }
  }
}

///|
test "macOS Metal timing scenes pass the Metal visual gate" {
  let scenes = gpu_timing_scenes()
  for scene in scenes {
    if !@metal.metal_commands_supported(scene.commands) {
      fail("scene \{scene.id} must pass metal_commands_supported")
    }
  }
}

///|
test "macOS Metal timing wire geometry is deterministic and non-empty" {
  let scenes = gpu_timing_scenes()
  for scene in scenes {
    let first = @metal.sun_visual_wire_geometry(
      commands=scene.commands,
      width=512.0,
      height=512.0,
      scale_factor=1.0,
    )
    let second = @metal.sun_visual_wire_geometry(
      commands=scene.commands,
      width=512.0,
      height=512.0,
      scale_factor=1.0,
    )
    if first.vertices().is_empty() ||
      first.items().is_empty() ||
      first.shapes().is_empty() {
      fail("scene \{scene.id} lowered to empty wire geometry")
    }
    if !macos_metal_timing_bytes_equal(first.vertices(), second.vertices()) ||
      !macos_metal_timing_bytes_equal(first.items(), second.items()) ||
      !macos_metal_timing_bytes_equal(first.shapes(), second.shapes()) ||
      !macos_metal_timing_bytes_equal(first.layers(), second.layers()) {
      fail("scene \{scene.id} wire geometry differed between identical lowers")
    }
  }
}

///|
test "macOS Metal timing scene size and capture length are fixed" {
  assert_eq(macos_metal_timing_scene_size_px, 512)
  assert_eq(
    macos_metal_timing_scene_size_px * macos_metal_timing_scene_size_px * 4,
    1048576,
  )
}
