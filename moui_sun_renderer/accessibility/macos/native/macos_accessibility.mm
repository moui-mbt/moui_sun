// macOS NSAccessibility host shim.
//
// Compiled by the module prebuild hook on macOS against AppKit/Foundation.
// This bounded NSAccessibilityElement-style bridge maps the 16 engine roles,
// canonical states, bounds, labels/values, children, focus requests and AX
// action names, and surfaces platform actions back into the shared engine
// queue without mutating the portable tree. It does not claim an inspector or
// screen-reader observation.

#import <AppKit/AppKit.h>
#import <Foundation/Foundation.h>

#include "../../host_engine/native/accessibility_engine.h"

#include <stdint.h>
#include <string.h>

@class MouiMacAccessibilityBridge;
@class MouiMacAccessibilityElement;

static NSString *moui_mac_string_from_bytes(const uint8_t *bytes, int32_t length) {
  if (bytes == NULL || length <= 0) {
    return @"";
  }
  NSString *value = [[NSString alloc] initWithBytes:(const void *)bytes
                                             length:(NSUInteger)length
                                           encoding:NSUTF8StringEncoding];
  return value == nil ? @"" : value;
}

static NSString *moui_mac_action_name(int32_t action) {
  switch (action) {
    case MOUI_A11Y_ACTION_PRESS:
      return @"AXPress";
    case MOUI_A11Y_ACTION_FOCUS:
      return @"AXFocus";
    case MOUI_A11Y_ACTION_TOGGLE:
      return @"AXToggle";
    case MOUI_A11Y_ACTION_SET_VALUE:
      return @"AXSetValue";
    case MOUI_A11Y_ACTION_INCREMENT:
      return @"AXIncrement";
    case MOUI_A11Y_ACTION_DECREMENT:
      return @"AXDecrement";
    case MOUI_A11Y_ACTION_SCROLL:
      return @"AXScroll";
    case MOUI_A11Y_ACTION_SHOW_MENU:
      return @"AXShowMenu";
    case MOUI_A11Y_ACTION_DISMISS:
      return @"AXDismiss";
    default:
      return @"";
  }
}

static int32_t moui_mac_action_code(NSString *name) {
  if ([name isEqualToString:@"AXPress"]) {
    return MOUI_A11Y_ACTION_PRESS;
  }
  if ([name isEqualToString:@"AXFocus"]) {
    return MOUI_A11Y_ACTION_FOCUS;
  }
  if ([name isEqualToString:@"AXToggle"]) {
    return MOUI_A11Y_ACTION_TOGGLE;
  }
  if ([name isEqualToString:@"AXSetValue"]) {
    return MOUI_A11Y_ACTION_SET_VALUE;
  }
  if ([name isEqualToString:@"AXIncrement"]) {
    return MOUI_A11Y_ACTION_INCREMENT;
  }
  if ([name isEqualToString:@"AXDecrement"]) {
    return MOUI_A11Y_ACTION_DECREMENT;
  }
  if ([name isEqualToString:@"AXScroll"]) {
    return MOUI_A11Y_ACTION_SCROLL;
  }
  if ([name isEqualToString:@"AXShowMenu"]) {
    return MOUI_A11Y_ACTION_SHOW_MENU;
  }
  if ([name isEqualToString:@"AXDismiss"]) {
    return MOUI_A11Y_ACTION_DISMISS;
  }
  return -1;
}

static void moui_mac_write_nsreason(uint8_t *out, int32_t out_bytes,
                                    NSString *reason) {
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  const char *utf8 = reason == nil ? "" : [reason UTF8String];
  if (utf8 == NULL) {
    utf8 = "";
  }
  size_t length = strlen(utf8);
  if ((int32_t)length > out_bytes - 1) {
    length = (size_t)(out_bytes - 1);
  }
  memcpy(out, utf8, length);
  out[length] = 0;
}

static void moui_mac_write_cstr(uint8_t *out, int32_t out_bytes,
                                const char *message) {
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  size_t length = strlen(message);
  if ((int32_t)length > out_bytes - 1) {
    length = (size_t)(out_bytes - 1);
  }
  memcpy(out, message, length);
  out[length] = 0;
}

