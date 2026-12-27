///|
/// Sun iOS simulator capability evidence model.
///
/// Each entry records a capability id from `checks/capabilities.json`, the
/// observed scene status, an FNV-1a-64 scene checksum, a non-clear pixel count,
/// deterministic pixel probes, the exact draw-command and feature coverage
/// exercised, and the bounded evidence label. Native/Linux logic renders are
/// never promoted to iOS runtime observations: the default report is an
/// explicit skipped report until the iOS simulator app executes the scenes.

///|
pub let ios_capability_boundary : String = "ios-simulator-cpu-coretext-not-physical-device-L3"

///|
pub let ios_capability_logical_width : Int32 = 48

///|
pub let ios_capability_logical_height : Int32 = 32

///|
pub let ios_capability_scale : Double = 2.0

///|
pub let ios_capability_frame_width : Int32 = 96

///|
pub let ios_capability_frame_height : Int32 = 64

///|
pub let ios_capability_skip_unexecuted_reason : String = "SKIP: iOS simulator capability scenes were not executed on this host; native logic checks and Linux builds are not iOS runtime evidence."

///|
#derive(Eq, Debug)
pub(all) enum IosCapabilityStatus {
  Observed
  Partial
  Unsupported
  Skipped
}

///|
pub fn IosCapabilityStatus::label(self : IosCapabilityStatus) -> String {
  match self {
    Observed => "observed"
    Partial => "partial"
    Unsupported => "unsupported"
    Skipped => "skipped"
  }
}

///|
pub(all) struct IosCapabilityProbe {
  x : Int32
  y : Int32
  red : Int32
  green : Int32
  blue : Int32
  alpha : Int32
}

///|
pub fn IosCapabilityProbe::new(
  x~ : Int32,
  y~ : Int32,
  red~ : Int32,
  green~ : Int32,
  blue~ : Int32,
  alpha~ : Int32,
) -> IosCapabilityProbe {
  { x, y, red, green, blue, alpha, }
}

///|
pub fn IosCapabilityProbe::equal(
  self : IosCapabilityProbe,
  other : IosCapabilityProbe,
) -> Bool {
  self.x == other.x &&
  self.y == other.y &&
  self.red == other.red &&
  self.green == other.green &&
  self.blue == other.blue &&
  self.alpha == other.alpha
}

///|
pub(all) struct IosCapabilityObservation {
  id : String
  status : IosCapabilityStatus
  checksum : UInt64
  non_clear_pixels : Int32
  probes : Array[IosCapabilityProbe]
  commands : Array[String]
  features : Array[String]
  boundary : String
  reason : String
  repeat_equal : Bool
}

///|
priv struct IosCapabilitySpec {
  id : String
  commands : Array[String]
  features : Array[String]
  expected_status : IosCapabilityStatus
  partial_reason : String
}

///|
let ios_capability_partial_clip_reason : String = "PARTIAL: rect, rounded, nested, and transformed NonZero path clips render through CPU masks in the Sun CPU renderer; the iOS simulator proof observes nested path clips intersecting to the inner path and a transformed path clip masking child drawing inside the triangle and excluding a bounds-only pixel, but EvenOdd fill-rule path clips remain unobserved on iOS because the pinned MoUI PathSpec carries no fill-rule field."

///|
let ios_capability_partial_shaping_reason : String = "PARTIAL: bounded Latin CoreText measurement, CPU paragraph/caret layout, and deterministic glyph-ink probes for two distinct glyph boxes are observed; complex-script shaping, kerning/ligature shaping, and emoji shaping remain unobserved."

///|
let ios_capability_partial_emoji_reason : String = "PARTIAL: bounded COLR v0/CPAL two-layer color-glyph pixels are observed at the exact red/green layer boundary, with exact color-glyph diagnostic fields for one covered glyph; full color-emoji clusters, COLR v1 paints, and glyph-ink coverage remain unobserved."

