// Desktop system shaping runtime proof driver.
//
// This C driver links a repository platform bridge (HarfBuzz, CoreText, or
// DirectWrite) against the host system library and exercises the same bounded
// request/response protocol used by the MoonBit adapter. Backend identity is a
// compile-time route choice supplied by the build script; the driver verifies
// that the linked bridge reports that exact identity. It emits host-local
// observations only: actual glyph ids and metrics come from the supplied
// system font file and are never claimed as cross-platform identity.

#include "../../moui_sun/text/shaping/native/shaping_protocol.h"

#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifndef MOUI_SHAPING_PROBE_SYMBOL
#define MOUI_SHAPING_PROBE_SYMBOL moui_linux_shaping_probe
#endif

#ifndef MOUI_SHAPING_SHAPE_SYMBOL
#define MOUI_SHAPING_SHAPE_SYMBOL moui_linux_shaping_shape
#endif

#ifndef MOUI_SHAPING_BACKEND_CODE
#define MOUI_SHAPING_BACKEND_CODE MOUI_SHAPING_BACKEND_HARFBUZZ
#endif

extern int32_t MOUI_SHAPING_PROBE_SYMBOL(uint8_t *out, int32_t out_bytes);
extern int32_t MOUI_SHAPING_SHAPE_SYMBOL(const uint8_t *request_packet,
                                         int32_t request_len, uint8_t *out,
                                         int32_t out_bytes);

typedef struct {
  uint8_t *data;
  int32_t capacity;
  int32_t cursor;
  int32_t failed;
} PacketBuilder;

static void builder_init(PacketBuilder *builder, uint8_t *data,
                         int32_t capacity) {
  builder->data = data;
  builder->capacity = capacity;
  builder->cursor = 0;
  builder->failed = 0;
}

static void builder_i32(PacketBuilder *builder, int32_t value) {
  if (builder->failed || builder->cursor < 0 ||
      builder->cursor + 4 > builder->capacity) {
    builder->failed = 1;
    return;
  }
  uint32_t bits = (uint32_t)value;
  uint8_t *out = builder->data + builder->cursor;
  out[0] = (uint8_t)(bits & 0xFFu);
  out[1] = (uint8_t)((bits >> 8) & 0xFFu);
  out[2] = (uint8_t)((bits >> 16) & 0xFFu);
  out[3] = (uint8_t)((bits >> 24) & 0xFFu);
  builder->cursor += 4;
}

static void builder_f64(PacketBuilder *builder, double value) {
  if (builder->failed || builder->cursor < 0 ||
      builder->cursor + 8 > builder->capacity) {
    builder->failed = 1;
    return;
  }
  uint64_t bits = 0;
  memcpy(&bits, &value, sizeof(bits));
  uint8_t *out = builder->data + builder->cursor;
  for (int32_t index = 0; index < 8; index++) {
    out[index] = (uint8_t)((bits >> (index * 8)) & 0xFFu);
  }
  builder->cursor += 8;
}

static void builder_string(PacketBuilder *builder, const char *value,
                           int32_t length) {
  builder_i32(builder, length);
  if (builder->failed || length <= 0) {
    return;
  }
  if (builder->cursor < 0 || builder->cursor + length > builder->capacity) {
    builder->failed = 1;
    return;
  }
  memcpy(builder->data + builder->cursor, value, (size_t)length);
  builder->cursor += length;
}

static void json_escape(FILE *stream, const char *value, int32_t length) {
  fputc('"', stream);
  for (int32_t index = 0; index < length; index++) {
    unsigned char byte = (unsigned char)value[index];
    switch (byte) {
    case '\\':
      fputs("\\\\", stream);
      break;
    case '"':
      fputs("\\\"", stream);
      break;
    case '\n':
      fputs("\\n", stream);
      break;
    case '\r':
      fputs("\\r", stream);
      break;
    case '\t':
      fputs("\\t", stream);
      break;
    default:
      if (byte < 0x20u) {
        fprintf(stream, "\\u%04x", (unsigned int)byte);
      } else {
        fputc(byte, stream);
      }
      break;
    }
  }
  fputc('"', stream);
}