@interface MouiMacAccessibilityBridge : NSObject {
 @public
  MouiA11yEngine *engine;
  NSString *focusedNodeId;
  NSString *lastReason;
  NSMutableDictionary<NSString *, MouiMacAccessibilityElement *> *elements;
}
- (instancetype)initWithEngine:(MouiA11yEngine *)engineHandle;
- (void)recordReason:(NSString *)reason;
- (BOOL)publishSnapshot;
- (BOOL)announceMessage:(NSString *)message
                 nodeId:(NSString *)nodeId
               priority:(int32_t)priority;
- (BOOL)requestFocusForNodeId:(NSString *)nodeId revision:(int32_t)revision;
- (const MouiA11yNodeView *)nodeForNodeId:(NSString *)nodeId;
- (NSString *)stringForNodeIndex:(int32_t)nodeIndex;
- (MouiMacAccessibilityElement *)elementForNodeIndex:(int32_t)nodeIndex;
- (BOOL)performActionCode:(int32_t)actionCode
                     value:(NSString *)value
              elementNodeId:(NSString *)nodeId;
@end

@interface MouiMacAccessibilityElement : NSAccessibilityElement
@property(nonatomic, weak) MouiMacAccessibilityBridge *bridge;
@property(nonatomic, copy) NSString *nodeId;
@property(nonatomic, copy) NSString *roleName;
@property(nonatomic, copy) NSString *subroleName;
- (BOOL)isAccessibilityElement;
- (NSArray<NSString *> *)accessibilityAttributeNames;
- (id)accessibilityAttributeValue:(NSString *)attribute;
- (BOOL)accessibilityIsAttributeSettable:(NSString *)attribute;
- (void)accessibilitySetValue:(id)value forAttribute:(NSString *)attribute;
- (NSArray<NSString *> *)accessibilityActionNames;
- (NSString *)accessibilityActionDescription:(NSString *)action;
- (void)accessibilityPerformAction:(NSString *)action;
- (BOOL)accessibilityPerformPress;
@end

@implementation MouiMacAccessibilityBridge

- (instancetype)initWithEngine:(MouiA11yEngine *)engineHandle {
  self = [super init];
  if (self == nil) {
    return nil;
  }
  engine = engineHandle;
  focusedNodeId = nil;
  lastReason = @"bridge ready; no screen-reader or inspector observation performed";
  elements = [[NSMutableDictionary alloc] init];
  return self;
}

- (void)recordReason:(NSString *)reason {
  lastReason = reason == nil ? @"unspecified bridge rejection" : [reason copy];
}

- (const MouiA11yNodeView *)nodeForNodeId:(NSString *)nodeId {
  if (engine == NULL || nodeId == nil) {
    return NULL;
  }
  NSData *data = [nodeId dataUsingEncoding:NSUTF8StringEncoding];
  if (data == nil || data.length == 0 || data.length > MOUI_A11Y_MAX_ID_BYTES) {
    return NULL;
  }
  int32_t index = moui_a11y_core_lookup_node(
      engine, (const uint8_t *)data.bytes, (int32_t)data.length);
  return moui_a11y_core_live_node(engine, index);
}

- (NSString *)stringForNodeIndex:(int32_t)nodeIndex {
  const MouiA11yNodeView *node = moui_a11y_core_live_node(engine, nodeIndex);
  if (node == NULL) {
    return nil;
  }
  return moui_mac_string_from_bytes(node->id, node->id_len);
}

- (MouiMacAccessibilityElement *)elementForNodeIndex:(int32_t)nodeIndex {
  NSString *key = [self stringForNodeIndex:nodeIndex];
  if (key == nil || elements == nil) {
    return nil;
  }
  return elements[key];
}

