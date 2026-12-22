// macOS CoreText shaping bridge.
//
// This translation unit links against system CoreText, CoreFoundation,
// Foundation, and libobjc. It consumes the bounded repository shaping request
// packet, loads font descriptors from bytes or a file URL, creates a feature-
// configured CTFont and CTLine, and reads CTRun glyph ids, positions, advances,
// and UTF-16 string indices. Glyph ids and metrics are host-local observations
// for the supplied font source and are not claimed as cross-platform identity.

#include "../../native/shaping_protocol.h"

#include <CoreFoundation/CFAttributedString.h>
#include <CoreFoundation/CFDictionary.h>
#include <CoreFoundation/CFNumber.h>
#include <CoreFoundation/CFString.h>
#include <CoreFoundation/CFURL.h>
#include <CoreText/CTFont.h>
#include <CoreText/CTFontDescriptor.h>
#include <CoreText/CTFontManager.h>
#include <CoreText/CTLine.h>
#include <CoreText/CTParagraphStyle.h>
#include <CoreText/CTRun.h>
#include <CoreText/CTStringAttributes.h>
#include <Foundation/NSProcessInfo.h>
#include <Foundation/NSString.h>

#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define MOUI_MACOS_CT_MAX_REASON 512

static int32_t moui_macos_ct_write_error(
    uint8_t *out, int32_t out_bytes, int32_t status, int32_t revision,
    int32_t arg_a, int32_t arg_b, const char *reason) {
  MouiShapingResponseHeader header;
  memset(&header, 0, sizeof(header));
  header.status = status;
  header.backend_code = MOUI_SHAPING_BACKEND_CORETEXT;
  header.revision = revision;
  header.metrics_kind = MOUI_SHAPING_METRICS_ABSENT;
  header.arg_a = arg_a;
  header.arg_b = arg_b;
  header.reason = reason;
  int32_t reason_len = reason == NULL ? 0 : (int32_t)strlen(reason);
  if (reason_len > MOUI_MACOS_CT_MAX_REASON) {
    reason_len = MOUI_MACOS_CT_MAX_REASON;
  }
  header.reason_len = reason_len;
  header.metrics_reason = "";
  header.metrics_reason_len = 0;
  return moui_shaping_write_response(out, out_bytes, &header, NULL);
}

static int32_t moui_macos_ct_is_combining_mark(uint32_t codepoint) {
  if ((codepoint >= 0x0300u && codepoint <= 0x036Fu) ||
      (codepoint >= 0x0483u && codepoint <= 0x0489u) ||
      (codepoint >= 0x0591u && codepoint <= 0x05BDu) ||
      (codepoint >= 0x0610u && codepoint <= 0x061Au) ||
      (codepoint >= 0x064Bu && codepoint <= 0x065Fu) ||
      codepoint == 0x0670u ||
      (codepoint >= 0x06D6u && codepoint <= 0x06EDu) ||
      (codepoint >= 0x08D3u && codepoint <= 0x08FFu) ||
      (codepoint >= 0x0900u && codepoint <= 0x0903u) ||
      (codepoint >= 0x093Au && codepoint <= 0x094Fu) ||
      (codepoint >= 0x0951u && codepoint <= 0x0957u) ||
      (codepoint >= 0x0962u && codepoint <= 0x0963u)) {
    return 1;
  }
  if ((codepoint >= 0x1AB0u && codepoint <= 0x1AFFu) ||
      (codepoint >= 0x1DC0u && codepoint <= 0x1DFFu) ||
      (codepoint >= 0x20D0u && codepoint <= 0x20FFu) ||
      (codepoint >= 0xFE20u && codepoint <= 0xFE2Fu)) {
    return 1;
  }
  return 0;
}

static int32_t moui_macos_ct_is_grapheme_joiner(uint32_t codepoint) {
  return codepoint == 0x200Du ||
         (codepoint >= 0xFE00u && codepoint <= 0xFE0Fu) ||
         (codepoint >= 0xE0100u && codepoint <= 0xE01EFu) ||
         (codepoint >= 0x1F3FBu && codepoint <= 0x1F3FFu);
}

