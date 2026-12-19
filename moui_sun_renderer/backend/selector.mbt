///|
/// Facts the provider supplies to backend negotiation. Tests inject the same
/// structure with fake values, so selection and fallback are covered without a
/// physical GPU.
#derive(Eq, Debug)
pub(all) enum SunHostOs {
  SunHostMacos
  SunHostLinux
  SunHostWindows
  SunHostAndroid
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
  // Reserved for the follow-up Windows D3D12 backend. It is not selected yet;
  // keeping the fact explicit means adding it is a selection-order change,
  // not a new negotiation shape. D3D12 will sit ahead of Vulkan.
  d3d12_probe_ok : Bool
  gles_probe_ok : Bool
  /// Distinguishes a host with no GLES loader from a host whose loader exists
  /// but cannot produce an RGBA8 offscreen GLES2 context.
  gles_loader_available : Bool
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
  gles_loader_available~ : Bool = true,
) -> SunBackendFacts {
  {
    host_os,
    has_native_surface,
    metal_probe_ok,
    vulkan_probe_ok,
    vulkan_loader_available,
    d3d12_probe_ok,
    gles_probe_ok,
    gles_loader_available,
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
  SunCpuGlesLoaderMissing
  SunCpuGlesProbeFailed
}

///|
pub fn SunCpuReason::label(self : SunCpuReason) -> String {
  match self {
    SunCpuUnsupportedHost => "host has no GPU backend"
    SunCpuNoNativeSurface => "host surface has no native surface"
    SunCpuMetalProbeFailed => "Metal device or pipeline probe failed"
    SunCpuVulkanLoaderMissing => "Vulkan loader missing"
    SunCpuVulkanProbeFailed => "Vulkan loader, device, or format probe failed"
    SunCpuGlesLoaderMissing => "GLES loader missing"
    SunCpuGlesProbeFailed =>
      "GLES loader, display, context, or RGBA8 probe failed"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum SunBackendSelection {
  SunUseMetal
  SunUseVulkan
  SunUseGles
  SunUseCpu(SunCpuReason)
}

///|
/// Pure backend negotiation, in descending preference:
///
/// 1. Metal on macOS with a compatible native surface and a working probe.
/// 2. Vulkan on macOS, Linux, and Windows with a working probe. Vulkan renders
///    into an offscreen target, so a native surface is not required for it;
///    the CPU presenter is the host-owned path on those platforms today.
/// 3. GLES on Linux and Windows after Vulkan, and on Android ahead of CPU.
///    A GLES bind failure falls back to CPU once.
/// 4. CPU everywhere else, with the reason a GPU was not chosen.
///
/// Windows will put D3D12 ahead of Vulkan in the follow-up item; the facts
/// already carry `d3d12_probe_ok`, and this branch is the place that order
/// changes. macOS keeps no GLES route and never selects GLES.
///
/// A bind failure is handled by the caller with one CPU bind, never a per-frame
/// retry.
pub fn select_sun_backend(facts : SunBackendFacts) -> SunBackendSelection {
  match facts.host_os {
    SunHostMacos => {
      if facts.has_native_surface && facts.metal_probe_ok {
        return SunUseMetal
      }
      if facts.vulkan_probe_ok {
        return SunUseVulkan
      }
      if !facts.has_native_surface {
        SunUseCpu(SunCpuNoNativeSurface)
      } else {
        SunUseCpu(SunCpuMetalProbeFailed)
      }
    }
    SunHostLinux | SunHostWindows =>
      if facts.vulkan_probe_ok {
        SunUseVulkan
      } else if facts.gles_probe_ok {
        SunUseGles
      } else if !facts.vulkan_loader_available {
        SunUseCpu(SunCpuVulkanLoaderMissing)
      } else if !facts.gles_loader_available {
        SunUseCpu(SunCpuGlesLoaderMissing)
      } else {
        SunUseCpu(SunCpuGlesProbeFailed)
      }
    SunHostAndroid =>
      if facts.gles_probe_ok {
        SunUseGles
      } else if !facts.gles_loader_available {
        SunUseCpu(SunCpuGlesLoaderMissing)
      } else {
        SunUseCpu(SunCpuGlesProbeFailed)
      }
    SunHostOther => SunUseCpu(SunCpuUnsupportedHost)
  }
}
