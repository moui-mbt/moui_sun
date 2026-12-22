// Shared little-endian wire protocol for Sun text shaping native bridges.
//
// This header is repository-owned protocol plumbing. It does not vendor
// HarfBuzz, ICU, CoreText, or DirectWrite headers. Native shims include their
// host system headers separately and use these helpers to exchange bounded
// request, response, and availability-probe packets with MoonBit wrappers.

#ifndef MOUI_SUN_SHAPING_PROTOCOL_H
#define MOUI_SUN_SHAPING_PROTOCOL_H

#include <stdint.h>
#include <string.h>
#include <math.h>

#define MOUI_SHAPING_PROTOCOL_VERSION 1
#define MOUI_SHAPING_BACKEND_SIMPLIFIED 1
#define MOUI_SHAPING_BACKEND_HARFBUZZ 2
#define MOUI_SHAPING_BACKEND_CORETEXT 3
#define MOUI_SHAPING_BACKEND_DIRECTWRITE 4

#define MOUI_SHAPING_STATUS_OK 0
#define MOUI_SHAPING_STATUS_UNAVAILABLE 1
#define MOUI_SHAPING_STATUS_INVALID_FONT 2
#define MOUI_SHAPING_STATUS_MALFORMED_INPUT 3
#define MOUI_SHAPING_STATUS_OVERSIZED_TEXT 4
#define MOUI_SHAPING_STATUS_OVERSIZED_GLYPHS 5
#define MOUI_SHAPING_STATUS_OVERSIZED_FEATURES 6
#define MOUI_SHAPING_STATUS_RUNTIME_ERROR 7
#define MOUI_SHAPING_STATUS_STALE_REVISION 8

#define MOUI_SHAPING_METRICS_PRESENT 1
#define MOUI_SHAPING_METRICS_ABSENT 2

#define MOUI_SHAPING_FLAG_LIGATURE 1
#define MOUI_SHAPING_FLAG_MARK 2
#define MOUI_SHAPING_FLAG_CONTEXTUAL 4
#define MOUI_SHAPING_FLAG_SUBSTITUTE 8

#define MOUI_SHAPING_MAX_TEXT_UTF16 4096
#define MOUI_SHAPING_MAX_GLYPHS 4096
#define MOUI_SHAPING_MAX_FEATURES 64
#define MOUI_SHAPING_MAX_POINT_SIZE 1024.0
#define MOUI_SHAPING_MAX_FONT_BYTES 8388608
#define MOUI_SHAPING_MAX_FONT_PATH_BYTES 6144
#define MOUI_SHAPING_MAX_FACE_NAME_BYTES 768
#define MOUI_SHAPING_MAX_PROBE_VERSION_BYTES 512
#define MOUI_SHAPING_MAX_REASON_BYTES 512
#define MOUI_SHAPING_MAX_METRICS_REASON_BYTES 256

#define MOUI_SHAPING_PROBE_HEADER_BYTES 20
#define MOUI_SHAPING_RESPONSE_HEADER_BYTES 64
#define MOUI_SHAPING_GLYPH_RECORD_BYTES 44
#define MOUI_SHAPING_PROBE_CAPACITY 4096
#define MOUI_SHAPING_RESPONSE_CAPACITY 181056

typedef struct {
  const uint8_t *data;
  int32_t length;
  int32_t cursor;
  int32_t failed;
} MouiShapingReader;

typedef struct {
  uint8_t *data;
  int32_t length;
  int32_t cursor;
} MouiShapingWriter;

typedef struct {
  int32_t status;
  int32_t backend_code;
  int32_t revision;
  double total_advance;
  int32_t metrics_kind;
  int32_t glyph_count;
  int32_t arg_a;
  int32_t arg_b;
  double ascent;
  double descent;
  const char *reason;
  int32_t reason_len;
  const char *metrics_reason;
  int32_t metrics_reason_len;
} MouiShapingResponseHeader;

