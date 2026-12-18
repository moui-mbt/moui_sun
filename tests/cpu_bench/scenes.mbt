///|
/// One deterministic benchmark scene: a representative draw-command batch
/// rendered through the public Sun CPU renderer.
struct CpuBenchScene {
  id : String
  description : String
  commands : Array[@core.DrawCommand]
}

///|
fn cpu_bench_rect(x : Double, y : Double, w : Double, h : Double) -> @core.Rect {
  @core.Rect::new(x~, y~, width=w, height=h)
}

///|
fn cpu_bench_rounded(
  x : Double,
  y : Double,
  w : Double,
  h : Double,
  radius : Double,
) -> @core.RoundedRect {
  @core.RoundedRect::new(
    rect=@core.Rect::new(x~, y~, width=w, height=h),
    radius~,
  )
}

///|
fn cpu_bench_solid(
  r : Double,
  g : Double,
  b : Double,
  a : Double,
) -> @core.Brush {
  @core.Brush::Solid(@core.Color::rgba(r~, g~, b~, a~))
}

///|
fn cpu_bench_linear(
  x0 : Double,
  y0 : Double,
  x1 : Double,
  y1 : Double,
  start_color : @core.Color,
  end_color : @core.Color,
) -> @core.Brush {
  @core.Brush::LinearGradient(
    @core.LinearGradientSpec::new(
      start=@core.Point::new(x=x0, y=y0),
      end=@core.Point::new(x=x1, y=y1),
      start_color~,
      end_color~,
    ),
  )
}

///|
fn cpu_bench_scene_rect() -> CpuBenchScene {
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
            cpu_bench_rect(x, y, 56.0, 56.0),
            @core.Color::rgba(r=0.18, g=0.42, b=0.86, a=0.72),
          ),
        )
      } else {
        commands.push(
          @core.DrawCommand::FillRect(
            cpu_bench_rect(x, y, 56.0, 56.0),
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
fn cpu_bench_scene_rounded() -> CpuBenchScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.95, g=0.96, b=0.98)),
  ]
  for row in 0..<6 {
    for column in 0..<6 {
      let x = 10.0 + column.to_double() * 82.0
      let y = 10.0 + row.to_double() * 82.0
      let radius = 10.0 + ((row + column) % 4).to_double() * 4.0
      if (row + column) % 2 == 0 {
        commands.push(
          @core.DrawCommand::FillRoundedRect(
            cpu_bench_rounded(x, y, 74.0, 74.0, radius),
            @core.Color::rgba(r=0.86, g=0.27, b=0.24, a=0.85),
          ),
        )
      } else {
        commands.push(
          @core.DrawCommand::FillRoundedRectBrush(
            cpu_bench_rounded(x, y, 74.0, 74.0, radius),
            cpu_bench_solid(0.15, 0.65, 0.34, 0.9),
          ),
        )
      }
      if (row + column) % 4 == 0 {
        commands.push(
          @core.DrawCommand::StrokeRoundedRect(
            cpu_bench_rounded(x, y, 74.0, 74.0, radius),
            @core.Color::rgba(r=0.12, g=0.18, b=0.32, a=0.8),
            2.0,
          ),
        )
      }
    }
  }
  {
    id: "rounded",
    description: "36 rounded fills with mixed fills and one stroked ring",
    commands,
  }
}

///|
fn cpu_bench_scene_gradient() -> CpuBenchScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.98, g=0.98, b=0.98)),
  ]
  for row in 0..<2 {
    for column in 0..<2 {
      let x = 8.0 + column.to_double() * 250.0
      let y = 8.0 + row.to_double() * 250.0
      commands.push(
        @core.DrawCommand::FillRoundedRectBrush(
          cpu_bench_rounded(x, y, 244.0, 244.0, 42.0),
          cpu_bench_linear(
            x,
            y,
            x + 244.0,
            y + 244.0,
            @core.Color::rgba(r=0.98, g=0.74, b=0.18),
            @core.Color::rgba(r=0.61, g=0.15, b=0.67),
          ),
        ),
      )
    }
  }
  for index in 0..<8 {
    let y = 18.0 + index.to_double() * 60.0
    commands.push(
      @core.DrawCommand::FillRoundedRectBrush(
        cpu_bench_rounded(18.0, y, 476.0, 18.0, 9.0),
        cpu_bench_linear(
          18.0,
          y,
          494.0,
          y,
          @core.Color::rgba(r=0.16, g=0.5, b=0.73),
          @core.Color::rgba(r=0.9, g=0.35, b=0.2),
        ),
      ),
    )
  }
  {
    id: "gradient",
    description: "four large diagonal rounded gradients plus eight gradient bars",
    commands,
  }
}

