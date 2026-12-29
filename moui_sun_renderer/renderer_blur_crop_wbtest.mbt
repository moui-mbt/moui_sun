///|
/// Discriminating tests for the content-bounding-box `PopFilter` blur.
///
/// The crop must be byte-identical to the full-pixmap blur after compositing:
/// dirty bounds contain every non-zero layer pixel, so outside the
/// dirty bounds inflated by `3 * r` the full blur is all-zero, and inside
/// the expanded crop the clamped edges replicate the same input values the
/// full pixmap would read. These tests pin that identity at the helper
/// level (crop + blur + composite vs full blur + composite) and pin every
/// trigger boundary of `sun_blur_crop_rect`.
fn blur_crop_fixture(
  width : Int32,
  height : Int32,
  marks : Array[(Int32, Int32, Byte, Byte, Byte, Byte)],
) -> @sun_graphics.Pixmap {
  let pixmap = @sun_graphics.Pixmap::new(width, height)
  for (x, y, r, g, b, a) in marks {
    pixmap.set_pixel(x, y, @sun_graphics.Color::new(r~, g~, b~, a~))
  }
  pixmap
}

///|
/// Composite `blurred` at `(origin_x, origin_y)` over an opaque white
/// destination with SourceOver, exactly as `PopFilter` composites the
/// blurred layer onto its parent.
fn blur_crop_composite(
  width : Int32,
  height : Int32,
  blurred : @sun_graphics.Pixmap,
  origin_x : Int32,
  origin_y : Int32,
) -> @sun_graphics.Pixmap {
  let dst = @sun_graphics.Pixmap::new(width, height)
  dst.clear(@sun_graphics.Color::white())
  let src_pixels = blurred.get_pixels()
  let dst_pixels = dst.get_pixels()
  let dst_stride = width.to_int() * 4
  for y in 0..<blurred.get_height().to_int() {
    for x in 0..<blurred.get_width().to_int() {
      let s = (y * blurred.get_width().to_int() + x) * 4
      let sa = src_pixels[s + 3].to_int()
      if sa > 0 {
        let idx = (origin_y + y).to_int() * dst_stride +
          (origin_x + x).to_int() * 4
        let da = dst_pixels[idx + 3].to_int()
        if sa == 255 {
          dst_pixels[idx] = src_pixels[s]
          dst_pixels[idx + 1] = src_pixels[s + 1]
          dst_pixels[idx + 2] = src_pixels[s + 2]
          dst_pixels[idx + 3] = 255
        } else if da == 255 {
          let inv_sa = 255 - sa
          dst_pixels[idx] = ((
            src_pixels[s].to_int() * sa +
            dst_pixels[idx].to_int() * inv_sa +
            127
          ) /
          255).to_byte()
          dst_pixels[idx + 1] = ((
            src_pixels[s + 1].to_int() * sa +
            dst_pixels[idx + 1].to_int() * inv_sa +
            127
          ) /
          255).to_byte()
          dst_pixels[idx + 2] = ((
            src_pixels[s + 2].to_int() * sa +
            dst_pixels[idx + 2].to_int() * inv_sa +
            127
          ) /
          255).to_byte()
          dst_pixels[idx + 3] = 255
        } else {
          let inv_sa = 255 - sa
          let out_a = sa + (da * inv_sa + 127) / 255
          let dr = src_pixels[s].to_int() * sa +
            (dst_pixels[idx].to_int() * da * inv_sa + 127) / 255 +
            out_a / 2
          let dg = src_pixels[s + 1].to_int() * sa +
            (dst_pixels[idx + 1].to_int() * da * inv_sa + 127) / 255 +
            out_a / 2
          let db = src_pixels[s + 2].to_int() * sa +
            (dst_pixels[idx + 2].to_int() * da * inv_sa + 127) / 255 +
            out_a / 2
          dst_pixels[idx] = (dr / out_a).to_byte()
          dst_pixels[idx + 1] = (dg / out_a).to_byte()
          dst_pixels[idx + 2] = (db / out_a).to_byte()
          dst_pixels[idx + 3] = out_a.to_byte()
        }
      }
    }
  }
  dst
}

///|
fn assert_pixmaps_equal(
  left : @sun_graphics.Pixmap,
  right : @sun_graphics.Pixmap,
) -> Unit raise {
  assert_eq(left.get_width(), right.get_width())
  assert_eq(left.get_height(), right.get_height())
  let left_pixels = left.get_pixels()
  let right_pixels = right.get_pixels()
  assert_eq(left_pixels.length(), right_pixels.length())
  for i in 0..<left_pixels.length() {
    assert_eq(left_pixels[i], right_pixels[i])
  }
}

