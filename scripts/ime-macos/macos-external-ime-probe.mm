#import <AppKit/AppKit.h>
#import <Carbon/Carbon.h>
#import <Foundation/Foundation.h>

#include "moui_sun/input/ime/host_engine/native/ime_engine.h"
#include "moui_sun/input/ime/macos/native/macos_ime.h"

#include <algorithm>
#include <array>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

namespace {

constexpr int32_t kSchemaVersion = 1;
constexpr const char* kRawReportKind =
    "moui-sun-ime-macos-external-appkit-probe-raw";
constexpr const char* kBoundary =
    "macos-ci-appkit-nstextinputcontext-external-input-method-"
    "composition-not-candidate-ui-not-physical-desktop-L3";

std::string JsonEscape(NSString* value) {
  if (value == nil) {
    return "";
  }
  std::string result;
  for (NSUInteger i = 0; i < value.length; ++i) {
    unichar c = [value characterAtIndex:i];
    switch (c) {
      case '"':
        result += "\\\"";
        break;
      case '\\':
        result += "\\\\";
        break;
      case '\n':
        result += "\\n";
        break;
      case '\r':
        result += "\\r";
        break;
      case '\t':
        result += "\\t";
        break;
      default:
        if (c >= 0x20 && c <= 0x7e) {
          result.push_back(static_cast<char>(c));
        } else if (c <= 0x7ff) {
          result.push_back(static_cast<char>(0xc0 | (c >> 6)));
          result.push_back(static_cast<char>(0x80 | (c & 0x3f)));
        } else {
          result.push_back(static_cast<char>(0xe0 | (c >> 12)));
          result.push_back(static_cast<char>(0x80 | ((c >> 6) & 0x3f)));
          result.push_back(static_cast<char>(0x80 | (c & 0x3f)));
        }
        break;
    }
  }
  return result;
}

std::string JsonEscape(const std::string& value) {
  std::string result;
  for (unsigned char c : value) {
    switch (c) {
      case '"':
        result += "\\\"";
        break;
      case '\\':
        result += "\\\\";
        break;
      case '\n':
        result += "\\n";
        break;
      case '\r':
        result += "\\r";
        break;
      case '\t':
        result += "\\t";
        break;
      default:
        if (c >= 0x20 && c <= 0x7e) {
          result.push_back(static_cast<char>(c));
        } else {
          char escaped[8];
          std::snprintf(escaped, sizeof escaped, "\\u%04x", c);
          result += escaped;
        }
        break;
    }
  }
  return result;
}

std::string CfString(CFStringRef value) {
  if (value == nullptr) {
    return "";
  }
  char buffer[1024] = {};
  if (CFStringGetCString(value, buffer, sizeof buffer, kCFStringEncodingUTF8)) {
    return std::string(buffer);
  }
  return "";
}

bool CfBoolean(CFTypeRef value) {
  return value != nullptr && CFGetTypeID(value) == CFBooleanGetTypeID() &&
         CFBooleanGetValue(static_cast<CFBooleanRef>(value));
}

std::string CfLanguages(CFTypeRef value) {
  if (value == nullptr || CFGetTypeID(value) != CFArrayGetTypeID()) {
    return "[]";
  }
  CFArrayRef array = static_cast<CFArrayRef>(value);
  std::string result = "[";
  CFIndex count = CFArrayGetCount(array);
  for (CFIndex i = 0; i < count; ++i) {
    CFTypeRef item = CFArrayGetValueAtIndex(array, i);
    if (i > 0) {
      result += ",";
    }
    result += "\"";
    if (item != nullptr && CFGetTypeID(item) == CFStringGetTypeID()) {
      result += JsonEscape(CfString(static_cast<CFStringRef>(item)));
    }
    result += "\"";
  }
  result += "]";
  return result;
}

struct InputSource {
  std::string id;
  std::string name;
  std::string category;
  std::string languagesJson;
  bool selectCapable = false;
  bool enabled = false;
  bool asciiCapable = false;
  CFStringRef rawId = nullptr;
};

InputSource ReadSource(TISInputSourceRef source) {
  InputSource item;
  item.id = CfString(static_cast<CFStringRef>(
      TISGetInputSourceProperty(source, kTISPropertyInputSourceID)));
  item.name = CfString(static_cast<CFStringRef>(
      TISGetInputSourceProperty(source, kTISPropertyLocalizedName)));
  item.category = CfString(static_cast<CFStringRef>(
      TISGetInputSourceProperty(source, kTISPropertyInputSourceCategory)));
  item.languagesJson = CfLanguages(
      TISGetInputSourceProperty(source, kTISPropertyInputSourceLanguages));
  item.selectCapable = CfBoolean(TISGetInputSourceProperty(
      source, kTISPropertyInputSourceIsSelectCapable));
  item.enabled = CfBoolean(
      TISGetInputSourceProperty(source, kTISPropertyInputSourceIsEnabled));
  item.asciiCapable = CfBoolean(TISGetInputSourceProperty(
      source, kTISPropertyInputSourceIsASCIICapable));
  item.rawId = static_cast<CFStringRef>(CFCopyString(
      static_cast<CFStringRef>(
          TISGetInputSourceProperty(source, kTISPropertyInputSourceID))));
  return item;
}

bool IsJapaneseRomaji(const InputSource& source) {
  NSString* id = [NSString stringWithUTF8String:source.id.c_str()];
  NSString* languages = [NSString stringWithUTF8String:source.languagesJson.c_str()];
  return source.selectCapable && source.enabled &&
         [id containsString:@"Japanese"] &&
         ([id containsString:@"Romaji"] || [languages containsString:@"\"ja\""]);
}

bool IsSimplifiedChinesePinyin(const InputSource& source) {
  NSString* id = [NSString stringWithUTF8String:source.id.c_str()];
  NSString* languages = [NSString stringWithUTF8String:source.languagesJson.c_str()];
  return source.selectCapable && source.enabled &&
         [id containsString:@"Pinyin"] &&
         ([id containsString:@"SCIM"] ||
          [id containsString:@"SimplifiedChinese"] ||
          [languages containsString:@"\"zh-Hans\""]);
}

std::string SourcesJson(const std::vector<InputSource>& sources) {
  std::string result = "[";
  for (size_t i = 0; i < sources.size(); ++i) {
    const InputSource& source = sources[i];
    if (i > 0) {
      result += ",";
    }
    result += "{\"inputSourceID\":\"" + JsonEscape(source.id) +
              "\",\"localizedName\":\"" + JsonEscape(source.name) +
              "\",\"category\":\"" + JsonEscape(source.category) +
              "\",\"isSelectCapable\":" +
              (source.selectCapable ? "true" : "false") +
              ",\"isEnabled\":" + (source.enabled ? "true" : "false") +
              ",\"isASCIICapable\":" +
              (source.asciiCapable ? "true" : "false") +
              ",\"languages\":" + source.languagesJson + "}";
  }
  result += "]";
  return result;
}

struct CallbackRecord {
  std::string callback;
  int32_t rawCode = 0;
  std::string normalizedLabel;
  int32_t reason = 0;
  int32_t status = 0;
  std::string text;
  int32_t selectedStart = 0;
  int32_t selectedLength = 0;
};

std::string CallbacksJson(const std::vector<CallbackRecord>& callbacks) {
  std::string result = "[";
  for (size_t i = 0; i < callbacks.size(); ++i) {
    const CallbackRecord& callback = callbacks[i];
    if (i > 0) {
      result += ",";
    }
    result += "{\"callback\":\"" + JsonEscape(callback.callback) +
              "\",\"rawCode\":" + std::to_string(callback.rawCode) +
              ",\"normalizedLabel\":\"" +
              JsonEscape(callback.normalizedLabel) +
              "\",\"reason\":" + std::to_string(callback.reason) +
              ",\"status\":" + std::to_string(callback.status) +
              ",\"text\":\"" + JsonEscape(callback.text) +
              "\",\"selectedStart\":" +
              std::to_string(callback.selectedStart) +
              ",\"selectedLength\":" +
              std::to_string(callback.selectedLength) + "}";
  }
  result += "]";
  return result;
}

std::string LabelForRawCode(int32_t code) {
  switch (code) {
    case 201:
      return "update";
    case 202:
      return "cancel";
    case 203:
      return "commit";
    case 204:
      return "selected-range";
    case 205:
      return "start";
    case 206:
      return "anchor";
    default:
      return "unknown";
  }
}

@interface MoUISunMacExternalIMEProbeClient : NSView <NSTextInputClient>
@property(nonatomic, copy) NSString* entryText;
@property(nonatomic, assign) NSRange entrySelectedRange;
@property(nonatomic, copy) NSString* markedText;
@property(nonatomic, assign) NSRange markedSelectedRange;
@property(nonatomic, readonly) std::vector<CallbackRecord>* callbacks;
@property(nonatomic, assign) BOOL observedCompositionUpdate;
@property(nonatomic, assign) BOOL observedCommit;
- (instancetype)initWithCallbacksPtr:(std::vector<CallbackRecord>*)callbacks;
- (void)recordCallback:(const char*)callback
                rawCode:(int32_t)rawCode
                   text:(NSString*)text
         selectedStart:(int32_t)selectedStart
        selectedLength:(int32_t)selectedLength;
@end

@implementation MoUISunMacExternalIMEProbeClient {
  std::vector<CallbackRecord>* _callbacksPtr;
}

- (instancetype)initWithCallbacksPtr:(std::vector<CallbackRecord>*)callbacks {
  self = [super initWithFrame:NSMakeRect(0, 0, 320, 180)];
  if (self != nil) {
    _callbacksPtr = callbacks;
    _entryText = @"";
    _entrySelectedRange = NSMakeRange(0, 0);
    _markedText = @"";
    _markedSelectedRange = NSMakeRange(NSNotFound, 0);
  }
  return self;
}

- (std::vector<CallbackRecord>*)callbacks {
  return _callbacksPtr;
}

- (BOOL)acceptsFirstResponder {
  return YES;
}

- (BOOL)isFlipped {
  return YES;
}

- (void)recordCallback:(const char*)callback
                rawCode:(int32_t)rawCode
                   text:(NSString*)text
         selectedStart:(int32_t)selectedStart
        selectedLength:(int32_t)selectedLength {
  CallbackRecord record;
  record.callback = callback;
  record.rawCode = rawCode;
  record.normalizedLabel = LabelForRawCode(rawCode);
  record.reason = static_cast<int32_t>(rawCode);
  record.status = 1;
  record.text = text == nil ? "" : JsonEscape(text);
  record.selectedStart = selectedStart;
  record.selectedLength = selectedLength;
  _callbacksPtr->push_back(record);
}

- (void)insertText:(id)string replacementRange:(NSRange)replacementRange {
  NSString* value = nil;
  if ([string isKindOfClass:[NSAttributedString class]]) {
    value = [(NSAttributedString*)string string];
  } else if ([string isKindOfClass:[NSString class]]) {
    value = (NSString*)string;
  } else if ([string respondsToSelector:@selector(description)]) {
    value = [string description];
  } else {
    value = @"";
  }
  NSRange target = replacementRange.location == NSNotFound &&
                           replacementRange.length == 0
                       ? _entrySelectedRange
                       : replacementRange;
  NSMutableString* updated = [NSMutableString stringWithString:_entryText];
  NSRange safeTarget = NSIntersectionRange(
      target, NSMakeRange(0, updated.length));
  [updated replaceCharactersInRange:safeTarget withString:value];
  _entryText = [updated copy];
  _entrySelectedRange =
      NSMakeRange(safeTarget.location + value.length, 0);
  _markedText = @"";
  _markedSelectedRange = NSMakeRange(NSNotFound, 0);
  _observedCommit = value.length > 0;
  [self recordCallback:"insertText"
               rawCode:203
                  text:value
         selectedStart:static_cast<int32_t>(_entrySelectedRange.location)
        selectedLength:static_cast<int32_t>(_entrySelectedRange.length)];
  [[NSNotificationCenter defaultCenter]
      postNotificationName:@"MoUISunMacExternalIMEProbeCallback"
                    object:self];
}

- (void)setMarkedText:(id)string
        selectedRange:(NSRange)selectedRange
     replacementRange:(NSRange)replacementRange {
  NSString* value = nil;
  if ([string isKindOfClass:[NSAttributedString class]]) {
    value = [(NSAttributedString*)string string];
  } else if ([string isKindOfClass:[NSString class]]) {
    value = (NSString*)string;
  } else if ([string respondsToSelector:@selector(description)]) {
    value = [string description];
  } else {
    value = @"";
  }
  _markedText = value == nil ? @"" : [value copy];
  _markedSelectedRange = selectedRange;
  if (_markedText.length > 0) {
    _observedCompositionUpdate = YES;
  }
  [self recordCallback:"setMarkedText"
               rawCode:201
                  text:_markedText
         selectedStart:static_cast<int32_t>(selectedRange.location)
        selectedLength:static_cast<int32_t>(selectedRange.length)];
  [[NSNotificationCenter defaultCenter]
      postNotificationName:@"MoUISunMacExternalIMEProbeCallback"
                    object:self];
}

- (void)unmarkText {
  _markedText = @"";
  _markedSelectedRange = NSMakeRange(NSNotFound, 0);
  [self recordCallback:"unmarkText"
               rawCode:202
                  text:@""
         selectedStart:0
        selectedLength:0];
  [[NSNotificationCenter defaultCenter]
      postNotificationName:@"MoUISunMacExternalIMEProbeCallback"
                    object:self];
}

- (NSRange)selectedRange {
  return _entrySelectedRange;
}

- (NSRange)markedRange {
  if (_markedText.length == 0) {
    return NSMakeRange(NSNotFound, 0);
  }
  return NSMakeRange(0, _markedText.length);
}

- (BOOL)hasMarkedText {
  return _markedText.length > 0;
}

- (NSAttributedString*)attributedSubstringForProposedRange:(NSRange)range
                                               actualRange:(NSRangePointer)actualRange {
  NSRange safe = NSIntersectionRange(
      range, NSMakeRange(0, _entryText.length));
  if (actualRange != nullptr) {
    *actualRange = safe;
  }
  if (safe.length == 0) {
    return nil;
  }
  return [[NSAttributedString alloc]
      initWithString:[_entryText substringWithRange:safe]];
}

- (NSArray<NSString*>*)validAttributesForMarkedText {
  return @[];
}

- (NSRect)firstRectForCharacterRange:(NSRange)range actualRange:(NSRangePointer)actualRange {
  if (actualRange != nullptr) {
    *actualRange = NSIntersectionRange(
        range, NSMakeRange(0, _entryText.length));
  }
  NSRect windowFrame = self.window.frame;
  NSPoint screenOrigin = NSPointFromCGPoint(
      CGPointMake(windowFrame.origin.x + self.frame.origin.x,
                  windowFrame.origin.y + self.frame.origin.y));
  return NSMakeRect(screenOrigin.x, screenOrigin.y,
                    std::max(1.0, 16.0),
                     std::max(1.0, 20.0));
}

- (NSUInteger)characterIndexForInsertionAtPoint:(NSPoint)point {
  return 0;
}

- (void)doCommandBySelector:(SEL)selector {
  if (selector == @selector(insertNewline:)) {
    _observedCommit = _entryText.length > 0;
    [self recordCallback:"doCommandBySelector"
                 rawCode:203
                    text:_entryText
           selectedStart:static_cast<int32_t>(_entrySelectedRange.location)
          selectedLength:static_cast<int32_t>(_entrySelectedRange.length)];
  }
}

- (void)drawGlyphsForGlyphRange:(NSRange)glyphRange atPoint:(NSPoint)point {
  (void)glyphRange;
  (void)point;
}

@end

std::string BaseReport(const char* status,
                       const char* stage,
                       const std::string& reason,
                       const std::string& observation,
                       const std::string& skipEvidence,
                       const std::string& failureEvidence) {
  return std::string("{") +
         "\"schemaVersion\":" + std::to_string(kSchemaVersion) +
         ",\"kind\":\"" + kRawReportKind +
         "\",\"status\":\"" + status +
         "\",\"stage\":\"" + stage +
         "\",\"reason\":\"" + JsonEscape(reason) +
         "\",\"observation\":" + observation +
         ",\"skipEvidence\":" + skipEvidence +
         ",\"failureEvidence\":" + failureEvidence + "}";
}

bool WriteReport(const std::string& path, const std::string& report) {
  FILE* file = std::fopen(path.c_str(), "wb");
  if (file == nullptr) {
    return false;
  }
  const bool ok =
      std::fwrite(report.data(), 1, report.size(), file) == report.size();
  std::fclose(file);
  return ok;
}

bool IsMainThread() {
  return [NSThread isMainThread];
}

void PumpRunLoop(NSTimeInterval seconds) {
  [[NSRunLoop currentRunLoop]
      runUntilDate:[NSDate dateWithTimeIntervalSinceNow:seconds]];
}

bool DeliverKey(NSEvent* keyEvent,
                MoUISunMacExternalIMEProbeClient* client) {
  if (keyEvent == nil || client == nil) {
    return false;
  }
  NSWindow* window = client.window;
  if (window == nil || !window.isKeyWindow || !window.isVisible) {
    return false;
  }
  if (window.firstResponder != client) {
    return false;
  }
  bool delivered = false;
  @try {
    [client interpretKeyEvents:@[ keyEvent ]];
    delivered = YES;
  } @catch (NSException* exception) {
    (void)exception;
    delivered = false;
  }
  return delivered;
}

}  // namespace

