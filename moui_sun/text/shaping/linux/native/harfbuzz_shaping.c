// Linux HarfBuzz shaping bridge.
//
// This translation unit links only against the system libharfbuzz and libc.
// It consumes the bounded repository shaping request packet, uses HarfBuzz
// file/blob face loading, OpenType shaping, glyph positions and horizontal
// extents, and emits the bounded response packet consumed by the MoonBit
// adapter. Glyph ids and metrics are host-local observations for the supplied
// font bytes or font file.

#include "../../native/shaping_protocol.h"

#include <hb-ot.h>
#include <hb.h>

#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define MOUI_LINUX_HB_MAX_REASON 512

static int32_t moui_linux_hb_write_error(
    uint8_t *out, int32_t out_bytes, int32_t status, int32_t revision,
    int32_t arg_a, int32_t arg_b, const char *reason) {
  MouiShapingResponseHeader header;
  memset(&header, 0, sizeof(header));
  header.status = status;
  header.backend_code = MOUI_SHAPING_BACKEND_HARFBUZZ;
  header.revision = revision;
  header.metrics_kind = MOUI_SHAPING_METRICS_ABSENT;
  header.arg_a = arg_a;
  header.arg_b = arg_b;
  header.reason = reason;
  int32_t reason_len = reason == NULL ? 0 : (int32_t)strlen(reason);
  if (reason_len > MOUI_LINUX_HB_MAX_REASON) {
    reason_len = MOUI_LINUX_HB_MAX_REASON;
  }
  header.reason_len = reason_len;
  header.metrics_reason = "";
  header.metrics_reason_len = 0;
  return moui_shaping_write_response(out, out_bytes, &header, NULL);
}

static int32_t moui_linux_hb_is_combining_mark(hb_unicode_funcs_t *unicode,
                                               uint32_t codepoint) {
  hb_unicode_general_category_t category =
      hb_unicode_general_category(unicode, codepoint);
  return category == HB_UNICODE_GENERAL_CATEGORY_NON_SPACING_MARK ||
         category == HB_UNICODE_GENERAL_CATEGORY_SPACING_MARK ||
         category == HB_UNICODE_GENERAL_CATEGORY_ENCLOSING_MARK;
}

static int32_t moui_linux_hb_is_grapheme_joiner(uint32_t codepoint) {
  return codepoint == 0x200Du ||
         (codepoint >= 0xFE00u && codepoint <= 0xFE0Fu) ||
         (codepoint >= 0xE0100u && codepoint <= 0xE01EFu) ||
         (codepoint >= 0x1F3FBu && codepoint <= 0x1F3FFu);
}

static uint32_t moui_linux_hb_feature_tag(const MouiShapingFeatureSpec *feature) {
  return ((uint32_t)(uint8_t)feature->tag[0] << 24) |
         ((uint32_t)(uint8_t)feature->tag[1] << 16) |
         ((uint32_t)(uint8_t)feature->tag[2] << 8) |
         (uint32_t)(uint8_t)feature->tag[3];
}

static int32_t moui_linux_hb_cluster_segment(
    const MouiShapingCodepoint *points, int32_t point_count,
    const int32_t *utf16_clusters, int32_t glyph_count, int32_t start,
    int32_t text_utf16_len, int32_t *out_end, int32_t *out_codepoint_count,
    int32_t *out_grapheme_count, int32_t *out_has_mark) {
  int32_t end = text_utf16_len;
  int32_t codepoint_count = 0;
  int32_t grapheme_count = 0;
  int32_t has_mark = 0;
  for (int32_t index = 0; index < glyph_count; index++) {
    int32_t cluster = utf16_clusters[index];
    if (cluster > start && cluster < end) {
      end = cluster;
    }
  }
  for (int32_t index = 0; index < point_count; index++) {
    const MouiShapingCodepoint *point = &points[index];
    if (point->utf16_offset < start || point->utf16_offset >= end ||
        point->utf16_width <= 0) {
      continue;
    }
    codepoint_count += 1;
    uint32_t codepoint = point->codepoint;
    hb_unicode_funcs_t *unicode = hb_unicode_funcs_get_default();
    if (moui_linux_hb_is_combining_mark(unicode, codepoint)) {
      has_mark = 1;
    } else if (!moui_linux_hb_is_grapheme_joiner(codepoint)) {
      grapheme_count += 1;
    }
  }
  if (grapheme_count == 0 && codepoint_count > 0) {
    grapheme_count = 1;
  }
  *out_end = end;
  *out_codepoint_count = codepoint_count;
  *out_grapheme_count = grapheme_count;
  *out_has_mark = has_mark;
  return end;
}

