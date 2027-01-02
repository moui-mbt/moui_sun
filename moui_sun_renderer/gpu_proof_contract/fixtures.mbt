///|
/// Backend-neutral pixel probe shared by the internal GPU proof fixtures.
pub struct SunGpuProofPixelProbe {
  label : String
  x : Int32
  y : Int32
  red : Int32
  green : Int32
  blue : Int32
  alpha : Int32
  tolerance : Int32
}

///|
/// A deterministic visual command fixture consumed by Vulkan, GLES, and D3D12.
pub struct SunGpuProofFeature {
  id : String
  width : Int32
  height : Int32
  clear : @core.Color
  commands : Array[@core.DrawCommand]
  probes : Array[SunGpuProofPixelProbe]
}

///|
/// The shared RGBA8 texture upload and composite fixture. The deterministic
/// pattern is four opaque quadrants; the second draw composites it at half
/// opacity over white, and the clip case keeps only the bottom-right quadrant.
pub struct SunGpuTextureProofFixture {
  width : Int32
  height : Int32
  clear : @core.Color
  commands : Array[@core.DrawCommand]
  texture : Bytes
  texture_width : Int32
  texture_height : Int32
  image_x : Double
  image_y : Double
  image_width : Double
  image_height : Double
  composite_x : Double
  composite_y : Double
  composite_width : Double
  composite_height : Double
  composite_opacity : Double
  proof_clip : Bool
  probes : Array[SunGpuProofPixelProbe]
}

///|
pub fn sun_gpu_probe(
  label : String,
  x : Int32,
  y : Int32,
  red : Int32,
  green : Int32,
  blue : Int32,
  tolerance~ : Int32 = 10,
) -> SunGpuProofPixelProbe {
  SunGpuProofPixelProbe::{
    label,
    x,
    y,
    red,
    green,
    blue,
    alpha: 255,
    tolerance,
  }
}

///|
fn sun_gpu_feature(
  id : String,
  commands : Array[@core.DrawCommand],
  probes : Array[SunGpuProofPixelProbe],
) -> SunGpuProofFeature {
  SunGpuProofFeature::{
    id,
    width: 64,
    height: 64,
    clear: @core.Color::white(),
    commands,
    probes,
  }
}

///|
fn sun_gpu_feature_sized(
  id : String,
  width : Int32,
  height : Int32,
  commands : Array[@core.DrawCommand],
  probes : Array[SunGpuProofPixelProbe],
) -> SunGpuProofFeature {
  SunGpuProofFeature::{
    id,
    width,
    height,
    clear: @core.Color::white(),
    commands,
    probes,
  }
}

///|
/// Maps an untransformed local sample point through the affine matrix to the
/// pixel whose centre lands on that transformed point. Each fixture sample
/// below is chosen at a half-pixel local coordinate so the inverse mapping is
/// exact.
fn affine_local_sample_pixel(
  transform : @core.Transform2D,
  local_x : Double,
  local_y : Double,
) -> (Int32, Int32) {
  let screen_x = transform.a * local_x + transform.c * local_y + transform.tx
  let screen_y = transform.b * local_x + transform.d * local_y + transform.ty
  (screen_x.floor().to_int(), screen_y.floor().to_int())
}

///|
pub fn sun_gpu_proof_texture_pattern() -> Bytes {
  Bytes::from_array([
    255, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255, 0, 255, 0, 255, 255, 0, 0, 255,
    255, 0, 0, 255, 0, 255, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255,
    255, 255, 0, 255, 255, 255, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255, 255, 255,
    0, 255, 255, 255, 0, 255,
  ])
}

///|
/// A 4x4 PNG whose quadrants are red, green, blue and yellow (top-left,
/// top-right, bottom-left, bottom-right). It decodes to exactly
/// `sun_gpu_proof_texture_pattern()`, so the `DrawImage` proof below checks
/// the same pixels the internal `texture_composite` fixture does.
pub fn sun_gpu_proof_texture_png_base64() -> String {
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAGklEQVR4nGP4z8DwH4SRIJoAlA8EDGCMIQAAZhYj3TSWLAcAAAAASUVORK5CYII="
}

///|
/// A distinct 4x4 PNG whose left two columns are red and right two columns
/// are blue. The two-image proof uses it for the second native texture slot so
/// a backend that collapses both images onto one upload fails its probes.
pub fn sun_gpu_proof_second_png_base64() -> String {
  "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAYAAACp8Z5+AAAAFElEQVR4nGP4z8DwH4Sh1H8G0gUALFAf4TOCTgoAAAAASUVORK5CYII="
}

