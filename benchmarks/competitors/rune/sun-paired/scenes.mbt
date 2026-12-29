///|
/// One jointly supported paired scene: a draw-command batch rendered
/// through the public Sun CPU renderer in the cold/full-repaint class.
/// Geometry, colors, and command order are copied from
/// `tests/cpu_bench/scenes.mbt` at the stacked base; only the `shadow`
/// scene differs, because its `PushFilter(Blur(8))` strip has no public
/// Rune CPU equivalent. The paired `shadow` scene is therefore the four
/// analytic drop shadows plus white fills only, on both sides.
struct PairedScene {
  id : String
  description : String
  commands : Array[@core.DrawCommand]
}

///|
fn paired_rect(x : Double, y : Double, w : Double, h : Double) -> @core.Rect {
  @core.Rect::new(x~, y~, width=w, height=h)
}

///|
fn paired_rounded(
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
fn paired_solid(r : Double, g : Double, b : Double, a : Double) -> @core.Brush {
  @core.Brush::Solid(@core.Color::rgba(r~, g~, b~, a~))
}

///|
fn paired_linear(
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
fn paired_scene_rect() -> PairedScene {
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
            paired_rect(x, y, 56.0, 56.0),
            @core.Color::rgba(r=0.18, g=0.42, b=0.86, a=0.72),
          ),
        )
      } else {
        commands.push(
          @core.DrawCommand::FillRect(
            paired_rect(x, y, 56.0, 56.0),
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
fn paired_scene_rounded() -> PairedScene {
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
            paired_rounded(x, y, 74.0, 74.0, radius),
            @core.Color::rgba(r=0.86, g=0.27, b=0.24, a=0.85),
          ),
        )
      } else {
        commands.push(
          @core.DrawCommand::FillRoundedRectBrush(
            paired_rounded(x, y, 74.0, 74.0, radius),
            paired_solid(0.15, 0.65, 0.34, 0.9),
          ),
        )
      }
      if (row + column) % 4 == 0 {
        commands.push(
          @core.DrawCommand::StrokeRoundedRect(
            paired_rounded(x, y, 74.0, 74.0, radius),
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
fn paired_scene_gradient() -> PairedScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.98, g=0.98, b=0.98)),
  ]
  for row in 0..<2 {
    for column in 0..<2 {
      let x = 8.0 + column.to_double() * 250.0
      let y = 8.0 + row.to_double() * 250.0
      commands.push(
        @core.DrawCommand::FillRoundedRectBrush(
          paired_rounded(x, y, 244.0, 244.0, 42.0),
          paired_linear(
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
        paired_rounded(18.0, y, 476.0, 18.0, 9.0),
        paired_linear(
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
/// Paired shadow: the four analytic drop shadows plus white fills only.
/// The full `tests/cpu_bench` shadow scene additionally pushes a
/// `PushFilter(Blur(8))` strip, which has no public Rune CPU equivalent,
/// so the strip is excluded from both sides of the paired scene.
fn paired_scene_shadow() -> PairedScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.95, g=0.95, b=0.96)),
  ]
  for index in 0..<4 {
    let x = 22.0 + (index % 2).to_double() * 238.0
    let y = 22.0 + (index / 2).to_double() * 238.0
    commands.push(
      @core.DrawCommand::DrawShadow(
        @core.ShadowSpec::new(
          rect=paired_rounded(x, y, 210.0, 210.0, 22.0),
          color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=0.35),
          offset=@core.Point::new(x=0.0, y=8.0),
          blur_radius=14.0,
          spread=0.0,
        ),
      ),
    )
    commands.push(
      @core.DrawCommand::FillRoundedRect(
        paired_rounded(x, y, 210.0, 210.0, 22.0),
        @core.Color::rgba(r=1.0, g=1.0, b=1.0),
      ),
    )
  }
  {
    id: "shadow",
    description: "four analytic rounded drop shadows with white fills (paired subset: blur-filter strip excluded, no Rune public equivalent)",
    commands,
  }
}

///|
fn paired_image_source() -> String {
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
fn paired_scene_image() -> PairedScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.94, g=0.95, b=0.97)),
  ]
  let source = paired_image_source()
  for row in 0..<2 {
    for column in 0..<4 {
      let x = 8.0 + column.to_double() * 124.0
      let y = 40.0 + row.to_double() * 206.0
      commands.push(
        @core.DrawCommand::DrawImage(
          @core.ImageRun::new(
            source,
            paired_rect(x, y, 120.0, 180.0),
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
fn paired_scene_clip() -> PairedScene {
  let commands : Array[@core.DrawCommand] = [
    @core.DrawCommand::Clear(@core.Color::rgba(r=0.96, g=0.97, b=0.99)),
  ]
  for band in 0..<4 {
    let x = 8.0 + band.to_double() * 124.0
    commands.push(
      @core.DrawCommand::PushClip(paired_rect(x, 8.0, 116.0, 496.0)),
    )
    for index in 0..<18 {
      let y = 12.0 + index.to_double() * 28.0
      commands.push(
        @core.DrawCommand::FillRoundedRect(
          paired_rounded(x - 24.0, y, 164.0, 22.0, 11.0),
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
fn paired_scene_layer() -> PairedScene {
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
        paired_rounded(x, 60.0 + index.to_double() * 70.0, 260.0, 230.0, 32.0),
        paired_linear(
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
        paired_rounded(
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
fn paired_scenes() -> Array[PairedScene] {
  [
    paired_scene_rect(),
    paired_scene_rounded(),
    paired_scene_gradient(),
    paired_scene_shadow(),
    paired_scene_image(),
    paired_scene_clip(),
    paired_scene_layer(),
  ]
}