///|
let ios_capability_partial_async_image_reason : String = "PARTIAL: bounded in-memory async image proof discriminates the exact Loading record, a stable placeholder across a second pre-completion render, an initial-vs-ready checksum change, a decoded 4x4 RGBA payload completion through background_io=true, and rejection of duplicate, failed-after-ready, and failed-before-load completions; real host async I/O scheduling, retry/cancellation, and threaded delivery remain unobserved."

///|
fn ios_capability_specs() -> Array[IosCapabilitySpec] {
  [
    {
      id: "Rect",
      commands: ["Clear", "FillRect", "StrokeRect"],
      features: ["rect-fill", "rect-stroke"],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "RoundedRect",
      commands: ["Clear", "FillRoundedRect", "StrokeRoundedRect"],
      features: [
        "rounded-rect-fill", "rounded-rect-stroke", "rounded-corner-radius",
      ],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "Gradient",
      commands: ["Clear", "FillRoundedRectBrush", "FillRoundedRectBrush"],
      features: ["linear-gradient-two-stop", "radial-gradient-two-stop"],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "Shadow",
      commands: ["Clear", "DrawShadow", "FillRoundedRect"],
      features: [
        "shadow-offset", "shadow-blur-radius", "shadow-alpha", "shadow-behind-shape",
      ],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "Text",
      commands: ["Clear", "DrawText"],
      features: [
        "latin-ab-fixture-render", "fixture-font-registration", "coretext-measure-ab",
        "coretext-caret-boundaries",
      ],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "Image",
      commands: ["Clear", "DrawImage"],
      features: [
        "rgba-png-data-uri-decode", "image-bilinear-balanced-sampling", "image-fit-contain",
      ],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "Clip",
      commands: [
        "Clear", "PushClip", "FillRect", "PopClip", "PushRoundedClip", "FillRect",
        "PopRoundedClip", "PushPathClip", "FillRect", "PopPathClip", "PushTransform",
        "PushPathClip", "FillRect", "PushPathClip", "FillRect", "PopPathClip", "PopPathClip",
        "PopTransform", "PushTransform", "PushPathClip", "FillRect", "PopPathClip",
        "PopTransform",
      ],
      features: [
        "clip-rect", "clip-rounded", "clip-path-nonzero-mask", "clip-path-nested",
        "clip-path-transformed",
      ],
      expected_status: Partial,
      partial_reason: ios_capability_partial_clip_reason,
    },
    {
      id: "Transform",
      commands: ["Clear", "PushTransform", "FillRect", "PopTransform"],
      features: ["transform-rotate", "transform-scale", "transform-translate"],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "Opacity",
      commands: [
        "Clear", "PushOpacity", "FillRect", "PopOpacity", "PushLayer", "FillRect",
        "PopLayer",
      ],
      features: ["opacity-scope-half", "layer-opacity-half"],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "LayerCompositing",
      commands: [
        "Clear", "FillRect", "PushLayer", "FillRect", "PopLayer", "PushLayer", "FillRect",
        "PopLayer", "BeginRetainedLayer", "FillRect", "EndRetainedLayer", "PushLayer",
        "FillRect", "PopLayer",
      ],
      features: [
        "layer-multiply", "layer-screen", "layer-retained-cache", "layer-rounded-mask",
      ],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "BlendMode",
      commands: [
        "Clear", "FillRect", "PushLayer", "FillRect", "PopLayer", "PushLayer", "FillRect",
        "PopLayer", "PushLayer", "FillRect", "PopLayer", "PushLayer", "FillRect",
        "PopLayer",
      ],
      features: [
        "blend-multiply", "blend-screen", "blend-overlay", "blend-darken",
      ],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "FilterEffect",
      commands: [
        "Clear", "PushFilter", "FillRect", "PopFilter", "PushFilter", "FillRect",
        "PopFilter",
      ],
      features: ["filter-brightness-two", "filter-blur-two", "filter-scope"],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "PathVector",
      commands: ["Clear", "DrawPath"],
      features: [
        "path-moveto", "path-lineto", "path-quadto", "path-cubic", "path-close",
        "path-fill", "path-stroke",
      ],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "ShaderEffect",
      commands: ["Clear", "DrawShaderEffect", "DrawShaderEffect"],
      features: [
        "shader-checker-builtin", "shader-vignette-builtin", "shader-fallback-brush",
      ],
      expected_status: Observed,
      partial_reason: "",
    },
    {
      id: "TextShaping",
      commands: ["Clear", "DrawText"],
      features: [
        "coretext-measure-latin-ab", "cpu-paragraph-layout", "caret-boundaries",
        "renderer-text-maturity-diagnostic", "glyph-ink-two-glyph",
      ],
      expected_status: Partial,
      partial_reason: ios_capability_partial_shaping_reason,
    },
    {
      id: "EmojiText",
      commands: ["Clear", "DrawText"],
      features: [
        "colr-v0-two-layer-glyph", "cpal-palette-two-colors", "color-glyph-raster",
        "colr-v0-layer-boundary-probes", "emoji-fallback-diagnostic", "emoji-diagnostic-exact-fields",
      ],
      expected_status: Partial,
      partial_reason: ios_capability_partial_emoji_reason,
    },
    {
      id: "AsyncImage",
      commands: ["Clear", "DrawImage"],
      features: [
        "async-loading-state", "in-memory-png-completion-background-io", "async-ready-rerender",
        "async-placeholder-before-ready", "async-exact-loading-ready-records", "async-placeholder-stable-before-completion",
        "async-initial-vs-ready-checksum", "async-decoded-rgba-payload-completion",
        "async-stale-duplicate-completion-rejected", "async-failed-completion-rejected",
        "async-failed-before-load-rejected",
      ],
      expected_status: Partial,
      partial_reason: ios_capability_partial_async_image_reason,
    },
  ]
}

