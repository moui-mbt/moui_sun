// Linux GTK3 IM context host bridge.
//
// Compiled by scripts/ime-desktop/build-linux.sh against system GTK 3/GLib
// headers and linked with system gtk+-3.0 glib-2.0 libraries. The bridge
// connects to GtkIMContext preedit-start, preedit-changed, preedit-end, and
// commit signals, exposes gtk_im_context_reset() as the bounded cancel route,
// maps raw callbacks through the shared pure-C engine, and maps supplied
// layout geometry or a previously supplied gtk_im_context_set_cursor_location()
// rectangle to a candidate-window anchor without fabricating coordinates.
// GTK3 exposes only the cursor-location setter, not a getter. Allocation and
// API probing are not
// input-method session, composition, or candidate UI observations.

#include "../../host_engine/native/ime_engine.h"

#include <gtk/gtk.h>

#include <limits.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { MOUI_LINUX_IME_MAX_HANDLES = 64 };
struct MouiLinuxImeBridge;
static struct MouiLinuxImeBridge *moui_linux_ime_registry[
    MOUI_LINUX_IME_MAX_HANDLES] = {};

typedef struct MouiLinuxImeBridge {
  GtkIMContext *context;
  char last_reason[512];
  int32_t last_status;
  int32_t last_event_kind;
  double surface_x;
  double surface_y;
  double surface_height;
  double cursor_x;
  double cursor_y;
  double cursor_width;
  double cursor_height;
  int32_t cursor_location_available;
} MouiLinuxImeBridge;

static void moui_linux_ime_write_cstr(uint8_t *out, int32_t out_bytes,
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

static void moui_linux_ime_write_double_le(uint8_t *out, int32_t offset,
                                           double value) {
  uint64_t bits = 0;
  memcpy(&bits, &value, sizeof(bits));
  for (int32_t index = 0; index < 8; index++) {
    out[offset + index] = (uint8_t)((bits >> (index * 8)) & 0xFFU);
  }
}

static int32_t moui_linux_ime_utf16_length(const char *text) {
  if (text == NULL) {
    return 0;
  }
  int32_t units = 0;
  const char *cursor = text;
  while (*cursor != '\0') {
    gunichar value = g_utf8_get_char(cursor);
    units += value > 0xFFFFU ? 2 : 1;
    cursor = g_utf8_next_char(cursor);
  }
  return units;
}

static int32_t moui_linux_ime_utf16_prefix(const char *text,
                                           int32_t character_count) {
  if (text == NULL || character_count <= 0) {
    return 0;
  }
  int32_t units = 0;
  const char *cursor = text;
  for (int32_t index = 0; index < character_count && *cursor != '\0'; index++) {
    gunichar value = g_utf8_get_char(cursor);
    units += value > 0xFFFFU ? 2 : 1;
    cursor = g_utf8_next_char(cursor);
  }
  return units;
}

static const char *moui_linux_ime_event_label(int32_t kind) {
  switch (kind) {
    case MOUI_IME_EVENT_START:
      return "start";
    case MOUI_IME_EVENT_UPDATE:
      return "update";
    case MOUI_IME_EVENT_COMMIT:
      return "commit";
    case MOUI_IME_EVENT_CANCEL:
      return "cancel";
    case MOUI_IME_EVENT_END_COMPOSITION:
      return "end-composition";
    case MOUI_IME_EVENT_SELECTED_RANGE:
      return "selected-range";
    case MOUI_IME_EVENT_ANCHOR:
      return "anchor";
    default:
      return "unknown";
  }
}

static MouiLinuxImeBridge *moui_linux_ime_bridge(uint64_t handle) {
  if (handle == 0 || handle > MOUI_LINUX_IME_MAX_HANDLES) {
    return NULL;
  }
  return moui_linux_ime_registry[(size_t)(handle - 1)];
}

static uint64_t moui_linux_ime_register(MouiLinuxImeBridge *bridge) {
  for (int32_t index = 0; index < MOUI_LINUX_IME_MAX_HANDLES; index++) {
    if (moui_linux_ime_registry[index] == NULL) {
      moui_linux_ime_registry[index] = bridge;
      return (uint64_t)(index + 1);
    }
  }
  return 0;
}

static void moui_linux_ime_set_reason(MouiLinuxImeBridge *bridge,
                                      int32_t status, int32_t event_kind,
                                      const char *message) {
  if (bridge == NULL) {
    return;
  }
  bridge->last_status = status;
  bridge->last_event_kind = event_kind;
  snprintf(bridge->last_reason, sizeof(bridge->last_reason), "%s",
           message == NULL ? "" : message);
}

static void moui_linux_ime_record_callback(
    MouiLinuxImeBridge *bridge, int32_t raw_code, int32_t flags,
    int32_t text_length, int32_t caret_position, int32_t has_caret,
    int32_t segment_count) {
  int32_t status = moui_ime_core_validate_raw_event(
      MOUI_IME_PLATFORM_LINUX, raw_code, flags, text_length, caret_position,
      has_caret, segment_count);
  if (status != MOUI_IME_OK) {
    char message[512] = {0};
    snprintf(message, sizeof(message),
             "GTK IM context signal rejected by the shared engine: %s",
             moui_ime_core_native_error_kind(status));
    moui_linux_ime_set_reason(bridge, status, MOUI_IME_EVENT_UNKNOWN, message);
    return;
  }
  int32_t kind =
      moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_LINUX, raw_code, flags);
  moui_linux_ime_set_reason(
      bridge, MOUI_IME_OK, kind,
      "GTK IM context signal mapped to a normalized event; no external "
      "input-method composition observation");
}