static double rounded_number(double value) {
  if (fabs(value) < 0.0000005) {
    return 0.0;
  }
  return value;
}

static const char *flag_name(int32_t bit) {
  switch (bit) {
  case MOUI_SHAPING_FLAG_LIGATURE:
    return "ligature";
  case MOUI_SHAPING_FLAG_MARK:
    return "mark";
  case MOUI_SHAPING_FLAG_CONTEXTUAL:
    return "contextual";
  case MOUI_SHAPING_FLAG_SUBSTITUTE:
    return "substitute";
  default:
    return NULL;
  }
}

static void write_flags(FILE *stream, int32_t mask) {
  fputc('[', stream);
  int32_t first = 1;
  for (int32_t bit = 1; bit <= 8; bit <<= 1) {
    if ((mask & bit) == 0) {
      continue;
    }
    const char *name = flag_name(bit);
    if (name == NULL) {
      continue;
    }
    if (!first) {
      fputc(',', stream);
    }
    fprintf(stream, "\"%s\"", name);
    first = 0;
  }
  fputc(']', stream);
}

typedef struct {
  int32_t valid;
  int32_t availability;
  int32_t backend;
  char version[MOUI_SHAPING_MAX_PROBE_VERSION_BYTES + 1];
  char reason[MOUI_SHAPING_MAX_REASON_BYTES + 1];
} ProbeObservation;

static ProbeObservation read_probe_observation(void) {
  ProbeObservation observation;
  memset(&observation, 0, sizeof(observation));
  uint8_t probe[MOUI_SHAPING_PROBE_CAPACITY];
  memset(probe, 0, sizeof(probe));
  int32_t written =
      MOUI_SHAPING_PROBE_SYMBOL(probe, (int32_t)sizeof(probe));
  if (written < MOUI_SHAPING_PROBE_HEADER_BYTES) {
    return observation;
  }
  int32_t version = moui_shaping_read_i32_le(probe + 0);
  int32_t availability = moui_shaping_read_i32_le(probe + 4);
  int32_t backend = moui_shaping_read_i32_le(probe + 8);
  int32_t version_len = moui_shaping_read_i32_le(probe + 12);
  int32_t reason_len = moui_shaping_read_i32_le(probe + 16);
  if (version != MOUI_SHAPING_PROTOCOL_VERSION ||
      version_len < 0 ||
      version_len > MOUI_SHAPING_MAX_PROBE_VERSION_BYTES || reason_len < 0 ||
      reason_len > MOUI_SHAPING_MAX_REASON_BYTES ||
      MOUI_SHAPING_PROBE_HEADER_BYTES + version_len + reason_len > written) {
    return observation;
  }
  observation.valid = 1;
  observation.availability = availability;
  observation.backend = backend;
  memcpy(observation.version, (const char *)probe + 20, (size_t)version_len);
  observation.version[version_len] = '\0';
  memcpy(observation.reason, (const char *)probe + 20 + version_len,
         (size_t)reason_len);
  observation.reason[reason_len] = '\0';
  return observation;
}

static void write_probe_json(FILE *stream, const ProbeObservation *observation,
                             int32_t compact) {
  const char *backend_name = "unknown";
  if (observation->backend == MOUI_SHAPING_BACKEND_CODE) {
    switch (observation->backend) {
    case MOUI_SHAPING_BACKEND_HARFBUZZ:
      backend_name = "harfbuzz";
      break;
    case MOUI_SHAPING_BACKEND_CORETEXT:
      backend_name = "coretext";
      break;
    case MOUI_SHAPING_BACKEND_DIRECTWRITE:
      backend_name = "directwrite";
      break;
    default:
      break;
    }
  }
  fputs("{\"availability\":", stream);
  fprintf(stream, "%d", observation->availability);
  fputs(",\"backendCode\":", stream);
  fprintf(stream, "%d", observation->backend);
  fputs(",\"backend\":", stream);
  json_escape(stream, backend_name, (int32_t)strlen(backend_name));
  fputs(",\"version\":", stream);
  json_escape(stream, observation->version,
              (int32_t)strlen(observation->version));
  fputs(",\"reason\":", stream);
  json_escape(stream, observation->reason,
              (int32_t)strlen(observation->reason));
  fputc('}', stream);
  if (!compact) {
    fputc('\n', stream);
  }
}

