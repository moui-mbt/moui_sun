// Linux AT-SPI2 host shim.
//
// This is a bounded, typed D-Bus-backed AT-SPI object adapter built on the
// system libatspi/libdbus headers. It probes the real accessibility bus,
// exports one org.a11y.atspi.Accessible object per retained engine node, maps
// roles/states/bounds/labels/values/actions from the shared engine, and emits
// org.a11y.atspi.Event.Object signals for announcements and focus requests.
// Platform-initiated DoAction/GrabFocus/SetTextContents calls queue canonical
// actions into the shared engine without mutating the portable tree.

#include "../../host_engine/native/accessibility_engine.h"

#include <glib.h>
#include <dbus/dbus.h>
#include <atspi/atspi-constants.h>
#include <atspi/atspi-misc.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MOUI_LINUX_A11Y_PATH_PREFIX "/org/a11y/atspi/accessible/moui/"
#define MOUI_LINUX_A11Y_ROOT_PATH "/org/a11y/atspi/accessible/root"

typedef struct MouiLinuxNode {
  uint8_t id[MOUI_A11Y_MAX_ID_BYTES + 1];
  int32_t id_len;
  char path[96];
  int32_t registered;
  struct MouiLinuxBridge *owner;
} MouiLinuxNode;

typedef struct MouiLinuxBridge {
  MouiA11yEngine *engine;
  DBusConnection *bus;
  char service_name[64];
  MouiLinuxNode nodes[MOUI_A11Y_MAX_NODES];
  int32_t node_count;
  char last_reason[512];
  int32_t last_status;
} MouiLinuxBridge;

static void moui_linux_write_cstr(uint8_t *out, int32_t out_bytes,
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
  out[(int32_t)length] = 0;
}

static void moui_linux_record(MouiLinuxBridge *bridge, int32_t status,
                              const char *message) {
  if (bridge == NULL) {
    return;
  }
  bridge->last_status = status;
  size_t length = strlen(message);
  if (length > sizeof(bridge->last_reason) - 1) {
    length = sizeof(bridge->last_reason) - 1;
  }
  memcpy(bridge->last_reason, message, length);
  bridge->last_reason[length] = 0;
}

static uint64_t moui_linux_hash_id(const uint8_t *id, int32_t id_len) {
  uint64_t hash = 1469598103934665603ULL;
  for (int32_t index = 0; index < id_len; index++) {
    hash ^= (uint64_t)id[index];
    hash *= 1099511628211ULL;
  }
  return hash;
}

static void moui_linux_make_path(char *destination, size_t capacity,
                                 const uint8_t *id, int32_t id_len) {
  uint64_t hash = moui_linux_hash_id(id, id_len);
  snprintf(destination, capacity, MOUI_LINUX_A11Y_PATH_PREFIX "%016llx",
           (unsigned long long)hash);
}

static int32_t moui_linux_bytes_equal(const uint8_t *left, int32_t left_len,
                                      const uint8_t *right, int32_t right_len) {
  return left_len == right_len &&
         (left_len == 0 || memcmp(left, right, (size_t)left_len) == 0);
}

static MouiLinuxNode *moui_linux_descriptor_for_id(MouiLinuxBridge *bridge,
                                                   const uint8_t *id,
                                                   int32_t id_len) {
  if (bridge == NULL || id == NULL || id_len <= 0) {
    return NULL;
  }
  for (int32_t index = 0; index < bridge->node_count; index++) {
    MouiLinuxNode *node = &bridge->nodes[index];
    if (moui_linux_bytes_equal(node->id, node->id_len, id, id_len)) {
      return node;
    }
  }
  return NULL;
}

static MouiLinuxNode *moui_linux_descriptor_for_index(MouiLinuxBridge *bridge,
                                                      int32_t node_index) {
  if (bridge == NULL || bridge->engine == NULL) {
    return NULL;
  }
  const MouiA11yNodeView *view =
      moui_a11y_core_live_node(bridge->engine, node_index);
  if (view == NULL) {
    return NULL;
  }
  return moui_linux_descriptor_for_id(bridge, view->id, view->id_len);
}

static int32_t moui_linux_append_ref(DBusMessageIter *iter,
                                     MouiLinuxBridge *bridge,
                                     const char *path) {
  DBusMessageIter ref;
  if (!dbus_message_iter_open_container(iter, DBUS_TYPE_STRUCT, NULL, &ref)) {
    return 0;
  }
  const char *bus_name =
      bridge->service_name[0] == '\0' ? "moui.sun" : bridge->service_name;
  if (!dbus_message_iter_append_basic(&ref, DBUS_TYPE_STRING, &bus_name)) {
    dbus_message_iter_abandon_container(iter, &ref);
    return 0;
  }
  const char *child_path = path;
  if (!dbus_message_iter_append_basic(&ref, DBUS_TYPE_OBJECT_PATH,
                                      &child_path)) {
    dbus_message_iter_abandon_container(iter, &ref);
    return 0;
  }
  return dbus_message_iter_close_container(iter, &ref);
}