///|
fn cpu_bench_scene_shadow() -> CpuBenchScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.95, g=0.95, b=0.96)),
  ]
  for index in 0..<4 {
    let x = 22.0 + (index % 2).to_double() * 238.0
    let y = 22.0 + (index / 2).to_double() * 238.0
    commands.push(
      @core.DrawCommand::DrawShadow(
        @core.ShadowSpec::new(
          rect=cpu_bench_rounded(x, y, 210.0, 210.0, 22.0),
          color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=0.35),
          offset=@core.Point::new(x=0.0, y=8.0),
          blur_radius=14.0,
          spread=0.0,
        ),
      ),
    )
    commands.push(
      @core.DrawCommand::FillRoundedRect(
        cpu_bench_rounded(x, y, 210.0, 210.0, 22.0),
        @core.Color::rgba(r=1.0, g=1.0, b=1.0),
      ),
    )
  }
  commands.push(@core.DrawCommand::PushFilter(@core.FilterEffect::Blur(8.0)))
  for index in 0..<3 {
    let x = 80.0 + index.to_double() * 130.0
    commands.push(
      @core.DrawCommand::FillRoundedRect(
        cpu_bench_rounded(x, 280.0, 110.0, 36.0, 18.0),
        @core.Color::rgba(r=0.18, g=0.42, b=0.86, a=0.65),
      ),
    )
  }
  commands.push(@core.DrawCommand::PopFilter)
  {
    id: "shadow",
    description: "four cached rounded shadows plus one live full-surface blur filter",
    commands,
  }
}

///|
fn cpu_bench_scene_text() -> CpuBenchScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=1.0, g=1.0, b=1.0)),
  ]
  let lines : Array[String] = [
    "Sun CPU raster", "deterministic geometry", "512 x 512 benchmark", "rounded coverage",
    "gradient sampling", "layer compositing", "clip and transform", "golden pixels stay fixed",
  ]
  for index in 0..<8 {
    let y = 8.0 + index.to_double() * 61.0
    commands.push(
      @core.DrawCommand::DrawText(
        @core.TextRun::new(
          text=lines[index],
          frame=cpu_bench_rect(16.0, y, 480.0, 50.0),
          font=@core.FontSpec::new(size=32.0, weight=600),
          color=@core.Color::rgba(r=0.08, g=0.1, b=0.16),
          align=@core.TextAlign::TextStart,
        ),
      ),
    )
  }
  {
    id: "text",
    description: "eight 32 px text runs, mask cache warm after warmup",
    commands,
  }
}

///|
fn cpu_bench_image_source() -> String {
  let width = 64
  let height = 64
  let pixmap = @sun_graphics.Pixmap::new(width, height)
  for y in 0..<height {
    for x in 0..<width {
      let checker = (x / 8 + y / 8) % 2 == 0
      let color = if checker {
        @sun_graphics.Color::new(r=32, g=96, b=210)
      } else {
        @sun_graphics.Color::new(r=236, g=244, b=255)
      }
      pixmap.set_pixel(x, y, color)
    }
  }
  match pixmap.to_png_bytes() {
    Ok(bytes) => "data:image/png;base64," + @base64.encode(bytes, padding=true)
    Err(_) => "data:image/png;base64,"
  }
}

///|
fn cpu_bench_scene_image() -> CpuBenchScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.94, g=0.95, b=0.97)),
  ]
  let source = cpu_bench_image_source()
  for row in 0..<2 {
    for column in 0..<4 {
      let x = 8.0 + column.to_double() * 124.0
      let y = 40.0 + row.to_double() * 206.0
      commands.push(
        @core.DrawCommand::DrawImage(
          @core.ImageRun::new(
            source,
            cpu_bench_rect(x, y, 120.0, 180.0),
            opacity=0.95,
            fit=@core.ImageFit::Cover,
          ),
        ),
      )
    }
  }
  {
    id: "image",
    description: "eight bilinear-scaled 64x64 PNG draws covering a 120x180 frame",
    commands,
  }
}