static int32_t build_request(uint8_t *packet, int32_t capacity,
                             const char *text, const char *script,
                             const char *language, int32_t direction,
                             double point_size, const char *font_path,
                             int32_t revision) {
  PacketBuilder builder;
  builder_init(&builder, packet, capacity);
  builder_i32(&builder, MOUI_SHAPING_PROTOCOL_VERSION);
  builder_i32(&builder, revision);
  builder_i32(&builder, direction);
  builder_f64(&builder, point_size);
  builder_string(&builder, text, (int32_t)strlen(text));
  builder_string(&builder, script, (int32_t)strlen(script));
  builder_string(&builder, language, (int32_t)strlen(language));
  builder_i32(&builder, 0);
  builder_i32(&builder, 2);
  builder_string(&builder, font_path, (int32_t)strlen(font_path));
  builder_i32(&builder, 0);
  if (builder.failed) {
    return -1;
  }
  return builder.cursor;
}

typedef struct {
  const char *id;
  const char *text;
  const char *script;
  const char *language;
  const char *direction;
  int32_t direction_code;
  double point_size;
  int32_t revision;
} ProbeCase;

static const ProbeCase LATIN_ARABIC_CASES[] = {
    {"latin_ligature", "fi", "Latn", "en", "ltr", 0, 16.0, 1},
    {"latin_combining", "e\xcc\x81", "Latn", "en", "ltr", 0, 16.0, 2},
    {"arabic_contextual", "سلام", "Arab", "ar", "rtl", 1, 16.0, 3},
    /* Arabic سَلام (seen + fatha + lam + alef + meem). */
    {"arabic_mark", "سَلام", "Arab", "ar", "rtl", 1, 16.0, 4},
    {"empty_text", "", "Latn", "en", "ltr", 0, 16.0, 5},
};

static const ProbeCase LATIN_CASES[] = {
    {"latin_ligature", "fi", "Latn", "en", "ltr", 0, 16.0, 1},
    {"latin_combining", "e\xcc\x81", "Latn", "en", "ltr", 0, 16.0, 2},
    {"empty_text", "", "Latn", "en", "ltr", 0, 16.0, 5},
};

static const ProbeCase ARABIC_CASES[] = {
    {"arabic_contextual", "سلام", "Arab", "ar", "rtl", 1, 16.0, 3},
    /* Arabic سَلام (seen + fatha + lam + alef + meem). */
    {"arabic_mark", "سَلام", "Arab", "ar", "rtl", 1, 16.0, 4},
};

static const ProbeCase DEVANAGARI_CASES[] = {
    {"devanagari_cluster", "कि", "Deva", "hi", "ltr", 0, 18.0, 6},
    {"devanagari_combining_mark", "कँ", "Deva", "hi", "ltr", 0, 18.0, 7},
};

