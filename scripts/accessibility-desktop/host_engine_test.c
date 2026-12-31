// Deterministic pure-C test for the shared accessibility host engine.
// It requires no UI session, platform SDK, accessibility bus, or screen reader.

#include "../../moui_sun_renderer/accessibility/host_engine/native/accessibility_engine.h"

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define TEST_MAX_CHECKS 256

typedef struct TestCheck {
  const char *id;
  int32_t passed;
} TestCheck;

typedef struct TestReport {
  const char *platform;
  TestCheck checks[TEST_MAX_CHECKS];
  int32_t count;
  int32_t passed;
} TestReport;

static void check(TestReport *report, const char *id, int32_t condition) {
  if (report->count >= TEST_MAX_CHECKS) {
    return;
  }
  report->checks[report->count].id = id;
  report->checks[report->count].passed = condition ? 1 : 0;
  report->count += 1;
  if (condition) {
    report->passed += 1;
  }
}

static int32_t add_node(MouiA11yEngine *engine, const char *id, int32_t role,
                        const char *label, const char *description,
                        const char *value, double x, double y, double width,
                        double height, int32_t state_flags, int32_t checked,
                        int32_t expanded, int32_t live_region,
                        int32_t action_mask, int32_t parent_index) {
  return moui_a11y_core_publish_add_node(
      engine, (const uint8_t *)id, (int32_t)strlen(id), role,
      (const uint8_t *)label, (int32_t)strlen(label),
      (const uint8_t *)description, (int32_t)strlen(description),
      (const uint8_t *)value, (int32_t)strlen(value), x, y, width, height,
      state_flags, checked, expanded, live_region, action_mask, parent_index);
}

static int32_t publish_revision_one(MouiA11yEngine *engine) {
  int32_t status = moui_a11y_core_publish_begin(engine, 1, 5);
  if (status != MOUI_A11Y_OK) {
    return status;
  }
  const int32_t press_focus =
      (1 << MOUI_A11Y_ACTION_PRESS) | (1 << MOUI_A11Y_ACTION_FOCUS);
  const int32_t focus_set =
      (1 << MOUI_A11Y_ACTION_FOCUS) | (1 << MOUI_A11Y_ACTION_SET_VALUE);
  if ((status = add_node(engine, "root", MOUI_A11Y_ROLE_GROUP, "Root", "", "",
                         0, 0, 320, 240, MOUI_A11Y_STATE_ENABLED |
                             MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, 0, -1)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "save", MOUI_A11Y_ROLE_BUTTON, "Save",
                         "Save settings", "", 10, 10, 80, 30,
                         MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, press_focus, 0)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "status", MOUI_A11Y_ROLE_STATIC_TEXT, "Status",
                         "Status line", "", 10, 50, 180, 24,
                         MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_POLITE, (1 << MOUI_A11Y_ACTION_FOCUS),
                         0)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "disabled", MOUI_A11Y_ROLE_BUTTON, "Disabled",
                         "", "", 10, 90, 80, 30, MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, press_focus, 0)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "field", MOUI_A11Y_ROLE_TEXT_FIELD, "Name",
                         "", "Ada", 10, 130, 180, 30,
                         MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, focus_set, 0)) != MOUI_A11Y_OK) {
    return status;
  }
  return moui_a11y_core_publish_commit(engine);
}

static int32_t publish_revision_two(MouiA11yEngine *engine) {
  int32_t status = moui_a11y_core_publish_begin(engine, 2, 3);
  if (status != MOUI_A11Y_OK) {
    return status;
  }
  if ((status = add_node(engine, "root", MOUI_A11Y_ROLE_GROUP, "Root", "", "",
                         0, 0, 320, 240, MOUI_A11Y_STATE_ENABLED |
                             MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, 0, -1)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "status", MOUI_A11Y_ROLE_STATIC_TEXT, "Status",
                         "", "Ready", 10, 50, 180, 24,
                         MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_POLITE, MOUI_A11Y_ACTION_FOCUS,
                         0)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "disabled", MOUI_A11Y_ROLE_BUTTON, "Disabled",
                         "", "", 10, 90, 80, 30, MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF,
                         (1 << MOUI_A11Y_ACTION_PRESS) |
                             (1 << MOUI_A11Y_ACTION_FOCUS),
                         0)) != MOUI_A11Y_OK) {
    return status;
  }
  return moui_a11y_core_publish_commit(engine);
}

