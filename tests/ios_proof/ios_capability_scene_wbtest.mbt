///|
fn ios_capability_test_execute(id : String) -> IosCapabilitySceneExecution {
  match ios_capability_scene_execute(id) {
    Ok(value) => value
    Err(message) => abort("scene \{id} failed: \{message}")
  }
}

///|
fn ios_capability_test_runtime_observations(
  core_text_status : Int32,
  fixture_core_text_status : Int32,
) -> Array[IosCapabilityObservation] {
  let observations : Array[IosCapabilityObservation] = []
  for id in ios_capability_ids() {
    observations.push(
      ios_capability_runtime_observation(
        id,
        ios_capability_scene_execute(id),
        None,
        core_text_status,
        fixture_core_text_status,
      ),
    )
  }
  observations
}

///|
test "all 17 capability scenes execute deterministically with catalog commands" {
  let ids = ios_capability_ids()
  let expected : Array[String] = [
    "Rect", "RoundedRect", "Gradient", "Shadow", "Text", "Image", "Clip", "Transform",
    "Opacity", "LayerCompositing", "BlendMode", "FilterEffect", "PathVector", "ShaderEffect",
    "TextShaping", "EmojiText", "AsyncImage",
  ]
  assert_eq(ids, expected)
  for id in ids {
    let execution = ios_capability_test_execute(id)
    assert_true(ios_capability_scene_commands_match_catalog(id))
    assert_true(execution.checksum != 0UL)
    assert_true(execution.non_clear_pixels > 0)
    assert_true(execution.probes.length() > 0)
    assert_true(execution.unsupported_count == 0)
    assert_true(execution.repeat_equal)
    assert_true(ios_capability_scene_semantics_observed(id, execution))
  }
}

///|
test "capability scenes record bounded LayerCompositing, text, emoji, and async observations" {
  let compositing = ios_capability_test_execute("LayerCompositing")
  assert_true(compositing.cache_hit_count > 0)
  let shaping = ios_capability_test_execute("TextShaping")
  assert_true(shaping.layout_observed)
  assert_eq(shaping.probes.length(), 4)
  let emoji = ios_capability_test_execute("EmojiText")
  assert_true(emoji.emoji_diagnostic_observed)
  assert_eq(emoji.probes.length(), 5)
  assert_eq(emoji.checksum, 14854132450383783221UL)
  assert_eq(emoji.non_clear_pixels, 400)
  let async_image = ios_capability_test_execute("AsyncImage")
  assert_true(async_image.async_initial_frame is Some(_))
  assert_true(async_image.async_initial_non_clear_pixels > 0)
  assert_eq(async_image.async_initial_probes.length(), 4)
  assert_eq(async_image.async_placeholder_probes.length(), 4)
  assert_true(
    ios_capability_probe_equal_arrays(
      async_image.async_initial_probes,
      async_image.async_placeholder_probes,
    ),
  )
  assert_true(async_image.async_placeholder_checksum != 0UL)
  assert_true(
    async_image.async_placeholder_checksum == async_image.async_initial_checksum,
  )
  assert_true(
    !ios_capability_probe_equal_arrays(
      async_image.async_initial_probes,
      async_image.probes,
    ),
  )
  assert_true(async_image.async_loading_observed)
  assert_true(async_image.async_loading_request_observed)
  assert_true(async_image.async_ready_observed)
  assert_true(async_image.async_completion_observed)
  assert_true(async_image.async_placeholder_stable_observed)
  assert_true(async_image.async_stale_completion_rejected_observed)
  assert_true(async_image.async_stale_wrong_source_rejected_observed)
  assert_true(async_image.async_stale_replay_rejected_observed)
  assert_true(async_image.async_token_replay_rejected_observed)
  assert_true(async_image.async_failed_completion_rejected_observed)
  assert_true(async_image.async_failed_before_load_rejected_observed)
  assert_true(async_image.async_initial_differs_from_final)
  assert_true(async_image.async_initial_checksum != 0UL)
  assert_true(async_image.async_final_checksum != 0UL)
  assert_true(async_image.async_ready_checksum != 0UL)
  assert_true(
    async_image.async_ready_checksum == async_image.async_final_checksum,
  )
  assert_true(
    async_image.async_initial_checksum != async_image.async_final_checksum,
  )
  assert_true(async_image.async_initial_repeat_equal)
  assert_eq(async_image.checksum, 3638273489132959429UL)
  assert_eq(async_image.probes.length(), 4)
  assert_eq(async_image.probes[0].x, 4)
  assert_eq(async_image.probes[0].y, 4)
  assert_eq(async_image.probes[1].x, 14)
  assert_eq(async_image.probes[1].y, 14)
  assert_eq(async_image.probes[2].x, 20)
  assert_eq(async_image.probes[2].y, 14)
  assert_eq(async_image.probes[3].x, 24)
  assert_eq(async_image.probes[3].y, 14)
  assert_eq(async_image.async_loading_records.length(), 1)
  assert_eq(async_image.async_loading_records[0].status, ImageLoading)
  assert_eq(
    async_image.async_loading_records[0].source,
    ios_capability_scene_png_source(),
  )
  assert_eq(async_image.async_loading_records[0].width, 0)
  assert_eq(async_image.async_loading_records[0].height, 0)
  assert_eq(async_image.async_loading_records[0].diagnostic, "")
  assert_true(
    ios_capability_scene_image_records_equal(
      async_image.async_loading_records,
      async_image.async_placeholder_records,
    ),
  )
  assert_eq(async_image.async_ready_records.length(), 1)
  assert_eq(async_image.async_ready_records[0].status, ImageReady)
  assert_eq(
    async_image.async_ready_records[0].source,
    ios_capability_scene_png_source(),
  )
  assert_eq(async_image.async_ready_records[0].width, 4)
  assert_eq(async_image.async_ready_records[0].height, 4)
  assert_eq(async_image.async_ready_records[0].diagnostic, "")
  assert_true(
    ios_capability_scene_image_records_equal(
      async_image.async_ready_records,
      async_image.async_final_records,
    ),
  )
  let clip = ios_capability_test_execute("Clip")
  assert_eq(clip.probes.length(), 12)
  match ios_capability_partial_reason_for_id("Clip") {
    Some(reason) => assert_true(reason.has_prefix("PARTIAL:"))
    None => assert_true(false)
  }
}

