#import <TargetConditionals.h>

#if TARGET_OS_IPHONE

#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>
#import <CoreFoundation/CoreFoundation.h>

#include "../../host_engine/native/ime_engine.h"

#include <cmath>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string>
#include <string.h>

@class MouiSunIosImeBridge;

static void moui_ios_ime_write_cstr(uint8_t *out, int32_t out_bytes,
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

static void moui_ios_ime_write_double_le(uint8_t *out, int32_t offset,
                                         double value) {
  uint64_t bits = 0;
  memcpy(&bits, &value, sizeof(bits));
  for (int32_t index = 0; index < 8; index++) {
    out[offset + index] = (uint8_t)((bits >> (index * 8)) & 0xFFU);
  }
}

static NSString *moui_ios_ime_string_from_bytes(const uint8_t *bytes,
                                               int32_t length) {
  if (bytes == NULL || length <= 0) {
    return @"";
  }
  NSString *value = [[NSString alloc] initWithBytes:(const void *)bytes
                                             length:(NSUInteger)length
                                           encoding:NSUTF8StringEncoding];
  return value == nil ? @"" : value;
}

static NSString *moui_ios_ime_environment_value(const char *name) {
  const char *value = getenv(name);
  if (value == NULL || value[0] == '\0') {
    return @"unset";
  }
  NSString *string = [[NSString alloc] initWithBytes:(const void *)value
                                              length:strlen(value)
                                            encoding:NSUTF8StringEncoding];
  return string == nil ? @"unset" : string;
}

static const char *moui_ios_ime_event_label(int32_t kind) {
  switch (kind) {
    case MOUI_IME_EVENT_START:
      return "start";
    case MOUI_IME_EVENT_UPDATE:
      return "update";
    case MOUI_IME_EVENT_COMMIT:
      return "commit";
    case MOUI_IME_EVENT_CANCEL:
      return "cancel";
    case MOUI_IME_EVENT_END_COMPOSITION:
      return "end-composition";
    case MOUI_IME_EVENT_SELECTED_RANGE:
      return "selected-range";
    case MOUI_IME_EVENT_ANCHOR:
      return "anchor";
    default:
      return "unknown";
  }
}

@interface MouiSunIosImeTextPosition : UITextPosition {
  NSInteger _sunOffset;
}
- (instancetype)initWithOffset:(NSInteger)offset;
- (NSInteger)offset;
@end

@implementation MouiSunIosImeTextPosition

- (instancetype)initWithOffset:(NSInteger)offset {
  self = [super init];
  if (self != nil) {
    _sunOffset = offset;
  }
  return self;
}

- (NSInteger)offset {
  return _sunOffset;
}

@end

@interface MouiSunIosImeTextRange : UITextRange {
  UITextPosition *_sunStart;
  UITextPosition *_sunEnd;
}
- (instancetype)initWithStart:(UITextPosition *)start end:(UITextPosition *)end;
@end

@implementation MouiSunIosImeTextRange

- (instancetype)initWithStart:(UITextPosition *)start
                          end:(UITextPosition *)end {
  self = [super init];
  if (self != nil) {
    _sunStart = start;
    _sunEnd = end;
  }
  return self;
}

- (UITextPosition *)start {
  return _sunStart;
}

- (UITextPosition *)end {
  return _sunEnd;
}

- (BOOL)isEmpty {
  if ([_sunStart isKindOfClass:[MouiSunIosImeTextPosition class]] &&
      [_sunEnd isKindOfClass:[MouiSunIosImeTextPosition class]]) {
    return
        [(MouiSunIosImeTextPosition *)_sunStart offset] ==
        [(MouiSunIosImeTextPosition *)_sunEnd offset];
  }
  return _sunStart == _sunEnd;
}

@end

static MouiSunIosImeTextRange *moui_ios_ime_range(NSInteger location,
                                                  NSInteger length) {
  MouiSunIosImeTextPosition *start =
      [[MouiSunIosImeTextPosition alloc] initWithOffset:location];
  MouiSunIosImeTextPosition *end = [[MouiSunIosImeTextPosition alloc]
      initWithOffset:location + length];
  return [[MouiSunIosImeTextRange alloc] initWithStart:start end:end];
}

@interface MouiSunIosImeProofResponder : UITextField {
  NSString *_sunCommittedText;
  NSString *_sunMarkedText;
  UITextRange *_sunSelectedRange;
  UITextRange *_sunMarkedRange;
  CGRect _sunFirstRect;
  NSRange _sunActualRange;
}
- (instancetype)initWithInitialText:(NSString *)text;
@end

@interface NSObject (MouiSunIosImeCharacterRectProbe)
- (CGRect)firstRectForCharacterRange:(NSRange)range
                         actualRange:(NSRangePointer)actualRange;
@end

@implementation MouiSunIosImeProofResponder

- (instancetype)initWithInitialText:(NSString *)text {
  self = [super initWithFrame:CGRectZero];
  if (self != nil) {
    _sunCommittedText = text == nil ? @"" : [text copy];
    _sunMarkedText = @"";
    _sunMarkedRange = nil;
    _sunSelectedRange =
        moui_ios_ime_range((NSInteger)_sunCommittedText.length, 0);
    _sunFirstRect = CGRectMake(10.0, 20.0, 40.0, 18.0);
    _sunActualRange = NSMakeRange(0, 1);
  }
  return self;
}

- (UITextRange *)selectedTextRange {
  return _sunSelectedRange;
}

- (void)setSelectedTextRange:(UITextRange *)selectedTextRange {
  _sunSelectedRange = selectedTextRange;
}

- (UITextRange *)markedTextRange {
  return _sunMarkedRange;
}

- (void)setMarkedText:(NSString *)markedText
         selectedRange:(NSRange)selectionRange {
  _sunMarkedText = markedText == nil ? @"" : [markedText copy];
  if (_sunMarkedText.length == 0) {
    _sunMarkedRange = nil;
  } else {
    _sunMarkedRange =
        moui_ios_ime_range(0, (NSInteger)_sunMarkedText.length);
  }
  NSInteger textLength = (NSInteger)_sunMarkedText.length;
  NSInteger location = selectionRange.location == NSNotFound
                           ? textLength
                           : (NSInteger)selectionRange.location;
  NSInteger length = (NSInteger)selectionRange.length;
  if (location < 0) {
    location = 0;
  }
  if (location > textLength) {
    location = textLength;
  }
  if (length < 0) {
    length = 0;
  }
  if (length > textLength - location) {
    length = textLength - location;
  }
  _sunSelectedRange = moui_ios_ime_range(location, length);
}

- (void)unmarkText {
  _sunMarkedText = @"";
  _sunMarkedRange = nil;
  _sunSelectedRange =
      moui_ios_ime_range((NSInteger)_sunCommittedText.length, 0);
}

- (void)insertText:(NSString *)text {
  NSString *append = text == nil ? @"" : text;
  _sunCommittedText =
      [(_sunCommittedText == nil ? @"" : _sunCommittedText)
          stringByAppendingString:append];
  _sunMarkedText = @"";
  _sunMarkedRange = nil;
  _sunSelectedRange =
      moui_ios_ime_range((NSInteger)_sunCommittedText.length, 0);
}

- (NSString *)textInRange:(UITextRange *)range {
  if (range == nil) {
    return @"";
  }
  NSRange offsets = NSMakeRange(NSNotFound, 0);
  UITextPosition *start = range.start;
  UITextPosition *end = range.end;
  if ([start isKindOfClass:[MouiSunIosImeTextPosition class]] &&
      [end isKindOfClass:[MouiSunIosImeTextPosition class]]) {
    NSInteger location = [(MouiSunIosImeTextPosition *)start offset];
    NSInteger endOffset = [(MouiSunIosImeTextPosition *)end offset];
    if (location >= 0 && endOffset >= location) {
      offsets = NSMakeRange(location, endOffset - location);
    }
  }
  if (offsets.location == NSNotFound) {
    return @"";
  }
  NSString *base = _sunMarkedText.length > 0 ? _sunMarkedText
                                             : _sunCommittedText;
  NSInteger baseLength = (NSInteger)base.length;
  if (offsets.location > baseLength) {
    return @"";
  }
  NSInteger length = (NSInteger)offsets.length;
  if (length > baseLength - offsets.location) {
    length = baseLength - offsets.location;
  }
  return [base substringWithRange:NSMakeRange(offsets.location, length)];
}

- (CGRect)firstRectForCharacterRange:(NSRange)range
                         actualRange:(NSRangePointer)actualRange {
  _sunActualRange = range;
  _sunFirstRect = CGRectMake(10.0, 20.0, 40.0, 18.0);
  if (actualRange != NULL) {
    *actualRange = range;
  }
  return _sunFirstRect;
}

- (CGRect)firstRectForRange:(UITextRange *)range {
  (void)range;
  return _sunFirstRect;
}

- (CGRect)caretRectForPosition:(UITextPosition *)position {
  (void)position;
  return _sunFirstRect;
}

- (BOOL)hasMarkedText {
  return _sunMarkedText.length > 0 && _sunMarkedRange != nil;
}

- (NSString *)mouiCommittedTextValue {
  return _sunCommittedText;
}

- (NSString *)mouiMarkedTextValue {
  return _sunMarkedText;
}

- (CGRect)mouiFirstRectValue {
  return _sunFirstRect;
}

- (NSRange)mouiActualRangeValue {
  return _sunActualRange;
}

@end

static NSNumber *moui_ios_ime_json_bool(BOOL value) {
  return [NSNumber numberWithBool:value];
}

static void moui_ios_ime_json_append_ascii(NSMutableData *data,
                                           const char *bytes) {
  [data appendBytes:bytes length:strlen(bytes)];
}

static bool moui_ios_ime_json_append_string(NSMutableData *data, NSString *text,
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
  moui_ios_ime_json_append_ascii(data, "\"");
  const uint8_t *bytes = (const uint8_t *)utf8.bytes;
  for (NSUInteger index = 0; index < utf8.length; index++) {
    const uint8_t byte = bytes[index];
    switch (byte) {
      case 0x22:
        moui_ios_ime_json_append_ascii(data, "\\\"");
        break;
      case 0x5C:
        moui_ios_ime_json_append_ascii(data, "\\\\");
        break;
      case 0x08:
        moui_ios_ime_json_append_ascii(data, "\\b");
        break;
      case 0x0C:
        moui_ios_ime_json_append_ascii(data, "\\f");
        break;
      case 0x0A:
        moui_ios_ime_json_append_ascii(data, "\\n");
        break;
      case 0x0D:
        moui_ios_ime_json_append_ascii(data, "\\r");
        break;
      case 0x09:
        moui_ios_ime_json_append_ascii(data, "\\t");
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
  moui_ios_ime_json_append_ascii(data, "\"");
  return true;
}

static bool moui_ios_ime_json_append_number(NSMutableData *data,
                                            NSNumber *number,
                                            std::string *error) {
  if (CFGetTypeID((__bridge CFTypeRef)number) == CFBooleanGetTypeID()) {
    moui_ios_ime_json_append_ascii(data, [number boolValue] ? "true" : "false");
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
    moui_ios_ime_json_append_ascii(data, buffer);
    return true;
  }
  char buffer[64];
  snprintf(buffer, sizeof(buffer), "%lld", [number longLongValue]);
  moui_ios_ime_json_append_ascii(data, buffer);
  return true;
}

static bool moui_ios_ime_json_append_canonical(NSMutableData *data, id value,
                                               std::string *error) {
  if (value == [NSNull null]) {
    moui_ios_ime_json_append_ascii(data, "null");
    return true;
  }
  if ([value isKindOfClass:[NSString class]]) {
    return moui_ios_ime_json_append_string(data, value, error);
  }
  if ([value isKindOfClass:[NSNumber class]]) {
    return moui_ios_ime_json_append_number(data, value, error);
  }
  if ([value isKindOfClass:[NSArray class]]) {
    NSArray *items = (NSArray *)value;
    moui_ios_ime_json_append_ascii(data, "[");
    for (NSUInteger index = 0; index < items.count; index++) {
      if (index > 0) {
        moui_ios_ime_json_append_ascii(data, ",");
      }
      if (!moui_ios_ime_json_append_canonical(data, items[index], error)) {
        return false;
      }
    }
    moui_ios_ime_json_append_ascii(data, "]");
    return true;
  }
  if ([value isKindOfClass:[NSDictionary class]]) {
    NSDictionary *dictionary = (NSDictionary *)value;
    NSArray *rawKeys = dictionary.allKeys;
    for (id key in rawKeys) {
      if (![key isKindOfClass:[NSString class]]) {
        *error = "canonical JSON object key is not an NSString";
        return false;
      }
    }
    NSArray<NSString *> *keys = [(NSArray<NSString *> *)rawKeys
        sortedArrayUsingSelector:@selector(compare:)];
    moui_ios_ime_json_append_ascii(data, "{");
    for (NSUInteger index = 0; index < keys.count; index++) {
      NSString *key = keys[index];
      if (index > 0) {
        moui_ios_ime_json_append_ascii(data, ",");
      }
      if (!moui_ios_ime_json_append_string(data, key, error)) {
        return false;
      }
      moui_ios_ime_json_append_ascii(data, ":");
      if (!moui_ios_ime_json_append_canonical(data, dictionary[key], error)) {
        return false;
      }
    }
    moui_ios_ime_json_append_ascii(data, "}");
    return true;
  }
  *error = "canonical JSON value has an unsupported object type";
  return false;
}

static NSData *moui_ios_ime_canonical_json_data(id value, std::string *error) {
  NSMutableData *data = [NSMutableData data];
  if (!moui_ios_ime_json_append_canonical(data, value, error)) {
    return nil;
  }
  return [data copy];
}

static bool moui_ios_ime_write_canonical_json(id value, uint8_t *out,
                                              int32_t out_bytes,
                                              std::string *error) {
  if (out == NULL || out_bytes <= 0) {
    *error = "native observation output buffer is unavailable";
    return false;
  }
  std::string serialization_error;
  NSData *data = moui_ios_ime_canonical_json_data(value, &serialization_error);
  if (data == nil) {
    *error = serialization_error.empty()
                 ? "native canonical JSON serialization failed"
                 : serialization_error;
    moui_ios_ime_write_cstr(out, out_bytes, error->c_str());
    return false;
  }
  if (data.length + 1 > (NSUInteger)out_bytes) {
    *error = "native observation report exceeded the bounded output buffer";
    moui_ios_ime_write_cstr(out, out_bytes, error->c_str());
    return false;
  }
  memcpy(out, data.bytes, data.length);
  out[data.length] = 0;
  return true;
}

static NSDictionary *moui_ios_ime_range_json(NSRange range) {
  if (range.location == NSNotFound) {
    return nil;
  }
  return @{
    @"length" : @(range.length),
    @"location" : @(range.location),
  };
}

static NSDictionary *moui_ios_ime_rect_json(CGRect rect) {
  return @{
    @"height" : @(rect.size.height),
    @"width" : @(rect.size.width),
    @"x" : @(rect.origin.x),
    @"y" : @(rect.origin.y),
  };
}

static NSRange moui_ios_ime_range_offsets(id<UITextInput> responder,
                                          UITextRange *range) {
  if (responder == nil || range == nil) {
    return NSMakeRange(NSNotFound, 0);
  }
  UITextPosition *start = range.start;
  UITextPosition *end = range.end;
  if (start == nil || end == nil) {
    return NSMakeRange(NSNotFound, 0);
  }
  NSInteger location = NSNotFound;
  NSInteger endOffset = NSNotFound;
  if ([start isKindOfClass:[MouiSunIosImeTextPosition class]] &&
      [end isKindOfClass:[MouiSunIosImeTextPosition class]]) {
    location = [(MouiSunIosImeTextPosition *)start offset];
    endOffset = [(MouiSunIosImeTextPosition *)end offset];
  } else if ([responder respondsToSelector:@selector(beginningOfDocument)] &&
             [responder
             respondsToSelector:@selector(offsetFromPosition:toPosition:)]) {
    UITextPosition *base = responder.beginningOfDocument;
    if (base != nil) {
      location = [responder offsetFromPosition:base toPosition:start];
      endOffset = [responder offsetFromPosition:base toPosition:end];
    }
  }
  if (location < 0 || endOffset < location) {
    return NSMakeRange(NSNotFound, 0);
  }
  return NSMakeRange(location, endOffset - location);
}

static CGRect moui_ios_ime_first_rect_for_character_range(
    id<UITextInput> responder, NSRange range, NSRange *actual_range) {
  if (actual_range != NULL) {
    *actual_range = NSMakeRange(NSNotFound, 0);
  }
  if (responder == nil || range.location == NSNotFound) {
    return CGRectZero;
  }
  BOOL has_macos_style_selector =
      [responder respondsToSelector:@selector(firstRectForCharacterRange:
                                              actualRange:)];
  if (has_macos_style_selector) {
    NSRange actual = NSMakeRange(NSNotFound, 0);
    CGRect rect = [(id)responder firstRectForCharacterRange:range
                                                actualRange:&actual];
    if (actual_range != NULL) {
      *actual_range = actual;
    }
    return rect;
  }
  UITextRange *text_range = moui_ios_ime_range(range.location, range.length);
  CGRect rect = [responder firstRectForRange:text_range];
  if (actual_range != NULL) {
    *actual_range = range;
  }
  return rect;
}

@interface MouiSunIosImeBridge : NSObject {
 @public
  id<UITextInput> responder;
  BOOL attached;
  int32_t detachCount;
  int32_t mappedSetMarkedTextCount;
  int32_t mappedUnmarkTextCount;
  int32_t mappedInsertTextCount;
  int32_t mappedSelectedRangeCount;
  int32_t mappedMarkedRangeCount;
  int32_t mappedFirstRectCount;
  int32_t callbackErrorCount;
  CGRect lastFirstRect;
  NSRange lastActualRange;
  NSMutableArray<NSDictionary *> *steps;
  NSString *lastReason;
}
- (instancetype)init;
- (BOOL)attachResponder:(id)responderHandle;
- (BOOL)detachResponder;
- (void)cleanupBridge;
- (void)recordReason:(NSString *)reason;
- (NSDictionary *)currentState;
- (NSDictionary *)snapshotWithEventKind:(NSString *)eventKind
                                 status:(int32_t)status;
- (void)appendStepWithEventKind:(NSString *)eventKind status:(int32_t)status;
- (int32_t)mapRawCode:(int32_t)rawCode
                 flags:(int32_t)flags
                  text:(NSString *)text
            textLength:(int32_t)textLength
         caretPosition:(int32_t)caretPosition
               hasCaret:(int32_t)hasCaret
          selectedStart:(int32_t)selectedStart
             selectedEnd:(int32_t)selectedEnd;
- (NSDictionary *)queryObservation;
- (CGRect)firstRectForCharacterRange:(NSRange)range
                         actualRange:(NSRangePointer)actualRange;
@end

@implementation MouiSunIosImeBridge

- (instancetype)init {
  self = [super init];
  if (self == nil) {
    return nil;
  }
  responder = nil;
  attached = NO;
  detachCount = 0;
  mappedSetMarkedTextCount = 0;
  mappedUnmarkTextCount = 0;
  mappedInsertTextCount = 0;
  mappedSelectedRangeCount = 0;
  mappedMarkedRangeCount = 0;
  mappedFirstRectCount = 0;
  callbackErrorCount = 0;
  lastFirstRect = CGRectZero;
  lastActualRange = NSMakeRange(NSNotFound, 0);
  steps = [[NSMutableArray alloc] init];
  lastReason =
      @"UITextInput bridge allocated; no keyboard delivery, external input-method "
      @"session, or composition observed";
  return self;
}

- (void)recordReason:(NSString *)reason {
  lastReason = reason == nil ? @"unspecified bridge rejection" : [reason copy];
}

- (BOOL)attachResponder:(id)responderHandle {
  if (responderHandle == nil ||
      ![responderHandle isKindOfClass:[UIResponder class]] ||
      ![responderHandle conformsToProtocol:@protocol(UITextInput)]) {
    [self recordReason:@"UIKit UITextInput responder prerequisites are "
                      @"unavailable: object is not a conforming UIResponder"];
    return NO;
  }
  responder = (id<UITextInput>)responderHandle;
  attached = YES;
  NSRange actual = NSMakeRange(NSNotFound, 0);
  lastFirstRect = moui_ios_ime_first_rect_for_character_range(
      responder, NSMakeRange(0, 1), &actual);
  lastActualRange = actual;
  [self recordReason:@"UIKit UITextInput responder attached; bridge allocation "
                    @"and protocol calls are in-process only"];
  return YES;
}

- (CGRect)firstRectForCharacterRange:(NSRange)range
                         actualRange:(NSRangePointer)actualRange {
  NSRange actual = NSMakeRange(NSNotFound, 0);
  CGRect rect = moui_ios_ime_first_rect_for_character_range(
      responder, range, &actual);
  if (actualRange != NULL) {
    *actualRange = actual;
  }
  lastFirstRect = rect;
  lastActualRange = actual;
  return rect;
}

- (BOOL)detachResponder {
  if (!attached && responder == nil) {
    [self recordReason:@"UIKit UITextInput responder is already detached"];
    return NO;
  }
  responder = nil;
  attached = NO;
  detachCount += 1;
  [self recordReason:@"UIKit UITextInput responder detached"];
  return YES;
}

- (void)cleanupBridge {
  if (responder != nil) {
    responder = nil;
    attached = NO;
    detachCount += 1;
  }
  [steps removeAllObjects];
}

- (NSDictionary *)currentState {
  if (responder == nil) {
    return @{
      @"actualRange" : [NSNull null],
      @"firstRect" : [NSNull null],
      @"hasMarkedText" : moui_ios_ime_json_bool(NO),
      @"markedRange" : [NSNull null],
      @"markedText" : @"",
      @"selectedRange" : [NSNull null],
      @"selectedText" : @"",
    };
  }
  UITextRange *selected = responder.selectedTextRange;
  UITextRange *marked = responder.markedTextRange;
  NSRange selectedRange = moui_ios_ime_range_offsets(responder, selected);
  NSRange markedRange = moui_ios_ime_range_offsets(responder, marked);
  NSString *markedText =
      marked == nil ? @"" : ([responder textInRange:marked] ?: @"");
  NSString *selectedText =
      selected == nil ? @"" : ([responder textInRange:selected] ?: @"");
  NSDictionary *selectedRangeJson = moui_ios_ime_range_json(selectedRange);
  NSDictionary *markedRangeJson = moui_ios_ime_range_json(markedRange);
  return @{
    @"actualRange" : moui_ios_ime_range_json(lastActualRange) == nil
                        ? [NSNull null]
                        : moui_ios_ime_range_json(lastActualRange),
    @"firstRect" : moui_ios_ime_rect_json(lastFirstRect),
    @"hasMarkedText" :
        moui_ios_ime_json_bool(marked != nil && markedRange.location != NSNotFound),
    @"markedRange" : markedRangeJson == nil ? [NSNull null] : markedRangeJson,
    @"markedText" : markedText,
    @"selectedRange" : selectedRangeJson == nil ? [NSNull null] : selectedRangeJson,
    @"selectedText" : selectedText,
  };
}

- (NSDictionary *)snapshotWithEventKind:(NSString *)eventKind
                                 status:(int32_t)status {
  NSMutableDictionary *snapshot =
      [[self currentState] mutableCopy];
  snapshot[@"callbackStatus"] = @(status);
  snapshot[@"eventKind"] = eventKind == nil ? @"unknown" : eventKind;
  return [snapshot copy];
}

- (void)appendStepWithEventKind:(NSString *)eventKind status:(int32_t)status {
  [steps addObject:[self snapshotWithEventKind:eventKind status:status]];
}

- (int32_t)mapRawCode:(int32_t)rawCode
                 flags:(int32_t)flags
                  text:(NSString *)text
            textLength:(int32_t)textLength
         caretPosition:(int32_t)caretPosition
               hasCaret:(int32_t)hasCaret
          selectedStart:(int32_t)selectedStart
             selectedEnd:(int32_t)selectedEnd {
  int32_t status = moui_ime_core_validate_raw_event(
      MOUI_IME_PLATFORM_IOS, rawCode, flags, textLength, caretPosition,
      hasCaret, 0);
  if (status != MOUI_IME_OK) {
    [self recordReason:[NSString stringWithFormat:
        @"iOS UITextInput raw callback rejected: %s",
        moui_ime_core_native_error_kind(status)]];
    return status;
  }
  if (!attached || responder == nil) {
    [self recordReason:@"UIKit UITextInput responder is not attached"];
    return MOUI_IME_UNAVAILABLE;
  }
  int32_t kind =
      moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_IOS, rawCode, flags);
  switch (rawCode) {
    case MOUI_IME_IOS_RAW_SET_MARKED_TEXT: {
      NSInteger textLengthUtf16 = (NSInteger)(text == nil ? @"" : text).length;
      NSInteger rangeStart = selectedStart;
      NSInteger rangeEnd = selectedEnd;
      if (rangeStart < 0) {
        rangeStart = hasCaret ? caretPosition : -1;
        rangeEnd = rangeStart;
      }
      if (rangeEnd < 0) {
        rangeEnd = rangeStart;
      }
      if (rangeStart < 0 || rangeEnd < rangeStart ||
          rangeEnd > textLengthUtf16) {
        callbackErrorCount += 1;
        [self recordReason:@"setMarkedText selectedRange is outside the marked "
                          @"text bounds"];
        return MOUI_IME_INVALID_RANGE;
      }
      [responder setMarkedText:text
                 selectedRange:NSMakeRange(rangeStart, rangeEnd - rangeStart)];
      mappedSetMarkedTextCount += 1;
      break;
    }
    case MOUI_IME_IOS_RAW_UNMARK_TEXT:
      [responder unmarkText];
      mappedUnmarkTextCount += 1;
      break;
    case MOUI_IME_IOS_RAW_INSERT_TEXT:
      [responder insertText:text];
      mappedInsertTextCount += 1;
      break;
    case MOUI_IME_IOS_RAW_SELECTED_RANGE:
      (void)[responder selectedTextRange];
      mappedSelectedRangeCount += 1;
      break;
    case MOUI_IME_IOS_RAW_MARKED_RANGE:
      (void)[responder markedTextRange];
      mappedMarkedRangeCount += 1;
      break;
    case MOUI_IME_IOS_RAW_FIRST_RECT: {
      NSRange actual = NSMakeRange(NSNotFound, 0);
      lastFirstRect =
          [self firstRectForCharacterRange:NSMakeRange(0, 1)
                               actualRange:&actual];
      mappedFirstRectCount += 1;
      break;
    }
    default:
      [self recordReason:@"iOS UITextInput raw callback is not mapped"];
      return MOUI_IME_INVALID_PLATFORM_EVENT;
  }
  NSString *eventLabel =
      [NSString stringWithUTF8String:moui_ios_ime_event_label(kind)];
  [self appendStepWithEventKind:eventLabel status:MOUI_IME_OK];
  [self recordReason:[NSString stringWithFormat:
      @"UIKit UITextInput mapped to normalized event %s; in-process only",
      moui_ios_ime_event_label(kind)]];
  return MOUI_IME_OK;
}

- (NSDictionary *)queryObservation {
  NSRange actual = NSMakeRange(NSNotFound, 0);
  lastFirstRect = [self firstRectForCharacterRange:NSMakeRange(0, 1)
                                       actualRange:&actual];
  if (responder != nil) {
    lastActualRange = actual;
  }
  NSDictionary *current = responder == nil ? [self currentState]
                                           : [self currentState];
  BOOL conforms =
      responder != nil &&
      [responder conformsToProtocol:@protocol(UITextInput)];
  NSDictionary *bridge = @{
    @"attached" : moui_ios_ime_json_bool(attached),
    @"callbackErrorCount" : @(callbackErrorCount),
    @"detachCount" : @(detachCount),
    @"mappedCallbackCounts" : @{
      @"firstRect" : @(mappedFirstRectCount),
      @"insertText" : @(mappedInsertTextCount),
      @"markedRange" : @(mappedMarkedRangeCount),
      @"selectedRange" : @(mappedSelectedRangeCount),
      @"setMarkedText" : @(mappedSetMarkedTextCount),
      @"unmarkText" : @(mappedUnmarkTextCount),
    },
    @"responderClass" : responder == nil ? @"" : NSStringFromClass([responder class]),
    @"responderConformsToUITextInput" :
        moui_ios_ime_json_bool(conforms),
  };
  NSDictionary *runtime = @{
    @"deviceModel" : UIDevice.currentDevice.model == nil
                        ? @"" : UIDevice.currentDevice.model,
    @"iosVersion" : UIDevice.currentDevice.systemVersion == nil
                       ? @"" : UIDevice.currentDevice.systemVersion,
    @"simulatorDeviceName" :
        moui_ios_ime_environment_value("MOUI_IOS_SIMULATOR_DEVICE_NAME"),
    @"simulatorRuntimeIdentifier" :
        moui_ios_ime_environment_value("MOUI_IOS_SIMULATOR_RUNTIME_IDENTIFIER"),
    @"uikitClass" : @"UIResponder",
    @"uikitClassAvailable" :
        moui_ios_ime_json_bool(NSClassFromString(@"UIResponder") != Nil),
    @"uikitFieldClass" : @"UITextField",
    @"uikitFieldClassAvailable" :
        moui_ios_ime_json_bool(NSClassFromString(@"UITextField") != Nil),
    @"uikitProtocol" : @"UITextInput",
    @"uikitProtocolAvailable" :
        moui_ios_ime_json_bool(NSProtocolFromString(@"UITextInput") != NULL),
  };
  NSDictionary *observation = @{
    @"bridge" : bridge,
    @"current" : current,
    @"runtime" : runtime,
    @"steps" : [steps copy],
  };
  NSArray<NSString *> *errors =
      callbackErrorCount == 0 && attached && conforms && steps.count > 0
          ? @[]
          : @[ @"UIKit UITextInput bridge observation did not meet prerequisites" ];
  return @{
    @"allExpectationsMet" : moui_ios_ime_json_bool(errors.count == 0),
    @"errors" : errors,
    @"observation" : observation,
  };
}

@end

static NSMutableDictionary<NSNumber *, MouiSunIosImeBridge *> *
moui_ios_ime_bridge_registry(void) {
  static NSMutableDictionary<NSNumber *, MouiSunIosImeBridge *> *registry = nil;
  if (registry == nil) {
    registry = [[NSMutableDictionary alloc] init];
  }
  return registry;
}

static NSMutableDictionary<NSNumber *, MouiSunIosImeProofResponder *> *
moui_ios_ime_proof_responder_registry(void) {
  static NSMutableDictionary<NSNumber *, MouiSunIosImeProofResponder *> *
      registry = nil;
  if (registry == nil) {
    registry = [[NSMutableDictionary alloc] init];
  }
  return registry;
}

static NSMutableSet<NSNumber *> *moui_ios_ime_detached_handles(void) {
  static NSMutableSet<NSNumber *> *handles = nil;
  if (handles == nil) {
    handles = [[NSMutableSet alloc] init];
  }
  return handles;
}

static MouiSunIosImeBridge *moui_ios_ime_bridge(uint64_t handle) {
  return [moui_ios_ime_bridge_registry() objectForKey:@(handle)];
}

extern "C" int32_t moui_ios_ime_native_probe(uint8_t *out, int32_t out_bytes) {
  Class responderClass = NSClassFromString(@"UIResponder");
  Class fieldClass = NSClassFromString(@"UITextField");
  Protocol *textInputProtocol = NSProtocolFromString(@"UITextInput");
  if (responderClass == Nil || fieldClass == Nil ||
      textInputProtocol == NULL) {
    moui_ios_ime_write_cstr(
        out, out_bytes,
        "runtime unavailable: UIKit UIResponder/UITextField class or UITextInput "
        "protocol is not present");
    return 2;
  }
  moui_ios_ime_write_cstr(
      out, out_bytes,
      "UIKit UIResponder/UITextField class and UITextInput protocol available; "
      "bridge compiled and linked; no keyboard delivery, external input-method "
      "session, or composition observed");
  return 1;
}

extern "C" uint64_t moui_ios_ime_native_create(void) {
  @autoreleasepool {
    MouiSunIosImeBridge *bridge = [[MouiSunIosImeBridge alloc] init];
    if (bridge == nil) {
      return 0;
    }
    uint64_t handle = (uint64_t)(uintptr_t)(__bridge void *)bridge;
    [moui_ios_ime_bridge_registry() setObject:bridge forKey:@(handle)];
    return handle;
  }
}

extern "C" uint64_t moui_ios_ime_native_proof_responder_create(void) {
  @autoreleasepool {
    MouiSunIosImeProofResponder *responder =
        [[MouiSunIosImeProofResponder alloc] initWithInitialText:@"hello "];
    if (responder == nil) {
      return 0;
    }
    uint64_t handle = (uint64_t)(uintptr_t)(__bridge void *)responder;
    [moui_ios_ime_proof_responder_registry() setObject:responder forKey:@(handle)];
    return handle;
  }
}

extern "C" void moui_ios_ime_native_proof_responder_release(uint64_t handle) {
  [moui_ios_ime_proof_responder_registry() removeObjectForKey:@(handle)];
}

extern "C" int32_t moui_ios_ime_native_attach(uint64_t handle,
                                              uint64_t responder_handle) {
  @autoreleasepool {
    MouiSunIosImeBridge *bridge = moui_ios_ime_bridge(handle);
    if (bridge == nil) {
      return MOUI_IME_UNAVAILABLE;
    }
    id responder = (__bridge id)(void *)(uintptr_t)responder_handle;
    return [bridge attachResponder:responder] ? MOUI_IME_OK
                                              : MOUI_IME_UNAVAILABLE;
  }
}

extern "C" int32_t moui_ios_ime_native_detach(uint64_t handle) {
  @autoreleasepool {
    MouiSunIosImeBridge *bridge = moui_ios_ime_bridge(handle);
    if (bridge == nil) {
      return MOUI_IME_UNAVAILABLE;
    }
    if (![bridge detachResponder]) {
      return MOUI_IME_UNAVAILABLE;
    }
    [moui_ios_ime_detached_handles() addObject:@(handle)];
    return MOUI_IME_OK;
  }
}

extern "C" int32_t moui_ios_ime_native_map_raw(
    uint64_t handle, int32_t raw_code, int32_t flags,
    const uint8_t *text_bytes, int32_t text_bytes_length, int32_t text_length,
    int32_t caret_position, int32_t has_caret, int32_t selected_start,
    int32_t selected_end, int32_t segment_count, uint8_t *out,
    int32_t out_bytes) {
  @autoreleasepool {
    MouiSunIosImeBridge *bridge = moui_ios_ime_bridge(handle);
    if (bridge == nil) {
      moui_ios_ime_write_cstr(out, out_bytes,
                              "iOS UITextInput bridge handle is detached");
      return MOUI_IME_UNAVAILABLE;
    }
    int32_t status = moui_ime_core_validate_raw_event(
        MOUI_IME_PLATFORM_IOS, raw_code, flags, text_length, caret_position,
        has_caret, segment_count);
    if (status != MOUI_IME_OK) {
      NSString *reason = [NSString stringWithFormat:
          @"iOS UITextInput raw callback rejected: %s",
          moui_ime_core_native_error_kind(status)];
      [bridge recordReason:reason];
      return status;
    }
    NSString *text =
        moui_ios_ime_string_from_bytes(text_bytes, text_bytes_length);
    status = [bridge mapRawCode:raw_code
                          flags:flags
                           text:text
                     textLength:text_length
                  caretPosition:caret_position
                        hasCaret:has_caret
                   selectedStart:selected_start
                      selectedEnd:selected_end];
    if (status != MOUI_IME_OK) {
      moui_ios_ime_write_cstr(out, out_bytes,
                              bridge->lastReason == nil
                                  ? "iOS UITextInput raw callback failed"
                                  : bridge->lastReason.UTF8String);
      return status;
    }
    int32_t kind =
        moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_IOS, raw_code, flags);
    moui_ios_ime_write_cstr(out, out_bytes, moui_ios_ime_event_label(kind));
    return MOUI_IME_OK;
  }
}

extern "C" int32_t moui_ios_ime_native_anchor(
    uint64_t handle, int32_t available, int32_t prefer_selection,
    int32_t has_caret, double caret_x, double caret_y, double caret_width,
    double caret_height, int32_t has_selection_rect, double selection_x,
    double selection_y, double selection_width, double selection_height,
    double surface_x, double surface_y, double surface_height, uint8_t *out,
    int32_t out_bytes) {
  MouiSunIosImeBridge *bridge = moui_ios_ime_bridge(handle);
  if (bridge == nil) {
    return MOUI_IME_ANCHOR_INVALID;
  }
  MouiImeRect caretRect = {caret_x, caret_y, caret_width, caret_height};
  MouiImeRect selectionRect = {
      selection_x, selection_y, selection_width, selection_height};
  MouiImeAnchorMapping mapping = {MOUI_IME_ANCHOR_ABSENT, 0,
                                  {0.0, 0.0, 0.0, 0.0}};
  int32_t anchorStatus = moui_ime_core_anchor_from_rects(
      available, prefer_selection, has_caret, caretRect,
      has_selection_rect ? &selectionRect : NULL,
      has_selection_rect ? 1 : 0, &mapping);
  if (anchorStatus == MOUI_IME_ANCHOR_ABSENT) {
    [bridge recordReason:@"UITextInput firstRectForCharacterRange has no "
                          @"renderer geometry; anchor is typed absent"];
    return MOUI_IME_ANCHOR_ABSENT;
  }
  if (anchorStatus != MOUI_IME_ANCHOR_PRESENT) {
    [bridge recordReason:@"UITextInput firstRectForCharacterRange geometry is "
                          @"invalid; anchor is typed invalid"];
    return MOUI_IME_ANCHOR_INVALID;
  }
  MouiImeSurfaceGeometry surface = {surface_x, surface_y, surface_height};
  MouiImeRect screenRect = {0.0, 0.0, 0.0, 0.0};
  if (moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_IOS, surface,
                                     mapping.rect, &screenRect) != MOUI_IME_OK) {
    [bridge recordReason:@"UIKit screen mapping requires finite surface "
                          @"coordinates and a positive surface height"];
    return MOUI_IME_ANCHOR_INVALID;
  }
  if (out == NULL || out_bytes < 32) {
    return MOUI_IME_ANCHOR_INVALID;
  }
  moui_ios_ime_write_double_le(out, 0, screenRect.x);
  moui_ios_ime_write_double_le(out, 8, screenRect.y);
  moui_ios_ime_write_double_le(out, 16, screenRect.width);
  moui_ios_ime_write_double_le(out, 24, screenRect.height);
  [bridge recordReason:@"UITextInput firstRectForCharacterRange mapped to a "
                        @"screen candidate anchor; candidate UI rendering not "
                        @"observed"];
  return MOUI_IME_ANCHOR_PRESENT;
}

