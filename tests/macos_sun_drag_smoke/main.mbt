///|
/// Synthetic slider-drag latency smoke over the Sun CPU renderer route.
///
/// The drag smoke records intervals only after MoUI reports `WindowFocused`.
/// Hosted macOS runners can leave the primary window unfocused after the first
/// presentation, so `on_ready` starts a bounded main-thread activation monitor.
/// The native helper emits activation or desktop-unavailable diagnostics on
/// stderr with an explicit flush so a runner timeout cannot hide them.
fn main {
  @apphost.run_app("MoUI Slider Drag Smoke", @fixture.runtime())
  .render(@render_sun.raster())
  .backend(
    @macos.entry(
      options=@macos.MacosHostAppOptions::new(
        on_ready=Some(() => ignore(macos_drag_smoke_activate_primary_window())),
      ),
      smoke_options=@macos.MacosHostSmokeOptions::new(slider_drag_smoke=true),
    ),
  )
  .run()
}
