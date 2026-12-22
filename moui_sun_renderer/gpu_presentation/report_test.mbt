///|
fn report_driver_metadata() -> @gpu_presentation.GpuPresentationDriverMetadata {
  {
    driver_name: "llvmpipe",
    driver_version: "Mesa 25.2.8",
    adapter_name: "llvmpipe (LLVM 20.1.2, 256 bits)",
    adapter_kind: "software-virtual-display",
    api_version: "Vulkan 1.3",
  }
}

///|
fn report_window_metadata() -> @gpu_presentation.GpuPresentationWindowMetadata {
  {
    window_backend: "x11-xvfb-window",
    logical_width: 64,
    logical_height: 32,
    scale_factor: 1.0,
    swapchain_format: "bgra8-unorm-normalized-rgba8",
  }
}

///|
fn report_fallback_metadata() -> @gpu_presentation.GpuPresentationFallbackMetadata {
  { active: false, count: 0, }
}

///|
test "report serializer emits deterministic passed schema and typed virtual boundary" {
  let report = @gpu_presentation.GpuPresentationReport::passed(
    backend=@gpu_presentation.GpuPresentationBackend::GpuVulkan,
    evidence_boundary=@gpu_presentation.GpuEvidenceBoundary::XvfbLlvmpipeVirtualWindowNotPhysicalDesktopL3,
    driver=report_driver_metadata(),
    window=report_window_metadata(),
    font=@gpu_presentation.GpuPresentationFontMetadata::visual_subset_only(),
    frames_presented=2,
    readback_checksum="12345678901234567890",
    repeat_checksum="12345678901234567890",
    repeat_stable=true,
    pixels_identical=true,
    fallback=report_fallback_metadata(),
  )
  let first = report.to_json()
  let second = report.to_json()
  assert_eq(first, second)
  assert_true(first.contains("\"schemaVersion\":1"))
  assert_true(first.contains("\"kind\":\"moui-sun-gpu-presentation\""))
  assert_true(first.contains("\"status\":\"passed\""))
  assert_true(first.contains("\"backend\":\"vulkan\""))
  assert_true(
    first.contains(
      "\"evidenceBoundary\":\"xvfb-llvmpipe-virtual-window-not-physical-desktop-L3\"",
    ),
  )
  assert_true(first.contains("\"driverName\":\"llvmpipe\""))
  assert_true(first.contains("\"adapterKind\":\"software-virtual-display\""))
  assert_true(first.contains("\"backend\":\"x11-xvfb-window\""))
  assert_true(first.contains("\"logicalWidth\":64"))
  assert_true(first.contains("\"scaleFactor\":1"))
  assert_true(first.contains("\"exercised\":false"))
  assert_true(first.contains("\"framesPresented\":2"))
  assert_true(first.contains("\"readbackChecksum\":\"12345678901234567890\""))
  assert_true(first.contains("\"repeatStable\":true"))
  assert_true(first.contains("\"pixelsIdentical\":true"))
  assert_true(first.contains("\"fallback\":{\"active\":false,\"count\":0}"))
  assert_true(first.contains("\"skipReason\":null"))
  assert_true(first.contains("\"failureReason\":null"))
}

