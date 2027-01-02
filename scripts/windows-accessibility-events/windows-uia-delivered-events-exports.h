#ifndef MOUI_WINDOWS_UIA_DELIVERED_EVENTS_EXPORTS_H
#define MOUI_WINDOWS_UIA_DELIVERED_EVENTS_EXPORTS_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

uint64_t moui_windows_a11y_native_create(uint64_t engine_handle);
uint64_t moui_windows_a11y_native_root_provider(uint64_t handle);
uint64_t moui_windows_a11y_native_provider_for_node(uint64_t handle,
                                                    const uint8_t *node_id,
                                                    int32_t node_id_len);
int32_t moui_windows_a11y_native_publish(uint64_t handle);
int32_t moui_windows_a11y_native_attach_hwnd(uint64_t handle,
                                             uint64_t host_hwnd);
int32_t moui_windows_a11y_native_root_ref_count(uint64_t handle);
int32_t moui_windows_a11y_native_announce(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len,
    int32_t has_node, const uint8_t *message, int32_t message_len,
    int32_t priority);
int32_t moui_windows_a11y_native_focus(uint64_t handle, int32_t revision,
                                       const uint8_t *node_id,
                                       int32_t node_id_len);
int32_t moui_windows_a11y_native_reason(uint64_t handle, uint8_t *out,
                                        int32_t out_bytes);
void moui_windows_a11y_native_dispose(uint64_t handle);

#ifdef __cplusplus
}
#endif

#endif
