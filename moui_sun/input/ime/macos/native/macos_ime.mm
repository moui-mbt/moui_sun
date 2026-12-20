// macOS NSTextInputClient host bridge.
//
// Compiled by `moui_sun/build.mbtx` on macOS against system AppKit,
// Foundation, objc, and libc++ libraries. The bridge maps the protocol
// callbacks (setMarkedText, unmarkText, insertText, selectedRange,
// markedRange, firstRectForCharacterRange) into normalized IME events through
// the shared pure-C engine. Allocation and API probing are not input-method
// session or composition observations.

#import <AppKit/AppKit.h>
#import <Foundation/Foundation.h>

#include "../../host_engine/native/ime_engine.h"

#include <stdint.h>
#include <string.h>

@class MouiMacImeBridge;

static void moui_mac_ime_write_cstr(uint8_t *out, int32_t out_bytes,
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
  out[(int32_t)length] = 0;
}

static void moui_mac_ime_write_double_le(uint8_t *out, int32_t offset,
                                         double value) {
  uint64_t bits = 0;
  memcpy(&bits, &value, sizeof(bits));
  for (int32_t index = 0; index < 8; index++) {
    out[offset + index] = (uint8_t)((bits >> (index * 8)) & 0xFFU);
  }
}

static NSString *moui_mac_ime_string_from_id(id value) {
  if (value == nil) {
    return @"";
  }
  if ([value isKindOfClass:[NSString class]]) {
    return (NSString *)value;
  }
  if ([value isKindOfClass:[NSAttributedString class]]) {
    return [(NSAttributedString *)value string];
  }
  return @"";
}

static NSString *moui_mac_ime_string_from_bytes(const uint8_t *bytes,
                                                int32_t length) {
  if (bytes == NULL || length <= 0) {
    return @"";
  }
  NSString *value = [[NSString alloc] initWithBytes:(const void *)bytes
                                             length:(NSUInteger)length
                                           encoding:NSUTF8StringEncoding];
  return value == nil ? @"" : value;
}