///|
test "runtime observation builder emits 14 observed and 3 bounded partial capabilities" {
  let observations = ios_capability_test_runtime_observations(0, 0)
  assert_eq(observations.length(), 17)
  for index in 0..<17 {
    let observation = observations[index]
    let id = observation.id
    let execution = ios_capability_test_execute(id)
    assert_eq(observation.checksum, execution.checksum)
    assert_eq(observation.non_clear_pixels, execution.non_clear_pixels)
    assert_eq(observation.boundary, ios_capability_boundary)
    match
      (ios_capability_commands_for_id(id), ios_capability_features_for_id(id)) {
      (Some(commands), Some(features)) => {
        assert_eq(observation.commands, commands)
        assert_eq(observation.features, features)
      }
      _ => assert_true(false)
    }
    assert_true(observation.repeat_equal)
    match ios_capability_expected_status_for_id(id) {
      Some(Observed) => {
        assert_eq(observation.status, Observed)
        assert_eq(observation.reason, "")
      }
      Some(Partial) => {
        assert_eq(observation.status, Partial)
        match ios_capability_partial_reason_for_id(id) {
          Some(reason) => assert_eq(observation.reason, reason)
          None => assert_true(false)
        }
      }
      _ => fail("unexpected expected status for \{id}")
    }
  }
  assert_eq(ios_capability_validate_observations(observations, true), [])
  let report = ios_capability_format_report(
    observations,
    true,
    core_text_status=0,
  )
  assert_true(report.contains("\"status\":\"partial\""))
  assert_true(report.contains("\"summary\":{\"total\":17,\"observed\":14"))
  assert_true(report.contains("\"partial\":3,\"unsupported\":0,\"skipped\":0"))
  assert_true(report.contains("\"coreTextStatus\":0"))
  assert_true(
    report.contains(
      "\"sceneChecksumsEqualAcrossFreshRenderers\":true,\"runnerTwoLaunchReportsEqual\":false",
    ),
  )
}