static int32_t moui_linux_append_action_ref(DBusMessageIter *iter,
                                            const char *name,
                                            const char *description,
                                            const char *keybinding) {
  DBusMessageIter action;
  if (!dbus_message_iter_open_container(iter, DBUS_TYPE_STRUCT, NULL,
                                        &action)) {
    return 0;
  }
  if (!dbus_message_iter_append_basic(&action, DBUS_TYPE_STRING, &name) ||
      !dbus_message_iter_append_basic(&action, DBUS_TYPE_STRING,
                                      &description) ||
      !dbus_message_iter_append_basic(&action, DBUS_TYPE_STRING,
                                      &keybinding)) {
    dbus_message_iter_abandon_container(iter, &action);
    return 0;
  }
  return dbus_message_iter_close_container(iter, &action);
}

static int32_t moui_linux_message_send(DBusConnection *connection,
                                       DBusMessage *message) {
  if (connection == NULL || message == NULL) {
    return 0;
  }
  if (!dbus_connection_send(connection, message, NULL)) {
    return 0;
  }
  dbus_connection_flush(connection);
  return 1;
}

static int32_t moui_linux_enqueue_for_descriptor(MouiLinuxBridge *bridge,
                                                 MouiLinuxNode *descriptor,
                                                 int32_t action,
                                                 const uint8_t *value,
                                                 int32_t value_len,
                                                 int32_t has_value) {
  if (bridge == NULL || bridge->engine == NULL || descriptor == NULL) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  int32_t revision = moui_a11y_core_live_revision(bridge->engine);
  return moui_a11y_core_enqueue_action(
      bridge->engine, revision, descriptor->id, descriptor->id_len, action,
      value, value_len, has_value);
}

static int32_t moui_linux_value_as_text(const MouiA11yNodeView *view,
                                        char *out, size_t capacity) {
  if (view == NULL || capacity == 0) {
    return 0;
  }
  if (view->value_len > 0) {
    if (view->value_len > (int32_t)(capacity - 1)) {
      return 0;
    }
    memcpy(out, view->value, (size_t)view->value_len);
    out[view->value_len] = '\0';
    return 1;
  }
  out[0] = '\0';
  return 1;
}

static double moui_linux_value_as_double(const MouiA11yNodeView *view) {
  char text[MOUI_A11Y_MAX_VALUE_BYTES + 1];
  if (!moui_linux_value_as_text(view, text, sizeof(text)) || text[0] == '\0') {
    return 0.0;
  }
  char *end = NULL;
  double parsed = strtod(text, &end);
  return end != text ? parsed : 0.0;
}

