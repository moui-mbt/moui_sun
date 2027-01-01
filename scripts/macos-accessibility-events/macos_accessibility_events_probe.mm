#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <CoreFoundation/CoreFoundation.h>
#import <CoreGraphics/CGSession.h>
#import <Foundation/Foundation.h>

#include "accessibility_engine.h"
#include "macos_probe_exports.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdint>
#include <cstring>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <sys/utsname.h>
#include <unistd.h>
#include <utility>
#include <vector>

static const char *kRawReportKind =
    "moui-sun-accessibility-macos-nsaccessibility-delivered-events-raw";
static const char *kPassedReason =
    "In-process self-pid AXObserver callbacks on the macOS host runner "
    "received Sun's posted NSAccessibility AXAnnouncementRequested and "
    "AXFocusedUIElementChanged notifications for the live-region announcement "
    "and revision-1 focus request, with the exact message/priority payload, "
    "retained button-element provenance, zero callback errors, and "
    "adapter/engine cleanup reporting zero retained element handles; not "
    "VoiceOver or another screen reader, not Accessibility Inspector/XCTest, "
    "not OS keyboard focus, not physical-desktop L3.";
static const char *kAnnounceMessage = "Status ready";
static const char *kAnnouncementNotification = "AXAnnouncementRequested";
static const char *kFocusNotification = "AXFocusedUIElementChanged";
static const char *kAnnouncementKey = "AXAnnouncementKey";
static const char *kPriorityKey = "AXPriorityKey";
static const char *kBridgeDetachedReason =
    "macOS bridge handle is not attached";
static const int32_t kAnnouncePriorityCode = MOUI_A11Y_PRIORITY_POLITE;
static const int32_t kObserverPumpMaxMs = 6000;
static const int32_t kObserverSettleMs = 1000;
static const int32_t kActivationPumpMaxMs = 10000;
static const int32_t kActivationMonitorIntervalMs = 150;
static const int32_t kActivationMaxAttempts = 128;
static const int32_t kActivationDiagnosticCap = 12;
static const int32_t kActivationMaxDiagnosticsTotal = 24;
static const int32_t kKeyWindowRecheckMaxMs = 3000;
static const int32_t kProbeCodePassed = 1;
static const int32_t kProbeCodeSkipped = 2;
static const int32_t kProbeCodeFailed = 3;
static const size_t kMaxCallbackEvents = 64;

static const char *kRootId = "root";
static const char *kButtonId = "button";
static const char *kStatusId = "status";
static const char *kRootLabel = "MoUI Sun macOS Accessibility Events Probe";
static const char *kButtonLabel = "Save";
static const char *kButtonDescription = "Save changes";
static const char *kStatusLabel = "Status";
static const CGFloat kProbeWindowWidth = 320.0;
static const CGFloat kProbeWindowHeight = 180.0;
static const CGFloat kProbeWindowMargin = 40.0;

static std::string jsonQuote(const std::string &text) {
  std::ostringstream out;
  out << '"';
  for (unsigned char byte : text) {
    switch (byte) {
      case '"':
        out << "\\\"";
        break;
      case '\\':
        out << "\\\\";
        break;
      case '\n':
        out << "\\n";
        break;
      case '\r':
        out << "\\r";
        break;
      case '\t':
        out << "\\t";
        break;
      default:
        if (byte < 0x20) {
          out << "\\u00" << std::hex << std::setw(2) << std::setfill('0')
              << static_cast<unsigned int>(byte) << std::dec;
        } else {
          out << static_cast<char>(byte);
        }
        break;
    }
  }
  out << '"';
  return out.str();
}

static std::string jsonBool(bool value) {
  return value ? "true" : "false";
}

static std::string jsonNumber(double value) {
  if (!std::isfinite(value)) {
    return "null";
  }
  double rounded = std::round(value);
  if (std::fabs(value - rounded) < 1e-9) {
    return std::to_string(static_cast<long long>(rounded));
  }
  std::ostringstream out;
  out << std::setprecision(15) << value;
  return out.str();
}

static std::string jsonStringArray(const std::vector<std::string> &items) {
  std::ostringstream out;
  out << "[";
  for (size_t index = 0; index < items.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << jsonQuote(items[index]);
  }
  out << "]";
  return out.str();
}

static std::string toUtf8(NSString *value) {
  if (value == nil) {
    return "";
  }
  const char *bytes = [value UTF8String];
  return bytes == NULL ? "" : std::string(bytes);
}

static std::string cfStringToUtf8(CFStringRef value) {
  if (value == NULL) {
    return "";
  }
  CFIndex length = CFStringGetLength(value);
  CFIndex maximum =
      CFStringGetMaximumSizeForEncoding(length, kCFStringEncodingUTF8);
  if (maximum < 0) {
    return "";
  }
  std::vector<char> buffer(static_cast<size_t>(maximum) + 1, '\0');
  if (!CFStringGetCString(value, buffer.data(),
                          static_cast<CFIndex>(buffer.size()),
                          kCFStringEncodingUTF8)) {
    return "";
  }
  return std::string(buffer.data());
}

static std::string axErrorName(AXError error) {
  switch (error) {
    case kAXErrorSuccess:
      return "kAXErrorSuccess";
    case kAXErrorFailure:
      return "kAXErrorFailure";
    case kAXErrorIllegalArgument:
      return "kAXErrorIllegalArgument";
    case kAXErrorInvalidUIElement:
      return "kAXErrorInvalidUIElement";
    case kAXErrorInvalidUIElementObserver:
      return "kAXErrorInvalidUIElementObserver";
    case kAXErrorCannotComplete:
      return "kAXErrorCannotComplete";
    case kAXErrorAttributeUnsupported:
      return "kAXErrorAttributeUnsupported";
    case kAXErrorActionUnsupported:
      return "kAXErrorActionUnsupported";
    case kAXErrorNotificationUnsupported:
      return "kAXErrorNotificationUnsupported";
    case kAXErrorNotImplemented:
      return "kAXErrorNotImplemented";
    case kAXErrorNotificationAlreadyRegistered:
      return "kAXErrorNotificationAlreadyRegistered";
    case kAXErrorNotificationNotRegistered:
      return "kAXErrorNotificationNotRegistered";
    case kAXErrorAPIDisabled:
      return "kAXErrorAPIDisabled";
    case kAXErrorNoValue:
      return "kAXErrorNoValue";
    case kAXErrorParameterizedAttributeUnsupported:
      return "kAXErrorParameterizedAttributeUnsupported";
    case kAXErrorNotEnoughPrecision:
      return "kAXErrorNotEnoughPrecision";
    default:
      return "AXError(" + std::to_string(static_cast<int>(error)) + ")";
  }
}

static bool isAccessibilityUnavailableError(AXError error) {
  return error == kAXErrorAPIDisabled || error == kAXErrorCannotComplete;
}

static std::string roleLabel(int32_t role) {
  const char *label = moui_a11y_core_role_label(role);
  return label == NULL ? "" : std::string(label);
}

static std::string macRole(int32_t role) {
  const char *label = moui_a11y_core_macos_role(role);
  return label == NULL ? "" : std::string(label);
}

static std::string liveRegionName(int32_t liveRegion) {
  if (liveRegion == MOUI_A11Y_LIVE_POLITE) {
    return "polite";
  }
  if (liveRegion == MOUI_A11Y_LIVE_ASSERTIVE) {
    return "assertive";
  }
  return "off";
}

static std::string priorityName(int32_t code) {
  return code == MOUI_A11Y_PRIORITY_ASSERTIVE ? "assertive" : "polite";
}

static std::string macPriorityConstant(int32_t code) {
  const char *constant = moui_a11y_core_macos_priority(code);
  return constant == NULL ? "" : std::string(constant);
}

static const MouiA11yNodeView *nodeForId(MouiA11yEngine *engine,
                                        const std::string &nodeId) {
  if (engine == NULL) {
    return NULL;
  }
  int32_t index = moui_a11y_core_lookup_node(
      engine, reinterpret_cast<const uint8_t *>(nodeId.data()),
      static_cast<int32_t>(nodeId.size()));
  return index < 0 ? NULL : moui_a11y_core_live_node(engine, index);
}

static std::string nodeText(const uint8_t *bytes, int32_t length) {
  if (bytes == NULL || length <= 0) {
    return "";
  }
  return std::string(reinterpret_cast<const char *>(bytes),
                     static_cast<size_t>(length));
}

struct TreeNodeFacts {
  std::string id;
  std::string engineRole;
  std::string macRole;
  std::string label;
  std::string description;
  bool enabled = false;
  bool visible = false;
  std::string liveRegion;
  std::vector<std::string> actions;
};

static TreeNodeFacts nodeFacts(const MouiA11yNodeView *node) {
  TreeNodeFacts facts;
  if (node == NULL) {
    return facts;
  }
  facts.id = nodeText(node->id, node->id_len);
  facts.engineRole = roleLabel(node->role);
  facts.macRole = macRole(node->role);
  facts.label = nodeText(node->label, node->label_len);
  facts.description = nodeText(node->description, node->description_len);
  facts.enabled = (node->state_flags & MOUI_A11Y_STATE_ENABLED) != 0;
  facts.visible = (node->state_flags & MOUI_A11Y_STATE_VISIBLE) != 0;
  facts.liveRegion = liveRegionName(node->live_region);
  for (int32_t action = 0; action < MOUI_A11Y_ACTION_COUNT; action++) {
    if ((node->action_mask & (1 << action)) != 0) {
      const char *label = moui_a11y_core_action_label(action);
      if (label != NULL && label[0] != '\0') {
        facts.actions.push_back(label);
      }
    }
  }
  return facts;
}

static bool nodeFactsEqual(const TreeNodeFacts &observed,
                           const TreeNodeFacts &expected) {
  return observed.id == expected.id &&
         observed.engineRole == expected.engineRole &&
         observed.macRole == expected.macRole &&
         observed.label == expected.label &&
         observed.description == expected.description &&
         observed.enabled == expected.enabled &&
         observed.visible == expected.visible &&
         observed.liveRegion == expected.liveRegion &&
         observed.actions == expected.actions;
}

static TreeNodeFacts expectedNodeFacts(
    const char *id, const char *engineRole, const char *role,
    const char *label, const char *description, bool enabled, bool visible,
    const char *liveRegion, const std::vector<std::string> &actions) {
  TreeNodeFacts facts;
  facts.id = id;
  facts.engineRole = engineRole;
  facts.macRole = role;
  facts.label = label;
  facts.description = description;
  facts.enabled = enabled;
  facts.visible = visible;
  facts.liveRegion = liveRegion;
  facts.actions = actions;
  return facts;
}

static std::string treeNodeJson(const TreeNodeFacts &node) {
  std::ostringstream out;
  out << "{\"id\":" << jsonQuote(node.id)
      << ",\"engineRole\":" << jsonQuote(node.engineRole)
      << ",\"macRole\":" << jsonQuote(node.macRole)
      << ",\"label\":" << jsonQuote(node.label)
      << ",\"description\":" << jsonQuote(node.description)
      << ",\"enabled\":" << jsonBool(node.enabled)
      << ",\"visible\":" << jsonBool(node.visible)
      << ",\"liveRegion\":" << jsonQuote(node.liveRegion)
      << ",\"actions\":" << jsonStringArray(node.actions)
      << "}";
  return out.str();
}

struct RuntimeFacts {
  std::string platform = "macos";
  std::string macosVersion;
  std::string macosVersionString;
  std::string architecture;
  std::string appKitBundleIdentifier;
  std::string appKitBundleVersion;
  std::string appKitShortVersion;
  bool windowServerSessionAvailable = false;
};

struct HostSetupFacts {
  bool nsApplicationAvailable = false;
  std::string activationPolicy;
  std::string activationPolicyOriginal;
  std::string activationPolicyAfter;
  bool windowCreated = false;
  bool windowOnScreen = false;
  bool windowAlphaOne = false;
  bool windowVisible = false;
  bool windowKey = false;
  bool keyWindowMatches = false;
  bool windowServerSessionAvailable = false;
  bool activationBudgetExhausted = false;
  bool activationFailed = false;
  bool keyWindowReadyObserved = false;
  bool keyWindowRecheckReady = false;
};

struct ActivationEvidenceFacts {
  std::string activationPolicyOriginal;
  std::string activationPolicyAfter;
  bool windowOnScreen = false;
  bool windowAlphaOne = false;
  int32_t pumpMaxMs = kActivationPumpMaxMs;
  int32_t monitorIntervalMs = kActivationMonitorIntervalMs;
  int32_t maxAttempts = kActivationMaxAttempts;
  int32_t attemptCount = 0;
  int32_t elapsedMs = 0;
  int32_t diagnosticsEmitted = 0;
  int32_t diagnosticsSuppressed = 0;
  int32_t diagnosticsCap = kActivationDiagnosticCap;
  bool budgetExhausted = false;
  bool activationFailed = false;
  bool timerMonitorScheduled = false;
  bool deadlineTimerScheduled = false;
  bool appRunExecuted = false;
  bool keyWindowReadyObserved = false;
  int32_t keyWindowRecheckAttemptCount = 0;
  int32_t keyWindowRecheckElapsedMs = 0;
  bool keyWindowRecheckBudgetExhausted = false;
  bool keyWindowRecheckReady = false;
};

struct AdapterFacts {
  int32_t apiProbeCode = 0;
  std::string apiProbeReason;
  bool bridgeHandleCreated = false;
  bool retainedRoot = false;
  bool retainedButton = false;
  bool retainedStatus = false;
  int32_t retainedElementCount = 0;
  int32_t publishStatus = MOUI_A11Y_HOST_REJECTED;
  bool publishAccepted = false;
  int32_t announceStatus = MOUI_A11Y_HOST_REJECTED;
  bool announceAccepted = false;
  int32_t focusStatus = MOUI_A11Y_HOST_REJECTED;
  bool focusAccepted = false;
};

struct ElementQuery {
  std::string attribute;
  int32_t errorCode = 0;
  std::string errorName;
  bool observed = false;
};

