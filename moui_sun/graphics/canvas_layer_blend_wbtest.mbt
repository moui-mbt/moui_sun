///|
fn layer_blend_fixture(width : Int32, height : Int32, salt : Int32) -> Pixmap {
  let pixmap = Pixmap::new(width, height)
  for y in 0..<height {
    for x in 0..<width {
      let index = (x * 5 + y * 9 + salt) % 97
      let alpha = match index % 7 {
        0 => 0
        1 => 1
        2 => 37
        3 => 128
        4 => 254
        5 => 255
        _ => index * 11 % 256
      }
      pixmap.set_pixel(
        x,
        y,
        Color::new(
          r=((index * 37 + salt) % 256).to_byte(),
          g=((index * 61 + salt * 3) % 256).to_byte(),
          b=((index * 83 + salt * 7) % 256).to_byte(),
          a=alpha.to_byte(),
        ),
      )
    }
  }
  pixmap
}

///|
/// The pre-optimization path: per pixel `get_pixel`, paint sampling, guarded
/// blend, and `set_pixel`.
fn layer_blend_reference(
  dst : Pixmap,
  src : Pixmap,
  x : Int32,
  y : Int32,
  paint : Paint,
) -> Pixmap {
  let reference = dst.copy()
  let x_start = x.max(0)
  let y_start = y.max(0)
  let x_end = (x + src.get_width()).min(dst.get_width())
  let y_end = (y + src.get_height()).min(dst.get_height())
  for py in y_start..<y_end {
    for px in x_start..<x_end {
      let color = paint.sample_source_color(src.get_pixel(px - x, py - y))
      if should_blend_source_color(color, paint.blend_mode) {
        reference.blend_pixel_with_mode(px, py, color, paint.blend_mode)
      }
    }
  }
  reference
}

///|
test "Multiply/Screen pixmap composite matches the per-pixel reference" {
  let modes : Array[BlendMode] = [Multiply, Screen]
  let opacities : Array[Double] = [0.0, 0.37, 0.7, 1.0]
  let positions : Array[(Int32, Int32)] = [(-2, 1), (1, -2), (3, 2)]
  for mode in modes {
    for opacity in opacities {
      let source = layer_blend_fixture(9, 7, 13)
      for position in positions {
        let (x, y) = position
        let destination = layer_blend_fixture(8, 8, 41)
        let paint = Paint::new().set_blend_mode(mode).set_opacity(opacity)
        let reference = layer_blend_reference(destination, source, x, y, paint)
        let canvas = Canvas::new(8, 8)
        let fast = canvas.get_pixmap()
        for py in 0..<8 {
          for px in 0..<8 {
            fast.set_pixel(px, py, destination.get_pixel(px, py))
          }
        }
        canvas.draw_pixmap(source, x, y, paint)
        for py in 0..<8 {
          for px in 0..<8 {
            assert_eq(fast.get_pixel(px, py), reference.get_pixel(px, py))
          }
        }
      }
    }
  }
}

///|
test "Multiply/Screen rect composite preserves source offsets" {
  let source = layer_blend_fixture(11, 9, 7)
  let destination = layer_blend_fixture(10, 10, 29)
  let src_rect = PixelRect::new(x=2, y=1, width=7, height=6)
  for mode in [Multiply, Screen] {
    let paint = Paint::new().set_blend_mode(mode).set_opacity(0.63)
    let reference = destination.copy()
    let x = 3
    let y = 2
    let x_end = (x + src_rect.width).min(reference.get_width())
    let y_end = (y + src_rect.height).min(reference.get_height())
    for py in y..<y_end {
      for px in x..<x_end {
        let src_x = src_rect.x + px - x
        let src_y = src_rect.y + py - y
        let color = paint.sample_source_color(source.get_pixel(src_x, src_y))
        if should_blend_source_color(color, mode) {
          reference.blend_pixel_with_mode(px, py, color, mode)
        }
      }
    }
    let canvas = Canvas::new(10, 10)
    let fast = canvas.get_pixmap()
    for py in 0..<10 {
      for px in 0..<10 {
        fast.set_pixel(px, py, destination.get_pixel(px, py))
      }
    }
    canvas.draw_pixmap_rect(source, src_rect, x, y, paint)
    for py in 0..<10 {
      for px in 0..<10 {
        assert_eq(fast.get_pixel(px, py), reference.get_pixel(px, py))
      }
    }
  }
}

///|
/// SourceOver pixmap composite matches the per-pixel reference, including
/// the opaque-destination single-rounding lerp fast path: an all-opaque
/// destination exercises it on every pixel, while the mixed-alpha fixture
/// keeps the general Porter-Duff path.
test "SourceOver pixmap composite matches the per-pixel reference" {
  let opacities : Array[Double] = [0.0, 0.37, 0.7, 1.0]
  let positions : Array[(Int32, Int32)] = [(-2, 1), (1, -2), (3, 2)]
  let opaque_destination = Pixmap::new(8, 8)
  for y in 0..<8 {
    for x in 0..<8 {
      let index = (x * 5 + y * 9 + 41) % 97
      opaque_destination.set_pixel(
        x,
        y,
        Color::new(
          r=((index * 37 + 41) % 256).to_byte(),
          g=((index * 61 + 123) % 256).to_byte(),
          b=((index * 83 + 287) % 256).to_byte(),
          a=255,
        ),
      )
    }
  }
  for opacity in opacities {
    let source = layer_blend_fixture(9, 7, 13)
    for position in positions {
      let (x, y) = position
      let paint = Paint::new().set_blend_mode(SourceOver).set_opacity(opacity)
      for destination in [opaque_destination, layer_blend_fixture(8, 8, 41)] {
        let reference = layer_blend_reference(destination, source, x, y, paint)
        let canvas = Canvas::new(8, 8)
        let fast = canvas.get_pixmap()
        for py in 0..<8 {
          for px in 0..<8 {
            fast.set_pixel(px, py, destination.get_pixel(px, py))
          }
        }
        canvas.draw_pixmap(source, x, y, paint)
        for py in 0..<8 {
          for px in 0..<8 {
            assert_eq(fast.get_pixel(px, py), reference.get_pixel(px, py))
          }
        }
      }
    }
  }
}
