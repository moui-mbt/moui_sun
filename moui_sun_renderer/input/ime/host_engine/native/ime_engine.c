#include "ime_engine.h"

#include <math.h>
#include <string.h>

static int32_t valid_platform(int32_t platform) {
  return platform >= MOUI_IME_PLATFORM_MACOS &&
         platform <= MOUI_IME_PLATFORM_ANDROID;
}

static int32_t valid_rect(MouiImeRect rect) {
  return isfinite(rect.x) && isfinite(rect.y) && isfinite(rect.width) &&
         isfinite(rect.height) && rect.width > 0.0 && rect.height > 0.0;
}

static MouiImeRect union_rects(const MouiImeRect *rects, int32_t count) {
  MouiImeRect result = rects[0];
  double min_x = rects[0].x;
  double min_y = rects[0].y;
  double max_x = rects[0].x + rects[0].width;
  double max_y = rects[0].y + rects[0].height;
  for (int32_t index = 1; index < count; index++) {
    double right = rects[index].x + rects[index].width;
    double bottom = rects[index].y + rects[index].height;
    if (rects[index].x < min_x) {
      min_x = rects[index].x;
    }
    if (rects[index].y < min_y) {
      min_y = rects[index].y;
    }
    if (right > max_x) {
      max_x = right;
    }
    if (bottom > max_y) {
      max_y = bottom;
    }
  }
  result.x = min_x;
  result.y = min_y;
  result.width = max_x - min_x;
  result.height = max_y - min_y;
  return result;
}