typedef struct {
  int32_t glyph_id;
  int32_t cluster_offset;
  double x_advance;
  double y_advance;
  double x_offset;
  double y_offset;
  int32_t flags_mask;
} MouiShapingGlyphRecord;

typedef struct {
  uint32_t codepoint;
  int32_t utf8_offset;
  int32_t utf16_offset;
  int32_t utf16_width;
} MouiShapingCodepoint;

typedef struct {
  char tag[4];
  int32_t value;
} MouiShapingFeatureSpec;

typedef struct {
  int32_t revision;
  int32_t direction;
  double point_size;
  const uint8_t *text;
  int32_t text_len;
  int32_t text_utf16_len;
  const uint8_t *script;
  int32_t script_len;
  const uint8_t *language;
  int32_t language_len;
  int32_t font_index;
  int32_t font_kind;
  const uint8_t *font_bytes;
  int32_t font_bytes_len;
  const uint8_t *font_path;
  int32_t font_path_len;
  const uint8_t *face_name;
  int32_t face_name_len;
  int32_t units_per_em;
  int32_t ascent_design;
  int32_t descent_design;
  MouiShapingFeatureSpec features[MOUI_SHAPING_MAX_FEATURES];
  int32_t feature_count;
} MouiShapingRequest;

typedef struct {
  MouiShapingRequest request;
  int32_t status;
  int32_t arg_a;
  int32_t arg_b;
  const char *reason;
  int32_t reason_len;
} MouiShapingParsedRequest;

static inline void moui_shaping_write_i32_le(uint8_t *out, int32_t value) {
  uint32_t bits = (uint32_t)value;
  out[0] = (uint8_t)(bits & 0xFFu);
  out[1] = (uint8_t)((bits >> 8) & 0xFFu);
  out[2] = (uint8_t)((bits >> 16) & 0xFFu);
  out[3] = (uint8_t)((bits >> 24) & 0xFFu);
}

static inline void moui_shaping_write_f64_le(uint8_t *out, double value) {
  uint64_t bits = 0;
  memcpy(&bits, &value, sizeof(bits));
  for (int32_t index = 0; index < 8; index++) {
    out[index] = (uint8_t)((bits >> (index * 8)) & 0xFFu);
  }
}

static inline int32_t moui_shaping_read_i32_le(const uint8_t *data) {
  uint32_t bits = (uint32_t)data[0] | ((uint32_t)data[1] << 8) |
                  ((uint32_t)data[2] << 16) | ((uint32_t)data[3] << 24);
  return (int32_t)bits;
}

static inline double moui_shaping_read_f64_le(const uint8_t *data) {
  uint64_t bits = 0;
  for (int32_t index = 0; index < 8; index++) {
    bits |= ((uint64_t)data[index]) << (index * 8);
  }
  double value = 0.0;
  memcpy(&value, &bits, sizeof(value));
  return value;
}

static inline void moui_shaping_reader_init(
    MouiShapingReader *reader, const uint8_t *data, int32_t length) {
  reader->data = data;
  reader->length = length;
  reader->cursor = 0;
  reader->failed = (data == NULL || length < 0);
}

static inline int32_t moui_shaping_reader_read_i32(MouiShapingReader *reader) {
  if (reader->failed || reader->cursor < 0 ||
      reader->cursor + 4 > reader->length) {
    reader->failed = 1;
    return 0;
  }
  int32_t value = moui_shaping_read_i32_le(reader->data + reader->cursor);
  reader->cursor += 4;
  return value;
}

static inline double moui_shaping_reader_read_f64(MouiShapingReader *reader) {
  if (reader->failed || reader->cursor < 0 ||
      reader->cursor + 8 > reader->length) {
    reader->failed = 1;
    return 0.0;
  }
  double value = moui_shaping_read_f64_le(reader->data + reader->cursor);
  reader->cursor += 8;
  return value;
}