///|
fn ios_capability_command_matches(
  left : Array[String],
  right : Array[String],
) -> Bool {
  if left.length() != right.length() {
    return false
  }
  let mut matched = true
  for index in 0..<left.length() {
    if left[index] != right[index] {
      matched = false
    }
  }
  matched
}

///|
fn ios_capability_probes_match(
  left : Array[IosCapabilityProbe],
  right : Array[IosCapabilityProbe],
) -> Bool {
  if left.length() != right.length() {
    return false
  }
  let mut matched = true
  for index in 0..<left.length() {
    if !left[index].equal(right[index]) {
      matched = false
    }
  }
  matched
}

///|
pub fn ios_capability_skipped_observations(
  reason : String,
) -> Array[IosCapabilityObservation] {
  let observations = []
  for spec in ios_capability_specs() {
    observations.push({
      id: spec.id,
      status: Skipped,
      checksum: 0UL,
      non_clear_pixels: 0,
      probes: [],
      commands: spec.commands.copy(),
      features: spec.features.copy(),
      boundary: ios_capability_boundary,
      reason,
      repeat_equal: false,
    })
  }
  observations
}

///|
pub fn ios_capability_validate_observations(
  observations : Array[IosCapabilityObservation],
  runtime_executed : Bool,
) -> Array[String] {
  let errors : Array[String] = []
  let specs = ios_capability_specs()
  if observations.length() != specs.length() {
    errors.push(
      "capability report must declare \{(specs.length())} capabilities, got \{(observations.length())}",
    )
    return errors
  }
  for index in 0..<specs.length() {
    let spec = specs[index]
    let observation = observations[index]
    if observation.id != spec.id {
      errors.push(
        "capability record \{index} must be \{spec.id}, got \{observation.id}",
      )
      continue
    }
    if observation.boundary != ios_capability_boundary {
      errors.push(
        "\{spec.id} evidence boundary must be \{ios_capability_boundary}",
      )
    }
    if !ios_capability_command_matches(observation.commands, spec.commands) {
      errors.push(
        "\{spec.id} commands do not match the checked-in capability proof catalog",
      )
    }
    if !ios_capability_command_matches(observation.features, spec.features) {
      errors.push(
        "\{spec.id} features do not match the checked-in capability proof catalog",
      )
    }
    let has_observed_pixels = observation.checksum != 0UL &&
      observation.non_clear_pixels > 0 &&
      observation.probes.length() > 0 &&
      observation.repeat_equal
    match observation.status {
      Observed => {
        if !runtime_executed {
          errors.push(
            "\{spec.id} cannot be observed without iOS simulator runtime execution",
          )
        }
        if spec.expected_status != Observed {
          errors.push(
            "\{spec.id} cannot be promoted to observed; bounded evidence requires partial",
          )
        }
        if !has_observed_pixels {
          errors.push(
            "\{spec.id} observed entry is missing checksum, non-clear pixels, probes, or repeat equality",
          )
        }
        if observation.reason != "" {
          errors.push(
            "\{spec.id} observed entry must not carry a failure reason",
          )
        }
      }
      Partial => {
        if !runtime_executed {
          errors.push(
            "\{spec.id} cannot be partial without iOS simulator runtime execution",
          )
        }
        if spec.expected_status != Partial {
          errors.push(
            "\{spec.id} partial status does not match the checked-in proof boundary",
          )
        }
        if !has_observed_pixels {
          errors.push(
            "\{spec.id} partial entry is missing checksum, non-clear pixels, probes, or repeat equality",
          )
        }
        if !observation.reason.has_prefix("PARTIAL:") ||
          observation.reason.length() <= 8 {
          errors.push(
            "\{spec.id} partial entry must state a bounded PARTIAL reason",
          )
        }
        if spec.expected_status == Partial &&
          observation.reason != spec.partial_reason {
          errors.push(
            "\{spec.id} partial entry must use the checked-in capability proof boundary reason",
          )
        }
      }
      Skipped => {
        if !observation.reason.has_prefix("SKIP:") ||
          observation.reason.length() <= 5 {
          errors.push(
            "\{spec.id} skipped entry must state an explicit SKIP: reason",
          )
        }
        if observation.checksum != 0UL ||
          observation.non_clear_pixels != 0 ||
          observation.probes.length() != 0 ||
          observation.repeat_equal {
          errors.push(
            "\{spec.id} skipped entry must not carry observed render measurements",
          )
        }
      }
      Unsupported => {
        if !observation.reason.has_prefix("UNSUPPORTED:") ||
          observation.reason.length() <= 12 {
          errors.push(
            "\{spec.id} unsupported entry must state an explicit UNSUPPORTED: reason",
          )
        }
        if observation.checksum != 0UL ||
          observation.non_clear_pixels != 0 ||
          observation.probes.length() != 0 ||
          observation.repeat_equal {
          errors.push(
            "\{spec.id} unsupported entry must not carry observed render measurements",
          )
        }
      }
    }
  }
  if !runtime_executed {
    for observation in observations {
      if observation.status != Skipped {
        errors.push(
          "\{observation.id} must be skipped when the simulator runtime did not execute",
        )
      }
    }
  }
  errors
}

