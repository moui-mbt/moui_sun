#include "accessibility_engine.h"

#include <math.h>
#include <stdlib.h>
#include <string.h>

typedef struct MouiAnnouncementRecord {
  int32_t node_index;
  uint8_t message[MOUI_A11Y_MAX_MESSAGE_BYTES + 1];
  int32_t message_len;
  int32_t priority;
} MouiAnnouncementRecord;

typedef struct MouiFocusRecord {
  int32_t revision;
  int32_t node_index;
  uint8_t node_id[MOUI_A11Y_MAX_ID_BYTES + 1];
  int32_t node_id_len;
} MouiFocusRecord;

typedef struct MouiActionRecord {
  int32_t revision;
  int32_t node_index;
  uint8_t node_id[MOUI_A11Y_MAX_ID_BYTES + 1];
  int32_t node_id_len;
  int32_t action;
  uint8_t value[MOUI_A11Y_MAX_VALUE_BYTES + 1];
  int32_t value_len;
  int32_t has_value;
} MouiActionRecord;

struct MouiA11yEngine {
  int32_t platform;
  MouiA11yNodeView *live;
  MouiA11yNodeView *staging;
  int32_t live_count;
  int32_t staging_count;
  int32_t staging_expected;
  int32_t staging_error;
  int32_t live_revision;
  int32_t publish_count;
  int32_t last_created;
  int32_t last_retained;
  int32_t last_pruned;
  int32_t last_focus_count;
  int32_t committed;
  int32_t committed_previous_count;
  int32_t committed_previous_revision;
  int32_t committed_previous_publish_count;
  int32_t committed_previous_created;
  int32_t committed_previous_retained;
  int32_t committed_previous_pruned;
  int32_t committed_previous_focus_count;
  char reason[256];
  MouiAnnouncementRecord announcements[MOUI_A11Y_MAX_QUEUE];
  int32_t announcement_count;
  MouiFocusRecord focus_requests[MOUI_A11Y_MAX_QUEUE];
  int32_t focus_request_count;
  MouiActionRecord action_requests[MOUI_A11Y_MAX_QUEUE];
  int32_t action_request_count;
};

static const char *const kRoleLabels[MOUI_A11Y_ROLE_COUNT] = {
    "button",      "checkbox",   "radio",       "toggle",    "text_field",
    "static_text", "slider",     "list",        "list_item", "dialog",
    "image",       "link",       "progress",    "group",     "scroll_area",
    "custom"};

static const char *const kMacRoles[MOUI_A11Y_ROLE_COUNT] = {
    "AXButton",      "AXCheckBox",   "AXRadioButton", "AXCheckBox",
    "AXTextField",   "AXStaticText", "AXSlider",      "AXList",
    "AXRow",         "AXWindow",     "AXImage",       "AXLink",
    "AXProgressIndicator", "AXGroup", "AXScrollArea", "AXUnknown"};

static const int32_t kWindowsControlTypes[MOUI_A11Y_ROLE_COUNT] = {
    50000, /* Button */
    50002, /* CheckBox */
    50013, /* RadioButton */
    50000, /* Toggle -> Button with Toggle pattern */
    50004, /* Edit */
    50020, /* Text */
    50015, /* Slider */
    50008, /* List */
    50007, /* ListItem */
    50032, /* Window (dialog) */
    50006, /* Image */
    50005, /* Hyperlink */
    50012, /* ProgressBar */
    50026, /* Group */
    50033, /* Pane (scroll area) */
    50025  /* Custom */
};

static const int32_t kLinuxRoles[MOUI_A11Y_ROLE_COUNT] = {
    43,  /* ATSPI_ROLE_PUSH_BUTTON */
    7,   /* ATSPI_ROLE_CHECK_BOX */
    44,  /* ATSPI_ROLE_RADIO_BUTTON */
    62,  /* ATSPI_ROLE_TOGGLE_BUTTON */
    79,  /* ATSPI_ROLE_ENTRY */
    116, /* ATSPI_ROLE_LABEL */
    51,  /* ATSPI_ROLE_SLIDER */
    31,  /* ATSPI_ROLE_LIST */
    32,  /* ATSPI_ROLE_LIST_ITEM */
    16,  /* ATSPI_ROLE_DIALOG */
    27,  /* ATSPI_ROLE_IMAGE */
    88,  /* ATSPI_ROLE_LINK */
    42,  /* ATSPI_ROLE_PROGRESS_BAR */
    99,  /* ATSPI_ROLE_GROUPING */
    49,  /* ATSPI_ROLE_SCROLL_PANE */
    67   /* ATSPI_ROLE_UNKNOWN (custom) */
};

static const char *const kActionLabels[MOUI_A11Y_ACTION_COUNT] = {
    "press", "focus", "toggle", "set_value", "increment",
    "decrement", "scroll", "show_menu", "dismiss"};

static const char *const kMacActions[MOUI_A11Y_ACTION_COUNT] = {
    "press", "focus", "toggle", "setValue", "increment",
    "decrement", "scroll", "showMenu", "dismiss"};

static const char *const kWindowsActions[MOUI_A11Y_ACTION_COUNT] = {
    "invoke", "focus", "toggle", "setValue", "increment",
    "decrement", "scroll", "showMenu", "dismiss"};

static const char *const kLinuxActions[MOUI_A11Y_ACTION_COUNT] = {
    "click", "focus", "toggle", "set-value", "increment",
    "decrement", "scroll", "show-menu", "dismiss"};

/* UIKit accessibility trait tokens. UIAccessibilityTrait bit values are
 * runtime constants, so the mapping table records the trait names the shim
 * composes into accessibilityTraits. */
static const char *const kIosTraits[MOUI_A11Y_ROLE_COUNT] = {
    "button",     "selected",   "selected", "adjustable", "textField",
    "staticText", "adjustable", "none",     "none",       "none",
    "image",      "link",       "none",     "none",       "scrollable",
    "none"};

