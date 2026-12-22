///|
/// Honest evidence boundary labels. Virtual/headless presentation evidence is
/// never a physical-desktop L3 or physical-GPU hardware claim.
#derive(Eq, Debug)
pub(all) enum GpuEvidenceBoundary {
  XvfbLlvmpipeVirtualWindowNotPhysicalDesktopL3
  HiddenHwndWarpNotPhysicalDesktopL3
  CompileOnlyNoRuntimeEvidence
  UnavailableNoRuntimeEvidence
}

///|
pub fn GpuEvidenceBoundary::label(self : GpuEvidenceBoundary) -> String {
  match self {
    XvfbLlvmpipeVirtualWindowNotPhysicalDesktopL3 =>
      "xvfb-llvmpipe-virtual-window-not-physical-desktop-L3"
    HiddenHwndWarpNotPhysicalDesktopL3 =>
      "hidden-hwnd-warp-not-physical-desktop-L3"
    CompileOnlyNoRuntimeEvidence => "compile-only-no-runtime-evidence"
    UnavailableNoRuntimeEvidence => "unavailable-no-runtime-evidence"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum GpuPresentationStatus {
  Passed
  Skipped
  CompileOnly
  Incomplete
}

///|
pub fn GpuPresentationStatus::label(self : GpuPresentationStatus) -> String {
  match self {
    Passed => "passed"
    Skipped => "skipped"
    CompileOnly => "compile-only"
    Incomplete => "incomplete"
  }
}

///|
#derive(Eq, Debug)
pub(all) struct GpuPresentationDriverMetadata {
  driver_name : String
  driver_version : String
  adapter_name : String
  adapter_kind : String
  api_version : String
}

///|
#derive(Eq, Debug)
pub(all) struct GpuPresentationWindowMetadata {
  window_backend : String
  logical_width : Int32
  logical_height : Int32
  scale_factor : Double
  swapchain_format : String
}

///|
#derive(Eq, Debug)
pub(all) struct GpuPresentationFontMetadata {
  exercised : Bool
  mode : String
}

///|
pub fn GpuPresentationFontMetadata::visual_subset_only() -> GpuPresentationFontMetadata {
  { exercised: false, mode: "visual-subset-only-no-text-shaping", }
}

///|
#derive(Eq, Debug)
pub(all) struct GpuPresentationFallbackMetadata {
  active : Bool
  count : Int32
}

///|
pub(all) struct GpuPresentationReport {
  status : GpuPresentationStatus
  backend : GpuPresentationBackend
  evidence_boundary : GpuEvidenceBoundary
  compile_route : Bool
  driver : GpuPresentationDriverMetadata?
  window : GpuPresentationWindowMetadata?
  font : GpuPresentationFontMetadata?
  frames_presented : Int32
  readback_checksum : String?
  repeat_checksum : String?
  repeat_stable : Bool
  pixels_identical : Bool
  fallback : GpuPresentationFallbackMetadata?
  skip_reason : String?
  failure_reason : String?
}

///|
pub fn GpuPresentationReport::passed(
  backend~ : GpuPresentationBackend,
  evidence_boundary~ : GpuEvidenceBoundary,
  driver~ : GpuPresentationDriverMetadata,
  window~ : GpuPresentationWindowMetadata,
  font~ : GpuPresentationFontMetadata,
  frames_presented~ : Int32,
  readback_checksum~ : String,
  repeat_checksum~ : String,
  repeat_stable~ : Bool,
  pixels_identical~ : Bool,
  fallback~ : GpuPresentationFallbackMetadata,
) -> GpuPresentationReport {
  {
    status: Passed,
    backend,
    evidence_boundary,
    compile_route: true,
    driver: Some(driver),
    window: Some(window),
    font: Some(font),
    frames_presented,
    readback_checksum: Some(readback_checksum),
    repeat_checksum: Some(repeat_checksum),
    repeat_stable,
    pixels_identical,
    fallback: Some(fallback),
    skip_reason: None,
    failure_reason: None,
  }
}

///|
pub fn GpuPresentationReport::skipped(
  backend~ : GpuPresentationBackend,
  evidence_boundary~ : GpuEvidenceBoundary,
  compile_route~ : Bool,
  reason~ : String,
) -> GpuPresentationReport {
  {
    status: Skipped,
    backend,
    evidence_boundary,
    compile_route,
    driver: None,
    window: None,
    font: None,
    frames_presented: 0,
    readback_checksum: None,
    repeat_checksum: None,
    repeat_stable: false,
    pixels_identical: false,
    fallback: None,
    skip_reason: Some(reason),
    failure_reason: None,
  }
}

///|
pub fn GpuPresentationReport::compile_only(
  backend~ : GpuPresentationBackend,
  evidence_boundary~ : GpuEvidenceBoundary,
  reason~ : String,
) -> GpuPresentationReport {
  {
    status: CompileOnly,
    backend,
    evidence_boundary,
    compile_route: true,
    driver: None,
    window: None,
    font: None,
    frames_presented: 0,
    readback_checksum: None,
    repeat_checksum: None,
    repeat_stable: false,
    pixels_identical: false,
    fallback: None,
    skip_reason: Some(reason),
    failure_reason: None,
  }
}

///|
pub fn GpuPresentationReport::incomplete(
  backend~ : GpuPresentationBackend,
  evidence_boundary~ : GpuEvidenceBoundary,
  compile_route~ : Bool,
  reason~ : String,
) -> GpuPresentationReport {
  {
    status: Incomplete,
    backend,
    evidence_boundary,
    compile_route,
    driver: None,
    window: None,
    font: None,
    frames_presented: 0,
    readback_checksum: None,
    repeat_checksum: None,
    repeat_stable: false,
    pixels_identical: false,
    fallback: None,
    skip_reason: None,
    failure_reason: Some(reason),
  }
}

///|
fn gpu_presentation_json_escape(value : String) -> String {
  let builder = StringBuilder(capacity=value.length())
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
          builder.write_string(gpu_presentation_hex_byte(code))
        } else {
          builder.write_char(ch)
        }
    }
  }
  builder.to_string()
}