int32_t moui_ime_core_event_kind_for_raw(int32_t platform,
                                         int32_t raw_code,
                                         int32_t flags) {
  if (platform == MOUI_IME_PLATFORM_MACOS) {
    switch (raw_code) {
      case MOUI_IME_MACOS_RAW_SET_MARKED_TEXT:
        return MOUI_IME_EVENT_UPDATE;
      case MOUI_IME_MACOS_RAW_UNMARK_TEXT:
        return MOUI_IME_EVENT_CANCEL;
      case MOUI_IME_MACOS_RAW_INSERT_TEXT:
        return MOUI_IME_EVENT_COMMIT;
      case MOUI_IME_MACOS_RAW_SELECTED_RANGE:
        return MOUI_IME_EVENT_SELECTED_RANGE;
      case MOUI_IME_MACOS_RAW_MARKED_RANGE:
        return MOUI_IME_EVENT_START;
      case MOUI_IME_MACOS_RAW_FIRST_RECT:
        return MOUI_IME_EVENT_ANCHOR;
      default:
        return MOUI_IME_EVENT_UNKNOWN;
    }
  }
  if (platform == MOUI_IME_PLATFORM_IOS) {
    switch (raw_code) {
      case MOUI_IME_IOS_RAW_SET_MARKED_TEXT:
        return MOUI_IME_EVENT_UPDATE;
      case MOUI_IME_IOS_RAW_UNMARK_TEXT:
        return MOUI_IME_EVENT_CANCEL;
      case MOUI_IME_IOS_RAW_INSERT_TEXT:
        return MOUI_IME_EVENT_COMMIT;
      case MOUI_IME_IOS_RAW_SELECTED_RANGE:
        return MOUI_IME_EVENT_SELECTED_RANGE;
      case MOUI_IME_IOS_RAW_MARKED_RANGE:
        return MOUI_IME_EVENT_START;
      case MOUI_IME_IOS_RAW_FIRST_RECT:
        return MOUI_IME_EVENT_ANCHOR;
      default:
        return MOUI_IME_EVENT_UNKNOWN;
    }
  }
  if (platform == MOUI_IME_PLATFORM_WINDOWS) {
    if (raw_code == MOUI_IME_WINDOWS_WM_IME_STARTCOMPOSITION) {
      return MOUI_IME_EVENT_START;
    }
    if (raw_code == MOUI_IME_WINDOWS_WM_IME_ENDCOMPOSITION) {
      if ((flags & MOUI_IME_WINDOWS_FLAG_CANCEL) != 0) {
        return MOUI_IME_EVENT_CANCEL;
      }
      return MOUI_IME_EVENT_END_COMPOSITION;
    }
    if (raw_code == MOUI_IME_WINDOWS_WM_IME_COMPOSITION) {
      if ((flags & MOUI_IME_WINDOWS_GCS_RESULTSTR) != 0) {
        return MOUI_IME_EVENT_COMMIT;
      }
      if ((flags & MOUI_IME_WINDOWS_GCS_COMPSTR) != 0) {
        return MOUI_IME_EVENT_UPDATE;
      }
      if ((flags & MOUI_IME_WINDOWS_GCS_CURSORPOS) != 0) {
        return MOUI_IME_EVENT_UPDATE;
      }
      return MOUI_IME_EVENT_UNKNOWN;
    }
    if (raw_code == MOUI_IME_WINDOWS_WM_IME_REQUEST) {
      if ((flags & MOUI_IME_WINDOWS_IMR_CANDIDATEWINDOW) != 0) {
        return MOUI_IME_EVENT_ANCHOR;
      }
      return MOUI_IME_EVENT_UNKNOWN;
    }
    return MOUI_IME_EVENT_UNKNOWN;
  }
  if (platform == MOUI_IME_PLATFORM_LINUX) {
    switch (raw_code) {
      case MOUI_IME_LINUX_RAW_PREEDIT_START:
        return MOUI_IME_EVENT_START;
      case MOUI_IME_LINUX_RAW_PREEDIT_CHANGED:
        return MOUI_IME_EVENT_UPDATE;
      case MOUI_IME_LINUX_RAW_PREEDIT_END:
        return MOUI_IME_EVENT_END_COMPOSITION;
      case MOUI_IME_LINUX_RAW_COMMIT:
        return MOUI_IME_EVENT_COMMIT;
      case MOUI_IME_LINUX_RAW_CANCEL:
        return MOUI_IME_EVENT_CANCEL;
      case MOUI_IME_LINUX_RAW_ANCHOR:
        return MOUI_IME_EVENT_ANCHOR;
      case MOUI_IME_LINUX_RAW_SELECTED_RANGE:
        return MOUI_IME_EVENT_SELECTED_RANGE;
      default:
        return MOUI_IME_EVENT_UNKNOWN;
    }
  }
  if (platform == MOUI_IME_PLATFORM_ANDROID) {
    if (raw_code == MOUI_IME_ANDROID_RAW_SET_COMPOSING_TEXT) {
      if ((flags & MOUI_IME_ANDROID_FLAG_COMPOSITION_START) != 0) {
        return MOUI_IME_EVENT_START;
      }
      return MOUI_IME_EVENT_UPDATE;
    }
    if (raw_code == MOUI_IME_ANDROID_RAW_COMMIT_TEXT) {
      return MOUI_IME_EVENT_COMMIT;
    }
    if (raw_code == MOUI_IME_ANDROID_RAW_FINISH_COMPOSING_TEXT) {
      if ((flags & MOUI_IME_ANDROID_FLAG_CANCEL) != 0) {
        return MOUI_IME_EVENT_CANCEL;
      }
      return MOUI_IME_EVENT_END_COMPOSITION;
    }
    if (raw_code == MOUI_IME_ANDROID_RAW_CANCEL_COMPOSITION) {
      return MOUI_IME_EVENT_CANCEL;
    }
    switch (raw_code) {
      case MOUI_IME_ANDROID_RAW_SET_COMPOSING_REGION:
      case MOUI_IME_ANDROID_RAW_SET_SELECTION:
      case MOUI_IME_ANDROID_RAW_GET_TEXT_BEFORE_CURSOR:
      case MOUI_IME_ANDROID_RAW_GET_TEXT_AFTER_CURSOR:
      case MOUI_IME_ANDROID_RAW_GET_SELECTED_TEXT:
      case MOUI_IME_ANDROID_RAW_GET_CURSOR_CAPS_MODE:
        return MOUI_IME_EVENT_SELECTED_RANGE;
      case MOUI_IME_ANDROID_RAW_DELETE_SURROUNDING_TEXT:
        return MOUI_IME_EVENT_UPDATE;
      default:
        return MOUI_IME_EVENT_UNKNOWN;
    }
  }
  (void)flags;
  return MOUI_IME_EVENT_UNKNOWN;
}