static const char *const kIosActions[MOUI_A11Y_ACTION_COUNT] = {
    "press", "focus", "toggle", "setValue", "increment",
    "decrement", "scroll", "showMenu", "dismiss"};

/* Android widget class names compose the bounded engine roles without
 * claiming that a platform accessibility service or inspector is attached. */
static const char *const kAndroidRoles[MOUI_A11Y_ROLE_COUNT] = {
    "android.widget.Button",     "android.widget.CheckBox",
    "android.widget.RadioButton", "android.widget.Switch",
    "android.widget.EditText",   "android.widget.TextView",
    "android.widget.SeekBar",    "android.widget.ListView",
    "android.widget.ListView",   "android.app.Dialog",
    "android.widget.ImageView",  "android.widget.TextView",
    "android.widget.ProgressBar", "android.view.ViewGroup",
    "android.widget.ScrollView", "android.view.View"};

/* Only codes with an honest Android AccessibilityNodeInfo action are named.
 * Toggle, Increment, Decrement, Scroll, ShowMenu, and Dismiss stay
 * unsupported until a real bounded code exists for them. */
static const char *const kAndroidActions[MOUI_A11Y_ACTION_COUNT] = {
    "ACTION_CLICK", "ACTION_ACCESSIBILITY_FOCUS", "",
    "ACTION_SET_TEXT", "", "", "", "", ""};

/* Canonical HarmonyOS ArkUI adapter mapping tokens. These strings and the
 * advertised action subset are source-only declarations checked by the
 * portable host seam; ArkUI runtime acceptance remains unobserved until an
 * OHOS build and device/emulator proof exist. */
static const char *const kHarmonyComponentTypes[MOUI_A11Y_ROLE_COUNT] = {
    "Button",          "Checkbox",   "Radio",     "Toggle",
    "TextInput",       "Text",       "Slider",    "List",
    "ListItem",        "Dialog",     "Image",     "Link",
    "Progress",        "Group",      "ScrollArea", "Custom"};

static const char *const kHarmonyActions[MOUI_A11Y_ACTION_COUNT] = {
    "ARKUI_ACCESSIBILITY_ACTION_CLICK",
    "ARKUI_ACCESSIBILITY_ACTION_GAIN_ACCESSIBILITY_FOCUS",
    "",
    "",
    "",
    "",
    "ARKUI_ACCESSIBILITY_ACTION_SCROLL_FORWARD",
    "",
    ""};

static void set_reason(MouiA11yEngine *engine, const char *message) {
  if (engine == NULL) {
    return;
  }
  size_t length = strlen(message);
  if (length > sizeof(engine->reason) - 1) {
    length = sizeof(engine->reason) - 1;
  }
  memcpy(engine->reason, message, length);
  engine->reason[length] = '\0';
}

static int32_t valid_role(int32_t role) {
  return role >= 0 && role < MOUI_A11Y_ROLE_COUNT;
}

static int32_t valid_action(int32_t action) {
  return action >= 0 && action < MOUI_A11Y_ACTION_COUNT;
}

static int32_t valid_priority(int32_t priority) {
  return priority == MOUI_A11Y_PRIORITY_POLITE ||
         priority == MOUI_A11Y_PRIORITY_ASSERTIVE;
}

static int32_t valid_state(int32_t flags,
                           int32_t checked,
                           int32_t expanded,
                           int32_t live_region) {
  if ((flags & ~0x1F) != 0) {
    return 0;
  }
  if (checked < MOUI_A11Y_TRISTATE_NONE ||
      checked > MOUI_A11Y_TRISTATE_TRUE) {
    return 0;
  }
  if (expanded < MOUI_A11Y_TRISTATE_NONE ||
      expanded > MOUI_A11Y_TRISTATE_TRUE) {
    return 0;
  }
  return live_region >= MOUI_A11Y_LIVE_OFF &&
         live_region <= MOUI_A11Y_LIVE_ASSERTIVE;
}

static int32_t valid_bounds(double x, double y, double width, double height) {
  return isfinite(x) && isfinite(y) && isfinite(width) && isfinite(height) &&
         width > 0.0 && height > 0.0;
}

static int32_t copy_string(uint8_t *destination,
                           int32_t capacity,
                           const uint8_t *source,
                           int32_t length) {
  if (length < 0 || length > capacity || source == NULL) {
    return 0;
  }
  for (int32_t index = 0; index < length; index++) {
    if (source[index] == 0) {
      return 0;
    }
  }
  if (length > 0) {
    memcpy(destination, source, (size_t)length);
  }
  destination[length] = 0;
  return 1;
}

static int32_t string_equals(const uint8_t *left,
                             int32_t left_len,
                             const uint8_t *right,
                             int32_t right_len) {
  if (left_len != right_len) {
    return 0;
  }
  if (left_len == 0) {
    return 1;
  }
  return memcmp(left, right, (size_t)left_len) == 0;
}

MouiA11yEngine *moui_a11y_core_create(int32_t platform) {
  if (platform < MOUI_A11Y_PLATFORM_MACOS ||
      platform > MOUI_A11Y_PLATFORM_HARMONYOS) {
    return NULL;
  }
  MouiA11yEngine *engine = (MouiA11yEngine *)calloc(1, sizeof(MouiA11yEngine));
  if (engine == NULL) {
    return NULL;
  }
  engine->live = (MouiA11yNodeView *)calloc(
      MOUI_A11Y_MAX_NODES, sizeof(MouiA11yNodeView));
  engine->staging = (MouiA11yNodeView *)calloc(
      MOUI_A11Y_MAX_NODES, sizeof(MouiA11yNodeView));
  if (engine->live == NULL || engine->staging == NULL) {
    free(engine->live);
    free(engine->staging);
    free(engine);
    return NULL;
  }
  engine->platform = platform;
  engine->staging_error = MOUI_A11Y_OK;
  set_reason(engine, "host engine constructed");
  return engine;
}

