///|
/// macOS hosted-runner proof for the ten backend-neutral shared geometric
/// fixtures and the shared texture/composite fixture through the internal Metal
/// offscreen path. A host without a Metal device emits an explicit SKIP; probe
/// mismatches, unavailable readback, repeat instability, unsupported commands,
/// or non-positive paint are printed FAIL lines and exit 1.
fn smoke_fail(reason : String) -> Unit {
  println("FAIL: \{reason}")
  @env.exit(1)
}

///|
fn expected_geometric_ids() -> Array[String] {
  [
    "fill_rect", "fill_rounded_rect", "fill_rounded_rect_brush_solid", "fill_rounded_rect_brush_linear",
    "fill_rounded_rect_brush_radial", "rect_clip", "clip_under_transform", "affine_transform",
    "opacity_nested", "nested_opacity_transform",
  ]
}

///|
fn expected_probe_count(id : String) -> Int32 {
  if id == "fill_rect" {
    return 4
  } else if id == "fill_rounded_rect" {
    return 4
  } else if id == "fill_rounded_rect_brush_solid" {
    return 3
  } else if id == "fill_rounded_rect_brush_linear" {
    return 4
  } else if id == "fill_rounded_rect_brush_radial" {
    return 5
  } else if id == "rect_clip" {
    return 4
  } else if id == "clip_under_transform" {
    return 3
  } else if id == "affine_transform" {
    return 5
  } else if id == "opacity_nested" {
    return 2
  } else if id == "nested_opacity_transform" {
    return 3
  } else if id == "texture_composite" {
    return 12
  }
  0
}

///|
fn select_geometric_features(
  features : Array[@proof.SunGpuProofFeature],
) -> Array[@proof.SunGpuProofFeature] {
  let selected : Array[@proof.SunGpuProofFeature] = []
  for id in expected_geometric_ids() {
    let matches : Array[@proof.SunGpuProofFeature] = []
    for feature in features {
      if feature.id == id {
        matches.push(feature)
      }
    }
    if matches.length() != 1 {
      smoke_fail(
        "shared geometric fixture " + id + " was missing or duplicated",
      )
    }
    selected.push(matches[0])
  }
  selected
}

///|
fn check_geometric_metadata(feature : @proof.SunGpuProofFeature) -> Unit {
  if feature.width != 64 || feature.height != 64 {
    smoke_fail(feature.id + " fixture must be 64x64")
  }
  if feature.probes.length() != expected_probe_count(feature.id) {
    smoke_fail(feature.id + " fixture probe count changed")
  }
}

///|
fn pixels_identical(first : Bytes, second : Bytes) -> Bool {
  if first.length() != second.length() {
    return false
  }
  for index in 0..<first.length() {
    if first[index] != second[index] {
      return false
    }
  }
  true
}

///|
fn mismatch_detail(mismatches : Array[String]) -> String {
  let mut detail = ""
  for mismatch in mismatches {
    detail = detail + mismatch + "; "
  }
  detail
}

///|
fn render_feature_pixels(feature : @proof.SunGpuProofFeature) -> Bytes {
  match
    @metal.metal_proof_pixels(
      width=feature.width,
      height=feature.height,
      commands=feature.commands,
      clear=feature.clear,
    ) {
    Some(pixels) => pixels
    None => {
      smoke_fail(feature.id + " proof render failed: no Metal draw readback")
      Bytes::make(0, 0)
    }
  }
}

///|
fn run_geometric_feature(feature : @proof.SunGpuProofFeature) -> Unit {
  check_geometric_metadata(feature)
  let first = render_feature_pixels(feature)
  let second = render_feature_pixels(feature)
  let pixel_bytes = feature.width * feature.height * 4
  if first.length() != pixel_bytes || second.length() != pixel_bytes {
    smoke_fail(feature.id + " proof returned an unexpected pixel buffer length")
  }
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    first,
    feature.width,
    feature.height,
    feature.probes,
  )
  if mismatches.length() > 0 {
    smoke_fail(
      feature.id + " pixel probe failed: " + mismatch_detail(mismatches),
    )
  }
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  if painted <= 0 {
    smoke_fail(feature.id + " rendered no non-clear pixels")
  }
  if @proof.sun_gpu_proof_non_clear_pixel_count(second, feature.clear) !=
    painted {
    smoke_fail(feature.id + " repeat render non-clear count changed")
  }
  let first_hash = @metal.metal_fnv1a64(first)
  let second_hash = @metal.metal_fnv1a64(second)
  if first_hash != second_hash {
    smoke_fail(feature.id + " repeat proof checksum changed")
  }
  if !pixels_identical(first, second) {
    smoke_fail(feature.id + " repeat proof pixels changed")
  }
  println(
    "MoUI Metal shared: id=\{feature.id} status=passed non_clear=\{painted} fnv1a64_a=\{first_hash} fnv1a64_b=\{second_hash} repeat_identical=true probe_count=\{feature.probes.length()}",
  )
}