static int32_t run_case(FILE *stream, const ProbeCase *probe_case,
                        const char *font_path, int32_t first_case) {
  uint8_t *packet = (uint8_t *)malloc(16384);
  uint8_t *out = (uint8_t *)malloc(MOUI_SHAPING_RESPONSE_CAPACITY);
  if (packet == NULL || out == NULL) {
    fputs("{\"failed\":true,\"error\":\"driver allocation failed\"}\n",
          stream);
    free(packet);
    free(out);
    return -1;
  }
  int32_t request_len = build_request(
      packet, 16384, probe_case->text, probe_case->script,
      probe_case->language, probe_case->direction_code,
      probe_case->point_size, font_path, probe_case->revision);
  if (request_len <= 0) {
    free(packet);
    free(out);
    return -1;
  }
  int32_t written = MOUI_SHAPING_SHAPE_SYMBOL(
      packet, request_len, out, MOUI_SHAPING_RESPONSE_CAPACITY);
  if (written < MOUI_SHAPING_RESPONSE_HEADER_BYTES ||
      written > MOUI_SHAPING_RESPONSE_CAPACITY) {
    fputs("{\"failed\":true,\"error\":\"response packet missing\"}\n", stream);
    free(packet);
    free(out);
    return -1;
  }
  int32_t version = moui_shaping_read_i32_le(out + 0);
  int32_t status = moui_shaping_read_i32_le(out + 4);
  int32_t backend = moui_shaping_read_i32_le(out + 8);
  int32_t revision = moui_shaping_read_i32_le(out + 12);
  double total_advance = moui_shaping_read_f64_le(out + 16);
  int32_t metrics_kind = moui_shaping_read_i32_le(out + 24);
  int32_t glyph_count = moui_shaping_read_i32_le(out + 28);
  int32_t arg_a = moui_shaping_read_i32_le(out + 32);
  int32_t arg_b = moui_shaping_read_i32_le(out + 36);
  int32_t reason_len = moui_shaping_read_i32_le(out + 40);
  int32_t metrics_reason_len = moui_shaping_read_i32_le(out + 44);
  double ascent = moui_shaping_read_f64_le(out + 48);
  double descent = moui_shaping_read_f64_le(out + 56);
  int32_t expected = MOUI_SHAPING_RESPONSE_HEADER_BYTES + reason_len +
                     metrics_reason_len +
                     glyph_count * MOUI_SHAPING_GLYPH_RECORD_BYTES;
  int32_t point_count = 0;
  int32_t text_utf16_len = 0;
  MouiShapingCodepoint text_points[MOUI_SHAPING_MAX_TEXT_UTF16];
  int32_t decode_status = moui_shaping_decode_utf8_points(
      (const uint8_t *)probe_case->text,
      (int32_t)strlen(probe_case->text), text_points,
      MOUI_SHAPING_MAX_TEXT_UTF16, &point_count, &text_utf16_len);
  if (decode_status != 0) {
    fputs("{\"failed\":true,\"error\":\"driver case text is invalid\"}\n",
          stream);
    free(packet);
    free(out);
    return -1;
  }
  (void)point_count;
  if (version != MOUI_SHAPING_PROTOCOL_VERSION ||
      backend != MOUI_SHAPING_BACKEND_CODE || glyph_count < 0 ||
      glyph_count > MOUI_SHAPING_MAX_GLYPHS || reason_len < 0 ||
      metrics_reason_len < 0 ||
      reason_len > MOUI_SHAPING_MAX_REASON_BYTES ||
      metrics_reason_len > MOUI_SHAPING_MAX_METRICS_REASON_BYTES ||
      expected != written || revision != probe_case->revision) {
    fputs("{\"failed\":true,\"error\":\"native response header mismatch\"}\n",
          stream);
    free(packet);
    free(out);
    return -1;
  }
  if (status != MOUI_SHAPING_STATUS_OK) {
    fprintf(stream,
            "{\"failed\":true,\"status\":%d,\"argA\":%d,\"argB\":%d}\n", status,
            arg_a, arg_b);
    free(packet);
    free(out);
    return -1;
  }
  const uint8_t *glyph_base =
      out + MOUI_SHAPING_RESPONSE_HEADER_BYTES + reason_len +
      metrics_reason_len;
  int32_t advance_count = 0;
  double sum_advance = 0.0;
  int32_t previous_cluster = -1;
  int32_t unique_clusters = 0;
  int32_t mark_offset_observed = 0;
  int32_t has_mark_flag = 0;
  int32_t has_contextual_evidence = 0;
  for (int32_t index = 0; index < glyph_count; index++) {
    const uint8_t *record =
        glyph_base + index * MOUI_SHAPING_GLYPH_RECORD_BYTES;
    int32_t glyph_id = moui_shaping_read_i32_le(record + 0);
    int32_t cluster = moui_shaping_read_i32_le(record + 4);
    double x_advance = moui_shaping_read_f64_le(record + 8);
    double y_advance = moui_shaping_read_f64_le(record + 16);
    double x_offset = moui_shaping_read_f64_le(record + 24);
    double y_offset = moui_shaping_read_f64_le(record + 32);
    int32_t flags = moui_shaping_read_i32_le(record + 40);
    if (glyph_id < 0 || cluster < 0 || cluster > text_utf16_len ||
        !isfinite(x_advance) || !isfinite(y_advance) ||
        !isfinite(x_offset) || !isfinite(y_offset) ||
        (flags & ~(MOUI_SHAPING_FLAG_LIGATURE | MOUI_SHAPING_FLAG_MARK |
                   MOUI_SHAPING_FLAG_CONTEXTUAL | MOUI_SHAPING_FLAG_SUBSTITUTE))
            != 0) {
      fputs("{\"failed\":true,\"error\":\"glyph record is invalid or out of bounds\"}\n",
            stream);
      free(packet);
      free(out);
      return -1;
    }
    if (text_utf16_len > 0 && glyph_id == 0) {
      fputs("{\"failed\":true,\"error\":\"notdef glyph observed for non-empty text\"}\n",
            stream);
      free(packet);
      free(out);
      return -1;
    }
    if (previous_cluster >= 0) {
      if (probe_case->direction_code == 1 && cluster > previous_cluster) {
        fputs("{\"failed\":true,\"error\":\"RTL glyph clusters are not monotonic\"}\n",
              stream);
        free(packet);
        free(out);
        return -1;
      }
      if (probe_case->direction_code == 0 && cluster < previous_cluster) {
        fputs("{\"failed\":true,\"error\":\"LTR glyph clusters are not monotonic\"}\n",
              stream);
        free(packet);
        free(out);
        return -1;
      }
    }
    if (index == 0 || cluster != previous_cluster) {
      unique_clusters += 1;
    }
    previous_cluster = cluster;
    if ((flags & MOUI_SHAPING_FLAG_MARK) != 0) {
      has_mark_flag = 1;
      if (x_offset != 0.0 || y_offset != 0.0) {
        mark_offset_observed = 1;
      }
    }
    if ((flags & (MOUI_SHAPING_FLAG_LIGATURE | MOUI_SHAPING_FLAG_CONTEXTUAL |
                  MOUI_SHAPING_FLAG_SUBSTITUTE)) != 0) {
      has_contextual_evidence = 1;
    }
    if (x_advance > 0.0) {
      advance_count += 1;
    }
    sum_advance += x_advance;
    (void)record;
  }
  if (!isfinite(total_advance) || total_advance < 0.0 ||
      !isfinite(sum_advance) ||
      fabs(total_advance - sum_advance) > 0.01) {
    fputs("{\"failed\":true,\"error\":\"advance width inconsistency\"}\n",
          stream);
    free(packet);
    free(out);
    return -1;
  }
  int32_t collapse_observed =
      glyph_count > 0 && unique_clusters < text_utf16_len;
  if (text_utf16_len == 0) {
    if (glyph_count != 0 || total_advance != 0.0 || advance_count != 0) {
      fputs("{\"failed\":true,\"error\":\"empty text must produce no glyphs or advance\"}\n",
            stream);
      free(packet);
      free(out);
      return -1;
    }
  } else if (glyph_count <= 0 || total_advance <= 0.0 ||
             advance_count <= 0) {
    fputs("{\"failed\":true,\"error\":\"non-empty text must produce glyphs and positive advance\"}\n",
          stream);
    free(packet);
    free(out);
    return -1;
  }
  if (strcmp(probe_case->id, "latin_ligature") == 0 && !collapse_observed) {
    fputs("{\"failed\":true,\"error\":\"Latin ligature proof did not observe cluster collapse\"}\n",
          stream);
    free(packet);
    free(out);
    return -1;
  }
  if (strcmp(probe_case->id, "arabic_contextual") == 0 &&
      !has_contextual_evidence && !collapse_observed) {
    fputs("{\"failed\":true,\"error\":\"Arabic contextual proof observed neither substitution nor cluster collapse\"}\n",
          stream);
    free(packet);
    free(out);
    return -1;
  }
  if (strcmp(probe_case->id, "arabic_mark") == 0 &&
      (!has_mark_flag ||
       (!has_contextual_evidence && !collapse_observed))) {
    fputs("{\"failed\":true,\"error\":\"Arabic mark proof did not observe mark and contextual evidence\"}\n",
          stream);
    free(packet);
    free(out);
    return -1;
  }
  if ((strcmp(probe_case->id, "devanagari_cluster") == 0 ||
       strcmp(probe_case->id, "devanagari_combining_mark") == 0) &&
      !collapse_observed && !mark_offset_observed) {
    fputs("{\"failed\":true,\"error\":\"Devanagari proof observed neither cluster collapse nor mark placement\"}\n",
          stream);
    free(packet);
    free(out);
    return -1;
  }
  if (!first_case) {
    fputs(",", stream);
  }
  fputs("{\"id\":", stream);
  json_escape(stream, probe_case->id, (int32_t)strlen(probe_case->id));
  fputs(",\"text\":", stream);
  json_escape(stream, probe_case->text, (int32_t)strlen(probe_case->text));
  fputs(",\"script\":", stream);
  json_escape(stream, probe_case->script,
              (int32_t)strlen(probe_case->script));
  fputs(",\"language\":", stream);
  json_escape(stream, probe_case->language,
              (int32_t)strlen(probe_case->language));
  fputs(",\"direction\":", stream);
  json_escape(stream, probe_case->direction,
              (int32_t)strlen(probe_case->direction));
  fputs(",\"pointSize\":", stream);
  fprintf(stream, "%.6f", rounded_number(probe_case->point_size));
  fputs(",\"glyphCount\":", stream);
  fprintf(stream, "%d", glyph_count);
  fputs(",\"advanceCount\":", stream);
  fprintf(stream, "%d", advance_count);
  fputs(",\"totalAdvance\":", stream);
  fprintf(stream, "%.6f", rounded_number(total_advance));
  fputs(",\"metrics\":", stream);
  if (metrics_kind == MOUI_SHAPING_METRICS_PRESENT) {
    fputs("{\"status\":\"present\",\"ascent\":", stream);
    fprintf(stream, "%.6f", rounded_number(ascent));
    fputs(",\"descent\":", stream);
    fprintf(stream, "%.6f", rounded_number(descent));
    fputc('}', stream);
  } else if (metrics_kind == MOUI_SHAPING_METRICS_ABSENT) {
    fputs("{\"status\":\"absent\",\"reason\":", stream);
    json_escape(
        stream,
        (const char *)(out + MOUI_SHAPING_RESPONSE_HEADER_BYTES + reason_len),
        metrics_reason_len);
    fputc('}', stream);
  } else {
    fputs("{\"status\":\"invalid\"}", stream);
    free(packet);
    free(out);
    return -1;
  }
  fputs(",\"glyphs\":[", stream);
  for (int32_t index = 0; index < glyph_count; index++) {
    if (index > 0) {
      fputc(',', stream);
    }
    const uint8_t *record =
        glyph_base + index * MOUI_SHAPING_GLYPH_RECORD_BYTES;
    int32_t glyph_id = moui_shaping_read_i32_le(record + 0);
    int32_t cluster = moui_shaping_read_i32_le(record + 4);
    double xa = moui_shaping_read_f64_le(record + 8);
    double ya = moui_shaping_read_f64_le(record + 16);
    double xo = moui_shaping_read_f64_le(record + 24);
    double yo = moui_shaping_read_f64_le(record + 32);
    int32_t flags = moui_shaping_read_i32_le(record + 40);
    fputs("{\"glyphId\":", stream);
    fprintf(stream, "%d", glyph_id);
    fputs(",\"clusterOffset\":", stream);
    fprintf(stream, "%d", cluster);
    fputs(",\"xAdvance\":", stream);
    fprintf(stream, "%.6f", rounded_number(xa));
    fputs(",\"yAdvance\":", stream);
    fprintf(stream, "%.6f", rounded_number(ya));
    fputs(",\"xOffset\":", stream);
    fprintf(stream, "%.6f", rounded_number(xo));
    fputs(",\"yOffset\":", stream);
    fprintf(stream, "%.6f", rounded_number(yo));
    fputs(",\"flags\":", stream);
    write_flags(stream, flags);
    fputc('}', stream);
  }
  fputs("]}", stream);

  free(packet);
  free(out);
  return 0;
}

