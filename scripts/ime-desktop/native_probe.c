#include <stdint.h>
#include <stdio.h>

#ifndef MOUI_NATIVE_PROBE_SYMBOL
#define MOUI_NATIVE_PROBE_SYMBOL moui_linux_ime_native_probe
#endif

#ifndef MOUI_NATIVE_PROBE_PLATFORM
#define MOUI_NATIVE_PROBE_PLATFORM "linux"
#endif

extern int32_t MOUI_NATIVE_PROBE_SYMBOL(uint8_t *reason, int32_t reason_len);

static void print_json_string(const char *value) {
  putchar('"');
  for (const unsigned char *cursor = (const unsigned char *)value;
       *cursor != 0; cursor++) {
    switch (*cursor) {
    case '"':
      fputs("\\\"", stdout);
      break;
    case '\\':
      fputs("\\\\", stdout);
      break;
    case '\n':
      fputs("\\n", stdout);
      break;
    case '\r':
      fputs("\\r", stdout);
      break;
    case '\t':
      fputs("\\t", stdout);
      break;
    default:
      if (*cursor < 0x20) {
        printf("\\u%04x", (unsigned int)*cursor);
      } else {
        putchar(*cursor);
      }
      break;
    }
  }
  putchar('"');
}

int main(void) {
  uint8_t reason[512] = {0};
  int32_t code = MOUI_NATIVE_PROBE_SYMBOL(reason, (int32_t)sizeof(reason));
  const char *api_status = "unavailable";
  const char *prefix = "SKIP: native IME runtime API probe is unavailable";
  if (code == 1) {
    api_status = "available";
    prefix =
        "SKIP: native IME APIs are available, but no actual input-method "
        "session, composition, or candidate UI rendering was observed";
  } else if (code == 0) {
    api_status = "portable-fallback";
    prefix = "SKIP: portable fallback only; the native IME bridge is not linked";
  }
  char message[1024] = {0};
  int written =
      snprintf(message, sizeof(message), "%s; probe reason: %s", prefix,
               (const char *)reason);
  if (written < 0 || written >= (int)sizeof(message)) {
    snprintf(message, sizeof(message),
             "SKIP: native IME API probe recorded without composition evidence");
  }

  printf("{\"schemaVersion\":1,"
         "\"kind\":\"moui-sun-ime-native-runtime-probe\","
         "\"platform\":");
  print_json_string(MOUI_NATIVE_PROBE_PLATFORM);
  printf(",\"probeCode\":%d,\"apiStatus\":", (int)code);
  print_json_string(api_status);
  printf(",\"status\":\"skipped\",\"reason\":");
  print_json_string(message);
  printf(",\"imeCompositionObserved\":false,"
         "\"candidateUiRenderingObserved\":false,"
         "\"physicalDesktopL3Observed\":false,"
         "\"evidenceBoundary\":");
  print_json_string(
      "native-api-probe-only-not-input-method-session-composition-or-"
      "candidate-ui-rendering-or-physical-desktop-L3");
  printf("}\n");
  return 0;
}
