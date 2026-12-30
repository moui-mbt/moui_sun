#ifndef MOUI_SUN_MACOS_ACCESSIBILITY_PROBE_EXPORTS_H
#define MOUI_SUN_MACOS_ACCESSIBILITY_PROBE_EXPORTS_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

int32_t moui_macos_a11y_native_probe(uint8_t *out, int32_t out_bytes);
uint64_t moui_macos_a11y_native_create(uint64_t engine_handle);
int32_t moui_macos_a11y_native_publish(uint64_t handle);
int32_t moui_macos_a11y_native_announce(uint64_t handle, const uint8_t *node_id,
                                        int32_t node_id_len, int32_t has_node,
                                        const uint8_t *message,
                                        int32_t message_len, int32_t priority);
int32_t moui_macos_a11y_native_focus(uint64_t handle, int32_t revision,
                                     const uint8_t *node_id,
                                     int32_t node_id_len);
int32_t moui_macos_a11y_native_reason(uint64_t handle, uint8_t *out,
                                      int32_t out_bytes);
void moui_macos_a11y_native_dispose(uint64_t handle);
uint64_t moui_macos_a11y_retained_element_handle(uint64_t handle,
                                                 const uint8_t *node_id,
                                                 int32_t node_id_len);

#ifdef __cplusplus
}
#endif

#endif
