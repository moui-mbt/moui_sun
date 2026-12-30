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
#import <CoreFoundation/CoreFoundation.h>

#include "../../host_engine/native/accessibility_engine.h"

#include <cmath>
#include <stdint.h>
#include <stdio.h>
#include <string>
#include <string.h>
#include <vector>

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
  int32_t announcement_notification_posts;
  int32_t focus_notification_posts;
}
- (instancetype)initWithEngine:(MouiA11yEngine *)engineHandle;
- (void)recordReason:(NSString *)reason;
- (void)cleanup;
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
- (NSArray *)accessibilityElements;
- (BOOL)accessibilityElementIsFocused;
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
  announcement_notification_posts = 0;
  focus_notification_posts = 0;
  return self;
}

- (void)cleanup {
  if (containerView != nil) {
    containerView.accessibilityElements = @[];
    containerView = nil;
  }
  for (MouiIosAccessibilityElement *element in elements.allValues) {
    element.accessibilityContainer = nil;
  }
  [elements removeAllObjects];
  focusedNodeId = nil;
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
  // UIKit exposes container children through the read-write
  // `accessibilityElements` property on UIResponder; there is no
  // settable `accessibilityChildren` selector on UIView.
  containerView.accessibilityElements = [children copy];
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
  announcement_notification_posts += 1;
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
  focus_notification_posts += 1;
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

static NSNumber *moui_ios_json_bool(BOOL value) {
  return [NSNumber numberWithBool:value];
}

static void moui_ios_json_append_ascii(NSMutableData *data,
                                       const char *bytes) {
  [data appendBytes:bytes length:strlen(bytes)];
}

static bool moui_ios_json_append_string(NSMutableData *data,
                                        NSString *text,
                                        std::string *error) {
  if (text == nil || ![text isKindOfClass:[NSString class]]) {
    *error = "canonical JSON string value is not an NSString";
    return false;
  }
  NSData *utf8 = [text dataUsingEncoding:NSUTF8StringEncoding];
  if (utf8 == nil) {
    *error = "canonical JSON text is not valid UTF-8";
    return false;
  }
  static const char hex[] = "0123456789abcdef";
  moui_ios_json_append_ascii(data, "\"");
  const uint8_t *bytes = (const uint8_t *)utf8.bytes;
  for (NSUInteger index = 0; index < utf8.length; index++) {
    const uint8_t byte = bytes[index];
    switch (byte) {
      case 0x22:
        moui_ios_json_append_ascii(data, "\\\"");
        break;
      case 0x5C:
        moui_ios_json_append_ascii(data, "\\\\");
        break;
      case 0x08:
        moui_ios_json_append_ascii(data, "\\b");
        break;
      case 0x0C:
        moui_ios_json_append_ascii(data, "\\f");
        break;
      case 0x0A:
        moui_ios_json_append_ascii(data, "\\n");
        break;
      case 0x0D:
        moui_ios_json_append_ascii(data, "\\r");
        break;
      case 0x09:
        moui_ios_json_append_ascii(data, "\\t");
        break;
      default:
        if (byte < 0x20) {
          const char escaped[6] = {
              '\\', 'u', '0', '0', hex[(byte >> 4) & 0xF],
              hex[byte & 0xF],
          };
          [data appendBytes:escaped length:sizeof(escaped)];
        } else {
          [data appendBytes:&byte length:1];
        }
        break;
    }
  }
  moui_ios_json_append_ascii(data, "\"");
  return true;
}

static bool moui_ios_json_append_number(NSMutableData *data, NSNumber *number,
                                        std::string *error) {
  if (CFGetTypeID((__bridge CFTypeRef)number) == CFBooleanGetTypeID()) {
    moui_ios_json_append_ascii(data, [number boolValue] ? "true" : "false");
    return true;
  }
  const char *type = [number objCType];
  if (type != NULL && (strcmp(type, "d") == 0 || strcmp(type, "f") == 0)) {
    const double value = [number doubleValue];
    if (!std::isfinite(value)) {
      *error = "canonical JSON cannot encode a non-finite number";
      return false;
    }
    char buffer[64];
    if (value == 0.0) {
      snprintf(buffer, sizeof(buffer), "0");
    } else if (std::floor(value) == value &&
               std::fabs(value) <= 9007199254740991.0) {
      snprintf(buffer, sizeof(buffer), "%.0f", value);
    } else {
      snprintf(buffer, sizeof(buffer), "%.17g", value);
    }
    moui_ios_json_append_ascii(data, buffer);
    return true;
  }
  char buffer[64];
  snprintf(buffer, sizeof(buffer), "%lld", [number longLongValue]);
  moui_ios_json_append_ascii(data, buffer);
  return true;
}

static bool moui_ios_json_append_canonical(NSMutableData *data, id value,
                                           std::string *error) {
  if (value == [NSNull null]) {
    moui_ios_json_append_ascii(data, "null");
    return true;
  }
  if ([value isKindOfClass:[NSString class]]) {
    return moui_ios_json_append_string(data, value, error);
  }
  if ([value isKindOfClass:[NSNumber class]]) {
    return moui_ios_json_append_number(data, value, error);
  }
  if ([value isKindOfClass:[NSArray class]]) {
    NSArray *items = (NSArray *)value;
    moui_ios_json_append_ascii(data, "[");
    for (NSUInteger index = 0; index < items.count; index++) {
      if (index > 0) {
        moui_ios_json_append_ascii(data, ",");
      }
      if (!moui_ios_json_append_canonical(data, items[index], error)) {
        return false;
      }
    }
    moui_ios_json_append_ascii(data, "]");
    return true;
  }
  if ([value isKindOfClass:[NSDictionary class]]) {
    NSDictionary *dictionary = (NSDictionary *)value;
    NSArray *raw_keys = dictionary.allKeys;
    for (id key in raw_keys) {
      if (![key isKindOfClass:[NSString class]]) {
        *error = "canonical JSON object key is not an NSString";
        return false;
      }
    }
    NSArray<NSString *> *keys = [(NSArray<NSString *> *)raw_keys
        sortedArrayUsingSelector:@selector(compare:)];
    moui_ios_json_append_ascii(data, "{");
    for (NSUInteger index = 0; index < keys.count; index++) {
      NSString *key = keys[index];
      if (index > 0) {
        moui_ios_json_append_ascii(data, ",");
      }
      if (!moui_ios_json_append_string(data, key, error)) {
        return false;
      }
      moui_ios_json_append_ascii(data, ":");
      if (!moui_ios_json_append_canonical(data, dictionary[key], error)) {
        return false;
      }
    }
    moui_ios_json_append_ascii(data, "}");
    return true;
  }
  *error = "canonical JSON value has an unsupported object type";
  return false;
}

static NSData *moui_ios_canonical_json_data(id value, std::string *error) {
  NSMutableData *data = [NSMutableData data];
  if (!moui_ios_json_append_canonical(data, value, error)) {
    return nil;
  }
  return [data copy];
}

static bool moui_ios_write_canonical_json(id value, uint8_t *out,
                                          int32_t out_bytes,
                                          std::string *error) {
  if (out == NULL || out_bytes <= 0) {
    *error = "native observation output buffer is unavailable";
    return false;
  }
  std::string serialization_error;
  NSData *data = moui_ios_canonical_json_data(value, &serialization_error);
  if (data == nil) {
    *error = serialization_error.empty()
                 ? "native canonical JSON serialization failed"
                 : serialization_error;
    moui_ios_write_cstr(out, out_bytes, error->c_str());
    return false;
  }
  if (data.length + 1 > (NSUInteger)out_bytes) {
    *error = "native observation report exceeded the bounded output buffer";
    moui_ios_write_cstr(out, out_bytes, error->c_str());
    return false;
  }
  memcpy(out, data.bytes, data.length);
  out[data.length] = 0;
  return true;
}

static uint64_t moui_ios_fnv1a64_bytes(const uint8_t *bytes, size_t length) {
  uint64_t hash = 14695981039346656037ULL;
  for (size_t index = 0; index < length; index++) {
    hash ^= (uint64_t)bytes[index];
    hash *= 1099511628211ULL;
  }
  return hash;
}

static NSString *moui_ios_uint64_decimal(uint64_t value) {
  char buffer[32];
  snprintf(buffer, sizeof(buffer), "%llu", (unsigned long long)value);
  return [[NSString alloc] initWithCString:buffer encoding:NSASCIIStringEncoding];
}

static NSArray<NSString *> *moui_ios_expected_node_ids(void) {
  return @[ @"root", @"save", @"status", @"field", @"checkbox", @"disabled" ];
}

static NSArray<NSString *> *moui_ios_expected_traits(NSString *node_id) {
  if ([node_id isEqualToString:@"save"]) {
    return @[ @"button" ];
  }
  if ([node_id isEqualToString:@"status"]) {
    return @[ @"staticText" ];
  }
  if ([node_id isEqualToString:@"field"]) {
    return @[ @"adjustable" ];
  }
  if ([node_id isEqualToString:@"checkbox"]) {
    return @[ @"selected" ];
  }
  if ([node_id isEqualToString:@"disabled"]) {
    return @[ @"button", @"notEnabled" ];
  }
  return @[];
}

static UIAccessibilityTraits
moui_ios_traits_mask_for_names(NSArray<NSString *> *names) {
  UIAccessibilityTraits mask = 0;
  for (NSString *name in names) {
    if ([name isEqualToString:@"button"]) {
      mask |= UIAccessibilityTraitButton;
    } else if ([name isEqualToString:@"selected"]) {
      mask |= UIAccessibilityTraitSelected;
    } else if ([name isEqualToString:@"adjustable"]) {
      mask |= UIAccessibilityTraitAdjustable;
    } else if ([name isEqualToString:@"staticText"]) {
      mask |= UIAccessibilityTraitStaticText;
    } else if ([name isEqualToString:@"image"]) {
      mask |= UIAccessibilityTraitImage;
    } else if ([name isEqualToString:@"link"]) {
      mask |= UIAccessibilityTraitLink;
    } else if ([name isEqualToString:@"notEnabled"]) {
      mask |= UIAccessibilityTraitNotEnabled;
    }
  }
  return mask;
}

static NSArray<NSString *> *moui_ios_trait_names(
    UIAccessibilityTraits traits) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  if ((traits & UIAccessibilityTraitButton) != 0) {
    [names addObject:@"button"];
  }
  if ((traits & UIAccessibilityTraitSelected) != 0) {
    [names addObject:@"selected"];
  }
  if ((traits & UIAccessibilityTraitAdjustable) != 0) {
    [names addObject:@"adjustable"];
  }
  if ((traits & UIAccessibilityTraitStaticText) != 0) {
    [names addObject:@"staticText"];
  }
  if ((traits & UIAccessibilityTraitImage) != 0) {
    [names addObject:@"image"];
  }
  if ((traits & UIAccessibilityTraitLink) != 0) {
    [names addObject:@"link"];
  }
  if ((traits & UIAccessibilityTraitNotEnabled) != 0) {
    [names addObject:@"notEnabled"];
  }
  return [names copy];
}