static DBusHandlerResult moui_linux_object_message(
    DBusConnection *connection, DBusMessage *message, void *user_data) {
  MouiLinuxNode *descriptor = (MouiLinuxNode *)user_data;
  if (descriptor == NULL || dbus_message_get_type(message) !=
                                DBUS_MESSAGE_TYPE_METHOD_CALL) {
    return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
  }
  MouiLinuxBridge *bridge = descriptor->owner;
  if (bridge == NULL || bridge->engine == NULL) {
    return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
  }
  int32_t index =
      moui_a11y_core_lookup_node(bridge->engine, descriptor->id,
                                 descriptor->id_len);
  const MouiA11yNodeView *view =
      moui_a11y_core_live_node(bridge->engine, index);
  if (view == NULL) {
    return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
  }
  const char *member = dbus_message_get_member(message);
  if (member == NULL) {
    return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
  }
  DBusMessage *reply = NULL;
  DBusMessageIter iter;
  if (strcmp(member, "GetRole") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      uint32_t role = (uint32_t)moui_a11y_core_linux_role(view->role);
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_UINT32, &role);
    }
  } else if (strcmp(member, "GetName") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      const char *name = "";
      char label[MOUI_A11Y_MAX_LABEL_BYTES + 1];
      if (view->label_len > 0 &&
          view->label_len <= MOUI_A11Y_MAX_LABEL_BYTES) {
        memcpy(label, view->label, (size_t)view->label_len);
        label[view->label_len] = '\0';
        name = label;
      }
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_STRING, &name);
    }
  } else if (strcmp(member, "GetDescription") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      char description[MOUI_A11Y_MAX_DESCRIPTION_BYTES + 1];
      if (view->description_len > 0 &&
          view->description_len <= MOUI_A11Y_MAX_DESCRIPTION_BYTES) {
        memcpy(description, view->description,
               (size_t)view->description_len);
        description[view->description_len] = '\0';
      } else {
        description[0] = '\0';
      }
      const char *text = description;
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_STRING, &text);
    }
  } else if (strcmp(member, "GetChildCount") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      int32_t count = view->child_count;
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_INT32, &count);
    }
  } else if (strcmp(member, "GetChildAtIndex") == 0) {
    int32_t slot = -1;
    if (!dbus_message_iter_init(message, &iter) ||
        dbus_message_iter_get_arg_type(&iter) != DBUS_TYPE_INT32) {
      return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
    }
    dbus_message_iter_get_basic(&iter, &slot);
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      MouiLinuxNode *child = NULL;
      if (slot >= 0 && slot < view->child_count) {
        child =
            moui_linux_descriptor_for_index(bridge, view->child_indices[slot]);
      }
      dbus_message_iter_init_append(reply, &iter);
      if (child != NULL && child->registered) {
        if (!moui_linux_append_ref(&iter, bridge, child->path)) {
          dbus_message_unref(reply);
          return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
        }
      } else if (!moui_linux_append_ref(&iter, bridge,
                                        ATSPI_DBUS_PATH_NULL)) {
        dbus_message_unref(reply);
        return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
      }
    }
  } else if (strcmp(member, "GetChildren") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      DBusMessageIter children;
      dbus_message_iter_open_container(&iter, DBUS_TYPE_ARRAY, "(so)",
                                        &children);
      for (int32_t slot = 0; slot < view->child_count; slot++) {
        MouiLinuxNode *child =
            moui_linux_descriptor_for_index(bridge, view->child_indices[slot]);
        if (child != NULL && child->registered &&
            !moui_linux_append_ref(&children, bridge, child->path)) {
          dbus_message_iter_abandon_container(&iter, &children);
          dbus_message_unref(reply);
          return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
        }
      }
      dbus_message_iter_close_container(&iter, &children);
    }
  } else if (strcmp(member, "GetParent") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      MouiLinuxNode *parent =
          view->parent_index >= 0
              ? moui_linux_descriptor_for_index(bridge, view->parent_index)
              : NULL;
      if (parent != NULL && parent->registered) {
        if (!moui_linux_append_ref(&iter, bridge, parent->path)) {
          dbus_message_unref(reply);
          return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
        }
      } else if (!moui_linux_append_ref(&iter, bridge,
                                        ATSPI_DBUS_PATH_NULL)) {
        dbus_message_unref(reply);
        return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
      }
    }
  } else if (strcmp(member, "GetInterfaces") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      DBusMessageIter interfaces;
      dbus_message_iter_open_container(&iter, DBUS_TYPE_ARRAY, "s",
                                        &interfaces);
      const char *names[] = {ATSPI_DBUS_INTERFACE_ACCESSIBLE,
                            ATSPI_DBUS_INTERFACE_COMPONENT,
                            ATSPI_DBUS_INTERFACE_ACTION,
                            ATSPI_DBUS_INTERFACE_TEXT,
                            ATSPI_DBUS_INTERFACE_VALUE};
      for (size_t slot = 0; slot < sizeof(names) / sizeof(names[0]); slot++) {
        dbus_message_iter_append_basic(&interfaces, DBUS_TYPE_STRING,
                                       &names[slot]);
      }
      dbus_message_iter_close_container(&iter, &interfaces);
    }
  } else if (strcmp(member, "GetState") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      int32_t bits = moui_a11y_core_linux_state_bitset(
          view->state_flags, view->checked, view->expanded);
      uint32_t words[2] = {(uint32_t)bits, 0U};
      dbus_message_iter_init_append(reply, &iter);
      DBusMessageIter states;
      dbus_message_iter_open_container(&iter, DBUS_TYPE_ARRAY, "u", &states);
      dbus_message_iter_append_basic(&states, DBUS_TYPE_UINT32, &words[0]);
      dbus_message_iter_append_basic(&states, DBUS_TYPE_UINT32, &words[1]);
      dbus_message_iter_close_container(&iter, &states);
    }
  } else if (strcmp(member, "GetRoleDescription") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      const char *description = moui_a11y_core_role_label(view->role);
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_STRING, &description);
    }
  } else if (strcmp(member, "GetExtents") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      DBusMessageIter extents;
      dbus_message_iter_open_container(&iter, DBUS_TYPE_STRUCT, NULL,
                                        &extents);
      int32_t x = (int32_t)view->x;
      int32_t y = (int32_t)view->y;
      double width = view->width;
      double height = view->height;
      dbus_message_iter_append_basic(&extents, DBUS_TYPE_INT32, &x);
      dbus_message_iter_append_basic(&extents, DBUS_TYPE_INT32, &y);
      dbus_message_iter_append_basic(&extents, DBUS_TYPE_DOUBLE, &width);
      dbus_message_iter_append_basic(&extents, DBUS_TYPE_DOUBLE, &height);
      dbus_message_iter_close_container(&iter, &extents);
    }
  } else if (strcmp(member, "GetActions") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      DBusMessageIter actions;
      dbus_message_iter_open_container(&iter, DBUS_TYPE_ARRAY, "(sss)",
                                        &actions);
      for (int32_t action = 0; action < MOUI_A11Y_ACTION_COUNT; action++) {
        if ((view->action_mask & (1 << action)) != 0) {
          const char *name =
              moui_a11y_core_action_name(MOUI_A11Y_PLATFORM_LINUX, action);
          const char *description = moui_a11y_core_action_label(action);
          if (!moui_linux_append_action_ref(&actions, name, description, "")) {
            dbus_message_iter_abandon_container(&iter, &actions);
            dbus_message_unref(reply);
            return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
          }
        }
      }
      dbus_message_iter_close_container(&iter, &actions);
    }
  } else if (strcmp(member, "DoAction") == 0) {
    int32_t requested = -1;
    if (!dbus_message_iter_init(message, &iter) ||
        dbus_message_iter_get_arg_type(&iter) != DBUS_TYPE_INT32) {
      return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
    }
    dbus_message_iter_get_basic(&iter, &requested);
    int32_t requested_action = -1;
    int32_t ordinal = 0;
    for (int32_t action = 0; action < MOUI_A11Y_ACTION_COUNT; action++) {
      if ((view->action_mask & (1 << action)) != 0) {
        if (ordinal == requested) {
          requested_action = action;
          break;
        }
        ordinal += 1;
      }
    }
    int32_t accepted =
        requested_action >= 0 &&
        moui_linux_enqueue_for_descriptor(bridge, descriptor, requested_action,
                                          NULL, 0, 0) == MOUI_A11Y_OK;
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      dbus_bool_t value = accepted ? TRUE : FALSE;
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_BOOLEAN, &value);
    }
    moui_linux_record(
        bridge, accepted ? MOUI_A11Y_OK : MOUI_A11Y_HOST_REJECTED,
        accepted ? "AT-SPI DoAction queued in the shared engine; tree unchanged"
                 : "AT-SPI DoAction rejected because the action is unavailable");
  } else if (strcmp(member, "GrabFocus") == 0) {
    int32_t accepted =
        moui_linux_enqueue_for_descriptor(bridge, descriptor,
                                          MOUI_A11Y_ACTION_FOCUS, NULL, 0, 0) ==
        MOUI_A11Y_OK;
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      dbus_bool_t value = accepted ? TRUE : FALSE;
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_BOOLEAN, &value);
    }
    moui_linux_record(
        bridge, accepted ? MOUI_A11Y_OK : MOUI_A11Y_HOST_REJECTED,
        accepted
            ? "AT-SPI GrabFocus queued as a Focus action; OS focus not observed"
            : "AT-SPI GrabFocus rejected because Focus is unavailable");
  } else if (strcmp(member, "GetText") == 0) {
    int32_t start = 0;
    int32_t end = 0;
    if (dbus_message_iter_init(message, &iter) &&
        dbus_message_iter_get_arg_type(&iter) == DBUS_TYPE_INT32) {
      dbus_message_iter_get_basic(&iter, &start);
      dbus_message_iter_next(&iter);
      if (dbus_message_iter_get_arg_type(&iter) == DBUS_TYPE_INT32) {
        dbus_message_iter_get_basic(&iter, &end);
      }
    }
    char text[MOUI_A11Y_MAX_VALUE_BYTES + 1];
    if (!moui_linux_value_as_text(view, text, sizeof(text))) {
      return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
    }
    int32_t length = (int32_t)strlen(text);
    if (start < 0) {
      start = 0;
    }
    if (start > length) {
      start = length;
    }
    if (end <= 0 || end > length) {
      end = length;
    }
    if (end < start) {
      end = start;
    }
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      char slice[MOUI_A11Y_MAX_VALUE_BYTES + 1];
      int32_t slice_len = end - start;
      if (slice_len < 0 || slice_len > MOUI_A11Y_MAX_VALUE_BYTES) {
        slice_len = 0;
      }
      memcpy(slice, text + start, (size_t)slice_len);
      slice[slice_len] = '\0';
      dbus_message_iter_init_append(reply, &iter);
      const char *result = slice;
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_STRING, &result);
    }
  } else if (strcmp(member, "GetCharacterCount") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      int32_t count = view->value_len;
      dbus_message_iter_init_append(reply, &iter);
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_INT32, &count);
    }
  } else if (strcmp(member, "SetTextContents") == 0) {
    const char *value = NULL;
    if (!dbus_message_iter_init(message, &iter) ||
        dbus_message_iter_get_arg_type(&iter) != DBUS_TYPE_STRING) {
      return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
    }
    dbus_message_iter_get_basic(&iter, &value);
    int32_t accepted =
        value != NULL &&
        moui_linux_enqueue_for_descriptor(
            bridge, descriptor, MOUI_A11Y_ACTION_SET_VALUE,
            (const uint8_t *)value, (int32_t)strlen(value), 1) == MOUI_A11Y_OK;
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      dbus_bool_t accepted_value = accepted ? TRUE : FALSE;
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_BOOLEAN,
                                     &accepted_value);
    }
    moui_linux_record(
        bridge, accepted ? MOUI_A11Y_OK : MOUI_A11Y_HOST_REJECTED,
        accepted ? "AT-SPI EditableText.SetTextContents queued SetValue"
                 : "AT-SPI SetTextContents rejected because SetValue is unavailable");
  } else if (strcmp(member, "GetCurrentValue") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      double value = moui_linux_value_as_double(view);
      dbus_message_iter_init_append(reply, &iter);
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_DOUBLE, &value);
    }
  } else if (strcmp(member, "GetMinimumValue") == 0 ||
             strcmp(member, "GetMaximumValue") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      double value = strcmp(member, "GetMinimumValue") == 0 ? 0.0 : 100.0;
      dbus_message_iter_init_append(reply, &iter);
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_DOUBLE, &value);
    }
  } else if (strcmp(member, "SetCurrentValue") == 0) {
    double numeric = 0.0;
    if (!dbus_message_iter_init(message, &iter) ||
        dbus_message_iter_get_arg_type(&iter) != DBUS_TYPE_DOUBLE) {
      return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
    }
    dbus_message_iter_get_basic(&iter, &numeric);
    char buffer[64];
    snprintf(buffer, sizeof(buffer), "%.6g", numeric);
    int32_t accepted =
        moui_linux_enqueue_for_descriptor(
            bridge, descriptor, MOUI_A11Y_ACTION_SET_VALUE,
            (const uint8_t *)buffer, (int32_t)strlen(buffer), 1) == MOUI_A11Y_OK;
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      dbus_message_iter_init_append(reply, &iter);
      dbus_bool_t accepted_value = accepted ? TRUE : FALSE;
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_BOOLEAN,
                                     &accepted_value);
    }
    moui_linux_record(
        bridge, accepted ? MOUI_A11Y_OK : MOUI_A11Y_HOST_REJECTED,
        accepted ? "AT-SPI Value.SetCurrentValue queued SetValue"
                 : "AT-SPI SetCurrentValue rejected because SetValue is unavailable");
  } else if (strcmp(member, "GetLocalizedRoleName") == 0) {
    reply = dbus_message_new_method_return(message);
    if (reply != NULL) {
      const char *description = moui_a11y_core_role_label(view->role);
      dbus_message_iter_init_append(reply, &iter);
      dbus_message_iter_append_basic(&iter, DBUS_TYPE_STRING, &description);
    }
  } else {
    return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
  }
  if (reply == NULL) {
    return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
  }
  if (!moui_linux_message_send(connection, reply)) {
    dbus_message_unref(reply);
    moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                      "AT-SPI D-Bus method reply could not be sent");
    return DBUS_HANDLER_RESULT_NOT_YET_HANDLED;
  }
  dbus_message_unref(reply);
  return DBUS_HANDLER_RESULT_HANDLED;
}

