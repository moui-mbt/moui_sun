#include "accessibility_engine.h"
#include "moonbit.h"

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct MouiJsonBuffer {
  char *data;
  size_t length;
  size_t capacity;
  int32_t failed;
} MouiJsonBuffer;

static void json_append(MouiJsonBuffer *buffer, const char *text, size_t length) {
  if (buffer->failed) {
    return;
  }
  size_t needed = buffer->length + length + 1;
  if (needed > buffer->capacity) {
    size_t next = buffer->capacity == 0 ? 512 : buffer->capacity;
    while (next < needed) {
      next *= 2;
    }
    char *resized = (char *)realloc(buffer->data, next);
    if (resized == NULL) {
      buffer->failed = 1;
      return;
    }
    buffer->data = resized;
    buffer->capacity = next;
  }
  memcpy(buffer->data + buffer->length, text, length);
  buffer->length += length;
  buffer->data[buffer->length] = '\0';
}

static void json_append_cstr(MouiJsonBuffer *buffer, const char *text) {
  json_append(buffer, text, strlen(text));
}

static void json_append_u8(MouiJsonBuffer *buffer, uint8_t value) {
  char encoded[2];
  encoded[0] = (char)value;
  json_append(buffer, encoded, 1);
}

static void json_append_escaped(MouiJsonBuffer *buffer,
                                const uint8_t *bytes,
                                int32_t length) {
  static const char *const hex = "0123456789ABCDEF";
  json_append_cstr(buffer, "\"");
  for (int32_t index = 0; index < length; index++) {
    uint8_t value = bytes[index];
    if (value == (uint8_t)'"') {
      json_append_cstr(buffer, "\\\"");
    } else if (value == (uint8_t)'\\') {
      json_append_cstr(buffer, "\\\\");
    } else if (value == 0x0A) {
      json_append_cstr(buffer, "\\n");
    } else if (value == 0x0D) {
      json_append_cstr(buffer, "\\r");
    } else if (value == 0x09) {
      json_append_cstr(buffer, "\\t");
    } else if (value < 0x20) {
      json_append_cstr(buffer, "\\u00");
      json_append_u8(buffer, (uint8_t)hex[value >> 4]);
      json_append_u8(buffer, (uint8_t)hex[value & 0x0F]);
    } else {
      json_append_u8(buffer, value);
    }
  }
  json_append_cstr(buffer, "\"");
}

static void json_append_int(MouiJsonBuffer *buffer, int32_t value) {
  char encoded[32];
  int written = snprintf(encoded, sizeof(encoded), "%d", value);
  if (written > 0) {
    json_append(buffer, encoded, (size_t)written);
  }
}

static moonbit_bytes_t json_to_bytes(MouiJsonBuffer *buffer) {
  if (buffer->failed || buffer->data == NULL) {
    moonbit_bytes_t empty = moonbit_make_bytes(0, 0);
    return empty;
  }
  int32_t length = (int32_t)buffer->length;
  moonbit_bytes_t bytes = moonbit_make_bytes(length, 0);
  if (bytes != NULL && length > 0) {
    memcpy(bytes, buffer->data, (size_t)length);
  }
  free(buffer->data);
  buffer->data = NULL;
  return bytes;
}

static moonbit_bytes_t string_to_bytes(const char *text) {
  size_t length = strlen(text);
  moonbit_bytes_t bytes = moonbit_make_bytes((int32_t)length, 0);
  if (bytes != NULL && length > 0) {
    memcpy(bytes, text, length);
  }
  return bytes;
}

static MouiA11yEngine *engine_from_handle(uint64_t handle) {
  return (MouiA11yEngine *)(uintptr_t)handle;
}

MOONBIT_FFI_EXPORT uint64_t moui_a11y_host_engine_create(int32_t platform) {
  MouiA11yEngine *engine = moui_a11y_core_create(platform);
  return engine == NULL ? 0 : (uint64_t)(uintptr_t)engine;
}