static CGRect moui_ios_expected_frame_for_node(NSString *node_id) {
  if ([node_id isEqualToString:@"root"]) {
    return CGRectMake(0.0, 0.0, 320.0, 240.0);
  }
  if ([node_id isEqualToString:@"save"]) {
    return CGRectMake(10.0, 10.0, 80.0, 30.0);
  }
  if ([node_id isEqualToString:@"status"]) {
    return CGRectMake(10.0, 50.0, 180.0, 24.0);
  }
  if ([node_id isEqualToString:@"field"]) {
    return CGRectMake(10.0, 90.0, 180.0, 30.0);
  }
  if ([node_id isEqualToString:@"checkbox"]) {
    return CGRectMake(10.0, 130.0, 120.0, 30.0);
  }
  return CGRectMake(10.0, 170.0, 80.0, 30.0);
}

static bool moui_ios_frames_equal(CGRect observed, CGRect expected) {
  return std::isfinite((double)observed.origin.x) &&
         std::isfinite((double)observed.origin.y) &&
         std::isfinite((double)observed.size.width) &&
         std::isfinite((double)observed.size.height) &&
         std::fabs((double)observed.origin.x - (double)expected.origin.x) <=
             1e-6 &&
         std::fabs((double)observed.origin.y - (double)expected.origin.y) <=
             1e-6 &&
         std::fabs((double)observed.size.width -
                   (double)expected.size.width) <= 1e-6 &&
         std::fabs((double)observed.size.height -
                   (double)expected.size.height) <= 1e-6;
}

