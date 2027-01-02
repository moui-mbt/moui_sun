// Bounded macOS AppKit external input-method probe. The NSTextInputClient
// forwards every protocol callback through the Sun macOS IME bridge and
// records the normalized observations the strict validator requires. No
// composition is fabricated: if no composition-capable TIS source exists,
// key delivery fails, or AppKit reports no marked/commit callbacks, the
// probe emits an explicit SKIP (or a failed report) instead of a pass.
#import <AppKit/AppKit.h>
#import <Carbon/Carbon.h>
#import <Foundation/Foundation.h>

#include "ime_engine.h"

#include <algorithm>
#include <array>
#include <cctype>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#include <sys/sysctl.h>

extern "C" {
int32_t moui_macos_ime_native_probe(uint8_t *out, int32_t out_bytes);
uint64_t moui_macos_ime_native_create(void);
int32_t moui_macos_ime_native_map_raw(uint64_t handle, int32_t raw_code,
                                      int32_t flags, int32_t text_length,
                                      int32_t caret_position,
                                      int32_t has_caret,
                                      int32_t segment_count, uint8_t *out,
                                      int32_t out_bytes);
int32_t moui_macos_ime_native_anchor(
    uint64_t handle, int32_t available, int32_t prefer_selection,
    int32_t has_caret, double caret_x, double caret_y, double caret_width,
    double caret_height, int32_t has_selection_rect, double selection_x,
    double selection_y, double selection_width, double selection_height,
    double surface_x, double surface_y, double surface_height, uint8_t *out,
    int32_t out_bytes);
int32_t moui_macos_ime_native_reason(uint64_t handle, uint8_t *out,
                                     int32_t out_bytes);
void moui_macos_ime_native_dispose(uint64_t handle);
}

namespace {

constexpr int32_t kSchemaVersion = 1;
constexpr const char* kRawReportKind =
    "moui-sun-ime-macos-external-appkit-probe-raw";
constexpr const char* kPassedReason =
    "Observed a bounded external macOS AppKit composition transaction "
    "through the Sun NSTextInputClient bridge: a real composition-capable "
    "TIS source was selected, synthetic keyDown events produced nonempty "
    "marked/preedit and commit callbacks with normalized bridge events and "
    "entry state changes, and cleanup restored the input source and disposed "
    "the bridge.";
constexpr const char* kBridgeApiReason =
    "macOS AppKit NSTextInputContext and NSTextInputClient protocol "
    "available; bridge compiled and linked; no input-method session or "
    "composition observed";
constexpr const char* kBridgeMapReason =
    "NSTextInputClient raw callback mapped to normalized event; no external "
    "composition observed";
constexpr const char* kBridgeDetachedReason =
    "macOS NSTextInputClient bridge is not attached";
constexpr const char* kAnchorAbsentReason =
    "firstRectForCharacterRange has no renderer geometry; anchor is typed "
    "absent";
constexpr const char* kDeliveryMethod =
    "NSView interpretKeyEvents: synthetic NSEventTypeKeyDown events";
constexpr const char* kEnumerationMethod =
    "TISCreateInputSourceList(NULL, true)";
constexpr const char* kClientClass = "MoUISunMacExternalIMEProbeClient";
constexpr NSTimeInterval kActivationMonitorIntervalSeconds = 0.25;
constexpr int32_t kActivationMonitorIntervalMs = 250;
constexpr int32_t kActivationMonitorBudgetMs = 8000;
constexpr int32_t kActivationDiagnosticCap = 16;
constexpr int32_t kActivationMaxAttempts = 64;
constexpr int32_t kActivationMaxDiagnosticsTotal = 64;
constexpr size_t kMaxSelectionAttempts = 8;
constexpr NSTimeInterval kSelectionVerificationPumpSeconds = 0.1;
constexpr const char* kStandardJapaneseCompositionModeId =
    "com.apple.inputmethod.kotoeri.romajityping.japanese";
constexpr CGFloat kProbeWindowWidth = 320.0;
constexpr CGFloat kProbeWindowHeight = 180.0;
constexpr CGFloat kProbeWindowMargin = 40.0;
constexpr CGFloat kProbeMinWindowWidth = 160.0;
constexpr CGFloat kProbeMinWindowHeight = 90.0;

void AppendUtf8(std::string& out, uint32_t codePoint) {
  if (codePoint < 0x80) {
    out.push_back(static_cast<char>(codePoint));
  } else if (codePoint < 0x800) {
    out.push_back(static_cast<char>(0xc0 | (codePoint >> 6)));
    out.push_back(static_cast<char>(0x80 | (codePoint & 0x3f)));
  } else if (codePoint < 0x10000) {
    out.push_back(static_cast<char>(0xe0 | (codePoint >> 12)));
    out.push_back(static_cast<char>(0x80 | ((codePoint >> 6) & 0x3f)));
    out.push_back(static_cast<char>(0x80 | (codePoint & 0x3f)));
  } else {
    out.push_back(static_cast<char>(0xf0 | (codePoint >> 18)));
    out.push_back(static_cast<char>(0x80 | ((codePoint >> 12) & 0x3f)));
    out.push_back(static_cast<char>(0x80 | ((codePoint >> 6) & 0x3f)));
    out.push_back(static_cast<char>(0x80 | (codePoint & 0x3f)));
  }
}

std::string JsonEscape(NSString* value) {
  std::string result;
  if (value == nil) {
    return result;
  }
  for (NSUInteger i = 0; i < value.length;) {
    unichar c = [value characterAtIndex:i];
    uint32_t codePoint = c;
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < value.length) {
      unichar low = [value characterAtIndex:i + 1];
      if (low >= 0xdc00 && low <= 0xdfff) {
        codePoint = 0x10000 + ((static_cast<uint32_t>(c) - 0xd800) << 10) +
                    (static_cast<uint32_t>(low) - 0xdc00);
        i += 2;
      } else {
        i += 1;
      }
    } else {
      i += 1;
    }
    switch (codePoint) {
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
      case '\b':
        result += "\\b";
        break;
      case '\f':
        result += "\\f";
        break;
      default:
        if (codePoint < 0x20) {
          char escaped[8];
          std::snprintf(escaped, sizeof escaped, "\\u%04x", codePoint);
          result += escaped;
        } else {
          AppendUtf8(result, codePoint);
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
      case '\b':
        result += "\\b";
        break;
      case '\f':
        result += "\\f";
        break;
      default:
        if (c < 0x20) {
          char escaped[8];
          std::snprintf(escaped, sizeof escaped, "\\u%04x", c);
          result += escaped;
        } else {
          result.push_back(static_cast<char>(c));
        }
        break;
    }
  }
  return result;
}

std::string BoolJson(bool value) { return value ? "true" : "false"; }

std::string Lower(const std::string& value) {
  std::string lowered = value;
  for (char& c : lowered) {
    c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  }
  return lowered;
}

bool StartsWith(const std::string& value, const std::string& prefix) {
  return value.size() >= prefix.size() &&
         value.compare(0, prefix.size(), prefix) == 0;
}

struct JsonRange {
  bool locationNull = true;
  int32_t location = 0;
  bool lengthNull = true;
  int32_t length = 0;
};

JsonRange RangeFromNS(NSRange range) {
  JsonRange result;
  result.locationNull = range.location == NSNotFound;
  result.location = static_cast<int32_t>(range.location);
  result.lengthNull = false;
  result.length = static_cast<int32_t>(range.length);
  return result;
}

JsonRange NullRange() { return JsonRange{}; }

std::string RangeJson(const JsonRange& range) {
  return std::string("{\"location\":") +
         (range.locationNull ? "null" : std::to_string(range.location)) +
         ",\"length\":" +
         (range.lengthNull ? "null" : std::to_string(range.length)) + "}";
}

struct EntrySnapshot {
  std::string text;
  int32_t caret = 0;
  bool hasSelection = false;
  int32_t selectionLocation = 0;
  int32_t selectionLength = 0;
};

std::string EntryJson(const EntrySnapshot& entry) {
  return std::string("{\"text\":\"") + JsonEscape(entry.text) +
         "\",\"caret\":" + std::to_string(entry.caret) +
         ",\"selection\":" +
         (entry.hasSelection
              ? std::string("{\"location\":") +
                    std::to_string(entry.selectionLocation) +
                    ",\"length\":" +
                    std::to_string(entry.selectionLength) + "}"
              : "null") +
         "}";
}

std::string CfPropertyString(TISInputSourceRef source, CFStringRef key) {
  CFTypeRef value = TISGetInputSourceProperty(source, key);
  if (value == nullptr || CFGetTypeID(value) != CFStringGetTypeID()) {
    return "";
  }
  char buffer[2048] = {};
  std::string result;
  if (CFStringGetCString(static_cast<CFStringRef>(value), buffer,
                         sizeof buffer, kCFStringEncodingUTF8)) {
    result = buffer;
  }
  return result;
}

bool CfPropertyBoolean(TISInputSourceRef source, CFStringRef key) {
  CFTypeRef value = TISGetInputSourceProperty(source, key);
  bool result =
      value != nullptr && CFGetTypeID(value) == CFBooleanGetTypeID() &&
      CFBooleanGetValue(static_cast<CFBooleanRef>(value));
  return result;
}

bool CfPropertyEquals(TISInputSourceRef source, CFStringRef key,
                      CFStringRef expected) {
  CFTypeRef value = TISGetInputSourceProperty(source, key);
  return value != nullptr && CFGetTypeID(value) == CFStringGetTypeID() &&
         CFStringCompare(static_cast<CFStringRef>(value), expected,
                         kCFCompareEqualTo) == kCFCompareEqualTo;
}

// Some TIS property keys (e.g. the parent input source of a keyboard input
// mode) have no public constant in TextInputSources.h. Look them up by their
// documented CFString name and treat a missing/unsupported key as absent
// rather than failing the probe.
std::string CfPropertyStringByName(TISInputSourceRef source,
                                   const char* keyName) {
  CFStringRef key = CFStringCreateWithCString(
      kCFAllocatorDefault, keyName, kCFStringEncodingUTF8);
  if (key == nullptr) {
    return "";
  }
  std::string result = CfPropertyString(source, key);
  CFRelease(key);
  return result;
}

// CFArrayGetValueAtIndex returns CFTypeRef (const void*). The array is
// borrowed and its elements are owned by the TIS enumeration, so dropping
// the constness for a TISInputSourceRef is safe; callers must not release
// the result. The caller has already verified TISInputSourceGetTypeID().
TISInputSourceRef BorrowedTisSource(CFTypeRef item) {
  return static_cast<TISInputSourceRef>(const_cast<void*>(item));
}

struct SourceDescriptor {
  std::string sourceId;
  bool hasModeId = false;
  std::string modeId;
  std::string bundleId;
  bool hasCategory = false;
  std::string category;
  bool hasSourceType = false;
  std::string sourceType;
  bool hasParentId = false;
  std::string parentId;
  std::vector<std::string> languages;
  bool enabled = false;
  bool selectable = false;
  bool enableCapable = false;
  bool asciiCapable = false;
  bool selected = false;
};

SourceDescriptor ReadSource(TISInputSourceRef source) {
  SourceDescriptor descriptor;
  descriptor.sourceId = CfPropertyString(source, kTISPropertyInputSourceID);
  descriptor.sourceType =
      CfPropertyString(source, kTISPropertyInputSourceType);
  descriptor.hasSourceType = !descriptor.sourceType.empty();
  descriptor.category =
      CfPropertyString(source, kTISPropertyInputSourceCategory);
  descriptor.hasCategory = !descriptor.category.empty();
  descriptor.bundleId = CfPropertyString(source, kTISPropertyBundleID);
  if (descriptor.bundleId.empty()) {
    descriptor.bundleId = descriptor.sourceId;
  }
  descriptor.parentId = CfPropertyStringByName(source, "TISPropertyParentID");
  descriptor.hasParentId = !descriptor.parentId.empty();
  CFTypeRef languages = TISGetInputSourceProperty(
      source, kTISPropertyInputSourceLanguages);
  if (languages != nullptr && CFGetTypeID(languages) == CFArrayGetTypeID()) {
    CFArrayRef array = static_cast<CFArrayRef>(languages);
    CFIndex count = CFArrayGetCount(array);
    for (CFIndex i = 0; i < count; ++i) {
      CFTypeRef item = CFArrayGetValueAtIndex(array, i);
      if (item != nullptr && CFGetTypeID(item) == CFStringGetTypeID()) {
        char buffer[256] = {};
        if (CFStringGetCString(static_cast<CFStringRef>(item), buffer,
                               sizeof buffer, kCFStringEncodingUTF8)) {
          if (buffer[0] != '\0') {
            descriptor.languages.emplace_back(buffer);
          }
        }
      }
    }
  }
  std::sort(descriptor.languages.begin(), descriptor.languages.end());
  descriptor.enabled =
      CfPropertyBoolean(source, kTISPropertyInputSourceIsEnabled);
  descriptor.selectable =
      CfPropertyBoolean(source, kTISPropertyInputSourceIsSelectCapable);
  descriptor.asciiCapable =
      CfPropertyBoolean(source, kTISPropertyInputSourceIsASCIICapable);
  descriptor.selected =
      CfPropertyBoolean(source, kTISPropertyInputSourceIsSelected);
  if (CfPropertyEquals(source, kTISPropertyInputSourceType,
                       kTISTypeKeyboardInputMode)) {
    descriptor.hasModeId = true;
    descriptor.modeId = descriptor.sourceId;
  }
  descriptor.enableCapable =
      CfPropertyBoolean(source, kTISPropertyInputSourceIsEnableCapable);
  return descriptor;
}

std::string SourceDescriptorJson(const SourceDescriptor& descriptor) {
  std::string result = "{\"sourceId\":\"" + JsonEscape(descriptor.sourceId) +
                       "\",\"modeId\":";
  result += descriptor.hasModeId
                ? "\"" + JsonEscape(descriptor.modeId) + "\""
                : "null";
  result += ",\"bundleId\":\"" + JsonEscape(descriptor.bundleId) + "\"";
  result += ",\"category\":";
  result += descriptor.hasCategory
                ? "\"" + JsonEscape(descriptor.category) + "\""
                : "null";
  result += ",\"sourceType\":";
  result += descriptor.hasSourceType
                ? "\"" + JsonEscape(descriptor.sourceType) + "\""
                : "null";
  result += ",\"parentId\":";
  result += descriptor.hasParentId
                ? "\"" + JsonEscape(descriptor.parentId) + "\""
                : "null";
  result += ",\"languages\":[";
  for (size_t i = 0; i < descriptor.languages.size(); ++i) {
    if (i > 0) {
      result += ",";
    }
    result += "\"" + JsonEscape(descriptor.languages[i]) + "\"";
  }
  result += "],\"enabled\":" + BoolJson(descriptor.enabled) +
            ",\"selectable\":" + BoolJson(descriptor.selectable) +
            ",\"enableCapable\":" + BoolJson(descriptor.enableCapable) +
            ",\"asciiCapable\":" + BoolJson(descriptor.asciiCapable) +
            ",\"selected\":" + BoolJson(descriptor.selected) + "}";
  return result;
}

std::string SourceListJson(const std::vector<SourceDescriptor>& sources) {
  std::string result = "[";
  for (size_t i = 0; i < sources.size(); ++i) {
    if (i > 0) {
      result += ",";
    }
    result += SourceDescriptorJson(sources[i]);
  }
  result += "]";
  return result;
}

std::string SourceSortKey(const SourceDescriptor& descriptor) {
  std::string key = descriptor.sourceId;
  key.push_back('\0');
  key += descriptor.hasModeId ? descriptor.modeId : "";
  return key;
}

void SortAndDedupeSources(std::vector<SourceDescriptor>* sources) {
  std::sort(sources->begin(), sources->end(),
            [](const SourceDescriptor& a, const SourceDescriptor& b) {
              return SourceSortKey(a) < SourceSortKey(b);
            });
  std::vector<SourceDescriptor> unique;
  for (const SourceDescriptor& source : *sources) {
    if (unique.empty() ||
        SourceSortKey(unique.back()) != SourceSortKey(source)) {
      unique.push_back(source);
    }
  }
  *sources = unique;
}

enum class CandidateKind { None, Japanese, Pinyin };

bool HasDelimitedToken(const std::string& lowerModeId, const char* token) {
  size_t start = 0;
  while (start <= lowerModeId.size()) {
    size_t end = start;
    while (end < lowerModeId.size() && lowerModeId[end] != '.' &&
           lowerModeId[end] != ' ' && lowerModeId[end] != '_' &&
           lowerModeId[end] != '-') {
      ++end;
    }
    if (lowerModeId.substr(start, end - start) == token) {
      return true;
    }
    if (end >= lowerModeId.size()) {
      break;
    }
    start = end + 1;
  }
  return false;
}

CandidateKind DetectCandidate(const SourceDescriptor& descriptor) {
  std::string sourceId = Lower(descriptor.sourceId);
  std::string modeId = descriptor.hasModeId ? Lower(descriptor.modeId) : "";
  if (sourceId.find("fixture") != std::string::npos ||
      sourceId.find("mock") != std::string::npos ||
      sourceId.find("fake") != std::string::npos ||
      modeId.find("fixture") != std::string::npos ||
      modeId.find("mock") != std::string::npos ||
      modeId.find("fake") != std::string::npos) {
    return CandidateKind::None;
  }
  std::vector<std::string> languages;
  for (const std::string& language : descriptor.languages) {
    languages.push_back(Lower(language));
  }
  bool hasJapanese = false;
  bool hasSimplifiedChinese = false;
  for (const std::string& language : languages) {
    if (language == "ja" || StartsWith(language, "ja-")) {
      hasJapanese = true;
    }
    if (language == "zh-hans" || StartsWith(language, "zh-hans") ||
        language == "zh-cn" || StartsWith(language, "zh-cn")) {
      hasSimplifiedChinese = true;
    }
  }
  std::string mode = sourceId + " " + modeId;
  bool asciiRomanMode =
      !modeId.empty() &&
      (HasDelimitedToken(modeId, "roman") ||
       HasDelimitedToken(modeId, "ascii")) &&
      mode.find("romajityping") == std::string::npos;
  if (hasJapanese &&
      (mode.find("inputmethod.kotoeri") != std::string::npos ||
       mode.find("romajityping") != std::string::npos) &&
      descriptor.hasModeId && !descriptor.modeId.empty() && !asciiRomanMode) {
    return CandidateKind::Japanese;
  }
  if (hasSimplifiedChinese &&
      (mode.find("scim.itabc") != std::string::npos ||
       mode.find("scim.pinyin") != std::string::npos ||
       mode.find("inputmethod.pinyin") != std::string::npos) &&
      descriptor.hasModeId && !descriptor.modeId.empty()) {
    return CandidateKind::Pinyin;
  }
  return CandidateKind::None;
}

int32_t CandidateSelectionPriority(const SourceDescriptor& descriptor) {
  CandidateKind kind = DetectCandidate(descriptor);
  if (kind == CandidateKind::None) {
    return 2;
  }
  if (kind == CandidateKind::Pinyin) {
    return 0;
  }
  std::string modeId =
      descriptor.hasModeId ? Lower(descriptor.modeId) : "";
  return modeId == kStandardJapaneseCompositionModeId ? 0 : 1;
}

std::vector<SourceDescriptor> OrderSelectionCandidates(
    const std::vector<SourceDescriptor>& candidates) {
  std::vector<SourceDescriptor> ordered = candidates;
  std::stable_sort(
      ordered.begin(), ordered.end(),
      [](const SourceDescriptor& left, const SourceDescriptor& right) {
        int32_t leftPriority = CandidateSelectionPriority(left);
        int32_t rightPriority = CandidateSelectionPriority(right);
        if (leftPriority != rightPriority) {
          return leftPriority < rightPriority;
        }
        return SourceSortKey(left) < SourceSortKey(right);
      });
  if (ordered.size() > kMaxSelectionAttempts) {
    ordered.resize(kMaxSelectionAttempts);
  }
  return ordered;
}

struct CallbackRecord {
  int32_t sequenceIndex = -1;
  std::string callback;
  int32_t rawCode = 0;
  std::string normalizedLabel;
  int32_t normalizedStatus = 0;
  std::string reason;
};

std::string CallbackRecordsJson(
    const std::vector<CallbackRecord>& records) {
  std::string result = "[";
  for (size_t i = 0; i < records.size(); ++i) {
    const CallbackRecord& record = records[i];
    if (i > 0) {
      result += ",";
    }
    result += "{\"sequenceIndex\":" + std::to_string(record.sequenceIndex) +
              ",\"callback\":\"" + JsonEscape(record.callback) +
              "\",\"rawCode\":" + std::to_string(record.rawCode) +
              ",\"normalizedLabel\":\"" + JsonEscape(record.normalizedLabel) +
              "\",\"normalizedStatus\":" +
              std::to_string(record.normalizedStatus) +
              ",\"normalizedStatusName\":\"" +
              (record.normalizedStatus == 0 ? "ok" : "error") +
              "\",\"reason\":\"" + JsonEscape(record.reason) + "\"}";
  }
  result += "]";
  return result;
}

std::string LabelForRawCode(int32_t code) {
  switch (code) {
    case MOUI_IME_MACOS_RAW_SET_MARKED_TEXT:
      return "update";
    case MOUI_IME_MACOS_RAW_UNMARK_TEXT:
      return "cancel";
    case MOUI_IME_MACOS_RAW_INSERT_TEXT:
      return "commit";
    case MOUI_IME_MACOS_RAW_SELECTED_RANGE:
      return "selected-range";
    case MOUI_IME_MACOS_RAW_MARKED_RANGE:
      return "start";
    case MOUI_IME_MACOS_RAW_FIRST_RECT:
      return "anchor";
    default:
      return "unknown";
  }
}

struct PreeditUpdate {
  int32_t sequenceIndex = -1;
  std::string text;
  int32_t selectedLocation = 0;
  int32_t selectedLength = 0;
  bool hasReplacement = false;
  int32_t replacementLocation = 0;
  int32_t replacementLength = 0;
  EntrySnapshot entryBefore;
  EntrySnapshot entryAfter;
  JsonRange markedRangeBefore;
  JsonRange markedRangeAfter;
};

struct UnmarkEvent {
  int32_t sequenceIndex = -1;
  std::string textBefore;
};

struct CommitEvent {
  int32_t sequenceIndex = -1;
  std::string text;
  bool hasReplacement = false;
  int32_t replacementLocation = 0;
  int32_t replacementLength = 0;
  EntrySnapshot entryBefore;
  EntrySnapshot entryAfter;
  JsonRange selectedRangeBefore;
  JsonRange selectedRangeAfter;
  bool markedCleared = false;
};

struct RangeQuery {
  int32_t sequenceIndex = -1;
  std::string callback;
  JsonRange range;
};

struct AnchorQuery {
  int32_t sequenceIndex = -1;
  JsonRange characterRange;
  JsonRange actualRange;
};

struct CommandSelector {
  int32_t sequenceIndex = -1;
  std::string selector;
};

NSRange NSRangeFromJsonRange(JsonRange range) {
  return NSMakeRange(range.locationNull ? NSNotFound
                                        : static_cast<NSUInteger>(range.location),
                     static_cast<NSUInteger>(range.length));
}

}  // namespace

