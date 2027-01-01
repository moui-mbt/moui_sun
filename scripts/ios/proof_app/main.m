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
extern int32_t moui_ios_ime_run(uint64_t responder_handle);
extern moonbit_bytes_t moui_ios_ime_report(void);
extern int32_t moui_ios_ime_report_length(void);
extern uint64_t moui_ios_ime_native_proof_responder_create(void);
extern void moui_ios_ime_native_proof_responder_release(uint64_t responder_handle);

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

static BOOL resolve_documents_directory(NSString **out_directory,
                                        NSString **out_error) {
  NSArray<NSString *> *paths = NSSearchPathForDirectoriesInDomains(
      NSDocumentDirectory, NSUserDomainMask, YES);
  if (paths.count == 0 || paths[0].length == 0) {
    *out_directory = nil;
    *out_error = @"NSDocumentDirectory returned no sandbox Documents path; "
                 @"no temporary-directory fallback is permitted";
    return NO;
  }
  NSString *directory = paths[0];
  BOOL is_directory = NO;
  if (![[NSFileManager defaultManager] fileExistsAtPath:directory
                                              isDirectory:&is_directory] ||
      !is_directory) {
    *out_directory = nil;
    *out_error = [NSString stringWithFormat:
                                  @"resolved sandbox Documents path is not "
                                  @"an existing directory: %@",
                                  directory];
    return NO;
  }
  *out_directory = directory;
  *out_error = nil;
  return YES;
}

static NSString *report_path(NSString *directory, NSString *filename) {
  if (directory != nil) {
    return [directory stringByAppendingPathComponent:filename];
  }
  return [@"Documents/" stringByAppendingPathComponent:filename];
}

static BOOL write_report_data(NSData *data,
                              NSString *directory,
                              NSString *directory_error,
                              NSString *filename,
                              const char *tag,
                              NSString **out_path,
                              NSUInteger *out_bytes,
                              NSString **out_error) {
  NSString *path = report_path(directory, filename);
  const NSUInteger byte_count = data == nil ? 0u : data.length;
  *out_path = path;
  *out_bytes = byte_count;
  if (directory_error != nil) {
    *out_error = directory_error;
    fprintf(stderr,
            "MOUI_IOS_%s_REPORT path=%s bytes=%lu result=failed error=%s\n",
            tag, path.UTF8String, (unsigned long)byte_count,
            directory_error.UTF8String);
    return NO;
  }
  NSError *error = nil;
  const BOOL written = [data writeToFile:path
                                 options:NSDataWritingAtomic
                                   error:&error];
  if (written) {
    *out_error = nil;
    printf("MOUI_IOS_%s_REPORT path=%s bytes=%lu result=written\n", tag,
           path.UTF8String, (unsigned long)byte_count);
    fflush(stdout);
    return YES;
  }
  NSString *error_message =
      error == nil ? @"unknown atomic write failure"
                   : error.localizedDescription;
  *out_error = error_message;
  fprintf(stderr,
          "MOUI_IOS_%s_REPORT path=%s bytes=%lu result=failed error=%s\n",
          tag, path.UTF8String, (unsigned long)byte_count,
          error_message.UTF8String);
  return NO;
}

static BOOL write_report(NSDictionary *report,
                         NSString *directory,
                         NSString *directory_error,
                         NSString **out_path,
                         NSUInteger *out_bytes,
                         NSString **out_error) {
  NSString *path = report_path(directory, @"ios-proof.json");
  NSError *serialization_error = nil;
  NSData *data =
      [NSJSONSerialization dataWithJSONObject:report
                                      options:NSJSONWritingPrettyPrinted
                                        error:&serialization_error];
  if (data == nil) {
    *out_path = path;
    *out_bytes = 0u;
    NSString *error_message =
        serialization_error == nil
            ? @"unknown report serialization failure"
            : serialization_error.localizedDescription;
    *out_error = error_message;
    fprintf(stderr,
            "MOUI_IOS_PROOF_REPORT path=%s bytes=0 result=failed error=%s\n",
            path.UTF8String, error_message.UTF8String);
    return NO;
  }
  return write_report_data(data, directory, directory_error, @"ios-proof.json",
                           "PROOF", out_path, out_bytes, out_error);
}

static BOOL write_capability_report(NSString *directory,
                                    NSString *directory_error,
                                    NSString **out_path,
                                    NSUInteger *out_bytes,
                                    NSString **out_error) {
  const moonbit_bytes_t bytes = moui_ios_capability_report();
  const int32_t length = moui_ios_capability_report_length();
  if (bytes == NULL || length <= 0) {
    NSString *path = report_path(directory, @"ios-capabilities.json");
    NSString *error_message =
        [NSString stringWithFormat:@"report bytes are unavailable "
                                   @"(length=%d)",
                                   length];
    *out_path = path;
    *out_bytes = 0u;
    *out_error = error_message;
    fprintf(stderr,
            "MOUI_IOS_CAPABILITY_REPORT path=%s bytes=0 result=failed error=%s\n",
            path.UTF8String, error_message.UTF8String);
    return NO;
  }
  NSData *data = [NSData dataWithBytes:(const void *)bytes
                                length:(NSUInteger)length];
  return write_report_data(data, directory, directory_error,
                           @"ios-capabilities.json", "CAPABILITY", out_path,
                           out_bytes, out_error);
}

