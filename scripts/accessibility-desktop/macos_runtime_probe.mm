#import <AppKit/AppKit.h>
#import <Foundation/Foundation.h>

#include "accessibility_engine.h"
#include "macos_probe_exports.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

static const char *kRawReportKind =
    "moui-sun-accessibility-macos-nsaccessibility-roundtrip-raw";
static const char *kNotificationBoundary =
    "notification-posted-only-not-delivered-not-screen-reader-observed";
static const char *kBoundaryReason =
    "delivery, OS focus, inspector observation, and screen-reader "
    "observation are not claimed";

@protocol MouiProbeAccessibilityElement <NSObject>
- (BOOL)isAccessibilityElement;
- (id)accessibilityAttributeValue:(NSString *)attribute;
- (void)accessibilityPerformAction:(NSString *)action;
@end

struct ProbeResult {
  std::string status;
  std::string stage;
  std::string reason;
  std::string observation;
};

struct FrameObservation {
  double x = 0;
  double y = 0;
  double width = 0;
  double height = 0;
};

struct ElementObservation {
  bool retained = false;
  bool isNSAccessibilityElement = false;
  bool isAccessibilityElement = false;
  std::string role;
  std::string label;
  std::string description;
  FrameObservation frame;
  std::vector<std::string> childrenNodeIds;
  bool childrenObjectIdentity = false;
  bool enabled = false;
  std::vector<std::string> actions;
};

struct ActionObservation {
  bool invoked = false;
  int32_t queueBeforeCount = 0;
  int32_t queueAfterCount = 0;
  int32_t queueDeltaCount = 0;
  int32_t queuedRevision = 0;
  std::string queuedNodeId;
  int32_t queuedActionCode = -1;
  std::string queuedActionName;
  bool queuedHasValue = false;
  bool treeUnchanged = false;
};

struct NotificationObservation {
  bool attempted = false;
  bool nsApplicationAvailable = false;
  bool keyWindowAvailable = false;
  bool announcementPosted = false;
  bool focusNotificationPosted = false;
  bool deliveryObserved = false;
  std::string boundary = kNotificationBoundary;
  std::string reason;
};

struct RuntimeObservation {
  std::string macosVersion;
  std::string macosVersionString;
  bool appKitAvailable = false;
  std::string appKitBundleIdentifier;
  std::string appKitBundleVersion;
  std::string appKitShortVersion;
  bool nsAccessibilityElementClassAvailable = false;
  bool nsApplicationClassAvailable = false;
};