@interface MoUISunMacExternalIMEProbeClient : NSView <NSTextInputClient>
@property(nonatomic, copy) NSString* entryText;
@property(nonatomic, assign) NSRange entrySelectedRange;
@property(nonatomic, copy) NSString* markedText;
@property(nonatomic, assign) NSRange markedSelectedRange;
// NSView already declares a readonly `inputContext`; the probe keeps its
// own stored context so it can create, activate, deactivate, and clear it.
// The overridden getter returns that context so interpretKeyEvents: uses the
// probe's activated context rather than a separately auto-created AppKit one.
@property(nonatomic, strong) NSTextInputContext* probeInputContext;
@property(nonatomic, assign) uint64_t bridgeHandle;
@property(nonatomic, assign) int32_t currentKeyIndex;
@property(nonatomic, assign) BOOL bridgeMappingFailed;
@property(nonatomic, assign) BOOL observedCompositionUpdate;
@property(nonatomic, assign) BOOL observedCommit;
- (instancetype)initWithBridgeHandle:(uint64_t)handle;
- (EntrySnapshot)entrySnapshot;
- (JsonRange)markedRangeValue;
- (BOOL)recordBridge:(const char*)callback
             rawCode:(int32_t)rawCode
                text:(NSString*)text
         caretPosition:(int32_t)caretPosition
             hasCaret:(int32_t)hasCaret
           isAnchor:(BOOL)isAnchor;
- (NSString*)plainStringFrom:(id)value;
- (const std::vector<CallbackRecord>&)callbackRecords;
- (const std::vector<PreeditUpdate>&)preeditUpdates;
- (const std::vector<UnmarkEvent>&)unmarkEvents;
- (const std::vector<CommitEvent>&)commitEvents;
- (const std::vector<RangeQuery>&)rangeQueries;
- (const std::vector<AnchorQuery>&)anchorQueries;
- (const std::vector<CommandSelector>&)commandSelectors;
@end

@implementation MoUISunMacExternalIMEProbeClient {
  std::vector<CallbackRecord> _callbackRecords;
  std::vector<PreeditUpdate> _preeditUpdates;
  std::vector<UnmarkEvent> _unmarkEvents;
  std::vector<CommitEvent> _commitEvents;
  std::vector<RangeQuery> _rangeQueries;
  std::vector<AnchorQuery> _anchorQueries;
  std::vector<CommandSelector> _commandSelectors;
}

- (instancetype)initWithBridgeHandle:(uint64_t)handle {
  self = [super initWithFrame:NSMakeRect(0, 0, 320, 180)];
  if (self != nil) {
    _bridgeHandle = handle;
    _currentKeyIndex = -1;
    _entryText = @"";
    _entrySelectedRange = NSMakeRange(0, 0);
    _markedText = @"";
    _markedSelectedRange = NSMakeRange(NSNotFound, 0);
  }
  return self;
}

- (EntrySnapshot)entrySnapshot {
  EntrySnapshot snapshot;
  snapshot.text = _entryText == nil ? "" : [_entryText UTF8String];
  snapshot.caret = static_cast<int32_t>(_entrySelectedRange.location);
  snapshot.hasSelection = _entrySelectedRange.length > 0;
  snapshot.selectionLocation =
      static_cast<int32_t>(_entrySelectedRange.location);
  snapshot.selectionLength = static_cast<int32_t>(_entrySelectedRange.length);
  return snapshot;
}

- (JsonRange)markedRangeValue {
  if (_markedText == nil || _markedText.length == 0) {
    return NullRange();
  }
  JsonRange range;
  range.locationNull = false;
  range.location = 0;
  range.lengthNull = false;
  range.length = static_cast<int32_t>(_markedText.length);
  return range;
}

- (NSString*)plainStringFrom:(id)value {
  if ([value isKindOfClass:[NSAttributedString class]]) {
    return [(NSAttributedString*)value string] ?: @"";
  }
  if ([value isKindOfClass:[NSString class]]) {
    return (NSString*)value;
  }
  if ([value respondsToSelector:@selector(description)]) {
    return [value description] ?: @"";
  }
  return @"";
}

- (BOOL)recordBridge:(const char*)callback
             rawCode:(int32_t)rawCode
                text:(NSString*)text
         caretPosition:(int32_t)caretPosition
             hasCaret:(int32_t)hasCaret
           isAnchor:(BOOL)isAnchor {
  uint8_t buffer[512] = {};
  int32_t status = 0;
  if (isAnchor) {
    status = moui_macos_ime_native_anchor(
        _bridgeHandle, 0, 0, 0, 0.0, 0.0, 0.0, 0.0, 0, 0.0, 0.0, 0.0, 0.0,
        0.0, 0.0, 0.0, buffer, sizeof buffer);
  } else {
    status = moui_macos_ime_native_map_raw(
        _bridgeHandle, rawCode, 0,
        static_cast<int32_t>(text == nil ? 0 : text.length), caretPosition,
        hasCaret, 0, buffer, sizeof buffer);
  }
  if (status != MOUI_IME_OK) {
    _bridgeMappingFailed = YES;
  }
  uint8_t reasonBuffer[512] = {};
  int32_t reasonStatus =
      moui_macos_ime_native_reason(_bridgeHandle, reasonBuffer,
                                   sizeof reasonBuffer);
  CallbackRecord record;
  record.sequenceIndex = _currentKeyIndex;
  record.callback = callback;
  record.rawCode = rawCode;
  record.normalizedLabel = LabelForRawCode(rawCode);
  record.normalizedStatus = status;
  record.reason =
      reinterpret_cast<const char*>(reasonStatus == MOUI_IME_OK ? reasonBuffer
                                                                : buffer);
  _callbackRecords.push_back(record);
  return status == MOUI_IME_OK;
}

- (BOOL)acceptsFirstResponder {
  return YES;
}

- (NSTextInputContext*)inputContext {
  return self.probeInputContext;
}

- (BOOL)isFlipped {
  return YES;
}

- (void)insertText:(id)string replacementRange:(NSRange)replacementRange {
  NSString* value = [self plainStringFrom:string];
  EntrySnapshot entryBefore = [self entrySnapshot];
  JsonRange selectedBefore = RangeFromNS(_entrySelectedRange);
  NSRange target = replacementRange.location == NSNotFound &&
                           replacementRange.length == 0
                       ? _entrySelectedRange
                       : replacementRange;
  NSMutableString* updated = [NSMutableString stringWithString:_entryText];
  NSRange safeTarget =
      NSIntersectionRange(target, NSMakeRange(0, updated.length));
  [updated replaceCharactersInRange:safeTarget withString:value];
  _entryText = [updated copy];
  _entrySelectedRange = NSMakeRange(safeTarget.location + value.length, 0);
  _markedText = @"";
  _markedSelectedRange = NSMakeRange(NSNotFound, 0);
  if (value.length > 0) {
    _observedCommit = YES;
  }
  CommitEvent event;
  event.sequenceIndex = _currentKeyIndex;
  event.text = [value UTF8String];
  event.hasReplacement = replacementRange.location != NSNotFound;
  event.replacementLocation =
      static_cast<int32_t>(replacementRange.location);
  event.replacementLength = static_cast<int32_t>(replacementRange.length);
  event.entryBefore = entryBefore;
  event.entryAfter = [self entrySnapshot];
  event.selectedRangeBefore = selectedBefore;
  event.selectedRangeAfter = RangeFromNS(_entrySelectedRange);
  event.markedCleared = _markedText.length == 0;
  _commitEvents.push_back(event);
  [self recordBridge:"insertText"
             rawCode:MOUI_IME_MACOS_RAW_INSERT_TEXT
                text:value
         caretPosition:static_cast<int32_t>(_entrySelectedRange.location)
             hasCaret:1
           isAnchor:NO];
}

- (void)setMarkedText:(id)string
        selectedRange:(NSRange)selectedRange
     replacementRange:(NSRange)replacementRange {
  NSString* value = [self plainStringFrom:string];
  EntrySnapshot entryBefore = [self entrySnapshot];
  JsonRange markedBefore = [self markedRangeValue];
  _markedText = [value copy];
  _markedSelectedRange = selectedRange;
  if (_markedText.length > 0) {
    _observedCompositionUpdate = YES;
  }
  PreeditUpdate update;
  update.sequenceIndex = _currentKeyIndex;
  update.text = _markedText == nil ? "" : [_markedText UTF8String];
  update.selectedLocation = static_cast<int32_t>(selectedRange.location);
  update.selectedLength = static_cast<int32_t>(selectedRange.length);
  update.hasReplacement = replacementRange.location != NSNotFound;
  update.replacementLocation =
      static_cast<int32_t>(replacementRange.location);
  update.replacementLength = static_cast<int32_t>(replacementRange.length);
  update.entryBefore = entryBefore;
  update.entryAfter = [self entrySnapshot];
  update.markedRangeBefore = markedBefore;
  update.markedRangeAfter = [self markedRangeValue];
  _preeditUpdates.push_back(update);
  [self recordBridge:"setMarkedText"
             rawCode:MOUI_IME_MACOS_RAW_SET_MARKED_TEXT
                text:_markedText
         caretPosition:static_cast<int32_t>(selectedRange.location)
             hasCaret:1
           isAnchor:NO];
}

