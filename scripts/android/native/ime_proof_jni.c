// JNI wrappers exposing the bounded Sun Android InputConnection bridge ABI to
// the Java proof bridge. This file intentionally does not define JNI_OnLoad or
// JNI_OnUnload; moui_sun/host/android/native/android_host.c owns the library's
// JVM registration. The wrappers only translate JVM arguments and return
// values; all validation and handle lifetime stay in the shared C bridge.

#if defined(__ANDROID__)

#include "moonbit.h"

#include <jni.h>
#include <stdint.h>
#include <stdlib.h>

extern int32_t moui_android_ime_native_probe(uint8_t *out, int32_t out_bytes);
extern uint64_t moui_android_ime_native_create(void);
extern int32_t moui_android_ime_native_attach(
    uint64_t handle, int32_t initial_selection_start,
    int32_t initial_selection_end, int32_t input_type, int32_t ime_options,
    int32_t text_length, uint8_t *out, int32_t out_bytes);
extern int32_t moui_android_ime_native_detach(uint64_t handle, uint8_t *out,
                                              int32_t out_bytes);
extern int32_t moui_android_ime_native_map_raw(
    uint64_t handle, int32_t raw_code, int32_t flags, int32_t text_length,
    int32_t caret_position, int32_t has_caret, int32_t segment_count,
    uint8_t *out, int32_t out_bytes);
extern int32_t moui_android_ime_native_apply(
    uint64_t handle, int32_t revision, int32_t raw_code, int32_t flags,
    int32_t text_length, int32_t caret_position, int32_t has_caret,
    int32_t selected_start, int32_t selected_end, int32_t segment_count,
    uint8_t *out, int32_t out_bytes);
extern int32_t moui_android_ime_native_query(
    uint64_t handle, int32_t revision, int32_t raw_code,
    int32_t requested_length, int32_t selection_start,
    int32_t selection_end, int32_t cursor_caps_mode, uint8_t *out,
    int32_t out_bytes);
extern int32_t moui_android_ime_native_validate_range(
    uint64_t handle, int32_t start, int32_t end, int32_t preedit_length,
    int32_t buffer_length, uint8_t *out, int32_t out_bytes);
extern int32_t moui_android_ime_native_revision(uint64_t handle);
extern int32_t moui_android_ime_native_active(uint64_t handle);
extern int32_t moui_android_ime_native_reason(uint64_t handle, uint8_t *out,
                                              int32_t out_bytes);
extern void moui_android_ime_native_dispose(uint64_t handle);
extern int32_t moui_android_ime_native_retained_handles(void);
extern int32_t moui_android_proof_ime_adapter_probe(void);

