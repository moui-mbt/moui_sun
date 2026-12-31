// Host-only syntax-check declaration for the source-only ArkUI adapter.
//
// This is not an OHOS SDK header or an OHOS build/runtime observation. It only
// lets hosted CI compile-check the adapter source when the real NDK is absent.

#ifndef MOUI_HARMONYOS_A11Y_SYNTAX_STUB_XCOMPONENT_H
#define MOUI_HARMONYOS_A11Y_SYNTAX_STUB_XCOMPONENT_H

#include "native_interface_accessibility.h"

typedef struct OH_NativeXComponent OH_NativeXComponent;

extern "C" int32_t OH_NativeXComponent_GetNativeAccessibilityProvider(
    OH_NativeXComponent *, ArkUI_AccessibilityProvider **);

#endif
