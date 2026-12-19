// HarmonyOS ArkUI/NAPI host adapter.
//
// This translation unit is compiled only by `scripts/harmonyos/build.sh`
// against the HarmonyOS NDK. The portable `sun_harmonyos_unavailable.c` and
// `sun_harmonyos_rgba.c` remain the fallback for desktop and host-test links.
//
// Presentation is CPU-only: ArkUI gives the adapter a surface id, the adapter
// creates an OHNativeWindow, requests an RGBA_8888 CPU-write buffer, copies the
// tight Sun rows into the buffer, and flushes it. Text is delegated to ArkTS
// through the synchronous NAPI callback object installed by the proof harness;
// no MoonBit text stack, Skia, or third-party graphics library is introduced.

#include "moonbit.h"
#include "harmonyos_rgba.h"

#if __has_include(<native_window/external_window.h>)
#include <native_window/external_window.h>
#else
#include <external_window.h>
#endif

#if __has_include(<native_buffer/native_buffer.h>)
#include <native_buffer/native_buffer.h>
#endif

#include <napi/native_api.h>

#include <cerrno>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <mutex>
#include <poll.h>
#include <sys/mman.h>
#include <unistd.h>
#include <unordered_map>

namespace {

std::mutex surface_mutex;
std::unordered_map<uint64_t, OHNativeWindow *> surfaces;

struct TextBridgeState {
  napi_env env = nullptr;
  napi_ref object = nullptr;
};

std::mutex bridge_mutex;
TextBridgeState text_bridge;

bool valid_metrics(int32_t logical_width,
                   int32_t logical_height,
                   double scale) {
  if (logical_width <= 0 || logical_height <= 0 || !std::isfinite(scale) ||
      scale <= 0.0) {
    return false;
  }
  const double pixel_width = std::round((double)logical_width * scale);
  const double pixel_height = std::round((double)logical_height * scale);
  return pixel_width >= 1.0 && pixel_height >= 1.0 &&
         pixel_width <= (double)INT32_MAX &&
         pixel_height <= (double)INT32_MAX;
}

int32_t configure_window(OHNativeWindow *window,
                         int32_t logical_width,
                         int32_t logical_height,
                         double scale) {
  if (window == nullptr || !valid_metrics(logical_width, logical_height, scale)) {
    return 6;
  }
  const int32_t pixel_width =
      (int32_t)std::lround((double)logical_width * scale);
  const int32_t pixel_height =
      (int32_t)std::lround((double)logical_height * scale);
  int32_t status = OH_NativeWindow_NativeWindowHandleOpt(
      window,
      SET_BUFFER_GEOMETRY,
      pixel_width,
      pixel_height);
  if (status != 0) {
    return 3;
  }
  status = OH_NativeWindow_NativeWindowHandleOpt(
      window,
      SET_FORMAT,
      NATIVEBUFFER_PIXEL_FMT_RGBA_8888);
  if (status != 0) {
    return 4;
  }
  status = OH_NativeWindow_NativeWindowHandleOpt(
      window,
      SET_USAGE,
      NATIVEBUFFER_USAGE_CPU_WRITE);
  if (status != 0) {
    return 7;
  }
  return 0;
}

napi_value bridge_call(const char *name,
                       size_t argc,
                       napi_value *argv,
                       napi_env *out_env) {
  std::lock_guard<std::mutex> lock(bridge_mutex);
  if (text_bridge.env == nullptr || text_bridge.object == nullptr) {
    return nullptr;
  }
  napi_value object = nullptr;
  if (napi_get_reference_value(text_bridge.env, text_bridge.object, &object) !=
      napi_ok) {
    return nullptr;
  }
  napi_value function = nullptr;
  if (napi_get_named_property(text_bridge.env, object, name, &function) !=
      napi_ok) {
    return nullptr;
  }
  napi_valuetype type = napi_undefined;
  if (napi_typeof(text_bridge.env, function, &type) != napi_ok ||
      type != napi_function) {
    return nullptr;
  }
  napi_value result = nullptr;
  if (napi_call_function(
          text_bridge.env,
          object,
          function,
          argc,
          argv,
          &result) != napi_ok) {
    return nullptr;
  }
  if (out_env != nullptr) {
    *out_env = text_bridge.env;
  }
  return result;
}

moonbit_bytes_t array_buffer_to_bytes(napi_env env, napi_value value) {
  if (env == nullptr || value == nullptr) {
    return moonbit_make_bytes(0, 0);
  }
  napi_valuetype type = napi_undefined;
  if (napi_typeof(env, value, &type) != napi_ok || type != napi_object) {
    return moonbit_make_bytes(0, 0);
  }
  void *data = nullptr;
  size_t length = 0;
  if (napi_get_arraybuffer_info(env, value, &data, &length) != napi_ok ||
      length > (size_t)INT32_MAX || (length > 0 && data == nullptr)) {
    return moonbit_make_bytes(0, 0);
  }
  moonbit_bytes_t out = moonbit_make_bytes((int32_t)length, 0);
  if (out != nullptr && length > 0) {
    memcpy((uint8_t *)out, data, length);
  }
  return out;
}

napi_value bytes_to_array_buffer(napi_env env, moonbit_bytes_t bytes) {
  if (env == nullptr || bytes == nullptr) {
    return nullptr;
  }
  const int32_t length = (int32_t)Moonbit_array_length(bytes);
  napi_value result = nullptr;
  void *data = nullptr;
  if (napi_create_arraybuffer(env, (size_t)length, &data, &result) != napi_ok) {
    return nullptr;
  }
  if (length > 0) {
    memcpy(data, bytes, (size_t)length);
  }
  return result;
}

napi_value make_int32(napi_env env, int32_t value) {
  napi_value out = nullptr;
  napi_create_int32(env, value, &out);
  return out;
}

napi_value make_double(napi_env env, double value) {
  napi_value out = nullptr;
  napi_create_double(env, value, &out);
  return out;
}

napi_value make_string(napi_env env, const uint8_t *bytes, int32_t length) {
  if (env == nullptr || bytes == nullptr || length <= 0) {
    return nullptr;
  }
  napi_value out = nullptr;
  if (napi_create_string_utf8(
          env,
          (const char *)bytes,
          (size_t)length,
          &out) != napi_ok) {
    return nullptr;
  }
  return out;
}

moonbit_bytes_t call_array_buffer_bridge(const char *name,
                                         size_t argc,
                                         napi_value *argv) {
  napi_env env = nullptr;
  napi_value result = bridge_call(name, argc, argv, &env);
  return array_buffer_to_bytes(env, result);
}

moonbit_bytes_t call_string_bridge(const char *name,
                                   size_t argc,
                                   napi_value *argv) {
  napi_env env = nullptr;
  napi_value result = bridge_call(name, argc, argv, &env);
  if (env == nullptr || result == nullptr) {
    return moonbit_make_bytes(0, 0);
  }
  napi_valuetype type = napi_undefined;
  if (napi_typeof(env, result, &type) != napi_ok || type != napi_string) {
    return moonbit_make_bytes(0, 0);
  }
  size_t length = 0;
  if (napi_get_value_string_utf8(env, result, nullptr, 0, &length) != napi_ok ||
      length > (size_t)INT32_MAX - 1u) {
    return moonbit_make_bytes(0, 0);
  }
  moonbit_bytes_t scratch = moonbit_make_bytes((int32_t)(length + 1u), 0);
  if (scratch == nullptr) {
    return moonbit_make_bytes(0, 0);
  }
  size_t copied = 0;
  if (napi_get_value_string_utf8(
          env,
          result,
          (char *)scratch,
          length + 1u,
          &copied) != napi_ok) {
    return moonbit_make_bytes(0, 0);
  }
  if (copied != length) {
    return moonbit_make_bytes(0, 0);
  }
  moonbit_bytes_t out = moonbit_make_bytes((int32_t)length, 0);
  if (out != nullptr && length > 0) {
    memcpy((uint8_t *)out, (const uint8_t *)scratch, length);
  }
  return out;
}

int32_t read_i32_le(const uint8_t *bytes) {
  const uint32_t value =
      ((uint32_t)bytes[0]) |
      ((uint32_t)bytes[1] << 8) |
      ((uint32_t)bytes[2] << 16) |
      ((uint32_t)bytes[3] << 24);
  return (int32_t)value;
}

bool parse_font_registration(moonbit_bytes_t payload,
                             const uint8_t **family,
                             int32_t *family_len,
                             const uint8_t **data,
                             int32_t *data_len) {
  if (payload == nullptr) {
    return false;
  }
  const int32_t length = (int32_t)Moonbit_array_length(payload);
  if (length < 12) {
    return false;
  }
  const uint8_t *bytes = (const uint8_t *)payload;
  const int32_t version = read_i32_le(bytes);
  const int32_t family_length = read_i32_le(bytes + 4);
  const int32_t data_length = read_i32_le(bytes + 8);
  if (version != 1 || family_length <= 0 || data_length <= 0 ||
      family_length > length - 12 ||
      data_length > length - 12 - family_length ||
      length != 12 + family_length + data_length) {
    return false;
  }
  *family = bytes + 12;
  *family_len = family_length;
  *data = bytes + 12 + family_length;
  *data_len = data_length;
  return true;
}

bool parse_font_spec(moonbit_bytes_t font_spec,
                     int32_t *size_key,
                     int32_t *weight,
                     int32_t *style) {
  if (font_spec == nullptr) {
    return false;
  }
  const int32_t length = (int32_t)Moonbit_array_length(font_spec);
  if (length < 20) {
    return false;
  }
  const uint8_t *bytes = (const uint8_t *)font_spec;
  const int32_t version = read_i32_le(bytes);
  const int32_t resolved_size = read_i32_le(bytes + 4);
  const int32_t resolved_weight = read_i32_le(bytes + 8);
  const int32_t resolved_style = read_i32_le(bytes + 12);
  const int32_t family_count = read_i32_le(bytes + 16);
  if (version != 1 || resolved_size <= 0 || family_count <= 0 ||
      (resolved_style != 0 && resolved_style != 1)) {
    return false;
  }
  int32_t offset = 20;
  for (int32_t index = 0; index < family_count; index++) {
    if (offset > length - 4) {
      return false;
    }
    const int32_t name_length = read_i32_le(bytes + offset);
    offset += 4;
    if (name_length <= 0 || name_length > length - offset) {
      return false;
    }
    offset += name_length;
  }
  if (offset != length) {
    return false;
  }
  *size_key = resolved_size;
  *weight = resolved_weight;
  *style = resolved_style;
  return true;
}

}  // namespace

