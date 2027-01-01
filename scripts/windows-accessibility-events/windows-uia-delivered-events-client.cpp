#include <windows.h>
#include <objbase.h>
#include <oleauto.h>
#include <UIAutomationClient.h>
#include <UIAutomationCore.h>

#include "windows-uia-delivered-events-contract.h"

#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

static const uint64_t kCallbackWaitMs = 2500;

struct ClientOptions {
  std::string runId;
  std::string hostReadyPath;
  std::string registrationMarkerPath;
  std::string actionMarkerPath;
  std::string clientResultPath;
  std::string callbacksPath;
  uint64_t timeoutMs;
};

static bool parse_args(int argc, char **argv, ClientOptions &options) {
  options.timeoutMs = 15000;
  for (int index = 1; index < argc; ++index) {
    std::string key = argv[index];
    if ((key == "--run-id" || key == "--host-ready" ||
         key == "--client-registered" || key == "--actions-done" ||
         key == "--client-result" || key == "--callbacks") &&
        index + 1 < argc) {
      std::string value = argv[++index];
      if (key == "--run-id") {
        options.runId = value;
      } else if (key == "--host-ready") {
        options.hostReadyPath = value;
      } else if (key == "--client-registered") {
        options.registrationMarkerPath = value;
      } else if (key == "--actions-done") {
        options.actionMarkerPath = value;
      } else if (key == "--client-result") {
        options.clientResultPath = value;
      } else {
        options.callbacksPath = value;
      }
    } else if (key == "--timeout-ms" && index + 1 < argc) {
      options.timeoutMs =
          static_cast<uint64_t>(std::strtoull(argv[++index], NULL, 10));
    } else {
      return false;
    }
  }
  return !options.runId.empty() && !options.hostReadyPath.empty() &&
         !options.registrationMarkerPath.empty() &&
         !options.actionMarkerPath.empty() &&
         !options.clientResultPath.empty() && !options.callbacksPath.empty();
}

static bool write_text_file_atomic(const std::string &path,
                                   const std::string &content) {
  const std::string temporaryPath =
      path + ".tmp-" + std::to_string(GetCurrentProcessId());
  std::ofstream stream(temporaryPath,
                       std::ios::out | std::ios::binary | std::ios::trunc);
  if (!stream.is_open()) {
    return false;
  }
  stream << content;
  stream.close();
  if (stream.fail()) {
    DeleteFileA(temporaryPath.c_str());
    return false;
  }
  if (!MoveFileExA(temporaryPath.c_str(), path.c_str(),
                   MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH)) {
    DeleteFileA(temporaryPath.c_str());
    return false;
  }
  return true;
}

static bool read_text_file(const std::string &path, std::string &content) {
  std::ifstream stream(path, std::ios::in | std::ios::binary);
  if (!stream.is_open()) {
    return false;
  }
  std::ostringstream buffer;
  buffer << stream.rdbuf();
  content = buffer.str();
  while (!content.empty() &&
         (content.back() == '\r' || content.back() == '\n' ||
          content.back() == ' ' || content.back() == '\t')) {
    content.pop_back();
  }
  return true;
}

struct JsonScalar {
  bool found;
  bool isString;
  bool isBool;
  bool isNumber;
  std::string text;
  uint64_t number;
  bool boolean;
};

static bool parse_json_string_at(const std::string &json, size_t &index,
                                 std::string &value) {
  if (index >= json.size() || json[index] != '"') {
    return false;
  }
  ++index;
  std::ostringstream out;
  while (index < json.size()) {
    char character = json[index++];
    if (character == '"') {
      value = out.str();
      return true;
    }
    if (character != '\\') {
      out << character;
      continue;
    }
    if (index >= json.size()) {
      return false;
    }
    char escaped = json[index++];
    switch (escaped) {
      case '"':
        out << '"';
        break;
      case '\\':
        out << '\\';
        break;
      case '/':
        out << '/';
        break;
      case 'b':
        out << '\b';
        break;
      case 'f':
        out << '\f';
        break;
      case 'n':
        out << '\n';
        break;
      case 'r':
        out << '\r';
        break;
      case 't':
        out << '\t';
        break;
      case 'u':
        if (index + 4 > json.size()) {
          return false;
        }
        index += 4;
        out << '?';
        break;
      default:
        return false;
    }
  }
  return false;
}

static JsonScalar extract_json_scalar(const std::string &json,
                                      const std::string &key) {
  JsonScalar result = {};
  std::string quotedKey = "\"" + key + "\"";
  size_t position = json.find(quotedKey);
  if (position == std::string::npos) {
    return result;
  }
  size_t index = position + quotedKey.size();
  while (index < json.size() &&
         (json[index] == ' ' || json[index] == '\t' ||
          json[index] == '\r' || json[index] == '\n')) {
    ++index;
  }
  if (index >= json.size() || json[index] != ':') {
    return result;
  }
  ++index;
  while (index < json.size() &&
         (json[index] == ' ' || json[index] == '\t' ||
          json[index] == '\r' || json[index] == '\n')) {
    ++index;
  }
  if (index >= json.size()) {
    return result;
  }
  if (json[index] == '"') {
    result.isString = parse_json_string_at(json, index, result.text);
    result.found = result.isString;
    return result;
  }
  if (json.compare(index, 4, "true") == 0) {
    result.isBool = true;
    result.boolean = true;
    result.found = true;
    return result;
  }
  if (json.compare(index, 5, "false") == 0) {
    result.isBool = true;
    result.boolean = false;
    result.found = true;
    return result;
  }
  if (json[index] >= '0' && json[index] <= '9') {
    size_t end = index;
    uint64_t value = 0;
    while (end < json.size() && json[end] >= '0' && json[end] <= '9') {
      uint64_t digit = static_cast<uint64_t>(json[end] - '0');
      if (value > (UINT64_MAX - digit) / 10) {
        return result;
      }
      value = value * 10 + digit;
      ++end;
    }
    result.isNumber = true;
    result.number = value;
    result.text = json.substr(index, end - index);
    result.found = true;
  }
  return result;
}

static bool parse_canonical_decimal(const std::string &text, uint64_t &value) {
  if (text.empty()) {
    return false;
  }
  if (text.size() > 1 && text[0] == '0') {
    return false;
  }
  uint64_t parsed = 0;
  for (char character : text) {
    if (character < '0' || character > '9') {
      return false;
    }
    uint64_t digit = static_cast<uint64_t>(character - '0');
    if (parsed > (UINT64_MAX - digit) / 10) {
      return false;
    }
    parsed = parsed * 10 + digit;
  }
  value = parsed;
  return true;
}

static bool parse_hex64(const std::string &text, uint64_t &value) {
  if (text.size() != 18 || text[0] != '0' ||
      (text[1] != 'x' && text[1] != 'X')) {
    return false;
  }
  uint64_t parsed = 0;
  for (size_t index = 2; index < text.size(); ++index) {
    char character = text[index];
    uint64_t digit = 0;
    if (character >= '0' && character <= '9') {
      digit = static_cast<uint64_t>(character - '0');
    } else if (character >= 'a' && character <= 'f') {
      digit = static_cast<uint64_t>(10 + character - 'a');
    } else if (character >= 'A' && character <= 'F') {
      digit = static_cast<uint64_t>(10 + character - 'A');
    } else {
      return false;
    }
    if (parsed > (UINT64_MAX >> 4)) {
      return false;
    }
    parsed = (parsed << 4) | digit;
  }
  value = parsed;
  return true;
}

static std::string module_basename() {
  wchar_t path[32768];
  DWORD length = GetModuleFileNameW(NULL, path, 32768);
  if (length == 0 || length >= 32768) {
    return kClientExecutableName;
  }
  const wchar_t *basename = path;
  for (DWORD index = 0; index < length; ++index) {
    if (path[index] == L'\\' || path[index] == L'/') {
      basename = path + index + 1;
    }
  }
  int needed = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, basename,
                                   -1, NULL, 0, NULL, NULL);
  if (needed <= 1) {
    return kClientExecutableName;
  }
  std::string result(static_cast<size_t>(needed - 1), '\0');
  WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, basename, -1,
                      &result[0], needed, NULL, NULL);
  return result;
}