static int32_t publish_revision_three(MouiA11yEngine *engine) {
  int32_t status = moui_a11y_core_publish_begin(engine, 3, 7);
  if (status != MOUI_A11Y_OK) {
    return status;
  }
  const int32_t press_focus =
      (1 << MOUI_A11Y_ACTION_PRESS) | (1 << MOUI_A11Y_ACTION_FOCUS);
  const int32_t focus_set =
      (1 << MOUI_A11Y_ACTION_FOCUS) | (1 << MOUI_A11Y_ACTION_SET_VALUE);
  if ((status = add_node(engine, "root", MOUI_A11Y_ROLE_GROUP, "Root", "", "",
                         0, 0, 320, 240, MOUI_A11Y_STATE_ENABLED |
                             MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, 0, -1)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "save", MOUI_A11Y_ROLE_BUTTON, "Save", "", "",
                         10, 10, 80, 30, MOUI_A11Y_STATE_ENABLED |
                             MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, press_focus, 0)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "status", MOUI_A11Y_ROLE_STATIC_TEXT, "Status",
                         "", "Ready", 10, 50, 180, 24,
                         MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_POLITE, (1 << MOUI_A11Y_ACTION_FOCUS),
                         0)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "disabled", MOUI_A11Y_ROLE_BUTTON, "Disabled",
                         "", "", 10, 90, 80, 30, MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, press_focus, 0)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "field", MOUI_A11Y_ROLE_TEXT_FIELD, "Name",
                         "", "Ada", 10, 130, 180, 30,
                         MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, focus_set, 0)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "toggle-bad", MOUI_A11Y_ROLE_TOGGLE,
                         "Unchecked state missing", "", "", 10, 170, 120, 30,
                         MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, (1 << MOUI_A11Y_ACTION_TOGGLE),
                         0)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "check", MOUI_A11Y_ROLE_CHECKBOX, "Check",
                         "", "", 10, 210, 120, 30,
                         MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_TRUE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, (1 << MOUI_A11Y_ACTION_TOGGLE),
                         0)) != MOUI_A11Y_OK) {
    return status;
  }
  return moui_a11y_core_publish_commit(engine);
}

static int32_t publish_revision_four(MouiA11yEngine *engine) {
  int32_t status = moui_a11y_core_publish_begin(engine, 4, 2);
  if (status != MOUI_A11Y_OK) {
    return status;
  }
  if ((status = add_node(engine, "root", MOUI_A11Y_ROLE_GROUP, "Root", "", "",
                         0, 0, 320, 240, MOUI_A11Y_STATE_ENABLED |
                             MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_OFF, 0, -1)) != MOUI_A11Y_OK ||
      (status = add_node(engine, "status", MOUI_A11Y_ROLE_STATIC_TEXT, "Status",
                         "", "Ready", 10, 50, 180, 24,
                         MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                         MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
                         MOUI_A11Y_LIVE_POLITE, (1 << MOUI_A11Y_ACTION_FOCUS),
                         0)) != MOUI_A11Y_OK) {
    return status;
  }
  return moui_a11y_core_publish_commit(engine);
}

static int32_t action_mask_supported_all(void) {
  return (1 << MOUI_A11Y_ACTION_COUNT) - 1;
}

