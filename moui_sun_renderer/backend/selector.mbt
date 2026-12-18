///|
/// Facts the provider supplies to backend negotiation. Tests inject the same
/// structure with fake values, so selection and fallback are covered without a
/// physical GPU.
#derive(Eq, Debug)
pub(all) enum SunHostOs {
  SunHostMacos
  SunHostLinux
  SunHostWindows
  SunHostOther
}

///|
#derive(Eq, Debug)
pub(all) struct SunBackendFacts {
  host_os : SunHostOs
  has_native_surface : Bool
  metal_probe_ok : Bool
  vulkan_probe_ok : Bool
  /// Distinguishes a host with no Vulkan loader from a host whose loader
  /// exists but cannot produce a compatible device. Selection still uses the
  /// probe result; this only sharpens the CPU fallback reason.
  vulkan_loader_available : Bool
  // Reserved for the follow-up D3D12 and GLES backends. Neither is selected
  // yet; keeping the facts explicit means adding one is a selection-order
  // change, not a new negotiation shape.
  d3d12_probe_ok : Bool
  gles_probe_ok : Bool
}

///|
pub fn SunBackendFacts::new(
  host_os~ : SunHostOs,
  has_native_surface~ : Bool,
  metal_probe_ok~ : Bool,
  vulkan_probe_ok~ : Bool = false,
  vulkan_loader_available~ : Bool = true,
  d3d12_probe_ok~ : Bool = false,
  gles_probe_ok~ : Bool = false,
) -> SunBackendFacts {
  {
    host_os,
    has_native_surface,
    metal_probe_ok,
    vulkan_probe_ok,
    vulkan_loader_available,
    d3d12_probe_ok,
    gles_probe_ok,
  }
}

///|
#derive(Eq, Debug)
pub(all) enum SunCpuReason {
  SunCpuUnsupportedHost
  SunCpuNoNativeSurface
  SunCpuMetalProbeFailed
  SunCpuVulkanLoaderMissing
  SunCpuVulkanProbeFailed
}

///|
pub fn SunCpuReason::label(self : SunCpuReason) -> String {
  match self {
    SunCpuUnsupportedHost => "host has no GPU backend"
    SunCpuNoNativeSurface => "host surface has no native surface"
    SunCpuMetalProbeFailed => "Metal device or pipeline probe failed"
    SunCpuVulkanLoaderMissing => "Vulkan loader missing"
    SunCpuVulkanProbeFailed => "Vulkan loader, device, or format probe failed"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum SunBackendSelection {
  SunUseMetal
  SunUseVulkan
  SunUseCpu(SunCpuReason)
}

///|
/// Pure backend negotiation, in descending preference:
///
/// 1. Metal on macOS with a compatible native surface and a working probe.
/// 2. Vulkan on Linux and Windows with a working probe. Vulkan renders into an
///    offscreen target, so a native surface is not required for it; the CPU
///    presenter is the host-owned path on those platforms today.
/// 3. CPU everywhere else, with the reason a GPU was not chosen.
///
/// Windows will put D3D12 ahead of Vulkan in the follow-up item; the facts
/// already carry `d3d12_probe_ok`, and the branch below is the place that order
/// changes. GLES is reserved for the Linux/Android follow-up the same way.
///
/// A bind failure is handled by the caller with one CPU bind, never a per-frame
/// retry.
pub fn select_sun_backend(facts : SunBackendFacts) -> SunBackendSelection {
  match facts.host_os {
    SunHostMacos => {
      if !facts.has_native_surface {
        return SunUseCpu(SunCpuNoNativeSurface)
      }
      if !facts.metal_probe_ok {
        return SunUseCpu(SunCpuMetalProbeFailed)
      }
      SunUseMetal
    }
    SunHostLinux | SunHostWindows =>
      if facts.vulkan_probe_ok {
        SunUseVulkan
      } else if !facts.vulkan_loader_available {
        SunUseCpu(SunCpuVulkanLoaderMissing)
      } else {
        SunUseCpu(SunCpuVulkanProbeFailed)
      }
    SunHostOther => SunUseCpu(SunCpuUnsupportedHost)
  }
}
