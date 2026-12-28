///|
/// Precomputed paint-sampling state for one draw operation.
///
/// Shader geometry lives in user space while rasterisation walks device pixels,
/// so a shader paint must map every sample back through the inverse canvas
/// transform. Hoisting that inverse out of the pixel loops is what makes a
/// large gradient fill cost sampling instead of a matrix inversion per pixel.
/// Solid paints have no positional dependence at all: their filter and opacity
/// are folded into one constant colour up front.
priv struct PaintSampler {
  paint : Paint
  inverse : Transform?
  is_solid : Bool
  constant : Color
  linear : SunLinearGradientSampler?
}

///|
/// Precomputed geometry for a plain linear gradient with no local shader
/// transform, filter, or opacity. These are the dominant control-surface
/// shaders, and their sample is a handful of arithmetic operations once the
/// vector constants are hoisted out of the pixel loop.
priv struct SunLinearGradientSampler {
  x0 : Double
  y0 : Double
  dx : Double
  dy : Double
  length_sq : Double
  start_color : Color
  end_color : Color
  spread : PaintShaderSpread
}

///|
/// Build the sampling state for one draw operation.
fn Canvas::paint_sampler(self : Canvas, paint : Paint) -> PaintSampler {
  if paint.has_shader() {
    // An identity transform needs no mapping; skipping it keeps the common
    // untransformed draw identical to the fallback path.
    let inverse = if self.transform == Transform::identity() {
      None
    } else {
      self.transform.inverse()
    }
    let linear = match paint.shader {
      Some(shader) =>
        if paint.filter is None &&
          paint.opacity == 1.0 &&
          shader.transform_valid &&
          shader.local_from_device is None {
          match shader.kind {
            LinearGradient(gradient) => {
              let dx = gradient.x1 - gradient.x0
              let dy = gradient.y1 - gradient.y0
              Some({
                x0: gradient.x0,
                y0: gradient.y0,
                dx,
                dy,
                length_sq: dx * dx + dy * dy,
                start_color: gradient.start_color,
                end_color: gradient.end_color,
                spread: gradient.spread,
              })
            }
            _ => None
          }
        } else {
          None
        }
      None => None
    }
    { paint, inverse, is_solid: false, constant: Color::transparent(), linear, }
  } else {
    {
      paint,
      inverse: None,
      is_solid: true,
      constant: paint.sample_color(0.0, 0.0),
      linear: None,
    }
  }
}

///|
fn SunLinearGradientSampler::sample(
  self : SunLinearGradientSampler,
  x : Double,
  y : Double,
) -> Color {
  self.sample_mapped(x, y)
}

///|
/// Sample a precomputed linear gradient at user-space coordinates the caller
/// has already mapped through the inverse canvas transform, using the exact
/// `t` expression of `SunLinearGradientSampler::sample`. Callers that step
/// the mapped coordinates along a device row keep this expression order, so
/// their colours stay bit-identical to per-pixel `Transform::apply` sampling.
fn SunLinearGradientSampler::sample_mapped(
  self : SunLinearGradientSampler,
  sx : Double,
  sy : Double,
) -> Color {
  let t = if self.length_sq > 0.000000001 {
    apply_shader_spread(
      ((sx - self.x0) * self.dx + (sy - self.y0) * self.dy) / self.length_sq,
      self.spread,
    )
  } else {
    0.0
  }
  lerp_gradient_color(self.start_color, self.end_color, t)
}

///|
/// Sample the precomputed paint state at one device-space pixel centre.
fn PaintSampler::sample(self : PaintSampler, x : Double, y : Double) -> Color {
  if self.is_solid {
    return self.constant
  }
  match self.linear {
    Some(linear) => {
      let (sample_x, sample_y) = match self.inverse {
        Some(inverse) => inverse.apply(x, y)
        None => (x, y)
      }
      return linear.sample(sample_x, sample_y)
    }
    None => ()
  }
  match self.inverse {
    Some(inverse) => {
      let (user_x, user_y) = inverse.apply(x, y)
      self.paint.sample_color(user_x, user_y)
    }
    None => self.paint.sample_color(x, y)
  }
}