extern "C" MOONBIT_FFI_EXPORT int32_t moui_harmonyos_surface_prepare(
    uint64_t surface_id,
    int32_t logical_width,
    int32_t logical_height,
    double scale,
    int32_t orientation) {
  if (surface_id == 0 ||
      !valid_metrics(logical_width, logical_height, scale) ||
      (orientation != 0 && orientation != 1)) {
    return 6;
  }
  std::lock_guard<std::mutex> lock(surface_mutex);
  if (surfaces.find(surface_id) != surfaces.end()) {
    return 5;
  }
  OHNativeWindow *window = nullptr;
  if (OH_NativeWindow_CreateNativeWindowFromSurfaceId(surface_id, &window) !=
          0 ||
      window == nullptr) {
    return 2;
  }
  const int32_t status =
      configure_window(window, logical_width, logical_height, scale);
  if (status != 0) {
    OH_NativeWindow_DestroyNativeWindow(window);
    return status;
  }
  surfaces.emplace(surface_id, window);
  return 0;
}

extern "C" MOONBIT_FFI_EXPORT int32_t moui_harmonyos_surface_resize(
    uint64_t surface_id,
    int32_t logical_width,
    int32_t logical_height,
    double scale,
    int32_t orientation) {
  if (orientation != 0 && orientation != 1) {
    return 10;
  }
  std::lock_guard<std::mutex> lock(surface_mutex);
  auto entry = surfaces.find(surface_id);
  if (entry == surfaces.end()) {
    return 1;
  }
  return configure_window(entry->second, logical_width, logical_height, scale);
}

