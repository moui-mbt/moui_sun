///|
/// macOS hosted-runner proof for the five backend-neutral shared stroke
/// fixtures through the internal Metal offscreen path. A host without a Metal
/// device emits an explicit SKIP; probe mismatches, unavailable readback,
/// repeat instability, or non-positive paint are a printed FAIL and exit 1.
fn smoke_skip(reason : String) -> Unit {
  println("SKIP: \{reason}")
}

///|
fn smoke_fail(reason : String) -> Unit {
  println("FAIL: \{reason}")
  @env.exit(1)
}

///|
fn fnv1a64(pixels : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<pixels.length() {
    hash = (hash ^ pixels[index].to_uint64()) * 1099511628211UL
  }
  hash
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
fn is_shared_stroke_id(id : String) -> Bool {
  id == "stroke_rect" ||
  id == "stroke_rounded_rect" ||
  id == "stroke_rounded_rect_brush_solid" ||
  id == "stroke_rounded_rect_brush_linear" ||
  id == "stroke_rounded_rect_brush_radial"
}

///|
fn shared_stroke_ids() -> Array[String] {
  [
    "stroke_rect", "stroke_rounded_rect", "stroke_rounded_rect_brush_solid", "stroke_rounded_rect_brush_linear",
    "stroke_rounded_rect_brush_radial",
  ]
}

///|
fn select_shared_strokes(
  features : Array[@proof.SunGpuProofFeature],
) -> Array[@proof.SunGpuProofFeature] {
  let strokes : Array[@proof.SunGpuProofFeature] = []
  for feature in features {
    if is_shared_stroke_id(feature.id) {
      strokes.push(feature)
    }
  }
  let mut valid = strokes.length() == 5
  for id in shared_stroke_ids() {
    let mut count = 0
    for feature in strokes {
      if feature.id == id {
        count = count + 1
      }
    }
    if count != 1 {
      valid = false
    }
  }
  if !valid {
    smoke_fail("shared stroke fixtures were missing or duplicated")
  }
  strokes
}

///|
fn check_feature_metadata(feature : @proof.SunGpuProofFeature) -> Unit {
  if feature.width != 64 || feature.height != 64 {
    smoke_fail(feature.id + " fixture must be 64x64")
  }
  if feature.probes.length() != 4 {
    smoke_fail(feature.id + " fixture must carry four probes")
  }
}

///|
fn run_shared_stroke(feature : @proof.SunGpuProofFeature) -> Unit {
  check_feature_metadata(feature)
  let first = match
    @metal.metal_proof_pixels(
      width=64,
      height=64,
      commands=feature.commands,
      clear=feature.clear,
    ) {
    Some(pixels) => pixels
    None => {
      smoke_fail(feature.id + " proof render failed: no Metal draw readback")
      Bytes::make(0, 0)
    }
  }
  let second = match
    @metal.metal_proof_pixels(
      width=64,
      height=64,
      commands=feature.commands,
      clear=feature.clear,
    ) {
    Some(pixels) => pixels
    None => {
      smoke_fail(
        feature.id + " repeat proof render failed: no Metal draw readback",
      )
      Bytes::make(0, 0)
    }
  }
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
    smoke_fail(feature.id + " pixel probe failed: " + mismatches[0])
  }
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, feature.clear)
  if painted <= 0 {
    smoke_fail(feature.id + " rendered no non-clear pixels")
  }
  let first_hash = fnv1a64(first)
  let second_hash = fnv1a64(second)
  if first_hash != second_hash {
    smoke_fail(feature.id + " repeat proof checksum changed")
  }
  if !pixels_identical(first, second) {
    smoke_fail(feature.id + " repeat proof pixels changed")
  }
  println(
    "MoUI Metal stroke: id=\{feature.id} status=passed non_clear=\{painted} fnv1a64_a=\{first_hash} fnv1a64_b=\{second_hash} repeat_identical=true probe_count=\{feature.probes.length()}",
  )
}

///|
fn main {
  if !@metal.metal_device_available() {
    smoke_skip("MoUI Metal shared-stroke proof skipped: no Metal device")
    return
  }
  let strokes = select_shared_strokes(@proof.sun_gpu_proof_features())
  for feature in strokes {
    run_shared_stroke(feature)
  }
  println("MoUI Metal shared-stroke proof passed")
}
