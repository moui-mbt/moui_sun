// Observed Metal device and host identity for the bounded timing probe. This
// translation unit never renders and never claims physical hardware; it reports
// only metadata returned by MTLCreateSystemDefaultDevice and the host OS.

#include <moonbit.h>
#include <Availability.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/sysctl.h>

#if defined(__APPLE__)

#import <Foundation/Foundation.h>
#import <Metal/Metal.h>

// Fixed 436-byte identity record, little-endian:
// [0] status int32, [4] registryID u64, [12] propertyFlags u32,
// [16] familyMask u32, [20] featureSetMask u32,
// [24] macOS SDK max allowed u32, [28] macOS SDK min required u32,
// [32] clang major u32, [36] clang minor u32,
// [40] nameLen i32, [44..300) name UTF8,
// [300] osVersionLen i32, [304..368) osVersion UTF8,
// [368] osBuildLen i32, [372..436) osBuild UTF8.
static void moui_identity_u32(uint8_t *out, int32_t offset, uint32_t value) {
  for (int32_t index = 0; index < 4; index++) {
    out[offset + index] = (uint8_t)((value >> (index * 8)) & 0xFFu);
  }
}

static void moui_identity_u64(uint8_t *out, int32_t offset, uint64_t value) {
  for (int32_t index = 0; index < 8; index++) {
    out[offset + index] = (uint8_t)((value >> (index * 8)) & 0xFFu);
  }
}

static int32_t moui_identity_string(uint8_t *out, int32_t length_offset,
                                    int32_t data_offset, int32_t capacity,
                                    NSString *value) {
  const char *utf8 = value != nil ? [value UTF8String] : "";
  if (utf8 == NULL) {
    utf8 = "";
  }
  size_t length = strlen(utf8);
  if (length > (size_t)(capacity - 1)) {
    length = (size_t)(capacity - 1);
  }
  memset(out + data_offset, 0, (size_t)capacity);
  memcpy(out + data_offset, utf8, length);
  moui_identity_u32(out, length_offset, (uint32_t)length);
  return (int32_t)length;
}

extern "C" MOONBIT_FFI_EXPORT
int32_t moui_metal_device_identity(uint8_t *out, int32_t out_bytes) {
  @autoreleasepool {
    if (out == NULL || out_bytes < 436) {
      return 0;
    }
    memset(out, 0, 436);
    id<MTLDevice> device = MTLCreateSystemDefaultDevice();
    if (device == nil) {
      return 0;
    }
    uint32_t flags = 0;
    if (device.hasUnifiedMemory) {
      flags |= 1u;
    }
    if (device.isLowPower) {
      flags |= 2u;
    }
    if (device.isRemovable) {
      flags |= 4u;
    }
    if (device.isHeadless) {
      flags |= 8u;
    }
    uint32_t family_mask = 0;
    if ([device respondsToSelector:@selector(supportsFamily:)]) {
      if (@available(macOS 10.15, *)) {
        if ([device supportsFamily:MTLGPUFamilyApple1]) family_mask |= 1u << 0;
        if ([device supportsFamily:MTLGPUFamilyApple2]) family_mask |= 1u << 1;
        if ([device supportsFamily:MTLGPUFamilyApple3]) family_mask |= 1u << 2;
        if ([device supportsFamily:MTLGPUFamilyApple4]) family_mask |= 1u << 3;
        if ([device supportsFamily:MTLGPUFamilyApple5]) family_mask |= 1u << 4;
        if ([device supportsFamily:MTLGPUFamilyApple6]) family_mask |= 1u << 5;
        if ([device supportsFamily:MTLGPUFamilyApple7]) family_mask |= 1u << 6;
        if ([device supportsFamily:MTLGPUFamilyCommon1]) family_mask |= 1u << 7;
        if ([device supportsFamily:MTLGPUFamilyCommon2]) family_mask |= 1u << 8;
        if ([device supportsFamily:MTLGPUFamilyCommon3]) family_mask |= 1u << 9;
        if ([device supportsFamily:MTLGPUFamilyMac2]) family_mask |= 1u << 10;
      }
    }
    // Feature-set support is recorded for the macOS legacy sets that exist in
    // the SDK: GPUFamily1 v1..v4 and GPUFamily2 v1.
    uint32_t feature_set_mask = 0;
    if ([device respondsToSelector:@selector(supportsFeatureSet:)]) {
      if ([device supportsFeatureSet:MTLFeatureSet_macOS_GPUFamily1_v1]) {
        feature_set_mask |= 1u << 0;
      }
      if ([device supportsFeatureSet:MTLFeatureSet_macOS_GPUFamily1_v2]) {
        feature_set_mask |= 1u << 1;
      }
      if ([device supportsFeatureSet:MTLFeatureSet_macOS_GPUFamily1_v3]) {
        feature_set_mask |= 1u << 2;
      }
      if ([device supportsFeatureSet:MTLFeatureSet_macOS_GPUFamily1_v4]) {
        feature_set_mask |= 1u << 3;
      }
      if ([device supportsFeatureSet:MTLFeatureSet_macOS_GPUFamily2_v1]) {
        feature_set_mask |= 1u << 4;
      }
    }
    NSOperatingSystemVersion version =
        [[NSProcessInfo processInfo] operatingSystemVersion];
    NSString *os_version = [NSString
        stringWithFormat:@"%ld.%ld.%ld", (long)version.majorVersion,
        (long)version.minorVersion, (long)version.patchVersion];
    char build_buffer[64] = {0};
    size_t build_size = sizeof(build_buffer);
    NSString *os_build = @"unobserved";
    if (sysctlbyname("kern.osversion", build_buffer, &build_size, NULL, 0) ==
            0 &&
        build_buffer[0] != '\0') {
      os_build = [NSString stringWithUTF8String:build_buffer];
      if (os_build == nil) {
        os_build = @"unobserved";
      }
    }
    moui_identity_u32(out, 0, 1u);
    moui_identity_u64(out, 4, (uint64_t)device.registryID);
    moui_identity_u32(out, 12, flags);
    moui_identity_u32(out, 16, family_mask);
    moui_identity_u32(out, 20, feature_set_mask);
    moui_identity_u32(out, 24, (uint32_t)__MAC_OS_X_VERSION_MAX_ALLOWED);
    moui_identity_u32(out, 28, (uint32_t)__MAC_OS_X_VERSION_MIN_REQUIRED);
    moui_identity_u32(out, 32, (uint32_t)__clang_major__);
    moui_identity_u32(out, 36, (uint32_t)__clang_minor__);
    moui_identity_string(out, 40, 44, 256, device.name);
    moui_identity_string(out, 300, 304, 64, os_version);
    moui_identity_string(out, 368, 372, 64, os_build);
    // The repo compiles Metal sources with -fno-objc-arc; MTLCreateSystemDefaultDevice
    // returns a caller-owned reference, so release this probe's reference once.
    [device release];
    return 1;
  }
}

#endif