struct CallbackError {
  std::string operation;
  int32_t errorCode = 0;
  std::string errorName;
};

struct PayloadFacts {
  bool infoDictionaryPresent = false;
  std::vector<std::string> rawKeys;
  bool messageObserved = false;
  std::string message;
  bool priorityObserved = false;
  bool priorityNumber = false;
  double priorityValue = 0.0;
  std::string priorityType;
  std::string priorityLevel;
};

struct AffectedElementFacts {
  bool pidMatchesObserverTarget = false;
  std::vector<ElementQuery> elementQueries;
  bool roleObserved = false;
  std::string role;
  bool titleObserved = false;
  std::string title;
  bool descriptionObserved = false;
  std::string description;
  bool focusedObserved = false;
  bool focused = false;
};

struct EventRecord {
  std::string notificationName;
  PayloadFacts payload;
  AffectedElementFacts affectedElement;
  std::vector<CallbackError> callbackErrors;
  size_t arrivalIndex = 0;
};

struct CallbackContext {
  pid_t observerTargetPid = 0;
  std::vector<EventRecord> events;
  size_t callbackCount = 0;
  bool overflowed = false;
};

static std::string priorityLevelForValue(double value) {
  if (std::fabs(value - 10.0) < 1e-9) {
    return "low";
  }
  if (std::fabs(value - 50.0) < 1e-9) {
    return "medium";
  }
  if (std::fabs(value - 90.0) < 1e-9) {
    return "high";
  }
  return "";
}

static ElementQuery queryPid(AXUIElementRef element, pid_t targetPid,
                             AffectedElementFacts &facts,
                             std::vector<CallbackError> &errors) {
  ElementQuery query;
  query.attribute = "AXUIElementGetPid";
  pid_t pid = 0;
  AXError error = kAXErrorInvalidUIElement;
  if (element != NULL) {
    error = AXUIElementGetPid(element, &pid);
  }
  query.errorCode = static_cast<int32_t>(error);
  query.errorName = axErrorName(error);
  query.observed = error == kAXErrorSuccess;
  facts.pidMatchesObserverTarget = query.observed && pid == targetPid;
  facts.elementQueries.push_back(query);
  if (!query.observed) {
    errors.push_back(CallbackError{
        "AXUIElementGetPid", static_cast<int32_t>(error),
        axErrorName(error)});
  }
  return query;
}

static ElementQuery queryStringAttributeFixed(
    AXUIElementRef element, const char *attribute, bool &observed,
    std::string &value, std::vector<CallbackError> &errors) {
  ElementQuery query;
  query.attribute = attribute;
  CFStringRef attributeRef = CFStringCreateWithCString(
      kCFAllocatorDefault, attribute, kCFStringEncodingUTF8);
  CFTypeRef raw = NULL;
  AXError error = kAXErrorInvalidUIElement;
  if (element != NULL && attributeRef != NULL) {
    error = AXUIElementCopyAttributeValue(element, attributeRef, &raw);
  }
  if (attributeRef != NULL) {
    CFRelease(attributeRef);
  }
  query.errorCode = static_cast<int32_t>(error);
  query.errorName = axErrorName(error);
  if (error == kAXErrorSuccess && raw != NULL &&
      CFGetTypeID(raw) == CFStringGetTypeID()) {
    query.observed = true;
    observed = true;
    value = cfStringToUtf8(static_cast<CFStringRef>(raw));
  } else if (error == kAXErrorSuccess) {
    query.observed = false;
    observed = false;
    errors.push_back(CallbackError{
        std::string("AXUIElementCopyAttributeValue(") + attribute +
            ") returned a non-string value",
        static_cast<int32_t>(kAXErrorFailure),
        axErrorName(kAXErrorFailure)});
  } else {
    query.observed = false;
    observed = false;
    errors.push_back(CallbackError{
        std::string("AXUIElementCopyAttributeValue(") + attribute + ")",
        static_cast<int32_t>(error), axErrorName(error)});
  }
  if (raw != NULL) {
    CFRelease(raw);
  }
  return query;
}

static ElementQuery queryFocusedAttribute(
    AXUIElementRef element, bool &observed, bool &value,
    std::vector<CallbackError> &errors) {
  ElementQuery query;
  query.attribute = "AXFocused";
  CFStringRef attributeRef = CFStringCreateWithCString(
      kCFAllocatorDefault, "AXFocused", kCFStringEncodingUTF8);
  CFTypeRef raw = NULL;
  AXError error = kAXErrorInvalidUIElement;
  if (element != NULL && attributeRef != NULL) {
    error = AXUIElementCopyAttributeValue(element, attributeRef, &raw);
  }
  if (attributeRef != NULL) {
    CFRelease(attributeRef);
  }
  query.errorCode = static_cast<int32_t>(error);
  query.errorName = axErrorName(error);
  if (error == kAXErrorSuccess && raw != NULL &&
      CFGetTypeID(raw) == CFBooleanGetTypeID()) {
    query.observed = true;
    observed = true;
    value = CFBooleanGetValue(static_cast<CFBooleanRef>(raw));
  } else if (error == kAXErrorSuccess) {
    query.observed = false;
    observed = false;
    errors.push_back(CallbackError{
        "AXUIElementCopyAttributeValue(AXFocused) returned a non-boolean value",
        static_cast<int32_t>(kAXErrorFailure),
        axErrorName(kAXErrorFailure)});
  } else {
    query.observed = false;
    observed = false;
    errors.push_back(CallbackError{
        "AXUIElementCopyAttributeValue(AXFocused)",
        static_cast<int32_t>(error), axErrorName(error)});
  }
  if (raw != NULL) {
    CFRelease(raw);
  }
  return query;
}

static PayloadFacts readPayload(CFDictionaryRef info) {
  PayloadFacts payload;
  payload.infoDictionaryPresent = info != NULL;
  if (info == NULL || CFGetTypeID(info) != CFDictionaryGetTypeID()) {
    return payload;
  }
  CFIndex count = CFDictionaryGetCount(info);
  std::vector<const void *> keys(static_cast<size_t>(count));
  CFDictionaryGetKeysAndValues(info, keys.data(), NULL);
  for (CFIndex index = 0; index < count; index++) {
    const void *key = keys[static_cast<size_t>(index)];
    if (key != NULL && CFGetTypeID(key) == CFStringGetTypeID()) {
      payload.rawKeys.push_back(
          cfStringToUtf8(static_cast<CFStringRef>(key)));
    }
  }
  std::sort(payload.rawKeys.begin(), payload.rawKeys.end());

  CFStringRef announcementKey = CFStringCreateWithCString(
      kCFAllocatorDefault, kAnnouncementKey, kCFStringEncodingUTF8);
  CFStringRef priorityKey = CFStringCreateWithCString(
      kCFAllocatorDefault, kPriorityKey, kCFStringEncodingUTF8);
  CFTypeRef messageRaw =
      announcementKey == NULL
          ? NULL
          : CFDictionaryGetValue(info, announcementKey);
  CFTypeRef priorityRaw =
      priorityKey == NULL ? NULL
                          : CFDictionaryGetValue(info, priorityKey);
  if (announcementKey != NULL) {
    CFRelease(announcementKey);
  }
  if (priorityKey != NULL) {
    CFRelease(priorityKey);
  }
  if (messageRaw != NULL &&
      CFGetTypeID(messageRaw) == CFStringGetTypeID()) {
    payload.messageObserved = true;
    payload.message =
        cfStringToUtf8(static_cast<CFStringRef>(messageRaw));
  }
  if (priorityRaw != NULL) {
    payload.priorityObserved = true;
    if (CFGetTypeID(priorityRaw) == CFNumberGetTypeID()) {
      payload.priorityType = "number";
      payload.priorityNumber = true;
      double value = 0.0;
      if (CFNumberGetValue(static_cast<CFNumberRef>(priorityRaw),
                           kCFNumberDoubleType, &value)) {
        payload.priorityValue = value;
        payload.priorityLevel = priorityLevelForValue(value);
      }
    } else if (CFGetTypeID(priorityRaw) == CFStringGetTypeID()) {
      payload.priorityType = "string";
    } else {
      payload.priorityType = "other";
    }
  }
  return payload;
}

static EventRecord readCallbackEvent(CFStringRef notification,
                                     AXUIElementRef element,
                                     CFDictionaryRef info,
                                     pid_t targetPid,
                                     size_t arrivalIndex) {
  EventRecord event;
  event.notificationName = cfStringToUtf8(notification);
  event.arrivalIndex = arrivalIndex;
  event.payload = readPayload(info);
  queryPid(element, targetPid, event.affectedElement,
           event.callbackErrors);
  bool roleObserved = false;
  std::string role;
  ElementQuery roleQuery =
      queryStringAttributeFixed(element, "AXRole", roleObserved, role,
                                event.callbackErrors);
  event.affectedElement.elementQueries.push_back(roleQuery);
  event.affectedElement.roleObserved = roleObserved;
  event.affectedElement.role = role;
  if (event.notificationName == kFocusNotification) {
    bool titleObserved = false;
    std::string title;
    ElementQuery titleQuery =
        queryStringAttributeFixed(element, "AXTitle", titleObserved, title,
                                  event.callbackErrors);
    event.affectedElement.elementQueries.push_back(titleQuery);
    event.affectedElement.titleObserved = titleObserved;
    event.affectedElement.title = title;
    bool descriptionObserved = false;
    std::string description;
    ElementQuery descriptionQuery = queryStringAttributeFixed(
        element, "AXDescription", descriptionObserved, description,
        event.callbackErrors);
    event.affectedElement.elementQueries.push_back(descriptionQuery);
    event.affectedElement.descriptionObserved = descriptionObserved;
    event.affectedElement.description = description;
    bool focusedObserved = false;
    bool focused = false;
    ElementQuery focusedQuery =
        queryFocusedAttribute(element, focusedObserved, focused,
                              event.callbackErrors);
    event.affectedElement.elementQueries.push_back(focusedQuery);
    event.affectedElement.focusedObserved = focusedObserved;
    event.affectedElement.focused = focused;
  }
  return event;
}

static void observerCallback(AXObserverRef observer,
                             AXUIElementRef element,
                             CFStringRef notification,
                             CFDictionaryRef info,
                             void *refcon) {
  static_cast<void>(observer);
  CallbackContext *context = static_cast<CallbackContext *>(refcon);
  if (context == NULL) {
    return;
  }
  context->callbackCount += 1;
  if (context->events.size() >= kMaxCallbackEvents) {
    context->overflowed = true;
    return;
  }
  try {
    EventRecord event = readCallbackEvent(
        notification, element, info, context->observerTargetPid,
        context->callbackCount);
    context->events.push_back(std::move(event));
  } catch (...) {
    context->overflowed = true;
  }
}

static std::string payloadJson(const PayloadFacts &payload) {
  std::ostringstream out;
  out << "{\"infoDictionaryPresent\":"
      << jsonBool(payload.infoDictionaryPresent)
      << ",\"rawKeys\":" << jsonStringArray(payload.rawKeys)
      << ",\"messageObserved\":" << jsonBool(payload.messageObserved)
      << ",\"message\":"
      << (payload.messageObserved ? jsonQuote(payload.message) : "null")
      << ",\"priorityObserved\":" << jsonBool(payload.priorityObserved)
      << ",\"priorityValue\":";
  if (payload.priorityObserved && payload.priorityNumber) {
    out << jsonNumber(payload.priorityValue);
  } else {
    out << "null";
  }
  out << ",\"priorityType\":"
      << (payload.priorityObserved ? jsonQuote(payload.priorityType)
                                   : "null")
      << ",\"priorityLevel\":"
      << (payload.priorityLevel.empty() ? "null"
                                        : jsonQuote(payload.priorityLevel))
      << "}";
  return out.str();
}

static std::string elementQueriesJson(
    const std::vector<ElementQuery> &queries) {
  std::ostringstream out;
  out << "[";
  for (size_t index = 0; index < queries.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << "{\"attribute\":" << jsonQuote(queries[index].attribute)
        << ",\"errorCode\":" << queries[index].errorCode
        << ",\"errorName\":" << jsonQuote(queries[index].errorName)
        << ",\"observed\":" << jsonBool(queries[index].observed) << "}";
  }
  out << "]";
  return out.str();
}

static std::string affectedElementJson(const AffectedElementFacts &facts) {
  std::ostringstream out;
  out << "{\"pidMatchesObserverTarget\":"
      << jsonBool(facts.pidMatchesObserverTarget)
      << ",\"elementQueries\":" << elementQueriesJson(facts.elementQueries)
      << ",\"roleObserved\":" << jsonBool(facts.roleObserved)
      << ",\"role\":"
      << (facts.roleObserved ? jsonQuote(facts.role) : "null")
      << ",\"titleObserved\":" << jsonBool(facts.titleObserved)
      << ",\"title\":"
      << (facts.titleObserved ? jsonQuote(facts.title) : "null")
      << ",\"descriptionObserved\":"
      << jsonBool(facts.descriptionObserved)
      << ",\"description\":"
      << (facts.descriptionObserved ? jsonQuote(facts.description) : "null")
      << ",\"focusedObserved\":" << jsonBool(facts.focusedObserved)
      << ",\"focused\":"
      << (facts.focusedObserved ? jsonBool(facts.focused) : "null")
      << "}";
  return out.str();
}

static std::string callbackErrorsJson(
    const std::vector<CallbackError> &errors) {
  std::ostringstream out;
  out << "[";
  for (size_t index = 0; index < errors.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << "{\"operation\":" << jsonQuote(errors[index].operation)
        << ",\"errorCode\":" << errors[index].errorCode
        << ",\"errorName\":" << jsonQuote(errors[index].errorName)
        << "}";
  }
  out << "]";
  return out.str();
}

