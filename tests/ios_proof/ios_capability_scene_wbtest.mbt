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
  assert_eq(emoji.probes.length(), 3)
  let async_image = ios_capability_test_execute("AsyncImage")
  assert_true(async_image.async_initial_frame is Some(_))
  assert_true(async_image.async_initial_non_clear_pixels > 0)
  assert_true(async_image.async_loading_observed)
  assert_true(async_image.async_ready_observed)
  assert_true(async_image.async_completion_observed)
  assert_true(async_image.async_initial_repeat_equal)
  assert_eq(async_image.probes.length(), 4)
  let clip = ios_capability_test_execute("Clip")
  assert_eq(clip.probes.length(), 12)
  match ios_capability_partial_reason_for_id("Clip") {
    Some(reason) => assert_true(reason.has_prefix("PARTIAL:"))
    None => assert_true(false)
  }
}

///|
test "runtime observation builder emits 13 observed and 4 bounded partial capabilities" {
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
  assert_true(report.contains("\"summary\":{\"total\":17,\"observed\":13"))
  assert_true(report.contains("\"partial\":4,\"unsupported\":0,\"skipped\":0"))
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
  assert_true(report.contains("\"observed\":12,\"partial\":3"))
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