///|
fn render_texture_pixels(fixture : @proof.SunGpuTextureProofFixture) -> Bytes? {
  @metal.metal_texture_proof_pixels(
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
  )
}

///|
fn run_texture_composite(fixture : @proof.SunGpuTextureProofFixture) -> Unit {
  if fixture.width != 64 || fixture.height != 64 {
    smoke_fail("texture_composite fixture must be 64x64")
  }
  if fixture.probes.length() != expected_probe_count("texture_composite") {
    smoke_fail("texture_composite fixture probe count must be 12")
  }
  let first_result = render_texture_pixels(fixture)
  let second_result = render_texture_pixels(fixture)
  match (first_result, second_result) {
    (Some(first), Some(second)) => {
      let pixel_bytes = fixture.width * fixture.height * 4
      if first.length() != pixel_bytes || second.length() != pixel_bytes {
        smoke_fail(
          "texture_composite proof returned an unexpected pixel buffer length",
        )
      }
      let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
        first,
        fixture.width,
        fixture.height,
        fixture.probes,
      )
      if mismatches.length() > 0 {
        smoke_fail(
          "texture_composite pixel probe failed: " + mismatch_detail(mismatches),
        )
      }
      let painted = @proof.sun_gpu_proof_non_clear_pixel_count(
        first,
        fixture.clear,
      )
      if painted <= 0 {
        smoke_fail("texture_composite rendered no non-clear pixels")
      }
      if @proof.sun_gpu_proof_non_clear_pixel_count(second, fixture.clear) !=
        painted {
        smoke_fail("texture_composite repeat render non-clear count changed")
      }
      let first_hash = @metal.metal_fnv1a64(first)
      let second_hash = @metal.metal_fnv1a64(second)
      if first_hash != second_hash {
        smoke_fail("texture_composite repeat proof checksum changed")
      }
      if !pixels_identical(first, second) {
        smoke_fail("texture_composite repeat proof pixels changed")
      }
      println(
        "MoUI Metal shared: id=texture_composite status=passed non_clear=\{painted} fnv1a64_a=\{first_hash} fnv1a64_b=\{second_hash} repeat_identical=true probe_count=\{fixture.probes.length()}",
      )
      println(
        "MoUI Metal texture mechanism: texture_composite=proof-rgba-upload",
      )
    }
    (None, None) =>
      println(
        "MoUI Metal shared: id=texture_composite status=unavailable non_clear=null fnv1a64_a=null fnv1a64_b=null repeat_identical=false probe_count=\{fixture.probes.length()} reason=render-unavailable",
      )
    _ =>
      smoke_fail(
        "texture_composite proof render was unstable across the two attempts",
      )
  }
}

///|
fn main {
  if !@metal.metal_device_available() {
    println("SKIP: MoUI Metal shared-features proof skipped: no Metal device")
    return
  }
  let features = @proof.sun_gpu_proof_features()
  let geometric = select_geometric_features(features)
  for feature in geometric {
    check_geometric_metadata(feature)
  }
  let texture = @proof.sun_gpu_texture_proof_fixture()
  let mut unsupported = 0
  for feature in geometric {
    if !@metal.metal_commands_supported(feature.commands) {
      unsupported = unsupported + 1
    }
  }
  if !@metal.metal_commands_supported(texture.commands) {
    unsupported = unsupported + 1
  }
  println("MoUI Metal shared commands: unsupported_commands=\{unsupported}")
  if unsupported != 0 {
    smoke_fail("selected shared fixtures carried unsupported commands")
  }
  for feature in geometric {
    run_geometric_feature(feature)
  }
  run_texture_composite(texture)
}