///|
fn ios_capability_json_escape(value : String) -> String {
  let builder = StringBuilder(capacity=value.length() + 2)
  for ch in value {
    match ch.to_int() {
      0x22 => builder.write_string("\\\"")
      0x5C => builder.write_string("\\\\")
      0x0A => builder.write_string("\\n")
      0x0D => builder.write_string("\\r")
      0x09 => builder.write_string("\\t")
      0x08 => builder.write_string("\\b")
      0x0C => builder.write_string("\\f")
      code =>
        if code < 0x20 {
          builder.write_string("\\u00")
          builder.write_string(ios_capability_hex_byte(code))
        } else {
          builder.write_char(ch)
        }
    }
  }
  builder.to_string()
}

///|
fn ios_capability_hex_byte(value : Int32) -> String {
  let digits : Array[Char] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F',
  ]
  String::from_array([digits[value / 16 % 16], digits[value % 16]])
}

///|
fn ios_capability_write_json_string(
  builder : StringBuilder,
  value : String,
) -> Unit {
  builder.write_string("\"")
  builder.write_string(ios_capability_json_escape(value))
  builder.write_string("\"")
}

///|
fn ios_capability_write_json_string_array(
  builder : StringBuilder,
  values : Array[String],
) -> Unit {
  builder.write_string("[")
  for index in 0..<values.length() {
    if index > 0 {
      builder.write_string(",")
    }
    ios_capability_write_json_string(builder, values[index])
  }
  builder.write_string("]")
}

