///|
fn webgpu_test_fixture_scene() -> @contract.WebGpuScene {
  @contract.webgpu_geometry_fixture_scene()
}

///|
test "fixture scene validates and encodes the bounded rect gradient subset" {
  let scene = @contract.webgpu_geometry_fixture_scene()
  assert_eq(@contract.validate_webgpu_scene(scene), Ok(()))
  assert_eq(
    @contract.decide_webgpu_scene_route(scene),
    @contract.UseWebGpuGeometry,
  )
  let encoding = match @contract.encode_webgpu_scene(scene) {
    Ok(encoding) => encoding
    Err(_) => abort("fixture scene encoding failed")
  }
  assert_eq(encoding.width, 64)
  assert_eq(encoding.height, 48)
  assert_eq(encoding.vertex_count, 8)
  assert_eq(encoding.index_count, 12)
  assert_eq(encoding.vertices.length(), 8 * 64)
  assert_eq(encoding.indices.length(), 12 * 4)
  assert_eq(encoding.vertex_stride_bytes, 64)
  assert_eq(encoding.index_format_u32, true)
  assert_eq(encoding.draws.length(), 2)
  assert_eq(encoding.draws[0].first_index, 0)
  assert_eq(encoding.draws[0].index_count, 6)
  assert_eq(encoding.draws[1].first_index, 6)
  assert_eq(encoding.draws[1].index_count, 6)
  assert_eq(encoding.vertices[0].to_int(), 0)
  assert_eq(encoding.vertices[2].to_int(), 96)
  assert_eq(encoding.vertices[3].to_int(), 191)
  assert_eq(encoding.vertices[8].to_int(), 193)
  assert_eq(encoding.indices[4].to_int(), 1)
  assert_eq(encoding.indices[8].to_int(), 2)
  assert_eq(encoding.indices[20].to_int(), 3)
  assert_eq(encoding.indices[24].to_int(), 4)
  assert_eq(encoding.indices[32].to_int(), 6)
}

///|
test "unsupported scenes fail closed to Canvas2D with exact reasons" {
  let base = @contract.webgpu_geometry_fixture_scene()
  let rounded : @contract.WebGpuScene = @contract.WebGpuScene::{
    width: base.width,
    height: base.height,
    background: base.background,
    commands: [
      @contract.WebGpuSceneCommand::Unsupported(
        @contract.UNSUPPORTED_ROUNDED_RECT,
      ),
    ],
  }
  assert_eq(
    @contract.decide_webgpu_scene_route(rounded),
    @contract.FallbackCanvas2d(101),
  )
  let transparent : @contract.WebGpuScene = @contract.WebGpuScene::{
    width: base.width,
    height: base.height,
    background: base.background,
    commands: [
      @contract.WebGpuSceneCommand::FillSolidRect(@contract.WebGpuSolidRectCommand::{
        rect: @contract.WebGpuRect::{ x: 4, y: 4, width: 20, height: 14, },
        color: @contract.WebGpuColor::{ r: 24, g: 84, b: 214, a: 254, },
      }),
    ],
  }
  assert_eq(
    @contract.decide_webgpu_scene_route(transparent),
    @contract.FallbackCanvas2d(@contract.ERROR_COLOR_ALPHA),
  )
  let misaligned : @contract.WebGpuScene = @contract.WebGpuScene::{
    width: 60,
    height: 48,
    background: base.background,
    commands: [],
  }
  assert_eq(
    @contract.decide_webgpu_scene_route(misaligned),
    @contract.FallbackCanvas2d(@contract.ERROR_ROW_ALIGNMENT),
  )
  let out_of_bounds : @contract.WebGpuScene = @contract.WebGpuScene::{
    width: base.width,
    height: base.height,
    background: base.background,
    commands: [
      @contract.WebGpuSceneCommand::FillSolidRect(@contract.WebGpuSolidRectCommand::{
        rect: @contract.WebGpuRect::{ x: 60, y: 40, width: 8, height: 16, },
        color: @contract.webgpu_fixture_solid_color,
      }),
    ],
  }
  assert_eq(
    @contract.decide_webgpu_scene_route(out_of_bounds),
    @contract.FallbackCanvas2d(@contract.ERROR_RECT_BOUNDS),
  )
  let degenerate_gradient : @contract.WebGpuScene = @contract.WebGpuScene::{
    width: base.width,
    height: base.height,
    background: base.background,
    commands: [
      @contract.WebGpuSceneCommand::FillLinearGradientRect(@contract.WebGpuLinearGradientRectCommand::{
        rect: @contract.WebGpuRect::{ x: 24, y: 18, width: 32, height: 24, },
        x0: 24,
        y0: 18,
        x1: 24,
        y1: 18,
        start_color: @contract.webgpu_fixture_gradient_start,
        end_color: @contract.webgpu_fixture_gradient_end,
      }),
    ],
  }
  assert_eq(
    @contract.decide_webgpu_scene_route(degenerate_gradient),
    @contract.FallbackCanvas2d(@contract.ERROR_GRADIENT_GEOMETRY),
  )
}