- (BOOL)publishSnapshot {
  if (engine == NULL) {
    [self recordReason:@"shared host engine handle is null"];
    return NO;
  }
  int32_t count = moui_a11y_core_live_node_count(engine);
  if (count <= 0 || count > MOUI_A11Y_MAX_NODES) {
    [self recordReason:@"published tree has no bounded live nodes"];
    return NO;
  }
  NSMutableSet<NSString *> *liveIds = [NSMutableSet set];
  for (int32_t index = 0; index < count; index++) {
    const MouiA11yNodeView *node = moui_a11y_core_live_node(engine, index);
    if (node == NULL) {
      continue;
    }
    NSString *key = moui_mac_string_from_bytes(node->id, node->id_len);
    [liveIds addObject:key];
    MouiMacAccessibilityElement *element = elements[key];
    if (element == nil) {
      element = [[MouiMacAccessibilityElement alloc] init];
      element.bridge = self;
      element.nodeId = key;
      const char *roleName = moui_a11y_core_macos_role(node->role);
      element.roleName = moui_mac_string_from_bytes(
          (const uint8_t *)roleName, (int32_t)strlen(roleName));
      element.subroleName = node->role == MOUI_A11Y_ROLE_DIALOG
                                ? @"AXDialog"
                                : nil;
      elements[key] = element;
    }
  }
  NSArray<NSString *> *keys = [elements allKeys];
  for (NSString *key in keys) {
    if (![liveIds containsObject:key]) {
      [elements removeObjectForKey:key];
    }
  }
  [self recordReason:@"native NSAccessibility element snapshot published; "
                    "retained ids map to NSAccessibilityElement objects"];
  return YES;
}

- (BOOL)announceMessage:(NSString *)message
                 nodeId:(NSString *)nodeId
               priority:(int32_t)priority {
  if (engine == NULL) {
    [self recordReason:@"shared host engine handle is null"];
    return NO;
  }
  if (nodeId != nil && [self nodeForNodeId:nodeId] == NULL) {
    [self recordReason:@"announcement node id is not in the live engine tree"];
    return NO;
  }
  NSApplication *app = NSApp;
  if (app == nil) {
    [self recordReason:@"no NSApplication instance is available to receive "
                      "an NSAccessibility announcement notification"];
    return NO;
  }
  NSNumber *priorityValue = priority == MOUI_A11Y_PRIORITY_ASSERTIVE
                                ? @((NSInteger)NSAccessibilityPriorityHigh)
                                : @((NSInteger)NSAccessibilityPriorityMedium);
  NSDictionary *userInfo = @{
    NSAccessibilityAnnouncementKey : message == nil ? @"" : message,
    NSAccessibilityPriorityKey : priorityValue,
  };
  NSAccessibilityPostNotificationWithUserInfo(
      app, NSAccessibilityAnnouncementRequestedNotification, userInfo);
  [self recordReason:@"announcement notification posted through NSAccessibility; "
                    "no screen-reader delivery observation is claimed"];
  return YES;
}

- (BOOL)requestFocusForNodeId:(NSString *)nodeId revision:(int32_t)revision {
  if (engine == NULL) {
    [self recordReason:@"shared host engine handle is null"];
    return NO;
  }
  if (revision != moui_a11y_core_live_revision(engine)) {
    [self recordReason:@"focus request revision is stale at native bridge"];
    return NO;
  }
  const MouiA11yNodeView *node = [self nodeForNodeId:nodeId];
  if (node == NULL) {
    [self recordReason:@"focus node id is not in the live engine tree"];
    return NO;
  }
  NSApplication *app = NSApp;
  if (app == nil) {
    [self recordReason:@"no NSApplication instance is available to receive "
                      "an NSAccessibility focus notification"];
    return NO;
  }
  if (app.keyWindow == nil) {
    [self recordReason:@"no NSApplication key window is attached for a focus "
                      "request"];
    return NO;
  }
  int32_t nodeIndex = moui_a11y_core_lookup_node(
      engine, (const uint8_t *)[[nodeId dataUsingEncoding:NSUTF8StringEncoding]
          bytes],
      (int32_t)[[nodeId dataUsingEncoding:NSUTF8StringEncoding] length]);
  MouiMacAccessibilityElement *element = [self elementForNodeIndex:nodeIndex];
  if (element == nil) {
    [self recordReason:@"focus node has no retained NSAccessibilityElement"];
    return NO;
  }
  focusedNodeId = [nodeId copy];
  NSAccessibilityPostNotification(
      element, NSAccessibilityFocusedUIElementChangedNotification);
  [self recordReason:@"focus request posted as an NSAccessibility focused-element "
                    "notification; OS keyboard focus and inspector observation "
                    "are not certified"];
  return YES;
}

