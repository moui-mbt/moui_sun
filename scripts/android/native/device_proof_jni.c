// Thin Android JNI wrappers for the managed-emulator device proof.
//
// The portable scene, checksum, and Android host bridge live in
// tests/android_proof and moui_sun/host/android/native/android_host.c. This
// translation unit only exposes those existing entry points to the proof
// Activity and decodes concrete android.text metrics for the report.

#include "moonbit.h"

#include <jni.h>
#include <math.h>
#include <pthread.h>
#include <stdint.h>
#include <string.h>

#if defined(__ANDROID__)

extern int32_t moui_android_proof_run_surface(uint64_t source_handle);
extern int32_t moui_android_proof_text_check(void);
extern uint64_t moui_android_proof_checksum(void);
extern uint64_t moui_android_proof_baseline(void);
extern int32_t moui_android_gles_probe_status(void);
extern int32_t moui_android_gles_run_proof(void);
extern uint64_t moui_android_gles_proof_checksum(void);
extern int32_t moui_android_gles_proof_non_clear(void);
extern int32_t moui_gles_probe(moonbit_bytes_t out, int32_t out_bytes);
extern moonbit_bytes_t moui_android_text_face_metrics(moonbit_bytes_t family_name,
                                                       double size,
                                                       int32_t weight,
                                                       int32_t style);
extern moonbit_bytes_t moui_android_text_measure_utf32(moonbit_bytes_t utf32,
                                                        moonbit_bytes_t font_spec);
extern int32_t moui_android_a11y_run(uint64_t view_handle);
extern moonbit_bytes_t moui_android_a11y_report(void);
extern int32_t moui_android_a11y_report_length(void);
extern void moui_android_a11y_set_jni_env(JNIEnv *env);
extern void moonbit_init(void);

static pthread_once_t g_moui_android_device_init_once = PTHREAD_ONCE_INIT;

static void moui_android_device_init(void) {
  moonbit_init();
}

static void moui_android_device_ensure_init(void) {
  pthread_once(&g_moui_android_device_init_once, moui_android_device_init);
}

static void moui_android_write_i32_le(uint8_t *bytes, size_t offset,
                                      int32_t value) {
  uint32_t bits = (uint32_t)value;
  bytes[offset] = (uint8_t)(bits & 0xffu);
  bytes[offset + 1] = (uint8_t)((bits >> 8) & 0xffu);
  bytes[offset + 2] = (uint8_t)((bits >> 16) & 0xffu);
  bytes[offset + 3] = (uint8_t)((bits >> 24) & 0xffu);
}

