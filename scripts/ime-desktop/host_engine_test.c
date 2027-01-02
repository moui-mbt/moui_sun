// Deterministic pure-C test for the shared IME host engine.
// It requires no UI session, platform SDK, input method, or display server.

#include "../../moui_sun_renderer/input/ime/host_engine/native/ime_engine.h"

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define TEST_MAX_CHECKS 256

typedef struct TestCheck {
  char id[64];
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
  snprintf(report->checks[report->count].id,
           sizeof(report->checks[report->count].id), "%s", id);
  report->checks[report->count].passed = condition ? 1 : 0;
  report->count += 1;
  if (condition) {
    report->passed += 1;
  }
}

static void check_mappings(TestReport *report) {
  check(report, "platform-codes",
        MOUI_IME_PLATFORM_MACOS == 1 && MOUI_IME_PLATFORM_WINDOWS == 2 &&
            MOUI_IME_PLATFORM_LINUX == 3 &&
            MOUI_IME_PLATFORM_ANDROID == 5);
  check(report, "bounded-limits",
        MOUI_IME_MAX_PREEDIT_LENGTH == 256 &&
            MOUI_IME_MAX_SEGMENT_COUNT == 32 &&
            MOUI_IME_MAX_BUFFER_LENGTH == 4096);

  check(report, "macos-set-marked-text",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_MACOS, MOUI_IME_MACOS_RAW_SET_MARKED_TEXT, 0) ==
            MOUI_IME_EVENT_UPDATE);
  check(report, "macos-unmark-text",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_MACOS, MOUI_IME_MACOS_RAW_UNMARK_TEXT, 0) ==
            MOUI_IME_EVENT_CANCEL);
  check(report, "macos-insert-text",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_MACOS, MOUI_IME_MACOS_RAW_INSERT_TEXT, 0) ==
            MOUI_IME_EVENT_COMMIT);
  check(report, "macos-selected-range",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_MACOS, MOUI_IME_MACOS_RAW_SELECTED_RANGE, 0) ==
            MOUI_IME_EVENT_SELECTED_RANGE);
  check(report, "macos-marked-range",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_MACOS, MOUI_IME_MACOS_RAW_MARKED_RANGE, 0) ==
            MOUI_IME_EVENT_START);
  check(report, "macos-first-rect",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_MACOS, MOUI_IME_MACOS_RAW_FIRST_RECT, 0) ==
            MOUI_IME_EVENT_ANCHOR);
  check(report, "macos-unknown-raw",
        moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_MACOS, 999, 0) ==
            MOUI_IME_EVENT_UNKNOWN);

  check(report, "windows-start",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_WINDOWS,
            MOUI_IME_WINDOWS_WM_IME_STARTCOMPOSITION, 0) ==
            MOUI_IME_EVENT_START);
  check(report, "windows-commit",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_WINDOWS, MOUI_IME_WINDOWS_WM_IME_COMPOSITION,
            MOUI_IME_WINDOWS_GCS_RESULTSTR) == MOUI_IME_EVENT_COMMIT);
  check(report, "windows-update-compstr",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_WINDOWS, MOUI_IME_WINDOWS_WM_IME_COMPOSITION,
            MOUI_IME_WINDOWS_GCS_COMPSTR) == MOUI_IME_EVENT_UPDATE);
  check(report, "windows-update-cursor",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_WINDOWS, MOUI_IME_WINDOWS_WM_IME_COMPOSITION,
            MOUI_IME_WINDOWS_GCS_CURSORPOS) == MOUI_IME_EVENT_UPDATE);
  check(report, "windows-cancel",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_WINDOWS, MOUI_IME_WINDOWS_WM_IME_ENDCOMPOSITION,
            MOUI_IME_WINDOWS_FLAG_CANCEL) == MOUI_IME_EVENT_CANCEL);
  check(report, "windows-end",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_WINDOWS,
            MOUI_IME_WINDOWS_WM_IME_ENDCOMPOSITION, 0) ==
            MOUI_IME_EVENT_END_COMPOSITION);
  check(report, "windows-candidate-anchor",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_WINDOWS, MOUI_IME_WINDOWS_WM_IME_REQUEST,
            MOUI_IME_WINDOWS_IMR_CANDIDATEWINDOW) == MOUI_IME_EVENT_ANCHOR);
  check(report, "windows-request-without-candidate",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_WINDOWS, MOUI_IME_WINDOWS_WM_IME_REQUEST, 0) ==
            MOUI_IME_EVENT_UNKNOWN);
  check(report, "windows-composition-without-flags",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_WINDOWS, MOUI_IME_WINDOWS_WM_IME_COMPOSITION,
            0) == MOUI_IME_EVENT_UNKNOWN);
  check(report, "windows-other-message",
        moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_WINDOWS, 0x0201,
                                         0) == MOUI_IME_EVENT_UNKNOWN);

  check(report, "linux-preedit-start",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_LINUX, MOUI_IME_LINUX_RAW_PREEDIT_START, 0) ==
            MOUI_IME_EVENT_START);
  check(report, "linux-preedit-changed",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_LINUX, MOUI_IME_LINUX_RAW_PREEDIT_CHANGED, 0) ==
            MOUI_IME_EVENT_UPDATE);
  check(report, "linux-preedit-end",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_LINUX, MOUI_IME_LINUX_RAW_PREEDIT_END, 0) ==
            MOUI_IME_EVENT_END_COMPOSITION);
  check(report, "linux-commit",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_LINUX, MOUI_IME_LINUX_RAW_COMMIT, 0) ==
            MOUI_IME_EVENT_COMMIT);
  check(report, "linux-cancel",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_LINUX, MOUI_IME_LINUX_RAW_CANCEL, 0) ==
            MOUI_IME_EVENT_CANCEL);
  check(report, "linux-anchor",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_LINUX, MOUI_IME_LINUX_RAW_ANCHOR, 0) ==
            MOUI_IME_EVENT_ANCHOR);
  check(report, "linux-selected-range",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_LINUX, MOUI_IME_LINUX_RAW_SELECTED_RANGE, 0) ==
            MOUI_IME_EVENT_SELECTED_RANGE);
  check(report, "linux-unknown-raw",
        moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_LINUX, 999, 0) ==
            MOUI_IME_EVENT_UNKNOWN);
  check(report, "android-set-composing-start",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_SET_COMPOSING_TEXT,
            MOUI_IME_ANDROID_FLAG_COMPOSITION_START) == MOUI_IME_EVENT_START);
  check(report, "android-set-composing-update",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_SET_COMPOSING_TEXT, 0) ==
            MOUI_IME_EVENT_UPDATE);
  check(report, "android-commit-text",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID, MOUI_IME_ANDROID_RAW_COMMIT_TEXT, 0) ==
            MOUI_IME_EVENT_COMMIT);
  check(report, "android-finish-end",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_FINISH_COMPOSING_TEXT, 0) ==
            MOUI_IME_EVENT_END_COMPOSITION);
  check(report, "android-finish-cancel",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_FINISH_COMPOSING_TEXT,
            MOUI_IME_ANDROID_FLAG_CANCEL) == MOUI_IME_EVENT_CANCEL);
  check(report, "android-cancel-composition",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_CANCEL_COMPOSITION, 0) ==
            MOUI_IME_EVENT_CANCEL);
  check(report, "android-set-composing-region",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_SET_COMPOSING_REGION, 0) ==
            MOUI_IME_EVENT_SELECTED_RANGE);
  check(report, "android-set-selection",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID, MOUI_IME_ANDROID_RAW_SET_SELECTION, 0) ==
            MOUI_IME_EVENT_SELECTED_RANGE);
  check(report, "android-delete-surrounding",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_DELETE_SURROUNDING_TEXT, 0) ==
            MOUI_IME_EVENT_UPDATE);
  check(report, "android-query-before",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_GET_TEXT_BEFORE_CURSOR, 0) ==
            MOUI_IME_EVENT_SELECTED_RANGE);
  check(report, "android-query-after",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_GET_TEXT_AFTER_CURSOR, 0) ==
            MOUI_IME_EVENT_SELECTED_RANGE);
  check(report, "android-query-selected",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_GET_SELECTED_TEXT, 0) ==
            MOUI_IME_EVENT_SELECTED_RANGE);
  check(report, "android-query-caps-mode",
        moui_ime_core_event_kind_for_raw(
            MOUI_IME_PLATFORM_ANDROID,
            MOUI_IME_ANDROID_RAW_GET_CURSOR_CAPS_MODE, 0) ==
            MOUI_IME_EVENT_SELECTED_RANGE);
  check(report, "android-unknown-raw",
        moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_ANDROID, 499, 0) ==
            MOUI_IME_EVENT_UNKNOWN);
  check(report, "unknown-platform",
        moui_ime_core_event_kind_for_raw(99, 201, 0) ==
            MOUI_IME_EVENT_UNKNOWN);
}

