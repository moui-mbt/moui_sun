///|
/// iOS simulator runtime assembly for the 17 Sun capability scenes.
///
/// The CPU/CoreText scenes are executed twice against fresh renderers, each
/// final frame is presented through `IosHostSurface`, and CoreText verifies
/// both the system face and the checked-in fixture face registered through
/// `IosFontSource`. Only scenes that pass their deterministic checks are
/// emitted as observed or partial; failures become explicit unsupported or
/// skipped entries and never carry render measurements.

///|
let ios_capability_report_bytes : Ref[Bytes] = Ref(b"")

///|
fn ios_capability_abs_int(value : Int32) -> Int32 {
  if value < 0 {
    -value
  } else {
    value
  }
}

///|
fn ios_capability_probe_white(probe : IosCapabilityProbe) -> Bool {
  probe.red >= 250 &&
  probe.green >= 250 &&
  probe.blue >= 250 &&
  probe.alpha >= 250
}

///|
fn ios_capability_probe_dark(probe : IosCapabilityProbe) -> Bool {
  probe.red <= 32 && probe.green <= 32 && probe.blue <= 32 && probe.alpha >= 240
}

///|
fn ios_capability_probe_red_dominant(probe : IosCapabilityProbe) -> Bool {
  probe.red >= 180 &&
  probe.green <= 95 &&
  probe.blue <= 95 &&
  probe.alpha >= 240
}

///|
fn ios_capability_probe_blue_dominant(probe : IosCapabilityProbe) -> Bool {
  probe.blue >= 180 &&
  probe.red <= 95 &&
  probe.green <= 160 &&
  probe.alpha >= 240
}

///|
fn ios_capability_probe_green_dominant(probe : IosCapabilityProbe) -> Bool {
  probe.green >= 150 &&
  probe.red <= 95 &&
  probe.blue <= 125 &&
  probe.alpha >= 240
}

///|
fn ios_capability_probe_gray_in_range(
  probe : IosCapabilityProbe,
  minimum : Int32,
  maximum : Int32,
) -> Bool {
  probe.alpha >= 250 &&
  probe.red >= minimum &&
  probe.red <= maximum &&
  probe.green >= minimum &&
  probe.green <= maximum &&
  probe.blue >= minimum &&
  probe.blue <= maximum &&
  ios_capability_abs_int(probe.red - probe.green) <= 6 &&
  ios_capability_abs_int(probe.red - probe.blue) <= 6
}

///|
fn ios_capability_probe_purple_fill(probe : IosCapabilityProbe) -> Bool {
  probe.red >= 70 &&
  probe.red <= 155 &&
  probe.green <= 70 &&
  probe.blue >= 120 &&
  probe.alpha >= 240
}

///|
fn ios_capability_probe_mixed_red_blue(probe : IosCapabilityProbe) -> Bool {
  probe.red >= 70 &&
  probe.blue >= 120 &&
  probe.green <= 24 &&
  probe.alpha >= 240
}

///|
fn ios_capability_async_probe_coords_exact(
  probes : Array[IosCapabilityProbe],
) -> Bool {
  guard probes.length() == 4 else { return false }
  probes[0].x == 4 &&
  probes[0].y == 4 &&
  probes[1].x == 14 &&
  probes[1].y == 14 &&
  probes[2].x == 20 &&
  probes[2].y == 14 &&
  probes[3].x == 24 &&
  probes[3].y == 14
}

