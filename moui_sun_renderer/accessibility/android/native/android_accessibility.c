// Android NDK shim for the bounded AccessibilityNodeProvider bridge.
//
// This file is compiled only for Android and linked into the managed-emulator
// proof library by scripts/android/build.sh. It exposes the MoonBit host seam,
// backs SunAccessibilityNodeProvider's field/action queries from the shared
// accessibility engine, and routes Android action codes only where a real
// AccessibilityNodeInfo action carries the canonical engine action. Unsupported
// actions fail closed through the engine and never mutate the portable tree.

#include "accessibility_engine.h"
#include "moonbit.h"

#include <jni.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#if defined(__ANDROID__)

#define MOUI_ANDROID_A11Y_PROVIDER_CLASS "com/moui/sun/proof/SunAccessibilityNodeProvider"
#define MOUI_ANDROID_A11Y_PROVIDER_DESCRIPTOR \
  "Lcom/moui/sun/proof/SunAccessibilityNodeProvider;"

#define MOUI_ANDROID_A11Y_CLEANUP_BOUNDARY \
  "android-emulator-runner-validates-launch-exit-status-and-terminates-uninstalls-proof-apk"

typedef struct MouiAndroidAccessibilityBridge {
  struct MouiAndroidAccessibilityBridge *next;
  MouiA11yEngine *engine;
  jobject host_view;
  jobject provider;
  uint64_t view_token;
  int32_t announcement_attempts;
  int32_t focus_attempts;
  char reason[512];
} MouiAndroidAccessibilityBridge;

static JNIEnv *g_moui_android_jni_env = NULL;
static MouiAndroidAccessibilityBridge *g_moui_android_bridges = NULL;

static MouiAndroidAccessibilityBridge *bridge_from_handle(uint64_t handle) {
  MouiAndroidAccessibilityBridge *bridge =
      (MouiAndroidAccessibilityBridge *)(uintptr_t)handle;
  for (MouiAndroidAccessibilityBridge *cursor = g_moui_android_bridges;
       cursor != NULL; cursor = cursor->next) {
    if (cursor == bridge) {
      return cursor;
    }
  }
  return NULL;
}

static void unlink_bridge(MouiAndroidAccessibilityBridge *bridge) {
  MouiAndroidAccessibilityBridge **cursor = &g_moui_android_bridges;
  while (*cursor != NULL) {
    if (*cursor == bridge) {
      *cursor = bridge->next;
      bridge->next = NULL;
      return;
    }
    cursor = &(*cursor)->next;
  }
}

static void set_bridge_reason(MouiAndroidAccessibilityBridge *bridge,
                              const char *reason) {
  if (bridge == NULL) {
    return;
  }
  size_t length = strlen(reason);
  if (length > sizeof(bridge->reason) - 1) {
    length = sizeof(bridge->reason) - 1;
  }
  memcpy(bridge->reason, reason, length);
  bridge->reason[length] = '\0';
}

static void write_reason(uint8_t *out, int32_t out_bytes, const char *message) {
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  size_t length = strlen(message);
  if ((int32_t)length > out_bytes - 1) {
    length = (size_t)(out_bytes - 1);
  }
  memcpy(out, message, length);
  out[length] = 0;
}

static void clear_jni_exception(JNIEnv *env) {
  if (env != NULL && (*env)->ExceptionCheck(env)) {
    (*env)->ExceptionClear(env);
  }
}

static jbyteArray jbyte_array_from_bytes(JNIEnv *env, const uint8_t *bytes,
                                          int32_t length) {
  if (env == NULL || bytes == NULL || length < 0) {
    return NULL;
  }
  jbyteArray array = (*env)->NewByteArray(env, (jsize)length);
  if (array == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    return NULL;
  }
  if (length > 0) {
    (*env)->SetByteArrayRegion(env, array, 0, (jsize)length,
                               (const jbyte *)bytes);
    if ((*env)->ExceptionCheck(env)) {
      clear_jni_exception(env);
      (*env)->DeleteLocalRef(env, array);
      return NULL;
    }
  }
  return array;
}

static jstring jstring_from_utf8_bytes(JNIEnv *env, const uint8_t *bytes,
                                        int32_t length) {
  if (env == NULL || bytes == NULL || length < 0) {
    return NULL;
  }
  jbyteArray raw = jbyte_array_from_bytes(env, bytes, length);
  if (raw == NULL) {
    return NULL;
  }
  jclass string_class = (*env)->FindClass(env, "java/lang/String");
  if (string_class == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    (*env)->DeleteLocalRef(env, raw);
    return NULL;
  }
  jmethodID constructor = (*env)->GetMethodID(
      env, string_class, "<init>", "([BLjava/lang/String;)V");
  if (constructor == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    (*env)->DeleteLocalRef(env, raw);
    (*env)->DeleteLocalRef(env, string_class);
    return NULL;
  }
  jstring charset = (*env)->NewStringUTF(env, "UTF-8");
  if (charset == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    (*env)->DeleteLocalRef(env, raw);
    (*env)->DeleteLocalRef(env, string_class);
    return NULL;
  }
  jobject result = (*env)->NewObject(env, string_class, constructor, raw,
                                     charset);
  clear_jni_exception(env);
  (*env)->DeleteLocalRef(env, raw);
  (*env)->DeleteLocalRef(env, charset);
  (*env)->DeleteLocalRef(env, string_class);
  return (jstring)result;
}