static void moui_linux_ime_on_preedit_start(GtkIMContext *context,
                                            gpointer user_data) {
  (void)context;
  MouiLinuxImeBridge *bridge = (MouiLinuxImeBridge *)user_data;
  moui_linux_ime_record_callback(
      bridge, MOUI_IME_LINUX_RAW_PREEDIT_START, 0, 0, 0, 0, 0);
}

static void moui_linux_ime_on_preedit_changed(GtkIMContext *context,
                                              gpointer user_data) {
  MouiLinuxImeBridge *bridge = (MouiLinuxImeBridge *)user_data;
  gchar *preedit = NULL;
  PangoAttrList *attributes = NULL;
  gint cursor_position = -1;
  gtk_im_context_get_preedit_string(context, &preedit, &attributes,
                                    &cursor_position);
  int32_t text_length = moui_linux_ime_utf16_length(preedit);
  int32_t character_count =
      preedit == NULL ? 0 : (int32_t)g_utf8_strlen(preedit, -1);
  int32_t has_caret =
      cursor_position >= 0 && cursor_position <= character_count ? 1 : 0;
  int32_t caret_position = 0;
  if (has_caret) {
    caret_position =
        moui_linux_ime_utf16_prefix(preedit, (int32_t)cursor_position);
  }
  moui_linux_ime_record_callback(
      bridge, MOUI_IME_LINUX_RAW_PREEDIT_CHANGED, 0, text_length,
      caret_position, has_caret, 0);
  if (attributes != NULL) {
    pango_attr_list_unref(attributes);
  }
  g_free(preedit);
}

static void moui_linux_ime_on_preedit_end(GtkIMContext *context,
                                          gpointer user_data) {
  (void)context;
  MouiLinuxImeBridge *bridge = (MouiLinuxImeBridge *)user_data;
  moui_linux_ime_record_callback(
      bridge, MOUI_IME_LINUX_RAW_PREEDIT_END, 0, 0, 0, 0, 0);
}

static void moui_linux_ime_on_commit(GtkIMContext *context, const gchar *text,
                                     gpointer user_data) {
  (void)context;
  MouiLinuxImeBridge *bridge = (MouiLinuxImeBridge *)user_data;
  moui_linux_ime_record_callback(
      bridge, MOUI_IME_LINUX_RAW_COMMIT, 0,
      moui_linux_ime_utf16_length(text), 0, 0, 0);
}