///|
test "report serializer covers hidden hwnd boundary and skipped compile-only incomplete statuses" {
  let hidden = @gpu_presentation.GpuPresentationReport::passed(
    backend=@gpu_presentation.GpuPresentationBackend::GpuD3d12,
    evidence_boundary=@gpu_presentation.GpuEvidenceBoundary::HiddenHwndWarpNotPhysicalDesktopL3,
    driver={
      driver_name: "warp",
      driver_version: "WARP",
      adapter_name: "Microsoft Basic Render Driver",
      adapter_kind: "software-hidden-hwnd",
      api_version: "D3D12 feature level 11_0",
    },
    window={
      window_backend: "hidden-win32-hwnd",
      logical_width: 64,
      logical_height: 64,
      scale_factor: 1.0,
      swapchain_format: "DXGI_FORMAT_B8G8R8A8_UNORM",
    },
    font=@gpu_presentation.GpuPresentationFontMetadata::visual_subset_only(),
    frames_presented=2,
    readback_checksum="42",
    repeat_checksum="42",
    repeat_stable=true,
    pixels_identical=true,
    fallback=report_fallback_metadata(),
  )
  assert_true(
    hidden
    .to_json()
    .contains(
      "\"evidenceBoundary\":\"hidden-hwnd-warp-not-physical-desktop-L3\"",
    ),
  )
  let skipped = @gpu_presentation.GpuPresentationReport::skipped(
    backend=@gpu_presentation.GpuPresentationBackend::GpuVulkan,
    evidence_boundary=@gpu_presentation.GpuEvidenceBoundary::UnavailableNoRuntimeEvidence,
    compile_route=true,
    reason="Vulkan ICD lvp_icd.json not found",
  )
  assert_eq(skipped.status, @gpu_presentation.GpuPresentationStatus::Skipped)
  assert_eq(skipped.compile_route, true)
  assert_eq(skipped.skip_reason, Some("Vulkan ICD lvp_icd.json not found"))
  assert_eq(skipped.driver, None)
  assert_eq(skipped.frames_presented, 0)
  assert_true(
    skipped.to_json().contains("\"status\":\"skipped\"") &&
    skipped.to_json().contains("\"compileRoute\":true") &&
    skipped
    .to_json()
    .contains("\"skipReason\":\"Vulkan ICD lvp_icd.json not found\""),
  )
  let compile_only = @gpu_presentation.GpuPresentationReport::compile_only(
    backend=@gpu_presentation.GpuPresentationBackend::GpuD3d12,
    evidence_boundary=@gpu_presentation.GpuEvidenceBoundary::CompileOnlyNoRuntimeEvidence,
    reason="WARP swapchain present unavailable on runner",
  )
  assert_eq(
    compile_only.status,
    @gpu_presentation.GpuPresentationStatus::CompileOnly,
  )
  assert_true(
    compile_only.to_json().contains("\"status\":\"compile-only\"") &&
    compile_only.to_json().contains("\"compileRoute\":true") &&
    compile_only.to_json().contains("\"readbackChecksum\":null"),
  )
  let incomplete = @gpu_presentation.GpuPresentationReport::incomplete(
    backend=@gpu_presentation.GpuPresentationBackend::GpuGles,
    evidence_boundary=@gpu_presentation.GpuEvidenceBoundary::UnavailableNoRuntimeEvidence,
    compile_route=false,
    reason="EGL window surface creation returned EGL_NO_SURFACE",
  )
  assert_eq(
    incomplete.status,
    @gpu_presentation.GpuPresentationStatus::Incomplete,
  )
  assert_true(
    incomplete.to_json().contains("\"status\":\"incomplete\"") &&
    incomplete
    .to_json()
    .contains(
      "\"failureReason\":\"EGL window surface creation returned EGL_NO_SURFACE\"",
    ),
  )
}

///|
test "evidence boundary labels are exact typed strings" {
  assert_eq(
    @gpu_presentation.GpuEvidenceBoundary::XvfbLlvmpipeVirtualWindowNotPhysicalDesktopL3.label(),
    "xvfb-llvmpipe-virtual-window-not-physical-desktop-L3",
  )
  assert_eq(
    @gpu_presentation.GpuEvidenceBoundary::HiddenHwndWarpNotPhysicalDesktopL3.label(),
    "hidden-hwnd-warp-not-physical-desktop-L3",
  )
  assert_eq(
    @gpu_presentation.GpuEvidenceBoundary::CompileOnlyNoRuntimeEvidence.label(),
    "compile-only-no-runtime-evidence",
  )
  assert_eq(
    @gpu_presentation.GpuEvidenceBoundary::UnavailableNoRuntimeEvidence.label(),
    "unavailable-no-runtime-evidence",
  )
}

///|
test "report JSON escapes diagnostics deterministically" {
  let report = @gpu_presentation.GpuPresentationReport::incomplete(
    backend=@gpu_presentation.GpuPresentationBackend::GpuVulkan,
    evidence_boundary=@gpu_presentation.GpuEvidenceBoundary::UnavailableNoRuntimeEvidence,
    compile_route=true,
    reason="line one\nline \"two\"\\",
  )
  assert_true(
    report
    .to_json()
    .contains("\"failureReason\":\"line one\\nline \\\"two\\\"\\\\\""),
  )
}