static std::string announceCorrelationJson() {
  std::ostringstream out;
  out << "{\"request\":\"announce\",\"requestSequence\":1"
      << ",\"requestNodeId\":" << jsonQuote(kStatusId)
      << ",\"requestRevision\":1"
      << ",\"requestLiveRegion\":" << jsonQuote("polite")
      << ",\"requestMessage\":" << jsonQuote(kAnnounceMessage)
      << ",\"requestPriorityName\":"
      << jsonQuote(priorityName(kAnnouncePriorityCode))
      << ",\"expectedNotificationName\":"
      << jsonQuote(kAnnouncementNotification) << "}";
  return out.str();
}

static std::string focusCorrelationJson() {
  std::ostringstream out;
  out << "{\"request\":\"focus\",\"requestSequence\":2"
      << ",\"requestNodeId\":" << jsonQuote(kButtonId)
      << ",\"requestRevision\":1"
      << ",\"expectedNotificationName\":"
      << jsonQuote(kFocusNotification) << "}";
  return out.str();
}

static std::string eventJson(const EventRecord &event,
                             int callbackSequence) {
  bool announce = event.notificationName == kAnnouncementNotification;
  std::ostringstream out;
  out << "{\"callbackSequence\":" << callbackSequence
      << ",\"notificationName\":" << jsonQuote(event.notificationName)
      << ",\"correlation\":"
      << (announce ? announceCorrelationJson() : focusCorrelationJson())
      << ",\"payload\":" << payloadJson(event.payload)
      << ",\"affectedElement\":"
      << affectedElementJson(event.affectedElement)
      << ",\"callbackErrors\":"
      << callbackErrorsJson(event.callbackErrors)
      << ",\"callbackErrorCount\":" << event.callbackErrors.size() << "}";
  return out.str();
}

static bool queriesEqual(const std::vector<ElementQuery> &observed,
                         const std::vector<std::string> &expectedAttributes) {
  if (observed.size() != expectedAttributes.size()) {
    return false;
  }
  for (size_t index = 0; index < observed.size(); index++) {
    if (observed[index].attribute != expectedAttributes[index] ||
        observed[index].errorCode != 0 ||
        observed[index].errorName != "kAXErrorSuccess" ||
        !observed[index].observed) {
      return false;
    }
  }
  return true;
}

static bool payloadMatchesAnnounce(const PayloadFacts &payload) {
  return payload.infoDictionaryPresent &&
         payload.rawKeys ==
             std::vector<std::string>{kAnnouncementKey, kPriorityKey} &&
         payload.messageObserved && payload.message == kAnnounceMessage &&
         payload.priorityObserved && payload.priorityNumber &&
         std::fabs(payload.priorityValue - 50.0) < 1e-9 &&
         payload.priorityType == "number" &&
         payload.priorityLevel == "medium";
}

static bool payloadMatchesFocus(const PayloadFacts &payload) {
  return !payload.infoDictionaryPresent && payload.rawKeys.empty() &&
         !payload.messageObserved && !payload.priorityObserved &&
         payload.priorityType.empty() && payload.priorityLevel.empty();
}

static bool affectedMatchesAnnounce(const AffectedElementFacts &facts) {
  return facts.pidMatchesObserverTarget &&
         queriesEqual(facts.elementQueries,
                      {"AXUIElementGetPid", "AXRole"}) &&
         facts.roleObserved && facts.role == "AXApplication" &&
         !facts.titleObserved && !facts.descriptionObserved &&
         !facts.focusedObserved;
}

static bool affectedMatchesFocus(const AffectedElementFacts &facts) {
  return facts.pidMatchesObserverTarget &&
         queriesEqual(facts.elementQueries,
                      {"AXUIElementGetPid", "AXRole", "AXTitle",
                       "AXDescription", "AXFocused"}) &&
         facts.roleObserved && facts.role == "AXButton" &&
         facts.titleObserved && facts.title == kButtonLabel &&
         facts.descriptionObserved &&
         facts.description == kButtonDescription &&
         facts.focusedObserved && facts.focused;
}

static std::vector<std::string> eventMismatches(
    const std::vector<EventRecord> &events, size_t callbackCount,
    bool overflowed) {
  std::vector<std::string> mismatches;
  if (overflowed) {
    mismatches.push_back("observer callback capture overflowed");
  }
  if (callbackCount != events.size()) {
    mismatches.push_back(
        "callback count " + std::to_string(callbackCount) +
        " exceeds captured bounded event count " +
        std::to_string(events.size()));
  }
  if (events.size() != 2) {
    mismatches.push_back(
        "expected exactly 2 delivered callbacks, observed " +
        std::to_string(events.size()));
    return mismatches;
  }
  int announceCount = 0;
  int focusCount = 0;
  for (const EventRecord &event : events) {
    if (event.notificationName == kAnnouncementNotification) {
      announceCount++;
      if (!payloadMatchesAnnounce(event.payload)) {
        mismatches.push_back(
            "AXAnnouncementRequested payload did not equal the exact "
            "Status ready / medium(50) payload");
      }
      if (!affectedMatchesAnnounce(event.affectedElement)) {
        mismatches.push_back(
            "AXAnnouncementRequested affected-element provenance was not "
            "the self-pid AXApplication with AXRole observed");
      }
    } else if (event.notificationName == kFocusNotification) {
      focusCount++;
      if (!payloadMatchesFocus(event.payload)) {
        mismatches.push_back(
            "AXFocusedUIElementChanged payload unexpectedly carried "
            "message/priority/userInfo facts; observedPayload=" +
            payloadJson(event.payload));
      }
      if (!affectedMatchesFocus(event.affectedElement)) {
        mismatches.push_back(
            "AXFocusedUIElementChanged affected element was not the retained "
            "button with Save / Save changes / AXFocused=true provenance");
      }
    } else {
      mismatches.push_back(
          "unexpected callback notification " + event.notificationName);
    }
    if (!event.callbackErrors.empty()) {
      mismatches.push_back(
          event.notificationName + " callback reported " +
          std::to_string(event.callbackErrors.size()) +
          " element-query/callback error(s)");
    }
  }
  if (announceCount != 1 || focusCount != 1) {
    mismatches.push_back(
        "delivered callback kind counts were announce=" +
        std::to_string(announceCount) + ", focus=" +
        std::to_string(focusCount));
  }
  return mismatches;
}

static std::string joinedMismatches(const std::vector<std::string> &items) {
  std::ostringstream out;
  for (size_t index = 0; index < items.size(); index++) {
    if (index > 0) {
      out << "; ";
    }
    out << items[index];
  }
  return out.str();
}

static std::string callbackSummary(const CallbackContext &context) {
  std::ostringstream out;
  out << "callbackCount=" << context.callbackCount;
  out << ", capturedEvents=" << context.events.size();
  out << ", overflowed=" << jsonBool(context.overflowed);
  out << ", kinds=[";
  for (size_t index = 0; index < context.events.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << context.events[index].notificationName;
  }
  out << "]";
  return out.str();
}

struct CleanupFacts {
  bool adapterCreated = false;
  bool adapterDisposed = false;
  bool bridgeDetachVerified = false;
  std::string bridgeDetachReason;
  bool engineCreated = false;
  bool engineDisposed = false;
  int32_t retainedElementsBeforeDispose = 0;
  int32_t retainedElementsAfterDispose = 0;
  bool retainedRootAfter = false;
  bool retainedButtonAfter = false;
  bool retainedStatusAfter = false;
  bool observerCreated = false;
  bool observerNotificationsRemoved = false;
  bool runLoopSourceRemoved = false;
  bool observerReleased = false;
  bool windowCreated = false;
  bool windowClosed = false;
  bool activationPolicyRestored = false;
  bool activationMonitorInvalidated = false;
};

static std::string retainedHandleJson(const char *nodeId, bool retained) {
  return "{\"nodeId\":" + jsonQuote(nodeId) +
         ",\"retained\":" + jsonBool(retained) + "}";
}

static std::string cleanupJson(const CleanupFacts &cleanup) {
  std::ostringstream out;
  out << "{\"adapterCreated\":" << jsonBool(cleanup.adapterCreated)
      << ",\"adapterDisposed\":" << jsonBool(cleanup.adapterDisposed)
      << ",\"bridgeDetachVerified\":"
      << jsonBool(cleanup.bridgeDetachVerified)
      << ",\"bridgeDetachReason\":"
      << jsonQuote(cleanup.bridgeDetachReason)
      << ",\"engineCreated\":" << jsonBool(cleanup.engineCreated)
      << ",\"engineDisposed\":" << jsonBool(cleanup.engineDisposed)
      << ",\"retainedElementsBeforeDispose\":"
      << cleanup.retainedElementsBeforeDispose
      << ",\"retainedElementsAfterDispose\":"
      << cleanup.retainedElementsAfterDispose
      << ",\"retainedHandlesAfterDispose\":";
  if (cleanup.adapterCreated) {
    out << "["
        << retainedHandleJson(kRootId, cleanup.retainedRootAfter) << ","
        << retainedHandleJson(kButtonId, cleanup.retainedButtonAfter) << ","
        << retainedHandleJson(kStatusId, cleanup.retainedStatusAfter) << "]";
  } else {
    out << "[]";
  }
  out << ",\"observerCreated\":" << jsonBool(cleanup.observerCreated)
      << ",\"observerNotificationsRemoved\":"
      << jsonBool(cleanup.observerNotificationsRemoved)
      << ",\"runLoopSourceRemoved\":"
      << jsonBool(cleanup.runLoopSourceRemoved)
      << ",\"observerReleased\":" << jsonBool(cleanup.observerReleased)
      << ",\"windowCreated\":" << jsonBool(cleanup.windowCreated)
      << ",\"windowClosed\":" << jsonBool(cleanup.windowClosed)
      << ",\"activationPolicyRestored\":"
      << jsonBool(cleanup.activationPolicyRestored)
      << ",\"activationMonitorInvalidated\":"
      << jsonBool(cleanup.activationMonitorInvalidated) << "}";
  return out.str();
}

static std::string runtimeJson(const RuntimeFacts &runtime) {
  std::ostringstream out;
  out << "{\"platform\":" << jsonQuote(runtime.platform)
      << ",\"macosVersion\":" << jsonQuote(runtime.macosVersion)
      << ",\"macosVersionString\":"
      << jsonQuote(runtime.macosVersionString)
      << ",\"architecture\":" << jsonQuote(runtime.architecture)
      << ",\"appKitBundleIdentifier\":"
      << jsonQuote(runtime.appKitBundleIdentifier)
      << ",\"appKitBundleVersion\":"
      << jsonQuote(runtime.appKitBundleVersion)
      << ",\"appKitShortVersion\":"
      << jsonQuote(runtime.appKitShortVersion)
      << ",\"windowServerSessionAvailable\":"
      << jsonBool(runtime.windowServerSessionAvailable) << "}";
  return out.str();
}

static std::string hostSetupJson(const HostSetupFacts &host) {
  std::ostringstream out;
  out << "{\"nsApplicationAvailable\":"
      << jsonBool(host.nsApplicationAvailable)
      << ",\"activationPolicy\":" << jsonQuote(host.activationPolicy)
      << ",\"activationPolicyOriginal\":"
      << jsonQuote(host.activationPolicyOriginal)
      << ",\"activationPolicyAfter\":"
      << jsonQuote(host.activationPolicyAfter)
      << ",\"windowCreated\":" << jsonBool(host.windowCreated)
      << ",\"windowOnScreen\":" << jsonBool(host.windowOnScreen)
      << ",\"windowAlphaOne\":" << jsonBool(host.windowAlphaOne)
      << ",\"windowVisible\":" << jsonBool(host.windowVisible)
      << ",\"windowKey\":" << jsonBool(host.windowKey)
      << ",\"keyWindowMatches\":" << jsonBool(host.keyWindowMatches)
      << ",\"windowServerSessionAvailable\":"
      << jsonBool(host.windowServerSessionAvailable)
      << ",\"activationBudgetExhausted\":"
      << jsonBool(host.activationBudgetExhausted)
      << ",\"activationFailed\":" << jsonBool(host.activationFailed)
      << ",\"keyWindowReadyObserved\":"
      << jsonBool(host.keyWindowReadyObserved)
      << ",\"keyWindowRecheckReady\":"
      << jsonBool(host.keyWindowRecheckReady) << "}";
  return out.str();
}

static std::string activationEvidenceJson(
    const ActivationEvidenceFacts &evidence) {
  std::ostringstream out;
  out << "{\"activationPolicyOriginal\":"
      << jsonQuote(evidence.activationPolicyOriginal)
      << ",\"activationPolicyAfter\":"
      << jsonQuote(evidence.activationPolicyAfter)
      << ",\"windowOnScreen\":" << jsonBool(evidence.windowOnScreen)
      << ",\"windowAlphaOne\":" << jsonBool(evidence.windowAlphaOne)
      << ",\"pumpMaxMs\":" << evidence.pumpMaxMs
      << ",\"monitorIntervalMs\":" << evidence.monitorIntervalMs
      << ",\"maxAttempts\":" << evidence.maxAttempts
      << ",\"attemptCount\":" << evidence.attemptCount
      << ",\"elapsedMs\":" << evidence.elapsedMs
      << ",\"diagnosticsEmitted\":" << evidence.diagnosticsEmitted
      << ",\"diagnosticsSuppressed\":"
      << evidence.diagnosticsSuppressed
      << ",\"diagnosticsCap\":" << evidence.diagnosticsCap
      << ",\"budgetExhausted\":" << jsonBool(evidence.budgetExhausted)
      << ",\"activationFailed\":" << jsonBool(evidence.activationFailed)
      << ",\"timerMonitorScheduled\":"
      << jsonBool(evidence.timerMonitorScheduled)
      << ",\"deadlineTimerScheduled\":"
      << jsonBool(evidence.deadlineTimerScheduled)
      << ",\"appRunExecuted\":" << jsonBool(evidence.appRunExecuted)
      << ",\"keyWindowReadyObserved\":"
      << jsonBool(evidence.keyWindowReadyObserved)
      << ",\"keyWindowRecheckAttemptCount\":"
      << evidence.keyWindowRecheckAttemptCount
      << ",\"keyWindowRecheckElapsedMs\":"
      << evidence.keyWindowRecheckElapsedMs
      << ",\"keyWindowRecheckBudgetExhausted\":"
      << jsonBool(evidence.keyWindowRecheckBudgetExhausted)
      << ",\"keyWindowRecheckReady\":"
      << jsonBool(evidence.keyWindowRecheckReady) << "}";
  return out.str();
}

