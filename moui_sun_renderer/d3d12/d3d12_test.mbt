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
test "D3D12 gate accepts strokes with solid and two-stop linear/radial brushes" {
  let rect = @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0)
  let rounded = @core.RoundedRect::new(rect~, radius=2.0)
  let red = @core.Color::rgba(r=1.0, g=0.0, b=0.0, a=1.0)
  let linear = @core.Brush::linear_gradient(
    start=@core.Point::new(x=0.0, y=0.0),
    end=@core.Point::new(x=8.0, y=0.0),
    start_color=red,
    end_color=@core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
  )
  let radial = @core.Brush::radial_gradient(
    center=@core.Point::new(x=4.0, y=4.0),
    radius=4.0,
    center_color=red,
    edge_color=@core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
  )
  assert_true(@d3d12.d3d12_commands_supported([StrokeRect(rect, red, 2.0)]))
  assert_true(
    @d3d12.d3d12_commands_supported([StrokeRoundedRect(rounded, red, 2.0)]),
  )
  assert_true(
    @d3d12.d3d12_commands_supported([
      StrokeRoundedRectBrush(rounded, @core.Brush::solid(red), 2.0),
    ]),
  )
  assert_true(
    @d3d12.d3d12_commands_supported([
      StrokeRoundedRectBrush(rounded, linear, 2.0),
    ]),
  )
  assert_true(
    @d3d12.d3d12_commands_supported([
      StrokeRoundedRectBrush(rounded, radial, 2.0),
    ]),
  )
}

///|
test "D3D12 gate accepts the shared rotated, skewed, and non-uniform FillRect fixture" {
  let fixtures = @proof.sun_gpu_proof_features().filter(feature => {
    feature.id == "affine_rotation_skew_rect"
  })
  assert_eq(fixtures.length(), 1)
  assert_eq(fixtures[0].probes.length(), 11)
  assert_true(@d3d12.d3d12_commands_supported(fixtures[0].commands))
}