///|
fn cpu_bench_scene_clip() -> CpuBenchScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.96, g=0.97, b=0.99)),
  ]
  for band in 0..<4 {
    let x = 8.0 + band.to_double() * 124.0
    commands.push(
      @core.DrawCommand::PushClip(cpu_bench_rect(x, 8.0, 116.0, 496.0)),
    )
    for index in 0..<18 {
      let y = 12.0 + index.to_double() * 28.0
      commands.push(
        @core.DrawCommand::FillRoundedRect(
          cpu_bench_rounded(x - 24.0, y, 164.0, 22.0, 11.0),
          @core.Color::rgba(r=0.2, g=0.48, b=0.8, a=0.75),
        ),
      )
    }
    commands.push(@core.DrawCommand::PopClip)
  }
  {
    id: "clip",
    description: "four narrow clip bands over 72 oversized rounded rows",
    commands,
  }
}

///|
fn cpu_bench_scene_transform() -> CpuBenchScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.97, g=0.97, b=0.98)),
  ]
  commands.push(
    @core.DrawCommand::PushTransform(@core.Transform2D::scale(sx=1.0, sy=1.0)),
  )
  for row in 0..<3 {
    for column in 0..<3 {
      let x = 10.0 + column.to_double() * 166.0
      let y = 10.0 + row.to_double() * 166.0
      commands.push(
        @core.DrawCommand::FillRoundedRect(
          cpu_bench_rounded(x, y, 150.0, 150.0, 26.0),
          @core.Color::rgba(r=0.24, g=0.58, b=0.36, a=0.8),
        ),
      )
    }
  }
  commands.push(@core.DrawCommand::PopTransform)
  commands.push(
    @core.DrawCommand::PushTransform({
      a: 0.82,
      b: 0.28,
      c: -0.28,
      d: 0.82,
      tx: 256.0,
      ty: 256.0,
    }),
  )
  for index in 0..<2 {
    let x = -140.0 + index.to_double() * 150.0
    commands.push(
      @core.DrawCommand::FillRoundedRectBrush(
        cpu_bench_rounded(x, -110.0, 110.0, 110.0, 22.0),
        cpu_bench_linear(
          x,
          -110.0,
          x + 110.0,
          -0.0,
          @core.Color::rgba(r=0.95, g=0.6, b=0.1),
          @core.Color::rgba(r=0.5, g=0.1, b=0.6),
        ),
      ),
    )
  }
  commands.push(@core.DrawCommand::PopTransform)
  {
    id: "transform",
    description: "axis-aligned scaled rounded grid plus two rotated gradient cards",
    commands,
  }
}

///|
fn cpu_bench_scene_layer() -> CpuBenchScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.93, g=0.94, b=0.96)),
  ]
  let modes : Array[@core.BlendMode] = [
    @core.BlendMode::SourceOver,
    @core.BlendMode::Multiply,
    @core.BlendMode::Screen,
  ]
  for index in 0..<3 {
    commands.push(
      @core.DrawCommand::PushLayer(
        @core.LayerSpec::new(opacity=0.7, blend_mode=modes[index]),
      ),
    )
    let x = 40.0 + index.to_double() * 120.0
    commands.push(
      @core.DrawCommand::FillRoundedRectBrush(
        cpu_bench_rounded(
          x,
          60.0 + index.to_double() * 70.0,
          260.0,
          230.0,
          32.0,
        ),
        cpu_bench_linear(
          x,
          60.0 + index.to_double() * 70.0,
          x + 260.0,
          290.0 + index.to_double() * 70.0,
          @core.Color::rgba(r=0.2, g=0.65, b=0.85),
          @core.Color::rgba(r=0.85, g=0.25, b=0.35),
        ),
      ),
    )
    commands.push(
      @core.DrawCommand::FillRoundedRect(
        cpu_bench_rounded(
          x + 30.0,
          100.0 + index.to_double() * 70.0,
          180.0,
          90.0,
          20.0,
        ),
        @core.Color::rgba(r=1.0, g=1.0, b=1.0, a=0.55),
      ),
    )
    commands.push(@core.DrawCommand::PopLayer)
  }
  {
    id: "layer",
    description: "three full-surface layers with opacity, blends, gradient and rounded content",
    commands,
  }
}

///|
fn cpu_bench_scenes() -> Array[CpuBenchScene] {
  [
    cpu_bench_scene_rect(),
    cpu_bench_scene_rounded(),
    cpu_bench_scene_gradient(),
    cpu_bench_scene_shadow(),
    cpu_bench_scene_text(),
    cpu_bench_scene_image(),
    cpu_bench_scene_clip(),
    cpu_bench_scene_transform(),
    cpu_bench_scene_layer(),
  ]
}
