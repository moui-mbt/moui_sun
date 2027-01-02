///|
/// Windows D3D12 offscreen proof smoke. It paints a deterministic visual scene
/// twice through the internal backend, checks representative pixels and
/// byte-identical readback, and prints the observed adapter identity and
/// FNV-1a checksum. Missing loaders, adapters, or supported devices are an
/// explicit SKIP, never a fabricated pass.
fn smoke_skip(reason : String) -> Unit {
  println("SKIP: \{reason}")
}

///|
fn smoke_fail(reason : String) -> Unit {
  println("FAIL: \{reason}")
  @env.exit(1)
}

///|
fn proof_error_label(error : @d3d12.SunD3D12ProofError) -> String {
  match error {
    @d3d12.SunD3D12ProofNotReady(status) => status.label()
    @d3d12.SunD3D12ProofUnsupportedCommands => "unsupported visual command"
    @d3d12.SunD3D12ProofInvalidSize => "invalid proof size"
    @d3d12.SunD3D12ProofDrawFailed(diagnostic) =>
      if diagnostic.is_empty() {
        "offscreen D3D12 draw failed"
      } else {
        "offscreen D3D12 draw failed: " + diagnostic
      }
  }
}

///|
fn image_proof_source() -> @render.HostImageSource {
  let data = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("D3D12 smoke image proof PNG must decode")
  }
  @render.HostImageSource::new(read=_ => Some(data))
}

///|
fn image_proof_source_two() -> @render.HostImageSource {
  let first = @base64.decode(
    @proof.sun_gpu_proof_texture_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("D3D12 smoke two-image proof first PNG must decode")
  }
  let second = @base64.decode(
    @proof.sun_gpu_proof_second_png_base64(),
    ignore_whitespace=true,
  ) catch {
    _ => abort("D3D12 smoke two-image proof second PNG must decode")
  }
  @render.HostImageSource::new(read=source => {
    if source == "quadrants.png" {
      Some(first)
    } else if source == "red_blue.png" {
      Some(second)
    } else {
      None
    }
  })
}

///|
/// The bounded D3D12-local affine-transformed public `DrawImage` proof. The
/// decoded 4x4 quadrant PNG is drawn into the local 16x16 image quad at
/// (8, 8) under an active quarter-turn rotation plus non-uniform scale and
/// translation. The repo `Transform2D` convention maps local `(x, y)` to
/// destination `(a*x + c*y + tx, b*x + d*y + ty)`, which for the fixture is
/// `(48 - 2*y, 8 + x)`; the image parallelogram spans destination x 0..32 and
/// y 16..32. The probes are interior pixels whose inverse-mapped local points
/// fall inside solid quadrants, plus a clear pixel outside the transformed
/// image.
struct D3D12ImageTransformProofFixture {
  id : String
  width : Int32
  height : Int32
  clear : @core.Color
  commands : Array[@core.DrawCommand]
  probes : Array[@proof.SunGpuProofPixelProbe]
  image_count : Int32
  slot_count : Int32
  probe_count : Int32
}

///|
fn d3d12_image_transform_fixture() -> D3D12ImageTransformProofFixture {
  let probes = [
    @proof.sun_gpu_probe(
      "transformed red quadrant",
      28,
      18,
      255,
      0,
      0,
      tolerance=8,
    ),
    @proof.sun_gpu_probe(
      "transformed green quadrant",
      28,
      26,
      0,
      255,
      0,
      tolerance=8,
    ),
    @proof.sun_gpu_probe(
      "transformed blue quadrant",
      12,
      18,
      0,
      0,
      255,
      tolerance=8,
    ),
    @proof.sun_gpu_probe(
      "transformed yellow quadrant",
      12,
      26,
      255,
      255,
      0,
      tolerance=8,
    ),
    @proof.sun_gpu_probe(
      "outside transformed image clear",
      40,
      18,
      255,
      255,
      255,
      tolerance=8,
    ),
  ]
  D3D12ImageTransformProofFixture::{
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
fn pixel_at(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
) -> (Int32, Int32, Int32, Int32) {
  let index = (y * width + x) * 4
  (
    pixels[index].to_int(),
    pixels[index + 1].to_int(),
    pixels[index + 2].to_int(),
    pixels[index + 3].to_int(),
  )
}

///|
fn assert_rgb_near(
  pixels : Bytes,
  width : Int32,
  x : Int32,
  y : Int32,
  red~ : Int32,
  green~ : Int32,
  blue~ : Int32,
  tolerance~ : Int32,
) -> Unit {
  let (r, g, b, a) = pixel_at(pixels, width, x, y)
  if (r - red).abs() > tolerance ||
    (g - green).abs() > tolerance ||
    (b - blue).abs() > tolerance {
    smoke_fail(
      "pixel (\{x}, \{y}) was rgba(\{r}, \{g}, \{b}, \{a}); expected near (\{red}, \{green}, \{blue})",
    )
  }
}

///|
fn smoke_scene() -> Array[@core.DrawCommand] {
  let linear = @core.Brush::linear_gradient(
    start=@core.Point::new(x=2.0, y=12.0),
    end=@core.Point::new(x=16.0, y=12.0),
    start_color=@core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    end_color=@core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
  )
  let radial = @core.Brush::radial_gradient(
    center=@core.Point::new(x=24.0, y=18.0),
    radius=6.0,
    center_color=@core.Color::rgba(r=0.0, g=1.0, b=0.0, a=1.0),
    edge_color=@core.Color::rgba(r=0.0, g=0.0, b=0.0, a=1.0),
  )
  [
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    ),
    FillRoundedRect(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=12.0, y=2.0, width=8.0, height=8.0),
        radius=3.0,
      ),
      @core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
    ),
    FillRoundedRectBrush(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=2.0, y=12.0, width=14.0, height=12.0),
        radius=0.0,
      ),
      linear,
    ),
    FillRoundedRectBrush(
      @core.RoundedRect::new(
        rect=@core.Rect::new(x=18.0, y=12.0, width=12.0, height=12.0),
        radius=0.0,
      ),
      radial,
    ),
  ]
}