static void check_validation(TestReport *report) {
  check(report, "normalized-update-valid",
        moui_ime_core_validate_normalized_event(MOUI_IME_EVENT_UPDATE, 256, 256,
                                                1, 32) == MOUI_IME_OK);
  check(report, "normalized-update-preedit-limit",
        moui_ime_core_validate_normalized_event(MOUI_IME_EVENT_UPDATE, 257, 0,
                                                0, 0) ==
            MOUI_IME_PREEDIT_TOO_LONG);
  check(report, "normalized-update-segment-limit",
        moui_ime_core_validate_normalized_event(MOUI_IME_EVENT_UPDATE, 1, 0, 0,
                                                33) == MOUI_IME_TOO_MANY_SEGMENTS);
  check(report, "normalized-update-caret-range",
        moui_ime_core_validate_normalized_event(MOUI_IME_EVENT_UPDATE, 4, 5, 1,
                                                0) == MOUI_IME_INVALID_RANGE);
  check(report, "normalized-commit-limit",
        moui_ime_core_validate_normalized_event(MOUI_IME_EVENT_COMMIT, 4096, 0,
                                                0, 0) == MOUI_IME_OK &&
            moui_ime_core_validate_normalized_event(MOUI_IME_EVENT_COMMIT, 4097,
                                                    0, 0, 0) ==
                MOUI_IME_BUFFER_TOO_LARGE);
  check(report, "normalized-unknown-event",
        moui_ime_core_validate_normalized_event(0, 0, 0, 0, 0) ==
            MOUI_IME_INVALID_PLATFORM_EVENT);
  check(report, "normalized-negative-length",
        moui_ime_core_validate_normalized_event(MOUI_IME_EVENT_UPDATE, -1, 0, 0,
                                                0) ==
            MOUI_IME_INVALID_PLATFORM_EVENT);

  check(report, "raw-macos-update",
        moui_ime_core_validate_raw_event(
            MOUI_IME_PLATFORM_MACOS, MOUI_IME_MACOS_RAW_SET_MARKED_TEXT, 0, 4,
            2, 1, 1) == MOUI_IME_OK);
  check(report, "raw-windows-commit-limit",
        moui_ime_core_validate_raw_event(
            MOUI_IME_PLATFORM_WINDOWS, MOUI_IME_WINDOWS_WM_IME_COMPOSITION,
            MOUI_IME_WINDOWS_GCS_RESULTSTR, 4097, 0, 0, 0) ==
            MOUI_IME_BUFFER_TOO_LARGE);
  check(report, "raw-linux-preedit-limit",
        moui_ime_core_validate_raw_event(
            MOUI_IME_PLATFORM_LINUX, MOUI_IME_LINUX_RAW_PREEDIT_CHANGED, 0, 257,
            0, 0, 0) == MOUI_IME_PREEDIT_TOO_LONG);
  check(report, "raw-linux-unknown",
        moui_ime_core_validate_raw_event(MOUI_IME_PLATFORM_LINUX, 999, 0, 0, 0,
                                         0, 0) == MOUI_IME_INVALID_PLATFORM_EVENT);
  check(report, "raw-windows-anchor",
        moui_ime_core_validate_raw_event(
            MOUI_IME_PLATFORM_WINDOWS, MOUI_IME_WINDOWS_WM_IME_REQUEST,
            MOUI_IME_WINDOWS_IMR_CANDIDATEWINDOW, 0, 0, 0, 0) == MOUI_IME_OK);

  check(report, "segment-valid",
        moui_ime_core_validate_segment(0, 4, 4) == MOUI_IME_OK);
  check(report, "segment-reversed",
        moui_ime_core_validate_segment(2, 1, 4) ==
            MOUI_IME_INVALID_SEGMENT_RANGE);
  check(report, "segment-past-preedit",
        moui_ime_core_validate_segment(0, 5, 4) ==
            MOUI_IME_INVALID_SEGMENT_RANGE);
  check(report, "segment-negative-start",
        moui_ime_core_validate_segment(-1, 2, 4) ==
            MOUI_IME_INVALID_SEGMENT_RANGE);
  check(report, "segment-negative-preedit",
        moui_ime_core_validate_segment(0, 0, -1) == MOUI_IME_INVALID_RANGE);

  check(report, "limits-valid",
        moui_ime_core_validate_limits(256, 32, 4096) == MOUI_IME_OK);
  check(report, "limits-preedit",
        moui_ime_core_validate_limits(257, 0, 0) ==
            MOUI_IME_PREEDIT_TOO_LONG);
  check(report, "limits-segments",
        moui_ime_core_validate_limits(0, 33, 0) ==
            MOUI_IME_TOO_MANY_SEGMENTS);
  check(report, "limits-buffer",
        moui_ime_core_validate_limits(0, 0, 4097) ==
            MOUI_IME_BUFFER_TOO_LARGE);
  check(report, "limits-negative",
        moui_ime_core_validate_limits(-1, 0, 0) == MOUI_IME_INVALID_RANGE);

  check(report, "surface-valid",
        moui_ime_core_validate_surface(0.0, 0.0, 720.0) == MOUI_IME_OK);
  check(report, "surface-zero-height",
        moui_ime_core_validate_surface(0.0, 0.0, 0.0) ==
            MOUI_IME_INVALID_GEOMETRY);
  check(report, "surface-negative-height",
        moui_ime_core_validate_surface(0.0, 0.0, -1.0) ==
            MOUI_IME_INVALID_GEOMETRY);
  check(report, "surface-nan",
        moui_ime_core_validate_surface(NAN, 0.0, 720.0) ==
            MOUI_IME_INVALID_GEOMETRY);
  check(report, "surface-infinite-x",
        moui_ime_core_validate_surface(INFINITY, 0.0, 720.0) ==
            MOUI_IME_INVALID_GEOMETRY);
}