void moui_a11y_core_dispose(MouiA11yEngine *engine) {
  if (engine == NULL) {
    return;
  }
  free(engine->live);
  free(engine->staging);
  free(engine);
}

int32_t moui_a11y_core_publish_begin(MouiA11yEngine *engine,
                                     int32_t revision,
                                     int32_t node_count) {
  if (engine == NULL) {
    return MOUI_A11Y_UNSUPPORTED;
  }
  if (node_count < 1 || node_count > MOUI_A11Y_MAX_NODES) {
    set_reason(engine, "publish node count is outside the bounded range");
    engine->staging_error = MOUI_A11Y_INVALID_TREE;
    return MOUI_A11Y_INVALID_TREE;
  }
  if (revision != engine->live_revision + 1) {
    set_reason(engine, "publish revision is not the next revision");
    engine->staging_error = MOUI_A11Y_STALE_REVISION;
    return MOUI_A11Y_STALE_REVISION;
  }
  engine->staging_count = 0;
  engine->staging_expected = node_count;
  engine->staging_error = MOUI_A11Y_OK;
  memset(engine->staging, 0, (size_t)node_count * sizeof(MouiA11yNodeView));
  return MOUI_A11Y_OK;
}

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
    int32_t parent_index) {
  if (engine == NULL) {
    return MOUI_A11Y_UNSUPPORTED;
  }
  if (engine->staging_error != MOUI_A11Y_OK) {
    return engine->staging_error;
  }
  int32_t index = engine->staging_count;
  if (index >= engine->staging_expected || index >= MOUI_A11Y_MAX_NODES) {
    set_reason(engine, "more nodes supplied than announced in publish_begin");
    engine->staging_error = MOUI_A11Y_INVALID_TREE;
    return engine->staging_error;
  }
  if (id_len <= 0 || id_len > MOUI_A11Y_MAX_ID_BYTES) {
    set_reason(engine, "node id is empty or exceeds the byte limit");
    engine->staging_error = MOUI_A11Y_INVALID_TREE;
    return engine->staging_error;
  }
  if (!valid_role(role)) {
    set_reason(engine, "node role is outside the bounded catalog");
    engine->staging_error = MOUI_A11Y_INVALID_TREE;
    return engine->staging_error;
  }
  if (!valid_state(state_flags, checked, expanded, live_region)) {
    set_reason(engine, "node state is outside the bounded encoding");
    engine->staging_error = MOUI_A11Y_INVALID_TREE;
    return engine->staging_error;
  }
  if (!valid_bounds(x, y, width, height)) {
    set_reason(engine, "node bounds are non-finite or non-positive");
    engine->staging_error = MOUI_A11Y_INVALID_TREE;
    return engine->staging_error;
  }
  if ((action_mask & ~((1 << MOUI_A11Y_ACTION_COUNT) - 1)) != 0) {
    set_reason(engine, "node action mask is outside the bounded catalog");
    engine->staging_error = MOUI_A11Y_INVALID_TREE;
    return engine->staging_error;
  }
  if (index == 0) {
    if (parent_index != -1) {
      set_reason(engine, "root node must have no parent index");
      engine->staging_error = MOUI_A11Y_INVALID_TREE;
      return engine->staging_error;
    }
  } else if (parent_index < 0 || parent_index >= index) {
    set_reason(engine, "non-root node parent must precede the node");
    engine->staging_error = MOUI_A11Y_INVALID_TREE;
    return engine->staging_error;
  }
  MouiA11yNodeView *node = &engine->staging[index];
  if (!copy_string(node->id, MOUI_A11Y_MAX_ID_BYTES, id, id_len) ||
      !copy_string(node->label, MOUI_A11Y_MAX_LABEL_BYTES, label, label_len) ||
      !copy_string(node->description, MOUI_A11Y_MAX_DESCRIPTION_BYTES,
                   description, description_len) ||
      !copy_string(node->value, MOUI_A11Y_MAX_VALUE_BYTES, value, value_len)) {
    set_reason(engine, "node text exceeds limits or contains a NUL byte");
    engine->staging_error = MOUI_A11Y_INVALID_TREE;
    return engine->staging_error;
  }
  for (int32_t prior = 0; prior < index; prior++) {
    if (string_equals(engine->staging[prior].id, engine->staging[prior].id_len,
                      node->id, node->id_len)) {
      set_reason(engine, "duplicate node id in staged tree");
      engine->staging_error = MOUI_A11Y_INVALID_TREE;
      return engine->staging_error;
    }
  }
  node->parent_index = parent_index;
  node->role = role;
  node->id_len = id_len;
  node->label_len = label_len;
  node->description_len = description_len;
  node->value_len = value_len;
  node->x = x;
  node->y = y;
  node->width = width;
  node->height = height;
  node->state_flags = state_flags;
  node->checked = checked;
  node->expanded = expanded;
  node->live_region = live_region;
  node->action_mask = action_mask;
  node->child_count = 0;
  if (parent_index >= 0) {
    MouiA11yNodeView *parent = &engine->staging[parent_index];
    if (parent->child_count >= MOUI_A11Y_MAX_CHILDREN) {
      set_reason(engine, "node child count exceeds the bounded limit");
      engine->staging_error = MOUI_A11Y_INVALID_TREE;
      return engine->staging_error;
    }
    parent->child_indices[parent->child_count] = index;
    parent->child_count += 1;
  }
  int32_t depth = 0;
  int32_t cursor = parent_index;
  while (cursor >= 0) {
    depth += 1;
    cursor = engine->staging[cursor].parent_index;
  }
  if (depth > MOUI_A11Y_MAX_DEPTH) {
    set_reason(engine, "node depth exceeds the bounded limit");
    engine->staging_error = MOUI_A11Y_INVALID_TREE;
    return engine->staging_error;
  }
  engine->staging_count += 1;
  return MOUI_A11Y_OK;
}