static int32_t jbyte_array_to_utf8(JNIEnv *env, jbyteArray array,
                                   uint8_t **bytes_out,
                                   int32_t *length_out) {
  if (env == NULL || array == NULL || bytes_out == NULL ||
      length_out == NULL) {
    return 0;
  }
  jsize length = (*env)->GetArrayLength(env, array);
  if (length < 0 || length > MOUI_A11Y_MAX_VALUE_BYTES) {
    return 0;
  }
  uint8_t *bytes = (uint8_t *)malloc((size_t)length + 1u);
  if (bytes == NULL) {
    return 0;
  }
  if (length > 0) {
    (*env)->GetByteArrayRegion(env, array, 0, length, (jbyte *)bytes);
    if ((*env)->ExceptionCheck(env)) {
      clear_jni_exception(env);
      free(bytes);
      return 0;
    }
  }
  bytes[length] = 0;
  *bytes_out = bytes;
  *length_out = (int32_t)length;
  return 1;
}

static uint8_t *jstring_to_utf8(JNIEnv *env, jstring value,
                                int32_t *length_out) {
  if (env == NULL || value == NULL || length_out == NULL) {
    return NULL;
  }
  jclass string_class = (*env)->FindClass(env, "java/lang/String");
  if (string_class == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    return NULL;
  }
  jmethodID get_bytes =
      (*env)->GetMethodID(env, string_class, "getBytes",
                          "(Ljava/lang/String;)[B");
  if (get_bytes == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    (*env)->DeleteLocalRef(env, string_class);
    return NULL;
  }
  jstring charset = (*env)->NewStringUTF(env, "UTF-8");
  if (charset == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    (*env)->DeleteLocalRef(env, string_class);
    return NULL;
  }
  jbyteArray encoded =
      (jbyteArray)(*env)->CallObjectMethod(env, value, get_bytes, charset);
  clear_jni_exception(env);
  (*env)->DeleteLocalRef(env, charset);
  (*env)->DeleteLocalRef(env, string_class);
  if (encoded == NULL) {
    return NULL;
  }
  uint8_t *bytes = NULL;
  int32_t length = 0;
  int32_t ok = jbyte_array_to_utf8(env, encoded, &bytes, &length);
  (*env)->DeleteLocalRef(env, encoded);
  if (!ok) {
    return NULL;
  }
  *length_out = length;
  return bytes;
}

static MouiA11yEngine *engine_from_handle(jlong handle) {
  return (MouiA11yEngine *)(uintptr_t)handle;
}

static const MouiA11yNodeView *node_from_index(MouiA11yEngine *engine,
                                               jint index) {
  if (engine == NULL || index < 0 ||
      index >= moui_a11y_core_live_node_count(engine)) {
    return NULL;
  }
  return moui_a11y_core_live_node(engine, index);
}

static int32_t field_bytes(const MouiA11yNodeView *node, int32_t field,
                           const uint8_t **bytes, int32_t *length) {
  if (node == NULL || bytes == NULL || length == NULL) {
    return 0;
  }
  switch (field) {
    case 0:
      *bytes = node->id;
      *length = node->id_len;
      return 1;
    case 1: {
      const char *role = moui_a11y_core_android_role(node->role);
      *bytes = (const uint8_t *)role;
      *length = (int32_t)strlen(role);
      return 1;
    }
    case 2:
      *bytes = node->label;
      *length = node->label_len;
      return 1;
    case 3:
      *bytes = node->description;
      *length = node->description_len;
      return 1;
    case 4:
      *bytes = node->value;
      *length = node->value_len;
      return 1;
    default:
      return 0;
  }
}

static int32_t field_int(const MouiA11yNodeView *node, int32_t field) {
  if (node == NULL) {
    return -1;
  }
  switch (field) {
    case 0:
      return node->role;
    case 1:
      return node->state_flags;
    case 2:
      return node->checked;
    case 3:
      return node->expanded;
    case 4:
      return node->action_mask;
    case 5:
      return node->parent_index;
    case 6:
      return node->child_count;
    default:
      return -1;
  }
}