static void check_anchor_mapping(TestReport *report) {
  MouiImeRect caret = {10.0, 20.0, 2.0, 18.0};
  MouiImeRect selection_a = {10.0, 20.0, 20.0, 18.0};
  MouiImeRect selection_b = {30.0, 30.0, 40.0, 18.0};
  MouiImeRect invalid = {0.0, 0.0, 0.0, 2.0};
  MouiImeAnchorMapping mapping = {99, 0, {0.0, 0.0, 0.0, 0.0}};

  check(report, "anchor-defaulted-state",
        moui_ime_core_anchor_from_rects(0, 0, 0, caret, NULL, 0, &mapping) ==
            MOUI_IME_ANCHOR_ABSENT &&
            mapping.status == MOUI_IME_ANCHOR_ABSENT &&
            mapping.from_selection == 0);
  check(report, "anchor-null-out",
        moui_ime_core_anchor_from_rects(1, 0, 1, caret, NULL, 0, NULL) ==
            MOUI_IME_ANCHOR_INVALID);
  check(report, "anchor-no-geometry-invalid",
        moui_ime_core_anchor_from_rects(1, 0, 0, caret, NULL, 0, &mapping) ==
            MOUI_IME_ANCHOR_INVALID);
  check(report, "anchor-negative-selection-count",
        moui_ime_core_anchor_from_rects(1, 1, 0, caret, &selection_a, -1,
                                        &mapping) == MOUI_IME_ANCHOR_INVALID);
  check(report, "anchor-missing-selection-array",
        moui_ime_core_anchor_from_rects(1, 1, 0, caret, NULL, 1, &mapping) ==
            MOUI_IME_ANCHOR_INVALID);
  check(report, "anchor-invalid-caret",
        moui_ime_core_anchor_from_rects(1, 0, 1, invalid, NULL, 0, &mapping) ==
            MOUI_IME_ANCHOR_INVALID);
  check(report, "anchor-caret-present",
        moui_ime_core_anchor_from_rects(1, 0, 1, caret, NULL, 0, &mapping) ==
            MOUI_IME_ANCHOR_PRESENT &&
            mapping.status == MOUI_IME_ANCHOR_PRESENT &&
            mapping.from_selection == 0 && mapping.rect.x == 10.0 &&
            mapping.rect.y == 20.0 && mapping.rect.width == 2.0 &&
            mapping.rect.height == 18.0);
  check(report, "anchor-selection-single",
        moui_ime_core_anchor_from_rects(1, 1, 1, caret, &selection_a, 1,
                                        &mapping) == MOUI_IME_ANCHOR_PRESENT &&
            mapping.from_selection == 1 && mapping.rect.width == 20.0 &&
            mapping.rect.height == 18.0);
  check(report, "anchor-selection-union",
        moui_ime_core_anchor_from_rects(1, 1, 0, caret, &selection_b, 1,
                                        &mapping) == MOUI_IME_ANCHOR_PRESENT &&
            mapping.from_selection == 1 && mapping.rect.width == 40.0 &&
            mapping.rect.height == 18.0);
  MouiImeRect selections[2] = {selection_a, selection_b};
  check(report, "anchor-multi-rect-union",
        moui_ime_core_anchor_from_rects(1, 1, 0, caret, selections, 2,
                                        &mapping) == MOUI_IME_ANCHOR_PRESENT &&
            mapping.rect.x == 10.0 && mapping.rect.y == 20.0 &&
            mapping.rect.width == 60.0 && mapping.rect.height == 28.0);
  check(report, "anchor-invalid-selection-rect",
        moui_ime_core_anchor_from_rects(1, 1, 0, caret, &invalid, 1,
                                        &mapping) == MOUI_IME_ANCHOR_INVALID);

  MouiImeRect screen = {0.0, 0.0, 0.0, 0.0};
  MouiImeSurfaceGeometry surface = {100.0, 50.0, 720.0};
  check(report, "screen-macos-flip",
        moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_MACOS, surface, caret,
                                       &screen) == MOUI_IME_OK &&
            screen.x == 110.0 && screen.y == 732.0 && screen.width == 2.0 &&
            screen.height == 18.0);
  check(report, "screen-windows-translate",
        moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_WINDOWS, surface,
                                       caret, &screen) == MOUI_IME_OK &&
            screen.x == 110.0 && screen.y == 70.0);
  check(report, "screen-linux-translate",
        moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_LINUX, surface, caret,
                                       &screen) == MOUI_IME_OK &&
            screen.x == 110.0 && screen.y == 70.0);
  check(report, "screen-invalid-platform",
        moui_ime_core_anchor_to_screen(99, surface, caret, &screen) ==
            MOUI_IME_INVALID_GEOMETRY);
  check(report, "screen-null-out",
        moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_LINUX, surface, caret,
                                       NULL) == MOUI_IME_INVALID_GEOMETRY);
  MouiImeSurfaceGeometry invalid_surface = {100.0, 50.0, 0.0};
  check(report, "screen-invalid-surface",
        moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_LINUX, invalid_surface,
                                       caret, &screen) ==
            MOUI_IME_INVALID_GEOMETRY);
  check(report, "screen-invalid-rect",
        moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_LINUX, surface, invalid,
                                       &screen) == MOUI_IME_INVALID_GEOMETRY);
}