static BOOL write_a11y_report(NSString *directory,
                              NSString *directory_error,
                              NSString **out_path,
                              NSUInteger *out_bytes,
                              NSString **out_error) {
  const moonbit_bytes_t bytes = moui_ios_a11y_report();
  const int32_t length = moui_ios_a11y_report_length();
  if (bytes == NULL || length <= 0) {
    NSString *path = report_path(directory, @"ios-a11y.json");
    NSString *error_message =
        [NSString stringWithFormat:@"report bytes are unavailable "
                                   @"(length=%d)",
                                   length];
    *out_path = path;
    *out_bytes = 0u;
    *out_error = error_message;
    fprintf(stderr,
            "MOUI_IOS_A11Y_REPORT path=%s bytes=0 result=failed error=%s\n",
            path.UTF8String, error_message.UTF8String);
    return NO;
  }
  NSData *data = [NSData dataWithBytes:(const void *)bytes
                                length:(NSUInteger)length];
  return write_report_data(data, directory, directory_error, @"ios-a11y.json",
                           "A11Y", out_path, out_bytes, out_error);
}

static BOOL write_ime_report(NSString *directory,
                             NSString *directory_error,
                             NSString **out_path,
                             NSUInteger *out_bytes,
                             NSString **out_error) {
  const moonbit_bytes_t bytes = moui_ios_ime_report();
  const int32_t length = moui_ios_ime_report_length();
  if (bytes == NULL || length <= 0) {
    NSString *path = report_path(directory, @"ios-ime.json");
    NSString *error_message =
        [NSString stringWithFormat:@"report bytes are unavailable "
                                   @"(length=%d)",
                                   length];
    *out_path = path;
    *out_bytes = 0u;
    *out_error = error_message;
    fprintf(stderr,
            "MOUI_IOS_IME_REPORT path=%s bytes=0 result=failed error=%s\n",
            path.UTF8String, error_message.UTF8String);
    return NO;
  }
  NSData *data = [NSData dataWithBytes:(const void *)bytes
                                length:(NSUInteger)length];
  return write_report_data(data, directory, directory_error, @"ios-ime.json",
                           "IME", out_path, out_bytes, out_error);
}