static NSString *moui_ios_expected_label(NSString *node_id) {
  if ([node_id isEqualToString:@"save"]) {
    return @"Save";
  }
  if ([node_id isEqualToString:@"status"]) {
    return @"Status";
  }
  if ([node_id isEqualToString:@"field"]) {
    return @"Name";
  }
  if ([node_id isEqualToString:@"checkbox"]) {
    return @"Enable animations";
  }
  if ([node_id isEqualToString:@"disabled"]) {
    return @"Disabled";
  }
  return @"";
}

static NSString *moui_ios_expected_label_kind(NSString *node_id) {
  return [node_id isEqualToString:@"root"] ? @"nil" : @"string";
}

static id moui_ios_expected_value(NSString *node_id) {
  if ([node_id isEqualToString:@"field"]) {
    return @"Ada";
  }
  if ([node_id isEqualToString:@"checkbox"]) {
    return moui_ios_json_bool(YES);
  }
  return [NSNull null];
}

static NSString *moui_ios_expected_value_kind(NSString *node_id) {
  if ([node_id isEqualToString:@"field"]) {
    return @"string";
  }
  if ([node_id isEqualToString:@"checkbox"]) {
    return @"boolean";
  }
  return @"nil";
}

static NSArray<NSString *> *moui_ios_expected_children(NSString *node_id) {
  if ([node_id isEqualToString:@"root"]) {
    return @[ @"save", @"status", @"field", @"checkbox", @"disabled" ];
  }
  return @[];
}

static NSDictionary *moui_ios_portable_snapshot_node(
    const MouiA11yNodeView &node) {
  NSMutableArray<NSNumber *> *child_indices =
      [NSMutableArray arrayWithCapacity:node.child_count > 0 ? node.child_count
                                                              : 0];
  for (int32_t slot = 0; slot < node.child_count; slot++) {
    [child_indices addObject:@(node.child_indices[slot])];
  }
  return @{
    @"actionMask" : @(node.action_mask),
    @"checked" : @(node.checked),
    @"childIndices" : [child_indices copy],
    @"description" : moui_ios_string_from_bytes(
        node.description, node.description_len),
    @"expanded" : @(node.expanded),
    @"height" : @((double)node.height),
    @"id" : moui_ios_string_from_bytes(node.id, node.id_len),
    @"label" : moui_ios_string_from_bytes(node.label, node.label_len),
    @"liveRegion" : @(node.live_region),
    @"parentIndex" : @(node.parent_index),
    @"role" : @(node.role),
    @"stateFlags" : @(node.state_flags),
    @"value" : moui_ios_string_from_bytes(node.value, node.value_len),
    @"width" : @((double)node.width),
    @"x" : @((double)node.x),
    @"y" : @((double)node.y),
  };
}

static NSDictionary *moui_ios_portable_snapshot(
    MouiA11yEngine *engine, std::vector<MouiA11yNodeView> *out_nodes) {
  const int32_t revision = moui_a11y_core_live_revision(engine);
  const int32_t live_node_count = moui_a11y_core_live_node_count(engine);
  NSMutableArray *nodes =
      [NSMutableArray arrayWithCapacity:live_node_count > 0
                                         ? live_node_count
                                         : 0];
  for (int32_t index = 0; index < live_node_count; index++) {
    const MouiA11yNodeView *node = moui_a11y_core_live_node(engine, index);
    if (node == NULL) {
      continue;
    }
    if (out_nodes != NULL) {
      out_nodes->push_back(*node);
    }
    [nodes addObject:moui_ios_portable_snapshot_node(*node)];
  }
  return @{
    @"liveNodeCount" : @(live_node_count),
    @"nodes" : [nodes copy],
    @"revision" : @(revision),
  };
}

static bool moui_ios_snapshots_equal(
    const std::vector<MouiA11yNodeView> &left,
    const std::vector<MouiA11yNodeView> &right) {
  if (left.size() != right.size()) {
    return false;
  }
  for (size_t index = 0; index < left.size(); index++) {
    const MouiA11yNodeView &left_node = left[index];
    const MouiA11yNodeView &right_node = right[index];
    if (left_node.parent_index != right_node.parent_index ||
        left_node.child_count != right_node.child_count ||
        left_node.role != right_node.role ||
        left_node.id_len != right_node.id_len ||
        left_node.label_len != right_node.label_len ||
        left_node.description_len != right_node.description_len ||
        left_node.value_len != right_node.value_len ||
        left_node.state_flags != right_node.state_flags ||
        left_node.checked != right_node.checked ||
        left_node.expanded != right_node.expanded ||
        left_node.live_region != right_node.live_region ||
        left_node.action_mask != right_node.action_mask ||
        std::fabs(left_node.x - right_node.x) > 1e-12 ||
        std::fabs(left_node.y - right_node.y) > 1e-12 ||
        std::fabs(left_node.width - right_node.width) > 1e-12 ||
        std::fabs(left_node.height - right_node.height) > 1e-12) {
      return false;
    }
    if (memcmp(left_node.id, right_node.id, (size_t)left_node.id_len) != 0 ||
        memcmp(left_node.label, right_node.label,
               (size_t)left_node.label_len) != 0 ||
        memcmp(left_node.description, right_node.description,
               (size_t)left_node.description_len) != 0 ||
        memcmp(left_node.value, right_node.value,
               (size_t)left_node.value_len) != 0) {
      return false;
    }
    for (int32_t slot = 0; slot < left_node.child_count; slot++) {
      if (left_node.child_indices[slot] !=
          right_node.child_indices[slot]) {
        return false;
      }
    }
  }
  return true;
}

