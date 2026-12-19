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
  d3d12_probe_ok : Bool
  /// Distinguishes a missing D3D12 loader or shader compiler from a loader
  /// that exists but cannot produce a compatible adapter, device, or pipeline.
  d3d12_loader_available : Bool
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
  d3d12_loader_available~ : Bool = true,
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
    d3d12_loader_available,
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
  SunCpuD3D12LoaderMissing
  SunCpuD3D12ProbeFailed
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
    SunCpuD3D12LoaderMissing => "D3D12 loader or shader compiler missing"
    SunCpuD3D12ProbeFailed =>
      "D3D12 adapter, device, feature-level, or pipeline probe failed"
  }
}

///|
#derive(Eq, Debug)
pub(all) enum SunBackendSelection {
  SunUseMetal
  SunUseVulkan
  SunUseGles
  SunUseD3D12
  SunUseCpu(SunCpuReason)
}

///|
/// Pure backend negotiation, in descending preference:
///
/// 1. Metal on macOS with a compatible native surface and a working probe.
/// 2. D3D12 on Windows with a working probe. D3D12 is the Windows-first
///    internal backend and renders into an offscreen target, so it does not
///    require a native surface.
/// 3. Vulkan on macOS, Linux, and Windows with a working probe. Vulkan renders
///    into an offscreen target, so a native surface is not required for it;
///    the CPU presenter is the host-owned path on those platforms today.
/// 4. GLES on Linux and Windows after Vulkan, and on Android ahead of CPU.
///    A GLES bind failure falls back to CPU once.
/// 5. CPU everywhere else, with the reason a GPU was not chosen.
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
    SunHostWindows => {
      if facts.d3d12_probe_ok {
        return SunUseD3D12
      }
      if facts.vulkan_probe_ok {
        return SunUseVulkan
      }
      if facts.gles_probe_ok {
        return SunUseGles
      }
      // D3D12 is the preferred Windows route, so a CPU reason names its
      // failure unless the loader/compiler was present and the probe ran.
      if !facts.d3d12_loader_available {
        SunUseCpu(SunCpuD3D12LoaderMissing)
      } else {
        SunUseCpu(SunCpuD3D12ProbeFailed)
      }
    }
    SunHostLinux =>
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
