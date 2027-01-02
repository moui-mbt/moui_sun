#ifndef MOUI_SUN_ACCESSIBILITY_ENGINE_H
#define MOUI_SUN_ACCESSIBILITY_ENGINE_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* Bounded semantic limits mirrored from moui_sun_renderer/accessibility. */
#define MOUI_A11Y_MAX_NODES 512
#define MOUI_A11Y_MAX_DEPTH 16
#define MOUI_A11Y_MAX_CHILDREN 64
#define MOUI_A11Y_MAX_ID_BYTES 256
#define MOUI_A11Y_MAX_LABEL_BYTES 512
#define MOUI_A11Y_MAX_VALUE_BYTES 1024
#define MOUI_A11Y_MAX_DESCRIPTION_BYTES 2048
#define MOUI_A11Y_MAX_MESSAGE_BYTES 2048
#define MOUI_A11Y_MAX_QUEUE 64

#define MOUI_A11Y_ROLE_COUNT 16
#define MOUI_A11Y_ACTION_COUNT 9

#define MOUI_A11Y_PLATFORM_MACOS 1
#define MOUI_A11Y_PLATFORM_WINDOWS 2
#define MOUI_A11Y_PLATFORM_LINUX 3
#define MOUI_A11Y_PLATFORM_IOS 4
#define MOUI_A11Y_PLATFORM_ANDROID 5
#define MOUI_A11Y_PLATFORM_HARMONYOS 6

/* Android action codes that honestly carry the bounded engine actions. */
#define MOUI_A11Y_ANDROID_ACTION_CLICK 16
#define MOUI_A11Y_ANDROID_ACTION_ACCESSIBILITY_FOCUS 64
#define MOUI_A11Y_ANDROID_ACTION_SET_TEXT 2097152

/* Canonical role codes, matching AccessibilityRole in pre-order of role.mbt. */
#define MOUI_A11Y_ROLE_BUTTON 0
#define MOUI_A11Y_ROLE_CHECKBOX 1
#define MOUI_A11Y_ROLE_RADIO 2
#define MOUI_A11Y_ROLE_TOGGLE 3
#define MOUI_A11Y_ROLE_TEXT_FIELD 4
#define MOUI_A11Y_ROLE_STATIC_TEXT 5
#define MOUI_A11Y_ROLE_SLIDER 6
#define MOUI_A11Y_ROLE_LIST 7
#define MOUI_A11Y_ROLE_LIST_ITEM 8
#define MOUI_A11Y_ROLE_DIALOG 9
#define MOUI_A11Y_ROLE_IMAGE 10
#define MOUI_A11Y_ROLE_LINK 11
#define MOUI_A11Y_ROLE_PROGRESS 12
#define MOUI_A11Y_ROLE_GROUP 13
#define MOUI_A11Y_ROLE_SCROLL_AREA 14
#define MOUI_A11Y_ROLE_CUSTOM 15

/* Canonical action codes and mask bits, matching AccessibilityAction. */
#define MOUI_A11Y_ACTION_PRESS 0
#define MOUI_A11Y_ACTION_FOCUS 1
#define MOUI_A11Y_ACTION_TOGGLE 2
#define MOUI_A11Y_ACTION_SET_VALUE 3
#define MOUI_A11Y_ACTION_INCREMENT 4
#define MOUI_A11Y_ACTION_DECREMENT 5
#define MOUI_A11Y_ACTION_SCROLL 6
#define MOUI_A11Y_ACTION_SHOW_MENU 7
#define MOUI_A11Y_ACTION_DISMISS 8

/* Canonical state flag bits. */
#define MOUI_A11Y_STATE_ENABLED 0x1
#define MOUI_A11Y_STATE_VISIBLE 0x2
#define MOUI_A11Y_STATE_FOCUSED 0x4
#define MOUI_A11Y_STATE_SELECTED 0x8
#define MOUI_A11Y_STATE_BUSY 0x10

/* Tri-state encodings for optional checked and expanded values. */
#define MOUI_A11Y_TRISTATE_NONE 0
#define MOUI_A11Y_TRISTATE_FALSE 1
#define MOUI_A11Y_TRISTATE_TRUE 2

