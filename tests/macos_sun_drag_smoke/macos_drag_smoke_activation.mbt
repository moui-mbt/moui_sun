///|
/// Activates the macOS app and keys the primary drag-smoke window before the
/// smoke starts. On non-macOS hosts the portable C fallback returns 0.
extern "C" fn macos_drag_smoke_activate_primary_window() -> Int32 = "moui_macos_drag_smoke_activate_primary_window"
