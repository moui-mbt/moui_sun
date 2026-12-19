///|
fn bilinear_opaque_source_fixture(width : Int32, height : Int32) -> Pixmap {
  let pixmap = Pixmap::new(width, height)
  for y in 0..<height {
    for x in 0..<width {
      let checker = (x / 8 + y / 8) % 2 == 0
      let color = if checker {
        Color::new(r=32, g=96, b=210, a=255)
      } else {
        Color::new(r=236, g=244, b=255, a=255)
      }
      pixmap.set_pixel(x, y, color)
    }
  }
  pixmap
}

///|
fn bilinear_alpha_source_fixture(
  width : Int32,
  height : Int32,
  salt : Int32,
) -> Pixmap {
  let pixmap = Pixmap::new(width, height)
  for y in 0..<height {
    for x in 0..<width {
      let index = (x * 7 + y * 13 + salt) % 91
      let alpha = match index % 7 {
        0 => 0
        1 => 1
        2 => 37
        3 => 128
        4 => 254
        5 => 255
        _ => (index * 11 + salt) % 256
      }
      pixmap.set_pixel(
        x,
        y,
        Color::new(
          r=((index * 17 + y * 5 + salt) % 256).to_byte(),
          g=((index * 29 + x * 7 + salt) % 256).to_byte(),
          b=((index * 43 + y * 3 + salt) % 256).to_byte(),
          a=alpha.to_byte(),
        ),
      )
    }
  }
  pixmap
}

///|
fn bilinear_destination_fixture(
  width : Int32,
  height : Int32,
  salt : Int32,
  opaque_destination : Bool,
) -> Pixmap {
  let pixmap = Pixmap::new(width, height)
  for y in 0..<height {
    for x in 0..<width {
      let index = (x * 11 + y * 19 + salt) % 97
      let alpha = if opaque_destination {
        255
      } else {
        match index % 6 {
          0 => 0
          1 => 1
          2 => 37
          3 => 128
          4 => 254
          _ => 255
        }
      }
      pixmap.set_pixel(
        x,
        y,
        Color::new(
          r=((index * 23 + salt) % 256).to_byte(),
          g=((index * 31 + salt * 3) % 256).to_byte(),
          b=((index * 37 + salt * 5) % 256).to_byte(),
          a=alpha.to_byte(),
        ),
      )
    }
  }
  pixmap
}

///|
fn canvas_with_bilinear_destination(destination : Pixmap) -> Canvas {
  let canvas = Canvas::new(destination.get_width(), destination.get_height())
  let pixmap = canvas.get_pixmap()
  for y in 0..<destination.get_height() {
    for x in 0..<destination.get_width() {
      pixmap.set_pixel(x, y, destination.get_pixel(x, y))
    }
  }
  canvas
}

///|
/// Literal per-pixel path before the bilinear fast path: sample through
/// `sample_bilinear_rect`, scale alpha through the filter/opacity path, then
/// blend with `blend_pixel_with_mode`.
fn bilinear_rect_blit_reference(
  destination : Pixmap,
  src : Pixmap,
  src_rect : PixelRect,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  paint : Paint,
) -> Pixmap {
  let reference = destination.copy()
  let src_bounds = PixelRect::new(
    x=0,
    y=0,
    width=src.get_width(),
    height=src.get_height(),
  )
  match src_rect.clip_to(src_bounds) {
    Some(rect) => {
      let x_start = x.max(0)
      let y_start = y.max(0)
      let x_end = (x + width).min(destination.get_width())
      let y_end = (y + height).min(destination.get_height())
      for py in y_start..<y_end {
        let src_y = rect.y.to_double() +
          scaled_source_position(py - y, height, rect.height)
        for px in x_start..<x_end {
          let src_x = rect.x.to_double() +
            scaled_source_position(px - x, width, rect.width)
          let color = sample_source_color_with_filter(
            sample_bilinear_rect(src, src_x, src_y, rect),
            paint.filter,
            paint.opacity,
          )
          if should_blend_source_color(color, paint.blend_mode) {
            reference.blend_pixel_with_mode(px, py, color, paint.blend_mode)
          }
        }
      }
    }
    None => ()
  }
  reference
}