static void check_mappings(TestReport *report) {
  static const char *const role_labels[MOUI_A11Y_ROLE_COUNT] = {
      "button",      "checkbox",   "radio",       "toggle",    "text_field",
      "static_text", "slider",     "list",        "list_item", "dialog",
      "image",       "link",       "progress",    "group",     "scroll_area",
      "custom"};
  static const char *const mac_roles[MOUI_A11Y_ROLE_COUNT] = {
      "AXButton", "AXCheckBox", "AXRadioButton", "AXCheckBox", "AXTextField",
      "AXStaticText", "AXSlider", "AXList", "AXRow", "AXWindow", "AXImage",
      "AXLink", "AXProgressIndicator", "AXGroup", "AXScrollArea", "AXUnknown"};
  static const int32_t win_types[MOUI_A11Y_ROLE_COUNT] = {
      50000, 50002, 50013, 50000, 50004, 50020, 50015, 50008,
      50007, 50032, 50006, 50005, 50012, 50026, 50033, 50025};
  static const int32_t linux_roles[MOUI_A11Y_ROLE_COUNT] = {
      43, 7, 44, 62, 79, 116, 51, 31, 32, 16, 27, 88, 42, 99, 49, 67};
  static const char *const ios_traits[MOUI_A11Y_ROLE_COUNT] = {
      "button", "selected", "selected", "adjustable", "textField",
      "staticText", "adjustable", "none", "none", "none", "image", "link",
      "none", "none", "scrollable", "none"};
  static const char *const android_roles[MOUI_A11Y_ROLE_COUNT] = {
      "android.widget.Button", "android.widget.CheckBox",
      "android.widget.RadioButton", "android.widget.Switch",
      "android.widget.EditText", "android.widget.TextView",
      "android.widget.SeekBar", "android.widget.ListView",
      "android.widget.ListView", "android.app.Dialog",
      "android.widget.ImageView", "android.widget.TextView",
      "android.widget.ProgressBar", "android.view.ViewGroup",
      "android.widget.ScrollView", "android.view.View"};
  for (int32_t role = 0; role < MOUI_A11Y_ROLE_COUNT; role++) {
    char id[64];
    snprintf(id, sizeof(id), "role-label-%d", role);
    check(report, "role-label-table",
          strcmp(moui_a11y_core_role_label(role), role_labels[role]) == 0);
    check(report, "macos-role-table",
          strcmp(moui_a11y_core_macos_role(role), mac_roles[role]) == 0);
    check(report, "windows-control-type-table",
          moui_a11y_core_windows_control_type(role) == win_types[role]);
    check(report, "linux-role-table",
          moui_a11y_core_linux_role(role) == linux_roles[role]);
    check(report, "ios-trait-table",
          strcmp(moui_a11y_core_ios_trait(role), ios_traits[role]) == 0);
    check(report, "android-role-table",
          strcmp(moui_a11y_core_android_role(role), android_roles[role]) == 0);
  }
  static const char *const action_labels[MOUI_A11Y_ACTION_COUNT] = {
      "press", "focus", "toggle", "set_value", "increment",
      "decrement", "scroll", "show_menu", "dismiss"};
  static const char *const mac_actions[MOUI_A11Y_ACTION_COUNT] = {
      "press", "focus", "toggle", "setValue", "increment",
      "decrement", "scroll", "showMenu", "dismiss"};
  static const char *const win_actions[MOUI_A11Y_ACTION_COUNT] = {
      "invoke", "focus", "toggle", "setValue", "increment",
      "decrement", "scroll", "showMenu", "dismiss"};
  static const char *const linux_actions[MOUI_A11Y_ACTION_COUNT] = {
      "click", "focus", "toggle", "set-value", "increment",
      "decrement", "scroll", "show-menu", "dismiss"};
  static const char *const ios_actions[MOUI_A11Y_ACTION_COUNT] = {
      "press", "focus", "toggle", "setValue", "increment",
      "decrement", "scroll", "showMenu", "dismiss"};
  static const char *const android_actions[MOUI_A11Y_ACTION_COUNT] = {
      "ACTION_CLICK", "ACTION_ACCESSIBILITY_FOCUS", "", "ACTION_SET_TEXT",
      "", "", "", "", ""};
  static const int32_t android_codes[MOUI_A11Y_ACTION_COUNT] = {
      16, 64, 0, 2097152, 0, 0, 0, 0, 0};
  static const int32_t win_patterns[MOUI_A11Y_ACTION_COUNT] = {
      10000, 0, 10015, 10002, 10003, 10003, 10004, 0, 10009};
  for (int32_t action = 0; action < MOUI_A11Y_ACTION_COUNT; action++) {
    check(report, "action-label-table",
          strcmp(moui_a11y_core_action_label(action), action_labels[action]) ==
              0);
    check(report, "macos-action-name-table",
          strcmp(moui_a11y_core_action_name(MOUI_A11Y_PLATFORM_MACOS, action),
                 mac_actions[action]) == 0);
    check(report, "windows-action-name-table",
          strcmp(moui_a11y_core_action_name(MOUI_A11Y_PLATFORM_WINDOWS, action),
                 win_actions[action]) == 0);
    check(report, "linux-action-name-table",
          strcmp(moui_a11y_core_action_name(MOUI_A11Y_PLATFORM_LINUX, action),
                 linux_actions[action]) == 0);
    check(report, "ios-action-name-table",
          strcmp(moui_a11y_core_action_name(MOUI_A11Y_PLATFORM_IOS, action),
                 ios_actions[action]) == 0);
    check(report, "android-action-name-table",
          strcmp(moui_a11y_core_action_name(MOUI_A11Y_PLATFORM_ANDROID, action),
                 android_actions[action]) == 0);
    check(report, "android-action-code-table",
          moui_a11y_core_android_action_code(action) ==
              android_codes[action]);
    check(report, "action-bit-table",
          moui_a11y_core_action_bit(action) == (1 << action));
    check(report, "windows-pattern-table",
          moui_a11y_core_windows_pattern_for_action(action) ==
              win_patterns[action]);
  }
  check(report, "macos-priority-names",
        strcmp(moui_a11y_core_macos_priority(MOUI_A11Y_PRIORITY_POLITE),
               "NSAccessibilityPriorityMedium") == 0 &&
            strcmp(moui_a11y_core_macos_priority(
                       MOUI_A11Y_PRIORITY_ASSERTIVE),
                   "NSAccessibilityPriorityHigh") == 0);
  check(report, "windows-notification-processing",
        moui_a11y_core_windows_notification_processing(
            MOUI_A11Y_PRIORITY_POLITE) == 2 &&
            moui_a11y_core_windows_notification_processing(
                MOUI_A11Y_PRIORITY_ASSERTIVE) == 1);
  check(report, "linux-live-priority",
        moui_a11y_core_linux_live_priority(MOUI_A11Y_PRIORITY_POLITE) == 1 &&
            moui_a11y_core_linux_live_priority(
                MOUI_A11Y_PRIORITY_ASSERTIVE) == 2);
  check(report, "ios-notification",
        strcmp(moui_a11y_core_ios_notification(MOUI_A11Y_PRIORITY_POLITE),
               "UIAccessibilityAnnouncementNotification") == 0 &&
            strcmp(moui_a11y_core_ios_notification(
                       MOUI_A11Y_PRIORITY_ASSERTIVE),
                   "UIAccessibilityAnnouncementNotification") == 0);
  uint32_t expected_bits = (1u << 8) | (1u << 24) | (1u << 30) | (1u << 25) |
                           (1u << 12) | (1u << 11) | (1u << 23) | (1u << 4) |
                           (1u << 10) | (1u << 3);
  int32_t actual_bits = moui_a11y_core_linux_state_bitset(
      MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE |
          MOUI_A11Y_STATE_FOCUSED | MOUI_A11Y_STATE_SELECTED |
          MOUI_A11Y_STATE_BUSY,
      MOUI_A11Y_TRISTATE_TRUE, MOUI_A11Y_TRISTATE_TRUE);
  check(report, "linux-state-bitset",
        (uint32_t)actual_bits == expected_bits);
  check(report, "linux-state-bitset-disabled",
        moui_a11y_core_linux_state_bitset(0, MOUI_A11Y_TRISTATE_FALSE,
                                          MOUI_A11Y_TRISTATE_FALSE) == 0);
  check(report, "invalid-role-mappings",
        strcmp(moui_a11y_core_role_label(99), "invalid") == 0 &&
            strcmp(moui_a11y_core_macos_role(99), "AXUnknown") == 0 &&
            moui_a11y_core_windows_control_type(99) == 0 &&
            moui_a11y_core_linux_role(99) == 67 &&
            strcmp(moui_a11y_core_ios_trait(99), "none") == 0);
}