static int32_t staging_contains_id(const MouiA11yNodeView *nodes,
                                   int32_t count,
                                   const uint8_t *id,
                                   int32_t id_len) {
  for (int32_t index = 0; index < count; index++) {
    if (string_equals(nodes[index].id, nodes[index].id_len, id, id_len)) {
      return 1;
    }
  }
  return 0;
}

int32_t moui_a11y_core_publish_commit(MouiA11yEngine *engine) {
  if (engine == NULL) {
    return MOUI_A11Y_UNSUPPORTED;
  }
  if (engine->staging_error != MOUI_A11Y_OK) {
    return engine->staging_error;
  }
  if (engine->staging_count != engine->staging_expected ||
      engine->staging_count < 1) {
    set_reason(engine, "staged tree node count does not match publish_begin");
    return MOUI_A11Y_INVALID_TREE;
  }
  int32_t focused = 0;
  for (int32_t index = 0; index < engine->staging_count; index++) {
    if (engine->staging[index].state_flags & MOUI_A11Y_STATE_FOCUSED) {
      focused += 1;
    }
  }
  if (focused > 1) {
    set_reason(engine, "staged tree has more than one focused node");
    return MOUI_A11Y_INVALID_TREE;
  }

  int32_t created = 0;
  int32_t retained = 0;
  int32_t pruned = 0;
  for (int32_t index = 0; index < engine->staging_count; index++) {
    const MouiA11yNodeView *node = &engine->staging[index];
    if (staging_contains_id(engine->live, engine->live_count, node->id,
                            node->id_len)) {
      retained += 1;
    } else {
      created += 1;
    }
  }
  for (int32_t index = 0; index < engine->live_count; index++) {
    const MouiA11yNodeView *node = &engine->live[index];
    if (!staging_contains_id(engine->staging, engine->staging_count, node->id,
                             node->id_len)) {
      pruned += 1;
    }
  }

  MouiA11yNodeView *old_live = engine->live;
  engine->live = engine->staging;
  engine->staging = old_live;
  engine->committed_previous_count = engine->live_count;
  engine->committed_previous_revision = engine->live_revision;
  engine->committed_previous_publish_count = engine->publish_count;
  engine->committed_previous_created = engine->last_created;
  engine->committed_previous_retained = engine->last_retained;
  engine->committed_previous_pruned = engine->last_pruned;
  engine->committed_previous_focus_count = engine->last_focus_count;
  engine->committed = 1;
  engine->live_count = engine->staging_count;
  engine->live_revision += 1;
  engine->publish_count += 1;
  engine->last_created = created;
  engine->last_retained = retained;
  engine->last_pruned = pruned;
  engine->last_focus_count = focused;
  engine->staging_count = 0;
  engine->staging_expected = 0;
  engine->staging_error = MOUI_A11Y_OK;
  set_reason(engine, "published");
  return MOUI_A11Y_OK;
}

int32_t moui_a11y_core_publish_rollback(MouiA11yEngine *engine) {
  if (engine == NULL || !engine->committed) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  MouiA11yNodeView *current_live = engine->live;
  engine->live = engine->staging;
  engine->staging = current_live;
  engine->live_count = engine->committed_previous_count;
  engine->live_revision = engine->committed_previous_revision;
  engine->publish_count = engine->committed_previous_publish_count;
  engine->last_created = engine->committed_previous_created;
  engine->last_retained = engine->committed_previous_retained;
  engine->last_pruned = engine->committed_previous_pruned;
  engine->last_focus_count = engine->committed_previous_focus_count;
  engine->staging_count = 0;
  engine->staging_expected = 0;
  engine->staging_error = MOUI_A11Y_OK;
  engine->committed = 0;
  set_reason(engine, "publish rolled back after native rejection");
  return MOUI_A11Y_OK;
}

int32_t moui_a11y_core_discard_last_announcement(MouiA11yEngine *engine) {
  if (engine == NULL || engine->announcement_count <= 0) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  engine->announcement_count -= 1;
  set_reason(engine, "last announcement discarded after native rejection");
  return MOUI_A11Y_OK;
}

int32_t moui_a11y_core_discard_last_focus_request(MouiA11yEngine *engine) {
  if (engine == NULL || engine->focus_request_count <= 0) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  engine->focus_request_count -= 1;
  set_reason(engine, "last focus request discarded after native rejection");
  return MOUI_A11Y_OK;
}

int32_t moui_a11y_core_discard_last_action_request(MouiA11yEngine *engine) {
  if (engine == NULL || engine->action_request_count <= 0) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  engine->action_request_count -= 1;
  set_reason(engine, "last action request discarded after native rejection");
  return MOUI_A11Y_OK;
}

int32_t moui_a11y_core_live_revision(const MouiA11yEngine *engine) {
  return engine == NULL ? 0 : engine->live_revision;
}

int32_t moui_a11y_core_publish_count(const MouiA11yEngine *engine) {
  return engine == NULL ? 0 : engine->publish_count;
}

int32_t moui_a11y_core_live_node_count(const MouiA11yEngine *engine) {
  return engine == NULL ? 0 : engine->live_count;
}

int32_t moui_a11y_core_last_created(const MouiA11yEngine *engine) {
  return engine == NULL ? 0 : engine->last_created;
}

int32_t moui_a11y_core_last_retained(const MouiA11yEngine *engine) {
  return engine == NULL ? 0 : engine->last_retained;
}

int32_t moui_a11y_core_last_pruned(const MouiA11yEngine *engine) {
  return engine == NULL ? 0 : engine->last_pruned;
}

int32_t moui_a11y_core_last_focus_count(const MouiA11yEngine *engine) {
  return engine == NULL ? 0 : engine->last_focus_count;
}

const MouiA11yNodeView *moui_a11y_core_live_node(const MouiA11yEngine *engine,
                                                 int32_t index) {
  if (engine == NULL || index < 0 || index >= engine->live_count) {
    return NULL;
  }
  return &engine->live[index];
}