///|
fn gpu_presentation_hex_byte(value : Int32) -> String {
  let digits : Array[Char] = [
    '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'A', 'B', 'C', 'D', 'E', 'F',
  ]
  String::from_array([digits[value / 16 % 16], digits[value % 16]])
}

///|
fn gpu_presentation_write_string_field(
  builder : StringBuilder,
  first : Ref[Bool],
  name : String,
  value : String?,
) -> Unit {
  if !first.val {
    builder.write_string(",")
  }
  first.val = false
  builder.write_string("\"")
  builder.write_string(name)
  builder.write_string("\":")
  match value {
    Some(text) => {
      builder.write_string("\"")
      builder.write_string(gpu_presentation_json_escape(text))
      builder.write_string("\"")
    }
    None => builder.write_string("null")
  }
}

///|
fn gpu_presentation_write_bool_field(
  builder : StringBuilder,
  first : Ref[Bool],
  name : String,
  value : Bool,
) -> Unit {
  if !first.val {
    builder.write_string(",")
  }
  first.val = false
  builder.write_string("\"")
  builder.write_string(name)
  builder.write_string("\":")
  builder.write_string(if value { "true" } else { "false" })
}

///|
fn gpu_presentation_write_number_field(
  builder : StringBuilder,
  first : Ref[Bool],
  name : String,
  value : String,
) -> Unit {
  if !first.val {
    builder.write_string(",")
  }
  first.val = false
  builder.write_string("\"")
  builder.write_string(name)
  builder.write_string("\":")
  builder.write_string(value)
}

///|
fn gpu_presentation_write_driver(
  builder : StringBuilder,
  driver : GpuPresentationDriverMetadata?,
) -> Unit {
  match driver {
    None => builder.write_string("null")
    Some(metadata) => {
      builder.write_string("{")
      let first = Ref(true)
      gpu_presentation_write_string_field(
        builder,
        first,
        "driverName",
        Some(metadata.driver_name),
      )
      gpu_presentation_write_string_field(
        builder,
        first,
        "driverVersion",
        Some(metadata.driver_version),
      )
      gpu_presentation_write_string_field(
        builder,
        first,
        "adapterName",
        Some(metadata.adapter_name),
      )
      gpu_presentation_write_string_field(
        builder,
        first,
        "adapterKind",
        Some(metadata.adapter_kind),
      )
      gpu_presentation_write_string_field(
        builder,
        first,
        "apiVersion",
        Some(metadata.api_version),
      )
      builder.write_string("}")
    }
  }
}

