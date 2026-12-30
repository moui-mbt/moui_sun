///|
/// Synthetic slider-drag latency smoke over the Sun CPU renderer route.
///
/// The drag smoke records intervals only after MoUI reports `WindowFocused`.
/// Hosted macOS runners can leave the primary window unfocused after the first
/// presentation, so `on_ready` activates the app and makes the primary window
/// key before the smoke starts.
fn main {
  @apphost.run_app("MoUI Slider Drag Smoke", @fixture.runtime())
  .render(@render_sun.raster())
  .backend(
    @macos.entry(
      options=@macos.MacosHostAppOptions::new(
        on_ready=Some(() => {
          let keyed = macos_drag_smoke_activate_primary_window()
          println("MoUI macOS drag smoke activation: keyed=\{keyed}")
        }),
      ),
      smoke_options=@macos.MacosHostSmokeOptions::new(slider_drag_smoke=true),
    ),
  )
  .run()
}