///|
fn ios_capability_scene_semantics_observed(
  id : String,
  execution : IosCapabilitySceneExecution,
) -> Bool {
  if execution.unsupported_count != 0 || !execution.repeat_equal {
    return false
  }
  match id {
    "Rect" => {
      guard execution.probes.length() == 3 else { return false }
      ios_capability_probe_white(execution.probes[0]) &&
      ios_capability_probe_blue_dominant(execution.probes[1]) &&
      ios_capability_probe_red_dominant(execution.probes[2])
    }
    "RoundedRect" => {
      guard execution.probes.length() == 4 else { return false }
      ios_capability_probe_white(execution.probes[0]) &&
      ios_capability_probe_green_dominant(execution.probes[1]) &&
      ios_capability_probe_red_dominant(execution.probes[2]) &&
      ios_capability_probe_white(execution.probes[3])
    }
    "Gradient" => {
      guard execution.probes.length() == 4 else { return false }
      ios_capability_probe_red_dominant(execution.probes[0]) &&
      ios_capability_probe_blue_dominant(execution.probes[1]) &&
      ios_capability_probe_gray_in_range(execution.probes[2], 200, 250) &&
      ios_capability_probe_gray_in_range(execution.probes[3], 0, 35)
    }
    "Shadow" => {
      guard execution.probes.length() == 3 else { return false }
      ios_capability_probe_white(execution.probes[0]) &&
      ios_capability_probe_blue_dominant(execution.probes[1]) &&
      ios_capability_probe_gray_in_range(execution.probes[2], 100, 225)
    }
    "Text" => {
      guard execution.probes.length() == 3 else { return false }
      ios_capability_probe_dark(execution.probes[0]) &&
      ios_capability_probe_dark(execution.probes[1]) &&
      ios_capability_probe_white(execution.probes[2])
    }
    "Image" => {
      guard execution.probes.length() == 4 else { return false }
      ios_capability_probe_white(execution.probes[0]) &&
      ios_capability_probe_red_dominant(execution.probes[1]) &&
      ios_capability_probe_mixed_red_blue(execution.probes[2]) &&
      ios_capability_probe_blue_dominant(execution.probes[3])
    }
    "Clip" => {
      guard execution.probes.length() == 12 else { return false }
      ios_capability_probe_white(execution.probes[0]) &&
      ios_capability_probe_blue_dominant(execution.probes[1]) &&
      ios_capability_probe_green_dominant(execution.probes[2]) &&
      // (80,8) and (80,14) fall inside the transformed triangle, so the
      // last segment repaints the earlier path clip's white and red.
      ios_capability_probe_blue_dominant(execution.probes[3]) &&
      ios_capability_probe_red_dominant(execution.probes[4]) &&
      ios_capability_probe_blue_dominant(execution.probes[5]) &&
      // Nested path clips intersect: (12,12) is outside the outer path
      // (rect clip blue survives), (20,20) is inside the outer path only,
      // (26,26) is inside the inner path, and (90,10) is outside both.
      ios_capability_probe_blue_dominant(execution.probes[6]) &&
      ios_capability_probe_red_dominant(execution.probes[7]) &&
      ios_capability_probe_green_dominant(execution.probes[8]) &&
      ios_capability_probe_white(execution.probes[9]) &&
      // Transformed path clip: (78,10) is inside the triangle in the
      // transformed frame, (86,14) is inside its control bounds only and
      // keeps the first path clip's red.
      ios_capability_probe_blue_dominant(execution.probes[10]) &&
      ios_capability_probe_red_dominant(execution.probes[11])
    }
    "Transform" => {
      guard execution.probes.length() == 4 else { return false }
      ios_capability_probe_white(execution.probes[0]) &&
      ios_capability_probe_blue_dominant(execution.probes[1]) &&
      ios_capability_probe_blue_dominant(execution.probes[2]) &&
      ios_capability_probe_white(execution.probes[3])
    }
    "Opacity" => {
      guard execution.probes.length() == 3 else { return false }
      let red_half = execution.probes[1]
      let blue_half = execution.probes[2]
      ios_capability_probe_white(execution.probes[0]) &&
      red_half.red >= 245 &&
      red_half.green >= 105 &&
      red_half.green <= 165 &&
      red_half.blue >= 105 &&
      red_half.blue <= 165 &&
      red_half.alpha >= 240 &&
      blue_half.blue >= 245 &&
      blue_half.red >= 105 &&
      blue_half.red <= 165 &&
      blue_half.green >= 125 &&
      blue_half.green <= 185 &&
      blue_half.alpha >= 240
    }
    "LayerCompositing" => {
      guard execution.probes.length() == 5 && execution.cache_hit_count > 0 else {
        return false
      }
      ios_capability_probe_gray_in_range(execution.probes[0], 88, 112) &&
      ios_capability_probe_gray_in_range(execution.probes[1], 205, 250) &&
      ios_capability_probe_green_dominant(execution.probes[2]) &&
      ios_capability_probe_red_dominant(execution.probes[3]) &&
      ios_capability_probe_gray_in_range(execution.probes[4], 180, 220)
    }
    "BlendMode" => {
      guard execution.probes.length() == 4 else { return false }
      ios_capability_probe_gray_in_range(execution.probes[0], 88, 112) &&
      ios_capability_probe_gray_in_range(execution.probes[1], 205, 250) &&
      ios_capability_probe_gray_in_range(execution.probes[2], 168, 208) &&
      ios_capability_probe_gray_in_range(execution.probes[3], 88, 112)
    }
    "FilterEffect" => {
      guard execution.probes.length() == 4 else { return false }
      let blurred_red = execution.probes[1]
      let blurred_edge = execution.probes[2]
      let scoped_black = execution.probes[3]
      ios_capability_probe_white(execution.probes[0]) &&
      blurred_red.red >= 150 &&
      blurred_red.green <= 24 &&
      blurred_red.blue <= 24 &&
      blurred_edge.red >= 20 &&
      blurred_edge.red <= 90 &&
      blurred_edge.green <= 16 &&
      blurred_edge.blue <= 16 &&
      scoped_black.red <= 16 &&
      scoped_black.green <= 16 &&
      scoped_black.blue <= 16 &&
      scoped_black.alpha >= 250
    }
    "PathVector" => {
      guard execution.probes.length() == 3 else { return false }
      ios_capability_probe_white(execution.probes[0]) &&
      ios_capability_probe_purple_fill(execution.probes[1]) &&
      ios_capability_probe_red_dominant(execution.probes[2])
    }
    "ShaderEffect" => {
      guard execution.probes.length() == 4 else { return false }
      ios_capability_probe_red_dominant(execution.probes[0]) &&
      ios_capability_probe_blue_dominant(execution.probes[1]) &&
      ios_capability_probe_green_dominant(execution.probes[2]) &&
      ios_capability_probe_gray_in_range(execution.probes[3], 0, 40)
    }
    "TextShaping" => {
      guard execution.probes.length() == 4 && execution.layout_observed else {
        return false
      }
      // Ink inside both glyph boxes, white above the ink band, and white
      // outside the run: the second dark probe discriminates glyph ink
      // from a single-glyph or placeholder render.
      ios_capability_probe_dark(execution.probes[0]) &&
      ios_capability_probe_dark(execution.probes[1]) &&
      ios_capability_probe_white(execution.probes[2]) &&
      ios_capability_probe_white(execution.probes[3])
    }
    "EmojiText" => {
      guard execution.probes.length() == 5 &&
        execution.emoji_diagnostic_observed else {
        return false
      }
      // Layer-boundary discrimination: (9, 14) is the last physical pixel
      // of the opaque red layer and (10, 14) the first of the 50%-alpha
      // green layer. A merged, single-layer, or off-by-one raster fails.
      let last_red = execution.probes[1]
      let first_half_green = execution.probes[2]
      let half_green = execution.probes[3]
      execution.probes[0].red >= 230 &&
      execution.probes[0].green <= 24 &&
      execution.probes[0].blue <= 24 &&
      execution.probes[0].alpha >= 250 &&
      last_red.red >= 230 &&
      last_red.green <= 24 &&
      last_red.blue <= 24 &&
      last_red.alpha >= 250 &&
      first_half_green.green >= 230 &&
      first_half_green.red >= 100 &&
      first_half_green.red <= 165 &&
      first_half_green.blue >= 100 &&
      first_half_green.blue <= 165 &&
      first_half_green.alpha >= 250 &&
      half_green.green >= 230 &&
      half_green.red >= 100 &&
      half_green.red <= 165 &&
      half_green.blue >= 100 &&
      half_green.blue <= 165 &&
      half_green.alpha >= 250 &&
      ios_capability_probe_white(execution.probes[4])
    }
    "AsyncImage" => {
      guard execution.probes.length() == 4 &&
        execution.async_initial_non_clear_pixels > 0 &&
        ios_capability_async_probe_coords_exact(execution.probes) &&
        ios_capability_async_probe_coords_exact(execution.async_initial_probes) &&
        ios_capability_async_probe_coords_exact(
          execution.async_placeholder_probes,
        ) &&
        ios_capability_probe_equal_arrays(
          execution.async_initial_probes,
          execution.async_placeholder_probes,
        ) &&
        !ios_capability_probe_equal_arrays(
          execution.async_initial_probes,
          execution.probes,
        ) &&
        execution.async_placeholder_checksum != 0UL &&
        execution.async_placeholder_checksum == execution.async_initial_checksum &&
        execution.async_ready_checksum != 0UL &&
        execution.async_final_checksum == execution.async_ready_checksum &&
        ios_capability_scene_image_records_equal(
          execution.async_loading_records,
          execution.async_placeholder_records,
        ) &&
        ios_capability_scene_async_loading_records_exact(
          execution.async_loading_records,
          ios_capability_scene_png_source(),
        ) &&
        ios_capability_scene_async_ready_records_exact(
          execution.async_ready_records,
          ios_capability_scene_png_source(),
        ) &&
        ios_capability_scene_image_records_equal(
          execution.async_ready_records,
          execution.async_final_records,
        ) &&
        execution.async_loading_observed &&
        execution.async_loading_request_observed &&
        execution.async_completion_observed &&
        execution.async_ready_observed &&
        execution.async_placeholder_stable_observed &&
        execution.async_stale_completion_rejected_observed &&
        execution.async_stale_wrong_source_rejected_observed &&
        execution.async_stale_replay_rejected_observed &&
        execution.async_token_replay_rejected_observed &&
        execution.async_failed_completion_rejected_observed &&
        execution.async_failed_before_load_rejected_observed &&
        execution.async_initial_differs_from_final &&
        execution.async_initial_repeat_equal else {
        return false
      }
      let initial_frame = match execution.async_initial_frame {
        Some(frame) => frame
        None => return false
      }
      guard initial_frame.width() == ios_capability_frame_width &&
        initial_frame.height() == ios_capability_frame_height else {
        return false
      }
      let initial_center = match execution.async_initial_center_probe {
        Some(probe) => probe
        None => return false
      }
      initial_center.alpha >= 250 &&
      !ios_capability_probe_white(initial_center) &&
      ios_capability_probe_white(execution.probes[0]) &&
      ios_capability_probe_red_dominant(execution.probes[1]) &&
      ios_capability_probe_mixed_red_blue(execution.probes[2]) &&
      ios_capability_probe_blue_dominant(execution.probes[3])
    }
    _ => false
  }
}