static bool bstr_to_utf8(BSTR value, std::string &out) {
  out.clear();
  if (value == NULL) {
    return true;
  }
  UINT length = SysStringLen(value);
  if (length == 0) {
    return true;
  }
  int needed = WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, value,
                                   static_cast<int>(length), NULL, 0, NULL,
                                   NULL);
  if (needed <= 0) {
    return false;
  }
  out.assign(static_cast<size_t>(needed), '\0');
  return WideCharToMultiByte(CP_UTF8, WC_ERR_INVALID_CHARS, value,
                             static_cast<int>(length), &out[0], needed, NULL,
                             NULL) == needed;
}

static std::string property_name(int32_t propertyId) {
  if (propertyId == kHasKeyboardFocusPropertyId) {
    return kHasKeyboardFocusPropertyName;
  }
  return "Unknown(" + std::to_string(propertyId) + ")";
}

static bool is_environment_skip_hresult(const std::string &hr) {
  return hr == "RPC_E_NOT_ALLOWED" || hr == "UIA_E_NOTSUPPORTED" ||
         hr == "REGDB_E_CLASSNOTREG" || hr == "CO_E_NOTINITIALIZED" ||
         hr == "RPC_E_CHANGED_MODE";
}

static bool is_capability_skip_hresult(const std::string &hr) {
  return hr == "E_NOINTERFACE" || hr == "E_NOTIMPL" ||
         hr == "UIA_E_NOTSUPPORTED" || hr == "S_FALSE";
}

struct SenderIdentity {
  std::string automationId;
  std::string name;
  bool automationIdPresent;
  bool namePresent;
  std::string automationIdHr;
  std::string nameHr;
};

static std::string query_string_property(IUIAutomationElement *element,
                                         int32_t propertyId,
                                         std::string &value, bool &present) {
  value.clear();
  present = false;
  if (element == NULL) {
    return hresult_name(static_cast<int32_t>(E_POINTER));
  }
  VARIANT variant;
  VariantInit(&variant);
  HRESULT hr = element->GetCurrentPropertyValue(
      static_cast<PROPERTYID>(propertyId), &variant);
  if (SUCCEEDED(hr) && variant.vt == VT_BSTR &&
      bstr_to_utf8(variant.bstrVal, value)) {
    present = true;
  }
  VariantClear(&variant);
  return hresult_name(static_cast<int32_t>(hr));
}

static SenderIdentity query_sender_identity(IUIAutomationElement *sender) {
  SenderIdentity identity;
  identity.automationIdHr = query_string_property(
      sender, kAutomationIdPropertyId, identity.automationId,
      identity.automationIdPresent);
  identity.nameHr = query_string_property(
      sender, kNamePropertyId, identity.name, identity.namePresent);
  return identity;
}

struct CallbackRecorder {
  std::string callbacksPath;
  int32_t notificationCount;
  int32_t focusChangedCount;
  int32_t focusStatePropertyCount;
  int32_t notificationWrites;
  int32_t focusChangedWrites;
  int32_t focusStatePropertyWrites;
  struct UnrelatedFocusChangedCallback {
    std::string senderAutomationId;
    bool senderAutomationIdPresent;
    std::string senderName;
    bool senderNamePresent;
    std::string senderAutomationIdHr;
    std::string senderNameHr;
  };
  std::vector<UnrelatedFocusChangedCallback> unrelatedFocusChangedCallbacks;
  std::vector<std::string> errors;

  CallbackRecorder()
      : notificationCount(0),
        focusChangedCount(0),
        focusStatePropertyCount(0),
        notificationWrites(0),
        focusChangedWrites(0),
        focusStatePropertyWrites(0) {}

  void record_error(const std::string &detail) {
    errors.push_back(detail);
  }

  bool append_line(const std::string &line, std::string &error) {
    std::ofstream stream(callbacksPath,
                         std::ios::out | std::ios::binary | std::ios::app);
    if (!stream.is_open()) {
      error = "could not open callback JSONL file for append";
      return false;
    }
    stream << line << '\n';
    stream.flush();
    stream.close();
    if (stream.fail()) {
      error = "could not append canonical callback JSONL line";
      return false;
    }
    return true;
  }
};

class NotificationHandler : public IUIAutomationNotificationEventHandler {
 public:
  explicit NotificationHandler(CallbackRecorder *recorderHandle)
      : refCount(1), recorder(recorderHandle) {}

  ULONG STDMETHODCALLTYPE AddRef() override {
    return static_cast<ULONG>(InterlockedIncrement(&refCount));
  }

  ULONG STDMETHODCALLTYPE Release() override {
    return static_cast<ULONG>(InterlockedDecrement(&refCount));
  }

  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **ppv) override {
    if (ppv == NULL) {
      return E_POINTER;
    }
    *ppv = NULL;
    if (IsEqualIID(riid, IID_IUnknown) ||
        IsEqualIID(riid, __uuidof(IUIAutomationNotificationEventHandler))) {
      *ppv = static_cast<IUIAutomationNotificationEventHandler *>(this);
      AddRef();
      return S_OK;
    }
    return E_NOINTERFACE;
  }

  HRESULT STDMETHODCALLTYPE HandleNotificationEvent(
      IUIAutomationElement *sender, NotificationKind notificationKind,
      NotificationProcessing notificationProcessing, BSTR displayString,
      BSTR activityId) override {
    ++recorder->notificationCount;
    std::string display;
    std::string activity;
    if (!bstr_to_utf8(displayString, display)) {
      recorder->record_error("notification displayString UTF-8 conversion failed");
    }
    if (!bstr_to_utf8(activityId, activity)) {
      recorder->record_error("notification activityId UTF-8 conversion failed");
    }
    SenderIdentity identity = query_sender_identity(sender);
    if (identity.automationIdHr != "S_OK") {
      recorder->record_error(
          "notification sender AutomationId query returned " +
          identity.automationIdHr);
    }
    if (identity.nameHr != "S_OK") {
      recorder->record_error("notification sender Name query returned " +
                             identity.nameHr);
    }
    int32_t kind = static_cast<int32_t>(notificationKind);
    int32_t processing = static_cast<int32_t>(notificationProcessing);
    std::ostringstream line;
    line << "{\"channel\":" << json_quote(kNotificationChannel)
         << ",\"eventId\":" << kNotificationEventId
         << ",\"callbackApi\":" << json_quote(kNotificationCallback)
         << ",\"registrationApi\":" << json_quote(kNotificationApi)
         << ",\"senderAutomationId\":"
         << json_string_or_null(identity.automationIdPresent,
                                identity.automationId)
         << ",\"senderName\":"
         << json_string_or_null(identity.namePresent, identity.name)
         << ",\"notificationKind\":" << kind
         << ",\"notificationKindName\":"
         << json_quote(notification_kind_name(kind))
         << ",\"notificationProcessing\":" << processing
         << ",\"notificationProcessingName\":"
         << json_quote(notification_processing_name(processing))
         << ",\"displayString\":" << json_quote(display)
         << ",\"activityId\":" << json_quote(activity)
         << ",\"callbackHr\":" << json_quote("S_OK")
         << ",\"senderAutomationIdHr\":" << json_quote(identity.automationIdHr)
         << ",\"senderNameHr\":" << json_quote(identity.nameHr) << "}";
    std::string writeError;
    bool written = recorder->append_line(line.str(), writeError);
    HRESULT resultHr = written ? S_OK : E_FAIL;
    if (!written) {
      recorder->record_error("notification " + writeError);
    } else {
      ++recorder->notificationWrites;
    }
    return resultHr;
  }

  ULONG ownerRefCount() const {
    return static_cast<ULONG>(refCount);
  }

 private:
  LONG refCount;
  CallbackRecorder *recorder;
};

class FocusChangedHandler : public IUIAutomationFocusChangedEventHandler {
 public:
  explicit FocusChangedHandler(CallbackRecorder *recorderHandle)
      : refCount(1), recorder(recorderHandle) {}

  ULONG STDMETHODCALLTYPE AddRef() override {
    return static_cast<ULONG>(InterlockedIncrement(&refCount));
  }

