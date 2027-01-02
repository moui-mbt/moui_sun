// SOURCE-ONLY HarmonyOS ArkUI accessibility adapter.
//
// This translation unit is compiled only by
// `scripts/harmonyos/build-accessibility.sh` when OHOS NDK sysroot, NAPI, and
// ArkUI accessibility headers are available for API level 18. No OHOS build,
// ArkUI provider runtime, TalkBack/screen-reader delivery, physical-device L3,
// or HarmonyOS parity is claimed by compiling this file.
//
// Source-only assumptions that remain unverified until an OHOS build and a
// device/emulator runtime proof exist:
// - canonical role tokens passed to SetComponentType are semantic adapter
//   tokens; real ArkUI component-name acceptance is unverified;
// - deterministic pre-order node indices are mapped to positive element IDs
//   (index + 1), while provider callbacks receive int64 element IDs;
// - only CLICK (Press), GAIN_ACCESSIBILITY_FOCUS (Focus), and SCROLL_FORWARD
//   (Scroll) are advertised/executed. Toggle, SetValue, Increment, Decrement,
//   ShowMenu, and Dismiss fail closed, because their ArkUI argument/action
//   contracts are not established here;
// - announcements and focus requests are posted asynchronously as attempts
//   only and are never claimed delivered;
// - findFocusedAccessibilityNode only resolves accessibility focus; input
//   focus is not tracked by the shared engine and that query fails closed;
// - cursor position and clearing accessibility focus are not mutable in the
//   shared engine, so those provider callbacks fail closed rather than
//   fabricating runtime state.

#include <native_interface_accessibility.h>
#include <native_interface_xcomponent.h>

#include "accessibility_engine.h"

#include <stdint.h>
#include <stdio.h>
#include <string.h>

// The gathered public API implementation exposes these element/event entry
// points even where some SDK header revisions omit the declarations. These
// source-only prototypes match the gathered API contract.
extern "C" ArkUI_AccessibilityElementInfo *OH_ArkUI_CreateAccessibilityElementInfo(
    void);
extern "C" void OH_ArkUI_DestoryAccessibilityElementInfo(
    ArkUI_AccessibilityElementInfo *elementInfo);
extern "C" ArkUI_AccessibilityEventInfo *OH_ArkUI_CreateAccessibilityEventInfo(
    void);
extern "C" void OH_ArkUI_DestoryAccessibilityEventInfo(
    ArkUI_AccessibilityEventInfo *eventInfo);
extern "C" int32_t OH_ArkUI_AccessibilityEventSetEventType(
    ArkUI_AccessibilityEventInfo *eventInfo,
    ArkUI_AccessibilityEventType eventType);
extern "C" int32_t
OH_ArkUI_AccessibilityEventSetTextAnnouncedForAccessibility(
    ArkUI_AccessibilityEventInfo *eventInfo,
    const char *textAnnouncedForAccessibility);
extern "C" int32_t OH_ArkUI_AccessibilityEventSetRequestFocusId(
    ArkUI_AccessibilityEventInfo *eventInfo, int32_t requestFocusId);
extern "C" int32_t OH_ArkUI_AccessibilityEventSetElementInfo(
    ArkUI_AccessibilityEventInfo *eventInfo,
    ArkUI_AccessibilityElementInfo *elementInfo);

// Shared host-engine FFI exports used by the adapter. The adapter receives
// opaque numeric handles and never exposes pointer addresses to MoonBit.
extern "C" const MouiA11yNodeView *moui_a11y_host_engine_live_node_view(
    uint64_t handle, int32_t index);
extern "C" int32_t moui_a11y_host_engine_live_revision(uint64_t handle);
extern "C" int32_t moui_a11y_host_engine_focus(
    uint64_t handle, int32_t revision, const uint8_t *node_id,
    int32_t node_id_len);
extern "C" int32_t moui_a11y_host_engine_enqueue_action(
    uint64_t handle, int32_t revision, const uint8_t *node_id,
    int32_t node_id_len, int32_t action, const uint8_t *value,
    int32_t value_len, int32_t has_value);