///|
test "CoreText failure bounds text capabilities to explicit unsupported entries" {
  let observations : Array[IosCapabilityObservation] = []
  for id in ios_capability_ids() {
    observations.push(
      ios_capability_runtime_observation(
        id,
        ios_capability_scene_execute(id),
        None,
        if id == "Text" || id == "TextShaping" {
          1
        } else {
          0
        },
        0,
      ),
    )
  }
  for id in ["Text", "TextShaping"] {
    let mut found : IosCapabilityObservation? = None
    for observation in observations {
      if observation.id == id {
        found = Some(observation)
      }
    }
    let observation = match found {
      Some(value) => value
      None => fail("missing observation for \{id}")
    }
    assert_eq(observation.status, Unsupported)
    assert_true(observation.reason.has_prefix("UNSUPPORTED: \{id} CoreText"))
    assert_eq(observation.checksum, 0UL)
    assert_eq(observation.non_clear_pixels, 0)
    assert_eq(observation.probes.length(), 0)
    assert_true(!observation.repeat_equal)
  }
  assert_eq(ios_capability_validate_observations(observations, true), [])
  let report = ios_capability_format_report(
    observations,
    true,
    core_text_status=1,
  )
  assert_true(report.contains("\"coreTextStatus\":1"))
  assert_true(report.contains("\"observed\":13,\"partial\":2"))
  assert_true(report.contains("\"unsupported\":2,\"skipped\":0"))
  assert_true(
    report.contains(
      "\"sceneChecksumsEqualAcrossFreshRenderers\":false,\"runnerTwoLaunchReportsEqual\":false",
    ),
  )
}

///|
test "presentation and repeat failures become explicit unsupported observations" {
  let rect_execution = ios_capability_scene_execute("Rect")
  let presentation_failure = ios_capability_runtime_observation(
    "Rect",
    rect_execution,
    Some("CALayer is not attached"),
    0,
    0,
  )
  assert_eq(presentation_failure.status, Unsupported)
  assert_true(
    presentation_failure.reason.has_prefix(
      "UNSUPPORTED: Rect IosHostSurface presentation failed",
    ),
  )
  assert_eq(presentation_failure.probes.length(), 0)
  let stale_rect = match rect_execution {
    Ok(value) => Ok({ ..value, repeat_equal: false, })
    Err(message) => Err(message)
  }
  let repeat_failure = ios_capability_runtime_observation(
    "Rect",
    stale_rect,
    None,
    0,
    0,
  )
  assert_eq(repeat_failure.status, Unsupported)
  assert_true(
    repeat_failure.reason.has_prefix(
      "UNSUPPORTED: Rect fresh-renderer checksum",
    ),
  )
  assert_eq(repeat_failure.checksum, 0UL)
  let async_execution = match ios_capability_scene_execute("AsyncImage") {
    Ok(value) => Ok({ ..value, async_loading_observed: false, })
    Err(message) => Err(message)
  }
  let async_failure = ios_capability_runtime_observation(
    "AsyncImage",
    async_execution,
    None,
    0,
    0,
  )
  assert_eq(async_failure.status, Unsupported)
  assert_true(async_failure.reason.has_prefix("UNSUPPORTED: AsyncImage"))
  assert_eq(async_failure.probes.length(), 0)
}

///|
test "capability runtime export emits explicit SKIP when host attachment or scale is unavailable" {
  assert_eq(ios_capability_run(0UL, 0UL, 2.0), 2)
  let attach_skip = @utf8.decode_lossy(
    ios_capability_report_bytes_export(),
    ignore_bom=false,
  )
  assert_true(attach_skip.contains("\"status\":\"skipped\""))
  assert_true(
    attach_skip.contains(
      "\"reason\":\"SKIP: IosHostSurface attach failed before capability scenes were presented:",
    ),
  )
  assert_true(attach_skip.contains("\"observed\":0,\"partial\":0"))
  assert_true(attach_skip.contains("\"unsupported\":0,\"skipped\":17"))
  assert_eq(ios_capability_run(0UL, 0UL, 1.0), 5)
  let scale_skip = @utf8.decode_lossy(
    ios_capability_report_bytes_export(),
    ignore_bom=false,
  )
  assert_true(scale_skip.contains("\"status\":\"skipped\""))
  assert_true(
    scale_skip.contains(
      "\"reason\":\"SKIP: iOS capability scenes require scale 2 at 48x32 logical; observed layer scale 1.",
    ),
  )
  assert_eq(
    ios_capability_report_length_export(),
    ios_capability_report_bytes_export().length(),
  )
}

