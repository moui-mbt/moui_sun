///|
fn sun_test_session() -> @render.RendererSession {
  @render.RendererSession::new(
    resize=_metrics => (),
    render_frame=_submission => @render.RenderFrameResult::new(presented=true),
    text_system=() => @core.TextSystem::fallback(),
  )
}

///|
fn sun_test_facts(
  host_is_macos~ : Bool,
  has_native_surface~ : Bool,
  metal_probe_ok~ : Bool,
  host_is_windows~ : Bool = false,
  vulkan_probe_ok~ : Bool = false,
  d3d12_probe_ok~ : Bool = false,
  gles_probe_ok~ : Bool = false,
) -> @backend.SunBackendFacts {
  @backend.SunBackendFacts::new(
    host_os=if host_is_macos {
      @backend.SunHostMacos
    } else if host_is_windows {
      @backend.SunHostWindows
    } else {
      @backend.SunHostLinux
    },
    has_native_surface~,
    metal_probe_ok~,
    vulkan_probe_ok~,
    d3d12_probe_ok~,
    gles_probe_ok~,
  )
}

///|
struct SunHostPresentedFrame {
  width : Int32
  height : Int32
  row_bytes : Int32
  scale_factor : Double
  pixels : Bytes
}

///|
test "backend negotiation does not touch Metal off macOS" {
  let metal_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    sun_test_facts(
      host_is_macos=false,
      has_native_surface=true,
      metal_probe_ok=true,
    ),
    metal_bind=() => {
      metal_calls.val = metal_calls.val + 1
      Err("Metal must not be attempted")
    },
    vulkan_bind=() => Err("Vulkan not selected"),
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) => fail("expected CPU binding, rejected: " + message)
  }
  assert_eq(metal_calls.val, 0)
  assert_eq(cpu_calls.val, 1)
}

///|
test "Metal bind failure falls back to CPU exactly once" {
  let metal_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    sun_test_facts(
      host_is_macos=true,
      has_native_surface=true,
      metal_probe_ok=true,
    ),
    metal_bind=() => {
      metal_calls.val = metal_calls.val + 1
      Err("pipeline preparation failed")
    },
    vulkan_bind=() => Err("Vulkan not selected"),
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) => fail("expected CPU fallback, rejected: " + message)
  }
  assert_eq(metal_calls.val, 1)
  assert_eq(cpu_calls.val, 1)
}

///|
test "a bound Metal backend does not bind CPU" {
  let metal_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    sun_test_facts(
      host_is_macos=true,
      has_native_surface=true,
      metal_probe_ok=true,
    ),
    metal_bind=() => {
      metal_calls.val = metal_calls.val + 1
      Ok(sun_test_session())
    },
    vulkan_bind=() => Err("Vulkan not selected"),
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) => fail("expected Metal binding, rejected: " + message)
  }
  assert_eq(metal_calls.val, 1)
  assert_eq(cpu_calls.val, 0)
}

///|
test "a bound Vulkan backend does not bind CPU" {
  let vulkan_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    sun_test_facts(
      host_is_macos=false,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=true,
    ),
    metal_bind=() => Err("Metal must not be attempted"),
    vulkan_bind=() => {
      vulkan_calls.val = vulkan_calls.val + 1
      Ok(sun_test_session())
    },
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) => fail("expected Vulkan binding, rejected: " + message)
  }
  assert_eq(vulkan_calls.val, 1)
  assert_eq(cpu_calls.val, 0)
}

///|
test "Linux prefers Vulkan ahead of GLES and does not bind CPU" {
  let vulkan_calls = Ref(0)
  let gles_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    @backend.SunBackendFacts::new(
      host_os=@backend.SunHostLinux,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=true,
      gles_probe_ok=true,
    ),
    metal_bind=() => Err("Metal must not be attempted"),
    vulkan_bind=() => {
      vulkan_calls.val = vulkan_calls.val + 1
      Ok(sun_test_session())
    },
    gles_bind=() => {
      gles_calls.val = gles_calls.val + 1
      Ok(sun_test_session())
    },
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) => fail("expected Vulkan binding, rejected: " + message)
  }
  assert_eq(vulkan_calls.val, 1)
  assert_eq(gles_calls.val, 0)
  assert_eq(cpu_calls.val, 0)
}