static void check_error_tables(TestReport *report) {
  static const char *const expected_kinds[] = {
      "ok",
      "unsupported-host",
      "native-unavailable",
      "invalid-platform-event",
      "native-invalid-geometry",
      "buffer-too-large",
      "preedit-too-long",
      "too-many-segments",
      "invalid-range",
      "stale-revision",
      "inactive-composition",
      "already-active",
      "native-rejected",
      "queue-full",
      "invalid-segment-range",
      "invalid-limits",
      "unknown-native-error",
  };
  for (int32_t code = 0; code <= 16; code++) {
    char id[64];
    snprintf(id, sizeof(id), "native-error-kind-%d", code);
    check(report, id,
          strcmp(moui_ime_core_native_error_kind(code), expected_kinds[code]) ==
              0);
    snprintf(id, sizeof(id), "error-code-for-kind-%d", code);
    check(report, id,
          moui_ime_core_error_code_for_kind(expected_kinds[code]) == code ||
              (code == 16 &&
               moui_ime_core_error_code_for_kind(expected_kinds[code]) == 16));
  }
  check(report, "native-error-unknown-code",
        strcmp(moui_ime_core_native_error_kind(99), "unknown-native-error") ==
            0);
  check(report, "error-code-unknown-kind",
        moui_ime_core_error_code_for_kind("not-a-kind") ==
            MOUI_IME_UNKNOWN_ERROR);
  check(report, "error-code-null-kind",
        moui_ime_core_error_code_for_kind(NULL) == MOUI_IME_UNKNOWN_ERROR);

  check(report, "anchor-label-absent",
        strcmp(moui_ime_core_anchor_status_label(MOUI_IME_ANCHOR_ABSENT),
               "absent") == 0);
  check(report, "anchor-label-present",
        strcmp(moui_ime_core_anchor_status_label(MOUI_IME_ANCHOR_PRESENT),
               "present") == 0);
  check(report, "anchor-label-invalid",
        strcmp(moui_ime_core_anchor_status_label(MOUI_IME_ANCHOR_INVALID),
               "invalid") == 0);
  check(report, "anchor-label-unknown",
        strcmp(moui_ime_core_anchor_status_label(99), "invalid") == 0);

  check(report, "platform-name-macos",
        strcmp(moui_ime_core_platform_name(MOUI_IME_PLATFORM_MACOS), "macos") ==
            0);
  check(report, "platform-name-windows",
        strcmp(moui_ime_core_platform_name(MOUI_IME_PLATFORM_WINDOWS),
               "windows") == 0);
  check(report, "platform-name-linux",
        strcmp(moui_ime_core_platform_name(MOUI_IME_PLATFORM_LINUX), "linux") ==
            0);
  check(report, "platform-name-android",
        strcmp(moui_ime_core_platform_name(MOUI_IME_PLATFORM_ANDROID),
               "android") == 0);
  check(report, "platform-name-unknown",
        strcmp(moui_ime_core_platform_name(99), "unknown") == 0);

  check(report, "probe-label-available",
        strcmp(moui_ime_core_probe_status_label(1), "available") == 0);
  check(report, "probe-label-unavailable",
        strcmp(moui_ime_core_probe_status_label(2), "unavailable") == 0);
  check(report, "probe-label-fallback",
        strcmp(moui_ime_core_probe_status_label(0), "portable-fallback") == 0);
  check(report, "probe-label-unknown",
        strcmp(moui_ime_core_probe_status_label(99), "unavailable") == 0);

  check(report, "fallback-reason-macos",
        strstr(moui_ime_core_platform_fallback_reason(MOUI_IME_PLATFORM_MACOS),
               "NSTextInputClient") != NULL);
  check(report, "fallback-reason-windows",
        strstr(moui_ime_core_platform_fallback_reason(MOUI_IME_PLATFORM_WINDOWS),
               "IMM32") != NULL);
  check(report, "fallback-reason-linux",
        strstr(moui_ime_core_platform_fallback_reason(MOUI_IME_PLATFORM_LINUX),
               "GTK IM context") != NULL);
  check(report, "fallback-reason-android",
        strstr(moui_ime_core_platform_fallback_reason(MOUI_IME_PLATFORM_ANDROID),
               "InputConnection") != NULL);
  check(report, "fallback-reason-unknown",
        strstr(moui_ime_core_platform_fallback_reason(99), "unknown platform") !=
            NULL);
}