static NSDictionary *moui_ios_action_record(MouiA11yEngine *engine,
                                            int32_t index) {
  int32_t revision = 0;
  const uint8_t *node_id = NULL;
  int32_t node_id_len = 0;
  int32_t action = -1;
  const uint8_t *value = NULL;
  int32_t value_len = 0;
  int32_t has_value = 0;
  if (moui_a11y_core_action_request_at(
          engine, index, &revision, &node_id, &node_id_len, &action, &value,
          &value_len, &has_value) != 1) {
    return nil;
  }
  const char *action_name =
      action >= 0 && action < MOUI_A11Y_ACTION_COUNT
          ? moui_a11y_core_action_name(MOUI_A11Y_PLATFORM_IOS, action)
          : "";
  return @{
    @"actionCode" : @(action),
    @"actionName" : moui_ios_string_from_bytes(
        (const uint8_t *)action_name, (int32_t)strlen(action_name)),
    @"hasValue" : moui_ios_json_bool(has_value != 0),
    @"nodeId" : moui_ios_string_from_bytes(node_id, node_id_len),
    @"revision" : @(revision),
    @"value" : has_value != 0
                   ? moui_ios_string_from_bytes(value, value_len)
                   : [NSNull null],
  };
}

static NSDictionary *moui_ios_focus_record(MouiA11yEngine *engine,
                                           int32_t index) {
  int32_t revision = 0;
  const uint8_t *node_id = NULL;
  int32_t node_id_len = 0;
  if (moui_a11y_core_focus_request_at(
          engine, index, &revision, &node_id, &node_id_len) != 1) {
    return nil;
  }
  return @{
    @"nodeId" : moui_ios_string_from_bytes(node_id, node_id_len),
    @"revision" : @(revision),
  };
}

static void moui_ios_append_observation_error(
    NSMutableArray<NSString *> *errors, NSString *message) {
  if (message != nil) {
    [errors addObject:message];
  }
}

static NSDictionary *moui_ios_observe_element(
    MouiIosAccessibilityElement *element, UIView *view,
    MouiIosAccessibilityBridge *bridge, NSMutableArray<NSString *> *errors) {
  NSString *node_id = element.nodeId;
  const BOOL is_uikit_element =
      [element isKindOfClass:[UIAccessibilityElement class]];
  MouiIosAccessibilityElement *retained_element =
      node_id != nil ? bridge->elements[node_id] : nil;
  const BOOL is_retained = retained_element == element;
  const BOOL container_matches_view =
      element.accessibilityContainer == view;

  const UIAccessibilityTraits traits = element.accessibilityTraits;
  NSArray<NSString *> *trait_names = moui_ios_trait_names(traits);
  NSArray<NSString *> *expected_traits =
      moui_ios_expected_traits(node_id);
  const UIAccessibilityTraits expected_mask =
      moui_ios_traits_mask_for_names(expected_traits);
  const BOOL unexpected_traits = (traits & ~expected_mask) != 0;
  const BOOL traits_match = [trait_names isEqualToArray:expected_traits] &&
                            !unexpected_traits;
  if (!traits_match) {
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"%@ traits differed from expected",
                                          node_id]);
  }

  NSString *raw_label = element.accessibilityLabel;
  NSString *label_kind = raw_label == nil ? @"nil" : @"string";
  NSString *label = raw_label == nil ? @"" : raw_label;
  const BOOL label_matches =
      [label_kind isEqualToString:moui_ios_expected_label_kind(node_id)] &&
      [label isEqualToString:moui_ios_expected_label(node_id)];
  if (!label_matches) {
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"%@ label differed from expected",
                                          node_id]);
  }

  id raw_value = element.accessibilityValue;
  NSString *value_kind = @"nil";
  id normalized_value = [NSNull null];
  BOOL value_shape_valid = YES;
  if (raw_value == nil) {
    value_kind = @"nil";
  } else if ([raw_value isKindOfClass:[NSString class]]) {
    value_kind = @"string";
    normalized_value = raw_value;
  } else if ([raw_value isKindOfClass:[NSNumber class]]) {
    value_kind = @"boolean";
    normalized_value = moui_ios_json_bool([(NSNumber *)raw_value boolValue]);
  } else {
    value_shape_valid = NO;
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"%@ value has an unexpected UIKit "
                                          @"type", node_id]);
  }
  const BOOL value_matches =
      value_shape_valid &&
      [value_kind isEqualToString:moui_ios_expected_value_kind(node_id)] &&
      [normalized_value isEqual:moui_ios_expected_value(node_id)];
  if (!value_matches) {
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"%@ value differed from expected",
                                          node_id]);
  }

  const CGRect frame = element.accessibilityFrame;
  const BOOL frame_matches =
      moui_ios_frames_equal(frame, moui_ios_expected_frame_for_node(node_id));
  if (!frame_matches) {
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"%@ frame differed from expected",
                                          node_id]);
  }
  NSArray<NSNumber *> *frame_values = @[
    @((double)frame.origin.x),
    @((double)frame.origin.y),
    @((double)frame.size.width),
    @((double)frame.size.height),
  ];

  NSArray *raw_children = element.accessibilityElements;
  NSArray *children = raw_children == nil ? @[] : raw_children;
  NSMutableArray<NSString *> *child_node_ids = [NSMutableArray array];
  BOOL children_retained = YES;
  for (id child in children) {
    if (![child isKindOfClass:[MouiIosAccessibilityElement class]]) {
      children_retained = NO;
      continue;
    }
    MouiIosAccessibilityElement *typed_child =
        (MouiIosAccessibilityElement *)child;
    NSString *child_id = typed_child.nodeId;
    if (child_id == nil || bridge->elements[child_id] != typed_child) {
      children_retained = NO;
      continue;
    }
    [child_node_ids addObject:child_id];
  }
  const BOOL children_match =
      children_retained &&
      [child_node_ids isEqualToArray:moui_ios_expected_children(node_id)];
  if (!children_match) {
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"%@ children differed from expected",
                                          node_id]);
  }

  const BOOL focused = element.accessibilityElementIsFocused;
  const BOOL expected_focused = [node_id isEqualToString:@"field"];
  if (focused != expected_focused) {
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"%@ focus differed from expected",
                                          node_id]);
  }
  if (!is_uikit_element) {
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"%@ is not a UIAccessibilityElement",
                                          node_id]);
  }
  if (!is_retained) {
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"%@ did not match the retained object",
                                          node_id]);
  }
  if (!container_matches_view) {
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"%@ container did not match view",
                                          node_id]);
  }

  return @{
    @"childNodeIds" : [child_node_ids copy],
    @"childrenObjectsRetained" : moui_ios_json_bool(children_retained),
    @"containerMatchesView" : moui_ios_json_bool(container_matches_view),
    @"frame" : frame_values,
    @"isFocused" : moui_ios_json_bool(focused),
    @"isRetainedObject" : moui_ios_json_bool(is_retained),
    @"isUIAccessibilityElement" : moui_ios_json_bool(is_uikit_element),
    @"label" : label,
    @"labelKind" : label_kind,
    @"nodeId" : node_id == nil ? @"" : node_id,
    @"traits" : trait_names,
    @"unexpectedTraitsObserved" : moui_ios_json_bool(unexpected_traits),
    @"value" : normalized_value,
    @"valueKind" : value_kind,
  };
}

