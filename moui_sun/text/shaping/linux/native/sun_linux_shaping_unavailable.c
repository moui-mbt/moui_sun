// Portable fallback for the Linux HarfBuzz shaping adapter package.
//
// On Linux `moui_sun/build.mbtx` builds and links either the real HarfBuzz
// bridge or this fallback as a static archive. This translation unit is empty
// under Linux when compiled through `native-stub` so symbols exist exactly
// once. On every other host, or when `MOUI_SUN_SHAPING_FORCE_FALLBACK` is set,
// it reports a typed unavailable probe and never fakes HarfBuzz success.

#include "moonbit.h"

#include "../../native/shaping_protocol.h"

#include <stdint.h>

#if !defined(__linux__) || defined(MOUI_SUN_SHAPING_FORCE_FALLBACK)

static const char *moui_linux_shaping_fallback_reason =
    "portable fallback: Linux HarfBuzz bridge is not linked into this build; "
    "system libharfbuzz is compiled by moui_sun/build.mbtx or "
    "scripts/text-shaping/build-linux.sh";

MOONBIT_FFI_EXPORT
int32_t moui_linux_shaping_probe(uint8_t *out, int32_t out_bytes) {
  int32_t reason_len = (int32_t)strlen(moui_linux_shaping_fallback_reason);
  return moui_shaping_write_probe(
      out, out_bytes, 0, MOUI_SHAPING_BACKEND_HARFBUZZ, "", 0,
      moui_linux_shaping_fallback_reason, reason_len);
}

MOONBIT_FFI_EXPORT
int32_t moui_linux_shaping_shape(const uint8_t *request_packet,
                                 int32_t request_len, uint8_t *out,
                                 int32_t out_bytes) {
  MouiShapingParsedRequest parsed;
  int32_t parse_status =
      moui_shaping_decode_request(request_packet, request_len, &parsed);
  if (parse_status != MOUI_SHAPING_STATUS_OK) {
    MouiShapingResponseHeader header;
    memset(&header, 0, sizeof(header));
    header.status = parsed.status;
    header.backend_code = MOUI_SHAPING_BACKEND_HARFBUZZ;
    header.revision = parsed.request.revision;
    header.metrics_kind = MOUI_SHAPING_METRICS_ABSENT;
    header.reason = parsed.reason;
    header.reason_len = parsed.reason_len;
    header.metrics_reason = "";
    return moui_shaping_write_response(out, out_bytes, &header, NULL);
  }
  MouiShapingResponseHeader header;
  memset(&header, 0, sizeof(header));
  header.status = MOUI_SHAPING_STATUS_UNAVAILABLE;
  header.backend_code = MOUI_SHAPING_BACKEND_HARFBUZZ;
  header.revision = parsed.request.revision;
  header.metrics_kind = MOUI_SHAPING_METRICS_ABSENT;
  header.reason = moui_linux_shaping_fallback_reason;
  header.reason_len = (int32_t)strlen(moui_linux_shaping_fallback_reason);
  header.metrics_reason = "";
  return moui_shaping_write_response(out, out_bytes, &header, NULL);
}

#endif