extern "C" MOONBIT_FFI_EXPORT int32_t moui_harmonyos_surface_present_rgba(
    uint64_t surface_id,
    int32_t width,
    int32_t height,
    int32_t row_bytes,
    moonbit_bytes_t pixels,
    int32_t orientation) {
  if (pixels == nullptr || width <= 0 || height <= 0 ||
      width > INT32_MAX / 4 || row_bytes < width * 4 ||
      (orientation != 0 && orientation != 1) ||
      (uint64_t)height > (uint64_t)INT32_MAX / (uint64_t)row_bytes) {
    return 1;
  }
  const int64_t required = (int64_t)row_bytes * (int64_t)height;
  if (required <= 0 ||
      (uint64_t)required > Moonbit_array_length(pixels)) {
    return 1;
  }

  std::lock_guard<std::mutex> lock(surface_mutex);
  auto entry = surfaces.find(surface_id);
  if (entry == surfaces.end()) {
    return 1;
  }
  OHNativeWindow *window = entry->second;

  OHNativeWindowBuffer *buffer = nullptr;
  int release_fence = -1;
  if (OH_NativeWindow_NativeWindowRequestBuffer(
          window,
          &buffer,
          &release_fence) != 0 ||
      buffer == nullptr) {
    return 2;
  }

  BufferHandle *handle = OH_NativeWindow_GetBufferHandleFromNative(buffer);
  if (handle == nullptr) {
    (void)OH_NativeWindow_NativeWindowAbortBuffer(window, buffer);
    return 3;
  }

  if (release_fence >= 0) {
    struct pollfd fence_poll = {release_fence, POLLIN, 0};
    int poll_status = 0;
    do {
      poll_status = poll(&fence_poll, 1, 1000);
    } while (poll_status < 0 && errno == EINTR);
    close(release_fence);
    if (poll_status <= 0) {
      (void)OH_NativeWindow_NativeWindowAbortBuffer(window, buffer);
      return 4;
    }
  }

  if (handle->format != NATIVEBUFFER_PIXEL_FMT_RGBA_8888) {
    (void)OH_NativeWindow_NativeWindowAbortBuffer(window, buffer);
    return 6;
  }
  if (handle->width < width || handle->height < height ||
      handle->stride < (int32_t)(width * 4) ||
      handle->size < (size_t)handle->stride * (size_t)height) {
    (void)OH_NativeWindow_NativeWindowAbortBuffer(window, buffer);
    return 7;
  }

  void *mapped = nullptr;
  bool must_unmap = false;
  if (handle->virAddr != nullptr) {
    mapped = handle->virAddr;
  } else {
    if (handle->fd < 0) {
      (void)OH_NativeWindow_NativeWindowAbortBuffer(window, buffer);
      return 5;
    }
    mapped = mmap(
        nullptr,
        handle->size,
        PROT_READ | PROT_WRITE,
        MAP_SHARED,
        handle->fd,
        0);
    if (mapped == MAP_FAILED) {
      (void)OH_NativeWindow_NativeWindowAbortBuffer(window, buffer);
      return 5;
    }
    must_unmap = true;
  }

  const int32_t copied = moui_harmonyos_copy_rgba_rows(
      (uint8_t *)mapped,
      handle->stride,
      (const uint8_t *)pixels,
      row_bytes,
      width,
      height,
      orientation);
  if (copied != 0) {
    if (must_unmap) {
      (void)munmap(mapped, handle->size);
    }
    (void)OH_NativeWindow_NativeWindowAbortBuffer(window, buffer);
    return 8;
  }

  Region region{nullptr, 0};
  const int32_t flushed = OH_NativeWindow_NativeWindowFlushBuffer(
      window,
      buffer,
      -1,
      region);
  if (must_unmap) {
    (void)munmap(mapped, handle->size);
  }
  if (flushed != 0) {
    (void)OH_NativeWindow_NativeWindowAbortBuffer(window, buffer);
    return 9;
  }
  return 0;
}