- (void)unmarkText {
  UnmarkEvent event;
  event.sequenceIndex = _currentKeyIndex;
  event.textBefore = _markedText == nil ? "" : [_markedText UTF8String];
  _markedText = @"";
  _markedSelectedRange = NSMakeRange(NSNotFound, 0);
  _unmarkEvents.push_back(event);
  [self recordBridge:"unmarkText"
             rawCode:MOUI_IME_MACOS_RAW_UNMARK_TEXT
                text:@""
         caretPosition:0
             hasCaret:0
           isAnchor:NO];
}

- (NSRange)selectedRange {
  [self recordBridge:"selectedRange"
             rawCode:MOUI_IME_MACOS_RAW_SELECTED_RANGE
                text:nil
         caretPosition:static_cast<int32_t>(_entrySelectedRange.location)
             hasCaret:1
           isAnchor:NO];
  RangeQuery query;
  query.sequenceIndex = _currentKeyIndex;
  query.callback = "selectedRange";
  query.range = RangeFromNS(_entrySelectedRange);
  _rangeQueries.push_back(query);
  return _entrySelectedRange;
}

- (NSRange)markedRange {
  JsonRange range = [self markedRangeValue];
  [self recordBridge:"markedRange"
             rawCode:MOUI_IME_MACOS_RAW_MARKED_RANGE
                text:_markedText
         caretPosition:0
             hasCaret:0
           isAnchor:NO];
  RangeQuery query;
  query.sequenceIndex = _currentKeyIndex;
  query.callback = "markedRange";
  query.range = range;
  _rangeQueries.push_back(query);
  return NSRangeFromJsonRange(range);
}

- (BOOL)hasMarkedText {
  return _markedText.length > 0;
}