static inline int32_t moui_shaping_reader_read_prefixed_bytes(
    MouiShapingReader *reader, const uint8_t **out, int32_t *out_len,
    int32_t max_bytes) {
  if (reader->failed) {
    return 0;
  }
  int32_t length = moui_shaping_reader_read_i32(reader);
  if (reader->failed) {
    return 0;
  }
  if (length < 0 || length > max_bytes || reader->cursor < 0 ||
      reader->cursor + length > reader->length) {
    reader->failed = 1;
    return 0;
  }
  *out = reader->data + reader->cursor;
  *out_len = length;
  reader->cursor += length;
  return 1;
}

static inline int32_t moui_shaping_reader_read_declared_bytes(
    MouiShapingReader *reader, int32_t declared_length,
    const uint8_t **out, int32_t *out_len, int32_t max_bytes) {
  if (reader->failed) {
    return 0;
  }
  if (declared_length < 0 || declared_length > max_bytes ||
      reader->cursor < 0 ||
      reader->cursor + declared_length > reader->length) {
    reader->failed = 1;
    return 0;
  }
  *out = reader->data + reader->cursor;
  *out_len = declared_length;
  reader->cursor += declared_length;
  return 1;
}

static inline void moui_shaping_writer_init(
    MouiShapingWriter *writer, uint8_t *data, int32_t length) {
  writer->data = data;
  writer->length = length;
  writer->cursor = 0;
}

static inline int32_t moui_shaping_writer_write_i32(
    MouiShapingWriter *writer, int32_t value) {
  if (writer->data == NULL || writer->cursor < 0 ||
      writer->cursor + 4 > writer->length) {
    return 0;
  }
  moui_shaping_write_i32_le(writer->data + writer->cursor, value);
  writer->cursor += 4;
  return 1;
}

static inline int32_t moui_shaping_writer_write_f64(
    MouiShapingWriter *writer, double value) {
  if (writer->data == NULL || writer->cursor < 0 ||
      writer->cursor + 8 > writer->length) {
    return 0;
  }
  moui_shaping_write_f64_le(writer->data + writer->cursor, value);
  writer->cursor += 8;
  return 1;
}

static inline int32_t moui_shaping_writer_write_bytes(
    MouiShapingWriter *writer, const uint8_t *bytes, int32_t length) {
  if (writer->data == NULL || writer->cursor < 0 || bytes == NULL ||
      length < 0 || writer->cursor + length > writer->length) {
    return 0;
  }
  if (length > 0) {
    memcpy(writer->data + writer->cursor, bytes, (size_t)length);
  }
  writer->cursor += length;
  return 1;
}

static inline int32_t moui_shaping_write_probe(
    uint8_t *out, int32_t out_bytes, int32_t availability, int32_t backend_code,
    const char *version, int32_t version_len, const char *reason,
    int32_t reason_len) {
  if (version_len < 0 || version_len > MOUI_SHAPING_MAX_PROBE_VERSION_BYTES ||
      reason_len < 0 || reason_len > MOUI_SHAPING_MAX_REASON_BYTES) {
    return -1;
  }
  MouiShapingWriter writer;
  moui_shaping_writer_init(&writer, out, out_bytes);
  if (!moui_shaping_writer_write_i32(&writer, MOUI_SHAPING_PROTOCOL_VERSION) ||
      !moui_shaping_writer_write_i32(&writer, availability) ||
      !moui_shaping_writer_write_i32(&writer, backend_code) ||
      !moui_shaping_writer_write_i32(&writer, version_len) ||
      !moui_shaping_writer_write_i32(&writer, reason_len) ||
      !moui_shaping_writer_write_bytes(
          &writer, (const uint8_t *)version, version_len) ||
      !moui_shaping_writer_write_bytes(
          &writer, (const uint8_t *)reason, reason_len)) {
    return -1;
  }
  return writer.cursor;
}