MOONBIT_FFI_EXPORT void moui_a11y_host_engine_dispose(uint64_t handle) {
  moui_a11y_core_dispose(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_publish_begin(
    uint64_t handle, int32_t revision, int32_t node_count) {
  return moui_a11y_core_publish_begin(engine_from_handle(handle), revision,
                                      node_count);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_publish_add_node(
    uint64_t handle,
    moonbit_bytes_t id,
    int32_t id_len,
    int32_t role,
    moonbit_bytes_t label,
    int32_t label_len,
    moonbit_bytes_t description,
    int32_t description_len,
    moonbit_bytes_t value,
    int32_t value_len,
    double x,
    double y,
    double width,
    double height,
    int32_t state_flags,
    int32_t checked,
    int32_t expanded,
    int32_t live_region,
    int32_t action_mask,
    int32_t parent_index) {
  return moui_a11y_core_publish_add_node(
      engine_from_handle(handle), (const uint8_t *)id, id_len, role,
      (const uint8_t *)label, label_len, (const uint8_t *)description,
      description_len, (const uint8_t *)value, value_len, x, y, width,
      height, state_flags, checked, expanded, live_region, action_mask,
      parent_index);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_publish_commit(uint64_t handle) {
  return moui_a11y_core_publish_commit(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_publish_rollback(
    uint64_t handle) {
  return moui_a11y_core_publish_rollback(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_discard_last_announcement(
    uint64_t handle) {
  return moui_a11y_core_discard_last_announcement(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_discard_last_focus_request(
    uint64_t handle) {
  return moui_a11y_core_discard_last_focus_request(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_discard_last_action_request(
    uint64_t handle) {
  return moui_a11y_core_discard_last_action_request(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_live_revision(uint64_t handle) {
  return moui_a11y_core_live_revision(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_publish_count(uint64_t handle) {
  return moui_a11y_core_publish_count(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_live_node_count(uint64_t handle) {
  return moui_a11y_core_live_node_count(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT const MouiA11yNodeView *
moui_a11y_host_engine_live_node_view(uint64_t handle, int32_t index) {
  return moui_a11y_core_live_node(engine_from_handle(handle), index);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_last_created(uint64_t handle) {
  return moui_a11y_core_last_created(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_last_retained(uint64_t handle) {
  return moui_a11y_core_last_retained(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_last_pruned(uint64_t handle) {
  return moui_a11y_core_last_pruned(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_last_focus_count(
    uint64_t handle) {
  return moui_a11y_core_last_focus_count(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_announcement_count(
    uint64_t handle) {
  return moui_a11y_core_announcement_count(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_focus_request_count(
    uint64_t handle) {
  return moui_a11y_core_focus_request_count(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_action_request_count(
    uint64_t handle) {
  return moui_a11y_core_action_request_count(engine_from_handle(handle));
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_reason(
    uint64_t handle) {
  return string_to_bytes(moui_a11y_core_reason(engine_from_handle(handle)));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_announce(
    uint64_t handle,
    moonbit_bytes_t node_id,
    int32_t node_id_len,
    int32_t has_node,
    moonbit_bytes_t message,
    int32_t message_len,
    int32_t priority) {
  return moui_a11y_core_announce(engine_from_handle(handle),
                                 (const uint8_t *)node_id, node_id_len,
                                 has_node, (const uint8_t *)message,
                                 message_len, priority);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_focus(
    uint64_t handle,
    int32_t revision,
    moonbit_bytes_t node_id,
    int32_t node_id_len) {
  return moui_a11y_core_focus(engine_from_handle(handle), revision,
                              (const uint8_t *)node_id, node_id_len);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_enqueue_action(
    uint64_t handle,
    int32_t revision,
    moonbit_bytes_t node_id,
    int32_t node_id_len,
    int32_t action,
    moonbit_bytes_t value,
    int32_t value_len,
    int32_t has_value) {
  return moui_a11y_core_enqueue_action(
      engine_from_handle(handle), revision, (const uint8_t *)node_id,
      node_id_len, action, (const uint8_t *)value, value_len, has_value);
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_announcements_json(
    uint64_t handle) {
  MouiA11yEngine *engine = engine_from_handle(handle);
  MouiJsonBuffer buffer = {0};
  json_append_cstr(&buffer, "[");
  if (engine != NULL) {
    int32_t count = moui_a11y_core_announcement_count(engine);
    for (int32_t index = 0; index < count; index++) {
      int32_t node_index = -1;
      const uint8_t *message = NULL;
      int32_t message_len = 0;
      int32_t priority = 0;
      if (!moui_a11y_core_announcement_at(engine, index, &node_index,
                                          &message, &message_len, &priority)) {
        continue;
      }
      if (index > 0) {
        json_append_cstr(&buffer, ",");
      }
      json_append_cstr(&buffer, "{\"nodeId\":");
      if (node_index >= 0) {
        const MouiA11yNodeView *node =
            moui_a11y_core_live_node(engine, node_index);
        if (node != NULL) {
          json_append_escaped(&buffer, node->id, node->id_len);
        } else {
          json_append_cstr(&buffer, "null");
        }
      } else {
        json_append_cstr(&buffer, "null");
      }
      json_append_cstr(&buffer, ",\"message\":");
      json_append_escaped(&buffer, message, message_len);
      json_append_cstr(&buffer, ",\"priority\":");
      const char *priority_label =
          priority == MOUI_A11Y_PRIORITY_ASSERTIVE ? "assertive" : "polite";
      json_append_escaped(&buffer, (const uint8_t *)priority_label,
                          (int32_t)strlen(priority_label));
      json_append_cstr(&buffer, "}");
    }
  }
  json_append_cstr(&buffer, "]");
  return json_to_bytes(&buffer);
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_focus_json(
    uint64_t handle) {
  MouiA11yEngine *engine = engine_from_handle(handle);
  MouiJsonBuffer buffer = {0};
  json_append_cstr(&buffer, "[");
  if (engine != NULL) {
    int32_t count = moui_a11y_core_focus_request_count(engine);
    for (int32_t index = 0; index < count; index++) {
      int32_t revision = 0;
      const uint8_t *node_id = NULL;
      int32_t node_id_len = 0;
      if (!moui_a11y_core_focus_request_at(engine, index, &revision, &node_id,
                                           &node_id_len)) {
        continue;
      }
      if (index > 0) {
        json_append_cstr(&buffer, ",");
      }
      json_append_cstr(&buffer, "{\"revision\":");
      json_append_int(&buffer, revision);
      json_append_cstr(&buffer, ",\"nodeId\":");
      json_append_escaped(&buffer, node_id, node_id_len);
      json_append_cstr(&buffer, "}");
    }
  }
  json_append_cstr(&buffer, "]");
  return json_to_bytes(&buffer);
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_actions_json(
    uint64_t handle) {
  MouiA11yEngine *engine = engine_from_handle(handle);
  MouiJsonBuffer buffer = {0};
  json_append_cstr(&buffer, "[");
  if (engine != NULL) {
    int32_t count = moui_a11y_core_action_request_count(engine);
    for (int32_t index = 0; index < count; index++) {
      int32_t revision = 0;
      const uint8_t *node_id = NULL;
      int32_t node_id_len = 0;
      int32_t action = 0;
      const uint8_t *value = NULL;
      int32_t value_len = 0;
      int32_t has_value = 0;
      if (!moui_a11y_core_action_request_at(
              engine, index, &revision, &node_id, &node_id_len, &action, &value,
              &value_len, &has_value)) {
        continue;
      }
      if (index > 0) {
        json_append_cstr(&buffer, ",");
      }
      json_append_cstr(&buffer, "{\"revision\":");
      json_append_int(&buffer, revision);
      json_append_cstr(&buffer, ",\"nodeId\":");
      json_append_escaped(&buffer, node_id, node_id_len);
      json_append_cstr(&buffer, ",\"action\":");
      const char *action_label = moui_a11y_core_action_label(action);
      json_append_escaped(&buffer, (const uint8_t *)action_label,
                          (int32_t)strlen(action_label));
      json_append_cstr(&buffer, ",\"value\":");
      if (has_value) {
        json_append_escaped(&buffer, value, value_len);
      } else {
        json_append_cstr(&buffer, "null");
      }
      json_append_cstr(&buffer, "}");
    }
  }
  json_append_cstr(&buffer, "]");
  return json_to_bytes(&buffer);
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_role_label(
    int32_t role) {
  return string_to_bytes(moui_a11y_core_role_label(role));
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_macos_role(
    int32_t role) {
  return string_to_bytes(moui_a11y_core_macos_role(role));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_windows_control_type(
    int32_t role) {
  return moui_a11y_core_windows_control_type(role);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_linux_role(int32_t role) {
  return moui_a11y_core_linux_role(role);
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_ios_trait(
    int32_t role) {
  return string_to_bytes(moui_a11y_core_ios_trait(role));
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_android_role(
    int32_t role) {
  return string_to_bytes(moui_a11y_core_android_role(role));
}

MOONBIT_FFI_EXPORT moonbit_bytes_t
moui_a11y_host_engine_harmonyos_component_type(int32_t role) {
  return string_to_bytes(moui_a11y_core_harmonyos_component_type(role));
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_action_label(
    int32_t action) {
  return string_to_bytes(moui_a11y_core_action_label(action));
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_action_name(
    int32_t platform, int32_t action) {
  return string_to_bytes(moui_a11y_core_action_name(platform, action));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_android_action_code(
    int32_t action) {
  return moui_a11y_core_android_action_code(action);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_android_action_for_code(
    int32_t code) {
  return moui_a11y_core_android_action_for_code(code);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_action_bit(int32_t action) {
  return moui_a11y_core_action_bit(action);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_windows_pattern_for_action(
    int32_t action) {
  return moui_a11y_core_windows_pattern_for_action(action);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_harmonyos_action_type(
    int32_t action) {
  return moui_a11y_core_harmonyos_action_type(action);
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_macos_priority(
    int32_t priority) {
  return string_to_bytes(moui_a11y_core_macos_priority(priority));
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_ios_notification(
    int32_t priority) {
  return string_to_bytes(moui_a11y_core_ios_notification(priority));
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_windows_notification_processing(
    int32_t priority) {
  return moui_a11y_core_windows_notification_processing(priority);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_linux_live_priority(
    int32_t priority) {
  return moui_a11y_core_linux_live_priority(priority);
}

MOONBIT_FFI_EXPORT int32_t moui_a11y_host_engine_linux_state_bitset(
    int32_t state_flags, int32_t checked, int32_t expanded) {
  return moui_a11y_core_linux_state_bitset(state_flags, checked, expanded);
}

MOONBIT_FFI_EXPORT moonbit_bytes_t moui_a11y_host_engine_platform_fallback_reason(
    int32_t platform) {
  if (platform == MOUI_A11Y_PLATFORM_MACOS) {
    return string_to_bytes("portable fallback: macOS NSAccessibility shim is "
                           "not compiled on this host");
  }
  if (platform == MOUI_A11Y_PLATFORM_WINDOWS) {
    return string_to_bytes("portable fallback: Windows UIA shim is not "
                           "compiled on this host");
  }
  if (platform == MOUI_A11Y_PLATFORM_LINUX) {
    return string_to_bytes("portable fallback: Linux AT-SPI shim is not "
                           "compiled on this host");
  }
  if (platform == MOUI_A11Y_PLATFORM_IOS) {
    return string_to_bytes("portable fallback: iOS UIKit accessibility shim "
                           "is not compiled on this host");
  }
  if (platform == MOUI_A11Y_PLATFORM_ANDROID) {
    return string_to_bytes("portable fallback: Android accessibility provider "
                           "shim is not compiled on this host");
  }
  if (platform == MOUI_A11Y_PLATFORM_HARMONYOS) {
    return string_to_bytes(
        "portable fallback: HarmonyOS ArkUI accessibility shim is not "
        "compiled on this host");
  }
  return string_to_bytes("portable fallback: unknown platform");
}
