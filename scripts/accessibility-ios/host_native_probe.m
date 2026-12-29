// Host-native runtime probe for the iOS UIKit accessibility route.
//
// Compiled only by `scripts/accessibility-ios/build-simulator.sh` on the
// macOS build host. The real shim targets the iPhone simulator SDK, so it
// cannot execute here; this stub mirrors its probe contract using only
// Foundation: it reports whether the UIAccessibilityElement class is
// present in the host runtime. On macOS the class is absent, so the probe
// honestly reports code 2 (unavailable) instead of claiming a UIKit
// runtime observation. The simulator probe binary is still compiled and
// linked in the same script as compile/link evidence.

#import <Foundation/Foundation.h>

#include <stdint.h>
#include <string.h>

static void moui_ios_probe_write_cstr(uint8_t *out, int32_t out_bytes,
                                      const char *message) {
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  if (message == NULL) {
    message = "";
  }
  size_t length = strlen(message);
  if ((int32_t)length > out_bytes - 1) {
    length = (size_t)(out_bytes - 1);
  }
  memcpy(out, message, length);
  out[length] = 0;
}

int32_t moui_ios_a11y_native_probe(uint8_t *out, int32_t out_bytes) {
  Class elementClass = NSClassFromString(@"UIAccessibilityElement");
  if (elementClass == Nil) {
    moui_ios_probe_write_cstr(
        out, out_bytes,
        "runtime unavailable: UIAccessibilityElement class is not present "
        "in the macOS host runtime; simulator probe binary is "
        "compile/link evidence only");
    return 2;
  }
  moui_ios_probe_write_cstr(
      out, out_bytes,
      "UIAccessibilityElement runtime class available in the host runtime; "
      "no VoiceOver, inspector, or screen-reader observation performed");
  return 1;
}
