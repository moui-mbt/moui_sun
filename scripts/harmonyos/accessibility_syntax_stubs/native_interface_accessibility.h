// Host-only syntax-check declarations for the source-only ArkUI adapter.
//
// These declarations are transcribed from the public OHOS accessibility
// provider/element/event contract gathered for this task. They are not OHOS
// SDK headers, not an OHOS build, and not evidence of ArkUI runtime behavior.
// `scripts/harmonyos/check-accessibility-shim.sh` uses them only to fail the
// hosted CI job when the adapter source has a compile-time error.

#ifndef MOUI_HARMONYOS_A11Y_SYNTAX_STUB_ACCESSIBILITY_H
#define MOUI_HARMONYOS_A11Y_SYNTAX_STUB_ACCESSIBILITY_H

#include <stdbool.h>
#include <stdint.h>

typedef struct ArkUI_AccessibilityElementInfo ArkUI_AccessibilityElementInfo;
typedef struct ArkUI_AccessibilityEventInfo ArkUI_AccessibilityEventInfo;
typedef struct ArkUI_AccessibilityProvider ArkUI_AccessibilityProvider;
typedef struct ArkUI_AccessibilityActionArguments
    ArkUI_AccessibilityActionArguments;
typedef struct ArkUI_AccessibilityElementInfoList
    ArkUI_AccessibilityElementInfoList;

typedef enum {
  ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_INVALID = 0,
  ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_CLICK = 0x10,
  ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_LONG_CLICK = 0x20,
  ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_GAIN_ACCESSIBILITY_FOCUS = 0x40,
  ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_CLEAR_ACCESSIBILITY_FOCUS = 0x80,
  ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_SCROLL_FORWARD = 0x100,
  ARKUI_ACCESSIBILITY_NATIVE_ACTION_TYPE_SCROLL_BACKWARD = 0x200,
} ArkUI_Accessibility_ActionType;

typedef enum {
  ARKUI_ACCESSIBILITY_NATIVE_EVENT_TYPE_INVALID = 0,
  ARKUI_ACCESSIBILITY_NATIVE_EVENT_TYPE_REQUEST_ACCESSIBILITY_FOCUS =
      0x02000000,
  ARKUI_ACCESSIBILITY_NATIVE_EVENT_TYPE_ANNOUNCE_FOR_ACCESSIBILITY = 0x10000000,
} ArkUI_AccessibilityEventType;

typedef struct {
  ArkUI_Accessibility_ActionType actionType;
  const char *description;
} ArkUI_AccessibleAction;

typedef struct {
  int32_t leftTopX;
  int32_t leftTopY;
  int32_t rightBottomX;
  int32_t rightBottomY;
} ArkUI_AccessibleRect;

typedef enum {
  ARKUI_ACCESSIBILITY_NATIVE_SEARCH_MODE_PREFETCH_CURRENT = 0,
  ARKUI_ACCESSIBILITY_NATIVE_SEARCH_MODE_PREFETCH_RECURSIVE_CHILDREN = 1 << 3,
  ARKUI_ACCESSIBILITY_NATIVE_SEARCH_MODE_PREFETCH_CHILDREN = 1 << 2,
} ArkUI_AccessibilitySearchMode;

typedef enum {
  ARKUI_ACCESSIBILITY_NATIVE_FOCUS_TYPE_INVALID = -1,
  ARKUI_ACCESSIBILITY_NATIVE_FOCUS_TYPE_INPUT = 1 << 0,
  ARKUI_ACCESSIBILITY_NATIVE_FOCUS_TYPE_ACCESSIBILITY = 1 << 1,
} ArkUI_AccessibilityFocusType;

typedef enum {
  ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_INVALID = 0,
  ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_UP = 1,
  ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_DOWN = 2,
  ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_LEFT = 4,
  ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_RIGHT = 8,
  ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_FORWARD = 0x10,
  ARKUI_ACCESSIBILITY_NATIVE_DIRECTION_BACKWARD = 0x20,
} ArkUI_AccessibilityFocusMoveDirection;