///|
fn check_proof_scene(pixels : Bytes, width : Int32, height : Int32) -> Unit {
  if pixels.length() != width * height * 4 {
    smoke_fail("proof returned an unexpected pixel buffer length")
  }
  assert_rgb_near(
    pixels,
    width,
    0,
    0,
    red=255,
    green=255,
    blue=255,
    tolerance=2,
  )
  assert_rgb_near(pixels, width, 6, 6, red=255, green=0, blue=0, tolerance=8)
  assert_rgb_near(pixels, width, 16, 6, red=0, green=0, blue=255, tolerance=8)
  assert_rgb_near(
    pixels,
    width,
    12,
    2,
    red=255,
    green=255,
    blue=255,
    tolerance=8,
  )
  assert_rgb_near(pixels, width, 2, 17, red=255, green=0, blue=0, tolerance=24)
  assert_rgb_near(pixels, width, 15, 17, red=0, green=0, blue=255, tolerance=24)
  let (center_r, center_g, center_b, _) = pixel_at(pixels, width, 24, 18)
  let (edge_r, edge_g, edge_b, _) = pixel_at(pixels, width, 29, 18)
  if center_r > 40 || center_b > 40 || center_g < 190 {
    smoke_fail(
      "radial gradient center was (\{center_r}, \{center_g}, \{center_b}); expected green-dominant",
    )
  }
  if edge_r > 40 || edge_b > 40 || edge_g > 60 || center_g - edge_g < 100 {
    smoke_fail(
      "radial gradient edge was (\{edge_r}, \{edge_g}, \{edge_b}); expected a dark center-to-edge falloff",
    )
  }
}

///|
fn non_clear_pixel_count(pixels : Bytes, clear : @core.Color) -> Int32 {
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

///|
fn check_feature_pixels(
  label : String,
  pixels : Bytes,
  width : Int32,
  height : Int32,
  probes : Array[@proof.SunGpuProofPixelProbe],
) -> Unit {
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    pixels, width, height, probes,
  )
  if mismatches.length() > 0 {
    smoke_fail(label + " pixel probe failed: " + mismatches[0])
  }
}

///|
fn check_repeat_pixels(
  label : String,
  first : Bytes,
  second : Bytes,
  first_hash : UInt64,
  second_hash : UInt64,
) -> Unit {
  if first_hash != second_hash {
    smoke_fail(label + " repeat proof checksum changed")
  }
  if first.length() != second.length() {
    smoke_fail(label + " repeat proof buffer length changed")
  }
  for index in 0..<first.length() {
    if first[index] != second[index] {
      smoke_fail(label + " repeat proof pixels changed at byte \{index}")
    }
  }
}

