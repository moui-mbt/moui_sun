// Portable ANativeWindow-equivalent presenter used by host tests and the JVM
// proof. This file deliberately has no Android/JNI dependency so it can also
// be compiled by the ordinary native MoonBit build. The NDK build compiles the
// same source and links it into the Android artifact.

#include "moonbit.h"

#include <limits.h>
#include <pthread.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

typedef struct MouiAndroidOffscreenSurface {
  uint64_t handle;
  int32_t width;
  int32_t height;
  uint8_t *pixels;
  struct MouiAndroidOffscreenSurface *next;
} MouiAndroidOffscreenSurface;

static pthread_mutex_t g_moui_android_offscreen_lock =
    PTHREAD_MUTEX_INITIALIZER;
static MouiAndroidOffscreenSurface *g_moui_android_offscreen_surfaces = NULL;
static uint64_t g_moui_android_next_offscreen_handle = 1;

static MouiAndroidOffscreenSurface *moui_android_offscreen_find(
    uint64_t handle) {
  MouiAndroidOffscreenSurface *surface = g_moui_android_offscreen_surfaces;
  while (surface != NULL) {
    if (surface->handle == handle) {
      return surface;
    }
    surface = surface->next;
  }
  return NULL;
}

static int32_t moui_android_offscreen_valid_orientation(int32_t orientation) {
  return orientation == 0 || orientation == 1;
}

MOONBIT_FFI_EXPORT
uint64_t moui_android_offscreen_surface_create(int32_t pixel_width,
                                               int32_t pixel_height) {
  if (pixel_width <= 0 || pixel_height <= 0 ||
      pixel_width > INT32_MAX / 4) {
    return 0;
  }
  size_t row_bytes = (size_t)pixel_width * 4u;
  if ((size_t)pixel_height > SIZE_MAX / row_bytes) {
    return 0;
  }
  size_t byte_count = row_bytes * (size_t)pixel_height;
  MouiAndroidOffscreenSurface *surface =
      (MouiAndroidOffscreenSurface *)calloc(1, sizeof(*surface));
  if (surface == NULL) {
    return 0;
  }
  surface->pixels = (uint8_t *)calloc(byte_count, 1);
  if (surface->pixels == NULL) {
    free(surface);
    return 0;
  }
  surface->width = pixel_width;
  surface->height = pixel_height;

  pthread_mutex_lock(&g_moui_android_offscreen_lock);
  surface->handle = g_moui_android_next_offscreen_handle++;
  if (surface->handle == 0) {
    surface->handle = g_moui_android_next_offscreen_handle++;
  }
  surface->next = g_moui_android_offscreen_surfaces;
  g_moui_android_offscreen_surfaces = surface;
  uint64_t handle = surface->handle;
  pthread_mutex_unlock(&g_moui_android_offscreen_lock);
  return handle;
}

MOONBIT_FFI_EXPORT
int32_t moui_android_offscreen_surface_present_rgba(
    uint64_t surface_handle,
    int32_t width,
    int32_t height,
    int32_t row_bytes,
    moonbit_bytes_t pixels,
    int32_t orientation) {
  if (!moui_android_offscreen_valid_orientation(orientation) ||
      pixels == NULL || width <= 0 || height <= 0 ||
      width > INT32_MAX / 4 || row_bytes < width * 4) {
    return orientation != 0 && orientation != 1 ? 6 : 1;
  }
  uint64_t required =
      (uint64_t)row_bytes * (uint64_t)height;
  if (Moonbit_array_length(pixels) < required) {
    return 1;
  }

  pthread_mutex_lock(&g_moui_android_offscreen_lock);
  MouiAndroidOffscreenSurface *surface =
      moui_android_offscreen_find(surface_handle);
  if (surface == NULL || surface->width != width ||
      surface->height != height) {
    pthread_mutex_unlock(&g_moui_android_offscreen_lock);
    return 1;
  }
  const uint8_t *source = (const uint8_t *)pixels;
  size_t tight_row_bytes = (size_t)width * 4u;
  for (int32_t y = 0; y < height; y++) {
    int32_t source_y = orientation == 1 ? (height - 1 - y) : y;
    const uint8_t *src_row =
        source + (size_t)source_y * (size_t)row_bytes;
    uint8_t *dst_row = surface->pixels + (size_t)y * tight_row_bytes;
    memcpy(dst_row, src_row, tight_row_bytes);
  }
  pthread_mutex_unlock(&g_moui_android_offscreen_lock);
  return 0;
}

MOONBIT_FFI_EXPORT
moonbit_bytes_t moui_android_offscreen_surface_read_rgba(
    uint64_t surface_handle) {
  pthread_mutex_lock(&g_moui_android_offscreen_lock);
  MouiAndroidOffscreenSurface *surface =
      moui_android_offscreen_find(surface_handle);
  if (surface == NULL || surface->width <= 0 || surface->height <= 0 ||
      surface->width > INT32_MAX / 4) {
    pthread_mutex_unlock(&g_moui_android_offscreen_lock);
    return moonbit_make_bytes(0, 0);
  }
  size_t row_bytes = (size_t)surface->width * 4u;
  if ((size_t)surface->height > INT32_MAX / row_bytes) {
    pthread_mutex_unlock(&g_moui_android_offscreen_lock);
    return moonbit_make_bytes(0, 0);
  }
  int32_t byte_count = (int32_t)(row_bytes * (size_t)surface->height);
  moonbit_bytes_t out = moonbit_make_bytes(byte_count, 0);
  if (out == NULL) {
    pthread_mutex_unlock(&g_moui_android_offscreen_lock);
    return moonbit_make_bytes(0, 0);
  }
  memcpy((void *)out, surface->pixels, (size_t)byte_count);
  pthread_mutex_unlock(&g_moui_android_offscreen_lock);
  return out;
}

MOONBIT_FFI_EXPORT
void moui_android_offscreen_surface_release(uint64_t surface_handle) {
  MouiAndroidOffscreenSurface *removed = NULL;
  pthread_mutex_lock(&g_moui_android_offscreen_lock);
  MouiAndroidOffscreenSurface **link = &g_moui_android_offscreen_surfaces;
  while (*link != NULL) {
    if ((*link)->handle == surface_handle) {
      removed = *link;
      *link = removed->next;
      break;
    }
    link = &(*link)->next;
  }
  pthread_mutex_unlock(&g_moui_android_offscreen_lock);
  if (removed != NULL) {
    free(removed->pixels);
    free(removed);
  }
}