  ULONG STDMETHODCALLTYPE Release() override {
    return static_cast<ULONG>(InterlockedDecrement(&refCount));
  }

  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **ppv) override {
    if (ppv == NULL) {
      return E_POINTER;
    }
    *ppv = NULL;
    if (IsEqualIID(riid, IID_IUnknown) ||
        IsEqualIID(riid, __uuidof(IUIAutomationFocusChangedEventHandler))) {
      *ppv = static_cast<IUIAutomationFocusChangedEventHandler *>(this);
      AddRef();
      return S_OK;
    }
    return E_NOINTERFACE;
  }

  HRESULT STDMETHODCALLTYPE HandleFocusChangedEvent(
      IUIAutomationElement *sender) override {
    SenderIdentity identity = query_sender_identity(sender);
    if (identity.automationIdHr != "S_OK") {
      recorder->record_error(
          "focusChanged sender AutomationId query returned " +
          identity.automationIdHr);
    }
    if (identity.nameHr != "S_OK") {
      recorder->record_error("focusChanged sender Name query returned " +
                             identity.nameHr);
    }
    bool sunFocusTarget =
        identity.automationIdPresent &&
        identity.automationId == kFocusTargetNodeIdentity &&
        identity.namePresent && identity.name == kFocusTargetNodeLabel;
    if (!sunFocusTarget) {
      CallbackRecorder::UnrelatedFocusChangedCallback diagnostic;
      diagnostic.senderAutomationId = identity.automationId;
      diagnostic.senderAutomationIdPresent =
          identity.automationIdPresent;
      diagnostic.senderName = identity.name;
      diagnostic.senderNamePresent = identity.namePresent;
      diagnostic.senderAutomationIdHr =
          identity.automationIdHr;
      diagnostic.senderNameHr = identity.nameHr;
      recorder->unrelatedFocusChangedCallbacks.push_back(diagnostic);
      return S_OK;
    }
    ++recorder->focusChangedCount;
    std::ostringstream line;
    line << "{\"channel\":" << json_quote(kFocusChangedChannel)
         << ",\"eventId\":" << kAutomationFocusChangedEventId
         << ",\"callbackApi\":" << json_quote(kFocusCallback)
         << ",\"registrationApi\":" << json_quote(kFocusApi)
         << ",\"senderAutomationId\":"
         << json_string_or_null(identity.automationIdPresent,
                                identity.automationId)
         << ",\"senderName\":"
         << json_string_or_null(identity.namePresent, identity.name)
         << ",\"callbackHr\":" << json_quote("S_OK")
         << ",\"senderAutomationIdHr\":" << json_quote(identity.automationIdHr)
         << ",\"senderNameHr\":" << json_quote(identity.nameHr) << "}";
    std::string writeError;
    if (recorder->append_line(line.str(), writeError)) {
      ++recorder->focusChangedWrites;
      return S_OK;
    }
    recorder->record_error("focusChanged " + writeError);
    return E_FAIL;
  }

  ULONG ownerRefCount() const {
    return static_cast<ULONG>(refCount);
  }

 private:
  LONG refCount;
  CallbackRecorder *recorder;
};

class FocusStatePropertyHandler
    : public IUIAutomationPropertyChangedEventHandler {
 public:
  explicit FocusStatePropertyHandler(CallbackRecorder *recorderHandle)
      : refCount(1), recorder(recorderHandle) {}

  ULONG STDMETHODCALLTYPE AddRef() override {
    return static_cast<ULONG>(InterlockedIncrement(&refCount));
  }

  ULONG STDMETHODCALLTYPE Release() override {
    return static_cast<ULONG>(InterlockedDecrement(&refCount));
  }

  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID riid, void **ppv) override {
    if (ppv == NULL) {
      return E_POINTER;
    }
    *ppv = NULL;
    if (IsEqualIID(riid, IID_IUnknown) ||
        IsEqualIID(riid, __uuidof(IUIAutomationPropertyChangedEventHandler))) {
      *ppv = static_cast<IUIAutomationPropertyChangedEventHandler *>(this);
      AddRef();
      return S_OK;
    }
    return E_NOINTERFACE;
  }

  HRESULT STDMETHODCALLTYPE HandlePropertyChangedEvent(
      IUIAutomationElement *sender, PROPERTYID propertyId,
      VARIANT newValue) override {
    ++recorder->focusStatePropertyCount;
    SenderIdentity identity = query_sender_identity(sender);
    if (identity.automationIdHr != "S_OK") {
      recorder->record_error(
          "focusStateProperty sender AutomationId query returned " +
          identity.automationIdHr);
    }
    if (identity.nameHr != "S_OK") {
      recorder->record_error("focusStateProperty sender Name query returned " +
                             identity.nameHr);
    }
    std::string valueType;
    bool valueKnown = false;
    bool booleanValue = false;
    if (newValue.vt == VT_BOOL) {
      valueType = "boolean";
      valueKnown = true;
      booleanValue = newValue.boolVal != VARIANT_FALSE;
    } else if (newValue.vt == VT_EMPTY) {
      valueType = "empty";
    } else {
      valueType = "vt-" + std::to_string(static_cast<int32_t>(newValue.vt));
    }
    std::ostringstream line;
    line << "{\"channel\":" << json_quote(kFocusStatePropertyChannel)
         << ",\"eventId\":" << kAutomationPropertyChangedEventId
         << ",\"callbackApi\":" << json_quote(kPropertyCallback)
         << ",\"registrationApi\":" << json_quote(kPropertyApi)
         << ",\"senderAutomationId\":"
         << json_string_or_null(identity.automationIdPresent,
                                identity.automationId)
         << ",\"senderName\":"
         << json_string_or_null(identity.namePresent, identity.name)
         << ",\"propertyId\":" << static_cast<int32_t>(propertyId)
         << ",\"propertyName\":"
         << json_quote(property_name(static_cast<int32_t>(propertyId)))
         << ",\"newValueType\":" << json_quote(valueType)
         << ",\"newValue\":"
         << (valueKnown ? (booleanValue ? "true" : "false") : "null")
         << ",\"callbackHr\":" << json_quote("S_OK")
         << ",\"senderAutomationIdHr\":" << json_quote(identity.automationIdHr)
         << ",\"senderNameHr\":" << json_quote(identity.nameHr) << "}";
    std::string writeError;
    if (recorder->append_line(line.str(), writeError)) {
      ++recorder->focusStatePropertyWrites;
      return S_OK;
    }
    recorder->record_error("focusStateProperty " + writeError);
    return E_FAIL;
  }

  ULONG ownerRefCount() const {
    return static_cast<ULONG>(refCount);
  }

 private:
  LONG refCount;
  CallbackRecorder *recorder;
};

struct RegistrationFacts {
  std::string notificationQueryInterfaceHr;
  std::string notificationHandlerRegistrationHr;
  bool notificationRegistered = false;
  std::string notificationScope;
  std::string focusChangedHandlerRegistrationHr;
  bool focusChangedRegistered = false;
  std::string focusScope;
  std::string propertyHandlerRegistrationHr;
  bool propertyRegistered = false;
  std::string propertyScope;
  bool notificationUnavailablePresent = false;
  std::string notificationUnavailableKind;
  std::string notificationUnavailableApi;
  std::string notificationUnavailableHr;
  std::string notificationUnavailableDetail;
  bool focusUnavailablePresent = false;
  std::string focusUnavailableKind;
  std::string focusUnavailableApi;
  std::string focusUnavailableHr;
  std::string focusUnavailableDetail;
};

static std::string unavailable_reason_json(bool present,
                                          const std::string &kind,
                                          const std::string &api,
                                          const std::string &hr,
                                          const std::string &detail) {
  if (!present) {
    return "null";
  }
  std::ostringstream out;
  out << "{\"kind\":" << json_quote(kind)
      << ",\"api\":" << json_quote(api)
      << ",\"hr\":" << json_quote(hr)
      << ",\"detail\":" << json_quote(detail) << "}";
  return out.str();
}

static std::string registration_json(const RegistrationFacts &facts) {
  std::ostringstream out;
  out << "{\n"
      << "    \"notificationHandler\": {\n"
      << "      \"api\":" << json_quote(kNotificationApi) << ",\n"
      << "      \"queryInterfaceHr\":"
      << json_string_or_null(!facts.notificationQueryInterfaceHr.empty(),
                             facts.notificationQueryInterfaceHr)
      << ",\n"
      << "      \"handlerRegistrationHr\":"
      << json_string_or_null(!facts.notificationHandlerRegistrationHr.empty(),
                             facts.notificationHandlerRegistrationHr)
      << ",\n"
      << "      \"registered\":"
      << (facts.notificationRegistered ? "true" : "false") << ",\n"
      << "      \"scope\":" << json_quote(facts.notificationScope) << "\n"
      << "    },\n"
      << "    \"focusChangedHandler\": {\n"
      << "      \"api\":" << json_quote(kFocusApi) << ",\n"
      << "      \"handlerRegistrationHr\":"
      << json_string_or_null(!facts.focusChangedHandlerRegistrationHr.empty(),
                             facts.focusChangedHandlerRegistrationHr)
      << ",\n"
      << "      \"registered\":"
      << (facts.focusChangedRegistered ? "true" : "false") << ",\n"
      << "      \"scope\":" << json_quote(facts.focusScope) << "\n"
      << "    },\n"
      << "    \"focusStatePropertyHandler\": {\n"
      << "      \"api\":" << json_quote(kPropertyApi) << ",\n"
      << "      \"handlerRegistrationHr\":"
      << json_string_or_null(!facts.propertyHandlerRegistrationHr.empty(),
                             facts.propertyHandlerRegistrationHr)
      << ",\n"
      << "      \"registered\":"
      << (facts.propertyRegistered ? "true" : "false") << ",\n"
      << "      \"scope\":" << json_quote(facts.propertyScope) << "\n"
      << "    }\n"
      << "  }";
  return out.str();
}