static void check_engine(TestReport *report, int32_t platform_code) {
  MouiA11yEngine *engine = moui_a11y_core_create(platform_code);
  check(report, "engine-create", engine != NULL);
  if (engine == NULL) {
    return;
  }
  check(report, "publish-revision-one",
        publish_revision_one(engine) == MOUI_A11Y_OK);
  check(report, "revision-one-value", moui_a11y_core_live_revision(engine) == 1);
  check(report, "publish-count-one", moui_a11y_core_publish_count(engine) == 1);
  check(report, "live-node-count-one",
        moui_a11y_core_live_node_count(engine) == 5);
  check(report, "created-five", moui_a11y_core_last_created(engine) == 5);
  check(report, "retained-zero", moui_a11y_core_last_retained(engine) == 0);
  check(report, "pruned-zero", moui_a11y_core_last_pruned(engine) == 0);
  check(report, "preorder-parent-links",
        moui_a11y_core_parent_index(engine, 0) == -1 &&
            moui_a11y_core_parent_index(engine, 1) == 0 &&
            moui_a11y_core_find_first_child(engine, 0) == 1);
  check(report, "lookup-node",
        moui_a11y_core_lookup_node(engine, (const uint8_t *)"field", 5) == 4);
  check(report, "hit-test-deepest",
        moui_a11y_core_hit_test(engine, 20.0, 20.0) == 1);

  check(report, "publish-revision-two",
        publish_revision_two(engine) == MOUI_A11Y_OK);
  check(report, "revision-two-value", moui_a11y_core_live_revision(engine) == 2);
  check(report, "created-zero-on-retain",
        moui_a11y_core_last_created(engine) == 0);
  check(report, "retained-three", moui_a11y_core_last_retained(engine) == 3);
  check(report, "pruned-two", moui_a11y_core_last_pruned(engine) == 2);
  check(report, "live-node-count-two",
        moui_a11y_core_live_node_count(engine) == 3);
  check(report, "pruned-node-lookup",
        moui_a11y_core_lookup_node(engine, (const uint8_t *)"field", 5) == -1);
  check(report, "stale-publish-rejected",
        moui_a11y_core_publish_begin(engine, 2, 1) ==
            MOUI_A11Y_STALE_REVISION);

  check(report, "publish-revision-three",
        publish_revision_three(engine) == MOUI_A11Y_OK);
  check(report, "revision-three-value", moui_a11y_core_live_revision(engine) == 3);
  check(report, "live-node-count-three",
        moui_a11y_core_live_node_count(engine) == 7);

  check(report, "focus-roundtrip",
        moui_a11y_core_focus(engine, 3, (const uint8_t *)"status", 6) ==
            MOUI_A11Y_OK);
  check(report, "focus-queue-count",
        moui_a11y_core_focus_request_count(engine) == 1);
  int32_t focus_revision = 0;
  const uint8_t *focus_id = NULL;
  int32_t focus_len = 0;
  check(report, "focus-queue-content",
        moui_a11y_core_focus_request_at(engine, 0, &focus_revision, &focus_id,
                                        &focus_len) == 1 &&
            focus_revision == 3 && focus_len == 6 &&
            memcmp(focus_id, "status", 6) == 0);
  check(report, "stale-focus-rejected",
        moui_a11y_core_focus(engine, 2, (const uint8_t *)"status", 6) ==
            MOUI_A11Y_STALE_REVISION);
  check(report, "invalid-focus-rejected",
        moui_a11y_core_focus(engine, 3, (const uint8_t *)"missing", 7) ==
            MOUI_A11Y_INVALID_NODE);
  check(report, "disabled-focus-rejected",
        moui_a11y_core_focus(engine, 3, (const uint8_t *)"disabled", 8) ==
            MOUI_A11Y_DISABLED_NODE);
  check(report, "unsupported-focus-rejected",
        moui_a11y_core_focus(engine, 3, (const uint8_t *)"root", 4) ==
            MOUI_A11Y_UNSUPPORTED_ACTION);
  moui_a11y_core_discard_last_focus_request(engine);
  check(report, "discard-last-focus",
        moui_a11y_core_focus_request_count(engine) == 0);

  check(report, "announce-polite-queue",
        moui_a11y_core_announce(engine, NULL, 0, 0,
                                (const uint8_t *)"Polite announcement", 19,
                                MOUI_A11Y_PRIORITY_POLITE) == MOUI_A11Y_OK);
  check(report, "announce-assertive-queue",
        moui_a11y_core_announce(engine, NULL, 0, 0,
                                (const uint8_t *)"Assertive announcement", 22,
                                MOUI_A11Y_PRIORITY_ASSERTIVE) == MOUI_A11Y_OK);
  check(report, "empty-announcement-rejected",
        moui_a11y_core_announce(engine, NULL, 0, 0, (const uint8_t *)"", 0,
                                MOUI_A11Y_PRIORITY_POLITE) ==
            MOUI_A11Y_EMPTY_MESSAGE);
  check(report, "live-region-announcement",
        moui_a11y_core_announce(engine, (const uint8_t *)"status", 6, 1,
                                (const uint8_t *)"Status changed", 14,
                                MOUI_A11Y_PRIORITY_POLITE) == MOUI_A11Y_OK);
  check(report, "live-region-priority-mismatch",
        moui_a11y_core_announce(engine, (const uint8_t *)"status", 6, 1,
                                (const uint8_t *)"Wrong priority", 14,
                                MOUI_A11Y_PRIORITY_ASSERTIVE) ==
            MOUI_A11Y_HOST_REJECTED);
  check(report, "silent-live-region-rejected",
        moui_a11y_core_announce(engine, (const uint8_t *)"save", 4, 1,
                                (const uint8_t *)"Silent", 6,
                                MOUI_A11Y_PRIORITY_POLITE) ==
            MOUI_A11Y_SILENT_LIVE_REGION);
  check(report, "announcement-queue-count",
        moui_a11y_core_announcement_count(engine) == 3);
  int32_t ann_node_index = -1;
  const uint8_t *ann_message = NULL;
  int32_t ann_len = 0;
  int32_t ann_priority = -1;
  check(report, "announcement-queue-content",
        moui_a11y_core_announcement_at(engine, 1, &ann_node_index, &ann_message,
                                       &ann_len, &ann_priority) == 1 &&
            ann_node_index == -1 && ann_len == 22 && ann_priority ==
            MOUI_A11Y_PRIORITY_ASSERTIVE &&
            memcmp(ann_message, "Assertive announcement", 22) == 0);
  check(report, "discard-last-announcement",
        moui_a11y_core_discard_last_announcement(engine) == MOUI_A11Y_OK &&
            moui_a11y_core_announcement_count(engine) == 2);

  const uint8_t *before_value = NULL;
  int32_t before_value_len = 0;
  const MouiA11yNodeView *field_before =
      moui_a11y_core_live_node(engine, moui_a11y_core_lookup_node(
                                          engine, (const uint8_t *)"field", 5));
  if (field_before != NULL) {
    before_value = field_before->value;
    before_value_len = field_before->value_len;
  }
  check(report, "press-action-roundtrip",
        moui_a11y_core_enqueue_action(engine, 3, (const uint8_t *)"save", 4,
                                      MOUI_A11Y_ACTION_PRESS, NULL, 0, 0) ==
            MOUI_A11Y_OK);
  check(report, "setvalue-action-roundtrip",
        moui_a11y_core_enqueue_action(
            engine, 3, (const uint8_t *)"field", 5,
            MOUI_A11Y_ACTION_SET_VALUE, (const uint8_t *)"Ada Lovelace", 12,
            1) == MOUI_A11Y_OK);
  check(report, "toggle-action-roundtrip",
        moui_a11y_core_enqueue_action(engine, 3, (const uint8_t *)"check", 5,
                                      MOUI_A11Y_ACTION_TOGGLE, NULL, 0, 0) ==
            MOUI_A11Y_OK);
  check(report, "action-queue-count",
        moui_a11y_core_action_request_count(engine) == 3);
  int32_t action_revision = 0;
  const uint8_t *action_id = NULL;
  int32_t action_id_len = 0;
  int32_t action_code = -1;
  const uint8_t *action_value = NULL;
  int32_t action_value_len = 0;
  int32_t action_has_value = -1;
  check(report, "action-queue-content",
        moui_a11y_core_action_request_at(
            engine, 1, &action_revision, &action_id, &action_id_len,
            &action_code, &action_value, &action_value_len,
            &action_has_value) == 1 &&
            action_revision == 3 && action_id_len == 5 &&
            memcmp(action_id, "field", 5) == 0 &&
            action_code == MOUI_A11Y_ACTION_SET_VALUE &&
            action_has_value == 1 && action_value_len == 12 &&
            memcmp(action_value, "Ada Lovelace", 12) == 0);
  check(report, "stale-action-rejected",
        moui_a11y_core_enqueue_action(engine, 2, (const uint8_t *)"save", 4,
                                      MOUI_A11Y_ACTION_PRESS, NULL, 0, 0) ==
            MOUI_A11Y_STALE_REVISION);
  check(report, "invalid-action-rejected",
        moui_a11y_core_enqueue_action(engine, 3, (const uint8_t *)"missing", 7,
                                      MOUI_A11Y_ACTION_PRESS, NULL, 0, 0) ==
            MOUI_A11Y_INVALID_NODE);
  check(report, "disabled-action-rejected",
        moui_a11y_core_enqueue_action(engine, 3, (const uint8_t *)"disabled", 8,
                                      MOUI_A11Y_ACTION_PRESS, NULL, 0, 0) ==
            MOUI_A11Y_DISABLED_NODE);
  check(report, "unsupported-action-rejected",
        moui_a11y_core_enqueue_action(engine, 3, (const uint8_t *)"field", 5,
                                      MOUI_A11Y_ACTION_INCREMENT, NULL, 0, 0) ==
            MOUI_A11Y_UNSUPPORTED_ACTION);
  check(report, "missing-value-rejected",
        moui_a11y_core_enqueue_action(engine, 3, (const uint8_t *)"field", 5,
                                      MOUI_A11Y_ACTION_SET_VALUE, NULL, 0, 0) ==
            MOUI_A11Y_MISSING_VALUE);
  check(report, "not-checkable-rejected",
        moui_a11y_core_enqueue_action(engine, 3,
                                      (const uint8_t *)"toggle-bad", 10,
                                      MOUI_A11Y_ACTION_TOGGLE, NULL, 0, 0) ==
            MOUI_A11Y_NOT_CHECKABLE);
  check(report, "all-action-mask-bounded",
        action_mask_supported_all() == (1 << MOUI_A11Y_ACTION_COUNT) - 1);

  const MouiA11yNodeView *field_after =
      moui_a11y_core_live_node(engine, moui_a11y_core_lookup_node(
                                          engine, (const uint8_t *)"field", 5));
  check(report, "action-does-not-mutate-tree",
        field_after != NULL && field_before != NULL &&
            field_after->value_len == before_value_len &&
            memcmp(field_after->value, before_value,
                   (size_t)before_value_len) == 0 &&
            field_after->state_flags == field_before->state_flags);
  check(report, "focus-does-not-mutate-tree",
        moui_a11y_core_find_focused_node(engine) == -1);
  check(report, "queue-does-not-change-revision",
        moui_a11y_core_live_revision(engine) == 3 &&
            moui_a11y_core_live_node_count(engine) == 7);

  check(report, "publish-revision-four",
        publish_revision_four(engine) == MOUI_A11Y_OK);
  check(report, "revision-four-value", moui_a11y_core_live_revision(engine) == 4);
  check(report, "rollback-after-native-rejection",
        moui_a11y_core_publish_rollback(engine) == MOUI_A11Y_OK &&
            moui_a11y_core_live_revision(engine) == 3 &&
            moui_a11y_core_live_node_count(engine) == 7);
  check(report, "publish-after-rollback",
        publish_revision_four(engine) == MOUI_A11Y_OK &&
            moui_a11y_core_live_revision(engine) == 4);
  moui_a11y_core_dispose(engine);
  moui_a11y_core_dispose(NULL);
  check(report, "dispose-safe-null", 1);
}

