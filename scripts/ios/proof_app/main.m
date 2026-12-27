#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <QuartzCore/QuartzCore.h>
#import <CoreGraphics/CoreGraphics.h>

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "moonbit.h"

// The proof runs the shared Sun CPU scene through the iOS host adapter, then
// reads the CALayer.contents image back and hashes it. It exits with a status
// that the simulator driver can verify, and always writes the same facts to
// Documents/ios-proof.json.

extern void moonbit_init(void);
extern int32_t moui_ios_proof_run(uint64_t view_handle,
                                  uint64_t layer_handle,
                                  double layer_scale);
extern uint64_t moui_ios_proof_checksum(void);
extern uint64_t moui_ios_proof_baseline(void);
extern int32_t moui_ios_proof_coretext_check(void);
extern int32_t moui_ios_proof_logical_width(void);
extern int32_t moui_ios_proof_logical_height(void);
extern double moui_ios_proof_scale(void);
extern int32_t moui_ios_capabilities_run(uint64_t view_handle,
                                         uint64_t layer_handle,
                                         double layer_scale);
extern moonbit_bytes_t moui_ios_capability_report(void);
extern int32_t moui_ios_capability_report_length(void);
extern int32_t moui_ios_a11y_run(uint64_t view_handle);
extern moonbit_bytes_t moui_ios_a11y_report(void);
extern int32_t moui_ios_a11y_report_length(void);

static uint64_t fnv1a_rgba(const uint8_t *pixels, size_t length) {
  uint64_t hash = 14695981039346656037ULL;
  for (size_t index = 0; index < length; index += 1) {
    hash ^= (uint64_t)pixels[index];
    hash *= 1099511628211ULL;
  }
  return hash;
}

static void unpremultiply_rgba(uint8_t *pixels, size_t length) {
  for (size_t offset = 0; offset + 3 < length; offset += 4) {
    const uint8_t alpha = pixels[offset + 3];
    if (alpha == 0) {
      pixels[offset] = 0;
      pixels[offset + 1] = 0;
      pixels[offset + 2] = 0;
      continue;
    }
    if (alpha == 255) {
      continue;
    }
    for (size_t channel = 0; channel < 3; channel += 1) {
      const uint32_t value =
          ((uint32_t)pixels[offset + channel] * 255u + (uint32_t)alpha / 2u) /
          (uint32_t)alpha;
      pixels[offset + channel] = (uint8_t)(value > 255u ? 255u : value);
    }
  }
}

static uint64_t hash_rows_flipped(const uint8_t *pixels,
                                  size_t width,
                                  size_t height) {
  const size_t row_bytes = width * 4u;
  uint64_t hash = 14695981039346656037ULL;
  for (size_t row = 0; row < height; row += 1) {
    const size_t source_row = height - 1u - row;
    for (size_t column = 0; column < row_bytes; column += 1) {
      hash ^= (uint64_t)pixels[source_row * row_bytes + column];
      hash *= 1099511628211ULL;
    }
  }
  return hash;
}

static uint64_t hash_cgimage(CGImageRef image,
                             size_t *out_width,
                             size_t *out_height,
                             uint64_t *out_bottom_up) {
  if (image == NULL) {
    return 0;
  }
  const size_t width = CGImageGetWidth(image);
  const size_t height = CGImageGetHeight(image);
  if (width == 0 || height == 0 || width > SIZE_MAX / 4u ||
      height > SIZE_MAX / (width * 4u)) {
    return 0;
  }
  uint8_t *pixels = (uint8_t *)calloc(width * height * 4u, 1u);
  if (pixels == NULL) {
    return 0;
  }
  CGColorSpaceRef color_space = CGColorSpaceCreateDeviceRGB();
  if (color_space == NULL) {
    free(pixels);
    return 0;
  }
  CGContextRef context = CGBitmapContextCreate(
      pixels,
      width,
      height,
      8,
      width * 4u,
      color_space,
      kCGBitmapByteOrder32Big | kCGImageAlphaPremultipliedLast);
  CGColorSpaceRelease(color_space);
  if (context == NULL) {
    free(pixels);
    return 0;
  }
  CGContextDrawImage(
      context,
      CGRectMake(0.0, 0.0, (CGFloat)width, (CGFloat)height),
      image);
  CGContextRelease(context);
  unpremultiply_rgba(pixels, width * height * 4u);
  const uint64_t top_down = fnv1a_rgba(pixels, width * height * 4u);
  const uint64_t bottom_up = hash_rows_flipped(pixels, width, height);
  *out_width = width;
  *out_height = height;
  *out_bottom_up = bottom_up;
  free(pixels);
  return top_down;
}