///|
/// The public `PushFilter(Blur)` proof: the `shadow` scene from
/// `tests/cpu_bench/scenes.mbt` (duplicated byte-for-byte by
/// `tests/gpu_timing/scenes.mbt`), rendered through the Vulkan public proof
/// path. Four rounded shadow cards sit above a `Blur(8.0)` group of three
/// blue rounded strips. The probes pin the card interior, the offset shadow
/// below a card, the blurred strip centre, and blur spill outside the strip
/// bounds: a point 2 px above the strip top (y=278, strip spans y 280..316)
/// must already be tinted by the separable blur, and a point well outside
/// (y=268) must stay clear. Nested blur scopes are exercised separately by
/// the Vulkan whitebox tests.
pub fn sun_gpu_blur_proof_fixture() -> SunGpuProofFeature {
  let rounded = fn(
    x : Double,
    y : Double,
    width : Double,
    height : Double,
    radius : Double,
  ) -> @core.RoundedRect {
    @core.RoundedRect::new(
      rect=@core.Rect::new(x~, y~, width~, height~),
      radius~,
    )
  }
  let commands : Array[@core.DrawCommand] = [
    Clear(@core.Color::rgba(r=0.95, g=0.95, b=0.96)),
  ]
  for index in 0..<4 {
    let x = 22.0 + (index % 2).to_double() * 238.0
    let y = 22.0 + (index / 2).to_double() * 238.0
    commands.push(
      DrawShadow(
        @core.ShadowSpec::new(
          rect=rounded(x, y, 210.0, 210.0, 22.0),
          color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=0.35),
          offset=@core.Point::new(x=0.0, y=8.0),
          blur_radius=14.0,
          spread=0.0,
        ),
      ),
    )
    commands.push(
      FillRoundedRect(
        rounded(x, y, 210.0, 210.0, 22.0),
        @core.Color::rgba(r=1.0, g=1.0, b=1.0),
      ),
    )
  }
  commands.push(PushFilter(@core.FilterEffect::Blur(8.0)))
  for index in 0..<3 {
    let x = 80.0 + index.to_double() * 130.0
    commands.push(
      FillRoundedRect(
        rounded(x, 280.0, 110.0, 36.0, 18.0),
        @core.Color::rgba(r=0.18, g=0.42, b=0.86, a=0.65),
      ),
    )
  }
  commands.push(PopFilter)
  SunGpuProofFeature::{
    id: "push_filter_blur",
    width: 512,
    height: 512,
    clear: @core.Color::rgba(r=0.95, g=0.95, b=0.96),
    commands,
    probes: [
      sun_gpu_probe(
        "shadow card interior",
        127,
        127,
        255,
        255,
        255,
        tolerance=16,
      ),
      sun_gpu_probe(
        "blurred strip centre",
        135,
        298,
        119,
        159,
        232,
        tolerance=24,
      ),
      sun_gpu_probe(
        "blur spill above strip",
        135,
        278,
        212,
        224,
        244,
        tolerance=32,
      ),
      sun_gpu_probe(
        "blur spill far above strip",
        135,
        268,
        242,
        242,
        245,
        tolerance=12,
      ),
    ],
  }
}

///|
/// The public `DrawImage` proof. The decoded 4x4 PNG is drawn stretched into
/// the 16x16 frame at (8, 8), so each quadrant covers a 8x8 block and the
/// probes sample the centre of each block plus a clear corner outside the
/// frame. Backends render this twice and require byte-identical pixels.
pub fn sun_gpu_image_proof_fixture() -> SunGpuProofFeature {
  SunGpuProofFeature::{
    id: "draw_image_stretch",
    width: 64,
    height: 64,
    clear: @core.Color::white(),
    commands: [
      Clear(@core.Color::white()),
      @core.DrawImage(
        @core.ImageRun::new(
          "texture.png",
          @core.Rect::new(x=8.0, y=8.0, width=16.0, height=16.0),
          fit=@core.Stretch,
        ),
      ),
    ],
    probes: [
      sun_gpu_probe("image red quadrant", 11, 11, 255, 0, 0, tolerance=8),
      sun_gpu_probe("image green quadrant", 19, 11, 0, 255, 0, tolerance=8),
      sun_gpu_probe("image blue quadrant", 11, 19, 0, 0, 255, tolerance=8),
      sun_gpu_probe("image yellow quadrant", 19, 19, 255, 255, 0, tolerance=8),
      sun_gpu_probe("outside image clear", 4, 4, 255, 255, 255, tolerance=8),
    ],
  }
}

///|
/// The bounded one-image affine-transformed public `DrawImage` proof. The
/// decoded 4x4 quadrant PNG is drawn into the local 16x16 image quad at
/// (8, 8) under an active quarter-turn rotation plus non-uniform scale and
/// translation. The transform maps local `(x, y)` to destination
/// `(48 - 2*y, 8 + x)`, so the image parallelogram spans destination x 0..32
/// and y 16..32. The probes are exact interior pixels whose inverse-mapped
/// local points fall inside the four solid quadrants, plus a clear pixel
/// outside the transformed image.
pub struct SunGpuImageTransformProofFixture {
  id : String
  width : Int32
  height : Int32
  clear : @core.Color
  commands : Array[@core.DrawCommand]
  probes : Array[SunGpuProofPixelProbe]
  image_count : Int32
  slot_count : Int32
  probe_count : Int32
}

///|
pub fn sun_gpu_image_transform_proof_fixture() -> SunGpuImageTransformProofFixture {
  let probes = [
    sun_gpu_probe("transformed red quadrant", 28, 18, 255, 0, 0, tolerance=8),
    sun_gpu_probe("transformed green quadrant", 28, 26, 0, 255, 0, tolerance=8),
    sun_gpu_probe("transformed blue quadrant", 12, 18, 0, 0, 255, tolerance=8),
    sun_gpu_probe(
      "transformed yellow quadrant",
      12,
      26,
      255,
      255,
      0,
      tolerance=8,
    ),
    sun_gpu_probe(
      "outside transformed image clear",
      40,
      18,
      255,
      255,
      255,
      tolerance=8,
    ),
  ]
  SunGpuImageTransformProofFixture::{
    id: "draw_image_transform",
    width: 64,
    height: 64,
    clear: @core.Color::white(),
    commands: [
      Clear(@core.Color::white()),
      PushTransform(@core.Transform2D::{
        a: 0.0,
        b: 1.0,
        c: -2.0,
        d: 0.0,
        tx: 48.0,
        ty: 8.0,
      }),
      @core.DrawImage(
        @core.ImageRun::new(
          "transform.png",
          @core.Rect::new(x=8.0, y=8.0, width=16.0, height=16.0),
          fit=@core.Stretch,
        ),
      ),
      PopTransform,
    ],
    probes,
    image_count: 1,
    slot_count: 1,
    probe_count: 5,
  }
}