- (BOOL)performActionCode:(int32_t)actionCode
                     value:(NSString *)value
              elementNodeId:(NSString *)nodeId {
  if (engine == NULL) {
    [self recordReason:@"shared host engine handle is null"];
    return NO;
  }
  NSData *idData = [nodeId dataUsingEncoding:NSUTF8StringEncoding];
  if (idData == nil || idData.length == 0) {
    [self recordReason:@"platform action node id is empty or invalid UTF-8"];
    return NO;
  }
  NSData *valueData = nil;
  if (value != nil) {
    valueData = [value dataUsingEncoding:NSUTF8StringEncoding];
  }
  int32_t revision = moui_a11y_core_live_revision(engine);
  int32_t status = moui_a11y_core_enqueue_action(
      engine, revision, (const uint8_t *)idData.bytes, (int32_t)idData.length,
      actionCode, valueData == nil ? NULL
                                   : (const uint8_t *)valueData.bytes,
      valueData == nil ? 0 : (int32_t)valueData.length, valueData == nil ? 0 : 1);
  if (status != MOUI_A11Y_OK) {
    NSString *reason = moui_mac_string_from_bytes(
        (const uint8_t *)moui_a11y_core_reason(engine),
        (int32_t)strlen(moui_a11y_core_reason(engine)));
    [self recordReason:reason];
    return NO;
  }
  [self recordReason:@"platform action queued in the shared engine; portable "
                    "tree unchanged"];
  return YES;
}

@end

@implementation MouiMacAccessibilityElement

- (BOOL)isAccessibilityElement {
  return YES;
}

- (NSArray<NSString *> *)accessibilityAttributeNames {
  return @[
    @"AXRole", @"AXSubrole", @"AXRoleDescription", @"AXTitle",
    @"AXLabel",
    @"AXDescription", @"AXHelp", @"AXValue", @"AXFrame", @"AXParent",
    @"AXChildren", @"AXEnabled", @"AXFocused", @"AXSelected", @"AXExpanded",
    @"AXBusy", @"AXActions"
  ];
}

- (id)accessibilityAttributeValue:(NSString *)attribute {
  MouiMacAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return nil;
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  if (node == NULL) {
    return nil;
  }
  if ([attribute isEqualToString:@"AXRole"]) {
    return self.roleName;
  }
  if ([attribute isEqualToString:@"AXSubrole"]) {
    return self.subroleName;
  }
  if ([attribute isEqualToString:@"AXRoleDescription"]) {
    const char *label = moui_a11y_core_role_label(node->role);
    return moui_mac_string_from_bytes((const uint8_t *)label,
                                      (int32_t)strlen(label));
  }
  if ([attribute isEqualToString:@"AXTitle"] ||
      [attribute isEqualToString:@"AXLabel"]) {
    return moui_mac_string_from_bytes(node->label, node->label_len);
  }
  if ([attribute isEqualToString:@"AXDescription"] ||
      [attribute isEqualToString:@"AXHelp"]) {
    return moui_mac_string_from_bytes(node->description,
                                      node->description_len);
  }
  if ([attribute isEqualToString:@"AXValue"]) {
    if (node->checked != MOUI_A11Y_TRISTATE_NONE) {
      return @(node->checked == MOUI_A11Y_TRISTATE_TRUE);
    }
    if (node->expanded != MOUI_A11Y_TRISTATE_NONE) {
      return @(node->expanded == MOUI_A11Y_TRISTATE_TRUE);
    }
    if (node->value_len > 0) {
      return moui_mac_string_from_bytes(node->value, node->value_len);
    }
    return nil;
  }
  if ([attribute isEqualToString:@"AXFrame"]) {
    NSRect frame = NSMakeRect((CGFloat)node->x, (CGFloat)node->y,
                              (CGFloat)node->width, (CGFloat)node->height);
    return [NSValue valueWithRect:frame];
  }
  if ([attribute isEqualToString:@"AXParent"]) {
    return [bridge elementForNodeIndex:node->parent_index];
  }
  if ([attribute isEqualToString:@"AXChildren"]) {
    NSMutableArray *children = [NSMutableArray array];
    for (int32_t slot = 0; slot < node->child_count; slot++) {
      MouiMacAccessibilityElement *child =
          [bridge elementForNodeIndex:node->child_indices[slot]];
      if (child != nil) {
        [children addObject:child];
      }
    }
    return [children copy];
  }
  if ([attribute isEqualToString:@"AXEnabled"]) {
    return @((node->state_flags & MOUI_A11Y_STATE_ENABLED) != 0);
  }
  if ([attribute isEqualToString:@"AXFocused"]) {
    if (bridge->focusedNodeId != nil &&
        [bridge->focusedNodeId isEqualToString:self.nodeId]) {
      return @YES;
    }
    return @((node->state_flags & MOUI_A11Y_STATE_FOCUSED) != 0);
  }
  if ([attribute isEqualToString:@"AXSelected"]) {
    return @((node->state_flags & MOUI_A11Y_STATE_SELECTED) != 0);
  }
  if ([attribute isEqualToString:@"AXExpanded"]) {
    if (node->expanded == MOUI_A11Y_TRISTATE_NONE) {
      return nil;
    }
    return @(node->expanded == MOUI_A11Y_TRISTATE_TRUE);
  }
  if ([attribute isEqualToString:@"AXBusy"]) {
    return @((node->state_flags & MOUI_A11Y_STATE_BUSY) != 0);
  }
  if ([attribute isEqualToString:@"AXActions"]) {
    return [self accessibilityActionNames];
  }
  return nil;
}