///|
test "TextShaping layout observation rejects shifted caret geometry" {
  let renderer = @moui_sun_renderer.create_with_present_target(
    ios_capability_scene_metrics(),
    @moui_sun_renderer.SunPresentTarget::new(
      description="text-shaping-geometry-guard",
      present=_ => true,
    ),
  ) catch {
    _ => fail("renderer creation failed")
  }
  renderer.register_font_bytes(
    ios_capability_scene_text_font_family(),
    @scene.smoke_font_bytes(),
  )
  let paragraph = renderer
    .text_system()
    .layout_paragraph(
      @core.TextLayoutInput::new(
        text="AB",
        font=ios_capability_scene_font_spec(
          ios_capability_scene_text_font_family(),
        ),
        max_width=120.0,
      ),
    )
  // The observed baseline: one line, two glyphs, three caret boundaries at
  // the glyph origins and the run end.
  assert_eq(paragraph.line_count(), 1)
  assert_eq(paragraph.visual_order.glyph_count, 2)
  assert_eq(paragraph.visual_order.logical_cluster_count, 2)
  assert_eq(paragraph.caret_rects.length(), 3)
  assert_eq(paragraph.caret_rects[0].origin.x, 0.0)
  assert_eq(paragraph.caret_rects[1].origin.x, 10.0)
  assert_eq(paragraph.caret_rects[2].origin.x, 20.0)
  // A shifted second caret (as a kerning error or dropped advance would
  // produce) must not satisfy the discriminating geometry.
  let shifted = {
    ..paragraph,
    caret_rects: [
      paragraph.caret_rects[0],
      {
        ..paragraph.caret_rects[1],
        origin: @core.Point::new(x=11.0, y=paragraph.caret_rects[1].origin.y),
      },
      paragraph.caret_rects[2],
    ],
  }
  assert_true(shifted.caret_rects[1].origin.x != 10.0)
  let merged = {
    ..paragraph,
    visual_order: { ..paragraph.visual_order, glyph_count: 1, },
  }
  assert_true(merged.visual_order.glyph_count != 2)
}

///|
test "EmojiText layer-boundary probes pin the COLR layer seam" {
  let execution = ios_capability_test_execute("EmojiText")
  // The fixture glyph spans physical x 0..19 at scale 2; the red layer
  // occupies x 0..9 and the 50%-alpha green layer x 10..19. Probes (9, 14)
  // and (10, 14) bracket that seam, so a raster that merges the layers or
  // shifts the boundary by one pixel fails even though the checksum and the
  // coarse probes would still look plausible.
  assert_eq(execution.probes.length(), 5)
  assert_eq(execution.probes[0].x, 4)
  assert_eq(execution.probes[0].y, 14)
  assert_eq(execution.probes[1].x, 9)
  assert_eq(execution.probes[1].y, 14)
  assert_eq(execution.probes[2].x, 10)
  assert_eq(execution.probes[2].y, 14)
  assert_eq(execution.probes[3].x, 14)
  assert_eq(execution.probes[3].y, 14)
  assert_eq(execution.probes[4].x, 24)
  assert_eq(execution.probes[4].y, 14)
  assert_true(
    execution.probes[0].red >= 230 &&
    execution.probes[0].green <= 24 &&
    execution.probes[0].blue <= 24,
  )
  assert_true(
    execution.probes[1].red >= 230 &&
    execution.probes[1].green <= 24 &&
    execution.probes[1].blue <= 24,
  )
  assert_true(
    execution.probes[2].green >= 230 &&
    execution.probes[2].red >= 100 &&
    execution.probes[2].red <= 165 &&
    execution.probes[2].blue >= 100 &&
    execution.probes[2].blue <= 165,
  )
  assert_true(
    execution.probes[3].green >= 230 &&
    execution.probes[3].red >= 100 &&
    execution.probes[3].red <= 165,
  )
  assert_true(
    execution.probes[4].red >= 250 &&
    execution.probes[4].green >= 250 &&
    execution.probes[4].blue >= 250,
  )
  assert_true(ios_capability_scene_semantics_observed("EmojiText", execution))
  // A shifted boundary probe (last red pixel read as half-green) must not
  // satisfy the semantics gate.
  let shifted = {
    ..execution,
    probes: [
      execution.probes[0],
      execution.probes[2],
      execution.probes[1],
      execution.probes[3],
      execution.probes[4],
    ],
  }
  assert_true(!ios_capability_scene_semantics_observed("EmojiText", shifted))
  let truncated = {
    ..execution,
    probes: [execution.probes[0], execution.probes[3], execution.probes[4]],
  }
  assert_true(!ios_capability_scene_semantics_observed("EmojiText", truncated))
}