///|
/// Draw a filled rectangle
pub fn Canvas::fill_rect(
  self : Canvas,
  x : Double,
  y : Double,
  w : Double,
  h : Double,
  paint : Paint,
) -> Unit {
  guard paint.style is Fill else { return }
  guard w > 0.0 && h > 0.0 else { return }

  if self.transform == Transform::identity() {
    if !is_pixel_aligned_rect(x, y, w, h) {
      self.fill_path(Path::new().add_rect(x, y, w, h), paint)
      return
    }
    let ix = x.to_int()
    let iy = y.to_int()
    let iw = w.to_int()
    let ih = h.to_int()
    self.fill_device_rect(ix, iy, ix + iw, iy + ih, paint)
    return
  }

  // A rect stays axis aligned after scale+translate, including fractional
  // translations. Rasterise it directly in device space when every mapped
  // edge is an integer (within a sub-pixel epsilon). Otherwise keep the
  // supersampled path so fractional edges keep their anti-aliasing. Rotation
  // and shear leave b/c non-zero and always stay on fill_path.
  match axis_aligned_device_rect(self.transform, x, y, w, h) {
    Some(bounds) =>
      self.fill_device_rect(bounds.0, bounds.1, bounds.2, bounds.3, paint)
    None => self.fill_path(Path::new().add_rect(x, y, w, h), paint)
  }
}

///|
/// Map a user-space rectangle through an axis-aligned transform.
///
/// Returns clamped-free device bounds as `(left, top, right, bottom)` when the
/// transform is scale+translate and all four mapped edges land on integer
/// device pixels. The epsilon only absorbs floating-point noise (~1e-6 px);
/// a genuinely fractional edge is left to `fill_path` so AA is unchanged.
fn axis_aligned_device_rect(
  transform : Transform,
  x : Double,
  y : Double,
  w : Double,
  h : Double,
) -> (Int32, Int32, Int32, Int32)? {
  guard transform.b == 0.0 && transform.c == 0.0 else { return None }
  guard transform.a != 0.0 && transform.d != 0.0 else { return None }
  let x0 = transform.a * x + transform.tx
  let x1 = transform.a * (x + w) + transform.tx
  let y0 = transform.d * y + transform.ty
  let y1 = transform.d * (y + h) + transform.ty
  let left = x0.min(x1)
  let right = x0.max(x1)
  let top = y0.min(y1)
  let bottom = y0.max(y1)
  guard is_device_pixel_edge(left) &&
    is_device_pixel_edge(right) &&
    is_device_pixel_edge(top) &&
    is_device_pixel_edge(bottom) else {
    return None
  }
  let left_int = snap_device_pixel(left)
  let right_int = snap_device_pixel(right)
  let top_int = snap_device_pixel(top)
  let bottom_int = snap_device_pixel(bottom)
  guard left_int < right_int && top_int < bottom_int else { return None }
  Some((left_int, top_int, right_int, bottom_int))
}

///|
fn is_device_pixel_edge(value : Double) -> Bool {
  value == value && (value - (value + 0.5).floor()).abs() <= 0.000001
}

///|
fn snap_device_pixel(value : Double) -> Int32 {
  (value + 0.5).floor().to_int()
}

///|
/// Fill a clipped device-space rectangle with a solid or shader paint.
///
/// Full-coverage pixel centres are sampled exactly like `fill_path` at 16/16
/// coverage, so the fast path is pixel-identical for pixel-aligned rects.
fn Canvas::fill_device_rect(
  self : Canvas,
  x_start : Int32,
  y_start : Int32,
  x_end : Int32,
  y_end : Int32,
  paint : Paint,
) -> Unit {
  let (x_start, y_start, x_end, y_end) = clipped_int_bounds(
    self, x_start, y_start, x_end, y_end,
  )
  guard x_start < x_end && y_start < y_end else { return }

  if paint.has_shader() {
    let sampler = self.paint_sampler(paint)
    let mut dirty_x_start = x_end
    let mut dirty_y_start = y_end
    let mut dirty_x_end = x_start
    let mut dirty_y_end = y_start
    for py in y_start..<y_end {
      for px in x_start..<x_end {
        let color = sampler.sample(px.to_double() + 0.5, py.to_double() + 0.5)
        guard should_blend_source_color(color, paint.blend_mode) else {
          continue
        }
        self.pixmap.blend_pixel_with_mode(px, py, color, paint.blend_mode)
        dirty_x_start = dirty_x_start.min(px)
        dirty_y_start = dirty_y_start.min(py)
        dirty_x_end = dirty_x_end.max(px + 1)
        dirty_y_end = dirty_y_end.max(py + 1)
      }
    }
    if dirty_x_start < dirty_x_end && dirty_y_start < dirty_y_end {
      self.mark_dirty_bounds(
        dirty_x_start, dirty_y_start, dirty_x_end, dirty_y_end,
      )
    }
  } else {
    let color = paint.sample_color(0.0, 0.0)
    guard should_blend_source_color(color, paint.blend_mode) else { return }
    self.pixmap.blend_rect_with_mode(
      x_start,
      y_start,
      x_end - x_start,
      y_end - y_start,
      color,
      paint.blend_mode,
    )
    self.mark_dirty_bounds(x_start, y_start, x_end, y_end)
  }
}