///|
test "D3D12 gate rejects unsupported stroke brushes and unsupported commands" {
  let rect = @core.Rect::new(x=0.0, y=0.0, width=8.0, height=8.0)
  let rounded = @core.RoundedRect::new(rect~, radius=2.0)
  let stops = [
    @core.GradientStop::new(
      color=@core.Color::rgba(r=1.0, g=0.0, b=0.0),
      at=0.0,
    ),
    @core.GradientStop::new(
      color=@core.Color::rgba(r=0.0, g=0.0, b=1.0),
      at=0.5,
    ),
    @core.GradientStop::new(
      color=@core.Color::rgba(r=0.0, g=1.0, b=0.0),
      at=1.0,
    ),
  ]
  let stop_brushes = [
    @core.Brush::linear_stops(
      start=@core.Point::new(x=0.0, y=0.0),
      end=@core.Point::new(x=8.0, y=0.0),
      stops~,
    ),
    @core.Brush::radial_stops(
      center=@core.Point::new(x=4.0, y=4.0),
      radius=4.0,
      stops~,
    ),
    @core.Brush::conic(center=@core.Point::new(x=4.0, y=4.0), stops~),
  ]
  for brush in stop_brushes {
    assert_true(
      !@d3d12.d3d12_commands_supported([
        StrokeRoundedRectBrush(rounded, brush, 2.0),
      ]),
    )
  }
  let unsupported_commands : Array[Array[@core.DrawCommand]] = [
    [
      DrawText(
        @core.TextRun::new(
          text="x",
          frame=rect,
          font=@core.FontSpec::new(size=12.0),
          color=@core.Color::black(),
        ),
      ),
    ],
    [DrawImage(@core.ImageRun::new("missing.png", rect))],
    [PushRoundedClip(rounded), PopRoundedClip],
    [
      PushPathClip(
        @core.PathSpec::new(verbs=[
          @core.MoveTo(@core.Point::new(x=0.0, y=0.0)),
          @core.LineTo(@core.Point::new(x=4.0, y=0.0)),
          @core.LineTo(@core.Point::new(x=4.0, y=4.0)),
          @core.Close,
        ]),
      ),
      PopPathClip,
    ],
    [PushLayer(@core.LayerSpec::new()), PopLayer],
    [
      BeginRetainedLayer(
        @core.RetainedLayerSpec::new(
          key="d3d12-gate-layer",
          frame=rect,
          content_revision=1,
        ),
      ),
      EndRetainedLayer("d3d12-gate-layer"),
    ],
    [PushFilter(@core.FilterEffect::Blur(4.0)), PopFilter],
    [
      DrawPath(
        @core.PathSpec::new(
          verbs=[
            @core.MoveTo(@core.Point::new(x=0.0, y=0.0)),
            @core.LineTo(@core.Point::new(x=4.0, y=0.0)),
            @core.LineTo(@core.Point::new(x=4.0, y=4.0)),
            @core.Close,
          ],
          fill=Some(@core.Brush::solid(@core.Color::black())),
        ),
      ),
    ],
    [
      DrawShaderEffect(
        @core.ShaderEffectSpec::new(
          name="d3d12-gate-effect",
          frame=rect,
          uniforms=[1.0],
          fallback=@core.Brush::solid(@core.Color::transparent()),
        ),
      ),
    ],
  ]
  for commands in unsupported_commands {
    assert_true(!@d3d12.d3d12_commands_supported(commands))
  }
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
      Clip | Transform | Opacity | Image | Text | Shadow =>
        assert_eq(capability.status, @render.RendererFeatureStatus::Partial)
      LayerCompositing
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

///|
fn d3d12_wb_proof_error_label(error : @d3d12.SunD3D12ProofError) -> String {
  match error {
    @d3d12.SunD3D12ProofNotReady(status) => status.label()
    @d3d12.SunD3D12ProofUnsupportedCommands => "unsupported visual command"
    @d3d12.SunD3D12ProofInvalidSize => "invalid proof size"
    @d3d12.SunD3D12ProofDrawFailed(diagnostic) =>
      if diagnostic.is_empty() {
        "offscreen D3D12 draw failed"
      } else {
        "offscreen D3D12 draw failed: " + diagnostic
      }
  }
}

///|
fn d3d12_wb_texture_proof(
  fixture : @proof.SunGpuTextureProofFixture,
) -> Result[Bytes, @d3d12.SunD3D12ProofError] {
  @d3d12.d3d12_texture_proof_pixels(
    width=fixture.width,
    height=fixture.height,
    commands=fixture.commands,
    clear=fixture.clear,
    texture=fixture.texture,
    texture_width=fixture.texture_width,
    texture_height=fixture.texture_height,
    image_x=fixture.image_x,
    image_y=fixture.image_y,
    image_width=fixture.image_width,
    image_height=fixture.image_height,
    composite_x=fixture.composite_x,
    composite_y=fixture.composite_y,
    composite_width=fixture.composite_width,
    composite_height=fixture.composite_height,
    composite_opacity=fixture.composite_opacity,
    proof_clip=fixture.proof_clip,
  )
}

///|
test "D3D12 gate audit accepts shared fills, strokes, clip, transform, opacity, and texture fixtures" {
  for feature in @proof.sun_gpu_proof_features() {
    let supported = @d3d12.d3d12_commands_supported(feature.commands)
    assert_true(supported, msg=feature.id)
  }
  let texture = @proof.sun_gpu_texture_proof_fixture()
  assert_true(@d3d12.d3d12_commands_supported(texture.commands))
  assert_true(
    @d3d12.d3d12_commands_supported([
      StrokeRoundedRect(
        @core.RoundedRect::new(
          rect=@core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
          radius=4.0,
        ),
        @core.Color::rgba(r=0.0, g=0.0, b=1.0, a=1.0),
        2.0,
      ),
    ]),
  )
  let image : Array[@core.DrawCommand] = [
    DrawImage(
      @core.ImageRun::new(
        "missing.png",
        @core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
      ),
    ),
  ]
  assert_true(!@d3d12.d3d12_commands_supported(image))
  let rounded = @core.RoundedRect::new(
    rect=@core.Rect::new(x=0.0, y=0.0, width=16.0, height=16.0),
    radius=4.0,
  )
  let stops = [
    @core.GradientStop::new(
      color=@core.Color::rgba(r=1.0, g=0.0, b=0.0),
      at=0.0,
    ),
    @core.GradientStop::new(
      color=@core.Color::rgba(r=0.0, g=0.0, b=1.0),
      at=0.5,
    ),
    @core.GradientStop::new(
      color=@core.Color::rgba(r=0.0, g=1.0, b=0.0),
      at=1.0,
    ),
  ]
  let stop_brushes = [
    @core.Brush::linear_stops(
      start=@core.Point::new(x=0.0, y=0.0),
      end=@core.Point::new(x=16.0, y=0.0),
      stops~,
    ),
    @core.Brush::radial_stops(
      center=@core.Point::new(x=8.0, y=8.0),
      radius=8.0,
      stops~,
    ),
    @core.Brush::conic(center=@core.Point::new(x=8.0, y=8.0), stops~),
  ]
  for brush in stop_brushes {
    assert_true(
      !@d3d12.d3d12_commands_supported([FillRoundedRectBrush(rounded, brush)]),
    )
  }
}

///|
test "D3D12 shared fixtures render clip, transform, opacity, and texture deterministically when ready" {
  let probe = @d3d12.d3d12_probe()
  if probe.status != @d3d12.SunD3D12Ready {
    println(
      "SKIP: MoUI D3D12 whitebox shared proof skipped: " + probe.status.label(),
    )
    return
  }
  for feature in @proof.sun_gpu_proof_features() {
    if !@d3d12.d3d12_commands_supported(feature.commands) {
      println(
        "MoUI D3D12 whitebox feature gate-rejected-cpu-fallback: id=" +
        feature.id,
      )
      continue
    }
    let first = match
      @d3d12.d3d12_proof_pixels(
        width=feature.width,
        height=feature.height,
        commands=feature.commands,
        clear=feature.clear,
      ) {
      Ok(pixels) => pixels
      Err(error) =>
        fail(feature.id + " proof failed: " + d3d12_wb_proof_error_label(error))
    }
    let second = match
      @d3d12.d3d12_proof_pixels(
        width=feature.width,
        height=feature.height,
        commands=feature.commands,
        clear=feature.clear,
      ) {
      Ok(pixels) => pixels
      Err(error) =>
        fail(
          feature.id +
          " repeat proof failed: " +
          d3d12_wb_proof_error_label(error),
        )
    }
    let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
      first,
      feature.width,
      feature.height,
      feature.probes,
    )
    if mismatches.length() > 0 {
      fail(feature.id + " pixel probe failed: " + mismatches[0])
    }
    assert_eq(first.length(), feature.width * feature.height * 4)
    assert_eq(first.length(), second.length())
    for index in 0..<first.length() {
      assert_eq(first[index], second[index])
    }
    let first_hash = @d3d12.d3d12_fnv1a64(first)
    assert_eq(first_hash, @d3d12.d3d12_fnv1a64(second))
    let painted = @proof.sun_gpu_proof_non_clear_pixel_count(
      first,
      feature.clear,
    )
    assert_true(painted > 0, msg=feature.id)
    println(
      "MoUI D3D12 whitebox feature passed: id=" +
      feature.id +
      " fnv1a64=" +
      first_hash.to_string() +
      " non_clear=" +
      painted.to_string(),
    )
  }
  let fixture = @proof.sun_gpu_texture_proof_fixture()
  let first = match d3d12_wb_texture_proof(fixture) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("texture proof failed: " + d3d12_wb_proof_error_label(error))
  }
  let second = match d3d12_wb_texture_proof(fixture) {
    Ok(pixels) => pixels
    Err(error) =>
      fail("texture repeat proof failed: " + d3d12_wb_proof_error_label(error))
  }
  let mismatches = @proof.sun_gpu_proof_pixel_mismatches(
    first,
    fixture.width,
    fixture.height,
    fixture.probes,
  )
  if mismatches.length() > 0 {
    fail("texture pixel probe failed: " + mismatches[0])
  }
  assert_eq(first.length(), fixture.width * fixture.height * 4)
  assert_eq(first.length(), second.length())
  for index in 0..<first.length() {
    assert_eq(first[index], second[index])
  }
  let first_hash = @d3d12.d3d12_fnv1a64(first)
  assert_eq(first_hash, @d3d12.d3d12_fnv1a64(second))
  let painted = @proof.sun_gpu_proof_non_clear_pixel_count(first, fixture.clear)
  assert_true(painted > 0)
  println(
    "MoUI D3D12 whitebox texture proof passed: fnv1a64=" +
    first_hash.to_string() +
    " non_clear=" +
    painted.to_string(),
  )
}