int32_t moui_a11y_core_lookup_node(const MouiA11yEngine *engine,
                                   const uint8_t *id,
                                   int32_t id_len) {
  if (engine == NULL || id == NULL || id_len <= 0 ||
      id_len > MOUI_A11Y_MAX_ID_BYTES) {
    return -1;
  }
  for (int32_t index = 0; index < engine->live_count; index++) {
    if (string_equals(engine->live[index].id, engine->live[index].id_len, id,
                      id_len)) {
      return index;
    }
  }
  return -1;
}

int32_t moui_a11y_core_parent_index(const MouiA11yEngine *engine,
                                    int32_t index) {
  if (engine == NULL || index < 0 || index >= engine->live_count) {
    return -1;
  }
  return engine->live[index].parent_index;
}

int32_t moui_a11y_core_find_parent_node(const MouiA11yEngine *engine,
                                        int32_t child_index) {
  return moui_a11y_core_parent_index(engine, child_index);
}

int32_t moui_a11y_core_find_first_child(const MouiA11yEngine *engine,
                                        int32_t parent_index) {
  if (engine == NULL || parent_index < 0 ||
      parent_index >= engine->live_count ||
      engine->live[parent_index].child_count <= 0) {
    return -1;
  }
  return engine->live[parent_index].child_indices[0];
}

int32_t moui_a11y_core_find_last_child(const MouiA11yEngine *engine,
                                       int32_t parent_index) {
  if (engine == NULL || parent_index < 0 ||
      parent_index >= engine->live_count ||
      engine->live[parent_index].child_count <= 0) {
    return -1;
  }
  const MouiA11yNodeView *parent = &engine->live[parent_index];
  return parent->child_indices[parent->child_count - 1];
}

int32_t moui_a11y_core_find_next_sibling(const MouiA11yEngine *engine,
                                         int32_t index) {
  if (engine == NULL || index < 0 || index >= engine->live_count) {
    return -1;
  }
  int32_t parent_index = engine->live[index].parent_index;
  if (parent_index < 0 || parent_index >= engine->live_count) {
    return -1;
  }
  const MouiA11yNodeView *parent = &engine->live[parent_index];
  for (int32_t slot = 0; slot < parent->child_count; slot++) {
    if (parent->child_indices[slot] == index) {
      if (slot + 1 < parent->child_count) {
        return parent->child_indices[slot + 1];
      }
      return -1;
    }
  }
  return -1;
}

int32_t moui_a11y_core_find_previous_sibling(const MouiA11yEngine *engine,
                                             int32_t index) {
  if (engine == NULL || index < 0 || index >= engine->live_count) {
    return -1;
  }
  int32_t parent_index = engine->live[index].parent_index;
  if (parent_index < 0 || parent_index >= engine->live_count) {
    return -1;
  }
  const MouiA11yNodeView *parent = &engine->live[parent_index];
  for (int32_t slot = 0; slot < parent->child_count; slot++) {
    if (parent->child_indices[slot] == index) {
      if (slot > 0) {
        return parent->child_indices[slot - 1];
      }
      return -1;
    }
  }
  return -1;
}

int32_t moui_a11y_core_find_focused_node(const MouiA11yEngine *engine) {
  if (engine == NULL) {
    return -1;
  }
  for (int32_t index = 0; index < engine->live_count; index++) {
    if (engine->live[index].state_flags & MOUI_A11Y_STATE_FOCUSED) {
      return index;
    }
  }
  return -1;
}

int32_t moui_a11y_core_hit_test(const MouiA11yEngine *engine,
                                double x,
                                double y) {
  if (engine == NULL) {
    return -1;
  }
  int32_t best = -1;
  int32_t best_depth = -1;
  for (int32_t index = 0; index < engine->live_count; index++) {
    const MouiA11yNodeView *node = &engine->live[index];
    if ((node->state_flags & MOUI_A11Y_STATE_VISIBLE) == 0) {
      continue;
    }
    if (x < node->x || y < node->y || x >= node->x + node->width ||
        y >= node->y + node->height) {
      continue;
    }
    int32_t depth = 0;
    int32_t cursor = node->parent_index;
    while (cursor >= 0) {
      depth += 1;
      cursor = engine->live[cursor].parent_index;
    }
    if (depth > best_depth || best == -1) {
      best = index;
      best_depth = depth;
    }
  }
  return best;
}

static int32_t copy_queue_string(uint8_t *destination,
                                 int32_t capacity,
                                 const uint8_t *source,
                                 int32_t length) {
  return copy_string(destination, capacity, source, length);
}

int32_t moui_a11y_core_announce(MouiA11yEngine *engine,
                                const uint8_t *node_id,
                                int32_t node_id_len,
                                int32_t has_node,
                                const uint8_t *message,
                                int32_t message_len,
                                int32_t priority) {
  if (engine == NULL) {
    return MOUI_A11Y_UNSUPPORTED;
  }
  if (message_len <= 0) {
    set_reason(engine, "announcement message is empty");
    return MOUI_A11Y_EMPTY_MESSAGE;
  }
  if (!valid_priority(priority)) {
    set_reason(engine, "announcement priority is outside the bounded catalog");
    return MOUI_A11Y_HOST_REJECTED;
  }
  int32_t node_index = -1;
  if (has_node) {
    if (node_id_len <= 0 || node_id_len > MOUI_A11Y_MAX_ID_BYTES ||
        node_id == NULL) {
      set_reason(engine, "announcement node id is invalid");
      return MOUI_A11Y_INVALID_NODE;
    }
    node_index = moui_a11y_core_lookup_node(engine, node_id, node_id_len);
    if (node_index < 0) {
      set_reason(engine, "announcement node does not exist");
      return MOUI_A11Y_INVALID_NODE;
    }
    int32_t live_region = engine->live[node_index].live_region;
    if (live_region == MOUI_A11Y_LIVE_OFF) {
      set_reason(engine, "live-region node is silent");
      return MOUI_A11Y_SILENT_LIVE_REGION;
    }
    int32_t expected = live_region == MOUI_A11Y_LIVE_ASSERTIVE
                           ? MOUI_A11Y_PRIORITY_ASSERTIVE
                           : MOUI_A11Y_PRIORITY_POLITE;
    if (priority != expected) {
      set_reason(engine, "announcement priority does not match live region");
      return MOUI_A11Y_HOST_REJECTED;
    }
  }
  if (engine->announcement_count >= MOUI_A11Y_MAX_QUEUE) {
    set_reason(engine, "announcement queue capacity reached");
    return MOUI_A11Y_HOST_REJECTED;
  }
  MouiAnnouncementRecord *record =
      &engine->announcements[engine->announcement_count];
  if (!copy_queue_string(record->message, MOUI_A11Y_MAX_MESSAGE_BYTES, message,
                         message_len)) {
    set_reason(engine, "announcement message exceeds limits or contains NUL");
    return MOUI_A11Y_HOST_REJECTED;
  }
  record->node_index = node_index;
  record->message_len = message_len;
  record->priority = priority;
  engine->announcement_count += 1;
  set_reason(engine, "announcement queued");
  return MOUI_A11Y_OK;
}