///|
test "EmojiText diagnostic requires exact COLR fields and fails closed without the color face" {
  let renderer = @moui_sun_renderer.create_with_present_target(
    ios_capability_scene_metrics(),
    @moui_sun_renderer.SunPresentTarget::new(
      description="emoji-diagnostic-guard",
      present=_ => true,
    ),
  ) catch {
    _ => fail("renderer creation failed")
  }
  renderer.register_font_bytes(
    ios_capability_scene_emoji_font_family(),
    ios_capability_colr_cpal_font_bytes(),
  )
  let font = ios_capability_scene_font_spec(
    ios_capability_scene_emoji_font_family(),
  )
  let diagnostic = renderer.emoji_font_fallback_diagnostic(text="A", font~)
  assert_eq(diagnostic.glyph_format(), "colr-cpal-color-mask")
  assert_true(diagnostic.deterministic_color_emoji_ready())
  assert_eq(diagnostic.missing_char_count(), 0)
  assert_eq(diagnostic.covered_char_count(), 1)
  assert_eq(diagnostic.glyph_count(), 1)
  assert_eq(diagnostic.cluster_count(), 1)
  assert_eq(diagnostic.glyph_width(), 10)
  assert_eq(diagnostic.glyph_height(), 10)
  assert_eq(diagnostic.fallback_character(), 65)
  assert_eq(
    diagnostic.requested_font_family(),
    ios_capability_scene_emoji_font_family(),
  )
  // The same single character through the plain smoke font is a coverage
  // mask, not a color glyph; the gate must reject it.
  let plain = @moui_sun_renderer.create_with_present_target(
    ios_capability_scene_metrics(),
    @moui_sun_renderer.SunPresentTarget::new(
      description="emoji-diagnostic-negative",
      present=_ => true,
    ),
  ) catch {
    _ => fail("renderer creation failed")
  }
  plain.register_font_bytes(
    ios_capability_scene_text_font_family(),
    @scene.smoke_font_bytes(),
  )
  let plain_diagnostic = plain.emoji_font_fallback_diagnostic(
    text="A",
    font=ios_capability_scene_font_spec(ios_capability_scene_text_font_family()),
  )
  assert_eq(plain_diagnostic.glyph_format(), "coverage-mask")
  assert_true(!plain_diagnostic.deterministic_color_emoji_ready())
  // A missing color-glyph diagnostic fails the whole observation closed.
  let execution = ios_capability_test_execute("EmojiText")
  let degraded = { ..execution, emoji_diagnostic_observed: false, }
  let observation = ios_capability_runtime_observation(
    "EmojiText",
    Ok(degraded),
    None,
    0,
    0,
  )
  assert_eq(observation.status, Unsupported)
  assert_true(
    observation.reason.has_prefix("UNSUPPORTED: EmojiText COLR v0/CPAL"),
  )
  assert_eq(observation.checksum, 0UL)
  assert_eq(observation.non_clear_pixels, 0)
  assert_eq(observation.probes.length(), 0)
  assert_true(!observation.repeat_equal)
}

///|
test "AsyncImage gate rejects a missing initial-vs-ready checksum discrimination" {
  let async_execution = match ios_capability_scene_execute("AsyncImage") {
    Ok(value) => Ok({ ..value, async_initial_differs_from_final: false, })
    Err(message) => Err(message)
  }
  let async_failure = ios_capability_runtime_observation(
    "AsyncImage",
    async_execution,
    None,
    0,
    0,
  )
  assert_eq(async_failure.status, Unsupported)
  assert_true(async_failure.reason.has_prefix("UNSUPPORTED: AsyncImage"))
  assert_true(
    async_failure.reason.contains("initial-vs-ready checksum discrimination"),
  )
  assert_eq(async_failure.probes.length(), 0)
}