///|
fn ios_capability_catalog_commands(id : String) -> Array[String] {
  match ios_capability_commands_for_id(id) {
    Some(value) => value
    None => []
  }
}

///|
fn ios_capability_catalog_features(id : String) -> Array[String] {
  match ios_capability_features_for_id(id) {
    Some(value) => value
    None => []
  }
}

///|
fn ios_capability_unsupported_observation(
  id : String,
  reason : String,
) -> IosCapabilityObservation {
  {
    id,
    status: Unsupported,
    checksum: 0UL,
    non_clear_pixels: 0,
    probes: [],
    commands: ios_capability_catalog_commands(id),
    features: ios_capability_catalog_features(id),
    boundary: ios_capability_boundary,
    reason,
    repeat_equal: false,
  }
}

///|
fn ios_capability_runtime_observation(
  id : String,
  execution_result : Result[IosCapabilitySceneExecution, String],
  host_presentation_error : String?,
  core_text_status : Int32,
  fixture_core_text_status : Int32,
) -> IosCapabilityObservation {
  let execution = match execution_result {
    Ok(value) => value
    Err(message) =>
      return ios_capability_unsupported_observation(
        id,
        "UNSUPPORTED: \{id} capability scene could not be executed on the CPU/CoreText path: \{message}",
      )
  }
  match host_presentation_error {
    Some(message) =>
      return ios_capability_unsupported_observation(
        id,
        "UNSUPPORTED: \{id} IosHostSurface presentation failed: \{message}",
      )
    None => ()
  }
  if execution.unsupported_count != 0 {
    return ios_capability_unsupported_observation(
      id,
      "UNSUPPORTED: \{id} Sun renderer reported \{execution.unsupported_count} unsupported command(s)",
    )
  }
  if !ios_capability_scene_commands_match_catalog(id) {
    return ios_capability_unsupported_observation(
      id,
      "UNSUPPORTED: \{id} scene draw commands do not match the checked-in capability catalog",
    )
  }
  if !execution.repeat_equal {
    return ios_capability_unsupported_observation(
      id,
      "UNSUPPORTED: \{id} fresh-renderer checksum or pixel-probe repeat differed",
    )
  }
  if execution.checksum == 0UL ||
    execution.non_clear_pixels <= 0 ||
    execution.probes.length() == 0 {
    return ios_capability_unsupported_observation(
      id,
      "UNSUPPORTED: \{id} scene produced no observable pixels",
    )
  }
  if id == "Text" || id == "TextShaping" {
    if core_text_status != 0 || fixture_core_text_status != 0 {
      return ios_capability_unsupported_observation(
        id,
        "UNSUPPORTED: \{id} CoreText bridge verification failed (system status \{core_text_status}, fixture status \{fixture_core_text_status}); text measurement was not observed.",
      )
    }
  }
  if id == "TextShaping" && !execution.layout_observed {
    return ios_capability_unsupported_observation(
      id, "UNSUPPORTED: TextShaping CPU paragraph/caret layout diagnostic was not ready; bounded text layout was not observed.",
    )
  }
  if id == "EmojiText" && !execution.emoji_diagnostic_observed {
    return ios_capability_unsupported_observation(
      id, "UNSUPPORTED: EmojiText COLR v0/CPAL color-glyph diagnostic was not ready (exact glyph_format, coverage, glyph/cluster counts, and extent); bounded color-glyph raster was not observed.",
    )
  }
  if id == "AsyncImage" {
    if execution.async_initial_frame is None ||
      execution.async_initial_non_clear_pixels <= 0 ||
      !execution.async_loading_observed ||
      !execution.async_loading_request_observed ||
      !execution.async_completion_observed ||
      !execution.async_ready_observed ||
      !execution.async_placeholder_stable_observed ||
      !execution.async_stale_completion_rejected_observed ||
      !execution.async_stale_wrong_source_rejected_observed ||
      !execution.async_stale_replay_rejected_observed ||
      !execution.async_token_replay_rejected_observed ||
      !execution.async_failed_completion_rejected_observed ||
      !execution.async_failed_before_load_rejected_observed ||
      !execution.async_initial_differs_from_final ||
      !execution.async_initial_repeat_equal ||
      execution.async_placeholder_checksum == 0UL ||
      execution.async_ready_checksum == 0UL ||
      !ios_capability_scene_image_records_equal(
        execution.async_ready_records,
        execution.async_final_records,
      ) ||
      ios_capability_probe_equal_arrays(
        execution.async_initial_probes,
        execution.probes,
      ) {
      return ios_capability_unsupported_observation(
        id, "UNSUPPORTED: AsyncImage exact Loading/Ready records, stable placeholder, initial-vs-ready checksum discrimination, decoded-payload background_io completion, or stale/failed completion rejection was not observed on the CPU/CoreText path.",
      )
    }
  }
  if id == "LayerCompositing" && execution.cache_hit_count <= 0 {
    return ios_capability_unsupported_observation(
      id, "UNSUPPORTED: LayerCompositing retained-layer cache hit was not observed across the two passes",
    )
  }
  if !ios_capability_scene_semantics_observed(id, execution) {
    return ios_capability_unsupported_observation(
      id,
      "UNSUPPORTED: \{id} deterministic pixel probe check failed on the CPU/CoreText path",
    )
  }
  let expected_status = match ios_capability_expected_status_for_id(id) {
    Some(value) => value
    None =>
      return ios_capability_unsupported_observation(
        id,
        "UNSUPPORTED: \{id} is not present in the checked-in capability proof catalog",
      )
  }
  let reason = match expected_status {
    Observed => ""
    Partial =>
      match ios_capability_partial_reason_for_id(id) {
        Some(value) => value
        None =>
          return ios_capability_unsupported_observation(
            id,
            "UNSUPPORTED: \{id} partial boundary reason is missing from the capability catalog",
          )
      }
    _ =>
      return ios_capability_unsupported_observation(
        id,
        "UNSUPPORTED: \{id} has an unexpected expected status in the capability catalog",
      )
  }
  {
    id,
    status: expected_status,
    checksum: execution.checksum,
    non_clear_pixels: execution.non_clear_pixels,
    probes: execution.probes.copy(),
    commands: ios_capability_catalog_commands(id),
    features: ios_capability_catalog_features(id),
    boundary: ios_capability_boundary,
    reason,
    repeat_equal: execution.repeat_equal,
  }
}

