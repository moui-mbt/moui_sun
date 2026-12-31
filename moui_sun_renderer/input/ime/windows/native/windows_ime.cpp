// Windows IMM32/WndProc host shim.
//
// Compiled by scripts/ime-desktop/build-windows.ps1 against the Windows SDK
// and linked to system User32.lib, Imm32.lib, and Kernel32.lib. The shim
// attaches an HWND through ImmGetContext, reads composition/result strings
// with ImmGetCompositionStringW, maps WM_IME_STARTCOMPOSITION,
// WM_IME_COMPOSITION, WM_IME_ENDCOMPOSITION, and WM_IME_REQUEST candidate
// requests through the shared pure-C engine, and maps supplied layout geometry
// to a candidate-window anchor. It never fabricates an IME session, candidate
// UI rendering, or composition observation when no HWND or input method exists.

#include <windows.h>
#include <imm.h>

#include "../../host_engine/native/ime_engine.h"

#include <cstdint>
#include <cstring>
#include <new>
#include <string>
#include <vector>

static_assert(MOUI_IME_WINDOWS_WM_IME_STARTCOMPOSITION ==
                  WM_IME_STARTCOMPOSITION,
              "WM_IME_STARTCOMPOSITION must match the Windows SDK");
static_assert(MOUI_IME_WINDOWS_WM_IME_ENDCOMPOSITION == WM_IME_ENDCOMPOSITION,
              "WM_IME_ENDCOMPOSITION must match the Windows SDK");
static_assert(MOUI_IME_WINDOWS_WM_IME_COMPOSITION == WM_IME_COMPOSITION,
              "WM_IME_COMPOSITION must match the Windows SDK");
static_assert(MOUI_IME_WINDOWS_WM_IME_REQUEST == WM_IME_REQUEST,
              "WM_IME_REQUEST must match the Windows SDK");
static_assert(MOUI_IME_WINDOWS_GCS_COMPSTR == GCS_COMPSTR,
              "GCS_COMPSTR must match the Windows SDK");
static_assert(MOUI_IME_WINDOWS_GCS_CURSORPOS == GCS_CURSORPOS,
              "GCS_CURSORPOS must match the Windows SDK");
static_assert(MOUI_IME_WINDOWS_GCS_RESULTSTR == GCS_RESULTSTR,
              "GCS_RESULTSTR must match the Windows SDK");
static_assert(MOUI_IME_WINDOWS_IMR_CANDIDATEWINDOW == IMR_CANDIDATEWINDOW,
              "IMR_CANDIDATEWINDOW must match the Windows SDK");

static const int32_t MOUI_WINDOWS_IME_MAX_HANDLES = 64;
struct MouiWindowsImeBridge;
static MouiWindowsImeBridge *moui_windows_ime_registry[
    MOUI_WINDOWS_IME_MAX_HANDLES] = {};

struct MouiWindowsImeBridge {
  HWND hwnd = nullptr;
  HIMC context = nullptr;
  std::string last_reason =
      "Win32 IMM32 bridge allocated; no HWND, input-method session, or "
      "composition observed";
  int32_t last_status = MOUI_IME_OK;
  int32_t last_event_kind = MOUI_IME_EVENT_UNKNOWN;
};

static void moui_windows_ime_write_cstr(uint8_t *out, int32_t out_bytes,
                                        const char *message) {
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  if (message == NULL) {
    message = "";
  }
  size_t length = strlen(message);
  if (static_cast<int32_t>(length) > out_bytes - 1) {
    length = static_cast<size_t>(out_bytes - 1);
  }
  memcpy(out, message, length);
  out[static_cast<int32_t>(length)] = 0;
}

static void moui_windows_ime_write_double_le(uint8_t *out, int32_t offset,
                                             double value) {
  uint64_t bits = 0;
  memcpy(&bits, &value, sizeof(bits));
  for (int32_t index = 0; index < 8; index++) {
    out[offset + index] =
        static_cast<uint8_t>((bits >> (index * 8)) & 0xFFU);
  }
}

static void moui_windows_ime_record_reason(MouiWindowsImeBridge *bridge,
                                           int32_t status,
                                           const char *message) {
  if (bridge == NULL) {
    return;
  }
  bridge->last_status = status;
  bridge->last_reason = message == NULL ? "" : message;
}

