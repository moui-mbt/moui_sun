// Portable fallback for the Linux AT-SPI adapter package.
//
// The real AT-SPI2 shim (`native/linux_accessibility.c`) is compiled and linked
// against system libatspi/dbus by `scripts/accessibility-desktop/build.sh`.
// This fallback keeps the MoonBit package linkable on every host and reports a
// typed fallback probe without pretending an accessibility bus exists.

#include "moonbit.h"

#include <stdint.h>
#include <string.h>

#if !defined(__linux__)

static void moui_linux_a11y_write_reason(uint8_t *out, int32_t out_bytes,
                                         const char *message) {
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  size_t length = strlen(message);
  if ((int32_t)length > out_bytes - 1) {
    length = (size_t)(out_bytes - 1);
  }
  memcpy(out, message, length);
  out[length] = 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_a11y_native_probe(uint8_t *out, int32_t out_bytes) {
  moui_linux_a11y_write_reason(
      out, out_bytes,
      "portable fallback: Linux AT-SPI shim is built by scripts/accessibility-desktop/build.sh and not linked into this MoonBit package build");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_linux_a11y_native_create(uint64_t engine) {
  (void)engine;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_a11y_native_publish(uint64_t handle) {
  (void)handle;
  return 1;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_a11y_native_announce(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len,
    int32_t has_node, const uint8_t *message, int32_t message_len,
    int32_t priority) {
  (void)handle;
  (void)node_id;
  (void)node_id_len;
  (void)has_node;
  (void)message;
  (void)message_len;
  (void)priority;
  return 10;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_a11y_native_focus(uint64_t handle, int32_t revision,
                                     const uint8_t *node_id,
                                     int32_t node_id_len) {
  (void)handle;
  (void)revision;
  (void)node_id;
  (void)node_id_len;
  return 10;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_a11y_native_reason(uint64_t handle, uint8_t *out,
                                      int32_t out_bytes) {
  (void)handle;
  moui_linux_a11y_write_reason(
      out, out_bytes,
      "Linux AT-SPI shim is not linked into this MoonBit package build");
  return 0;
}

MOONBIT_FFI_EXPORT
void moui_linux_a11y_native_dispose(uint64_t handle) {
  (void)handle;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_a11y_native_sender(uint64_t handle, uint8_t *out,
                                      int32_t out_bytes) {
  (void)handle;
  moui_linux_a11y_write_reason(out, out_bytes, "");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_a11y_native_node_path(uint64_t handle,
                                         const uint8_t *node_id,
                                         int32_t node_id_len, uint8_t *out,
                                         int32_t out_bytes) {
  (void)handle;
  (void)node_id;
  (void)node_id_len;
  moui_linux_a11y_write_reason(out, out_bytes, "");
  return 0;
}

#endif