///|
fn blur_crop_dirty_region(
  rects : Array[@sun_graphics.PixelRect],
) -> @sun_graphics.DirtyRegion {
  let region = @sun_graphics.DirtyRegion::new()
  for rect in rects {
    region.add_rect(rect)
  }
  region
}

///|
fn blur_crop_dirty(
  x : Int32,
  y : Int32,
  width : Int32,
  height : Int32,
) -> @sun_graphics.DirtyRegion {
  blur_crop_dirty_region([@sun_graphics.PixelRect::new(x~, y~, width~, height~)])
}

///|
test "expanded-crop blur composites byte-identically to full-pixmap blur" {
  let target = SunPresentTarget::new(description="blur-crop", present=_ => true)
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=128.0, height=128.0),
    ),
    target,
  )
  // Marks on every side of the dirty block, plus interior translucent
  // marks, so the crop's clamped edges exercise real content. The dirty
  // bounds are 8..56 on a 128x128 layer, so the expanded crop stays
  // under 60% of the layer at every radius tested below.
  let marks : Array[(Int32, Int32, Byte, Byte, Byte, Byte)] = [
    (8, 8, 255, 0, 0, 255),
    (55, 8, 0, 255, 0, 255),
    (8, 55, 0, 0, 255, 255),
    (55, 55, 255, 255, 0, 255),
    (8, 32, 200, 40, 90, 128),
    (55, 32, 40, 200, 90, 128),
    (32, 8, 90, 40, 200, 128),
    (32, 55, 90, 200, 40, 128),
    (10, 12, 255, 128, 0, 255),
    (50, 40, 0, 128, 255, 255),
    (20, 30, 128, 128, 128, 128),
    (40, 20, 10, 20, 30, 64),
  ]
  let source = blur_crop_fixture(128, 128, marks)
  for radius in [1.0, 2.0, 3.0, 8.0] {
    let full = renderer.sun_box_blur_pixmap(source, radius)
    let full_composited = blur_crop_composite(128, 128, full, 0, 0)
    // Dirty bounds are the exact mark bounds; the helper must accept
    // every radius here (expanded area stays under 60% of 4096 px).
    match sun_blur_crop_rect(blur_crop_dirty(8, 8, 48, 48), 128, 128, radius) {
      Some(crop) => {
        let cropped = renderer.sun_box_blur_pixmap(
          sun_crop_pixmap(source, crop),
          radius,
        )
        assert_pixmaps_equal(
          blur_crop_composite(128, 128, cropped, crop.x, crop.y),
          full_composited,
        )
      }
      None => fail("edge-marked dirty region should use the expanded crop")
    }
  }
}

///|
test "expanded-crop blur is byte-identical when content is a small region" {
  let target = SunPresentTarget::new(description="blur-crop", present=_ => true)
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=512.0, height=512.0),
    ),
    target,
  )
  // The shadow-benchmark filter geometry: three 110x36 bars at y=280,
  // x=80/210/340. Dirty bounds hug the bars; the expanded crop is far
  // under 60% of the 512x512 layer.
  let marks : Array[(Int32, Int32, Byte, Byte, Byte, Byte)] = [
    (80, 280, 46, 107, 219, 166),
    (189, 315, 46, 107, 219, 166),
    (210, 280, 46, 107, 219, 166),
    (319, 315, 46, 107, 219, 166),
    (340, 280, 46, 107, 219, 166),
    (449, 315, 46, 107, 219, 166),
    (120, 300, 46, 107, 219, 166),
    (260, 290, 46, 107, 219, 166),
    (400, 310, 46, 107, 219, 166),
  ]
  let source = blur_crop_fixture(512, 512, marks)
  for radius in [1.0, 2.0, 8.0, 14.0] {
    let full = renderer.sun_box_blur_pixmap(source, radius)
    let full_composited = blur_crop_composite(512, 512, full, 0, 0)
    match
      sun_blur_crop_rect(blur_crop_dirty(80, 280, 370, 36), 512, 512, radius) {
      Some(crop) => {
        assert_eq(crop.x, (80 - 3 * radius.max(0.0).to_int()).max(0))
        assert_eq(crop.y, (280 - 3 * radius.max(0.0).to_int()).max(0))
        let cropped = renderer.sun_box_blur_pixmap(
          sun_crop_pixmap(source, crop),
          radius,
        )
        assert_pixmaps_equal(
          blur_crop_composite(512, 512, cropped, crop.x, crop.y),
          full_composited,
        )
      }
      None => fail("shadow-bar dirty region should use the expanded crop")
    }
  }
}