int32_t moui_ime_core_validate_normalized_event(int32_t event_kind,
                                                int32_t text_length,
                                                int32_t caret_position,
                                                int32_t has_caret,
                                                int32_t segment_count) {
  if (event_kind < MOUI_IME_EVENT_START ||
      event_kind > MOUI_IME_EVENT_ANCHOR) {
    return MOUI_IME_INVALID_PLATFORM_EVENT;
  }
  if (text_length < 0 || segment_count < 0) {
    return MOUI_IME_INVALID_PLATFORM_EVENT;
  }
  if (event_kind == MOUI_IME_EVENT_UPDATE) {
    if (text_length > MOUI_IME_MAX_PREEDIT_LENGTH) {
      return MOUI_IME_PREEDIT_TOO_LONG;
    }
    if (segment_count > MOUI_IME_MAX_SEGMENT_COUNT) {
      return MOUI_IME_TOO_MANY_SEGMENTS;
    }
    if (has_caret && (caret_position < 0 || caret_position > text_length)) {
      return MOUI_IME_INVALID_RANGE;
    }
  }
  if (event_kind == MOUI_IME_EVENT_COMMIT &&
      text_length > MOUI_IME_MAX_BUFFER_LENGTH) {
    return MOUI_IME_BUFFER_TOO_LARGE;
  }
  return MOUI_IME_OK;
}

int32_t moui_ime_core_validate_raw_event(int32_t platform,
                                         int32_t raw_code,
                                         int32_t flags,
                                         int32_t text_length,
                                         int32_t caret_position,
                                         int32_t has_caret,
                                         int32_t segment_count) {
  int32_t event_kind =
      moui_ime_core_event_kind_for_raw(platform, raw_code, flags);
  if (event_kind == MOUI_IME_EVENT_UNKNOWN) {
    return MOUI_IME_INVALID_PLATFORM_EVENT;
  }
  return moui_ime_core_validate_normalized_event(
      event_kind, text_length, caret_position, has_caret, segment_count);
}

int32_t moui_ime_core_validate_segment(int32_t start, int32_t end,
                                       int32_t preedit_length) {
  if (preedit_length < 0) {
    return MOUI_IME_INVALID_RANGE;
  }
  if (start < 0 || end < start || end > preedit_length) {
    return MOUI_IME_INVALID_SEGMENT_RANGE;
  }
  return MOUI_IME_OK;
}

int32_t moui_ime_core_validate_limits(int32_t preedit_length,
                                      int32_t segment_count,
                                      int32_t buffer_length) {
  if (preedit_length < 0 || segment_count < 0 || buffer_length < 0) {
    return MOUI_IME_INVALID_RANGE;
  }
  if (preedit_length > MOUI_IME_MAX_PREEDIT_LENGTH) {
    return MOUI_IME_PREEDIT_TOO_LONG;
  }
  if (segment_count > MOUI_IME_MAX_SEGMENT_COUNT) {
    return MOUI_IME_TOO_MANY_SEGMENTS;
  }
  if (buffer_length > MOUI_IME_MAX_BUFFER_LENGTH) {
    return MOUI_IME_BUFFER_TOO_LARGE;
  }
  return MOUI_IME_OK;
}

int32_t moui_ime_core_validate_surface(double x, double y, double height) {
  if (!isfinite(x) || !isfinite(y) || !isfinite(height)) {
    return MOUI_IME_INVALID_GEOMETRY;
  }
  if (height <= 0.0) {
    return MOUI_IME_INVALID_GEOMETRY;
  }
  return MOUI_IME_OK;
}

