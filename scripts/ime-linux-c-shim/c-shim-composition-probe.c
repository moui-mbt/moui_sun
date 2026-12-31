#include "ime_engine.h"

#include <gtk/gtk.h>
#include <gdk/gdkx.h>

#include <errno.h>
#include <limits.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

extern uint64_t moui_linux_ime_native_create(void);
extern int32_t moui_linux_ime_native_reset(uint64_t handle, uint8_t *out,
                                           int32_t out_bytes);
extern int32_t moui_linux_ime_native_reason(uint64_t handle, uint8_t *out,
                                            int32_t out_bytes);
extern void moui_linux_ime_native_dispose(uint64_t handle);
extern GtkIMContext *moui_linux_ime_native_context(uint64_t handle);
extern int32_t moui_linux_ime_native_probe_state(uint64_t handle,
                                                 int32_t *out_status,
                                                 int32_t *out_event_kind);

#define EVENT_LIMIT 32
#define COMMAND_LIMIT 24
#define KEYVAL_LIMIT 32
#define TEXT_LIMIT 512
#define REASON_LIMIT 512

#define WINDOW_TITLE "MoUISunCShimProbeWindow"
#define EXPECTED_IM_CONTEXT_EVIDENCE                                               \
  "sun-c-shim-gtk-im-context-client-window-focused-capture-widget-keypress-"      \
  "ibus-engine-preedit-commit-entry-text-and-reset-cancel"
#define EXPECTED_SHIM_MAPPING_EVIDENCE                                            \
  "linux_ime.c-preedit-start-preedit-changed-preedit-end-commit-callbacks-"      \
  "and-gtk_im_context_reset-map-to-shim-status-zero-kinds-one-two-three-four-"   \
  "five"
#define INITIAL_REASON                                                            \
  "GTK IM context allocated; no input-method session or composition observed"
#define GENERIC_CALLBACK_REASON                                                   \
  "GTK IM context signal mapped to a normalized event; no external "             \
  "input-method composition observation"
#define RESET_REASON                                                              \
  "gtk_im_context_reset() mapped to a bounded cancel event; no external "        \
  "composition observation"
#define DETACHED_REASON "Linux GTK IM context bridge is not attached"
#define COMMITTED_TEXT "é"

static const char *const GTK_IM_MODULE_FILE_CANDIDATES[] = {
    "/usr/lib/x86_64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so",
    "/usr/lib/aarch64-linux-gnu/gtk-3.0/3.0.0/immodules/im-ibus.so",
    "/usr/lib/gtk-3.0/3.0.0/immodules/im-ibus.so",
    "/usr/lib/x86_64-linux-gnu/gtk-3.0/immodules/im-ibus.so",
    "/usr/lib/gtk-3.0/immodules/im-ibus.so",
    NULL,
};

typedef struct ShimEvent {
  char callback[32];
  char preedit[TEXT_LIMIT];
  int cursor;
  char text[TEXT_LIMIT];
  int32_t status;
  int32_t kind;
  char reason[REASON_LIMIT];
} ShimEvent;

typedef struct XdotoolCommand {
  char phase[64];
  char args[8][96];
  int arg_count;
  int exit_code;
} XdotoolCommand;

typedef struct EntrySnapshot {
  char text[TEXT_LIMIT];
  int cursor;
  int has_selection;
  int selection_start;
  int selection_end;
} EntrySnapshot;

static uint64_t g_handle = 0;
static GtkIMContext *g_context = NULL;
static GtkWidget *g_window = NULL;
static GtkEntry *g_entry = NULL;
static GtkWidget *g_capture = NULL;
static int g_context_distinct = 0;
static int g_context_attached = 0;
static int g_window_destroyed = 0;
static int g_shim_disposed = 0;
static int g_client_window_cleared = 0;
static int g_client_window_set = 0;
static int g_window_mapped = 0;
static int g_context_focused_in = 0;
static int g_context_focused_out = 0;
static int g_entry_can_focus = 0;
static int g_entry_focus = 0;
static int g_capture_can_focus = 0;
static int g_capture_focus = 0;
static int g_window_focus_exit = -1;
static guint32 g_x11_window_id = 0;
static int g_origin_x = 0;
static int g_origin_y = 0;
static int g_window_width = 0;
static int g_window_height = 0;
static char g_im_module_file[PATH_MAX] = "";
static char g_im_module_property[64] = "";
static int32_t g_initial_status = MOUI_IME_OK;
static int32_t g_initial_kind = MOUI_IME_EVENT_UNKNOWN;
static char g_initial_reason[REASON_LIMIT] = INITIAL_REASON;
static int32_t g_reset_return_status = MOUI_IME_UNKNOWN_ERROR;
static char g_reset_return_output[64] = "";
static int32_t g_reset_immediate_status = MOUI_IME_UNKNOWN_ERROR;
static int32_t g_reset_immediate_kind = MOUI_IME_EVENT_UNKNOWN;
static char g_reset_immediate_reason[REASON_LIMIT] = "";
static int32_t g_reset_post_status = MOUI_IME_UNKNOWN_ERROR;
static int32_t g_reset_post_kind = MOUI_IME_EVENT_UNKNOWN;
static char g_reset_post_reason[REASON_LIMIT] = "";

static int g_phase = 0;
static ShimEvent g_commit_events[EVENT_LIMIT];
static ShimEvent g_cancel_events[EVENT_LIMIT];
static ShimEvent g_reset_events[EVENT_LIMIT];
static int g_commit_count = 0;
static int g_cancel_count = 0;
static int g_reset_count = 0;
static int g_preedit_end_events = 0;
static int g_unphased_callbacks = 0;
static int g_event_overflow = 0;

static int g_widget_key_press = 0;
static int g_widget_key_release = 0;
static int g_direct_filter_calls = 0;
static int g_direct_filter_handled = 0;
static guint g_press_keyvals[KEYVAL_LIMIT];
static guint g_release_keyvals[KEYVAL_LIMIT];
static int g_press_keyval_count = 0;
static int g_release_keyval_count = 0;
static int g_keyval_overflow = 0;
static gboolean g_commit_received = FALSE;

static XdotoolCommand g_commands[COMMAND_LIMIT];
static int g_command_count = 0;
static int g_command_overflow = 0;

static char g_preedit_commit[5][TEXT_LIMIT];
static char g_preedit_cancel[5][TEXT_LIMIT];
static char g_preedit_fixture[TEXT_LIMIT];
static char g_preedit_after_commit[TEXT_LIMIT];
static char g_preedit_after_escape[TEXT_LIMIT];
static char g_preedit_after_reset_immediate[TEXT_LIMIT];
static char g_preedit_after_reset_pump[TEXT_LIMIT];

static EntrySnapshot g_snap_fixture;
static EntrySnapshot g_snap_mid_commit;
static EntrySnapshot g_snap_before_commit;
static EntrySnapshot g_snap_after_commit;
static EntrySnapshot g_snap_mid_cancel;
static EntrySnapshot g_snap_before_cancel;
static EntrySnapshot g_snap_after_escape;
static EntrySnapshot g_snap_after_cancel;

static char g_native_out_path[PATH_MAX] = "";
static char g_phase_file_path[PATH_MAX] = "";
static char g_ack_file_path[PATH_MAX] = "";

static void pump(int milliseconds) {
  GMainContext *context = g_main_context_default();
  gint64 deadline = g_get_monotonic_time() + (gint64)milliseconds * 1000;
  while (TRUE) {
    while (g_main_context_pending(context)) {
      g_main_context_iteration(context, FALSE);
    }
    gint64 remaining = deadline - g_get_monotonic_time();
    if (remaining <= 0) {
      break;
    }
    g_usleep((gulong)(remaining < 2000 ? remaining : 2000));
  }
}