extern "C" MOONBIT_FFI_EXPORT int32_t moui_harmonyos_surface_release(
    uint64_t surface_id) {
  std::lock_guard<std::mutex> lock(surface_mutex);
  auto entry = surfaces.find(surface_id);
  if (entry == surfaces.end()) {
    return 1;
  }
  OH_NativeWindow *window = entry->second;
  surfaces.erase(entry);
  OH_NativeWindow_DestroyNativeWindow(window);
  return 0;
}

extern "C" MOONBIT_FFI_EXPORT moonbit_bytes_t
moui_harmonyos_platform_font_payload(void) {
  napi_env env = nullptr;
  napi_value result = bridge_call("discoverFonts", 0, nullptr, &env);
  return array_buffer_to_bytes(env, result);
}

extern "C" MOONBIT_FFI_EXPORT moonbit_bytes_t moui_harmonyos_face_metrics(
    moonbit_bytes_t family_name,
    double size,
    int32_t weight,
    int32_t style) {
  if (family_name == nullptr || Moonbit_array_length(family_name) == 0 ||
      size <= 0.0 || (style != 0 && style != 1)) {
    return moonbit_make_bytes(0, 0);
  }
  napi_env env = nullptr;
  {
    std::lock_guard<std::mutex> lock(bridge_mutex);
    env = text_bridge.env;
  }
  if (env == nullptr) {
    return moonbit_make_bytes(0, 0);
  }
  napi_value family = make_string(
      env,
      (const uint8_t *)family_name,
      (int32_t)Moonbit_array_length(family_name));
  napi_value args[4] = {
      family,
      make_double(env, size),
      make_int32(env, weight),
      make_int32(env, style),
  };
  return call_array_buffer_bridge("faceMetrics", 4, args);
}

