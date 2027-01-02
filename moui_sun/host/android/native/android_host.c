// Android host adapter.
//
// This translation unit is compiled only by `scripts/android/build.sh` with
// the Android NDK. The portable `sun_android_unavailable.c` shim remains the
// fallback for ordinary native links, so desktop and wasm builds never need
// Android headers or a JVM.
//
// Surface ownership:
//   * `JniSurface` receives a Java `android.view.Surface` jobject as an opaque
//     uintptr_t. `ANativeWindow_fromSurface` acquires the native window, which
//     this file releases later. The Java local reference is not retained.
//   * `NativeWindow` receives an already acquired `ANativeWindow*`; this file
//     acquires a second reference for its own lifetime.
//
// Text ownership:
//   * Text work uses the Android platform text stack (`android.text.TextPaint`
//     and `android.graphics.Paint`/`Typeface`). No font parser or glyph stack is
//     introduced in this repository.

#if defined(__ANDROID__)

#include <android/native_window.h>
#include <android/native_window_jni.h>
#include <jni.h>

#include "moonbit.h"

#include <limits.h>
#include <math.h>
#include <pthread.h>
#include <stdio.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

typedef struct MouiAndroidSurface {
  uint64_t handle;
  ANativeWindow *window;
  struct MouiAndroidSurface *next;
} MouiAndroidSurface;

static pthread_mutex_t g_moui_android_surface_lock = PTHREAD_MUTEX_INITIALIZER;
static MouiAndroidSurface *g_moui_android_surfaces = NULL;
static uint64_t g_moui_android_next_surface_handle = 1;
static JavaVM *g_moui_android_vm = NULL;

static moonbit_bytes_t moui_android_empty_bytes(void) {
  return moonbit_make_bytes(0, 0);
}

static int32_t moui_android_valid_orientation(int32_t orientation) {
  return orientation == 0 || orientation == 1 ? 1 : 0;
}

static int32_t moui_android_valid_metrics(int32_t pixel_width,
                                          int32_t pixel_height) {
  return pixel_width > 0 && pixel_height > 0 &&
         pixel_width <= INT32_MAX / 4 &&
         pixel_height <= INT32_MAX / (pixel_width * 4);
}

static JavaVM *moui_android_vm(void) {
  return g_moui_android_vm;
}

static int32_t moui_android_env(JNIEnv **env, int32_t *attached) {
  JavaVM *vm = moui_android_vm();
  if (vm == NULL || env == NULL || attached == NULL) {
    return 0;
  }
  *env = NULL;
  *attached = 0;
  jint result = (*vm)->GetEnv(vm, (void **)env, JNI_VERSION_1_6);
  if (result == JNI_OK) {
    return *env != NULL ? 1 : 0;
  }
  if (result != JNI_EDETACHED) {
    return 0;
  }
  if ((*vm)->AttachCurrentThread(vm, env, NULL) != JNI_OK) {
    *env = NULL;
    return 0;
  }
  *attached = 1;
  return *env != NULL ? 1 : 0;
}

static void moui_android_release_env(int32_t attached) {
  JavaVM *vm = moui_android_vm();
  if (attached && vm != NULL) {
    (*vm)->DetachCurrentThread(vm);
  }
}

static int32_t moui_android_exception(JNIEnv *env) {
  if (!(*env)->ExceptionCheck(env)) {
    return 0;
  }
  (*env)->ExceptionClear(env);
  return 1;
}

JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM *vm, void *reserved) {
  (void)reserved;
  g_moui_android_vm = vm;
  return JNI_VERSION_1_6;
}

JavaVM *moui_android_host_java_vm(void) {
  return g_moui_android_vm;
}

JNIEXPORT void JNICALL JNI_OnUnload(JavaVM *vm, void *reserved) {
  (void)reserved;
  if (g_moui_android_vm == vm) {
    g_moui_android_vm = NULL;
  }
}

static MouiAndroidSurface *moui_android_surface_find(uint64_t handle) {
  MouiAndroidSurface *surface = g_moui_android_surfaces;
  while (surface != NULL) {
    if (surface->handle == handle) {
      return surface;
    }
    surface = surface->next;
  }
  return NULL;
}

static uint64_t moui_android_surface_register(ANativeWindow *window) {
  if (window == NULL) {
    return 0;
  }
  MouiAndroidSurface *surface =
      (MouiAndroidSurface *)calloc(1, sizeof(*surface));
  if (surface == NULL) {
    ANativeWindow_release(window);
    return 0;
  }
  surface->window = window;

  pthread_mutex_lock(&g_moui_android_surface_lock);
  surface->handle = g_moui_android_next_surface_handle++;
  if (surface->handle == 0) {
    surface->handle = g_moui_android_next_surface_handle++;
  }
  surface->next = g_moui_android_surfaces;
  g_moui_android_surfaces = surface;
  uint64_t handle = surface->handle;
  pthread_mutex_unlock(&g_moui_android_surface_lock);
  return handle;
}