static void moui_linux_object_unregister(DBusConnection *connection,
                                         void *user_data) {
  MouiLinuxNode *descriptor = (MouiLinuxNode *)user_data;
  if (descriptor != NULL) {
    descriptor->registered = 0;
  }
  (void)connection;
}

static const DBusObjectPathVTable kMouiLinuxNodeVTable = {
    moui_linux_object_unregister,
    moui_linux_object_message,
    NULL,
    NULL,
    NULL,
    NULL,
};

int32_t moui_linux_a11y_native_probe(uint8_t *out, int32_t out_bytes) {
  int init_status = atspi_init();
  if (init_status != 0) {
    char message[192];
    snprintf(message, sizeof(message),
             "runtime unavailable: atspi_init returned %d", init_status);
    moui_linux_write_cstr(out, out_bytes, message);
    return 2;
  }
  DBusConnection *bus = atspi_get_a11y_bus();
  if (bus == NULL || !dbus_connection_get_is_connected(bus)) {
    moui_linux_write_cstr(
        out, out_bytes,
        "runtime unavailable: AT-SPI accessibility bus is not reachable "
        "through libatspi/libdbus");
    return 2;
  }
  moui_linux_write_cstr(
      out, out_bytes,
      "AT-SPI2 accessibility bus reachable through system libatspi/libdbus; "
      "bounded object server compiled; no screen-reader or inspector "
      "observation performed");
  return 1;
}