///|
/// The bounded two-image public `DrawImage` proof. Two distinct decoded 4x4
/// images are uploaded into explicit slots 0 and 1. The quadrant image paints
/// first at (8, 8, 16x16); the red/blue image paints second at (16, 16, 16x16)
/// under a rectangular clip and half opacity. Overlapping pixels therefore
/// prove both independent texture bindings, command/composite order, clip, and
/// opacity, while probes outside both images prove the clear color survives.
pub struct SunGpuTwoImageProofFixture {
  id : String
  width : Int32
  height : Int32
  clear : @core.Color
  commands : Array[@core.DrawCommand]
  probes : Array[SunGpuProofPixelProbe]
  image_count : Int32
  slot_count : Int32
}

///|
pub fn sun_gpu_two_image_proof_fixture() -> SunGpuTwoImageProofFixture {
  SunGpuTwoImageProofFixture::{
    id: "draw_image_two_stretch",
    width: 64,
    height: 64,
    clear: @core.Color::white(),
    commands: [
      Clear(@core.Color::white()),
      @core.DrawImage(
        @core.ImageRun::new(
          "quadrants.png",
          @core.Rect::new(x=8.0, y=8.0, width=16.0, height=16.0),
          fit=@core.Stretch,
        ),
      ),
      PushClip(@core.Rect::new(x=16.0, y=16.0, width=16.0, height=12.0)),
      PushOpacity(0.5),
      @core.DrawImage(
        @core.ImageRun::new(
          "red_blue.png",
          @core.Rect::new(x=16.0, y=16.0, width=16.0, height=16.0),
          fit=@core.Stretch,
        ),
      ),
      PopOpacity,
      PopClip,
    ],
    probes: [
      sun_gpu_probe("first texture red only", 11, 11, 255, 0, 0, tolerance=8),
      sun_gpu_probe("first texture green only", 21, 11, 0, 255, 0, tolerance=8),
      sun_gpu_probe(
        "second texture red over first yellow",
        20,
        20,
        255,
        128,
        0,
        tolerance=12,
      ),
      sun_gpu_probe(
        "second texture blue over white",
        28,
        20,
        128,
        128,
        255,
        tolerance=12,
      ),
      sun_gpu_probe(
        "clip hides lower second draw",
        28,
        29,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe(
        "outside both images clear",
        4,
        4,
        255,
        255,
        255,
        tolerance=8,
      ),
    ],
    image_count: 2,
    slot_count: 2,
  }
}

///|
/// A 128x128 affine completeness fixture with three exactly separated
/// transforms and a popped untransformed restore. The rotation maps the
/// rounded-fill sample `(17.5,17.5)` to pixel centre `(36.5,32.5)`; its rounded
/// corner sample `(2.5,2.5)` to `(39.5,11.5)`, where the rounded SDF is about
/// `0.6066` (clear) even though a square-bounds approximation fills it. The
/// skew maps the stroke band `(12,2)` to `(76.5,61.5)` and the clear interior
/// `(12,18)` to `(84.5,77.5)`. The non-uniform scale maps the shadow samples
/// `(8.5,12.5)`, `(16.5,12.5)`, `(18,12.5)`, `(22,12.5)`, and `(26,12.5)` to
/// pixel centres `(25.5,100.5)` through `(60.5,100.5)`. For
/// `blur_radius=2` and `spread=1`, the wire grows the local quad by `grow=7`;
/// the shader sees the samples shifted by `+7` relative to the grown quad
/// origin, giving inner-shape SDF ratios `-3.75`, `0.25`, `1`, and `3`, then a
/// point outside the grown quad.
fn affine_rotation_skew_rounded_stroke_shadow_feature() -> SunGpuProofFeature {
  let red = @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0)
  let green = @core.Color::rgba(r=0.0, g=1.0, b=0.0, a=1.0)
  let blue = @core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0)
  let black = @core.Color::rgba(r=0.0, g=0.0, b=0.0, a=0.45)
  let rotation = @core.Transform2D::{
    a: 3.0 / 5.0,
    b: 4.0 / 5.0,
    c: -4.0 / 5.0,
    d: 3.0 / 5.0,
    tx: 40.0,
    ty: 8.0,
  }
  let skew = @core.Transform2D::{
    a: 1.0,
    b: 0.0,
    c: 1.0 / 2.0,
    d: 1.0,
    tx: 63.5,
    ty: 59.5,
  }
  let scale = @core.Transform2D::{
    a: 2.0,
    b: 0.0,
    c: 0.0,
    d: 1.0 / 2.0,
    tx: 8.5,
    ty: 94.25,
  }
  let (rotation_inside_x, rotation_inside_y) = affine_local_sample_pixel(
    rotation, 17.5, 17.5,
  )
  let (rotation_corner_x, rotation_corner_y) = affine_local_sample_pixel(
    rotation, 2.5, 2.5,
  )
  let (rotation_bbox_x, rotation_bbox_y) = affine_local_sample_pixel(
    rotation, 15.5, -16.5,
  )
  let (rotation_outside_x, rotation_outside_y) = affine_local_sample_pixel(
    rotation, -11.3, 35.9,
  )
  let (skew_band_x, skew_band_y) = affine_local_sample_pixel(skew, 12.0, 2.0)
  let (skew_interior_x, skew_interior_y) = affine_local_sample_pixel(
    skew, 12.0, 18.0,
  )
  let (skew_bbox_x, skew_bbox_y) = affine_local_sample_pixel(skew, -16.5, 35.0)
  let (skew_outside_x, skew_outside_y) = affine_local_sample_pixel(
    skew, 60.5, -7.0,
  )
  let (shadow_center_x, shadow_center_y) = affine_local_sample_pixel(
    scale, 8.5, 12.5,
  )
  let (shadow_edge_x, shadow_edge_y) = affine_local_sample_pixel(
    scale, 16.5, 12.5,
  )
  let (shadow_one_sigma_x, shadow_one_sigma_y) = affine_local_sample_pixel(
    scale, 18.0, 12.5,
  )
  let (shadow_three_sigma_x, shadow_three_sigma_y) = affine_local_sample_pixel(
    scale, 22.0, 12.5,
  )
  let (shadow_outside_x, shadow_outside_y) = affine_local_sample_pixel(
    scale, 26.0, 12.5,
  )
  let rounded = @core.RoundedRect::new(
    rect=@core.Rect::new(x=0.0, y=0.0, width=40.0, height=40.0),
    radius=10.0,
  )
  let stroked = @core.RoundedRect::new(
    rect=@core.Rect::new(x=0.0, y=0.0, width=24.0, height=36.0),
    radius=6.0,
  )
  let shadow_shape = @core.RoundedRect::new(
    rect=@core.Rect::new(x=0.0, y=0.0, width=16.0, height=24.0),
    radius=4.0,
  )
  sun_gpu_feature_sized(
    "affine_rotation_skew_rounded_stroke_shadow",
    128,
    128,
    [
      Clear(@core.Color::white()),
      PushTransform(rotation),
      FillRoundedRect(rounded, red),
      PopTransform,
      PushTransform(skew),
      StrokeRoundedRect(stroked, green, 4.0),
      PopTransform,
      PushTransform(scale),
      DrawShadow(
        @core.ShadowSpec::new(
          rect=shadow_shape,
          color=black,
          offset=@core.Point::new(x=0.0, y=0.0),
          blur_radius=2.0,
          spread=1.0,
        ),
      ),
      PopTransform,
      FillRect(@core.Rect::new(x=104.0, y=4.0, width=16.0, height=12.0), blue),
    ],
    [
      sun_gpu_probe(
        "rotation rounded interior",
        rotation_inside_x,
        rotation_inside_y,
        255,
        0,
        0,
        tolerance=8,
      ),
      sun_gpu_probe(
        "rotation rounded corner clear",
        rotation_corner_x,
        rotation_corner_y,
        255,
        255,
        255,
        tolerance=4,
      ),
      sun_gpu_probe(
        "rotation bbox corner clear",
        rotation_bbox_x,
        rotation_bbox_y,
        255,
        255,
        255,
        tolerance=4,
      ),
      sun_gpu_probe(
        "rotation outside quad clear",
        rotation_outside_x,
        rotation_outside_y,
        255,
        255,
        255,
        tolerance=4,
      ),
      sun_gpu_probe(
        "skew stroke transformed top band",
        skew_band_x,
        skew_band_y,
        0,
        255,
        0,
        tolerance=12,
      ),
      sun_gpu_probe(
        "skew stroke clear interior",
        skew_interior_x,
        skew_interior_y,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe(
        "skew bbox corner clear",
        skew_bbox_x,
        skew_bbox_y,
        255,
        255,
        255,
        tolerance=4,
      ),
      sun_gpu_probe(
        "skew outside quad clear",
        skew_outside_x,
        skew_outside_y,
        255,
        255,
        255,
        tolerance=4,
      ),
      sun_gpu_probe(
        "shadow centre",
        shadow_center_x,
        shadow_center_y,
        140,
        140,
        140,
        tolerance=8,
      ),
      sun_gpu_probe(
        "shadow shape edge half-covered",
        shadow_edge_x,
        shadow_edge_y,
        220,
        220,
        220,
        tolerance=12,
      ),
      sun_gpu_probe(
        "shadow one sigma tail",
        shadow_one_sigma_x,
        shadow_one_sigma_y,
        241,
        241,
        241,
        tolerance=12,
      ),
      sun_gpu_probe(
        "shadow three sigma nearly clear",
        shadow_three_sigma_x,
        shadow_three_sigma_y,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe(
        "shadow outside grown quad clear",
        shadow_outside_x,
        shadow_outside_y,
        255,
        255,
        255,
        tolerance=4,
      ),
      sun_gpu_probe(
        "popped untransformed fill restore",
        108,
        8,
        0,
        0,
        255,
        tolerance=8,
      ),
    ],
  )
}

///|
/// Every visual command accepted by a backend gate has a fixture here. A
/// backend whose gate rejects a fixture reports CPU fallback instead of a
/// fabricated pixel pass.
pub fn sun_gpu_proof_features() -> Array[SunGpuProofFeature] {
  let red = @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0)
  let green = @core.Color::rgba(r=0.0, g=1.0, b=0.0, a=1.0)
  let blue = @core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0)
  let black = @core.Color::black()
  let fill_rect = sun_gpu_feature(
    "fill_rect",
    [
      Clear(@core.Color::white()),
      FillRect(@core.Rect::new(x=8.0, y=8.0, width=32.0, height=24.0), red),
    ],
    [
      sun_gpu_probe("rect centre", 24, 20, 255, 0, 0, tolerance=8),
      sun_gpu_probe("rect right edge", 38, 20, 255, 0, 0, tolerance=8),
      sun_gpu_probe("rect outside clear", 48, 48, 255, 255, 255, tolerance=8),
      sun_gpu_probe("surface origin clear", 3, 3, 255, 255, 255, tolerance=8),
    ],
  )
  let fill_rounded = sun_gpu_feature(
    "fill_rounded_rect",
    [
      Clear(@core.Color::white()),
      FillRoundedRect(
        @core.RoundedRect::new(
          rect=@core.Rect::new(x=8.0, y=8.0, width=40.0, height=40.0),
          radius=12.0,
        ),
        blue,
      ),
    ],
    [
      sun_gpu_probe("rounded centre", 28, 28, 0, 0, 255, tolerance=8),
      sun_gpu_probe("rounded top interior", 28, 12, 0, 0, 255, tolerance=12),
      sun_gpu_probe("rounded corner clear", 9, 9, 255, 255, 255, tolerance=8),
      sun_gpu_probe("surface origin clear", 3, 3, 255, 255, 255, tolerance=8),
    ],
  )
  let fill_brush_solid = sun_gpu_feature(
    "fill_rounded_rect_brush_solid",
    [
      Clear(@core.Color::white()),
      FillRoundedRectBrush(
        @core.RoundedRect::new(
          rect=@core.Rect::new(x=8.0, y=8.0, width=40.0, height=40.0),
          radius=10.0,
        ),
        @core.Brush::solid(green),
      ),
    ],
    [
      sun_gpu_probe("solid brush centre", 28, 28, 0, 255, 0, tolerance=8),
      sun_gpu_probe("rounded corner clear", 9, 9, 255, 255, 255, tolerance=8),
      sun_gpu_probe("surface origin clear", 3, 3, 255, 255, 255, tolerance=8),
    ],
  )
  let fill_brush_linear = sun_gpu_feature(
    "fill_rounded_rect_brush_linear",
    [
      Clear(@core.Color::white()),
      FillRoundedRectBrush(
        @core.RoundedRect::new(
          rect=@core.Rect::new(x=8.0, y=8.0, width=40.0, height=40.0),
          radius=10.0,
        ),
        @core.Brush::linear_gradient(
          start=@core.Point::new(x=8.0, y=20.0),
          end=@core.Point::new(x=48.0, y=20.0),
          start_color=red,
          end_color=blue,
        ),
      ),
    ],
    [
      sun_gpu_probe("linear red end", 12, 20, 230, 0, 25, tolerance=35),
      sun_gpu_probe("linear midpoint", 28, 20, 128, 0, 128, tolerance=30),
      sun_gpu_probe("linear blue end", 44, 20, 25, 0, 230, tolerance=35),
      sun_gpu_probe("rounded corner clear", 9, 9, 255, 255, 255, tolerance=8),
    ],
  )
  let fill_brush_radial = sun_gpu_feature(
    "fill_rounded_rect_brush_radial",
    [
      Clear(@core.Color::white()),
      FillRoundedRectBrush(
        @core.RoundedRect::new(
          rect=@core.Rect::new(x=8.0, y=8.0, width=48.0, height=48.0),
          radius=12.0,
        ),
        @core.Brush::radial_gradient(
          center=@core.Point::new(x=32.0, y=32.0),
          radius=20.0,
          center_color=green,
          edge_color=blue,
        ),
      ),
    ],
    [
      sun_gpu_probe("radial centre green", 32, 32, 0, 255, 0, tolerance=24),
      sun_gpu_probe("radial mid green-blue", 40, 32, 0, 147, 108, tolerance=32),
      sun_gpu_probe("radial outer blue", 46, 32, 0, 70, 185, tolerance=32),
      sun_gpu_probe("rounded corner clear", 9, 9, 255, 255, 255, tolerance=8),
      sun_gpu_probe("surface origin clear", 3, 3, 255, 255, 255, tolerance=8),
    ],
  )
  let stroke_rect = sun_gpu_feature(
    "stroke_rect",
    [
      Clear(@core.Color::white()),
      StrokeRect(
        @core.Rect::new(x=8.0, y=8.0, width=40.0, height=40.0),
        red,
        6.0,
      ),
    ],
    [
      sun_gpu_probe("top band", 28, 11, 255, 0, 0, tolerance=12),
      sun_gpu_probe("left band", 11, 28, 255, 0, 0, tolerance=12),
      sun_gpu_probe("interior clear", 28, 28, 255, 255, 255, tolerance=8),
      sun_gpu_probe("outside clear", 3, 3, 255, 255, 255, tolerance=8),
    ],
  )
  let stroke_rounded = sun_gpu_feature(
    "stroke_rounded_rect",
    [
      Clear(@core.Color::white()),
      StrokeRoundedRect(
        @core.RoundedRect::new(
          rect=@core.Rect::new(x=8.0, y=8.0, width=40.0, height=40.0),
          radius=12.0,
        ),
        blue,
        5.0,
      ),
    ],
    [
      sun_gpu_probe("top band", 28, 10, 0, 0, 255, tolerance=12),
      sun_gpu_probe("left band", 10, 28, 0, 0, 255, tolerance=12),
      sun_gpu_probe("interior clear", 28, 28, 255, 255, 255, tolerance=8),
      sun_gpu_probe("rounded corner clear", 9, 9, 255, 255, 255, tolerance=8),
    ],
  )
  let stroke_brush_solid = sun_gpu_feature(
    "stroke_rounded_rect_brush_solid",
    [
      Clear(@core.Color::white()),
      StrokeRoundedRectBrush(
        @core.RoundedRect::new(
          rect=@core.Rect::new(x=8.0, y=8.0, width=48.0, height=48.0),
          radius=10.0,
        ),
        @core.Brush::solid(green),
        5.0,
      ),
    ],
    [
      sun_gpu_probe("solid brush top band", 28, 10, 0, 255, 0, tolerance=12),
      sun_gpu_probe("solid brush left band", 10, 28, 0, 255, 0, tolerance=12),
      sun_gpu_probe("interior clear", 32, 32, 255, 255, 255, tolerance=8),
      sun_gpu_probe("rounded corner clear", 9, 9, 255, 255, 255, tolerance=8),
    ],
  )
  let stroke_brush = sun_gpu_feature(
    "stroke_rounded_rect_brush_linear",
    [
      Clear(@core.Color::white()),
      StrokeRoundedRectBrush(
        @core.RoundedRect::new(
          rect=@core.Rect::new(x=8.0, y=8.0, width=48.0, height=48.0),
          radius=10.0,
        ),
        @core.Brush::linear_gradient(
          start=@core.Point::new(x=8.0, y=28.0),
          end=@core.Point::new(x=56.0, y=28.0),
          start_color=red,
          end_color=blue,
        ),
        5.0,
      ),
    ],
    [
      sun_gpu_probe("red brush end", 24, 10, 191, 0, 64, tolerance=32),
      sun_gpu_probe("blue brush end", 40, 10, 82, 0, 173, tolerance=32),
      sun_gpu_probe("interior clear", 32, 32, 255, 255, 255, tolerance=8),
      sun_gpu_probe("rounded corner clear", 9, 9, 255, 255, 255, tolerance=8),
    ],
  )
  let stroke_brush_radial = sun_gpu_feature(
    "stroke_rounded_rect_brush_radial",
    [
      Clear(@core.Color::white()),
      StrokeRoundedRectBrush(
        @core.RoundedRect::new(
          rect=@core.Rect::new(x=8.0, y=8.0, width=32.0, height=32.0),
          radius=8.0,
        ),
        @core.Brush::radial_gradient(
          center=@core.Point::new(x=24.0, y=24.0),
          radius=28.0,
          center_color=green,
          edge_color=black,
        ),
        5.0,
      ),
    ],
    [
      sun_gpu_probe("radial brush top band", 24, 10, 0, 128, 0, tolerance=32),
      sun_gpu_probe("radial brush left band", 10, 24, 0, 128, 0, tolerance=32),
      sun_gpu_probe("interior clear", 24, 24, 255, 255, 255, tolerance=8),
      sun_gpu_probe("rounded corner clear", 9, 9, 255, 255, 255, tolerance=8),
    ],
  )
  let rect_clip = sun_gpu_feature(
    "rect_clip",
    [
      Clear(@core.Color::white()),
      PushClip(@core.Rect::new(x=8.0, y=8.0, width=40.0, height=40.0)),
      PushClip(@core.Rect::new(x=14.0, y=14.0, width=20.0, height=20.0)),
      FillRect(@core.Rect::new(x=4.0, y=4.0, width=48.0, height=48.0), blue),
      PopClip,
      PopClip,
      FillRect(@core.Rect::new(x=50.0, y=50.0, width=8.0, height=8.0), red),
    ],
    [
      sun_gpu_probe("nested clip inside", 20, 20, 0, 0, 255, tolerance=8),
      sun_gpu_probe(
        "outer clip outside inner",
        10,
        10,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe(
        "outer clip right clear",
        40,
        20,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe("popped clip restored", 54, 54, 255, 0, 0, tolerance=8),
    ],
  )
  let clip_under_transform = sun_gpu_feature(
    "clip_under_transform",
    [
      Clear(@core.Color::white()),
      PushTransform(@core.Transform2D::translation(dx=8.0, dy=8.0)),
      PushClip(@core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0)),
      FillRect(@core.Rect::new(x=0.0, y=0.0, width=48.0, height=48.0), blue),
      PopClip,
      PopTransform,
    ],
    [
      sun_gpu_probe("transformed clip inside", 12, 12, 0, 0, 255, tolerance=8),
      sun_gpu_probe(
        "transformed clip outside",
        30,
        30,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe("surface origin clear", 4, 4, 255, 255, 255, tolerance=8),
    ],
  )
  let affine_transform = sun_gpu_feature(
    "affine_transform",
    [
      Clear(@core.Color::white()),
      PushTransform(@core.Transform2D::translation(dx=10.0, dy=8.0)),
      PushTransform(@core.Transform2D::scale(sx=2.0, sy=2.0)),
      FillRect(@core.Rect::new(x=0.0, y=0.0, width=10.0, height=8.0), red),
      PopTransform,
      PopTransform,
      FillRect(@core.Rect::new(x=50.0, y=50.0, width=6.0, height=6.0), green),
    ],
    [
      sun_gpu_probe("translated scaled box", 12, 10, 255, 0, 0, tolerance=8),
      sun_gpu_probe("translated scaled bottom", 14, 22, 255, 0, 0, tolerance=8),
      sun_gpu_probe(
        "wrong composition clear",
        34,
        20,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe("surface origin clear", 4, 4, 255, 255, 255, tolerance=8),
      sun_gpu_probe("popped transform restored", 52, 52, 0, 255, 0, tolerance=8),
    ],
  )
  // Axis-aligned FillRect geometry under three distinct affine matrices. The
  // rotation is rigid (determinant 1), and its bounding-box-corner probes keep
  // an axis-aligned fill from passing as a rotated quad. The skew and
  // non-uniform scale probes likewise distinguish the affine result from an
  // untransformed or uniformly scaled rect. The final draw proves that popping
  // the transform restores the untransformed geometry space.
  let affine_rotation_skew_rect = sun_gpu_feature(
    "affine_rotation_skew_rect",
    [
      Clear(@core.Color::white()),
      PushTransform(@core.Transform2D::{
        a: 0.8,
        b: 0.6,
        c: -0.6,
        d: 0.8,
        tx: 20.0,
        ty: 8.0,
      }),
      FillRect(@core.Rect::new(x=0.0, y=0.0, width=20.0, height=10.0), red),
      PopTransform,
      PushTransform(@core.Transform2D::{
        a: 1.0,
        b: 0.5,
        c: 0.0,
        d: 1.0,
        tx: 4.0,
        ty: 40.0,
      }),
      FillRect(@core.Rect::new(x=0.0, y=0.0, width=16.0, height=6.0), green),
      PopTransform,
      PushTransform(@core.Transform2D::{
        a: 2.0,
        b: 0.0,
        c: 0.0,
        d: 3.0,
        tx: 40.0,
        ty: 4.0,
      }),
      FillRect(@core.Rect::new(x=0.0, y=0.0, width=6.0, height=4.0), blue),
      PopTransform,
      FillRect(@core.Rect::new(x=56.0, y=40.0, width=4.0, height=4.0), green),
    ],
    [
      sun_gpu_probe("rotation centre red", 25, 18, 255, 0, 0, tolerance=8),
      sun_gpu_probe("rotation second red", 29, 21, 255, 0, 0, tolerance=8),
      sun_gpu_probe(
        "rotation bounding-box corner clear",
        15,
        9,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe(
        "rotation outside clear",
        30,
        10,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe("skew centre green", 12, 47, 0, 255, 0, tolerance=8),
      sun_gpu_probe(
        "skew untransformed corner clear",
        18,
        41,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe("skew outside clear", 24, 48, 255, 255, 255, tolerance=8),
      sun_gpu_probe(
        "nonuniform scale blue discriminator",
        46,
        14,
        0,
        0,
        255,
        tolerance=8,
      ),
      sun_gpu_probe("nonuniform scale blue", 43, 6, 0, 0, 255, tolerance=8),
      sun_gpu_probe(
        "nonuniform scale outside clear",
        54,
        10,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe(
        "popped transform restore green",
        58,
        42,
        0,
        255,
        0,
        tolerance=8,
      ),
    ],
  )
  let opacity = sun_gpu_feature(
    "opacity_nested",
    [
      Clear(@core.Color::white()),
      PushOpacity(0.5),
      PushOpacity(0.5),
      FillRect(@core.Rect::new(x=8.0, y=8.0, width=16.0, height=16.0), black),
      PopOpacity,
      PopOpacity,
      FillRect(@core.Rect::new(x=40.0, y=40.0, width=8.0, height=8.0), red),
    ],
    [
      sun_gpu_probe(
        "quarter opacity over white",
        16,
        16,
        191,
        191,
        191,
        tolerance=8,
      ),
      sun_gpu_probe("popped opacity restored", 44, 44, 255, 0, 0, tolerance=8),
    ],
  )
  let nested_opacity_transform = sun_gpu_feature(
    "nested_opacity_transform",
    [
      Clear(@core.Color::white()),
      PushTransform(@core.Transform2D::translation(dx=6.0, dy=2.0)),
      PushOpacity(0.5),
      PushTransform(@core.Transform2D::scale(sx=2.0, sy=2.0)),
      PushOpacity(0.5),
      FillRect(@core.Rect::new(x=0.0, y=0.0, width=12.0, height=8.0), blue),
      PopOpacity,
      PopTransform,
      PopOpacity,
      PopTransform,
    ],
    [
      sun_gpu_probe(
        "nested transform and opacity",
        18,
        10,
        191,
        191,
        255,
        tolerance=8,
      ),
      sun_gpu_probe(
        "untransformed origin clear",
        2,
        2,
        255,
        255,
        255,
        tolerance=8,
      ),
      sun_gpu_probe(
        "outside transformed box",
        34,
        12,
        255,
        255,
        255,
        tolerance=8,
      ),
    ],
  )
  // A single rounded-rect `DrawShadow` with no offset or spread. The shared
  // wire lowers it to one mode-2 quad grown by 3*sigma + spread (12 device
  // pixels at blur_radius 4) and every backend's visual shader evaluates the
  // same Gaussian tail over the inner shape's signed distance, so the probes
  // pin the profile rather than a flat box: near-saturated inside, about
  // half-covered at the shape edge, a faint tail one sigma out, nearly clear
  // three sigma out, and clear outside the grown quad.
  let shadow = sun_gpu_feature(
    "shadow",
    [
      Clear(@core.Color::white()),
      DrawShadow(
        @core.ShadowSpec::new(
          rect=@core.RoundedRect::new(
            rect=@core.Rect::new(x=16.0, y=16.0, width=32.0, height=32.0),
            radius=4.0,
          ),
          color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=0.45),
          offset=@core.Point::new(x=0.0, y=0.0),
          blur_radius=4.0,
          spread=0.0,
        ),
      ),
    ],
    [
      sun_gpu_probe("shadow centre", 32, 32, 140, 140, 140, tolerance=8),
      sun_gpu_probe(
        "shadow shape edge half-covered",
        48,
        32,
        215,
        215,
        215,
        tolerance=12,
      ),
      sun_gpu_probe(
        "shadow one sigma tail",
        52,
        32,
        243,
        243,
        243,
        tolerance=12,
      ),
      sun_gpu_probe(
        "shadow three sigma nearly clear",
        56,
        32,
        253,
        253,
        253,
        tolerance=8,
      ),
      sun_gpu_probe(
        "shadow inside top-left",
        20,
        20,
        152,
        152,
        152,
        tolerance=12,
      ),
      sun_gpu_probe(
        "shadow outside grown quad clear",
        3,
        32,
        255,
        255,
        255,
        tolerance=4,
      ),
      sun_gpu_probe(
        "shadow far right clear",
        60,
        32,
        255,
        255,
        255,
        tolerance=4,
      ),
    ],
  )
  [
    fill_rect,
    fill_rounded,
    fill_brush_solid,
    fill_brush_linear,
    fill_brush_radial,
    stroke_rect,
    stroke_rounded,
    stroke_brush_solid,
    stroke_brush,
    stroke_brush_radial,
    rect_clip,
    clip_under_transform,
    affine_transform,
    affine_rotation_skew_rect,
    opacity,
    nested_opacity_transform,
    shadow,
    affine_rotation_skew_rounded_stroke_shadow_feature(),
  ]
}

///|
pub fn sun_gpu_texture_proof_fixture() -> SunGpuTextureProofFixture {
  let probes = [
    sun_gpu_probe("image red", 9, 9, 255, 0, 0, tolerance=8),
    sun_gpu_probe("image green", 23, 9, 0, 255, 0, tolerance=8),
    sun_gpu_probe("image blue", 9, 23, 0, 0, 255, tolerance=8),
    sun_gpu_probe("image yellow", 23, 23, 255, 255, 0, tolerance=8),
    sun_gpu_probe("outside image clear", 4, 4, 255, 255, 255, tolerance=8),
    sun_gpu_probe("composite red at half", 33, 9, 255, 128, 128, tolerance=10),
    sun_gpu_probe("composite green at half", 43, 9, 128, 255, 128, tolerance=10),
    sun_gpu_probe("composite blue at half", 33, 21, 128, 128, 255, tolerance=10),
    sun_gpu_probe(
      "composite yellow at half",
      43,
      21,
      255,
      255,
      128,
      tolerance=10,
    ),
    sun_gpu_probe("clipped texture yellow", 43, 51, 255, 255, 0, tolerance=8),
    sun_gpu_probe(
      "clipped texture left clear",
      33,
      51,
      255,
      255,
      255,
      tolerance=8,
    ),
    sun_gpu_probe(
      "clipped texture top clear",
      33,
      41,
      255,
      255,
      255,
      tolerance=8,
    ),
  ]
  SunGpuTextureProofFixture::{
    width: 64,
    height: 64,
    clear: @core.Color::white(),
    commands: [Clear(@core.Color::white())],
    texture: sun_gpu_proof_texture_pattern(),
    texture_width: 4,
    texture_height: 4,
    image_x: 8.0,
    image_y: 8.0,
    image_width: 16.0,
    image_height: 16.0,
    composite_x: 32.0,
    composite_y: 8.0,
    composite_width: 16.0,
    composite_height: 16.0,
    composite_opacity: 0.5,
    proof_clip: true,
    probes,
  }
}

///|
/// Return every representative-pixel mismatch, including a wrong buffer size.
pub fn sun_gpu_proof_pixel_mismatches(
  pixels : Bytes,
  width : Int32,
  height : Int32,
  probes : Array[SunGpuProofPixelProbe],
) -> Array[String] {
  let mismatches : Array[String] = []
  if pixels.length() != width * height * 4 {
    mismatches.push(
      "pixel buffer length \{pixels.length()} does not match \{width}x\{height} RGBA8",
    )
    return mismatches
  }
  for probe in probes {
    let index = (probe.y * width + probe.x) * 4
    let (r, g, b, a) = (
      pixels[index].to_int(),
      pixels[index + 1].to_int(),
      pixels[index + 2].to_int(),
      pixels[index + 3].to_int(),
    )
    if (r - probe.red).abs() > probe.tolerance ||
      (g - probe.green).abs() > probe.tolerance ||
      (b - probe.blue).abs() > probe.tolerance ||
      (a - probe.alpha).abs() > probe.tolerance {
      mismatches.push(
        "\{probe.label} (\{probe.x}, \{probe.y}) was rgba(\{r}, \{g}, \{b}, \{a}); expected rgba(\{probe.red}, \{probe.green}, \{probe.blue}, \{probe.alpha}) within \{probe.tolerance}",
      )
    }
  }
  mismatches
}

///|
pub fn sun_gpu_proof_non_clear_pixel_count(
  pixels : Bytes,
  clear : @core.Color,
) -> Int32 {
  let clear_red = (clear.r * 255.0).to_int()
  let clear_green = (clear.g * 255.0).to_int()
  let clear_blue = (clear.b * 255.0).to_int()
  let clear_alpha = (clear.a * 255.0).to_int()
  let mut count = 0
  for index in 0..<(pixels.length() / 4) {
    let offset = index * 4
    if pixels[offset].to_int() != clear_red ||
      pixels[offset + 1].to_int() != clear_green ||
      pixels[offset + 2].to_int() != clear_blue ||
      pixels[offset + 3].to_int() != clear_alpha {
      count = count + 1
    }
  }
  count
}