MOONBIT_FFI_EXPORT
uint64_t moui_android_surface_attach(uint64_t source_handle,
                                     int32_t kind,
                                     int32_t pixel_width,
                                     int32_t pixel_height) {
  if (!moui_android_valid_metrics(pixel_width, pixel_height)) {
    return 0;
  }

  ANativeWindow *window = NULL;
  if (kind == 0) {
    JNIEnv *env = NULL;
    int32_t attached = 0;
    if (!moui_android_env(&env, &attached)) {
      return 0;
    }
    window = ANativeWindow_fromSurface(
        env, (jobject)(uintptr_t)source_handle);
    if (moui_android_exception(env)) {
      if (window != NULL) {
        ANativeWindow_release(window);
      }
      window = NULL;
    }
    moui_android_release_env(attached);
  } else if (kind == 1) {
    window = (ANativeWindow *)(uintptr_t)source_handle;
    if (window != NULL) {
      ANativeWindow_acquire(window);
    }
  } else {
    return 0;
  }
  if (window == NULL) {
    return 0;
  }
  if (ANativeWindow_setBuffersGeometry(
          window,
          pixel_width,
          pixel_height,
          WINDOW_FORMAT_RGBA_8888) != 0) {
    ANativeWindow_release(window);
    return 0;
  }
  return moui_android_surface_register(window);
}