///|
test "D3D12 texture proof rejects unsupported commands and invalid texture sizes before device work" {
  let fixture = @proof.sun_gpu_texture_proof_fixture()
  let unsupported : Array[@core.DrawCommand] = [
    DrawText(
      @core.TextRun::new(
        text="x",
        frame=@core.Rect::new(x=0.0, y=0.0, width=4.0, height=4.0),
        font=@core.FontSpec::new(size=12.0),
        color=@core.Color::black(),
      ),
    ),
  ]
  match
    @d3d12.d3d12_texture_proof_pixels(
      width=fixture.width,
      height=fixture.height,
      commands=unsupported,
      clear=fixture.clear,
      texture=fixture.texture,
      texture_width=fixture.texture_width,
      texture_height=fixture.texture_height,
    ) {
    Err(@d3d12.SunD3D12ProofUnsupportedCommands) => ()
    Err(_) => fail("text command must fail the D3D12 visual gate before draw")
    Ok(_) => fail("DrawText must not be accepted by the visual gate")
  }
  match
    @d3d12.d3d12_texture_proof_pixels(
      width=fixture.width,
      height=fixture.height,
      commands=fixture.commands,
      clear=fixture.clear,
      texture=fixture.texture,
      texture_width=fixture.texture_width,
      texture_height=0,
    ) {
    Err(@d3d12.SunD3D12ProofInvalidSize) => ()
    Err(_) => fail("empty texture must return InvalidSize")
    Ok(_) => fail("invalid texture size must not render")
  }
}
