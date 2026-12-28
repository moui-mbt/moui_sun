///|
test "GPU timing rect scene has id rect and 65 commands" {
  let scene = gpu_timing_scene_rect()
  assert_eq(scene.id, "rect")
  assert_eq(scene.commands.length(), 65)
  match scene.commands[0] {
    @core.DrawCommand::Clear(_) => ()
    _ => fail("first command must be Clear")
  }
  match scene.commands[1] {
    @core.DrawCommand::FillRect(rect, _) => {
      assert_eq(rect.origin.x, 8.0)
      assert_eq(rect.origin.y, 8.0)
      assert_eq(rect.size.width, 56.0)
      assert_eq(rect.size.height, 56.0)
    }
    _ => fail("second command must be FillRect")
  }
  match scene.commands[64] {
    @core.DrawCommand::FillRect(rect, _) => {
      assert_eq(rect.origin.x, 8.0 + 7.0 * 64.0)
      assert_eq(rect.origin.y, 8.0 + 7.0 * 64.0)
    }
    _ => fail("last command must be FillRect")
  }
}

///|
test "GPU timing rounded scene has id rounded and 46 commands" {
  let scene = gpu_timing_scene_rounded()
  assert_eq(scene.id, "rounded")
  assert_eq(scene.commands.length(), 46)
  match scene.commands[0] {
    @core.DrawCommand::Clear(_) => ()
    _ => fail("first command must be Clear")
  }
  match scene.commands[1] {
    @core.DrawCommand::FillRoundedRect(rounded, _) => {
      assert_eq(rounded.rect.origin.x, 10.0)
      assert_eq(rounded.rect.origin.y, 10.0)
      assert_eq(rounded.rect.size.width, 74.0)
      assert_eq(rounded.radius, 10.0)
    }
    _ => fail("second command must be FillRoundedRect")
  }
  match scene.commands[45] {
    @core.DrawCommand::FillRoundedRect(rounded, _) => {
      assert_eq(rounded.rect.origin.x, 10.0 + 5.0 * 82.0)
      assert_eq(rounded.rect.origin.y, 10.0 + 5.0 * 82.0)
      assert_eq(rounded.rect.size.width, 74.0)
    }
    _ => fail("last command must be FillRoundedRect")
  }
}

///|
test "GPU timing gradient scene has id gradient and 13 commands" {
  let scene = gpu_timing_scene_gradient()
  assert_eq(scene.id, "gradient")
  assert_eq(scene.commands.length(), 13)
  match scene.commands[0] {
    @core.DrawCommand::Clear(_) => ()
    _ => fail("first command must be Clear")
  }
  match scene.commands[1] {
    @core.DrawCommand::FillRoundedRectBrush(rounded, brush) => {
      assert_eq(rounded.rect.origin.x, 8.0)
      assert_eq(rounded.rect.origin.y, 8.0)
      assert_eq(rounded.rect.size.width, 244.0)
      assert_eq(rounded.radius, 42.0)
      match brush {
        @core.Brush::LinearGradient(spec) => {
          assert_eq(spec.start.x, 8.0)
          assert_eq(spec.start.y, 8.0)
          assert_eq(spec.end.x, 252.0)
          assert_eq(spec.end.y, 252.0)
        }
        _ => fail("first gradient must be a linear gradient")
      }
    }
    _ => fail("second command must be FillRoundedRectBrush")
  }
  match scene.commands[12] {
    @core.DrawCommand::FillRoundedRectBrush(rounded, _) => {
      assert_eq(rounded.rect.origin.x, 18.0)
      assert_eq(rounded.rect.origin.y, 18.0 + 7.0 * 60.0)
      assert_eq(rounded.rect.size.width, 476.0)
    }
    _ => fail("last command must be FillRoundedRectBrush")
  }
}

///|
test "GPU timing clip scene has id clip and 81 commands" {
  let scene = gpu_timing_scene_clip()
  assert_eq(scene.id, "clip")
  assert_eq(scene.commands.length(), 81)
  match scene.commands[0] {
    @core.DrawCommand::Clear(_) => ()
    _ => fail("first command must be Clear")
  }
  match scene.commands[1] {
    @core.DrawCommand::PushClip(rect) => {
      assert_eq(rect.origin.x, 8.0)
      assert_eq(rect.origin.y, 8.0)
      assert_eq(rect.size.width, 116.0)
      assert_eq(rect.size.height, 496.0)
    }
    _ => fail("second command must be PushClip")
  }
  match scene.commands[80] {
    @core.DrawCommand::PopClip => ()
    _ => fail("last command must be PopClip")
  }
}

///|
test "GPU timing transform scene has id transform and 16 commands" {
  let scene = gpu_timing_scene_transform()
  assert_eq(scene.id, "transform")
  assert_eq(scene.commands.length(), 16)
  match scene.commands[0] {
    @core.DrawCommand::Clear(_) => ()
    _ => fail("first command must be Clear")
  }
  match scene.commands[1] {
    @core.DrawCommand::PushTransform(_) => ()
    _ => fail("second command must be PushTransform")
  }
  match scene.commands[15] {
    @core.DrawCommand::PopTransform => ()
    _ => fail("last command must be PopTransform")
  }
}

///|
test "GPU timing scenes are the ordered five pipeline-0 scenes" {
  let scenes = gpu_timing_scenes()
  assert_eq(scenes.map(scene => scene.id), [
    "rect", "rounded", "gradient", "clip", "transform",
  ])
  assert_eq(scenes.length(), 5)
  for scene in scenes {
    if !@vulkan.vulkan_commands_supported(scene.commands) {
      fail("scene \{scene.id} must pass vulkan_commands_supported")
    }
  }
}