MOONBIT_FFI_EXPORT
int32_t moui_android_surface_resize(uint64_t surface_handle,
                                    int32_t pixel_width,
                                    int32_t pixel_height) {
  if (!moui_android_valid_metrics(pixel_width, pixel_height)) {
    return 1;
  }
  pthread_mutex_lock(&g_moui_android_surface_lock);
  MouiAndroidSurface *surface = moui_android_surface_find(surface_handle);
  if (surface == NULL) {
    pthread_mutex_unlock(&g_moui_android_surface_lock);
    return 1;
  }
  int32_t status = ANativeWindow_setBuffersGeometry(
      surface->window,
      pixel_width,
      pixel_height,
      WINDOW_FORMAT_RGBA_8888);
  pthread_mutex_unlock(&g_moui_android_surface_lock);
  return status == 0 ? 0 : 1;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_surface_present_rgba(uint64_t surface_handle,
                                          int32_t width,
                                          int32_t height,
                                          int32_t row_bytes,
                                          moonbit_bytes_t pixels,
                                          int32_t orientation) {
  if (!moui_android_valid_orientation(orientation) ||
      pixels == NULL || width <= 0 || height <= 0 ||
      width > INT32_MAX / 4 || row_bytes < width * 4 ||
      height > INT32_MAX / row_bytes ||
      Moonbit_array_length(pixels) <
          (uint64_t)row_bytes * (uint64_t)height) {
    return 1;
  }

  pthread_mutex_lock(&g_moui_android_surface_lock);
  MouiAndroidSurface *surface = moui_android_surface_find(surface_handle);
  if (surface == NULL) {
    pthread_mutex_unlock(&g_moui_android_surface_lock);
    return 1;
  }

  ANativeWindow_Buffer buffer;
  memset(&buffer, 0, sizeof(buffer));
  if (ANativeWindow_lock(surface->window, &buffer, NULL) != 0) {
    pthread_mutex_unlock(&g_moui_android_surface_lock);
    return 2;
  }
  if (buffer.format != WINDOW_FORMAT_RGBA_8888 ||
      buffer.bits == NULL ||
      buffer.stride < width ||
      buffer.height < height ||
      buffer.width < width) {
    ANativeWindow_unlockAndPost(surface->window);
    pthread_mutex_unlock(&g_moui_android_surface_lock);
    return 3;
  }

  const uint8_t *source = (const uint8_t *)pixels;
  const size_t source_row_bytes = (size_t)row_bytes;
  const size_t destination_row_bytes = (size_t)buffer.stride * 4u;
  const size_t tight_row_bytes = (size_t)width * 4u;
  for (int32_t y = 0; y < height; y++) {
    int32_t source_y = orientation == 1 ? (height - 1 - y) : y;
    const uint8_t *src_row =
        source + (size_t)source_y * source_row_bytes;
    uint8_t *dst_row =
        (uint8_t *)buffer.bits + (size_t)y * destination_row_bytes;
    memcpy(dst_row, src_row, tight_row_bytes);
  }
  int32_t status = ANativeWindow_unlockAndPost(surface->window);
  pthread_mutex_unlock(&g_moui_android_surface_lock);
  return status == 0 ? 0 : 4;
}

MOONBIT_FFI_EXPORT
void moui_android_surface_release(uint64_t surface_handle) {
  MouiAndroidSurface *removed = NULL;
  pthread_mutex_lock(&g_moui_android_surface_lock);
  MouiAndroidSurface **link = &g_moui_android_surfaces;
  while (*link != NULL) {
    if ((*link)->handle == surface_handle) {
      removed = *link;
      *link = removed->next;
      break;
    }
    link = &(*link)->next;
  }
  pthread_mutex_unlock(&g_moui_android_surface_lock);
  if (removed != NULL) {
    ANativeWindow_release(removed->window);
    free(removed);
  }
}

static int32_t moui_android_read_i32(const uint8_t *bytes,
                                     size_t length,
                                     size_t offset,
                                     int32_t *value) {
  if (bytes == NULL || value == NULL || offset > length ||
      length - offset < 4) {
    return 0;
  }
  uint32_t bits = ((uint32_t)bytes[offset]) |
                  ((uint32_t)bytes[offset + 1] << 8) |
                  ((uint32_t)bytes[offset + 2] << 16) |
                  ((uint32_t)bytes[offset + 3] << 24);
  *value = (int32_t)bits;
  return 1;
}

static uint32_t moui_android_read_u32(const uint8_t *bytes, size_t offset) {
  return ((uint32_t)bytes[offset]) |
         ((uint32_t)bytes[offset + 1] << 8) |
         ((uint32_t)bytes[offset + 2] << 16) |
         ((uint32_t)bytes[offset + 3] << 24);
}

static void moui_android_write_i32(uint8_t *bytes,
                                   size_t offset,
                                   int32_t value) {
  uint32_t bits = (uint32_t)value;
  bytes[offset] = (uint8_t)(bits & 0xffu);
  bytes[offset + 1] = (uint8_t)((bits >> 8) & 0xffu);
  bytes[offset + 2] = (uint8_t)((bits >> 16) & 0xffu);
  bytes[offset + 3] = (uint8_t)((bits >> 24) & 0xffu);
}

static void moui_android_write_f64(uint8_t *bytes,
                                   size_t offset,
                                   double value) {
  uint64_t bits = 0;
  memcpy(&bits, &value, sizeof(bits));
  for (size_t index = 0; index < 8; index++) {
    bytes[offset + index] = (uint8_t)((bits >> (index * 8)) & 0xffu);
  }
}

static jstring moui_android_new_string_span(JNIEnv *env,
                                            const uint8_t *bytes,
                                            int32_t length) {
  if (env == NULL || bytes == NULL || length < 0) {
    return NULL;
  }
  char *copy = (char *)malloc((size_t)length + 1u);
  if (copy == NULL) {
    return NULL;
  }
  memcpy(copy, bytes, (size_t)length);
  copy[length] = '\0';
  jstring result = (*env)->NewStringUTF(env, copy);
  free(copy);
  if (moui_android_exception(env)) {
    return NULL;
  }
  return result;
}

static const uint8_t *moui_android_family_span(const uint8_t *bytes,
                                               int32_t length,
                                               int32_t *normalized_length) {
  const char *prefix = "android:";
  const int32_t prefix_length = 8;
  if (bytes != NULL && length >= prefix_length &&
      memcmp(bytes, prefix, (size_t)prefix_length) == 0) {
    bytes += prefix_length;
    length -= prefix_length;
  }
  if (bytes == NULL || length <= 0) {
    bytes = (const uint8_t *)"sans-serif";
    length = 10;
  }
  *normalized_length = length;
  return bytes;
}

static jobject moui_android_typeface(JNIEnv *env,
                                     const uint8_t *family,
                                     int32_t family_length,
                                     int32_t weight,
                                     int32_t style) {
  if (env == NULL || family == NULL || family_length <= 0 ||
      (style != 0 && style != 1)) {
    return NULL;
  }
  int32_t normalized_length = 0;
  const uint8_t *normalized =
      moui_android_family_span(family, family_length, &normalized_length);
  jstring name =
      moui_android_new_string_span(env, normalized, normalized_length);
  if (name == NULL) {
    return NULL;
  }
  jclass typeface_class = (*env)->FindClass(env, "android/graphics/Typeface");
  if (typeface_class == NULL || moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, name);
    return NULL;
  }
  jmethodID create = (*env)->GetStaticMethodID(
      env,
      typeface_class,
      "create",
      "(Ljava/lang/String;I)Landroid/graphics/Typeface;");
  if (create == NULL || moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, typeface_class);
    (*env)->DeleteLocalRef(env, name);
    return NULL;
  }
  int32_t flags = style == 1 ? 2 : 0;
  if (weight >= 600) {
    flags |= 1;
  }
  jobject typeface = (*env)->CallStaticObjectMethod(
      env, typeface_class, create, name, flags);
  if (moui_android_exception(env)) {
    typeface = NULL;
  }
  (*env)->DeleteLocalRef(env, typeface_class);
  (*env)->DeleteLocalRef(env, name);
  return typeface;
}