static double field_double(const MouiA11yNodeView *node, int32_t field) {
  if (node == NULL) {
    return 0.0;
  }
  switch (field) {
    case 0:
      return node->x;
    case 1:
      return node->y;
    case 2:
      return node->width;
    case 3:
      return node->height;
    default:
      return 0.0;
  }
}

static jint perform_engine_action(JNIEnv *env, MouiA11yEngine *engine,
                                  jint revision, jint node_index,
                                  jint android_action_code, jstring value) {
  const MouiA11yNodeView *node = node_from_index(engine, node_index);
  if (node == NULL) {
    return MOUI_A11Y_INVALID_NODE;
  }
  int32_t canonical_action =
      moui_a11y_core_android_action_for_code(android_action_code);
  uint8_t *value_bytes = NULL;
  int32_t value_len = 0;
  int32_t has_value = 0;
  if (android_action_code == MOUI_A11Y_ANDROID_ACTION_SET_TEXT &&
      value != NULL) {
    value_bytes = jstring_to_utf8(env, value, &value_len);
    if (value_bytes != NULL) {
      has_value = 1;
    }
  }
  int32_t status = moui_a11y_core_enqueue_action(
      engine, revision, node->id, node->id_len, canonical_action, value_bytes,
      value_len, has_value);
  free(value_bytes);
  return status;
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeLiveRevision(
    JNIEnv *env, jclass cls, jlong engine_handle) {
  (void)env;
  (void)cls;
  return (jint)moui_a11y_core_live_revision(engine_from_handle(engine_handle));
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeNodeCount(
    JNIEnv *env, jclass cls, jlong engine_handle) {
  (void)env;
  (void)cls;
  return (jint)moui_a11y_core_live_node_count(engine_from_handle(engine_handle));
}

JNIEXPORT jbyteArray JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeNodeBytes(
    JNIEnv *env, jclass cls, jlong engine_handle, jint index, jint field) {
  (void)cls;
  const MouiA11yNodeView *node =
      node_from_index(engine_from_handle(engine_handle), index);
  const uint8_t *bytes = NULL;
  int32_t length = 0;
  if (!field_bytes(node, field, &bytes, &length)) {
    return NULL;
  }
  return jbyte_array_from_bytes(env, bytes, length);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeNodeInt(
    JNIEnv *env, jclass cls, jlong engine_handle, jint index, jint field) {
  (void)env;
  (void)cls;
  return (jint)field_int(node_from_index(engine_from_handle(engine_handle),
                                         index),
                         field);
}

JNIEXPORT jdouble JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeNodeDouble(
    JNIEnv *env, jclass cls, jlong engine_handle, jint index, jint field) {
  (void)env;
  (void)cls;
  return (jdouble)field_double(node_from_index(engine_from_handle(engine_handle),
                                               index),
                               field);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeNodeChild(
    JNIEnv *env, jclass cls, jlong engine_handle, jint index, jint slot) {
  (void)env;
  (void)cls;
  const MouiA11yNodeView *node =
      node_from_index(engine_from_handle(engine_handle), index);
  if (node == NULL || slot < 0 || slot >= node->child_count) {
    return -1;
  }
  return (jint)node->child_indices[slot];
}

JNIEXPORT jintArray JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeNodeActionCodes(
    JNIEnv *env, jclass cls, jlong engine_handle, jint index) {
  (void)cls;
  const MouiA11yNodeView *node =
      node_from_index(engine_from_handle(engine_handle), index);
  if (node == NULL || env == NULL) {
    return NULL;
  }
  jint codes[MOUI_A11Y_ACTION_COUNT];
  jsize count = 0;
  for (int32_t action = 0; action < MOUI_A11Y_ACTION_COUNT; action++) {
    if ((node->action_mask & (1 << action)) == 0) {
      continue;
    }
    int32_t code = moui_a11y_core_android_action_code(action);
    if (code != 0) {
      codes[count++] = (jint)code;
    }
  }
  jintArray result = (*env)->NewIntArray(env, count);
  if (result == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    return NULL;
  }
  if (count > 0) {
    (*env)->SetIntArrayRegion(env, result, 0, count, codes);
    if ((*env)->ExceptionCheck(env)) {
      clear_jni_exception(env);
      (*env)->DeleteLocalRef(env, result);
      return NULL;
    }
  }
  return result;
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativePerformAction(
    JNIEnv *env, jclass cls, jlong engine_handle, jint revision, jint index,
    jint android_action_code, jstring value) {
  (void)cls;
  return perform_engine_action(env, engine_from_handle(engine_handle), revision,
                               index, android_action_code, value);
}

JNIEXPORT jbyteArray JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeEngineReason(
    JNIEnv *env, jclass cls, jlong engine_handle) {
  (void)cls;
  const char *reason = moui_a11y_core_reason(engine_from_handle(engine_handle));
  if (reason == NULL) {
    reason = "";
  }
  return jbyte_array_from_bytes(env, (const uint8_t *)reason,
                                (int32_t)strlen(reason));
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeActionRequestCount(
    JNIEnv *env, jclass cls, jlong engine_handle) {
  (void)env;
  (void)cls;
  return (jint)moui_a11y_core_action_request_count(
      engine_from_handle(engine_handle));
}

JNIEXPORT jbyteArray JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeActionRequestNodeId(
    JNIEnv *env, jclass cls, jlong engine_handle, jint queue_index) {
  (void)cls;
  int32_t revision = 0;
  const uint8_t *node_id = NULL;
  int32_t node_id_len = 0;
  int32_t action = 0;
  const uint8_t *value = NULL;
  int32_t value_len = 0;
  int32_t has_value = 0;
  int32_t found = moui_a11y_core_action_request_at(
      engine_from_handle(engine_handle), queue_index, &revision, &node_id,
      &node_id_len, &action, &value, &value_len, &has_value);
  if (!found || node_id == NULL) {
    return NULL;
  }
  return jbyte_array_from_bytes(env, node_id, node_id_len);
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeActionRequestRevision(
    JNIEnv *env, jclass cls, jlong engine_handle, jint queue_index) {
  (void)env;
  (void)cls;
  int32_t revision = -1;
  const uint8_t *node_id = NULL;
  int32_t node_id_len = 0;
  int32_t action = 0;
  const uint8_t *value = NULL;
  int32_t value_len = 0;
  int32_t has_value = 0;
  if (!moui_a11y_core_action_request_at(engine_from_handle(engine_handle),
                                        queue_index, &revision, &node_id,
                                        &node_id_len, &action, &value,
                                        &value_len, &has_value)) {
    return -1;
  }
  return (jint)revision;
}

JNIEXPORT jint JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeActionRequestAction(
    JNIEnv *env, jclass cls, jlong engine_handle, jint queue_index) {
  (void)env;
  (void)cls;
  int32_t revision = 0;
  const uint8_t *node_id = NULL;
  int32_t node_id_len = 0;
  int32_t action = -1;
  const uint8_t *value = NULL;
  int32_t value_len = 0;
  int32_t has_value = 0;
  if (!moui_a11y_core_action_request_at(engine_from_handle(engine_handle),
                                        queue_index, &revision, &node_id,
                                        &node_id_len, &action, &value,
                                        &value_len, &has_value)) {
    return -1;
  }
  return (jint)action;
}

JNIEXPORT jbyteArray JNICALL
Java_com_moui_sun_proof_SunAccessibilityNodeProvider_nativeActionRequestValue(
    JNIEnv *env, jclass cls, jlong engine_handle, jint queue_index) {
  (void)cls;
  int32_t revision = 0;
  const uint8_t *node_id = NULL;
  int32_t node_id_len = 0;
  int32_t action = 0;
  const uint8_t *value = NULL;
  int32_t value_len = 0;
  int32_t has_value = 0;
  int32_t found = moui_a11y_core_action_request_at(
      engine_from_handle(engine_handle), queue_index, &revision, &node_id,
      &node_id_len, &action, &value, &value_len, &has_value);
  if (!found || !has_value || value == NULL) {
    return NULL;
  }
  return jbyte_array_from_bytes(env, value, value_len);
}

static jboolean provider_is_real(JNIEnv *env, jobject provider) {
  if (env == NULL || provider == NULL) {
    return JNI_FALSE;
  }
  jclass provider_class = (*env)->FindClass(
      env, "android/view/accessibility/AccessibilityNodeProvider");
  if (provider_class == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    return JNI_FALSE;
  }
  jboolean result = (*env)->IsInstanceOf(env, provider, provider_class);
  (*env)->DeleteLocalRef(env, provider_class);
  return result;
}

static int32_t bridge_view_matches(JNIEnv *env, MouiAndroidAccessibilityBridge *bridge,
                                   uint64_t view_handle) {
  if (env == NULL || bridge == NULL || bridge->host_view == NULL ||
      view_handle == 0) {
    return 0;
  }
  jobject view = (jobject)(uintptr_t)view_handle;
  return (*env)->IsSameObject(env, bridge->host_view, view) ? 1 : 0;
}

MOONBIT_FFI_EXPORT
void moui_android_a11y_set_jni_env(JNIEnv *env) {
  g_moui_android_jni_env = env;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_a11y_native_probe(uint8_t *out, int32_t out_bytes) {
  JNIEnv *env = g_moui_android_jni_env;
  if (env == NULL) {
    write_reason(out, out_bytes,
                 "runtime unavailable: Android provider probe requires a "
                 "JNI environment");
    return 2;
  }
  jclass provider_class = (*env)->FindClass(
      env, "android/view/accessibility/AccessibilityNodeProvider");
  jclass node_info_class = (*env)->FindClass(
      env, "android/view/accessibility/AccessibilityNodeInfo");
  jclass view_class = (*env)->FindClass(env, "android/view/View");
  if (provider_class == NULL || node_info_class == NULL || view_class == NULL ||
      (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    if (provider_class != NULL) {
      (*env)->DeleteLocalRef(env, provider_class);
    }
    if (node_info_class != NULL) {
      (*env)->DeleteLocalRef(env, node_info_class);
    }
    if (view_class != NULL) {
      (*env)->DeleteLocalRef(env, view_class);
    }
    write_reason(out, out_bytes,
                 "runtime unavailable: Android AccessibilityNodeProvider, "
                 "AccessibilityNodeInfo, or View classes are not present");
    return 2;
  }
  (*env)->DeleteLocalRef(env, provider_class);
  (*env)->DeleteLocalRef(env, node_info_class);
  (*env)->DeleteLocalRef(env, view_class);
  write_reason(out, out_bytes,
               "AccessibilityNodeProvider and AccessibilityNodeInfo runtime "
               "classes available; bounded in-process provider only, no "
               "AccessibilityService, TalkBack, inspector, screen reader, or "
               "physical-device observation");
  return 1;
}

MOONBIT_FFI_EXPORT
uint64_t moui_android_a11y_native_create(uint64_t engine_handle) {
  MouiA11yEngine *engine = (MouiA11yEngine *)(uintptr_t)engine_handle;
  if (engine == NULL) {
    return 0;
  }
  MouiAndroidAccessibilityBridge *bridge =
      (MouiAndroidAccessibilityBridge *)calloc(1, sizeof(*bridge));
  if (bridge == NULL) {
    return 0;
  }
  bridge->engine = engine;
  bridge->next = g_moui_android_bridges;
  g_moui_android_bridges = bridge;
  set_bridge_reason(bridge, "Android accessibility provider bridge ready");
  return (uint64_t)(uintptr_t)bridge;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_a11y_native_publish(uint64_t handle) {
  MouiAndroidAccessibilityBridge *bridge = bridge_from_handle(handle);
  if (bridge == NULL || bridge->engine == NULL) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  int32_t revision = moui_a11y_core_live_revision(bridge->engine);
  int32_t node_count = moui_a11y_core_live_node_count(bridge->engine);
  if (revision <= 0 || node_count <= 0) {
    set_bridge_reason(bridge,
                      "shared engine has no live accessibility provider nodes");
    return MOUI_A11Y_HOST_REJECTED;
  }
  set_bridge_reason(bridge, "provider snapshot published from shared engine");
  return MOUI_A11Y_OK;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_a11y_native_attach_view(uint64_t handle,
                                             uint64_t view_handle) {
  JNIEnv *env = g_moui_android_jni_env;
  MouiAndroidAccessibilityBridge *bridge = bridge_from_handle(handle);
  if (env == NULL || bridge == NULL || view_handle == 0) {
    if (bridge != NULL) {
      set_bridge_reason(bridge, "Android JNI environment or View token invalid");
    }
    return MOUI_A11Y_HOST_REJECTED;
  }
  if (bridge->provider != NULL) {
    set_bridge_reason(bridge, "provider bridge is already attached to a View");
    return MOUI_A11Y_HOST_REJECTED;
  }
  jobject view = (jobject)(uintptr_t)view_handle;
  jclass view_class = (*env)->FindClass(env, "android/view/View");
  if (view_class == NULL || (*env)->ExceptionCheck(env) ||
      !(*env)->IsInstanceOf(env, view, view_class)) {
    clear_jni_exception(env);
    if (view_class != NULL) {
      (*env)->DeleteLocalRef(env, view_class);
    }
    set_bridge_reason(bridge, "attach handle is not an android.view.View");
    return MOUI_A11Y_HOST_REJECTED;
  }
  jmethodID attached_method =
      (*env)->GetMethodID(env, view_class, "isAttachedToWindow", "()Z");
  if (attached_method == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    (*env)->DeleteLocalRef(env, view_class);
    set_bridge_reason(bridge, "View attachment query could not be resolved");
    return MOUI_A11Y_HOST_REJECTED;
  }
  jboolean attached =
      (*env)->CallBooleanMethod(env, view, attached_method);
  if ((*env)->ExceptionCheck(env) || !attached) {
    clear_jni_exception(env);
    (*env)->DeleteLocalRef(env, view_class);
    set_bridge_reason(bridge,
                      "host View is not attached to a window at provider attach");
    return MOUI_A11Y_HOST_REJECTED;
  }
  (*env)->DeleteLocalRef(env, view_class);

  jclass provider_class = (*env)->FindClass(env, MOUI_ANDROID_A11Y_PROVIDER_CLASS);
  if (provider_class == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    set_bridge_reason(bridge, "Sun AccessibilityNodeProvider Java class missing");
    return MOUI_A11Y_HOST_REJECTED;
  }
  jmethodID attach_method = (*env)->GetStaticMethodID(
      env, provider_class, "attachTo",
      "(Landroid/view/View;J)Lcom/moui/sun/proof/SunAccessibilityNodeProvider;");
  if (attach_method == NULL || (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    (*env)->DeleteLocalRef(env, provider_class);
    set_bridge_reason(bridge, "provider attachTo method could not be resolved");
    return MOUI_A11Y_HOST_REJECTED;
  }
  jobject provider = (*env)->CallStaticObjectMethod(
      env, provider_class, attach_method, view,
      (jlong)(uintptr_t)bridge->engine);
  clear_jni_exception(env);
  (*env)->DeleteLocalRef(env, provider_class);
  if (provider == NULL || !provider_is_real(env, provider)) {
    set_bridge_reason(bridge,
                      "provider attachTo returned no real "
                      "AccessibilityNodeProvider");
    return MOUI_A11Y_HOST_REJECTED;
  }

  jclass actual_view_class = (*env)->GetObjectClass(env, view);
  jmethodID get_provider_method =
      (*env)->GetMethodID(env, actual_view_class,
                          "getAccessibilityNodeProvider",
                          "()Landroid/view/accessibility/AccessibilityNodeProvider;");
  jobject retrieved = NULL;
  if (get_provider_method != NULL &&
      !(*env)->ExceptionCheck(env)) {
    retrieved = (*env)->CallObjectMethod(env, view, get_provider_method);
    clear_jni_exception(env);
  } else {
    clear_jni_exception(env);
  }
  (*env)->DeleteLocalRef(env, actual_view_class);
  int32_t retrieved_matches =
      retrieved != NULL && (*env)->IsSameObject(env, retrieved, provider);
  if (retrieved != NULL) {
    (*env)->DeleteLocalRef(env, retrieved);
  }
  if (!retrieved_matches) {
    set_bridge_reason(
        bridge,
        "View.getAccessibilityNodeProvider did not retrieve the attached "
        "provider");
    return MOUI_A11Y_HOST_REJECTED;
  }

  bridge->host_view = (*env)->NewGlobalRef(env, view);
  bridge->provider = (*env)->NewGlobalRef(env, provider);
  bridge->view_token = view_handle;
  if (bridge->host_view == NULL || bridge->provider == NULL ||
      (*env)->ExceptionCheck(env)) {
    clear_jni_exception(env);
    if (bridge->host_view != NULL) {
      (*env)->DeleteGlobalRef(env, bridge->host_view);
      bridge->host_view = NULL;
    }
    if (bridge->provider != NULL) {
      (*env)->DeleteGlobalRef(env, bridge->provider);
      bridge->provider = NULL;
    }
    set_bridge_reason(bridge,
                      "could not retain host View/provider global references");
    return MOUI_A11Y_HOST_REJECTED;
  }
  set_bridge_reason(
      bridge,
      "provider attached through real View.AccessibilityDelegate");
  return MOUI_A11Y_OK;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_a11y_native_announce(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len,
    int32_t has_node, const uint8_t *message, int32_t message_len,
    int32_t priority) {
  JNIEnv *env = g_moui_android_jni_env;
  MouiAndroidAccessibilityBridge *bridge = bridge_from_handle(handle);
  if (env == NULL || bridge == NULL || bridge->provider == NULL ||
      message == NULL || message_len <= 0) {
    if (bridge != NULL) {
      set_bridge_reason(bridge, "announcement route unavailable or invalid");
    }
    return MOUI_A11Y_HOST_REJECTED;
  }
  jstring message_string =
      jstring_from_utf8_bytes(env, message, message_len);
  if (message_string == NULL) {
    set_bridge_reason(bridge, "announcement message could not be encoded");
    return MOUI_A11Y_HOST_REJECTED;
  }
  jstring node_string = NULL;
  if (has_node != 0 && node_id != NULL && node_id_len > 0) {
    node_string = jstring_from_utf8_bytes(env, node_id, node_id_len);
    if (node_string == NULL) {
      (*env)->DeleteLocalRef(env, message_string);
      set_bridge_reason(bridge, "announcement node id could not be encoded");
      return MOUI_A11Y_HOST_REJECTED;
    }
  }
  jclass provider_class = (*env)->GetObjectClass(env, bridge->provider);
  jmethodID announce_method = (*env)->GetMethodID(
      env, provider_class, "announceAttempt",
      "(Ljava/lang/String;Ljava/lang/String;I)Z");
  jboolean attempted = JNI_FALSE;
  if (announce_method != NULL && !(*env)->ExceptionCheck(env)) {
    attempted = (*env)->CallBooleanMethod(
        env, bridge->provider, announce_method, message_string, node_string,
        (jint)priority);
  }
  clear_jni_exception(env);
  (*env)->DeleteLocalRef(env, provider_class);
  (*env)->DeleteLocalRef(env, message_string);
  if (node_string != NULL) {
    (*env)->DeleteLocalRef(env, node_string);
  }
  if (!attempted) {
    set_bridge_reason(bridge,
                      "View.announceForAccessibility attempt was rejected");
    return MOUI_A11Y_HOST_REJECTED;
  }
  bridge->announcement_attempts += 1;
  set_bridge_reason(bridge,
                    "announcement attempt posted; delivery is not observed");
  return MOUI_A11Y_OK;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_a11y_native_focus(uint64_t handle, int32_t revision,
                                       const uint8_t *node_id,
                                       int32_t node_id_len) {
  JNIEnv *env = g_moui_android_jni_env;
  MouiAndroidAccessibilityBridge *bridge = bridge_from_handle(handle);
  if (env == NULL || bridge == NULL || bridge->provider == NULL ||
      bridge->engine == NULL || node_id == NULL || node_id_len <= 0) {
    if (bridge != NULL) {
      set_bridge_reason(bridge, "focus event route unavailable or invalid");
    }
    return MOUI_A11Y_HOST_REJECTED;
  }
  int32_t node_index = moui_a11y_core_lookup_node(
      bridge->engine, node_id, node_id_len);
  if (node_index < 0) {
    set_bridge_reason(bridge, "focus node does not exist in shared engine");
    return MOUI_A11Y_HOST_REJECTED;
  }
  jclass provider_class = (*env)->GetObjectClass(env, bridge->provider);
  jmethodID focus_method = (*env)->GetMethodID(
      env, provider_class, "requestAccessibilityFocusAttempt", "(I)Z");
  jboolean attempted = JNI_FALSE;
  if (focus_method != NULL && !(*env)->ExceptionCheck(env)) {
    attempted = (*env)->CallBooleanMethod(
        env, bridge->provider, focus_method, (jint)(node_index + 1));
  }
  clear_jni_exception(env);
  (*env)->DeleteLocalRef(env, provider_class);
  if (!attempted) {
    set_bridge_reason(bridge,
                      "View accessibility focus event attempt was rejected");
    return MOUI_A11Y_HOST_REJECTED;
  }
  bridge->focus_attempts += 1;
  set_bridge_reason(
      bridge,
      "accessibility focus event attempted; delivery is not observed");
  return MOUI_A11Y_OK;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_a11y_native_reason(uint64_t handle, uint8_t *out,
                                        int32_t out_bytes) {
  MouiAndroidAccessibilityBridge *bridge = bridge_from_handle(handle);
  if (bridge == NULL) {
    write_reason(out, out_bytes,
                 "Android accessibility provider bridge is not registered");
    return 0;
  }
  write_reason(out, out_bytes, bridge->reason);
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_a11y_native_observe(uint64_t handle,
                                         uint64_t view_handle, uint8_t *out,
                                         int32_t out_bytes) {
  JNIEnv *env = g_moui_android_jni_env;
  MouiAndroidAccessibilityBridge *bridge = bridge_from_handle(handle);
  if (env == NULL || bridge == NULL || bridge->provider == NULL ||
      out == NULL || out_bytes <= 1) {
    write_reason(out, out_bytes,
                 "runtime unavailable: Android AccessibilityNodeProvider "
                 "bridge is not attached");
    return 2;
  }
  if (!bridge_view_matches(env, bridge, view_handle)) {
    write_reason(out, out_bytes,
                 "Android provider observation failed: attached View token "
                 "does not match the host View");
    return 3;
  }
  jclass provider_class = (*env)->GetObjectClass(env, bridge->provider);
  jmethodID observe_method = (*env)->GetMethodID(
      env, provider_class, "observeInProcessBytes", "()[B");
  jbyteArray observation = NULL;
  if (observe_method != NULL && !(*env)->ExceptionCheck(env)) {
    observation = (jbyteArray)(*env)->CallObjectMethod(
        env, bridge->provider, observe_method);
  }
  clear_jni_exception(env);
  (*env)->DeleteLocalRef(env, provider_class);
  if (observation == NULL) {
    write_reason(out, out_bytes,
                 "Android provider observation failed: no in-process report "
                 "was produced");
    return 3;
  }
  jsize length = (*env)->GetArrayLength(env, observation);
  if (length <= 0 || length > out_bytes - 1) {
    write_reason(out, out_bytes,
                 "Android provider observation failed: report exceeded the "
                 "bounded host buffer");
    (*env)->DeleteLocalRef(env, observation);
    return 3;
  }
  (*env)->GetByteArrayRegion(env, observation, 0, length, (jbyte *)out);
  clear_jni_exception(env);
  (*env)->DeleteLocalRef(env, observation);
  out[length] = 0;
  static const char expected_prefix[] =
      "{\"allExpectationsMet\":true,\"errors\":";
  if (length < (jsize)strlen(expected_prefix) ||
      memcmp(out, expected_prefix, strlen(expected_prefix)) != 0) {
    return 1;
  }
  set_bridge_reason(bridge, "bounded in-process provider observation complete");
  return 0;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_a11y_native_cleanup_state(uint64_t handle,
                                               uint64_t view_handle,
                                               uint8_t *out,
                                               int32_t out_bytes) {
  JNIEnv *env = g_moui_android_jni_env;
  MouiAndroidAccessibilityBridge *bridge = bridge_from_handle(handle);
  if (env == NULL || bridge == NULL || out == NULL || out_bytes <= 0) {
    write_reason(out, out_bytes,
                 "Android provider cleanup state unavailable: bridge or JNI "
                 "environment is not registered");
    return 2;
  }
  int32_t view_matches = bridge_view_matches(env, bridge, view_handle);
  int32_t detached = 0;
  if (view_matches && bridge->provider != NULL) {
    jclass provider_class = (*env)->GetObjectClass(env, bridge->provider);
    jmethodID cleanup_method =
        (*env)->GetMethodID(env, provider_class, "cleanup", "()I");
    jint cleanup_status = -1;
    if (cleanup_method != NULL && !(*env)->ExceptionCheck(env)) {
      cleanup_status = (*env)->CallIntMethod(env, bridge->provider,
                                             cleanup_method);
    }
    clear_jni_exception(env);
    (*env)->DeleteLocalRef(env, provider_class);
    detached = cleanup_status == 0 ? 1 : 0;
  }
  int32_t bridge_disposed = bridge != NULL ? 1 : 0;
  int32_t retained_bridge = detached ? 0 : 1;
  int32_t retained_elements = 0;
  int32_t retained_runtime = retained_bridge + retained_elements;
  int32_t container_elements_after_dispose = detached ? 0 : 1;
  int32_t registry_removed = 1;

  if (bridge->host_view != NULL) {
    (*env)->DeleteGlobalRef(env, bridge->host_view);
    bridge->host_view = NULL;
  }
  if (bridge->provider != NULL) {
    (*env)->DeleteGlobalRef(env, bridge->provider);
    bridge->provider = NULL;
  }
  unlink_bridge(bridge);
  free(bridge);

  const char *leaked = "false";
  int written = snprintf(
      (char *)out, (size_t)out_bytes,
      "{\"bridgeDisposed\":%s,\"containerDetached\":%s,"
      "\"containerElementCountAfterDispose\":%d,"
      "\"leakedProcessesObserved\":%s,"
      "\"processCleanupBoundary\":\"%s\","
      "\"registryRemoved\":%s,"
      "\"retainedBridgeObjectCount\":%d,"
      "\"retainedElementObjectCount\":%d,"
      "\"retainedRuntimeObjectCount\":%d,"
      "\"spawnedProcessCount\":0}",
      bridge_disposed ? "true" : "false", detached ? "true" : "false",
      container_elements_after_dispose, leaked, MOUI_ANDROID_A11Y_CLEANUP_BOUNDARY,
      registry_removed ? "true" : "false", retained_bridge,
      retained_elements, retained_runtime);
  if (written < 0 || written >= out_bytes) {
    return 2;
  }
  return detached ? 0 : 1;
}

MOONBIT_FFI_EXPORT
void moui_android_a11y_native_dispose(uint64_t handle) {
  MouiAndroidAccessibilityBridge *bridge = bridge_from_handle(handle);
  if (bridge == NULL) {
    return;
  }
  JNIEnv *env = g_moui_android_jni_env;
  if (env != NULL && bridge->provider != NULL) {
    jclass provider_class = (*env)->GetObjectClass(env, bridge->provider);
    jmethodID cleanup_method =
        (*env)->GetMethodID(env, provider_class, "cleanup", "()I");
    if (cleanup_method != NULL && !(*env)->ExceptionCheck(env)) {
      (void)(*env)->CallIntMethod(env, bridge->provider, cleanup_method);
    }
    clear_jni_exception(env);
    (*env)->DeleteLocalRef(env, provider_class);
  }
  if (env != NULL) {
    if (bridge->host_view != NULL) {
      (*env)->DeleteGlobalRef(env, bridge->host_view);
    }
    if (bridge->provider != NULL) {
      (*env)->DeleteGlobalRef(env, bridge->provider);
    }
  }
  unlink_bridge(bridge);
  free(bridge);
}

#endif
