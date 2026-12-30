// macOS test-only activation hook for the Sun drag smoke.
//
// Compiled by `tests/build.mbtx` on macOS only and linked into the drag-smoke
// executable through `link_configs`. The portable C fallback in
// `drag_smoke_activation_fallback.c` defines the same C ABI on non-macOS hosts.

#import <AppKit/AppKit.h>
#include "moonbit.h"

#include <stdint.h>

MOONBIT_FFI_EXPORT
int32_t moui_macos_drag_smoke_activate_primary_window(void) {
  if (![NSThread isMainThread]) {
    return 0;
  }
  @try {
    NSApplication *application = [NSApplication sharedApplication];
    if (application == nil) {
      return 0;
    }
    [application activateIgnoringOtherApps:YES];
    NSWindow *primary = nil;
    for (NSWindow *window in application.windows) {
      if ([window isKindOfClass:[NSPanel class]]) {
        continue;
      }
      if ([window.title isEqualToString:@"MoUI Slider Drag Smoke"]) {
        primary = window;
        break;
      }
      if (primary == nil) {
        primary = window;
      }
    }
    if (primary == nil) {
      return 0;
    }
    [primary makeKeyAndOrderFront:nil];
    return 1;
  } @catch (NSException *exception) {
    (void)exception;
    return -1;
  }
}