static jstring moui_android_jni_new_string(JNIEnv *env, const uint8_t *bytes,
                                           int32_t bytes_length) {
  if (env == NULL) {
    return NULL;
  }
  if (bytes == NULL || bytes_length <= 0) {
    return (*env)->NewStringUTF(env, "");
  }
  char *bounded = (char *)malloc((size_t)bytes_length + 1u);
  if (bounded == NULL) {
    return (*env)->NewStringUTF(env, "");
  }
  int32_t length = 0;
  while (length < bytes_length && bytes[length] != 0 &&
         bytes[length] < 0x80u) {
    bounded[length] = (char)bytes[length];
    length++;
  }
  bounded[length] = 0;
  jstring result = (*env)->NewStringUTF(env, bounded);
  free(bounded);
  if ((*env)->ExceptionCheck(env)) {
    (*env)->ExceptionClear(env);
    if (result != NULL) {
      (*env)->DeleteLocalRef(env, result);
    }
    return NULL;
  }
  return result;
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeProbeCode(
    JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  uint8_t reason[512] = {0};
  return (jint)moui_android_ime_native_probe(reason, 512);
}

JNIEXPORT jstring JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeProbeReason(
    JNIEnv *env, jclass cls) {
  (void)cls;
  uint8_t reason[512] = {0};
  (void)moui_android_ime_native_probe(reason, 512);
  return moui_android_jni_new_string(env, reason, 512);
}

JNIEXPORT jlong JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeCreate(
    JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  return (jlong)moui_android_ime_native_create();
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeAttach(
    JNIEnv *env, jclass cls, jlong handle, jint initial_selection_start,
    jint initial_selection_end, jint input_type, jint ime_options,
    jint text_length) {
  (void)env;
  (void)cls;
  uint8_t out[512] = {0};
  return (jint)moui_android_ime_native_attach(
      (uint64_t)handle, initial_selection_start, initial_selection_end,
      input_type, ime_options, text_length, out, 512);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeDetach(
    JNIEnv *env, jclass cls, jlong handle) {
  (void)env;
  (void)cls;
  uint8_t out[512] = {0};
  return (jint)moui_android_ime_native_detach((uint64_t)handle, out, 512);
}

JNIEXPORT jstring JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeMapLabel(
    JNIEnv *env, jclass cls, jlong handle, jint raw_code, jint flags,
    jint text_length, jint caret_position, jint has_caret,
    jint segment_count) {
  (void)cls;
  uint8_t out[64] = {0};
  (void)moui_android_ime_native_map_raw(
      (uint64_t)handle, raw_code, flags, text_length, caret_position,
      has_caret, segment_count, out, 64);
  return moui_android_jni_new_string(env, out, 64);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeApply(
    JNIEnv *env, jclass cls, jlong handle, jint revision, jint raw_code,
    jint flags, jint text_length, jint caret_position, jint has_caret,
    jint selected_start, jint selected_end, jint segment_count) {
  (void)env;
  (void)cls;
  uint8_t out[64] = {0};
  return (jint)moui_android_ime_native_apply(
      (uint64_t)handle, revision, raw_code, flags, text_length,
      caret_position, has_caret, selected_start, selected_end, segment_count,
      out, 64);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeQuery(
    JNIEnv *env, jclass cls, jlong handle, jint revision, jint raw_code,
    jint requested_length, jint selection_start, jint selection_end,
    jint cursor_caps_mode) {
  (void)env;
  (void)cls;
  uint8_t out[64] = {0};
  return (jint)moui_android_ime_native_query(
      (uint64_t)handle, revision, raw_code, requested_length, selection_start,
      selection_end, cursor_caps_mode, out, 64);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeValidateRange(
    JNIEnv *env, jclass cls, jlong handle, jint start, jint end,
    jint preedit_length, jint buffer_length) {
  (void)env;
  (void)cls;
  uint8_t out[512] = {0};
  return (jint)moui_android_ime_native_validate_range(
      (uint64_t)handle, start, end, preedit_length, buffer_length, out, 512);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeRevision(
    JNIEnv *env, jclass cls, jlong handle) {
  (void)env;
  (void)cls;
  return (jint)moui_android_ime_native_revision((uint64_t)handle);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeActive(
    JNIEnv *env, jclass cls, jlong handle) {
  (void)env;
  (void)cls;
  return (jint)moui_android_ime_native_active((uint64_t)handle);
}

JNIEXPORT jstring JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeReason(
    JNIEnv *env, jclass cls, jlong handle) {
  (void)cls;
  uint8_t reason[512] = {0};
  (void)moui_android_ime_native_reason((uint64_t)handle, reason, 512);
  return moui_android_jni_new_string(env, reason, 512);
}

JNIEXPORT void JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeDispose(
    JNIEnv *env, jclass cls, jlong handle) {
  (void)env;
  (void)cls;
  moui_android_ime_native_dispose((uint64_t)handle);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeRetainedHandles(
    JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  return (jint)moui_android_ime_native_retained_handles();
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunInputConnectionBridge_nativeMoonbitAdapterProbe(
    JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  return (jint)moui_android_proof_ime_adapter_probe();
}

#else

typedef unsigned char moonbit_bytes_t;

#endif
