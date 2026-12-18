// Runtime host platform probe for Sun backend negotiation.
//
// `#cfg(platform="macos")` is not populated when MoonBit is built with the
// generic `--target native` value, so backend selection asks the native host
// instead. This C shim contains no graphics API: it only reports whether the
// process is running on Apple.

#include <stdint.h>

#if defined(__APPLE__)

int32_t moui_sun_host_is_macos(void) {
  return 1;
}

#else

int32_t moui_sun_host_is_macos(void) {
  return 0;
}

#endif