static int32_t moui_macos_ct_snap_cluster_offset(
    const MouiShapingCodepoint *points, int32_t point_count,
    int32_t raw_offset, int32_t text_utf16_len) {
  if (raw_offset < 0 || raw_offset > text_utf16_len) {
    return -1;
  }
  int32_t match = -1;
  for (int32_t index = 0; index < point_count; index++) {
    const MouiShapingCodepoint *point = &points[index];
    if (point->utf16_offset == raw_offset) {
      match = index;
      break;
    }
    if (point->utf16_offset < raw_offset &&
        raw_offset < point->utf16_offset + point->utf16_width) {
      return point->utf16_offset;
    }
  }
  if (match >= 0) {
    if (!moui_macos_ct_is_combining_mark(points[match].codepoint)) {
      return points[match].utf16_offset;
    }
    int32_t base = match - 1;
    while (base >= 0 &&
           (moui_macos_ct_is_combining_mark(points[base].codepoint) ||
            moui_macos_ct_is_grapheme_joiner(points[base].codepoint))) {
      base -= 1;
    }
    if (base >= 0) {
      return points[base].utf16_offset;
    }
    return points[match].utf16_offset;
  }
  if (point_count > 0 && raw_offset == text_utf16_len &&
      moui_macos_ct_is_combining_mark(points[point_count - 1].codepoint)) {
    int32_t base = point_count - 2;
    while (base >= 0 &&
           (moui_macos_ct_is_combining_mark(points[base].codepoint) ||
            moui_macos_ct_is_grapheme_joiner(points[base].codepoint))) {
      base -= 1;
    }
    if (base >= 0) {
      return points[base].utf16_offset;
    }
  }
  return raw_offset;
}

static int32_t moui_macos_ct_nominal_glyph(CTFontRef font, uint32_t codepoint,
                                           CGGlyph *out_glyph) {
  UniChar characters[2];
  CFIndex count = 1;
  if (codepoint <= 0xFFFFu) {
    characters[0] = (UniChar)codepoint;
  } else {
    uint32_t value = codepoint - 0x10000u;
    characters[0] = (UniChar)(0xD800u + (value >> 10));
    characters[1] = (UniChar)(0xDC00u + (value & 0x3FFu));
    count = 2;
  }
  CGGlyph glyphs[2] = {0, 0};
  bool mapped = CTFontGetGlyphsForCharacters(font, characters, glyphs, count);
  if (mapped && glyphs[0] != 0) {
    *out_glyph = glyphs[0];
    return 1;
  }
  return 0;
}