static int32_t moui_linux_hb_glyph_flags(
    hb_font_t *font, const MouiShapingCodepoint *points, int32_t point_count,
    const int32_t *utf16_clusters, const hb_glyph_info_t *infos,
    int32_t glyph_count, int32_t glyph_index, int32_t cluster_start,
    int32_t text_utf16_len) {
  int32_t segment_end = text_utf16_len;
  int32_t codepoint_count = 0;
  int32_t grapheme_count = 0;
  int32_t has_mark = 0;
  moui_linux_hb_cluster_segment(
      points, point_count, utf16_clusters, glyph_count, cluster_start,
      text_utf16_len, &segment_end, &codepoint_count, &grapheme_count,
      &has_mark);
  int32_t group_glyphs = 0;
  int32_t has_nominal = 0;
  int32_t substitute = 0;
  hb_codepoint_t nominal_ids[MOUI_SHAPING_MAX_TEXT_UTF16];
  int32_t nominal_count = 0;
  for (int32_t index = 0; index < point_count; index++) {
    const MouiShapingCodepoint *point = &points[index];
    if (point->utf16_offset < cluster_start ||
        point->utf16_offset >= segment_end) {
      continue;
    }
    hb_codepoint_t nominal = 0;
    if (hb_font_get_nominal_glyph(font, point->codepoint, &nominal)) {
      nominal_ids[nominal_count] = nominal;
      if (nominal_count < MOUI_SHAPING_MAX_TEXT_UTF16) {
        nominal_count += 1;
      }
      has_nominal = 1;
    }
  }
  for (int32_t index = 0; index < glyph_count; index++) {
    if (infos[index].cluster != infos[glyph_index].cluster) {
      continue;
    }
    group_glyphs += 1;
  }
  uint32_t glyph_id = infos[glyph_index].codepoint;
  if (glyph_id != 0 && has_nominal) {
    int32_t matched = 0;
    for (int32_t index = 0; index < nominal_count; index++) {
      if (nominal_ids[index] == glyph_id) {
        matched = 1;
        break;
      }
    }
    if (!matched) {
      substitute = 1;
    }
  }
  int32_t ligature =
      group_glyphs == 1 && grapheme_count >= 2 ? 1 : 0;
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

int32_t moui_linux_shaping_probe(uint8_t *out, int32_t out_bytes) {
  if (out == NULL || out_bytes <= 0) {
    return -1;
  }
  const char *version = hb_version_string();
  if (version == NULL || version[0] == '\0') {
    static const char *reason = "linked libharfbuzz did not report a version";
    return moui_shaping_write_probe(
        out, out_bytes, 2, MOUI_SHAPING_BACKEND_HARFBUZZ, "", 0,
        reason, (int32_t)strlen(reason));
  }
  int32_t version_len = (int32_t)strlen(version);
  if (version_len > MOUI_SHAPING_MAX_PROBE_VERSION_BYTES) {
    version_len = MOUI_SHAPING_MAX_PROBE_VERSION_BYTES;
  }
  return moui_shaping_write_probe(
      out, out_bytes, 1, MOUI_SHAPING_BACKEND_HARFBUZZ, version, version_len,
      "", 0);
}

int32_t moui_linux_shaping_shape(const uint8_t *request_packet,
                                 int32_t request_len, uint8_t *out,
                                 int32_t out_bytes) {
  MouiShapingParsedRequest parsed;
  int32_t parse_status =
      moui_shaping_decode_request(request_packet, request_len, &parsed);
  if (parse_status != MOUI_SHAPING_STATUS_OK) {
    return moui_linux_hb_write_error(
        out, out_bytes, parsed.status, parsed.request.revision, parsed.arg_a,
        parsed.arg_b, parsed.reason);
  }
  MouiShapingRequest *request = &parsed.request;
  if (request->font_kind == 3) {
    return moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_INVALID_FONT,
        request->revision, 0, 0,
        "HarfBuzz bridge requires font bytes or a font file path; loaded face reference has no file payload");
  }

  hb_blob_t *blob = NULL;
  hb_face_t *face = NULL;
  hb_font_t *font = NULL;
  hb_buffer_t *buffer = NULL;
  MouiShapingCodepoint *points = NULL;
  MouiShapingGlyphRecord *records = NULL;
  int32_t *utf16_clusters = NULL;
  char *font_path = NULL;
  int32_t result = -1;

  points = (MouiShapingCodepoint *)malloc(
      sizeof(MouiShapingCodepoint) * MOUI_SHAPING_MAX_TEXT_UTF16);
  if (points == NULL) {
    return moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, "HarfBuzz bridge could not allocate the bounded codepoint buffer");
  }
  int32_t point_count = 0;
  int32_t text_utf16_len = 0;
  int32_t decode_status = moui_shaping_decode_utf8_points(
      request->text, request->text_len, points, MOUI_SHAPING_MAX_TEXT_UTF16,
      &point_count, &text_utf16_len);
  if (decode_status == -1) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_MALFORMED_INPUT,
        request->revision, 0, 0, "shaping request text is not valid UTF-8");
    goto cleanup;
  }
  if (decode_status != 0 ||
      text_utf16_len > MOUI_SHAPING_MAX_TEXT_UTF16) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_OVERSIZED_TEXT,
        request->revision, text_utf16_len, MOUI_SHAPING_MAX_TEXT_UTF16,
        "shaping request text exceeds the UTF-16 unit limit");
    goto cleanup;
  }

  if (request->font_kind == 1) {
    blob = hb_blob_create(
        (const char *)request->font_bytes, request->font_bytes_len,
        HB_MEMORY_MODE_READONLY, NULL, NULL);
  } else if (request->font_kind == 2) {
    font_path = (char *)malloc((size_t)request->font_path_len + 1);
    if (font_path == NULL) {
      result = moui_linux_hb_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0,
          "HarfBuzz bridge could not allocate the font path buffer");
      goto cleanup;
    }
    memcpy(font_path, request->font_path, (size_t)request->font_path_len);
    font_path[request->font_path_len] = '\0';
    blob = hb_blob_create_from_file(font_path);
  } else {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_INVALID_FONT,
        request->revision, 0, 0,
        "HarfBuzz bridge has no font bytes or font file path for this request");
    goto cleanup;
  }
  if (blob == NULL || hb_blob_get_length(blob) <= 0) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_INVALID_FONT,
        request->revision, 0, 0,
        "font data is missing, unreadable, or empty");
    goto cleanup;
  }
  face = hb_face_create(blob, (unsigned int)request->font_index);
  if (face == NULL) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_INVALID_FONT,
        request->revision, 0, 0, "HarfBuzz could not create a font face");
    goto cleanup;
  }
  unsigned int glyphs_in_face = hb_face_get_glyph_count(face);
  unsigned int units_per_em = hb_face_get_upem(face);
  if (glyphs_in_face == 0 || units_per_em == 0 || units_per_em > 65536) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_INVALID_FONT,
        request->revision, 0, 0,
        "font data is malformed or the face index does not select a usable face");
    goto cleanup;
  }
  font = hb_font_create(face);
  if (font == NULL) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
        request->revision, 0, 0, "HarfBuzz could not create a font handle");
    goto cleanup;
  }
  hb_ot_font_set_funcs(font);
  int32_t scale = (int32_t)(request->point_size * 64.0 + 0.5);
  if (scale < 1) {
    scale = 1;
  }
  hb_font_set_scale(font, scale, scale);
  hb_font_set_ptem(font, (float)request->point_size);

  buffer = hb_buffer_create();
  if (buffer == NULL) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
        request->revision, 0, 0,
        "HarfBuzz could not allocate a shaping buffer");
    goto cleanup;
  }
  hb_buffer_set_direction(
      buffer, request->direction == 0 ? HB_DIRECTION_LTR : HB_DIRECTION_RTL);
  hb_script_t script = hb_script_from_string(
      (const char *)request->script, request->script_len);
  if (script == HB_SCRIPT_INVALID) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_MALFORMED_INPUT,
        request->revision, 0, 0, "HarfBuzz does not recognize the script tag");
    goto cleanup;
  }
  hb_buffer_set_script(buffer, script);
  if (request->language_len > 0) {
    hb_buffer_set_language(
        buffer, hb_language_from_string(
                    (const char *)request->language, request->language_len));
  }
  hb_buffer_set_cluster_level(
      buffer, HB_BUFFER_CLUSTER_LEVEL_MONOTONE_GRAPHEMES);
  hb_buffer_add_utf8(
      buffer, (const char *)request->text, request->text_len, 0,
      request->text_len);

  hb_feature_t features[MOUI_SHAPING_MAX_FEATURES];
  for (int32_t index = 0; index < request->feature_count; index++) {
    features[index].tag = moui_linux_hb_feature_tag(&request->features[index]);
    features[index].value = (uint32_t)request->features[index].value;
    features[index].start = HB_FEATURE_GLOBAL_START;
    features[index].end = HB_FEATURE_GLOBAL_END;
  }
  hb_shape(
      font, buffer, request->feature_count > 0 ? features : NULL,
      (unsigned int)request->feature_count);

  unsigned int glyph_count_unsigned = hb_buffer_get_length(buffer);
  if (glyph_count_unsigned > MOUI_SHAPING_MAX_GLYPHS) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_OVERSIZED_GLYPHS,
        request->revision, (int32_t)glyph_count_unsigned,
        MOUI_SHAPING_MAX_GLYPHS,
        "HarfBuzz produced more glyphs than the bounded response permits");
    goto cleanup;
  }
  int32_t glyph_count = (int32_t)glyph_count_unsigned;
  hb_glyph_info_t *infos = NULL;
  hb_glyph_position_t *positions = NULL;
  if (glyph_count > 0) {
    unsigned int info_length = 0;
    unsigned int position_length = 0;
    infos = hb_buffer_get_glyph_infos(buffer, &info_length);
    positions = hb_buffer_get_glyph_positions(buffer, &position_length);
    if (info_length != glyph_count_unsigned ||
        position_length != glyph_count_unsigned) {
      result = moui_linux_hb_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0,
          "HarfBuzz glyph info and position lengths disagree");
      goto cleanup;
    }
    if (infos == NULL || positions == NULL) {
      result = moui_linux_hb_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0,
          "HarfBuzz did not return glyph info and position arrays");
      goto cleanup;
    }
  }

  records = (MouiShapingGlyphRecord *)malloc(
      sizeof(MouiShapingGlyphRecord) *
      (glyph_count > 0 ? (size_t)glyph_count : (size_t)1));
  utf16_clusters = (int32_t *)malloc(
      sizeof(int32_t) * (glyph_count > 0 ? (size_t)glyph_count : (size_t)1));
  if (records == NULL || utf16_clusters == NULL) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
        request->revision, 0, 0,
        "HarfBuzz bridge could not allocate bounded glyph records");
    goto cleanup;
  }
  for (int32_t index = 0; index < glyph_count; index++) {
    int32_t utf8_cluster = (int32_t)infos[index].cluster;
    if (utf8_cluster < 0 || utf8_cluster > request->text_len) {
      result = moui_linux_hb_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0,
          "HarfBuzz returned a glyph cluster outside the source text");
      goto cleanup;
    }
    int32_t cluster_offset = moui_shaping_utf16_offset_for_utf8(
        points, point_count, utf8_cluster, request->text_len);
    if (cluster_offset < 0 ||
        cluster_offset > text_utf16_len) {
      result = moui_linux_hb_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0,
          "HarfBuzz cluster could not be mapped to a UTF-16 source offset");
      goto cleanup;
    }
    utf16_clusters[index] = cluster_offset;
  }

  double total_advance = 0.0;
  for (int32_t index = 0; index < glyph_count; index++) {
    double x_advance = positions[index].x_advance / 64.0;
    double y_advance = -(positions[index].y_advance / 64.0);
    double x_offset = positions[index].x_offset / 64.0;
    double y_offset = -(positions[index].y_offset / 64.0);
    if (!isfinite(x_advance) || !isfinite(y_advance) ||
        !isfinite(x_offset) || !isfinite(y_offset)) {
      result = moui_linux_hb_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0,
          "HarfBuzz returned non-finite glyph positions");
      goto cleanup;
    }
    int32_t flags = moui_linux_hb_glyph_flags(
        font, points, point_count, utf16_clusters, infos, glyph_count, index,
        utf16_clusters[index], text_utf16_len);
    MouiShapingGlyphRecord *record = &records[index];
    memset(record, 0, sizeof(*record));
    record->glyph_id = (int32_t)infos[index].codepoint;
    record->cluster_offset = utf16_clusters[index];
    record->x_advance = x_advance;
    record->y_advance = y_advance;
    record->x_offset = x_offset;
    record->y_offset = y_offset;
    record->flags_mask = flags;
    total_advance += x_advance;
  }
  if (!isfinite(total_advance) || total_advance < 0.0) {
    result = moui_linux_hb_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
        request->revision, 0, 0,
        "HarfBuzz shaped advances sum to a negative or non-finite width");
    goto cleanup;
  }

  hb_font_extents_t extents;
  memset(&extents, 0, sizeof(extents));
  int32_t metrics_kind = MOUI_SHAPING_METRICS_ABSENT;
  double ascent = 0.0;
  double descent = 0.0;
  const char *metrics_reason = "HarfBuzz font does not expose horizontal extents";
  int32_t metrics_reason_len = (int32_t)strlen(metrics_reason);
  if (hb_font_get_h_extents(font, &extents)) {
    double extent_ascent = extents.ascender / 64.0;
    double extent_descent = extents.descender / 64.0;
    if (extent_descent < 0.0) {
      extent_descent = -extent_descent;
    }
    if (isfinite(extent_ascent) && isfinite(extent_descent) &&
        extent_ascent >= 0.0 && extent_descent >= 0.0) {
      metrics_kind = MOUI_SHAPING_METRICS_PRESENT;
      ascent = extent_ascent;
      descent = extent_descent;
      metrics_reason = "";
      metrics_reason_len = 0;
    }
  }

  MouiShapingResponseHeader header;
  memset(&header, 0, sizeof(header));
  header.status = MOUI_SHAPING_STATUS_OK;
  header.backend_code = MOUI_SHAPING_BACKEND_HARFBUZZ;
  header.revision = request->revision;
  header.total_advance = total_advance;
  header.metrics_kind = metrics_kind;
  header.glyph_count = glyph_count;
  header.reason = "";
  header.reason_len = 0;
  header.metrics_reason = metrics_reason;
  header.metrics_reason_len = metrics_reason_len;
  header.ascent = ascent;
  header.descent = descent;
  result = moui_shaping_write_response(
      out, out_bytes, &header, glyph_count > 0 ? records : NULL);

cleanup:
  free(font_path);
  free(utf16_clusters);
  free(records);
  free(points);
  if (buffer != NULL) {
    hb_buffer_destroy(buffer);
  }
  if (font != NULL) {
    hb_font_destroy(font);
  }
  if (face != NULL) {
    hb_face_destroy(face);
  }
  if (blob != NULL) {
    hb_blob_destroy(blob);
  }
  return result;
}