static MouiLinuxImeBridge *moui_linux_ime_create_bridge(void) {
  if (!gtk_init_check(NULL, NULL)) {
    return NULL;
  }
  GtkIMContext *context = gtk_im_multicontext_new();
  if (context == NULL) {
    return NULL;
  }
  MouiLinuxImeBridge *bridge =
      (MouiLinuxImeBridge *)calloc(1, sizeof(MouiLinuxImeBridge));
  if (bridge == NULL) {
    g_object_unref(context);
    return NULL;
  }
  bridge->context = context;
  bridge->last_status = MOUI_IME_OK;
  bridge->last_event_kind = MOUI_IME_EVENT_UNKNOWN;
  moui_linux_ime_set_reason(
      bridge, MOUI_IME_OK, MOUI_IME_EVENT_UNKNOWN,
      "GTK IM context allocated; no input-method session or composition "
      "observed");
  g_signal_connect(context, "preedit-start",
                   G_CALLBACK(moui_linux_ime_on_preedit_start), bridge);
  g_signal_connect(context, "preedit-changed",
                   G_CALLBACK(moui_linux_ime_on_preedit_changed), bridge);
  g_signal_connect(context, "preedit-end",
                   G_CALLBACK(moui_linux_ime_on_preedit_end), bridge);
  g_signal_connect(context, "commit",
                   G_CALLBACK(moui_linux_ime_on_commit), bridge);
  return bridge;
}

int32_t moui_linux_ime_native_probe(uint8_t *out, int32_t out_bytes) {
  if (!gtk_init_check(NULL, NULL)) {
    moui_linux_ime_write_cstr(
        out, out_bytes,
        "Linux GTK initialization failed: no display server or usable GTK IM "
        "context runtime is available");
    return MOUI_IME_UNAVAILABLE;
  }
  GtkIMContext *context = gtk_im_multicontext_new();
  if (context == NULL) {
    moui_linux_ime_write_cstr(
        out, out_bytes,
        "GTK IM context allocation failed; no input-method session or "
        "composition observed");
    return MOUI_IME_UNAVAILABLE;
  }
  g_object_unref(context);
  moui_linux_ime_write_cstr(
      out, out_bytes,
      "Linux GTK3 IM context APIs compiled and linked; no input-method "
      "session, composition, or candidate UI rendering observed");
  return 1;
}

uint64_t moui_linux_ime_native_create(void) {
  MouiLinuxImeBridge *bridge = moui_linux_ime_create_bridge();
  if (bridge == NULL) {
    return 0;
  }
  uint64_t handle = moui_linux_ime_register(bridge);
  if (handle == 0) {
    g_object_unref(bridge->context);
    free(bridge);
    return 0;
  }
  return handle;
}

int32_t moui_linux_ime_native_map_raw(
    uint64_t handle, int32_t raw_code, int32_t flags, int32_t text_length,
    int32_t caret_position, int32_t has_caret, int32_t segment_count,
    uint8_t *out, int32_t out_bytes) {
  MouiLinuxImeBridge *bridge = moui_linux_ime_bridge(handle);
  if (bridge == NULL) {
    moui_linux_ime_write_cstr(out, out_bytes,
                              "Linux GTK IM context bridge handle is detached");
    return MOUI_IME_UNAVAILABLE;
  }
  int32_t status = moui_ime_core_validate_raw_event(
      MOUI_IME_PLATFORM_LINUX, raw_code, flags, text_length, caret_position,
      has_caret, segment_count);
  if (status != MOUI_IME_OK) {
    char message[512] = {0};
    snprintf(message, sizeof(message), "GTK IM context raw callback rejected: %s",
             moui_ime_core_native_error_kind(status));
    moui_linux_ime_set_reason(bridge, status, MOUI_IME_EVENT_UNKNOWN, message);
    return status;
  }
  int32_t kind =
      moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_LINUX, raw_code, flags);
  moui_linux_ime_set_reason(
      bridge, MOUI_IME_OK, kind,
      "GTK IM context raw callback mapped to a normalized event; no external "
      "input-method composition observation");
  moui_linux_ime_write_cstr(out, out_bytes, moui_linux_ime_event_label(kind));
  return MOUI_IME_OK;
}

