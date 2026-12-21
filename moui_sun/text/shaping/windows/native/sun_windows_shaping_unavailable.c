// Portable fallback for the Windows DirectWrite shaping adapter package.
//
// On Windows `moui_sun/build.mbtx` compiles either the real DirectWrite bridge
// or this fallback into a static archive. This translation unit is empty under
// Windows unless a forced fallback build is requested, so the exported symbols
// exist exactly once. On every other host it reports a typed unavailable
// probe and never fakes DirectWrite success.

#include "moonbit.h"

#include "../../native/shaping_protocol.h"

#include <stdint.h>

#if !defined(_WIN32) || defined(MOUI_SUN_SHAPING_FORCE_FALLBACK)

static const char *moui_windows_shaping_fallback_reason =
    "portable fallback: Windows DirectWrite bridge is not linked into this "
    "build; the real shim is compiled with MSVC against the Windows SDK by "
    "moui_sun/build.mbtx or scripts/text-shaping/build-windows.ps1";

MOONBIT_FFI_EXPORT
int32_t moui_windows_shaping_probe(uint8_t *out, int32_t out_bytes) {
  int32_t reason_len = (int32_t)strlen(moui_windows_shaping_fallback_reason);
  return moui_shaping_write_probe(
      out, out_bytes, 0, MOUI_SHAPING_BACKEND_DIRECTWRITE, "", 0,
      moui_windows_shaping_fallback_reason, reason_len);
}

MOONBIT_FFI_EXPORT
int32_t moui_windows_shaping_shape(const uint8_t *request_packet,
                                   int32_t request_len, uint8_t *out,
                                   int32_t out_bytes) {
  MouiShapingParsedRequest parsed;
  int32_t parse_status =
      moui_shaping_decode_request(request_packet, request_len, &parsed);
  if (parse_status != MOUI_SHAPING_STATUS_OK) {
    MouiShapingResponseHeader header;
    memset(&header, 0, sizeof(header));
    header.status = parsed.status;
    header.backend_code = MOUI_SHAPING_BACKEND_DIRECTWRITE;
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
  header.backend_code = MOUI_SHAPING_BACKEND_DIRECTWRITE;
  header.revision = parsed.request.revision;
  header.metrics_kind = MOUI_SHAPING_METRICS_ABSENT;
  header.reason = moui_windows_shaping_fallback_reason;
  header.reason_len = (int32_t)strlen(moui_windows_shaping_fallback_reason);
  header.metrics_reason = "";
  return moui_shaping_write_response(out, out_bytes, &header, NULL);
}

#endif