static int32_t parse_platform(const char *name) {
  if (name == NULL) {
    return MOUI_A11Y_PLATFORM_LINUX;
  }
  if (strcmp(name, "macos") == 0) {
    return MOUI_A11Y_PLATFORM_MACOS;
  }
  if (strcmp(name, "windows") == 0) {
    return MOUI_A11Y_PLATFORM_WINDOWS;
  }
  if (strcmp(name, "ios") == 0) {
    return MOUI_A11Y_PLATFORM_IOS;
  }
  return MOUI_A11Y_PLATFORM_LINUX;
}

static void write_json_string(FILE *file, const char *text) {
  fputc('"', file);
  for (const char *cursor = text; *cursor != '\0'; cursor++) {
    unsigned char value = (unsigned char)*cursor;
    if (value == '"') {
      fputs("\\\"", file);
    } else if (value == '\\') {
      fputs("\\\\", file);
    } else if (value == '\n') {
      fputs("\\n", file);
    } else {
      fputc((int)value, file);
    }
  }
  fputc('"', file);
}

int main(int argc, char **argv) {
  const char *platform_name = argc > 1 ? argv[1] : "linux";
  const char *out_path = argc > 2 ? argv[2] : "host-engine-report.json";
  int32_t platform_code = parse_platform(platform_name);
  TestReport report = {0};
  report.platform = platform_name;
  check_mappings(&report);
  check_engine(&report, platform_code);
  FILE *file = fopen(out_path, "wb");
  if (file == NULL) {
    fprintf(stderr, "cannot write host engine report: %s\n", out_path);
    return 1;
  }
  fprintf(file, "{\n");
  fprintf(file, "  \"schemaVersion\": 1,\n");
  fprintf(file, "  \"kind\": \"moui-sun-accessibility-host-engine-test\",\n");
  fprintf(file, "  \"platform\": ");
  write_json_string(file, platform_name);
  fprintf(file, ",\n");
  fprintf(file, "  \"engineAvailable\": true,\n");
  fprintf(file, "  \"checks\": %d,\n", report.count);
  fprintf(file, "  \"passed\": %d,\n", report.passed);
  fprintf(file, "  \"failed\": %d,\n", report.count - report.passed);
  fprintf(file, "  \"checkStatuses\": [\n");
  for (int32_t index = 0; index < report.count; index++) {
    fprintf(file, "    {\"id\": ");
    write_json_string(file, report.checks[index].id);
    fprintf(file, ", \"status\": ");
    write_json_string(file,
                      report.checks[index].passed ? "pass" : "fail");
    fprintf(file, "}%s\n", index + 1 < report.count ? "," : "");
  }
  fprintf(file, "  ]\n}\n");
  fclose(file);
  printf("checks=%d passed=%d failed=%d\n", report.count, report.passed,
         report.count - report.passed);
  return report.passed == report.count ? 0 : 1;
}
