///|
/// GPU timing scene builders. Slice 1 implements only `rect`, duplicated
/// from `tests/cpu_bench/scenes.mbt` (`cpu_bench_scene_rect`) because the
/// CPU bench is an executable package and cannot be imported. The builder
/// must stay byte-for-byte equivalent: same clear, same 8x8 grid, same
/// 56x56 rects at 8 + column*64 / 8 + row*64, same colour rule.
struct GpuTimingScene {
  id : String
  description : String
  commands : Array[@core.DrawCommand]
}

///|
fn gpu_timing_scene_rect() -> GpuTimingScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.97, g=0.98, b=1.0)),
  ]
  for row in 0..<8 {
    for column in 0..<8 {
      let x = 8.0 + column.to_double() * 64.0
      let y = 8.0 + row.to_double() * 64.0
      if (row + column) % 3 == 0 {
        commands.push(
          @core.DrawCommand::FillRect(
            @core.Rect::new(x~, y~, width=56.0, height=56.0),
            @core.Color::rgba(r=0.18, g=0.42, b=0.86, a=0.72),
          ),
        )
      } else {
        commands.push(
          @core.DrawCommand::FillRect(
            @core.Rect::new(x~, y~, width=56.0, height=56.0),
            @core.Color::rgba(r=0.92, g=0.52, b=0.16),
          ),
        )
      }
    }
  }
  {
    id: "rect",
    description: "clear plus a 64-cell opaque/translucent FillRect grid",
    commands,
  }
}

///|
fn gpu_timing_scenes() -> Array[GpuTimingScene] {
  [gpu_timing_scene_rect()]
}