extern "C" MOONBIT_FFI_EXPORT moonbit_bytes_t moui_harmonyos_measure_utf32(
    moonbit_bytes_t utf32,
    moonbit_bytes_t font_spec) {
  int32_t size_key = 0;
  int32_t weight = 0;
  int32_t style = 0;
  if (!parse_font_spec(font_spec, &size_key, &weight, &style)) {
    return moonbit_make_bytes(0, 0);
  }
  napi_env env = nullptr;
  {
    std::lock_guard<std::mutex> lock(bridge_mutex);
    env = text_bridge.env;
  }
  if (env == nullptr) {
    return moonbit_make_bytes(0, 0);
  }
  napi_value args[4] = {
      bytes_to_array_buffer(env, utf32),
      bytes_to_array_buffer(env, font_spec),
      make_int32(env, size_key),
      make_int32(env, style),
  };
  (void)weight;
  return call_array_buffer_bridge("measureUtf32", 4, args);
}

extern "C" MOONBIT_FFI_EXPORT moonbit_bytes_t
moui_harmonyos_system_font_name(double size,
                                int32_t weight,
                                int32_t style) {
  if (size <= 0.0 || (style != 0 && style != 1)) {
    return moonbit_make_bytes(0, 0);
  }
  napi_env env = nullptr;
  {
    std::lock_guard<std::mutex> lock(bridge_mutex);
    env = text_bridge.env;
  }
  if (env == nullptr) {
    return moonbit_make_bytes(0, 0);
  }
  napi_value args[3] = {
      make_double(env, size),
      make_int32(env, weight),
      make_int32(env, style),
  };
  return call_string_bridge("systemFontName", 3, args);
}