uint64_t moui_linux_a11y_native_create(uint64_t engine_handle) {
  MouiA11yEngine *engine = (MouiA11yEngine *)(uintptr_t)engine_handle;
  if (engine == NULL) {
    return 0;
  }
  DBusConnection *bus = atspi_get_a11y_bus();
  if (bus == NULL || !dbus_connection_get_is_connected(bus)) {
    return 0;
  }
  MouiLinuxBridge *bridge =
      (MouiLinuxBridge *)calloc(1, sizeof(MouiLinuxBridge));
  if (bridge == NULL) {
    return 0;
  }
  bridge->engine = engine;
  bridge->bus = dbus_connection_ref(bus);
  const char *unique_name = dbus_bus_get_unique_name(bridge->bus);
  if (unique_name != NULL) {
    snprintf(bridge->service_name, sizeof(bridge->service_name), "%s",
             unique_name);
  }
  bridge->last_status = MOUI_A11Y_OK;
  moui_linux_record(
      bridge, MOUI_A11Y_OK,
      "Linux AT-SPI bounded D-Bus bridge ready; no screen-reader or "
      "inspector observation performed");
  return (uint64_t)(uintptr_t)bridge;
}

int32_t moui_linux_a11y_native_publish(uint64_t handle) {
  MouiLinuxBridge *bridge = (MouiLinuxBridge *)(uintptr_t)handle;
  if (bridge == NULL || bridge->engine == NULL || bridge->bus == NULL ||
      !dbus_connection_get_is_connected(bridge->bus)) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  int32_t count = moui_a11y_core_live_node_count(bridge->engine);
  if (count <= 0 || count > MOUI_A11Y_MAX_NODES) {
    moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                      "AT-SPI publish requires a bounded non-empty live tree");
    return MOUI_A11Y_HOST_REJECTED;
  }
  int32_t retained = 0;
  int32_t created = 0;
  for (int32_t index = 0; index < count; index++) {
    const MouiA11yNodeView *view =
        moui_a11y_core_live_node(bridge->engine, index);
    if (view == NULL) {
      moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                        "AT-SPI publish lost a live engine node");
      return MOUI_A11Y_HOST_REJECTED;
    }
    MouiLinuxNode *descriptor =
        moui_linux_descriptor_for_id(bridge, view->id, view->id_len);
    if (descriptor == NULL) {
      MouiLinuxNode *reusable = NULL;
      for (int32_t slot = 0; slot < bridge->node_count; slot++) {
        if (bridge->nodes[slot].id_len == 0) {
          reusable = &bridge->nodes[slot];
          break;
        }
      }
      if (reusable != NULL) {
        descriptor = reusable;
      } else if (bridge->node_count < MOUI_A11Y_MAX_NODES) {
        descriptor = &bridge->nodes[bridge->node_count];
        bridge->node_count += 1;
      } else {
        moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                          "AT-SPI bounded native node registry is full");
        return MOUI_A11Y_HOST_REJECTED;
      }
      descriptor->id_len = view->id_len;
      memcpy(descriptor->id, view->id, (size_t)view->id_len);
      descriptor->id[view->id_len] = 0;
      moui_linux_make_path(descriptor->path, sizeof(descriptor->path),
                           view->id, view->id_len);
      descriptor->owner = bridge;
      descriptor->registered = 0;
    } else {
      descriptor->owner = bridge;
    }
    int32_t was_registered = descriptor->registered;
    if (!descriptor->registered) {
      if (!dbus_connection_register_object_path(
              bridge->bus, descriptor->path, &kMouiLinuxNodeVTable,
              descriptor)) {
        moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                          "AT-SPI D-Bus object path registration failed");
        return MOUI_A11Y_HOST_REJECTED;
      }
      descriptor->registered = 1;
    }
    if (was_registered) {
      retained += 1;
    } else {
      created += 1;
    }
  }
  int32_t pruned = 0;
  for (int32_t slot = 0; slot < bridge->node_count; slot++) {
    MouiLinuxNode *descriptor = &bridge->nodes[slot];
    int32_t live = moui_a11y_core_lookup_node(bridge->engine, descriptor->id,
                                              descriptor->id_len);
    if (live < 0) {
      if (descriptor->registered) {
        dbus_connection_unregister_object_path(bridge->bus, descriptor->path);
        descriptor->registered = 0;
      }
      descriptor->id_len = 0;
      descriptor->id[0] = 0;
      pruned += 1;
    }
  }
  char message[256];
  snprintf(message, sizeof(message),
           "AT-SPI object snapshot published: created=%d retained=%d pruned=%d; "
           "no screen-reader or inspector observation performed",
           created, retained, pruned);
  moui_linux_record(bridge, MOUI_A11Y_OK, message);
  return MOUI_A11Y_OK;
}