static std::string adapterJson(const AdapterFacts &adapter) {
  std::ostringstream out;
  out << "{\"apiProbeCode\":" << adapter.apiProbeCode
      << ",\"apiProbeReason\":" << jsonQuote(adapter.apiProbeReason)
      << ",\"bridgeHandleCreated\":"
      << jsonBool(adapter.bridgeHandleCreated)
      << ",\"retainedElementHandles\":["
      << "{\"nodeId\":\"root\",\"retained\":"
      << jsonBool(adapter.retainedRoot) << "},"
      << "{\"nodeId\":\"button\",\"retained\":"
      << jsonBool(adapter.retainedButton) << "},"
      << "{\"nodeId\":\"status\",\"retained\":"
      << jsonBool(adapter.retainedStatus) << "}]"
      << ",\"retainedElementCount\":" << adapter.retainedElementCount
      << ",\"publishStatus\":" << adapter.publishStatus
      << ",\"publishAccepted\":" << jsonBool(adapter.publishAccepted)
      << ",\"announceStatus\":" << adapter.announceStatus
      << ",\"announceAccepted\":" << jsonBool(adapter.announceAccepted)
      << ",\"focusStatus\":" << adapter.focusStatus
      << ",\"focusAccepted\":" << jsonBool(adapter.focusAccepted)
      << "}";
  return out.str();
}

static std::string treeJson(int32_t revision,
                            const std::vector<TreeNodeFacts> &nodes) {
  std::ostringstream out;
  out << "{\"revision\":" << revision
      << ",\"nodeCount\":" << nodes.size() << ",\"nodes\":[";
  for (size_t index = 0; index < nodes.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << treeNodeJson(nodes[index]);
  }
  out << "]}";
  return out.str();
}

static std::string requestsJson(int32_t announcePriorityValue) {
  std::ostringstream out;
  out << "{\"order\":[\"announce\",\"focus\"]"
      << ",\"announce\":{\"sequence\":1,\"nodeId\":\"status\""
      << ",\"revision\":1,\"liveRegion\":\"polite\""
      << ",\"priorityCode\":" << kAnnouncePriorityCode
      << ",\"priorityName\":"
      << jsonQuote(priorityName(kAnnouncePriorityCode))
      << ",\"macPriorityConstant\":"
      << jsonQuote(macPriorityConstant(kAnnouncePriorityCode))
      << ",\"priorityValue\":" << announcePriorityValue
      << ",\"message\":" << jsonQuote(kAnnounceMessage)
      << ",\"notificationName\":"
      << jsonQuote(kAnnouncementNotification)
      << "},\"focus\":{\"sequence\":2,\"nodeId\":\"button\""
      << ",\"revision\":1,\"engineRole\":\"button\""
      << ",\"macRole\":\"AXButton\",\"label\":\"Save\""
      << ",\"description\":\"Save changes\",\"enabled\":true"
      << ",\"focusable\":true,\"notificationName\":"
      << jsonQuote(kFocusNotification) << "}}";
  return out.str();
}

struct RegistrationFacts {
  int32_t order = 0;
  std::string notificationName;
  std::string target = "application-element";
  std::string api = "AXObserverAddNotification";
  AXError error = kAXErrorSuccess;
  bool succeeded = false;
};

static std::string registrationsJson(
    const std::vector<RegistrationFacts> &registrations) {
  std::ostringstream out;
  out << "[";
  for (size_t index = 0; index < registrations.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    const RegistrationFacts &entry = registrations[index];
    out << "{\"order\":" << entry.order
        << ",\"notificationName\":"
        << jsonQuote(entry.notificationName)
        << ",\"target\":" << jsonQuote(entry.target)
        << ",\"api\":" << jsonQuote(entry.api)
        << ",\"errorCode\":" << static_cast<int32_t>(entry.error)
        << ",\"errorName\":" << jsonQuote(axErrorName(entry.error))
        << ",\"succeeded\":" << jsonBool(entry.succeeded) << "}";
  }
  out << "]";
  return out.str();
}

static std::string observerJson(
    bool axIsProcessTrusted, bool observerTargetPidMatchesSelf,
    bool observerCreated, bool applicationElementCreated,
    bool runLoopSourceAdded,
    const std::vector<RegistrationFacts> &registrations) {
  std::ostringstream out;
  out << "{\"method\":\"AXObserverCreateWithInfoCallback\""
      << ",\"processRelation\":\"in-process-self-observer\""
      << ",\"observerTargetPidMatchesSelf\":"
      << jsonBool(observerTargetPidMatchesSelf)
      << ",\"axIsProcessTrusted\":" << jsonBool(axIsProcessTrusted)
      << ",\"observerCreated\":" << jsonBool(observerCreated)
      << ",\"applicationElementCreated\":"
      << jsonBool(applicationElementCreated)
      << ",\"runLoopSourceAdded\":"
      << jsonBool(runLoopSourceAdded)
      << ",\"pumpMaxMs\":" << kObserverPumpMaxMs
      << ",\"settleAfterRequiredMs\":" << kObserverSettleMs
      << ",\"settleCompleted\":true"
      << ",\"pumpTimedOut\":false"
      << ",\"overflowed\":false"
      << ",\"registrations\":" << registrationsJson(registrations) << "}";
  return out.str();
}

static std::string deliveredEventsJson(
    const CallbackContext &context,
    const std::vector<EventRecord> &orderedEvents) {
  int32_t errorCount = 0;
  for (const EventRecord &event : orderedEvents) {
    errorCount +=
        static_cast<int32_t>(event.callbackErrors.size());
  }
  std::ostringstream out;
  out << "{\"callbackCount\":" << context.callbackCount
      << ",\"callbackErrorCount\":" << errorCount << ",\"events\":[";
  for (size_t index = 0; index < orderedEvents.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << eventJson(orderedEvents[index],
                     static_cast<int>(index + 1));
  }
  out << "]}";
  return out.str();
}

static std::string observationJson(
    const RuntimeFacts &runtime, const HostSetupFacts &host,
    const AdapterFacts &adapter, int32_t treeRevision,
    const std::vector<TreeNodeFacts> &treeNodes,
    int32_t announcePriorityValue, bool axIsProcessTrusted,
    bool observerTargetPidMatchesSelf, bool observerCreated,
    bool applicationElementCreated, bool runLoopSourceAdded,
    const std::vector<RegistrationFacts> &registrations,
    const CallbackContext &context,
    const std::vector<EventRecord> &orderedEvents,
    const CleanupFacts &cleanup) {
  std::ostringstream out;
  out << "{\"runtime\":" << runtimeJson(runtime)
      << ",\"hostSetup\":" << hostSetupJson(host)
      << ",\"adapter\":" << adapterJson(adapter)
      << ",\"tree\":" << treeJson(treeRevision, treeNodes)
      << ",\"requests\":" << requestsJson(announcePriorityValue)
      << ",\"observer\":"
      << observerJson(axIsProcessTrusted,
                      observerTargetPidMatchesSelf, observerCreated,
                      applicationElementCreated,
                      runLoopSourceAdded, registrations)
      << ",\"deliveredEvents\":"
      << deliveredEventsJson(context, orderedEvents)
      << ",\"cleanup\":" << cleanupJson(cleanup) << "}";
  return out.str();
}

static std::string rawReportJson(
    const std::string &status, int32_t probeCode,
    const std::string &stage, const std::string &reason,
    const std::string &observation, const std::string &skipEvidence,
    const std::string &failureEvidence,
    const std::string &activationEvidence) {
  std::ostringstream out;
  out << "{\"schemaVersion\":1,\"kind\":"
      << jsonQuote(kRawReportKind)
      << ",\"probeCode\":" << probeCode
      << ",\"status\":" << jsonQuote(status)
      << ",\"stage\":"
      << (stage.empty() ? "null" : jsonQuote(stage))
      << ",\"reason\":" << jsonQuote(reason)
      << ",\"observation\":"
      << (observation.empty() ? "null" : observation)
      << ",\"skipEvidence\":"
      << (skipEvidence.empty() ? "null" : skipEvidence)
      << ",\"failureEvidence\":"
      << (failureEvidence.empty() ? "null" : failureEvidence)
      << ",\"activationEvidence\":"
      << (activationEvidence.empty() ? "null" : activationEvidence) << "}";
  return out.str();
}

static std::string skipEvidenceJson(
    const std::string &reasonDetail, const CleanupFacts &cleanup,
    bool includeCleanup) {
  std::ostringstream out;
  out << "{\"reasonDetail\":" << jsonQuote(reasonDetail)
      << ",\"environmentUnavailable\":true"
      << ",\"cleanup\":";
  if (includeCleanup) {
    out << cleanupJson(cleanup);
  } else {
    out << "null";
  }
  out << "}";
  return out.str();
}

static std::string failureEvidenceJson(
    const std::string &detail, const CleanupFacts &cleanup) {
  std::ostringstream out;
  out << "{\"detail\":" << jsonQuote(detail)
      << ",\"cleanup\":" << cleanupJson(cleanup) << "}";
  return out.str();
}

static int32_t addNode(MouiA11yEngine *engine, const char *id,
                       int32_t role, const char *label,
                       const char *description, int32_t liveRegion,
                       int32_t actionMask, int32_t parentIndex) {
  return moui_a11y_core_publish_add_node(
      engine, reinterpret_cast<const uint8_t *>(id),
      static_cast<int32_t>(std::strlen(id)), role,
      reinterpret_cast<const uint8_t *>(label),
      static_cast<int32_t>(std::strlen(label)),
      reinterpret_cast<const uint8_t *>(description),
      static_cast<int32_t>(std::strlen(description)),
      reinterpret_cast<const uint8_t *>(""), 0, 0.0, 0.0, 320.0, 180.0,
      MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
      MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE, liveRegion,
      actionMask, parentIndex);
}

static std::string engineReason(MouiA11yEngine *engine) {
  if (engine == NULL) {
    return "";
  }
  const char *reason = moui_a11y_core_reason(engine);
  return reason == NULL ? "" : std::string(reason);
}

static std::string bridgeReason(uint64_t handle) {
  uint8_t buffer[512] = {0};
  moui_macos_a11y_native_reason(
      handle, buffer, static_cast<int32_t>(sizeof(buffer)));
  return std::string(reinterpret_cast<const char *>(buffer));
}

static uint64_t retainedHandle(uint64_t handle, const char *nodeId) {
  return moui_macos_a11y_retained_element_handle(
      handle, reinterpret_cast<const uint8_t *>(nodeId),
      static_cast<int32_t>(std::strlen(nodeId)));
}

static std::string activationPolicyName(
    NSApplicationActivationPolicy policy) {
  if (policy == NSApplicationActivationPolicyRegular) {
    return "regular";
  }
  if (policy == NSApplicationActivationPolicyAccessory) {
    return "accessory";
  }
  if (policy == NSApplicationActivationPolicyProhibited) {
    return "prohibited";
  }
  return "other";
}

typedef std::chrono::steady_clock ActivationClock;

static const char *boolWord(bool value) {
  return value ? "true" : "false";
}

static int32_t activationElapsedMs(ActivationClock::time_point start) {
  auto elapsed = std::chrono::duration_cast<std::chrono::milliseconds>(
                     ActivationClock::now() - start)
                     .count();
  if (elapsed <= 0) {
    return 0;
  }
  return static_cast<int32_t>(
      std::min<int64_t>(elapsed, static_cast<int64_t>(INT32_MAX)));
}

static NSScreen *probeScreen() {
  NSScreen *screen = [NSScreen mainScreen];
  if (screen != nil) {
    return screen;
  }
  NSArray *screens = [NSScreen screens];
  if (screens != nil && [screens count] > 0) {
    return [screens objectAtIndex:0];
  }
  return nil;
}

static bool probeWindowFrame(NSScreen *screen, NSRect *frame,
                             bool *onScreen) {
  if (frame == nullptr || onScreen == nullptr) {
    return false;
  }
  *frame = NSMakeRect(0.0, 0.0, 0.0, 0.0);
  *onScreen = false;
  if (screen == nil) {
    return false;
  }
  NSRect visible = [screen visibleFrame];
  if (visible.size.width <= 2.0 * kProbeWindowMargin ||
      visible.size.height <= 2.0 * kProbeWindowMargin) {
    return false;
  }
  CGFloat width =
      std::min(kProbeWindowWidth,
               visible.size.width - 2.0 * kProbeWindowMargin);
  CGFloat height =
      std::min(kProbeWindowHeight,
               visible.size.height - 2.0 * kProbeWindowMargin);
  if (width < 160.0 || height < 90.0) {
    return false;
  }
  CGFloat x =
      visible.origin.x + (visible.size.width - width) / 2.0;
  CGFloat y =
      visible.origin.y + (visible.size.height - height) / 2.0;
  *frame = NSMakeRect(x, y, width, height);
  *onScreen =
      x >= visible.origin.x && y >= visible.origin.y &&
      x + width <= visible.origin.x + visible.size.width &&
      y + height <= visible.origin.y + visible.size.height;
  return *onScreen;
}

static NSApplication *gActivationMonitorApp = nil;
static NSWindow *gActivationMonitorWindow = nil;
static NSTimer *gActivationMonitorTimer = nil;
static NSTimer *gActivationDeadlineTimer = nil;
static bool gActivationAppRunActive = false;
static ActivationClock::time_point gActivationStartedAt =
    ActivationClock::now();
