// iOS UIKit accessibility host shim.
//
// Compiled by `scripts/accessibility-ios/build-simulator.sh` (and linked into
// the simulator proof app by `scripts/ios/build.sh`) against the iPhone
// simulator SDK. This bounded bridge maps the 16 engine roles to UIKit
// accessibility traits, canonical states, bounds, labels/values, children,
// focus requests and activation actions, and surfaces platform activations
// back into the shared engine queue without mutating the portable tree. It
// does not claim an inspector, VoiceOver, or screen-reader observation.

#import <TargetConditionals.h>

#if TARGET_OS_IPHONE

#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>

#include "../../host_engine/native/accessibility_engine.h"

#include <stdint.h>
#include <string.h>

@class MouiIosAccessibilityBridge;
@class MouiIosAccessibilityElement;

static NSString *moui_ios_string_from_bytes(const uint8_t *bytes,
                                            int32_t length) {
  if (bytes == NULL || length <= 0) {
    return @"";
  }
  NSString *value = [[NSString alloc] initWithBytes:(const void *)bytes
                                             length:(NSUInteger)length
                                           encoding:NSUTF8StringEncoding];
  return value == nil ? @"" : value;
}

static void moui_ios_write_cstr(uint8_t *out, int32_t out_bytes,
                                const char *message) {
  if (out == NULL || out_bytes <= 0) {
    return;
  }
  if (message == NULL) {
    message = "";
  }
  size_t length = strlen(message);
  if ((int32_t)length > out_bytes - 1) {
    length = (size_t)(out_bytes - 1);
  }
  memcpy(out, message, length);
  out[length] = 0;
}

@interface MouiIosAccessibilityBridge : NSObject {
 @public
  MouiA11yEngine *engine;
  NSString *focusedNodeId;
  NSString *lastReason;
  NSMutableDictionary<NSString *, MouiIosAccessibilityElement *> *elements;
  UIView *containerView;
}
- (instancetype)initWithEngine:(MouiA11yEngine *)engineHandle;
- (void)recordReason:(NSString *)reason;
- (BOOL)publishSnapshot;
- (BOOL)attachContainerView:(UIView *)view;
- (void)refreshContainerChildren;
- (BOOL)announceMessage:(NSString *)message
                 nodeId:(NSString *)nodeId
               priority:(int32_t)priority;
- (BOOL)requestFocusForNodeId:(NSString *)nodeId revision:(int32_t)revision;
- (const MouiA11yNodeView *)nodeForNodeId:(NSString *)nodeId;
- (NSString *)stringForNodeIndex:(int32_t)nodeIndex;
- (MouiIosAccessibilityElement *)elementForNodeIndex:(int32_t)nodeIndex;
- (BOOL)performActionCode:(int32_t)actionCode
              elementNodeId:(NSString *)nodeId;
@end

@interface MouiIosAccessibilityElement : UIAccessibilityElement
@property(nonatomic, weak) MouiIosAccessibilityBridge *bridge;
@property(nonatomic, copy) NSString *nodeId;
@property(nonatomic, copy) NSString *traitName;
- (UIAccessibilityTraits)traitsForNode:(const MouiA11yNodeView *)node;
- (BOOL)accessibilityActivate;
@end

@implementation MouiIosAccessibilityBridge

- (instancetype)initWithEngine:(MouiA11yEngine *)engineHandle {
  self = [super init];
  if (self == nil) {
    return nil;
  }
  engine = engineHandle;
  focusedNodeId = nil;
  lastReason = @"bridge ready; no VoiceOver, inspector, or screen-reader "
               @"observation performed";
  elements = [[NSMutableDictionary alloc] init];
  containerView = nil;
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
  return moui_ios_string_from_bytes(node->id, node->id_len);
}

- (MouiIosAccessibilityElement *)elementForNodeIndex:(int32_t)nodeIndex {
  NSString *key = [self stringForNodeIndex:nodeIndex];
  if (key == nil || elements == nil) {
    return nil;
  }
  return elements[key];
}