static int32_t moui_linux_send_event_signal(MouiLinuxBridge *bridge,
                                            const char *path,
                                            const char *signal_name,
                                            const char *detail,
                                            int32_t detail1,
                                            int32_t detail2,
                                            uint32_t value_word,
                                            const char *value_text,
                                            const char *key) {
  if (bridge == NULL || bridge->bus == NULL || path == NULL ||
      signal_name == NULL) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  DBusMessage *signal = dbus_message_new_signal(
      path, ATSPI_DBUS_INTERFACE_EVENT_OBJECT, signal_name);
  if (signal == NULL) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  DBusMessageIter iter;
  dbus_message_iter_init_append(signal, &iter);
  const char *detail_text = detail == NULL ? "" : detail;
  dbus_message_iter_append_basic(&iter, DBUS_TYPE_STRING, &detail_text);
  dbus_message_iter_append_basic(&iter, DBUS_TYPE_INT32, &detail1);
  dbus_message_iter_append_basic(&iter, DBUS_TYPE_INT32, &detail2);
  DBusMessageIter variant;
  if (value_text != NULL) {
    dbus_message_iter_open_container(&iter, DBUS_TYPE_VARIANT, "s", &variant);
    const char *text = value_text;
    dbus_message_iter_append_basic(&variant, DBUS_TYPE_STRING, &text);
  } else {
    dbus_message_iter_open_container(&iter, DBUS_TYPE_VARIANT, "u", &variant);
    dbus_message_iter_append_basic(&variant, DBUS_TYPE_UINT32, &value_word);
  }
  dbus_message_iter_close_container(&iter, &variant);
  DBusMessageIter properties;
  dbus_message_iter_open_container(&iter, DBUS_TYPE_ARRAY, "{sv}",
                                    &properties);
  if (key != NULL) {
    DBusMessageIter entry;
    dbus_message_iter_open_container(&properties, DBUS_TYPE_DICT_ENTRY, NULL,
                                      &entry);
    const char *property_key = key;
    dbus_message_iter_append_basic(&entry, DBUS_TYPE_STRING, &property_key);
    DBusMessageIter property_value;
    dbus_message_iter_open_container(&entry, DBUS_TYPE_VARIANT, "u",
                                      &property_value);
    dbus_message_iter_append_basic(&property_value, DBUS_TYPE_UINT32,
                                   &value_word);
    dbus_message_iter_close_container(&entry, &property_value);
    dbus_message_iter_close_container(&properties, &entry);
  }
  dbus_message_iter_close_container(&iter, &properties);
  int sent = moui_linux_message_send(bridge->bus, signal);
  dbus_message_unref(signal);
  return sent ? MOUI_A11Y_OK : MOUI_A11Y_HOST_REJECTED;
}