namespace {

constexpr int32_t kMaxBridges = 16;
constexpr int32_t kMaxContainers = 16;
constexpr int32_t kResultSuccess = 0;
constexpr int32_t kResultFailed = -1;
constexpr int32_t kResultBadParameter = -2;
constexpr int32_t kHostRejected = 10;
constexpr int32_t kMaxIdBytes = 256;

struct ContainerRegistration {
  uint64_t view_handle;
  OH_NativeXComponent *component;
  bool active;
};

struct BridgeState {
  uint64_t handle;
  uint64_t engine_handle;
  uint64_t container_handle;
  ArkUI_AccessibilityProvider *provider;
  ArkUI_AccessibilityProviderCallbacksWithInstance callbacks;
  char instance_id[64];
  char reason[256];
  int32_t live_revision;
  int32_t node_count;
  int32_t focus_attempts;
  int32_t announcement_posts;
  int32_t callbacks_failed;
  int32_t retained_elements;
  int32_t retained_events;
  bool active;
  bool provider_attached;
  bool runtime_observed;
};

static BridgeState g_bridges[kMaxBridges];
static ContainerRegistration g_containers[kMaxContainers];
static uint64_t g_next_handle = 1;
static int32_t g_last_announcement_post_error = 0;
static int32_t g_last_focus_post_error = 0;

static void set_bridge_reason(BridgeState *bridge, const char *message) {
  if (bridge == nullptr) {
    return;
  }
  size_t length = strlen(message);
  if (length > sizeof(bridge->reason) - 1) {
    length = sizeof(bridge->reason) - 1;
  }
  memcpy(bridge->reason, message, length);
  bridge->reason[length] = 0;
}

static void write_reason(uint8_t *out, int32_t out_bytes,
                         const char *message) {
  if (out == nullptr || out_bytes <= 0) {
    return;
  }
  size_t length = strlen(message);
  if ((int32_t)length > out_bytes - 1) {
    length = (size_t)(out_bytes - 1);
  }
  memcpy(out, message, length);
  out[length] = 0;
}

static void write_json(uint8_t *out, int32_t out_bytes, const char *json) {
  write_reason(out, out_bytes, json);
}

static BridgeState *bridge_from_handle(uint64_t handle) {
  for (BridgeState &bridge : g_bridges) {
    if (bridge.active && bridge.handle == handle) {
      return &bridge;
    }
  }
  return nullptr;
}

static BridgeState *bridge_from_instance(const char *instance_id) {
  if (instance_id == nullptr) {
    return nullptr;
  }
  for (BridgeState &bridge : g_bridges) {
    if (bridge.active && strcmp(bridge.instance_id, instance_id) == 0) {
      return &bridge;
    }
  }
  return nullptr;
}

static ContainerRegistration *container_from_view(uint64_t view_handle) {
  for (ContainerRegistration &registration : g_containers) {
    if (registration.active &&
        registration.view_handle == view_handle) {
      return &registration;
    }
  }
  return nullptr;
}

static void detach_container(BridgeState *bridge) {
  if (bridge == nullptr) {
    return;
  }
  ContainerRegistration *registration =
      container_from_view(bridge->container_handle);
  if (registration != nullptr) {
    registration->active = false;
    registration->component = nullptr;
    registration->view_handle = 0;
  }
  bridge->container_handle = 0;
  bridge->provider = nullptr;
  bridge->provider_attached = false;
}

static const MouiA11yNodeView *node_at(BridgeState *bridge, int32_t index) {
  if (bridge == nullptr || bridge->engine_handle == 0 ||
      index < 0 || index >= bridge->node_count) {
    return nullptr;
  }
  return moui_a11y_host_engine_live_node_view(bridge->engine_handle, index);
}

static int32_t node_index_from_element_id(BridgeState *bridge,
                                          int64_t element_id) {
  if (bridge == nullptr || element_id <= 0 ||
      element_id > bridge->node_count) {
    return -1;
  }
  return (int32_t)(element_id - 1);
}

static const char *component_type_for_role(int32_t role) {
  return moui_a11y_core_harmonyos_component_type(role);
}

static const char *action_name_for_canonical(int32_t action) {
  return moui_a11y_core_action_name(MOUI_A11Y_PLATFORM_HARMONYOS, action);
}

static int32_t canonical_action_for_arkui(
    ArkUI_Accessibility_ActionType action) {
  switch (action) {
    case ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_CLICK:
      return MOUI_A11Y_ACTION_PRESS;
    case ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_GAIN_ACCESSIBILITY_FOCUS:
      return MOUI_A11Y_ACTION_FOCUS;
    case ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_SCROLL_FORWARD:
      return MOUI_A11Y_ACTION_SCROLL;
    default:
      return -1;
  }
}

static ArkUI_Accessibility_ActionType arkui_action_for_canonical(
    int32_t action) {
  switch (action) {
    case MOUI_A11Y_ACTION_PRESS:
      return ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_CLICK;
    case MOUI_A11Y_ACTION_FOCUS:
      return ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_GAIN_ACCESSIBILITY_FOCUS;
    case MOUI_A11Y_ACTION_SCROLL:
      return ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_SCROLL_FORWARD;
    default:
      return ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_INVALID;
  }
}

static bool set_text_if_present(int32_t (*setter)(ArkUI_AccessibilityElementInfo*,
                                                   const char*),
                                ArkUI_AccessibilityElementInfo *element,
                                const uint8_t *text, int32_t length) {
  if (length <= 0) {
    return true;
  }
  return setter(element, reinterpret_cast<const char *>(text)) ==
         kResultSuccess;
}

static bool populate_element(BridgeState *bridge, int32_t index,
                             ArkUI_AccessibilityElementInfo *element) {
  const MouiA11yNodeView *node = node_at(bridge, index);
  if (node == nullptr || element == nullptr) {
    return false;
  }
  const int32_t element_id = index + 1;
  const int32_t parent_id =
      node->parent_index >= 0 ? node->parent_index + 1 : 0;
  if (OH_ArkUI_AccessibilityElementInfoSetElementId(element, element_id) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetParentId(element, parent_id) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetComponentType(
          element, component_type_for_role(node->role)) != kResultSuccess) {
    set_bridge_reason(bridge,
                      "ArkUI element ID/parent/component mapping was rejected");
    return false;
  }
  const uint8_t *contents =
      node->value_len > 0 ? node->value : node->label;
  const int32_t contents_len =
      node->value_len > 0 ? node->value_len : node->label_len;
  if (!set_text_if_present(OH_ArkUI_AccessibilityElementInfoSetContents,
                           element, contents, contents_len) ||
      !set_text_if_present(
          OH_ArkUI_AccessibilityElementInfoSetAccessibilityText, element,
          node->label, node->label_len) ||
      !set_text_if_present(OH_ArkUI_AccessibilityElementInfoSetHintText,
                           element, node->description,
                           node->description_len) ||
      !set_text_if_present(
          OH_ArkUI_AccessibilityElementInfoSetAccessibilityDescription,
          element, node->description, node->description_len)) {
    set_bridge_reason(bridge,
                      "ArkUI label/value/description mapping was rejected");
    return false;
  }
  if (node->child_count > 0) {
    int64_t child_ids[MOUI_A11Y_MAX_CHILDREN] = {0};
    for (int32_t child = 0; child < node->child_count; child++) {
      child_ids[child] = (int64_t)node->child_indices[child] + 1;
    }
    if (OH_ArkUI_AccessibilityElementInfoSetChildNodeIds(
            element, node->child_count, child_ids) != kResultSuccess) {
      set_bridge_reason(bridge, "ArkUI child/order mapping was rejected");
      return false;
    }
  }
  ArkUI_AccessibleAction actions[MOUI_A11Y_ACTION_COUNT];
  int32_t action_count = 0;
  for (int32_t action = 0; action < MOUI_A11Y_ACTION_COUNT; action++) {
    if ((node->action_mask & (1 << action)) == 0) {
      continue;
    }
    const ArkUI_Accessibility_ActionType mapped =
        arkui_action_for_canonical(action);
    if (mapped == ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_INVALID) {
      continue;
    }
    actions[action_count].actionType = mapped;
    actions[action_count].description = action_name_for_canonical(action);
    action_count += 1;
  }
  if (action_count > 0 &&
      OH_ArkUI_AccessibilityElementInfoSetOperationActions(
          element, action_count, actions) != kResultSuccess) {
    set_bridge_reason(bridge, "ArkUI provider action mapping was rejected");
    return false;
  }
  ArkUI_AccessibleRect rect = {
      (int32_t)node->x, (int32_t)node->y,
      (int32_t)(node->x + node->width),
      (int32_t)(node->y + node->height)};
  if (OH_ArkUI_AccessibilityElementInfoSetScreenRect(element, &rect) !=
      kResultSuccess) {
    set_bridge_reason(bridge, "ArkUI bounds mapping was rejected");
    return false;
  }
  const bool checkable = node->checked != MOUI_A11Y_TRISTATE_NONE;
  const bool checked = node->checked == MOUI_A11Y_TRISTATE_TRUE;
  const bool enabled =
      (node->state_flags & MOUI_A11Y_STATE_ENABLED) != 0;
  const bool visible =
      (node->state_flags & MOUI_A11Y_STATE_VISIBLE) != 0;
  const bool focused =
      (node->state_flags & MOUI_A11Y_STATE_FOCUSED) != 0;
  const bool selected =
      (node->state_flags & MOUI_A11Y_STATE_SELECTED) != 0;
  const bool focusable =
      (node->action_mask & (1 << MOUI_A11Y_ACTION_FOCUS)) != 0;
  const bool clickable =
      (node->action_mask & (1 << MOUI_A11Y_ACTION_PRESS)) != 0;
  const bool scrollable =
      (node->action_mask & (1 << MOUI_A11Y_ACTION_SCROLL)) != 0;
  const bool editable = node->role == MOUI_A11Y_ROLE_TEXT_FIELD;
  const bool group = node->role == MOUI_A11Y_ROLE_GROUP;
  if (OH_ArkUI_AccessibilityElementInfoSetCheckable(element, checkable) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetChecked(element, checked) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetEnabled(element, enabled) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetVisible(element, visible) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetFocused(element, focused) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetAccessibilityFocused(
          element, focused) != kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetSelected(element, selected) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetFocusable(element, focusable) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetClickable(element, clickable) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetScrollable(element, scrollable) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetEditable(element, editable) !=
          kResultSuccess ||
      OH_ArkUI_AccessibilityElementInfoSetAccessibilityGroup(
          element, group) != kResultSuccess) {
    set_bridge_reason(bridge, "ArkUI state mapping was rejected");
    return false;
  }
  return true;
}

static int32_t add_element_info(BridgeState *bridge, int32_t index,
                                ArkUI_AccessibilityElementInfoList *list) {
  if (bridge == nullptr || list == nullptr || node_at(bridge, index) ==
      nullptr) {
    return kResultBadParameter;
  }
  ArkUI_AccessibilityElementInfo *element =
      OH_ArkUI_AddAndGetAccessibilityElementInfo(list);
  if (element == nullptr) {
    set_bridge_reason(bridge,
                      "ArkUI element list allocation failed");
    return kResultFailed;
  }
  return populate_element(bridge, index, element) ? kResultSuccess
                                                 : kResultFailed;
}

static void add_subtree(BridgeState *bridge, int32_t index,
                        ArkUI_AccessibilityElementInfoList *list,
                        int32_t depth, int32_t *first_error) {
  if (depth > MOUI_A11Y_MAX_DEPTH || *first_error != kResultSuccess) {
    return;
  }
  const MouiA11yNodeView *node = node_at(bridge, index);
  if (node == nullptr) {
    *first_error = kResultBadParameter;
    return;
  }
  const int32_t status = add_element_info(bridge, index, list);
  if (status != kResultSuccess) {
    *first_error = status;
    return;
  }
  for (int32_t child = 0; child < node->child_count; child++) {
    add_subtree(bridge, node->child_indices[child], list, depth + 1,
                first_error);
  }
}

static int32_t find_node_by_id(BridgeState *bridge, const uint8_t *node_id,
                               int32_t node_id_len) {
  if (bridge == nullptr || node_id == nullptr || node_id_len <= 0 ||
      node_id_len > kMaxIdBytes) {
    return -1;
  }
  for (int32_t index = 0; index < bridge->node_count; index++) {
    const MouiA11yNodeView *node = node_at(bridge, index);
    if (node == nullptr) {
      return -1;
    }
    if (node->id_len == node_id_len &&
        memcmp(node->id, node_id, (size_t)node_id_len) == 0) {
      return index;
    }
  }
  return -1;
}

static int32_t cb_find_infos_by_id(
    const char *instance_id, int64_t element_id,
    ArkUI_AccessibilitySearchMode mode, int32_t request_id,
    ArkUI_AccessibilityElementInfoList *element_list) {
  (void)request_id;
  BridgeState *bridge = bridge_from_instance(instance_id);
  if (bridge == nullptr || element_list == nullptr) {
    return kResultBadParameter;
  }
  const int32_t index = node_index_from_element_id(bridge, element_id);
  if (index < 0) {
    return kResultBadParameter;
  }
  const MouiA11yNodeView *node = node_at(bridge, index);
  if (node == nullptr) {
    return kResultBadParameter;
  }
  const int32_t status = add_element_info(bridge, index, element_list);
  if (status != kResultSuccess) {
    return status;
  }
  if ((mode &
       ARKUI_ACCESSIBILITY_NATIVE_SEARCH_MODE_PREFETCH_RECURSIVE_CHILDREN) !=
      0) {
    int32_t child_error = kResultSuccess;
    for (int32_t child = 0; child < node->child_count; child++) {
      add_subtree(bridge, node->child_indices[child], element_list, 1,
                  &child_error);
    }
    if (child_error != kResultSuccess) {
      return child_error;
    }
  } else if ((mode &
              ARKUI_ACCESSIBILITY_NATIVE_SEARCH_MODE_PREFETCH_CHILDREN) != 0) {
    for (int32_t child = 0; child < node->child_count; child++) {
      const int32_t child_status =
          add_element_info(bridge, node->child_indices[child], element_list);
      if (child_status != kResultSuccess) {
        return child_status;
      }
    }
  }
  // Parent/sibling prefetch flags are source-only and intentionally not
  // fabricated; current/children mapping is the bounded supported subset.
  return kResultSuccess;
}

static int32_t cb_find_infos_by_text(
    const char *instance_id, int64_t element_id, const char *text,
    int32_t request_id, ArkUI_AccessibilityElementInfoList *element_list) {
  (void)element_id;
  (void)request_id;
  BridgeState *bridge = bridge_from_instance(instance_id);
  if (bridge == nullptr || text == nullptr || element_list == nullptr) {
    return kResultBadParameter;
  }
  for (int32_t index = 0; index < bridge->node_count; index++) {
    const MouiA11yNodeView *node = node_at(bridge, index);
    if (node == nullptr) {
      continue;
    }
    const char *label = reinterpret_cast<const char *>(node->label);
    const char *value = reinterpret_cast<const char *>(node->value);
    const char *description =
        reinterpret_cast<const char *>(node->description);
    if (strstr(label, text) != nullptr ||
        strstr(value, text) != nullptr ||
        strstr(description, text) != nullptr) {
      const int32_t status = add_element_info(bridge, index, element_list);
      if (status != kResultSuccess) {
        return status;
      }
    }
  }
  return kResultSuccess;
}

static int32_t cb_find_focused(
    const char *instance_id, int64_t element_id,
    ArkUI_AccessibilityFocusType focus_type, int32_t request_id,
    ArkUI_AccessibilityElementInfo *element_info) {
  (void)element_id;
  (void)request_id;
  BridgeState *bridge = bridge_from_instance(instance_id);
  if (bridge == nullptr || element_info == nullptr ||
      focus_type == ARKUI_ACCESSIBILITY_NATIVE_FOCUS_TYPE_INVALID) {
    return kResultBadParameter;
  }
  if (focus_type !=
      ARKUI_ACCESSIBILITY_NATIVE_FOCUS_TYPE_ACCESSIBILITY) {
    set_bridge_reason(
        bridge,
        "input focus is not tracked by the shared engine; source-only "
        "focused-node query fails closed");
    return kResultFailed;
  }
  for (int32_t index = 0; index < bridge->node_count; index++) {
    const MouiA11yNodeView *node = node_at(bridge, index);
    if (node != nullptr &&
        (node->state_flags & MOUI_A11Y_STATE_FOCUSED) != 0) {
      return populate_element(bridge, index, element_info)
                 ? kResultSuccess
                 : kResultFailed;
    }
  }
  return kResultFailed;
}

static bool is_focusable(const MouiA11yNodeView *node) {
  return node != nullptr &&
         (node->state_flags & MOUI_A11Y_STATE_ENABLED) != 0 &&
         (node->action_mask & (1 << MOUI_A11Y_ACTION_FOCUS)) != 0;
}

static int32_t cb_find_next_focus(
    const char *instance_id, int64_t element_id,
    ArkUI_AccessibilityFocusMoveDirection direction, int32_t request_id,
    ArkUI_AccessibilityElementInfo *element_info) {
  (void)request_id;
  BridgeState *bridge = bridge_from_instance(instance_id);
  if (bridge == nullptr || element_info == nullptr ||
      direction == ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_INVALID) {
    return kResultBadParameter;
  }
  const int32_t current = node_index_from_element_id(bridge, element_id);
  if (current < 0) {
    return kResultBadParameter;
  }
  const bool moving_backward =
      direction == ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_BACKWARD ||
      direction == ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_UP ||
      direction == ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_LEFT;
  // Spatial directions are approximated by deterministic pre-order next or
  // previous focusable nodes. This source-only mapping is not runtime-verified.
  if (moving_backward) {
    for (int32_t index = current - 1; index >= 0; index--) {
      if (is_focusable(node_at(bridge, index))) {
        return populate_element(bridge, index, element_info)
                   ? kResultSuccess
                   : kResultFailed;
      }
    }
  } else {
    for (int32_t index = current + 1; index < bridge->node_count; index++) {
      if (is_focusable(node_at(bridge, index))) {
        return populate_element(bridge, index, element_info)
                   ? kResultSuccess
                   : kResultFailed;
      }
    }
  }
  return kResultFailed;
}

static int32_t execute_action(BridgeState *bridge, int32_t node_index,
                              ArkUI_Accessibility_ActionType arkui_action) {
  if (bridge == nullptr || node_index < 0) {
    return kResultBadParameter;
  }
  const MouiA11yNodeView *node = node_at(bridge, node_index);
  if (node == nullptr) {
    return kResultBadParameter;
  }
  const int32_t canonical = canonical_action_for_arkui(arkui_action);
  if (canonical < 0) {
    set_bridge_reason(bridge, "unsupported ArkUI provider action");
    return kResultFailed;
  }
  if (canonical == MOUI_A11Y_ACTION_FOCUS) {
    const int32_t revision = moui_a11y_host_engine_live_revision(
        bridge->engine_handle);
    const int32_t status = moui_a11y_host_engine_focus(
        bridge->engine_handle, revision, node->id, node->id_len);
    if (status != MOUI_A11Y_OK) {
      set_bridge_reason(bridge, "ArkUI focus action rejected by shared engine");
      return kResultFailed;
    }
    return kResultSuccess;
  }
  const int32_t revision =
      moui_a11y_host_engine_live_revision(bridge->engine_handle);
  const int32_t status = moui_a11y_host_engine_enqueue_action(
      bridge->engine_handle, revision, node->id, node->id_len, canonical,
      reinterpret_cast<const uint8_t *>(""), 0, 0);
  if (status != MOUI_A11Y_OK) {
    set_bridge_reason(bridge,
                      "ArkUI provider action rejected by shared engine");
    return kResultFailed;
  }
  return kResultSuccess;
}

static int32_t cb_execute_action(
    const char *instance_id, int64_t element_id,
    ArkUI_Accessibility_ActionType action,
    ArkUI_AccessibilityActionArguments *action_arguments, int32_t request_id) {
  (void)action_arguments;
  (void)request_id;
  BridgeState *bridge = bridge_from_instance(instance_id);
  if (bridge == nullptr) {
    return kResultBadParameter;
  }
  const int32_t index = node_index_from_element_id(bridge, element_id);
  return execute_action(bridge, index, action);
}

static int32_t cb_clear_focused(const char *instance_id) {
  BridgeState *bridge = bridge_from_instance(instance_id);
  if (bridge == nullptr) {
    return kResultBadParameter;
  }
  for (int32_t index = 0; index < bridge->node_count; index++) {
    const MouiA11yNodeView *node = node_at(bridge, index);
    if (node != nullptr &&
        (node->state_flags & MOUI_A11Y_STATE_FOCUSED) != 0) {
      set_bridge_reason(
          bridge,
          "clear accessibility focus is not mutable in the shared engine");
      return kResultFailed;
    }
  }
  return kResultSuccess;
}

static int32_t cb_get_cursor(const char *instance_id, int64_t element_id,
                             int32_t request_id, int32_t *index_output) {
  (void)request_id;
  BridgeState *bridge = bridge_from_instance(instance_id);
  if (bridge == nullptr || index_output == nullptr) {
    return kResultBadParameter;
  }
  const int32_t index = node_index_from_element_id(bridge, element_id);
  if (index < 0) {
    return kResultBadParameter;
  }
  *index_output = 0;
  set_bridge_reason(
      bridge,
      "cursor position is not observable in the shared engine; source-only "
      "callback fails closed");
  return kResultFailed;
}

static void configure_callbacks(BridgeState *bridge) {
  bridge->callbacks = {};
  bridge->callbacks.findAccessibilityNodeInfosById = cb_find_infos_by_id;
  bridge->callbacks.findAccessibilityNodeInfosByText = cb_find_infos_by_text;
  bridge->callbacks.findFocusedAccessibilityNode = cb_find_focused;
  bridge->callbacks.findNextFocusAccessibilityNode = cb_find_next_focus;
  bridge->callbacks.executeAccessibilityAction = cb_execute_action;
  bridge->callbacks.clearFocusedFocusAccessibilityNode = cb_clear_focused;
  bridge->callbacks.getAccessibilityNodeCursorPosition = cb_get_cursor;
}

static void event_callback(int32_t error_code) {
  // Async callbacks are adapter-local attempt facts only; never delivery.
  if (error_code != kResultSuccess) {
    g_last_announcement_post_error = error_code;
  }
}

static void focus_event_callback(int32_t error_code) {
  g_last_focus_post_error = error_code;
}

static int32_t post_event(BridgeState *bridge,
                          ArkUI_AccessibilityEventType event_type,
                          const char *text, int32_t focus_element_id,
                          bool is_focus_event) {
  if (bridge == nullptr || bridge->provider == nullptr ||
      !bridge->provider_attached) {
    return kHostRejected;
  }
  ArkUI_AccessibilityEventInfo *event =
      OH_ArkUI_CreateAccessibilityEventInfo();
  if (event == nullptr) {
    set_bridge_reason(bridge, "ArkUI accessibility event allocation failed");
    return kHostRejected;
  }
  int32_t status =
      OH_ArkUI_AccessibilityEventSetEventType(event, event_type);
  if (status == kResultSuccess && text != nullptr) {
    status = OH_ArkUI_AccessibilityEventSetTextAnnouncedForAccessibility(
        event, text);
  }
  if (status == kResultSuccess && focus_element_id > 0) {
    status = OH_ArkUI_AccessibilityEventSetRequestFocusId(
        event, focus_element_id);
  }
  if (status != kResultSuccess) {
    OH_ArkUI_DestoryAccessibilityEventInfo(event);
    set_bridge_reason(bridge, "ArkUI accessibility event mapping was rejected");
    return kHostRejected;
  }
  OH_ArkUI_SendAccessibilityAsyncEvent(
      bridge->provider, event,
      is_focus_event ? focus_event_callback : event_callback);
  // Posting is asynchronous; this records an attempt, never delivery.
  bridge->retained_events += 0;
  if (is_focus_event) {
    bridge->focus_attempts += 1;
  } else {
    bridge->announcement_posts += 1;
  }
  return kResultSuccess;
}

}  // namespace

