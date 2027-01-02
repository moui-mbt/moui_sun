// Android InputConnection bridge C ABI.
//
// This translation unit is compiled by scripts/android/build.sh with the NDK.
// It owns the bounded bridge handles used by both the MoonBit host adapter and
// the Java InputConnection wrapper. The shared pure-C host engine validates
// normalized callback mappings and bounded limits; this file does not fork the
// composition model. JNI probing verifies the presence of real Android
// framework classes, but probing allocation or attaching never claims that a
// system keyboard, an external IME, or candidate-window geometry was observed.

#include "../../host_engine/native/ime_engine.h"
#include "moonbit.h"

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static void moui_android_write_i32_le(uint8_t *bytes, int32_t offset,
                                      int32_t value) {
  uint32_t bits = (uint32_t)value;
  for (int32_t index = 0; index < 4; index++) {
    bytes[offset + index] = (uint8_t)((bits >> (index * 8)) & 0xffu);
  }
}

static void moui_android_write_f64_le(uint8_t *bytes, int32_t offset,
                                      double value) {
  uint64_t bits = 0;
  memcpy(&bits, &value, sizeof(bits));
  for (int32_t index = 0; index < 8; index++) {
    bytes[offset + index] = (uint8_t)((bits >> (index * 8)) & 0xffu);
  }
}

static void moui_android_write_text(uint8_t *out, int32_t out_bytes,
                                    const char *text) {
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  if (text == NULL) {
    out[0] = 0;
    return;
  }
  size_t length = strlen(text);
  if ((int32_t)length > out_bytes - 1) {
    length = (size_t)(out_bytes - 1);
  }
  memcpy(out, text, length);
  out[(int32_t)length] = 0;
}

#if defined(__ANDROID__)

#include <jni.h>

extern JavaVM *moui_android_host_java_vm(void);

typedef struct MouiAndroidImeHandle {
  uint64_t handle;
  int32_t attached;
  int32_t revision;
  int32_t active;
  int32_t buffer_length;
  int32_t initial_selection_start;
  int32_t initial_selection_end;
  int32_t input_type;
  int32_t ime_options;
  char reason[512];
  struct MouiAndroidImeHandle *next;
} MouiAndroidImeHandle;

static struct {
  uint64_t next_handle;
  MouiAndroidImeHandle *handles;
} g_moui_android_ime_registry = {1, NULL};

static int32_t moui_android_ime_probe_runtime(char *reason,
                                             size_t reason_bytes) {
  JavaVM *vm = moui_android_host_java_vm();
  JNIEnv *env = NULL;
  if (vm == NULL) {
    if (reason != NULL && reason_bytes > 0) {
      snprintf(reason, reason_bytes,
               "Android JNI runtime is unavailable: JNI_OnLoad did not publish a JavaVM");
    }
    return MOUI_IME_UNAVAILABLE;
  }
  jint get_env = (*vm)->GetEnv(vm, (void **)&env, JNI_VERSION_1_6);
  int32_t attached = 0;
  if (get_env == JNI_EDETACHED) {
    if ((*vm)->AttachCurrentThread(vm, &env, NULL) != JNI_OK) {
      if (reason != NULL && reason_bytes > 0) {
        snprintf(reason, reason_bytes,
                 "Android JNI runtime is unavailable: current thread attach failed");
      }
      return MOUI_IME_UNAVAILABLE;
    }
    attached = 1;
  } else if (get_env != JNI_OK || env == NULL) {
    if (reason != NULL && reason_bytes > 0) {
      snprintf(reason, reason_bytes,
               "Android JNI runtime is unavailable: JNIEnv lookup failed");
    }
    return MOUI_IME_UNAVAILABLE;
  }

  static const char *classes[] = {
      "android/widget/EditText",
      "android/text/Editable",
      "android/view/inputmethod/InputConnection",
      "android/view/inputmethod/EditorInfo",
      "android/view/inputmethod/BaseInputConnection",
  };
  int32_t available = 1;
  for (size_t index = 0; index < sizeof(classes) / sizeof(classes[0]);
       index++) {
    jclass cls = (*env)->FindClass(env, classes[index]);
    if (cls == NULL || (*env)->ExceptionCheck(env)) {
      if ((*env)->ExceptionCheck(env)) {
        (*env)->ExceptionClear(env);
      }
      if (cls != NULL) {
        (*env)->DeleteLocalRef(env, cls);
      }
      available = 0;
      if (reason != NULL && reason_bytes > 0) {
        snprintf(reason, reason_bytes,
                 "Android framework class probe unavailable: %s",
                 classes[index]);
      }
      break;
    }
    (*env)->DeleteLocalRef(env, cls);
  }
  if (attached) {
    (*vm)->DetachCurrentThread(vm);
  }
  if (!available) {
    return MOUI_IME_UNAVAILABLE;
  }
  if (reason != NULL && reason_bytes > 0) {
    snprintf(
        reason, reason_bytes,
        "Android EditText/Editable/InputConnection/EditorInfo classes and JNI "
        "runtime available; bridge allocation only, no composition or system "
        "IME observed");
  }
  return MOUI_IME_OK;
}