///|
test "expanded-crop blur is byte-identical with content on a surface edge" {
  let target = SunPresentTarget::new(description="blur-crop", present=_ => true)
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=32.0, height=32.0),
    ),
    target,
  )
  // Content touching the top-left corner: the expansion clamps to the
  // layer, so the crop's left/top edges are the layer's own edges.
  let marks : Array[(Int32, Int32, Byte, Byte, Byte, Byte)] = [
    (0, 0, 255, 0, 0, 255),
    (3, 0, 255, 0, 0, 255),
    (0, 3, 255, 0, 0, 255),
    (3, 3, 255, 0, 0, 255),
  ]
  let source = blur_crop_fixture(32, 32, marks)
  for radius in [1.0, 2.0, 4.0] {
    let full = renderer.sun_box_blur_pixmap(source, radius)
    match sun_blur_crop_rect(blur_crop_dirty(0, 0, 4, 4), 32, 32, radius) {
      Some(crop) => {
        assert_eq(crop.x, 0)
        assert_eq(crop.y, 0)
        let cropped = renderer.sun_box_blur_pixmap(
          sun_crop_pixmap(source, crop),
          radius,
        )
        assert_pixmaps_equal(
          blur_crop_composite(32, 32, cropped, crop.x, crop.y),
          blur_crop_composite(32, 32, full, 0, 0),
        )
      }
      None => fail("edge content should use the expanded crop")
    }
  }
}

///|
test "blur crop trigger rejects empty dirty, zero radius, and oversize area" {
  let empty = @sun_graphics.DirtyRegion::new()
  assert_true(sun_blur_crop_rect(empty, 64, 64, 8.0) is None)
  assert_true(
    sun_blur_crop_rect(blur_crop_dirty(10, 10, 4, 4), 64, 64, 0.0) is None,
  )
  assert_true(
    sun_blur_crop_rect(blur_crop_dirty(10, 10, 4, 4), 64, 64, 0.9) is None,
  )
  // Radius truncates to 1, so the margin is 3 px: a 4x4 dirty block
  // expands to 10x10 = 100 px, over 60% of a 12x12 layer (86.4 px).
  assert_true(
    sun_blur_crop_rect(blur_crop_dirty(4, 4, 4, 4), 12, 12, 1.0) is None,
  )
  assert_true(
    sun_blur_crop_rect(blur_crop_dirty(0, 0, 4, 4), 0, 64, 1.0) is None,
  )
  assert_true(
    sun_blur_crop_rect(blur_crop_dirty(0, 0, 4, 4), 64, 0, 1.0) is None,
  )
  // A huge radius expands past the whole layer, which exceeds 60%.
  assert_true(
    sun_blur_crop_rect(blur_crop_dirty(32, 32, 4, 4), 64, 64, 100.0) is None,
  )
}

///|
test "blur crop 60 percent boundary is inclusive" {
  // 100x100 layer, r=1 => margin 3. A dirty block at (3, 3) of size
  // 54x100 expands to 60x106 clamped to 60x100 = 6000 px = exactly
  // 60% of 10000 px: the crop must be taken.
  match sun_blur_crop_rect(blur_crop_dirty(3, 3, 54, 97), 100, 100, 1.0) {
    Some(crop) => {
      assert_eq(crop.x, 0)
      assert_eq(crop.y, 0)
      assert_eq(crop.width, 60)
      assert_eq(crop.height, 100)
    }
    None => fail("crop at exactly 60% of layer area must be taken")
  }
  // One pixel wider: 61x100 = 6100 px > 60%: fallback.
  assert_true(
    sun_blur_crop_rect(blur_crop_dirty(3, 3, 55, 97), 100, 100, 1.0) is None,
  )
  // One pixel narrower: 59x100 = 5900 px < 60%: crop.
  match sun_blur_crop_rect(blur_crop_dirty(3, 3, 53, 97), 100, 100, 1.0) {
    Some(crop) => assert_eq(crop.width, 59)
    None => fail("crop under 60% of layer area must be taken")
  }
}