int32_t moui_a11y_core_focus(MouiA11yEngine *engine,
                             int32_t revision,
                             const uint8_t *node_id,
                             int32_t node_id_len) {
  if (engine == NULL) {
    return MOUI_A11Y_UNSUPPORTED;
  }
  if (revision != engine->live_revision) {
    set_reason(engine, "focus revision is stale");
    return MOUI_A11Y_STALE_REVISION;
  }
  int32_t node_index = moui_a11y_core_lookup_node(engine, node_id, node_id_len);
  if (node_index < 0) {
    set_reason(engine, "focus node does not exist");
    return MOUI_A11Y_INVALID_NODE;
  }
  const MouiA11yNodeView *node = &engine->live[node_index];
  if ((node->state_flags & MOUI_A11Y_STATE_ENABLED) == 0) {
    set_reason(engine, "focus node is disabled");
    return MOUI_A11Y_DISABLED_NODE;
  }
  if ((node->action_mask & (1 << MOUI_A11Y_ACTION_FOCUS)) == 0) {
    set_reason(engine, "focus node does not support Focus");
    return MOUI_A11Y_UNSUPPORTED_ACTION;
  }
  if (engine->focus_request_count >= MOUI_A11Y_MAX_QUEUE) {
    set_reason(engine, "focus request queue capacity reached");
    return MOUI_A11Y_HOST_REJECTED;
  }
  MouiFocusRecord *record =
      &engine->focus_requests[engine->focus_request_count];
  if (!copy_queue_string(record->node_id, MOUI_A11Y_MAX_ID_BYTES, node_id,
                         node_id_len)) {
    set_reason(engine, "focus node id exceeds limits or contains NUL");
    return MOUI_A11Y_HOST_REJECTED;
  }
  record->revision = revision;
  record->node_index = node_index;
  record->node_id_len = node_id_len;
  engine->focus_request_count += 1;
  set_reason(engine, "focus request queued");
  return MOUI_A11Y_OK;
}

int32_t moui_a11y_core_enqueue_action(MouiA11yEngine *engine,
                                      int32_t revision,
                                      const uint8_t *node_id,
                                      int32_t node_id_len,
                                      int32_t action,
                                      const uint8_t *value,
                                      int32_t value_len,
                                      int32_t has_value) {
  if (engine == NULL) {
    return MOUI_A11Y_UNSUPPORTED;
  }
  if (revision != engine->live_revision) {
    set_reason(engine, "action revision is stale");
    return MOUI_A11Y_STALE_REVISION;
  }
  if (!valid_action(action)) {
    set_reason(engine, "platform action is outside the bounded catalog");
    return MOUI_A11Y_UNSUPPORTED_ACTION;
  }
  int32_t node_index = moui_a11y_core_lookup_node(engine, node_id, node_id_len);
  if (node_index < 0) {
    set_reason(engine, "action node does not exist");
    return MOUI_A11Y_INVALID_NODE;
  }
  const MouiA11yNodeView *node = &engine->live[node_index];
  if ((node->state_flags & MOUI_A11Y_STATE_ENABLED) == 0) {
    set_reason(engine, "action node is disabled");
    return MOUI_A11Y_DISABLED_NODE;
  }
  if ((node->action_mask & (1 << action)) == 0) {
    set_reason(engine, "node does not support the requested action");
    return MOUI_A11Y_UNSUPPORTED_ACTION;
  }
  if (action == MOUI_A11Y_ACTION_SET_VALUE && !has_value) {
    set_reason(engine, "SetValue action requires a value");
    return MOUI_A11Y_MISSING_VALUE;
  }
  if (action == MOUI_A11Y_ACTION_TOGGLE && node->checked == MOUI_A11Y_TRISTATE_NONE) {
    set_reason(engine, "Toggle action requires a checked state");
    return MOUI_A11Y_NOT_CHECKABLE;
  }
  if (engine->action_request_count >= MOUI_A11Y_MAX_QUEUE) {
    set_reason(engine, "action request queue capacity reached");
    return MOUI_A11Y_HOST_REJECTED;
  }
  MouiActionRecord *record =
      &engine->action_requests[engine->action_request_count];
  if (!copy_queue_string(record->node_id, MOUI_A11Y_MAX_ID_BYTES, node_id,
                         node_id_len)) {
    set_reason(engine, "action node id exceeds limits or contains NUL");
    return MOUI_A11Y_HOST_REJECTED;
  }
  record->revision = revision;
  record->node_index = node_index;
  record->node_id_len = node_id_len;
  record->action = action;
  record->has_value = 0;
  record->value_len = 0;
  if (action == MOUI_A11Y_ACTION_SET_VALUE) {
    if (value_len < 0 || value_len > MOUI_A11Y_MAX_VALUE_BYTES ||
        value == NULL ||
        !copy_queue_string(record->value, MOUI_A11Y_MAX_VALUE_BYTES, value,
                           value_len)) {
      set_reason(engine, "SetValue value exceeds limits or contains NUL");
      return MOUI_A11Y_HOST_REJECTED;
    }
    record->has_value = 1;
    record->value_len = value_len;
  }
  engine->action_request_count += 1;
  set_reason(engine, "action request queued");
  return MOUI_A11Y_OK;
}