int32_t moui_linux_ime_native_reset(uint64_t handle, uint8_t *out,
                                    int32_t out_bytes) {
  MouiLinuxImeBridge *bridge = moui_linux_ime_bridge(handle);
  if (bridge == NULL) {
    moui_linux_ime_write_cstr(out, out_bytes,
                              "Linux GTK IM context bridge handle is detached");
    return MOUI_IME_UNAVAILABLE;
  }
  gtk_im_context_reset(bridge->context);
  int32_t status = moui_ime_core_validate_raw_event(
      MOUI_IME_PLATFORM_LINUX, MOUI_IME_LINUX_RAW_CANCEL, 0, 0, 0, 0, 0);
  if (status != MOUI_IME_OK) {
    return status;
  }
  moui_linux_ime_set_reason(
      bridge, MOUI_IME_OK, MOUI_IME_EVENT_CANCEL,
      "gtk_im_context_reset() mapped to a bounded cancel event; no external "
      "composition observation");
  moui_linux_ime_write_cstr(out, out_bytes, "cancel");
  return MOUI_IME_OK;
}

int32_t moui_linux_ime_native_anchor(
    uint64_t handle, int32_t available, int32_t prefer_selection,
    int32_t has_caret, double caret_x, double caret_y, double caret_width,
    double caret_height, int32_t has_selection_rect, double selection_x,
    double selection_y, double selection_width, double selection_height,
    double surface_x, double surface_y, double surface_height, uint8_t *out,
    int32_t out_bytes) {
  MouiLinuxImeBridge *bridge = moui_linux_ime_bridge(handle);
  if (bridge == NULL) {
    return MOUI_IME_ANCHOR_INVALID;
  }
  bridge->surface_x = surface_x;
  bridge->surface_y = surface_y;
  bridge->surface_height = surface_height;
  MouiImeRect caret_rect = {caret_x, caret_y, caret_width, caret_height};
  MouiImeRect selection_rect = {
      selection_x, selection_y, selection_width, selection_height};
  MouiImeAnchorMapping mapping = {MOUI_IME_ANCHOR_ABSENT, 0,
                                  {0.0, 0.0, 0.0, 0.0}};
  int32_t anchor_status = moui_ime_core_anchor_from_rects(
      available, prefer_selection, has_caret, caret_rect,
      has_selection_rect ? &selection_rect : NULL,
      has_selection_rect ? 1 : 0, &mapping);
  if (anchor_status == MOUI_IME_ANCHOR_ABSENT) {
    moui_linux_ime_set_reason(
        bridge, MOUI_IME_OK, MOUI_IME_EVENT_UNKNOWN,
        "GTK candidate anchor has no renderer geometry; typed absent");
    return MOUI_IME_ANCHOR_ABSENT;
  }
  if (anchor_status != MOUI_IME_ANCHOR_PRESENT) {
    moui_linux_ime_set_reason(
        bridge, MOUI_IME_INVALID_GEOMETRY, MOUI_IME_EVENT_UNKNOWN,
        "GTK candidate anchor geometry is invalid; typed invalid");
    return MOUI_IME_ANCHOR_INVALID;
  }
  MouiImeSurfaceGeometry surface = {surface_x, surface_y, surface_height};
  MouiImeRect screen_rect = {0.0, 0.0, 0.0, 0.0};
  if (moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_LINUX, surface,
                                     mapping.rect, &screen_rect) !=
      MOUI_IME_OK) {
    moui_linux_ime_set_reason(
        bridge, MOUI_IME_INVALID_GEOMETRY, MOUI_IME_EVENT_UNKNOWN,
        "GTK candidate anchor requires finite surface coordinates and a "
        "positive surface height");
    return MOUI_IME_ANCHOR_INVALID;
  }
  if (out == NULL || out_bytes < 32) {
    return MOUI_IME_ANCHOR_INVALID;
  }
  moui_linux_ime_write_double_le(out, 0, screen_rect.x);
  moui_linux_ime_write_double_le(out, 8, screen_rect.y);
  moui_linux_ime_write_double_le(out, 16, screen_rect.width);
  moui_linux_ime_write_double_le(out, 24, screen_rect.height);
  moui_linux_ime_set_reason(
      bridge, MOUI_IME_OK, MOUI_IME_EVENT_ANCHOR,
      "GTK candidate anchor mapped to screen coordinates; candidate UI "
      "rendering not observed");
  return MOUI_IME_ANCHOR_PRESENT;
}