extern "C" int32_t moui_harmonyos_a11y_register_container(
    uint64_t view_handle, OH_NativeXComponent *component) {
  if (view_handle == 0 || component == nullptr) {
    return kResultBadParameter;
  }
  ContainerRegistration *registration =
      container_from_view(view_handle);
  if (registration == nullptr) {
    for (ContainerRegistration &slot : g_containers) {
      if (!slot.active) {
        registration = &slot;
        break;
      }
    }
  }
  if (registration == nullptr) {
    return kHostRejected;
  }
  registration->view_handle = view_handle;
  registration->component = component;
  registration->active = true;
  return kResultSuccess;
}

extern "C" int32_t moui_harmonyos_a11y_native_probe(uint8_t *out,
                                                    int32_t out_bytes) {
  write_reason(
      out, out_bytes,
      "source-only ArkUI accessibility adapter compiled; ArkUI provider "
      "runtime is available only after XComponent attach and is not observed "
      "by compilation; runtimeObserved=false");
  return 1;
}

extern "C" uint64_t moui_harmonyos_a11y_native_create(uint64_t engine) {
  if (engine == 0) {
    return 0;
  }
  for (BridgeState &bridge : g_bridges) {
    if (!bridge.active) {
      BridgeState fresh = {};
      fresh.active = true;
      fresh.engine_handle = engine;
      fresh.handle = g_next_handle;
      g_next_handle += 1;
      snprintf(fresh.instance_id, sizeof(fresh.instance_id),
               "moui-sun-harmonyos-arkui-a11y-%llu",
               (unsigned long long)fresh.handle);
      configure_callbacks(&fresh);
      bridge = fresh;
      return bridge.handle;
    }
  }
  return 0;
}

