///|
test "macOS with a compatible native surface selects Metal" {
  let selection = @backend.select_sun_backend(
    @backend.SunBackendFacts::new(
      host_is_macos=true,
      has_native_surface=true,
      metal_probe_ok=true,
    ),
  )
  assert_true(selection == @backend.SunUseMetal)
}

///|
test "macOS without a native surface binds CPU" {
  let selection = @backend.select_sun_backend(
    @backend.SunBackendFacts::new(
      host_is_macos=true,
      has_native_surface=false,
      metal_probe_ok=true,
    ),
  )
  assert_true(selection == @backend.SunUseCpu(@backend.SunCpuNoNativeSurface))
}

///|
test "macOS with a failed Metal probe binds CPU" {
  let selection = @backend.select_sun_backend(
    @backend.SunBackendFacts::new(
      host_is_macos=true,
      has_native_surface=true,
      metal_probe_ok=false,
    ),
  )
  assert_true(selection == @backend.SunUseCpu(@backend.SunCpuMetalProbeFailed))
}

///|
test "Linux and Windows never select Metal even with a native surface" {
  for host_is_macos in [false] {
    let selection = @backend.select_sun_backend(
      @backend.SunBackendFacts::new(
        host_is_macos~,
        has_native_surface=true,
        metal_probe_ok=true,
      ),
    )
    assert_true(selection == @backend.SunUseCpu(@backend.SunCpuNotMacos))
  }
}