static NSString *documents_directory(void) {
  NSArray<NSString *> *paths = NSSearchPathForDirectoriesInDomains(
      NSDocumentDirectory, NSUserDomainMask, YES);
  return paths.count > 0 ? paths[0] : NSTemporaryDirectory();
}

static void write_report(NSDictionary *report) {
  NSString *directory = documents_directory();
  NSString *path =
      [directory stringByAppendingPathComponent:@"ios-proof.json"];
  NSError *error = nil;
  NSData *data = [NSJSONSerialization dataWithJSONObject:report
                                                 options:NSJSONWritingPrettyPrinted
                                                   error:&error];
  if (data == nil) {
    fprintf(stderr, "MOUI_IOS_PROOF report serialization failed: %s\n",
            error.localizedDescription.UTF8String);
    return;
  }
  if (![data writeToFile:path atomically:YES]) {
    fprintf(stderr, "MOUI_IOS_PROOF report write failed: %s\n",
            path.UTF8String);
  }
}

static BOOL write_capability_report(void) {
  NSString *directory = documents_directory();
  NSString *path =
      [directory stringByAppendingPathComponent:@"ios-capabilities.json"];
  const moonbit_bytes_t bytes = moui_ios_capability_report();
  const int32_t length = moui_ios_capability_report_length();
  if (bytes == NULL || length <= 0) {
    fprintf(stderr,
            "MOUI_IOS_CAPABILITY report bytes are unavailable (length=%d)\n",
            length);
    return NO;
  }
  NSData *data = [NSData dataWithBytes:(const void *)bytes
                                length:(NSUInteger)length];
  if (data == nil || ![data writeToFile:path atomically:YES]) {
    fprintf(stderr, "MOUI_IOS_CAPABILITY report write failed: %s\n",
            path.UTF8String);
    return NO;
  }
  return YES;
}

static BOOL write_a11y_report(void) {
  NSString *directory = documents_directory();
  NSString *path =
      [directory stringByAppendingPathComponent:@"ios-a11y.json"];
  const moonbit_bytes_t bytes = moui_ios_a11y_report();
  const int32_t length = moui_ios_a11y_report_length();
  if (bytes == NULL || length <= 0) {
    fprintf(stderr,
            "MOUI_IOS_A11Y report bytes are unavailable (length=%d)\n",
            length);
    return NO;
  }
  NSData *data = [NSData dataWithBytes:(const void *)bytes
                                length:(NSUInteger)length];
  if (data == nil || ![data writeToFile:path atomically:YES]) {
    fprintf(stderr, "MOUI_IOS_A11Y report write failed: %s\n",
            path.UTF8String);
    return NO;
  }
  return YES;
}