///|
fn ios_capability_write_probes(
  builder : StringBuilder,
  probes : Array[IosCapabilityProbe],
) -> Unit {
  builder.write_string("[")
  for index in 0..<probes.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let probe = probes[index]
    builder.write_string("{\"x\":")
    builder.write_string(probe.x.to_string())
    builder.write_string(",\"y\":")
    builder.write_string(probe.y.to_string())
    builder.write_string(",\"rgba\":[")
    builder.write_string(probe.red.to_string())
    builder.write_string(",")
    builder.write_string(probe.green.to_string())
    builder.write_string(",")
    builder.write_string(probe.blue.to_string())
    builder.write_string(",")
    builder.write_string(probe.alpha.to_string())
    builder.write_string("]}")
  }
  builder.write_string("]")
}

///|
fn ios_capability_summary_counts(
  observations : Array[IosCapabilityObservation],
) -> (Int32, Int32, Int32, Int32) {
  let mut observed = 0
  let mut partial = 0
  let mut unsupported = 0
  let mut skipped = 0
  for observation in observations {
    match observation.status {
      Observed => observed += 1
      Partial => partial += 1
      Unsupported => unsupported += 1
      Skipped => skipped += 1
    }
  }
  (observed, partial, unsupported, skipped)
}

///|
fn ios_capability_all_scenes_repeat_equal(
  observations : Array[IosCapabilityObservation],
) -> Bool {
  let mut all_equal = true
  let mut executed = 0
  for observation in observations {
    match observation.status {
      Observed | Partial => {
        executed += 1
        if !observation.repeat_equal {
          all_equal = false
        }
      }
      Skipped | Unsupported => all_equal = false
    }
  }
  all_equal && executed == observations.length() && executed > 0
}