static void moui_android_set_reason(MouiAndroidImeHandle *handle,
                                    const char *text) {
  if (handle == NULL) {
    return;
  }
  if (text == NULL) {
    handle->reason[0] = 0;
    return;
  }
  size_t length = strlen(text);
  if (length >= sizeof(handle->reason)) {
    length = sizeof(handle->reason) - 1;
  }
  memcpy(handle->reason, text, length);
  handle->reason[length] = 0;
}

static const char *moui_android_event_label(int32_t event_kind) {
  switch (event_kind) {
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

static MouiAndroidImeHandle *moui_android_find_handle(uint64_t value) {
  MouiAndroidImeHandle *current = g_moui_android_ime_registry.handles;
  while (current != NULL) {
    if (current->handle == value) {
      return current;
    }
    current = current->next;
  }
  return NULL;
}

static void moui_android_remove_handle(MouiAndroidImeHandle *target) {
  MouiAndroidImeHandle **link = &g_moui_android_ime_registry.handles;
  while (*link != NULL) {
    if (*link == target) {
      *link = target->next;
      free(target);
      return;
    }
    link = &(*link)->next;
  }
}

static int32_t moui_android_handle_ready(uint64_t handle,
                                         MouiAndroidImeHandle **out,
                                         uint8_t *reason_out,
                                         int32_t reason_bytes) {
  MouiAndroidImeHandle *current = moui_android_find_handle(handle);
  if (current == NULL) {
    moui_android_write_text(reason_out, reason_bytes,
                            "native Android InputConnection bridge handle is unavailable");
    return MOUI_IME_UNAVAILABLE;
  }
  if (!current->attached) {
    moui_android_write_text(reason_out, reason_bytes,
                            "native Android InputConnection bridge is not attached");
    return MOUI_IME_UNAVAILABLE;
  }
  if (out != NULL) {
    *out = current;
  }
  return MOUI_IME_OK;
}

static int32_t moui_android_validate_apply(
    MouiAndroidImeHandle *bridge, int32_t revision, int32_t raw_code,
    int32_t flags, int32_t text_length, int32_t caret_position,
    int32_t has_caret, int32_t selected_start, int32_t selected_end,
    int32_t segment_count, int32_t *event_kind_out) {
  if (revision != bridge->revision) {
    moui_android_set_reason(bridge, "stale revision");
    return MOUI_IME_STALE_REVISION;
  }
  if (text_length < 0 || segment_count < 0 || (has_caret != 0 && has_caret != 1)) {
    moui_android_set_reason(bridge,
                            "callback text length, segment count, or caret flag is invalid");
    return MOUI_IME_INVALID_PLATFORM_EVENT;
  }
  int32_t event_kind =
      moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_ANDROID, raw_code,
                                       flags);
  if (event_kind == MOUI_IME_EVENT_UNKNOWN) {
    moui_android_set_reason(bridge,
                            "raw callback is not mapped by the Android bridge");
    return MOUI_IME_INVALID_PLATFORM_EVENT;
  }
  if (event_kind_out != NULL) {
    *event_kind_out = event_kind;
  }
  int32_t status = moui_ime_core_validate_raw_event(
      MOUI_IME_PLATFORM_ANDROID, raw_code, flags, text_length,
      caret_position, has_caret, segment_count);
  if (status != MOUI_IME_OK) {
    moui_android_set_reason(bridge,
                            "raw Android callback failed bounded shared-engine validation");
    return status;
  }
  status =
      moui_ime_core_validate_limits(text_length, segment_count,
                                    MOUI_IME_MAX_BUFFER_LENGTH);
  if (status != MOUI_IME_OK) {
    moui_android_set_reason(bridge,
                            "Android callback exceeded bounded buffer or callback limits");
    return status;
  }
  if (event_kind == MOUI_IME_EVENT_SELECTED_RANGE) {
    status = moui_ime_core_validate_limits(0, 0, text_length);
    if (status != MOUI_IME_OK) {
      moui_android_set_reason(bridge,
                              "Android selection/composing buffer exceeds bounded limits");
      return status;
    }
    if (selected_start < 0 || selected_end < selected_start ||
        selected_end > text_length ||
        (has_caret && (caret_position < 0 || caret_position > text_length))) {
      moui_android_set_reason(bridge,
                              "Android selection/composing range is outside the buffer");
      return MOUI_IME_INVALID_RANGE;
    }
  }
  if (event_kind == MOUI_IME_EVENT_START &&
      (flags & MOUI_IME_ANDROID_FLAG_COMPOSITION_START) == 0) {
    moui_android_set_reason(bridge,
                            "start composition requires the Android start flag");
    return MOUI_IME_INVALID_PLATFORM_EVENT;
  }
  if (event_kind == MOUI_IME_EVENT_UPDATE &&
      (flags & MOUI_IME_ANDROID_FLAG_COMPOSITION_START) != 0) {
    moui_android_set_reason(bridge,
                            "update composition must not carry the Android start flag");
    return MOUI_IME_INVALID_PLATFORM_EVENT;
  }
  return MOUI_IME_OK;
}

#endif

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_probe(uint8_t *out, int32_t out_bytes) {
#if defined(__ANDROID__)
  char reason[512] = {0};
  int32_t status =
      moui_android_ime_probe_runtime(reason, sizeof(reason));
  moui_android_write_text(out, out_bytes, reason);
  if (status == MOUI_IME_OK) {
    return 1;
  }
  return 2;
#else
  moui_android_write_text(
      out, out_bytes,
      "Android InputConnection bridge is unavailable on this host");
  return 2;
#endif
}

MOONBIT_FFI_EXPORT
uint64_t moui_android_ime_native_create(void) {
#if defined(__ANDROID__)
  char reason[512] = {0};
  if (moui_android_ime_probe_runtime(reason, sizeof(reason)) != MOUI_IME_OK) {
    return 0;
  }
  MouiAndroidImeHandle *handle =
      (MouiAndroidImeHandle *)calloc(1, sizeof(*handle));
  if (handle == NULL) {
    return 0;
  }
  handle->handle = g_moui_android_ime_registry.next_handle++;
  if (handle->handle == 0) {
    handle->handle = g_moui_android_ime_registry.next_handle++;
  }
  moui_android_set_reason(handle, "bridge allocated; not attached");
  handle->next = g_moui_android_ime_registry.handles;
  g_moui_android_ime_registry.handles = handle;
  return handle->handle;
#else
  return 0;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_attach(uint64_t handle,
                                       int32_t initial_selection_start,
                                       int32_t initial_selection_end,
                                       int32_t input_type, int32_t ime_options,
                                       int32_t text_length, uint8_t *out,
                                       int32_t out_bytes) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = moui_android_find_handle(handle);
  if (bridge == NULL) {
    moui_android_write_text(out, out_bytes,
                            "native Android InputConnection bridge handle is unavailable");
    return MOUI_IME_UNAVAILABLE;
  }
  if (bridge->attached) {
    moui_android_write_text(out, out_bytes,
                            "native Android InputConnection bridge is already attached");
    return MOUI_IME_NATIVE_REJECTED;
  }
  int32_t status = moui_ime_core_validate_limits(0, 0, text_length);
  if (status != MOUI_IME_OK) {
    moui_android_write_text(out, out_bytes,
                            "Android document length exceeds bounded limits");
    return status;
  }
  if (input_type < 0 || ime_options < 0 ||
      initial_selection_start < 0 ||
      initial_selection_end < initial_selection_start ||
      initial_selection_end > text_length) {
    moui_android_write_text(out, out_bytes,
                            "Android EditorInfo facts or initial selection are invalid");
    return MOUI_IME_INVALID_RANGE;
  }
  bridge->attached = 1;
  bridge->revision = 0;
  bridge->active = 0;
  bridge->buffer_length = text_length;
  bridge->initial_selection_start = initial_selection_start;
  bridge->initial_selection_end = initial_selection_end;
  bridge->input_type = input_type;
  bridge->ime_options = ime_options;
  moui_android_set_reason(bridge, "bridge attached to Android InputConnection facts");
  moui_android_write_text(out, out_bytes, "attached");
  return MOUI_IME_OK;
#else
  (void)handle;
  (void)initial_selection_start;
  (void)initial_selection_end;
  (void)input_type;
  (void)ime_options;
  (void)text_length;
  moui_android_write_text(out, out_bytes,
                          "Android InputConnection bridge is unavailable on this host");
  return MOUI_IME_UNAVAILABLE;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_detach(uint64_t handle, uint8_t *out,
                                      int32_t out_bytes) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = NULL;
  int32_t status =
      moui_android_handle_ready(handle, &bridge, out, out_bytes);
  if (status != MOUI_IME_OK) {
    return status;
  }
  bridge->attached = 0;
  bridge->active = 0;
  moui_android_set_reason(bridge, "bridge detached from Android InputConnection");
  moui_android_write_text(out, out_bytes, "detached");
  return MOUI_IME_OK;
#else
  (void)handle;
  moui_android_write_text(out, out_bytes,
                          "Android InputConnection bridge is unavailable on this host");
  return MOUI_IME_UNAVAILABLE;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_map_raw(
    uint64_t handle, int32_t raw_code, int32_t flags, int32_t text_length,
    int32_t caret_position, int32_t has_caret, int32_t segment_count,
    uint8_t *out, int32_t out_bytes) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = NULL;
  int32_t status =
      moui_android_handle_ready(handle, &bridge, out, out_bytes);
  if (status != MOUI_IME_OK) {
    return status;
  }
  int32_t event_kind =
      moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_ANDROID, raw_code,
                                       flags);
  if (event_kind == MOUI_IME_EVENT_UNKNOWN) {
    moui_android_set_reason(bridge,
                            "raw callback is not mapped by the Android bridge");
    moui_android_write_text(out, out_bytes, "unknown");
    return MOUI_IME_INVALID_PLATFORM_EVENT;
  }
  status = moui_ime_core_validate_raw_event(
      MOUI_IME_PLATFORM_ANDROID, raw_code, flags, text_length,
      caret_position, has_caret, segment_count);
  if (status != MOUI_IME_OK) {
    moui_android_set_reason(bridge,
                            "raw Android callback failed shared-engine validation");
    moui_android_write_text(out, out_bytes, moui_android_event_label(event_kind));
    return status;
  }
  moui_android_write_text(out, out_bytes, moui_android_event_label(event_kind));
  return MOUI_IME_OK;
#else
  (void)handle;
  (void)raw_code;
  (void)flags;
  (void)text_length;
  (void)caret_position;
  (void)has_caret;
  (void)segment_count;
  moui_android_write_text(out, out_bytes,
                          "Android InputConnection bridge is unavailable on this host");
  return MOUI_IME_UNAVAILABLE;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_apply(
    uint64_t handle, int32_t revision, int32_t raw_code, int32_t flags,
    int32_t text_length, int32_t caret_position, int32_t has_caret,
    int32_t selected_start, int32_t selected_end, int32_t segment_count,
    uint8_t *out, int32_t out_bytes) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = NULL;
  int32_t status =
      moui_android_handle_ready(handle, &bridge, out, out_bytes);
  if (status != MOUI_IME_OK) {
    return status;
  }
  int32_t event_kind = MOUI_IME_EVENT_UNKNOWN;
  status = moui_android_validate_apply(
      bridge, revision, raw_code, flags, text_length, caret_position,
      has_caret, selected_start, selected_end, segment_count, &event_kind);
  if (status != MOUI_IME_OK) {
    moui_android_write_text(out, out_bytes,
                            moui_android_event_label(event_kind));
    return status;
  }
  switch (event_kind) {
    case MOUI_IME_EVENT_START:
      if (bridge->active) {
        moui_android_set_reason(bridge, "composition is already active");
        moui_android_write_text(out, out_bytes, "start");
        return MOUI_IME_ALREADY_ACTIVE;
      }
      bridge->active = 1;
      bridge->revision++;
      break;
    case MOUI_IME_EVENT_UPDATE:
      if (!bridge->active) {
        moui_android_set_reason(bridge, "composition is inactive");
        moui_android_write_text(out, out_bytes, "update");
        return MOUI_IME_INACTIVE_COMPOSITION;
      }
      bridge->revision++;
      break;
    case MOUI_IME_EVENT_COMMIT:
      if (!bridge->active) {
        moui_android_set_reason(bridge, "composition is inactive");
        moui_android_write_text(out, out_bytes, "commit");
        return MOUI_IME_INACTIVE_COMPOSITION;
      }
      bridge->active = 0;
      bridge->revision++;
      break;
    case MOUI_IME_EVENT_CANCEL:
      if (!bridge->active) {
        moui_android_set_reason(bridge, "composition is inactive");
        moui_android_write_text(out, out_bytes, "cancel");
        return MOUI_IME_INACTIVE_COMPOSITION;
      }
      bridge->active = 0;
      bridge->revision++;
      break;
    case MOUI_IME_EVENT_END_COMPOSITION:
      if (bridge->active) {
        bridge->active = 0;
        bridge->revision++;
      }
      break;
    case MOUI_IME_EVENT_SELECTED_RANGE:
      bridge->buffer_length = text_length;
      bridge->revision++;
      break;
    default:
      moui_android_set_reason(bridge,
                              "Android callback cannot be applied to the bridge state");
      moui_android_write_text(out, out_bytes,
                              moui_android_event_label(event_kind));
      return MOUI_IME_INVALID_PLATFORM_EVENT;
  }
  moui_android_set_reason(bridge,
                          "callback applied through shared Android bridge state");
  moui_android_write_text(out, out_bytes,
                          moui_android_event_label(event_kind));
  return MOUI_IME_OK;
#else
  (void)handle;
  (void)revision;
  (void)raw_code;
  (void)flags;
  (void)text_length;
  (void)caret_position;
  (void)has_caret;
  (void)selected_start;
  (void)selected_end;
  (void)segment_count;
  moui_android_write_text(out, out_bytes,
                          "Android InputConnection bridge is unavailable on this host");
  return MOUI_IME_UNAVAILABLE;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_query(
    uint64_t handle, int32_t revision, int32_t raw_code,
    int32_t requested_length, int32_t selection_start,
    int32_t selection_end, int32_t cursor_caps_mode, uint8_t *out,
    int32_t out_bytes) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = NULL;
  int32_t status =
      moui_android_handle_ready(handle, &bridge, out, out_bytes);
  if (status != MOUI_IME_OK) {
    return status;
  }
  if (revision != bridge->revision) {
    moui_android_set_reason(bridge, "stale revision");
    return MOUI_IME_STALE_REVISION;
  }
  if (raw_code < MOUI_IME_ANDROID_RAW_GET_TEXT_BEFORE_CURSOR ||
      raw_code > MOUI_IME_ANDROID_RAW_GET_CURSOR_CAPS_MODE ||
      requested_length < 0 || cursor_caps_mode < 0 ||
      selection_start < 0 || selection_end < selection_start) {
    moui_android_set_reason(bridge,
                            "Android query callback, length, selection, or caps mode is invalid");
    return MOUI_IME_INVALID_RANGE;
  }
  status = moui_ime_core_validate_limits(0, 0, requested_length);
  if (status == MOUI_IME_OK) {
    status = moui_ime_core_validate_limits(0, 0, selection_end);
  }
  if (status != MOUI_IME_OK) {
    moui_android_set_reason(bridge,
                            "Android query exceeded bounded limits");
    return status;
  }
  moui_android_set_reason(bridge,
                          "query route validated; no system IME query observed");
  moui_android_write_text(out, out_bytes, "selected-range");
  return MOUI_IME_OK;
#else
  (void)handle;
  (void)revision;
  (void)raw_code;
  (void)requested_length;
  (void)selection_start;
  (void)selection_end;
  (void)cursor_caps_mode;
  moui_android_write_text(out, out_bytes,
                          "Android InputConnection bridge is unavailable on this host");
  return MOUI_IME_UNAVAILABLE;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_validate_range(
    uint64_t handle, int32_t start, int32_t end, int32_t preedit_length,
    int32_t buffer_length, uint8_t *out, int32_t out_bytes) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = NULL;
  int32_t status =
      moui_android_handle_ready(handle, &bridge, out, out_bytes);
  if (status != MOUI_IME_OK) {
    return status;
  }
  status = moui_ime_core_validate_limits(preedit_length, 0, buffer_length);
  if (status == MOUI_IME_OK &&
      (start < 0 || end < start || end > buffer_length)) {
    status = MOUI_IME_INVALID_RANGE;
  }
  if (status != MOUI_IME_OK) {
    moui_android_set_reason(bridge,
                            "Android range failed bounded buffer validation");
    return status;
  }
  moui_android_set_reason(bridge,
                          "range validated through shared Android bridge limits");
  return MOUI_IME_OK;
#else
  (void)handle;
  (void)start;
  (void)end;
  (void)preedit_length;
  (void)buffer_length;
  moui_android_write_text(out, out_bytes,
                          "Android InputConnection bridge is unavailable on this host");
  return MOUI_IME_UNAVAILABLE;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_revision(uint64_t handle) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = moui_android_find_handle(handle);
  return bridge == NULL ? -1 : bridge->revision;
#else
  (void)handle;
  return -1;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_active(uint64_t handle) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = moui_android_find_handle(handle);
  return bridge == NULL ? -1 : bridge->active;
#else
  (void)handle;
  return -1;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_anchor(
    uint64_t handle, int32_t available, int32_t prefer_selection,
    int32_t has_caret, double caret_x, double caret_y, double caret_width,
    double caret_height, int32_t has_selection_rect, double selection_x,
    double selection_y, double selection_width, double selection_height,
    double surface_x, double surface_y, double surface_height, uint8_t *out,
    int32_t out_bytes) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = NULL;
  int32_t status =
      moui_android_handle_ready(handle, &bridge, out, out_bytes);
  if (status != MOUI_IME_OK) {
    return MOUI_IME_ANCHOR_INVALID;
  }
  if (moui_ime_core_validate_surface(surface_x, surface_y, surface_height) !=
      MOUI_IME_OK) {
    moui_android_set_reason(bridge, "probe anchor surface geometry is invalid");
    return MOUI_IME_ANCHOR_INVALID;
  }
  MouiImeRect caret = {caret_x, caret_y, caret_width, caret_height};
  MouiImeRect selection = {selection_x, selection_y, selection_width,
                           selection_height};
  MouiImeRect selection_rects[1] = {selection};
  MouiImeAnchorMapping mapping = {MOUI_IME_ANCHOR_INVALID, 0,
                                  {0.0, 0.0, 0.0, 0.0}};
  int32_t anchor_status = moui_ime_core_anchor_from_rects(
      available, prefer_selection, has_caret, caret,
      has_selection_rect ? selection_rects : NULL,
      has_selection_rect ? 1 : 0, &mapping);
  if (anchor_status == MOUI_IME_ANCHOR_ABSENT) {
    moui_android_set_reason(bridge,
                            "no probe-supplied anchor geometry; typed absent");
    return MOUI_IME_ANCHOR_ABSENT;
  }
  if (anchor_status == MOUI_IME_ANCHOR_INVALID) {
    moui_android_set_reason(bridge,
                            "probe-supplied anchor geometry is invalid");
    return MOUI_IME_ANCHOR_INVALID;
  }
  MouiImeSurfaceGeometry surface = {surface_x, surface_y, surface_height};
  MouiImeRect screen = {0.0, 0.0, 0.0, 0.0};
  status = moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_ANDROID, surface,
                                          mapping.rect, &screen);
  if (status != MOUI_IME_OK) {
    moui_android_set_reason(bridge,
                            "probe anchor mapping to Android screen failed");
    return MOUI_IME_ANCHOR_INVALID;
  }
  if (out == NULL || out_bytes < 32) {
    moui_android_set_reason(bridge,
                            "probe anchor output buffer is too small");
    return MOUI_IME_ANCHOR_INVALID;
  }
  for (int32_t index = 0; index < 4; index++) {
    double values[4] = {screen.x, screen.y, screen.width, screen.height};
    moui_android_write_f64_le(out, index * 8, values[index]);
  }
  moui_android_set_reason(bridge,
                          "probe-supplied anchor mapped; no system cursor-anchor delivery");
  return MOUI_IME_ANCHOR_PRESENT;