///|
fn ios_capability_host_error_message(error : @host.HostError) -> String {
  match error {
    UnsupportedHost(message) => message
    PresentFailed(present_error) =>
      match present_error {
        InvalidDimensions(width, height) =>
          "invalid dimensions \{width}x\{height}"
        SizeMismatch(width, height, frame_width, frame_height) =>
          "frame size mismatch \{frame_width}x\{frame_height} vs \{width}x\{height}"
        RectOutOfBounds(x, y, width, height, frame_width, frame_height) =>
          "rect \{x},\{y},\{width}x\{height} outside frame \{frame_width}x\{frame_height}"
        InvalidRowBytes(row_bytes, expected) =>
          "invalid row bytes \{row_bytes}, expected \{expected}"
        PixelBufferTooSmall(length, expected) =>
          "pixel buffer length \{length} is smaller than \{expected}"
      }
    PresentBackendFailed(message) => message
    PlatformFontQueryFailed(message) => message
    PlatformFontRegisterFailed(message) => message
  }
}

///|
fn ios_capability_frame_to_rgba(
  frame : @moui_sun_renderer.SunPixelFrame,
) -> @host.RgbaFrame {
  @host.RgbaFrame::new(
    width=frame.width(),
    height=frame.height(),
    row_bytes=frame.row_bytes(),
    pixels=frame.bytes(),
  )
}

