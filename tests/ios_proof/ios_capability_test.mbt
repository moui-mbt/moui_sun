///|
let ios_capability_expected_ids : Array[String] = [
  "Rect", "RoundedRect", "Gradient", "Shadow", "Text", "Image", "Clip", "Transform",
  "Opacity", "LayerCompositing", "BlendMode", "FilterEffect", "PathVector", "ShaderEffect",
  "TextShaping", "EmojiText", "AsyncImage",
]

///|
fn ios_capability_valid_runtime_observations() -> Array[
  @ios_proof.IosCapabilityObservation,
] {
  let observations = @ios_proof.ios_capability_skipped_observations(
    "SKIP: fixture",
  )
  let runtime = []
  for observation in observations {
    let status = match
      @ios_proof.ios_capability_expected_status_for_id(observation.id) {
      Some(status) => status
      None => @ios_proof.IosCapabilityStatus::Skipped
    }
    let reason = if status == Partial {
      match @ios_proof.ios_capability_partial_reason_for_id(observation.id) {
        Some(value) => value
        None => "PARTIAL: missing fixture reason"
      }
    } else {
      ""
    }
    runtime.push(@ios_proof.IosCapabilityObservation::{
      id: observation.id,
      status,
      checksum: 123456789UL,
      non_clear_pixels: 42,
      probes: [
        @ios_proof.IosCapabilityProbe::new(
          x=4,
          y=4,
          red=255,
          green=0,
          blue=0,
          alpha=255,
        ),
      ],
      commands: observation.commands.copy(),
      features: observation.features.copy(),
      boundary: @ios_proof.ios_capability_boundary,
      reason,
      repeat_equal: true,
    })
  }
  runtime
}

///|
test "default capability report is an explicit skipped 17-capability report" {
  let observations = @ios_proof.ios_capability_skipped_observations(
    @ios_proof.ios_capability_skip_unexecuted_reason,
  )
  assert_eq(observations.length(), 17)
  for index in 0..<17 {
    assert_eq(observations[index].id, ios_capability_expected_ids[index])
    assert_eq(
      observations[index].status,
      @ios_proof.IosCapabilityStatus::Skipped,
    )
    assert_eq(
      observations[index].boundary,
      "ios-simulator-cpu-coretext-not-physical-device-L3",
    )
    assert_true(
      observations[index].reason.has_prefix("SKIP:") &&
      observations[index].reason.contains("iOS simulator capability scenes"),
    )
    assert_eq(observations[index].checksum, 0UL)
    assert_eq(observations[index].non_clear_pixels, 0)
    assert_eq(observations[index].probes.length(), 0)
    assert_true(!observations[index].repeat_equal)
  }
  let errors = @ios_proof.ios_capability_validate_observations(
    observations, false,
  )
  assert_eq(errors, [])
  let json = @ios_proof.ios_capability_default_report_json()
  assert_true(
    json.has_prefix(
      "{\"schemaVersion\":1,\"kind\":\"moui-sun-ios-capability-report\",",
    ),
  )
  assert_true(json.contains("\"status\":\"skipped\""))
  assert_true(
    json.contains(
      "\"evidenceBoundary\":\"ios-simulator-cpu-coretext-not-physical-device-L3\"",
    ),
  )
  assert_true(json.contains("\"summary\":{\"total\":17,\"observed\":0"))
  assert_true(json.contains("\"skipped\":17"))
  assert_true(
    json.contains(
      "\"sceneChecksumsEqualAcrossFreshRenderers\":false,\"runnerTwoLaunchReportsEqual\":false",
    ),
  )
  for id in ios_capability_expected_ids {
    assert_true(json.contains("\"id\":\"\{id}\""))
  }
}

///|
test "capability catalog keeps all 17 ids exact and bounds partial capabilities" {
  let skipped = @ios_proof.ios_capability_skipped_observations("SKIP: fixture")
  let partial_ids = ["Clip", "TextShaping", "EmojiText", "AsyncImage"]
  for index in 0..<skipped.length() {
    let id = skipped[index].id
    assert_eq(id, ios_capability_expected_ids[index])
    let expected = match @ios_proof.ios_capability_expected_status_for_id(id) {
      Some(status) => status
      None => @ios_proof.IosCapabilityStatus::Skipped
    }
    let should_be_partial = partial_ids.contains(id)
    assert_eq(
      expected,
      if should_be_partial {
        @ios_proof.IosCapabilityStatus::Partial
      } else {
        @ios_proof.IosCapabilityStatus::Observed
      },
    )
    if should_be_partial {
      match @ios_proof.ios_capability_partial_reason_for_id(id) {
        Some(reason) =>
          assert_true(reason.has_prefix("PARTIAL:") && reason.length() > 8)
        None => assert_true(false)
      }
      assert_eq(@ios_proof.ios_capability_partial_reason_for_id("Rect"), None)
    }
  }
}