///|
test "bilinear rect fast path matches per-pixel reference" {
  let sources : Array[Pixmap] = [
    bilinear_opaque_source_fixture(9, 6),
    bilinear_alpha_source_fixture(9, 6, 13),
  ]
  let destinations : Array[Pixmap] = [
    bilinear_destination_fixture(20, 20, 41, true),
    bilinear_destination_fixture(20, 20, 29, false),
  ]
  let rect_specs : Array[(Int32, Int32, Int32, Int32)] = [
    (0, 0, 9, 6),
    (1, 1, 5, 4),
    (-2, -1, 12, 8),
  ]
  let scales : Array[(Int32, Int32)] = [(5, 4), (11, 15), (23, 19)]
  let positions : Array[(Int32, Int32)] = [(-2, 1), (1, -2), (3, 2)]
  let opacities : Array[Double] = [0.0, 0.37, 0.7, 0.95, 1.0]
  for source in sources {
    for destination in destinations {
      for rect_spec in rect_specs {
        let src_rect = PixelRect::new(
          x=rect_spec.0,
          y=rect_spec.1,
          width=rect_spec.2,
          height=rect_spec.3,
        )
        for scale in scales {
          let dst_width = scale.0
          let dst_height = scale.1
          for position in positions {
            let dst_x = position.0
            let dst_y = position.1
            for opacity in opacities {
              let paint = Paint::new().set_opacity(opacity)
              let reference = bilinear_rect_blit_reference(
                destination, source, src_rect, dst_x, dst_y, dst_width, dst_height,
                paint,
              )
              let canvas = canvas_with_bilinear_destination(destination)
              canvas.draw_scaled_pixmap_rect_bilinear(
                source, src_rect, dst_x, dst_y, dst_width, dst_height, paint,
              )
              let actual = canvas.get_pixmap()
              for py in 0..<20 {
                for px in 0..<20 {
                  assert_eq(
                    actual.get_pixel(px, py),
                    reference.get_pixel(px, py),
                  )
                }
              }
            }
          }
        }
      }
    }
  }
}

///|
fn bilinear_full_blit_reference(
  destination : Pixmap,
  src : Pixmap,
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
  paint : Paint,
) -> Pixmap {
  let reference = destination.copy()
  let x_start = x.max(0)
  let y_start = y.max(0)
  let x_end = (x + width).min(destination.get_width())
  let y_end = (y + height).min(destination.get_height())
  for py in y_start..<y_end {
    let src_y = scaled_source_position(py - y, height, src.get_height())
    for px in x_start..<x_end {
      let src_x = scaled_source_position(px - x, width, src.get_width())
      let color = sample_source_color_with_filter(
        sample_bilinear(src, src_x, src_y),
        paint.filter,
        paint.opacity,
      )
      if should_blend_source_color(color, paint.blend_mode) {
        reference.blend_pixel_with_mode(px, py, color, paint.blend_mode)
      }
    }
  }
  reference
}

///|
test "bilinear full-pixmap fast path matches per-pixel reference" {
  let sources : Array[Pixmap] = [
    bilinear_opaque_source_fixture(9, 6),
    bilinear_alpha_source_fixture(9, 6, 7),
  ]
  let destinations : Array[Pixmap] = [
    bilinear_destination_fixture(16, 16, 19, true),
    bilinear_destination_fixture(16, 16, 31, false),
  ]
  let scales : Array[(Int32, Int32)] = [(3, 4), (11, 13), (19, 17)]
  let positions : Array[(Int32, Int32)] = [(-1, 0), (2, -1), (4, 3)]
  let opacities : Array[Double] = [0.0, 0.37, 0.7, 0.95, 1.0]
  for source in sources {
    for destination in destinations {
      for scale in scales {
        let dst_width = scale.0
        let dst_height = scale.1
        for position in positions {
          let dst_x = position.0
          let dst_y = position.1
          for opacity in opacities {
            let paint = Paint::new().set_opacity(opacity)
            let reference = bilinear_full_blit_reference(
              destination, source, dst_x, dst_y, dst_width, dst_height, paint,
            )
            let canvas = canvas_with_bilinear_destination(destination)
            canvas.draw_scaled_pixmap_bilinear(
              source, dst_x, dst_y, dst_width, dst_height, paint,
            )
            let actual = canvas.get_pixmap()
            for py in 0..<16 {
              for px in 0..<16 {
                assert_eq(actual.get_pixel(px, py), reference.get_pixel(px, py))
              }
            }
          }
        }
      }
    }
  }
}