int32_t moui_linux_ime_native_set_cursor_location(
    uint64_t handle, double x, double y, double width, double height) {
  MouiLinuxImeBridge *bridge = moui_linux_ime_bridge(handle);
  if (bridge == NULL) {
    return MOUI_IME_UNAVAILABLE;
  }
  MouiImeRect cursor_rect = {x, y, width, height};
  MouiImeAnchorMapping mapping = {MOUI_IME_ANCHOR_ABSENT, 0,
                                  {0.0, 0.0, 0.0, 0.0}};
  if (moui_ime_core_anchor_from_rects(1, 0, 1, cursor_rect, NULL, 0,
                                      &mapping) != MOUI_IME_ANCHOR_PRESENT) {
    moui_linux_ime_set_reason(
        bridge, MOUI_IME_INVALID_GEOMETRY, MOUI_IME_EVENT_UNKNOWN,
        "GTK cursor location geometry is invalid; gtk_im_context_set_cursor_"
        "location was not called");
    return MOUI_IME_INVALID_GEOMETRY;
  }
  if (x < (double)INT_MIN || x > (double)INT_MAX ||
      y < (double)INT_MIN || y > (double)INT_MAX ||
      width > (double)INT_MAX || height > (double)INT_MAX) {
    moui_linux_ime_set_reason(
        bridge, MOUI_IME_INVALID_GEOMETRY, MOUI_IME_EVENT_UNKNOWN,
        "GTK cursor location geometry exceeds GdkRectangle integer bounds");
    return MOUI_IME_INVALID_GEOMETRY;
  }
  GdkRectangle area = {(gint)x, (gint)y, (gint)width, (gint)height};
  gtk_im_context_set_cursor_location(bridge->context, &area);
  bridge->surface_x = 0.0;
  bridge->surface_y = 0.0;
  bridge->surface_height = 0.0;
  bridge->cursor_x = x;
  bridge->cursor_y = y;
  bridge->cursor_width = width;
  bridge->cursor_height = height;
  bridge->cursor_location_available = 1;
  moui_linux_ime_set_reason(
      bridge, MOUI_IME_OK, MOUI_IME_EVENT_UNKNOWN,
      "gtk_im_context_set_cursor_location notified the input method of supplied "
      "renderer geometry; candidate UI rendering not observed");
  return MOUI_IME_OK;
}

int32_t moui_linux_ime_native_gtk_anchor(
    uint64_t handle, double surface_x, double surface_y, double surface_height,
    uint8_t *out, int32_t out_bytes) {
  MouiLinuxImeBridge *bridge = moui_linux_ime_bridge(handle);
  if (bridge == NULL) {
    return MOUI_IME_ANCHOR_INVALID;
  }
  bridge->surface_x = surface_x;
  bridge->surface_y = surface_y;
  bridge->surface_height = surface_height;
  MouiImeSurfaceGeometry surface = {surface_x, surface_y, surface_height};
  if (moui_ime_core_validate_surface(surface_x, surface_y, surface_height) !=
      MOUI_IME_OK) {
    moui_linux_ime_set_reason(
        bridge, MOUI_IME_INVALID_GEOMETRY, MOUI_IME_EVENT_UNKNOWN,
        "GTK cursor anchor requires finite surface coordinates and a positive "
        "surface height");
    return MOUI_IME_ANCHOR_INVALID;
  }
  if (!bridge->cursor_location_available) {
    moui_linux_ime_set_reason(
        bridge, MOUI_IME_OK, MOUI_IME_EVENT_UNKNOWN,
        "GTK3 exposes cursor location only as a setter; no renderer cursor "
        "geometry was supplied; anchor is typed absent");
    return MOUI_IME_ANCHOR_ABSENT;
  }
  MouiImeRect caret_rect = {bridge->cursor_x, bridge->cursor_y,
                            bridge->cursor_width, bridge->cursor_height};
  MouiImeAnchorMapping mapping = {MOUI_IME_ANCHOR_ABSENT, 0,
                                  {0.0, 0.0, 0.0, 0.0}};
  int32_t anchor_status = moui_ime_core_anchor_from_rects(
      1, 0, 1, caret_rect, NULL, 0, &mapping);
  if (anchor_status != MOUI_IME_ANCHOR_PRESENT) {
    moui_linux_ime_set_reason(
        bridge, MOUI_IME_INVALID_GEOMETRY, MOUI_IME_EVENT_UNKNOWN,
        "GTK cursor anchor geometry is invalid");
    return MOUI_IME_ANCHOR_INVALID;
  }
  MouiImeRect screen_rect = {0.0, 0.0, 0.0, 0.0};
  if (moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_LINUX, surface,
                                     mapping.rect, &screen_rect) !=
      MOUI_IME_OK) {
    moui_linux_ime_set_reason(
        bridge, MOUI_IME_INVALID_GEOMETRY, MOUI_IME_EVENT_UNKNOWN,
        "GTK cursor anchor requires finite surface coordinates and a positive "
        "surface height");
    return MOUI_IME_ANCHOR_INVALID;
  }
  if (out == NULL || out_bytes < 32) {
    return MOUI_IME_ANCHOR_INVALID;
  }
  moui_linux_ime_write_double_le(out, 0, screen_rect.x);
  moui_linux_ime_write_double_le(out, 8, screen_rect.y);
  moui_linux_ime_write_double_le(out, 16, screen_rect.width);
  moui_linux_ime_write_double_le(out, 24, screen_rect.height);
  moui_linux_ime_set_reason(
      bridge, MOUI_IME_OK, MOUI_IME_EVENT_ANCHOR,
      "gtk_im_context_set_cursor_location geometry mapped to a screen "
      "candidate anchor; candidate UI rendering not observed");
  return MOUI_IME_ANCHOR_PRESENT;
}