struct CleanupClientFacts {
  bool notificationRemoveAttempted;
  std::string notificationRemoveHr;
  bool focusChangedRemoveAttempted;
  std::string focusChangedRemoveHr;
  bool propertyRemoveAttempted;
  std::string propertyRemoveHr;
  uint64_t notificationHandlerOwnerRemaining;
  uint64_t focusChangedHandlerOwnerRemaining;
  uint64_t propertyHandlerOwnerRemaining;
  uint64_t rootElementReleaseRemaining;
  uint64_t automation2ReleaseRemaining;
  uint64_t automationReleaseRemaining;
  bool comUninitialized;
  bool cleanupComplete;
  std::vector<std::string> errors;
};

struct ClientState {
  ClientOptions options;
  std::string clientExecutable;
  uint32_t clientPid;
  bool hostReadyRead;
  uint64_t hostPid;
  std::string hostExecutable;
  bool distinctExecutablePid;
  bool distinctHostClientExecutables;
  std::string hostHwndHex;
  std::string hostHwndDecimal;
  std::string coInitializeExResult;
  std::string coCreateInstanceResult;
  bool automationObjectReturned;
  std::string autoSetFocusQueryHr;
  std::string autoSetFocusBeforeHr;
  bool autoSetFocusBeforeEnabled;
  std::string autoSetFocusDisableHr;
  std::string autoSetFocusAfterHr;
  bool autoSetFocusAfterEnabled;
  bool explicitSetFocusCalled;
  std::string elementFromHandleHr;
  bool elementReturned;
  RegistrationFacts registration;
  bool registrationMarkerWritten;
  std::string registrationMarkerContent;
  bool actionMarkerObserved;
  std::string actionMarkerContent;
  int32_t notificationCount;
  int32_t focusChangedCount;
  int32_t focusStatePropertyCount;
  int32_t notificationWrites;
  int32_t focusChangedWrites;
  int32_t focusStatePropertyWrites;
  std::vector<std::string> callbackErrors;
  std::vector<CallbackRecorder::UnrelatedFocusChangedCallback>
      unrelatedFocusChangedCallbacks;
  std::string clientStatus;
  std::string stage;
  bool stagePresent;
  std::string reason;
  CleanupClientFacts cleanup;

  ClientState()
      : clientPid(GetCurrentProcessId()),
        hostReadyRead(false),
        hostPid(0),
        distinctExecutablePid(false),
        distinctHostClientExecutables(false),
        automationObjectReturned(false),
        autoSetFocusBeforeEnabled(false),
        autoSetFocusAfterEnabled(false),
        explicitSetFocusCalled(false),
        elementReturned(false),
        registrationMarkerWritten(false),
        actionMarkerObserved(false),
        notificationCount(0),
        focusChangedCount(0),
        focusStatePropertyCount(0),
        notificationWrites(0),
        focusChangedWrites(0),
        focusStatePropertyWrites(0),
        clientStatus("failed"),
        stagePresent(false) {}
};

static std::string cleanup_json(const CleanupClientFacts &cleanup) {
  std::ostringstream out;
  out << "{\n"
      << "    \"notificationHandlerRemoveHr\":"
      << json_string_or_null(cleanup.notificationRemoveAttempted,
                             cleanup.notificationRemoveHr)
      << ",\n"
      << "    \"focusChangedHandlerRemoveHr\":"
      << json_string_or_null(cleanup.focusChangedRemoveAttempted,
                             cleanup.focusChangedRemoveHr)
      << ",\n"
      << "    \"focusStatePropertyHandlerRemoveHr\":"
      << json_string_or_null(cleanup.propertyRemoveAttempted,
                             cleanup.propertyRemoveHr)
      << ",\n"
      << "    \"notificationHandlerOwnerReleaseRemaining\":"
      << cleanup.notificationHandlerOwnerRemaining << ",\n"
      << "    \"focusChangedHandlerOwnerReleaseRemaining\":"
      << cleanup.focusChangedHandlerOwnerRemaining << ",\n"
      << "    \"focusStatePropertyHandlerOwnerReleaseRemaining\":"
      << cleanup.propertyHandlerOwnerRemaining << ",\n"
      << "    \"rootElementReleaseRemaining\":"
      << cleanup.rootElementReleaseRemaining << ",\n"
      << "    \"automation2ReleaseRemaining\":"
      << cleanup.automation2ReleaseRemaining << ",\n"
      << "    \"automationReleaseRemaining\":"
      << cleanup.automationReleaseRemaining << ",\n"
      << "    \"comUninitialized\":"
      << (cleanup.comUninitialized ? "true" : "false") << ",\n"
      << "    \"cleanupComplete\":"
      << (cleanup.cleanupComplete ? "true" : "false") << ",\n"
      << "    \"cleanupErrors\": [";
  for (size_t index = 0; index < cleanup.errors.size(); ++index) {
    if (index > 0) {
      out << ", ";
    }
    out << json_quote(cleanup.errors[index]);
  }
  out << "]\n  }";
  return out.str();
}