///|
fn is_pixel_aligned_rect(
  x : Double,
  y : Double,
  w : Double,
  h : Double,
) -> Bool {
  is_pixel_aligned_value(x) &&
  is_pixel_aligned_value(y) &&
  is_pixel_aligned_value(w) &&
  is_pixel_aligned_value(h)
}

///|
fn is_pixel_aligned_value(value : Double) -> Bool {
  value == value.to_int().to_double()
}

///|
/// Draw a filled rounded rectangle.
pub fn Canvas::fill_rounded_rect(
  self : Canvas,
  x : Double,
  y : Double,
  w : Double,
  h : Double,
  radius : Double,
  paint : Paint,
) -> Unit {
  guard w > 0.0 && h > 0.0 else { return }
  if self.fill_rounded_rect_coverage(x, y, w, h, radius, paint) {
    return
  }
  self.fill_path(Path::new().add_rounded_rect(x, y, w, h, radius), paint)
}

///|
/// Draw a filled rounded rectangle with independent corner radii.
pub fn Canvas::fill_rounded_rect_corners(
  self : Canvas,
  x : Double,
  y : Double,
  w : Double,
  h : Double,
  top_left : Double,
  top_right : Double,
  bottom_right : Double,
  bottom_left : Double,
  paint : Paint,
) -> Unit {
  guard w > 0.0 && h > 0.0 else { return }
  self.fill_path(
    Path::new().add_rounded_rect_corners(
      x, y, w, h, top_left, top_right, bottom_right, bottom_left,
    ),
    paint,
  )
}

///|
/// Draw a filled circle.
pub fn Canvas::fill_circle(
  self : Canvas,
  cx : Double,
  cy : Double,
  radius : Double,
  paint : Paint,
) -> Unit {
  guard radius > 0.0 else { return }
  self.fill_path(Path::new().add_circle(cx, cy, radius), paint)
}

///|
/// Draw a filled ellipse.
pub fn Canvas::fill_ellipse(
  self : Canvas,
  cx : Double,
  cy : Double,
  rx : Double,
  ry : Double,
  paint : Paint,
) -> Unit {
  guard rx > 0.0 && ry > 0.0 else { return }
  self.fill_path(Path::new().add_ellipse(cx, cy, rx, ry), paint)
}

///|
/// Draw a filled polygon.
pub fn Canvas::fill_polygon(
  self : Canvas,
  points : Array[Point],
  paint : Paint,
) -> Unit {
  guard points.length() >= 3 else { return }
  self.fill_path(Path::new().add_polygon(points), paint)
}

///|
/// Draw a filled pie slice.
pub fn Canvas::fill_pie(
  self : Canvas,
  cx : Double,
  cy : Double,
  radius : Double,
  start_angle : Double,
  sweep_angle : Double,
  paint : Paint,
) -> Unit {
  guard radius > 0.0 && sweep_angle != 0.0 else { return }
  self.fill_path(
    Path::new().add_pie(cx, cy, radius, start_angle, sweep_angle),
    paint,
  )
}

///|
/// Draw a stroked rectangle.
pub fn Canvas::stroke_rect(
  self : Canvas,
  x : Double,
  y : Double,
  w : Double,
  h : Double,
  paint : Paint,
) -> Unit {
  guard w > 0.0 && h > 0.0 else { return }
  self.stroke_path(Path::new().add_rect(x, y, w, h), paint)
}

///|
/// Draw a stroked line segment.
pub fn Canvas::stroke_line(
  self : Canvas,
  x0 : Double,
  y0 : Double,
  x1 : Double,
  y1 : Double,
  paint : Paint,
) -> Unit {
  self.stroke_path(Path::new().move_to(x0, y0).line_to(x1, y1), paint)
}

///|
/// Draw a stroked open polyline.
pub fn Canvas::stroke_polyline(
  self : Canvas,
  points : Array[Point],
  paint : Paint,
) -> Unit {
  guard points.length() >= 2 else { return }
  self.stroke_path(Path::new().add_polyline(points), paint)
}

///|
/// Draw a stroked closed polygon.
pub fn Canvas::stroke_polygon(
  self : Canvas,
  points : Array[Point],
  paint : Paint,
) -> Unit {
  guard points.length() >= 3 else { return }
  self.stroke_path(Path::new().add_polygon(points), paint)
}