- (BOOL)accessibilityIsAttributeSettable:(NSString *)attribute {
  MouiMacAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil || ![attribute isEqualToString:@"AXValue"]) {
    return NO;
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  return node != NULL &&
         (node->action_mask & (1 << MOUI_A11Y_ACTION_SET_VALUE)) != 0;
}

- (void)accessibilitySetValue:(id)value forAttribute:(NSString *)attribute {
  MouiMacAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return;
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  if (node == NULL || ![attribute isEqualToString:@"AXValue"] ||
      (node->action_mask & (1 << MOUI_A11Y_ACTION_SET_VALUE)) == 0) {
    [bridge recordReason:@"AXValue is not settable for this node"];
    return;
  }
  NSString *text = nil;
  if ([value isKindOfClass:[NSString class]]) {
    text = (NSString *)value;
  } else if ([value isKindOfClass:[NSNumber class]]) {
    text = [(NSNumber *)value stringValue];
  }
  if (text == nil) {
    bridge->lastReason = @"SetValue attribute value is not text";
    return;
  }
  [bridge performActionCode:MOUI_A11Y_ACTION_SET_VALUE
                     value:text
              elementNodeId:self.nodeId];
}

- (NSArray<NSString *> *)accessibilityActionNames {
  MouiMacAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return @[];
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  if (node == NULL) {
    return @[];
  }
  NSMutableArray<NSString *> *actions = [NSMutableArray array];
  for (int32_t action = 0; action < MOUI_A11Y_ACTION_COUNT; action++) {
    if ((node->action_mask & (1 << action)) != 0) {
      NSString *name = moui_mac_action_name(action);
      if (name.length > 0) {
        [actions addObject:name];
      }
    }
  }
  return [actions copy];
}

- (NSString *)accessibilityActionDescription:(NSString *)action {
  return action;
}

- (void)accessibilityPerformAction:(NSString *)action {
  MouiMacAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return;
  }
  int32_t code = moui_mac_action_code(action);
  if (code < 0) {
    [bridge recordReason:@"unknown NSAccessibility action name"];
    return;
  }
  [bridge performActionCode:code value:nil elementNodeId:self.nodeId];
}

- (BOOL)accessibilityPerformPress {
  MouiMacAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return NO;
  }
  return [bridge performActionCode:MOUI_A11Y_ACTION_PRESS
                             value:nil
                      elementNodeId:self.nodeId];
}

@end

static NSMutableDictionary<NSNumber *, MouiMacAccessibilityBridge *> *
moui_mac_bridge_registry(void) {
  static NSMutableDictionary<NSNumber *, MouiMacAccessibilityBridge *> *registry =
      nil;
  if (registry == nil) {
    registry = [[NSMutableDictionary alloc] init];
  }
  return registry;
}