static NSDictionary *moui_ios_observe_runtime(
    MouiIosAccessibilityBridge *bridge, UIView *view,
    NSMutableArray<NSString *> *errors) {
  MouiA11yEngine *engine = bridge->engine;
  NSArray<NSString *> *expected_ids = moui_ios_expected_node_ids();

  NSArray *raw_container_elements = view.accessibilityElements;
  NSArray *container_elements =
      raw_container_elements == nil ? @[] : raw_container_elements;
  NSMutableArray<NSString *> *container_ids = [NSMutableArray array];
  NSMutableDictionary<NSString *, MouiIosAccessibilityElement *> *actual_by_id =
      [NSMutableDictionary dictionary];
  BOOL all_uikit_elements = YES;
  BOOL all_retained = YES;
  BOOL all_containers_match = YES;
  for (id entry in container_elements) {
    if (![entry isKindOfClass:[MouiIosAccessibilityElement class]]) {
      all_uikit_elements = NO;
      continue;
    }
    MouiIosAccessibilityElement *element =
        (MouiIosAccessibilityElement *)entry;
    NSString *node_id = element.nodeId;
    if (node_id == nil) {
      all_uikit_elements = NO;
      continue;
    }
    [container_ids addObject:node_id];
    if (bridge->elements[node_id] != element) {
      all_retained = NO;
    }
    if (element.accessibilityContainer != view) {
      all_containers_match = NO;
    }
    if (actual_by_id[node_id] != nil) {
      moui_ios_append_observation_error(
          errors,
          [NSString stringWithFormat:@"container exposes duplicate node id %@",
                                    node_id]);
    }
    actual_by_id[node_id] = element;
  }
  const int32_t container_element_count = (int32_t)container_elements.count;
  const BOOL container_ids_match =
      [container_ids isEqualToArray:expected_ids];
  const BOOL container_all_real =
      all_uikit_elements && all_retained && all_containers_match;
  if (container_element_count != (int32_t)expected_ids.count ||
      !container_ids_match || !container_all_real) {
    moui_ios_append_observation_error(
        errors, [NSString stringWithFormat:@"container accessibilityElements "
                                          @"did not expose the six real "
                                          @"retained UIAccessibilityElement "
                                          @"objects in fixture order "
                                          @"(count=%d ids=%@)",
                                          container_element_count,
                                          [container_ids
                                              componentsJoinedByString:@","]]);
  }

  NSMutableDictionary<NSString *, NSDictionary *> *element_observations =
      [NSMutableDictionary dictionary];
  NSMutableDictionary<NSString *, NSNumber *> *focus_map =
      [NSMutableDictionary dictionary];
  NSMutableArray<NSString *> *runtime_focused_ids = [NSMutableArray array];
  for (NSString *node_id in expected_ids) {
    MouiIosAccessibilityElement *element = actual_by_id[node_id];
    if (element == nil) {
      moui_ios_append_observation_error(
          errors,
          [NSString stringWithFormat:@"container did not expose expected "
                                    @"element %@",
                                    node_id]);
      focus_map[node_id] = moui_ios_json_bool(NO);
      continue;
    }
    element_observations[node_id] =
        moui_ios_observe_element(element, view, bridge, errors);
    BOOL focused = element.accessibilityElementIsFocused;
    focus_map[node_id] = moui_ios_json_bool(focused);
    if (focused) {
      [runtime_focused_ids addObject:node_id];
    }
  }

  const int32_t focus_request_count =
      moui_a11y_core_focus_request_count(engine);
  NSDictionary *focus_record =
      focus_request_count > 0 ? moui_ios_focus_record(engine, 0) : nil;
  NSString *focus_node_id =
      focus_record != nil ? (NSString *)focus_record[@"nodeId"] : @"";
  const int32_t focus_revision =
      focus_record != nil
          ? [(NSNumber *)focus_record[@"revision"] intValue]
          : 0;
  const BOOL focus_accepted =
      focus_request_count == 1 &&
      [focus_node_id isEqualToString:@"field"] && focus_revision == 1 &&
      bridge->focus_notification_posts == 1 &&
      [runtime_focused_ids isEqualToArray:@[ @"field" ]];
  if (!focus_accepted) {
    moui_ios_append_observation_error(
        errors,
        [NSString stringWithFormat:@"runtime focus observation was "
                                  @"inconsistent: count=%d node=%@ revision=%d "
                                  @"posts=%d focused=%@",
                                  focus_request_count, focus_node_id,
                                  focus_revision,
                                  bridge->focus_notification_posts,
                                  [runtime_focused_ids
                                      componentsJoinedByString:@","]]);
  }
  NSDictionary *focus = @{
    @"accepted" : moui_ios_json_bool(focus_accepted),
    @"elementIsFocused" : [focus_map copy],
    @"engineFocusRequestCount" : @(focus_request_count),
    @"engineFocusRequestNodeId" : focus_node_id,
    @"engineFocusRequestRevision" : @(focus_revision),
    @"runtimeFocusedNodeIds" : [runtime_focused_ids copy],
  };

  const int32_t announcement_posts =
      bridge->announcement_notification_posts;
  const int32_t focus_posts = bridge->focus_notification_posts;
  const int32_t engine_announcement_count =
      moui_a11y_core_announcement_count(engine);
  const BOOL ui_application_available =
      [UIApplication sharedApplication] != nil;
  const BOOL notifications_posted =
      ui_application_available && announcement_posts == 2 &&
      focus_posts == 1 && engine_announcement_count == 2;
  if (!notifications_posted) {
    moui_ios_append_observation_error(
        errors,
        [NSString stringWithFormat:@"UIKit notification posting was "
                                  @"inconsistent: announcements=%d posts=%d "
                                  @"focusPosts=%d application=%d",
                                  engine_announcement_count,
                                  announcement_posts, focus_posts,
                                  ui_application_available ? 1 : 0]);
  }
  NSDictionary *notification_posting = @{
    @"announcementNotificationPosts" : @(announcement_posts),
    @"attempted" : moui_ios_json_bool(ui_application_available),
    @"boundary" :
        @"notification-posted-only-not-delivered-not-voiceover-not-inspector-observed",
    @"delivered" : @NO,
    @"engineAnnouncementCount" : @(engine_announcement_count),
    @"focusNotificationPosts" : @(focus_posts),
    @"posted" : moui_ios_json_bool(notifications_posted),
    @"reason" :
        @"UIKit UIAccessibilityPostNotification calls were posted in-process; "
        @"VoiceOver delivery, Accessibility Inspector observation, and "
        @"screen-reader delivery were not observed",
    @"uiApplicationAvailable" : moui_ios_json_bool(ui_application_available),
  };

  std::vector<MouiA11yNodeView> before_nodes;
  std::vector<MouiA11yNodeView> after_nodes;
  NSDictionary *before_snapshot =
      moui_ios_portable_snapshot(engine, &before_nodes);
  std::string snapshot_error;
  NSData *before_hash_data =
      moui_ios_canonical_json_data(before_snapshot, &snapshot_error);
  NSString *snapshot_hash_before =
      before_hash_data == nil
          ? @""
          : moui_ios_uint64_decimal(moui_ios_fnv1a64_bytes(
                (const uint8_t *)before_hash_data.bytes,
                (size_t)before_hash_data.length));

  const int32_t queue_before =
      moui_a11y_core_action_request_count(engine);
  MouiIosAccessibilityElement *save_element = actual_by_id[@"save"];
  BOOL activation_result = NO;
  if (save_element == nil) {
    moui_ios_append_observation_error(
        errors,
        @"real save UIAccessibilityElement was unavailable for "
        @"accessibilityActivate");
  } else {
    activation_result = [save_element accessibilityActivate];
  }
  const int32_t queue_after =
      moui_a11y_core_action_request_count(engine);
  NSDictionary *queued_record =
      queue_after > 0 ? moui_ios_action_record(engine, 0) : nil;
  NSDictionary *after_snapshot =
      moui_ios_portable_snapshot(engine, &after_nodes);
  snapshot_error.clear();
  NSData *after_hash_data =
      moui_ios_canonical_json_data(after_snapshot, &snapshot_error);
  NSString *snapshot_hash_after =
      after_hash_data == nil
          ? @""
          : moui_ios_uint64_decimal(moui_ios_fnv1a64_bytes(
                (const uint8_t *)after_hash_data.bytes,
                (size_t)after_hash_data.length));

  const int32_t revision_before = [before_snapshot[@"revision"] intValue];
  const int32_t revision_after = [after_snapshot[@"revision"] intValue];
  const int32_t count_before =
      [before_snapshot[@"liveNodeCount"] intValue];
  const int32_t count_after =
      [after_snapshot[@"liveNodeCount"] intValue];
  NSArray *node_ids_after =
      [after_snapshot[@"nodes"] valueForKey:@"id"];
  const BOOL fixture_metadata =
      revision_before == 1 && revision_after == 1 &&
      count_before == 6 && count_after == 6 &&
      [node_ids_after isEqualToArray:expected_ids];
  NSString *const expected_tree_hash = @"4089891722668871522";
  const BOOL tree_unchanged =
      moui_ios_snapshots_equal(before_nodes, after_nodes) &&
      fixture_metadata &&
      before_hash_data != nil && after_hash_data != nil &&
      before_hash_data.length == 1330 && after_hash_data.length == 1330 &&
      [snapshot_hash_before isEqualToString:expected_tree_hash] &&
      [snapshot_hash_after isEqualToString:expected_tree_hash];
  if (!tree_unchanged) {
    moui_ios_append_observation_error(
        errors,
        [NSString stringWithFormat:@"portable tree snapshot was not the "
                                  @"expected unchanged six-node revision-1 "
                                  @"fixture: revision=%d->%d liveNodes=%d->%d "
                                  @"hash=%@->%@",
                                  revision_before, revision_after, count_before,
                                  count_after, snapshot_hash_before,
                                  snapshot_hash_after]);
  }

  const int32_t queue_delta = queue_after - queue_before;
  const BOOL queued_record_matches =
      queued_record != nil &&
      [(NSNumber *)queued_record[@"revision"] intValue] == 1 &&
      [(NSString *)queued_record[@"nodeId"] isEqualToString:@"save"] &&
      [(NSNumber *)queued_record[@"actionCode"] intValue] ==
          MOUI_A11Y_ACTION_PRESS &&
      [(NSString *)queued_record[@"actionName"] isEqualToString:@"press"] &&
      [(NSNumber *)queued_record[@"hasValue"] boolValue] == NO &&
      queued_record[@"value"] == [NSNull null];
  const BOOL activation_matches =
      activation_result && queue_before == 0 && queue_after == 1 &&
      queue_delta == 1 && queued_record_matches && tree_unchanged;
  if (!activation_matches) {
    moui_ios_append_observation_error(
        errors,
        [NSString stringWithFormat:@"real accessibilityActivate round-trip "
                                  @"was inconsistent: result=%d queue=%d->%d "
                                  @"delta=%d recordMatches=%d treeUnchanged=%d",
                                  activation_result ? 1 : 0, queue_before,
                                  queue_after, queue_delta,
                                  queued_record_matches ? 1 : 0,
                                  tree_unchanged ? 1 : 0]);
  }
  NSDictionary *activation = @{
    @"invoked" : moui_ios_json_bool(save_element != nil),
    @"invokedVia" : @"UIAccessibilityElement.accessibilityActivate",
    @"nodeId" : @"save",
    @"queueAfterCount" : @(queue_after),
    @"queueBeforeCount" : @(queue_before),
    @"queueDeltaCount" : @(queue_delta),
    @"queuedRecord" : queued_record == nil ? [NSNull null] : queued_record,
    @"result" : moui_ios_json_bool(activation_result),
    @"treeUnchanged" : moui_ios_json_bool(tree_unchanged),
  };

  NSDictionary *portable_tree = @{
    @"hashAlgorithm" : @"fnv1a64",
    @"liveNodeCountAfter" : @(count_after),
    @"liveNodeCountBefore" : @(count_before),
    @"revisionAfter" : @(revision_after),
    @"revisionBefore" : @(revision_before),
    @"snapshot" : after_snapshot,
    @"snapshotHashAfter" : snapshot_hash_after,
    @"snapshotHashBefore" : snapshot_hash_before,
    @"unchanged" : moui_ios_json_bool(tree_unchanged),
  };

  NSDictionary *runtime = @{
    @"deviceModel" : UIDevice.currentDevice.model == nil
                        ? @""
                        : UIDevice.currentDevice.model,
    @"iosVersion" : UIDevice.currentDevice.systemVersion == nil
                       ? @""
                       : UIDevice.currentDevice.systemVersion,
    @"uikitElementClassAvailable" : moui_ios_json_bool(YES),
  };

  NSDictionary *container = @{
    @"allAreRetainedUIAccessibilityElements" :
        moui_ios_json_bool(container_all_real),
    @"attached" : @YES,
    @"containerMatchesView" :
        moui_ios_json_bool(all_containers_match),
    @"elementClassAvailable" : @YES,
    @"elementCount" : @(container_element_count),
    @"nodeIds" : [container_ids copy],
  };

  NSDictionary *observation = @{
    @"activation" : activation,
    @"container" : container,
    @"elements" : [element_observations copy],
    @"focus" : focus,
    @"notificationPosting" : notification_posting,
    @"portableTree" : portable_tree,
    @"runtime" : runtime,
  };
  return @{
    @"allExpectationsMet" : moui_ios_json_bool(errors.count == 0),
    @"errors" : [errors copy],
    @"observation" : observation,
  };
}