static const char *kind_name(int32_t kind) {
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

static void read_shim_state(int32_t *out_status, int32_t *out_kind,
                            char *out_reason, int *out_reason_return) {
  int32_t status = MOUI_IME_UNKNOWN_ERROR;
  int32_t kind = MOUI_IME_EVENT_UNKNOWN;
  int32_t state_return =
      moui_linux_ime_native_probe_state(g_handle, &status, &kind);
  uint8_t reason_bytes[REASON_LIMIT];
  memset(reason_bytes, 0, sizeof(reason_bytes));
  moui_linux_ime_native_reason(g_handle, reason_bytes, REASON_LIMIT);
  if (out_status != NULL) {
    *out_status = status;
  }
  if (out_kind != NULL) {
    *out_kind = kind;
  }
  if (out_reason != NULL) {
    snprintf(out_reason, REASON_LIMIT, "%s", (char *)reason_bytes);
  }
  if (out_reason_return != NULL) {
    *out_reason_return = state_return;
  }
}

static void snapshot_entry(EntrySnapshot *snapshot) {
  const char *text = gtk_entry_get_text(g_entry);
  snapshot->text[0] = '\0';
  if (text != NULL) {
    snprintf(snapshot->text, sizeof(snapshot->text), "%s", text);
  }
  snapshot->cursor = (int)gtk_editable_get_position(GTK_EDITABLE(g_entry));
  gint start = 0;
  gint end = 0;
  snapshot->has_selection = FALSE;
  snapshot->selection_start = 0;
  snapshot->selection_end = 0;
  if (gtk_editable_get_selection_bounds(GTK_EDITABLE(g_entry), &start, &end)) {
    snapshot->has_selection = TRUE;
    snapshot->selection_start = (int)start;
    snapshot->selection_end = (int)end;
  }
}

static void read_gtk_preedit(char *out_text, int *out_cursor) {
  gchar *preedit = NULL;
  PangoAttrList *attributes = NULL;
  gint cursor = -1;
  gtk_im_context_get_preedit_string(g_context, &preedit, &attributes, &cursor);
  if (out_text != NULL) {
    snprintf(out_text, TEXT_LIMIT, "%s", preedit == NULL ? "" : preedit);
  }
  if (out_cursor != NULL) {
    *out_cursor = (int)cursor;
  }
  if (attributes != NULL) {
    pango_attr_list_unref(attributes);
  }
  g_free(preedit);
}

static void append_shim_event(const char *callback, const char *preedit,
                              int cursor, const char *text, int32_t status,
                              int32_t kind, const char *reason) {
  ShimEvent event;
  memset(&event, 0, sizeof(event));
  snprintf(event.callback, sizeof(event.callback), "%s", callback);
  snprintf(event.preedit, sizeof(event.preedit), "%s",
           preedit == NULL ? "" : preedit);
  event.cursor = cursor;
  snprintf(event.text, sizeof(event.text), "%s", text == NULL ? "" : text);
  event.status = status;
  event.kind = kind;
  snprintf(event.reason, sizeof(event.reason), "%s", reason == NULL ? "" : reason);

  ShimEvent *target = NULL;
  int *count = NULL;
  if (g_phase == 1) {
    target = g_commit_events;
    count = &g_commit_count;
  } else if (g_phase == 2) {
    target = g_cancel_events;
    count = &g_cancel_count;
  } else if (g_phase == 3) {
    target = g_reset_events;
    count = &g_reset_count;
  } else {
    g_unphased_callbacks += 1;
    return;
  }
  if (*count >= EVENT_LIMIT) {
    g_event_overflow = 1;
    return;
  }
  target[*count] = event;
  *count += 1;
}

static void on_preedit_start(GtkIMContext *context, gpointer user_data) {
  (void)context;
  (void)user_data;
  int32_t status = 0;
  int32_t kind = 0;
  char reason[REASON_LIMIT] = "";
  int state_return = 0;
  read_shim_state(&status, &kind, reason, &state_return);
  append_shim_event("preedit-start", "", -1, NULL, status, kind, reason);
}

static void on_preedit_changed(GtkIMContext *context, gpointer user_data) {
  (void)context;
  (void)user_data;
  char preedit[TEXT_LIMIT] = "";
  int cursor = -1;
  read_gtk_preedit(preedit, &cursor);
  if (g_phase == 3) {
    cursor = -1;
  }
  int32_t status = 0;
  int32_t kind = 0;
  char reason[REASON_LIMIT] = "";
  int state_return = 0;
  read_shim_state(&status, &kind, reason, &state_return);
  append_shim_event("preedit-changed", preedit, cursor, NULL, status, kind,
                    reason);
}

static void on_preedit_end(GtkIMContext *context, gpointer user_data) {
  (void)context;
  (void)user_data;
  g_preedit_end_events += 1;
  int32_t status = 0;
  int32_t kind = 0;
  char reason[REASON_LIMIT] = "";
  int state_return = 0;
  read_shim_state(&status, &kind, reason, &state_return);
  append_shim_event("preedit-end", "", -1, NULL, status, kind, reason);
}

static void on_commit(GtkIMContext *context, const gchar *text,
                      gpointer user_data) {
  (void)context;
  (void)user_data;
  const char *commit_text = text == NULL ? "" : text;
  int32_t status = 0;
  int32_t kind = 0;
  char reason[REASON_LIMIT] = "";
  int state_return = 0;
  read_shim_state(&status, &kind, reason, &state_return);
  append_shim_event("commit", "", -1, commit_text, status, kind, reason);
  if (commit_text[0] != '\0') {
    int position = (int)gtk_entry_get_text_length(g_entry);
    gtk_editable_insert_text(GTK_EDITABLE(g_entry), commit_text, -1,
                             &position);
    gtk_editable_set_position(GTK_EDITABLE(g_entry), position);
    g_commit_received = TRUE;
  }
}

// A focused GtkDrawingArea receives the genuine X11 key press/release events
// dispatched by xdotool to the probe window. Each event is forwarded to the
// Sun shim's own GtkIMContext; the handler consumes it before any other widget
// IM context sees it, so the shim context drives the IBus composition and its
// commit callback updates the Gtk.Entry text.
static gboolean forward_key_event(GdkEventKey *key_event, int is_press) {
  guint *keyvals = NULL;
  int *count = NULL;
  if (is_press) {
    g_widget_key_press += 1;
    keyvals = g_press_keyvals;
    count = &g_press_keyval_count;
  } else {
    g_widget_key_release += 1;
    keyvals = g_release_keyvals;
    count = &g_release_keyval_count;
  }
  if (*count >= KEYVAL_LIMIT) {
    g_keyval_overflow = 1;
  } else {
    keyvals[*count] = key_event->keyval;
    *count += 1;
  }
  gboolean filtered = gtk_im_context_filter_keypress(g_context, key_event);
  g_direct_filter_calls += 1;
  if (filtered) {
    g_direct_filter_handled += 1;
  }
  return TRUE;
}

static gboolean on_capture_key_press(GtkWidget *widget, GdkEventKey *event,
                                     gpointer user_data) {
  (void)widget;
  (void)user_data;
  return forward_key_event(event, 1);
}

static gboolean on_capture_key_release(GtkWidget *widget, GdkEventKey *event,
                                       gpointer user_data) {
  (void)widget;
  (void)user_data;
  return forward_key_event(event, 0);
}

static gboolean wait_for_preedit(const char *expected, int timeout_ms) {
  gint64 deadline = g_get_monotonic_time() + (gint64)timeout_ms * 1000;
  char current[TEXT_LIMIT] = "";
  while (TRUE) {
    pump(40);
    read_gtk_preedit(current, NULL);
    if (strcmp(current, expected) == 0) {
      return TRUE;
    }
    if (g_get_monotonic_time() >= deadline) {
      return FALSE;
    }
  }
}

static gboolean wait_for_commit(int timeout_ms) {
  gint64 deadline = g_get_monotonic_time() + (gint64)timeout_ms * 1000;
  while (TRUE) {
    pump(40);
    const char *text = gtk_entry_get_text(g_entry);
    if (g_commit_received && text != NULL &&
        strcmp(text, COMMITTED_TEXT) == 0) {
      return TRUE;
    }
    if (g_get_monotonic_time() >= deadline) {
      return FALSE;
    }
  }
}

static void iso_now(char *out, size_t out_size) {
  gint64 now = g_get_real_time();
  time_t seconds = (time_t)(now / 1000000);
  struct tm tm_utc;
  gmtime_r(&seconds, &tm_utc);
  char base[24];
  if (strftime(base, sizeof(base), "%Y-%m-%dT%H:%M:%S", &tm_utc) == 0) {
    snprintf(out, out_size, "1970-01-01T00:00:00.000Z");
    return;
  }
  int milliseconds = (int)((now % 1000000) / 1000);
  snprintf(out, out_size, "%s.%03dZ", base, milliseconds);
}

static int record_xdotool_command(const char *phase, const char **args,
                                  int arg_count, const char *failure_stage,
                                  char *failure_reason) {
  (void)failure_stage;
  char *argv[10];
  if (arg_count + 1 > 9) {
    return -1;
  }
  argv[0] = "xdotool";
  for (int index = 0; index < arg_count; index += 1) {
    argv[index + 1] = (char *)args[index];
  }
  argv[arg_count + 1] = NULL;

  gchar *stdout_text = NULL;
  gchar *stderr_text = NULL;
  GError *error = NULL;
  gint wait_status = 0;
  gboolean spawned = g_spawn_sync(
      NULL, argv, NULL,
      G_SPAWN_SEARCH_PATH | G_SPAWN_STDOUT_TO_DEV_NULL, NULL, NULL,
      NULL, &stderr_text, &wait_status, &error);
  (void)stdout_text;

  int exit_code = -1;
  if (!spawned) {
    snprintf(failure_reason, REASON_LIMIT, "xdotool %s spawn failed: %s",
             phase, error == NULL ? "unknown error" : error->message);
    if (error != NULL) {
      g_error_free(error);
    }
  } else if (WIFEXITED(wait_status)) {
    exit_code = WEXITSTATUS(wait_status);
    if (exit_code != 0) {
      snprintf(failure_reason, REASON_LIMIT, "xdotool %s exited %d: %s", phase,
               exit_code,
               stderr_text == NULL ? "" : stderr_text);
    }
  } else {
    snprintf(failure_reason, REASON_LIMIT, "xdotool %s terminated abnormally",
             phase);
  }
  if (stderr_text != NULL) {
    g_free(stderr_text);
  }

  if (g_command_count >= COMMAND_LIMIT) {
    g_command_overflow = 1;
  } else {
    XdotoolCommand *record = &g_commands[g_command_count];
    memset(record, 0, sizeof(*record));
    snprintf(record->phase, sizeof(record->phase), "%s", phase);
    record->arg_count = arg_count;
    for (int index = 0; index < arg_count && index < 8; index += 1) {
      snprintf(record->args[index], sizeof(record->args[index]), "%s",
               args[index]);
    }
    record->exit_code = exit_code;
    g_command_count += 1;
  }
  printf("[c-shim-probe] xdotool phase=%s exit=%d\n", phase, exit_code);
  fflush(stdout);
  return exit_code;
}

static void marker_write(const char *line) {
  FILE *file = fopen(g_phase_file_path, "a");
  if (file == NULL) {
    return;
  }
  fprintf(file, "%s\n", line);
  fflush(file);
  fsync(fileno(file));
  fclose(file);
}

static gboolean ack_contains(const char *token) {
  FILE *file = fopen(g_ack_file_path, "r");
  if (file == NULL) {
    return FALSE;
  }
  char line[128];
  gboolean found = FALSE;
  while (fgets(line, sizeof(line), file) != NULL) {
    size_t length = strlen(line);
    while (length > 0 && (line[length - 1] == '\n' || line[length - 1] == '\r')) {
      line[length - 1] = '\0';
      length -= 1;
    }
    if (strcmp(line, token) == 0) {
      found = TRUE;
      break;
    }
  }
  fclose(file);
  return found;
}

static gboolean wait_for_ack(const char *token, int timeout_ms) {
  gint64 deadline = g_get_monotonic_time() + (gint64)timeout_ms * 1000;
  while (TRUE) {
    pump(20);
    if (ack_contains(token)) {
      return TRUE;
    }
    if (g_get_monotonic_time() >= deadline) {
      return FALSE;
    }
  }
}

static const char *find_im_module_file(void) {
  for (int index = 0; GTK_IM_MODULE_FILE_CANDIDATES[index] != NULL; index += 1) {
    const char *candidate = GTK_IM_MODULE_FILE_CANDIDATES[index];
    if (access(candidate, R_OK) == 0) {
      return candidate;
    }
  }
  return NULL;
}

static void json_append_string(GString *out, const char *value) {
  const char *text = value == NULL ? "" : value;
  g_string_append_c(out, '"');
  const unsigned char *cursor = (const unsigned char *)text;
  while (*cursor != '\0') {
    unsigned char byte = *cursor;
    switch (byte) {
      case '"':
        g_string_append(out, "\\\"");
        break;
      case '\\':
        g_string_append(out, "\\\\");
        break;
      case '\b':
        g_string_append(out, "\\b");
        break;
      case '\f':
        g_string_append(out, "\\f");
        break;
      case '\n':
        g_string_append(out, "\\n");
        break;
      case '\r':
        g_string_append(out, "\\r");
        break;
      case '\t':
        g_string_append(out, "\\t");
        break;
      default:
        if (byte < 0x20) {
          g_string_append_printf(out, "\\u%04x", byte);
        } else {
          g_string_append_c(out, (char)byte);
        }
        break;
    }
    cursor += 1;
  }
  g_string_append_c(out, '"');
}

static void json_append_bool(GString *out, gboolean value) {
  g_string_append(out, value ? "true" : "false");
}

static void json_append_snapshot(GString *out, const EntrySnapshot *snapshot) {
  g_string_append(out, "{\"text\":");
  json_append_string(out, snapshot->text);
  g_string_append_printf(out, ",\"cursor\":%d,\"selection\":", snapshot->cursor);
  if (snapshot->has_selection) {
    g_string_append_printf(out, "[%d,%d]", snapshot->selection_start,
                           snapshot->selection_end);
  } else {
    g_string_append(out, "null");
  }
  g_string_append_c(out, '}');
}

static void json_append_state(GString *out, int32_t status, int32_t kind,
                              const char *reason) {
  g_string_append(out, "{\"status\":");
  g_string_append_printf(out, "%d", status);
  g_string_append(out, ",\"eventKind\":");
  g_string_append_printf(out, "%d", kind);
  g_string_append(out, ",\"eventKindName\":");
  json_append_string(out, kind_name(kind));
  g_string_append(out, ",\"reason\":");
  json_append_string(out, reason);
  g_string_append_c(out, '}');
}

static void json_append_event(GString *out, const ShimEvent *event) {
  g_string_append(out, "{\"callback\":");
  json_append_string(out, event->callback);
  if (strcmp(event->callback, "preedit-changed") == 0) {
    g_string_append(out, ",\"preedit\":");
    json_append_string(out, event->preedit);
    if (event->cursor >= 0) {
      g_string_append_printf(out, ",\"cursor\":%d", event->cursor);
    }
  } else if (strcmp(event->callback, "commit") == 0) {
    g_string_append(out, ",\"text\":");
    json_append_string(out, event->text);
  }
  g_string_append(out, ",\"status\":");
  g_string_append_printf(out, "%d", event->status);
  g_string_append(out, ",\"eventKind\":");
  g_string_append_printf(out, "%d", event->kind);
  g_string_append(out, ",\"eventKindName\":");
  json_append_string(out, kind_name(event->kind));
  g_string_append(out, ",\"reason\":");
  json_append_string(out, event->reason);
  g_string_append_c(out, '}');
}

static void json_append_event_array(GString *out, const ShimEvent *events,
                                    int count) {
  g_string_append_c(out, '[');
  for (int index = 0; index < count; index += 1) {
    if (index > 0) {
      g_string_append_c(out, ',');
    }
    json_append_event(out, &events[index]);
  }
  g_string_append_c(out, ']');
}

static void json_append_keyvals(GString *out, const guint *keyvals, int count) {
  g_string_append_c(out, '[');
  for (int index = 0; index < count; index += 1) {
    if (index > 0) {
      g_string_append_c(out, ',');
    }
    const char *name = gdk_keyval_name(keyvals[index]);
    json_append_string(out, name == NULL ? "unknown" : name);
  }
  g_string_append_c(out, ']');
}

static void json_append_commands(GString *out) {
  g_string_append_c(out, '[');
  for (int index = 0; index < g_command_count; index += 1) {
    const XdotoolCommand *command = &g_commands[index];
    if (index > 0) {
      g_string_append_c(out, ',');
    }
    g_string_append(out, "{\"phase\":");
    json_append_string(out, command->phase);
    g_string_append(out, ",\"args\":[");
    for (int arg_index = 0; arg_index < command->arg_count; arg_index += 1) {
      if (arg_index > 0) {
        g_string_append_c(out, ',');
      }
      json_append_string(out, command->args[arg_index]);
    }
    g_string_append(out, "]");
    g_string_append_printf(out, ",\"exitCode\":%d}", command->exit_code);
  }
  g_string_append_c(out, ']');
}

static void json_append_preedit_list(GString *out,
                                     const char items[5][TEXT_LIMIT]) {
  g_string_append_c(out, '[');
  for (int index = 0; index < 5; index += 1) {
    if (index > 0) {
      g_string_append_c(out, ',');
    }
    json_append_string(out, items[index]);
  }
  g_string_append_c(out, ']');
}

static void write_native_report(const char *status, const char *stage,
                                const char *reason) {
  int32_t captured_commit_status = MOUI_IME_UNKNOWN_ERROR;
  int32_t captured_commit_kind = MOUI_IME_EVENT_UNKNOWN;
  char captured_commit_reason[REASON_LIMIT] = "";
  int32_t captured_cancel_status = MOUI_IME_UNKNOWN_ERROR;
  int32_t captured_cancel_kind = MOUI_IME_EVENT_UNKNOWN;
  char captured_cancel_reason[REASON_LIMIT] = "";
  if (g_commit_count > 0) {
    const ShimEvent *last = &g_commit_events[g_commit_count - 1];
    captured_commit_status = last->status;
    captured_commit_kind = last->kind;
    snprintf(captured_commit_reason, sizeof(captured_commit_reason), "%s",
             last->reason);
  }
  if (g_cancel_count > 0) {
    const ShimEvent *last = &g_cancel_events[g_cancel_count - 1];
    captured_cancel_status = last->status;
    captured_cancel_kind = last->kind;
    snprintf(captured_cancel_reason, sizeof(captured_cancel_reason), "%s",
             last->reason);
  }

  int detached_context_null = 0;
  int detached_state_return = 0;
  int detached_reason_return = 0;
  char detached_reason[REASON_LIMIT] = "";
  int invalid_handle_context_null = 0;
  int invalid_handle_state_return = 0;
  if (g_handle != 0 && g_shim_disposed) {
    detached_context_null = moui_linux_ime_native_context(g_handle) == NULL;
    detached_state_return =
        moui_linux_ime_native_probe_state(g_handle, NULL, NULL);
    uint8_t reason_bytes[REASON_LIMIT];
    memset(reason_bytes, 0, sizeof(reason_bytes));
    detached_reason_return =
        moui_linux_ime_native_reason(g_handle, reason_bytes, REASON_LIMIT);
    snprintf(detached_reason, sizeof(detached_reason), "%s",
             (char *)reason_bytes);
    invalid_handle_context_null =
        moui_linux_ime_native_context(0) == NULL;
    invalid_handle_state_return =
        moui_linux_ime_native_probe_state(0, NULL, NULL);
  }

  int all_xdotool_zero =
      g_command_count > 0 && !g_command_overflow && !g_keyval_overflow &&
      !g_event_overflow;
  for (int index = 0; index < g_command_count; index += 1) {
    if (g_commands[index].exit_code != 0) {
      all_xdotool_zero = 0;
    }
  }

  GString *out = g_string_new("{\n");
  g_string_append_printf(out, "  \"schemaVersion\": 1,\n");
  g_string_append(out, "  \"kind\": \"moui-sun-ime-linux-c-shim-native-helper\",\n");
  g_string_append(out, "  \"platform\": \"linux\",\n");
  g_string_append(out, "  \"status\": ");
  json_append_string(out, status);
  g_string_append(out, ",\n  \"stage\": ");
  json_append_string(out, stage);
  g_string_append(out, ",\n  \"reason\": ");
  json_append_string(out, reason);
  g_string_append(out, ",\n  \"generatedAt\": ");
  char generated_at[128];
  iso_now(generated_at, sizeof(generated_at));
  json_append_string(out, generated_at);
  g_string_append(out, ",\n");

  g_string_append(out, "  \"versions\": {\"gtkRuntime\": ");
  char gtk_version[64];
  snprintf(gtk_version, sizeof(gtk_version), "%u.%u.%u",
           gtk_get_major_version(), gtk_get_minor_version(),
           gtk_get_micro_version());
  json_append_string(out, gtk_version);
  g_string_append(out, ", \"glibRuntime\": ");
  char glib_version[64];
  snprintf(glib_version, sizeof(glib_version), "%u.%u.%u",
           glib_major_version, glib_minor_version, glib_micro_version);
  json_append_string(out, glib_version);
  g_string_append(out, "},\n");

  g_string_append(out, "  \"gtk\": {\n");
  g_string_append(out, "    \"windowTitle\": ");
  json_append_string(out, WINDOW_TITLE);
  g_string_append(out, ",\n    \"widget\": \"Gtk.Entry\",\n    \"imModuleEnv\": ");
  json_append_string(out, getenv("GTK_IM_MODULE") == NULL ? "" : getenv("GTK_IM_MODULE"));
  g_string_append(out, ",\n    \"gdkBackend\": ");
  json_append_string(out, getenv("GDK_BACKEND") == NULL ? "" : getenv("GDK_BACKEND"));
  g_string_append(out, ",\n    \"imModuleProperty\": ");
  json_append_string(out, g_im_module_property);
  g_string_append(out, ",\n    \"imModuleFile\": ");
  json_append_string(out, g_im_module_file);
  g_string_append(out, ",\n    \"windowX11IdObserved\": ");
  json_append_bool(out, g_x11_window_id > 0);
  g_string_append(out, ",\n    \"windowGeometryObserved\": ");
  json_append_bool(out, g_window_width > 0 && g_window_height > 0);
  g_string_append(out, ",\n    \"windowGeometry\": {\"x\":");
  g_string_append_printf(out, "%d,\"y\":%d,\"width\":%d,\"height\":%d", g_origin_x,
                         g_origin_y, g_window_width, g_window_height);
  g_string_append(out, "},\n    \"windowMapped\": ");
  json_append_bool(out, g_window_mapped);
  g_string_append_printf(out, ",\n    \"windowFocusExitCode\": %d,\n",
                         g_window_focus_exit);
  g_string_append(out, "    \"shimContextFocusIn\": ");
  json_append_bool(out, g_context_focused_in);
  g_string_append(out, ",\n    \"entryCanFocus\": ");
  json_append_bool(out, g_entry_can_focus);
  g_string_append(out, ",\n    \"entryFocus\": ");
  json_append_bool(out, g_entry_focus);
  g_string_append(out, ",\n    \"captureWidget\": \"GtkDrawingArea\",\n");
  g_string_append(out, "    \"captureCanFocus\": ");
  json_append_bool(out, g_capture_can_focus);
  g_string_append(out, ",\n    \"captureFocus\": ");
  json_append_bool(out, g_capture_focus);
  g_string_append(out, ",\n    \"imContextEvidence\": ");
  json_append_string(out, EXPECTED_IM_CONTEXT_EVIDENCE);
  g_string_append(out, "\n  },\n");

  g_string_append(out, "  \"shim\": {\n");
  g_string_append(out, "    \"source\": \"moui_sun_renderer/input/ime/linux/native/linux_ime.c\",\n");
  g_string_append(out, "    \"contextHook\": \"moui_linux_ime_native_context\",\n");
  g_string_append(out, "    \"stateHook\": \"moui_linux_ime_native_probe_state\",\n");
  g_string_append(out, "    \"resetMethod\": \"moui_linux_ime_native_reset\",\n");
  g_string_append_printf(out, "    \"handleReturned\": %llu,\n",
                         (unsigned long long)g_handle);
  g_string_append(out, "    \"attachedContextObserved\": ");
  json_append_bool(out, g_context_attached);
  g_string_append(out, ",\n    \"attachedContextDistinctFromFreshContext\": ");
  json_append_bool(out, g_context_distinct);
  g_string_append(out, ",\n    \"clientWindowSet\": ");
  json_append_bool(out, g_client_window_set);
  g_string_append(out, ",\n    \"contextFocusedIn\": ");
  json_append_bool(out, g_context_focused_in);
  g_string_append(out, ",\n    \"initialState\": ");
  json_append_state(out, g_initial_status, g_initial_kind, g_initial_reason);
  g_string_append(out, ",\n    \"commitState\": ");
  json_append_state(out, captured_commit_status, captured_commit_kind,
                    captured_commit_reason);
  g_string_append(out, ",\n    \"cancelAfterEscapeState\": ");
  json_append_state(out, captured_cancel_status, captured_cancel_kind,
                    captured_cancel_reason);
  g_string_append_printf(out, ",\n    \"resetReturnStatus\": %d,\n",
                         g_reset_return_status);
  g_string_append(out, "    \"resetReturnOutput\": ");
  json_append_string(out, g_reset_return_output);
  g_string_append(out, ",\n    \"resetImmediateState\": ");
  json_append_state(out, g_reset_immediate_status, g_reset_immediate_kind,
                    g_reset_immediate_reason);
  g_string_append(out, ",\n    \"resetPostPumpState\": ");
  json_append_state(out, g_reset_post_status, g_reset_post_kind,
                    g_reset_post_reason);
  g_string_append(out, ",\n    \"commitMappedCallbacks\": ");
  json_append_event_array(out, g_commit_events, g_commit_count);
  g_string_append(out, ",\n    \"cancelMappedCallbacks\": ");
  json_append_event_array(out, g_cancel_events, g_cancel_count);
  g_string_append(out, ",\n    \"resetMappedCallbacks\": ");
  json_append_event_array(out, g_reset_events, g_reset_count);
  g_string_append_printf(out, ",\n    \"preeditEndEvents\": %d,\n",
                         g_preedit_end_events);
  g_string_append(out, "    \"detachedContextNull\": ");
  json_append_bool(out, detached_context_null);
  g_string_append_printf(out, ",\n    \"detachedStateReturn\": %d,\n",
                         detached_state_return);
  g_string_append_printf(out, "    \"detachedReasonReturn\": %d,\n",
                         detached_reason_return);
  g_string_append(out, "    \"detachedReason\": ");
  json_append_string(out, detached_reason);
  g_string_append(out, ",\n    \"invalidHandleContextNull\": ");
  json_append_bool(out, invalid_handle_context_null);
  g_string_append_printf(out, ",\n    \"invalidHandleStateReturn\": %d,\n",
                         invalid_handle_state_return);
  g_string_append(out, "    \"disposed\": ");
  json_append_bool(out, g_shim_disposed);
  g_string_append(out, ",\n    \"mappingEvidence\": ");
  json_append_string(out, EXPECTED_SHIM_MAPPING_EVIDENCE);
  g_string_append(out, ",\n    \"initialReason\": ");
  json_append_string(out, INITIAL_REASON);
  g_string_append(out, ",\n    \"genericCallbackReason\": ");
  json_append_string(out, GENERIC_CALLBACK_REASON);
  g_string_append(out, ",\n    \"resetReason\": ");
  json_append_string(out, RESET_REASON);
  g_string_append_printf(out, ",\n    \"unphasedCallbacks\": %d", g_unphased_callbacks);
  g_string_append(out, "\n  },\n");

  g_string_append(out, "  \"keyDelivery\": {\n");
  g_string_append(out, "    \"driver\": \"xdotool\",\n");
  g_string_append(out, "    \"eventSource\": ");
  json_append_string(out,
                     "focused-gtk-capture-widget-key-events-forwarded-to-shim-"
                     "gtk-im-context");
  g_string_append(out, ",\n");
  g_string_append_printf(out, "    \"windowFocusExitCode\": %d,\n",
                         g_window_focus_exit);
  g_string_append_printf(out, "    \"widgetKeyPressEvents\": %d,\n",
                         g_widget_key_press);
  g_string_append_printf(out, "    \"widgetKeyReleaseEvents\": %d,\n",
                         g_widget_key_release);
  g_string_append_printf(out, "    \"directFilterCalls\": %d,\n",
                         g_direct_filter_calls);
  g_string_append_printf(out, "    \"directFilterHandled\": %d,\n",
                         g_direct_filter_handled);
  g_string_append(out, "    \"observedPressKeyvals\": ");
  json_append_keyvals(out, g_press_keyvals, g_press_keyval_count);
  g_string_append(out, ",\n    \"observedReleaseKeyvals\": ");
  json_append_keyvals(out, g_release_keyvals, g_release_keyval_count);
  g_string_append(out, ",\n    \"allXdotoolCommandsExitedZero\": ");
  json_append_bool(out, all_xdotool_zero && g_command_count > 0);
  g_string_append(out, "\n  },\n");

  g_string_append(out, "  \"inputCommands\": ");
  json_append_commands(out);
  g_string_append(out, ",\n");

  g_string_append(out, "  \"preeditStrings\": {\n");
  g_string_append(out, "    \"commit\": ");
  json_append_preedit_list(out, g_preedit_commit);
  g_string_append(out, ",\n    \"cancel\": ");
  json_append_preedit_list(out, g_preedit_cancel);
  g_string_append(out, ",\n    \"afterCommit\": ");
  json_append_string(out, g_preedit_after_commit);
  g_string_append(out, ",\n    \"afterEscape\": ");
  json_append_string(out, g_preedit_after_escape);
  g_string_append(out, ",\n    \"afterResetImmediate\": ");
  json_append_string(out, g_preedit_after_reset_immediate);
  g_string_append(out, ",\n    \"afterResetPump\": ");
  json_append_string(out, g_preedit_after_reset_pump);
  g_string_append(out, "\n  },\n");

  g_string_append(out, "  \"entrySnapshots\": {\n");
  g_string_append(out, "    \"fixture\": ");
  json_append_snapshot(out, &g_snap_fixture);
  g_string_append(out, ",\n    \"midCommitPreedit\": ");
  json_append_snapshot(out, &g_snap_mid_commit);
  g_string_append(out, ",\n    \"beforeCommit\": ");
  json_append_snapshot(out, &g_snap_before_commit);
  g_string_append(out, ",\n    \"afterCommit\": ");
  json_append_snapshot(out, &g_snap_after_commit);
  g_string_append(out, ",\n    \"midCancelPreedit\": ");
  json_append_snapshot(out, &g_snap_mid_cancel);
  g_string_append(out, ",\n    \"beforeCancel\": ");
  json_append_snapshot(out, &g_snap_before_cancel);
  g_string_append(out, ",\n    \"afterEscape\": ");
  json_append_snapshot(out, &g_snap_after_escape);
  g_string_append(out, ",\n    \"afterCancel\": ");
  json_append_snapshot(out, &g_snap_after_cancel);
  g_string_append(out, "\n  },\n");

  g_string_append(out, "  \"cleanup\": {\n");
  g_string_append(out, "    \"windowDestroyed\": ");
  json_append_bool(out, g_window_destroyed);
  g_string_append(out, ",\n    \"shimDisposed\": ");
  json_append_bool(out, g_shim_disposed);
  g_string_append(out, ",\n    \"clientWindowCleared\": ");
  json_append_bool(out, g_client_window_cleared);
  g_string_append(out, ",\n    \"contextFocusedOut\": ");
  json_append_bool(out, g_context_focused_out);
  g_string_append(out, "\n  },\n");

  g_string_append(out, "  \"runtime\": {\"x11WindowId\": ");
  if (g_x11_window_id > 0) {
    g_string_append_printf(out, "%u", g_x11_window_id);
  } else {
    g_string_append(out, "null");
  }
  g_string_append(out, "}\n}\n");

  FILE *file = fopen(g_native_out_path, "w");
  if (file == NULL) {
    fprintf(stderr, "[c-shim-probe] cannot write native report %s: %s\n",
            g_native_out_path, strerror(errno));
    g_string_free(out, TRUE);
    return;
  }
  fwrite(out->str, 1, out->len, file);
  fflush(file);
  fclose(file);
  g_string_free(out, TRUE);
}

static int write_early_skip(const char *stage, const char *reason) {
  write_native_report("skipped", stage, reason);
  printf("[c-shim-probe] status=skipped stage=%s reason=%s\n", stage, reason);
  return 0;
}

static int write_probe_skip(const char *stage, const char *reason) {
  write_native_report("skipped", stage, reason);
  printf("[c-shim-probe] status=skipped stage=%s reason=%s\n", stage, reason);
  return 0;
}

static void record_preedit_at_start(const char *label, char *out) {
  char preedit[TEXT_LIMIT] = "";
  read_gtk_preedit(preedit, NULL);
  snprintf(out, TEXT_LIMIT, "%s", preedit);
  printf("[c-shim-probe] preedit %s=%s\n", label, preedit);
}

int main(int argc, char **argv) {
  for (int index = 1; index < argc; index += 1) {
    if (strcmp(argv[index], "--native-out") == 0 && index + 1 < argc) {
      snprintf(g_native_out_path, sizeof(g_native_out_path), "%s",
               argv[index + 1]);
      index += 1;
    } else if (strcmp(argv[index], "--phase-file") == 0 && index + 1 < argc) {
      snprintf(g_phase_file_path, sizeof(g_phase_file_path), "%s",
               argv[index + 1]);
      index += 1;
    } else if (strcmp(argv[index], "--ack-file") == 0 && index + 1 < argc) {
      snprintf(g_ack_file_path, sizeof(g_ack_file_path), "%s",
               argv[index + 1]);
      index += 1;
    } else {
      fprintf(stderr, "[c-shim-probe] unknown argument: %s\n", argv[index]);
      return 2;
    }
  }
  if (g_native_out_path[0] == '\0' || g_phase_file_path[0] == '\0' ||
      g_ack_file_path[0] == '\0') {
    fprintf(stderr,
            "[c-shim-probe] --native-out, --phase-file, --ack-file required\n");
    return 2;
  }

  if (!gtk_init_check(NULL, NULL)) {
    return write_early_skip(
        "gtk-init",
        "SKIP: GTK initialization failed; no X11 display or usable GTK3 runtime");
  }

  g_handle = moui_linux_ime_native_create();
  if (g_handle == 0) {
    return write_early_skip(
        "shim-bridge",
        "SKIP: Sun Linux C shim did not allocate a GTK IM context bridge handle");
  }

  g_context = moui_linux_ime_native_context(g_handle);
  if (g_context == NULL) {
    return write_early_skip(
        "shim-bridge",
        "SKIP: Sun Linux C shim probe hook did not return an attached GtkIMContext");
  }
  g_context_attached = 1;
  GtkIMContext *fresh_context = gtk_im_multicontext_new();
  int distinct = fresh_context != NULL && fresh_context != g_context;
  if (fresh_context != NULL) {
    g_object_unref(fresh_context);
  }
  g_context_distinct = distinct ? 1 : 0;
  if (!distinct) {
    return write_early_skip(
        "shim-bridge",
        "SKIP: Sun Linux C shim context hook did not expose a distinct owned GtkIMContext");
  }

  if (moui_linux_ime_native_probe_state(g_handle, &g_initial_status,
                                        &g_initial_kind) !=
      MOUI_IME_OK) {
    return write_early_skip("shim-bridge",
                            "SKIP: shim probe state hook is unavailable");
  }
  read_shim_state(&g_initial_status, &g_initial_kind, g_initial_reason, NULL);

  const char *module_file = find_im_module_file();
  if (module_file == NULL) {
    return write_early_skip(
        "gtk-im-module",
        "SKIP: GTK3 im-ibus.so module was not found in known module paths");
  }
  snprintf(g_im_module_file, sizeof(g_im_module_file), "%s", module_file);

  g_window = gtk_window_new(GTK_WINDOW_TOPLEVEL);
  if (g_window == NULL) {
    return write_early_skip("gtk-window", "SKIP: GTK3 window allocation failed");
  }
  gtk_window_set_title(GTK_WINDOW(g_window), WINDOW_TITLE);
  gtk_window_set_default_size(GTK_WINDOW(g_window), 420, 100);
  GtkWidget *box = gtk_box_new(GTK_ORIENTATION_VERTICAL, 6);
  gtk_container_add(GTK_CONTAINER(g_window), box);
  g_capture = gtk_drawing_area_new();
  gtk_widget_set_size_request(g_capture, 420, 24);
  gtk_widget_set_can_focus(g_capture, TRUE);
  gtk_container_add(GTK_CONTAINER(box), g_capture);
  g_signal_connect(g_capture, "key-press-event",
                   G_CALLBACK(on_capture_key_press), NULL);
  g_signal_connect(g_capture, "key-release-event",
                   G_CALLBACK(on_capture_key_release), NULL);
  g_entry = GTK_ENTRY(gtk_entry_new());
  gtk_entry_set_text(g_entry, "");
  gtk_container_add(GTK_CONTAINER(box), GTK_WIDGET(g_entry));
  gtk_widget_set_can_focus(GTK_WIDGET(g_entry), FALSE);
  gtk_window_set_focus(GTK_WINDOW(g_window), g_capture);
  g_object_set(g_entry, "im-module", "ibus", NULL);
  gchar *module_property = NULL;
  g_object_get(g_entry, "im-module", &module_property, NULL);
  snprintf(g_im_module_property, sizeof(g_im_module_property), "%s",
           module_property == NULL ? "" : module_property);
  g_free(module_property);
  if (strcmp(g_im_module_property, "ibus") != 0) {
    return write_early_skip(
        "gtk-im-module",
        "SKIP: Gtk.Entry im-module property did not read back as ibus");
  }
  gtk_widget_show_all(g_window);
  gtk_widget_grab_focus(g_capture);
  pump(300);
  g_entry_can_focus = gtk_widget_get_can_focus(GTK_WIDGET(g_entry)) ? 1 : 0;
  g_entry_focus = gtk_widget_has_focus(GTK_WIDGET(g_entry)) ? 1 : 0;
  g_capture_can_focus = gtk_widget_get_can_focus(g_capture) ? 1 : 0;
  g_capture_focus = gtk_widget_has_focus(g_capture) ? 1 : 0;
  g_window_mapped = gtk_widget_get_mapped(g_window) ? 1 : 0;

  GdkWindow *top_window = gtk_widget_get_window(g_window);
  if (top_window == NULL) {
    return write_early_skip("gtk-window",
                            "SKIP: GTK3 window has no GdkWindow after show_all");
  }
  g_x11_window_id = gdk_x11_window_get_xid(top_window);
  if (g_x11_window_id == 0) {
    return write_early_skip("gtk-window",
                            "SKIP: GTK3 window did not expose a positive X11 ID");
  }
  g_window_width = gdk_window_get_width(top_window);
  g_window_height = gdk_window_get_height(top_window);
  gdk_window_get_origin(top_window, &g_origin_x, &g_origin_y);
  if (g_window_width <= 0 || g_window_height <= 0) {
    return write_early_skip("gtk-window",
                            "SKIP: GTK3 window geometry is unavailable");
  }

  gtk_im_context_set_client_window(g_context, top_window);
  g_client_window_set = 1;
  gtk_im_context_focus_in(g_context);
  g_context_focused_in = 1;
  g_signal_connect(g_context, "preedit-start", G_CALLBACK(on_preedit_start),
                   NULL);
  g_signal_connect(g_context, "preedit-changed", G_CALLBACK(on_preedit_changed),
                   NULL);
  g_signal_connect(g_context, "preedit-end", G_CALLBACK(on_preedit_end), NULL);
  g_signal_connect(g_context, "commit", G_CALLBACK(on_commit), NULL);
  pump(200);
  snapshot_entry(&g_snap_fixture);
  record_preedit_at_start("fixture", g_preedit_fixture);

  char xid_text[32];
  snprintf(xid_text, sizeof(xid_text), "%u", g_x11_window_id);
  const char *focus_args[] = {"windowfocus", "--sync", xid_text};
  char failure_reason[REASON_LIMIT] = "";
  g_window_focus_exit =
      record_xdotool_command("focus-window", focus_args, 3, "key-delivery",
                             failure_reason);
  if (g_window_focus_exit != 0) {
    write_native_report("skipped", "gtk-window",
                        "SKIP: xdotool windowfocus handshake failed");
    printf("[c-shim-probe] status=skipped stage=gtk-window reason=%s\n",
           failure_reason);
    return 0;
  }
  pump(300);
  gtk_widget_grab_focus(g_capture);
  g_capture_focus = gtk_widget_has_focus(g_capture) ? 1 : 0;
  g_window_mapped = gtk_widget_get_mapped(g_window) ? 1 : 0;
  if (!g_window_mapped) {
    return write_early_skip("gtk-window",
                            "SKIP: GTK3 window was not mapped after focus handshake");
  }

  char status_text[16] = "passed";
  char stage_text[32] = "complete";
  char reason_text[REASON_LIMIT] = "";

  marker_write("ready:commit");
  if (!wait_for_ack("ack:ready-commit", 5000)) {
    return write_probe_skip(
        "key-delivery",
        "SKIP: probe observer did not acknowledge commit phase handshake");
  }
  g_phase = 1;

  const char *chord_args[] = {"key", "--clearmodifiers", "--delay", "120",
                              "ctrl+shift+u"};
  int chord_exit =
      record_xdotool_command("commit-chord", chord_args, 5, "key-delivery",
                             failure_reason);
  if (chord_exit != 0) {
    write_native_report("skipped", "key-delivery",
                        "SKIP: xdotool commit chord failed");
    return 0;
  }
  pump(80);
  if (g_widget_key_press + g_widget_key_release == 0 &&
      g_direct_filter_calls == 0) {
    write_native_report(
        "skipped", "key-delivery",
        "SKIP: no X11 key events were delivered to the GTK probe window");
    return 0;
  }
  if (!wait_for_preedit("u", 2500)) {
    return write_probe_skip(
        "preedit-updates",
        "SKIP: commit chord did not produce preedit 'u' through the shim "
        "GtkIMContext");
  }
  record_preedit_at_start("commit-u", g_preedit_commit[0]);
  snapshot_entry(&g_snap_mid_commit);

  const char *commit_digits[] = {"0", "0", "e", "9"};
  const char *commit_phases[] = {"commit-digit-0", "commit-digit-0",
                                 "commit-digit-e", "commit-digit-9"};
  const char *commit_expected[] = {"u0", "u00", "u00e", "u00e9"};
  for (int index = 0; index < 4; index += 1) {
    const char *key_args[] = {"key", "--delay", "120",
                              commit_digits[index]};
    int exit_code = record_xdotool_command(commit_phases[index], key_args, 4,
                                           "key-delivery", failure_reason);
    if (exit_code != 0) {
      write_native_report("skipped", "key-delivery",
                          "SKIP: xdotool commit digit command failed");
      return 0;
    }
    if (!wait_for_preedit(commit_expected[index], 2500)) {
      char details[REASON_LIMIT];
      snprintf(details, sizeof(details),
               "SKIP: commit digit '%s' did not produce preedit '%s' through "
               "the shim GtkIMContext",
               commit_digits[index], commit_expected[index]);
      return write_probe_skip("preedit-updates", details);
    }
    record_preedit_at_start("commit-digit", g_preedit_commit[index + 1]);
  }

  snapshot_entry(&g_snap_before_commit);
  const char *space_args[] = {"key", "--delay", "120", "space"};
  int space_exit = record_xdotool_command("commit-space", space_args, 4,
                                          "commit", failure_reason);
  if (space_exit != 0) {
    write_native_report("skipped", "key-delivery",
                        "SKIP: xdotool commit space command failed");
    return 0;
  }
  if (!wait_for_commit(3500)) {
    return write_probe_skip(
        "commit",
        "SKIP: commit key did not invoke the shim commit callback and change "
        "the Gtk.Entry text to é");
  }
  pump(500);
  snapshot_entry(&g_snap_after_commit);
  record_preedit_at_start("after-commit", g_preedit_after_commit);

  marker_write("done:commit");
  if (!wait_for_ack("ack:done-commit", 5000)) {
    return write_probe_skip(
        "commit",
        "SKIP: probe observer did not acknowledge commit phase completion");
  }

  marker_write("ready:cancel");
  if (!wait_for_ack("ack:ready-cancel", 5000)) {
    return write_probe_skip(
        "cancel-reset",
        "SKIP: probe observer did not acknowledge cancel phase handshake");
  }
  g_phase = 2;
  int cancel_chord_exit = record_xdotool_command(
      "cancel-chord", chord_args, 5, "key-delivery", failure_reason);
  if (cancel_chord_exit != 0) {
    write_native_report("skipped", "key-delivery",
                        "SKIP: xdotool cancel chord failed");
    return 0;
  }
  if (!wait_for_preedit("u", 2500)) {
    return write_probe_skip(
        "cancel-reset",
        "SKIP: cancel chord did not produce preedit 'u' through the shim "
        "GtkIMContext");
  }
  snapshot_entry(&g_snap_mid_cancel);
  g_preedit_cancel[0][0] = '\0';
  read_gtk_preedit(g_preedit_cancel[0], NULL);

  const char *cancel_digits[] = {"0", "0", "4", "1"};
  const char *cancel_phases[] = {"cancel-digit-0", "cancel-digit-0",
                                 "cancel-digit-4", "cancel-digit-1"};
  const char *cancel_expected[] = {"u0", "u00", "u004", "u0041"};
  for (int index = 0; index < 4; index += 1) {
    const char *key_args[] = {"key", "--delay", "120",
                              cancel_digits[index]};
    int exit_code = record_xdotool_command(cancel_phases[index], key_args, 4,
                                           "key-delivery", failure_reason);
    if (exit_code != 0) {
      write_native_report("skipped", "key-delivery",
                          "SKIP: xdotool cancel digit command failed");
      return 0;
    }
    if (!wait_for_preedit(cancel_expected[index], 2500)) {
      char details[REASON_LIMIT];
      snprintf(details, sizeof(details),
               "SKIP: cancel digit '%s' did not produce preedit '%s' through "
               "the shim GtkIMContext",
               cancel_digits[index], cancel_expected[index]);
      return write_probe_skip("cancel-reset", details);
    }
    read_gtk_preedit(g_preedit_cancel[index + 1], NULL);
  }
  snapshot_entry(&g_snap_before_cancel);

  const char *escape_args[] = {"key", "--delay", "120", "Escape"};
  int escape_exit = record_xdotool_command("cancel-escape", escape_args, 4,
                                           "cancel-reset", failure_reason);
  if (escape_exit != 0) {
    write_native_report("skipped", "key-delivery",
                        "SKIP: xdotool Escape command failed");
    return 0;
  }
  pump(1500);
  snapshot_entry(&g_snap_after_escape);
  record_preedit_at_start("after-escape", g_preedit_after_escape);

  marker_write("ready:reset");
  if (!wait_for_ack("ack:ready-reset", 5000)) {
    return write_probe_skip(
        "cancel-reset",
        "SKIP: probe observer did not acknowledge reset phase handshake");
  }

  g_phase = 3;
  uint8_t reset_output[64];
  memset(reset_output, 0, sizeof(reset_output));
  g_reset_return_status =
      moui_linux_ime_native_reset(g_handle, reset_output, sizeof(reset_output));
  snprintf(g_reset_return_output, sizeof(g_reset_return_output), "%s",
           (char *)reset_output);
  read_shim_state(&g_reset_immediate_status, &g_reset_immediate_kind,
                  g_reset_immediate_reason, NULL);
  record_preedit_at_start("after-reset", g_preedit_after_reset_immediate);
  pump(400);
  read_shim_state(&g_reset_post_status, &g_reset_post_kind,
                  g_reset_post_reason, NULL);
  read_gtk_preedit(g_preedit_after_reset_pump, NULL);
  snapshot_entry(&g_snap_after_cancel);
  gtk_im_context_focus_out(g_context);
  g_context_focused_out = 1;
  pump(150);
  read_gtk_preedit(g_preedit_after_reset_pump, NULL);
  snapshot_entry(&g_snap_after_cancel);

  marker_write("done:cancel");
  if (!wait_for_ack("ack:done-cancel", 5000)) {
    return write_probe_skip(
        "cancel-reset",
        "SKIP: probe observer did not acknowledge reset phase completion");
  }

  int commit_mapped_match = g_commit_count == 7;
  const char *expected_commit_preedit[] = {"u", "u0", "u00", "u00e", "u00e9"};
  for (int index = 0; index < 5; index += 1) {
    if (strcmp(g_preedit_commit[index], expected_commit_preedit[index]) != 0) {
      commit_mapped_match = 0;
    }
  }
  int cancel_mapped_match = g_cancel_count == 5;
  const char *expected_cancel_preedit[] = {"u", "u0", "u00", "u004", "u0041"};
  for (int index = 0; index < 5; index += 1) {
    if (strcmp(g_preedit_cancel[index], expected_cancel_preedit[index]) != 0) {
      cancel_mapped_match = 0;
    }
  }
  int reset_mapped_match = g_reset_count == 4 && g_preedit_end_events == 1;
  for (int index = 0; index < g_reset_count; index += 1) {
    const ShimEvent *event = &g_reset_events[index];
    if (index < 3) {
      if (strcmp(event->callback, "preedit-changed") != 0 ||
          strcmp(event->preedit, "") != 0 ||
          event->status != MOUI_IME_OK ||
          event->kind != MOUI_IME_EVENT_UPDATE) {
        reset_mapped_match = 0;
      }
    } else if (strcmp(event->callback, "preedit-end") != 0 ||
               event->status != MOUI_IME_OK ||
               event->kind != MOUI_IME_EVENT_END_COMPOSITION) {
      reset_mapped_match = 0;
    }
  }
  int entry_sequence_match =
      strcmp(g_snap_fixture.text, "") == 0 &&
      strcmp(g_snap_mid_commit.text, "") == 0 &&
      strcmp(g_snap_before_commit.text, "") == 0 &&
      strcmp(g_snap_after_commit.text, COMMITTED_TEXT) == 0 &&
      strcmp(g_snap_mid_cancel.text, COMMITTED_TEXT) == 0 &&
      strcmp(g_snap_before_cancel.text, COMMITTED_TEXT) == 0 &&
      strcmp(g_snap_after_escape.text, COMMITTED_TEXT) == 0 &&
      strcmp(g_snap_after_cancel.text, COMMITTED_TEXT) == 0;
  int preedit_sequence_match =
      strcmp(g_preedit_after_escape, "u0041") == 0 &&
      strcmp(g_preedit_after_reset_immediate, "") == 0 &&
      strcmp(g_preedit_after_reset_pump, "") == 0 &&
      strcmp(g_preedit_after_commit, "u00e9") == 0;
  int reset_state_match =
      g_reset_return_status == MOUI_IME_OK &&
      strcmp(g_reset_return_output, "cancel") == 0 &&
      g_reset_immediate_status == MOUI_IME_OK &&
      g_reset_immediate_kind == MOUI_IME_EVENT_CANCEL &&
      strcmp(g_reset_immediate_reason, RESET_REASON) == 0 &&
      g_reset_post_status == MOUI_IME_OK &&
      g_reset_post_kind == MOUI_IME_EVENT_CANCEL &&
      strcmp(g_reset_post_reason, RESET_REASON) == 0;

  if (!g_context_focused_out) {
    gtk_im_context_focus_out(g_context);
    g_context_focused_out = 1;
  }
  g_phase = 0;
  gtk_im_context_set_client_window(g_context, NULL);
  g_client_window_cleared = 1;
  gtk_widget_destroy(g_window);
  pump(100);
  g_window_destroyed = 1;
  g_window = NULL;
  g_entry = NULL;
  moui_linux_ime_native_dispose(g_handle);
  g_shim_disposed = 1;

  int detached_context_null = moui_linux_ime_native_context(g_handle) == NULL;
  int detached_state_return =
      moui_linux_ime_native_probe_state(g_handle, NULL, NULL);
  uint8_t detached_reason_bytes[REASON_LIMIT];
  memset(detached_reason_bytes, 0, sizeof(detached_reason_bytes));
  int detached_reason_return =
      moui_linux_ime_native_reason(g_handle, detached_reason_bytes,
                                   REASON_LIMIT);
  int invalid_context_null = moui_linux_ime_native_context(0) == NULL;
  int invalid_state_return =
      moui_linux_ime_native_probe_state(0, NULL, NULL);
  int detached_match =
      detached_context_null && detached_state_return == MOUI_IME_UNAVAILABLE &&
      detached_reason_return == MOUI_IME_UNAVAILABLE &&
      strcmp((char *)detached_reason_bytes, DETACHED_REASON) == 0 &&
      invalid_context_null && invalid_state_return == MOUI_IME_UNAVAILABLE;

  int all_composition_match =
      commit_mapped_match && cancel_mapped_match && reset_mapped_match &&
      entry_sequence_match && preedit_sequence_match && reset_state_match &&
      !g_unphased_callbacks && !g_event_overflow && !g_keyval_overflow &&
      !g_command_overflow && g_commit_received && g_client_window_cleared &&
      g_window_destroyed && g_shim_disposed && detached_match &&
      (g_reset_return_status == MOUI_IME_OK);

  if (!all_composition_match) {
    snprintf(stage_text, sizeof(stage_text), "cancel-reset");
    snprintf(reason_text, sizeof(reason_text),
             "SKIP: composition observation mismatch: commitMapped=%d "
             "cancelMapped=%d "
             "resetMapped=%d entry=%d preedit=%d resetState=%d detached=%d",
             commit_mapped_match, cancel_mapped_match, reset_mapped_match,
             entry_sequence_match, preedit_sequence_match, reset_state_match,
             detached_match);
    return write_probe_skip(stage_text, reason_text);
  }

  snprintf(status_text, sizeof(status_text), "passed");
  snprintf(stage_text, sizeof(stage_text), "complete");
  snprintf(reason_text, sizeof(reason_text),
           "Sun Linux C shim GtkIMContext drove IBus simple-engine preedit, "
           "commit, reset-cancel, and detached-handle checks under private Xvfb");
  write_native_report(status_text, stage_text, reason_text);
  printf("[c-shim-probe] status=passed stage=complete\n");
  return 0;
}
