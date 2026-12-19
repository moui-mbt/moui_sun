// Runtime host platform probe for Sun backend negotiation.
//
// `#cfg(platform="macos")` is not populated when MoonBit is built with the
// generic `--target native` value, so backend selection asks the native host
// instead. This C shim contains no graphics API: it only reports the host OS
// class (macOS, Linux, Windows, other) and keeps the older macOS-only probe for
// callers that still use it.

#include <stdint.h>

#if defined(__APPLE__)

int32_t moui_sun_host_os(void) {
  return 1;
}

int32_t moui_sun_host_is_macos(void) {
  return 1;
}

#elif defined(_WIN32)

int32_t moui_sun_host_os(void) {
  return 3;
}

int32_t moui_sun_host_is_macos(void) {
  return 0;
}

#elif defined(__ANDROID__)

int32_t moui_sun_host_os(void) {
  return 4;
}

int32_t moui_sun_host_is_macos(void) {
  return 0;
}

#elif defined(__linux__)

int32_t moui_sun_host_os(void) {
  return 2;
}

int32_t moui_sun_host_is_macos(void) {
  return 0;
}

#else

int32_t moui_sun_host_os(void) {
  return 0;
}

int32_t moui_sun_host_is_macos(void) {
  return 0;
}

#endif