static std::string client_result_json(const ClientState &state) {
  std::ostringstream out;
  out << "{\n"
      << "  \"schemaVersion\": 1,\n"
      << "  \"kind\": \"moui-sun-accessibility-windows-uia-delivered-events-client\",\n"
      << "  \"runId\":" << json_quote(state.options.runId) << ",\n"
      << "  \"platform\": \"windows\",\n"
      << "  \"clientExecutableName\":" << json_quote(state.clientExecutable)
      << ",\n"
      << "  \"clientProcessId\":" << state.clientPid << ",\n"
      << "  \"hostProcessId\":" << state.hostPid << ",\n"
      << "  \"hostExecutableName\":" << json_quote(state.hostExecutable)
      << ",\n"
      << "  \"hostHwndHex\":"
      << json_string_or_null(!state.hostHwndHex.empty(), state.hostHwndHex)
      << ",\n"
      << "  \"hostHwndDecimal\":"
      << json_string_or_null(!state.hostHwndDecimal.empty(),
                             state.hostHwndDecimal)
      << ",\n"
      << "  \"hostReadyRead\":" << (state.hostReadyRead ? "true" : "false")
      << ",\n"
      << "  \"distinctExecutablePid\":"
      << (state.distinctExecutablePid ? "true" : "false") << ",\n"
      << "  \"distinctHostClientExecutables\":"
      << (state.distinctHostClientExecutables ? "true" : "false") << ",\n"
      << "  \"comApartment\": \"STA\",\n"
      << "  \"coInitializeExResult\":"
      << json_string_or_null(!state.coInitializeExResult.empty(),
                             state.coInitializeExResult)
      << ",\n"
      << "  \"coCreateInstanceResult\":"
      << json_string_or_null(!state.coCreateInstanceResult.empty(),
                             state.coCreateInstanceResult)
      << ",\n"
      << "  \"automationObjectReturned\":"
      << (state.automationObjectReturned ? "true" : "false") << ",\n"
      << "  \"autoSetFocusQueryHr\":"
      << json_string_or_null(!state.autoSetFocusQueryHr.empty(),
                             state.autoSetFocusQueryHr)
      << ",\n"
      << "  \"autoSetFocusBeforeHr\":"
      << json_string_or_null(!state.autoSetFocusBeforeHr.empty(),
                             state.autoSetFocusBeforeHr)
      << ",\n"
      << "  \"autoSetFocusBeforeEnabled\":"
      << (state.autoSetFocusBeforeEnabled ? "true" : "false") << ",\n"
      << "  \"autoSetFocusDisableHr\":"
      << json_string_or_null(!state.autoSetFocusDisableHr.empty(),
                             state.autoSetFocusDisableHr)
      << ",\n"
      << "  \"autoSetFocusAfterHr\":"
      << json_string_or_null(!state.autoSetFocusAfterHr.empty(),
                             state.autoSetFocusAfterHr)
      << ",\n"
      << "  \"autoSetFocusAfterEnabled\":"
      << (state.autoSetFocusAfterEnabled ? "true" : "false") << ",\n"
      << "  \"explicitSetFocusCalled\":"
      << (state.explicitSetFocusCalled ? "true" : "false") << ",\n"
      << "  \"attachmentApi\": \"IUIAutomation::ElementFromHandle\",\n"
      << "  \"elementFromHandleHr\":"
      << json_string_or_null(!state.elementFromHandleHr.empty(),
                             state.elementFromHandleHr)
      << ",\n"
      << "  \"elementReturned\":"
      << (state.elementReturned ? "true" : "false") << ",\n"
      << "  \"registration\": " << registration_json(state.registration)
      << ",\n"
      << "  \"notificationUnavailableReason\":"
      << unavailable_reason_json(
             state.registration.notificationUnavailablePresent,
             state.registration.notificationUnavailableKind,
             state.registration.notificationUnavailableApi,
             state.registration.notificationUnavailableHr,
             state.registration.notificationUnavailableDetail)
      << ",\n"
      << "  \"focusUnavailableReason\":"
      << unavailable_reason_json(
             state.registration.focusUnavailablePresent,
             state.registration.focusUnavailableKind,
             state.registration.focusUnavailableApi,
             state.registration.focusUnavailableHr,
             state.registration.focusUnavailableDetail)
      << ",\n"
      << "  \"registrationMarkerWritten\":"
      << (state.registrationMarkerWritten ? "true" : "false") << ",\n"
      << "  \"registrationMarkerContent\":"
      << json_string_or_null(!state.registrationMarkerContent.empty(),
                             state.registrationMarkerContent)
      << ",\n"
      << "  \"actionMarkerObserved\":"
      << (state.actionMarkerObserved ? "true" : "false") << ",\n"
      << "  \"actionMarkerContent\":"
      << json_string_or_null(!state.actionMarkerContent.empty(),
                             state.actionMarkerContent)
      << ",\n"
      << "  \"callbackWaitMs\":" << kCallbackWaitMs << ",\n"
      << "  \"callbackCounts\": {\n"
      << "    \"notification\":" << state.notificationCount << ",\n"
      << "    \"focusChanged\":" << state.focusChangedCount << ",\n"
      << "    \"focusStateProperty\":" << state.focusStatePropertyCount
      << "\n  },\n"
      << "  \"callbackWrites\": {\n"
      << "    \"notification\":" << state.notificationWrites << ",\n"
      << "    \"focusChanged\":" << state.focusChangedWrites << ",\n"
      << "    \"focusStateProperty\":" << state.focusStatePropertyWrites
      << "\n  },\n"
      << "  \"callbackErrors\": [";
  for (size_t index = 0; index < state.callbackErrors.size(); ++index) {
    if (index > 0) {
      out << ", ";
    }
    out << json_quote(state.callbackErrors[index]);
  }
  out << "],\n"
      << "  \"unrelatedFocusChangedCallbacks\": [";
  for (size_t index = 0;
       index < state.unrelatedFocusChangedCallbacks.size(); ++index) {
    if (index > 0) {
      out << ", ";
    }
    const CallbackRecorder::UnrelatedFocusChangedCallback &callback =
        state.unrelatedFocusChangedCallbacks[index];
    out << "{\"classification\":" << json_quote("unrelated-global-focus")
        << ",\"eventId\":" << kAutomationFocusChangedEventId
        << ",\"callbackApi\":" << json_quote(kFocusCallback)
        << ",\"registrationApi\":" << json_quote(kFocusApi)
        << ",\"senderAutomationId\":"
        << json_string_or_null(callback.senderAutomationIdPresent,
                               callback.senderAutomationId)
        << ",\"senderName\":"
        << json_string_or_null(callback.senderNamePresent,
                               callback.senderName)
        << ",\"callbackHr\":" << json_quote("S_OK")
        << ",\"senderAutomationIdHr\":"
        << json_quote(callback.senderAutomationIdHr)
        << ",\"senderNameHr\":" << json_quote(callback.senderNameHr)
        << "}";
  }
  out << "],\n"
      << "  \"clientStatus\":" << json_quote(state.clientStatus) << ",\n"
      << "  \"stage\":"
      << json_string_or_null(state.stagePresent, state.stage) << ",\n"
      << "  \"reason\":" << json_quote(state.reason) << ",\n"
      << "  \"cleanup\": " << cleanup_json(state.cleanup) << "\n"
      << "}\n";
  return out.str();
}

static void pump_messages_once() {
  MSG message;
  while (PeekMessageW(&message, NULL, 0, 0, PM_REMOVE)) {
    if (message.message == WM_QUIT) {
      return;
    }
    TranslateMessage(&message);
    DispatchMessageW(&message);
  }
}

static bool pump_until_path_exists(const std::string &path,
                                   uint64_t timeoutMs) {
  uint64_t start = GetTickCount64();
  while (GetTickCount64() - start < timeoutMs) {
    pump_messages_once();
    DWORD attributes = GetFileAttributesA(path.c_str());
    if (attributes != INVALID_FILE_ATTRIBUTES &&
        (attributes & FILE_ATTRIBUTE_DIRECTORY) == 0) {
      return true;
    }
    Sleep(5);
  }
  pump_messages_once();
  DWORD attributes = GetFileAttributesA(path.c_str());
  return attributes != INVALID_FILE_ATTRIBUTES &&
         (attributes & FILE_ATTRIBUTE_DIRECTORY) == 0;
}

static void pump_messages_for(uint64_t milliseconds) {
  uint64_t start = GetTickCount64();
  while (GetTickCount64() - start < milliseconds) {
    pump_messages_once();
    Sleep(5);
  }
  pump_messages_once();
}

static bool write_registration_marker(ClientState &state,
                                      const std::string &markerContent) {
  state.registrationMarkerContent = markerContent;
  state.registrationMarkerWritten = write_text_file_atomic(
      state.options.registrationMarkerPath, markerContent + "\n");
  return state.registrationMarkerWritten;
}

static void cleanup_client(
    ClientState &state, IUIAutomation *automation,
    IUIAutomationElement *rootElement, IUIAutomation2 *automation2,
    IUIAutomation5 *automation5, NotificationHandler &notificationHandler,
    FocusChangedHandler &focusChangedHandler,
    FocusStatePropertyHandler &propertyHandler, bool comInitialized) {
  state.cleanup = CleanupClientFacts{};
  state.cleanup.cleanupComplete = true;
  if (state.registration.notificationRegistered &&
      rootElement != NULL && automation5 != NULL) {
    state.cleanup.notificationRemoveAttempted = true;
    HRESULT hr = automation5->RemoveNotificationEventHandler(
        rootElement, &notificationHandler);
    state.cleanup.notificationRemoveHr =
        hresult_name(static_cast<int32_t>(hr));
    if (FAILED(hr)) {
      state.cleanup.errors.push_back(
          "RemoveNotificationEventHandler returned " +
          state.cleanup.notificationRemoveHr);
    }
  }
  if (state.registration.focusChangedRegistered && automation != NULL) {
    state.cleanup.focusChangedRemoveAttempted = true;
    HRESULT hr = automation->RemoveFocusChangedEventHandler(
        &focusChangedHandler);
    state.cleanup.focusChangedRemoveHr =
        hresult_name(static_cast<int32_t>(hr));
    if (FAILED(hr)) {
      state.cleanup.errors.push_back(
          "RemoveFocusChangedEventHandler returned " +
          state.cleanup.focusChangedRemoveHr);
    }
  }
  if (state.registration.propertyRegistered && rootElement != NULL &&
      automation != NULL) {
    state.cleanup.propertyRemoveAttempted = true;
    HRESULT hr = automation->RemovePropertyChangedEventHandler(
        rootElement, &propertyHandler);
    state.cleanup.propertyRemoveHr = hresult_name(static_cast<int32_t>(hr));
    if (FAILED(hr)) {
      state.cleanup.errors.push_back(
          "RemovePropertyChangedEventHandler returned " +
          state.cleanup.propertyRemoveHr);
    }
  }
  state.cleanup.notificationHandlerOwnerRemaining =
      static_cast<uint64_t>(notificationHandler.Release());
  state.cleanup.focusChangedHandlerOwnerRemaining =
      static_cast<uint64_t>(focusChangedHandler.Release());
  state.cleanup.propertyHandlerOwnerRemaining =
      static_cast<uint64_t>(propertyHandler.Release());
  if (state.cleanup.notificationHandlerOwnerRemaining != 0) {
    state.cleanup.errors.push_back(
        "notification handler retained references after removal");
  }
  if (state.cleanup.focusChangedHandlerOwnerRemaining != 0) {
    state.cleanup.errors.push_back(
        "focusChanged handler retained references after removal");
  }
  if (state.cleanup.propertyHandlerOwnerRemaining != 0) {
    state.cleanup.errors.push_back(
        "focusStateProperty handler retained references after removal");
  }
  state.cleanup.rootElementReleaseRemaining =
      rootElement == NULL ? 0 : static_cast<uint64_t>(rootElement->Release());
  state.cleanup.automation2ReleaseRemaining =
      automation2 == NULL ? 0 : static_cast<uint64_t>(automation2->Release());
  state.cleanup.automationReleaseRemaining =
      automation == NULL ? 0 : static_cast<uint64_t>(automation->Release());
  if (automation5 != NULL) {
    automation5->Release();
  }
  if (comInitialized) {
    CoUninitialize();
  }
  state.cleanup.comUninitialized = comInitialized;
  state.cleanup.cleanupComplete = state.cleanup.errors.empty();
}