///|
/// Draw a stroked circular arc.
pub fn Canvas::stroke_arc(
  self : Canvas,
  cx : Double,
  cy : Double,
  radius : Double,
  start_angle : Double,
  sweep_angle : Double,
  paint : Paint,
) -> Unit {
  guard radius > 0.0 && sweep_angle != 0.0 else { return }
  self.stroke_path(
    Path::new().add_arc(cx, cy, radius, start_angle, sweep_angle),
    paint,
  )
}

///|
/// Draw a stroked circle.
pub fn Canvas::stroke_circle(
  self : Canvas,
  cx : Double,
  cy : Double,
  radius : Double,
  paint : Paint,
) -> Unit {
  guard radius > 0.0 else { return }
  self.stroke_path(Path::new().add_circle(cx, cy, radius), paint)
}

///|
/// Draw a stroked ellipse.
pub fn Canvas::stroke_ellipse(
  self : Canvas,
  cx : Double,
  cy : Double,
  rx : Double,
  ry : Double,
  paint : Paint,
) -> Unit {
  guard rx > 0.0 && ry > 0.0 else { return }
  self.stroke_path(Path::new().add_ellipse(cx, cy, rx, ry), paint)
}

///|
/// Count how many of the 4x4 samples inside one pixel are covered by the
/// current scanline's precomputed edge intersections.
///
/// `is_point_in_edges` answers the same question per sample by walking every
/// edge and recomputing its ray intersection for each pixel. The crossing
/// edges and their intersections depend only on `sample_y`, so fill_path
/// hoists that work to one pass per sample row. The sample and edge order stay
/// unchanged, and non-crossing edges cannot affect winding.
fn sun_coverage_rows_contain(
  x : Double,
  sample_count : Int32,
  row_x : Array[FixedArray[Double]],
  row_winding : Array[FixedArray[Int32]],
  row_count : FixedArray[Int32],
  even_odd : Bool,
) -> Int32 {
  let sample_count_double = sample_count.to_double()
  let mut covered = 0
  for sy in 0..<sample_count {
    let crossings_x = row_x[sy]
    let crossings_winding = row_winding[sy]
    let count = row_count[sy]
    for sx in 0..<sample_count {
      let sample_x = x + (sx.to_double() + 0.5) / sample_count_double
      if even_odd {
        let mut inside = false
        for index in 0..<count {
          if crossings_x[index] > sample_x {
            inside = !inside
          }
        }
        if inside {
          covered = covered + 1
        }
      } else {
        let mut winding = 0
        for index in 0..<count {
          if crossings_x[index] > sample_x {
            winding = winding + crossings_winding[index]
          }
        }
        if winding != 0 {
          covered = covered + 1
        }
      }
    }
  }
  covered
}

///|
/// Count covered 4x4 samples from sorted crossing rows.
///
/// Sample x coordinates increase monotonically across pixels and within each
/// pixel, so one cursor per sample row advances through crossings once instead
/// of rescanning every crossing for all sixteen samples of every pixel. The
/// cursor leaves only crossings strictly greater than `sample_x`, preserving
/// the original odd-even parity and non-zero suffix winding decisions.
fn sun_coverage_rows_contain_sorted(
  x : Double,
  sample_count : Int32,
  row_x : Array[FixedArray[Double]],
  row_suffix_winding : Array[FixedArray[Int32]],
  row_count : FixedArray[Int32],
  row_cursor : FixedArray[Int32],
  even_odd : Bool,
) -> Int32 {
  let sample_count_double = sample_count.to_double()
  let mut covered = 0
  // For the 4x4 grid, the first sample is x + 0.125 and the last is
  // x + 0.875. After advancing past crossings at or before the first
  // sample, if the next crossing is strictly beyond the last sample (or
  // none remains), the cursor cannot move for the other three samples.
  // Evaluate the parity or suffix-winding decision once and add four
  // covered samples (or none). The strict `>` keeps a crossing exactly
  // on the last sample in the per-sample loop, where it advances.
  let first_sample_x = if sample_count == 4 {
    x + 0.125
  } else {
    x + 0.5 / sample_count_double
  }
  let last_sample_x = x + 0.875
  for sy in 0..<sample_count {
    let crossings_x = row_x[sy]
    let suffix_winding = row_suffix_winding[sy]
    let count = row_count[sy]
    let mut cursor = row_cursor[sy]
    while cursor < count && crossings_x[cursor] <= first_sample_x {
      cursor = cursor + 1
    }
    let interior_decision = sample_count == 4 &&
      (cursor == count || crossings_x[cursor] > last_sample_x)
    if interior_decision {
      if even_odd {
        if (count - cursor) % 2 == 1 {
          covered = covered + 4
        }
      } else if suffix_winding[cursor] != 0 {
        covered = covered + 4
      }
    } else {
      for sx in 0..<sample_count {
        let sample_x = x + (sx.to_double() + 0.5) / sample_count_double
        while cursor < count && crossings_x[cursor] <= sample_x {
          cursor = cursor + 1
        }
        if even_odd {
          if (count - cursor) % 2 == 1 {
            covered = covered + 1
          }
        } else if suffix_winding[cursor] != 0 {
          covered = covered + 1
        }
      }
    }
    row_cursor[sy] = cursor
  }
  covered
}