- (void)refreshContainerChildren {
  if (containerView == nil || elements == nil) {
    return;
  }
  int32_t count = moui_a11y_core_live_node_count(engine);
  NSMutableArray *children =
      [NSMutableArray arrayWithCapacity:count > 0 ? count : 0];
  for (int32_t index = 0; index < count; index++) {
    MouiIosAccessibilityElement *element = [self elementForNodeIndex:index];
    if (element != nil) {
      element.accessibilityContainer = containerView;
      [children addObject:element];
    }
  }
  // `accessibilityChildren` is a read-write property on UIResponder in
  // current SDKs but is only settable through the explicit accessor on
  // UIView; dot syntax does not resolve it here.
  [containerView setAccessibilityChildren:[children copy]];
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
    NSString *key = moui_ios_string_from_bytes(node->id, node->id_len);
    [liveIds addObject:key];
    MouiIosAccessibilityElement *element = elements[key];
    if (element == nil) {
      element = [[MouiIosAccessibilityElement alloc] init];
      element.bridge = self;
      element.nodeId = key;
      const char *traitName = moui_a11y_core_ios_trait(node->role);
      element.traitName =
          moui_ios_string_from_bytes((const uint8_t *)traitName,
                                     (int32_t)strlen(traitName));
      elements[key] = element;
    }
  }
  NSArray<NSString *> *keys = [elements allKeys];
  for (NSString *key in keys) {
    if (![liveIds containsObject:key]) {
      [elements removeObjectForKey:key];
    }
  }
  [self refreshContainerChildren];
  [self recordReason:@"native UIKit accessibility element snapshot published; "
                    "retained ids map to UIAccessibilityElement objects"];
  return YES;
}

- (BOOL)attachContainerView:(UIView *)view {
  if (view == nil || ![view isKindOfClass:[UIView class]]) {
    [self recordReason:@"no UIView container is attached for accessibility children"];
    return NO;
  }
  containerView = view;
  [self refreshContainerChildren];
  [self recordReason:@"accessibility container view attached; elements are "
                    "exposed as accessibilityChildren"];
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
  if ([UIApplication sharedApplication] == nil) {
    [self recordReason:@"no UIApplication instance is available to receive "
                      "a UIKit accessibility announcement"];
    return NO;
  }
  UIAccessibilityPostNotification(UIAccessibilityAnnouncementNotification,
                                  message == nil ? @"" : message);
  [self recordReason:@"announcement notification posted through UIKit; "
                    "priority is preserved in the shared engine queue and "
                    "no VoiceOver or screen-reader delivery is claimed"];
  (void)priority;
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
  if (containerView == nil) {
    [self recordReason:@"no UIView container is attached for a focus request"];
    return NO;
  }
  NSData *idData = [nodeId dataUsingEncoding:NSUTF8StringEncoding];
  if (idData == nil || idData.length == 0) {
    [self recordReason:@"focus node id is not valid UTF-8"];
    return NO;
  }
  int32_t nodeIndex = moui_a11y_core_lookup_node(
      engine, (const uint8_t *)idData.bytes, (int32_t)idData.length);
  MouiIosAccessibilityElement *element = [self elementForNodeIndex:nodeIndex];
  if (element == nil) {
    [self recordReason:@"focus node has no retained UIAccessibilityElement"];
    return NO;
  }
  focusedNodeId = [nodeId copy];
  UIAccessibilityPostNotification(UIAccessibilityScreenChangedNotification,
                                  element);
  [self recordReason:@"focus request posted as a UIKit screen-changed "
                    "notification; VoiceOver focus and inspector observation "
                    "are not certified"];
  return YES;
}

- (BOOL)performActionCode:(int32_t)actionCode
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
  int32_t revision = moui_a11y_core_live_revision(engine);
  int32_t status = moui_a11y_core_enqueue_action(
      engine, revision, (const uint8_t *)idData.bytes, (int32_t)idData.length,
      actionCode, NULL, 0, 0);
  if (status != MOUI_A11Y_OK) {
    NSString *reason = moui_ios_string_from_bytes(
        (const uint8_t *)moui_a11y_core_reason(engine),
        (int32_t)strlen(moui_a11y_core_reason(engine)));
    [self recordReason:reason];
    return NO;
  }
  [self recordReason:@"platform activation queued in the shared engine; "
                    "portable tree unchanged"];
  return YES;
}

@end

@implementation MouiIosAccessibilityElement