extern "C" MOONBIT_FFI_EXPORT int32_t moui_harmonyos_register_font_data(
    moonbit_bytes_t payload) {
  const uint8_t *family = nullptr;
  const uint8_t *data = nullptr;
  int32_t family_len = 0;
  int32_t data_len = 0;
  if (!parse_font_registration(
          payload,
          &family,
          &family_len,
          &data,
          &data_len)) {
    return 1;
  }
  napi_env env = nullptr;
  {
    std::lock_guard<std::mutex> lock(bridge_mutex);
    env = text_bridge.env;
  }
  if (env == nullptr) {
    return 1;
  }
  napi_value family_string = make_string(env, family, family_len);
  napi_value array_buffer = nullptr;
  void *array_data = nullptr;
  if (napi_create_arraybuffer(
          env,
          (size_t)data_len,
          &array_data,
          &array_buffer) != napi_ok ||
      array_data == nullptr) {
    return 1;
  }
  memcpy(array_data, data, (size_t)data_len);
  napi_value args[2] = {family_string, array_buffer};
  napi_env callback_env = nullptr;
  napi_value result = bridge_call("registerFontData", 2, args, &callback_env);
  if (callback_env == nullptr || result == nullptr) {
    return 1;
  }
  int32_t status = 1;
  if (napi_get_value_int32(callback_env, result, &status) != napi_ok) {
    return 1;
  }
  return status == 0 ? 0 : 1;
}

#if defined(MOUI_HARMONYOS_WITH_MOONBIT_ARCHIVE)
extern "C" void moonbit_init(void);
extern "C" int32_t moui_harmonyos_proof_run(uint64_t surface_id, double scale);
extern "C" int32_t moui_harmonyos_proof_text_check(void);
extern "C" uint64_t moui_harmonyos_proof_checksum(void);
extern "C" uint64_t moui_harmonyos_proof_baseline(void);
extern "C" int32_t moui_harmonyos_proof_logical_width(void);
extern "C" int32_t moui_harmonyos_proof_logical_height(void);
extern "C" double moui_harmonyos_proof_scale(void);
#endif

namespace {

napi_value napi_bind_text_bridge(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1] = {nullptr};
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok ||
      argc != 1) {
    return nullptr;
  }
  napi_valuetype type = napi_undefined;
  if (napi_typeof(env, args[0], &type) != napi_ok || type != napi_object) {
    return nullptr;
  }
  std::lock_guard<std::mutex> lock(bridge_mutex);
  if (text_bridge.object != nullptr) {
    napi_delete_reference(text_bridge.env, text_bridge.object);
    text_bridge.object = nullptr;
  }
  if (napi_create_reference(env, args[0], 1, &text_bridge.object) != napi_ok) {
    text_bridge.env = nullptr;
    return nullptr;
  }
  text_bridge.env = env;
  napi_value result = nullptr;
  napi_get_boolean(env, true, &result);
  return result;
}

napi_value napi_uint64_string(napi_env env, uint64_t value) {
  char buffer[32] = {0};
  snprintf(buffer, sizeof(buffer), "%llu", (unsigned long long)value);
  napi_value result = nullptr;
  napi_create_string_utf8(env, buffer, NAPI_AUTO_LENGTH, &result);
  return result;
}

napi_value napi_run_proof(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value args[2] = {nullptr, nullptr};
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok ||
      argc != 2) {
    return nullptr;
  }
  uint64_t surface_id = 0;
  napi_valuetype surface_type = napi_undefined;
  if (napi_typeof(env, args[0], &surface_type) != napi_ok) {
    return nullptr;
  }
  if (surface_type == napi_string) {
    size_t length = 0;
    if (napi_get_value_string_utf8(
            env,
            args[0],
            nullptr,
            0,
            &length) != napi_ok ||
        length == 0 || length > 31) {
      return nullptr;
    }
    char text[32] = {0};
    size_t copied = 0;
    if (napi_get_value_string_utf8(
            env,
            args[0],
            text,
            sizeof(text),
            &copied) != napi_ok ||
        copied != length) {
      return nullptr;
    }
    errno = 0;
    char *end = nullptr;
    const unsigned long long parsed = std::strtoull(text, &end, 10);
    if (errno != 0 || end == text || *end != '\0' || parsed == 0) {
      return nullptr;
    }
    surface_id = (uint64_t)parsed;
  } else if (surface_type == napi_number) {
    double numeric_id = 0.0;
    if (napi_get_value_double(env, args[0], &numeric_id) != napi_ok ||
        numeric_id <= 0.0 || numeric_id > 9007199254740991.0) {
      return nullptr;
    }
    surface_id = (uint64_t)numeric_id;
  } else {
    return nullptr;
  }
  double scale = 0.0;
  if (napi_get_value_double(env, args[1], &scale) != napi_ok) {
    return nullptr;
  }
  int32_t status = -1;
