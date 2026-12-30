///|
/// Attempts to activate the macOS app and key the primary drag-smoke window,
/// installing a bounded main-thread retry monitor when it is not yet key. The
/// helper emits activation or desktop-unavailable diagnostics to stderr. On
/// non-macOS hosts the portable C fallback returns 0 without emitting output.
extern "C" fn macos_drag_smoke_activate_primary_window() -> Int32 = "moui_macos_drag_smoke_activate_primary_window"
