#ifndef MOUI_SUN_IME_ENGINE_H
#define MOUI_SUN_IME_ENGINE_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* Bounded limits mirrored from moui_sun_renderer/input/ime/limits.mbt. */
#define MOUI_IME_MAX_PREEDIT_LENGTH 256
#define MOUI_IME_MAX_SEGMENT_COUNT 32
#define MOUI_IME_MAX_BUFFER_LENGTH 4096

/* Platform codes shared by the MoonBit wrappers and pure-C engine. */
#define MOUI_IME_PLATFORM_MACOS 1
#define MOUI_IME_PLATFORM_WINDOWS 2
#define MOUI_IME_PLATFORM_LINUX 3
#define MOUI_IME_PLATFORM_IOS 4
#define MOUI_IME_PLATFORM_ANDROID 5

/* Normalized status codes returned across the C ABI. */
#define MOUI_IME_OK 0
#define MOUI_IME_UNSUPPORTED 1
#define MOUI_IME_UNAVAILABLE 2
#define MOUI_IME_INVALID_PLATFORM_EVENT 3
#define MOUI_IME_INVALID_GEOMETRY 4
#define MOUI_IME_BUFFER_TOO_LARGE 5
#define MOUI_IME_PREEDIT_TOO_LONG 6
#define MOUI_IME_TOO_MANY_SEGMENTS 7
#define MOUI_IME_INVALID_RANGE 8
#define MOUI_IME_STALE_REVISION 9
#define MOUI_IME_INACTIVE_COMPOSITION 10
#define MOUI_IME_ALREADY_ACTIVE 11
#define MOUI_IME_NATIVE_REJECTED 12
#define MOUI_IME_QUEUE_FULL 13
#define MOUI_IME_INVALID_SEGMENT_RANGE 14
#define MOUI_IME_INVALID_LIMITS 15
#define MOUI_IME_UNKNOWN_ERROR 16

/* Normalized event kinds, matching ImePlatformEventKind::code(). */
#define MOUI_IME_EVENT_UNKNOWN 0
#define MOUI_IME_EVENT_START 1
#define MOUI_IME_EVENT_UPDATE 2
#define MOUI_IME_EVENT_COMMIT 3
#define MOUI_IME_EVENT_CANCEL 4
#define MOUI_IME_EVENT_END_COMPOSITION 5
#define MOUI_IME_EVENT_SELECTED_RANGE 6
#define MOUI_IME_EVENT_ANCHOR 7

/* Anchor mapping status. */
#define MOUI_IME_ANCHOR_ABSENT 0
#define MOUI_IME_ANCHOR_PRESENT 1
#define MOUI_IME_ANCHOR_INVALID 2

/* Segment style codes, matching ImeSegmentStyle::label(). */
#define MOUI_IME_SEGMENT_UNDERLINE 0
#define MOUI_IME_SEGMENT_WAVY_UNDERLINE 1
#define MOUI_IME_SEGMENT_HIGHLIGHT 2

/*
 * Raw macOS NSTextInputClient callback identifiers. The bounded adapter maps
 * each protocol callback into one normalized event before validation.
 */
#define MOUI_IME_MACOS_RAW_SET_MARKED_TEXT 201
#define MOUI_IME_MACOS_RAW_UNMARK_TEXT 202
#define MOUI_IME_MACOS_RAW_INSERT_TEXT 203
#define MOUI_IME_MACOS_RAW_SELECTED_RANGE 204
#define MOUI_IME_MACOS_RAW_MARKED_RANGE 205
#define MOUI_IME_MACOS_RAW_FIRST_RECT 206

/*
 * Raw iOS UITextInput responder callback identifiers. The bounded adapter
 * maps each UIKit protocol callback into one normalized event before
 * validation.
 */
#define MOUI_IME_IOS_RAW_SET_MARKED_TEXT 301
#define MOUI_IME_IOS_RAW_UNMARK_TEXT 302
#define MOUI_IME_IOS_RAW_INSERT_TEXT 303
#define MOUI_IME_IOS_RAW_SELECTED_RANGE 304
#define MOUI_IME_IOS_RAW_MARKED_RANGE 305
#define MOUI_IME_IOS_RAW_FIRST_RECT 306

/*
 * Win32 IMM32 message/flag constants. The values match the Windows SDK imm.h
 * and winuser.h encodings so the native shim can forward WndProc values
 * without translating them first.
 */
#define MOUI_IME_WINDOWS_WM_IME_STARTCOMPOSITION 0x010D
#define MOUI_IME_WINDOWS_WM_IME_ENDCOMPOSITION 0x010E
#define MOUI_IME_WINDOWS_WM_IME_COMPOSITION 0x010F
#define MOUI_IME_WINDOWS_WM_IME_REQUEST 0x0288
#define MOUI_IME_WINDOWS_GCS_COMPSTR 0x0008
#define MOUI_IME_WINDOWS_GCS_COMPATTR 0x0010
#define MOUI_IME_WINDOWS_GCS_CURSORPOS 0x0080
#define MOUI_IME_WINDOWS_GCS_RESULTSTR 0x0800
#define MOUI_IME_WINDOWS_IMR_CANDIDATEWINDOW 0x0002
#define MOUI_IME_WINDOWS_CFS_FORCE_POSITION 0x0020
#define MOUI_IME_WINDOWS_CFS_CANDIDATEPOS 0x0040
#define MOUI_IME_WINDOWS_FLAG_CANCEL 0x40000000