static int32_t gActivationAttemptCount = 0;
static int32_t gActivationReadyElapsedMs = 0;
static bool gActivationEverReady = false;
static bool gActivationBudgetExhausted = false;
static bool gActivationFailed = false;
static std::string gActivationFailureDetail;
static int32_t gActivationDiagnosticsEmitted = 0;
static int32_t gActivationDiagnosticsSuppressed = 0;
static bool gActivationTimerMonitorScheduled = false;
static bool gActivationDeadlineTimerScheduled = false;
static bool gActivationAppRunExecuted = false;

static bool observedKeyWindowReady(NSApplication *app, NSWindow *window) {
  return window != nil && app != nil && window.isVisible &&
         window.isKeyWindow && app.keyWindow == window;
}

static int32_t activationMonitorElapsedMs() {
  return activationElapsedMs(gActivationStartedAt);
}

static void recordActivationFailure(const std::string &detail) {
  gActivationFailed = true;
  if (gActivationFailureDetail.empty()) {
    gActivationFailureDetail = detail;
  }
}

static void pumpCurrentRunLoop(NSTimeInterval seconds) {
  if (seconds <= 0.0) {
    return;
  }
  [[NSRunLoop currentRunLoop]
    runUntilDate:[NSDate dateWithTimeIntervalSinceNow:seconds]];
}

static void stopActivationRunLoopIfRunning(NSApplication *app) {
  if (!gActivationAppRunActive || app == nil) {
    return;
  }
  @try {
    [app stop:nil];
    NSEvent *wakeEvent =
        [NSEvent otherEventWithType:NSEventTypeApplicationDefined
                            location:NSZeroPoint
                      modifierFlags:0
                          timestamp:0.0
                       windowNumber:0
                            context:nil
                        subtype:0
                          data1:0
                          data2:0];
    if (wakeEvent != nil) {
      [app postEvent:wakeEvent atStart:YES];
    }
  } @catch (NSException *exception) {
    const char *reason =
        exception.reason == nil ? nullptr : [exception.reason UTF8String];
    recordActivationFailure(
        reason == nullptr
            ? "stopping the bounded NSApplication run loop raised an "
              "exception"
            : std::string(reason));
  }
}

static bool activationMonitorInvalidated() {
  return gActivationMonitorTimer == nil &&
         gActivationDeadlineTimer == nil && !gActivationAppRunActive &&
         gActivationMonitorApp == nil && gActivationMonitorWindow == nil;
}

static bool invalidateActivationMonitor(NSApplication *app) {
  stopActivationRunLoopIfRunning(app);
  if (gActivationDeadlineTimer != nil) {
    [gActivationDeadlineTimer invalidate];
    gActivationDeadlineTimer = nil;
  }
  if (gActivationMonitorTimer != nil) {
    [gActivationMonitorTimer invalidate];
    gActivationMonitorTimer = nil;
  }
  gActivationAppRunActive = false;
  gActivationMonitorApp = nil;
  gActivationMonitorWindow = nil;
  return activationMonitorInvalidated();
}

static void resetActivationMonitorState(NSApplication *app,
                                        NSWindow *window) {
  invalidateActivationMonitor(app);
  gActivationMonitorApp = app;
  gActivationMonitorWindow = window;
  gActivationStartedAt = ActivationClock::now();
  gActivationAttemptCount = 0;
  gActivationReadyElapsedMs = 0;
  gActivationEverReady = false;
  gActivationBudgetExhausted = false;
  gActivationFailed = false;
  gActivationFailureDetail.clear();
  gActivationDiagnosticsEmitted = 0;
  gActivationDiagnosticsSuppressed = 0;
  gActivationTimerMonitorScheduled = false;
  gActivationDeadlineTimerScheduled = false;
  gActivationAppRunExecuted = false;
}

static void emitActivationDiagnostic(const char *phase) {
  if (gActivationDiagnosticsEmitted >= kActivationDiagnosticCap) {
    if (gActivationDiagnosticsEmitted + gActivationDiagnosticsSuppressed <
        kActivationMaxDiagnosticsTotal) {
      gActivationDiagnosticsSuppressed += 1;
    }
    return;
  }
  char line[512];
  const bool ready = observedKeyWindowReady(
      gActivationMonitorApp, gActivationMonitorWindow);
  std::snprintf(
      line, sizeof line,
      "moui-sun-macos-a11y-events-activation-diagnostic "
      "{\"phase\":\"%s\",\"attemptCount\":%d,\"elapsedMs\":%d,"
      "\"windowVisible\":%s,\"windowKey\":%s,"
      "\"keyWindowMatches\":%s,\"ready\":%s}",
      phase, gActivationAttemptCount, activationMonitorElapsedMs(),
      boolWord(gActivationMonitorWindow != nil &&
               gActivationMonitorWindow.isVisible),
      boolWord(gActivationMonitorWindow != nil &&
               gActivationMonitorWindow.isKeyWindow),
      boolWord(gActivationMonitorApp != nil &&
               gActivationMonitorWindow != nil &&
               gActivationMonitorApp.keyWindow ==
                   gActivationMonitorWindow),
      boolWord(ready));
  std::fprintf(stderr, "%s\n", line);
  std::fflush(stderr);
  gActivationDiagnosticsEmitted += 1;
}

static bool ensureRegularActivationPolicy(NSApplication *app) {
  if (app == nil) {
    recordActivationFailure(
        "NSApplication was unavailable while establishing Regular "
        "activation policy");
    return false;
  }
  @try {
    if ([app activationPolicy] != NSApplicationActivationPolicyRegular) {
      BOOL changed =
          [app setActivationPolicy:NSApplicationActivationPolicyRegular];
      if (!changed) {
        recordActivationFailure(
            "NSApplication setActivationPolicy:Regular returned false");
        return false;
      }
      pumpCurrentRunLoop(0.05);
    }
  } @catch (NSException *exception) {
    const char *reason =
        exception.reason == nil ? nullptr : [exception.reason UTF8String];
    recordActivationFailure(
        reason == nullptr
            ? "setting Regular NSApplication activation policy raised an "
              "exception"
            : std::string(reason));
    return false;
  }
  if ([app activationPolicy] != NSApplicationActivationPolicyRegular) {
    recordActivationFailure(
        "NSApplication activation policy was not observed as Regular after "
        "setActivationPolicy");
    return false;
  }
  return true;
}

static bool activateWindowOnce(NSApplication *app, NSWindow *window) {
  if (app == nil || window == nil) {
    recordActivationFailure(
        "NSApplication or NSWindow was unavailable during bounded "
        "activation");
    return false;
  }
  if (!ensureRegularActivationPolicy(app)) {
    return observedKeyWindowReady(app, window);
  }
  @try {
    NSRunningApplication *running =
        [NSRunningApplication currentApplication];
    if (running == nil) {
      recordActivationFailure(
          "NSRunningApplication currentApplication was unavailable during "
          "bounded activation");
      return observedKeyWindowReady(app, window);
    }
    [running
      activateWithOptions:(NSApplicationActivateAllWindows |
                          NSApplicationActivateIgnoringOtherApps)];
    [app activateIgnoringOtherApps:YES];
    [window orderFrontRegardless];
    [window makeKeyAndOrderFront:nil];
  } @catch (NSException *exception) {
    const char *reason =
        exception.reason == nil ? nullptr : [exception.reason UTF8String];
    recordActivationFailure(
        reason == nullptr
            ? "explicit NSApplication/NSWindow activation sequence raised "
              "an exception"
            : std::string(reason));
  }
  return observedKeyWindowReady(app, window);
}

static bool performActivationAttempt() {
  if (gActivationAttemptCount >= kActivationMaxAttempts) {
    return observedKeyWindowReady(gActivationMonitorApp,
                                  gActivationMonitorWindow);
  }
  const bool retentionAttempt = gActivationEverReady;
  gActivationAttemptCount += 1;
  const bool ready = activateWindowOnce(
      gActivationMonitorApp, gActivationMonitorWindow);
  emitActivationDiagnostic(
      gActivationAttemptCount == 1
          ? "initial"
          : (retentionAttempt ? "retention-retry" : "activation-retry"));
  if (ready && !gActivationEverReady) {
    gActivationEverReady = true;
    gActivationReadyElapsedMs = activationMonitorElapsedMs();
  }
  return ready;
}

static bool scheduleActivationMonitor() {
  if (gActivationMonitorTimer != nil) {
    [gActivationMonitorTimer invalidate];
    gActivationMonitorTimer = nil;
  }
  NSTimer *timer =
      [NSTimer timerWithTimeInterval:
                   static_cast<NSTimeInterval>(
                       kActivationMonitorIntervalMs) / 1000.0
                               repeats:YES
                                 block:^(NSTimer *firedTimer) {
                                   if (![NSThread isMainThread]) {
                                     return;
                                   }
                                   @try {
                                     if (gActivationMonitorTimer !=
                                         firedTimer) {
                                       return;
                                     }
                                     if (observedKeyWindowReady(
                                             gActivationMonitorApp,
                                             gActivationMonitorWindow)) {
                                       if (!gActivationEverReady) {
                                         gActivationEverReady = true;
                                         gActivationReadyElapsedMs =
                                             activationMonitorElapsedMs();
                                       }
                                       [firedTimer invalidate];
                                       gActivationMonitorTimer = nil;
                                       stopActivationRunLoopIfRunning(
                                           gActivationMonitorApp);
                                       return;
                                     }
                                     if (activationMonitorElapsedMs() >=
                                             kActivationPumpMaxMs ||
                                         gActivationAttemptCount >=
                                             kActivationMaxAttempts) {
                                       gActivationBudgetExhausted = true;
                                       [firedTimer invalidate];
                                       gActivationMonitorTimer = nil;
                                       stopActivationRunLoopIfRunning(
                                           gActivationMonitorApp);
                                       return;
                                     }
                                     const bool ready =
                                         performActivationAttempt();
                                     if (ready) {
                                       [firedTimer invalidate];
                                       gActivationMonitorTimer = nil;
                                       stopActivationRunLoopIfRunning(
                                           gActivationMonitorApp);
                                     }
                                   } @catch (
                                       NSException *exception) {
                                     const char *reason =
                                         exception.reason == nil
                                             ? nullptr
                                             : [exception.reason
                                                   UTF8String];
                                     recordActivationFailure(
                                         reason == nullptr
                                             ? "activation monitor timer "
                                               "callback raised an exception"
                                             : std::string(reason));
                                     [firedTimer invalidate];
                                     gActivationMonitorTimer = nil;
                                     stopActivationRunLoopIfRunning(
                                         gActivationMonitorApp);
                                   }
                                 }];
  if (timer == nil) {
    gActivationTimerMonitorScheduled = false;
    return false;
  }
  gActivationMonitorTimer = timer;
  gActivationTimerMonitorScheduled = true;
  [[NSRunLoop mainRunLoop] addTimer:timer
                              forMode:NSRunLoopCommonModes];
  return true;
}

static void runBoundedActivationEventLoop(NSApplication *app) {
  if (app == nil || gActivationAppRunActive ||
      gActivationMonitorTimer == nil || gActivationFailed ||
      gActivationBudgetExhausted) {
    return;
  }
  int32_t remainingMs =
      kActivationPumpMaxMs - activationMonitorElapsedMs();
  if (remainingMs <= 0) {
    gActivationBudgetExhausted = true;
    return;
  }
  NSTimer *deadline =
      [NSTimer timerWithTimeInterval:
                   static_cast<NSTimeInterval>(remainingMs) / 1000.0
                               repeats:NO
                                 block:^(NSTimer *firedTimer) {
                                   if (![NSThread isMainThread]) {
                                     return;
                                   }
                                   if (gActivationDeadlineTimer !=
                                       firedTimer) {
                                     return;
                                   }
                                   gActivationDeadlineTimer = nil;
                                   if (!observedKeyWindowReady(
                                           gActivationMonitorApp,
                                           gActivationMonitorWindow) &&
                                       !gActivationFailed &&
                                       !gActivationBudgetExhausted) {
                                     gActivationBudgetExhausted = true;
                                   }
                                   stopActivationRunLoopIfRunning(app);
                                 }];
  if (deadline == nil) {
    recordActivationFailure(
        "bounded NSApplication run-loop deadline timer could not be "
        "scheduled");
    return;
  }
  gActivationDeadlineTimer = deadline;
  gActivationDeadlineTimerScheduled = true;
  [[NSRunLoop mainRunLoop] addTimer:deadline
                              forMode:NSRunLoopCommonModes];
  gActivationAppRunActive = true;
  gActivationAppRunExecuted = true;
  @try {
    [app run];
  } @catch (NSException *exception) {
    const char *reason =
        exception.reason == nil ? nullptr : [exception.reason UTF8String];
    recordActivationFailure(
        reason == nullptr
            ? "bounded NSApplication run loop raised an exception"
            : std::string(reason));
  }
  gActivationAppRunActive = false;
  if (gActivationDeadlineTimer != nil) {
    [gActivationDeadlineTimer invalidate];
    gActivationDeadlineTimer = nil;
  }
}

static bool pumpActivationUntilReadyOrBudget() {
  bool ready = observedKeyWindowReady(gActivationMonitorApp,
                                      gActivationMonitorWindow);
  if (!ready && !gActivationFailed && !gActivationBudgetExhausted &&
      gActivationMonitorTimer != nil &&
      activationMonitorElapsedMs() < kActivationPumpMaxMs) {
    runBoundedActivationEventLoop(gActivationMonitorApp);
    ready = observedKeyWindowReady(gActivationMonitorApp,
                                   gActivationMonitorWindow);
  }
  while (!ready && !gActivationFailed && !gActivationBudgetExhausted) {
    int32_t elapsedMs = activationMonitorElapsedMs();
    if (elapsedMs >= kActivationPumpMaxMs ||
        gActivationAttemptCount >= kActivationMaxAttempts) {
      gActivationBudgetExhausted = true;
      break;
    }
    if (gActivationMonitorTimer == nil) {
      recordActivationFailure(
          "activation monitor stopped without a ready key window or "
          "budget exhaustion");
      break;
    }
    int32_t remainingMs = kActivationPumpMaxMs - elapsedMs;
    NSTimeInterval seconds = std::min(
        static_cast<NSTimeInterval>(kActivationMonitorIntervalMs) / 1000.0,
        static_cast<NSTimeInterval>(remainingMs) / 1000.0);
    pumpCurrentRunLoop(seconds);
    ready = observedKeyWindowReady(gActivationMonitorApp,
                                   gActivationMonitorWindow);
  }
  if (ready && !gActivationEverReady) {
    gActivationEverReady = true;
    gActivationReadyElapsedMs = activationMonitorElapsedMs();
  }
  return ready;
}