- (UIAccessibilityTraits)traitsForNode:(const MouiA11yNodeView *)node {
  UIAccessibilityTraits traits = 0;
  if ([self.traitName isEqualToString:@"button"]) {
    traits |= UIAccessibilityTraitButton;
  } else if ([self.traitName isEqualToString:@"selected"]) {
    traits |= UIAccessibilityTraitSelected;
  } else if ([self.traitName isEqualToString:@"adjustable"]) {
    traits |= UIAccessibilityTraitAdjustable;
  } else if ([self.traitName isEqualToString:@"textField"] ||
             [self.traitName isEqualToString:@"scrollable"]) {
    // UIKit has no dedicated text-field or scrollable traits; adjustable
    // is the closest built-in signal for both engine trait names.
    traits |= UIAccessibilityTraitAdjustable;
  } else if ([self.traitName isEqualToString:@"staticText"]) {
    traits |= UIAccessibilityTraitStaticText;
  } else if ([self.traitName isEqualToString:@"image"]) {
    traits |= UIAccessibilityTraitImage;
  } else if ([self.traitName isEqualToString:@"link"]) {
    traits |= UIAccessibilityTraitLink;
  }
  if (node->checked == MOUI_A11Y_TRISTATE_TRUE) {
    traits |= UIAccessibilityTraitSelected;
  }
  if ((node->state_flags & MOUI_A11Y_STATE_ENABLED) == 0) {
    traits |= UIAccessibilityTraitNotEnabled;
  }
  return traits;
}

- (UIAccessibilityTraits)accessibilityTraits {
  MouiIosAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return 0;
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  if (node == NULL) {
    return 0;
  }
  return [self traitsForNode:node];
}

- (NSString *)accessibilityLabel {
  MouiIosAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return nil;
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  if (node == NULL || node->label_len <= 0) {
    return nil;
  }
  return moui_ios_string_from_bytes(node->label, node->label_len);
}

- (NSString *)accessibilityHint {
  MouiIosAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return nil;
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  if (node == NULL || node->description_len <= 0) {
    return nil;
  }
  return moui_ios_string_from_bytes(node->description,
                                    node->description_len);
}

- (id)accessibilityValue {
  MouiIosAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return nil;
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  if (node == NULL) {
    return nil;
  }
  if (node->checked != MOUI_A11Y_TRISTATE_NONE) {
    return @(node->checked == MOUI_A11Y_TRISTATE_TRUE);
  }
  if (node->expanded != MOUI_A11Y_TRISTATE_NONE) {
    return @(node->expanded == MOUI_A11Y_TRISTATE_TRUE);
  }
  if (node->value_len > 0) {
    return moui_ios_string_from_bytes(node->value, node->value_len);
  }
  return nil;
}

- (CGRect)accessibilityFrame {
  MouiIosAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return CGRectZero;
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  if (node == NULL) {
    return CGRectZero;
  }
  return CGRectMake((CGFloat)node->x, (CGFloat)node->y, (CGFloat)node->width,
                    (CGFloat)node->height);
}

- (BOOL)accessibilityElementIsFocused {
  MouiIosAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return NO;
  }
  if (bridge->focusedNodeId != nil &&
      [bridge->focusedNodeId isEqualToString:self.nodeId]) {
    return YES;
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  return node != NULL &&
         (node->state_flags & MOUI_A11Y_STATE_FOCUSED) != 0;
}

- (NSArray *)accessibilityElements {
  MouiIosAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return @[];
  }
  const MouiA11yNodeView *node = [bridge nodeForNodeId:self.nodeId];
  if (node == NULL) {
    return @[];
  }
  NSMutableArray *children = [NSMutableArray array];
  for (int32_t slot = 0; slot < node->child_count; slot++) {
    MouiIosAccessibilityElement *child =
        [bridge elementForNodeIndex:node->child_indices[slot]];
    if (child != nil) {
      [children addObject:child];
    }
  }
  return [children copy];
}

- (BOOL)accessibilityActivate {
  MouiIosAccessibilityBridge *bridge = self.bridge;
  if (bridge == nil) {
    return NO;
  }
  return [bridge performActionCode:MOUI_A11Y_ACTION_PRESS
                      elementNodeId:self.nodeId];
}

@end

static NSMutableDictionary<NSNumber *, MouiIosAccessibilityBridge *> *
moui_ios_bridge_registry(void) {
  static NSMutableDictionary<NSNumber *, MouiIosAccessibilityBridge *> *registry =
      nil;
  if (registry == nil) {
    registry = [[NSMutableDictionary alloc] init];
  }
  return registry;
}