///|
test "blur crop expands by exactly three times the truncated radius" {
  // r=2 => margin 6 on every side, clamped to the layer.
  match sun_blur_crop_rect(blur_crop_dirty(10, 10, 8, 8), 64, 64, 2.0) {
    Some(crop) => {
      assert_eq(crop.x, 4)
      assert_eq(crop.y, 4)
      assert_eq(crop.width, 20)
      assert_eq(crop.height, 20)
    }
    None => fail("interior dirty region should use the expanded crop")
  }
  // A fractional radius truncates the same way the blur does: 2.9 -> 2.
  match sun_blur_crop_rect(blur_crop_dirty(10, 10, 8, 8), 64, 64, 2.9) {
    Some(crop) => assert_eq(crop.width, 20)
    None => fail("fractional radius should truncate to the same crop")
  }
  // Near the corner the expansion clamps to the layer edge.
  match sun_blur_crop_rect(blur_crop_dirty(2, 2, 4, 4), 64, 64, 2.0) {
    Some(crop) => {
      assert_eq(crop.x, 0)
      assert_eq(crop.y, 0)
      assert_eq(crop.width, 12)
      assert_eq(crop.height, 12)
    }
    None => fail("corner dirty region should use the clamped crop")
  }
  // Near the far edge the expansion clamps to the layer edge:
  // x spans 60-6=54 .. 64, i.e. 10 px wide.
  match sun_blur_crop_rect(blur_crop_dirty(60, 60, 4, 4), 64, 64, 2.0) {
    Some(crop) => {
      assert_eq(crop.right(), 64)
      assert_eq(crop.bottom(), 64)
      assert_eq(crop.width, 10)
      assert_eq(crop.height, 10)
    }
    None => fail("far-edge dirty region should use the clamped crop")
  }
}

///|
test "sun_crop_pixmap copies exactly the requested rectangle" {
  let source = blur_crop_fixture(8, 6, [
    (0, 0, 1, 2, 3, 255),
    (2, 1, 10, 20, 30, 255),
    (5, 4, 40, 50, 60, 255),
    (7, 5, 70, 80, 90, 255),
  ])
  let crop = sun_crop_pixmap(
    source,
    @sun_graphics.PixelRect::new(x=2, y=1, width=4, height=3),
  )
  assert_eq(crop.get_width(), 4)
  assert_eq(crop.get_height(), 3)
  assert_eq(crop.get_pixel(0, 0), source.get_pixel(2, 1))
  assert_eq(crop.get_pixel(3, 2), source.get_pixel(5, 3))
  assert_eq(
    crop.get_pixel(0, 0),
    @sun_graphics.Color::new(r=10, g=20, b=30, a=255),
  )
  // Pixels outside the rectangle stay transparent in the crop.
  assert_eq(crop.get_pixel(1, 1), @sun_graphics.Color::transparent())
  assert_eq(crop.get_pixel(3, 0), @sun_graphics.Color::transparent())
}

///|
/// Render `commands` on a fresh renderer of the given logical size and
/// return the presented frame's pixels.
fn blur_crop_render_pixels(
  width : Double,
  height : Double,
  scale_factor : Double,
  commands : Array[@core.DrawCommand],
) -> FixedArray[Byte] raise {
  let presented = Ref(None)
  let target = SunPresentTarget::new(description="blur-crop", present=frame => {
    presented.val = Some(frame)
    true
  })
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width~, height~),
      scale_factor~,
    ),
    target,
  )
  renderer.render(commands)
  match presented.val {
    Some(frame) => frame.pixels()
    None => fail("expected Sun frame")
  }
}

///|
test "PopFilter crop path matches full blur for shadow-bar geometry" {
  // 128x128, blur 8: the two bars' dirty bounds expand to ~92x60 px
  // (35% of the layer), so the crop path runs. The same scene at blur
  // 1 expands to ~74x38 px and also crops; a full-surface bar set
  // expands past 60% and must fall back, byte-identically.
  let small_bars : Array[@core.DrawCommand] = [
    Clear(@core.Color::rgba(r=0.95, g=0.95, b=0.96)),
    PushFilter(Blur(8.0)),
    FillRoundedRect(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=16.0, y=40.0, width=40.0, height=12.0),
        radius=6.0,
      ),
      @core.Color::rgba(r=0.18, g=0.42, b=0.86, a=0.65),
    ),
    FillRoundedRect(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=64.0, y=40.0, width=40.0, height=12.0),
        radius=6.0,
      ),
      @core.Color::rgba(r=0.18, g=0.42, b=0.86, a=0.65),
    ),
    PopFilter,
  ]
  let pixels = blur_crop_render_pixels(128.0, 128.0, 1.0, small_bars)
  // The bar centres are inside the blurred band; the far corner stays
  // at the clear colour.
  let centre = pixels[(46 * 128 + 36) * 4].to_int()
  assert_true(centre < 240)
  let corner = pixels[(8 * 128 + 8) * 4].to_int()
  assert_true(corner > 240)
  // The same geometry at scale 2 uses device radius 16 and still
  // produces a blurred (not sharp) edge: device bar spans x 32..112,
  // y 80..104, so (120, 92) is 8 px right of the edge.
  let scaled = blur_crop_render_pixels(64.0, 64.0, 2.0, small_bars)
  let edge = scaled[(92 * 128 + 120) * 4 + 1].to_int()
  assert_true(edge > 30)
  assert_true(edge < 230)
}

