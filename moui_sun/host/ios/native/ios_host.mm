// iOS CPU host adapter.
//
// This translation unit is compiled only by `scripts/ios/build.sh` against an
// iOS SDK. The portable `sun_ios_unavailable.c` shim remains the fallback for
// every non-iOS link, so desktop builds never link UIKit or QuartzCore here.

#import <TargetConditionals.h>

#if TARGET_OS_IPHONE

#import <UIKit/UIKit.h>
#import <QuartzCore/QuartzCore.h>
#import <CoreGraphics/CoreGraphics.h>

#include "moonbit.h"

#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

static int32_t moui_ios_valid_scale(double scale) {
  return isfinite(scale) && scale > 0.0 ? 1 : 0;
}

static int32_t moui_ios_valid_orientation(int32_t orientation) {
  return orientation == 0 || orientation == 1 ? 1 : 0;
}

static void moui_ios_release_rgba(void *info, const void *data, size_t size) {
  (void)info;
  (void)size;
  free((void *)data);
}

static uint8_t moui_ios_premultiply_channel(uint8_t channel, uint8_t alpha) {
  return (uint8_t)(((uint32_t)channel * (uint32_t)alpha + 127u) / 255u);
}

static int32_t moui_ios_apply_layer_metrics(
    CALayer *layer,
    int32_t logical_width,
    int32_t logical_height,
    double scale
) {
  if (layer == nil || ![layer isKindOfClass:[CALayer class]]) {
    return 1;
  }
  if (logical_width <= 0 || logical_height <= 0 ||
      !moui_ios_valid_scale(scale)) {
    return 1;
  }
  CGFloat width = (CGFloat)logical_width;
  CGFloat height = (CGFloat)logical_height;
  layer.contentsScale = (CGFloat)scale;
  layer.bounds = CGRectMake(0.0, 0.0, width, height);
  layer.frame = CGRectMake(0.0, 0.0, width, height);
  layer.contentsGravity = kCAGravityResize;
  layer.contentsRect = CGRectMake(0.0, 0.0, 1.0, 1.0);
  return 0;
}

extern "C" MOONBIT_FFI_EXPORT
int32_t moui_ios_surface_prepare(
    uint64_t view_handle,
    uint64_t layer_handle,
    int32_t logical_width,
    int32_t logical_height,
    double scale,
    int32_t orientation
) {
  UIView *view = (__bridge UIView *)(void *)view_handle;
  CALayer *layer = (__bridge CALayer *)(void *)layer_handle;
  if (view == nil || ![view isKindOfClass:[UIView class]]) {
    return 1;
  }
  if (!moui_ios_valid_orientation(orientation)) {
    return 3;
  }
  int32_t status =
      moui_ios_apply_layer_metrics(layer, logical_width, logical_height, scale);
  if (status != 0) {
    return status;
  }
  CGFloat width = (CGFloat)logical_width;
  CGFloat height = (CGFloat)logical_height;
  view.frame = CGRectMake(0.0, 0.0, width, height);
  view.contentScaleFactor = (CGFloat)scale;
  view.opaque = YES;
  view.backgroundColor = [UIColor blackColor];
  return 0;
}

extern "C" MOONBIT_FFI_EXPORT
int32_t moui_ios_surface_resize(
    uint64_t view_handle,
    uint64_t layer_handle,
    int32_t logical_width,
    int32_t logical_height,
    double scale,
    int32_t orientation
) {
  UIView *view = (__bridge UIView *)(void *)view_handle;
  CALayer *layer = (__bridge CALayer *)(void *)layer_handle;
  if (view == nil || ![view isKindOfClass:[UIView class]]) {
    return 1;
  }
  if (!moui_ios_valid_orientation(orientation)) {
    return 3;
  }
  int32_t status = moui_ios_apply_layer_metrics(
      layer,
      logical_width,
      logical_height,
      scale
  );
  if (status != 0) {
    return status;
  }
  view.frame = CGRectMake(
      0.0,
      0.0,
      (CGFloat)logical_width,
      (CGFloat)logical_height
  );
  view.contentScaleFactor = (CGFloat)scale;
  return 0;
}

extern "C" MOONBIT_FFI_EXPORT
int32_t moui_ios_surface_present_rgba(
    uint64_t layer_handle,
    int32_t width,
    int32_t height,
    int32_t row_bytes,
    moonbit_bytes_t pixels,
    int32_t orientation
) {
  CALayer *layer = (__bridge CALayer *)(void *)layer_handle;
  if (layer == nil || ![layer isKindOfClass:[CALayer class]] ||
      pixels == NULL || width <= 0 || height <= 0 ||
      width > INT32_MAX / 4 ||
      row_bytes < width * 4 ||
      Moonbit_array_length(pixels) < (uint64_t)row_bytes * (uint64_t)height ||
      (uint64_t)width * 4u > SIZE_MAX / (uint64_t)height) {
    return 1;
  }
  if (!moui_ios_valid_orientation(orientation)) {
    return 3;
  }

  size_t tight_row_bytes = (size_t)width * 4u;
  size_t byte_count = tight_row_bytes * (size_t)height;
  uint8_t *copy = (uint8_t *)malloc(byte_count);
  if (copy == NULL) {
    return 2;
  }
  const uint8_t *source = (const uint8_t *)pixels;
  for (int32_t y = 0; y < height; y++) {
    int32_t source_y = orientation == 1 ? (height - 1 - y) : y;
    const uint8_t *src_row = source + (size_t)source_y * (size_t)row_bytes;
    uint8_t *dst_row = copy + (size_t)y * tight_row_bytes;
    for (int32_t x = 0; x < width; x++) {
      size_t offset = (size_t)x * 4u;
      uint8_t alpha = src_row[offset + 3u];
      dst_row[offset] = moui_ios_premultiply_channel(src_row[offset], alpha);
      dst_row[offset + 1u] =
          moui_ios_premultiply_channel(src_row[offset + 1u], alpha);
      dst_row[offset + 2u] =
          moui_ios_premultiply_channel(src_row[offset + 2u], alpha);
      dst_row[offset + 3u] = alpha;
    }
  }

  CGDataProviderRef provider = CGDataProviderCreateWithData(
      NULL,
      copy,
      byte_count,
      moui_ios_release_rgba
  );
  if (provider == NULL) {
    free(copy);
    return 2;
  }
  CGColorSpaceRef color_space = CGColorSpaceCreateDeviceRGB();
  if (color_space == NULL) {
    CGDataProviderRelease(provider);
    return 2;
  }
  CGBitmapInfo bitmap_info = (CGBitmapInfo)(
      kCGBitmapByteOrder32Big | kCGImageAlphaPremultipliedLast
  );
  CGImageRef image = CGImageCreate(
      (size_t)width,
      (size_t)height,
      8,
      32,
      tight_row_bytes,
      color_space,
      bitmap_info,
      provider,
      NULL,
      false,
      kCGRenderingIntentDefault
  );
  CGColorSpaceRelease(color_space);
  CGDataProviderRelease(provider);
  if (image == NULL) {
    return 2;
  }
  layer.contents = (__bridge id)image;
  CGImageRelease(image);
  return 0;
}

#endif