///|
/// Fill a path with the given paint
pub fn Canvas::fill_path(self : Canvas, path : Path, paint : Paint) -> Unit {
  guard paint.style is Fill && !path.is_empty() else { return }
  let edges = path_to_edges(path, self.transform)
  guard edges.length() > 0 else { return }

  let (min_x_value, min_y_value, max_x_value, max_y_value) = path_bounds(edges)
  let (x_start, y_start, x_end, y_end) = clipped_int_bounds(
    self,
    min_x_value.to_int(),
    min_y_value.to_int(),
    max_x_value.to_int() + 1,
    max_y_value.to_int() + 1,
  )
  guard x_start < x_end && y_start < y_end else { return }
  let sample_count = 4
  let sample_count_sq = sample_count * sample_count
  let sample_count_double = sample_count.to_double()
  let sampler = self.paint_sampler(paint)
  // A linear gradient drawn through a non-identity canvas transform is
  // sampled through the inverse transform once per covered pixel. The
  // inverse is affine, so on one device row the user-space coordinates
  // advance by a constant step (`inverse.a`, `inverse.c`) per pixel;
  // `fill_path` precomputes the row's first coordinate and steps it,
  // re-anchoring with `Transform::apply` every 32 pixels and after any
  // coverage gap so repeated addition cannot drift by 1 ULP from the
  // direct `a*x + b*y + tx` evaluation. Only the linear fast path under
  // SourceOver qualifies; every other paint keeps `sampler.sample`.
  let rotated_linear : (SunLinearGradientSampler, Transform)? = match
    sampler.linear {
    Some(linear) =>
      match sampler.inverse {
        Some(inverse) if paint.blend_mode is SourceOver =>
          Some((linear, inverse))
        _ => None
      }
    None => None
  }
  // Solid SourceOver paints over an opaque destination reduce to one
  // single-rounding lerp per channel whose weight is the paint's own alpha
  // scaled by the pixel's 4x4 coverage. Precompute one table per distinct
  // weight (at most 16) so the rotated and other generic-path fills stop
  // paying three divisions per covered pixel; non-opaque destinations and
  // shader paints keep `blend_coverage_source_over_pixel`.
  let solid_path = sampler.is_solid && paint.blend_mode is SourceOver
  let solid_lerp_tables : FixedArray[SunSolidLerp?] = if solid_path {
    let tables : FixedArray[SunSolidLerp?] = FixedArray::make(
      sample_count_sq + 1,
      None,
    )
    for covered in 1..<=sample_count_sq {
      let coverage = coverage_to_byte(covered, sample_count_sq).to_int()
      let weight = (sampler.constant.a.to_int() * coverage + 127) / 255
      tables[covered] = if weight > 0 {
        Some(SunSolidLerp::new(sampler.constant.with_alpha(clamp_byte(weight))))
      } else {
        None
      }
    }
    tables
  } else {
    FixedArray::make(1, None)
  }
  let row_x : Array[FixedArray[Double]] = []
  let row_winding : Array[FixedArray[Int32]] = []
  let row_suffix_winding : Array[FixedArray[Int32]] = []
  for _ in 0..<sample_count {
    row_x.push(FixedArray::make(edges.length(), 0.0))
    row_winding.push(FixedArray::make(edges.length(), 0))
    row_suffix_winding.push(FixedArray::make(edges.length() + 1, 0))
  }
  let row_count = FixedArray::make(sample_count, 0)
  let row_cursor = FixedArray::make(sample_count, 0)
  let even_odd = paint.fill_rule is EvenOdd
  // Sample rows advance monotonically, so the active set only ever admits
  // an edge once and drops it once; crossings are still computed only
  // through `edge_crosses_ray` and `edge_intersection_x`.
  let active_edges = SunActiveEdgeSet::new(edges)
  for y in y_start..<y_end {
    let mut row_fallback = false
    for sy in 0..<sample_count {
      let sample_y = y.to_double() +
        (sy.to_double() + 0.5) / sample_count_double
      active_edges.advance(sample_y)
      let crossings_x = row_x[sy]
      let crossings_winding = row_winding[sy]
      let mut count = 0
      let mut has_nan = false
      for active_index in 0..<active_edges.active_count {
        let edge = active_edges.active[active_index]
        if edge_crosses_ray(edge, sample_y) {
          let crossing_x = edge_intersection_x(edge, sample_y)
          crossings_x[count] = crossing_x
          crossings_winding[count] = if edge.y1 > edge.y0 { 1 } else { -1 }
          if crossing_x.is_nan() {
            has_nan = true
          }
          count = count + 1
        }
      }
      row_count[sy] = count
      if has_nan {
        row_fallback = true
      } else {
        for index in 1..<count {
          let mut current = index
          while current > 0 && crossings_x[current - 1] > crossings_x[current] {
            let left_x = crossings_x[current - 1]
            crossings_x[current - 1] = crossings_x[current]
            crossings_x[current] = left_x
            let left_winding = crossings_winding[current - 1]
            crossings_winding[current - 1] = crossings_winding[current]
            crossings_winding[current] = left_winding
            current = current - 1
          }
        }
        let suffix_winding = row_suffix_winding[sy]
        suffix_winding[count] = 0
        let mut winding_sum = 0
        for offset in 1..<=count {
          let index = count - offset
          winding_sum = winding_sum + crossings_winding[index]
          suffix_winding[index] = winding_sum
        }
        row_cursor[sy] = 0
      }
    }
    let mut row_dirty_start = x_end
    let mut row_dirty_end = x_start
    // Row-level user-space coordinates for the rotated linear fast path.
    // `row_sx`/`row_sy` hold the coordinate of the last covered pixel;
    // `row_step` counts covered pixels since the last direct `apply`
    // anchor, and any uncovered pixel forces a fresh anchor so a gap
    // never inherits a stepped coordinate.
    let mut row_sx = 0.0
    let mut row_sy = 0.0
    let mut row_step = 32
    for x in x_start..<x_end {
      let covered = if row_fallback {
        sun_coverage_rows_contain(
          x.to_double(),
          sample_count,
          row_x,
          row_winding,
          row_count,
          even_odd,
        )
      } else {
        sun_coverage_rows_contain_sorted(
          x.to_double(),
          sample_count,
          row_x,
          row_suffix_winding,
          row_count,
          row_cursor,
          even_odd,
        )
      }
      if covered > 0 {
        let did_blend = if solid_path {
          match solid_lerp_tables[covered] {
            Some(table) => {
              let pixels = self.pixmap.pixels
              let offset = (y * self.pixmap.width + x) * 4
              if pixels[offset + 3].to_int() == 255 {
                pixels[offset] = table.red[pixels[offset].to_int()]
                pixels[offset + 1] = table.green[pixels[offset + 1].to_int()]
                pixels[offset + 2] = table.blue[pixels[offset + 2].to_int()]
                true
              } else {
                blend_coverage_source_over_pixel(
                  self.pixmap,
                  x,
                  y,
                  sampler.constant,
                  covered,
                  sample_count_sq,
                )
              }
            }
            None => false
          }
        } else {
          let color = match rotated_linear {
            Some((linear, inverse)) => {
              if row_step >= 32 {
                let (anchored_x, anchored_y) = inverse.apply(
                  x.to_double() + 0.5,
                  y.to_double() + 0.5,
                )
                row_sx = anchored_x
                row_sy = anchored_y
                row_step = 0
              } else {
                row_sx = row_sx + inverse.a
                row_sy = row_sy + inverse.c
                row_step = row_step + 1
              }
              linear.sample_mapped(row_sx, row_sy)
            }
            None => sampler.sample(x.to_double() + 0.5, y.to_double() + 0.5)
          }
          if paint.blend_mode is SourceOver {
            blend_coverage_source_over_pixel(
              self.pixmap,
              x,
              y,
              color,
              covered,
              sample_count_sq,
            )
          } else {
            blend_coverage_pixel(
              self.pixmap,
              x,
              y,
              color,
              covered,
              sample_count_sq,
              paint.blend_mode,
            )
          }
        }
        if did_blend {
          row_dirty_start = row_dirty_start.min(x)
          row_dirty_end = row_dirty_end.max(x + 1)
        }
      } else {
        row_step = 32
      }
    }
    if row_dirty_start < row_dirty_end {
      self.mark_dirty_bounds(row_dirty_start, y, row_dirty_end, y + 1)
    }
  }
}