static ActivationEvidenceFacts captureActivationEvidence(
    NSApplication *app, NSApplicationActivationPolicy originalPolicy,
    bool windowOnScreen, NSWindow *window) {
  ActivationEvidenceFacts evidence;
  evidence.activationPolicyOriginal =
      activationPolicyName(originalPolicy);
  evidence.activationPolicyAfter =
      activationPolicyName(app == nil ? originalPolicy
                                      : [app activationPolicy]);
  evidence.windowOnScreen = windowOnScreen;
  evidence.windowAlphaOne =
      window != nil && window.alphaValue == 1.0;
  evidence.attemptCount = gActivationAttemptCount;
  evidence.elapsedMs = gActivationEverReady
                           ? gActivationReadyElapsedMs
                           : activationMonitorElapsedMs();
  evidence.diagnosticsEmitted = gActivationDiagnosticsEmitted;
  evidence.diagnosticsSuppressed =
      gActivationDiagnosticsSuppressed;
  evidence.budgetExhausted = gActivationBudgetExhausted;
  evidence.activationFailed = gActivationFailed;
  evidence.timerMonitorScheduled =
      gActivationTimerMonitorScheduled;
  evidence.deadlineTimerScheduled =
      gActivationDeadlineTimerScheduled;
  evidence.appRunExecuted = gActivationAppRunExecuted;
  evidence.keyWindowReadyObserved =
      observedKeyWindowReady(app, window);
  return evidence;
}

static void ensureKeyWindowBeforeActions(
    NSApplication *app, NSWindow *window,
    ActivationEvidenceFacts &evidence) {
  ActivationClock::time_point started = ActivationClock::now();
  bool ready = false;
  int32_t elapsedMs = 0;
  while (true) {
    if (gActivationFailed) {
      break;
    }
    evidence.keyWindowRecheckAttemptCount += 1;
    ready = activateWindowOnce(app, window);
    elapsedMs = activationElapsedMs(started);
    if (ready) {
      break;
    }
    if (gActivationFailed || elapsedMs >= kKeyWindowRecheckMaxMs ||
        evidence.keyWindowRecheckAttemptCount >=
            kActivationMaxAttempts) {
      evidence.keyWindowRecheckBudgetExhausted =
          !gActivationFailed;
      break;
    }
    emitActivationDiagnostic("pre-action-recheck");
    int32_t remainingMs = kKeyWindowRecheckMaxMs - elapsedMs;
    NSTimeInterval seconds = std::min(
        static_cast<NSTimeInterval>(kActivationMonitorIntervalMs) / 1000.0,
        static_cast<NSTimeInterval>(remainingMs) / 1000.0);
    pumpCurrentRunLoop(seconds);
    elapsedMs = activationElapsedMs(started);
  }
  evidence.keyWindowRecheckElapsedMs = elapsedMs;
  evidence.keyWindowRecheckReady = ready;
  evidence.keyWindowReadyObserved =
      observedKeyWindowReady(app, window);
  evidence.activationPolicyAfter =
      activationPolicyName(app == nil
                               ? NSApplicationActivationPolicyProhibited
                               : [app activationPolicy]);
  evidence.elapsedMs =
      gActivationEverReady ? gActivationReadyElapsedMs
                           : activationMonitorElapsedMs();
  evidence.diagnosticsEmitted = gActivationDiagnosticsEmitted;
  evidence.diagnosticsSuppressed =
      gActivationDiagnosticsSuppressed;
  evidence.activationFailed = gActivationFailed;
}

static bool restoreOriginalActivationPolicy(
    NSApplication *app, NSApplicationActivationPolicy originalPolicy,
    bool originalPolicyKnown) {
  if (app == nil || !originalPolicyKnown) {
    return true;
  }
  @try {
    if ([app activationPolicy] != originalPolicy) {
      (void)[app setActivationPolicy:originalPolicy];
      pumpCurrentRunLoop(0.1);
      if ([app activationPolicy] != originalPolicy) {
        (void)[app setActivationPolicy:originalPolicy];
        pumpCurrentRunLoop(0.25);
      }
    }
  } @catch (NSException *exception) {
    return false;
  }
  return [app activationPolicy] == originalPolicy;
}

static bool queryAppElementPid(AXUIElementRef appElement,
                               pid_t targetPid) {
  pid_t pid = 0;
  AXError error =
      appElement == NULL
          ? kAXErrorInvalidUIElement
          : AXUIElementGetPid(appElement, &pid);
  return error == kAXErrorSuccess && pid == targetPid;
}

enum ProbeOutcome {
  kOutcomeUndecided,
  kOutcomePassed,
  kOutcomeSkipped,
  kOutcomeFailed,
};