///|
fn gpu_presentation_write_window(
  builder : StringBuilder,
  window : GpuPresentationWindowMetadata?,
) -> Unit {
  match window {
    None => builder.write_string("null")
    Some(metadata) => {
      builder.write_string("{")
      let first = Ref(true)
      gpu_presentation_write_string_field(
        builder,
        first,
        "backend",
        Some(metadata.window_backend),
      )
      gpu_presentation_write_number_field(
        builder,
        first,
        "logicalWidth",
        metadata.logical_width.to_string(),
      )
      gpu_presentation_write_number_field(
        builder,
        first,
        "logicalHeight",
        metadata.logical_height.to_string(),
      )
      gpu_presentation_write_number_field(
        builder,
        first,
        "scaleFactor",
        metadata.scale_factor.to_string(),
      )
      gpu_presentation_write_string_field(
        builder,
        first,
        "swapchainFormat",
        Some(metadata.swapchain_format),
      )
      builder.write_string("}")
    }
  }
}

///|
fn gpu_presentation_write_font(
  builder : StringBuilder,
  font : GpuPresentationFontMetadata?,
) -> Unit {
  match font {
    None => builder.write_string("null")
    Some(metadata) => {
      builder.write_string("{")
      let first = Ref(true)
      gpu_presentation_write_bool_field(
        builder,
        first,
        "exercised",
        metadata.exercised,
      )
      gpu_presentation_write_string_field(
        builder,
        first,
        "mode",
        Some(metadata.mode),
      )
      builder.write_string("}")
    }
  }
}

///|
fn gpu_presentation_write_fallback(
  builder : StringBuilder,
  fallback : GpuPresentationFallbackMetadata?,
) -> Unit {
  match fallback {
    None => builder.write_string("null")
    Some(metadata) => {
      builder.write_string("{")
      let first = Ref(true)
      gpu_presentation_write_bool_field(
        builder,
        first,
        "active",
        metadata.active,
      )
      gpu_presentation_write_number_field(
        builder,
        first,
        "count",
        metadata.count.to_string(),
      )
      builder.write_string("}")
    }
  }
}

///|
/// Deterministic JSON report serialization with no timestamps, host paths, or
/// instance handles. Two runs of the same observed result are byte-identical.
pub fn GpuPresentationReport::to_json(self : GpuPresentationReport) -> String {
  let builder = StringBuilder(capacity=1024)
  builder.write_string(
    "{\"schemaVersion\":1,\"kind\":\"moui-sun-gpu-presentation\",",
  )
  builder.write_string("\"status\":\"")
  builder.write_string(self.status.label())
  builder.write_string("\",\"backend\":\"")
  builder.write_string(self.backend.label())
  builder.write_string("\",\"evidenceBoundary\":\"")
  builder.write_string(self.evidence_boundary.label())
  builder.write_string("\",\"compileRoute\":")
  builder.write_string(if self.compile_route { "true" } else { "false" })
  builder.write_string(",\"driver\":")
  gpu_presentation_write_driver(builder, self.driver)
  builder.write_string(",\"window\":")
  gpu_presentation_write_window(builder, self.window)
  builder.write_string(",\"font\":")
  gpu_presentation_write_font(builder, self.font)
  builder.write_string(",\"framesPresented\":")
  builder.write_string(self.frames_presented.to_string())
  builder.write_string(",\"readbackChecksum\":")
  match self.readback_checksum {
    Some(checksum) => {
      builder.write_string("\"")
      builder.write_string(gpu_presentation_json_escape(checksum))
      builder.write_string("\"")
    }
    None => builder.write_string("null")
  }
  builder.write_string(",\"repeatChecksum\":")
  match self.repeat_checksum {
    Some(checksum) => {
      builder.write_string("\"")
      builder.write_string(gpu_presentation_json_escape(checksum))
      builder.write_string("\"")
    }
    None => builder.write_string("null")
  }
  builder.write_string(",\"repeatStable\":")
  builder.write_string(if self.repeat_stable { "true" } else { "false" })
  builder.write_string(",\"pixelsIdentical\":")
  builder.write_string(if self.pixels_identical { "true" } else { "false" })
  builder.write_string(",\"fallback\":")
  gpu_presentation_write_fallback(builder, self.fallback)
  builder.write_string(",\"skipReason\":")
  match self.skip_reason {
    Some(reason) => {
      builder.write_string("\"")
      builder.write_string(gpu_presentation_json_escape(reason))
      builder.write_string("\"")
    }
    None => builder.write_string("null")
  }
  builder.write_string(",\"failureReason\":")
  match self.failure_reason {
    Some(reason) => {
      builder.write_string("\"")
      builder.write_string(gpu_presentation_json_escape(reason))
      builder.write_string("\"")
    }
    None => builder.write_string("null")
  }
  builder.write_string("}")
  builder.to_string()
}