int32_t moui_ime_core_anchor_from_rects(
    int32_t available, int32_t prefer_selection, int32_t has_caret,
    MouiImeRect caret_rect, const MouiImeRect *selection_rects,
    int32_t selection_count, MouiImeAnchorMapping *out) {
  if (out == NULL) {
    return MOUI_IME_ANCHOR_INVALID;
  }
  out->status = MOUI_IME_ANCHOR_ABSENT;
  out->from_selection = 0;
  out->rect.x = 0.0;
  out->rect.y = 0.0;
  out->rect.width = 0.0;
  out->rect.height = 0.0;
  if (!available) {
    return MOUI_IME_ANCHOR_ABSENT;
  }
  if (selection_count < 0 ||
      (selection_count > 0 && selection_rects == NULL)) {
    out->status = MOUI_IME_ANCHOR_INVALID;
    return MOUI_IME_ANCHOR_INVALID;
  }
  int32_t use_selection = prefer_selection && selection_count > 0;
  if (!use_selection && !has_caret && selection_count == 0) {
    out->status = MOUI_IME_ANCHOR_INVALID;
    return MOUI_IME_ANCHOR_INVALID;
  }
  if (use_selection) {
    for (int32_t index = 0; index < selection_count; index++) {
      if (!valid_rect(selection_rects[index])) {
        out->status = MOUI_IME_ANCHOR_INVALID;
        return MOUI_IME_ANCHOR_INVALID;
      }
    }
    out->rect = union_rects(selection_rects, selection_count);
    out->from_selection = 1;
    out->status = MOUI_IME_ANCHOR_PRESENT;
    return MOUI_IME_ANCHOR_PRESENT;
  }
  if (has_caret) {
    if (!valid_rect(caret_rect)) {
      out->status = MOUI_IME_ANCHOR_INVALID;
      return MOUI_IME_ANCHOR_INVALID;
    }
    out->rect = caret_rect;
    out->from_selection = 0;
    out->status = MOUI_IME_ANCHOR_PRESENT;
    return MOUI_IME_ANCHOR_PRESENT;
  }
  for (int32_t index = 0; index < selection_count; index++) {
    if (!valid_rect(selection_rects[index])) {
      out->status = MOUI_IME_ANCHOR_INVALID;
      return MOUI_IME_ANCHOR_INVALID;
    }
  }
  out->rect = union_rects(selection_rects, selection_count);
  out->from_selection = 1;
  out->status = MOUI_IME_ANCHOR_PRESENT;
  return MOUI_IME_ANCHOR_PRESENT;
}

int32_t moui_ime_core_anchor_to_screen(int32_t platform,
                                       MouiImeSurfaceGeometry surface,
                                       MouiImeRect surface_rect,
                                       MouiImeRect *out_screen_rect) {
  if (!valid_platform(platform) || out_screen_rect == NULL) {
    return MOUI_IME_INVALID_GEOMETRY;
  }
  if (moui_ime_core_validate_surface(surface.x, surface.y, surface.height) !=
      MOUI_IME_OK) {
    return MOUI_IME_INVALID_GEOMETRY;
  }
  if (!valid_rect(surface_rect)) {
    return MOUI_IME_INVALID_GEOMETRY;
  }
  if (platform == MOUI_IME_PLATFORM_MACOS) {
    out_screen_rect->x = surface.x + surface_rect.x;
    out_screen_rect->y =
        surface.y + surface.height - (surface_rect.y + surface_rect.height);
  } else {
    out_screen_rect->x = surface.x + surface_rect.x;
    out_screen_rect->y = surface.y + surface_rect.y;
  }
  out_screen_rect->width = surface_rect.width;
  out_screen_rect->height = surface_rect.height;
  return MOUI_IME_OK;
}