///|
test "Linux selects GLES after a failed Vulkan probe and does not touch Metal or Vulkan" {
  let metal_calls = Ref(0)
  let vulkan_calls = Ref(0)
  let gles_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    @backend.SunBackendFacts::new(
      host_os=@backend.SunHostLinux,
      has_native_surface=false,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      gles_probe_ok=true,
    ),
    metal_bind=() => {
      metal_calls.val = metal_calls.val + 1
      Err("Metal must not be attempted")
    },
    vulkan_bind=() => {
      vulkan_calls.val = vulkan_calls.val + 1
      Err("Vulkan must not be attempted when the probe failed")
    },
    gles_bind=() => {
      gles_calls.val = gles_calls.val + 1
      Ok(sun_test_session())
    },
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) => fail("expected GLES binding, rejected: " + message)
  }
  assert_eq(metal_calls.val, 0)
  assert_eq(vulkan_calls.val, 0)
  assert_eq(gles_calls.val, 1)
  assert_eq(cpu_calls.val, 0)
}

///|
test "Android selects GLES ahead of CPU without touching Metal or Vulkan" {
  let metal_calls = Ref(0)
  let vulkan_calls = Ref(0)
  let gles_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    @backend.SunBackendFacts::new(
      host_os=@backend.SunHostAndroid,
      has_native_surface=false,
      metal_probe_ok=true,
      vulkan_probe_ok=true,
      gles_probe_ok=true,
    ),
    metal_bind=() => {
      metal_calls.val = metal_calls.val + 1
      Err("Metal must not be attempted on Android")
    },
    vulkan_bind=() => {
      vulkan_calls.val = vulkan_calls.val + 1
      Err("Vulkan must not be attempted on Android")
    },
    gles_bind=() => {
      gles_calls.val = gles_calls.val + 1
      Ok(sun_test_session())
    },
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) =>
      fail("expected Android GLES binding, rejected: " + message)
  }
  assert_eq(metal_calls.val, 0)
  assert_eq(vulkan_calls.val, 0)
  assert_eq(gles_calls.val, 1)
  assert_eq(cpu_calls.val, 0)
}

///|
test "GLES bind failure falls back to CPU exactly once" {
  let metal_calls = Ref(0)
  let vulkan_calls = Ref(0)
  let gles_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    @backend.SunBackendFacts::new(
      host_os=@backend.SunHostLinux,
      has_native_surface=false,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      gles_probe_ok=true,
    ),
    metal_bind=() => {
      metal_calls.val = metal_calls.val + 1
      Err("Metal must not be attempted")
    },
    vulkan_bind=() => {
      vulkan_calls.val = vulkan_calls.val + 1
      Err("Vulkan must not be attempted")
    },
    gles_bind=() => {
      gles_calls.val = gles_calls.val + 1
      Err("GLES context creation failed")
    },
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) => fail("expected CPU fallback, rejected: " + message)
  }
  assert_eq(metal_calls.val, 0)
  assert_eq(vulkan_calls.val, 0)
  assert_eq(gles_calls.val, 1)
  assert_eq(cpu_calls.val, 1)
}

///|
test "Android GLES bind failure falls back to CPU once with both errors when rejected" {
  let gles_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    @backend.SunBackendFacts::new(
      host_os=@backend.SunHostAndroid,
      has_native_surface=false,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      gles_probe_ok=true,
    ),
    metal_bind=() => Err("Metal not selected"),
    vulkan_bind=() => Err("Vulkan not selected"),
    gles_bind=() => {
      gles_calls.val = gles_calls.val + 1
      Err("GLES initialization failed")
    },
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Rejected("CPU presenter unavailable")
    },
  )
  match result {
    Rejected(message) => {
      assert_true(message.contains("GLES initialization failed"))
      assert_true(message.contains("CPU presenter unavailable"))
    }
    Bound(_) => fail("neither backend should have bound")
  }
  assert_eq(gles_calls.val, 1)
  assert_eq(cpu_calls.val, 1)
}

///|
test "Vulkan bind failure falls back to CPU exactly once" {
  let vulkan_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    sun_test_facts(
      host_is_macos=false,
      has_native_surface=false,
      metal_probe_ok=false,
      vulkan_probe_ok=true,
    ),
    metal_bind=() => Err("Metal must not be attempted"),
    vulkan_bind=() => {
      vulkan_calls.val = vulkan_calls.val + 1
      Err("Vulkan device creation failed")
    },
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) => fail("expected CPU fallback, rejected: " + message)
  }
  assert_eq(vulkan_calls.val, 1)
  assert_eq(cpu_calls.val, 1)
}