extern "C" int32_t moui_harmonyos_a11y_native_publish(uint64_t handle) {
  BridgeState *bridge = bridge_from_handle(handle);
  if (bridge == nullptr) {
    return kHostRejected;
  }
  int32_t count = 0;
  while (moui_a11y_host_engine_live_node_view(bridge->engine_handle, count) !=
         nullptr) {
    count += 1;
  }
  if (count > MOUI_A11Y_MAX_NODES) {
    set_bridge_reason(bridge, "ArkUI publish snapshot exceeds node limits");
    return kHostRejected;
  }
  const int32_t previous_count = bridge->node_count;
  const int32_t previous_revision = bridge->live_revision;
  bridge->node_count = count;
  // Validate every mapped element through the documented ArkUI setters before
  // committing the native snapshot. Object allocation failures or setter
  // rejections fail closed so MoonBit can roll the shared engine back.
  for (int32_t index = 0; index < count; index++) {
    ArkUI_AccessibilityElementInfo *element =
        OH_ArkUI_CreateAccessibilityElementInfo();
    if (element == nullptr) {
      set_bridge_reason(bridge, "ArkUI element allocation failed during publish");
      bridge->node_count = previous_count;
      bridge->live_revision = previous_revision;
      return kHostRejected;
    }
    const bool mapped = populate_element(bridge, index, element);
    OH_ArkUI_DestoryAccessibilityElementInfo(element);
    if (!mapped) {
      bridge->callbacks_failed += 1;
      bridge->node_count = previous_count;
      bridge->live_revision = previous_revision;
      return kHostRejected;
    }
  }
  bridge->live_revision =
      moui_a11y_host_engine_live_revision(bridge->engine_handle);
  set_bridge_reason(bridge, "source-only ArkUI element snapshot validated");
  return kResultSuccess;
}