///|
test "CPU reference renders the fixture through Sun graphics and matches probes" {
  let scene = webgpu_test_fixture_scene()
  let reference = match @contract.render_webgpu_cpu_reference(scene) {
    Ok(reference) => reference
    Err(_) => abort("CPU reference render failed")
  }
  assert_eq(reference.width, 64)
  assert_eq(reference.height, 48)
  assert_eq(reference.row_bytes, 256)
  assert_eq(reference.pixels.length(), 12288)
  assert_eq(reference.checksum, @contract.webgpu_cpu_reference_checksum)
  assert_eq(reference.non_clear_pixel_count, 1048)
  assert_eq(reference.probes.length(), 7)
  let probes = reference.probes
  assert_eq(
    (probes[0].r, probes[0].g, probes[0].b, probes[0].a),
    (248, 250, 252, 255),
  )
  assert_eq(
    (probes[1].r, probes[1].g, probes[1].b, probes[1].a),
    (248, 250, 252, 255),
  )
  assert_eq(
    (probes[2].r, probes[2].g, probes[2].b, probes[2].a),
    (24, 84, 214, 255),
  )
  assert_eq(
    (probes[3].r, probes[3].g, probes[3].b, probes[3].a),
    (24, 84, 214, 255),
  )
  assert_eq(
    (probes[4].r, probes[4].g, probes[4].b, probes[4].a),
    (248, 188, 50, 255),
  )
  assert_eq(
    (probes[5].r, probes[5].g, probes[5].b, probes[5].a),
    (186, 112, 114, 255),
  )
  assert_eq(
    (probes[6].r, probes[6].g, probes[6].b, probes[6].a),
    (128, 40, 174, 255),
  )
}

///|
test "readback parity requires exact opaque rect and records gradient deltas" {
  let scene = webgpu_test_fixture_scene()
  let reference = match @contract.render_webgpu_cpu_reference(scene) {
    Ok(reference) => reference
    Err(_) => abort("CPU reference render failed")
  }
  let exact = @contract.check_webgpu_readback(
    scene,
    reference,
    reference.pixels,
  )
  assert_true(exact.checksum_matches)
  assert_true(exact.readback_matches_cpu)
  assert_true(exact.background_exact)
  assert_true(exact.opaque_rect_exact)
  assert_true(exact.gradient_exact)
  assert_eq(exact.gradient_max_delta, 0)
  assert_eq(exact.non_clear_pixel_count, 1048)
  assert_eq(exact.opaque_pixel_count, 280)
  assert_eq(exact.gradient_pixel_count, 768)
  assert_eq(exact.probes.length(), 7)
  for probe in exact.probes {
    assert_true(probe.matches)
  }
  let bytes = reference.pixels.to_array()
  let offset = (30 * 64 + 40) * 4
  bytes[offset] = (bytes[offset].to_int() + 1).to_byte()
  let mutated = Bytes::from_array(bytes)
  let partial = @contract.check_webgpu_readback(scene, reference, mutated)
  assert_true(partial.opaque_rect_exact)
  assert_true(partial.background_exact)
  assert_false(partial.gradient_exact)
  assert_false(partial.readback_matches_cpu)
  assert_false(partial.checksum_matches)
  assert_eq(partial.gradient_max_delta, 1)
  assert_false(partial.probes[5].matches)
}