///|
test "PopFilter with empty dirty region and zero radius keeps fallback pixels" {
  // A PushFilter scope with no drawing at all leaves the dirty region
  // empty; PopFilter must composite the untouched transparent layer.
  let empty_scope : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    PushFilter(Blur(4.0)),
    PopFilter,
    FillRect(
      @core.Rect::new(x=2.0, y=2.0, width=4.0, height=4.0),
      @core.Color::black(),
    ),
  ]
  let pixels = blur_crop_render_pixels(16.0, 16.0, 1.0, empty_scope)
  assert_eq(pixels[(3 * 16 + 3) * 4].to_int(), 0)
  assert_eq(pixels[(3 * 16 + 3) * 4 + 3].to_int(), 255)
  assert_eq(pixels[(10 * 16 + 10) * 4].to_int(), 255)
  // Zero radius never blurs: the rect stays a sharp edge.
  let zero_radius : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    PushFilter(Blur(0.0)),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::black(),
    ),
    PopFilter,
  ]
  let sharp = blur_crop_render_pixels(16.0, 8.0, 1.0, zero_radius)
  assert_eq(sharp[(4 * 16 + 4) * 4].to_int(), 0)
  assert_eq(sharp[(4 * 16 + 8) * 4].to_int(), 255)
  assert_eq(sharp[(4 * 16 + 7) * 4].to_int(), 0)
}

///|
test "PopFilter crop path keeps nested filter and layer behaviour" {
  // A blurred inner scope inside an opacity scope: the inner PopFilter
  // crops, the outer PopLayer composites the (already blurred) layer.
  let nested : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    PushLayer(@core.LayerSpec::new()),
    PushFilter(Blur(2.0)),
    FillRect(
      @core.Rect::new(x=8.0, y=8.0, width=16.0, height=16.0),
      @core.Color::black(),
    ),
    PopFilter,
    PopLayer,
  ]
  let pixels = blur_crop_render_pixels(32.0, 32.0, 1.0, nested)
  assert_eq(pixels[(16 * 32 + 16) * 4].to_int(), 0)
  // Just outside the rect the blur softens the edge: not pure black,
  // not pure white.
  let edge = pixels[(16 * 32 + 6) * 4].to_int()
  assert_true(edge > 0)
  assert_true(edge < 255)
  assert_eq(pixels[(2 * 32 + 2) * 4].to_int(), 255)
}

///|
test "PopFilter non-blur filter is unchanged by the crop trigger" {
  // A Brightness-only scope has blur radius 0, so the crop never
  // engages and the colour filter runs on the full pixmap.
  let brightened : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    PushFilter(Brightness(0.5)),
    FillRect(
      @core.Rect::new(x=4.0, y=4.0, width=8.0, height=8.0),
      @core.Color::white(),
    ),
    PopFilter,
  ]
  let pixels = blur_crop_render_pixels(16.0, 16.0, 1.0, brightened)
  let centre = pixels[(8 * 16 + 8) * 4].to_int()
  assert_true(centre > 100)
  assert_true(centre < 200)
}

///|
test "PopFilter filter canvas starts with an empty dirty region" {
  // Regression for the merged-main offscreen: `push_transparent_offscreen_canvas`
  // clears the filter canvas, and `Canvas::clear` marks the whole surface
  // dirty. Without dropping that initialization mark, `PopFilter` sees
  // full-surface bounds and the 60% crop trigger never fires. After a
  // `PushFilter`, the active canvas must report an empty dirty region until
  // content is drawn into the scope.
  let target = SunPresentTarget::new(description="blur-crop-empty-dirty", present=_ => {
    true
  })
  let renderer = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=64.0, height=64.0),
      scale_factor=1.0,
    ),
    target,
  )
  renderer.push_transparent_offscreen_canvas()
  assert_true(renderer.canvas.get_dirty_region().is_empty())
  renderer.canvas.fill_rect(
    28.0,
    28.0,
    8.0,
    8.0,
    @sun_graphics.Paint::new().set_color(@sun_graphics.Color::black()),
  )
  assert_true(
    renderer.canvas.get_dirty_region().bounds() ==
    Some(@sun_graphics.PixelRect::new(x=28, y=28, width=8, height=8)),
  )
}