int32_t moui_a11y_core_announcement_count(const MouiA11yEngine *engine) {
  return engine == NULL ? 0 : engine->announcement_count;
}

int32_t moui_a11y_core_focus_request_count(const MouiA11yEngine *engine) {
  return engine == NULL ? 0 : engine->focus_request_count;
}

int32_t moui_a11y_core_action_request_count(const MouiA11yEngine *engine) {
  return engine == NULL ? 0 : engine->action_request_count;
}

int32_t moui_a11y_core_announcement_at(const MouiA11yEngine *engine,
                                       int32_t index,
                                       int32_t *node_index,
                                       const uint8_t **message,
                                       int32_t *message_len,
                                       int32_t *priority) {
  if (engine == NULL || index < 0 || index >= engine->announcement_count) {
    return 0;
  }
  if (node_index != NULL) {
    *node_index = engine->announcements[index].node_index;
  }
  if (message != NULL) {
    *message = engine->announcements[index].message;
  }
  if (message_len != NULL) {
    *message_len = engine->announcements[index].message_len;
  }
  if (priority != NULL) {
    *priority = engine->announcements[index].priority;
  }
  return 1;
}

int32_t moui_a11y_core_focus_request_at(const MouiA11yEngine *engine,
                                        int32_t index,
                                        int32_t *revision,
                                        const uint8_t **node_id,
                                        int32_t *node_id_len) {
  if (engine == NULL || index < 0 || index >= engine->focus_request_count) {
    return 0;
  }
  if (revision != NULL) {
    *revision = engine->focus_requests[index].revision;
  }
  if (node_id != NULL) {
    *node_id = engine->focus_requests[index].node_id;
  }
  if (node_id_len != NULL) {
    *node_id_len = engine->focus_requests[index].node_id_len;
  }
  return 1;
}

int32_t moui_a11y_core_action_request_at(const MouiA11yEngine *engine,
                                         int32_t index,
                                         int32_t *revision,
                                         const uint8_t **node_id,
                                         int32_t *node_id_len,
                                         int32_t *action,
                                         const uint8_t **value,
                                         int32_t *value_len,
                                         int32_t *has_value) {
  if (engine == NULL || index < 0 || index >= engine->action_request_count) {
    return 0;
  }
  const MouiActionRecord *record = &engine->action_requests[index];
  if (revision != NULL) {
    *revision = record->revision;
  }
  if (node_id != NULL) {
    *node_id = record->node_id;
  }
  if (node_id_len != NULL) {
    *node_id_len = record->node_id_len;
  }
  if (action != NULL) {
    *action = record->action;
  }
  if (value != NULL) {
    *value = record->value;
  }
  if (value_len != NULL) {
    *value_len = record->value_len;
  }
  if (has_value != NULL) {
    *has_value = record->has_value;
  }
  return 1;
}

const char *moui_a11y_core_reason(const MouiA11yEngine *engine) {
  if (engine == NULL) {
    return "host engine is unavailable";
  }
  return engine->reason;
}

const char *moui_a11y_core_role_label(int32_t role) {
  if (!valid_role(role)) {
    return "invalid";
  }
  return kRoleLabels[role];
}

const char *moui_a11y_core_macos_role(int32_t role) {
  if (!valid_role(role)) {
    return "AXUnknown";
  }
  return kMacRoles[role];
}

int32_t moui_a11y_core_windows_control_type(int32_t role) {
  if (!valid_role(role)) {
    return 0;
  }
  return kWindowsControlTypes[role];
}

int32_t moui_a11y_core_linux_role(int32_t role) {
  if (!valid_role(role)) {
    return 67;
  }
  return kLinuxRoles[role];
}

const char *moui_a11y_core_ios_trait(int32_t role) {
  if (!valid_role(role)) {
    return "none";
  }
  return kIosTraits[role];
}

const char *moui_a11y_core_android_role(int32_t role) {
  if (!valid_role(role)) {
    return "android.view.View";
  }
  return kAndroidRoles[role];
}

const char *moui_a11y_core_harmonyos_component_type(int32_t role) {
  if (!valid_role(role)) {
    return "Custom";
  }
  return kHarmonyComponentTypes[role];
}

const char *moui_a11y_core_action_label(int32_t action) {
  if (!valid_action(action)) {
    return "invalid";
  }
  return kActionLabels[action];
}

const char *moui_a11y_core_action_name(int32_t platform, int32_t action) {
  if (!valid_action(action)) {
    return "";
  }
  if (platform == MOUI_A11Y_PLATFORM_MACOS) {
    return kMacActions[action];
  }
  if (platform == MOUI_A11Y_PLATFORM_WINDOWS) {
    return kWindowsActions[action];
  }
  if (platform == MOUI_A11Y_PLATFORM_LINUX) {
    return kLinuxActions[action];
  }
  if (platform == MOUI_A11Y_PLATFORM_IOS) {
    return kIosActions[action];
  }
  if (platform == MOUI_A11Y_PLATFORM_ANDROID) {
    return kAndroidActions[action];
  }
  if (platform == MOUI_A11Y_PLATFORM_HARMONYOS) {
    return kHarmonyActions[action];
  }
  return kActionLabels[action];
}