///|
fn ios_capability_present_scene_frame(
  surface : @ios.IosHostSurface,
  frame : @moui_sun_renderer.SunPixelFrame,
) -> String? {
  match surface.present_rgba(ios_capability_frame_to_rgba(frame)) {
    Ok(_) => None
    Err(error) => Some(ios_capability_host_error_message(error))
  }
}

///|
fn ios_capability_set_report(report : String) -> Unit {
  ios_capability_report_bytes.val = @utf8.encode(report[:], bom=false)
}

///|
fn ios_capability_set_skipped_report(reason : String) -> Unit {
  ios_capability_set_report(
    ios_capability_format_report(
      ios_capability_skipped_observations(reason),
      false,
    ),
  )
}

///|
fn ios_capability_join_errors(errors : Array[String]) -> String {
  let builder = StringBuilder(capacity=errors.length() * 48 + 16)
  for index in 0..<errors.length() {
    if index > 0 {
      builder.write_string("; ")
    }
    builder.write_string(errors[index])
  }
  builder.to_string()
}

///|
fn ios_capability_coretext_fixture_verify() -> Int32 {
  let fixture_family = "SunSmoke"
  let fixture_key = "SunSmoke"
  let bridge = @ios.IosCoreTextBridge::new()
  let source = @ios.IosFontSource::new()
  source.insert_bundled(fixture_key, @scene.smoke_font_bytes())
  let mut status : Int32 = 0
  let registered = match source.read_bytes(fixture_key) {
    Ok(_) => true
    Err(_) => false
  }
  if !registered {
    status = status | 1
  }
  if status.land(1) == 0 {
    let already_usable = match
      bridge.font_face_metrics(fixture_family, 10.0, 400, @ios.Normal) {
      Ok(metrics) => metrics.get_line_height() > 0.0
      Err(_) => false
    }
    if !already_usable {
      match source.register_bundled_font(fixture_family, fixture_key) {
        Ok(_) => ()
        Err(_) => status = status | 1
      }
    }
  }
  if status.land(1) == 0 {
    match bridge.font_face_metrics(fixture_family, 10.0, 400, @ios.Normal) {
      Ok(metrics) => if metrics.get_line_height() <= 0.0 { status = status | 2 }
      Err(_) => status = status | 2
    }
    match bridge.measure_text("AB", fixture_family, 10.0, 400, @ios.Normal) {
      Ok(layout) =>
        if layout.get_width() <= 0.0 ||
          layout.get_caret_positions().length() != 3 {
          status = status | 4
        }
      Err(_) => status = status | 4
    }
  }
  status
}