extern "C" int32_t moui_ios_ime_native_reason(uint64_t handle, uint8_t *out,
                                              int32_t out_bytes) {
  MouiSunIosImeBridge *bridge = moui_ios_ime_bridge(handle);
  if (bridge == nil) {
    moui_ios_ime_write_cstr(out, out_bytes,
                            "iOS UITextInput bridge is not registered");
    return MOUI_IME_UNAVAILABLE;
  }
  moui_ios_ime_write_cstr(
      out, out_bytes, bridge->lastReason == nil ? "" : bridge->lastReason.UTF8String);
  return MOUI_IME_OK;
}

extern "C" int32_t moui_ios_ime_native_query(uint64_t handle, uint8_t *out,
                                             int32_t out_bytes) {
  @autoreleasepool {
    MouiSunIosImeBridge *bridge = moui_ios_ime_bridge(handle);
    if (bridge == nil) {
      moui_ios_ime_write_cstr(
          out, out_bytes,
          "runtime unavailable: native UIKit UITextInput bridge is not registered");
      return 2;
    }
    NSDictionary *observation = [bridge queryObservation];
    std::string serialization_error;
    if (!moui_ios_ime_write_canonical_json(observation, out, out_bytes,
                                           &serialization_error)) {
      return 1;
    }
    return [(NSNumber *)observation[@"allExpectationsMet"] boolValue] ? 0 : 1;
  }
}