const char *moui_ime_core_native_error_kind(int32_t code) {
  switch (code) {
    case MOUI_IME_OK:
      return "ok";
    case MOUI_IME_UNSUPPORTED:
      return "unsupported-host";
    case MOUI_IME_UNAVAILABLE:
      return "native-unavailable";
    case MOUI_IME_INVALID_PLATFORM_EVENT:
      return "invalid-platform-event";
    case MOUI_IME_INVALID_GEOMETRY:
      return "native-invalid-geometry";
    case MOUI_IME_BUFFER_TOO_LARGE:
      return "buffer-too-large";
    case MOUI_IME_PREEDIT_TOO_LONG:
      return "preedit-too-long";
    case MOUI_IME_TOO_MANY_SEGMENTS:
      return "too-many-segments";
    case MOUI_IME_INVALID_RANGE:
      return "invalid-range";
    case MOUI_IME_STALE_REVISION:
      return "stale-revision";
    case MOUI_IME_INACTIVE_COMPOSITION:
      return "inactive-composition";
    case MOUI_IME_ALREADY_ACTIVE:
      return "already-active";
    case MOUI_IME_NATIVE_REJECTED:
      return "native-rejected";
    case MOUI_IME_QUEUE_FULL:
      return "queue-full";
    case MOUI_IME_INVALID_SEGMENT_RANGE:
      return "invalid-segment-range";
    case MOUI_IME_INVALID_LIMITS:
      return "invalid-limits";
    default:
      return "unknown-native-error";
  }
}

int32_t moui_ime_core_error_code_for_kind(const char *kind) {
  if (kind == NULL) {
    return MOUI_IME_UNKNOWN_ERROR;
  }
  for (int32_t code = 0; code <= 15; code++) {
    if (strcmp(kind, moui_ime_core_native_error_kind(code)) == 0) {
      return code;
    }
  }
  return MOUI_IME_UNKNOWN_ERROR;
}

const char *moui_ime_core_anchor_status_label(int32_t status) {
  switch (status) {
    case MOUI_IME_ANCHOR_ABSENT:
      return "absent";
    case MOUI_IME_ANCHOR_PRESENT:
      return "present";
    case MOUI_IME_ANCHOR_INVALID:
      return "invalid";
    default:
      return "invalid";
  }
}

const char *moui_ime_core_platform_name(int32_t platform) {
  switch (platform) {
    case MOUI_IME_PLATFORM_MACOS:
      return "macos";
    case MOUI_IME_PLATFORM_WINDOWS:
      return "windows";
    case MOUI_IME_PLATFORM_LINUX:
      return "linux";
    case MOUI_IME_PLATFORM_IOS:
      return "ios";
    case MOUI_IME_PLATFORM_ANDROID:
      return "android";
    default:
      return "unknown";
  }
}

const char *moui_ime_core_probe_status_label(int32_t probe_code) {
  switch (probe_code) {
    case 1:
      return "available";
    case 2:
      return "unavailable";
    case 0:
      return "portable-fallback";
    default:
      return "unavailable";
  }
}

const char *moui_ime_core_platform_fallback_reason(int32_t platform) {
  switch (platform) {
    case MOUI_IME_PLATFORM_MACOS:
      return "portable fallback: macOS NSTextInputClient shim is not linked into this MoonBit package build";
    case MOUI_IME_PLATFORM_WINDOWS:
      return "portable fallback: Windows IMM32 shim is not linked into this MoonBit package build";
    case MOUI_IME_PLATFORM_LINUX:
      return "portable fallback: Linux GTK IM context shim is not linked into this MoonBit package build";
    case MOUI_IME_PLATFORM_IOS:
      return "portable fallback: iOS UIKit UITextInput shim is not linked into this MoonBit package build";
    case MOUI_IME_PLATFORM_ANDROID:
      return "portable fallback: Android InputConnection shim is not linked into this MoonBit package build";
    default:
      return "portable fallback: unknown platform";
  }
}