///|
test "capability validator rejects malformed, missing, and reordered entries" {
  let skipped = @ios_proof.ios_capability_skipped_observations("SKIP: fixture")
  let missing = []
  for index in 0..<16 {
    missing.push(skipped[index])
  }
  assert_true(
    !@ios_proof.ios_capability_validate_observations(missing, false).is_empty(),
  )
  let reordered = skipped.copy()
  reordered[0] = skipped[1]
  assert_true(
    !@ios_proof.ios_capability_validate_observations(reordered, false).is_empty(),
  )
  let wrong_boundary = []
  for observation in skipped {
    wrong_boundary.push(@ios_proof.IosCapabilityObservation::{
      id: observation.id,
      status: observation.status,
      checksum: observation.checksum,
      non_clear_pixels: observation.non_clear_pixels,
      probes: observation.probes,
      commands: observation.commands,
      features: observation.features,
      boundary: "physical-device-L3",
      reason: observation.reason,
      repeat_equal: observation.repeat_equal,
    })
  }
  let boundary_errors = @ios_proof.ios_capability_validate_observations(
    wrong_boundary, false,
  )
  assert_true(!boundary_errors.is_empty())
  assert_true(
    boundary_errors.contains(
      "Rect evidence boundary must be ios-simulator-cpu-coretext-not-physical-device-L3",
    ),
  )
}

///|
test "capability validator accepts bounded runtime evidence and rejects promotion" {
  let runtime = ios_capability_valid_runtime_observations()
  assert_eq(@ios_proof.ios_capability_validate_observations(runtime, true), [])
  let report = @ios_proof.ios_capability_format_report(runtime, true)
  assert_true(report.contains("\"status\":\"partial\""))
  assert_true(report.contains("\"observed\":13,\"partial\":4"))
  assert_true(report.contains("\"unsupported\":0,\"skipped\":0"))
  assert_true(
    report.contains(
      "\"sceneChecksumsEqualAcrossFreshRenderers\":true,\"runnerTwoLaunchReportsEqual\":false",
    ),
  )
  assert_true(
    !@ios_proof.ios_capability_validate_observations(runtime, false).is_empty(),
  )
  let no_pixels = []
  for observation in runtime {
    no_pixels.push(
      if observation.id == "Rect" {
        @ios_proof.IosCapabilityObservation::{
          id: observation.id,
          status: observation.status,
          checksum: 0UL,
          non_clear_pixels: 0,
          probes: [],
          commands: observation.commands,
          features: observation.features,
          boundary: observation.boundary,
          reason: observation.reason,
          repeat_equal: false,
        }
      } else {
        observation
      },
    )
  }
  assert_true(
    @ios_proof.ios_capability_validate_observations(no_pixels, true).contains(
      "Rect observed entry is missing checksum, non-clear pixels, probes, or repeat equality",
    ),
  )
  let promoted = []
  for observation in runtime {
    promoted.push(
      if observation.id == "TextShaping" ||
        observation.id == "EmojiText" ||
        observation.id == "AsyncImage" {
        @ios_proof.IosCapabilityObservation::{
          id: observation.id,
          status: @ios_proof.IosCapabilityStatus::Observed,
          checksum: observation.checksum,
          non_clear_pixels: observation.non_clear_pixels,
          probes: observation.probes,
          commands: observation.commands,
          features: observation.features,
          boundary: observation.boundary,
          reason: "",
          repeat_equal: observation.repeat_equal,
        }
      } else {
        observation
      },
    )
  }
  let promotion_errors = @ios_proof.ios_capability_validate_observations(
    promoted, true,
  )
  assert_true(promotion_errors.length() == 3)
  for id in ["TextShaping", "EmojiText", "AsyncImage"] {
    assert_true(
      promotion_errors.contains(
        "\{id} cannot be promoted to observed; bounded evidence requires partial",
      ),
    )
  }
  let skipped_pixels = []
  for observation in runtime {
    skipped_pixels.push(
      if observation.id == "Shadow" {
        @ios_proof.IosCapabilityObservation::{
          id: observation.id,
          status: @ios_proof.IosCapabilityStatus::Skipped,
          checksum: observation.checksum,
          non_clear_pixels: observation.non_clear_pixels,
          probes: observation.probes,
          commands: observation.commands,
          features: observation.features,
          boundary: observation.boundary,
          reason: "SKIP: simulated skipped shadow",
          repeat_equal: observation.repeat_equal,
        }
      } else {
        observation
      },
    )
  }
  assert_true(
    @ios_proof.ios_capability_validate_observations(skipped_pixels, true).contains(
      "Shadow skipped entry must not carry observed render measurements",
    ),
  )
}
