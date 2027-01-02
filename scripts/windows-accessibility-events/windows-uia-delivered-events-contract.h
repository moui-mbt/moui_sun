#ifndef MOUI_WINDOWS_UIA_DELIVERED_EVENTS_CONTRACT_H
#define MOUI_WINDOWS_UIA_DELIVERED_EVENTS_CONTRACT_H

#include <cstdint>
#include <cstdio>
#include <iomanip>
#include <sstream>
#include <string>

static const char *const kRootNodeIdentity = "root";
static const char *const kRootNodeLabel = "MoUI Sun bounded UIA event host";
static const char *const kStatusNodeIdentity = "status";
static const char *const kStatusNodeLabel = "Status";
static const char *const kFocusTargetNodeIdentity = "focus-target";
static const char *const kFocusTargetNodeLabel = "Focus target";
static const char *const kAnnouncementDisplayString =
    "MoUI Sun polite live-region announcement: Saved";
static const char *const kAnnouncementActivityId =
    "moui.sun.accessibility.Announcement";
static const char *const kWindowClassName = "MoUI.Sun.UiaEventsHost";
static const char *const kWindowTitle = "MoUI Sun bounded UIA event host";
static const char *const kClientCallbacksFileName = "client-callbacks.jsonl";
static const char *const kRegistrationMarkerText = "REGISTERED";
static const char *const kActionMarkerDoneText = "ACTIONS_DONE";
static const char *const kNotificationApi =
    "IUIAutomation5::AddNotificationEventHandler";
static const char *const kNotificationCallback =
    "IUIAutomationNotificationEventHandler::HandleNotificationEvent";
static const char *const kFocusApi =
    "IUIAutomation::AddFocusChangedEventHandler";
static const char *const kFocusCallback =
    "IUIAutomationFocusChangedEventHandler::HandleFocusChangedEvent";
static const char *const kPropertyApi =
    "IUIAutomation::AddPropertyChangedEventHandler";
static const char *const kPropertyCallback =
    "IUIAutomationPropertyChangedEventHandler::HandlePropertyChangedEvent";
static const char *const kNotificationChannel = "notification";
static const char *const kFocusChangedChannel = "focusChanged";
static const char *const kFocusStatePropertyChannel = "focusStateProperty";
static const char *const kHasKeyboardFocusPropertyName = "HasKeyboardFocus";
static const char *const kHostExecutableName =
    "windows-uia-delivered-events-host.exe";
static const char *const kClientExecutableName =
    "windows-uia-delivered-events-client.exe";
static const char *const kRegistrationPartialMarkerText =
    "REGISTERED_PARTIAL";
static const char *const kNotRegisteredMarkerPrefix = "NOT_REGISTERED:";

static const int32_t kNotificationEventId = 20035;
static const int32_t kAutomationFocusChangedEventId = 20005;
static const int32_t kAutomationPropertyChangedEventId = 20004;
static const int32_t kHasKeyboardFocusPropertyId = 30008;
static const int32_t kAutomationIdPropertyId = 30011;
static const int32_t kNamePropertyId = 30005;
static const int32_t kNotificationKindActionCompleted = 2;
static const int32_t kNotificationProcessingAll = 2;

static std::string json_quote(const std::string &value) {
  std::ostringstream escaped;
  escaped << '"';
  for (size_t index = 0; index < value.size(); ++index) {
    unsigned char byte = static_cast<unsigned char>(value[index]);
    switch (byte) {
      case '"':
        escaped << "\\\"";
        break;
      case '\\':
        escaped << "\\\\";
        break;
      case '\b':
        escaped << "\\b";
        break;
      case '\f':
        escaped << "\\f";
        break;
      case '\n':
        escaped << "\\n";
        break;
      case '\r':
        escaped << "\\r";
        break;
      case '\t':
        escaped << "\\t";
        break;
      default:
        if (byte < 0x20) {
          escaped << "\\u" << std::hex << std::setw(4) << std::setfill('0')
                  << static_cast<int>(byte) << std::dec;
        } else {
          escaped << static_cast<char>(byte);
        }
        break;
    }
  }
  escaped << '"';
  return escaped.str();
}

static std::string json_string_or_null(bool present,
                                       const std::string &value) {
  return present ? json_quote(value) : "null";
}

static std::string hex64(uint64_t value) {
  std::ostringstream stream;
  stream << "0x" << std::hex << std::uppercase << std::setw(16)
         << std::setfill('0') << value;
  return stream.str();
}

static std::string decimal64(uint64_t value) {
  std::ostringstream stream;
  stream << std::dec << value;
  return stream.str();
}

static std::string hresult_name(int32_t rawValue) {
  uint32_t value = static_cast<uint32_t>(rawValue);
  switch (value) {
    case 0U:
      return "S_OK";
    case 1U:
      return "S_FALSE";
    case 0x80004005U:
      return "E_FAIL";
    case 0x80004001U:
      return "E_NOTIMPL";
    case 0x80004002U:
      return "E_NOINTERFACE";
    case 0x80004003U:
      return "E_POINTER";
    case 0x80070005U:
      return "E_ACCESSDENIED";
    case 0x80070057U:
      return "E_INVALIDARG";
    case 0x8007000EU:
      return "E_OUTOFMEMORY";
    case 0x800401F0U:
      return "CO_E_NOTINITIALIZED";
    case 0x80040154U:
      return "REGDB_E_CLASSNOTREG";
    case 0x80040200U:
      return "UIA_E_NOTSUPPORTED";
    case 0x80010106U:
      return "RPC_E_CHANGED_MODE";
    case 0x80010111U:
      return "RPC_E_NOT_ALLOWED";
    default: {
      std::ostringstream stream;
      stream << "0x" << std::hex << std::uppercase << std::setw(8)
             << std::setfill('0') << value;
      return stream.str();
    }
  }
}

static std::string notification_kind_name(int32_t kind) {
  switch (kind) {
    case 0:
      return "ItemAdded";
    case 1:
      return "ItemRemoved";
    case 2:
      return "ActionCompleted";
    case 3:
      return "ActionAborted";
    case 4:
      return "Other";
    default: {
      std::ostringstream stream;
      stream << "Unknown(" << kind << ")";
      return stream.str();
    }
  }
}

static std::string notification_processing_name(int32_t processing) {
  switch (processing) {
    case 0:
      return "ImportantAll";
    case 1:
      return "ImportantMostRecent";
    case 2:
      return "All";
    case 3:
      return "MostRecent";
    case 4:
      return "CurrentThenMostRecent";
    case 5:
      return "ImportantCurrentThenMostRecent";
    default: {
      std::ostringstream stream;
      stream << "Unknown(" << processing << ")";
      return stream.str();
    }
  }
}

#endif