extern "C" int32_t moui_harmonyos_a11y_native_attach_container(
    uint64_t handle, uint64_t view_handle) {
  BridgeState *bridge = bridge_from_handle(handle);
  ContainerRegistration *registration = container_from_view(view_handle);
  if (bridge == nullptr || registration == nullptr ||
      registration->component == nullptr || view_handle == 0) {
    if (bridge != nullptr) {
      set_bridge_reason(
          bridge,
          "ArkUI XComponent container handle is not registered; source-only "
          "provider attach rejected");
    }
    return kHostRejected;
  }
  ArkUI_AccessibilityProvider *provider = nullptr;
  if (OH_NativeXComponent_GetNativeAccessibilityProvider(
          registration->component, &provider) != kResultSuccess ||
      provider == nullptr) {
    set_bridge_reason(bridge,
                      "ArkUI XComponent accessibilty provider unavailable");
    return kHostRejected;
  }
  configure_callbacks(bridge);
  if (OH_ArkUI_AccessibilityProviderRegisterCallbackWithInstance(
          bridge->instance_id, provider, &bridge->callbacks) !=
      kResultSuccess) {
    set_bridge_reason(bridge,
                      "ArkUI provider callback registration rejected");
    return kHostRejected;
  }
  bridge->provider = provider;
  bridge->container_handle = view_handle;
  bridge->provider_attached = true;
  set_bridge_reason(bridge,
                    "source-only ArkUI provider callbacks registered; runtime "
                    "observation remains unverified");
  return kResultSuccess;
}