typedef struct {
  int32_t (*findAccessibilityNodeInfosById)(
      const char *, int64_t, ArkUI_AccessibilitySearchMode, int32_t,
      ArkUI_AccessibilityElementInfoList *);
  int32_t (*findAccessibilityNodeInfosByText)(
      const char *, int64_t, const char *, int32_t,
      ArkUI_AccessibilityElementInfoList *);
  int32_t (*findFocusedAccessibilityNode)(
      const char *, int64_t, ArkUI_AccessibilityFocusType, int32_t,
      ArkUI_AccessibilityElementInfo *);
  int32_t (*findNextFocusAccessibilityNode)(
      const char *, int64_t, ArkUI_AccessibilityFocusMoveDirection, int32_t,
      ArkUI_AccessibilityElementInfo *);
  int32_t (*executeAccessibilityAction)(
      const char *, int64_t, ArkUI_Accessibility_ActionType,
      ArkUI_AccessibilityActionArguments *, int32_t);
  int32_t (*clearFocusedFocusAccessibilityNode)(const char *);
  int32_t (*getAccessibilityNodeCursorPosition)(
      const char *, int64_t, int32_t, int32_t *);
} ArkUI_AccessibilityProviderCallbacksWithInstance;

extern "C" {
int32_t OH_ArkUI_AccessibilityProviderRegisterCallbackWithInstance(
    const char *, ArkUI_AccessibilityProvider *,
    ArkUI_AccessibilityProviderCallbacksWithInstance *);
void OH_ArkUI_SendAccessibilityAsyncEvent(
    ArkUI_AccessibilityProvider *, ArkUI_AccessibilityEventInfo *,
    void (*)(int32_t));
ArkUI_AccessibilityElementInfo *
OH_ArkUI_AddAndGetAccessibilityElementInfo(
    ArkUI_AccessibilityElementInfoList *);
int32_t OH_ArkUI_AccessibilityElementInfoSetElementId(
    ArkUI_AccessibilityElementInfo *, int32_t);
int32_t OH_ArkUI_AccessibilityElementInfoSetParentId(
    ArkUI_AccessibilityElementInfo *, int32_t);
int32_t OH_ArkUI_AccessibilityElementInfoSetComponentType(
    ArkUI_AccessibilityElementInfo *, const char *);
int32_t OH_ArkUI_AccessibilityElementInfoSetContents(
    ArkUI_AccessibilityElementInfo *, const char *);
int32_t OH_ArkUI_AccessibilityElementInfoSetHintText(
    ArkUI_AccessibilityElementInfo *, const char *);
int32_t OH_ArkUI_AccessibilityElementInfoSetAccessibilityText(
    ArkUI_AccessibilityElementInfo *, const char *);
int32_t OH_ArkUI_AccessibilityElementInfoSetAccessibilityDescription(
    ArkUI_AccessibilityElementInfo *, const char *);
int32_t OH_ArkUI_AccessibilityElementInfoSetChildNodeIds(
    ArkUI_AccessibilityElementInfo *, int32_t, int64_t *);
int32_t OH_ArkUI_AccessibilityElementInfoSetOperationActions(
    ArkUI_AccessibilityElementInfo *, int32_t, ArkUI_AccessibleAction *);
int32_t OH_ArkUI_AccessibilityElementInfoSetScreenRect(
    ArkUI_AccessibilityElementInfo *, ArkUI_AccessibleRect *);
int32_t OH_ArkUI_AccessibilityElementInfoSetCheckable(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetChecked(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetEnabled(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetVisible(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetFocused(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetAccessibilityFocused(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetSelected(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetFocusable(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetClickable(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetScrollable(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetEditable(
    ArkUI_AccessibilityElementInfo *, bool);
int32_t OH_ArkUI_AccessibilityElementInfoSetAccessibilityGroup(
    ArkUI_AccessibilityElementInfo *, bool);
}

#endif