///|
#export_name("moui_ios_capabilities_run")
pub fn ios_capability_run(
  view_handle : UInt64,
  layer_handle : UInt64,
  layer_scale : Double,
) -> Int32 {
  if layer_scale != ios_capability_scale {
    ios_capability_set_skipped_report(
      "SKIP: iOS capability scenes require scale 2 at 48x32 logical; observed layer scale \{layer_scale}.",
    )
    return 5
  }
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=ios_capability_logical_width,
    logical_height=ios_capability_logical_height,
    scale=layer_scale,
  )
  let surface = match
    @ios.IosHostSurface::attach(
      view_handle,
      layer_handle,
      metrics,
      orientation=@ios.TopDown,
    ) {
    Ok(value) => value
    Err(error) => {
      ios_capability_set_skipped_report(
        "SKIP: IosHostSurface attach failed before capability scenes were presented: \{ios_capability_host_error_message(error)}.",
      )
      return 2
    }
  }
  let core_text_status = ios_proof_coretext_smoke()
  let fixture_core_text_status = ios_capability_coretext_fixture_verify()
  let observations : Array[IosCapabilityObservation] = []
  let mut presentation_failed = false
  for id in ios_capability_ids() {
    let execution = ios_capability_scene_execute(id)
    let mut presentation_error : String? = None
    match execution {
      Ok(result) => {
        if id == "AsyncImage" {
          match result.async_initial_frame {
            Some(frame) =>
              match ios_capability_present_scene_frame(surface, frame) {
                Some(message) => {
                  presentation_failed = true
                  presentation_error = Some(
                    "async loading placeholder: \{message}",
                  )
                }
                None => ()
              }
            None => {
              presentation_failed = true
              presentation_error = Some(
                "async loading placeholder frame was not captured",
              )
            }
          }
        }
        match presentation_error {
          Some(_) => ()
          None =>
            match ios_capability_present_scene_frame(surface, result.frame) {
              Some(message) => {
                presentation_failed = true
                presentation_error = Some(message)
              }
              None => ()
            }
        }
      }
      Err(_) => ()
    }
    observations.push(
      ios_capability_runtime_observation(
        id, execution, presentation_error, core_text_status, fixture_core_text_status,
      ),
    )
  }
  let errors = ios_capability_validate_observations(observations, true)
  if !errors.is_empty() {
    ios_capability_set_skipped_report(
      "SKIP: capability report validation failed before runtime export: \{ios_capability_join_errors(errors)}",
    )
    return 7
  }
  ios_capability_set_report(
    ios_capability_format_report(observations, true, core_text_status~),
  )
  if presentation_failed {
    return 8
  }
  0
}

///|
#export_name("moui_ios_capability_report")
pub fn ios_capability_report_bytes_export() -> Bytes {
  ios_capability_report_bytes.val
}

///|
#export_name("moui_ios_capability_report_length")
pub fn ios_capability_report_length_export() -> Int32 {
  ios_capability_report_bytes.val.length()
}