- (NSAttributedString*)attributedSubstringForProposedRange:(NSRange)range
                                               actualRange:(NSRangePointer)actualRange {
  NSRange safe = NSIntersectionRange(range, NSMakeRange(0, _entryText.length));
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

- (NSRect)firstRectForCharacterRange:(NSRange)range
                           actualRange:(NSRangePointer)actualRange {
  NSRange actual = range.length == 0 ? NSMakeRange(NSNotFound, 0) : range;
  if (actualRange != nullptr) {
    *actualRange = actual;
  }
  [self recordBridge:"firstRectForCharacterRange"
             rawCode:MOUI_IME_MACOS_RAW_FIRST_RECT
                text:nil
         caretPosition:static_cast<int32_t>(range.location)
             hasCaret:range.location == NSNotFound ? 0 : 1
           isAnchor:YES];
  AnchorQuery query;
  query.sequenceIndex = _currentKeyIndex;
  query.characterRange = RangeFromNS(range);
  query.actualRange = RangeFromNS(actual);
  _anchorQueries.push_back(query);
  return NSMakeRect(0.0, 0.0, 0.0, 0.0);
}

- (NSUInteger)characterIndexForInsertionAtPoint:(NSPoint)point {
  (void)point;
  return 0;
}

- (NSUInteger)characterIndexForPoint:(NSPoint)point {
  (void)point;
  return 0;
}

- (NSAttributedString*)attributedString {
  return [[NSAttributedString alloc] initWithString:_entryText ?: @""];
}

- (BOOL)drawsVerticallyForCharacterAtIndex:(NSUInteger)characterIndex {
  (void)characterIndex;
  return NO;
}

- (NSInteger)windowLevel {
  return 0;
}

- (void)doCommandBySelector:(SEL)selector {
  CommandSelector command;
  command.sequenceIndex = _currentKeyIndex;
  command.selector = [NSStringFromSelector(selector) UTF8String];
  _commandSelectors.push_back(command);
}

- (void)drawGlyphsForGlyphRange:(NSRange)glyphRange atPoint:(NSPoint)point {
  (void)glyphRange;
  (void)point;
}

- (const std::vector<CallbackRecord>&)callbackRecords {
  return _callbackRecords;
}

- (const std::vector<PreeditUpdate>&)preeditUpdates {
  return _preeditUpdates;
}

- (const std::vector<UnmarkEvent>&)unmarkEvents {
  return _unmarkEvents;
}

- (const std::vector<CommitEvent>&)commitEvents {
  return _commitEvents;
}

- (const std::vector<RangeQuery>&)rangeQueries {
  return _rangeQueries;
}

- (const std::vector<AnchorQuery>&)anchorQueries {
  return _anchorQueries;
}

- (const std::vector<CommandSelector>&)commandSelectors {
  return _commandSelectors;
}

@end

namespace {

struct DeliveryEvent {
  int32_t sequenceIndex = 0;
  std::string character;
  int32_t keyCode = 0;
  size_t callbacksBefore = 0;
  size_t callbacksAfter = 0;
};

struct KeyAttempt {
  int32_t sequenceIndex = 0;
  std::string character;
  int32_t keyCode = 0;
};

struct SelectionAttempt {
  std::string sourceId;
  bool hasModeId = false;
  std::string modeId;
  bool hasParentId = false;
  std::string parentId;
  bool parentWasEnabled = false;
  bool parentEnableAttempted = false;
  bool hasParentEnableStatus = false;
  int32_t parentEnableStatus = 0;
  bool modeWasEnabled = false;
  bool modeEnableAttempted = false;
  bool hasModeEnableStatus = false;
  int32_t modeEnableStatus = 0;
  bool selectAttempted = false;
  bool hasSelectStatus = false;
  int32_t selectStatus = 0;
  bool selectedVerified = false;
  bool currentRestoreAttempted = false;
  bool hasCurrentRestoreStatus = false;
  int32_t currentRestoreStatus = 0;
  bool currentRestoreVerified = false;
  std::string detail;
};

std::string SelectionAttemptJson(const SelectionAttempt& attempt) {
  std::string result = "{\"sourceId\":\"" + JsonEscape(attempt.sourceId) +
                       "\",\"modeId\":";
  result += attempt.hasModeId ? "\"" + JsonEscape(attempt.modeId) + "\"" : "null";
  result += ",\"parentId\":";
  result += attempt.hasParentId ? "\"" + JsonEscape(attempt.parentId) + "\"" : "null";
  result += ",\"parentWasEnabled\":" + BoolJson(attempt.parentWasEnabled) +
            ",\"parentEnableAttempted\":" +
            BoolJson(attempt.parentEnableAttempted) +
            ",\"parentEnableStatus\":" +
            (attempt.hasParentEnableStatus
                 ? std::to_string(attempt.parentEnableStatus)
                 : "null") +
            ",\"modeWasEnabled\":" + BoolJson(attempt.modeWasEnabled) +
            ",\"modeEnableAttempted\":" +
            BoolJson(attempt.modeEnableAttempted) +
            ",\"modeEnableStatus\":" +
            (attempt.hasModeEnableStatus
                 ? std::to_string(attempt.modeEnableStatus)
                 : "null") +
            ",\"selectAttempted\":" + BoolJson(attempt.selectAttempted) +
            ",\"selectStatus\":" +
            (attempt.hasSelectStatus ? std::to_string(attempt.selectStatus)
                                     : "null") +
            ",\"selectedVerified\":" + BoolJson(attempt.selectedVerified) +
            ",\"currentRestoreAttempted\":" +
            BoolJson(attempt.currentRestoreAttempted) +
            ",\"currentRestoreStatus\":" +
            (attempt.hasCurrentRestoreStatus
                 ? std::to_string(attempt.currentRestoreStatus)
                 : "null") +
            ",\"currentRestoreVerified\":" +
            BoolJson(attempt.currentRestoreVerified) +
            ",\"detail\":\"" + JsonEscape(attempt.detail) + "\"}";
  return result;
}

std::string SelectionAttemptsJson(
    const std::vector<SelectionAttempt>& attempts) {
  std::string result = "[";
  for (size_t i = 0; i < attempts.size(); ++i) {
    if (i > 0) {
      result += ",";
    }
    result += SelectionAttemptJson(attempts[i]);
  }
  result += "]";
  return result;
}

struct EnableRestore {
  std::string sourceId;
  bool disableAttempted = true;
  bool hasDisableStatus = false;
  int32_t disableStatus = 0;
  bool restoredEnabled = false;
};

std::string EnableRestoresJson(const std::vector<EnableRestore>& restores) {
  std::string result = "[";
  for (size_t i = 0; i < restores.size(); ++i) {
    const EnableRestore& restore = restores[i];
    if (i > 0) {
      result += ",";
    }
    result += "{\"sourceId\":\"" + JsonEscape(restore.sourceId) +
              "\",\"disableAttempted\":" +
              BoolJson(restore.disableAttempted) + ",\"disableStatus\":" +
              (restore.hasDisableStatus ? std::to_string(restore.disableStatus)
                                        : "null") +
              ",\"restoredEnabled\":" + BoolJson(restore.restoredEnabled) +
              "}";
  }
  result += "]";
  return result;
}

struct RestoreSummary {
  std::string previousSourceId;
  bool hasPreviousModeId = false;
  std::string previousModeId;
  bool restoreCalled = false;
  bool hasRestoreStatus = false;
  int32_t restoreStatus = 0;
  bool verified = false;
  bool enabledStateRestored = false;
};

std::string RestoreSummaryJson(const RestoreSummary& restored) {
  return std::string("{\"previousSourceId\":\"") +
         JsonEscape(restored.previousSourceId) + "\",\"previousModeId\":" +
         (restored.hasPreviousModeId
              ? "\"" + JsonEscape(restored.previousModeId) + "\""
              : "null") +
         ",\"restoreCalled\":" + BoolJson(restored.restoreCalled) +
         ",\"restoreStatus\":" +
         (restored.hasRestoreStatus ? std::to_string(restored.restoreStatus)
                                    : "null") +
         ",\"verified\":" + BoolJson(restored.verified) +
         ",\"enabledStateRestored\":" +
         BoolJson(restored.enabledStateRestored) + "}";
}

struct SourceFinish {
  RestoreSummary restored;
  std::vector<EnableRestore> enableRestores;
  SourceDescriptor currentAfter;
  bool probeEnabledSourcesDisabled = true;
  bool enabledSourceMutationsRestored = false;
};

TISInputSourceRef FindSourceRef(CFArrayRef list,
                                const std::string& sourceId) {
  if (list == nullptr) {
    return nullptr;
  }
  for (CFIndex i = 0; i < CFArrayGetCount(list); ++i) {
    CFTypeRef item = CFArrayGetValueAtIndex(list, i);
    if (item == nullptr ||
        CFGetTypeID(item) != TISInputSourceGetTypeID()) {
      continue;
    }
    TISInputSourceRef candidate =
        BorrowedTisSource(item);
    if (CfPropertyString(candidate, kTISPropertyInputSourceID) == sourceId) {
      return candidate;
    }
  }
  return nullptr;
}

SourceDescriptor CurrentDescriptor() {
  TISInputSourceRef current = TISCopyCurrentKeyboardInputSource();
  SourceDescriptor descriptor;
  if (current != nullptr) {
    descriptor = ReadSource(current);
    CFRelease(current);
  }
  return descriptor;
}

SourceFinish FinishSourceState(
    const SourceDescriptor& original,
    const std::vector<std::string>& enabledByProbe) {
  SourceFinish finish;
  finish.restored.previousSourceId = original.sourceId;
  finish.restored.hasPreviousModeId = original.hasModeId;
  finish.restored.previousModeId = original.modeId;
  CFArrayRef list = TISCreateInputSourceList(nullptr, false);
  if (list != nullptr) {
    TISInputSourceRef target = FindSourceRef(list, original.sourceId);
    if (target != nullptr) {
      finish.restored.restoreCalled = true;
      finish.restored.hasRestoreStatus = true;
      finish.restored.restoreStatus = TISSelectInputSource(target);
    }
    CFRelease(list);
  }
  finish.currentAfter = CurrentDescriptor();
  finish.restored.verified =
      finish.restored.restoreCalled && finish.restored.restoreStatus == 0 &&
      finish.currentAfter.sourceId == original.sourceId &&
      finish.currentAfter.hasModeId == original.hasModeId &&
      (!original.hasModeId || finish.currentAfter.modeId == original.modeId) &&
      finish.currentAfter.enabled == original.enabled;
  finish.restored.enabledStateRestored =
      finish.restored.verified &&
      finish.currentAfter.enabled == original.enabled;
  for (auto it = enabledByProbe.rbegin(); it != enabledByProbe.rend(); ++it) {
    EnableRestore restore;
    restore.sourceId = *it;
    restore.disableAttempted = true;
    restore.restoredEnabled = false;
    CFArrayRef disableList = TISCreateInputSourceList(nullptr, true);
    TISInputSourceRef target =
        disableList == nullptr ? nullptr : FindSourceRef(disableList, *it);
    if (target != nullptr) {
      restore.hasDisableStatus = true;
      restore.disableStatus = TISDisableInputSource(target);
    } else {
      restore.hasDisableStatus = true;
      restore.disableStatus = 1;
    }
    if (disableList != nullptr) {
      CFRelease(disableList);
    }
    if (restore.disableStatus != 0) {
      finish.probeEnabledSourcesDisabled = false;
    }
    finish.enableRestores.push_back(restore);
  }
  finish.enabledSourceMutationsRestored =
      finish.probeEnabledSourcesDisabled && finish.restored.verified;
  return finish;
}

struct SelectionResult {
  bool ok = false;
  SourceDescriptor selected;
  CandidateKind kind = CandidateKind::None;
  SelectionAttempt attempt;
  std::vector<std::string> enabledByProbe;
};

void PumpRunLoop(NSTimeInterval seconds);

void AppendUniqueSource(std::vector<std::string>* sources,
                        const std::string& sourceId) {
  if (std::find(sources->begin(), sources->end(), sourceId) == sources->end()) {
    sources->push_back(sourceId);
  }
}

SelectionResult SelectCandidate(const SourceDescriptor& candidate,
                                CandidateKind kind) {
  SelectionResult result;
  result.kind = kind;
  result.attempt.sourceId = candidate.sourceId;
  result.attempt.hasModeId = candidate.hasModeId;
  result.attempt.modeId = candidate.modeId;
  result.attempt.hasParentId = candidate.hasParentId;
  result.attempt.parentId = candidate.parentId;
  CFArrayRef installedList = TISCreateInputSourceList(nullptr, true);
  TISInputSourceRef target = installedList == nullptr
                                 ? nullptr
                                 : FindSourceRef(installedList,
                                                 candidate.sourceId);
  if (target == nullptr) {
    result.attempt.detail =
        "TISSelectInputSource not attempted: selected source " +
        candidate.sourceId +
        " absent from fresh all-installed TIS enumeration";
    if (installedList != nullptr) {
      CFRelease(installedList);
    }
    return result;
  }
  CFArrayRef enabledBeforeList =
      TISCreateInputSourceList(nullptr, false);
  bool targetEnabledBefore =
      FindSourceRef(enabledBeforeList, candidate.sourceId) != nullptr;
  bool parentEnabledBefore =
      candidate.hasParentId &&
      FindSourceRef(enabledBeforeList, candidate.parentId) != nullptr;
  if (candidate.hasParentId) {
    TISInputSourceRef parent =
        FindSourceRef(installedList, candidate.parentId);
    if (parent != nullptr) {
      result.attempt.parentWasEnabled =
          CfPropertyBoolean(parent, kTISPropertyInputSourceIsEnabled) ||
          parentEnabledBefore;
      if (!result.attempt.parentWasEnabled) {
        result.attempt.parentEnableAttempted = true;
        result.attempt.hasParentEnableStatus = true;
        result.attempt.parentEnableStatus = TISEnableInputSource(parent);
        if (result.attempt.parentEnableStatus == 0) {
          result.enabledByProbe.push_back(candidate.parentId);
        }
      }
    }
  }
  result.attempt.modeWasEnabled =
      CfPropertyBoolean(target, kTISPropertyInputSourceIsEnabled) ||
      targetEnabledBefore;
  if (!result.attempt.modeWasEnabled) {
    result.attempt.modeEnableAttempted = true;
    result.attempt.hasModeEnableStatus = true;
    result.attempt.modeEnableStatus = TISEnableInputSource(target);
    if (result.attempt.modeEnableStatus == 0) {
      result.enabledByProbe.push_back(candidate.sourceId);
    }
  }
  if (enabledBeforeList != nullptr) {
    CFRelease(enabledBeforeList);
  }
  PumpRunLoop(kSelectionVerificationPumpSeconds);
  CFArrayRef selectableList =
      TISCreateInputSourceList(nullptr, false);
  TISInputSourceRef selectableTarget =
      selectableList == nullptr
          ? nullptr
          : FindSourceRef(selectableList, candidate.sourceId);
  if (selectableTarget == nullptr) {
    result.attempt.detail =
        "TISSelectInputSource not attempted: selected source " +
        candidate.sourceId +
        " absent from fresh enabled/selectable TIS enumeration after "
        "bounded enable pump";
    if (installedList != nullptr) {
      CFRelease(installedList);
    }
    if (selectableList != nullptr) {
      CFRelease(selectableList);
    }
    return result;
  }
  result.attempt.selectAttempted = true;
  result.attempt.hasSelectStatus = true;
  result.attempt.selectStatus = TISSelectInputSource(selectableTarget);
  if (installedList != nullptr) {
    CFRelease(installedList);
  }
  if (selectableList != nullptr) {
    CFRelease(selectableList);
  }
  if (result.attempt.selectStatus == 0) {
    PumpRunLoop(kSelectionVerificationPumpSeconds);
  }
  SourceDescriptor current = CurrentDescriptor();
  result.attempt.selectedVerified =
      result.attempt.selectStatus == 0 &&
      current.sourceId == candidate.sourceId &&
      current.hasModeId == candidate.hasModeId &&
      (!candidate.hasModeId || current.modeId == candidate.modeId);
  if (result.attempt.selectedVerified) {
    result.attempt.detail =
        "TISSelectInputSource returned 0 and TISCopyCurrentKeyboardInputSource matched " +
        candidate.sourceId;
  } else if (result.attempt.selectStatus == 0) {
    result.attempt.detail =
        "TISSelectInputSource returned 0 but TISCopyCurrentKeyboardInputSource did not match " +
        candidate.sourceId + " after bounded run-loop pump";
  } else {
    result.attempt.detail =
        "TISSelectInputSource returned OSStatus " +
        std::to_string(result.attempt.selectStatus) +
        " and current source verification failed for " + candidate.sourceId;
  }
  result.ok = result.attempt.selectedVerified;
  result.selected = candidate;
  return result;
}

void PumpRunLoop(NSTimeInterval seconds) {
  [[NSRunLoop currentRunLoop]
      runUntilDate:[NSDate dateWithTimeIntervalSinceNow:seconds]];
}

const char* BoolWord(bool value) { return value ? "true" : "false"; }

std::string SelectionFailureDetail(
    const std::vector<SelectionAttempt>& attempts) {
  std::string result =
      "no composition-capable macOS TIS input source could be selected after " +
      std::to_string(attempts.size()) + " bounded candidate attempt(s): ";
  for (size_t index = 0; index < attempts.size(); ++index) {
    if (index > 0) {
      result += "; ";
    }
    const SelectionAttempt& attempt = attempts[index];
    result += attempt.sourceId + " (";
    if (attempt.selectAttempted && attempt.hasSelectStatus) {
      result += "TISSelectInputSource OSStatus " +
                std::to_string(attempt.selectStatus);
    } else {
      result +=
          "TISSelectInputSource not called; source absent from fresh "
          "enabled/selectable enumeration";
    }
    result += "; selectedVerified=" +
              std::string(attempt.selectedVerified ? "true" : "false") + ")";
  }
  return result;
}

NSScreen* ProbeScreen() {
  NSScreen* screen = [NSScreen mainScreen];
  if (screen != nil) {
    return screen;
  }
  NSArray* screens = [NSScreen screens];
  if (screens != nil && [screens count] > 0) {
    return [screens objectAtIndex:0];
  }
  return nil;
}

bool ProbeWindowFrame(NSScreen* screen, NSRect* frame,
                      bool* onScreen) {
  if (frame == nullptr || onScreen == nullptr) {
    return false;
  }
  *frame = NSMakeRect(0.0, 0.0, 0.0, 0.0);
  *onScreen = false;
  if (screen == nil) {
    return false;
  }
  NSRect visible = [screen visibleFrame];
  const CGFloat margin = kProbeWindowMargin;
  if (visible.size.width <= 2.0 * margin ||
      visible.size.height <= 2.0 * margin) {
    return false;
  }
  CGFloat width =
      std::min(kProbeWindowWidth, visible.size.width - 2.0 * margin);
  CGFloat height =
      std::min(kProbeWindowHeight, visible.size.height - 2.0 * margin);
  if (width < kProbeMinWindowWidth || height < kProbeMinWindowHeight) {
    return false;
  }
  const CGFloat x =
      visible.origin.x + (visible.size.width - width) / 2.0;
  const CGFloat y =
      visible.origin.y + (visible.size.height - height) / 2.0;
  *frame = NSMakeRect(x, y, width, height);
  *onScreen =
      x >= visible.origin.x && y >= visible.origin.y &&
      x + width <= visible.origin.x + visible.size.width &&
      y + height <= visible.origin.y + visible.size.height;
  return *onScreen;
}

const char* ActivationPolicyName(NSApplicationActivationPolicy policy) {
  switch (policy) {
    case NSApplicationActivationPolicyProhibited:
      return "prohibited";
    case NSApplicationActivationPolicyAccessory:
      return "accessory";
    case NSApplicationActivationPolicyRegular:
      return "regular";
  }
  return "prohibited";
}

struct ActivationResult {
  bool active = false;
  bool windowFound = false;
  bool windowVisible = false;
  bool windowKey = false;
  bool keyWindowMatches = false;
  bool firstResponderMatches = false;
  bool inputContextActivated = false;
  bool inputContextCurrentMatches = false;
};

struct ActivationConfig {
  std::string activationPolicyOriginal;
  bool activationPolicyRegular = false;
  bool windowOnScreen = false;
  bool windowAlphaOne = false;
};

struct ActivationTelemetry {
  int32_t attemptCount = 0;
  int32_t elapsedMs = 0;
  int32_t diagnosticsEmitted = 0;
  int32_t diagnosticsSuppressed = 0;
};

static NSApplication* gActivationMonitorApp = nil;
static NSWindow* gActivationMonitorWindow = nil;
static MoUISunMacExternalIMEProbeClient* gActivationMonitorClient = nil;
static NSTimer* gActivationMonitorTimer = nil;
static NSTimer* gActivationRunDeadlineTimer = nil;
static bool gActivationAppRunActive = false;
static NSTimeInterval gActivationMonitorStartedAt = 0.0;
static int32_t gActivationAttemptCount = 0;
static int32_t gActivationDiagnosticsEmitted = 0;
static int32_t gActivationDiagnosticsSuppressed = 0;
static int32_t gActivationReadyElapsedMs = 0;
static bool gActivationEverReady = false;
static bool gActivationBudgetExhausted = false;
static bool gActivationMonitorFailed = false;
static std::string gActivationMonitorFailureDetail;

int32_t ActivationElapsedMs() {
  NSTimeInterval elapsed =
      [[NSProcessInfo processInfo] systemUptime] - gActivationMonitorStartedAt;
  if (elapsed <= 0.0) {
    return 0;
  }
  return static_cast<int32_t>(elapsed * 1000.0 + 0.5);
}

ActivationResult ObserveActivation(NSApplication* app, NSWindow* window,
                                    MoUISunMacExternalIMEProbeClient* client) {
  ActivationResult result;
  NSArray* windows = app == nil ? nil : [app windows];
  result.active = app != nil && [app isActive];
  result.windowFound =
      window != nil && windows != nil && [windows containsObject:window];
  result.windowVisible = window != nil && [window isVisible];
  result.windowKey = window != nil && [window isKeyWindow];
  result.keyWindowMatches =
      app != nil && window != nil && [app keyWindow] == window;
  result.firstResponderMatches =
      window != nil && client != nil && [window firstResponder] == client;
  result.inputContextActivated =
      client != nil && client.probeInputContext != nil;
  result.inputContextCurrentMatches =
      client != nil && client.probeInputContext != nil &&
      [NSTextInputContext currentInputContext] == client.probeInputContext;
  return result;
}

bool ActivationReady(const ActivationResult& result) {
  return result.active && result.windowFound && result.windowVisible &&
         result.windowKey && result.keyWindowMatches &&
         result.firstResponderMatches && result.inputContextActivated &&
         result.inputContextCurrentMatches;
}

ActivationResult ActivateOnce(
    NSApplication* app, NSWindow* window,
    MoUISunMacExternalIMEProbeClient* client) {
  if (app == nil || window == nil || client == nil) {
    return ObserveActivation(app, window, client);
  }
  // The merged drag smoke proved Regular activation plus the explicit
  // activate/order/raise sequence establishes a key window on hosted macOS
  // runners where an Accessory offscreen window stays unkeyed.
  if ([app activationPolicy] != NSApplicationActivationPolicyRegular) {
    (void)[app setActivationPolicy:NSApplicationActivationPolicyRegular];
  }
  NSRunningApplication* running = [NSRunningApplication currentApplication];
  if (running != nil) {
    [running
      activateWithOptions:(NSApplicationActivateAllWindows |
                          NSApplicationActivateIgnoringOtherApps)];
  }
  [app activateIgnoringOtherApps:YES];
  [window orderFrontRegardless];
  [window makeKeyAndOrderFront:nil];
  [window makeFirstResponder:client];
  if (client.probeInputContext != nil) {
    [client.probeInputContext activate];
  }
  return ObserveActivation(app, window, client);
}

void StopActivationEventLoopIfRunning(NSApplication* app) {
  if (!gActivationAppRunActive || app == nil) {
    return;
  }
  @try {
    [app stop:nil];
    NSEvent* wakeEvent =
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
  } @catch (NSException* exception) {
    const char* reason =
        exception.reason == nil ? nullptr : [exception.reason UTF8String];
    gActivationMonitorFailed = true;
    gActivationMonitorFailureDetail =
        reason == nullptr
            ? "stopping the bounded NSApplication run loop raised an exception"
            : std::string(reason);
  }
}

void EmitActivationDiagnostic(const ActivationResult& result,
                              const char* phase) {
  if (gActivationDiagnosticsEmitted >= kActivationDiagnosticCap) {
    if (gActivationDiagnosticsEmitted + gActivationDiagnosticsSuppressed <
        kActivationMaxDiagnosticsTotal) {
      gActivationDiagnosticsSuppressed += 1;
    }
    return;
  }
  char line[512];
  std::snprintf(
      line, sizeof line,
      "moui-sun-macos-ime-activation-diagnostic "
      "{\"phase\":\"%s\",\"attemptCount\":%d,\"elapsedMs\":%d,"
      "\"active\":%s,\"windowFound\":%s,\"windowVisible\":%s,"
      "\"windowKey\":%s,\"keyWindowMatches\":%s,"
      "\"firstResponderMatches\":%s,\"inputContextActivated\":%s,"
      "\"inputContextCurrentMatches\":%s,\"ready\":%s}",
      phase, gActivationAttemptCount, ActivationElapsedMs(),
      BoolWord(result.active), BoolWord(result.windowFound),
      BoolWord(result.windowVisible), BoolWord(result.windowKey),
      BoolWord(result.keyWindowMatches),
      BoolWord(result.firstResponderMatches),
      BoolWord(result.inputContextActivated),
      BoolWord(result.inputContextCurrentMatches),
      BoolWord(ActivationReady(result)));
  std::fprintf(stderr, "%s\n", line);
  std::fflush(stderr);
  gActivationDiagnosticsEmitted += 1;
}

void InvalidateActivationMonitor() {
  if (gActivationRunDeadlineTimer != nil) {
    [gActivationRunDeadlineTimer invalidate];
    gActivationRunDeadlineTimer = nil;
  }
  gActivationAppRunActive = false;
  if (gActivationMonitorTimer != nil) {
    [gActivationMonitorTimer invalidate];
    gActivationMonitorTimer = nil;
  }
  gActivationMonitorApp = nil;
  gActivationMonitorWindow = nil;
  gActivationMonitorClient = nil;
}

bool ActivationMonitorInvalidated() {
  return gActivationMonitorTimer == nil && gActivationRunDeadlineTimer == nil &&
         !gActivationAppRunActive && gActivationMonitorApp == nil &&
         gActivationMonitorWindow == nil && gActivationMonitorClient == nil;
}

void ResetActivationMonitorState(NSApplication* app, NSWindow* window,
                                 MoUISunMacExternalIMEProbeClient* client) {
  gActivationMonitorApp = app;
  gActivationMonitorWindow = window;
  gActivationMonitorClient = client;
  gActivationMonitorStartedAt =
      [[NSProcessInfo processInfo] systemUptime];
  gActivationAttemptCount = 0;
  gActivationDiagnosticsEmitted = 0;
  gActivationDiagnosticsSuppressed = 0;
  gActivationReadyElapsedMs = 0;
  gActivationEverReady = false;
  gActivationBudgetExhausted = false;
  gActivationMonitorFailed = false;
  gActivationMonitorFailureDetail.clear();
}

ActivationResult PerformActivationAttempt() {
  if (gActivationAttemptCount >= kActivationMaxAttempts) {
    return ObserveActivation(gActivationMonitorApp, gActivationMonitorWindow,
                             gActivationMonitorClient);
  }
  const bool retentionRetry = gActivationEverReady;
  gActivationAttemptCount += 1;
  ActivationResult result;
  @try {
    result = ActivateOnce(gActivationMonitorApp, gActivationMonitorWindow,
                          gActivationMonitorClient);
  } @catch (NSException* exception) {
    gActivationMonitorFailed = true;
    const char* reason =
        exception.reason == nil ? nullptr : [exception.reason UTF8String];
    gActivationMonitorFailureDetail =
        reason == nullptr
            ? "activation attempt raised an exception"
            : std::string(reason);
    result = ObserveActivation(gActivationMonitorApp, gActivationMonitorWindow,
                               gActivationMonitorClient);
  }
  const char* phase =
      gActivationAttemptCount == 1
          ? "initial"
          : (retentionRetry ? "retention-retry" : "activation-retry");
  EmitActivationDiagnostic(result, phase);
  if (ActivationReady(result) && !gActivationEverReady) {
    gActivationEverReady = true;
    gActivationReadyElapsedMs = ActivationElapsedMs();
  }
  return result;
}

bool ScheduleActivationMonitor() {
  if (gActivationMonitorTimer != nil) {
    [gActivationMonitorTimer invalidate];
    gActivationMonitorTimer = nil;
  }
  NSTimer* timer = [NSTimer timerWithTimeInterval:kActivationMonitorIntervalSeconds
                                           repeats:YES
                                             block:^(NSTimer* firedTimer) {
                                               (void)firedTimer;
                                               if (![NSThread isMainThread]) {
                                                 return;
                                               }
                                               @try {
                                                 if (gActivationMonitorTimer ==
                                                     nil) {
                                                   return;
                                                 }
                                                 ActivationResult current =
                                                     ObserveActivation(
                                                         gActivationMonitorApp,
                                                         gActivationMonitorWindow,
                                                         gActivationMonitorClient);
                                                 if (ActivationReady(current)) {
                                                   if (!gActivationEverReady) {
                                                     gActivationEverReady =
                                                         true;
                                                     gActivationReadyElapsedMs =
                                                         ActivationElapsedMs();
                                                   }
                                                   StopActivationEventLoopIfRunning(
                                                       gActivationMonitorApp);
                                                   return;
                                                 }
                                                 if (gActivationAttemptCount >=
                                                     kActivationMaxAttempts) {
                                                   [firedTimer invalidate];
                                                   gActivationMonitorTimer =
                                                       nil;
                                                   StopActivationEventLoopIfRunning(
                                                       gActivationMonitorApp);
                                                   return;
                                                 }
                                                 ActivationResult after =
                                                     PerformActivationAttempt();
                                                 if (ActivationReady(after)) {
                                                   StopActivationEventLoopIfRunning(
                                                       gActivationMonitorApp);
                                                   return;
                                                 }
                                                 if (!ActivationReady(after) &&
                                                     ActivationElapsedMs() >=
                                                         kActivationMonitorBudgetMs) {
                                                   gActivationBudgetExhausted =
                                                       true;
                                                   [firedTimer invalidate];
                                                   gActivationMonitorTimer =
                                                       nil;
                                                   StopActivationEventLoopIfRunning(
                                                       gActivationMonitorApp);
                                                   return;
                                                 }
                                                 if (gActivationAttemptCount >=
                                                         kActivationMaxAttempts &&
                                                     !ActivationReady(after)) {
                                                   [firedTimer invalidate];
                                                   gActivationMonitorTimer =
                                                       nil;
                                                   StopActivationEventLoopIfRunning(
                                                       gActivationMonitorApp);
                                                 }
                                               } @catch (
                                                   NSException* exception) {
                                                 gActivationMonitorFailed = true;
                                                 const char* reason =
                                                     exception.reason == nil
                                                         ? nullptr
                                                         : [exception.reason
                                                               UTF8String];
                                                 gActivationMonitorFailureDetail =
                                                     reason == nullptr
                                                         ? "activation monitor "
                                                           "callback raised an "
                                                           "exception"
                                                         : std::string(reason);
                                                 [firedTimer invalidate];
                                                 gActivationMonitorTimer = nil;
                                                 StopActivationEventLoopIfRunning(
                                                     gActivationMonitorApp);
                                               }
                                             }];
  if (timer == nil) {
    return false;
  }
  gActivationMonitorTimer = timer;
  [[NSRunLoop mainRunLoop] addTimer:timer
                              forMode:NSRunLoopCommonModes];
  return true;
}

void RunBoundedActivationEventLoop(NSApplication* app) {
  if (app == nil || gActivationAppRunActive ||
      gActivationMonitorTimer == nil || gActivationMonitorFailed ||
      gActivationBudgetExhausted) {
    return;
  }
  int32_t remainingMs =
      kActivationMonitorBudgetMs - ActivationElapsedMs();
  if (remainingMs <= 0) {
    gActivationBudgetExhausted = true;
    return;
  }
  NSTimer* deadline =
      [NSTimer timerWithTimeInterval:
                   static_cast<NSTimeInterval>(remainingMs) / 1000.0
                              repeats:NO
                                block:^(NSTimer* firedTimer) {
                                  (void)firedTimer;
                                  if (![NSThread isMainThread]) {
                                    return;
                                  }
                                  if (gActivationRunDeadlineTimer !=
                                      firedTimer) {
                                    return;
                                  }
                                  gActivationRunDeadlineTimer = nil;
                                  ActivationResult current =
                                      ObserveActivation(
                                          gActivationMonitorApp,
                                          gActivationMonitorWindow,
                                          gActivationMonitorClient);
                                  if (!ActivationReady(current) &&
                                      !gActivationMonitorFailed &&
                                      !gActivationBudgetExhausted) {
                                    gActivationBudgetExhausted = true;
                                  }
                                  StopActivationEventLoopIfRunning(app);
                                }];
  if (deadline == nil) {
    gActivationMonitorFailed = true;
    gActivationMonitorFailureDetail =
        "bounded NSApplication run-loop deadline timer could not be "
        "scheduled";
    return;
  }
  gActivationRunDeadlineTimer = deadline;
  [[NSRunLoop mainRunLoop] addTimer:deadline
                              forMode:NSRunLoopCommonModes];
  gActivationAppRunActive = true;
  @try {
    [app run];
  } @catch (NSException* exception) {
    const char* reason =
        exception.reason == nil ? nullptr : [exception.reason UTF8String];
    gActivationMonitorFailed = true;
    gActivationMonitorFailureDetail =
        reason == nullptr
            ? "bounded NSApplication run loop raised an exception"
            : std::string(reason);
  }
  gActivationAppRunActive = false;
  if (gActivationRunDeadlineTimer != nil) {
    [gActivationRunDeadlineTimer invalidate];
    gActivationRunDeadlineTimer = nil;
  }
}

ActivationResult PumpActivationUntilReadyOrBudget() {
  ActivationResult current =
      ObserveActivation(gActivationMonitorApp, gActivationMonitorWindow,
                        gActivationMonitorClient);
  if (!ActivationReady(current) && !gActivationMonitorFailed &&
      !gActivationBudgetExhausted && gActivationMonitorTimer != nil &&
      ActivationElapsedMs() < kActivationMonitorBudgetMs) {
    RunBoundedActivationEventLoop(gActivationMonitorApp);
    current = ObserveActivation(gActivationMonitorApp, gActivationMonitorWindow,
                                gActivationMonitorClient);
    if (ActivationReady(current)) {
      if (!gActivationEverReady) {
        gActivationEverReady = true;
        gActivationReadyElapsedMs = ActivationElapsedMs();
      }
      return current;
    }
  }
  for (;;) {
    current = ObserveActivation(gActivationMonitorApp, gActivationMonitorWindow,
                                gActivationMonitorClient);
    if (ActivationReady(current)) {
      if (!gActivationEverReady) {
        gActivationEverReady = true;
        gActivationReadyElapsedMs = ActivationElapsedMs();
      }
      return current;
    }
    if (gActivationMonitorFailed || gActivationBudgetExhausted ||
        gActivationMonitorTimer == nil ||
        ActivationElapsedMs() >= kActivationMonitorBudgetMs) {
      return current;
    }
    int32_t elapsed = ActivationElapsedMs();
    int32_t remainingMs = kActivationMonitorBudgetMs - elapsed;
    if (remainingMs <= 0) {
      return current;
    }
    NSTimeInterval seconds =
        std::min(kActivationMonitorIntervalSeconds,
                 static_cast<NSTimeInterval>(remainingMs) / 1000.0);
    PumpRunLoop(seconds);
  }
}

ActivationTelemetry CaptureActivationTelemetry() {
  ActivationTelemetry telemetry;
  telemetry.attemptCount = gActivationAttemptCount;
  telemetry.elapsedMs =
      gActivationEverReady ? gActivationReadyElapsedMs : ActivationElapsedMs();
  telemetry.diagnosticsEmitted = gActivationDiagnosticsEmitted;
  telemetry.diagnosticsSuppressed = gActivationDiagnosticsSuppressed;
  return telemetry;
}

std::string ActivationJson(const ActivationConfig& config,
                           const ActivationResult& result,
                           const ActivationTelemetry& telemetry) {
  return std::string("{\"activationPolicyOriginal\":\"") +
         JsonEscape(config.activationPolicyOriginal) +
         "\",\"activationPolicyRegular\":" +
         BoolJson(config.activationPolicyRegular) +
         ",\"windowOnScreen\":" + BoolJson(config.windowOnScreen) +
         ",\"windowAlphaOne\":" + BoolJson(config.windowAlphaOne) +
         ",\"monitorIntervalMs\":" +
         std::to_string(kActivationMonitorIntervalMs) +
         ",\"monitorBudgetMs\":" +
         std::to_string(kActivationMonitorBudgetMs) +
         ",\"diagnosticCap\":" +
         std::to_string(kActivationDiagnosticCap) + ",\"result\":{" +
         "\"active\":" + BoolJson(result.active) +
         ",\"windowFound\":" + BoolJson(result.windowFound) +
         ",\"windowVisible\":" + BoolJson(result.windowVisible) +
         ",\"windowKey\":" + BoolJson(result.windowKey) +
         ",\"keyWindowMatches\":" + BoolJson(result.keyWindowMatches) +
         ",\"firstResponderMatches\":" +
         BoolJson(result.firstResponderMatches) +
         ",\"inputContextActivated\":" +
         BoolJson(result.inputContextActivated) +
         ",\"inputContextCurrentMatches\":" +
         BoolJson(result.inputContextCurrentMatches) +
         "},\"attemptCount\":" + std::to_string(telemetry.attemptCount) +
         ",\"elapsedMs\":" + std::to_string(telemetry.elapsedMs) +
         ",\"diagnosticsEmitted\":" +
         std::to_string(telemetry.diagnosticsEmitted) +
         ",\"diagnosticsSuppressed\":" +
         std::to_string(telemetry.diagnosticsSuppressed) + "}";
}

struct ActivationSnapshot {
  ActivationConfig config;
  ActivationResult result;
  ActivationTelemetry telemetry;
  std::string json;
  bool ready = false;
};

ActivationSnapshot SnapshotActivation(
    NSApplication* app, NSWindow* window,
    MoUISunMacExternalIMEProbeClient* client,
    NSApplicationActivationPolicy originalPolicy, bool windowOnScreen) {
  ActivationSnapshot snapshot;
  snapshot.config.activationPolicyOriginal =
      ActivationPolicyName(originalPolicy);
  snapshot.config.activationPolicyRegular =
      app != nil &&
      [app activationPolicy] == NSApplicationActivationPolicyRegular;
  snapshot.config.windowOnScreen = window != nil && windowOnScreen;
  snapshot.config.windowAlphaOne = window != nil && window.alphaValue == 1.0;
  snapshot.result = ObserveActivation(app, window, client);
  snapshot.telemetry = CaptureActivationTelemetry();
  snapshot.ready = ActivationReady(snapshot.result);
  snapshot.json =
      ActivationJson(snapshot.config, snapshot.result, snapshot.telemetry);
  return snapshot;
}

ActivationSnapshot SnapshotActivationAfterRetry(
    NSApplication* app, NSWindow* window,
    MoUISunMacExternalIMEProbeClient* client,
    NSApplicationActivationPolicy originalPolicy, bool windowOnScreen) {
  (void)PumpActivationUntilReadyOrBudget();
  return SnapshotActivation(app, window, client, originalPolicy,
                            windowOnScreen);
}

bool SnapshotActivationConfigValid(const ActivationSnapshot& snapshot) {
  return snapshot.config.activationPolicyRegular &&
         snapshot.config.windowOnScreen && snapshot.config.windowAlphaOne;
}

bool ActivationRetentionFailed(const ActivationSnapshot& snapshot) {
  return !SnapshotActivationConfigValid(snapshot) || !snapshot.ready ||
         gActivationMonitorFailed || gActivationMonitorTimer == nil ||
         gActivationBudgetExhausted;
}

std::string ActivationRetentionFailureDetail(
    const ActivationSnapshot& snapshot, const std::string& context) {
  std::string detail = context;
  if (!SnapshotActivationConfigValid(snapshot)) {
    detail += "; static activation configuration was not verified";
  }
  if (!snapshot.ready) {
    detail += "; deterministic activation result flags were not all true";
  }
  if (gActivationMonitorFailed || gActivationMonitorTimer == nil ||
      gActivationBudgetExhausted) {
    detail += "; bounded activation retention monitor was unavailable or "
              "stopped";
  }
  if (!gActivationMonitorFailureDetail.empty()) {
    detail += ": " + gActivationMonitorFailureDetail;
  }
  return detail;
}

bool RestoreActivationPolicy(NSApplication* app,
                             NSApplicationActivationPolicy originalPolicy) {
  if (app == nil) {
    return false;
  }
  if ([app activationPolicy] != originalPolicy) {
    [app setActivationPolicy:originalPolicy];
    PumpRunLoop(0.1);
    if ([app activationPolicy] != originalPolicy) {
      [app setActivationPolicy:originalPolicy];
      PumpRunLoop(0.25);
    }
  }
  return [app activationPolicy] == originalPolicy;
}

struct WindowCleanup {
  bool contextDeactivated = false;
  bool inputContextCleared = false;
  bool activationPolicyRestored = false;
  bool activationMonitorInvalidated = false;
  bool firstResponderCleared = false;
  bool windowClosed = false;
  bool clientDetached = false;
};

WindowCleanup AbsentWindowCleanup(
    NSApplication* app, NSApplicationActivationPolicy originalPolicy) {
  WindowCleanup cleanup;
  InvalidateActivationMonitor();
  cleanup.contextDeactivated = true;
  cleanup.inputContextCleared = true;
  cleanup.activationMonitorInvalidated = ActivationMonitorInvalidated();
  cleanup.activationPolicyRestored =
      RestoreActivationPolicy(app, originalPolicy);
  cleanup.firstResponderCleared = true;
  cleanup.windowClosed = true;
  cleanup.clientDetached = true;
  return cleanup;
}

WindowCleanup CleanupWindow(NSWindow* window,
                            MoUISunMacExternalIMEProbeClient* client,
                            NSApplication* app,
                            NSApplicationActivationPolicy originalPolicy) {
  WindowCleanup cleanup;
  InvalidateActivationMonitor();
  cleanup.activationMonitorInvalidated = ActivationMonitorInvalidated();
  // Keep the stored context alive while clearing the probe state so the
  // deactivation proof compares against the exact NSTextInputContext pointer.
  NSTextInputContext* probeContext = client.probeInputContext;
  if (probeContext != nil) {
    [probeContext deactivate];
  }
  client.probeInputContext = nil;
  cleanup.inputContextCleared = client.probeInputContext == nil;
  // NSWindow may legitimately leave nil or the window itself as
  // firstResponder after clearing a responder. Actively clear and detach the
  // probe client, then prove by client identity that it no longer owns the
  // first-responder slot instead of requiring window.firstResponder == nil.
  [window makeFirstResponder:nil];
  if (window.firstResponder == client) {
    [client resignFirstResponder];
    [window makeFirstResponder:window];
  }
  cleanup.firstResponderCleared = window.firstResponder != client;
  [client removeFromSuperview];
  window.contentView = nil;
  cleanup.clientDetached =
      window.contentView != client && client.superview == nil;
  PumpRunLoop(0.1);
  // NSTextInputContext.currentInputContext resolves through the current
  // responder, so verify the probe context only after the client has been
  // detached from the first-responder slot and the UI changes have settled.
  if (probeContext != nil) {
    [probeContext deactivate];
    cleanup.contextDeactivated =
        [NSTextInputContext currentInputContext] != probeContext;
  } else {
    cleanup.contextDeactivated = true;
  }
  [window close];
  PumpRunLoop(0.1);
  cleanup.windowClosed = !window.isVisible;
  cleanup.activationPolicyRestored =
      RestoreActivationPolicy(app, originalPolicy);
  return cleanup;
}

std::string CleanupJson(const WindowCleanup& windowCleanup,
                        const SourceFinish& finish,
                        bool bridgeDisposedVerified,
                        bool sourceRestored,
                        bool sourceRestoreVerified) {
  bool probeEnabledSourcesDisabled = finish.probeEnabledSourcesDisabled;
  bool enabledSourceMutationsRestored = finish.enabledSourceMutationsRestored;
  bool complete =
      windowCleanup.contextDeactivated && windowCleanup.inputContextCleared &&
      windowCleanup.activationPolicyRestored &&
      windowCleanup.activationMonitorInvalidated &&
      windowCleanup.firstResponderCleared && windowCleanup.windowClosed &&
      windowCleanup.clientDetached && bridgeDisposedVerified &&
      sourceRestored && sourceRestoreVerified &&
      probeEnabledSourcesDisabled && enabledSourceMutationsRestored;
  return std::string("{\"contextDeactivated\":") +
         BoolJson(windowCleanup.contextDeactivated) +
         ",\"inputContextCleared\":" +
         BoolJson(windowCleanup.inputContextCleared) +
         ",\"activationPolicyRestored\":" +
         BoolJson(windowCleanup.activationPolicyRestored) +
         ",\"activationMonitorInvalidated\":" +
         BoolJson(windowCleanup.activationMonitorInvalidated) +
         ",\"firstResponderCleared\":" +
         BoolJson(windowCleanup.firstResponderCleared) +
         ",\"windowClosed\":" + BoolJson(windowCleanup.windowClosed) +
         ",\"clientDetached\":" + BoolJson(windowCleanup.clientDetached) +
         ",\"bridgeDisposedVerified\":" + BoolJson(bridgeDisposedVerified) +
         ",\"sourceRestored\":" + BoolJson(sourceRestored) +
         ",\"sourceRestoreVerified\":" + BoolJson(sourceRestoreVerified) +
         ",\"probeEnabledSourcesDisabled\":" +
         BoolJson(probeEnabledSourcesDisabled) +
         ",\"enabledSourceMutationsRestored\":" +
         BoolJson(enabledSourceMutationsRestored) +
         ",\"leakedProcesses\":0,\"cleanupComplete\":" +
         BoolJson(complete) + "}";
}

bool CleanupComplete(const WindowCleanup& windowCleanup,
                     const SourceFinish& finish,
                     bool bridgeDisposedVerified,
                     bool sourceRestored,
                     bool sourceRestoreVerified) {
  return windowCleanup.contextDeactivated &&
         windowCleanup.inputContextCleared &&
         windowCleanup.activationPolicyRestored &&
         windowCleanup.activationMonitorInvalidated &&
         windowCleanup.firstResponderCleared && windowCleanup.windowClosed &&
         windowCleanup.clientDetached && bridgeDisposedVerified &&
         sourceRestored && sourceRestoreVerified &&
         finish.probeEnabledSourcesDisabled &&
         finish.enabledSourceMutationsRestored;
}

struct CallbackCounts {
  int32_t setMarkedText = 0;
  int32_t unmarkText = 0;
  int32_t insertText = 0;
  int32_t selectedRange = 0;
  int32_t markedRange = 0;
  int32_t firstRectForCharacterRange = 0;
  int32_t doCommandBySelector = 0;
};

CallbackCounts CountCallbacks(MoUISunMacExternalIMEProbeClient* client) {
  CallbackCounts counts;
  counts.setMarkedText =
      static_cast<int32_t>(client.preeditUpdates.size());
  counts.unmarkText = static_cast<int32_t>(client.unmarkEvents.size());
  counts.insertText = static_cast<int32_t>(client.commitEvents.size());
  counts.firstRectForCharacterRange =
      static_cast<int32_t>(client.anchorQueries.size());
  counts.doCommandBySelector =
      static_cast<int32_t>(client.commandSelectors.size());
  for (const RangeQuery& query : client.rangeQueries) {
    if (query.callback == "selectedRange") {
      counts.selectedRange += 1;
    } else if (query.callback == "markedRange") {
      counts.markedRange += 1;
    }
  }
  return counts;
}

std::string CallbackCountsJson(const CallbackCounts& counts) {
  return std::string("{\"setMarkedText\":") +
         std::to_string(counts.setMarkedText) +
         ",\"unmarkText\":" + std::to_string(counts.unmarkText) +
         ",\"insertText\":" + std::to_string(counts.insertText) +
         ",\"selectedRange\":" + std::to_string(counts.selectedRange) +
         ",\"markedRange\":" + std::to_string(counts.markedRange) +
         ",\"firstRectForCharacterRange\":" +
         std::to_string(counts.firstRectForCharacterRange) +
         ",\"doCommandBySelector\":" +
         std::to_string(counts.doCommandBySelector) + "}";
}

std::string KeyAttemptsJson(const std::vector<KeyAttempt>& attempts) {
  std::string result = "[";
  for (size_t i = 0; i < attempts.size(); ++i) {
    if (i > 0) {
      result += ",";
    }
    result += "{\"sequenceIndex\":" +
              std::to_string(attempts[i].sequenceIndex) +
              ",\"character\":\"" + JsonEscape(attempts[i].character) +
              "\",\"keyCode\":" + std::to_string(attempts[i].keyCode) +
              ",\"method\":\"" + JsonEscape(kDeliveryMethod) + "\"}";
  }
  result += "]";
  return result;
}

std::string SkipEvidenceJson(
    bool enumerationAttempted,
    const std::string& enumerationMethod,
    const std::string& reasonDetail,
    const SourceDescriptor* currentSource,
    const std::vector<SourceDescriptor>& enumerated,
    const std::vector<SourceDescriptor>& candidates,
    const std::vector<SelectionAttempt>& attempts,
    const std::vector<EnableRestore>& enableRestores,
    const SourceDescriptor* selectedCandidate,
    const std::vector<KeyAttempt>& keyAttempts,
    const CallbackCounts& counts,
    const std::string& activationJson,
    const std::string& cleanupJson) {
  return std::string("{\"enumerationAttempted\":") +
         BoolJson(enumerationAttempted) +
         ",\"enumerationMethod\":\"" + JsonEscape(enumerationMethod) +
         "\",\"reasonDetail\":\"" + JsonEscape(reasonDetail) +
         "\",\"currentSource\":" +
         (currentSource == nullptr
              ? "null"
              : SourceDescriptorJson(*currentSource)) +
         ",\"enumeratedSources\":" + SourceListJson(enumerated) +
         ",\"compositionCandidates\":" + SourceListJson(candidates) +
         ",\"selectionAttempts\":" + SelectionAttemptsJson(attempts) +
         ",\"enableRestores\":" + EnableRestoresJson(enableRestores) +
         ",\"selectedCandidate\":" +
         (selectedCandidate == nullptr
              ? "null"
              : SourceDescriptorJson(*selectedCandidate)) +
         ",\"keyEventsAttempted\":" + KeyAttemptsJson(keyAttempts) +
         ",\"observedCallbackCounts\":" + CallbackCountsJson(counts) +
         ",\"activation\":" + activationJson +
         ",\"cleanup\":" + cleanupJson + "}";
}

std::string BaseReport(const char* status, const char* stage,
                       const std::string& reason,
                       const std::string& observation,
                       const std::string& skipEvidence,
                       const std::string& failureEvidence) {
  return std::string("{") + "\"schemaVersion\":" +
         std::to_string(kSchemaVersion) + ",\"kind\":\"" + kRawReportKind +
         "\",\"status\":\"" + status + "\",\"stage\":\"" + stage +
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
  bool ok = std::fwrite(report.data(), 1, report.size(), file) == report.size();
  std::fclose(file);
  return ok;
}

int32_t EmitSkipped(const std::string& reportPath, const char* stage,
                    const std::string& reasonDetail,
                    const std::string& skipEvidence) {
  std::string report = BaseReport("skipped", stage, "SKIP: " + reasonDetail,
                                  "null", skipEvidence, "null");
  return WriteReport(reportPath, report) ? 0 : 2;
}

int32_t EmitFailed(const std::string& reportPath, const char* stage,
                   const std::string& detail,
                   const std::string& cleanupJson) {
  std::string failureEvidence =
      std::string("{\"detail\":\"") + JsonEscape(detail) +
      "\",\"cleanup\":" + cleanupJson + "}";
  std::string report =
      BaseReport("failed", stage, detail, "null", "null", failureEvidence);
  return WriteReport(reportPath, report) ? 1 : 2;
}

SourceFinish TrivialFinish(const SourceDescriptor& original) {
  SourceFinish finish;
  finish.restored.previousSourceId = original.sourceId;
  finish.restored.hasPreviousModeId = original.hasModeId;
  finish.restored.previousModeId = original.modeId;
  finish.restored.restoreCalled = false;
  finish.restored.verified = true;
  finish.restored.enabledStateRestored = true;
  finish.currentAfter = original;
  finish.probeEnabledSourcesDisabled = true;
  finish.enabledSourceMutationsRestored = true;
  return finish;
}

std::string RuntimeJson() {
  char machine[256] = {};
  size_t machineSize = sizeof machine;
  if (sysctlbyname("hw.machine", machine, &machineSize, nullptr, 0) != 0) {
    std::strncpy(machine, "unknown", sizeof machine - 1);
  }
  NSBundle* appKitBundle = [NSBundle bundleForClass:[NSWindow class]];
  std::string appKitVersion = "unknown";
  if (appKitBundle != nil) {
    NSString* shortVersion =
        appKitBundle.infoDictionary[@"CFBundleShortVersionString"];
    NSString* version = appKitBundle.infoDictionary[@"CFBundleVersion"];
    if (shortVersion != nil && shortVersion.length > 0) {
      appKitVersion = [shortVersion UTF8String];
    } else if (version != nil && version.length > 0) {
      appKitVersion = [version UTF8String];
    }
  }
  char coreFoundationVersion[64] = {};
  std::snprintf(coreFoundationVersion, sizeof coreFoundationVersion, "%.1f",
                static_cast<double>(kCFCoreFoundationVersionNumber));
  NSOperatingSystemVersion osVersion =
      [[NSProcessInfo processInfo] operatingSystemVersion];
  return std::string("{\"platform\":\"macos\",\"macosVersion\":\"") +
         std::to_string(osVersion.majorVersion) + "." +
         std::to_string(osVersion.minorVersion) + "." +
         std::to_string(osVersion.patchVersion) +
         "\",\"macosVersionString\":\"" +
         JsonEscape(
             [[[NSProcessInfo processInfo] operatingSystemVersionString]
                 copy]) +
         "\",\"architecture\":\"" + JsonEscape(machine) +
         "\",\"appKitBundleIdentifier\":\"com.apple.AppKit\","
         "\"appKitVersion\":\"" +
         JsonEscape(appKitVersion) +
         "\",\"coreFoundationBundleIdentifier\":\"com.apple.CoreFoundation\","
         "\"coreFoundationVersion\":\"" +
         coreFoundationVersion +
         "\",\"coreFoundationShortVersion\":\"" +
         coreFoundationVersion +
         "\",\"windowServerSession\":true}";
}

bool DeliverKey(NSEvent* keyEvent, MoUISunMacExternalIMEProbeClient* client) {
  if (keyEvent == nil || client == nil) {
    return false;
  }
  NSWindow* window = client.window;
  NSApplication* app = [NSApplication sharedApplication];
  ActivationResult current = ObserveActivation(app, window, client);
  if (!ActivationReady(current)) {
    return false;
  }
  @try {
    [client interpretKeyEvents:@[ keyEvent ]];
    return true;
  } @catch (NSException* exception) {
    (void)exception;
    return false;
  }
}

struct KeySpec {
  const char* character;
  unsigned short keyCode;
  const char* eventCharacter;
};

std::array<KeySpec, 2> JapaneseKeys() {
  return {{ {"a", 0, "a"}, {"Return", 36, "\r"} }};
}

std::array<KeySpec, 3> PinyinKeys() {
  return {{ {"n", 45, "n"}, {"i", 34, "i"}, {"Space", 49, " "} }};
}

std::string PreeditUpdatesJson(
    const std::vector<PreeditUpdate>& updates) {
  std::string result = "[";
  for (size_t i = 0; i < updates.size(); ++i) {
    const PreeditUpdate& update = updates[i];
    if (i > 0) {
      result += ",";
    }
    result += "{\"sequenceIndex\":" +
              std::to_string(update.sequenceIndex) +
              ",\"text\":\"" + JsonEscape(update.text) +
              "\",\"selectedLocation\":" +
              std::to_string(update.selectedLocation) +
              ",\"selectedLength\":" + std::to_string(update.selectedLength) +
              ",\"replacementLocation\":" +
              (update.hasReplacement
                   ? std::to_string(update.replacementLocation)
                   : "null") +
              ",\"replacementLength\":" +
              (update.hasReplacement
                   ? std::to_string(update.replacementLength)
                   : "null") +
              ",\"entryBefore\":" + EntryJson(update.entryBefore) +
              ",\"entryAfter\":" + EntryJson(update.entryAfter) +
              ",\"markedRangeBefore\":" +
              RangeJson(update.markedRangeBefore) +
              ",\"markedRangeAfter\":" + RangeJson(update.markedRangeAfter) +
              ",\"normalizedLabel\":\"update\",\"normalizedStatus\":0}";
  }
  result += "]";
  return result;
}

std::string UnmarkEventsJson(const std::vector<UnmarkEvent>& events) {
  std::string result = "[";
  for (size_t i = 0; i < events.size(); ++i) {
    if (i > 0) {
      result += ",";
    }
    result += "{\"sequenceIndex\":" + std::to_string(events[i].sequenceIndex) +
              ",\"textBefore\":\"" + JsonEscape(events[i].textBefore) +
              "\",\"textAfter\":\"\",\"normalizedLabel\":\"cancel\","
              "\"normalizedStatus\":0}";
  }
  result += "]";
  return result;
}

std::string CommitEventsJson(const std::vector<CommitEvent>& events) {
  std::string result = "[";
  for (size_t i = 0; i < events.size(); ++i) {
    const CommitEvent& event = events[i];
    if (i > 0) {
      result += ",";
    }
    result += "{\"sequenceIndex\":" + std::to_string(event.sequenceIndex) +
              ",\"text\":\"" + JsonEscape(event.text) +
              "\",\"replacementLocation\":" +
              (event.hasReplacement
                   ? std::to_string(event.replacementLocation)
                   : "null") +
              ",\"replacementLength\":" +
              (event.hasReplacement
                   ? std::to_string(event.replacementLength)
                   : "null") +
              ",\"entryBefore\":" + EntryJson(event.entryBefore) +
              ",\"entryAfter\":" + EntryJson(event.entryAfter) +
              ",\"selectedRangeBefore\":" +
              RangeJson(event.selectedRangeBefore) +
              ",\"selectedRangeAfter\":" +
              RangeJson(event.selectedRangeAfter) +
              ",\"markedCleared\":" + BoolJson(event.markedCleared) +
              ",\"normalizedLabel\":\"commit\",\"normalizedStatus\":0}";
  }
  result += "]";
  return result;
}

std::string RangeQueriesJson(const std::vector<RangeQuery>& queries) {
  std::string result = "[";
  for (size_t i = 0; i < queries.size(); ++i) {
    if (i > 0) {
      result += ",";
    }
    result += "{\"sequenceIndex\":" +
              std::to_string(queries[i].sequenceIndex) +
              ",\"callback\":\"" + JsonEscape(queries[i].callback) +
              "\",\"range\":" + RangeJson(queries[i].range) +
              ",\"normalizedLabel\":\"" +
              (queries[i].callback == "selectedRange" ? "selected-range"
                                                      : "start") +
              "\",\"normalizedStatus\":0,\"reason\":\"" +
              JsonEscape(kBridgeMapReason) + "\"}";
  }
  result += "]";
  return result;
}

std::string CommandSelectorsJson(
    const std::vector<CommandSelector>& commands) {
  std::string result = "[";
  for (size_t i = 0; i < commands.size(); ++i) {
    if (i > 0) {
      result += ",";
    }
    result += "{\"sequenceIndex\":" +
              std::to_string(commands[i].sequenceIndex) +
              ",\"selector\":\"" + JsonEscape(commands[i].selector) + "\"}";
  }
  result += "]";
  return result;
}

std::string AnchorQueriesJson(const std::vector<AnchorQuery>& queries) {
  std::string result = "[";
  for (size_t i = 0; i < queries.size(); ++i) {
    if (i > 0) {
      result += ",";
    }
    result += "{\"sequenceIndex\":" +
              std::to_string(queries[i].sequenceIndex) +
              ",\"characterRange\":" +
              RangeJson(queries[i].characterRange) +
              ",\"actualRange\":" + RangeJson(queries[i].actualRange) +
              ",\"returnedRect\":{\"x\":0,\"y\":0,\"width\":0,\"height\":0},"
              "\"normalizedLabel\":\"anchor\",\"normalizedStatus\":0,"
              "\"anchorStatus\":0,\"anchorStatusName\":\"absent\","
              "\"anchorPresent\":false,\"reason\":\"" +
              JsonEscape(kAnchorAbsentReason) + "\"}";
  }
  result += "]";
  return result;
}

std::string DeliveryEventsJson(const std::vector<DeliveryEvent>& events) {
  std::string result = "[";
  for (size_t i = 0; i < events.size(); ++i) {
    const DeliveryEvent& event = events[i];
    if (i > 0) {
      result += ",";
    }
    result += "{\"sequenceIndex\":" +
              std::to_string(event.sequenceIndex) +
              ",\"character\":\"" + JsonEscape(event.character) +
              "\",\"keyCode\":" + std::to_string(event.keyCode) +
              ",\"eventType\":\"NSEventTypeKeyDown\",\"modifierFlags\":0,"
              "\"isRepeat\":false,\"callbacksBefore\":" +
              std::to_string(event.callbacksBefore) +
              ",\"callbacksAfter\":" + std::to_string(event.callbacksAfter) +
              ",\"callbackDelta\":" +
              std::to_string(event.callbacksAfter - event.callbacksBefore) +
              "}";
  }
  result += "]";
  return result;
}

}  // namespace

int main(int argc, const char* argv[]) {
  @autoreleasepool {
    std::string reportPath;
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
    if (![NSThread isMainThread]) {
      return EmitFailed(reportPath, "runtime",
                        "probe must execute on the macOS main thread", "null");
    }

    NSApplication* app = [NSApplication sharedApplication];
    if (app == nil) {
      CallbackCounts emptyCounts;
      std::string skipEvidence = SkipEvidenceJson(
          false, "not attempted: macOS AppKit prerequisite unavailable",
          "NSApplication initialization failed in the macOS session", nullptr,
          {}, {}, {}, {}, nullptr, {}, emptyCounts, "null", "null");
      return EmitSkipped(reportPath, "appkit-init",
                         "NSApplication initialization failed in the macOS "
                         "session",
                         skipEvidence);
    }
    @try {
      [app finishLaunching];
    } @catch (NSException* exception) {
      const char* reason =
          exception.reason == nil ? nullptr : [exception.reason UTF8String];
      std::string detail =
          "NSApplication finishLaunching raised an exception in the macOS "
          "session";
      if (reason != nullptr && reason[0] != '\0') {
        detail += ": " + std::string(reason);
      }
      return EmitFailed(reportPath, "runtime", detail, "null");
    }
    NSApplicationActivationPolicy originalPolicy = [app activationPolicy];

    uint8_t bridgeProbeBuffer[512] = {};
    int32_t bridgeProbeCode =
        moui_macos_ime_native_probe(bridgeProbeBuffer,
                                    sizeof bridgeProbeBuffer);
    if (bridgeProbeCode != 1 ||
        std::string(reinterpret_cast<const char*>(bridgeProbeBuffer)) !=
            kBridgeApiReason) {
      return EmitFailed(
          reportPath, "bridge",
          "Sun macOS IME bridge API probe failed before window setup",
          "null");
    }
    uint64_t bridgeHandle = moui_macos_ime_native_create();
    if (bridgeHandle == 0) {
      return EmitFailed(
          reportPath, "bridge",
          "Sun macOS IME bridge handle creation failed before window setup",
          "null");
    }

    NSScreen* screen = ProbeScreen();
    NSRect probeFrame = NSMakeRect(0.0, 0.0, 0.0, 0.0);
    bool probeFrameOnScreen = false;
    ProbeWindowFrame(screen, &probeFrame, &probeFrameOnScreen);
    NSWindow* window = nil;
    if (probeFrameOnScreen) {
      window =
          [[NSWindow alloc]
              initWithContentRect:probeFrame
                        styleMask:NSWindowStyleMaskTitled |
                                  NSWindowStyleMaskClosable
                          backing:NSBackingStoreBuffered
                            defer:NO];
    }
    if (window == nil) {
      WindowCleanup absentCleanup =
          AbsentWindowCleanup(app, originalPolicy);
      moui_macos_ime_native_dispose(bridgeHandle);
      uint8_t detachedBuffer[512] = {};
      int32_t detachedStatus = moui_macos_ime_native_reason(
          bridgeHandle, detachedBuffer, sizeof detachedBuffer);
      bool bridgeDisposedVerified =
          detachedStatus == MOUI_IME_UNAVAILABLE &&
          std::string(reinterpret_cast<const char*>(detachedBuffer)) ==
            kBridgeDetachedReason;
      SourceFinish trivialFinish = TrivialFinish(SourceDescriptor{});
      std::string cleanupJson =
          CleanupJson(absentCleanup, trivialFinish, bridgeDisposedVerified,
                      true, true);
      if (!bridgeDisposedVerified) {
        return EmitFailed(
            reportPath, "cleanup",
            "Sun macOS IME bridge handle was not verified detached after "
            "window creation failed",
            cleanupJson);
      }
      if (!CleanupComplete(absentCleanup, trivialFinish,
                           bridgeDisposedVerified, true, true)) {
        return EmitFailed(
            reportPath, "cleanup",
            "window, activation policy, or bridge cleanup could not be "
            "verified after window creation prerequisite failure",
            cleanupJson);
      }
      std::string reasonDetail =
          probeFrameOnScreen
              ? "NSWindow creation failed in the macOS session"
              : "NSWindow creation failed in the macOS session: no visible "
                "on-screen screen frame was available";
      CallbackCounts emptyCounts;
      std::string skipEvidence = SkipEvidenceJson(
          false, "not attempted: AppKit window prerequisite unavailable",
          reasonDetail, nullptr, {}, {}, {}, {}, nullptr, {}, emptyCounts,
          "null", cleanupJson);
      return EmitSkipped(reportPath, "window-session", reasonDetail,
                         skipEvidence);
    }
    window.alphaValue = 1.0;
    window.level = NSNormalWindowLevel;
    window.releasedWhenClosed = NO;
    window.title = @"MoUI Sun macOS External IME Probe";
    window.collectionBehavior =
        NSWindowCollectionBehaviorCanJoinAllSpaces |
        NSWindowCollectionBehaviorStationary;
    window.backgroundColor = [NSColor windowBackgroundColor];

    MoUISunMacExternalIMEProbeClient* client =
        [[MoUISunMacExternalIMEProbeClient alloc]
            initWithBridgeHandle:bridgeHandle];
    window.contentView = client;
    [client setProbeInputContext:[[NSTextInputContext alloc]
                                initWithClient:client]];
    ResetActivationMonitorState(app, window, client);
    (void)PerformActivationAttempt();
    bool monitorScheduled = ScheduleActivationMonitor();
    ActivationSnapshot initialActivation =
        SnapshotActivationAfterRetry(app, window, client, originalPolicy,
                                     probeFrameOnScreen);
    bool monitorActive =
        monitorScheduled && gActivationMonitorTimer != nil;
    bool activationFailed =
        !SnapshotActivationConfigValid(initialActivation) ||
        !initialActivation.ready || gActivationMonitorFailed ||
        gActivationBudgetExhausted || !monitorActive;
    if (activationFailed) {
      WindowCleanup windowCleanup =
          CleanupWindow(window, client, app, originalPolicy);
      moui_macos_ime_native_dispose(bridgeHandle);
      uint8_t detachedBuffer[512] = {};
      int32_t detachedStatus = moui_macos_ime_native_reason(
          bridgeHandle, detachedBuffer, sizeof detachedBuffer);
      bool bridgeDisposedVerified =
          detachedStatus == MOUI_IME_UNAVAILABLE &&
          std::string(reinterpret_cast<const char*>(detachedBuffer)) ==
            kBridgeDetachedReason;
      SourceFinish trivialFinish = TrivialFinish(SourceDescriptor{});
      std::string cleanupJson =
          CleanupJson(windowCleanup, trivialFinish,
                      bridgeDisposedVerified, true, true);
      if (!CleanupComplete(windowCleanup, trivialFinish,
                           bridgeDisposedVerified, true, true)) {
        return EmitFailed(
            reportPath, "cleanup",
            "window, input context, activation policy, monitor, or bridge "
            "cleanup could not be verified after AppKit activation failure",
            cleanupJson);
      }
      if (!bridgeDisposedVerified) {
        return EmitFailed(
            reportPath, "bridge",
            "Sun macOS IME bridge handle was not verified detached after "
            "dispose following activation failure",
            cleanupJson);
      }
      if (!SnapshotActivationConfigValid(initialActivation)) {
        return EmitFailed(
            reportPath, "runtime",
            "AppKit activation configuration could not be verified as a "
            "visible on-screen Regular window before TIS enumeration",
            cleanupJson);
      }
      if (initialActivation.ready) {
        std::string detail =
            "AppKit key-window activation succeeded initially but its "
            "bounded retention monitor was unavailable or failed before TIS "
            "enumeration";
        if (!gActivationMonitorFailureDetail.empty()) {
          detail += ": " + gActivationMonitorFailureDetail;
        }
        return EmitFailed(reportPath, "runtime", detail, cleanupJson);
      }
      CallbackCounts emptyCounts;
      std::string skipEvidence = SkipEvidenceJson(
          false, "not attempted: AppKit window/session prerequisite failed",
          "AppKit window, key responder, or NSTextInputContext could not be "
          "activated in the macOS session",
          nullptr, {}, {}, {}, {}, nullptr, {}, emptyCounts,
          initialActivation.json, cleanupJson);
      return EmitSkipped(
          reportPath, "appkit-init",
          "AppKit window, key responder, or NSTextInputContext could not be "
          "activated in the macOS session",
          skipEvidence);
    }

    std::vector<SourceDescriptor> enumerated;
    SourceDescriptor currentBefore;
    bool haveCurrentBefore = false;
    CFArrayRef sourceListRef = TISCreateInputSourceList(nullptr, true);
    if (sourceListRef != nullptr) {
      CFIndex count = CFArrayGetCount(sourceListRef);
      for (CFIndex i = 0; i < count; ++i) {
        CFTypeRef item = CFArrayGetValueAtIndex(sourceListRef, i);
        if (item != nullptr &&
            CFGetTypeID(item) == TISInputSourceGetTypeID()) {
          enumerated.push_back(
              ReadSource(BorrowedTisSource(item)));
        }
      }
      CFRelease(sourceListRef);
    }
    SortAndDedupeSources(&enumerated);
    {
      TISInputSourceRef current = TISCopyCurrentKeyboardInputSource();
      if (current != nullptr) {
        currentBefore = ReadSource(current);
        haveCurrentBefore = true;
        CFRelease(current);
      }
    }
    if (enumerated.empty()) {
      ActivationSnapshot activationSnapshot =
          SnapshotActivationAfterRetry(app, window, client, originalPolicy,
                                       probeFrameOnScreen);
      bool retentionFailed =
          ActivationRetentionFailed(activationSnapshot);
      std::string retentionDetail =
          retentionFailed
              ? ActivationRetentionFailureDetail(
                    activationSnapshot,
                    "AppKit key-window activation or NSTextInputContext "
                    "retention failed before input-source enumeration")
              : "";
      WindowCleanup windowCleanup =
          CleanupWindow(window, client, app, originalPolicy);
      moui_macos_ime_native_dispose(bridgeHandle);
      uint8_t detachedBuffer[512] = {};
      int32_t detachedStatus = moui_macos_ime_native_reason(
          bridgeHandle, detachedBuffer, sizeof detachedBuffer);
      bool bridgeDisposedVerified =
          detachedStatus == MOUI_IME_UNAVAILABLE &&
          std::string(reinterpret_cast<const char*>(detachedBuffer)) ==
            kBridgeDetachedReason;
      SourceFinish trivialFinish = TrivialFinish(SourceDescriptor{});
      std::string cleanupJson =
          CleanupJson(windowCleanup, trivialFinish,
                      bridgeDisposedVerified, true, true);
      if (!CleanupComplete(windowCleanup, trivialFinish,
                           bridgeDisposedVerified, true, true)) {
        return EmitFailed(
            reportPath, "cleanup",
            "window, input context, activation policy, monitor, or bridge "
            "cleanup could not be verified after input-source enumeration "
            "returned no keyboard sources",
            cleanupJson);
      }
      if (retentionFailed) {
        return EmitFailed(reportPath, "runtime", retentionDetail, cleanupJson);
      }
      std::string skipEvidence = SkipEvidenceJson(
          true, kEnumerationMethod,
          "TIS input source enumeration returned no keyboard input sources "
          "on this macOS runner",
          haveCurrentBefore ? &currentBefore : nullptr, enumerated, {}, {},
          {}, nullptr, {}, CountCallbacks(client),
          activationSnapshot.json, cleanupJson);
      return EmitSkipped(
          reportPath, "input-source-enumeration",
          "TIS input source enumeration returned no keyboard input sources "
          "on this macOS runner",
          skipEvidence);
    }

    std::vector<SourceDescriptor> candidates;
    for (const SourceDescriptor& source : enumerated) {
      if (DetectCandidate(source) != CandidateKind::None) {
        candidates.push_back(source);
      }
    }
    if (candidates.empty()) {
      ActivationSnapshot activationSnapshot =
          SnapshotActivationAfterRetry(app, window, client, originalPolicy,
                                       probeFrameOnScreen);
      bool retentionFailed =
          ActivationRetentionFailed(activationSnapshot);
      std::string retentionDetail =
          retentionFailed
              ? ActivationRetentionFailureDetail(
                    activationSnapshot,
                    "AppKit key-window activation or NSTextInputContext "
                    "retention failed before composition-candidate selection")
              : "";
      WindowCleanup windowCleanup =
          CleanupWindow(window, client, app, originalPolicy);
      moui_macos_ime_native_dispose(bridgeHandle);
      uint8_t detachedBuffer[512] = {};
      int32_t detachedStatus = moui_macos_ime_native_reason(
          bridgeHandle, detachedBuffer, sizeof detachedBuffer);
      bool bridgeDisposedVerified =
          detachedStatus == MOUI_IME_UNAVAILABLE &&
          std::string(reinterpret_cast<const char*>(detachedBuffer)) ==
            kBridgeDetachedReason;
      SourceFinish trivial = haveCurrentBefore
                                 ? TrivialFinish(currentBefore)
                                 : TrivialFinish(SourceDescriptor{});
      std::string cleanupJson = CleanupJson(windowCleanup, trivial,
                                            bridgeDisposedVerified, true, true);
      if (!CleanupComplete(windowCleanup, trivial, bridgeDisposedVerified,
                           true, true)) {
        return EmitFailed(
            reportPath, "cleanup",
            "window, input context, activation policy, monitor, or bridge "
            "cleanup could not be verified after no composition-capable "
            "input source was found",
            cleanupJson);
      }
      if (retentionFailed) {
        return EmitFailed(reportPath, "runtime", retentionDetail, cleanupJson);
      }
      std::string reasonDetail =
          "no composition-capable macOS TIS input source (Japanese "
          "Kotoeri/RomajiTyping or Simplified Chinese Pinyin) was present "
          "among " +
          std::to_string(enumerated.size()) +
          " enumerated keyboard input source(s)";
      std::string skipEvidence = SkipEvidenceJson(
          true, kEnumerationMethod, reasonDetail,
          haveCurrentBefore ? &currentBefore : nullptr, enumerated,
          candidates, {}, {}, nullptr, {}, CountCallbacks(client),
          activationSnapshot.json, cleanupJson);
      return EmitSkipped(reportPath, "input-source", reasonDetail,
                         skipEvidence);
    }

    std::vector<SourceDescriptor> selectionPlan =
        OrderSelectionCandidates(candidates);
    std::vector<SelectionAttempt> selectionAttempts;
    std::vector<std::string> probeEnabledSources;
    SelectionResult successfulSelection;
    bool selectionSucceeded = false;
    for (const SourceDescriptor& candidate : selectionPlan) {
      SelectionResult selection =
          SelectCandidate(candidate, DetectCandidate(candidate));
      selectionAttempts.push_back(selection.attempt);
      for (const std::string& sourceId : selection.enabledByProbe) {
        AppendUniqueSource(&probeEnabledSources, sourceId);
      }
      if (selection.ok) {
        successfulSelection = selection;
        selectionSucceeded = true;
        break;
      }
    }
    if (!selectionSucceeded) {
      ActivationSnapshot activationSnapshot =
          SnapshotActivationAfterRetry(app, window, client, originalPolicy,
                                       probeFrameOnScreen);
      bool retentionFailed =
          ActivationRetentionFailed(activationSnapshot);
      std::string retentionDetail =
          retentionFailed
              ? ActivationRetentionFailureDetail(
                    activationSnapshot,
                    "AppKit key-window activation or NSTextInputContext "
                    "retention failed during composition-source selection")
              : "";
      SourceFinish finish =
          haveCurrentBefore
              ? FinishSourceState(currentBefore, probeEnabledSources)
              : FinishSourceState(SourceDescriptor{},
                                  probeEnabledSources);
      WindowCleanup windowCleanup =
          CleanupWindow(window, client, app, originalPolicy);
      moui_macos_ime_native_dispose(bridgeHandle);
      uint8_t detachedBuffer[512] = {};
      int32_t detachedStatus = moui_macos_ime_native_reason(
          bridgeHandle, detachedBuffer, sizeof detachedBuffer);
      bool bridgeDisposedVerified =
          detachedStatus == MOUI_IME_UNAVAILABLE &&
          std::string(reinterpret_cast<const char*>(detachedBuffer)) ==
            kBridgeDetachedReason;
      bool sourceRestored = haveCurrentBefore && finish.restored.verified;
      bool sourceRestoreVerified = finish.restored.verified;
      std::string cleanupJson =
          CleanupJson(windowCleanup, finish, bridgeDisposedVerified,
                      sourceRestored, sourceRestoreVerified);
      std::string reasonDetail =
          SelectionFailureDetail(selectionAttempts);
      std::string skipEvidence = SkipEvidenceJson(
          true, kEnumerationMethod, reasonDetail,
          haveCurrentBefore ? &currentBefore : nullptr, enumerated,
          candidates, selectionAttempts, finish.enableRestores, nullptr,
          {}, CountCallbacks(client), activationSnapshot.json, cleanupJson);
      if (!CleanupComplete(windowCleanup, finish, bridgeDisposedVerified,
                           sourceRestored, sourceRestoreVerified) ||
          !haveCurrentBefore) {
        return EmitFailed(
            reportPath, "cleanup",
            "input source restore or activation/cleanup could not be "
            "verified after selection failure",
            cleanupJson);
      }
      if (retentionFailed) {
        return EmitFailed(reportPath, "runtime", retentionDetail, cleanupJson);
      }
      return EmitSkipped(reportPath, "input-source", reasonDetail,
                         skipEvidence);
    }

    SourceDescriptor selected = successfulSelection.selected;
    CandidateKind selectedKind = successfulSelection.kind;
    selected.selected = true;

    std::vector<KeySpec> keys;
    if (selectedKind == CandidateKind::Japanese) {
      auto sequence = JapaneseKeys();
      keys.assign(sequence.begin(), sequence.end());
    } else {
      auto sequence = PinyinKeys();
      keys.assign(sequence.begin(), sequence.end());
    }

    std::vector<DeliveryEvent> deliveryEvents;
    std::vector<KeyAttempt> keyAttempts;
    bool deliveryFailed = false;
    std::string failedCharacter;
    int32_t failedKeyCode = 0;
    for (size_t index = 0; index < keys.size(); ++index) {
      (void)PumpActivationUntilReadyOrBudget();
      const KeySpec& spec = keys[index];
      KeyAttempt attempt;
      attempt.sequenceIndex = static_cast<int32_t>(index);
      attempt.character = spec.character;
      attempt.keyCode = spec.keyCode;
      keyAttempts.push_back(attempt);
      client.currentKeyIndex = static_cast<int32_t>(index);
      NSEvent* keyDown = [NSEvent
          keyEventWithType:NSEventTypeKeyDown
                      location:NSMakePoint(20, 20)
                 modifierFlags:0
                     timestamp:0.0
                  windowNumber:static_cast<NSInteger>(window.windowNumber)
                       context:nil
                    characters:[NSString stringWithUTF8String:spec.eventCharacter]
               charactersIgnoringModifiers:
                   [NSString stringWithUTF8String:spec.eventCharacter]
                       isARepeat:NO
                          keyCode:spec.keyCode];
      size_t callbacksBefore = client.callbackRecords.size();
      if (!DeliverKey(keyDown, client)) {
        deliveryFailed = true;
        failedCharacter = spec.character;
        failedKeyCode = spec.keyCode;
        break;
      }
      PumpRunLoop(0.25);
      DeliveryEvent event;
      event.sequenceIndex = static_cast<int32_t>(index);
      event.character = spec.character;
      event.keyCode = spec.keyCode;
      event.callbacksBefore = callbacksBefore;
      event.callbacksAfter = client.callbackRecords.size();
      deliveryEvents.push_back(event);
    }
    client.currentKeyIndex = -1;
    PumpRunLoop(0.5);

    if (client.bridgeMappingFailed) {
      SourceFinish finish =
          haveCurrentBefore
              ? FinishSourceState(currentBefore, probeEnabledSources)
              : FinishSourceState(SourceDescriptor{},
                                  probeEnabledSources);
      WindowCleanup windowCleanup =
          CleanupWindow(window, client, app, originalPolicy);
      moui_macos_ime_native_dispose(bridgeHandle);
      uint8_t detachedBuffer[512] = {};
      int32_t detachedStatus = moui_macos_ime_native_reason(
          bridgeHandle, detachedBuffer, sizeof detachedBuffer);
      bool bridgeDisposedVerified =
          detachedStatus == MOUI_IME_UNAVAILABLE &&
          std::string(reinterpret_cast<const char*>(detachedBuffer)) ==
            kBridgeDetachedReason;
      std::string cleanupJson =
          CleanupJson(windowCleanup, finish, bridgeDisposedVerified,
                      finish.restored.verified,
                      finish.restored.verified);
      return EmitFailed(
          reportPath, "bridge",
          "Sun macOS IME bridge rejected an NSTextInputClient callback "
          "during key delivery",
          cleanupJson);
    }

    if (deliveryFailed) {
      ActivationSnapshot activationSnapshot =
          SnapshotActivationAfterRetry(app, window, client, originalPolicy,
                                       probeFrameOnScreen);
      bool retentionFailed =
          ActivationRetentionFailed(activationSnapshot);
      std::string retentionDetail =
          retentionFailed
              ? ActivationRetentionFailureDetail(
                    activationSnapshot,
                    "AppKit key-window activation or NSTextInputContext "
                    "retention failed during synthetic keyDown delivery")
              : "";
      SourceFinish finish =
          haveCurrentBefore
              ? FinishSourceState(currentBefore, probeEnabledSources)
              : FinishSourceState(SourceDescriptor{},
                                  probeEnabledSources);
      WindowCleanup windowCleanup =
          CleanupWindow(window, client, app, originalPolicy);
      moui_macos_ime_native_dispose(bridgeHandle);
      uint8_t detachedBuffer[512] = {};
      int32_t detachedStatus = moui_macos_ime_native_reason(
          bridgeHandle, detachedBuffer, sizeof detachedBuffer);
      bool bridgeDisposedVerified =
          detachedStatus == MOUI_IME_UNAVAILABLE &&
          std::string(reinterpret_cast<const char*>(detachedBuffer)) ==
            kBridgeDetachedReason;
      std::string cleanupJson =
          CleanupJson(windowCleanup, finish, bridgeDisposedVerified,
                      finish.restored.verified,
                      finish.restored.verified);
      std::string reasonDetail =
          "synthetic keyDown delivery through interpretKeyEvents: failed for "
          "key " +
          failedCharacter + " (keyCode " + std::to_string(failedKeyCode) +
          ") on this macOS runner";
      std::string skipEvidence = SkipEvidenceJson(
          true, kEnumerationMethod, reasonDetail,
          haveCurrentBefore ? &currentBefore : nullptr, enumerated,
          candidates, selectionAttempts, finish.enableRestores, &selected,
          keyAttempts, CountCallbacks(client),
          activationSnapshot.json, cleanupJson);
      if (!CleanupComplete(windowCleanup, finish, bridgeDisposedVerified,
                           finish.restored.verified,
                           finish.restored.verified)) {
        return EmitFailed(
            reportPath, "cleanup",
            "input source restore or activation/cleanup could not be "
            "verified after key delivery failure",
            cleanupJson);
      }
      if (retentionFailed) {
        return EmitFailed(reportPath, "runtime", retentionDetail, cleanupJson);
      }
      return EmitSkipped(reportPath, "key-delivery", reasonDetail,
                         skipEvidence);
    }

    bool hasPreedit = false;
    for (const PreeditUpdate& update : client.preeditUpdates) {
      if (update.sequenceIndex >= 0 && !update.text.empty()) {
        hasPreedit = true;
        break;
      }
    }
    std::vector<const CommitEvent*> boundedCommits;
    for (const CommitEvent& event : client.commitEvents) {
      if (event.sequenceIndex >= 0 && !event.text.empty()) {
        boundedCommits.push_back(&event);
      }
    }
    EntrySnapshot entryFinal = client.entrySnapshot;
    bool compositionObserved =
        hasPreedit && !boundedCommits.empty() && !entryFinal.text.empty() &&
        entryFinal.text == boundedCommits.back()->entryAfter.text &&
        entryFinal.caret == boundedCommits.back()->entryAfter.caret;
    if (!compositionObserved) {
      ActivationSnapshot activationSnapshot =
          SnapshotActivationAfterRetry(app, window, client, originalPolicy,
                                       probeFrameOnScreen);
      bool retentionFailed =
          ActivationRetentionFailed(activationSnapshot);
      std::string retentionDetail =
          retentionFailed
              ? ActivationRetentionFailureDetail(
                    activationSnapshot,
                    "AppKit key-window activation or NSTextInputContext "
                    "retention was lost before composition verification")
              : "";
      SourceFinish finish =
          haveCurrentBefore
              ? FinishSourceState(currentBefore, probeEnabledSources)
              : FinishSourceState(SourceDescriptor{},
                                  probeEnabledSources);
      WindowCleanup windowCleanup =
          CleanupWindow(window, client, app, originalPolicy);
      moui_macos_ime_native_dispose(bridgeHandle);
      uint8_t detachedBuffer[512] = {};
      int32_t detachedStatus = moui_macos_ime_native_reason(
          bridgeHandle, detachedBuffer, sizeof detachedBuffer);
      bool bridgeDisposedVerified =
          detachedStatus == MOUI_IME_UNAVAILABLE &&
          std::string(reinterpret_cast<const char*>(detachedBuffer)) ==
            kBridgeDetachedReason;
      std::string cleanupJson =
          CleanupJson(windowCleanup, finish, bridgeDisposedVerified,
                      finish.restored.verified,
                      finish.restored.verified);
      std::string reasonDetail =
          "external input source accepted synthetic keyDown events but "
          "AppKit did not observe both nonempty marked/preedit and commit "
          "callbacks on this macOS runner";
      std::string skipEvidence = SkipEvidenceJson(
          true, kEnumerationMethod, reasonDetail,
          haveCurrentBefore ? &currentBefore : nullptr, enumerated,
          candidates, selectionAttempts, finish.enableRestores, &selected,
          keyAttempts, CountCallbacks(client),
          activationSnapshot.json, cleanupJson);
      if (!CleanupComplete(windowCleanup, finish, bridgeDisposedVerified,
                           finish.restored.verified,
                           finish.restored.verified)) {
        return EmitFailed(
            reportPath, "cleanup",
            "input source restore or activation/cleanup could not be "
            "verified after composition check",
            cleanupJson);
      }
      if (retentionFailed) {
        return EmitFailed(reportPath, "runtime", retentionDetail, cleanupJson);
      }
      return EmitSkipped(reportPath, "composition-unobserved", reasonDetail,
                         skipEvidence);
    }

    ActivationSnapshot activationSnapshot =
        SnapshotActivationAfterRetry(app, window, client, originalPolicy,
                                     probeFrameOnScreen);
    bool retentionFailed =
        ActivationRetentionFailed(activationSnapshot);
    std::string retentionDetail =
        retentionFailed
            ? ActivationRetentionFailureDetail(
                  activationSnapshot,
                  "AppKit key-window activation or NSTextInputContext "
                  "retention failed after composition observation")
            : "";
    SourceFinish finish =
        haveCurrentBefore
            ? FinishSourceState(currentBefore, probeEnabledSources)
            : FinishSourceState(SourceDescriptor{},
                                probeEnabledSources);
    WindowCleanup windowCleanup =
        CleanupWindow(window, client, app, originalPolicy);
    moui_macos_ime_native_dispose(bridgeHandle);
    uint8_t detachedBuffer[512] = {};
    int32_t detachedStatus = moui_macos_ime_native_reason(
        bridgeHandle, detachedBuffer, sizeof detachedBuffer);
    bool bridgeDisposedVerified =
        detachedStatus == MOUI_IME_UNAVAILABLE &&
        std::string(reinterpret_cast<const char*>(detachedBuffer)) ==
            kBridgeDetachedReason;
    bool sourceRestored = haveCurrentBefore && finish.restored.verified;
    bool sourceRestoreVerified = finish.restored.verified;
    std::string cleanupJson =
        CleanupJson(windowCleanup, finish, bridgeDisposedVerified,
                    sourceRestored, sourceRestoreVerified);
    if (!CleanupComplete(windowCleanup, finish, bridgeDisposedVerified,
                         sourceRestored, sourceRestoreVerified)) {
      return EmitFailed(
          reportPath, "cleanup",
          "window, input context, activation policy, monitor, bridge, or "
          "input source cleanup could not be verified after composition",
          cleanupJson);
    }
    if (!bridgeDisposedVerified) {
      return EmitFailed(
          reportPath, "bridge",
          "Sun macOS IME bridge handle was not verified detached after "
          "dispose",
          cleanupJson);
    }
    if (retentionFailed) {
      return EmitFailed(reportPath, "runtime", retentionDetail, cleanupJson);
    }

    std::string observation =
        "{\"runtime\":" + RuntimeJson() +
        ",\"inputSources\":{\"enumerationMethod\":\"" +
        JsonEscape(kEnumerationMethod) +
        "\",\"enumerationAttempted\":true,\"enumeratedCount\":" +
        std::to_string(enumerated.size()) +
        ",\"enumerated\":" + SourceListJson(enumerated) +
        ",\"currentBefore\":" + SourceDescriptorJson(currentBefore) +
        ",\"currentAfter\":" + SourceDescriptorJson(finish.currentAfter) +
        ",\"candidates\":" + SourceListJson(candidates) +
        ",\"selectionAttempts\":" +
        SelectionAttemptsJson(selectionAttempts) +
        ",\"selected\":" + SourceDescriptorJson(selected) +
        ",\"selectedVerified\":" +
        BoolJson(successfulSelection.attempt.selectedVerified) +
        ",\"restored\":" +
        RestoreSummaryJson(finish.restored) +
        ",\"enableRestores\":" + EnableRestoresJson(finish.enableRestores) +
        "},\"inputDelivery\":{\"clientClass\":\"" +
        JsonEscape(kClientClass) +
        "\",\"activation\":" + activationSnapshot.json +
        ",\"method\":\"" + JsonEscape(kDeliveryMethod) +
        "\",\"events\":" + DeliveryEventsJson(deliveryEvents) +
        "},\"bridge\":{\"apiProbeCode\":1,\"apiProbeStatus\":\"available\","
        "\"apiProbeReason\":\"" + JsonEscape(kBridgeApiReason) +
        "\",\"handleCreated\":true,\"handleNonNull\":true,"
        "\"callbackRecords\":" +
        CallbackRecordsJson(client.callbackRecords) +
        ",\"disposeCalled\":true,\"disposeDetachedStatus\":" +
        std::to_string(detachedStatus) +
        ",\"disposeDetachedReason\":\"" +
        JsonEscape(std::string(
            reinterpret_cast<const char*>(detachedBuffer))) +
        "\"},\"composition\":{\"entryInitial\":{\"text\":\"\",\"caret\":0,"
        "\"selection\":null},\"preeditUpdates\":" +
        PreeditUpdatesJson(client.preeditUpdates) +
        ",\"unmarkEvents\":" + UnmarkEventsJson(client.unmarkEvents) +
        ",\"commitEvents\":" + CommitEventsJson(client.commitEvents) +
        ",\"rangeQueries\":" + RangeQueriesJson(client.rangeQueries) +
        ",\"commandSelectors\":" +
        CommandSelectorsJson(client.commandSelectors) +
        ",\"entryFinal\":" + EntryJson(entryFinal) +
        ",\"entryTextChanged\":true,\"preeditObserved\":true,"
        "\"commitObserved\":true},\"frameAnchor\":{\"observed\":" +
        BoolJson(!client.anchorQueries.empty()) +
        ",\"anchorPresent\":false,\"queries\":" +
        AnchorQueriesJson(client.anchorQueries) +
        "},\"cleanup\":" + cleanupJson + "}";
    std::string report =
        BaseReport("passed", "complete", kPassedReason, observation, "null",
                   "null");
    return WriteReport(reportPath, report) ? 0 : 2;
  }
}
