///|
test "portable probe returns a typed status and never crashes" {
  let probe = @d3d12.d3d12_probe()
  match probe.status {
    @d3d12.SunD3D12Ready =>
      assert_true(@d3d12.SunD3D12DeviceReport::parse(probe.info) is Some(_))
    @d3d12.SunD3D12LoaderMissing => assert_true(probe.info.length() > 0)
    @d3d12.SunD3D12NoAdapter
    | @d3d12.SunD3D12Unsupported
    | @d3d12.SunD3D12InitFailed => ()
  }
}

///|
test "D3D12 device report parses WARP and physical adapter identities" {
  let report = match
    @d3d12.SunD3D12DeviceReport::parse(
      "warp\nMicrosoft Basic Render Driver\nvendor=0x1414 device=0x008c\n11.0",
    ) {
    Some(report) => report
    None => fail("expected a WARP report")
  }
  assert_eq(report.adapter_kind, "warp")
  assert_true(report.is_warp())
  assert_eq(report.vendor_device, "vendor=0x1414 device=0x008c")
  assert_eq(report.feature_level, "11.0")
  let hardware = match
    @d3d12.SunD3D12DeviceReport::parse(
      "hardware\nAdapter\nvendor=0x10de device=0x1234\n11.0",
    ) {
    Some(report) => report
    None => fail("expected a hardware report")
  }
  assert_true(!hardware.is_warp())
  assert_true(
    @d3d12.SunD3D12DeviceReport::parse("warp\nmissing fields") is None,
  )
}

///|
test "D3D12 status labels stay distinct" {
  assert_true(
    @d3d12.SunD3D12Status::label(@d3d12.SunD3D12LoaderMissing).contains(
      "loader",
    ),
  )
  assert_true(
    @d3d12.SunD3D12Status::label(@d3d12.SunD3D12NoAdapter).contains("adapter"),
  )
  assert_true(
    @d3d12.SunD3D12Status::label(@d3d12.SunD3D12Unsupported).contains(
      "feature level",
    ),
  )
  assert_true(
    @d3d12.SunD3D12Status::label(@d3d12.SunD3D12InitFailed).contains(
      "initialization",
    ),
  )
}

///|
test "D3D12 rejects texture, path, layer, filter, and platform overlays" {
  let supported : Array[@core.DrawCommand] = [
    Clear(@core.Color::white()),
    FillRect(
      @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0),
      @core.Color::rgba(r=1.0, g=0.0, b=0.0),
    ),
    PushClip(@core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0)),
    PopClip,
    PushTransform(@core.Transform2D::translation(dx=1.0, dy=1.0)),
    PopTransform,
    PushOpacity(0.5),
    PopOpacity,
  ]
  assert_true(@d3d12.d3d12_commands_supported(supported))
  assert_true(
    @d3d12.d3d12_frame_supported(
      @core.DrawFrame::new(
        commands=supported,
        damage=@core.DamageRegion::full("d3d12 visual subset"),
        clear_color=@core.Color::white(),
      ),
    ),
  )
  let unsupported : Array[@core.DrawCommand] = [
    PushLayer(@core.LayerSpec::new()),
  ]
  assert_true(!@d3d12.d3d12_commands_supported(unsupported))
  let placement = @core.PlatformViewPlacement::new(
    id="native-view",
    kind="web",
    frame=@core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
  )
  assert_true(
    !@d3d12.d3d12_frame_supported(
      @core.DrawFrame::new(
        commands=supported,
        platform_views=[placement],
        damage=@core.DamageRegion::full("platform view"),
      ),
    ),
  )
  assert_true(
    !@d3d12.d3d12_frame_supported(
      @core.DrawFrame::new(
        commands=supported,
        overlay_bounds=Some(
          @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        ),
        damage=@core.DamageRegion::full("overlay"),
      ),
    ),
  )
}

///|
test "D3D12 rejects strokes because only the fills are in the proven subset" {
  let rect = @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0)
  let rounded = @core.RoundedRect::new(rect~, radius=2.0)
  let brush = @core.Brush::linear_gradient(
    start=@core.Point::new(x=0.0, y=0.0),
    end=@core.Point::new(x=8.0, y=0.0),
    start_color=@core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0),
    end_color=@core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
  )
  assert_true(
    !@d3d12.d3d12_commands_supported([
      StrokeRect(rect, @core.Color::rgba(r=1.0, g=0.0, b=0.0), 2.0),
    ]),
  )
  assert_true(
    !@d3d12.d3d12_commands_supported([
      StrokeRoundedRect(rounded, @core.Color::rgba(r=1.0, g=0.0, b=0.0), 2.0),
    ]),
  )
  assert_true(
    !@d3d12.d3d12_commands_supported([
      StrokeRoundedRectBrush(rounded, brush, 2.0),
    ]),
  )
}

///|
test "D3D12 capability rows keep the public sun-raster identity" {
  let capabilities = @d3d12.sun_d3d12_feature_capabilities()
  assert_true(capabilities.length() > 0)
  for capability in capabilities {
    assert_eq(capability.provider_id, "sun-raster")
    assert_eq(capability.backend, @render.NativeDirectGpu)
  }
}

///|
test "D3D12 capability rows claim only the proven visual subset" {
  let capabilities = @d3d12.sun_d3d12_feature_capabilities()
  assert_eq(capabilities.length(), 17)
  for capability in capabilities {
    match capability.feature {
      @render.RendererFeature::Rect | RoundedRect | Gradient =>
        assert_eq(capability.status, @render.RendererFeatureStatus::Supported)
      Clip | Transform | Opacity =>
        assert_eq(capability.status, @render.RendererFeatureStatus::Partial)
      Shadow
      | Text
      | Image
      | LayerCompositing
      | BlendMode
      | FilterEffect
      | PathVector
      | ShaderEffect
      | TextShaping
      | EmojiText
      | AsyncImage =>
        assert_eq(capability.status, @render.RendererFeatureStatus::Gap)
    }
  }
}

///|
test "a non-ready D3D12 bind never creates a native context" {
  let surface = @render.HostSurface::new(
    surface_id="d3d12-bind-probe-gate",
    metrics=@core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=16.0, height=16.0),
    ),
    cpu_present=Some(
      @render.PresentTarget::new(description="test", present=_frame => true),
    ),
  )
  let result = @d3d12.SunD3D12Backend::bind_with_probe(surface, probe={
    status: @d3d12.SunD3D12LoaderMissing,
    info: "portable shim",
  })
  match result {
    Ok(_) => fail("a loader-missing probe must not bind D3D12")
    Err(message) => assert_true(message.contains("D3D12 unavailable"))
  }
}

///|
test "D3D12 fallback activates once, never retries, and disposes once" {
  let fallback = @backend.SunGpuFallback::new()
  assert_true(@backend.SunGpuFallback::should_submit_gpu(fallback))
  assert_true(@backend.SunGpuFallback::activate(fallback))
  assert_eq(@backend.SunGpuFallback::recovery_count(fallback), 1)
  assert_true(!@backend.SunGpuFallback::activate(fallback))
  assert_eq(@backend.SunGpuFallback::recovery_count(fallback), 1)
  assert_true(!@backend.SunGpuFallback::should_submit_gpu(fallback))
  assert_true(@backend.SunGpuFallback::mark_disposed(fallback))
  assert_true(!@backend.SunGpuFallback::mark_disposed(fallback))
  assert_true(@backend.SunGpuFallback::disposed(fallback))
}
