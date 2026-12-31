// Portable fallback for the HarmonyOS ArkUI accessibility adapter package.
//
// The source-only ArkUI adapter (`native/harmonyos_arkui_accessibility.cpp`)
// is compiled against the OHOS NDK sysroot, NAPI, and ArkUI accessibility
// headers by `scripts/harmonyos/build-accessibility.sh`. This fallback keeps
// the MoonBit package linkable on every host and reports typed unavailable
// results without pretending an ArkUI runtime exists.

#include "moonbit.h"

#include <stdint.h>
#include <string.h>

#if !defined(__OHOS__) && !defined(MOUI_HARMONYOS_ARKUI_PROVIDER_BUILD)

static void moui_harmonyos_a11y_write_reason(uint8_t *out, int32_t out_bytes,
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
int32_t moui_harmonyos_a11y_native_probe(uint8_t *out, int32_t out_bytes) {
  moui_harmonyos_a11y_write_reason(
      out, out_bytes,
      "portable fallback: HarmonyOS ArkUI accessibility adapter is source-only "
      "and is not compiled or linked into this MoonBit package build; no "
      "ArkUI runtime is observed");
  return 0;
}

MOONBIT_FFI_EXPORT
uint64_t moui_harmonyos_a11y_native_create(uint64_t engine) {
  (void)engine;
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_a11y_native_publish(uint64_t handle) {
  (void)handle;
  return 10;
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_a11y_native_attach_container(uint64_t handle,
                                                    uint64_t view_handle) {
  (void)handle;
  (void)view_handle;
  return 10;
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_a11y_native_announce(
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
int32_t moui_harmonyos_a11y_native_focus(uint64_t handle, int32_t revision,
                                         const uint8_t *node_id,
                                         int32_t node_id_len) {
  (void)handle;
  (void)revision;
  (void)node_id;
  (void)node_id_len;
  return 10;
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_a11y_native_action(
    uint64_t handle, int32_t revision, const uint8_t *node_id,
    int32_t node_id_len, int32_t action, const uint8_t *value,
    int32_t value_len, int32_t has_value) {
  (void)handle;
  (void)revision;
  (void)node_id;
  (void)node_id_len;
  (void)action;
  (void)value;
  (void)value_len;
  (void)has_value;
  return 10;
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_a11y_native_reason(uint64_t handle, uint8_t *out,
                                          int32_t out_bytes) {
  (void)handle;
  moui_harmonyos_a11y_write_reason(
      out, out_bytes,
      "HarmonyOS ArkUI accessibility adapter is source-only and not linked "
      "into this MoonBit package build");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_a11y_native_observe(uint64_t handle,
                                           uint64_t view_handle, uint8_t *out,
                                           int32_t out_bytes) {
  (void)handle;
  (void)view_handle;
  moui_harmonyos_a11y_write_reason(
      out, out_bytes,
      "runtime unavailable: ArkUI accessibility runtime observation is not "
      "linked into this MoonBit package build");
  return 2;
}

MOONBIT_FFI_EXPORT
int32_t moui_harmonyos_a11y_native_cleanup_state(uint64_t handle,
                                                 uint64_t view_handle,
                                                 uint8_t *out,
                                                 int32_t out_bytes) {
  (void)handle;
  (void)view_handle;
  moui_harmonyos_a11y_write_reason(
      out, out_bytes,
      "ArkUI cleanup state unavailable: accessibility runtime adapter is not "
      "linked into this MoonBit package build");
  return 2;
}

MOONBIT_FFI_EXPORT
void moui_harmonyos_a11y_native_dispose(uint64_t handle) {
  (void)handle;
}

#endif