///|
fn run_visual_feature(feature : @proof.SunGpuProofFeature) -> Unit {
  if !@d3d12.d3d12_commands_supported(feature.commands) {
    println(
      "MoUI D3D12 feature: id=\{feature.id} status=gate-rejected-cpu-fallback",
    )
    return
  }
  let first = match
    @d3d12.d3d12_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
    ) {
    Ok(pixels) => pixels
    Err(error) => {
      smoke_fail(
        feature.id + " proof render failed: " + proof_error_label(error),
      )
      Bytes::make(0, 0)
    }
  }
  let second = match
    @d3d12.d3d12_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
    ) {
    Ok(pixels) => pixels
    Err(error) => {
      smoke_fail(
        feature.id + " repeat proof render failed: " + proof_error_label(error),
      )
      Bytes::make(0, 0)
    }
  }
  check_feature_pixels(
    feature.id,
    first,
    feature.width,
    feature.height,
    feature.probes,
  )
  let first_hash = @d3d12.d3d12_fnv1a64(first)
  let second_hash = @d3d12.d3d12_fnv1a64(second)
  check_repeat_pixels(feature.id, first, second, first_hash, second_hash)
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  if painted <= 0 {
    smoke_fail(feature.id + " rendered no non-clear pixels")
  }
  let needs_probe_count = feature.id.has_prefix("stroke_") ||
    feature.id == "affine_rotation_skew_rect" ||
    feature.id == "affine_rotation_skew_rounded_stroke_shadow"
  let probe_suffix = if needs_probe_count {
    " probe_count=\{feature.probes.length()}"
  } else {
    ""
  }
  println(
    "MoUI D3D12 feature: id=\{feature.id} status=passed non_clear=\{painted} fnv1a64_a=\{first_hash} fnv1a64_b=\{second_hash} repeat_identical=true" +
    probe_suffix,
  )
}

///|
fn run_texture_feature() -> Unit {
  let fixture = @proof.sun_gpu_texture_proof_fixture()
  if !@d3d12.d3d12_commands_supported(fixture.commands) {
    println(
      "MoUI D3D12 feature: id=texture_composite status=gate-rejected-cpu-fallback",
    )
    return
  }
  let render = () => {
    match
      @d3d12.d3d12_texture_proof_pixels(
        width=fixture.width,
        height=fixture.height,
        commands=fixture.commands,
        clear=fixture.clear,
        texture=fixture.texture,
        texture_width=fixture.texture_width,
        texture_height=fixture.texture_height,
        image_x=fixture.image_x,
        image_y=fixture.image_y,
        image_width=fixture.image_width,
        image_height=fixture.image_height,
        composite_x=fixture.composite_x,
        composite_y=fixture.composite_y,
        composite_width=fixture.composite_width,
        composite_height=fixture.composite_height,
        composite_opacity=fixture.composite_opacity,
        proof_clip=fixture.proof_clip,
      ) {
      Ok(pixels) => pixels
      Err(error) => {
        smoke_fail(
          "texture_composite proof render failed: " + proof_error_label(error),
        )
        Bytes::make(0, 0)
      }
    }
  }
  let first = render()
  let second = render()
  check_feature_pixels(
    "texture_composite",
    first,
    fixture.width,
    fixture.height,
    fixture.probes,
  )
  let first_hash = @d3d12.d3d12_fnv1a64(first)
  let second_hash = @d3d12.d3d12_fnv1a64(second)
  check_repeat_pixels(
    "texture_composite", first, second, first_hash, second_hash,
  )
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, fixture.clear)
  if painted <= 0 {
    smoke_fail("texture_composite rendered no non-clear pixels")
  }
  println(
    "MoUI D3D12 feature: id=texture_composite status=passed non_clear=\{painted} fnv1a64_a=\{first_hash} fnv1a64_b=\{second_hash} repeat_identical=true",
  )
}

///|
fn run_image_feature(
  id : String,
  width : Int32,
  height : Int32,
  clear : @core.Color,
  commands : Array[@core.DrawCommand],
  probes : Array[@proof.SunGpuProofPixelProbe],
  image_source : @render.HostImageSource,
  image_count : Int32,
  slot_count : Int32,
) -> Unit {
  if !@d3d12.d3d12_image_commands_supported(commands) {
    println("MoUI D3D12 feature: id=\{id} status=gate-rejected-cpu-fallback")
    return
  }
  let render = () => {
    match
      @d3d12.d3d12_image_proof_pixels(
        width~,
        height~,
        commands~,
        clear~,
        image_source~,
      ) {
      Ok(pixels) => pixels
      Err(error) => {
        smoke_fail(
          id + " image proof render failed: " + proof_error_label(error),
        )
        Bytes::make(0, 0)
      }
    }
  }
  let first = render()
  let second = render()
  check_feature_pixels(id, first, width, height, probes)
  let first_hash = @d3d12.d3d12_fnv1a64(first)
  let second_hash = @d3d12.d3d12_fnv1a64(second)
  check_repeat_pixels(id, first, second, first_hash, second_hash)
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, clear)
  if painted <= 0 {
    smoke_fail(id + " rendered no non-clear pixels")
  }
  println(
    "MoUI D3D12 feature: id=\{id} status=passed non_clear=\{painted} fnv1a64_a=\{first_hash} fnv1a64_b=\{second_hash} repeat_identical=true image_count=\{image_count} slot_count=\{slot_count} probe_count=\{probes.length()}",
  )
}