static jobject moui_android_text_paint(JNIEnv *env,
                                       const uint8_t *family,
                                       int32_t family_length,
                                       double size,
                                       int32_t weight,
                                       int32_t style) {
  if (env == NULL || family == NULL || family_length <= 0 ||
      !isfinite(size) || size <= 0.0) {
    return NULL;
  }
  jobject typeface =
      moui_android_typeface(env, family, family_length, weight, style);
  if (typeface == NULL) {
    return NULL;
  }
  jclass paint_class = (*env)->FindClass(env, "android/text/TextPaint");
  if (paint_class == NULL || moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, typeface);
    return NULL;
  }
  jmethodID constructor =
      (*env)->GetMethodID(env, paint_class, "<init>", "()V");
  jmethodID set_typeface = (*env)->GetMethodID(
      env,
      paint_class,
      "setTypeface",
      "(Landroid/graphics/Typeface;)Landroid/graphics/Typeface;");
  jmethodID set_text_size =
      (*env)->GetMethodID(env, paint_class, "setTextSize", "(F)V");
  jmethodID set_antialias =
      (*env)->GetMethodID(env, paint_class, "setAntiAlias", "(Z)V");
  if (constructor == NULL || set_typeface == NULL || set_text_size == NULL ||
      set_antialias == NULL || moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, paint_class);
    (*env)->DeleteLocalRef(env, typeface);
    return NULL;
  }
  jobject paint =
      (*env)->NewObject(env, paint_class, constructor);
  if (paint == NULL || moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, paint_class);
    (*env)->DeleteLocalRef(env, typeface);
    return NULL;
  }
  (*env)->CallObjectMethod(env, paint, set_typeface, typeface);
  (*env)->CallVoidMethod(env, paint, set_text_size, (jfloat)size);
  (*env)->CallVoidMethod(env, paint, set_antialias, (jboolean)JNI_TRUE);
  (*env)->DeleteLocalRef(env, typeface);
  (*env)->DeleteLocalRef(env, paint_class);
  if (moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, paint);
    return NULL;
  }
  return paint;
}

typedef struct MouiAndroidFontMetrics {
  jfloat ascent;
  jfloat descent;
  jfloat leading;
  jfloat top;
  jfloat bottom;
} MouiAndroidFontMetrics;

static int32_t moui_android_font_metrics(JNIEnv *env,
                                         jobject paint,
                                         MouiAndroidFontMetrics *out) {
  if (env == NULL || paint == NULL || out == NULL) {
    return 0;
  }
  memset(out, 0, sizeof(*out));
  jclass paint_class = (*env)->FindClass(env, "android/graphics/Paint");
  if (paint_class == NULL || moui_android_exception(env)) {
    return 0;
  }
  jmethodID get_metrics = (*env)->GetMethodID(
      env,
      paint_class,
      "getFontMetrics",
      "()Landroid/graphics/Paint$FontMetrics;");
  if (get_metrics == NULL || moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, paint_class);
    return 0;
  }
  jobject metrics =
      (*env)->CallObjectMethod(env, paint, get_metrics);
  if (metrics == NULL || moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, paint_class);
    return 0;
  }
  jclass metrics_class =
      (*env)->FindClass(env, "android/graphics/Paint$FontMetrics");
  if (metrics_class == NULL || moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, metrics);
    (*env)->DeleteLocalRef(env, paint_class);
    return 0;
  }
  jfieldID ascent = (*env)->GetFieldID(env, metrics_class, "ascent", "F");
  jfieldID descent = (*env)->GetFieldID(env, metrics_class, "descent", "F");
  jfieldID leading = (*env)->GetFieldID(env, metrics_class, "leading", "F");
  jfieldID top = (*env)->GetFieldID(env, metrics_class, "top", "F");
  jfieldID bottom = (*env)->GetFieldID(env, metrics_class, "bottom", "F");
  if (ascent == NULL || descent == NULL || leading == NULL || top == NULL ||
      bottom == NULL || moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, metrics);
    (*env)->DeleteLocalRef(env, metrics_class);
    (*env)->DeleteLocalRef(env, paint_class);
    return 0;
  }
  out->ascent = (*env)->GetFloatField(env, metrics, ascent);
  out->descent = (*env)->GetFloatField(env, metrics, descent);
  out->leading = (*env)->GetFloatField(env, metrics, leading);
  out->top = (*env)->GetFloatField(env, metrics, top);
  out->bottom = (*env)->GetFloatField(env, metrics, bottom);
  int32_t failed = moui_android_exception(env);
  (*env)->DeleteLocalRef(env, metrics);
  (*env)->DeleteLocalRef(env, metrics_class);
  (*env)->DeleteLocalRef(env, paint_class);
  return failed ? 0 : 1;
}