static int32_t parse_platform(const char *name) {
  if (name != NULL && strcmp(name, "macos") == 0) {
    return MOUI_IME_PLATFORM_MACOS;
  }
  if (name != NULL && strcmp(name, "windows") == 0) {
    return MOUI_IME_PLATFORM_WINDOWS;
  }
  return MOUI_IME_PLATFORM_LINUX;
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
    } else if (value < 0x20) {
      fprintf(file, "\\u%04x", (unsigned int)value);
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
  check(&report, "platform-field-matches",
        strcmp(moui_ime_core_platform_name(platform_code), platform_name) == 0);
  check_mappings(&report);
  check_validation(&report);
  check_anchor_mapping(&report);
  check_error_tables(&report);

  FILE *file = fopen(out_path, "wb");
  if (file == NULL) {
    fprintf(stderr, "cannot write host engine report: %s\n", out_path);
    return 1;
  }
  fprintf(file, "{\n");
  fprintf(file, "  \"schemaVersion\": 1,\n");
  fprintf(file, "  \"kind\": \"moui-sun-ime-host-engine-test\",\n");
  fprintf(file, "  \"platform\": ");
  write_json_string(file, platform_name);
  fprintf(file, ",\n");
  fprintf(file, "  \"engineAvailable\": true,\n");
  fprintf(file, "  \"checks\": %d,\n", report.count);
  fprintf(file, "  \"passed\": %d,\n", report.passed);
  fprintf(file, "  \"failed\": %d,\n", report.count - report.passed);
  fprintf(file,
          "  \"imeCompositionObserved\": false,\n"
          "  \"candidateUiRenderingObserved\": false,\n"
          "  \"physicalDesktopL3Observed\": false,\n"
          "  \"evidenceBoundary\": "
          "\"pure-c-mapping-and-validation-not-native-ime-runtime-or-"
          "composition-observation\",\n");
  fprintf(file, "  \"checkStatuses\": [\n");
  for (int32_t index = 0; index < report.count; index++) {
    fprintf(file, "    {\"id\": ");
    write_json_string(file, report.checks[index].id);
    fprintf(file, ", \"status\": ");
    write_json_string(file, report.checks[index].passed ? "pass" : "fail");
    fprintf(file, "}%s\n", index + 1 < report.count ? "," : "");
  }
  fprintf(file, "  ]\n}\n");
  fclose(file);
  printf("checks=%d passed=%d failed=%d\n", report.count, report.passed,
         report.count - report.passed);
  return report.passed == report.count ? 0 : 1;
}
