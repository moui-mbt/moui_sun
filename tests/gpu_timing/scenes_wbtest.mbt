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