extern "C" int32_t moui_harmonyos_a11y_native_announce(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len,
    int32_t has_node, const uint8_t *message, int32_t message_len,
    int32_t priority) {
  BridgeState *bridge = bridge_from_handle(handle);
  if (bridge == nullptr || message == nullptr || message_len <= 0 ||
      (priority != MOUI_A11Y_PRIORITY_POLITE &&
       priority != MOUI_A11Y_PRIORITY_ASSERTIVE)) {
    return kHostRejected;
  }
  if (has_node != 0 &&
      find_node_by_id(bridge, node_id, node_id_len) < 0) {
    set_bridge_reason(bridge, "announcement node is absent from live tree");
    return kHostRejected;
  }
  const char *text = reinterpret_cast<const char *>(message);
  const int32_t status = post_event(
      bridge, ARKUI_ACCESSIBILITY_NATIVE_EVENT_TYPE_ANNOUNCE_FOR_ACCESSIBILITY,
      text, 0, false);
  if (status != kResultSuccess) {
    return status;
  }
  set_bridge_reason(
      bridge,
      "ArkUI announcement event posted asynchronously; posted attempt only, "
      "delivery unobserved");
  return kResultSuccess;
}

extern "C" int32_t moui_harmonyos_a11y_native_focus(
    uint64_t handle, int32_t revision, const uint8_t *node_id,
    int32_t node_id_len) {
  BridgeState *bridge = bridge_from_handle(handle);
  if (bridge == nullptr) {
    return kHostRejected;
  }
  if (revision !=
      moui_a11y_host_engine_live_revision(bridge->engine_handle)) {
    set_bridge_reason(bridge, "ArkUI focus request revision is stale");
    return kHostRejected;
  }
  const int32_t index = find_node_by_id(bridge, node_id, node_id_len);
  if (index < 0) {
    set_bridge_reason(bridge, "ArkUI focus request node is absent");
    return kHostRejected;
  }
  const int32_t status = post_event(
      bridge, ARKUI_ACCESSIBILITY_NATIVE_EVENT_TYPE_REQUEST_ACCESSIBILITY_FOCUS,
      nullptr, index + 1, true);
  if (status != kResultSuccess) {
    set_bridge_reason(bridge, "ArkUI focus request event post rejected");
    return status;
  }
  set_bridge_reason(
      bridge,
      "ArkUI focus request event posted asynchronously; attempted only, "
      "focus delivery unobserved");
  return kResultSuccess;
}