///|
test "a bound D3D12 backend does not bind Vulkan or CPU" {
  let d3d12_calls = Ref(0)
  let vulkan_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    sun_test_facts(
      host_is_macos=false,
      host_is_windows=true,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=true,
      d3d12_probe_ok=true,
    ),
    metal_bind=() => Err("Metal must not be attempted"),
    d3d12_bind=() => {
      d3d12_calls.val = d3d12_calls.val + 1
      Ok(sun_test_session())
    },
    vulkan_bind=() => {
      vulkan_calls.val = vulkan_calls.val + 1
      Ok(sun_test_session())
    },
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) => fail("expected D3D12 binding, rejected: " + message)
  }
  assert_eq(d3d12_calls.val, 1)
  assert_eq(vulkan_calls.val, 0)
  assert_eq(cpu_calls.val, 0)
}

///|
test "D3D12 bind failure falls back to CPU exactly once" {
  let d3d12_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    sun_test_facts(
      host_is_macos=false,
      host_is_windows=true,
      has_native_surface=false,
      metal_probe_ok=false,
      vulkan_probe_ok=true,
      d3d12_probe_ok=true,
    ),
    metal_bind=() => Err("Metal must not be attempted"),
    d3d12_bind=() => {
      d3d12_calls.val = d3d12_calls.val + 1
      Err("D3D12 context creation failed")
    },
    vulkan_bind=() => {
      Err("Vulkan must not be attempted after D3D12 was selected")
    },
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) => fail("expected CPU fallback, rejected: " + message)
  }
  assert_eq(d3d12_calls.val, 1)
  assert_eq(cpu_calls.val, 1)
}

///|
test "Windows falls through D3D12 to Vulkan and then GLES before CPU" {
  let d3d12_calls = Ref(0)
  let vulkan_calls = Ref(0)
  let gles_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    sun_test_facts(
      host_is_macos=false,
      host_is_windows=true,
      has_native_surface=true,
      metal_probe_ok=false,
      vulkan_probe_ok=false,
      d3d12_probe_ok=false,
      gles_probe_ok=true,
    ),
    metal_bind=() => Err("Metal must not be attempted"),
    d3d12_bind=() => {
      d3d12_calls.val = d3d12_calls.val + 1
      Err("D3D12 must not be attempted when its probe failed")
    },
    vulkan_bind=() => {
      vulkan_calls.val = vulkan_calls.val + 1
      Err("Vulkan must not be attempted when its probe failed")
    },
    gles_bind=() => {
      gles_calls.val = gles_calls.val + 1
      Ok(sun_test_session())
    },
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Bound(sun_test_session())
    },
  )
  match result {
    Bound(_) => ()
    Rejected(message) =>
      fail("expected GLES fallback binding, rejected: " + message)
  }
  assert_eq(d3d12_calls.val, 0)
  assert_eq(vulkan_calls.val, 0)
  assert_eq(gles_calls.val, 1)
  assert_eq(cpu_calls.val, 0)
}

///|
test "a rejected CPU fallback reports both failures without a retry" {
  let metal_calls = Ref(0)
  let cpu_calls = Ref(0)
  let result = bind_sun_with(
    sun_test_facts(
      host_is_macos=true,
      has_native_surface=true,
      metal_probe_ok=true,
    ),
    metal_bind=() => {
      metal_calls.val = metal_calls.val + 1
      Err("Metal initialization failed")
    },
    vulkan_bind=() => Err("Vulkan not selected"),
    cpu_bind=() => {
      cpu_calls.val = cpu_calls.val + 1
      Rejected("CPU presenter unavailable")
    },
  )
  match result {
    Rejected(message) => {
      assert_true(message.contains("Metal initialization failed"))
      assert_true(message.contains("CPU presenter unavailable"))
    }
    Bound(_) => fail("neither backend should have bound")
  }
  assert_eq(metal_calls.val, 1)
  assert_eq(cpu_calls.val, 1)
}