int32_t moui_linux_a11y_native_announce(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len,
    int32_t has_node, const uint8_t *message, int32_t message_len,
    int32_t priority) {
  MouiLinuxBridge *bridge = (MouiLinuxBridge *)(uintptr_t)handle;
  if (bridge == NULL || bridge->engine == NULL || bridge->bus == NULL ||
      message == NULL || message_len <= 0) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  char text[MOUI_A11Y_MAX_MESSAGE_BYTES + 1];
  if (message_len > MOUI_A11Y_MAX_MESSAGE_BYTES) {
    moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                      "AT-SPI announcement message exceeds the bounded limit");
    return MOUI_A11Y_HOST_REJECTED;
  }
  memcpy(text, message, (size_t)message_len);
  text[message_len] = 0;
  const char *path = MOUI_LINUX_A11Y_ROOT_PATH;
  MouiLinuxNode *descriptor = NULL;
  if (has_node) {
    descriptor = moui_linux_descriptor_for_id(bridge, node_id, node_id_len);
    if (descriptor == NULL) {
      moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                        "AT-SPI announcement node has no retained native object");
      return MOUI_A11Y_HOST_REJECTED;
    }
    path = descriptor->path;
  }
  int32_t live_priority = moui_a11y_core_linux_live_priority(priority);
  int32_t status = moui_linux_send_event_signal(
      bridge, path, "Announcement", text, live_priority, 0,
      (uint32_t)live_priority, text, "live");
  if (status != MOUI_A11Y_OK) {
    moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                      "AT-SPI Announcement event signal could not be sent");
    return MOUI_A11Y_HOST_REJECTED;
  }
  moui_linux_record(
      bridge, MOUI_A11Y_OK,
      "AT-SPI Announcement event emitted on org.a11y.atspi.Event.Object; "
      "screen-reader delivery is not observed");
  return MOUI_A11Y_OK;
}