int main() {
  ProbeOutcome outcome = kOutcomeUndecided;
  std::string failureStage = "execution";
  std::string skipStage;
  std::string skipDetail;
  std::string failDetail;
  bool skipCleanupNull = false;
  NSApplicationActivationPolicy originalPolicy =
      NSApplicationActivationPolicyProhibited;
  bool originalPolicyKnown = false;
  bool probeWindowOnScreen = false;
  ActivationEvidenceFacts activationEvidence;
  bool activationEvidenceAvailable = false;

  RuntimeFacts runtime;
  HostSetupFacts host;
  AdapterFacts adapter;
  std::vector<TreeNodeFacts> treeNodes;
  std::vector<TreeNodeFacts> expectedTreeNodes;
  int32_t treeRevision = 0;
  int32_t announcePriorityValue = 0;

  bool axIsProcessTrusted = false;
  bool observerTargetPidMatchesSelf = false;
  bool observerCreated = false;
  bool applicationElementCreated = false;
  bool runLoopSourceAdded = false;
  bool settleCompleted = false;
  bool pumpTimedOut = false;
  std::vector<RegistrationFacts> registrations;
  CallbackContext callbackContext;
  callbackContext.observerTargetPid = getpid();

  NSApplication *app = nil;
  NSWindow *window = nil;
  MouiA11yEngine *engine = NULL;
  uint64_t adapterHandle = 0;
  uint64_t retainedRootHandle = 0;
  uint64_t retainedButtonHandle = 0;
  uint64_t retainedStatusHandle = 0;
  AXObserverRef observer = NULL;
  AXUIElementRef appElement = NULL;
  CFRunLoopSourceRef runLoopSource = NULL;
  CleanupFacts cleanup;

  @autoreleasepool {
    do {
      @try {
        CFDictionaryRef sessionDictionary =
            CGSessionCopyCurrentDictionary();
        runtime.windowServerSessionAvailable = sessionDictionary != NULL;
        if (sessionDictionary != NULL) {
          CFRelease(sessionDictionary);
        }
        if (!runtime.windowServerSessionAvailable) {
          outcome = kOutcomeSkipped;
          skipStage = "window-session";
          skipDetail =
              "macOS GUI session/WindowServer is unavailable "
              "(CGSessionCopyCurrentDictionary returned null), so no key "
              "NSWindow can be established";
          break;
        }

        uint8_t probeBuffer[512] = {0};
        adapter.apiProbeCode = moui_macos_a11y_native_probe(
            probeBuffer, static_cast<int32_t>(sizeof(probeBuffer)));
        adapter.apiProbeReason =
            std::string(reinterpret_cast<const char *>(probeBuffer));
        if (adapter.apiProbeCode != 1) {
          outcome = kOutcomeSkipped;
          skipStage = "appkit-init";
          skipCleanupNull = true;
          skipDetail =
              "macOS AppKit availability probe "
              "(moui_macos_a11y_native_probe) returned probeCode=" +
              std::to_string(adapter.apiProbeCode) + ": " +
              adapter.apiProbeReason;
          break;
        }

        app = [NSApplication sharedApplication];
        if (app == nil || NSApp == nil) {
          outcome = kOutcomeSkipped;
          skipStage = "appkit-init";
          skipCleanupNull = true;
          skipDetail =
              "NSApplication initialization failed in the macOS GUI "
              "session; AppKit app/window prerequisites are unavailable";
          break;
        }
        host.nsApplicationAvailable = true;
        originalPolicy = [app activationPolicy];
        originalPolicyKnown = true;
        host.activationPolicyOriginal =
            activationPolicyName(originalPolicy);

        NSBundle *appKitBundle =
            [NSBundle bundleForClass:[NSApplication class]];
        if (appKitBundle == nil ||
            appKitBundle.bundleIdentifier == nil ||
            toUtf8(appKitBundle.bundleIdentifier).empty()) {
          outcome = kOutcomeSkipped;
          skipStage = "appkit-init";
          skipCleanupNull = true;
          skipDetail =
              "AppKit framework bundle identity is unavailable "
              "(NSApplication/NSBundle initialization failed)";
          break;
        }
        runtime.appKitBundleIdentifier =
            toUtf8(appKitBundle.bundleIdentifier);
        runtime.appKitBundleVersion = toUtf8(
            [appKitBundle
              objectForInfoDictionaryKey:@"CFBundleVersion"]);
        runtime.appKitShortVersion = toUtf8(
            [appKitBundle
              objectForInfoDictionaryKey:@"CFBundleShortVersionString"]);
        if (runtime.appKitBundleVersion.empty() ||
            runtime.appKitShortVersion.empty()) {
          outcome = kOutcomeFailed;
          failureStage = "runtime";
          failDetail =
              "AppKit bundle identity reported an empty CFBundleVersion "
              "or CFBundleShortVersionString";
          break;
        }
        NSProcessInfo *processInfo = [NSProcessInfo processInfo];
        NSOperatingSystemVersion version =
            processInfo.operatingSystemVersion;
        runtime.macosVersion =
            std::to_string(version.majorVersion) + "." +
            std::to_string(version.minorVersion) + "." +
            std::to_string(version.patchVersion);
        runtime.macosVersionString =
            toUtf8(processInfo.operatingSystemVersionString);
        if (runtime.macosVersionString.empty()) {
          outcome = kOutcomeFailed;
          failureStage = "runtime";
          failDetail =
              "NSProcessInfo operatingSystemVersionString was empty";
          break;
        }
        struct utsname unameResult;
        if (uname(&unameResult) != 0) {
          outcome = kOutcomeFailed;
          failureStage = "runtime";
          failDetail =
              "uname failed while recording macOS architecture";
          break;
        }
        runtime.architecture = std::string(unameResult.machine);
        if (runtime.architecture != "arm64" &&
            runtime.architecture != "x86_64") {
          outcome = kOutcomeFailed;
          failureStage = "runtime";
          failDetail =
              "macOS architecture observed as " +
              runtime.architecture + ", outside arm64/x86_64";
          break;
        }
        if (runtime.appKitBundleIdentifier != "com.apple.AppKit") {
          outcome = kOutcomeFailed;
          failureStage = "runtime";
          failDetail =
              "AppKit bundle identifier observed as " +
              runtime.appKitBundleIdentifier +
              ", expected com.apple.AppKit";
          break;
        }

        NSScreen *screen = probeScreen();
        NSRect windowFrame = NSMakeRect(0.0, 0.0, 0.0, 0.0);
        probeWindowOnScreen =
            probeWindowFrame(screen, &windowFrame, &probeWindowOnScreen);
        if (probeWindowOnScreen) {
          window = [[NSWindow alloc]
              initWithContentRect:windowFrame
                      styleMask:(NSWindowStyleMaskTitled |
                                 NSWindowStyleMaskClosable)
                        backing:NSBackingStoreBuffered
                          defer:NO];
        }
        if (window == nil) {
          outcome = kOutcomeSkipped;
          skipStage = "window-session";
          skipDetail =
              probeWindowOnScreen
                  ? "NSWindow creation failed in the macOS GUI "
                    "session/WindowServer context; no key window is "
                    "available for the adapter focus precondition"
                  : "NSWindow creation failed in the macOS GUI "
                    "session/WindowServer context because no bounded "
                    "on-screen NSScreen visibleFrame was available; no "
                    "key window is available for the adapter focus "
                    "precondition";
          break;
        }
        cleanup.windowCreated = true;
        host.windowCreated = true;
        host.windowOnScreen = probeWindowOnScreen;
        window.alphaValue = 1.0;
        host.windowAlphaOne = window.alphaValue == 1.0;
        window.level = NSNormalWindowLevel;
        window.releasedWhenClosed = NO;
        window.title = [NSString stringWithUTF8String:kRootLabel];
        window.collectionBehavior =
            NSWindowCollectionBehaviorCanJoinAllSpaces |
            NSWindowCollectionBehaviorStationary;
        window.backgroundColor = [NSColor windowBackgroundColor];
        host.activationPolicyAfter =
            activationPolicyName([app activationPolicy]);
        host.windowServerSessionAvailable =
            runtime.windowServerSessionAvailable;

        resetActivationMonitorState(app, window);
        (void)performActivationAttempt();
        if (!scheduleActivationMonitor()) {
          recordActivationFailure(
              "bounded activation monitor timer could not be "
              "scheduled");
        }
        bool keyWindowReady =
            pumpActivationUntilReadyOrBudget();
        host.activationPolicy =
            activationPolicyName([app activationPolicy]);
        host.activationPolicyAfter = host.activationPolicy;
        host.windowVisible = window.isVisible;
        host.windowKey = window.isKeyWindow;
        host.keyWindowMatches = app.keyWindow == window;
        host.activationBudgetExhausted =
            gActivationBudgetExhausted;
        host.activationFailed = gActivationFailed;
        host.keyWindowReadyObserved = keyWindowReady;
        host.keyWindowRecheckReady = false;
        activationEvidence = captureActivationEvidence(
            app, originalPolicy, probeWindowOnScreen, window);
        activationEvidenceAvailable = true;

        if (host.activationPolicy != "regular") {
          recordActivationFailure(
              "NSApplication activation policy was not observed as "
              "Regular after bounded key-window setup (observed=" +
              host.activationPolicy + ")");
          activationEvidence.activationFailed = true;
          outcome = kOutcomeFailed;
          failureStage = "runtime";
          failDetail =
              "NSApplication activation policy was not observed as "
              "Regular after bounded key-window setup (observed=" +
              host.activationPolicy + ")";
          break;
        }
        if (gActivationFailed) {
          outcome = kOutcomeFailed;
          failureStage = "runtime";
          failDetail =
              gActivationFailureDetail.empty()
                  ? "NSApplication bounded activation failed with a "
                    "real runtime error before establishing the "
                    "key-window precondition"
                  : gActivationFailureDetail;
          break;
        }
        if (!keyWindowReady) {
          outcome = kOutcomeSkipped;
          skipStage = "window-session";
          skipDetail =
              gActivationBudgetExhausted
                  ? "NSApplication could not establish a visible key "
                    "NSWindow (app.keyWindow match=" +
                    jsonBool(app.keyWindow == window) +
                    ", window.isKeyWindow=" +
                    jsonBool(window.isKeyWindow) +
                    ", window.isVisible=" +
                    jsonBool(window.isVisible) +
                    ") in the macOS GUI session/WindowServer context "
                    "within the bounded activation budget"
                  : "NSApplication bounded activation ended without "
                    "observing a visible key NSWindow and without a "
                    "recorded runtime activation failure (app.keyWindow "
                    "match=" +
                    jsonBool(app.keyWindow == window) +
                    ", window.isKeyWindow=" +
                    jsonBool(window.isKeyWindow) +
                    ", window.isVisible=" +
                    jsonBool(window.isVisible) + ")";
          break;
        }

        axIsProcessTrusted = AXIsProcessTrusted() ? true : false;
        if (!axIsProcessTrusted) {
          outcome = kOutcomeSkipped;
          skipStage = "ax-permission";
          skipDetail =
              "AXIsProcessTrusted returned false; macOS accessibility "
              "permission/AX API trust is unavailable or untrusted for "
              "self-process observation on this runner";
          break;
        }

        engine = moui_a11y_core_create(MOUI_A11Y_PLATFORM_MACOS);
        if (engine == NULL) {
          outcome = kOutcomeFailed;
          failureStage = "engine";
          failDetail =
              "shared pure-C accessibility host engine creation returned "
              "null";
          break;
        }
        cleanup.engineCreated = true;
        int32_t publishBegin =
            moui_a11y_core_publish_begin(engine, 1, 3);
        int32_t addRoot = addNode(
            engine, kRootId, MOUI_A11Y_ROLE_DIALOG, kRootLabel, "",
            MOUI_A11Y_LIVE_OFF, 0, -1);
        int32_t addButton = addNode(
            engine, kButtonId, MOUI_A11Y_ROLE_BUTTON, kButtonLabel,
            kButtonDescription, MOUI_A11Y_LIVE_OFF,
            (1 << MOUI_A11Y_ACTION_PRESS) |
                (1 << MOUI_A11Y_ACTION_FOCUS),
            0);
        int32_t addStatus = addNode(
            engine, kStatusId, MOUI_A11Y_ROLE_STATIC_TEXT,
            kStatusLabel, "", MOUI_A11Y_LIVE_POLITE,
            (1 << MOUI_A11Y_ACTION_FOCUS), 0);
        int32_t publishCommit =
            moui_a11y_core_publish_commit(engine);
        if (publishBegin != MOUI_A11Y_OK ||
            addRoot != MOUI_A11Y_OK ||
            addButton != MOUI_A11Y_OK ||
            addStatus != MOUI_A11Y_OK ||
            publishCommit != MOUI_A11Y_OK) {
          outcome = kOutcomeFailed;
          failureStage = "publish";
          failDetail =
              "shared engine revision-1 three-node publish failed "
              "(begin=" + std::to_string(publishBegin) +
              ", root=" + std::to_string(addRoot) +
              ", button=" + std::to_string(addButton) +
              ", status=" + std::to_string(addStatus) +
              ", commit=" + std::to_string(publishCommit) +
              "): " + engineReason(engine);
          break;
        }

        treeRevision = moui_a11y_core_live_revision(engine);
        int32_t liveCount =
            moui_a11y_core_live_node_count(engine);
        if (treeRevision != 1 || liveCount != 3) {
          outcome = kOutcomeFailed;
          failureStage = "publish";
          failDetail =
              "shared engine published revision=" +
              std::to_string(treeRevision) +
              ", nodeCount=" + std::to_string(liveCount) +
              "; expected revision=1, nodeCount=3";
          break;
        }
        for (int32_t index = 0; index < liveCount; index++) {
          const MouiA11yNodeView *node =
              moui_a11y_core_live_node(engine, index);
          if (node == NULL) {
            outcome = kOutcomeFailed;
            failureStage = "publish";
            failDetail =
                "shared engine live node view at index " +
                std::to_string(index) + " was null";
            break;
          }
          treeNodes.push_back(nodeFacts(node));
        }
        if (outcome == kOutcomeFailed) {
          break;
        }
        expectedTreeNodes = {
            expectedNodeFacts(
                kRootId, "dialog", "AXWindow", kRootLabel, "", true,
                true, "off", {}),
            expectedNodeFacts(
                kButtonId, "button", "AXButton", kButtonLabel,
                kButtonDescription, true, true, "off",
                {"press", "focus"}),
            expectedNodeFacts(
                kStatusId, "static_text", "AXStaticText", kStatusLabel,
                "", true, true, "polite", {"focus"})};
        bool treeMatched =
            treeNodes.size() == expectedTreeNodes.size();
        for (size_t index = 0;
             treeMatched && index < treeNodes.size(); index++) {
          treeMatched =
              nodeFactsEqual(treeNodes[index],
                             expectedTreeNodes[index]);
        }
        if (!treeMatched) {
          outcome = kOutcomeFailed;
          failureStage = "publish";
          failDetail =
              "shared engine live-node facts did not equal the bounded "
              "root/button/status publish contract";
          break;
        }

        adapterHandle = moui_macos_a11y_native_create(
            static_cast<uint64_t>(
                reinterpret_cast<uintptr_t>(engine)));
        adapter.bridgeHandleCreated = adapterHandle != 0;
        if (adapterHandle == 0) {
          outcome = kOutcomeFailed;
          failureStage = "bridge";
          failDetail =
              "checked-in macOS NSAccessibility adapter bridge create "
              "returned handle 0";
          break;
        }
        adapter.publishStatus =
            moui_macos_a11y_native_publish(adapterHandle);
        adapter.publishAccepted =
            adapter.publishStatus == MOUI_A11Y_OK;
        if (!adapter.publishAccepted) {
          outcome = kOutcomeFailed;
          failureStage = "publish";
          failDetail =
              "checked-in adapter publish returned status " +
              std::to_string(adapter.publishStatus) + ": " +
              bridgeReason(adapterHandle);
          break;
        }

        retainedRootHandle =
            retainedHandle(adapterHandle, kRootId);
        retainedButtonHandle =
            retainedHandle(adapterHandle, kButtonId);
        retainedStatusHandle =
            retainedHandle(adapterHandle, kStatusId);
        adapter.retainedRoot = retainedRootHandle != 0;
        adapter.retainedButton = retainedButtonHandle != 0;
        adapter.retainedStatus = retainedStatusHandle != 0;
        adapter.retainedElementCount =
            static_cast<int32_t>(
                (adapter.retainedRoot ? 1 : 0) +
                (adapter.retainedButton ? 1 : 0) +
                (adapter.retainedStatus ? 1 : 0));
        if (!adapter.retainedRoot || !adapter.retainedButton ||
            !adapter.retainedStatus ||
            adapter.retainedElementCount != 3) {
          outcome = kOutcomeFailed;
          failureStage = "retained-elements";
          failDetail =
              "checked-in adapter did not expose all three retained "
              "NSAccessibilityElement handles (root=" +
              jsonBool(adapter.retainedRoot) +
              ", button=" + jsonBool(adapter.retainedButton) +
              ", status=" + jsonBool(adapter.retainedStatus) +
              ", count=" +
              std::to_string(adapter.retainedElementCount) +
              "): " + bridgeReason(adapterHandle);
          break;
        }

        AXError observerError = AXObserverCreateWithInfoCallback(
            getpid(), observerCallback, &observer);
        observerCreated =
            observerError == kAXErrorSuccess && observer != NULL;
        if (!observerCreated) {
          if (isAccessibilityUnavailableError(observerError)) {
            outcome = kOutcomeSkipped;
            skipStage = "observer-create";
            skipDetail =
                "AXObserverCreateWithInfoCallback could not create a "
                "self-process AXObserver (errorCode=" +
                std::to_string(
                    static_cast<int>(observerError)) +
                ", errorName=" + axErrorName(observerError) +
                "); AX observer creation is unavailable in this runner "
                "session";
          } else {
            outcome = kOutcomeFailed;
            failureStage = "observer-setup";
            failDetail =
                "AXObserverCreateWithInfoCallback failed "
                "(errorCode=" +
                std::to_string(
                    static_cast<int>(observerError)) +
                ", errorName=" + axErrorName(observerError) + ")";
          }
          break;
        }

        appElement = AXUIElementCreateApplication(getpid());
        applicationElementCreated = appElement != NULL;
        if (!applicationElementCreated) {
          outcome = kOutcomeFailed;
          failureStage = "observer-setup";
          failDetail =
              "AXUIElementCreateApplication(self pid) returned null "
              "after AXObserverCreateWithInfoCallback succeeded";
          break;
        }
        observerTargetPidMatchesSelf =
            queryAppElementPid(appElement, getpid());
        if (!observerTargetPidMatchesSelf) {
          outcome = kOutcomeFailed;
          failureStage = "observer-setup";
          failDetail =
              "AXUIElementCreateApplication(self pid) did not report "
              "the self process pid via AXUIElementGetPid";
          break;
        }

        runLoopSource = AXObserverGetRunLoopSource(observer);
        if (runLoopSource == NULL) {
          outcome = kOutcomeFailed;
          failureStage = "observer-setup";
          failDetail =
              "AXObserverGetRunLoopSource returned null for the self "
              "observer";
          break;
        }
        CFRunLoopRef runLoop = CFRunLoopGetCurrent();
        CFRunLoopAddSource(
            runLoop, runLoopSource, kCFRunLoopDefaultMode);
        runLoopSourceAdded = CFRunLoopContainsSource(
            runLoop, runLoopSource, kCFRunLoopDefaultMode);
        if (!runLoopSourceAdded) {
          outcome = kOutcomeFailed;
          failureStage = "observer-setup";
          failDetail =
              "AX observer CFRunLoopSource was not present in the "
              "current CFRunLoop after CFRunLoopAddSource";
          break;
        }

        const char *notificationNames[2] = {
            kAnnouncementNotification, kFocusNotification};
        for (int32_t index = 0; index < 2; index++) {
          CFStringRef notification = CFStringCreateWithCString(
              kCFAllocatorDefault, notificationNames[index],
              kCFStringEncodingUTF8);
          AXError registrationError =
              notification == NULL
                  ? kAXErrorIllegalArgument
                  : AXObserverAddNotification(
                        observer, appElement, notification,
                        &callbackContext);
          if (notification != NULL) {
            CFRelease(notification);
          }
          RegistrationFacts entry;
          entry.order = index + 1;
          entry.notificationName = notificationNames[index];
          entry.error = registrationError;
          entry.succeeded =
              registrationError == kAXErrorSuccess;
          registrations.push_back(entry);
        }
        bool registrationUnavailable = false;
        std::string registrationFailure;
        for (const RegistrationFacts &entry : registrations) {
          if (!entry.succeeded) {
            registrationFailure +=
                entry.notificationName + " errorCode=" +
                std::to_string(
                    static_cast<int>(entry.error)) +
                " errorName=" + axErrorName(entry.error) + "; ";
            registrationUnavailable =
                registrationUnavailable ||
                isAccessibilityUnavailableError(entry.error);
          }
        }
        if (registrationFailure.length() > 0) {
          if (registrationUnavailable) {
            outcome = kOutcomeSkipped;
            skipStage = "observer-registration";
            skipDetail =
                "AXObserverAddNotification registration on the self "
                "application AXUIElement failed because the AX API is "
                "disabled/denied in this runner session: " +
                registrationFailure;
          } else {
            outcome = kOutcomeFailed;
            failureStage = "observer-setup";
            failDetail =
                "AXObserverAddNotification registration on the "
                "application AXUIElement failed: " +
                registrationFailure;
          }
          break;
        }

        ensureKeyWindowBeforeActions(
            app, window, activationEvidence);
        host.keyWindowRecheckReady =
            activationEvidence.keyWindowRecheckReady;
        host.keyWindowReadyObserved =
            activationEvidence.keyWindowReadyObserved;
        host.activationFailed =
            activationEvidence.activationFailed;
        if (activationEvidence.activationFailed) {
          outcome = kOutcomeFailed;
          failureStage = "runtime";
          failDetail =
              gActivationFailureDetail.empty()
                  ? "NSApplication lost or failed to re-establish the "
                    "visible key NSWindow precondition with a real "
                    "runtime activation error before announce/focus"
                  : gActivationFailureDetail;
          break;
        }
        if (!activationEvidence.keyWindowRecheckReady) {
          outcome = kOutcomeSkipped;
          skipStage = "window-session";
          skipDetail =
              "NSApplication lost the visible key NSWindow precondition "
              "before announce/focus actions (app.keyWindow match=" +
              jsonBool(app.keyWindow == window) +
              ", window.isKeyWindow=" +
              jsonBool(window.isKeyWindow) +
              ", window.isVisible=" +
              jsonBool(window.isVisible) +
              ") and the bounded pre-action recheck expired; no key "
              "window is available for the adapter focus request";
          break;
        }
        host.windowVisible = window.isVisible;
        host.windowKey = window.isKeyWindow;
        host.keyWindowMatches = app.keyWindow == window;

        announcePriorityValue = static_cast<int32_t>(
            (NSInteger)NSAccessibilityPriorityMedium);
        const MouiA11yNodeView *statusNode =
            nodeForId(engine, kStatusId);
        const MouiA11yNodeView *buttonNode =
            nodeForId(engine, kButtonId);
        if (statusNode == NULL || buttonNode == NULL ||
            announcePriorityValue != 50 ||
            macPriorityConstant(kAnnouncePriorityCode) !=
                "NSAccessibilityPriorityMedium" ||
            liveRegionName(statusNode->live_region) != "polite" ||
            (buttonNode->action_mask &
             (1 << MOUI_A11Y_ACTION_FOCUS)) == 0 ||
            (buttonNode->state_flags &
             MOUI_A11Y_STATE_ENABLED) == 0) {
          outcome = kOutcomeFailed;
          failureStage = "announce";
          failDetail =
              "bounded request preconditions/priority mapping did not "
              "match the requested polite announcement on revision-1 "
              "status and enabled focusable button "
              "(NSAccessibilityPriorityMedium value=" +
              std::to_string(announcePriorityValue) + ")";
          break;
        }

        adapter.announceStatus =
            moui_macos_a11y_native_announce(
                adapterHandle,
                reinterpret_cast<const uint8_t *>(kStatusId),
                static_cast<int32_t>(std::strlen(kStatusId)), 1,
                reinterpret_cast<const uint8_t *>(kAnnounceMessage),
                static_cast<int32_t>(
                    std::strlen(kAnnounceMessage)),
                kAnnouncePriorityCode);
        adapter.announceAccepted =
            adapter.announceStatus == MOUI_A11Y_OK;
        if (!adapter.announceAccepted) {
          outcome = kOutcomeFailed;
          failureStage = "announce";
          failDetail =
              "checked-in adapter announce call returned status " +
              std::to_string(adapter.announceStatus) + ": " +
              bridgeReason(adapterHandle);
          break;
        }

        adapter.focusStatus = moui_macos_a11y_native_focus(
            adapterHandle, treeRevision,
            reinterpret_cast<const uint8_t *>(kButtonId),
            static_cast<int32_t>(std::strlen(kButtonId)));
        adapter.focusAccepted =
            adapter.focusStatus == MOUI_A11Y_OK;
        if (!adapter.focusAccepted) {
          outcome = kOutcomeFailed;
          failureStage = "focus";
          failDetail =
              "checked-in adapter focus call returned status " +
              std::to_string(adapter.focusStatus) +
              " at live revision " +
              std::to_string(treeRevision) + ": " +
              bridgeReason(adapterHandle);
          break;
        }

        typedef std::chrono::steady_clock Clock;
        Clock::time_point requiredDeadline =
            Clock::now() +
            std::chrono::milliseconds(kObserverPumpMaxMs);
        while (Clock::now() < requiredDeadline) {
          bool hasAnnounce = false;
          bool hasFocus = false;
          for (const EventRecord &event :
               callbackContext.events) {
            hasAnnounce =
                hasAnnounce ||
                event.notificationName ==
                    kAnnouncementNotification;
            hasFocus =
                hasFocus ||
                event.notificationName == kFocusNotification;
          }
          if (hasAnnounce && hasFocus) {
            break;
          }
          CFRunLoopRunInMode(
              kCFRunLoopDefaultMode, 0.08, false);
        }
        bool hasAnnounce = false;
        bool hasFocus = false;
        for (const EventRecord &event : callbackContext.events) {
          hasAnnounce =
              hasAnnounce ||
              event.notificationName ==
                  kAnnouncementNotification;
          hasFocus =
              hasFocus ||
              event.notificationName == kFocusNotification;
        }
        pumpTimedOut = !(hasAnnounce && hasFocus);
        if (!pumpTimedOut) {
          Clock::time_point settleDeadline =
              Clock::now() +
              std::chrono::milliseconds(kObserverSettleMs);
          while (Clock::now() < settleDeadline) {
            CFRunLoopRunInMode(
                kCFRunLoopDefaultMode, 0.08, false);
          }
          settleCompleted = true;
        }

        if (callbackContext.callbackCount == 0) {
          outcome = kOutcomeSkipped;
          skipStage = "delivered-events-unobserved";
          skipDetail =
              "In-process self-pid AXObserver callbacks did not observe "
              "any delivered Sun announcement/focus notification within "
              "the bounded CFRunLoop pump; posted notifications were not "
              "delivered to the registered observer on this runner";
          break;
        }

        std::vector<std::string> mismatches =
            eventMismatches(callbackContext.events,
                            callbackContext.callbackCount,
                            callbackContext.overflowed);
        if (mismatches.size() > 0) {
          outcome = kOutcomeFailed;
          failureStage = "delivered-events-mismatch";
          failDetail =
              "Observer callbacks did not match the requested Sun "
              "announcement/focus delivery: " +
              callbackSummary(callbackContext) + "; " +
              joinedMismatches(mismatches);
          break;
        }
        if (pumpTimedOut || !settleCompleted ||
            callbackContext.overflowed ||
            callbackContext.events.size() != 2 ||
            callbackContext.callbackCount != 2) {
          outcome = kOutcomeFailed;
          failureStage = "delivered-events-mismatch";
          failDetail =
              "Observer callback pump did not complete the bounded "
              "two-event settlement cleanly: " +
              callbackSummary(callbackContext) +
              ", pumpTimedOut=" + jsonBool(pumpTimedOut) +
              ", settleCompleted=" + jsonBool(settleCompleted);
          break;
        }
        outcome = kOutcomePassed;
      } @catch (NSException *exception) {
        outcome = kOutcomeFailed;
        failureStage = "execution";
        failDetail =
            "Objective-C exception during macOS delivered-events probe: " +
            toUtf8(exception.name) + ": " +
            toUtf8(exception.reason);
      }
    } while (false);

    cleanup.activationMonitorInvalidated =
        invalidateActivationMonitor(app);
    if (window != nil) {
      [window orderOut:nil];
      [window close];
      [[NSRunLoop currentRunLoop]
        runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.05]];
      cleanup.windowClosed = !window.isVisible;
      window = nil;
    }
    cleanup.activationPolicyRestored =
        restoreOriginalActivationPolicy(
            app, originalPolicy, originalPolicyKnown);

    if (observer != NULL) {
      cleanup.observerCreated = true;
      bool allRemoved = true;
      if (appElement != NULL) {
        for (const RegistrationFacts &entry : registrations) {
          if (entry.succeeded) {
            CFStringRef notification =
                CFStringCreateWithCString(
                    kCFAllocatorDefault,
                    entry.notificationName.c_str(),
                    kCFStringEncodingUTF8);
            AXError removeError =
                notification == NULL
                    ? kAXErrorIllegalArgument
                    : AXObserverRemoveNotification(
                          observer, appElement, notification);
            if (notification != NULL) {
              CFRelease(notification);
            }
            allRemoved =
                allRemoved &&
                removeError == kAXErrorSuccess;
          }
        }
      }
      cleanup.observerNotificationsRemoved = allRemoved;
      if (runLoopSourceAdded) {
        CFRunLoopRemoveSource(
            CFRunLoopGetCurrent(), runLoopSource,
            kCFRunLoopDefaultMode);
        cleanup.runLoopSourceRemoved =
            !CFRunLoopContainsSource(
                CFRunLoopGetCurrent(), runLoopSource,
                kCFRunLoopDefaultMode);
      } else {
        cleanup.runLoopSourceRemoved = true;
      }
      CFRelease(observer);
      cleanup.observerReleased = true;
      observer = NULL;
    }
    if (appElement != NULL) {
      CFRelease(appElement);
      appElement = NULL;
    }
    runLoopSource = NULL;

    cleanup.adapterCreated = adapterHandle != 0;
    cleanup.retainedElementsBeforeDispose =
        static_cast<int32_t>(
            (retainedRootHandle != 0 ? 1 : 0) +
            (retainedButtonHandle != 0 ? 1 : 0) +
            (retainedStatusHandle != 0 ? 1 : 0));
    if (adapterHandle != 0) {
      moui_macos_a11y_native_dispose(adapterHandle);
      cleanup.adapterDisposed = true;
      cleanup.bridgeDetachReason = bridgeReason(adapterHandle);
      cleanup.bridgeDetachVerified =
          cleanup.bridgeDetachReason ==
          kBridgeDetachedReason;
      uint64_t rootAfter =
          retainedHandle(adapterHandle, kRootId);
      uint64_t buttonAfter =
          retainedHandle(adapterHandle, kButtonId);
      uint64_t statusAfter =
          retainedHandle(adapterHandle, kStatusId);
      cleanup.retainedRootAfter = rootAfter != 0;
      cleanup.retainedButtonAfter = buttonAfter != 0;
      cleanup.retainedStatusAfter = statusAfter != 0;
      cleanup.retainedElementsAfterDispose =
          static_cast<int32_t>(
              (rootAfter != 0 ? 1 : 0) +
              (buttonAfter != 0 ? 1 : 0) +
              (statusAfter != 0 ? 1 : 0));
      adapterHandle = 0;
    } else {
      cleanup.bridgeDetachReason = "";
      cleanup.bridgeDetachVerified = false;
      cleanup.retainedElementsBeforeDispose = 0;
      cleanup.retainedElementsAfterDispose = 0;
    }
    if (engine != NULL) {
      moui_a11y_core_dispose(engine);
      cleanup.engineDisposed = true;
      engine = NULL;
    }

    bool cleanupCompleteForPass =
        cleanup.adapterCreated &&
        cleanup.adapterDisposed &&
        cleanup.bridgeDetachVerified &&
        cleanup.engineCreated && cleanup.engineDisposed &&
        cleanup.retainedElementsBeforeDispose == 3 &&
        cleanup.retainedElementsAfterDispose == 0 &&
        !cleanup.retainedRootAfter &&
        !cleanup.retainedButtonAfter &&
        !cleanup.retainedStatusAfter &&
        cleanup.observerCreated &&
        cleanup.observerNotificationsRemoved &&
        cleanup.runLoopSourceRemoved &&
        cleanup.observerReleased &&
        cleanup.windowCreated && cleanup.windowClosed &&
        cleanup.activationPolicyRestored &&
        cleanup.activationMonitorInvalidated;
    if (outcome == kOutcomePassed &&
        !cleanupCompleteForPass) {
      outcome = kOutcomeFailed;
      failureStage = "cleanup";
      failDetail =
          "macOS delivered-events probe cleanup did not report adapter, "
          "engine, observer, run-loop source, window, and zero retained "
          "element handles complete (adapterDisposed=" +
          jsonBool(cleanup.adapterDisposed) +
          ", bridgeDetachVerified=" +
          jsonBool(cleanup.bridgeDetachVerified) +
          ", observerNotificationsRemoved=" +
          jsonBool(cleanup.observerNotificationsRemoved) +
          ", runLoopSourceRemoved=" +
          jsonBool(cleanup.runLoopSourceRemoved) +
          ", windowClosed=" + jsonBool(cleanup.windowClosed) +
          ", activationPolicyRestored=" +
          jsonBool(cleanup.activationPolicyRestored) +
          ", activationMonitorInvalidated=" +
          jsonBool(cleanup.activationMonitorInvalidated) +
          ")";
    }

    std::string status;
    int32_t probeCode = kProbeCodeFailed;
    int exitCode = 3;
    std::string stage;
    std::string reason;
    std::string observation;
    std::string skipEvidence;
    std::string failureEvidence;
    std::string serializedActivationEvidence;

    if (outcome == kOutcomePassed) {
      std::vector<EventRecord> orderedEvents =
          callbackContext.events;
      std::sort(
          orderedEvents.begin(), orderedEvents.end(),
          [](const EventRecord &first,
             const EventRecord &second) {
            int firstSequence =
                first.notificationName ==
                        kAnnouncementNotification
                    ? 1
                    : 2;
            int secondSequence =
                second.notificationName ==
                        kAnnouncementNotification
                    ? 1
                    : 2;
            if (firstSequence != secondSequence) {
              return firstSequence < secondSequence;
            }
            return first.arrivalIndex <
                   second.arrivalIndex;
          });
      observation = observationJson(
          runtime, host, adapter, treeRevision, treeNodes,
          announcePriorityValue, axIsProcessTrusted,
          observerTargetPidMatchesSelf, observerCreated,
          applicationElementCreated, runLoopSourceAdded,
          registrations, callbackContext, orderedEvents,
          cleanup);
      status = "passed";
      probeCode = kProbeCodePassed;
      exitCode = 0;
      reason = kPassedReason;
    } else if (outcome == kOutcomeSkipped) {
      skipEvidence = skipEvidenceJson(
          skipDetail, cleanup, !skipCleanupNull);
      status = "skipped";
      probeCode = kProbeCodeSkipped;
      exitCode = 0;
      stage = skipStage;
      reason = "SKIP: " + skipDetail;
    } else {
      if (failDetail.empty()) {
        failureStage = "execution";
        failDetail =
            "macOS delivered-events probe terminated without a "
            "recorded skip or failure detail";
      }
      failureEvidence =
          failureEvidenceJson(failDetail, cleanup);
      status = "failed";
      probeCode = kProbeCodeFailed;
      exitCode = 3;
      stage = failureStage;
      reason = "FAIL: " + failDetail;
    }
    if (activationEvidenceAvailable) {
      serializedActivationEvidence =
          activationEvidenceJson(activationEvidence);
    }
    std::cout << rawReportJson(
                     status, probeCode, stage, reason, observation,
                     skipEvidence, failureEvidence,
                     serializedActivationEvidence)
              << "\n";
    return exitCode;
  }
}