///|
/// Draw a stroked rounded rectangle.
pub fn Canvas::stroke_rounded_rect(
  self : Canvas,
  x : Double,
  y : Double,
  w : Double,
  h : Double,
  radius : Double,
  paint : Paint,
) -> Unit {
  guard w > 0.0 && h > 0.0 else { return }
  if self.stroke_rounded_rect_coverage(x, y, w, h, radius, paint) {
    return
  }
  self.stroke_path(Path::new().add_rounded_rect(x, y, w, h, radius), paint)
}

///|
/// Draw a stroked rounded rectangle with independent corner radii.
pub fn Canvas::stroke_rounded_rect_corners(
  self : Canvas,
  x : Double,
  y : Double,
  w : Double,
  h : Double,
  top_left : Double,
  top_right : Double,
  bottom_right : Double,
  bottom_left : Double,
  paint : Paint,
) -> Unit {
  guard w > 0.0 && h > 0.0 else { return }
  self.stroke_path(
    Path::new().add_rounded_rect_corners(
      x, y, w, h, top_left, top_right, bottom_right, bottom_left,
    ),
    paint,
  )
}

///|
/// Stroke a path with the given paint
pub fn Canvas::stroke_path(self : Canvas, path : Path, paint : Paint) -> Unit {
  guard paint.style is Stroke && !path.is_empty() else { return }
  guard paint.stroke_width > 0.0 else { return }
  match self.transform.inverse() {
    Some(device_to_local) =>
      self.stroke_path_with_local_metrics(path, paint, device_to_local)
    None => self.stroke_path_with_device_metrics(path, paint)
  }
}