static inline int32_t moui_shaping_write_response(
    uint8_t *out, int32_t out_bytes, const MouiShapingResponseHeader *header,
    const MouiShapingGlyphRecord *glyphs) {
  if (header == NULL || header->reason_len < 0 ||
      header->reason_len > MOUI_SHAPING_MAX_REASON_BYTES ||
      header->metrics_reason_len < 0 ||
      header->metrics_reason_len > MOUI_SHAPING_MAX_METRICS_REASON_BYTES ||
      header->glyph_count < 0 ||
      header->glyph_count > MOUI_SHAPING_MAX_GLYPHS) {
    return -1;
  }
  int32_t expected = MOUI_SHAPING_RESPONSE_HEADER_BYTES + header->reason_len +
                     header->metrics_reason_len +
                     header->glyph_count * MOUI_SHAPING_GLYPH_RECORD_BYTES;
  if (out == NULL || expected > out_bytes) {
    return -1;
  }
  MouiShapingWriter writer;
  moui_shaping_writer_init(&writer, out, out_bytes);
  if (!moui_shaping_writer_write_i32(&writer, MOUI_SHAPING_PROTOCOL_VERSION) ||
      !moui_shaping_writer_write_i32(&writer, header->status) ||
      !moui_shaping_writer_write_i32(&writer, header->backend_code) ||
      !moui_shaping_writer_write_i32(&writer, header->revision) ||
      !moui_shaping_writer_write_f64(&writer, header->total_advance) ||
      !moui_shaping_writer_write_i32(&writer, header->metrics_kind) ||
      !moui_shaping_writer_write_i32(&writer, header->glyph_count) ||
      !moui_shaping_writer_write_i32(&writer, header->arg_a) ||
      !moui_shaping_writer_write_i32(&writer, header->arg_b) ||
      !moui_shaping_writer_write_i32(&writer, header->reason_len) ||
      !moui_shaping_writer_write_i32(&writer, header->metrics_reason_len) ||
      !moui_shaping_writer_write_f64(&writer, header->ascent) ||
      !moui_shaping_writer_write_f64(&writer, header->descent) ||
      !moui_shaping_writer_write_bytes(
          &writer, (const uint8_t *)header->reason, header->reason_len) ||
      !moui_shaping_writer_write_bytes(
          &writer, (const uint8_t *)header->metrics_reason,
          header->metrics_reason_len)) {
    return -1;
  }
  if (header->glyph_count > 0 && glyphs == NULL) {
    return -1;
  }
  for (int32_t index = 0; index < header->glyph_count; index++) {
    const MouiShapingGlyphRecord *record = glyphs + index;
    if (!moui_shaping_writer_write_i32(&writer, record->glyph_id) ||
        !moui_shaping_writer_write_i32(&writer, record->cluster_offset) ||
        !moui_shaping_writer_write_f64(&writer, record->x_advance) ||
        !moui_shaping_writer_write_f64(&writer, record->y_advance) ||
        !moui_shaping_writer_write_f64(&writer, record->x_offset) ||
        !moui_shaping_writer_write_f64(&writer, record->y_offset) ||
        !moui_shaping_writer_write_i32(&writer, record->flags_mask)) {
      return -1;
    }
  }
  return writer.cursor;
}