static double moui_android_text_bound_top(JNIEnv *env,
                                          jobject paint,
                                          const char *text) {
  if (env == NULL || paint == NULL || text == NULL) {
    return 0.0;
  }
  jstring jtext = (*env)->NewStringUTF(env, text);
  if (jtext == NULL || moui_android_exception(env)) {
    return 0.0;
  }
  jclass paint_class = (*env)->FindClass(env, "android/graphics/Paint");
  jclass rect_class = (*env)->FindClass(env, "android/graphics/Rect");
  if (paint_class == NULL || rect_class == NULL ||
      moui_android_exception(env)) {
    if (paint_class != NULL) {
      (*env)->DeleteLocalRef(env, paint_class);
    }
    if (rect_class != NULL) {
      (*env)->DeleteLocalRef(env, rect_class);
    }
    (*env)->DeleteLocalRef(env, jtext);
    return 0.0;
  }
  jmethodID rect_constructor =
      (*env)->GetMethodID(env, rect_class, "<init>", "(IIII)V");
  jmethodID get_bounds = (*env)->GetMethodID(
      env,
      paint_class,
      "getTextBounds",
      "(Ljava/lang/String;IILandroid/graphics/Rect;)V");
  jfieldID top_field = (*env)->GetFieldID(env, rect_class, "top", "I");
  if (rect_constructor == NULL || get_bounds == NULL || top_field == NULL ||
      moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, rect_class);
    (*env)->DeleteLocalRef(env, paint_class);
    (*env)->DeleteLocalRef(env, jtext);
    return 0.0;
  }
  jobject rect =
      (*env)->NewObject(env, rect_class, rect_constructor, 0, 0, 0, 0);
  if (rect == NULL || moui_android_exception(env)) {
    (*env)->DeleteLocalRef(env, rect_class);
    (*env)->DeleteLocalRef(env, paint_class);
    (*env)->DeleteLocalRef(env, jtext);
    return 0.0;
  }
  jsize length = (*env)->GetStringLength(env, jtext);
  (*env)->CallVoidMethod(
      env, paint, get_bounds, jtext, 0, length, rect);
  int32_t top = 0;
  if (!moui_android_exception(env)) {
    top = (*env)->GetIntField(env, rect, top_field);
  }
  (*env)->DeleteLocalRef(env, rect);
  (*env)->DeleteLocalRef(env, rect_class);
  (*env)->DeleteLocalRef(env, paint_class);
  (*env)->DeleteLocalRef(env, jtext);
  return top < 0 ? (double)(-top) : 0.0;
}

static int32_t moui_android_parse_face_request(moonbit_bytes_t family_name,
                                               double size,
                                               int32_t weight,
                                               int32_t style,
                                               const uint8_t **family,
                                               int32_t *family_length) {
  if (family_name == NULL || family == NULL || family_length == NULL) {
    return 0;
  }
  int32_t length = (int32_t)Moonbit_array_length(family_name);
  if (length <= 0 || !isfinite(size) || size <= 0.0 ||
      (style != 0 && style != 1)) {
    return 0;
  }
  *family = (const uint8_t *)family_name;
  *family_length = length;
  (void)weight;
  return 1;
}

