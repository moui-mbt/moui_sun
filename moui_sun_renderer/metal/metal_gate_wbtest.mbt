///|
/// Pure frame-gate tests. The gate is a command walk over `DrawFrame`, so it
/// runs on any host — no Metal device is needed, and none of these tests call
/// `metal_test_skip_without_device`.
fn metal_gate_frame(commands : Array[@core.DrawCommand]) -> @core.DrawFrame {
  @core.DrawFrame::new(
    commands~,
    damage=@core.DamageRegion::full("metal gate"),
    clear_color=@core.Color::white(),
  )
}

///|
fn metal_gate_effect(name : String) -> @core.DrawCommand {
  @core.DrawShaderEffect(
    @core.ShaderEffectSpec::new(
      name~,
      frame=@core.Rect::new(x=2.0, y=2.0, width=8.0, height=8.0),
      uniforms=[2.0],
      fallback=@core.Brush::solid(@core.Color::rgba(r=1.0, g=0.0, b=0.0)),
    ),
  )
}

///|
test "metal gate accepts the four builtin shader effects" {
  for name in @render_common.builtin_shader_names() {
    assert_true(
      metal_frame_supported(metal_gate_frame([metal_gate_effect(name)])),
      msg="builtin effect \{name} must stay on the GPU",
    )
    assert_true(
      metal_commands_supported([metal_gate_effect(name)]),
      msg="builtin effect \{name} must stay on the GPU",
    )
  }
  assert_true(
    metal_frame_supported(
      metal_gate_frame([
        @core.Clear(@core.Color::white()),
        @core.FillRect(
          @core.Rect::new(x=1.0, y=1.0, width=4.0, height=4.0),
          @core.Color::black(),
        ),
      ]),
    ),
  )
  assert_true(metal_frame_supported(metal_gate_frame([])))
}

///|
test "metal gate rejects a backdrop-blur effect, alone or beside a builtin" {
  assert_true(
    !metal_frame_supported(
      metal_gate_frame([metal_gate_effect("backdrop-blur")]),
    ),
  )
  assert_true(!metal_commands_supported([metal_gate_effect("backdrop-blur")]))
  // One gated effect rejects the whole frame: the hybrid route must not submit
  // a frame that mixes a CPU-only material with GPU-drawn commands.
  assert_true(
    !metal_frame_supported(
      metal_gate_frame([
        metal_gate_effect("checker"),
        metal_gate_effect("backdrop-blur"),
      ]),
    ),
  )
  // The gate is an exact name match, not a prefix or family match.
  assert_true(
    metal_frame_supported(
      metal_gate_frame([metal_gate_effect("backdrop-blur-debug")]),
    ),
  )
  assert_true(
    metal_frame_supported(
      metal_gate_frame([metal_gate_effect("Backdrop-Blur")]),
    ),
  )
}

///|
test "metal gate accepts unknown effect names and keeps their fallback-brush report" {
  assert_true(
    metal_frame_supported(metal_gate_frame([metal_gate_effect("glow")])),
  )
  assert_true(metal_commands_supported([metal_gate_effect("glow")]))
  // Unknown names stay GPU-side: they paint the fallback brush and are counted,
  // exactly as the geometry walk already does. The gate must not move them.
  let report = metal_frame_report(
    commands=[metal_gate_effect("glow")],
    width=16.0,
    height=16.0,
  )
  assert_eq(report.items, 1)
  assert_eq(report.shader_effects_fallback_painted, 1)
  // A gated backdrop-blur frame, if it ever reached the geometry walk, would
  // also count as a fallback paint — the gate is what keeps it off the GPU.
  let gated_report = metal_frame_report(
    commands=[metal_gate_effect("backdrop-blur")],
    width=16.0,
    height=16.0,
  )
  assert_eq(gated_report.shader_effects_fallback_painted, 1)
}