static bool finalize_result(ClientState &state, int &exitCode) {
  if (!state.cleanup.cleanupComplete &&
      state.clientStatus != "failed") {
    std::string priorStatus = state.clientStatus;
    state.clientStatus = "failed";
    state.stage = "client-cleanup";
    state.stagePresent = true;
    state.reason =
        priorStatus == "skipped"
            ? "FAIL: client cleanup incomplete after explicit SKIP"
            : priorStatus == "partial"
                  ? "FAIL: client cleanup incomplete after partial delivery"
                  : "FAIL: client cleanup incomplete after delivery";
  }
  std::string resultError;
  bool written = write_text_file_atomic(
      state.options.clientResultPath, client_result_json(state));
  if (!written) {
    resultError = "could not atomically write client result JSON";
    std::fprintf(stderr, "%s\n", resultError.c_str());
    exitCode = 1;
    return false;
  }
  exitCode = state.clientStatus == "skipped" ? 0
             : state.clientStatus == "failed" ? 1
             : 0;
  return true;
}

int main(int argc, char **argv) {
  ClientState state;
  if (!parse_args(argc, argv, state.options)) {
    std::fprintf(stderr,
                 "usage: windows-uia-delivered-events-client.exe --run-id <id> "
                 "--host-ready <path> --client-registered <path> "
                 "--actions-done <path> --client-result <path> "
                 "--callbacks <path> [--timeout-ms <ms>]\n");
    return 2;
  }
  state.clientExecutable = module_basename();
  state.registration.notificationScope = "TreeScope_Subtree";
  state.registration.focusScope = "global";
  state.registration.propertyScope = "TreeScope_Subtree";
  CallbackRecorder recorder;
  recorder.callbacksPath = state.options.callbacksPath;
  NotificationHandler notificationHandler(&recorder);
  FocusChangedHandler focusChangedHandler(&recorder);
  FocusStatePropertyHandler propertyHandler(&recorder);
  IUIAutomation *automation = NULL;
  IUIAutomation2 *automation2 = NULL;
  IUIAutomation5 *automation5 = NULL;
  IUIAutomationElement *rootElement = NULL;
  bool comInitialized = false;
  int exitCode = 1;

  auto sync_recorder = [&]() {
    state.notificationCount = recorder.notificationCount;
    state.focusChangedCount = recorder.focusChangedCount;
    state.focusStatePropertyCount = recorder.focusStatePropertyCount;
    state.notificationWrites = recorder.notificationWrites;
    state.focusChangedWrites = recorder.focusChangedWrites;
    state.focusStatePropertyWrites = recorder.focusStatePropertyWrites;
    state.callbackErrors = recorder.errors;
    state.unrelatedFocusChangedCallbacks =
        recorder.unrelatedFocusChangedCallbacks;
  };
  auto fail_before_registration = [&](const std::string &stage,
                                      const std::string &reason) -> int {
    state.clientStatus = "failed";
    state.stage = stage;
    state.stagePresent = true;
    state.reason = reason;
    if (!state.registrationMarkerWritten) {
      write_registration_marker(state, "NOT_REGISTERED: " + reason);
      write_text_file_atomic(state.options.actionMarkerPath,
                             "ACTIONS_FAILED: FAIL: " + reason + "\n");
    }
    cleanup_client(state, automation, rootElement, automation2, automation5,
                   notificationHandler, focusChangedHandler, propertyHandler,
                   comInitialized);
    sync_recorder();
    finalize_result(state, exitCode);
    return exitCode;
  };
  auto skip_before_registration = [&](const std::string &stage,
                                      const std::string &reason,
                                      const std::string &api,
                                      const std::string &hr,
                                      const std::string &detail) -> int {
    state.registration.notificationUnavailablePresent = true;
    state.registration.notificationUnavailableKind =
        "environment-unavailable";
    state.registration.notificationUnavailableApi = api;
    state.registration.notificationUnavailableHr = hr;
    state.registration.notificationUnavailableDetail = detail;
    state.registration.focusUnavailablePresent = true;
    state.registration.focusUnavailableKind = "environment-unavailable";
    state.registration.focusUnavailableApi = api;
    state.registration.focusUnavailableHr = hr;
    state.registration.focusUnavailableDetail = detail;
    state.clientStatus = "skipped";
    state.stage = stage;
    state.stagePresent = true;
    state.reason = reason;
    write_registration_marker(state, "NOT_REGISTERED: " + reason);
    write_text_file_atomic(state.options.actionMarkerPath,
                           "ACTIONS_FAILED: skipped: " + reason + "\n");
    cleanup_client(state, automation, rootElement, automation2, automation5,
                   notificationHandler, focusChangedHandler, propertyHandler,
                   comInitialized);
    sync_recorder();
    finalize_result(state, exitCode);
    return exitCode;
  };

  std::string hostReady;
  if (!read_text_file(state.options.hostReadyPath, hostReady)) {
    return fail_before_registration(
        "client-host-ready",
        "FAIL: client could not read the host-ready JSON file");
  }
  state.hostReadyRead = true;
  JsonScalar kind = extract_json_scalar(hostReady, "kind");
  JsonScalar hostReadyFlag = extract_json_scalar(hostReady, "hostReady");
  JsonScalar bridgeAttached = extract_json_scalar(hostReady, "bridgeAttached");
  JsonScalar windowShown = extract_json_scalar(hostReady, "windowShown");
  JsonScalar windowVisible = extract_json_scalar(hostReady, "windowVisible");
  JsonScalar hostPidScalar = extract_json_scalar(hostReady, "hostProcessId");
  JsonScalar hostExecutableScalar =
      extract_json_scalar(hostReady, "hostExecutableName");
  JsonScalar hostHwndHexScalar =
      extract_json_scalar(hostReady, "hostHwndHex");
  JsonScalar hostHwndDecimalScalar =
      extract_json_scalar(hostReady, "hostHwndDecimal");
  JsonScalar runIdScalar = extract_json_scalar(hostReady, "runId");
  uint64_t hwndFromHex = 0;
  uint64_t hwndFromDecimal = 0;
  if (!kind.found || !kind.isString ||
      kind.text != "moui-sun-accessibility-windows-uia-delivered-events-host-ready" ||
      !hostReadyFlag.found || !hostReadyFlag.isBool ||
      !hostReadyFlag.boolean || !bridgeAttached.found ||
      !bridgeAttached.isBool || !bridgeAttached.boolean ||
      !windowShown.found || !windowShown.isBool || windowShown.boolean ||
      !windowVisible.found || !windowVisible.isBool || windowVisible.boolean ||
      !hostPidScalar.found || !hostPidScalar.isNumber ||
      hostPidScalar.number == 0 || hostPidScalar.number > 0xffffffffULL ||
      !hostExecutableScalar.found || !hostExecutableScalar.isString ||
      hostExecutableScalar.text.empty() ||
      hostExecutableScalar.text.find_first_of("\\/") != std::string::npos ||
      !runIdScalar.found || !runIdScalar.isString ||
      runIdScalar.text != state.options.runId ||
      !hostHwndHexScalar.found || !hostHwndHexScalar.isString ||
      !hostHwndDecimalScalar.found || !hostHwndDecimalScalar.isString ||
      !parse_hex64(hostHwndHexScalar.text, hwndFromHex) ||
      !parse_canonical_decimal(hostHwndDecimalScalar.text,
                               hwndFromDecimal) ||
      hwndFromHex == 0 || hwndFromHex != hwndFromDecimal) {
    return fail_before_registration(
        "client-host-ready",
        "FAIL: host-ready JSON did not contain a valid hidden host HWND, "
        "host process identity, and matching run ID");
  }
  state.hostPid = hostPidScalar.number;
  state.hostExecutable = hostExecutableScalar.text;
  state.hostHwndHex = hostHwndHexScalar.text;
  state.hostHwndDecimal = hostHwndDecimalScalar.text;
  state.distinctExecutablePid = state.hostPid != state.clientPid;
  state.distinctHostClientExecutables =
      state.hostExecutable != state.clientExecutable;
  if (!state.distinctExecutablePid ||
      !state.distinctHostClientExecutables) {
    return fail_before_registration(
        "client-separation",
        "FAIL: host and client process/executable identity was not distinct");
  }
  HWND hostHwnd = reinterpret_cast<HWND>(
      static_cast<uintptr_t>(hwndFromDecimal));

  HRESULT coHr = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
  state.coInitializeExResult = hresult_name(static_cast<int32_t>(coHr));
  if (FAILED(coHr)) {
    std::string hr = state.coInitializeExResult;
    if (is_environment_skip_hresult(hr)) {
      return skip_before_registration(
          "client-com",
          "SKIP: CoInitializeEx(COINIT_APARTMENTTHREADED) returned " + hr,
          "CoInitializeEx", hr,
          "separate client could not initialize a Windows COM STA runtime");
    }
    return fail_before_registration(
        "client-com",
        "FAIL: CoInitializeEx(COINIT_APARTMENTTHREADED) returned " + hr);
  }
  comInitialized = true;

  HRESULT createHr = CoCreateInstance(
      CLSID_CUIAutomation8, NULL, CLSCTX_INPROC_SERVER, IID_IUIAutomation,
      reinterpret_cast<void **>(&automation));
  state.coCreateInstanceResult =
      hresult_name(static_cast<int32_t>(createHr));
  state.automationObjectReturned = automation != NULL;
  if (createHr != S_OK || automation == NULL) {
    std::string hr = state.coCreateInstanceResult;
    if (is_environment_skip_hresult(hr)) {
      return skip_before_registration(
          "client-com-runtime",
          "SKIP: CoCreateInstance(CLSID_CUIAutomation8) returned " + hr,
          "CoCreateInstance(CLSID_CUIAutomation8)", hr,
          "Windows UI Automation client runtime is unavailable in the separate "
          "client process");
    }
    return fail_before_registration(
        "client-com-runtime",
        "FAIL: CoCreateInstance(CLSID_CUIAutomation8) returned " + hr);
  }

  HRESULT queryHr = automation->QueryInterface(
      IID_IUIAutomation2, reinterpret_cast<void **>(&automation2));
  state.autoSetFocusQueryHr =
      hresult_name(static_cast<int32_t>(queryHr));
  if (queryHr != S_OK || automation2 == NULL) {
    return fail_before_registration(
        "client-automation-policy",
        "FAIL: IUIAutomation::QueryInterface(IID_IUIAutomation2) returned " +
            state.autoSetFocusQueryHr);
  }
  BOOL autoSetFocusBefore = TRUE;
  HRESULT beforeHr = automation2->get_AutoSetFocus(&autoSetFocusBefore);
  state.autoSetFocusBeforeHr =
      hresult_name(static_cast<int32_t>(beforeHr));
  state.autoSetFocusBeforeEnabled = autoSetFocusBefore != FALSE;
  if (beforeHr != S_OK) {
    return fail_before_registration(
        "client-automation-policy",
        "FAIL: IUIAutomation2::get_AutoSetFocus(before) returned " +
            state.autoSetFocusBeforeHr);
  }
  HRESULT disableHr = automation2->put_AutoSetFocus(FALSE);
  state.autoSetFocusDisableHr =
      hresult_name(static_cast<int32_t>(disableHr));
  if (disableHr != S_OK) {
    return fail_before_registration(
        "client-automation-policy",
        "FAIL: IUIAutomation2::put_AutoSetFocus(FALSE) returned " +
            state.autoSetFocusDisableHr);
  }
  BOOL autoSetFocusAfter = TRUE;
  HRESULT afterHr = automation2->get_AutoSetFocus(&autoSetFocusAfter);
  state.autoSetFocusAfterHr =
      hresult_name(static_cast<int32_t>(afterHr));
  state.autoSetFocusAfterEnabled = autoSetFocusAfter != FALSE;
  if (afterHr != S_OK || state.autoSetFocusAfterEnabled) {
    return fail_before_registration(
        "client-automation-policy",
        "FAIL: IUIAutomation2::get_AutoSetFocus(after) returned " +
            state.autoSetFocusAfterHr + " with disabled=false expected");
  }
  state.explicitSetFocusCalled = false;

  HRESULT attachHr =
      automation->ElementFromHandle(hostHwnd, &rootElement);
  state.elementFromHandleHr =
      hresult_name(static_cast<int32_t>(attachHr));
  state.elementReturned = rootElement != NULL;
  if (attachHr != S_OK || rootElement == NULL) {
    std::string hr = state.elementFromHandleHr;
    if (is_environment_skip_hresult(hr)) {
      return skip_before_registration(
          "client-attachment",
          "SKIP: IUIAutomation::ElementFromHandle returned " + hr +
              " for the bounded hidden host HWND",
          "IUIAutomation::ElementFromHandle", hr,
          "separate UIA client could not attach to the hidden host HWND in "
          "this Windows environment");
    }
    return fail_before_registration(
        "client-attachment",
        "FAIL: IUIAutomation::ElementFromHandle returned " + hr +
            " with elementReturned=" + (rootElement == NULL ? "false" : "true"));
  }

  HRESULT query5Hr = automation->QueryInterface(
      IID_IUIAutomation5, reinterpret_cast<void **>(&automation5));
  state.registration.notificationQueryInterfaceHr =
      hresult_name(static_cast<int32_t>(query5Hr));
  if (query5Hr == S_OK && automation5 != NULL) {
    HRESULT addNotificationHr = automation5->AddNotificationEventHandler(
        rootElement, TreeScope_Subtree, NULL, &notificationHandler);
    state.registration.notificationHandlerRegistrationHr =
        hresult_name(static_cast<int32_t>(addNotificationHr));
    state.registration.notificationRegistered = addNotificationHr == S_OK;
  } else {
    state.registration.notificationRegistered = false;
  }
  if (!state.registration.notificationRegistered) {
    state.registration.notificationUnavailablePresent = true;
    state.registration.notificationUnavailableKind =
        query5Hr == S_OK ? "uia-interface-unavailable"
                         : "uia-capability-unavailable";
    state.registration.notificationUnavailableApi =
        query5Hr == S_OK ? kNotificationApi : "IUIAutomation5";
    state.registration.notificationUnavailableHr =
        query5Hr == S_OK
            ? (state.registration.notificationHandlerRegistrationHr.empty()
                   ? "E_POINTER"
                   : state.registration.notificationHandlerRegistrationHr)
            : state.registration.notificationQueryInterfaceHr;
    state.registration.notificationUnavailableDetail =
        query5Hr == S_OK
            ? "separate client could not register the public notification "
              "event handler"
            : "separate client could not query IUIAutomation5 notification "
              "handler interface";
  }

  HRESULT focusHr =
      automation->AddFocusChangedEventHandler(NULL, &focusChangedHandler);
  state.registration.focusChangedHandlerRegistrationHr =
      hresult_name(static_cast<int32_t>(focusHr));
  state.registration.focusChangedRegistered = focusHr == S_OK;
  SAFEARRAY *properties = SafeArrayCreateVector(VT_I4, 0, 1);
  HRESULT propertyHr = E_OUTOFMEMORY;
  if (properties != NULL) {
    LONG propertyIndex = 0;
    LONG propertyId = kHasKeyboardFocusPropertyId;
    HRESULT putElementHr =
        SafeArrayPutElement(properties, &propertyIndex, &propertyId);
    if (SUCCEEDED(putElementHr)) {
      propertyHr = automation->AddPropertyChangedEventHandler(
          rootElement, TreeScope_Subtree, NULL, &propertyHandler, properties);
    }
    SafeArrayDestroy(properties);
  }
  state.registration.propertyHandlerRegistrationHr =
      hresult_name(static_cast<int32_t>(propertyHr));
  state.registration.propertyRegistered = propertyHr == S_OK;

  bool focusAvailable = state.registration.focusChangedRegistered ||
                        state.registration.propertyRegistered;
  if (!focusAvailable) {
    state.registration.focusUnavailablePresent = true;
    state.registration.focusUnavailableKind =
        "uia-capability-unavailable";
    state.registration.focusUnavailableApi =
        "IUIAutomation focus/property changed handler registration";
    state.registration.focusUnavailableHr =
        "focusChanged=" + state.registration.focusChangedHandlerRegistrationHr +
        ";focusStateProperty=" +
        state.registration.propertyHandlerRegistrationHr;
    state.registration.focusUnavailableDetail =
        "separate client could not register either a focus-changed handler or "
        "the HasKeyboardFocus property-changed handler";
  }

  if (!state.registration.notificationRegistered && !focusAvailable) {
    bool notificationCapabilitySkip =
        query5Hr != S_OK &&
        is_capability_skip_hresult(
            state.registration.notificationQueryInterfaceHr);
    bool focusCapabilitySkip =
        is_capability_skip_hresult(
            state.registration.focusChangedHandlerRegistrationHr) &&
        is_capability_skip_hresult(
            state.registration.propertyHandlerRegistrationHr);
    if (notificationCapabilitySkip && focusCapabilitySkip) {
      std::string detail =
          "Windows UIA runtime did not expose the notification and focus "
          "event handler interfaces";
      state.registration.notificationUnavailableKind =
          "environment-unavailable";
      state.registration.notificationUnavailableDetail = detail;
      state.registration.focusUnavailableKind = "environment-unavailable";
      state.registration.focusUnavailableDetail = detail;
      state.clientStatus = "skipped";
      state.stage = "client-handler-registration";
      state.stagePresent = true;
      state.reason =
          "SKIP: Windows UIA runtime did not expose notification and focus "
          "event handler registration";
      write_registration_marker(state, "NOT_REGISTERED: " + state.reason);
      write_text_file_atomic(state.options.actionMarkerPath,
                             "ACTIONS_FAILED: skipped: " + state.reason + "\n");
      cleanup_client(state, automation, rootElement, automation2, automation5,
                     notificationHandler, focusChangedHandler, propertyHandler,
                     comInitialized);
      sync_recorder();
      finalize_result(state, exitCode);
      return exitCode;
    }
    std::string reason =
        "FAIL: separate client could not register any notification or focus "
        "event handler (notification=" +
        state.registration.notificationQueryInterfaceHr +
        "/" +
        state.registration.notificationHandlerRegistrationHr +
        ", focusChanged=" +
        state.registration.focusChangedHandlerRegistrationHr +
        ", focusStateProperty=" +
        state.registration.propertyHandlerRegistrationHr + ")";
    return fail_before_registration("client-handler-registration", reason);
  }
  std::string marker =
      state.registration.notificationRegistered && focusAvailable
          ? kRegistrationMarkerText
          : kRegistrationPartialMarkerText;
  if (!write_registration_marker(state, marker)) {
    return fail_before_registration(
        "client-registration-marker",
        "FAIL: client could not atomically write the registration marker");
  }
  bool actionMarkerSeen =
      pump_until_path_exists(state.options.actionMarkerPath,
                             state.options.timeoutMs);
  if (!actionMarkerSeen) {
    return fail_before_registration(
        "client-action-wait",
        "FAIL: client timed out waiting for host actions after handler "
        "registration");
  }
  std::string actionContent;
  read_text_file(state.options.actionMarkerPath, actionContent);
  state.actionMarkerObserved = true;
  state.actionMarkerContent = actionContent;
  if (actionContent.rfind("ACTIONS_FAILED:", 0) == 0) {
    std::string detail = actionContent.substr(14);
    while (!detail.empty() && detail.front() == ' ') {
      detail.erase(detail.begin());
    }
    if (detail.rfind("skipped:", 0) == 0) {
      std::string reason = detail.substr(8);
      while (!reason.empty() && reason.front() == ' ') {
        reason.erase(reason.begin());
      }
      state.clientStatus = "skipped";
      state.stage = "host-actions";
      state.stagePresent = true;
      state.reason = reason.empty()
                         ? "SKIP: host actions skipped after client registration"
                         : reason;
      cleanup_client(state, automation, rootElement, automation2, automation5,
                     notificationHandler, focusChangedHandler, propertyHandler,
                     comInitialized);
      sync_recorder();
      finalize_result(state, exitCode);
      return exitCode;
    }
    std::string reason =
        detail.rfind("FAIL:", 0) == 0
            ? detail
            : "FAIL: host actions did not complete (" + detail + ")";
    state.clientStatus = "failed";
    state.stage = "host-actions";
    state.stagePresent = true;
    state.reason = reason;
    cleanup_client(state, automation, rootElement, automation2, automation5,
                   notificationHandler, focusChangedHandler, propertyHandler,
                   comInitialized);
    sync_recorder();
    finalize_result(state, exitCode);
    return exitCode;
  }
  if (actionContent != kActionMarkerDoneText) {
    return fail_before_registration(
        "client-action-marker",
        "FAIL: host action marker content was not ACTIONS_DONE");
  }

  pump_messages_for(kCallbackWaitMs);
  sync_recorder();
  bool notificationDelivered =
      state.registration.notificationRegistered &&
      recorder.notificationCount == 1;
  bool focusChangedDelivered =
      state.registration.focusChangedRegistered &&
      recorder.focusChangedCount == 1;
  bool focusStateDelivered =
      state.registration.propertyRegistered &&
      recorder.focusStatePropertyCount == 1;
  bool focusDelivered = focusChangedDelivered || focusStateDelivered;
  bool duplicateOrUnexpected =
      recorder.notificationCount > 1 || recorder.focusChangedCount > 1 ||
      recorder.focusStatePropertyCount > 1 ||
      (!state.registration.notificationRegistered &&
       recorder.notificationCount > 0) ||
      (!state.registration.focusChangedRegistered &&
       recorder.focusChangedCount > 0) ||
      (!state.registration.propertyRegistered &&
       recorder.focusStatePropertyCount > 0) ||
      recorder.errors.size() > 0;
  std::string unavailableReason = "";
  if (notificationDelivered && focusDelivered && !duplicateOrUnexpected) {
    state.clientStatus = "passed";
    state.stagePresent = false;
    state.reason =
        "separate UIA client received one Sun adapter notification callback "
        "and focus/focus-state callback(s) with expected sender identity; "
        "no screen reader, inspector, OS keyboard focus, or physical desktop "
        "L3 observation claimed";
  } else if (notificationDelivered &&
             state.registration.focusUnavailablePresent &&
             !duplicateOrUnexpected) {
    state.clientStatus = "partial";
    state.stage = "focus-channel";
    state.stagePresent = true;
    state.reason =
        "PARTIAL: notification callback delivered by the separate UIA client "
        "while the focus/focus-state channel was unavailable: " +
        state.registration.focusUnavailableHr;
  } else if (focusDelivered &&
             state.registration.notificationUnavailablePresent &&
             !duplicateOrUnexpected) {
    state.clientStatus = "partial";
    state.stage = "notification-channel";
    state.stagePresent = true;
    state.reason =
        "PARTIAL: focus/focus-state callback delivered by the separate UIA "
        "client while the notification channel was unavailable: " +
        state.registration.notificationUnavailableHr;
  } else {
    std::string detail =
        duplicateOrUnexpected
            ? "duplicate, unexpected, or errored callback observed"
            : (!notificationDelivered && !focusDelivered)
                  ? "zero notification and focus callbacks delivered"
                  : (!notificationDelivered
                         ? "notification callback was not delivered after "
                           "handler registration"
                         : "focus/focus-state callback was not delivered after "
                           "handler registration");
    state.clientStatus = "failed";
    state.stage = "client-callback-delivery";
    state.stagePresent = true;
    state.reason = "FAIL: " + detail + " (notificationCount=" +
                   std::to_string(recorder.notificationCount) +
                   ", focusChangedCount=" +
                   std::to_string(recorder.focusChangedCount) +
                   ", focusStatePropertyCount=" +
                   std::to_string(recorder.focusStatePropertyCount) + ")";
  }
  cleanup_client(state, automation, rootElement, automation2, automation5,
                 notificationHandler, focusChangedHandler, propertyHandler,
                 comInitialized);
  sync_recorder();
  finalize_result(state, exitCode);
  return exitCode;
}
