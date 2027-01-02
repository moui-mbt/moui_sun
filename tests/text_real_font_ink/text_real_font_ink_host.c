// Host metadata for the real-font glyph-mask ink proof.
//
// This stub only reports OS and architecture. It does not inspect timing,
// hardware performance, or any display session.

#include <stddef.h>
#include <string.h>

#include "moonbit.h"

static moonbit_bytes_t text_real_font_ink_bytes_from_text(const char *text) {
  size_t length = strlen(text);
  moonbit_bytes_t bytes = moonbit_make_bytes((int32_t)length, 0);
  memcpy(bytes, text, length);
  return bytes;
}

moonbit_bytes_t moui_text_real_font_ink_host_os(void) {
#if defined(__APPLE__)
  return text_real_font_ink_bytes_from_text("macos");
#elif defined(__linux__)
  return text_real_font_ink_bytes_from_text("linux");
#elif defined(_WIN32)
  return text_real_font_ink_bytes_from_text("windows");
#else
  return text_real_font_ink_bytes_from_text("unknown");
#endif
}

moonbit_bytes_t moui_text_real_font_ink_host_arch(void) {
#if defined(__aarch64__) || defined(_M_ARM64)
  return text_real_font_ink_bytes_from_text("arm64");
#elif defined(__x86_64__) || defined(_M_X64)
  return text_real_font_ink_bytes_from_text("x86_64");
#elif defined(__i386__) || defined(_M_IX86)
  return text_real_font_ink_bytes_from_text("x86");
#else
  return text_real_font_ink_bytes_from_text("unknown");
#endif
}