///|
pub fn ios_capability_format_report(
  observations : Array[IosCapabilityObservation],
  runtime_executed : Bool,
  core_text_status~ : Int32 = 0,
) -> String {
  let builder = StringBuilder(capacity=16384)
  let (observed, partial, unsupported, skipped) = ios_capability_summary_counts(
    observations,
  )
  let mut runtime_report_status = "skipped"
  if runtime_executed {
    if observed == observations.length() &&
      partial == 0 &&
      unsupported == 0 &&
      skipped == 0 {
      runtime_report_status = "observed"
    } else {
      runtime_report_status = "partial"
    }
  }
  let scene_repeat_equal = runtime_executed &&
    ios_capability_all_scenes_repeat_equal(observations)
  builder.write_string("{\"schemaVersion\":1,")
  builder.write_string("\"kind\":\"moui-sun-ios-capability-report\",")
  builder.write_string("\"suite\":\"tests/ios_proof\",")
  builder.write_string("\"status\":")
  ios_capability_write_json_string(builder, runtime_report_status)
  builder.write_string(",\"evidenceBoundary\":")
  ios_capability_write_json_string(builder, ios_capability_boundary)
  builder.write_string(",\"checksumAlgorithm\":\"fnv1a64\",")
  builder.write_string("\"runtime\":{")
  builder.write_string("\"platform\":")
  ios_capability_write_json_string(
    builder,
    if runtime_executed {
      "ios-simulator-capability-run"
    } else {
      "unexecuted"
    },
  )
  builder.write_string(",\"presentationRoute\":")
  ios_capability_write_json_string(
    builder,
    if runtime_executed {
      "IosHostSurface-CPU-CoreText"
    } else {
      "unexecuted"
    },
  )
  builder.write_string(",\"logicalWidth\":48,\"logicalHeight\":32,\"scale\":2,")
  builder.write_string("\"orientation\":\"top-down\",")
  builder.write_string("\"xcode\":\"\",\"sdk\":\"\",\"iosRuntime\":\"\",")
  builder.write_string("\"device\":\"\",\"deviceModel\":\"\",")
  builder.write_string("\"simulatorUdid\":\"\",\"runtimeIdentifier\":\"\",")
  builder.write_string("\"coreTextStatus\":")
  builder.write_string(core_text_status.to_string())
  builder.write_string("},")
  builder.write_string("\"repeat\":{")
  builder.write_string("\"sceneChecksumsEqualAcrossFreshRenderers\":")
  builder.write_string(if scene_repeat_equal { "true" } else { "false" })
  builder.write_string(",\"runnerTwoLaunchReportsEqual\":false},")
  builder.write_string("\"summary\":{\"total\":")
  builder.write_string(observations.length().to_string())
  builder.write_string(",\"observed\":")
  builder.write_string(observed.to_string())
  builder.write_string(",\"partial\":")
  builder.write_string(partial.to_string())
  builder.write_string(",\"unsupported\":")
  builder.write_string(unsupported.to_string())
  builder.write_string(",\"skipped\":")
  builder.write_string(skipped.to_string())
  builder.write_string("},\"capabilities\":[")
  for index in 0..<observations.length() {
    if index > 0 {
      builder.write_string(",")
    }
    let observation = observations[index]
    builder.write_string("{\"id\":")
    ios_capability_write_json_string(builder, observation.id)
    builder.write_string(",\"status\":")
    ios_capability_write_json_string(builder, observation.status.label())
    builder.write_string(",\"boundary\":")
    ios_capability_write_json_string(builder, observation.boundary)
    builder.write_string(",\"sceneChecksum\":")
    ios_capability_write_json_string(builder, observation.checksum.to_string())
    builder.write_string(",\"fnv1a64\":")
    ios_capability_write_json_string(builder, observation.checksum.to_string())
    builder.write_string(",\"nonClearPixels\":")
    builder.write_string(observation.non_clear_pixels.to_string())
    builder.write_string(",\"probes\":")
    ios_capability_write_probes(builder, observation.probes)
    builder.write_string(",\"commands\":")
    ios_capability_write_json_string_array(builder, observation.commands)
    builder.write_string(",\"features\":")
    ios_capability_write_json_string_array(builder, observation.features)
    builder.write_string(",\"reason\":")
    ios_capability_write_json_string(builder, observation.reason)
    builder.write_string(",\"repeatEqual\":")
    builder.write_string(
      if observation.repeat_equal {
        "true"
      } else {
        "false"
      },
    )
    builder.write_string("}")
  }
  builder.write_string("]}")
  builder.to_string()
}

///|
pub fn ios_capability_default_report_json() -> String {
  ios_capability_format_report(
    ios_capability_skipped_observations(ios_capability_skip_unexecuted_reason),
    false,
  )
}

///|
pub fn ios_capability_probe_equal_arrays(
  left : Array[IosCapabilityProbe],
  right : Array[IosCapabilityProbe],
) -> Bool {
  ios_capability_probes_match(left, right)
}

///|
pub fn ios_capability_expected_status_for_id(
  id : String,
) -> IosCapabilityStatus? {
  for spec in ios_capability_specs() {
    if spec.id == id {
      return Some(spec.expected_status)
    }
  }
  None
}

///|
pub fn ios_capability_ids() -> Array[String] {
  let ids = []
  for spec in ios_capability_specs() {
    ids.push(spec.id)
  }
  ids
}

///|
pub fn ios_capability_commands_for_id(id : String) -> Array[String]? {
  for spec in ios_capability_specs() {
    if spec.id == id {
      return Some(spec.commands.copy())
    }
  }
  None
}

///|
pub fn ios_capability_features_for_id(id : String) -> Array[String]? {
  for spec in ios_capability_specs() {
    if spec.id == id {
      return Some(spec.features.copy())
    }
  }
  None
}

///|
pub fn ios_capability_partial_reason_for_id(id : String) -> String? {
  for spec in ios_capability_specs() {
    if spec.id == id {
      if spec.expected_status == Partial {
        return Some(spec.partial_reason)
      }
      return None
    }
  }
  None
}