int32_t moui_linux_a11y_native_focus(uint64_t handle, int32_t revision,
                                     const uint8_t *node_id,
                                     int32_t node_id_len) {
  MouiLinuxBridge *bridge = (MouiLinuxBridge *)(uintptr_t)handle;
  if (bridge == NULL || bridge->engine == NULL || bridge->bus == NULL) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  if (revision != moui_a11y_core_live_revision(bridge->engine)) {
    moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                      "AT-SPI focus revision is stale at the native bridge");
    return MOUI_A11Y_HOST_REJECTED;
  }
  MouiLinuxNode *descriptor =
      moui_linux_descriptor_for_id(bridge, node_id, node_id_len);
  if (descriptor == NULL || !descriptor->registered) {
    moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                      "AT-SPI focus node has no retained native object");
    return MOUI_A11Y_HOST_REJECTED;
  }
  int32_t index =
      moui_a11y_core_lookup_node(bridge->engine, node_id, node_id_len);
  const MouiA11yNodeView *view =
      moui_a11y_core_live_node(bridge->engine, index);
  if (view == NULL) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  int32_t state_bits = moui_a11y_core_linux_state_bitset(
      view->state_flags | MOUI_A11Y_STATE_FOCUSED, view->checked,
      view->expanded);
  int32_t status = moui_linux_send_event_signal(
      bridge, descriptor->path, "StateChanged", "focused", 1, 0,
      (uint32_t)state_bits, NULL, "state");
  if (status != MOUI_A11Y_OK) {
    moui_linux_record(bridge, MOUI_A11Y_HOST_REJECTED,
                      "AT-SPI StateChanged focus event could not be sent");
    return MOUI_A11Y_HOST_REJECTED;
  }
  moui_linux_record(
      bridge, MOUI_A11Y_OK,
      "AT-SPI focus request emitted as a StateChanged event; OS keyboard "
      "focus and screen-reader observation are not certified");
  return MOUI_A11Y_OK;
}

int32_t moui_linux_a11y_native_reason(uint64_t handle, uint8_t *out,
                                      int32_t out_bytes) {
  MouiLinuxBridge *bridge = (MouiLinuxBridge *)(uintptr_t)handle;
  if (bridge == NULL) {
    moui_linux_write_cstr(out, out_bytes,
                          "Linux AT-SPI bridge handle is not attached");
    return 0;
  }
  moui_linux_write_cstr(out, out_bytes, bridge->last_reason);
  return 0;
}

int32_t moui_linux_a11y_native_sender(uint64_t handle, uint8_t *out,
                                      int32_t out_bytes) {
  MouiLinuxBridge *bridge = (MouiLinuxBridge *)(uintptr_t)handle;
  if (bridge == NULL) {
    moui_linux_write_cstr(out, out_bytes, "");
    return 1;
  }
  moui_linux_write_cstr(out, out_bytes, bridge->service_name);
  return 0;
}

int32_t moui_linux_a11y_native_node_path(uint64_t handle,
                                         const uint8_t *node_id,
                                         int32_t node_id_len, uint8_t *out,
                                         int32_t out_bytes) {
  MouiLinuxBridge *bridge = (MouiLinuxBridge *)(uintptr_t)handle;
  if (bridge == NULL) {
    moui_linux_write_cstr(out, out_bytes, "");
    return 1;
  }
  MouiLinuxNode *descriptor =
      moui_linux_descriptor_for_id(bridge, node_id, node_id_len);
  if (descriptor == NULL || !descriptor->registered) {
    moui_linux_write_cstr(out, out_bytes, "");
    return 1;
  }
  moui_linux_write_cstr(out, out_bytes, descriptor->path);
  return 0;
}

void moui_linux_a11y_native_dispose(uint64_t handle) {
  MouiLinuxBridge *bridge = (MouiLinuxBridge *)(uintptr_t)handle;
  if (bridge == NULL) {
    return;
  }
  if (bridge->bus != NULL) {
    for (int32_t slot = 0; slot < bridge->node_count; slot++) {
      if (bridge->nodes[slot].registered) {
        dbus_connection_unregister_object_path(bridge->bus,
                                               bridge->nodes[slot].path);
      }
    }
    dbus_connection_unref(bridge->bus);
  }
  free(bridge);
}