/* Live-region and priority encodings. */
#define MOUI_A11Y_LIVE_OFF 0
#define MOUI_A11Y_LIVE_POLITE 1
#define MOUI_A11Y_LIVE_ASSERTIVE 2
#define MOUI_A11Y_PRIORITY_POLITE 0
#define MOUI_A11Y_PRIORITY_ASSERTIVE 1

/* Status codes returned across the C ABI. */
#define MOUI_A11Y_OK 0
#define MOUI_A11Y_UNSUPPORTED 1
#define MOUI_A11Y_STALE_REVISION 2
#define MOUI_A11Y_INVALID_NODE 3
#define MOUI_A11Y_DISABLED_NODE 4
#define MOUI_A11Y_UNSUPPORTED_ACTION 5
#define MOUI_A11Y_MISSING_VALUE 6
#define MOUI_A11Y_NOT_CHECKABLE 7
#define MOUI_A11Y_SILENT_LIVE_REGION 8
#define MOUI_A11Y_EMPTY_MESSAGE 9
#define MOUI_A11Y_HOST_REJECTED 10
#define MOUI_A11Y_INVALID_TREE 11

typedef struct MouiA11yNodeView {
  int32_t parent_index;
  int32_t child_count;
  int32_t child_indices[MOUI_A11Y_MAX_CHILDREN];
  int32_t role;
  uint8_t id[MOUI_A11Y_MAX_ID_BYTES + 1];
  int32_t id_len;
  uint8_t label[MOUI_A11Y_MAX_LABEL_BYTES + 1];
  int32_t label_len;
  uint8_t description[MOUI_A11Y_MAX_DESCRIPTION_BYTES + 1];
  int32_t description_len;
  uint8_t value[MOUI_A11Y_MAX_VALUE_BYTES + 1];
  int32_t value_len;
  double x;
  double y;
  double width;
  double height;
  int32_t state_flags;
  int32_t checked;
  int32_t expanded;
  int32_t live_region;
  int32_t action_mask;
} MouiA11yNodeView;

typedef struct MouiA11yEngine MouiA11yEngine;

MouiA11yEngine *moui_a11y_core_create(int32_t platform);
void moui_a11y_core_dispose(MouiA11yEngine *engine);

int32_t moui_a11y_core_publish_begin(MouiA11yEngine *engine,
                                     int32_t revision,
                                     int32_t node_count);
int32_t moui_a11y_core_publish_add_node(
    MouiA11yEngine *engine,
    const uint8_t *id,
    int32_t id_len,
    int32_t role,
    const uint8_t *label,
    int32_t label_len,
    const uint8_t *description,
    int32_t description_len,
    const uint8_t *value,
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
    int32_t parent_index);
int32_t moui_a11y_core_publish_commit(MouiA11yEngine *engine);
int32_t moui_a11y_core_publish_rollback(MouiA11yEngine *engine);
int32_t moui_a11y_core_discard_last_announcement(MouiA11yEngine *engine);
int32_t moui_a11y_core_discard_last_focus_request(MouiA11yEngine *engine);
int32_t moui_a11y_core_discard_last_action_request(MouiA11yEngine *engine);

int32_t moui_a11y_core_live_revision(const MouiA11yEngine *engine);
int32_t moui_a11y_core_publish_count(const MouiA11yEngine *engine);
int32_t moui_a11y_core_live_node_count(const MouiA11yEngine *engine);
int32_t moui_a11y_core_last_created(const MouiA11yEngine *engine);
int32_t moui_a11y_core_last_retained(const MouiA11yEngine *engine);
int32_t moui_a11y_core_last_pruned(const MouiA11yEngine *engine);
int32_t moui_a11y_core_last_focus_count(const MouiA11yEngine *engine);

const MouiA11yNodeView *moui_a11y_core_live_node(const MouiA11yEngine *engine,
                                                 int32_t index);
int32_t moui_a11y_core_lookup_node(const MouiA11yEngine *engine,
                                   const uint8_t *id,
                                   int32_t id_len);
int32_t moui_a11y_core_parent_index(const MouiA11yEngine *engine,
                                    int32_t index);
