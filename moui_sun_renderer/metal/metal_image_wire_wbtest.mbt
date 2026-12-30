///|
fn wire_wb_i32le(bytes : Bytes, offset : Int32) -> Int32 {
  let mut value : Int32 = 0
  for index in 0..<4 {
    value = value | (bytes[offset + index].to_int() << (index * 8))
  }
  value
}

///|
fn wire_wb_image_commands() -> Array[@core.DrawCommand] {
  [
    Clear(@core.Color::white()),
    DrawImage(
      @core.ImageRun::new(
        "first.png",
        @core.Rect::new(x=8.0, y=8.0, width=16.0, height=16.0),
        fit=@core.Stretch,
      ),
    ),
    PushClip(@core.Rect::new(x=16.0, y=16.0, width=16.0, height=12.0)),
    PushOpacity(0.5),
    DrawImage(
      @core.ImageRun::new(
        "second.png",
        @core.Rect::new(x=16.0, y=16.0, width=16.0, height=16.0),
        fit=@core.Stretch,
      ),
    ),
    PopOpacity,
    PopClip,
  ]
}

///|
test "legacy single-texture wire keeps its slot and skips a second image" {
  let one_image = wire_wb_image_commands()[:4].to_owned()
  let legacy = sun_texture_wire_geometry(
    commands=one_image,
    width=64.0,
    height=64.0,
    4,
    4,
  )
  assert_eq(legacy.items().length(), 36)
  assert_eq(legacy.vertices().length(), 6 * 76)
  assert_eq(legacy.shapes().length(), 144)
  assert_eq(legacy.layers().length(), 0)
  assert_eq(wire_wb_i32le(legacy.items(), 0), 0)
  assert_eq(wire_wb_i32le(legacy.items(), 4), 6)
  assert_eq(wire_wb_i32le(legacy.items(), 24), 2)
  assert_eq(wire_wb_i32le(legacy.items(), 28), 1)
  assert_eq(wire_wb_i32le(legacy.items(), 32), -1)
  let legacy_two = sun_texture_wire_geometry(
    commands=wire_wb_image_commands(),
    width=64.0,
    height=64.0,
    4,
    4,
  )
  assert_eq(legacy_two.items(), legacy.items())
  assert_eq(legacy_two.vertices(), legacy.vertices())
  assert_eq(legacy_two.shapes(), legacy.shapes())
  assert_eq(legacy_two.layers(), legacy.layers())
}

///|
test "bounded two-texture wire emits slot 0 then slot 1 and preserves clip/opacity order" {
  let geometry = sun_texture_wire_geometry_two(
    commands=wire_wb_image_commands(),
    width=64.0,
    height=64.0,
    4,
    4,
    4,
    4,
  )
  assert_eq(geometry.items().length(), 2 * 36)
  assert_eq(geometry.vertices().length(), 12 * 76)
  assert_eq(geometry.shapes().length(), 2 * 144)
  assert_eq(geometry.layers().length(), 0)
  let items = geometry.items()
  assert_eq((wire_wb_i32le(items, 0), wire_wb_i32le(items, 4)), (0, 6))
  assert_eq((wire_wb_i32le(items, 24), wire_wb_i32le(items, 28)), (2, 0))
  assert_eq(wire_wb_i32le(items, 32), -1)
  assert_eq(
    (
      wire_wb_i32le(items, 36),
      wire_wb_i32le(items, 40),
      wire_wb_i32le(items, 44),
      wire_wb_i32le(items, 48),
      wire_wb_i32le(items, 52),
      wire_wb_i32le(items, 56),
    ),
    (6, 6, 16, 16, 16, 12),
  )
  assert_eq(
    (wire_wb_i32le(items, 36 + 24), wire_wb_i32le(items, 36 + 28)),
    (2, 1),
  )
  assert_eq(wire_wb_i32le(items, 36 + 32), -1)
}

///|
test "bounded two-texture wire emits no slot for a third image" {
  let three_images = wire_wb_image_commands() +
    [
      DrawImage(
        @core.ImageRun::new(
          "third.png",
          @core.Rect::new(x=40.0, y=40.0, width=8.0, height=8.0),
          fit=@core.Stretch,
        ),
      ),
    ]
  let geometry = sun_texture_wire_geometry_two(
    commands=three_images,
    width=64.0,
    height=64.0,
    4,
    4,
    4,
    4,
  )
  assert_eq(geometry.items().length(), 2 * 36)
  let items = geometry.items()
  assert_eq(wire_wb_i32le(items, 0 + 28), 0)
  assert_eq(wire_wb_i32le(items, 36 + 28), 1)
}