static int32_t moui_android_read_i32_le(const uint8_t *bytes,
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

static double moui_android_read_f64_le(const uint8_t *bytes, size_t offset) {
  uint64_t bits = 0;
  for (size_t index = 0; index < 8; index++) {
    bits |= ((uint64_t)bytes[offset + index]) << (index * 8);
  }
  double value = 0.0;
  memcpy(&value, &bits, sizeof(value));
  return value;
}

static int32_t moui_android_positive_finite(double value) {
  return isfinite(value) && value > 0.0;
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_DeviceProofActivity_runSurface(
    JNIEnv *env, jclass cls, jobject surface) {
  (void)env;
  (void)cls;
  if (surface == NULL) {
    return 2;
  }
  moui_android_device_ensure_init();
  return (jint)moui_android_proof_run_surface((uint64_t)(uintptr_t)surface);
}

JNIEXPORT jlong JNICALL
Java_com_moui_sun_proof_DeviceProofActivity_checksum(JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_device_ensure_init();
  return (jlong)moui_android_proof_checksum();
}

JNIEXPORT jlong JNICALL
Java_com_moui_sun_proof_DeviceProofActivity_baseline(JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_device_ensure_init();
  return (jlong)moui_android_proof_baseline();
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_DeviceProofActivity_textCheck(JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_device_ensure_init();
  return (jint)moui_android_proof_text_check();
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_DeviceProofActivity_accessibilityRun(
    JNIEnv *env, jclass cls, jobject view) {
  (void)cls;
  if (env == NULL || view == NULL) {
    return 2;
  }
  moui_android_device_ensure_init();
  moui_android_a11y_set_jni_env(env);
  return (jint)moui_android_a11y_run((uint64_t)(uintptr_t)view);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_DeviceProofActivity_accessibilityReportLength(
    JNIEnv *env, jclass cls) {
  (void)cls;
  moui_android_device_ensure_init();
  moui_android_a11y_set_jni_env(env);
  return (jint)moui_android_a11y_report_length();
}

JNIEXPORT jbyteArray JNICALL
Java_com_moui_sun_proof_DeviceProofActivity_accessibilityReportBytes(
    JNIEnv *env, jclass cls) {
  (void)cls;
  moui_android_device_ensure_init();
  moui_android_a11y_set_jni_env(env);
  if (env == NULL) {
    return NULL;
  }
  int32_t length = moui_android_a11y_report_length();
  moonbit_bytes_t report = moui_android_a11y_report();
  if (report == NULL || length <= 0 || length > 262144) {
    return NULL;
  }
  jsize bounded_length = (jsize)length;
  if ((int64_t)Moonbit_array_length(report) < (int64_t)bounded_length) {
    return NULL;
  }
  jbyteArray result = (*env)->NewByteArray(env, bounded_length);
  if (result == NULL || (*env)->ExceptionCheck(env)) {
    if (result != NULL) {
      (*env)->DeleteLocalRef(env, result);
    }
    if ((*env)->ExceptionCheck(env)) {
      (*env)->ExceptionClear(env);
    }
    return NULL;
  }
  const jbyte *bytes = (const jbyte *)report;
  (*env)->SetByteArrayRegion(env, result, 0, bounded_length, bytes);
  if ((*env)->ExceptionCheck(env)) {
    (*env)->ExceptionClear(env);
    (*env)->DeleteLocalRef(env, result);
    return NULL;
  }
  return result;
}

JNIEXPORT jdoubleArray JNICALL
Java_com_moui_sun_proof_DeviceProofActivity_textMetrics(
    JNIEnv *env, jclass cls) {
  (void)cls;
  moui_android_device_ensure_init();
  if (env == NULL) {
    return NULL;
  }

  static const char family[] = "sans-serif";
  static const uint8_t utf32[] = {
      0x41u, 0x00u, 0x00u, 0x00u,
      0x42u, 0x00u, 0x00u, 0x00u,
  };
  const int32_t family_length = (int32_t)(sizeof(family) - 1u);
  const int32_t font_spec_length = 24 + family_length;

  moonbit_bytes_t family_bytes = moonbit_make_bytes(family_length, 0);
  moonbit_bytes_t utf32_bytes = moonbit_make_bytes((int32_t)sizeof(utf32), 0);
  moonbit_bytes_t font_spec = moonbit_make_bytes(font_spec_length, 0);
  if (family_bytes == NULL || utf32_bytes == NULL || font_spec == NULL) {
    return NULL;
  }
  memcpy(family_bytes, family, (size_t)family_length);
  memcpy(utf32_bytes, utf32, sizeof(utf32));

  uint8_t *spec = (uint8_t *)font_spec;
  moui_android_write_i32_le(spec, 0, 1);
  moui_android_write_i32_le(spec, 4, 896);
  moui_android_write_i32_le(spec, 8, 400);
  moui_android_write_i32_le(spec, 12, 0);
  moui_android_write_i32_le(spec, 16, 1);
  moui_android_write_i32_le(spec, 20, family_length);
  memcpy(spec + 24, family, (size_t)family_length);

  moonbit_bytes_t face_payload =
      moui_android_text_face_metrics(family_bytes, 14.0, 400, 0);
  moonbit_bytes_t measure_payload =
      moui_android_text_measure_utf32(utf32_bytes, font_spec);
  if (face_payload == NULL || measure_payload == NULL) {
    return NULL;
  }

  const int64_t face_length = (int64_t)Moonbit_array_length(face_payload);
  const int64_t measure_length = (int64_t)Moonbit_array_length(measure_payload);
  if (face_length != 56 || measure_length < 24) {
    return NULL;
  }
  const uint8_t *face = (const uint8_t *)face_payload;
  const uint8_t *measure = (const uint8_t *)measure_payload;
  int32_t face_version = 0;
  int32_t count = 0;
  int32_t measure_version = 0;
  if (!moui_android_read_i32_le(face, 56, 0, &face_version) ||
      face_version != 1 ||
      !moui_android_read_i32_le(measure, (size_t)measure_length, 0, &count) ||
      !moui_android_read_i32_le(measure, (size_t)measure_length, 4,
                                &measure_version) ||
      measure_version != 1 || count != 2 ||
      measure_length != 24 + (int64_t)(count + 1) * 8) {
    return NULL;
  }

  const double ascent = moui_android_read_f64_le(face, 8);
  const double descent = moui_android_read_f64_le(face, 16);
  const double leading = moui_android_read_f64_le(face, 24);
  const double cap_height = moui_android_read_f64_le(face, 32);
  const double x_height = moui_android_read_f64_le(face, 40);
  const double line_height = moui_android_read_f64_le(measure, 8);
  const double baseline = moui_android_read_f64_le(measure, 16);
  const double first_caret = moui_android_read_f64_le(measure, 24);
  const double last_caret = moui_android_read_f64_le(measure, 24 + 2 * 8);
  const double width = last_caret - first_caret;

  if (!moui_android_positive_finite(width) ||
      !moui_android_positive_finite(ascent) ||
      !moui_android_positive_finite(descent) ||
      !moui_android_positive_finite(line_height) ||
      !isfinite(leading) || !isfinite(cap_height) || !isfinite(x_height) ||
      !isfinite(baseline) || leading < 0.0 || baseline < 0.0) {
    return NULL;
  }

  jdoubleArray result = (*env)->NewDoubleArray(env, 8);
  if (result == NULL || (*env)->ExceptionCheck(env)) {
    if (result != NULL) {
      (*env)->DeleteLocalRef(env, result);
    }
    if ((*env)->ExceptionCheck(env)) {
      (*env)->ExceptionClear(env);
    }
    return NULL;
  }
  jdouble values[8] = {
      (jdouble)width,
      (jdouble)ascent,
      (jdouble)descent,
      (jdouble)line_height,
      (jdouble)leading,
      (jdouble)cap_height,
      (jdouble)x_height,
      (jdouble)baseline,
  };
  (*env)->SetDoubleArrayRegion(env, result, 0, 8, values);
  if ((*env)->ExceptionCheck(env)) {
    (*env)->ExceptionClear(env);
    (*env)->DeleteLocalRef(env, result);
    return NULL;
  }
  return result;
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_GlesProofActivity_probeStatus(
    JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_device_ensure_init();
  return (jint)moui_android_gles_probe_status();
}

JNIEXPORT jbyteArray JNICALL
Java_com_moui_sun_proof_GlesProofActivity_driverInfo(
    JNIEnv *env, jclass cls) {
  (void)cls;
  if (env == NULL) {
    return NULL;
  }
  moui_android_device_ensure_init();
  const int32_t capacity = 768;
  moonbit_bytes_t raw = moonbit_make_bytes(capacity, 0);
  if (raw == NULL) {
    return NULL;
  }
  if (moui_gles_probe(raw, capacity) != 1) {
    return NULL;
  }
  const uint8_t *bytes = (const uint8_t *)raw;
  const uint8_t *terminator = memchr(bytes, 0, (size_t)capacity);
  size_t length = terminator == NULL
      ? (size_t)(capacity - 1)
      : (size_t)(terminator - bytes);
  if (length == 0) {
    return NULL;
  }
  jbyteArray result = (*env)->NewByteArray(env, (jsize)length);
  if (result == NULL || (*env)->ExceptionCheck(env)) {
    if (result != NULL) {
      (*env)->DeleteLocalRef(env, result);
    }
    if ((*env)->ExceptionCheck(env)) {
      (*env)->ExceptionClear(env);
    }
    return NULL;
  }
  (*env)->SetByteArrayRegion(env, result, 0, (jsize)length,
                             (const jbyte *)bytes);
  if ((*env)->ExceptionCheck(env)) {
    (*env)->ExceptionClear(env);
    (*env)->DeleteLocalRef(env, result);
    return NULL;
  }
  return result;
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_GlesProofActivity_runProof(
    JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_device_ensure_init();
  return (jint)moui_android_gles_run_proof();
}

JNIEXPORT jlong JNICALL
Java_com_moui_sun_proof_GlesProofActivity_checksum(
    JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_device_ensure_init();
  return (jlong)moui_android_gles_proof_checksum();
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_GlesProofActivity_nonClearPixels(
    JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_device_ensure_init();
  return (jint)moui_android_gles_proof_non_clear();
}

#else

typedef unsigned char moonbit_bytes_t;

#endif
