///|
/// Manual Sun frame probe.
///
/// Run with:
///   moon run tests/sun_damage_probe --release --target native
///
/// The probe renders 24 100x100 logical FillRect tiles on an 800x600 logical
/// surface at scale factor 2, then replays the same command stream with a
/// sub-rect damage region and with empty damage. It reports the average and
/// p95 render_frame time over 10 frames, repeated 3 times.

///|
let probe_logical_width : Double = 800.0

///|
let probe_logical_height : Double = 600.0

///|
let probe_scale_factor : Double = 2.0

///|
let probe_tile_count : Int32 = 24

///|
let probe_tile_columns : Int32 = 6

///|
let probe_tile_size : Double = 100.0

///|
let probe_tile_pitch : Double = 120.0

///|
let probe_tile_origin : Double = 40.0

///|
let probe_frames_per_repeat : Int32 = 10

///|
let probe_repeat_count : Int32 = 3

///|
let probe_warmup_frames : Int32 = 2

///|
fn probe_commands() -> Array[@core.DrawCommand] {
  let commands : Array[@core.DrawCommand] = []
  for index in 0..<probe_tile_count {
    let column = index % probe_tile_columns
    let row = index / probe_tile_columns
    let x = probe_tile_origin + column.to_double() * probe_tile_pitch
    let y = probe_tile_origin + row.to_double() * probe_tile_pitch
    let color = if index % 2 == 0 {
      @core.Color::rgba(r=0.18, g=0.42, b=0.86)
    } else {
      @core.Color::rgba(r=0.92, g=0.52, b=0.16)
    }
    commands.push(
      FillRect(
        @core.Rect::new(x~, y~, width=probe_tile_size, height=probe_tile_size),
        color,
      ),
    )
  }
  commands
}

///|
fn probe_small_damage() -> @core.DamageRegion {
  @core.DamageRegion::Rects([
    @core.Rect::new(
      x=probe_tile_origin,
      y=probe_tile_origin,
      width=probe_tile_size,
      height=probe_tile_size,
    ),
  ])
}

///|
fn probe_clear_color() -> @core.Color {
  @core.Color::white()
}

///|
fn probe_renderer() -> @moui_sun_renderer.SunRasterRenderer raise {
  @moui_sun_renderer.create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(
        width=probe_logical_width,
        height=probe_logical_height,
      ),
      scale_factor=probe_scale_factor,
    ),
    @moui_sun_renderer.SunPresentTarget::new(description="sun-frame-probe", present=_frame => {
      true
    }),
  )
}

///|
fn probe_frame(
  commands : Array[@core.DrawCommand],
  damage : @core.DamageRegion,
) -> @core.DrawFrame {
  @core.DrawFrame::new(commands~, damage~, clear_color=probe_clear_color())
}

///|
fn probe_measure(
  renderer : @moui_sun_renderer.SunRasterRenderer,
  commands : Array[@core.DrawCommand],
  damage : @core.DamageRegion,
) -> Array[Double] {
  let frame = probe_frame(commands, damage)
  for _ in 0..<probe_warmup_frames {
    ignore(renderer.render_frame(frame))
  }
  let samples : Array[Double] = []
  for _ in 0..<probe_frames_per_repeat {
    let start = @bench.monotonic_clock_start()
    ignore(renderer.render_frame(frame))
    let elapsed_us = @bench.monotonic_clock_end(start)
    samples.push(elapsed_us / 1000.0)
  }
  samples
}

///|
fn probe_sort(values : Array[Double]) -> Array[Double] {
  let sorted = values.copy()
  for index in 1..<sorted.length() {
    let value = sorted[index]
    let mut position = index
    while position > 0 && sorted[position - 1] > value {
      sorted[position] = sorted[position - 1]
      position = position - 1
    }
    sorted[position] = value
  }
  sorted
}

///|
fn probe_p95(values : Array[Double]) -> Double {
  let sorted = probe_sort(values)
  guard !sorted.is_empty() else { return 0.0 }
  let index = ((sorted.length() - 1).to_double() * 0.95).ceil().to_int()
  sorted[index.min(sorted.length() - 1)]
}

///|
fn probe_avg(values : Array[Double]) -> Double {
  guard !values.is_empty() else { return 0.0 }
  let mut total = 0.0
  for value in values {
    total = total + value
  }
  total / values.length().to_double()
}

///|
fn probe_report(label : String, repeats : Array[Array[Double]]) -> Unit {
  let combined : Array[Double] = []
  for samples in repeats {
    combined.append(samples)
  }
  let mut repeat_text = ""
  for index, samples in repeats {
    if index > 0 {
      repeat_text = repeat_text + " "
    }
    repeat_text = repeat_text +
      (
        "#" +
        (index + 1).to_string() +
        " avg=" +
        probe_avg(samples).to_string() +
        " p95=" +
        probe_p95(samples).to_string() +
        "ms"
      )
  }
  println(
    label +
    ": avg=" +
    probe_avg(combined).to_string() +
    "ms p95=" +
    probe_p95(combined).to_string() +
    "ms (" +
    repeat_text +
    ")",
  )
}

///|
fn main {
  let commands = probe_commands()
  let renderer = probe_renderer()
  let full = @core.DamageRegion::full("probe full surface")
  let empty = @core.DamageRegion::empty()
  let rects = probe_small_damage()
  let full_measures : Array[Array[Double]] = []
  let rect_measures : Array[Array[Double]] = []
  let empty_measures : Array[Array[Double]] = []
  for _ in 0..<probe_repeat_count {
    full_measures.push(probe_measure(renderer, commands, full))
    rect_measures.push(probe_measure(renderer, commands, rects))
    empty_measures.push(probe_measure(renderer, commands, empty))
  }
  println(
    "Sun probe: 800x600@2x, \{probe_tile_count} FillRect tiles, " +
    "\{probe_frames_per_repeat} frames x \{probe_repeat_count} repeats, release native",
  )
  probe_report("full", full_measures)
  probe_report("rects", rect_measures)
  probe_report("empty", empty_measures)
  println("present_count=\{renderer.present_count()}")
}