static int run_proof(void) {
  moonbit_init();

  const int32_t logical_width = moui_ios_proof_logical_width();
  const int32_t logical_height = moui_ios_proof_logical_height();
  const double scale = moui_ios_proof_scale();
  if (logical_width <= 0 || logical_height <= 0 || scale <= 0.0) {
    fprintf(stderr, "MOUI_IOS_PROOF invalid shared proof metrics\n");
    return 90;
  }

  UIView *view = [[UIView alloc]
      initWithFrame:CGRectMake(0.0, 0.0, (CGFloat)logical_width,
                               (CGFloat)logical_height)];
  CALayer *layer = view.layer;
  layer.contentsScale = (CGFloat)scale;

  const int32_t run_status = moui_ios_proof_run(
      (uint64_t)(__bridge void *)view,
      (uint64_t)(__bridge void *)layer,
      (double)scale);
  const uint64_t presented_checksum = moui_ios_proof_checksum();
  const uint64_t baseline_checksum = moui_ios_proof_baseline();
  const int32_t coretext_status = moui_ios_proof_coretext_check();

  size_t readback_width = 0;
  size_t readback_height = 0;
  uint64_t readback_bottom_up = 0;
  const uint64_t readback_checksum = hash_cgimage(
      (__bridge CGImageRef)layer.contents,
      &readback_width,
      &readback_height,
      &readback_bottom_up);
  const BOOL readback_is_top_down = readback_checksum == baseline_checksum;
  const BOOL readback_is_bottom_up =
      !readback_is_top_down && readback_bottom_up == baseline_checksum;

  NSString *expected = [NSString
      stringWithFormat:@"%llu", (unsigned long long)baseline_checksum];
  NSString *presented = [NSString
      stringWithFormat:@"%llu", (unsigned long long)presented_checksum];
  NSString *readback = [NSString
      stringWithFormat:@"%llu", (unsigned long long)readback_checksum];
  NSString *runtime = [NSString
      stringWithFormat:@"iOS %@ (%@)",
                       UIDevice.currentDevice.systemVersion,
                       UIDevice.currentDevice.model];

  NSString *status = @"passed";
  NSString *failure = nil;
  if (run_status != 0) {
    status = @"failed";
    failure = [NSString
        stringWithFormat:@"adapter present status %d", run_status];
  } else if (presented_checksum != baseline_checksum) {
    status = @"failed";
    failure = @"presented checksum differs from the native Sun baseline";
  } else if (readback_checksum == 0 ||
             readback_width != (size_t)logical_width * (size_t)scale ||
             readback_height != (size_t)logical_height * (size_t)scale) {
    status = @"failed";
    failure = @"CALayer.contents has the wrong dimensions or no image";
  } else if (readback_checksum != baseline_checksum) {
    status = @"failed";
    failure = readback_is_bottom_up
                  ? @"layer readback is vertically inverted"
                  : @"layer readback checksum differs from the native Sun baseline";
  } else if (coretext_status != 0) {
    status = @"failed";
    failure = [NSString
        stringWithFormat:@"CoreText bridge smoke returned status %d",
                         coretext_status];
  }

  NSMutableDictionary *report = [@{
    @"schemaVersion" : @1,
    @"kind" : @"moui-sun-ios-simulator-proof",
    @"status" : status,
    @"runtime" : runtime,
    @"logicalWidth" : @(logical_width),
    @"logicalHeight" : @(logical_height),
    @"scale" : @(scale),
    @"presentStatus" : @(run_status),
    @"coreTextStatus" : @(coretext_status),
    @"expectedChecksum" : expected,
    @"presentedChecksum" : presented,
    @"readbackChecksum" : readback,
    @"readbackWidth" : @(readback_width),
    @"readbackHeight" : @(readback_height),
    @"readbackOrientation" : readback_is_bottom_up ? @"bottom-up" : @"top-down",
  } mutableCopy];
  if (failure != nil) {
    report[@"failure"] = failure;
  }
  write_report(report);

  printf(
      "MOUI_IOS_PROOF status=%s expected=%llu presented=%llu readback=%llu coretext=%d runtime=%s\n",
      status.UTF8String,
      (unsigned long long)baseline_checksum,
      (unsigned long long)presented_checksum,
      (unsigned long long)readback_checksum,
      coretext_status,
      runtime.UTF8String);
  fflush(stdout);

  // The route proof readback is complete. Run the 17 capability scenes now
  // through the same CPU/CoreText host surface, then copy the raw report for
  // the runner to finalize with the observed Xcode/runtime/device metadata.
  const int32_t capability_status = moui_ios_capabilities_run(
      (uint64_t)(__bridge void *)view,
      (uint64_t)(__bridge void *)layer,
      (double)scale);
  const BOOL capability_report_written = write_capability_report();
  printf(
      "MOUI_IOS_CAPABILITY status=%d report=%s length=%d\n",
      capability_status,
      capability_report_written ? "written" : "missing",
      moui_ios_capability_report_length());
  fflush(stdout);
  // The UIKit accessibility seam proof is additional evidence only. It runs
  // after the CPU route proof and never gates the route proof exit status;
  // a non-NativeReady host writes an explicit skipped report instead.
  const int32_t a11y_status = moui_ios_a11y_run(
      (uint64_t)(__bridge void *)view);
  const BOOL a11y_report_written = write_a11y_report();
  printf(
      "MOUI_IOS_A11Y status=%d report=%s length=%d\n",
      a11y_status,
      a11y_report_written ? "written" : "missing",
      moui_ios_a11y_report_length());
  fflush(stdout);
  return [status isEqualToString:@"passed"] && capability_status == 0 &&
                 capability_report_written
             ? 0
             : 1;
}

@interface MoUISunProofDelegate : UIResponder <UIApplicationDelegate>
@property(nonatomic, strong) UIWindow *window;
@end

@implementation MoUISunProofDelegate

- (BOOL)application:(UIApplication *)application
    didFinishLaunchingWithOptions:(NSDictionary *)launchOptions {
  (void)application;
  (void)launchOptions;
  const int status = run_proof();
  exit(status);
  return YES;
}

@end

int main(int argc, char *argv[]) {
  @autoreleasepool {
    return UIApplicationMain(
        argc,
        argv,
        nil,
        NSStringFromClass([MoUISunProofDelegate class]));
  }
}
