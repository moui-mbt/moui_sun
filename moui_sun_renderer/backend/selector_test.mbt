///|
fn selector_facts(
  host_os~ : @backend.SunHostOs,
  has_native_surface~ : Bool,
  metal_probe_ok~ : Bool,
  vulkan_probe_ok~ : Bool,
  vulkan_loader_available~ : Bool = true,
  d3d12_probe_ok~ : Bool = false,
  gles_probe_ok~ : Bool = false,
) -> @backend.SunBackendFacts {
  @backend.SunBackendFacts::new(
    host_os~,
    has_native_surface~,
    metal_probe_ok~,
    vulkan_probe_ok~,
    vulkan_loader_available~,
    d3d12_probe_ok~,
    gles_probe_ok~,
  )
}

///|
test "macOS selection matrix: Metal needs a native surface and a working probe" {
  for has_native_surface in [true, false] {
    for metal_probe_ok in [true, false] {
      for vulkan_probe_ok in [true, false] {
        let selection = @backend.select_sun_backend(
          selector_facts(
            host_os=@backend.SunHostMacos,
            has_native_surface~,
            metal_probe_ok~,
            vulkan_probe_ok~,
          ),
        )
        let expected = if !has_native_surface {
          @backend.SunUseCpu(@backend.SunCpuNoNativeSurface)
        } else if !metal_probe_ok {
          @backend.SunUseCpu(@backend.SunCpuMetalProbeFailed)
        } else {
          @backend.SunUseMetal
        }
        assert_eq(selection, expected)
      }
    }
  }
}

///|
test "Linux selection matrix: Vulkan wins on a working probe without a native surface" {
  for has_native_surface in [true, false] {
    for vulkan_probe_ok in [true, false] {
      for metal_probe_ok in [true, false] {
        let selection = @backend.select_sun_backend(
          selector_facts(
            host_os=@backend.SunHostLinux,
            has_native_surface~,
            metal_probe_ok~,
            vulkan_probe_ok~,
          ),
        )
        let expected = if vulkan_probe_ok {
          @backend.SunUseVulkan
        } else {
          @backend.SunUseCpu(@backend.SunCpuVulkanProbeFailed)
        }
        assert_eq(selection, expected)
      }
    }
  }
}

///|
test "a missing Vulkan loader and a failed Vulkan probe report distinct CPU reasons" {
  let missing_loader = @backend.select_sun_backend(
    selector_facts(
      host_os=@backend.SunHostLinux,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      vulkan_loader_available=false,
    ),
  )
  assert_eq(
    missing_loader,
    @backend.SunUseCpu(@backend.SunCpuVulkanLoaderMissing),
  )
  assert_eq(
    @backend.SunCpuReason::label(@backend.SunCpuVulkanLoaderMissing),
    "Vulkan loader missing",
  )
  let failed_probe = @backend.select_sun_backend(
    selector_facts(
      host_os=@backend.SunHostWindows,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      vulkan_loader_available=true,
    ),
  )
  assert_eq(failed_probe, @backend.SunUseCpu(@backend.SunCpuVulkanProbeFailed))
}

///|
test "Windows selection matrix: Vulkan wins on a working probe without a native surface" {
  for has_native_surface in [true, false] {
    for vulkan_probe_ok in [true, false] {
      for metal_probe_ok in [true, false] {
        let selection = @backend.select_sun_backend(
          selector_facts(
            host_os=@backend.SunHostWindows,
            has_native_surface~,
            metal_probe_ok~,
            vulkan_probe_ok~,
          ),
        )
        let expected = if vulkan_probe_ok {
          @backend.SunUseVulkan
        } else {
          @backend.SunUseCpu(@backend.SunCpuVulkanProbeFailed)
        }
        assert_eq(selection, expected)
      }
    }
  }
}

///|
test "D3D12 and GLES facts are reserved and do not change today's order" {
  let windows = @backend.select_sun_backend(
    selector_facts(
      host_os=@backend.SunHostWindows,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=true,
      d3d12_probe_ok=true,
    ),
  )
  assert_eq(windows, @backend.SunUseVulkan)
  let linux = @backend.select_sun_backend(
    selector_facts(
      host_os=@backend.SunHostLinux,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      gles_probe_ok=true,
    ),
  )
  assert_eq(linux, @backend.SunUseCpu(@backend.SunCpuVulkanProbeFailed))
}

///|
test "a host with no GPU route falls back to CPU with an explicit reason" {
  let selection = @backend.select_sun_backend(
    selector_facts(
      host_os=@backend.SunHostOther,
      has_native_surface=true,
      metal_probe_ok=true,
      vulkan_probe_ok=true,
    ),
  )
  assert_eq(selection, @backend.SunUseCpu(@backend.SunCpuUnsupportedHost))
  assert_eq(
    @backend.SunCpuReason::label(@backend.SunCpuUnsupportedHost),
    "host has no GPU backend",
  )
  assert_eq(
    @backend.SunCpuReason::label(@backend.SunCpuVulkanProbeFailed),
    "Vulkan loader, device, or format probe failed",
  )
}