static int32_t moui_macos_ct_glyph_flags(
    CTFontRef font, const MouiShapingCodepoint *points, int32_t point_count,
    const int32_t *clusters, const CGGlyph *glyph_ids, int32_t glyph_count,
    int32_t glyph_index, int32_t text_utf16_len) {
  int32_t cluster_start = clusters[glyph_index];
  int32_t segment_end = text_utf16_len;
  for (int32_t index = 0; index < glyph_count; index++) {
    int32_t cluster = clusters[index];
    if (cluster > cluster_start && cluster < segment_end) {
      segment_end = cluster;
    }
  }
  int32_t codepoint_count = 0;
  int32_t grapheme_count = 0;
  int32_t has_mark = 0;
  int32_t group_glyphs = 0;
  int32_t substitute = 0;
  CGGlyph nominal_ids[MOUI_SHAPING_MAX_TEXT_UTF16];
  int32_t nominal_count = 0;
  int32_t has_nominal = 0;
  for (int32_t index = 0; index < glyph_count; index++) {
    if (clusters[index] == cluster_start) {
      group_glyphs += 1;
    }
  }
  for (int32_t index = 0; index < point_count; index++) {
    const MouiShapingCodepoint *point = &points[index];
    if (point->utf16_offset < cluster_start ||
        point->utf16_offset >= segment_end) {
      continue;
    }
    codepoint_count += 1;
    if (moui_macos_ct_is_combining_mark(point->codepoint)) {
      has_mark = 1;
    } else if (!moui_macos_ct_is_grapheme_joiner(point->codepoint)) {
      grapheme_count += 1;
    }
    CGGlyph nominal = 0;
    if (moui_macos_ct_nominal_glyph(font, point->codepoint, &nominal)) {
      nominal_ids[nominal_count] = nominal;
      nominal_count += 1;
      has_nominal = 1;
    }
  }
  if (grapheme_count == 0 && codepoint_count > 0) {
    grapheme_count = 1;
  }
  int32_t glyph_id = (int32_t)glyph_ids[glyph_index];
  if (glyph_id != 0 && has_nominal) {
    int32_t matched = 0;
    for (int32_t index = 0; index < nominal_count; index++) {
      if ((int32_t)nominal_ids[index] == glyph_id) {
        matched = 1;
        break;
      }
    }
    if (!matched) {
      substitute = 1;
    }
  }
  int32_t ligature = group_glyphs == 1 && grapheme_count >= 2 ? 1 : 0;
  int32_t contextual =
      ligature ? 0 : ((codepoint_count >= 2 && group_glyphs > 1) || substitute);
  int32_t flags = 0;
  if (ligature) {
    flags |= MOUI_SHAPING_FLAG_LIGATURE;
  }
  if (has_mark) {
    flags |= MOUI_SHAPING_FLAG_MARK;
  }
  if (contextual) {
    flags |= MOUI_SHAPING_FLAG_CONTEXTUAL;
  }
  if (substitute) {
    flags |= MOUI_SHAPING_FLAG_SUBSTITUTE;
  }
  return flags;
}