/*
 * GTK IM context raw callback identifiers used by the bounded Linux shim.
 * GTK signal names are preedit-start, preedit-changed, preedit-end, commit,
 * retrieve-surrounding and delete-surrounding; reset is exposed as the cancel
 * route through gtk_im_context_reset().
 */
#define MOUI_IME_LINUX_RAW_PREEDIT_START 101
#define MOUI_IME_LINUX_RAW_PREEDIT_CHANGED 102
#define MOUI_IME_LINUX_RAW_PREEDIT_END 103
#define MOUI_IME_LINUX_RAW_COMMIT 104
#define MOUI_IME_LINUX_RAW_CANCEL 105
#define MOUI_IME_LINUX_RAW_ANCHOR 106
#define MOUI_IME_LINUX_RAW_SELECTED_RANGE 107

/*
 * Android InputConnection raw callback identifiers in the bounded 400 range.
 * setComposingText and finishComposingText use flags to distinguish start and
 * cancel from update and end-composition; query/deletion callbacks normalize to
 * selected-range or update events before validation.
 */
#define MOUI_IME_ANDROID_FLAG_COMPOSITION_START 1
#define MOUI_IME_ANDROID_FLAG_CANCEL 2
#define MOUI_IME_ANDROID_RAW_SET_COMPOSING_TEXT 400
#define MOUI_IME_ANDROID_RAW_COMMIT_TEXT 401
#define MOUI_IME_ANDROID_RAW_FINISH_COMPOSING_TEXT 402
#define MOUI_IME_ANDROID_RAW_SET_COMPOSING_REGION 403
#define MOUI_IME_ANDROID_RAW_SET_SELECTION 404
#define MOUI_IME_ANDROID_RAW_DELETE_SURROUNDING_TEXT 405
#define MOUI_IME_ANDROID_RAW_GET_TEXT_BEFORE_CURSOR 406
#define MOUI_IME_ANDROID_RAW_GET_TEXT_AFTER_CURSOR 407
#define MOUI_IME_ANDROID_RAW_GET_SELECTED_TEXT 408
#define MOUI_IME_ANDROID_RAW_GET_CURSOR_CAPS_MODE 409
#define MOUI_IME_ANDROID_RAW_CANCEL_COMPOSITION 410

typedef struct MouiImeRect {
  double x;
  double y;
  double width;
  double height;
} MouiImeRect;

typedef struct MouiImeAnchorMapping {
  int32_t status;
  int32_t from_selection;
  MouiImeRect rect;
} MouiImeAnchorMapping;

typedef struct MouiImeSurfaceGeometry {
  double x;
  double y;
  double height;
} MouiImeSurfaceGeometry;

/* Raw platform callback to normalized event-kind mapping. */
int32_t moui_ime_core_event_kind_for_raw(int32_t platform,
                                         int32_t raw_code,
                                         int32_t flags);

/* Validate a normalized event against the bounded limits. */
int32_t moui_ime_core_validate_normalized_event(int32_t event_kind,
                                                int32_t text_length,
                                                int32_t caret_position,
                                                int32_t has_caret,
                                                int32_t segment_count);

/* Map a raw platform callback and validate the normalized event. */
int32_t moui_ime_core_validate_raw_event(int32_t platform,
                                         int32_t raw_code,
                                         int32_t flags,
                                         int32_t text_length,
                                         int32_t caret_position,
                                         int32_t has_caret,
                                         int32_t segment_count);

/* Validate a segment span and the bounded limits. */
int32_t moui_ime_core_validate_segment(int32_t start,
                                       int32_t end,
                                       int32_t preedit_length);
int32_t moui_ime_core_validate_limits(int32_t preedit_length,
                                      int32_t segment_count,
                                      int32_t buffer_length);

/* Validate the surface geometry used for native anchor coordinate mapping. */
int32_t moui_ime_core_validate_surface(double x, double y, double height);

/*
 * Derive a typed anchor from supplied surface/layout geometry. No geometry
 * yields absent; malformed or missing rectangles yield invalid. This never
 * invents coordinates.
 */
int32_t moui_ime_core_anchor_from_rects(int32_t available,
                                        int32_t prefer_selection,
                                        int32_t has_caret,
                                        MouiImeRect caret_rect,
                                        const MouiImeRect *selection_rects,
                                        int32_t selection_count,
                                        MouiImeAnchorMapping *out);

/*
 * Convert a surface-coordinate anchor into platform candidate-window
 * coordinates. macOS uses a bottom-left screen base and flips y within the
 * surface height; Windows/Linux translate the top-left surface rect.
 */
int32_t moui_ime_core_anchor_to_screen(int32_t platform,
                                       MouiImeSurfaceGeometry surface,
                                       MouiImeRect surface_rect,
                                       MouiImeRect *out_screen_rect);

/* Normalized error and platform mapping tables. */
const char *moui_ime_core_native_error_kind(int32_t code);
int32_t moui_ime_core_error_code_for_kind(const char *kind);
const char *moui_ime_core_anchor_status_label(int32_t status);
const char *moui_ime_core_platform_name(int32_t platform);
const char *moui_ime_core_probe_status_label(int32_t probe_code);
const char *moui_ime_core_platform_fallback_reason(int32_t platform);

#ifdef __cplusplus
}
#endif

#endif /* MOUI_SUN_IME_ENGINE_H */