///|
fn Canvas::stroke_path_with_local_metrics(
  self : Canvas,
  path : Path,
  paint : Paint,
  device_to_local : Transform,
) -> Unit {
  let solid_stroke_path = path_to_stroke_path(path, Transform::identity())
  guard solid_stroke_path.edges.length() > 0 else { return }
  let stroke_path = apply_stroke_dash(
    solid_stroke_path,
    paint.stroke_dash_pattern,
    paint.stroke_dash_offset,
  )
  guard stroke_path.edges.length() > 0 else { return }

  let half_width = paint.stroke_width / 2.0
  let bounds_outset = stroke_bounds_outset(
    half_width,
    paint.stroke_cap,
    paint.stroke_join,
    paint.miter_limit,
  )
  let (min_x_value, min_y_value, max_x_value, max_y_value) = path_bounds(
    stroke_path.edges,
  )
  let (left, top, right, bottom) = transformed_rect_bounds(
    self.transform,
    min_x_value - bounds_outset,
    min_y_value - bounds_outset,
    max_x_value - min_x_value + bounds_outset * 2.0,
    max_y_value - min_y_value + bounds_outset * 2.0,
  )
  let (x_start, y_start, x_end, y_end) = clipped_int_bounds(
    self, left, top, right, bottom,
  )
  guard x_start < x_end && y_start < y_end else { return }
  let sample_count = 4
  let sample_count_sq = sample_count * sample_count
  let sample_count_double = sample_count.to_double()
  let sampler = self.paint_sampler(paint)

  for y in y_start..<y_end {
    let mut row_dirty_start = x_end
    let mut row_dirty_end = x_start
    for x in x_start..<x_end {
      let mut covered = 0
      for sy in 0..<sample_count {
        for sx in 0..<sample_count {
          let sample_x = x.to_double() +
            (sx.to_double() + 0.5) / sample_count_double
          let sample_y = y.to_double() +
            (sy.to_double() + 0.5) / sample_count_double
          let (local_x, local_y) = device_to_local.apply(sample_x, sample_y)
          if is_point_on_stroke(
              local_x,
              local_y,
              stroke_path,
              half_width,
              paint.stroke_cap,
              paint.stroke_join,
              paint.miter_limit,
            ) {
            covered = covered + 1
          }
        }
      }
      if covered > 0 {
        let color = sampler.sample(x.to_double() + 0.5, y.to_double() + 0.5)
        let did_blend = if paint.blend_mode is SourceOver {
          blend_coverage_source_over_pixel(
            self.pixmap,
            x,
            y,
            color,
            covered,
            sample_count_sq,
          )
        } else {
          blend_coverage_pixel(
            self.pixmap,
            x,
            y,
            color,
            covered,
            sample_count_sq,
            paint.blend_mode,
          )
        }
        if did_blend {
          row_dirty_start = row_dirty_start.min(x)
          row_dirty_end = row_dirty_end.max(x + 1)
        }
      }
    }
    if row_dirty_start < row_dirty_end {
      self.mark_dirty_bounds(row_dirty_start, y, row_dirty_end, y + 1)
    }
  }
}