extern "C" int32_t moui_macos_a11y_native_probe(uint8_t *out, int32_t out_bytes) {
  Class elementClass = NSClassFromString(@"NSAccessibilityElement");
  if (elementClass == Nil) {
    moui_mac_write_cstr(
        out, out_bytes,
        "runtime unavailable: NSAccessibilityElement class is not present");
    return 2;
  }
  moui_mac_write_cstr(
      out, out_bytes,
      "NSAccessibilityElement runtime class available; AppKit NSAccessibility "
      "shim compiled; no inspector or screen-reader observation performed");
  return 1;
}

extern "C" uint64_t moui_macos_a11y_native_create(uint64_t engine_handle) {
  MouiA11yEngine *engine = (MouiA11yEngine *)(uintptr_t)engine_handle;
  if (engine == NULL) {
    return 0;
  }
  MouiMacAccessibilityBridge *bridge =
      [[MouiMacAccessibilityBridge alloc] initWithEngine:engine];
  if (bridge == nil) {
    return 0;
  }
  uint64_t handle = (uint64_t)(uintptr_t)(__bridge void *)bridge;
  [moui_mac_bridge_registry() setObject:bridge forKey:@(handle)];
  return handle;
}

extern "C" int32_t moui_macos_a11y_native_publish(uint64_t handle) {
  MouiMacAccessibilityBridge *bridge =
      [moui_mac_bridge_registry() objectForKey:@(handle)];
  if (bridge == nil) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  return [bridge publishSnapshot] ? MOUI_A11Y_OK : MOUI_A11Y_HOST_REJECTED;
}

extern "C" int32_t moui_macos_a11y_native_announce(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len, int32_t has_node,
    const uint8_t *message, int32_t message_len, int32_t priority) {
  MouiMacAccessibilityBridge *bridge =
      [moui_mac_bridge_registry() objectForKey:@(handle)];
  if (bridge == nil) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  NSString *node = has_node ? moui_mac_string_from_bytes(node_id, node_id_len)
                            : nil;
  NSString *text = moui_mac_string_from_bytes(message, message_len);
  return [bridge announceMessage:text nodeId:node priority:priority]
             ? MOUI_A11Y_OK
             : MOUI_A11Y_HOST_REJECTED;
}

extern "C" int32_t moui_macos_a11y_native_focus(uint64_t handle,
                                                int32_t revision,
                                                const uint8_t *node_id,
                                                int32_t node_id_len) {
  MouiMacAccessibilityBridge *bridge =
      [moui_mac_bridge_registry() objectForKey:@(handle)];
  if (bridge == nil) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  NSString *node = moui_mac_string_from_bytes(node_id, node_id_len);
  return [bridge requestFocusForNodeId:node revision:revision]
             ? MOUI_A11Y_OK
             : MOUI_A11Y_HOST_REJECTED;
}

extern "C" int32_t moui_macos_a11y_native_reason(uint64_t handle,
                                                 uint8_t *out,
                                                 int32_t out_bytes) {
  MouiMacAccessibilityBridge *bridge =
      [moui_mac_bridge_registry() objectForKey:@(handle)];
  if (bridge == nil) {
    moui_mac_write_cstr(out, out_bytes, "macOS bridge handle is not attached");
    return 0;
  }
  moui_mac_write_nsreason(out, out_bytes, bridge->lastReason);
  return 0;
}

extern "C" void moui_macos_a11y_native_dispose(uint64_t handle) {
  [moui_mac_bridge_registry() removeObjectForKey:@(handle)];
}

extern "C" uint64_t moui_macos_a11y_retained_element_handle(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len) {
  MouiMacAccessibilityBridge *bridge =
      [moui_mac_bridge_registry() objectForKey:@(handle)];
  if (bridge == nil || node_id == NULL || node_id_len <= 0 ||
      node_id_len > MOUI_A11Y_MAX_ID_BYTES) {
    return 0;
  }
  NSData *data =
      [NSData dataWithBytes:(const void *)node_id length:(NSUInteger)node_id_len];
  int32_t nodeIndex =
      moui_a11y_core_lookup_node(bridge->engine, (const uint8_t *)data.bytes,
                                 (int32_t)data.length);
  if (nodeIndex < 0) {
    return 0;
  }
  MouiMacAccessibilityElement *element =
      [bridge elementForNodeIndex:nodeIndex];
  if (element == nil) {
    return 0;
  }
  return (uint64_t)(uintptr_t)(__bridge void *)element;
}