extern "C" int32_t moui_harmonyos_a11y_native_action(
    uint64_t handle, int32_t revision, const uint8_t *node_id,
    int32_t node_id_len, int32_t action, const uint8_t *value,
    int32_t value_len, int32_t has_value) {
  (void)value;
  (void)value_len;
  (void)has_value;
  BridgeState *bridge = bridge_from_handle(handle);
  if (bridge == nullptr || !bridge->provider_attached ||
      bridge->provider == nullptr) {
    if (bridge != nullptr) {
      set_bridge_reason(
          bridge,
          "ArkUI provider is not attached; native action admission rejected");
    }
    return kHostRejected;
  }
  if (revision !=
      moui_a11y_host_engine_live_revision(bridge->engine_handle)) {
    set_bridge_reason(bridge, "ArkUI action request revision is stale");
    return kHostRejected;
  }
  const int32_t index = find_node_by_id(bridge, node_id, node_id_len);
  const MouiA11yNodeView *node = node_at(bridge, index);
  if (node == nullptr) {
    set_bridge_reason(bridge, "ArkUI action request node is absent");
    return kHostRejected;
  }
  const ArkUI_Accessibility_ActionType mapped =
      arkui_action_for_canonical(action);
  if (mapped == ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_INVALID ||
      (node->action_mask & (1 << action)) == 0) {
    set_bridge_reason(
        bridge,
        "ArkUI provider cannot accept the requested action; fail closed");
    return kHostRejected;
  }
  set_bridge_reason(
      bridge,
      "ArkUI provider action mapping admitted; provider callback execution "
      "and runtime delivery remain unobserved");
  return kResultSuccess;
}