static inline int32_t moui_shaping_decode_utf8_points(
    const uint8_t *bytes, int32_t byte_len, MouiShapingCodepoint *points,
    int32_t point_capacity, int32_t *out_count, int32_t *out_utf16_len) {
  if (bytes == NULL || byte_len <= 0) {
    *out_count = 0;
    *out_utf16_len = 0;
    return 0;
  }
  if (points == NULL || point_capacity <= 0) {
    return -1;
  }
  int32_t count = 0;
  int32_t cursor = 0;
  int32_t utf16_len = 0;
  while (cursor < byte_len) {
    uint8_t lead = bytes[cursor];
    uint32_t codepoint = 0;
    int32_t width = 1;
    int32_t utf16_width = 1;
    if (lead < 0x80u) {
      codepoint = lead;
    } else if (lead >= 0xC2u && lead <= 0xDFu) {
      if (cursor + 1 >= byte_len ||
          (bytes[cursor + 1] & 0xC0u) != 0x80u) {
        return -1;
      }
      codepoint = ((uint32_t)(lead & 0x1Fu) << 6) |
                  (uint32_t)(bytes[cursor + 1] & 0x3Fu);
      width = 2;
    } else if (lead >= 0xE0u && lead <= 0xEFu) {
      if (cursor + 2 >= byte_len ||
          (bytes[cursor + 1] & 0xC0u) != 0x80u ||
          (bytes[cursor + 2] & 0xC0u) != 0x80u) {
        return -1;
      }
      uint8_t second = bytes[cursor + 1];
      if ((lead == 0xE0u && second < 0xA0u) ||
          (lead == 0xEDu && second > 0x9Fu)) {
        return -1;
      }
      codepoint = ((uint32_t)(lead & 0x0Fu) << 12) |
                  ((uint32_t)(second & 0x3Fu) << 6) |
                  (uint32_t)(bytes[cursor + 2] & 0x3Fu);
      width = 3;
      if (codepoint >= 0xD800u && codepoint <= 0xDFFFu) {
        return -1;
      }
    } else if (lead >= 0xF0u && lead <= 0xF4u) {
      if (cursor + 3 >= byte_len ||
          (bytes[cursor + 1] & 0xC0u) != 0x80u ||
          (bytes[cursor + 2] & 0xC0u) != 0x80u ||
          (bytes[cursor + 3] & 0xC0u) != 0x80u) {
        return -1;
      }
      uint8_t second = bytes[cursor + 1];
      if ((lead == 0xF0u && second < 0x90u) ||
          (lead == 0xF4u && second > 0x8Fu)) {
        return -1;
      }
      codepoint = ((uint32_t)(lead & 0x07u) << 18) |
                  ((uint32_t)(second & 0x3Fu) << 12) |
                  ((uint32_t)(bytes[cursor + 2] & 0x3Fu) << 6) |
                  (uint32_t)(bytes[cursor + 3] & 0x3Fu);
      width = 4;
      utf16_width = 2;
      if (codepoint < 0x10000u || codepoint > 0x10FFFFu) {
        return -1;
      }
    } else {
      return -1;
    }
    if (count >= point_capacity) {
      return -2;
    }
    utf16_len += utf16_width;
    points[count].codepoint = codepoint;
    points[count].utf8_offset = cursor;
    points[count].utf16_offset = utf16_len - utf16_width;
    points[count].utf16_width = utf16_width;
    count += 1;
    if (utf16_len > MOUI_SHAPING_MAX_TEXT_UTF16) {
      *out_count = count;
      *out_utf16_len = utf16_len;
      return -2;
    }
    cursor += width;
  }
  *out_count = count;
  *out_utf16_len = utf16_len;
  return 0;
}

