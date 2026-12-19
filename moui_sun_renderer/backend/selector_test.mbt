///|
fn selector_facts(
  host_os~ : @backend.SunHostOs,
  has_native_surface~ : Bool,
  metal_probe_ok~ : Bool,
  vulkan_probe_ok~ : Bool,
  vulkan_loader_available~ : Bool = true,
  d3d12_probe_ok~ : Bool = false,
  gles_probe_ok~ : Bool = false,
  gles_loader_available~ : Bool = true,
) -> @backend.SunBackendFacts {
  @backend.SunBackendFacts::new(
    host_os~,
    has_native_surface~,
    metal_probe_ok~,
    vulkan_probe_ok~,
    vulkan_loader_available~,
    d3d12_probe_ok~,
    gles_probe_ok~,
    gles_loader_available~,
  )
}

///|
test "macOS selection matrix: Metal, then Vulkan, then CPU" {
  for has_native_surface in [true, false] {
    for metal_probe_ok in [true, false] {
      for vulkan_probe_ok in [true, false] {
        for vulkan_loader_available in [true, false] {
          for gles_probe_ok in [true, false] {
            for gles_loader_available in [true, false] {
              let selection = @backend.select_sun_backend(
                selector_facts(
                  host_os=@backend.SunHostMacos,
                  has_native_surface~,
                  metal_probe_ok~,
                  vulkan_probe_ok~,
                  vulkan_loader_available~,
                  d3d12_probe_ok=false,
                  gles_probe_ok~,
                  gles_loader_available~,
                ),
              )
              let expected = if has_native_surface && metal_probe_ok {
                @backend.SunUseMetal
              } else if vulkan_probe_ok {
                @backend.SunUseVulkan
              } else if !has_native_surface {
                @backend.SunUseCpu(@backend.SunCpuNoNativeSurface)
              } else {
                @backend.SunUseCpu(@backend.SunCpuMetalProbeFailed)
              }
              assert_eq(selection, expected)
            }
          }
        }
      }
    }
  }
}

///|
test "Linux selection matrix: Vulkan, then GLES, then CPU" {
  for has_native_surface in [true, false] {
    for vulkan_probe_ok in [true, false] {
      for metal_probe_ok in [true, false] {
        for vulkan_loader_available in [true, false] {
          for gles_probe_ok in [true, false] {
            for gles_loader_available in [true, false] {
              for d3d12_probe_ok in [true, false] {
                let selection = @backend.select_sun_backend(
                  selector_facts(
                    host_os=@backend.SunHostLinux,
                    has_native_surface~,
                    metal_probe_ok~,
                    vulkan_probe_ok~,
                    vulkan_loader_available~,
                    d3d12_probe_ok~,
                    gles_probe_ok~,
                    gles_loader_available~,
                  ),
                )
                let expected = if vulkan_probe_ok {
                  @backend.SunUseVulkan
                } else if gles_probe_ok {
                  @backend.SunUseGles
                } else if !vulkan_loader_available {
                  @backend.SunUseCpu(@backend.SunCpuVulkanLoaderMissing)
                } else if !gles_loader_available {
                  @backend.SunUseCpu(@backend.SunCpuGlesLoaderMissing)
                } else {
                  @backend.SunUseCpu(@backend.SunCpuGlesProbeFailed)
                }
                assert_eq(selection, expected)
              }
            }
          }
        }
      }
    }
  }
}