extern "C" int32_t moui_harmonyos_a11y_native_reason(uint64_t handle,
                                                     uint8_t *out,
                                                     int32_t out_bytes) {
  BridgeState *bridge = bridge_from_handle(handle);
  if (bridge == nullptr) {
    write_reason(out, out_bytes,
                 "source-only ArkUI accessibility bridge handle is inactive");
    return kResultBadParameter;
  }
  write_reason(out, out_bytes, bridge->reason);
  return kResultSuccess;
}

extern "C" int32_t moui_harmonyos_a11y_native_observe(
    uint64_t handle, uint64_t view_handle, uint8_t *out,
    int32_t out_bytes) {
  BridgeState *bridge = bridge_from_handle(handle);
  if (bridge == nullptr) {
    write_reason(out, out_bytes,
                 "runtime unavailable: ArkUI accessibility bridge handle is inactive");
    return 2;
  }
  if (!bridge->provider_attached || bridge->provider == nullptr ||
      bridge->container_handle != view_handle) {
    write_reason(
        out, out_bytes,
        "runtime unavailable: ArkUI provider is not attached for the supplied "
        "container handle; no ArkUI runtime observed");
    return 2;
  }
  char json[512];
  snprintf(
      json, sizeof(json),
      "{\"runtimeObserved\":false,\"sourceOnly\":true,\"arkuiRuntimeObserved\":false,\"screenReaderObserved\":false,\"providerAttached\":true,\"containerAttached\":true,\"bridgeRetained\":1,\"containerRetained\":1,\"elementRetained\":%d,\"eventRetained\":%d,\"focusAttempts\":%d,\"announcementPosts\":%d,\"lastAnnouncementPostError\":%d,\"lastFocusPostError\":%d}",
      bridge->retained_elements, bridge->retained_events,
      bridge->focus_attempts, bridge->announcement_posts,
      g_last_announcement_post_error, g_last_focus_post_error);
  write_json(out, out_bytes, json);
  return kResultSuccess;
}

extern "C" int32_t moui_harmonyos_a11y_native_cleanup_state(
    uint64_t handle, uint64_t view_handle, uint8_t *out,
    int32_t out_bytes) {
  BridgeState *bridge = bridge_from_handle(handle);
  if (bridge == nullptr || bridge->container_handle != view_handle ||
      !bridge->provider_attached) {
    write_reason(
        out, out_bytes,
        "runtime unavailable: ArkUI cleanup state could not be observed for "
        "the supplied bridge/container handle");
    return 2;
  }
  detach_container(bridge);
  bridge->retained_elements = 0;
  bridge->retained_events = 0;
  bridge->node_count = 0;
  bridge->active = false;
  bridge->handle = 0;
  const char *json =
      "{\"runtimeObserved\":false,\"sourceOnly\":true,\"artifactObserved\":false,\"providerDetached\":true,\"bridgeRetained\":0,\"containerRetained\":0,\"elementRetained\":0,\"eventRetained\":0,\"engineRetainedByAdapter\":0}";
  write_json(out, out_bytes, json);
  return kResultSuccess;
}

extern "C" void moui_harmonyos_a11y_native_dispose(uint64_t handle) {
  BridgeState *bridge = bridge_from_handle(handle);
  if (bridge == nullptr) {
    return;
  }
  detach_container(bridge);
  bridge->retained_elements = 0;
  bridge->retained_events = 0;
  bridge->node_count = 0;
  bridge->active = false;
  bridge->handle = 0;
}