int32_t moui_a11y_core_find_parent_node(const MouiA11yEngine *engine,
                                        int32_t child_index);
int32_t moui_a11y_core_find_first_child(const MouiA11yEngine *engine,
                                        int32_t parent_index);
int32_t moui_a11y_core_find_last_child(const MouiA11yEngine *engine,
                                       int32_t parent_index);
int32_t moui_a11y_core_find_next_sibling(const MouiA11yEngine *engine,
                                         int32_t index);
int32_t moui_a11y_core_find_previous_sibling(const MouiA11yEngine *engine,
                                             int32_t index);
int32_t moui_a11y_core_find_focused_node(const MouiA11yEngine *engine);
int32_t moui_a11y_core_hit_test(const MouiA11yEngine *engine,
                                double x,
                                double y);

int32_t moui_a11y_core_announce(MouiA11yEngine *engine,
                                const uint8_t *node_id,
                                int32_t node_id_len,
                                int32_t has_node,
                                const uint8_t *message,
                                int32_t message_len,
                                int32_t priority);
int32_t moui_a11y_core_focus(MouiA11yEngine *engine,
                             int32_t revision,
                             const uint8_t *node_id,
                             int32_t node_id_len);
int32_t moui_a11y_core_enqueue_action(MouiA11yEngine *engine,
                                      int32_t revision,
                                      const uint8_t *node_id,
                                      int32_t node_id_len,
                                      int32_t action,
                                      const uint8_t *value,
                                      int32_t value_len,
                                      int32_t has_value);

int32_t moui_a11y_core_announcement_count(const MouiA11yEngine *engine);
int32_t moui_a11y_core_focus_request_count(const MouiA11yEngine *engine);
int32_t moui_a11y_core_action_request_count(const MouiA11yEngine *engine);
int32_t moui_a11y_core_announcement_at(const MouiA11yEngine *engine,
                                       int32_t index,
                                       int32_t *node_index,
                                       const uint8_t **message,
                                       int32_t *message_len,
                                       int32_t *priority);
int32_t moui_a11y_core_focus_request_at(const MouiA11yEngine *engine,
                                        int32_t index,
                                        int32_t *revision,
                                        const uint8_t **node_id,
                                        int32_t *node_id_len);
int32_t moui_a11y_core_action_request_at(const MouiA11yEngine *engine,
                                         int32_t index,
                                         int32_t *revision,
                                         const uint8_t **node_id,
                                         int32_t *node_id_len,
                                         int32_t *action,
                                         const uint8_t **value,
                                         int32_t *value_len,
                                         int32_t *has_value);

const char *moui_a11y_core_reason(const MouiA11yEngine *engine);

/* Deterministic mapping tables shared by the shims and host tests. */
const char *moui_a11y_core_role_label(int32_t role);
const char *moui_a11y_core_macos_role(int32_t role);
int32_t moui_a11y_core_windows_control_type(int32_t role);
int32_t moui_a11y_core_linux_role(int32_t role);
const char *moui_a11y_core_ios_trait(int32_t role);
const char *moui_a11y_core_android_role(int32_t role);
const char *moui_a11y_core_harmonyos_component_type(int32_t role);
const char *moui_a11y_core_action_label(int32_t action);
const char *moui_a11y_core_action_name(int32_t platform, int32_t action);
int32_t moui_a11y_core_android_action_code(int32_t action);
int32_t moui_a11y_core_android_action_for_code(int32_t code);
int32_t moui_a11y_core_action_bit(int32_t action);
int32_t moui_a11y_core_windows_pattern_for_action(int32_t action);
int32_t moui_a11y_core_harmonyos_action_type(int32_t action);
const char *moui_a11y_core_macos_priority(int32_t priority);
const char *moui_a11y_core_ios_notification(int32_t priority);
int32_t moui_a11y_core_windows_notification_processing(int32_t priority);
int32_t moui_a11y_core_linux_live_priority(int32_t priority);
int32_t moui_a11y_core_linux_state_bitset(int32_t state_flags,
                                          int32_t checked,
                                          int32_t expanded);

#ifdef __cplusplus
}
#endif

#endif