static int32_t moui_macos_ct_create_feature_descriptor(
    CTFontDescriptorRef base, const MouiShapingRequest *request,
    CTFontDescriptorRef *out_descriptor) {
  int32_t feature_count = request->feature_count;
  const void **pairs = (const void **)malloc(
      sizeof(const void *) * (size_t)feature_count);
  if (pairs == NULL) {
    return MOUI_SHAPING_STATUS_RUNTIME_ERROR;
  }
  int32_t created = 0;
  for (int32_t index = 0; index < feature_count; index++) {
    CFStringRef tag = CFStringCreateWithBytes(
        kCFAllocatorDefault, (const UInt8 *)request->features[index].tag, 4,
        kCFStringEncodingUTF8, false);
    int32_t value = request->features[index].value;
    CFNumberRef number = CFNumberCreate(
        kCFAllocatorDefault, kCFNumberSInt32Type, &value);
    if (tag == NULL || number == NULL) {
      if (tag != NULL) {
        CFRelease(tag);
      }
      if (number != NULL) {
        CFRelease(number);
      }
      for (int32_t cleanup = 0; cleanup < created; cleanup++) {
        CFRelease(pairs[cleanup]);
      }
      free(pairs);
      return MOUI_SHAPING_STATUS_RUNTIME_ERROR;
    }
    const void *keys[2] = {
        (const void *)kCTFontOpenTypeFeatureTag,
        (const void *)kCTFontOpenTypeFeatureValue,
    };
    const void *values[2] = {(const void *)tag, (const void *)number};
    CFDictionaryRef pair = CFDictionaryCreate(
        kCFAllocatorDefault, keys, values, 2,
        &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    CFRelease(tag);
    CFRelease(number);
    if (pair == NULL) {
      for (int32_t cleanup = 0; cleanup < created; cleanup++) {
        CFRelease(pairs[cleanup]);
      }
      free(pairs);
      return MOUI_SHAPING_STATUS_RUNTIME_ERROR;
    }
    pairs[created] = (const void *)pair;
    created += 1;
  }
  CFArrayRef feature_array = CFArrayCreate(
      kCFAllocatorDefault, pairs, created, &kCFTypeArrayCallBacks);
  for (int32_t cleanup = 0; cleanup < created; cleanup++) {
    CFRelease(pairs[cleanup]);
  }
  free(pairs);
  if (feature_array == NULL) {
    return MOUI_SHAPING_STATUS_RUNTIME_ERROR;
  }
  CFMutableDictionaryRef attributes = CFDictionaryCreateMutable(
      kCFAllocatorDefault, 0, &kCFTypeDictionaryKeyCallBacks,
      &kCFTypeDictionaryValueCallBacks);
  if (attributes == NULL) {
    CFRelease(feature_array);
    return MOUI_SHAPING_STATUS_RUNTIME_ERROR;
  }
  CFDictionarySetValue(attributes, kCTFontFeatureSettingsAttribute,
                       feature_array);
  CFRelease(feature_array);
  CTFontDescriptorRef descriptor =
      CTFontDescriptorCreateCopyWithAttributes(base, attributes);
  CFRelease(attributes);
  if (descriptor == NULL) {
    return MOUI_SHAPING_STATUS_RUNTIME_ERROR;
  }
  *out_descriptor = descriptor;
  return MOUI_SHAPING_STATUS_OK;
}

static int32_t moui_macos_ct_load_font(const MouiShapingRequest *request,
                                       CTFontRef *out_font,
                                       const char **out_reason) {
  CFDataRef data = NULL;
  CFURLRef url = NULL;
  CFArrayRef descriptors = NULL;
  CTFontDescriptorRef matched = NULL;
  CTFontDescriptorRef final_descriptor = NULL;
  CTFontRef font = NULL;
  CFIndex descriptor_count = 0;
  int32_t status = MOUI_SHAPING_STATUS_OK;
  const char *reason = "";
  *out_font = NULL;
  *out_reason = "";

  if (request->font_kind == 3) {
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    reason =
        "CoreText bridge requires font bytes or a font file path; loaded face reference has no font payload";
    goto cleanup;
  }
  if (request->font_kind == 1) {
    data = CFDataCreate(kCFAllocatorDefault, request->font_bytes,
                        request->font_bytes_len);
    if (data == NULL) {
      status = MOUI_SHAPING_STATUS_RUNTIME_ERROR;
      reason = "CoreText bridge could not allocate font byte data";
      goto cleanup;
    }
    descriptors = CTFontManagerCreateFontDescriptorsFromData(data);
  } else if (request->font_kind == 2) {
    url = CFURLCreateFromFileSystemRepresentation(
        kCFAllocatorDefault, request->font_path, request->font_path_len,
        false);
    if (url == NULL) {
      status = MOUI_SHAPING_STATUS_INVALID_FONT;
      reason = "CoreText bridge could not create a URL for the font file path";
      goto cleanup;
    }
    descriptors = CTFontManagerCreateFontDescriptorsFromURL(url);
  } else {
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    reason = "CoreText bridge has no font bytes or font file path for this request";
    goto cleanup;
  }
  if (descriptors == NULL) {
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    reason =
        "font data is missing, unreadable, or CoreText did not return font descriptors";
    goto cleanup;
  }
  descriptor_count = CFArrayGetCount(descriptors);
  if (descriptor_count <= 0 ||
      (CFIndex)request->font_index >= descriptor_count) {
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    reason =
        "font data is malformed or the face index does not select a usable CoreText font descriptor";
    goto cleanup;
  }
  matched = (CTFontDescriptorRef)CFArrayGetValueAtIndex(
      descriptors, (CFIndex)request->font_index);
  if (matched == NULL) {
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    reason = "CoreText did not return a descriptor for the requested face index";
    goto cleanup;
  }
  if (request->feature_count > 0) {
    status = moui_macos_ct_create_feature_descriptor(matched, request,
                                                     &final_descriptor);
    if (status != MOUI_SHAPING_STATUS_OK) {
      reason =
          "CoreText bridge could not build the requested OpenType feature descriptor";
      goto cleanup;
    }
  } else {
    final_descriptor = (CTFontDescriptorRef)CFRetain(matched);
  }
  font = CTFontCreateWithFontDescriptor(
      final_descriptor, (CGFloat)request->point_size, NULL);
  if (font == NULL) {
    status = MOUI_SHAPING_STATUS_RUNTIME_ERROR;
    reason = "CoreText could not create a font handle from the descriptor";
    goto cleanup;
  }
  if (CTFontGetGlyphCount(font) <= 0) {
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    reason = "CoreText reported a font face with no glyphs";
    goto cleanup;
  }
  *out_font = font;
  font = NULL;

cleanup:
  if (font != NULL) {
    CFRelease(font);
  }
  if (final_descriptor != NULL) {
    CFRelease(final_descriptor);
  }
  if (descriptors != NULL) {
    CFRelease(descriptors);
  }
  if (url != NULL) {
    CFRelease(url);
  }
  if (data != NULL) {
    CFRelease(data);
  }
  *out_reason = reason;
  return status;
}

static int32_t moui_macos_ct_font_metrics(CTFontRef font, double *out_ascent,
                                          double *out_descent,
                                          const char **out_reason) {
  double ascent = (double)CTFontGetAscent(font);
  double descent = (double)CTFontGetDescent(font);
  if (descent < 0.0) {
    descent = -descent;
  }
  if (!isfinite(ascent) || !isfinite(descent) || ascent < 0.0 ||
      descent < 0.0) {
    *out_ascent = 0.0;
    *out_descent = 0.0;
    *out_reason = "CoreText font metrics are non-finite or negative";
    return MOUI_SHAPING_METRICS_ABSENT;
  }
  *out_ascent = ascent;
  *out_descent = descent;
  *out_reason = "";
  return MOUI_SHAPING_METRICS_PRESENT;
}

static int32_t moui_macos_ct_probe(uint8_t *out, int32_t out_bytes) {
  if (out == NULL || out_bytes <= 0) {
    return -1;
  }
  @autoreleasepool {
    NSString *os_version =
        [[NSProcessInfo processInfo] operatingSystemVersionString];
    if (os_version == nil || [os_version length] == 0) {
      const char *reason =
          "CoreText framework linked but macOS operating system version was not observed";
      return moui_shaping_write_probe(
          out, out_bytes, 2, MOUI_SHAPING_BACKEND_CORETEXT, "", 0, reason,
          (int32_t)strlen(reason));
    }
    NSString *version_string =
        [NSString stringWithFormat:@"CoreText system framework; macOS %@",
                                   os_version];
    const char *version = [version_string UTF8String];
    if (version == NULL || version[0] == '\0') {
      const char *reason =
          "CoreText framework linked but its macOS runtime version string was empty";
      return moui_shaping_write_probe(
          out, out_bytes, 2, MOUI_SHAPING_BACKEND_CORETEXT, "", 0, reason,
          (int32_t)strlen(reason));
    }
    int32_t version_len = (int32_t)strlen(version);
    if (version_len > MOUI_SHAPING_MAX_PROBE_VERSION_BYTES) {
      version_len = MOUI_SHAPING_MAX_PROBE_VERSION_BYTES;
    }
    return moui_shaping_write_probe(
        out, out_bytes, 1, MOUI_SHAPING_BACKEND_CORETEXT, version, version_len,
        "", 0);
  }
}

extern "C" int32_t moui_macos_shaping_probe(uint8_t *out, int32_t out_bytes) {
  return moui_macos_ct_probe(out, out_bytes);
}

extern "C" int32_t moui_macos_shaping_shape(const uint8_t *request_packet,
                                            int32_t request_len, uint8_t *out,
                                            int32_t out_bytes) {
  MouiShapingParsedRequest parsed;
  int32_t parse_status =
      moui_shaping_decode_request(request_packet, request_len, &parsed);
  if (parse_status != MOUI_SHAPING_STATUS_OK) {
    return moui_macos_ct_write_error(
        out, out_bytes, parsed.status, parsed.request.revision, parsed.arg_a,
        parsed.arg_b, parsed.reason);
  }
  MouiShapingRequest *request = &parsed.request;

  MouiShapingCodepoint *points = NULL;
  MouiShapingGlyphRecord *records = NULL;
  CGGlyph *glyph_ids = NULL;
  CGSize *advances = NULL;
  CGPoint *positions = NULL;
  CFIndex *string_indices = NULL;
  int32_t *clusters = NULL;
  CTFontRef font = NULL;
  CTParagraphStyleRef paragraph = NULL;
  CFStringRef cf_text = NULL;
  CFDictionaryRef attributes = NULL;
  CFAttributedStringRef attributed = NULL;
  CTLineRef line = NULL;
  int32_t point_count = 0;
  int32_t text_utf16_len = 0;
  int32_t decode_status = 0;
  double ascent = 0.0;
  double descent = 0.0;
  const char *metrics_reason = "";
  int32_t metrics_kind = MOUI_SHAPING_METRICS_ABSENT;
  CTWritingDirection direction = kCTWritingDirectionLeftToRight;
  CTParagraphStyleSetting direction_setting;
  const void *attribute_keys[2] = {
      (const void *)kCTFontAttributeName,
      (const void *)kCTParagraphStyleAttributeName,
  };
  const void *attribute_values[2] = {NULL, NULL};
  CFArrayRef runs = NULL;
  CFIndex run_count = 0;
  CFIndex total_glyphs = 0;
  int32_t glyph_count = 0;
  size_t allocation_count = 1;
  int32_t cursor = 0;
  double total_advance = 0.0;
  double pen_x = 0.0;
  MouiShapingResponseHeader header;
  int32_t result = -1;
  const char *load_reason = "";
  int32_t font_status =
      moui_macos_ct_load_font(request, &font, &load_reason);
  if (font_status != MOUI_SHAPING_STATUS_OK) {
    return moui_macos_ct_write_error(
        out, out_bytes, font_status, request->revision, 0, 0, load_reason);
  }

  points = (MouiShapingCodepoint *)malloc(
      sizeof(MouiShapingCodepoint) * MOUI_SHAPING_MAX_TEXT_UTF16);
  if (points == NULL) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, "CoreText bridge could not allocate the bounded codepoint buffer");
    goto cleanup;
  }
  decode_status = moui_shaping_decode_utf8_points(
      request->text, request->text_len, points, MOUI_SHAPING_MAX_TEXT_UTF16,
      &point_count, &text_utf16_len);
  if (decode_status != 0 ||
      text_utf16_len != request->text_utf16_len) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_MALFORMED_INPUT,
        request->revision, 0, 0,
        "CoreText bridge could not decode the bounded request text");
    goto cleanup;
  }

  metrics_kind =
      moui_macos_ct_font_metrics(font, &ascent, &descent, &metrics_reason);

  if (request->text_len == 0) {
    memset(&header, 0, sizeof(header));
    header.status = MOUI_SHAPING_STATUS_OK;
    header.backend_code = MOUI_SHAPING_BACKEND_CORETEXT;
    header.revision = request->revision;
    header.total_advance = 0.0;
    header.metrics_kind = metrics_kind;
    header.glyph_count = 0;
    header.reason = "";
    header.reason_len = 0;
    header.metrics_reason = metrics_reason;
    header.metrics_reason_len =
        metrics_kind == MOUI_SHAPING_METRICS_ABSENT
            ? (int32_t)strlen(metrics_reason)
            : 0;
    header.ascent = ascent;
    header.descent = descent;
    result = moui_shaping_write_response(out, out_bytes, &header, NULL);
    goto cleanup;
  }

  direction =
      request->direction == 0 ? kCTWritingDirectionLeftToRight
                              : kCTWritingDirectionRightToLeft;
  direction_setting.spec = kCTParagraphStyleSpecifierBaseWritingDirection;
  direction_setting.valueSize = sizeof(CTWritingDirection);
  direction_setting.value = &direction;
  paragraph = CTParagraphStyleCreate(&direction_setting, 1);
  if (paragraph == NULL) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, "CoreText could not create the requested paragraph direction");
    goto cleanup;
  }
  cf_text = CFStringCreateWithBytes(
      kCFAllocatorDefault, request->text, request->text_len,
      kCFStringEncodingUTF8, false);
  if (cf_text == NULL ||
      CFStringGetLength(cf_text) != text_utf16_len) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0,
        "CoreText could not create a UTF-16 string matching the source text");
    goto cleanup;
  }
  attribute_values[0] = (const void *)font;
  attribute_values[1] = (const void *)paragraph;
  attributes = CFDictionaryCreate(
      kCFAllocatorDefault, attribute_keys, attribute_values, 2,
      &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
  if (attributes == NULL) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, "CoreText could not create the attributed string attributes");
    goto cleanup;
  }
  attributed =
      CFAttributedStringCreate(kCFAllocatorDefault, cf_text, attributes);
  if (attributed == NULL) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, "CoreText could not create the attributed string");
    goto cleanup;
  }
  line = CTLineCreateWithAttributedString(attributed);
  if (line == NULL) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, "CoreText could not create a text line");
    goto cleanup;
  }
  runs = CTLineGetGlyphRuns(line);
  if (runs == NULL) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, "CoreText did not return glyph runs for the shaped line");
    goto cleanup;
  }
  run_count = CFArrayGetCount(runs);
  total_glyphs = 0;
  for (CFIndex run_index = 0; run_index < run_count; run_index++) {
    CTRunRef run = (CTRunRef)CFArrayGetValueAtIndex(runs, run_index);
    if (run == NULL) {
      result = moui_macos_ct_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
          0, 0, "CoreText returned a null glyph run");
      goto cleanup;
    }
    CFIndex run_glyph_count = CTRunGetGlyphCount(run);
    if (run_glyph_count < 0) {
      result = moui_macos_ct_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
          0, 0, "CoreText returned a negative glyph count");
      goto cleanup;
    }
    total_glyphs += run_glyph_count;
    if (total_glyphs > MOUI_SHAPING_MAX_GLYPHS) {
      int32_t reported_total =
          total_glyphs > 0x7FFFFFFF ? 0x7FFFFFFF : (int32_t)total_glyphs;
      result = moui_macos_ct_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_OVERSIZED_GLYPHS,
          request->revision, reported_total, MOUI_SHAPING_MAX_GLYPHS,
          "CoreText produced more glyphs than the bounded response permits");
      goto cleanup;
    }
  }
  if (total_glyphs != CTLineGetGlyphCount(line)) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, "CoreText line glyph count disagrees with its glyph runs");
    goto cleanup;
  }
  glyph_count = (int32_t)total_glyphs;
  allocation_count = glyph_count > 0 ? (size_t)glyph_count : (size_t)1;
  records = (MouiShapingGlyphRecord *)malloc(
      sizeof(MouiShapingGlyphRecord) * allocation_count);
  glyph_ids = (CGGlyph *)malloc(sizeof(CGGlyph) * allocation_count);
  advances = (CGSize *)malloc(sizeof(CGSize) * allocation_count);
  positions = (CGPoint *)malloc(sizeof(CGPoint) * allocation_count);
  string_indices = (CFIndex *)malloc(sizeof(CFIndex) * allocation_count);
  clusters = (int32_t *)malloc(sizeof(int32_t) * allocation_count);
  if (records == NULL || glyph_ids == NULL || advances == NULL ||
      positions == NULL || string_indices == NULL || clusters == NULL) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, "CoreText bridge could not allocate bounded glyph arrays");
    goto cleanup;
  }
  cursor = 0;
  for (CFIndex run_index = 0; run_index < run_count; run_index++) {
    CTRunRef run = (CTRunRef)CFArrayGetValueAtIndex(runs, run_index);
    CFIndex run_glyph_count = CTRunGetGlyphCount(run);
    if (run_glyph_count == 0) {
      continue;
    }
    CFRange range;
    range.location = 0;
    range.length = run_glyph_count;
    CTRunGetGlyphs(run, range, glyph_ids + cursor);
    CTRunGetAdvances(run, range, advances + cursor);
    CTRunGetPositions(run, range, positions + cursor);
    CTRunGetStringIndices(run, range, string_indices + cursor);
    cursor += (int32_t)run_glyph_count;
  }
  for (int32_t index = 0; index < glyph_count; index++) {
    if (string_indices[index] < 0 ||
        string_indices[index] > text_utf16_len ||
        string_indices[index] > 0x7FFFFFFF) {
      result = moui_macos_ct_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0,
          "CoreText returned a glyph string index outside the source text");
      goto cleanup;
    }
    int32_t cluster = moui_macos_ct_snap_cluster_offset(
        points, point_count, (int32_t)string_indices[index], text_utf16_len);
    if (cluster < 0 || cluster > text_utf16_len) {
      result = moui_macos_ct_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0,
          "CoreText glyph string index could not be mapped to a source cluster");
      goto cleanup;
    }
    clusters[index] = cluster;
  }
  total_advance = 0.0;
  pen_x = 0.0;
  for (int32_t index = 0; index < glyph_count; index++) {
    double x_advance = (double)advances[index].width;
    double y_advance = -(double)advances[index].height;
    double x_offset = (double)positions[index].x - pen_x;
    double y_offset = -(double)positions[index].y;
    if (!isfinite(x_advance) || !isfinite(y_advance) ||
        !isfinite(x_offset) || !isfinite(y_offset)) {
      result = moui_macos_ct_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0,
          "CoreText returned non-finite glyph positions or advances");
      goto cleanup;
    }
    int32_t flags = moui_macos_ct_glyph_flags(
        font, points, point_count, clusters, glyph_ids, glyph_count, index,
        text_utf16_len);
    MouiShapingGlyphRecord *record = &records[index];
    memset(record, 0, sizeof(*record));
    record->glyph_id = (int32_t)glyph_ids[index];
    record->cluster_offset = clusters[index];
    record->x_advance = x_advance;
    record->y_advance = y_advance;
    record->x_offset = x_offset;
    record->y_offset = y_offset;
    record->flags_mask = flags;
    total_advance += x_advance;
    pen_x += x_advance;
  }
  if (!isfinite(total_advance) || total_advance < 0.0) {
    result = moui_macos_ct_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, "CoreText shaped advances sum to a negative or non-finite width");
    goto cleanup;
  }
  memset(&header, 0, sizeof(header));
  header.status = MOUI_SHAPING_STATUS_OK;
  header.backend_code = MOUI_SHAPING_BACKEND_CORETEXT;
  header.revision = request->revision;
  header.total_advance = total_advance;
  header.metrics_kind = metrics_kind;
  header.glyph_count = glyph_count;
  header.reason = "";
  header.reason_len = 0;
  header.metrics_reason = metrics_reason;
  header.metrics_reason_len =
      metrics_kind == MOUI_SHAPING_METRICS_ABSENT
          ? (int32_t)strlen(metrics_reason)
          : 0;
  header.ascent = ascent;
  header.descent = descent;
  result = moui_shaping_write_response(
      out, out_bytes, &header, glyph_count > 0 ? records : NULL);

cleanup:
  free(clusters);
  free(string_indices);
  free(positions);
  free(advances);
  free(glyph_ids);
  free(records);
  free(points);
  if (line != NULL) {
    CFRelease(line);
  }
  if (attributed != NULL) {
    CFRelease(attributed);
  }
  if (attributes != NULL) {
    CFRelease(attributes);
  }
  if (cf_text != NULL) {
    CFRelease(cf_text);
  }
  if (paragraph != NULL) {
    CFRelease(paragraph);
  }
  if (font != NULL) {
    CFRelease(font);
  }
  return result;
}
