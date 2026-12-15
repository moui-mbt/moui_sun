///|
fn backend_contract_metrics(size : Double) -> @core.SurfaceMetrics {
  @core.SurfaceMetrics::from_logical(
    size=@core.Size::new(width=size, height=size),
    scale_factor=2.0,
  )
}

///|
test "sun cpu backend satisfies the internal backend contract" {
  let presented : Ref[@render.PixelFrame?] = Ref(None)
  let target = SunPresentTarget::new(description="cpu-contract", present=frame => {
    presented.val = Some(
      @render.PixelFrame::new(
        width=frame.width(),
        height=frame.height(),
        row_bytes=frame.row_bytes(),
        scale_factor=frame.scale_factor(),
        pixels=frame.bytes(),
      ),
    )
    true
  })
  let backend = SunCpuBackend::new(backend_contract_metrics(4.0), target) catch {
    err => fail("CPU backend initialization failed: \{err.message()}")
  }
  assert_eq(
    @backend.SunBackend::sun_backend_kind(backend),
    @backend.SunBackendKind::SunCpuBackend,
  )
  let capabilities = @backend.SunBackend::sun_backend_capabilities(backend)
  assert_eq(capabilities.length(), 17)
  for capability in capabilities {
    assert_eq(capability.provider_id, "sun-raster")
  }
  let frame = @core.DrawFrame::new(
    commands=[
      Clear(@core.Color::black()),
      FillRect(
        @core.Rect::new(x=0.0, y=0.0, width=2.0, height=2.0),
        @core.Color::rgba(r=1.0, g=0.0, b=0.0),
      ),
    ],
    damage=@core.DamageRegion::full("sun cpu backend contract"),
    clear_color=@core.Color::black(),
  )
  let result = @backend.SunBackend::sun_backend_submit(backend, frame)
  assert_true(result.presented)
  let pixels = match presented.val {
    Some(frame) => {
      if frame.width() != 8 || frame.height() != 8 || frame.row_bytes() != 32 {
        fail("CPU backend presented the wrong physical frame size")
      }
      frame.pixels()
    }
    None => fail("CPU backend never presented a frame")
  }
  let center = (1 * 8 + 1) * 4
  assert_true(pixels[center].to_int() > 240)
  assert_true(pixels[center + 1].to_int() < 16)
  assert_true(pixels[center + 2].to_int() < 16)
  assert_true(pixels[center + 3].to_int() == 255)
  let corner = (7 * 8 + 7) * 4
  assert_true(pixels[corner].to_int() < 16)
  assert_true(pixels[corner + 3].to_int() == 255)
  @backend.SunBackend::sun_backend_resize(
    backend,
    @core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=4.0, height=4.0),
      scale_factor=1.0,
    ),
  )
  presented.val = None
  let resized = @backend.SunBackend::sun_backend_submit(
    backend,
    @core.DrawFrame::new(
      commands=[Clear(@core.Color::black())],
      damage=@core.DamageRegion::full("sun cpu backend resize"),
      clear_color=@core.Color::black(),
    ),
  )
  assert_true(resized.presented)
  match presented.val {
    Some(frame) => {
      assert_eq(frame.width(), 4)
      assert_eq(frame.height(), 4)
      assert_eq(frame.row_bytes(), 16)
    }
    None => fail("CPU backend did not present after resize")
  }
  match @backend.SunBackend::sun_backend_recover(backend) {
    @render.RecoverySucceeded => ()
    _ => fail("CPU backend recovery must report success")
  }
  @backend.SunBackend::sun_backend_dispose(backend)
}

///|
test "sun cpu binding rejects a host surface without a CPU presenter" {
  let surface = @render.HostSurface::new(
    metrics=@core.SurfaceMetrics::from_logical(
      size=@core.Size::new(width=4.0, height=4.0),
    ),
  )
  match bind_sun_cpu(surface, sun_image_decoder()) {
    Rejected(message) =>
      assert_true(message.contains("requires a CPU presenter"))
    Bound(_) => fail("CPU binding must not invent a presenter")
  }
}