#if defined(MOUI_HARMONYOS_WITH_MOONBIT_ARCHIVE)
  static bool initialized = false;
  if (!initialized) {
    moonbit_init();
    initialized = true;
  }
  status = moui_harmonyos_proof_run(surface_id, scale);
#else
  (void)surface_id;
  (void)scale;
#endif
  napi_value result = nullptr;
  napi_create_int32(env, status, &result);
  return result;
}

napi_value napi_text_bridge_check(napi_env env, napi_callback_info info) {
  (void)info;
  int32_t status = -1;
#if defined(MOUI_HARMONYOS_WITH_MOONBIT_ARCHIVE)
  status = moui_harmonyos_proof_text_check();
#endif
  napi_value result = nullptr;
  napi_create_int32(env, status, &result);
  return result;
}

napi_value napi_proof_checksum(napi_env env, napi_callback_info info) {
  (void)info;
  uint64_t checksum = 0;
#if defined(MOUI_HARMONYOS_WITH_MOONBIT_ARCHIVE)
  checksum = moui_harmonyos_proof_checksum();
#endif
  return napi_uint64_string(env, checksum);
}

napi_value napi_proof_baseline(napi_env env, napi_callback_info info) {
  (void)info;
  uint64_t baseline = 0;
#if defined(MOUI_HARMONYOS_WITH_MOONBIT_ARCHIVE)
  baseline = moui_harmonyos_proof_baseline();
#endif
  return napi_uint64_string(env, baseline);
}

napi_value napi_proof_geometry(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value args[1] = {nullptr};
  if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok ||
      argc != 1) {
    return nullptr;
  }
  int32_t selector = 0;
  if (napi_get_value_int32(env, args[0], &selector) != napi_ok) {
    return nullptr;
  }
  double value = 0.0;
#if defined(MOUI_HARMONYOS_WITH_MOONBIT_ARCHIVE)
  switch (selector) {
    case 0:
      value = (double)moui_harmonyos_proof_logical_width();
      break;
    case 1:
      value = (double)moui_harmonyos_proof_logical_height();
      break;
    case 2:
      value = moui_harmonyos_proof_scale();
      break;
    default:
      break;
  }
#else
  (void)selector;
#endif
  napi_value result = nullptr;
  napi_create_double(env, value, &result);
  return result;
}

napi_value napi_init(napi_env env, napi_value exports) {
  napi_property_descriptor properties[] = {
      {"bindTextBridge",
       nullptr,
       napi_bind_text_bridge,
       nullptr,
       nullptr,
       nullptr,
       napi_default,
       nullptr},
      {"runProof", nullptr, napi_run_proof, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"textBridgeCheck", nullptr, napi_text_bridge_check, nullptr, nullptr,
       nullptr, napi_default, nullptr},
      {"proofChecksum", nullptr, napi_proof_checksum, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"proofBaseline", nullptr, napi_proof_baseline, nullptr, nullptr, nullptr,
       napi_default, nullptr},
      {"proofGeometry", nullptr, napi_proof_geometry, nullptr, nullptr, nullptr,
       napi_default, nullptr},
  };
  napi_define_properties(
      env,
      exports,
      sizeof(properties) / sizeof(properties[0]),
      properties);
  return exports;
}

napi_module module = {
    1,
    0,
    nullptr,
    napi_init,
    "moui_sun_harmonyos",
    nullptr,
    {nullptr, nullptr, nullptr, nullptr},
};

}  // namespace

extern "C" __attribute__((constructor)) void
moui_harmonyos_register_napi_module(void) {
  napi_module_register(&module);
}