static int32_t moui_android_parse_font_spec(moonbit_bytes_t font_spec,
                                            double *size,
                                            int32_t *weight,
                                            int32_t *style,
                                            const uint8_t **family,
                                            int32_t *family_length) {
  if (font_spec == NULL || size == NULL || weight == NULL || style == NULL ||
      family == NULL || family_length == NULL) {
    return 0;
  }
  int32_t length = (int32_t)Moonbit_array_length(font_spec);
  if (length < 24) {
    return 0;
  }
  const uint8_t *bytes = (const uint8_t *)font_spec;
  int32_t version = 0;
  int32_t size_key = 0;
  int32_t face_count = 0;
  int32_t name_length = 0;
  if (!moui_android_read_i32(bytes, (size_t)length, 0, &version) ||
      !moui_android_read_i32(bytes, (size_t)length, 4, &size_key) ||
      !moui_android_read_i32(bytes, (size_t)length, 8, weight) ||
      !moui_android_read_i32(bytes, (size_t)length, 12, style) ||
      !moui_android_read_i32(bytes, (size_t)length, 16, &face_count) ||
      !moui_android_read_i32(bytes, (size_t)length, 20, &name_length)) {
    return 0;
  }
  if (version != 1 || size_key <= 0 || face_count != 1 ||
      name_length <= 0 || name_length > length - 24 ||
      (*style != 0 && *style != 1)) {
    return 0;
  }
  *size = (double)size_key / 64.0;
  *family = bytes + 24;
  *family_length = name_length;
  return 1;
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_android_text_face_metrics(moonbit_bytes_t family_name,
                                                double size,
                                                int32_t weight,
                                                int32_t style) {
  const uint8_t *family = NULL;
  int32_t family_length = 0;
  if (!moui_android_parse_face_request(
          family_name, size, weight, style, &family, &family_length)) {
    return moui_android_empty_bytes();
  }
  JNIEnv *env = NULL;
  int32_t attached = 0;
  if (!moui_android_env(&env, &attached)) {
    return moui_android_empty_bytes();
  }
  jobject paint =
      moui_android_text_paint(env, family, family_length, size, weight, style);
  if (paint == NULL) {
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }
  MouiAndroidFontMetrics native_metrics;
  if (!moui_android_font_metrics(env, paint, &native_metrics)) {
    (*env)->DeleteLocalRef(env, paint);
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }
  double ascent = native_metrics.ascent < 0.0
      ? -(double)native_metrics.ascent
      : 0.0;
  double descent = native_metrics.descent > 0.0
      ? (double)native_metrics.descent
      : 0.0;
  double leading = native_metrics.leading > 0.0
      ? (double)native_metrics.leading
      : 0.0;
  double line_height = (double)native_metrics.bottom -
                       (double)native_metrics.top;
  if (!isfinite(line_height) || line_height <= 0.0) {
    line_height = ascent + descent + leading;
  }
  if (!isfinite(line_height) || line_height <= 0.0) {
    (*env)->DeleteLocalRef(env, paint);
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }
  double cap_height = moui_android_text_bound_top(env, paint, "H");
  double x_height = moui_android_text_bound_top(env, paint, "x");
  moonbit_bytes_t out = moonbit_make_bytes(56, 0);
  if (out == NULL) {
    (*env)->DeleteLocalRef(env, paint);
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }
  uint8_t *bytes = (uint8_t *)out;
  moui_android_write_i32(bytes, 0, 1);
  moui_android_write_f64(bytes, 8, ascent);
  moui_android_write_f64(bytes, 16, descent);
  moui_android_write_f64(bytes, 24, leading);
  moui_android_write_f64(bytes, 32, cap_height);
  moui_android_write_f64(bytes, 40, x_height);
  moui_android_write_f64(bytes, 48, line_height);
  (*env)->DeleteLocalRef(env, paint);
  moui_android_release_env(attached);
  return out;
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_android_text_measure_utf32(
    moonbit_bytes_t utf32,
    moonbit_bytes_t font_spec) {
  if (utf32 == NULL || font_spec == NULL) {
    return moui_android_empty_bytes();
  }
  int64_t utf32_length = (int64_t)Moonbit_array_length(utf32);
  if (utf32_length < 0 || utf32_length % 4 != 0 ||
      utf32_length / 4 > (INT32_MAX - 24) / 8 - 1) {
    return moui_android_empty_bytes();
  }
  double size = 0.0;
  int32_t weight = 0;
  int32_t style = 0;
  const uint8_t *family = NULL;
  int32_t family_length = 0;
  if (!moui_android_parse_font_spec(
          font_spec, &size, &weight, &style, &family, &family_length)) {
    return moui_android_empty_bytes();
  }
  JNIEnv *env = NULL;
  int32_t attached = 0;
  if (!moui_android_env(&env, &attached)) {
    return moui_android_empty_bytes();
  }
  jobject paint =
      moui_android_text_paint(env, family, family_length, size, weight, style);
  if (paint == NULL) {
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }
  MouiAndroidFontMetrics native_metrics;
  if (!moui_android_font_metrics(env, paint, &native_metrics)) {
    (*env)->DeleteLocalRef(env, paint);
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }

  int32_t count = (int32_t)(utf32_length / 4);
  size_t char_capacity = (size_t)count * 2u + 1u;
  jchar *chars = (jchar *)malloc(char_capacity * sizeof(jchar));
  int32_t *boundaries =
      (int32_t *)malloc(((size_t)count + 1u) * sizeof(int32_t));
  if (chars == NULL || boundaries == NULL) {
    free(chars);
    free(boundaries);
    (*env)->DeleteLocalRef(env, paint);
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }
  const uint8_t *input = (const uint8_t *)utf32;
  int32_t utf16_length = 0;
  boundaries[0] = 0;
  for (int32_t index = 0; index < count; index++) {
    uint32_t code_point =
        moui_android_read_u32(input, (size_t)index * 4u);
    if (code_point > 0x10ffffu ||
        (code_point >= 0xd800u && code_point <= 0xdfffu)) {
      free(chars);
      free(boundaries);
      (*env)->DeleteLocalRef(env, paint);
      moui_android_release_env(attached);
      return moui_android_empty_bytes();
    }
    if (code_point >= 0x10000u) {
      code_point -= 0x10000u;
      chars[utf16_length++] =
          (jchar)(0xd800u | (code_point >> 10));
      chars[utf16_length++] =
          (jchar)(0xdc00u | (code_point & 0x3ffu));
    } else {
      chars[utf16_length++] = (jchar)code_point;
    }
    boundaries[index + 1] = utf16_length;
  }
  jstring text = (*env)->NewString(env, chars, (jsize)utf16_length);
  free(chars);
  if (text == NULL || moui_android_exception(env)) {
    free(boundaries);
    (*env)->DeleteLocalRef(env, paint);
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }
  jclass paint_class = (*env)->FindClass(env, "android/graphics/Paint");
  jmethodID measure_range = paint_class == NULL
      ? NULL
      : (*env)->GetMethodID(
            env,
            paint_class,
            "measureText",
            "(Ljava/lang/String;II)F");
  if (measure_range == NULL || moui_android_exception(env)) {
    if (paint_class != NULL) {
      (*env)->DeleteLocalRef(env, paint_class);
    }
    (*env)->DeleteLocalRef(env, text);
    free(boundaries);
    (*env)->DeleteLocalRef(env, paint);
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }

  double line_height = (double)native_metrics.bottom -
                       (double)native_metrics.top;
  double baseline = native_metrics.ascent < 0.0
      ? -(double)native_metrics.ascent
      : 0.0;
  if (!isfinite(line_height) || line_height <= 0.0) {
    line_height = baseline + (native_metrics.descent > 0.0
                                  ? (double)native_metrics.descent
                                  : 0.0);
  }
  if (!isfinite(line_height) || line_height <= 0.0 ||
      !isfinite(baseline) || baseline < 0.0) {
    (*env)->DeleteLocalRef(env, paint_class);
    (*env)->DeleteLocalRef(env, text);
    free(boundaries);
    (*env)->DeleteLocalRef(env, paint);
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }

  int32_t out_length = 24 + (count + 1) * 8;
  moonbit_bytes_t out = moonbit_make_bytes(out_length, 0);
  if (out == NULL) {
    (*env)->DeleteLocalRef(env, paint_class);
    (*env)->DeleteLocalRef(env, text);
    free(boundaries);
    (*env)->DeleteLocalRef(env, paint);
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }
  uint8_t *out_bytes = (uint8_t *)out;
  moui_android_write_i32(out_bytes, 0, count);
  moui_android_write_i32(out_bytes, 4, 1);
  moui_android_write_f64(out_bytes, 8, line_height);
  moui_android_write_f64(out_bytes, 16, baseline);
  double last_caret = 0.0;
  for (int32_t index = 0; index <= count; index++) {
    double caret = (double)(*env)->CallFloatMethod(
        env, paint, measure_range, text, 0, boundaries[index]);
    if (moui_android_exception(env) || !isfinite(caret) || caret < 0.0) {
      (*env)->DeleteLocalRef(env, paint_class);
      (*env)->DeleteLocalRef(env, text);
      free(boundaries);
      (*env)->DeleteLocalRef(env, paint);
      moui_android_release_env(attached);
      return moui_android_empty_bytes();
    }
    if (caret < last_caret) {
      caret = last_caret;
    } else {
      last_caret = caret;
    }
    moui_android_write_f64(
        out_bytes, (size_t)24 + (size_t)index * 8u, caret);
  }
  (*env)->DeleteLocalRef(env, paint_class);
  (*env)->DeleteLocalRef(env, text);
  free(boundaries);
  (*env)->DeleteLocalRef(env, paint);
  moui_android_release_env(attached);
  return out;
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_android_text_system_font_name(double size,
                                                   int32_t weight,
                                                   int32_t style) {
  if (!isfinite(size) || size <= 0.0 || (style != 0 && style != 1)) {
    return moui_android_empty_bytes();
  }
  JNIEnv *env = NULL;
  int32_t attached = 0;
  if (!moui_android_env(&env, &attached)) {
    return moui_android_empty_bytes();
  }
  jobject typeface = moui_android_typeface(
      env, (const uint8_t *)"sans-serif", 10, weight, style);
  if (typeface == NULL) {
    moui_android_release_env(attached);
    return moui_android_empty_bytes();
  }
  (*env)->DeleteLocalRef(env, typeface);
  static const char name[] = "sans-serif";
  moonbit_bytes_t out = moonbit_make_bytes((int32_t)strlen(name), 0);
  if (out != NULL) {
    memcpy((uint8_t *)out, name, strlen(name));
  }
  moui_android_release_env(attached);
  return out == NULL ? moui_android_empty_bytes() : out;
}

typedef struct MouiAndroidDiscoveryBuilder {
  uint8_t *data;
  size_t length;
  size_t capacity;
  int32_t failed;
} MouiAndroidDiscoveryBuilder;

static void moui_android_builder_init(MouiAndroidDiscoveryBuilder *builder) {
  builder->data = (uint8_t *)malloc(32768);
  builder->length = 0;
  builder->capacity = builder->data == NULL ? 0 : 32768;
  builder->failed = builder->data == NULL ? 1 : 0;
}

static void moui_android_builder_i32(MouiAndroidDiscoveryBuilder *builder,
                                     int32_t value) {
  if (builder == NULL || builder->failed) {
    return;
  }
  if (builder->length > builder->capacity ||
      builder->capacity - builder->length < 4) {
    builder->failed = 1;
    return;
  }
  moui_android_write_i32(
      builder->data, builder->length, value);
  builder->length += 4;
}

static void moui_android_builder_string(MouiAndroidDiscoveryBuilder *builder,
                                        const char *value) {
  if (builder == NULL || builder->failed || value == NULL) {
    return;
  }
  size_t length = strlen(value);
  if (length > INT32_MAX ||
      builder->length > builder->capacity ||
      builder->capacity - builder->length < 4 + length) {
    builder->failed = 1;
    return;
  }
  moui_android_write_i32(
      builder->data, builder->length, (int32_t)length);
  builder->length += 4;
  memcpy(builder->data + builder->length, value, length);
  builder->length += length;
}

typedef struct MouiAndroidDiscoveryRole {
  int32_t role;
  const char *family;
  const char *paths[3];
} MouiAndroidDiscoveryRole;

static const MouiAndroidDiscoveryRole g_moui_android_discovery_roles[] = {
    {0, "sans-serif",
     {"/system/fonts/Roboto-Regular.ttf",
      "/system/fonts/NotoSans-Regular.ttf", NULL}},
    {1, "monospace",
     {"/system/fonts/RobotoMono-Regular.ttf",
      "/system/fonts/DroidSansMono.ttf", NULL}},
    {2, "serif",
     {"/system/fonts/NotoSerif-Regular.ttf",
      "/system/fonts/DroidSerif-Regular.ttf", NULL}},
    {3, "sans-serif",
     {"/system/fonts/NotoColorEmoji.ttf",
      "/system/fonts/NotoSansSymbols-Regular.ttf", NULL}},
};

static int32_t moui_android_discovery_weight_count(void) {
  return 2;
}

static const int32_t g_moui_android_discovery_weights[] = {400, 700};

static const char *moui_android_discovery_path(
    const MouiAndroidDiscoveryRole *role) {
  for (int32_t index = 0; role->paths[index] != NULL; index++) {
    if (access(role->paths[index], R_OK) == 0) {
      return role->paths[index];
    }
  }
  return NULL;
}

static int32_t moui_android_discovery_seen(const char *const *seen,
                                           int32_t seen_count,
                                           const char *path) {
  for (int32_t index = 0; index < seen_count; index++) {
    if (strcmp(seen[index], path) == 0) {
      return 1;
    }
  }
  return 0;
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_android_platform_font_payload(void) {
  MouiAndroidDiscoveryBuilder matches;
  MouiAndroidDiscoveryBuilder entries;
  moui_android_builder_init(&matches);
  moui_android_builder_init(&entries);
  if (matches.failed || entries.failed) {
    free(matches.data);
    free(entries.data);
    return moui_android_empty_bytes();
  }

  int32_t match_count = 0;
  int32_t entry_count = 0;
  const char *seen_paths[32];
  int32_t seen_count = 0;
  int32_t role_count =
      (int32_t)(sizeof(g_moui_android_discovery_roles) /
                sizeof(g_moui_android_discovery_roles[0]));
  for (int32_t role_index = 0; role_index < role_count; role_index++) {
    const MouiAndroidDiscoveryRole *role =
        &g_moui_android_discovery_roles[role_index];
    const char *path = moui_android_discovery_path(role);
    for (int32_t weight_index = 0;
         weight_index < moui_android_discovery_weight_count();
         weight_index++) {
      if (path != NULL) {
        moui_android_builder_i32(&matches, role->role);
        moui_android_builder_i32
            (&matches, g_moui_android_discovery_weights[weight_index]);
        moui_android_builder_string(&matches, path);
        moui_android_builder_string(&matches, role->family);
      } else {
        char opaque[96];
        int32_t written = snprintf(
            opaque,
            sizeof(opaque),
            "android:%s",
            role->family);
        if (written <= 0 || written >= (int32_t)sizeof(opaque)) {
          matches.failed = 1;
          break;
        }
        moui_android_builder_i32(&matches, role->role);
        moui_android_builder_i32
            (&matches, g_moui_android_discovery_weights[weight_index]);
        moui_android_builder_string(&matches, opaque);
        moui_android_builder_string(&matches, role->family);
      }
      match_count++;
      if (matches.failed) {
        break;
      }
    }
    if (matches.failed) {
      break;
    }
    if (path != NULL && seen_count < 32 &&
        !moui_android_discovery_seen(seen_paths, seen_count, path)) {
      seen_paths[seen_count++] = path;
      moui_android_builder_string(&entries, path);
      moui_android_builder_string(&entries, role->family);
      entry_count++;
      if (entries.failed) {
        break;
      }
    }
  }
  if (matches.failed || entries.failed) {
    free(matches.data);
    free(entries.data);
    return moui_android_empty_bytes();
  }

  size_t payload_length = 12 + matches.length + entries.length;
  if (payload_length > INT32_MAX) {
    free(matches.data);
    free(entries.data);
    return moui_android_empty_bytes();
  }
  moonbit_bytes_t out = moonbit_make_bytes((int32_t)payload_length, 0);
  if (out == NULL) {
    free(matches.data);
    free(entries.data);
    return moui_android_empty_bytes();
  }
  uint8_t *dst = (uint8_t *)out;
  size_t offset = 0;
  moui_android_write_i32(dst, offset, 3);
  offset += 4;
  moui_android_write_i32(dst, offset, match_count);
  offset += 4;
  memcpy(dst + offset, matches.data, matches.length);
  offset += matches.length;
  moui_android_write_i32(dst, offset, entry_count);
  offset += 4;
  memcpy(dst + offset, entries.data, entries.length);
  free(matches.data);
  free(entries.data);
  return out;
}

#else

#include <stdint.h>

typedef unsigned char moonbit_bytes_t;

#endif