static int run_proof(void) {
  moonbit_init();

  NSString *documents_directory = nil;
  NSString *documents_error = nil;
  const BOOL documents_resolved = resolve_documents_directory(
      &documents_directory, &documents_error);
  if (!documents_resolved) {
    fprintf(stderr,
            "MOUI_IOS_DOCUMENTS_RESOLUTION_FAILED path=Documents result=failed "
            "error=%s\n",
            documents_error.UTF8String);
  }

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

  // The route proof readback is complete. Run the 17 capability scenes now
  // through the same CPU/CoreText host surface, then copy the raw report for
  // the runner to finalize with the observed Xcode/runtime/device metadata.
  const int32_t capability_status = moui_ios_capabilities_run(
      (uint64_t)(__bridge void *)view,
      (uint64_t)(__bridge void *)layer,
      (double)scale);
  NSString *capability_report_path = nil;
  NSUInteger capability_report_bytes = 0u;
  NSString *capability_report_error = nil;
  const BOOL capability_report_written = write_capability_report(
      documents_directory, documents_resolved ? nil : documents_error,
      &capability_report_path, &capability_report_bytes,
      &capability_report_error);
  printf(
      "MOUI_IOS_CAPABILITY status=%d report=%s length=%d path=%s bytes=%lu writeError=%s\n",
      capability_status,
      capability_report_written ? "written" : "missing",
      moui_ios_capability_report_length(),
      capability_report_path.UTF8String,
      (unsigned long)capability_report_bytes,
      capability_report_error == nil ? "" : capability_report_error.UTF8String);
  fflush(stdout);
  // The UIKit accessibility proof observes the real in-simulator UIKit
  // objects. A non-NativeReady host still writes an explicit skipped report;
  // failed or missing report evidence fails the proof app closed.
  const int32_t a11y_status = moui_ios_a11y_run(
      (uint64_t)(__bridge void *)view);
  NSString *a11y_report_path = nil;
  NSUInteger a11y_report_bytes = 0u;
  NSString *a11y_report_error = nil;
  const BOOL a11y_report_written = write_a11y_report(
      documents_directory, documents_resolved ? nil : documents_error,
      &a11y_report_path, &a11y_report_bytes, &a11y_report_error);
  printf(
      "MOUI_IOS_A11Y status=%d report=%s length=%d path=%s bytes=%lu writeError=%s\n",
      a11y_status,
      a11y_report_written ? "written" : "missing",
      moui_ios_a11y_report_length(),
      a11y_report_path.UTF8String,
      (unsigned long)a11y_report_bytes,
      a11y_report_error == nil ? "" : a11y_report_error.UTF8String);
  fflush(stdout);
  // Exercise a real in-process UIKit UITextInput responder through the Sun
  // bridge and shared host engine. An unavailable runtime emits an explicit
  // skipped report with null observation/checksum facts rather than a pass.
  const uint64_t ime_responder_handle =
      moui_ios_ime_native_proof_responder_create();
  const int32_t ime_status = moui_ios_ime_run(ime_responder_handle);
  NSString *ime_report_path = nil;
  NSUInteger ime_report_bytes = 0u;
  NSString *ime_report_error = nil;
  const BOOL ime_report_written = write_ime_report(
      documents_directory, documents_resolved ? nil : documents_error,
      &ime_report_path, &ime_report_bytes, &ime_report_error);
  moui_ios_ime_native_proof_responder_release(ime_responder_handle);
  printf(
      "MOUI_IOS_IME status=%d report=%s length=%d path=%s bytes=%lu writeError=%s\n",
      ime_status,
      ime_report_written ? "written" : "missing",
      moui_ios_ime_report_length(),
      ime_report_path.UTF8String,
      (unsigned long)ime_report_bytes,
      ime_report_error == nil ? "" : ime_report_error.UTF8String);
  fflush(stdout);

  const BOOL route_proof_passed = [status isEqualToString:@"passed"];
  if (route_proof_passed) {
    if (!documents_resolved) {
      status = @"failed";
      failure = [NSString
          stringWithFormat:@"Documents directory resolution failed: %@",
                           documents_error];
    } else if (capability_status != 0) {
      status = @"failed";
      failure = [NSString stringWithFormat:@"capability scenes returned "
                                               @"status %d",
                                           capability_status];
    } else if (!capability_report_written) {
      status = @"failed";
      failure = [NSString stringWithFormat:@"ios-capabilities.json write "
                                               @"failed at %@: %@",
                                           capability_report_path,
                                           capability_report_error];
    } else if (a11y_status != 0) {
      status = @"failed";
      failure = [NSString stringWithFormat:@"UIKit accessibility proof "
                                               @"returned status %d",
                                           a11y_status];
    } else if (!a11y_report_written) {
      status = @"failed";
      failure = [NSString stringWithFormat:@"ios-a11y.json write failed at "
                                               @"%@: %@",
                                           a11y_report_path,
                                           a11y_report_error];
    } else if (ime_status != 0) {
      status = @"failed";
      failure = [NSString stringWithFormat:@"UIKit UITextInput IME proof "
                                               @"returned status %d",
                                           ime_status];
    } else if (!ime_report_written) {
      status = @"failed";
      failure = [NSString stringWithFormat:@"ios-ime.json write failed at "
                                               @"%@: %@",
                                           ime_report_path,
                                           ime_report_error];
    }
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

  NSString *route_report_path = nil;
  NSUInteger route_report_bytes = 0u;
  NSString *route_report_error = nil;
  BOOL route_report_written = write_report(
      report, documents_directory, documents_resolved ? nil : documents_error,
      &route_report_path, &route_report_bytes, &route_report_error);
  if (!route_report_written) {
    NSString *write_failure =
        [NSString stringWithFormat:@"ios-proof.json write failed at %@: %@",
                                   route_report_path, route_report_error];
    if (failure != nil) {
      write_failure = [NSString stringWithFormat:@"%@; %@", failure,
                                                 write_failure];
    }
    status = @"failed";
    failure = write_failure;
    report[@"status"] = status;
    report[@"failure"] = failure;
    if (documents_resolved) {
      route_report_written = write_report(
          report, documents_directory, nil, &route_report_path,
          &route_report_bytes, &route_report_error);
    }
  }

  printf(
      "MOUI_IOS_PROOF status=%s expected=%llu presented=%llu readback=%llu "
      "coretext=%d runtime=%s reportPath=%s reportBytes=%lu reportWrite=%s\n",
      status.UTF8String,
      (unsigned long long)baseline_checksum,
      (unsigned long long)presented_checksum,
      (unsigned long long)readback_checksum,
      coretext_status,
      runtime.UTF8String,
      route_report_path.UTF8String,
      (unsigned long)route_report_bytes,
      route_report_written ? "written" : "failed");
  if (failure != nil || route_report_error != nil) {
    printf("MOUI_IOS_PROOF failure=%s reportError=%s\n",
           failure == nil ? "" : failure.UTF8String,
           route_report_error == nil ? "" : route_report_error.UTF8String);
  }
  fflush(stdout);

  return [status isEqualToString:@"passed"] && route_report_written &&
                 capability_status == 0 && capability_report_written &&
                 a11y_status == 0 && a11y_report_written &&
                 ime_status == 0 && ime_report_written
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
