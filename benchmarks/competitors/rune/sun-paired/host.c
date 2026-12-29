// Minimal host metadata for the Sun CPU benchmark.
//
// Timing already comes from `moonbitlang/core/bench` (the native monotonic
// clock), so this stub only answers two questions the MoonBit side cannot:
// which OS/arch the binary is running on, and the checked-out git SHA. Both
// are metadata for the JSON report; neither participates in the measurement.

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "moonbit.h"

static moonbit_bytes_t cpu_bench_bytes_from_text(const char *text) {
  if (text == NULL) {
    return moonbit_make_bytes(0, 0);
  }
  size_t length = strlen(text);
  if (length > 255) {
    length = 255;
  }
  moonbit_bytes_t bytes = moonbit_make_bytes((int32_t)length, 0);
  memcpy(bytes, text, length);
  return bytes;
}

moonbit_bytes_t moui_rune_paired_host_os(void) {
#if defined(__APPLE__)
  return cpu_bench_bytes_from_text("macos");
#elif defined(__linux__)
  return cpu_bench_bytes_from_text("linux");
#elif defined(_WIN32)
  return cpu_bench_bytes_from_text("windows");
#else
  return cpu_bench_bytes_from_text("unknown");
#endif
}

moonbit_bytes_t moui_rune_paired_host_arch(void) {
#if defined(__aarch64__) || defined(_M_ARM64)
  return cpu_bench_bytes_from_text("arm64");
#elif defined(__x86_64__) || defined(_M_X64)
  return cpu_bench_bytes_from_text("x86_64");
#elif defined(__i386__) || defined(_M_IX86)
  return cpu_bench_bytes_from_text("x86");
#else
  return cpu_bench_bytes_from_text("unknown");
#endif
}

moonbit_bytes_t moui_rune_paired_git_sha(void) {
  char buffer[64] = { 0 };
#if defined(_WIN32)
  FILE *pipe = _popen("git rev-parse HEAD 2>nul", "r");
#else
  FILE *pipe = popen("git rev-parse HEAD 2>/dev/null", "r");
#endif
  if (pipe == NULL) {
    return cpu_bench_bytes_from_text("unknown");
  }
  if (fgets(buffer, (int)sizeof(buffer), pipe) == NULL) {
#if defined(_WIN32)
    _pclose(pipe);
#else
    pclose(pipe);
#endif
    return cpu_bench_bytes_from_text("unknown");
  }
#if defined(_WIN32)
  _pclose(pipe);
#else
  pclose(pipe);
#endif
  size_t length = strlen(buffer);
  while (length > 0 &&
         (buffer[length - 1] == '\n' || buffer[length - 1] == '\r' ||
          buffer[length - 1] == ' ')) {
    buffer[--length] = '\0';
  }
  if (length == 0) {
    return cpu_bench_bytes_from_text("unknown");
  }
  return cpu_bench_bytes_from_text(buffer);
}