static const char *moui_windows_ime_event_label(int32_t kind) {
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

static MouiWindowsImeBridge *moui_windows_ime_bridge(uint64_t handle) {
  if (handle == 0 || handle > MOUI_WINDOWS_IME_MAX_HANDLES) {
    return NULL;
  }
  return moui_windows_ime_registry[static_cast<size_t>(handle - 1)];
}

static uint64_t moui_windows_ime_register(MouiWindowsImeBridge *bridge) {
  for (int32_t index = 0; index < MOUI_WINDOWS_IME_MAX_HANDLES; index++) {
    if (moui_windows_ime_registry[index] == NULL) {
      moui_windows_ime_registry[index] = bridge;
      return static_cast<uint64_t>(index + 1);
    }
  }
  return 0;
}

static bool moui_windows_ime_read_string(HIMC context, DWORD index,
                                         std::wstring *out,
                                         std::string *error) {
  LONG byte_count = ImmGetCompositionStringW(context, index, NULL, 0);
  if (byte_count < 0) {
    error->assign(
        "ImmGetCompositionStringW could not query composition length");
    return false;
  }
  if (byte_count == 0) {
    out->clear();
    return true;
  }
  size_t unit_count =
      static_cast<size_t>(byte_count) / sizeof(std::wstring::value_type);
  std::vector<std::wstring::value_type> buffer(unit_count + 1, L'\0');
  LONG copied = ImmGetCompositionStringW(
      context, index, buffer.data(), static_cast<DWORD>(byte_count));
  if (copied < 0) {
    error->assign(
        "ImmGetCompositionStringW could not read the composition string");
    return false;
  }
  size_t copied_units =
      static_cast<size_t>(copied) / sizeof(std::wstring::value_type);
  if (copied_units > unit_count) {
    copied_units = unit_count;
  }
  out->assign(buffer.data(), copied_units);
  return true;
}

static bool moui_windows_ime_read_cursor(HIMC context, int32_t *cursor,
                                         std::string *error) {
  LONG raw = ImmGetCompositionStringW(context, GCS_CURSORPOS, NULL, 0);
  if (raw < 0) {
    error->assign(
        "ImmGetCompositionStringW could not read cursor position");
    return false;
  }
  DWORD encoded = static_cast<DWORD>(raw);
  *cursor = static_cast<int32_t>(encoded & 0xFFFFU);
  return true;
}

static bool moui_windows_ime_attach_context(MouiWindowsImeBridge *bridge,
                                            uint64_t hwnd_value,
                                            std::string *error) {
  HWND hwnd = reinterpret_cast<HWND>(
      static_cast<uintptr_t>(hwnd_value));
  if (hwnd == NULL) {
    error->assign(
        "no HWND supplied; Win32 IMM32 context requires a window");
    return false;
  }
  if (bridge->context != NULL) {
    ImmReleaseContext(bridge->hwnd, bridge->context);
    bridge->context = NULL;
  }
  HIMC context = ImmGetContext(hwnd);
  if (context == NULL) {
    error->assign(
        "ImmGetContext returned no input-method context for the supplied HWND");
    return false;
  }
  bridge->hwnd = hwnd;
  bridge->context = context;
  return true;
}

extern "C" int32_t moui_windows_ime_native_probe(uint8_t *out,
                                                 int32_t out_bytes) {
  HMODULE imm = GetModuleHandleW(L"imm32.dll");
  HMODULE user = GetModuleHandleW(L"user32.dll");
  if (imm == NULL || user == NULL) {
    moui_windows_ime_write_cstr(
        out, out_bytes,
        "Win32 IMM32 or User32 system DLL is unavailable on this host");
    return MOUI_IME_UNAVAILABLE;
  }
  moui_windows_ime_write_cstr(
      out, out_bytes,
      "Win32 IMM32/User32 APIs compiled and linked; no HWND attached and no "
      "input-method session or composition observed");
  return 1;
}

extern "C" uint64_t moui_windows_ime_native_create(void) {
  MouiWindowsImeBridge *bridge =
      new (std::nothrow) MouiWindowsImeBridge();
  if (bridge == NULL) {
    return 0;
  }
  uint64_t handle = moui_windows_ime_register(bridge);
  if (handle == 0) {
    delete bridge;
    return 0;
  }
  return handle;
}

extern "C" int32_t moui_windows_ime_native_attach(uint64_t handle,
                                                  uint64_t hwnd_value) {
  MouiWindowsImeBridge *bridge = moui_windows_ime_bridge(handle);
  if (bridge == NULL) {
    return MOUI_IME_UNAVAILABLE;
  }
  std::string error;
  if (!moui_windows_ime_attach_context(bridge, hwnd_value, &error)) {
    moui_windows_ime_record_reason(bridge, MOUI_IME_UNAVAILABLE,
                                   error.c_str());
    return MOUI_IME_UNAVAILABLE;
  }
  moui_windows_ime_record_reason(
      bridge, MOUI_IME_OK,
      "Win32 IMM32 context attached to HWND; no composition observed");
  return MOUI_IME_OK;
}

extern "C" int32_t moui_windows_ime_native_dispatch(
    uint64_t handle, uint64_t hwnd_value, uint32_t message, uint64_t wparam,
    int64_t lparam, uint8_t *out, int32_t out_bytes) {
  (void)wparam;
  MouiWindowsImeBridge *bridge = moui_windows_ime_bridge(handle);
  if (bridge == NULL) {
    moui_windows_ime_write_cstr(
        out, out_bytes, "Windows IMM32 bridge handle is detached");
    return MOUI_IME_UNAVAILABLE;
  }
  HWND hwnd = reinterpret_cast<HWND>(
      static_cast<uintptr_t>(hwnd_value));
  if (bridge->context == NULL || bridge->hwnd != hwnd) {
    std::string attach_error;
    if (!moui_windows_ime_attach_context(bridge, hwnd_value, &attach_error)) {
      moui_windows_ime_record_reason(bridge, MOUI_IME_UNAVAILABLE,
                                     attach_error.c_str());
      moui_windows_ime_write_cstr(out, out_bytes, attach_error.c_str());
      return MOUI_IME_UNAVAILABLE;
    }
  }

  int32_t flags = 0;
  int32_t text_length = 0;
  int32_t caret_position = 0;
  int32_t has_caret = 0;
  int32_t segment_count = 0;
  std::string detail;

  if (message == WM_IME_COMPOSITION) {
    flags = static_cast<int32_t>(lparam);
    uint32_t flag_bits = static_cast<uint32_t>(flags);
    if ((flag_bits & GCS_RESULTSTR) != 0) {
      std::wstring result;
      if (!moui_windows_ime_read_string(bridge->context, GCS_RESULTSTR,
                                        &result, &detail)) {
        moui_windows_ime_record_reason(bridge, MOUI_IME_NATIVE_REJECTED,
                                       detail.c_str());
        moui_windows_ime_write_cstr(out, out_bytes, detail.c_str());
        return MOUI_IME_NATIVE_REJECTED;
      }
      text_length = static_cast<int32_t>(result.size());
    } else if ((flag_bits & (GCS_COMPSTR | GCS_CURSORPOS)) != 0) {
      std::wstring composition;
      if (!moui_windows_ime_read_string(bridge->context, GCS_COMPSTR,
                                        &composition, &detail)) {
        moui_windows_ime_record_reason(bridge, MOUI_IME_NATIVE_REJECTED,
                                       detail.c_str());
        moui_windows_ime_write_cstr(out, out_bytes, detail.c_str());
        return MOUI_IME_NATIVE_REJECTED;
      }
      text_length = static_cast<int32_t>(composition.size());
      if ((flag_bits & GCS_CURSORPOS) != 0) {
        if (!moui_windows_ime_read_cursor(bridge->context, &caret_position,
                                          &detail)) {
          moui_windows_ime_record_reason(bridge, MOUI_IME_NATIVE_REJECTED,
                                         detail.c_str());
          moui_windows_ime_write_cstr(out, out_bytes, detail.c_str());
          return MOUI_IME_NATIVE_REJECTED;
        }
        has_caret = 1;
      }
    }
  } else if (message == WM_IME_REQUEST) {
    flags = static_cast<int32_t>(lparam);
  } else if (message == WM_IME_STARTCOMPOSITION ||
             message == WM_IME_ENDCOMPOSITION) {
    flags = 0;
  } else {
    detail.assign(
        "Win32 WndProc message is not a bounded IME message");
    moui_windows_ime_record_reason(
        bridge, MOUI_IME_INVALID_PLATFORM_EVENT, detail.c_str());
    moui_windows_ime_write_cstr(out, out_bytes, detail.c_str());
    return MOUI_IME_INVALID_PLATFORM_EVENT;
  }

  int32_t status = moui_ime_core_validate_raw_event(
      MOUI_IME_PLATFORM_WINDOWS, static_cast<int32_t>(message), flags,
      text_length, caret_position, has_caret, segment_count);
  if (status != MOUI_IME_OK) {
    detail.assign(
        "Win32 WndProc IME message rejected by the shared engine");
    moui_windows_ime_record_reason(bridge, status, detail.c_str());
    moui_windows_ime_write_cstr(out, out_bytes, detail.c_str());
    return status;
  }
  int32_t kind = moui_ime_core_event_kind_for_raw(
      MOUI_IME_PLATFORM_WINDOWS, static_cast<int32_t>(message), flags);
  bridge->last_event_kind = kind;
  moui_windows_ime_record_reason(
      bridge, MOUI_IME_OK,
      "Win32 WndProc message mapped to a normalized IME event; no external "
      "composition or candidate UI rendering observed");
  moui_windows_ime_write_cstr(out, out_bytes,
                              moui_windows_ime_event_label(kind));
  return MOUI_IME_OK;
}

extern "C" int32_t moui_windows_ime_native_map_raw(
    uint64_t handle, int32_t raw_code, int32_t flags, int32_t text_length,
    int32_t caret_position, int32_t has_caret, int32_t segment_count,
    uint8_t *out, int32_t out_bytes) {
  MouiWindowsImeBridge *bridge = moui_windows_ime_bridge(handle);
  if (bridge == NULL) {
    moui_windows_ime_write_cstr(
        out, out_bytes, "Windows IMM32 bridge handle is detached");
    return MOUI_IME_UNAVAILABLE;
  }
  int32_t status = moui_ime_core_validate_raw_event(
      MOUI_IME_PLATFORM_WINDOWS, raw_code, flags, text_length, caret_position,
      has_caret, segment_count);
  if (status != MOUI_IME_OK) {
    moui_windows_ime_record_reason(bridge, status,
                                   "Win32 IMM32 raw callback was rejected");
    return status;
  }
  int32_t kind = moui_ime_core_event_kind_for_raw(
      MOUI_IME_PLATFORM_WINDOWS, raw_code, flags);
  bridge->last_event_kind = kind;
  moui_windows_ime_record_reason(
      bridge, MOUI_IME_OK,
      "Win32 IMM32 raw callback mapped to a normalized event; no external "
      "composition or candidate UI rendering observed");
  moui_windows_ime_write_cstr(out, out_bytes,
                              moui_windows_ime_event_label(kind));
  return MOUI_IME_OK;
}

extern "C" int32_t moui_windows_ime_native_anchor(
    uint64_t handle, int32_t available, int32_t prefer_selection,
    int32_t has_caret, double caret_x, double caret_y, double caret_width,
    double caret_height, int32_t has_selection_rect, double selection_x,
    double selection_y, double selection_width, double selection_height,
    double surface_x, double surface_y, double surface_height, uint8_t *out,
    int32_t out_bytes) {
  MouiWindowsImeBridge *bridge = moui_windows_ime_bridge(handle);
  if (bridge == NULL) {
    return MOUI_IME_ANCHOR_INVALID;
  }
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
    moui_windows_ime_record_reason(
        bridge, MOUI_IME_OK,
        "Win32 candidate-window anchor has no renderer geometry; typed absent");
    return MOUI_IME_ANCHOR_ABSENT;
  }
  if (anchor_status != MOUI_IME_ANCHOR_PRESENT) {
    moui_windows_ime_record_reason(
        bridge, MOUI_IME_INVALID_GEOMETRY,
        "Win32 candidate-window anchor geometry is invalid; typed invalid");
    return MOUI_IME_ANCHOR_INVALID;
  }
  MouiImeSurfaceGeometry surface = {surface_x, surface_y, surface_height};
  MouiImeRect screen_rect = {0.0, 0.0, 0.0, 0.0};
  if (moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_WINDOWS, surface,
                                     mapping.rect, &screen_rect) !=
      MOUI_IME_OK) {
    moui_windows_ime_record_reason(
        bridge, MOUI_IME_INVALID_GEOMETRY,
        "Win32 candidate-window anchor requires finite surface coordinates and "
        "a positive surface height");
    return MOUI_IME_ANCHOR_INVALID;
  }
  if (out == NULL || out_bytes < 32) {
    return MOUI_IME_ANCHOR_INVALID;
  }
  moui_windows_ime_write_double_le(out, 0, screen_rect.x);
  moui_windows_ime_write_double_le(out, 8, screen_rect.y);
  moui_windows_ime_write_double_le(out, 16, screen_rect.width);
  moui_windows_ime_write_double_le(out, 24, screen_rect.height);
  moui_windows_ime_record_reason(
      bridge, MOUI_IME_OK,
      "Win32 IMM32 candidate-window anchor mapped to screen coordinates; "
      "candidate UI rendering not observed");
  return MOUI_IME_ANCHOR_PRESENT;
}

extern "C" int32_t moui_windows_ime_native_reason(uint64_t handle,
                                                  uint8_t *out,
                                                  int32_t out_bytes) {
  MouiWindowsImeBridge *bridge = moui_windows_ime_bridge(handle);
  if (bridge == NULL) {
    moui_windows_ime_write_cstr(
        out, out_bytes, "Windows IMM32 bridge is not attached");
    return MOUI_IME_UNAVAILABLE;
  }
  moui_windows_ime_write_cstr(out, out_bytes, bridge->last_reason.c_str());
  return MOUI_IME_OK;
}

extern "C" void moui_windows_ime_native_dispose(uint64_t handle) {
  MouiWindowsImeBridge *bridge = moui_windows_ime_bridge(handle);
  if (bridge == NULL) {
    return;
  }
  if (bridge->context != NULL) {
    ImmReleaseContext(bridge->hwnd, bridge->context);
    bridge->context = NULL;
  }
  moui_windows_ime_registry[static_cast<size_t>(handle - 1)] = NULL;
  delete bridge;
}