extern "C" int32_t moui_ios_a11y_native_probe(uint8_t *out,
                                              int32_t out_bytes) {
  Class elementClass = NSClassFromString(@"UIAccessibilityElement");
  if (elementClass == Nil) {
    moui_ios_write_cstr(
        out, out_bytes,
        "runtime unavailable: UIAccessibilityElement class is not present");
    return 2;
  }
  moui_ios_write_cstr(
      out, out_bytes,
      "UIAccessibilityElement runtime class available; UIKit accessibility "
      "shim compiled; no VoiceOver, inspector, or screen-reader observation "
      "performed");
  return 1;
}

extern "C" uint64_t moui_ios_a11y_native_create(uint64_t engine_handle) {
  MouiA11yEngine *engine = (MouiA11yEngine *)(uintptr_t)engine_handle;
  if (engine == NULL) {
    return 0;
  }
  MouiIosAccessibilityBridge *bridge =
      [[MouiIosAccessibilityBridge alloc] initWithEngine:engine];
  if (bridge == nil) {
    return 0;
  }
  uint64_t handle = (uint64_t)(uintptr_t)(__bridge void *)bridge;
  [moui_ios_bridge_registry() setObject:bridge forKey:@(handle)];
  return handle;
}

extern "C" int32_t moui_ios_a11y_native_attach_container(uint64_t handle,
                                                         uint64_t view_handle) {
  MouiIosAccessibilityBridge *bridge =
      [moui_ios_bridge_registry() objectForKey:@(handle)];
  if (bridge == nil) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  UIView *view = (__bridge UIView *)(void *)view_handle;
  return [bridge attachContainerView:view] ? MOUI_A11Y_OK
                                          : MOUI_A11Y_HOST_REJECTED;
}

extern "C" int32_t moui_ios_a11y_native_publish(uint64_t handle) {
  MouiIosAccessibilityBridge *bridge =
      [moui_ios_bridge_registry() objectForKey:@(handle)];
  if (bridge == nil) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  return [bridge publishSnapshot] ? MOUI_A11Y_OK : MOUI_A11Y_HOST_REJECTED;
}

extern "C" int32_t moui_ios_a11y_native_announce(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len,
    int32_t has_node, const uint8_t *message, int32_t message_len,
    int32_t priority) {
  MouiIosAccessibilityBridge *bridge =
      [moui_ios_bridge_registry() objectForKey:@(handle)];
  if (bridge == nil) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  NSString *node = has_node ? moui_ios_string_from_bytes(node_id, node_id_len)
                            : nil;
  NSString *text = moui_ios_string_from_bytes(message, message_len);
  return [bridge announceMessage:text nodeId:node priority:priority]
             ? MOUI_A11Y_OK
             : MOUI_A11Y_HOST_REJECTED;
}

extern "C" int32_t moui_ios_a11y_native_focus(uint64_t handle,
                                              int32_t revision,
                                              const uint8_t *node_id,
                                              int32_t node_id_len) {
  MouiIosAccessibilityBridge *bridge =
      [moui_ios_bridge_registry() objectForKey:@(handle)];
  if (bridge == nil) {
    return MOUI_A11Y_HOST_REJECTED;
  }
  NSString *node = moui_ios_string_from_bytes(node_id, node_id_len);
  return [bridge requestFocusForNodeId:node revision:revision]
             ? MOUI_A11Y_OK
             : MOUI_A11Y_HOST_REJECTED;
}

extern "C" int32_t moui_ios_a11y_native_reason(uint64_t handle,
                                               uint8_t *out,
                                               int32_t out_bytes) {
  MouiIosAccessibilityBridge *bridge =
      [moui_ios_bridge_registry() objectForKey:@(handle)];
  if (bridge == nil) {
    moui_ios_write_cstr(out, out_bytes, "iOS bridge handle is not attached");
    return 0;
  }
  NSString *reason = bridge->lastReason;
  moui_ios_write_cstr(out, out_bytes,
                      reason == nil ? "" : reason.UTF8String);
  return 0;
}

extern "C" void moui_ios_a11y_native_dispose(uint64_t handle) {
  [moui_ios_bridge_registry() removeObjectForKey:@(handle)];
}

#endif