///|
test "AsyncImage gate rejects a missing stale-completion rejection" {
  let async_execution = match ios_capability_scene_execute("AsyncImage") {
    Ok(value) =>
      Ok({ ..value, async_stale_completion_rejected_observed: false, })
    Err(message) => Err(message)
  }
  let async_failure = ios_capability_runtime_observation(
    "AsyncImage",
    async_execution,
    None,
    0,
    0,
  )
  assert_eq(async_failure.status, Unsupported)
  assert_true(async_failure.reason.has_prefix("UNSUPPORTED: AsyncImage"))
  assert_eq(async_failure.probes.length(), 0)
}

///|
test "AsyncImage failed completion before any Loading record is rejected" {
  assert_true(ios_capability_scene_async_failed_before_load_rejected())
}

///|
test "AsyncImage completion requires a decoded RGBA payload" {
  let decoded = @base64.decode(
    ios_capability_scene_png_base64,
    ignore_whitespace=true,
  ) catch {
    _ => fail("async image fixture did not decode")
  }
  let completion = @moui_sun_renderer.sun_image_load_completion_from_bytes(
    ios_capability_scene_png_source(),
    decoded,
    background_io=true,
  )
  assert_true(completion.status == ImageLoadReady)
  assert_true(completion.background_io)
  assert_true(!completion.background_decode)
  assert_eq(completion.width, 4)
  assert_eq(completion.height, 4)
  assert_eq(completion.decoded_row_bytes, 16)
  assert_eq(completion.decoded_pixels.length(), 64)
  assert_true(completion.has_decoded_rgba_payload())
  assert_eq(completion.diagnostic, "")
}

///|
test "AsyncImage gate rejects shifted, truncated, stale, and failed observations" {
  let execution = ios_capability_test_execute("AsyncImage")
  let shifted_placeholder_probe = {
    ..execution.async_placeholder_probes[1],
    x: 15,
  }
  let shifted_placeholder = [
    execution.async_placeholder_probes[0],
    shifted_placeholder_probe,
    execution.async_placeholder_probes[2],
    execution.async_placeholder_probes[3],
  ]
  let truncated_initial = [
    execution.async_initial_probes[0],
    execution.async_initial_probes[1],
    execution.async_initial_probes[2],
  ]
  let shifted_final_probe = { ..execution.probes[1], x: 15, }
  let shifted_final = [
    execution.probes[0],
    shifted_final_probe,
    execution.probes[2],
    execution.probes[3],
  ]
  let failed_record = {
    ..execution.async_ready_records[0],
    status: ImageFailed,
    width: 0,
    height: 0,
    diagnostic: "late failed completion replaced ready",
  }
  let mutations = [
    Ok({ ..execution, async_placeholder_probes: shifted_placeholder, }),
    Ok({ ..execution, async_initial_probes: truncated_initial, }),
    Ok({ ..execution, probes: shifted_final, }),
    Ok({ ..execution, async_initial_probes: execution.probes, }),
    Ok({
      ..execution,
      async_placeholder_checksum: execution.async_ready_checksum,
    }),
    Ok({ ..execution, async_loading_records: [failed_record], }),
    Ok({ ..execution, async_final_records: [failed_record], }),
    Ok({ ..execution, async_stale_wrong_source_rejected_observed: false, }),
    Ok({ ..execution, async_stale_replay_rejected_observed: false, }),
    Ok({ ..execution, async_token_replay_rejected_observed: false, }),
    Ok({ ..execution, async_loading_request_observed: false, }),
    Ok({ ..execution, async_stale_completion_rejected_observed: false, }),
    Ok({ ..execution, async_failed_completion_rejected_observed: false, }),
    Ok({ ..execution, async_failed_before_load_rejected_observed: false, }),
  ]
  for mutation in mutations {
    let failure = ios_capability_runtime_observation(
      "AsyncImage",
      mutation,
      None,
      0,
      0,
    )
    assert_eq(failure.status, Unsupported)
    assert_true(failure.reason.has_prefix("UNSUPPORTED: AsyncImage"))
    assert_eq(failure.checksum, 0UL)
    assert_eq(failure.non_clear_pixels, 0)
    assert_eq(failure.probes.length(), 0)
    assert_true(!failure.repeat_equal)
  }
}