static NSMutableDictionary<NSNumber *, MouiIosAccessibilityBridge *> *
moui_ios_bridge_registry(void);

static NSDictionary *moui_ios_cleanup_observation(uint64_t handle,
                                                  UIView *view) {
  NSMutableDictionary<NSNumber *, MouiIosAccessibilityBridge *> *registry =
      moui_ios_bridge_registry();
  NSArray<NSString *> *expected_ids = moui_ios_expected_node_ids();
  __weak MouiIosAccessibilityBridge *weak_bridge = nil;
  __weak MouiIosAccessibilityElement *weak_root = nil;
  __weak MouiIosAccessibilityElement *weak_save = nil;
  __weak MouiIosAccessibilityElement *weak_status = nil;
  __weak MouiIosAccessibilityElement *weak_field = nil;
  __weak MouiIosAccessibilityElement *weak_checkbox = nil;
  __weak MouiIosAccessibilityElement *weak_disabled = nil;
  {
    @autoreleasepool {
      MouiIosAccessibilityBridge *bridge =
          [registry objectForKey:@(handle)];
      weak_bridge = bridge;
      if (bridge != nil) {
        weak_root = bridge->elements[@"root"];
        weak_save = bridge->elements[@"save"];
        weak_status = bridge->elements[@"status"];
        weak_field = bridge->elements[@"field"];
        weak_checkbox = bridge->elements[@"checkbox"];
        weak_disabled = bridge->elements[@"disabled"];
      }
      [bridge cleanup];
      [registry removeObjectForKey:@(handle)];
      bridge = nil;
    }
  }
  const BOOL bridge_disposed = weak_bridge == nil;
  (void)expected_ids;
  int32_t retained_element_count =
      (weak_root != nil ? 1 : 0) + (weak_save != nil ? 1 : 0) +
      (weak_status != nil ? 1 : 0) + (weak_field != nil ? 1 : 0) +
      (weak_checkbox != nil ? 1 : 0) + (weak_disabled != nil ? 1 : 0);
  const int32_t retained_bridge_count = bridge_disposed ? 0 : 1;
  const int32_t retained_runtime_object_count =
      retained_bridge_count + retained_element_count;
  const BOOL registry_removed =
      [registry objectForKey:@(handle)] == nil;
  const int32_t container_element_count_after_dispose =
      view == nil || view.accessibilityElements == nil
          ? 0
          : (int32_t)view.accessibilityElements.count;
  const BOOL container_detached =
      container_element_count_after_dispose == 0;
  const int32_t spawned_process_count = 0;
  const BOOL leaked_processes_observed = NO;
  return @{
    @"bridgeDisposed" : moui_ios_json_bool(bridge_disposed),
    @"containerDetached" : moui_ios_json_bool(container_detached),
    @"containerElementCountAfterDispose" :
        @(container_element_count_after_dispose),
    @"leakedProcessesObserved" :
        moui_ios_json_bool(leaked_processes_observed),
    @"processCleanupBoundary" :
        @"simulator-runner-validates-launch-exit-status-and-terminates-uninstalls-bundle",
    @"registryRemoved" : moui_ios_json_bool(registry_removed),
    @"retainedBridgeObjectCount" : @(retained_bridge_count),
    @"retainedElementObjectCount" : @(retained_element_count),
    @"retainedRuntimeObjectCount" : @(retained_runtime_object_count),
    @"spawnedProcessCount" : @(spawned_process_count),
  };
}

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
  @autoreleasepool {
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
}