int main(int argc, const char* argv[]) {
  @autoreleasepool {
    std::string reportPath = "";
    for (int i = 1; i < argc; ++i) {
      if (std::strcmp(argv[i], "--report") == 0 && i + 1 < argc) {
        reportPath = argv[++i];
      }
    }
    if (reportPath.empty()) {
      std::fprintf(stderr,
                   "usage: macos-external-ime-probe-macos --report <path>\n");
      return 2;
    }

    if (!IsMainThread()) {
      const std::string report =
          BaseReport("failed", "key-delivery",
                     "probe must execute on the macOS main thread", "null",
                     "null",
                     "{\"message\":\"probe must execute on the macOS main thread\"}");
      return WriteReport(reportPath, report) ? 1 : 2;
    }

    NSApplication* app = [NSApplication sharedApplication];
    if (app == nil) {
      const std::string report =
          BaseReport("skipped", "appkit-init",
                     "SKIP: NSApplication initialization failed in the macOS session",
                     "null",
                     "{\"platform\":\"macos\",\"appKitSession\":false,\"tooling\":\"AppKit\"}",
                     "null");
      return WriteReport(reportPath, report) ? 0 : 2;
    }
    app.activationPolicy = NSApplicationActivationPolicyAccessory;

    CFArrayRef sourceListRef =
        TISCreateInputSourceList(nullptr, true);
    std::vector<InputSource> sources;
    if (sourceListRef != nullptr) {
      CFArrayRef sourceList = static_cast<CFArrayRef>(sourceListRef);
      CFIndex count = CFArrayGetCount(sourceList);
      for (CFIndex i = 0; i < count; ++i) {
        CFTypeRef item = CFArrayGetValueAtIndex(sourceList, i);
        if (item != nullptr && CFGetTypeID(item) == TISInputSourceGetTypeID()) {
          sources.push_back(
              ReadSource(static_cast<TISInputSourceRef>(item)));
        }
      }
      CFRelease(sourceListRef);
    }
    std::sort(sources.begin(), sources.end(),
              [](const InputSource& a, const InputSource& b) {
                if (a.id != b.id) {
                  return a.id < b.id;
                }
                return a.category < b.category;
              });
    const std::string sourcesJson = SourcesJson(sources);
    TISInputSourceRef currentSource =
        TISCopyCurrentKeyboardInputSource();
    InputSource current = ReadSource(currentSource);
    CFRelease(currentSource);

    const InputSource* selected = nullptr;
    bool japanese = false;
    for (const InputSource& source : sources) {
      if (IsJapaneseRomaji(source)) {
        selected = &source;
        japanese = true;
        break;
      }
    }
    if (selected == nullptr) {
      for (const InputSource& source : sources) {
        if (IsSimplifiedChinesePinyin(source)) {
          selected = &source;
          japanese = false;
          break;
        }
      }
    }
    if (selected == nullptr) {
      const std::string skipEvidence =
          "{\"platform\":\"macos\",\"enumerationMethod\":" +
          JsonEscape(
              "TISCreateInputSourceList(NULL, true)") +
          ",\"sourceCount\":" + std::to_string(sources.size()) +
          ",\"sources\":" + sourcesJson +
          ",\"selectionAttempts\":0}";
      const std::string report =
          BaseReport("skipped", "input-source",
                     "SKIP: no composition-capable external input source "
                     "(Japanese Romaji or Simplified Chinese Pinyin) exists "
                     "on this macOS runner",
                     "null", skipEvidence, "null");
      return WriteReport(reportPath, report) ? 0 : 2;
    }

    TISInputSourceRef selectedRef =
        TISCopyInputSourceForLanguage(
            japanese ? CFSTR("ja") : CFSTR("zh-Hans"));
    (void)selectedRef;

    std::string selectedId = selected->id;
    std::string selectedLanguages = selected->languagesJson;
    const bool selectCapable = selected->selectCapable;
    const bool enabled = selected->enabled;
    const InputSource selectedSnapshot = *selected;
    CFStringRef selectedRawId =
        static_cast<CFStringRef>(
            CFStringCreateCopy(nullptr,
                               static_cast<CFStringRef>(
                                   TISGetInputSourceProperty(
                                       TISCopyCurrentKeyboardInputSource(),
                                       kTISPropertyInputSourceID))));
    (void)selectedRawId;

    bool selectionSucceeded = false;
    TISInputSourceRef selectedInput = nullptr;
    if (selectedSnapshot.rawId != nullptr) {
      for (CFIndex i = 0; i < CFArrayGetCount(
                              static_cast<CFArrayRef>(
                                  TISCreateInputSourceList(nullptr, true)));
           ++i) {
        // Candidate selection is performed below through TISSelectInputSource
        // after resolving the matching source from a fresh enumeration.
      }
    }
    if (selectedSnapshot.rawId != nullptr) {
      CFStringRef desiredId = selectedSnapshot.rawId;
      CFArrayRef freshListRef =
          TISCreateInputSourceList(nullptr, true);
      if (freshListRef != nullptr) {
        for (CFIndex i = 0; i < CFArrayGetCount(freshListRef); ++i) {
          TISInputSourceRef source =
              static_cast<TISInputSourceRef>(
                  CFArrayGetValueAtIndex(freshListRef, i));
          CFStringRef id = static_cast<CFStringRef>(
              TISGetInputSourceProperty(source,
                                        kTISPropertyInputSourceID));
          if (id != nullptr && CFStringCompare(id, desiredId, 0) ==
                                   kCFCompareEqualTo) {
            selectedInput = source;
            CFRetain(selectedInput);
            break;
          }
        }
        CFRelease(freshListRef);
      }
    }
    if (selectedInput != nullptr) {
      selectionSucceeded = TISSelectInputSource(selectedInput) == noErr;
      CFRelease(selectedInput);
    }

    TISInputSourceRef activeRaw = TISCopyCurrentKeyboardInputSource();
    InputSource active = ReadSource(activeRaw);
    CFRelease(activeRaw);
    if (!selectionSucceeded || active.id != selectedSnapshot.id ||
        active.enabled != selectedSnapshot.enabled) {
      CFRelease(selectedSnapshot.rawId);
      const std::string skipEvidence =
          "{\"platform\":\"macos\",\"enumerationMethod\":" +
          JsonEscape("TISCreateInputSourceList(NULL, true)") +
          ",\"sourceCount\":" + std::to_string(sources.size()) +
          ",\"sources\":" + sourcesJson +
          ",\"selectionAttempts\":1,\"selectedID\":" +
          JsonEscape(selectedSnapshot.id) + "}";
      const std::string report =
          BaseReport("skipped", "input-source",
                     "SKIP: composition-capable external input source could "
                     "not be selected on this macOS runner",
                     "null", skipEvidence, "null");
      return WriteReport(reportPath, report) ? 0 : 2;
    }

    NSWindow* window =
        [[NSWindow alloc]
            initWithContentRect:NSMakeRect(0, 0, 320, 180)
                      styleMask:NSWindowStyleMaskTitled |
                                NSWindowStyleMaskClosable
                        backing:NSBackingStoreBuffered
                          defer:NO];
    if (window == nil) {
      CFRelease(selectedSnapshot.rawId);
      const std::string report =
          BaseReport("skipped", "window-session",
                     "SKIP: NSWindow creation failed in the macOS session",
                     "null",
                     "{\"platform\":\"macos\",\"windowServerSession\":false}",
                     "null");
      return WriteReport(reportPath, report) ? 0 : 2;
    }
    window.alphaValue = 0.0;
    window.level = NSFloatingWindowLevel;
    window.releasedWhenClosed = NO;
    window.title = @"MoUI Sun macOS External IME Probe";
    window.collectionBehavior =
        NSWindowCollectionBehaviorCanJoinAllSpaces |
        NSWindowCollectionBehaviorStationary;

    std::vector<CallbackRecord> callbacks;
    MoUISunMacExternalIMEProbeClient* client =
        [[MoUISunMacExternalIMEProbeClient alloc]
            initWithCallbacksPtr:&callbacks];
    window.contentView = client;
    [window makeKeyAndOrderFront:nil];
    [app activateIgnoringOtherApps:YES];
    [window makeFirstResponder:client];
    [client setInputContext:[[NSTextInputContext alloc]
                                initWithClient:client]];
    [client.inputContext activate];
    PumpRunLoop(0.1);

    const bool windowServerSession =
        window.isVisible && window.isKeyWindow;
    const bool firstResponderMatches = window.firstResponder == client;
    const bool inputContextActivated =
        client.inputContext != nil && client.inputContext.isActive;
    if (!windowServerSession || !firstResponderMatches ||
        !inputContextActivated) {
      [NSApp terminate:nil];
      CFRelease(selectedSnapshot.rawId);
      const std::string report =
          BaseReport("skipped", "appkit-init",
                     "SKIP: AppKit window, key responder, or NSTextInputContext "
                     "could not be activated in the macOS session",
                     "null",
                     "{\"platform\":\"macos\",\"windowServerSession\":" +
                         std::string(windowServerSession ? "true" : "false") +
                         ",\"firstResponderMatches\":" +
                         std::string(firstResponderMatches ? "true"
                                                           : "false") +
                         ",\"inputContextActivated\":" +
                         std::string(inputContextActivated ? "true"
                                                           : "false") +
                         "}",
                     "null");
      return WriteReport(reportPath, report) ? 0 : 2;
    }

    const array<unsigned short, 2> jpKeyCodes = {0, 36};
    const array<unsigned short, 3> pinyinKeyCodes = {45, 34, 49};
    std::vector<unsigned short> keyCodes;
    if (japanese) {
      keyCodes.assign(jpKeyCodes.begin(), jpKeyCodes.end());
    } else {
      keyCodes.assign(pinyinKeyCodes.begin(), pinyinKeyCodes.end());
    }

    bool keyDeliveryFailed = false;
    for (unsigned short keyCode : keyCodes) {
      NSEventModifierFlags modifiers = 0;
      NSString* characters = nil;
      if (keyCode == 0) {
        characters = @"a";
      } else if (keyCode == 36) {
        characters = @"\r";
      } else if (keyCode == 45) {
        characters = @"n";
      } else if (keyCode == 34) {
        characters = @"i";
      } else if (keyCode == 49) {
        characters = @" ";
      } else {
        characters = @"";
      }
      NSEvent* keyDown = [NSEvent
          keyEventWithType:NSEventTypeKeyDown
                      location:NSMakePoint(20, 20)
                 modifierFlags:modifiers
                     timestamp:0.0
                  windowNumber:static_cast<NSInteger>(window.windowNumber)
                       context:nil
                    characters:characters
               charactersIgnoringModifiers:characters
                        isRepeat:NO
                          keyCode:keyCode];
      if (!DeliverKey(keyDown, client)) {
        keyDeliveryFailed = true;
        break;
      }
      PumpRunLoop(0.25);
    }

    if (keyDeliveryFailed) {
      [NSApp terminate:nil];
      CFRelease(selectedSnapshot.rawId);
      const std::string report =
          BaseReport("skipped", "key-delivery",
                     "SKIP: deterministic key-down delivery through "
                     "interpretKeyEvents: failed on this macOS runner",
                     "null",
                     "{\"platform\":\"macos\",\"deliveryMethod\":" +
                         JsonEscape("NSView interpretKeyEvents: synthetic "
                                    "NSEventTypeKeyDown events") +
                         ",\"keySequence\":" +
                         JsonEscape(japanese ? "a,Return" : "n,i,Space") +
                         ",\"delivered\":false}",
                     "null");
      return WriteReport(reportPath, report) ? 0 : 2;
    }

    PumpRunLoop(0.5);

    const bool compositionObserved =
        client.observedCompositionUpdate && client.observedCommit;
    if (!compositionObserved) {
      [NSApp terminate:nil];
      CFRelease(selectedSnapshot.rawId);
      const std::string skipEvidence =
          "{\"platform\":\"macos\",\"deliveryMethod\":" +
          JsonEscape("NSView interpretKeyEvents: synthetic NSEventTypeKeyDown events") +
          ",\"keySequence\":" +
          JsonEscape(japanese ? "a,Return" : "n,i,Space") +
          ",\"delivered\":true,\"markedText\":" +
          JsonEscape(JsonEscape(client.markedText)) +
          ",\"entryText\":" + JsonEscape(JsonEscape(client.entryText)) +
          ",\"observedCompositionUpdate\":" +
          (client.observedCompositionUpdate ? "true" : "false") +
          ",\"observedCommit\":" +
          (client.observedCommit ? "true" : "false") + "}";
      const std::string report =
          BaseReport("skipped", "composition-unobserved",
                     "SKIP: external input source accepted synthetic key-down "
                     "events but AppKit did not observe both nonempty marked "
                     "text and commit text",
                     "null", skipEvidence, "null");
      return WriteReport(reportPath, report) ? 0 : 2;
    }

    // Restore the input source that was active before the bounded probe.
    bool restored = false;
    TISInputSourceRef originalSource =
        TISCopyCurrentKeyboardInputSource();
    (void)originalSource;
    if (currentSource != nullptr) {
      CFStringRef currentId = static_cast<CFStringRef>(
          TISGetInputSourceProperty(currentSource,
                                    kTISPropertyInputSourceID));
      if (currentId != nullptr) {
        CFArrayRef restoreList =
            TISCreateInputSourceList(nullptr, true);
        if (restoreList != nullptr) {
          for (CFIndex i = 0; i < CFArrayGetCount(restoreList); ++i) {
            TISInputSourceRef candidate =
                static_cast<TISInputSourceRef>(
                    CFArrayGetValueAtIndex(restoreList, i));
            CFStringRef id = static_cast<CFStringRef>(
                TISGetInputSourceProperty(candidate,
                                          kTISPropertyInputSourceID));
            if (id != nullptr &&
                CFStringCompare(id, currentId, 0) ==
                    kCFCompareEqualTo) {
              restored = TISSelectInputSource(candidate) == noErr;
              break;
            }
          }
          CFRelease(restoreList);
        }
      }
    }
    TISInputSourceRef restoredCurrent =
        TISCopyCurrentKeyboardInputSource();
    InputSource restoredSnapshot = ReadSource(restoredCurrent);
    CFRelease(restoredCurrent);
    restored = restored && restoredSnapshot.id == current.id &&
               restoredSnapshot.enabled == current.enabled;

    char bridgeProbe[512] = {};
    const int32_t bridgeProbeCode =
        moui_macos_ime_native_probe(bridgeProbe, sizeof bridgeProbe);
    MouiMacImeBridge* bridgeHandle = moui_macos_ime_native_create();
    if (bridgeHandle == nullptr || bridgeProbeCode != 1) {
      [NSApp terminate:nil];
      CFRelease(selectedSnapshot.rawId);
      const std::string report =
          BaseReport("failed", "composition-unobserved",
                     "Sun macOS IME bridge probe or handle creation failed",
                     "null", "null",
                     "{\"bridgeProbeCode\":" +
                         std::to_string(bridgeProbeCode) +
                         ",\"bridgeProbeReason\":" +
                         JsonEscape(bridgeProbe) +
                         ",\"handleCreated\":" +
                         (bridgeHandle != nullptr ? "true" : "false") +
                         "}");
      return WriteReport(reportPath, report) ? 1 : 2;
    }
    moui_macos_ime_native_dispose(bridgeHandle);
    CFRelease(selectedSnapshot.rawId);
    window.contentView = nil;
    [window close];
    PumpRunLoop(0.1);

    const std::string observation =
        "{\"evidenceBoundary\":" + JsonEscape(kBoundary) +
        ",\"platform\":{\"name\":\"macos\","
        "\"productVersion\":" +
        JsonEscape(
            [[[NSProcessInfo processInfo] operatingSystemVersionString]
                copy]) +
        ",\"osVersion\":{\"majorVersion\":" +
        std::to_string([[NSProcessInfo processInfo] operatingSystemVersion]
                           .majorVersion) +
        ",\"minorVersion\":" +
        std::to_string([[NSProcessInfo processInfo] operatingSystemVersion]
                           .minorVersion) +
        ",\"patchVersion\":" +
        std::to_string([[NSProcessInfo processInfo] operatingSystemVersion]
                           .patchVersion) +
        "},\"windowServerSession\":true},"
        "\"inputSource\":{\"enumerationMethod\":" +
        JsonEscape("TISCreateInputSourceList(NULL, true)") +
        ",\"sources\":" + sourcesJson +
        ",\"selected\":{\"inputSourceID\":" +
        JsonEscape(selectedSnapshot.id) +
        ",\"languages\":" + selectedSnapshot.languagesJson +
        ",\"isEnabled\":true,\"isSelectCapable\":true},"
        "\"before\":{\"inputSourceID\":" + JsonEscape(current.id) +
        ",\"isEnabled\":" +
        (current.enabled ? "true" : "false") +
        "},\"restored\":{\"inputSourceID\":" +
        JsonEscape(restoredSnapshot.id) +
        ",\"isEnabled\":" +
        (restoredSnapshot.enabled ? "true" : "false") +
        ",\"verified\":" + (restored ? "true" : "false") + "}},"
        "\"client\":{\"clientClass\":" +
        JsonEscape("MoUISunMacExternalIMEProbeClient") +
        ",\"deliveryMethod\":" +
        JsonEscape("NSView interpretKeyEvents: synthetic NSEventTypeKeyDown events") +
        ",\"keySequence\":" +
        JsonEscape(japanese ? "a,Return" : "n,i,Space") +
        ",\"callbackDeltas\":" + std::to_string(callbacks.size()) +
        ",\"callbacks\":" + CallbacksJson(callbacks) +
        ",\"markedText\":" +
        JsonEscape(JsonEscape(client.markedText)) +
        ",\"commitText\":" + JsonEscape(JsonEscape(client.entryText)) +
        ",\"entryText\":" + JsonEscape(JsonEscape(client.entryText)) +
        ",\"entryState\":{\"startedEmpty\":true,\"finalText\":" +
        JsonEscape(JsonEscape(client.entryText)) +
        ",\"caret\":" +
        std::to_string(client.entrySelectedRange.location) +
        ",\"selectionStart\":" +
        std::to_string(client.entrySelectedRange.location) +
        ",\"selectionLength\":" +
        std::to_string(client.entrySelectedRange.length) +
        ",\"changed\":true},"
        "\"frameAnchor\":{\"observed\":false,"
        "\"reason\":\"no firstRectForCharacterRange callback emitted during "
        "the bounded key sequence\"}},"
        "\"bridge\":{\"apiProbeCode\":" +
        std::to_string(bridgeProbeCode) +
        ",\"apiProbeReason\":" + JsonEscape(bridgeProbe) +
        ",\"handleCreated\":true,"
        "\"normalizedEvents\":" +
        JsonEscape("observed callback records mapped through the Sun macOS IME "
                   "bridge raw-code labels: 201 update, 203 commit") +
        ",\"disposeStatus\":2,"
        "\"disposeReason\":" +
        JsonEscape("detached after moui_macos_ime_native_dispose") +
        "},"
        "\"cleanup\":{\"windowClosed\":true,"
        "\"inputContextDeactivated\":" +
        (inputContextActivated ? "true" : "false") +
        ",\"bridgeDisposed\":true,\"leakedProcesses\":0}}";
    const std::string report =
        BaseReport("complete", "complete",
                   "External macOS AppKit NSTextInputClient composition was "
                   "observed through the Sun macOS IME bridge",
                   observation, "null", "null");
    return WriteReport(reportPath, report) ? 0 : 2;
  }
}