int32_t moui_linux_ime_native_reason(uint64_t handle, uint8_t *out,
                                     int32_t out_bytes) {
  MouiLinuxImeBridge *bridge = moui_linux_ime_bridge(handle);
  if (bridge == NULL) {
    moui_linux_ime_write_cstr(out, out_bytes,
                              "Linux GTK IM context bridge is not attached");
    return MOUI_IME_UNAVAILABLE;
  }
  moui_linux_ime_write_cstr(out, out_bytes, bridge->last_reason);
  return MOUI_IME_OK;
}

void moui_linux_ime_native_dispose(uint64_t handle) {
  MouiLinuxImeBridge *bridge = moui_linux_ime_bridge(handle);
  if (bridge == NULL) {
    return;
  }
  if (bridge->context != NULL) {
    g_object_unref(bridge->context);
    bridge->context = NULL;
  }
  moui_linux_ime_registry[(size_t)(handle - 1)] = NULL;
  free(bridge);
}

// Probe-only runtime hooks for the checked-in Linux GTK3 IM-context
// composition probe. They are compiled only in this native shim and are not
// exposed through the MoonBit package API. Existing exports, validation,
// reason strings, and unavailable fallbacks are unchanged.
//
// Returns the bridge's own GtkIMContext so a probe host can attach it to a
// real GTK window, forward genuine GdkEventKey presses/releases through
// gtk_im_context_filter_keypress(), and observe IBus composition from the
// shim's context. Returns NULL for detached or invalid handles.
GtkIMContext *moui_linux_ime_native_context(uint64_t handle) {
  MouiLinuxImeBridge *bridge = moui_linux_ime_bridge(handle);
  if (bridge == NULL) {
    return NULL;
  }
  return bridge->context;
}

// Probe-only getter for the bridge's last mapped callback status and event
// kind. Does not mutate bridge state. Returns MOUI_IME_UNAVAILABLE when the
// handle is detached or invalid.
int32_t moui_linux_ime_native_probe_state(uint64_t handle,
                                          int32_t *out_status,
                                          int32_t *out_event_kind) {
  MouiLinuxImeBridge *bridge = moui_linux_ime_bridge(handle);
  if (bridge == NULL) {
    return MOUI_IME_UNAVAILABLE;
  }
  if (out_status != NULL) {
    *out_status = bridge->last_status;
  }
  if (out_event_kind != NULL) {
    *out_event_kind = bridge->last_event_kind;
  }
  return MOUI_IME_OK;
}
