// Portable no-op fallback for the macOS-only drag-smoke activation helper.
//
// `tests/build.mbtx` compiles native/drag_smoke_activation.m into a static
// archive on macOS and links it into this package through `link_configs`.
// Under __APPLE__ this translation unit is deliberately empty; Linux and
// Windows compile the same C ABI symbol and return 0 without claiming AppKit
// activation or emitting a macOS diagnostic.

#if !defined(__APPLE__)

#include "moonbit.h"

#include <stdint.h>

MOONBIT_FFI_EXPORT
int32_t moui_macos_drag_smoke_activate_primary_window(void) {
  return 0;
}

#endif