int main(int argc, char **argv) {
  const char *suite = "latin-arabic";
  const char *font_id = "";
  const char *font_path = "";
  const char *out_path = "";
  int32_t probe_only = 0;
  for (int32_t index = 1; index < argc; index++) {
    if (strcmp(argv[index], "--probe-only") == 0) {
      probe_only = 1;
    } else if (index + 1 < argc && strcmp(argv[index], "--suite") == 0) {
      suite = argv[++index];
    } else if (index + 1 < argc && strcmp(argv[index], "--font-id") == 0) {
      font_id = argv[++index];
    } else if (index + 1 < argc && strcmp(argv[index], "--font-path") == 0) {
      font_path = argv[++index];
    } else if (index + 1 < argc && strcmp(argv[index], "--out") == 0) {
      out_path = argv[++index];
    } else {
      fprintf(stderr, "unknown argument: %s\n", argv[index]);
      return 2;
    }
  }
  FILE *stream = stdout;
  if (out_path[0] != '\0') {
    stream = fopen(out_path, "wb");
    if (stream == NULL) {
      fprintf(stderr, "failed to open output %s\n", out_path);
      return 2;
    }
  }
  ProbeObservation probe = read_probe_observation();
  if (!probe.valid) {
    fputs("{\"failed\":true,\"error\":\"probe packet missing or malformed\"}\n",
          stream);
    if (out_path[0] != '\0') {
      fclose(stream);
    }
    return 3;
  }
  if (probe_only) {
    write_probe_json(stream, &probe, 0);
    if (out_path[0] != '\0') {
      fclose(stream);
    }
    return probe.availability == 1 &&
           probe.backend == MOUI_SHAPING_BACKEND_CODE
               ? 0
               : 3;
  }
  if (probe.availability != 1 ||
      probe.backend != MOUI_SHAPING_BACKEND_CODE) {
    fputs("{\"failed\":true,\"probe\":", stream);
    write_probe_json(stream, &probe, 1);
    fputs(",\"error\":", stream);
    fputs("\"shaping probe is not ready or reports the wrong backend\"}\n",
          stream);
    if (out_path[0] != '\0') {
      fclose(stream);
    }
    return 3;
  }
  if (font_path[0] == '\0' || font_id[0] == '\0') {
    fputs("{\"failed\":true,\"error\":\"missing font arguments\"}\n", stream);
    if (out_path[0] != '\0') {
      fclose(stream);
    }
    return 2;
  }
  fputs("{\"suite\":", stream);
  json_escape(stream, suite, (int32_t)strlen(suite));
  fputs(",\"fontId\":", stream);
  json_escape(stream, font_id, (int32_t)strlen(font_id));
  fputs(",\"fontPath\":", stream);
  json_escape(stream, font_path, (int32_t)strlen(font_path));
  fputs(",\"probe\":", stream);
  write_probe_json(stream, &probe, 1);
  fputs(",\"cases\":[", stream);
  const ProbeCase *suite_cases = NULL;
  int32_t suite_case_count = 0;
  if (strcmp(suite, "latin-arabic") == 0) {
    suite_cases = LATIN_ARABIC_CASES;
    suite_case_count = 5;
  } else if (strcmp(suite, "latin") == 0) {
    suite_cases = LATIN_CASES;
    suite_case_count = 3;
  } else if (strcmp(suite, "arabic") == 0) {
    suite_cases = ARABIC_CASES;
    suite_case_count = 2;
  } else if (strcmp(suite, "devanagari") == 0) {
    suite_cases = DEVANAGARI_CASES;
    suite_case_count = 2;
  } else {
    fprintf(stderr, "unknown suite: %s\n", suite);
    if (out_path[0] != '\0') {
      fclose(stream);
    }
    return 2;
  }
  int32_t count = 0;
  for (int32_t index = 0; index < suite_case_count; index++) {
    if (run_case(stream, &suite_cases[index], font_path, count == 0) != 0) {
      if (out_path[0] != '\0') {
        fclose(stream);
      }
      return 2;
    }
    count += 1;
  }
  fputs("]}\n", stream);
  if (out_path[0] != '\0') {
    fclose(stream);
  }
  return 0;
}
