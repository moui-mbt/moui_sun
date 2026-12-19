// Host JVM/JNI wrapper for the deterministic Android offscreen proof.
//
// This is deliberately not an Android device proof. It loads the portable
// offscreen presenter and the shared MoonBit adapter on the CI JVM so the JNI
// entry points, runtime initialization, frame presentation, read-back, and
// FNV-1a checksum are exercised as code. The Android JNI/ANativeWindow and
// android.text paths require an Android runtime and are reported separately.

#include "moonbit.h"

#include <jni.h>
#include <pthread.h>
#include <stdint.h>

extern int32_t moui_android_proof_run_offscreen(void);
extern int32_t moui_android_proof_run_surface(uint64_t source_handle);
extern uint64_t moui_android_proof_checksum(void);
extern uint64_t moui_android_proof_readback_checksum(void);
extern uint64_t moui_android_proof_baseline(void);
extern int32_t moui_android_proof_text_check(void);

static pthread_once_t g_moui_android_proof_init_once = PTHREAD_ONCE_INIT;

static void moui_android_proof_init(void) {
  moonbit_init();
}

static void moui_android_proof_ensure_init(void) {
  pthread_once(&g_moui_android_proof_init_once, moui_android_proof_init);
}

JNIEXPORT jint JNICALL Java_AndroidProof_runOffscreen(JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_proof_ensure_init();
  return moui_android_proof_run_offscreen();
}

JNIEXPORT jint JNICALL
Java_AndroidProof_runSurface(JNIEnv *env, jclass cls, jlong source_handle) {
  (void)env;
  (void)cls;
  moui_android_proof_ensure_init();
  return moui_android_proof_run_surface((uint64_t)source_handle);
}

JNIEXPORT jlong JNICALL Java_AndroidProof_checksum(JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_proof_ensure_init();
  return (jlong)moui_android_proof_checksum();
}

JNIEXPORT jlong JNICALL
Java_AndroidProof_readbackChecksum(JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_proof_ensure_init();
  return (jlong)moui_android_proof_readback_checksum();
}

JNIEXPORT jlong JNICALL Java_AndroidProof_baseline(JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_proof_ensure_init();
  return (jlong)moui_android_proof_baseline();
}

JNIEXPORT jint JNICALL Java_AndroidProof_textCheck(JNIEnv *env, jclass cls) {
  (void)env;
  (void)cls;
  moui_android_proof_ensure_init();
  return moui_android_proof_text_check();
}