///|
fn Canvas::stroke_path_with_device_metrics(
  self : Canvas,
  path : Path,
  paint : Paint,
) -> Unit {
  let solid_stroke_path = path_to_stroke_path(path, self.transform)
  guard solid_stroke_path.edges.length() > 0 else { return }
  let stroke_scale = stroke_metric_scale(self.transform)
  let stroke_path = apply_stroke_dash(
    solid_stroke_path,
    scaled_stroke_dash_pattern(paint.stroke_dash_pattern, stroke_scale),
    paint.stroke_dash_offset * stroke_scale,
  )
  guard stroke_path.edges.length() > 0 else { return }

  let half_width = paint.stroke_width * stroke_scale / 2.0
  let bounds_outset = stroke_bounds_outset(
    half_width,
    paint.stroke_cap,
    paint.stroke_join,
    paint.miter_limit,
  )
  let (min_x_value, min_y_value, max_x_value, max_y_value) = path_bounds(
    stroke_path.edges,
  )
  let (x_start, y_start, x_end, y_end) = clipped_int_bounds(
    self,
    (min_x_value - bounds_outset).to_int(),
    (min_y_value - bounds_outset).to_int(),
    (max_x_value + bounds_outset).to_int() + 1,
    (max_y_value + bounds_outset).to_int() + 1,
  )
  guard x_start < x_end && y_start < y_end else { return }
  let sample_count = 4
  let sample_count_sq = sample_count * sample_count
  let sample_count_double = sample_count.to_double()
  let sampler = self.paint_sampler(paint)

  for y in y_start..<y_end {
    let mut row_dirty_start = x_end
    let mut row_dirty_end = x_start
    for x in x_start..<x_end {
      let mut covered = 0
      for sy in 0..<sample_count {
        for sx in 0..<sample_count {
          let sample_x = x.to_double() +
            (sx.to_double() + 0.5) / sample_count_double
          let sample_y = y.to_double() +
            (sy.to_double() + 0.5) / sample_count_double
          if is_point_on_stroke(
              sample_x,
              sample_y,
              stroke_path,
              half_width,
              paint.stroke_cap,
              paint.stroke_join,
              paint.miter_limit,
            ) {
            covered = covered + 1
          }
        }
      }
      if covered > 0 {
        let color = sampler.sample(x.to_double() + 0.5, y.to_double() + 0.5)
        let did_blend = if paint.blend_mode is SourceOver {
          blend_coverage_source_over_pixel(
            self.pixmap,
            x,
            y,
            color,
            covered,
            sample_count_sq,
          )
        } else {
          blend_coverage_pixel(
            self.pixmap,
            x,
            y,
            color,
            covered,
            sample_count_sq,
            paint.blend_mode,
          )
        }
        if did_blend {
          row_dirty_start = row_dirty_start.min(x)
          row_dirty_end = row_dirty_end.max(x + 1)
        }
      }
    }
    if row_dirty_start < row_dirty_end {
      self.mark_dirty_bounds(row_dirty_start, y, row_dirty_end, y + 1)
    }
  }
}

///|
fn stroke_bounds_outset(
  half_width : Double,
  stroke_cap : StrokeCap,
  stroke_join : StrokeJoin,
  miter_limit : Double,
) -> Double {
  let cap_extension = match stroke_cap {
    Butt => 0.0
    Round | Square => half_width
  }
  let join_extension = match stroke_join {
    Miter => half_width * (miter_limit - 1.0).max(0.0)
    Round | Bevel => 0.0
  }
  half_width + cap_extension.max(join_extension)
}

///|
fn stroke_metric_scale(transform : Transform) -> Double {
  let x_scale = (transform.a * transform.a + transform.c * transform.c).sqrt()
  let y_scale = (transform.b * transform.b + transform.d * transform.d).sqrt()
  let scale = x_scale.max(y_scale)
  guard scale == scale && scale > 0.0 else { return 1.0 }
  scale
}

///|
fn scaled_stroke_dash_pattern(
  pattern : Array[Double],
  scale : Double,
) -> Array[Double] {
  guard pattern.length() > 0 && scale != 1.0 else { return pattern }
  let scaled = []
  for value in pattern {
    scaled.push(value * scale)
  }
  scaled
}