extern "C" int32_t moui_ios_a11y_native_attach_container(uint64_t handle,
                                                         uint64_t view_handle) {
  @autoreleasepool {
    MouiIosAccessibilityBridge *bridge =
        [moui_ios_bridge_registry() objectForKey:@(handle)];
    if (bridge == nil) {
      return MOUI_A11Y_HOST_REJECTED;
    }
    UIView *view = (__bridge UIView *)(void *)view_handle;
    return [bridge attachContainerView:view] ? MOUI_A11Y_OK
                                            : MOUI_A11Y_HOST_REJECTED;
  }
}

extern "C" int32_t moui_ios_a11y_native_publish(uint64_t handle) {
  @autoreleasepool {
    MouiIosAccessibilityBridge *bridge =
        [moui_ios_bridge_registry() objectForKey:@(handle)];
    if (bridge == nil) {
      return MOUI_A11Y_HOST_REJECTED;
    }
    return [bridge publishSnapshot] ? MOUI_A11Y_OK : MOUI_A11Y_HOST_REJECTED;
  }
}

extern "C" int32_t moui_ios_a11y_native_announce(
    uint64_t handle, const uint8_t *node_id, int32_t node_id_len,
    int32_t has_node, const uint8_t *message, int32_t message_len,
    int32_t priority) {
  @autoreleasepool {
    MouiIosAccessibilityBridge *bridge =
        [moui_ios_bridge_registry() objectForKey:@(handle)];
    if (bridge == nil) {
      return MOUI_A11Y_HOST_REJECTED;
    }
    NSString *node = has_node
                         ? moui_ios_string_from_bytes(node_id, node_id_len)
                         : nil;
    NSString *text = moui_ios_string_from_bytes(message, message_len);
    return [bridge announceMessage:text nodeId:node priority:priority]
               ? MOUI_A11Y_OK
               : MOUI_A11Y_HOST_REJECTED;
  }
}