static const char *moui_mac_ime_event_label(int32_t kind) {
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

@interface MouiMacImeBridge : NSObject <NSTextInputClient> {
 @public
  NSRange selectedRangeValue;
  NSRange markedRangeValue;
  NSString *markedTextValue;
  char lastReason[512];
  int32_t lastStatus;
  int32_t lastEventKind;
}
- (instancetype)init;
- (void)recordReason:(NSString *)reason status:(int32_t)status;
- (int32_t)acceptRawCode:(int32_t)rawCode
                   flags:(int32_t)flags
                     text:(NSString *)text
           caretPosition:(int32_t)caretPosition
               hasCaret:(int32_t)hasCaret;
- (void)setMarkedText:(id)string
          selectedRange:(NSRange)selectedRange
       replacementRange:(NSRange)replacementRange;
- (void)unmarkText;
- (void)insertText:(id)string replacementRange:(NSRange)replacementRange;
@end

@implementation MouiMacImeBridge

- (instancetype)init {
  self = [super init];
  if (self == nil) {
    return nil;
  }
  selectedRangeValue = NSMakeRange(0, 0);
  markedRangeValue = NSMakeRange(NSNotFound, 0);
  markedTextValue = @"";
  lastStatus = MOUI_IME_OK;
  lastEventKind = MOUI_IME_EVENT_UNKNOWN;
  strncpy(lastReason,
          "NSTextInputClient bridge allocated; no input-method session or "
          "composition observed",
          sizeof(lastReason) - 1);
  lastReason[sizeof(lastReason) - 1] = '\0';
  return self;
}

- (void)recordReason:(NSString *)reason status:(int32_t)status {
  lastStatus = status;
  const char *utf8 = reason == nil ? "" : [reason UTF8String];
  if (utf8 == NULL) {
    utf8 = "";
  }
  strncpy(lastReason, utf8, sizeof(lastReason) - 1);
  lastReason[sizeof(lastReason) - 1] = '\0';
}

- (int32_t)acceptRawCode:(int32_t)rawCode
                   flags:(int32_t)flags
                     text:(NSString *)text
           caretPosition:(int32_t)caretPosition
               hasCaret:(int32_t)hasCaret {
  int32_t textLength = text == nil ? 0 : (int32_t)text.length;
  int32_t status = moui_ime_core_validate_raw_event(
      MOUI_IME_PLATFORM_MACOS, rawCode, flags, textLength, caretPosition,
      hasCaret, 0);
  if (status != MOUI_IME_OK) {
    NSString *message =
        [NSString stringWithFormat:@"NSTextInputClient callback rejected: %s",
                                   moui_ime_core_native_error_kind(status)];
    [self recordReason:message status:status];
    lastEventKind = MOUI_IME_EVENT_UNKNOWN;
    return status;
  }
  lastEventKind =
      moui_ime_core_event_kind_for_raw(MOUI_IME_PLATFORM_MACOS, rawCode, flags);
  [self recordReason:@"NSTextInputClient callback mapped to normalized event; "
                      "no external input-method composition observation"
               status:MOUI_IME_OK];
  return MOUI_IME_OK;
}

- (void)setMarkedText:(id)string
          selectedRange:(NSRange)selectedRange
       replacementRange:(NSRange)replacementRange {
  (void)replacementRange;
  NSString *text = moui_mac_ime_string_from_id(string);
  int32_t caret = selectedRange.location == NSNotFound
                     ? (int32_t)text.length
                     : (int32_t)selectedRange.location;
  int32_t hasCaret = selectedRange.location == NSNotFound ? 0 : 1;
  if (text.length == 0) {
    markedRangeValue = NSMakeRange(NSNotFound, 0);
    markedTextValue = @"";
  } else {
    markedRangeValue = NSMakeRange(0, (NSUInteger)text.length);
    markedTextValue = [text copy];
  }
  [self acceptRawCode:MOUI_IME_MACOS_RAW_SET_MARKED_TEXT
                flags:0
                  text:text
        caretPosition:caret
            hasCaret:hasCaret];
}

- (void)unmarkText {
  markedRangeValue = NSMakeRange(NSNotFound, 0);
  markedTextValue = @"";
  [self acceptRawCode:MOUI_IME_MACOS_RAW_UNMARK_TEXT
                flags:0
                  text:@""
        caretPosition:0
            hasCaret:0];
}

- (void)insertText:(id)string replacementRange:(NSRange)replacementRange {
  NSString *text = moui_mac_ime_string_from_id(string);
  NSUInteger location =
      replacementRange.location == NSNotFound ? selectedRangeValue.location
                                              : replacementRange.location;
  selectedRangeValue = NSMakeRange(location + text.length, 0);
  markedRangeValue = NSMakeRange(NSNotFound, 0);
  markedTextValue = @"";
  [self acceptRawCode:MOUI_IME_MACOS_RAW_INSERT_TEXT
                flags:0
                  text:text
        caretPosition:(int32_t)selectedRangeValue.location
            hasCaret:1];
}

- (NSRange)selectedRange {
  [self acceptRawCode:MOUI_IME_MACOS_RAW_SELECTED_RANGE
                flags:0
                  text:nil
        caretPosition:(int32_t)selectedRangeValue.location
            hasCaret:1];
  return selectedRangeValue;
}

- (NSRange)markedRange {
  [self acceptRawCode:MOUI_IME_MACOS_RAW_MARKED_RANGE
                flags:0
                  text:markedTextValue
        caretPosition:0
            hasCaret:0];
  return markedRangeValue;
}

- (BOOL)hasMarkedText {
  return markedTextValue.length > 0 &&
         markedRangeValue.location != NSNotFound;
}

- (NSAttributedString *)attributedSubstringForProposedRange:(NSRange)range
                                                  actualRange:(NSRangePointer)
                                                                  actualRange {
  (void)range;
  if (actualRange != NULL) {
    *actualRange = NSMakeRange(NSNotFound, 0);
  }
  return nil;
}

- (NSRange)firstRectForCharacterRange:(NSRange)range
                            actualRange:(NSRangePointer)actualRange {
  [self acceptRawCode:MOUI_IME_MACOS_RAW_FIRST_RECT
                flags:0
                  text:nil
        caretPosition:(int32_t)range.location
            hasCaret:range.location == NSNotFound ? 0 : 1];
  if (actualRange != NULL) {
    *actualRange = range.length == 0
                       ? NSMakeRange(NSNotFound, 0)
                       : NSMakeRange(0, range.length);
  }
  // AppKit asks for a candidate anchor during composition, but this bounded
  // callback receives no renderer layout geometry. Never synthesize a caret
  // rectangle: expose the anchor as typed absent and return an empty rect.
  [self recordReason:@"firstRectForCharacterRange has no renderer geometry; "
                      "anchor is typed absent"
               status:MOUI_IME_OK];
  return NSMakeRect(0.0, 0.0, 0.0, 0.0);
}

- (NSUInteger)characterIndexForPoint:(NSPoint)point {
  (void)point;
  return NSNotFound;
}

- (void)doCommandBySelector:(SEL)selector {
  (void)selector;
}

- (NSArray *)validAttributesForMarkedText {
  return @[];
}

- (NSAttributedString *)attributedString {
  return [[NSAttributedString alloc] initWithString:markedTextValue ?: @""];
}

- (BOOL)drawsVerticallyForCharacterAtIndex:(NSUInteger)characterIndex {
  (void)characterIndex;
  return NO;
}

- (NSInteger)windowLevel {
  return 0;
}

@end

static NSMutableDictionary<NSNumber *, MouiMacImeBridge *> *
moui_mac_ime_bridge_registry(void) {
  static NSMutableDictionary<NSNumber *, MouiMacImeBridge *> *registry = nil;
  if (registry == nil) {
    registry = [[NSMutableDictionary alloc] init];
  }
  return registry;
}

static MouiMacImeBridge *moui_mac_ime_bridge(uint64_t handle) {
  return [moui_mac_ime_bridge_registry() objectForKey:@(handle)];
}

extern "C" int32_t moui_macos_ime_native_probe(uint8_t *out, int32_t out_bytes) {
  Class contextClass = NSClassFromString(@"NSTextInputContext");
  Protocol *clientProtocol = @protocol(NSTextInputClient);
  if (contextClass == Nil || clientProtocol == NULL) {
    moui_mac_ime_write_cstr(
        out, out_bytes,
        "macOS AppKit NSTextInputContext or NSTextInputClient protocol is "
        "unavailable");
    return 2;
  }
  moui_mac_ime_write_cstr(
      out, out_bytes,
      "macOS AppKit NSTextInputContext and NSTextInputClient protocol available; "
      "bridge compiled and linked; no input-method session or composition "
      "observed");
  return 1;
}

extern "C" uint64_t moui_macos_ime_native_create(void) {
  MouiMacImeBridge *bridge = [[MouiMacImeBridge alloc] init];
  if (bridge == nil) {
    return 0;
  }
  uint64_t handle = (uint64_t)(uintptr_t)(__bridge void *)bridge;
  [moui_mac_ime_bridge_registry() setObject:bridge forKey:@(handle)];
  return handle;
}

extern "C" int32_t moui_macos_ime_native_map_raw(
    uint64_t handle, int32_t raw_code, int32_t flags, int32_t text_length,
    int32_t caret_position, int32_t has_caret, int32_t segment_count,
    uint8_t *out, int32_t out_bytes) {
  MouiMacImeBridge *bridge = moui_mac_ime_bridge(handle);
  if (bridge == nil) {
    moui_mac_ime_write_cstr(out, out_bytes,
                            "macOS NSTextInputClient bridge handle is detached");
    return MOUI_IME_UNAVAILABLE;
  }
  int32_t status = moui_ime_core_validate_raw_event(
      MOUI_IME_PLATFORM_MACOS, raw_code, flags, text_length, caret_position,
      has_caret, segment_count);
  if (status != MOUI_IME_OK) {
    NSString *reason =
        [NSString stringWithFormat:@"NSTextInputClient raw callback rejected: %s",
                                   moui_ime_core_native_error_kind(status)];
    [bridge recordReason:reason status:status];
    return status;
  }
  int32_t kind = moui_ime_core_event_kind_for_raw(
      MOUI_IME_PLATFORM_MACOS, raw_code, flags);
  bridge->lastEventKind = kind;
  [bridge recordReason:@"NSTextInputClient raw callback mapped to normalized "
                        "event; no external composition observed"
                status:MOUI_IME_OK];
  moui_mac_ime_write_cstr(out, out_bytes, moui_mac_ime_event_label(kind));
  return MOUI_IME_OK;
}

extern "C" int32_t moui_macos_ime_native_anchor(
    uint64_t handle, int32_t available, int32_t prefer_selection,
    int32_t has_caret, double caret_x, double caret_y, double caret_width,
    double caret_height, int32_t has_selection_rect, double selection_x,
    double selection_y, double selection_width, double selection_height,
    double surface_x, double surface_y, double surface_height, uint8_t *out,
    int32_t out_bytes) {
  MouiMacImeBridge *bridge = moui_mac_ime_bridge(handle);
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
    [bridge recordReason:@"firstRectForCharacterRange has no renderer geometry; "
                          "anchor is typed absent"
                  status:MOUI_IME_OK];
    return MOUI_IME_ANCHOR_ABSENT;
  }
  if (anchorStatus != MOUI_IME_ANCHOR_PRESENT) {
    [bridge recordReason:@"firstRectForCharacterRange geometry is invalid; "
                          "anchor is typed invalid"
                  status:MOUI_IME_INVALID_GEOMETRY];
    return MOUI_IME_ANCHOR_INVALID;
  }
  MouiImeSurfaceGeometry surface = {surface_x, surface_y, surface_height};
  MouiImeRect screenRect = {0.0, 0.0, 0.0, 0.0};
  if (moui_ime_core_anchor_to_screen(MOUI_IME_PLATFORM_MACOS, surface,
                                     mapping.rect, &screenRect) != MOUI_IME_OK) {
    [bridge recordReason:@"AppKit screen mapping requires finite surface "
                          "coordinates and a positive surface height"
                  status:MOUI_IME_INVALID_GEOMETRY];
    return MOUI_IME_ANCHOR_INVALID;
  }
  if (out == NULL || out_bytes < 32) {
    return MOUI_IME_ANCHOR_INVALID;
  }
  moui_mac_ime_write_double_le(out, 0, screenRect.x);
  moui_mac_ime_write_double_le(out, 8, screenRect.y);
  moui_mac_ime_write_double_le(out, 16, screenRect.width);
  moui_mac_ime_write_double_le(out, 24, screenRect.height);
  [bridge recordReason:@"firstRectForCharacterRange mapped to a screen "
                        "candidate anchor; candidate UI rendering not observed"
                status:MOUI_IME_OK];
  return MOUI_IME_ANCHOR_PRESENT;
}

extern "C" int32_t moui_macos_ime_native_reason(uint64_t handle, uint8_t *out,
                                                int32_t out_bytes) {
  MouiMacImeBridge *bridge = moui_mac_ime_bridge(handle);
  if (bridge == nil) {
    moui_mac_ime_write_cstr(out, out_bytes,
                            "macOS NSTextInputClient bridge is not attached");
    return MOUI_IME_UNAVAILABLE;
  }
  moui_mac_ime_write_cstr(out, out_bytes, bridge->lastReason);
  return MOUI_IME_OK;
}

extern "C" void moui_macos_ime_native_dispose(uint64_t handle) {
  [moui_mac_ime_bridge_registry() removeObjectForKey:@(handle)];
}