///|
fn main {
  let probe = @d3d12.d3d12_probe()
  match probe.status {
    @d3d12.SunD3D12LoaderMissing => {
      smoke_skip(
        "D3D12 loader or shader compiler missing" +
        (if probe.info == "" { "" } else { ": " + probe.info }),
      )
      return
    }
    @d3d12.SunD3D12NoAdapter => {
      smoke_skip(
        probe.status.label() +
        (if probe.info == "" { "" } else { ": " + probe.info }),
      )
      return
    }
    @d3d12.SunD3D12Unsupported => {
      smoke_skip(
        probe.status.label() +
        (if probe.info == "" { "" } else { ": " + probe.info }),
      )
      return
    }
    @d3d12.SunD3D12InitFailed => {
      smoke_fail(
        probe.status.label() +
        (if probe.info == "" { "" } else { ": " + probe.info }),
      )
      return
    }
    @d3d12.SunD3D12Ready => ()
  }
  let report = match @d3d12.SunD3D12DeviceReport::parse(probe.info) {
    Some(report) => report
    None => {
      smoke_fail("D3D12 probe returned ready without a device report")
      return
    }
  }
  println("MoUI D3D12 probe: adapter=\{report.adapter_kind}")
  println("MoUI D3D12 probe: device_name=\{report.device_name}")
  println("MoUI D3D12 probe: vendor_device=\{report.vendor_device}")
  println("MoUI D3D12 probe: feature_level=\{report.feature_level}")
  let width = 32
  let height = 32
  let clear = @core.Color::white()
  let commands = smoke_scene()
  let first = match
    @d3d12.d3d12_proof_pixels(width~, height~, commands~, clear~) {
    Ok(pixels) => pixels
    Err(error) => {
      smoke_fail("proof render failed: " + proof_error_label(error))
      return
    }
  }
  let second = match
    @d3d12.d3d12_proof_pixels(width~, height~, commands~, clear~) {
    Ok(pixels) => pixels
    Err(error) => {
      smoke_fail("repeat proof render failed: " + proof_error_label(error))
      return
    }
  }
  check_proof_scene(first, width, height)
  let first_hash = @d3d12.d3d12_fnv1a64(first)
  let second_hash = @d3d12.d3d12_fnv1a64(second)
  if first_hash != second_hash {
    smoke_fail("repeat proof checksum changed")
  }
  if first.length() != second.length() {
    smoke_fail("repeat proof buffer length changed")
  }
  for index in 0..<first.length() {
    if first[index] != second[index] {
      smoke_fail("repeat proof pixels changed at byte \{index}")
    }
  }
  let painted = non_clear_pixel_count(first, clear)
  if painted <= 0 {
    smoke_fail("proof rendered no non-clear pixels")
  }
  println("MoUI D3D12 proof: non_clear=\{painted}")
  println("MoUI D3D12 proof: fnv1a64_a=\{first_hash}")
  println("MoUI D3D12 proof: fnv1a64_b=\{second_hash}")
  println("MoUI D3D12 proof: repeat_bytes_identical=true")
  for feature in @proof.sun_gpu_proof_features() {
    run_visual_feature(feature)
  }
  let single_image = @proof.sun_gpu_image_proof_fixture()
  run_image_feature(
    single_image.id,
    single_image.width,
    single_image.height,
    single_image.clear,
    single_image.commands,
    single_image.probes,
    image_proof_source(),
    1,
    1,
  )
  let two_images = @proof.sun_gpu_two_image_proof_fixture()
  run_image_feature(
    two_images.id,
    two_images.width,
    two_images.height,
    two_images.clear,
    two_images.commands,
    two_images.probes,
    image_proof_source_two(),
    two_images.image_count,
    two_images.slot_count,
  )
  let transformed_image = d3d12_image_transform_fixture()
  if transformed_image.probes.length() != transformed_image.probe_count {
    smoke_fail("draw_image_transform probe count does not match its probes")
  }
  run_image_feature(
    transformed_image.id,
    transformed_image.width,
    transformed_image.height,
    transformed_image.clear,
    transformed_image.commands,
    transformed_image.probes,
    image_proof_source(),
    transformed_image.image_count,
    transformed_image.slot_count,
  )
  run_texture_feature()
  println("MoUI D3D12 proof passed")
}