///|
test "Linux and Android report distinct missing GLES loader and failed GLES probe reasons" {
  let missing_loader = @backend.select_sun_backend(
    selector_facts(
      host_os=@backend.SunHostLinux,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      vulkan_loader_available=false,
      gles_probe_ok=false,
      gles_loader_available=false,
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
  let gles_missing_loader = @backend.select_sun_backend(
    selector_facts(
      host_os=@backend.SunHostLinux,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      vulkan_loader_available=true,
      gles_probe_ok=false,
      gles_loader_available=false,
    ),
  )
  assert_eq(
    gles_missing_loader,
    @backend.SunUseCpu(@backend.SunCpuGlesLoaderMissing),
  )
  assert_eq(
    @backend.SunCpuReason::label(@backend.SunCpuGlesLoaderMissing),
    "GLES loader missing",
  )
  let gles_failed_probe = @backend.select_sun_backend(
    selector_facts(
      host_os=@backend.SunHostAndroid,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      vulkan_loader_available=true,
      gles_probe_ok=false,
      gles_loader_available=true,
    ),
  )
  assert_eq(
    gles_failed_probe,
    @backend.SunUseCpu(@backend.SunCpuGlesProbeFailed),
  )
  assert_eq(
    @backend.SunCpuReason::label(@backend.SunCpuGlesProbeFailed),
    "GLES loader, display, context, or RGBA8 probe failed",
  )
}

///|
test "Windows selection matrix: D3D12-compatible order is Vulkan, then GLES, then CPU" {
  for has_native_surface in [true, false] {
    for vulkan_probe_ok in [true, false] {
      for metal_probe_ok in [true, false] {
        for vulkan_loader_available in [true, false] {
          for gles_probe_ok in [true, false] {
            for gles_loader_available in [true, false] {
              for d3d12_probe_ok in [true, false] {
                let selection = @backend.select_sun_backend(
                  selector_facts(
                    host_os=@backend.SunHostWindows,
                    has_native_surface~,
                    metal_probe_ok~,
                    vulkan_probe_ok~,
                    vulkan_loader_available~,
                    d3d12_probe_ok~,
                    gles_probe_ok~,
                    gles_loader_available~,
                  ),
                )
                let expected = if vulkan_probe_ok {
                  @backend.SunUseVulkan
                } else if gles_probe_ok {
                  @backend.SunUseGles
                } else if !vulkan_loader_available {
                  @backend.SunUseCpu(@backend.SunCpuVulkanLoaderMissing)
                } else if !gles_loader_available {
                  @backend.SunUseCpu(@backend.SunCpuGlesLoaderMissing)
                } else {
                  @backend.SunUseCpu(@backend.SunCpuGlesProbeFailed)
                }
                assert_eq(selection, expected)
              }
            }
          }
        }
      }
    }
  }
}

///|
test "Android selection matrix: GLES, then CPU" {
  for has_native_surface in [true, false] {
    for metal_probe_ok in [true, false] {
      for vulkan_probe_ok in [true, false] {
        for vulkan_loader_available in [true, false] {
          for d3d12_probe_ok in [true, false] {
            for gles_probe_ok in [true, false] {
              for gles_loader_available in [true, false] {
                let selection = @backend.select_sun_backend(
                  selector_facts(
                    host_os=@backend.SunHostAndroid,
                    has_native_surface~,
                    metal_probe_ok~,
                    vulkan_probe_ok~,
                    vulkan_loader_available~,
                    d3d12_probe_ok~,
                    gles_probe_ok~,
                    gles_loader_available~,
                  ),
                )
                let expected = if gles_probe_ok {
                  @backend.SunUseGles
                } else if !gles_loader_available {
                  @backend.SunUseCpu(@backend.SunCpuGlesLoaderMissing)
                } else {
                  @backend.SunUseCpu(@backend.SunCpuGlesProbeFailed)
                }
                assert_eq(selection, expected)
              }
            }
          }
        }
      }
    }
  }
}

///|
test "Windows keeps the D3D12 fact reserved while GLES follows Vulkan" {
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
  let windows_gles = @backend.select_sun_backend(
    selector_facts(
      host_os=@backend.SunHostWindows,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      vulkan_loader_available=true,
      d3d12_probe_ok=false,
      gles_probe_ok=true,
    ),
  )
  assert_eq(windows_gles, @backend.SunUseGles)
  let linux = @backend.select_sun_backend(
    selector_facts(
      host_os=@backend.SunHostLinux,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      gles_probe_ok=true,
    ),
  )
  assert_eq(linux, @backend.SunUseGles)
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