///|
test "the Sun provider presents a full frame through the host CPU target" {
  let provider = raster()
  assert_eq(provider.id(), "sun-raster")
  let presented : Ref[SunHostPresentedFrame?] = Ref(None)
  let surface = @render.HostSurface::new(
    surface_id="host-cpu-present-regression",
    metrics=@core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=4.0, height=4.0),
      scale_factor=2.0,
    ),
    cpu_present=Some(
      @render.PresentTarget::new(description="host cpu presenter", present=frame => {
        presented.val = Some({
          width: frame.width(),
          height: frame.height(),
          row_bytes: frame.row_bytes(),
          scale_factor: frame.scale_factor(),
          pixels: Bytes::from_array(frame.pixels().to_array()),
        })
        true
      }),
    ),
  )
  let session = match provider.bind_surface(surface) {
    Bound(session) => session
    Rejected(message) =>
      fail("Sun provider rejected host CPU surface: " + message)
  }
  let frame = @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::black()),
      FillRect(
        @core.Rect::new(x=0.0, y=0.0, width=2.0, height=2.0),
        @core.Color::rgba(r=1.0, g=0.0, b=0.0),
      ),
    ],
    damage=@core.DamageRegion::full("sun provider cpu present"),
    clear_color=@core.Color::black(),
  )
  let result = session.render_frame(
    @render.RenderFrameSubmission::new(
      token=@render.FrameToken::new(surface_generation=0, sequence=0),
      frame~,
    ),
  )
  assert_true(result.presented)
  assert_eq(session.present_count(), 1)
  let captured = match presented.val {
    Some(frame) => frame
    None => fail("Sun provider never reached the host CPU presenter")
  }
  assert_eq(captured.width, 8)
  assert_eq(captured.height, 8)
  assert_eq(captured.row_bytes, 32)
  assert_eq(captured.scale_factor, 2.0)
  assert_eq(captured.pixels.length(), 8 * 8 * 4)
  for y in 0..<8 {
    for x in 0..<8 {
      let alpha = captured.pixels[(y * 8 + x) * 4 + 3].to_int()
      assert_eq(alpha, 255)
    }
  }
  let center = (1 * 8 + 1) * 4
  assert_true(captured.pixels[center].to_int() > 240)
  assert_true(captured.pixels[center + 1].to_int() < 16)
  assert_true(captured.pixels[center + 2].to_int() < 16)
  let corner = (7 * 8 + 7) * 4
  assert_true(captured.pixels[corner].to_int() < 16)
  session.dispose()
}

///|
test "Metal and CPU agree on an integer-aligned flat scene" {
  let commands : Array[@core.DrawCommand] = [
    FillRect(
      @core.Rect::new(x=4.0, y=4.0, width=8.0, height=8.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0),
    ),
  ]
  let cpu_frame : Ref[@render.PixelFrame?] = Ref(None)
  let cpu = create_with_present_target(
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=16.0, height=16.0),
    ),
    SunPresentTarget::new(description="metal-cpu-parity", present=frame => {
      cpu_frame.val = Some(
        @render.PixelFrame::new(
          width=frame.width(),
          height=frame.height(),
          row_bytes=frame.row_bytes(),
          scale_factor=frame.scale_factor(),
          pixels=frame.bytes(),
        ),
      )
      true
    }),
  )
  let cpu_result = cpu.render_frame(
    @core.DrawFrame::new(
      commands~,
      damage=@core.DamageRegion::full("metal cpu parity"),
      clear_color=@core.Color::black(),
    ),
  )
  assert_true(cpu_result.presented)
  let cpu_pixels = match cpu_frame.val {
    Some(frame) => frame.pixels()
    None => fail("CPU parity reference did not present")
  }
  let metal_pixels = match
    @metal.metal_proof_pixels(
      width=16,
      height=16,
      commands~,
      clear=@core.Color::black(),
    ) {
    Some(pixels) => pixels
    None => {
      println("MoUI Metal parity skipped: no Metal device")
      return
    }
  }
  assert_eq(metal_pixels.length(), cpu_pixels.length())
  let mut max_difference = 0
  for index in 0..<metal_pixels.length() {
    let difference = (metal_pixels[index].to_int() - cpu_pixels[index].to_int()).abs()
    if difference > max_difference {
      max_difference = difference
    }
  }
  assert_true(max_difference <= 8)
  let center = (8 * 16 + 8) * 4
  assert_true(metal_pixels[center].to_int() > 240)
  assert_true(metal_pixels[center + 1].to_int() < 16)
  let corner = (15 * 16 + 15) * 4
  assert_true(metal_pixels[corner].to_int() < 16)
  cpu.dispose()
}