struct TreeSnapshot {
  int32_t revision = 0;
  int32_t count = 0;
  std::vector<MouiA11yNodeView> nodes;
};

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
  if (std::fabs(value - rounded) < 1e-6) {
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

static std::string joinStrings(const std::vector<std::string> &items) {
  std::ostringstream out;
  out << "[";
  for (size_t index = 0; index < items.size(); index++) {
    if (index > 0) {
      out << ", ";
    }
    out << '"' << items[index] << '"';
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

static std::string infoString(NSDictionary *info, NSString *key) {
  if (info == nil) {
    return "";
  }
  id value = info[key];
  if (![value isKindOfClass:[NSString class]]) {
    return "";
  }
  return toUtf8((NSString *)value);
}

static std::string engineReason(MouiA11yEngine *engine) {
  const char *reason = moui_a11y_core_reason(engine);
  return reason == NULL ? "" : std::string(reason);
}

static std::string bridgeReason(uint64_t handle) {
  uint8_t buffer[512] = {0};
  moui_macos_a11y_native_reason(handle, buffer, (int32_t)sizeof(buffer));
  return std::string(reinterpret_cast<const char *>(buffer));
}

static ProbeResult makeSkipped(const std::string &stage,
                               const std::string &reason) {
  return {"skipped", stage, reason, ""};
}

static ProbeResult makeFailed(const std::string &stage,
                              const std::string &reason) {
  return {"failed", stage, reason, ""};
}

static ProbeResult failWithCleanup(const std::string &stage,
                                   const std::string &reason,
                                   MouiA11yEngine *engine,
                                   uint64_t bridgeHandle) {
  if (bridgeHandle != 0) {
    moui_macos_a11y_native_dispose(bridgeHandle);
  }
  if (engine != NULL) {
    moui_a11y_core_dispose(engine);
  }
  return makeFailed(stage, reason);
}

static id elementObject(uint64_t rawHandle) {
  if (rawHandle == 0) {
    return nil;
  }
  return (__bridge id)(void *)(uintptr_t)rawHandle;
}

static uint64_t retainedElementHandle(uint64_t bridgeHandle,
                                      const std::string &nodeId) {
  return moui_macos_a11y_retained_element_handle(
      bridgeHandle, reinterpret_cast<const uint8_t *>(nodeId.data()),
      static_cast<int32_t>(nodeId.size()));
}

static bool queryString(id<MouiProbeAccessibilityElement> element,
                        NSString *attribute, std::string &value) {
  id raw = [element accessibilityAttributeValue:attribute];
  if (![raw isKindOfClass:[NSString class]]) {
    return false;
  }
  value = toUtf8((NSString *)raw);
  return true;
}

static bool queryBool(id<MouiProbeAccessibilityElement> element,
                      NSString *attribute, bool &value) {
  id raw = [element accessibilityAttributeValue:attribute];
  if (![raw isKindOfClass:[NSNumber class]]) {
    return false;
  }
  value = [(NSNumber *)raw boolValue] ? true : false;
  return true;
}

static bool queryFrame(id<MouiProbeAccessibilityElement> element,
                       FrameObservation &frame) {
  id raw = [element accessibilityAttributeValue:@"AXFrame"];
  if (![raw isKindOfClass:[NSValue class]]) {
    return false;
  }
  NSRect rect = [(NSValue *)raw rectValue];
  frame.x = static_cast<double>(rect.origin.x);
  frame.y = static_cast<double>(rect.origin.y);
  frame.width = static_cast<double>(rect.size.width);
  frame.height = static_cast<double>(rect.size.height);
  return std::isfinite(frame.x) && std::isfinite(frame.y) &&
         std::isfinite(frame.width) && std::isfinite(frame.height) &&
         frame.width > 0 && frame.height > 0;
}

static bool queryStringArray(id<MouiProbeAccessibilityElement> element,
                             NSString *attribute,
                             std::vector<std::string> &items) {
  id raw = [element accessibilityAttributeValue:attribute];
  if (![raw isKindOfClass:[NSArray class]]) {
    return false;
  }
  NSArray *array = (NSArray *)raw;
  items.clear();
  for (id entry in array) {
    if (![entry isKindOfClass:[NSString class]]) {
      return false;
    }
    items.push_back(toUtf8((NSString *)entry));
  }
  return true;
}

static bool framesEqual(const FrameObservation &observed,
                        const FrameObservation &expected) {
  return std::fabs(observed.x - expected.x) < 1e-6 &&
         std::fabs(observed.y - expected.y) < 1e-6 &&
         std::fabs(observed.width - expected.width) < 1e-6 &&
         std::fabs(observed.height - expected.height) < 1e-6;
}

static bool queryElement(
    const std::string &elementName, uint64_t rawHandle, Class elementClass,
    const std::vector<std::string> &expectedChildrenNodeIds,
    const std::vector<uint64_t> &expectedChildRawHandles,
    ElementObservation &observation, std::string &error) {
  observation.retained = rawHandle != 0;
  if (!observation.retained) {
    error = elementName + " retained element handle is null";
    return false;
  }
  id object = elementObject(rawHandle);
  observation.isNSAccessibilityElement =
      elementClass != Nil && [object isKindOfClass:elementClass];
  if (!observation.isNSAccessibilityElement) {
    error = elementName + " retained object is not an NSAccessibilityElement";
    return false;
  }
  id<MouiProbeAccessibilityElement> element =
      (id<MouiProbeAccessibilityElement>)object;
  observation.isAccessibilityElement = [element isAccessibilityElement];
  if (!observation.isAccessibilityElement) {
    error = elementName + " isAccessibilityElement returned false";
    return false;
  }
  if (!queryString(element, @"AXRole", observation.role)) {
    error = elementName + " missing AXRole";
    return false;
  }
  if (!queryString(element, @"AXLabel", observation.label)) {
    error = elementName + " missing AXLabel";
    return false;
  }
  if (!queryString(element, @"AXDescription", observation.description)) {
    error = elementName + " missing AXDescription";
    return false;
  }
  if (!queryFrame(element, observation.frame)) {
    error = elementName + " missing or invalid AXFrame";
    return false;
  }
  if (!queryBool(element, @"AXEnabled", observation.enabled)) {
    error = elementName + " missing AXEnabled";
    return false;
  }
  if (!queryStringArray(element, @"AXActions", observation.actions)) {
    error = elementName + " missing AXActions";
    return false;
  }
  id childrenRaw = [element accessibilityAttributeValue:@"AXChildren"];
  if (![childrenRaw isKindOfClass:[NSArray class]]) {
    error = elementName + " missing AXChildren";
    return false;
  }
  NSArray *children = (NSArray *)childrenRaw;
  if (children.count != expectedChildrenNodeIds.size() ||
      children.count != expectedChildRawHandles.size()) {
    error = elementName + " AXChildren count mismatch: observed " +
            std::to_string(children.count) + ", expected " +
            std::to_string(expectedChildrenNodeIds.size());
    return false;
  }
  observation.childrenNodeIds = expectedChildrenNodeIds;
  observation.childrenObjectIdentity = true;
  for (size_t index = 0; index < children.count; index++) {
    id child = [children objectAtIndex:index];
    uint64_t childRaw = static_cast<uint64_t>(
        reinterpret_cast<uintptr_t>((__bridge void *)child));
    if (child == nil ||
        ![(NSObject *)child isKindOfClass:elementClass] ||
        childRaw != expectedChildRawHandles[index]) {
      observation.childrenObjectIdentity = false;
      error = elementName + " AXChildren entry " + std::to_string(index) +
              " is not the expected retained element";
      return false;
    }
  }
  return true;
}

static bool requireString(const std::string &elementName,
                          const char *attribute, const std::string &observed,
                          const std::string &expected, std::string &error) {
  if (observed != expected) {
    error = elementName + " " + attribute + " mismatch: observed " +
            jsonQuote(observed) + ", expected " + jsonQuote(expected);
    return false;
  }
  return true;
}

static bool requireBool(const std::string &elementName, const char *attribute,
                        bool observed, bool expected, std::string &error) {
  if (observed != expected) {
    error = elementName + " " + attribute + " mismatch: observed " +
            jsonBool(observed) + ", expected " + jsonBool(expected);
    return false;
  }
  return true;
}

static bool requireFrame(const std::string &elementName,
                         const FrameObservation &observed,
                         const FrameObservation &expected, std::string &error) {
  if (!framesEqual(observed, expected)) {
    error = elementName + " AXFrame mismatch: observed [" +
            jsonNumber(observed.x) + ", " + jsonNumber(observed.y) + ", " +
            jsonNumber(observed.width) + ", " + jsonNumber(observed.height) +
            "], expected [" + jsonNumber(expected.x) + ", " +
            jsonNumber(expected.y) + ", " + jsonNumber(expected.width) + ", " +
            jsonNumber(expected.height) + "]";
    return false;
  }
  return true;
}

static bool requireActions(const std::string &elementName,
                           const std::vector<std::string> &observed,
                           const std::vector<std::string> &expected,
                           std::string &error) {
  if (observed != expected) {
    error = elementName + " AXActions mismatch: observed " +
            joinStrings(observed) + ", expected " + joinStrings(expected);
    return false;
  }
  return true;
}

static int32_t addNode(MouiA11yEngine *engine, const char *id, int32_t role,
                       const char *label, const char *description,
                       double x, double y, double width, double height,
                       int32_t stateFlags, int32_t liveRegion,
                       int32_t actionMask, int32_t parentIndex) {
  return moui_a11y_core_publish_add_node(
      engine, reinterpret_cast<const uint8_t *>(id),
      static_cast<int32_t>(strlen(id)), role,
      reinterpret_cast<const uint8_t *>(label),
      static_cast<int32_t>(strlen(label)),
      reinterpret_cast<const uint8_t *>(description),
      static_cast<int32_t>(strlen(description)),
      reinterpret_cast<const uint8_t *>(""), 0, x, y, width, height,
      stateFlags, MOUI_A11Y_TRISTATE_NONE, MOUI_A11Y_TRISTATE_NONE,
      liveRegion, actionMask, parentIndex);
}

static bool nodeViewsEqual(const MouiA11yNodeView &first,
                           const MouiA11yNodeView &second) {
  if (first.parent_index != second.parent_index ||
      first.child_count != second.child_count ||
      first.role != second.role || first.id_len != second.id_len ||
      first.label_len != second.label_len ||
      first.description_len != second.description_len ||
      first.value_len != second.value_len || first.x != second.x ||
      first.y != second.y || first.width != second.width ||
      first.height != second.height ||
      first.state_flags != second.state_flags ||
      first.checked != second.checked || first.expanded != second.expanded ||
      first.live_region != second.live_region ||
      first.action_mask != second.action_mask) {
    return false;
  }
  for (int32_t slot = 0; slot < first.child_count; slot++) {
    if (first.child_indices[slot] != second.child_indices[slot]) {
      return false;
    }
  }
  return memcmp(first.id, second.id, static_cast<size_t>(first.id_len)) == 0 &&
         memcmp(first.label, second.label,
                static_cast<size_t>(first.label_len)) == 0 &&
         memcmp(first.description, second.description,
                static_cast<size_t>(first.description_len)) == 0 &&
         memcmp(first.value, second.value,
                static_cast<size_t>(first.value_len)) == 0;
}

static TreeSnapshot snapshotTree(MouiA11yEngine *engine) {
  TreeSnapshot snapshot;
  snapshot.revision = moui_a11y_core_live_revision(engine);
  snapshot.count = moui_a11y_core_live_node_count(engine);
  for (int32_t index = 0; index < snapshot.count; index++) {
    const MouiA11yNodeView *node = moui_a11y_core_live_node(engine, index);
    if (node != NULL) {
      snapshot.nodes.push_back(*node);
    }
  }
  return snapshot;
}

static bool snapshotsEqual(const TreeSnapshot &first,
                           const TreeSnapshot &second) {
  if (first.revision != second.revision || first.count != second.count ||
      first.nodes.size() != second.nodes.size()) {
    return false;
  }
  for (size_t index = 0; index < first.nodes.size(); index++) {
    if (!nodeViewsEqual(first.nodes[index], second.nodes[index])) {
      return false;
    }
  }
  return true;
}

static std::string treeNodeJson(const MouiA11yNodeView &node) {
  std::vector<std::string> actions;
  for (int32_t action = 0; action < MOUI_A11Y_ACTION_COUNT; action++) {
    if ((node.action_mask & (1 << action)) != 0) {
      actions.push_back(moui_a11y_core_action_label(action));
    }
  }
  std::ostringstream out;
  out << "{\"id\":"
      << jsonQuote(std::string(reinterpret_cast<const char *>(node.id),
                               static_cast<size_t>(node.id_len)))
      << ",\"role\":" << jsonQuote(moui_a11y_core_macos_role(node.role))
      << ",\"label\":"
      << jsonQuote(std::string(reinterpret_cast<const char *>(node.label),
                               static_cast<size_t>(node.label_len)))
      << ",\"description\":"
      << jsonQuote(std::string(reinterpret_cast<const char *>(node.description),
                               static_cast<size_t>(node.description_len)))
      << ",\"frame\":[" << jsonNumber(node.x) << "," << jsonNumber(node.y)
      << "," << jsonNumber(node.width) << "," << jsonNumber(node.height) << "]"
      << ",\"enabled\":"
      << jsonBool((node.state_flags & MOUI_A11Y_STATE_ENABLED) != 0)
      << ",\"visible\":"
      << jsonBool((node.state_flags & MOUI_A11Y_STATE_VISIBLE) != 0)
      << ",\"actions\":" << jsonStringArray(actions) << "}";
  return out.str();
}

static std::string treeArrayJson(const std::vector<MouiA11yNodeView> &nodes) {
  std::ostringstream out;
  out << "[";
  for (size_t index = 0; index < nodes.size(); index++) {
    if (index > 0) {
      out << ",";
    }
    out << treeNodeJson(nodes[index]);
  }
  out << "]";
  return out.str();
}

static std::string elementJson(const ElementObservation &observation) {
  std::ostringstream out;
  out << "{\"retained\":" << jsonBool(observation.retained)
      << ",\"isNSAccessibilityElement\":"
      << jsonBool(observation.isNSAccessibilityElement)
      << ",\"isAccessibilityElement\":"
      << jsonBool(observation.isAccessibilityElement)
      << ",\"role\":" << jsonQuote(observation.role)
      << ",\"label\":" << jsonQuote(observation.label)
      << ",\"description\":" << jsonQuote(observation.description)
      << ",\"frame\":[" << jsonNumber(observation.frame.x) << ","
      << jsonNumber(observation.frame.y) << ","
      << jsonNumber(observation.frame.width) << ","
      << jsonNumber(observation.frame.height) << "]"
      << ",\"childrenNodeIds\":"
      << jsonStringArray(observation.childrenNodeIds)
      << ",\"childrenObjectIdentity\":"
      << jsonBool(observation.childrenObjectIdentity)
      << ",\"enabled\":" << jsonBool(observation.enabled)
      << ",\"actions\":" << jsonStringArray(observation.actions) << "}";
  return out.str();
}

static std::string observationJson(
    const RuntimeObservation &runtime, const ElementObservation &root,
    const ElementObservation &button, const ElementObservation &label,
    const ActionObservation &action, const TreeSnapshot &before,
    const TreeSnapshot &after, const NotificationObservation &notification) {
  std::ostringstream out;
  out << "{\"runtime\":{\"macosVersion\":" << jsonQuote(runtime.macosVersion)
      << ",\"macosVersionString\":"
      << jsonQuote(runtime.macosVersionString) << ",\"appKit\":{\"available\":"
      << jsonBool(runtime.appKitAvailable) << ",\"bundleIdentifier\":"
      << jsonQuote(runtime.appKitBundleIdentifier) << ",\"bundleVersion\":"
      << jsonQuote(runtime.appKitBundleVersion) << ",\"shortVersion\":"
      << jsonQuote(runtime.appKitShortVersion)
      << ",\"nsAccessibilityElementClassAvailable\":"
      << jsonBool(runtime.nsAccessibilityElementClassAvailable)
      << ",\"nsApplicationClassAvailable\":"
      << jsonBool(runtime.nsApplicationClassAvailable) << "}},"
      << "\"elements\":{\"root\":" << elementJson(root)
      << ",\"button\":" << elementJson(button)
      << ",\"label\":" << elementJson(label) << "},"
      << "\"actionRoundTrip\":{\"invokedVia\":"
      << jsonQuote("accessibilityPerformAction:AXPress")
      << ",\"invokedActionName\":" << jsonQuote("AXPress")
      << ",\"invoked\":" << jsonBool(action.invoked)
      << ",\"queueBeforeCount\":" << action.queueBeforeCount
      << ",\"queueAfterCount\":" << action.queueAfterCount
      << ",\"queueDeltaCount\":" << action.queueDeltaCount
      << ",\"treeUnchanged\":" << jsonBool(action.treeUnchanged)
      << ",\"queuedRecord\":{\"revision\":" << action.queuedRevision
      << ",\"nodeId\":" << jsonQuote(action.queuedNodeId)
      << ",\"actionCode\":" << action.queuedActionCode
      << ",\"actionName\":" << jsonQuote(action.queuedActionName)
      << ",\"hasValue\":" << jsonBool(action.queuedHasValue)
      << ",\"value\":null}},"
      << "\"portableTree\":{\"revisionBefore\":" << before.revision
      << ",\"revisionAfter\":" << after.revision
      << ",\"nodeCountBefore\":" << before.count
      << ",\"nodeCountAfter\":" << after.count
      << ",\"before\":" << treeArrayJson(before.nodes)
      << ",\"after\":" << treeArrayJson(after.nodes) << "},"
      << "\"notificationPosting\":{\"attempted\":"
      << jsonBool(notification.attempted)
      << ",\"nsApplicationAvailable\":"
      << jsonBool(notification.nsApplicationAvailable)
      << ",\"keyWindowAvailable\":"
      << jsonBool(notification.keyWindowAvailable)
      << ",\"announcementPosted\":"
      << jsonBool(notification.announcementPosted)
      << ",\"focusNotificationPosted\":"
      << jsonBool(notification.focusNotificationPosted)
      << ",\"deliveryObserved\":" << jsonBool(notification.deliveryObserved)
      << ",\"boundary\":" << jsonQuote(notification.boundary)
      << ",\"reason\":" << jsonQuote(notification.reason) << "}}";
  return out.str();
}

static NotificationObservation exerciseNotifications(uint64_t bridgeHandle,
                                                     MouiA11yEngine *engine) {
  (void)engine;
  NotificationObservation result;
  result.deliveryObserved = false;
  result.boundary = kNotificationBoundary;
  result.reason =
      "NSApplication shared instance was unavailable; announcement and focus "
      "notifications were not posted";
  NSApplication *app = nil;
  NSWindow *window = nil;
  std::string setupException;
  @try {
    app = [NSApplication sharedApplication];
    if (app != nil) {
      result.attempted = true;
      result.nsApplicationAvailable = true;
      [app setActivationPolicy:NSApplicationActivationPolicyAccessory];
      window = [[NSWindow alloc]
          initWithContentRect:NSMakeRect(0, 0, 320, 240)
                    styleMask:(NSWindowStyleMaskTitled |
                               NSWindowStyleMaskClosable)
                      backing:NSBackingStoreBuffered
                        defer:NO];
      window.releasedWhenClosed = NO;
      [app activateIgnoringOtherApps:YES];
      [window makeKeyAndOrderFront:nil];
      [[NSRunLoop currentRunLoop]
          runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.05]];
      result.keyWindowAvailable = app.keyWindow != nil;
    }
  } @catch (NSException *exception) {
    setupException =
        "NSApplication/window setup raised exception: " +
        toUtf8(exception.reason);
  }
  if (!result.nsApplicationAvailable) {
    if (!setupException.empty()) {
      result.reason += "; " + setupException;
    }
    result.reason += "; " + std::string(kBoundaryReason);
    return result;
  }
  const char *announcementMessage = "Status updated";
  std::string announceException;
  int32_t announceCode = MOUI_A11Y_HOST_REJECTED;
  @try {
    announceCode = moui_macos_a11y_native_announce(
        bridgeHandle, reinterpret_cast<const uint8_t *>("status"), 6, 1,
        reinterpret_cast<const uint8_t *>(announcementMessage),
        static_cast<int32_t>(strlen(announcementMessage)),
        MOUI_A11Y_PRIORITY_POLITE);
  } @catch (NSException *exception) {
    announceException =
        "announcement posting raised exception: " + toUtf8(exception.reason);
  }
  result.announcementPosted = announceCode == MOUI_A11Y_OK;
  std::string reasons =
      result.announcementPosted
          ? "announcement notification posted through NSApplication"
          : "announcement notification posting rejected: " +
                bridgeReason(bridgeHandle);
  if (result.keyWindowAvailable) {
    int32_t focusCode = MOUI_A11Y_HOST_REJECTED;
    std::string focusException;
    @try {
      focusCode = moui_macos_a11y_native_focus(
          bridgeHandle, 1, reinterpret_cast<const uint8_t *>("status"), 6);
    } @catch (NSException *exception) {
      focusException =
          "focus notification posting raised exception: " +
          toUtf8(exception.reason);
    }
    result.focusNotificationPosted = focusCode == MOUI_A11Y_OK;
    reasons +=
        result.focusNotificationPosted
            ? "; focus notification posted on the retained label element"
            : "; focus notification posting rejected: " +
                  bridgeReason(bridgeHandle);
    if (!focusException.empty()) {
      reasons += "; " + focusException;
    }
  } else {
    reasons +=
        "; focus notification not posted because NSApplication has no key "
        "window";
  }
  if (!announceException.empty()) {
    reasons += "; " + announceException;
  }
  if (!setupException.empty()) {
    reasons += "; " + setupException;
  }
  reasons += "; " + std::string(kBoundaryReason);
  result.reason = reasons;
  if (window != nil) {
    [window close];
  }
  return result;
}

static ProbeResult runProbe() {
  Class elementClass = NSClassFromString(@"NSAccessibilityElement");
  if (elementClass == Nil) {
    return makeSkipped(
        "appkit-class",
        "SKIP: NSAccessibilityElement class is unavailable in the host AppKit "
        "runtime");
  }
  Class applicationClass = NSClassFromString(@"NSApplication");
  if (applicationClass == Nil) {
    return makeSkipped(
        "appkit-class",
        "SKIP: NSApplication class is unavailable in the host AppKit runtime");
  }

  RuntimeObservation runtime;
  runtime.nsAccessibilityElementClassAvailable = true;
  runtime.nsApplicationClassAvailable = true;
  NSProcessInfo *processInfo = [NSProcessInfo processInfo];
  NSOperatingSystemVersion operatingSystem = processInfo.operatingSystemVersion;
  runtime.macosVersion =
      std::to_string(static_cast<long long>(operatingSystem.majorVersion)) +
      "." + std::to_string(static_cast<long long>(operatingSystem.minorVersion)) +
      "." + std::to_string(static_cast<long long>(operatingSystem.patchVersion));
  runtime.macosVersionString =
      toUtf8(processInfo.operatingSystemVersionString);
  NSBundle *appKitBundle = [NSBundle bundleForClass:elementClass];
  runtime.appKitAvailable = appKitBundle != nil;
  runtime.appKitBundleIdentifier =
      appKitBundle == nil ? "" : toUtf8(appKitBundle.bundleIdentifier);
  NSDictionary *info =
      appKitBundle == nil ? nil : appKitBundle.infoDictionary;
  runtime.appKitBundleVersion =
      infoString(info, @"CFBundleVersion");
  runtime.appKitShortVersion =
      infoString(info, @"CFBundleShortVersionString");
  if (runtime.appKitShortVersion.empty()) {
    runtime.appKitShortVersion = runtime.appKitBundleVersion;
  }
  if (runtime.macosVersionString.empty() ||
      runtime.appKitBundleIdentifier.empty() ||
      runtime.appKitBundleVersion.empty() ||
      runtime.appKitShortVersion.empty()) {
    return makeFailed(
        "appkit-identity",
        "AppKit runtime identity is incomplete: versionString=" +
            jsonQuote(runtime.macosVersionString) + ", bundleIdentifier=" +
            jsonQuote(runtime.appKitBundleIdentifier) + ", bundleVersion=" +
            jsonQuote(runtime.appKitBundleVersion) + ", shortVersion=" +
            jsonQuote(runtime.appKitShortVersion));
  }

  MouiA11yEngine *engine =
      moui_a11y_core_create(MOUI_A11Y_PLATFORM_MACOS);
  if (engine == NULL) {
    return makeFailed("engine", "shared macOS accessibility engine creation "
                                "failed");
  }
  int32_t status = moui_a11y_core_publish_begin(engine, 1, 3);
  const int32_t pressFocusMask =
      (1 << MOUI_A11Y_ACTION_PRESS) | (1 << MOUI_A11Y_ACTION_FOCUS);
  const int32_t focusMask = (1 << MOUI_A11Y_ACTION_FOCUS);
  if (status == MOUI_A11Y_OK) {
    status = addNode(engine, "window", MOUI_A11Y_ROLE_DIALOG,
                     "MoUI Sun AX Probe", "", 0, 0, 320, 240,
                     MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                     MOUI_A11Y_LIVE_OFF, 0, -1);
  }
  if (status == MOUI_A11Y_OK) {
    status = addNode(engine, "save", MOUI_A11Y_ROLE_BUTTON, "Save",
                     "Save changes", 10, 10, 80, 30,
                     MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                     MOUI_A11Y_LIVE_OFF, pressFocusMask, 0);
  }
  if (status == MOUI_A11Y_OK) {
    status = addNode(engine, "status", MOUI_A11Y_ROLE_STATIC_TEXT, "Status",
                     "", 10, 50, 180, 24,
                     MOUI_A11Y_STATE_ENABLED | MOUI_A11Y_STATE_VISIBLE,
                     MOUI_A11Y_LIVE_POLITE, focusMask, 0);
  }
  if (status == MOUI_A11Y_OK) {
    status = moui_a11y_core_publish_commit(engine);
  }
  if (status != MOUI_A11Y_OK ||
      moui_a11y_core_live_revision(engine) != 1 ||
      moui_a11y_core_live_node_count(engine) != 3) {
    std::string reason =
        "published snapshot was rejected: status=" + std::to_string(status) +
        ", reason=" + engineReason(engine) + ", revision=" +
        std::to_string(moui_a11y_core_live_revision(engine)) + ", nodes=" +
        std::to_string(moui_a11y_core_live_node_count(engine));
    return failWithCleanup("publish", reason, engine, 0);
  }

  uint64_t engineHandle =
      static_cast<uint64_t>(reinterpret_cast<uintptr_t>(engine));
  uint64_t bridgeHandle = moui_macos_a11y_native_create(engineHandle);
  if (bridgeHandle == 0) {
    return failWithCleanup("bridge-create",
                           "native macOS NSAccessibility bridge creation failed",
                           engine, 0);
  }
  int32_t publishStatus = moui_macos_a11y_native_publish(bridgeHandle);
  if (publishStatus != MOUI_A11Y_OK) {
    std::string reason =
        "native NSAccessibility snapshot publish was rejected: status=" +
        std::to_string(publishStatus) + ", reason=" + bridgeReason(bridgeHandle);
    return failWithCleanup("bridge-publish", reason, engine, bridgeHandle);
  }

  uint64_t rootHandle = retainedElementHandle(bridgeHandle, "window");
  uint64_t buttonHandle = retainedElementHandle(bridgeHandle, "save");
  uint64_t labelHandle = retainedElementHandle(bridgeHandle, "status");
  ElementObservation rootObservation;
  ElementObservation buttonObservation;
  ElementObservation labelObservation;
  std::string error;
  if (!queryElement("root window", rootHandle, elementClass, {"save", "status"},
                    {buttonHandle, labelHandle}, rootObservation, error) ||
      !queryElement("button save", buttonHandle, elementClass, {}, {},
                    buttonObservation, error) ||
      !queryElement("label status", labelHandle, elementClass, {}, {},
                    labelObservation, error)) {
    return failWithCleanup("attribute-query", error, engine, bridgeHandle);
  }

  const FrameObservation rootFrame{0, 0, 320, 240};
  const FrameObservation buttonFrame{10, 10, 80, 30};
  const FrameObservation labelFrame{10, 50, 180, 24};
  if (!requireString("root window", "AXRole", rootObservation.role, "AXWindow",
                     error) ||
      !requireString("root window", "AXLabel", rootObservation.label,
                     "MoUI Sun AX Probe", error) ||
      !requireString("root window", "AXDescription",
                     rootObservation.description, "", error) ||
      !requireFrame("root window", rootObservation.frame, rootFrame, error) ||
      !requireBool("root window", "AXEnabled", rootObservation.enabled, true,
                   error) ||
      !requireBool("root window", "childrenObjectIdentity",
                   rootObservation.childrenObjectIdentity, true, error) ||
      !requireActions("root window", rootObservation.actions, {}, error) ||
      !requireString("button save", "AXRole", buttonObservation.role,
                     "AXButton", error) ||
      !requireString("button save", "AXLabel", buttonObservation.label, "Save",
                     error) ||
      !requireString("button save", "AXDescription",
                     buttonObservation.description, "Save changes", error) ||
      !requireFrame("button save", buttonObservation.frame, buttonFrame,
                    error) ||
      !requireBool("button save", "AXEnabled", buttonObservation.enabled, true,
                   error) ||
      !requireBool("button save", "childrenObjectIdentity",
                   buttonObservation.childrenObjectIdentity, true, error) ||
      !requireActions("button save", buttonObservation.actions,
                      {"AXPress", "AXFocus"}, error) ||
      !requireString("label status", "AXRole", labelObservation.role,
                     "AXStaticText", error) ||
      !requireString("label status", "AXLabel", labelObservation.label,
                     "Status", error) ||
      !requireString("label status", "AXDescription",
                     labelObservation.description, "", error) ||
      !requireFrame("label status", labelObservation.frame, labelFrame,
                    error) ||
      !requireBool("label status", "AXEnabled", labelObservation.enabled, true,
                   error) ||
      !requireBool("label status", "childrenObjectIdentity",
                   labelObservation.childrenObjectIdentity, true, error) ||
      !requireActions("label status", labelObservation.actions, {"AXFocus"},
                      error)) {
    return failWithCleanup("attribute-query", error, engine, bridgeHandle);
  }

  TreeSnapshot before = snapshotTree(engine);
  ActionObservation actionObservation;
  actionObservation.invoked = true;
  actionObservation.queueBeforeCount =
      moui_a11y_core_action_request_count(engine);
  if (actionObservation.queueBeforeCount != 0) {
    std::string reason =
        "action queue was not empty before AXPress invocation: count=" +
        std::to_string(actionObservation.queueBeforeCount);
    return failWithCleanup("action-queue", reason, engine, bridgeHandle);
  }
  id<MouiProbeAccessibilityElement> buttonElement =
      (id<MouiProbeAccessibilityElement>)elementObject(buttonHandle);
  [buttonElement accessibilityPerformAction:@"AXPress"];
  actionObservation.queueAfterCount =
      moui_a11y_core_action_request_count(engine);
  actionObservation.queueDeltaCount =
      actionObservation.queueAfterCount - actionObservation.queueBeforeCount;
  TreeSnapshot after = snapshotTree(engine);
  actionObservation.treeUnchanged = snapshotsEqual(before, after);
  if (actionObservation.queueDeltaCount != 1 ||
      actionObservation.queueAfterCount != 1) {
    std::string reason =
        "AXPress action did not produce a single engine action queue record: "
        "before=" +
        std::to_string(actionObservation.queueBeforeCount) + ", after=" +
        std::to_string(actionObservation.queueAfterCount);
    return failWithCleanup("action", reason, engine, bridgeHandle);
  }
  int32_t queuedRevision = 0;
  const uint8_t *queuedNodeId = NULL;
  int32_t queuedNodeIdLen = 0;
  int32_t queuedActionCode = -1;
  const uint8_t *queuedValue = NULL;
  int32_t queuedValueLen = 0;
  int32_t queuedHasValue = 0;
  if (moui_a11y_core_action_request_at(
          engine, 0, &queuedRevision, &queuedNodeId, &queuedNodeIdLen,
          &queuedActionCode, &queuedValue, &queuedValueLen,
          &queuedHasValue) != 1) {
    return failWithCleanup("action-queue",
                           "engine action queue record could not be read",
                           engine, bridgeHandle);
  }
  actionObservation.queuedRevision = queuedRevision;
  if (queuedNodeId == NULL && queuedNodeIdLen > 0) {
    return failWithCleanup("action-queue",
                           "engine action queue record has a null node id",
                           engine, bridgeHandle);
  }
  actionObservation.queuedNodeId =
      queuedNodeId == NULL
          ? ""
          : std::string(reinterpret_cast<const char *>(queuedNodeId),
                        static_cast<size_t>(queuedNodeIdLen));
  actionObservation.queuedActionCode = queuedActionCode;
  actionObservation.queuedActionName =
      queuedActionCode >= 0 && queuedActionCode < MOUI_A11Y_ACTION_COUNT
          ? moui_a11y_core_action_label(queuedActionCode)
          : "";
  actionObservation.queuedHasValue = queuedHasValue != 0;
  if (queuedRevision != 1 || actionObservation.queuedNodeId != "save" ||
      queuedActionCode != MOUI_A11Y_ACTION_PRESS ||
      actionObservation.queuedActionName != "press" ||
      queuedHasValue != 0 || queuedValueLen != 0) {
    std::string reason =
        "queued AXPress action record does not match the button: revision=" +
        std::to_string(queuedRevision) + ", nodeId=" +
        jsonQuote(actionObservation.queuedNodeId) + ", actionCode=" +
        std::to_string(queuedActionCode) + ", actionName=" +
        jsonQuote(actionObservation.queuedActionName) + ", hasValue=" +
        std::to_string(queuedHasValue);
    return failWithCleanup("action-queue", reason, engine, bridgeHandle);
  }
  if (!actionObservation.treeUnchanged ||
      before.revision != after.revision || before.count != after.count) {
    std::string reason =
        "portable tree changed during AXPress action: revision " +
        std::to_string(before.revision) + " -> " +
        std::to_string(after.revision) + ", node count " +
        std::to_string(before.count) + " -> " + std::to_string(after.count);
    return failWithCleanup("tree-unchanged", reason, engine, bridgeHandle);
  }

  NotificationObservation notification =
      exerciseNotifications(bridgeHandle, engine);
  std::string observation = observationJson(
      runtime, rootObservation, buttonObservation, labelObservation,
      actionObservation, before, after, notification);
  moui_macos_a11y_native_dispose(bridgeHandle);
  moui_a11y_core_dispose(engine);
  return {
      "passed", "", 
      "retained NSAccessibilityElement attributes queried through AXRole, "
      "AXLabel, AXDescription, AXFrame, AXChildren, AXEnabled, and AXActions; "
      "accessibilityPerformAction:AXPress queued the press action for save; "
      "portable tree unchanged; no external inspector, screen-reader, or "
      "physical-desktop observation claimed",
      observation};
}

static void writeRawReport(const ProbeResult &result) {
  int probeCode = result.status == "passed"  ? 1
                  : result.status == "skipped" ? 2
                                                : 3;
  std::cout << "{\"schemaVersion\":1,\"kind\":" << jsonQuote(kRawReportKind)
            << ",\"probeCode\":" << probeCode << ",\"status\":"
            << jsonQuote(result.status) << ",\"stage\":";
  if (result.stage.empty()) {
    std::cout << "null";
  } else {
    std::cout << jsonQuote(result.stage);
  }
  std::cout << ",\"reason\":" << jsonQuote(result.reason)
            << ",\"observation\":";
  if (result.observation.empty()) {
    std::cout << "null";
  } else {
    std::cout << result.observation;
  }
  std::cout << "}\n";
}

int main(void) {
  ProbeResult result = runProbe();
  writeRawReport(result);
  return result.status == "failed" ? 1 : 0;
}