extern "C" int32_t moui_ios_a11y_native_focus(uint64_t handle,
                                              int32_t revision,
                                              const uint8_t *node_id,
                                              int32_t node_id_len) {
  @autoreleasepool {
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

extern "C" int32_t moui_ios_a11y_native_observe(uint64_t handle,
                                                uint64_t view_handle,
                                                uint8_t *out,
                                                int32_t out_bytes) {
  @autoreleasepool {
    MouiIosAccessibilityBridge *bridge =
        [moui_ios_bridge_registry() objectForKey:@(handle)];
    if (bridge == nil) {
      moui_ios_write_cstr(
          out, out_bytes,
          "runtime unavailable: native UIKit accessibility bridge is not "
          "registered");
      return 2;
    }
    if (NSClassFromString(@"UIAccessibilityElement") == Nil) {
      moui_ios_write_cstr(
          out, out_bytes,
          "runtime unavailable: UIAccessibilityElement class is not present");
      return 2;
    }
    UIView *view =
        (__bridge UIView *)(void *)(uintptr_t)view_handle;
    if (view == nil || ![view isKindOfClass:[UIView class]]) {
      moui_ios_write_cstr(
          out, out_bytes,
          "UIKit observation failed: the attached UIView container handle is "
          "invalid");
      return 3;
    }
    NSMutableArray<NSString *> *errors = [NSMutableArray array];
    NSDictionary *result =
        moui_ios_observe_runtime(bridge, view, errors);
    std::string serialization_error;
    if (!moui_ios_write_canonical_json(result, out, out_bytes,
                                       &serialization_error)) {
      return 3;
    }
    return [(NSNumber *)result[@"allExpectationsMet"] boolValue] ? 0 : 1;
  }
}

extern "C" int32_t moui_ios_a11y_native_cleanup_state(
    uint64_t handle, uint64_t view_handle, uint8_t *out, int32_t out_bytes) {
  @autoreleasepool {
    if ([moui_ios_bridge_registry() objectForKey:@(handle)] == nil) {
      moui_ios_write_cstr(
          out, out_bytes,
          "UIKit cleanup state unavailable: native bridge is not registered");
      return 2;
    }
    UIView *view =
        (__bridge UIView *)(void *)(uintptr_t)view_handle;
    if (view == nil || ![view isKindOfClass:[UIView class]]) {
      moui_ios_write_cstr(
          out, out_bytes,
          "UIKit cleanup state failed: container view handle is invalid");
      return 2;
    }
    NSDictionary *cleanup = moui_ios_cleanup_observation(handle, view);
    std::string serialization_error;
    if (!moui_ios_write_canonical_json(cleanup, out, out_bytes,
                                       &serialization_error)) {
      return 2;
    }
    const BOOL clean =
        [(NSNumber *)cleanup[@"bridgeDisposed"] boolValue] &&
        [(NSNumber *)cleanup[@"containerDetached"] boolValue] &&
        [(NSNumber *)cleanup[@"registryRemoved"] boolValue] &&
        [(NSNumber *)cleanup[@"retainedRuntimeObjectCount"] intValue] == 0 &&
        [(NSNumber *)cleanup[@"spawnedProcessCount"] intValue] == 0 &&
        ![(NSNumber *)cleanup[@"leakedProcessesObserved"] boolValue];
    return clean ? 0 : 1;
  }
}

extern "C" void moui_ios_a11y_native_dispose(uint64_t handle) {
  @autoreleasepool {
    MouiIosAccessibilityBridge *bridge =
        [moui_ios_bridge_registry() objectForKey:@(handle)];
    if (bridge != nil) {
      [bridge cleanup];
      [moui_ios_bridge_registry() removeObjectForKey:@(handle)];
    }
  }
}

#endif