static inline int32_t moui_shaping_utf16_offset_for_utf8(
    const MouiShapingCodepoint *points, int32_t count, int32_t byte_offset,
    int32_t byte_len) {
  if (byte_offset <= 0 || count <= 0) {
    return 0;
  }
  if (byte_offset >= byte_len) {
    return points[count - 1].utf16_offset + points[count - 1].utf16_width;
  }
  int32_t low = 0;
  int32_t high = count;
  while (low < high) {
    int32_t middle = low + (high - low) / 2;
    if (points[middle].utf8_offset == byte_offset) {
      return points[middle].utf16_offset;
    }
    if (points[middle].utf8_offset < byte_offset) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  if (low > 0 && low <= count) {
    return points[low - 1].utf16_offset;
  }
  return 0;
}

static inline int32_t moui_shaping_is_ascii_letter(uint8_t value) {
  return (value >= 0x41u && value <= 0x5Au) ||
         (value >= 0x61u && value <= 0x7Au);
}

static inline int32_t moui_shaping_is_ascii_digit(uint8_t value) {
  return value >= 0x30u && value <= 0x39u;
}

static inline void moui_shaping_set_parse_error(
    MouiShapingParsedRequest *parsed, int32_t status, int32_t arg_a,
    int32_t arg_b, const char *reason) {
  parsed->status = status;
  parsed->arg_a = arg_a;
  parsed->arg_b = arg_b;
  parsed->reason = reason;
  parsed->reason_len = reason == NULL ? 0 : (int32_t)strlen(reason);
}

static inline int32_t moui_shaping_validate_utf8_bounded(
    const uint8_t *bytes, int32_t byte_len, int32_t max_utf16,
    int32_t *out_utf16_len) {
  MouiShapingCodepoint points[MOUI_SHAPING_MAX_TEXT_UTF16];
  int32_t count = 0;
  int32_t utf16_len = 0;
  int32_t status = moui_shaping_decode_utf8_points(
      bytes, byte_len, points, MOUI_SHAPING_MAX_TEXT_UTF16, &count,
      &utf16_len);
  if (out_utf16_len != NULL) {
    *out_utf16_len = utf16_len;
  }
  if (status == -1) {
    return -1;
  }
  if (status != 0 || utf16_len > max_utf16) {
    return -2;
  }
  return 0;
}

static inline int32_t moui_shaping_decode_request(
    const uint8_t *packet, int32_t packet_len,
    MouiShapingParsedRequest *parsed) {
  if (parsed == NULL) {
    return MOUI_SHAPING_STATUS_MALFORMED_INPUT;
  }
  memset(parsed, 0, sizeof(*parsed));
  parsed->request.font_kind = -1;
  if (packet == NULL || packet_len <= 0) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request packet is empty");
    return parsed->status;
  }
  MouiShapingReader reader;
  moui_shaping_reader_init(&reader, packet, packet_len);
  int32_t version = moui_shaping_reader_read_i32(&reader);
  int32_t revision = moui_shaping_reader_read_i32(&reader);
  int32_t direction = moui_shaping_reader_read_i32(&reader);
  double point_size = moui_shaping_reader_read_f64(&reader);
  parsed->request.revision = revision;
  if (reader.failed) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request packet ended before its fixed fields");
    return parsed->status;
  }
  if (version != MOUI_SHAPING_PROTOCOL_VERSION) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "unsupported shaping request protocol version");
    return parsed->status;
  }
  if (direction != 0 && direction != 1) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request direction code is invalid");
    return parsed->status;
  }
  if (!isfinite(point_size) || point_size <= 0.0 ||
      point_size > MOUI_SHAPING_MAX_POINT_SIZE) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "point size must be finite and within 0..1024");
    return parsed->status;
  }
  parsed->request.direction = direction;
  parsed->request.point_size = point_size;

  const uint8_t *text = NULL;
  int32_t text_len = 0;
  if (!moui_shaping_reader_read_prefixed_bytes(
          &reader, &text, &text_len, MOUI_SHAPING_MAX_TEXT_UTF16 * 4)) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request text is missing or exceeds the byte bound");
    return parsed->status;
  }
  MouiShapingCodepoint text_points[MOUI_SHAPING_MAX_TEXT_UTF16];
  int32_t text_count = 0;
  int32_t text_utf16_len = 0;
  int32_t text_status = moui_shaping_decode_utf8_points(
      text, text_len, text_points, MOUI_SHAPING_MAX_TEXT_UTF16, &text_count,
      &text_utf16_len);
  if (text_status == -1) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request text is not valid UTF-8");
    return parsed->status;
  }
  if (text_status != 0 ||
      text_utf16_len > MOUI_SHAPING_MAX_TEXT_UTF16) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_OVERSIZED_TEXT, text_utf16_len,
        MOUI_SHAPING_MAX_TEXT_UTF16,
        "shaping request text exceeds the UTF-16 unit limit");
    return parsed->status;
  }
  parsed->request.text = text;
  parsed->request.text_len = text_len;
  parsed->request.text_utf16_len = text_utf16_len;

  const uint8_t *script = NULL;
  int32_t script_len = 0;
  if (!moui_shaping_reader_read_prefixed_bytes(
          &reader, &script, &script_len, 32)) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request script tag is missing");
    return parsed->status;
  }
  if (script_len != 4) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "script tag must be four ISO 15924 ASCII letters");
    return parsed->status;
  }
  for (int32_t index = 0; index < 4; index++) {
    if (!moui_shaping_is_ascii_letter(script[index])) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "script tag must contain only ASCII letters");
      return parsed->status;
    }
  }
  parsed->request.script = script;
  parsed->request.script_len = script_len;

  const uint8_t *language = NULL;
  int32_t language_len = 0;
  if (!moui_shaping_reader_read_prefixed_bytes(
          &reader, &language, &language_len, 128)) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request language tag is missing");
    return parsed->status;
  }
  if (language_len > 64) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "language tag exceeds 64 characters");
    return parsed->status;
  }
  for (int32_t index = 0; index < language_len; index++) {
    uint8_t value = language[index];
    if (!(moui_shaping_is_ascii_letter(value) ||
          moui_shaping_is_ascii_digit(value) || value == 0x2Du ||
          value == 0x5Fu)) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "language tag contains a non-BCP47 ASCII character");
      return parsed->status;
    }
  }
  parsed->request.language = language;
  parsed->request.language_len = language_len;

  int32_t font_index = moui_shaping_reader_read_i32(&reader);
  int32_t font_kind = moui_shaping_reader_read_i32(&reader);
  if (reader.failed) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request font header is truncated");
    return parsed->status;
  }
  if (font_index < 0 || font_index > 65535) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_INVALID_FONT, 0, 0,
        "font face index is outside 0..65535");
    return parsed->status;
  }
  parsed->request.font_index = font_index;
  parsed->request.font_kind = font_kind;
  if (font_kind == 1) {
    const uint8_t *font_bytes = NULL;
    int32_t font_bytes_len = 0;
    if (!moui_shaping_reader_read_prefixed_bytes(
            &reader, &font_bytes, &font_bytes_len,
            MOUI_SHAPING_MAX_FONT_BYTES)) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "shaping request font bytes are truncated or oversized");
      return parsed->status;
    }
    if (font_bytes_len <= 0) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_INVALID_FONT, 0, 0,
          "font bytes are empty");
      return parsed->status;
    }
    parsed->request.font_bytes = font_bytes;
    parsed->request.font_bytes_len = font_bytes_len;
  } else if (font_kind == 2) {
    const uint8_t *font_path = NULL;
    int32_t font_path_len = 0;
    int32_t path_utf16_len = 0;
    if (!moui_shaping_reader_read_prefixed_bytes(
            &reader, &font_path, &font_path_len,
            MOUI_SHAPING_MAX_FONT_PATH_BYTES)) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "shaping request font file path is truncated or oversized");
      return parsed->status;
    }
    if (font_path_len <= 0) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_INVALID_FONT, 0, 0,
          "font file path is empty");
      return parsed->status;
    }
    for (int32_t index = 0; index < font_path_len; index++) {
      if (font_path[index] == 0) {
        moui_shaping_set_parse_error(
            parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
            "font file path contains a NUL byte");
        return parsed->status;
      }
    }
    int32_t path_status = moui_shaping_validate_utf8_bounded(
        font_path, font_path_len, 2048, &path_utf16_len);
    if (path_status == -1) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "font file path is not valid UTF-8");
      return parsed->status;
    }
    if (path_status != 0) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_INVALID_FONT, 0, 0,
          "font file path exceeds 2048 UTF-16 units");
      return parsed->status;
    }
    parsed->request.font_path = font_path;
    parsed->request.font_path_len = font_path_len;
  } else if (font_kind == 3) {
    const uint8_t *face_name = NULL;
    int32_t face_name_len = 0;
    int32_t name_utf16_len = 0;
    if (!moui_shaping_reader_read_prefixed_bytes(
            &reader, &face_name, &face_name_len,
            MOUI_SHAPING_MAX_FACE_NAME_BYTES)) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "shaping request loaded face name is truncated or oversized");
      return parsed->status;
    }
    int32_t name_status = moui_shaping_validate_utf8_bounded(
        face_name, face_name_len, 256, &name_utf16_len);
    if (name_status == -1) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "loaded face name is not valid UTF-8");
      return parsed->status;
    }
    if (name_status != 0 || name_utf16_len <= 0) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_INVALID_FONT, 0, 0,
          "loaded face reference is empty or exceeds 256 UTF-16 units");
      return parsed->status;
    }
    int32_t units_per_em = moui_shaping_reader_read_i32(&reader);
    int32_t ascent_design = moui_shaping_reader_read_i32(&reader);
    int32_t descent_design = moui_shaping_reader_read_i32(&reader);
    if (reader.failed) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "loaded face metrics are truncated");
      return parsed->status;
    }
    if (units_per_em <= 0 || units_per_em > 65536 ||
        ascent_design < 0 || descent_design < 0) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_INVALID_FONT, 0, 0,
          "loaded face units_per_em or metrics are invalid");
      return parsed->status;
    }
    parsed->request.face_name = face_name;
    parsed->request.face_name_len = face_name_len;
    parsed->request.units_per_em = units_per_em;
    parsed->request.ascent_design = ascent_design;
    parsed->request.descent_design = descent_design;
  } else {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request has an unknown font source kind");
    return parsed->status;
  }

  int32_t feature_count = moui_shaping_reader_read_i32(&reader);
  if (reader.failed) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request feature count is truncated");
    return parsed->status;
  }
  if (feature_count < 0) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request feature count is negative");
    return parsed->status;
  }
  if (feature_count > MOUI_SHAPING_MAX_FEATURES) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_OVERSIZED_FEATURES, feature_count,
        MOUI_SHAPING_MAX_FEATURES,
        "shaping request feature list exceeds the bounded limit");
    return parsed->status;
  }
  for (int32_t index = 0; index < feature_count; index++) {
    const uint8_t *tag = NULL;
    int32_t tag_len = 0;
    if (!moui_shaping_reader_read_prefixed_bytes(
            &reader, &tag, &tag_len, 4)) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "shaping request feature tag is missing or exceeds four bytes");
      return parsed->status;
    }
    if (tag_len != 4) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "OpenType feature tags must be exactly four ASCII characters");
      return parsed->status;
    }
    for (int32_t offset = 0; offset < 4; offset++) {
      if (tag[offset] < 0x20u || tag[offset] > 0x7Eu) {
        moui_shaping_set_parse_error(
            parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
            "OpenType feature tag contains a non-printable ASCII character");
        return parsed->status;
      }
      parsed->request.features[index].tag[offset] = (char)tag[offset];
    }
    int32_t value = moui_shaping_reader_read_i32(&reader);
    if (reader.failed) {
      moui_shaping_set_parse_error(
          parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
          "shaping request feature value is truncated");
      return parsed->status;
    }
    parsed->request.features[index].value = value;
  }
  parsed->request.feature_count = feature_count;
  if (reader.cursor != packet_len) {
    moui_shaping_set_parse_error(
        parsed, MOUI_SHAPING_STATUS_MALFORMED_INPUT, 0, 0,
        "shaping request packet has trailing bytes");
    return parsed->status;
  }
  parsed->status = MOUI_SHAPING_STATUS_OK;
  parsed->reason = "";
  parsed->reason_len = 0;
  return parsed->status;
}

#endif