#else
  (void)handle;
  (void)available;
  (void)prefer_selection;
  (void)has_caret;
  (void)caret_x;
  (void)caret_y;
  (void)caret_width;
  (void)caret_height;
  (void)has_selection_rect;
  (void)selection_x;
  (void)selection_y;
  (void)selection_width;
  (void)selection_height;
  (void)surface_x;
  (void)surface_y;
  (void)surface_height;
  (void)out;
  (void)out_bytes;
  return MOUI_IME_ANCHOR_INVALID;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_reason(uint64_t handle, uint8_t *out,
                                       int32_t out_bytes) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = moui_android_find_handle(handle);
  if (bridge == NULL) {
    moui_android_write_text(out, out_bytes,
                            "native Android InputConnection bridge handle is unavailable");
    return MOUI_IME_UNAVAILABLE;
  }
  moui_android_write_text(out, out_bytes, bridge->reason);
  return MOUI_IME_OK;
#else
  (void)handle;
  moui_android_write_text(out, out_bytes,
                          "Android InputConnection bridge is unavailable on this host");
  return MOUI_IME_UNAVAILABLE;
#endif
}

MOONBIT_FFI_EXPORT
void moui_android_ime_native_dispose(uint64_t handle) {
#if defined(__ANDROID__)
  MouiAndroidImeHandle *bridge = moui_android_find_handle(handle);
  if (bridge != NULL) {
    bridge->attached = 0;
    bridge->active = 0;
    moui_android_remove_handle(bridge);
  }
#else
  (void)handle;
#endif
}

MOONBIT_FFI_EXPORT
int32_t moui_android_ime_native_retained_handles(void) {
#if defined(__ANDROID__)
  int32_t count = 0;
  MouiAndroidImeHandle *current = g_moui_android_ime_registry.handles;
  while (current != NULL) {
    count++;
    current = current->next;
  }
  return count;
#else
  return 0;
#endif
}
