#include <stdint.h>
#include <stdio.h>

#ifndef MOUI_NATIVE_PROBE_SYMBOL
#define MOUI_NATIVE_PROBE_SYMBOL moui_linux_a11y_native_probe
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
      putchar(*cursor);
      break;
    }
  }
  putchar('"');
}

int main(void) {
  uint8_t reason[512] = {0};
  int32_t code = MOUI_NATIVE_PROBE_SYMBOL(reason, (int32_t)sizeof(reason));
  const char *status = code == 1 ? "available" : "unavailable";
  const char *boundary =
      "runtime-probe-only-not-inspector-or-screen-reader-observation";
  printf("{\"schemaVersion\":1,"
         "\"kind\":\"moui-sun-accessibility-native-runtime-probe\","
         "\"platform\":");
  print_json_string(MOUI_NATIVE_PROBE_PLATFORM);
  printf(",\"probeCode\":%d,\"status\":", (int)code);
  print_json_string(status);
  printf(",\"reason\":");
  if (code == 1) {
    print_json_string((const char *)reason);
  } else {
    char message[512] = {0};
    int written = snprintf(message, sizeof(message),
                           "SKIP: runtime unavailable: %s",
                           (const char *)reason);
    if (written < 0 || written >= (int)sizeof(message)) {
      snprintf(message, sizeof(message), "SKIP: runtime unavailable");
    }
    print_json_string(message);
  }
  printf(",\"screenReaderObserved\":false,\"inspectorObserved\":false,"
         "\"evidenceBoundary\":");
  print_json_string(boundary);
  printf("}\n");
  return 0;
}