extern "C" int32_t moui_ios_ime_native_cleanup_state(
    uint64_t handle, uint64_t responder_handle, uint8_t *out, int32_t out_bytes) {
  @autoreleasepool {
    NSMutableDictionary<NSNumber *, MouiSunIosImeBridge *> *registry =
        moui_ios_ime_bridge_registry();
    MouiSunIosImeBridge *bridge = [registry objectForKey:@(handle)];
    int32_t callback_errors = 0;
    if (bridge != nil) {
      callback_errors = bridge->callbackErrorCount;
      if (bridge->responder != nil) {
        bridge->responder = nil;
        bridge->attached = NO;
        bridge->detachCount += 1;
        [moui_ios_ime_detached_handles() addObject:@(handle)];
      }
      [bridge cleanupBridge];
      [registry removeObjectForKey:@(handle)];
      bridge = nil;
    }
    [moui_ios_ime_proof_responder_registry() removeObjectForKey:@(responder_handle)];
    const BOOL bridge_disposed = [registry objectForKey:@(handle)] == nil;
    const BOOL responder_detached =
        [moui_ios_ime_detached_handles() containsObject:@(handle)];
    int32_t retained_responders = 0;
    for (MouiSunIosImeBridge *live in registry.allValues) {
      if (live->responder != nil) {
        retained_responders += 1;
      }
    }
    NSDictionary *cleanup = @{
      @"bridgeDisposed" : moui_ios_ime_json_bool(bridge_disposed),
      @"callbackErrorCount" : @(callback_errors),
      @"detachObserved" : moui_ios_ime_json_bool(responder_detached),
      @"disposedHandleCount" : @(0),
      @"processCleanupBoundary" :
          @"simulator-runner-validates-launch-exit-status-and-terminates-uninstalls-bundle",
      @"registryRemoved" : moui_ios_ime_json_bool(bridge_disposed),
      @"retainedBridgeObjectCount" : @((int32_t)registry.count),
      @"retainedHandleCount" : @((int32_t)registry.count),
      @"retainedResponderObjectCount" :
          @((int32_t)moui_ios_ime_proof_responder_registry().count +
            retained_responders),
    };
    std::string serialization_error;
    if (!moui_ios_ime_write_canonical_json(cleanup, out, out_bytes,
                                           &serialization_error)) {
      return 2;
    }
    const BOOL clean =
        bridge_disposed && responder_detached &&
        [(NSNumber *)cleanup[@"callbackErrorCount"] intValue] == 0 &&
        [(NSNumber *)cleanup[@"retainedBridgeObjectCount"] intValue] == 0 &&
        [(NSNumber *)cleanup[@"retainedHandleCount"] intValue] == 0 &&
        [(NSNumber *)cleanup[@"retainedResponderObjectCount"] intValue] == 0;
    return clean ? 0 : 1;
  }
}

extern "C" void moui_ios_ime_native_dispose(uint64_t handle) {
  @autoreleasepool {
    MouiSunIosImeBridge *bridge = moui_ios_ime_bridge(handle);
    if (bridge != nil) {
      if (bridge->responder != nil) {
        bridge->responder = nil;
        bridge->attached = NO;
        bridge->detachCount += 1;
        [moui_ios_ime_detached_handles() addObject:@(handle)];
      }
      [bridge cleanupBridge];
      [moui_ios_ime_bridge_registry() removeObjectForKey:@(handle)];
    }
  }
}

#endif