int32_t moui_a11y_core_android_action_code(int32_t action) {
  switch (action) {
    case MOUI_A11Y_ACTION_PRESS:
      return MOUI_A11Y_ANDROID_ACTION_CLICK;
    case MOUI_A11Y_ACTION_FOCUS:
      return MOUI_A11Y_ANDROID_ACTION_ACCESSIBILITY_FOCUS;
    case MOUI_A11Y_ACTION_SET_VALUE:
      return MOUI_A11Y_ANDROID_ACTION_SET_TEXT;
    default:
      return 0;
  }
}

int32_t moui_a11y_core_android_action_for_code(int32_t code) {
  switch (code) {
    case MOUI_A11Y_ANDROID_ACTION_CLICK:
      return MOUI_A11Y_ACTION_PRESS;
    case MOUI_A11Y_ANDROID_ACTION_ACCESSIBILITY_FOCUS:
      return MOUI_A11Y_ACTION_FOCUS;
    case MOUI_A11Y_ANDROID_ACTION_SET_TEXT:
      return MOUI_A11Y_ACTION_SET_VALUE;
    default:
      return -1;
  }
}

int32_t moui_a11y_core_action_bit(int32_t action) {
  if (!valid_action(action)) {
    return 0;
  }
  return 1 << action;
}

int32_t moui_a11y_core_windows_pattern_for_action(int32_t action) {
  switch (action) {
    case MOUI_A11Y_ACTION_PRESS:
      return 10000; /* Invoke */
    case MOUI_A11Y_ACTION_FOCUS:
      return 0;
    case MOUI_A11Y_ACTION_TOGGLE:
      return 10015; /* Toggle */
    case MOUI_A11Y_ACTION_SET_VALUE:
      return 10002; /* Value */
    case MOUI_A11Y_ACTION_INCREMENT:
    case MOUI_A11Y_ACTION_DECREMENT:
      return 10003; /* RangeValue */
    case MOUI_A11Y_ACTION_SCROLL:
      return 10004; /* Scroll */
    case MOUI_A11Y_ACTION_DISMISS:
      return 10009; /* Window */
    case MOUI_A11Y_ACTION_SHOW_MENU:
      return 0; /* No bounded UIA pattern for ShowMenu. */
    default:
      return 0;
  }
}

int32_t moui_a11y_core_harmonyos_action_type(int32_t action) {
  switch (action) {
    case MOUI_A11Y_ACTION_PRESS:
      return 0x10; /* ARKUI_ACCESSIBILITY_ACTION_CLICK */
    case MOUI_A11Y_ACTION_FOCUS:
      return 0x40; /* ARKUI_ACCESSIBILITY_ACTION_GAIN_ACCESSIBILITY_FOCUS */
    case MOUI_A11Y_ACTION_SCROLL:
      return 0x100; /* ARKUI_ACCESSIBILITY_ACTION_SCROLL_FORWARD */
    default:
      return 0; /* Unsupported provider action; must fail closed. */
  }
}

const char *moui_a11y_core_macos_priority(int32_t priority) {
  if (priority == MOUI_A11Y_PRIORITY_POLITE) {
    return "NSAccessibilityPriorityMedium";
  }
  if (priority == MOUI_A11Y_PRIORITY_ASSERTIVE) {
    return "NSAccessibilityPriorityHigh";
  }
  return "";
}

const char *moui_a11y_core_ios_notification(int32_t priority) {
  if (priority == MOUI_A11Y_PRIORITY_POLITE) {
    return "UIAccessibilityAnnouncementNotification";
  }
  if (priority == MOUI_A11Y_PRIORITY_ASSERTIVE) {
    return "UIAccessibilityAnnouncementNotification";
  }
  return "";
}

int32_t moui_a11y_core_windows_notification_processing(int32_t priority) {
  if (priority == MOUI_A11Y_PRIORITY_POLITE) {
    return 2; /* NotificationProcessing_All */
  }
  if (priority == MOUI_A11Y_PRIORITY_ASSERTIVE) {
    return 1; /* NotificationProcessing_ImportantMostRecent */
  }
  return 0;
}

int32_t moui_a11y_core_linux_live_priority(int32_t priority) {
  if (priority == MOUI_A11Y_PRIORITY_POLITE) {
    return 1; /* ATSPI_LIVE_POLITE */
  }
  if (priority == MOUI_A11Y_PRIORITY_ASSERTIVE) {
    return 2; /* ATSPI_LIVE_ASSERTIVE */
  }
  return 0;
}

int32_t moui_a11y_core_linux_state_bitset(int32_t state_flags,
                                          int32_t checked,
                                          int32_t expanded) {
  uint32_t bits = 0;
  if (state_flags & MOUI_A11Y_STATE_ENABLED) {
    bits |= (1u << 8);  /* ATSPI_STATE_ENABLED */
    bits |= (1u << 24); /* ATSPI_STATE_SENSITIVE */
  }
  if (state_flags & MOUI_A11Y_STATE_VISIBLE) {
    bits |= (1u << 30); /* ATSPI_STATE_VISIBLE */
    bits |= (1u << 25); /* ATSPI_STATE_SHOWING */
  }
  if (state_flags & MOUI_A11Y_STATE_FOCUSED) {
    bits |= (1u << 12); /* ATSPI_STATE_FOCUSED */
    bits |= (1u << 11); /* ATSPI_STATE_FOCUSABLE */
  }
  if (state_flags & MOUI_A11Y_STATE_SELECTED) {
    bits |= (1u << 23); /* ATSPI_STATE_SELECTED */
  }
  if (checked == MOUI_A11Y_TRISTATE_TRUE) {
    bits |= (1u << 4); /* ATSPI_STATE_CHECKED */
  }
  if (expanded == MOUI_A11Y_TRISTATE_TRUE) {
    bits |= (1u << 10); /* ATSPI_STATE_EXPANDED */
  }
  if (state_flags & MOUI_A11Y_STATE_BUSY) {
    bits |= (1u << 3); /* ATSPI_STATE_BUSY */
  }
  return (int32_t)bits;
}
