///|
/// Facts the provider supplies to backend negotiation. Tests inject the same
/// structure with fake values, so selection and fallback are covered without a
/// physical GPU.
#derive(Eq, Debug)
pub(all) struct SunBackendFacts {
  host_is_macos : Bool
  has_native_surface : Bool
  metal_probe_ok : Bool
}

///|
pub fn SunBackendFacts::new(
  host_is_macos~ : Bool,
  has_native_surface~ : Bool,
  metal_probe_ok~ : Bool,
) -> SunBackendFacts {
  { host_is_macos, has_native_surface, metal_probe_ok, }
}

///|
#derive(Eq, Debug)
pub(all) enum SunCpuReason {
  SunCpuNotMacos
  SunCpuNoNativeSurface
  SunCpuMetalProbeFailed
}

///|
pub fn SunCpuReason::label(self : SunCpuReason) -> String {
  match self {
    SunCpuNotMacos => "host is not macOS"
    SunCpuNoNativeSurface => "host surface has no native surface"
    SunCpuMetalProbeFailed => "Metal device or pipeline probe failed"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum SunBackendSelection {
  SunUseMetal
  SunUseCpu(SunCpuReason)
}

///|
/// Pure backend negotiation: Metal only on macOS with a compatible native
/// surface, CPU everywhere else. A Metal bind failure is handled by the caller
/// with one CPU bind, never a per-frame retry.
pub fn select_sun_backend(facts : SunBackendFacts) -> SunBackendSelection {
  if !facts.host_is_macos {
    return SunUseCpu(SunCpuNotMacos)
  }
  if !facts.has_native_surface {
    return SunUseCpu(SunCpuNoNativeSurface)
  }
  if !facts.metal_probe_ok {
    return SunUseCpu(SunCpuMetalProbeFailed)
  }
  SunUseMetal
}
