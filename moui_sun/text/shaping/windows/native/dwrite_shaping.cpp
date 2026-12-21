// Windows DirectWrite shaping bridge.
//
// This translation unit links against system DirectWrite, Ole32, OleAut32,
// User32, Version, and Kernel32. It consumes the bounded repository shaping
// request packet, loads a font from bytes through a custom direct-write font
// file loader or from a system font path, analyzes script runs, shapes glyphs
// with typographic features, and reads nominal glyph indices, advances,
// offsets, and cluster maps. Glyph ids and metrics are host-local observations
// for the supplied font source and are not claimed as cross-platform identity.

#include "../../native/shaping_protocol.h"

#include <windows.h>
#include <objbase.h>
#include <dwrite.h>
#include <winver.h>

#include <math.h>
#include <new>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MOUI_DWRITE_MAX_REASON 512

static const GUID kMouiDwriteIidUnknown = {
    0x00000000u, 0x0000u, 0x0000u,
    {0xC0u, 0x00u, 0x00u, 0x00u, 0x00u, 0x00u, 0x00u, 0x46u}};

static const GUID kMouiDwriteIidFactory = {
    0xB859EE5Au, 0xD838u, 0x4B5Bu,
    {0xA2u, 0xE8u, 0x1Au, 0xDCu, 0x7Du, 0x93u, 0xDBu, 0x48u}};

static const GUID kMouiDwriteIidFontFileLoader = {
    0x727CAD4Eu, 0xD6AFu, 0x4C9Eu,
    {0x8Au, 0x08u, 0xD6u, 0x95u, 0xB1u, 0x1Cu, 0xAAu, 0x49u}};

static const GUID kMouiDwriteIidFontFileStream = {
    0x6D4865FEu, 0x0AB8u, 0x4D91u,
    {0x8Fu, 0x62u, 0x5Du, 0xD6u, 0xBEu, 0x34u, 0xA3u, 0xE0u}};

static const GUID kMouiDwriteIidAnalysisSource = {
    0x688E1A58u, 0x5094u, 0x47C8u,
    {0xADu, 0xC8u, 0xFBu, 0xCEu, 0xA6u, 0x0Au, 0xE9u, 0x2Bu}};

static const GUID kMouiDwriteIidAnalysisSink = {
    0x5810CD44u, 0x0CA0u, 0x4701u,
    {0xB3u, 0xFAu, 0xBEu, 0xC5u, 0x18u, 0x2Au, 0xE4u, 0xF6u}};

static const uint8_t kMouiDwriteBytesKey[4] = {'M', 'O', 'U', 'I'};

#define MOUI_DWRITE_VS_FIXEDFILEINFO_SIGNATURE 0xFEEF04BDu

#ifndef RPC_E_CHANGED_MODE
#define RPC_E_CHANGED_MODE ((HRESULT)0x80010106L)
#endif

static bool moui_dwrite_iid_matches(REFIID riid, REFGUID expected) {
  return IsEqualGUID(riid, expected) != 0;
}

static void moui_dwrite_copy_reason(char *buffer, size_t capacity,
                                    const char *reason) {
  if (buffer == NULL || capacity == 0) {
    return;
  }
  snprintf(buffer, capacity, "%s", reason == NULL ? "" : reason);
  buffer[capacity - 1] = '\0';
}

static void moui_dwrite_format_hresult(char *buffer, size_t capacity,
                                       const char *prefix, HRESULT hresult) {
  if (buffer == NULL || capacity == 0) {
    return;
  }
  snprintf(buffer, capacity, "%s (HRESULT 0x%08X)", prefix,
           (unsigned int)hresult);
  buffer[capacity - 1] = '\0';
}

static int32_t moui_dwrite_write_error(uint8_t *out, int32_t out_bytes,
                                       int32_t status, int32_t revision,
                                       int32_t arg_a, int32_t arg_b,
                                       const char *reason) {
  MouiShapingResponseHeader header;
  memset(&header, 0, sizeof(header));
  header.status = status;
  header.backend_code = MOUI_SHAPING_BACKEND_DIRECTWRITE;
  header.revision = revision;
  header.metrics_kind = MOUI_SHAPING_METRICS_ABSENT;
  header.arg_a = arg_a;
  header.arg_b = arg_b;
  header.reason = reason;
  int32_t reason_len = reason == NULL ? 0 : (int32_t)strlen(reason);
  if (reason_len > MOUI_DWRITE_MAX_REASON) {
    reason_len = MOUI_DWRITE_MAX_REASON;
  }
  header.reason_len = reason_len;
  header.metrics_reason = "";
  header.metrics_reason_len = 0;
  return moui_shaping_write_response(out, out_bytes, &header, NULL);
}

static int32_t moui_dwrite_is_combining_mark(uint32_t codepoint) {
  if ((codepoint >= 0x0300u && codepoint <= 0x036Fu) ||
      (codepoint >= 0x0483u && codepoint <= 0x0489u) ||
      (codepoint >= 0x0591u && codepoint <= 0x05BDu) ||
      (codepoint >= 0x0610u && codepoint <= 0x061Au) ||
      (codepoint >= 0x064Bu && codepoint <= 0x065Fu) ||
      codepoint == 0x0670u ||
      (codepoint >= 0x06D6u && codepoint <= 0x06EDu) ||
      (codepoint >= 0x08D3u && codepoint <= 0x08FFu) ||
      (codepoint >= 0x0900u && codepoint <= 0x0903u) ||
      (codepoint >= 0x093Au && codepoint <= 0x094Fu) ||
      (codepoint >= 0x0951u && codepoint <= 0x0957u) ||
      (codepoint >= 0x0962u && codepoint <= 0x0963u)) {
    return 1;
  }
  if ((codepoint >= 0x1AB0u && codepoint <= 0x1AFFu) ||
      (codepoint >= 0x1DC0u && codepoint <= 0x1DFFu) ||
      (codepoint >= 0x20D0u && codepoint <= 0x20FFu) ||
      (codepoint >= 0xFE20u && codepoint <= 0xFE2Fu)) {
    return 1;
  }
  return 0;
}

static int32_t moui_dwrite_is_grapheme_joiner(uint32_t codepoint) {
  return codepoint == 0x200Du ||
         (codepoint >= 0xFE00u && codepoint <= 0xFE0Fu) ||
         (codepoint >= 0xE0100u && codepoint <= 0xE01EFu) ||
         (codepoint >= 0x1F3FBu && codepoint <= 0x1F3FFu);
}

static int32_t moui_dwrite_glyph_flags(
    const MouiShapingCodepoint *points, int32_t point_count,
    const int32_t *glyph_clusters, const uint16_t *glyph_ids,
    const uint16_t *nominal_ids,
    const DWRITE_SHAPING_GLYPH_PROPERTIES *glyph_props,
    int32_t glyph_count, int32_t glyph_index, int32_t text_utf16_len) {
  int32_t cluster_start = glyph_clusters[glyph_index];
  int32_t segment_end = text_utf16_len;
  for (int32_t index = 0; index < glyph_count; index++) {
    int32_t cluster = glyph_clusters[index];
    if (cluster > cluster_start && cluster < segment_end) {
      segment_end = cluster;
    }
  }
  int32_t codepoint_count = 0;
  int32_t grapheme_count = 0;
  int32_t has_mark = 0;
  int32_t group_glyphs = 0;
  int32_t substitute = 0;
  uint16_t segment_nominal_ids[MOUI_SHAPING_MAX_TEXT_UTF16];
  int32_t nominal_count = 0;
  int32_t has_nominal = 0;
  for (int32_t index = 0; index < point_count; index++) {
    const MouiShapingCodepoint *point = &points[index];
    if (point->utf16_offset < cluster_start ||
        point->utf16_offset >= segment_end || point->utf16_width <= 0) {
      continue;
    }
    codepoint_count += 1;
    if (moui_dwrite_is_combining_mark(point->codepoint)) {
      has_mark = 1;
    } else if (!moui_dwrite_is_grapheme_joiner(point->codepoint)) {
      grapheme_count += 1;
    }
    uint16_t nominal = nominal_ids[index];
    if (nominal != 0) {
      segment_nominal_ids[nominal_count] = nominal;
      if (nominal_count < MOUI_SHAPING_MAX_TEXT_UTF16) {
        nominal_count += 1;
      }
      has_nominal = 1;
    }
  }
  if (grapheme_count == 0 && codepoint_count > 0) {
    grapheme_count = 1;
  }
  for (int32_t index = 0; index < glyph_count; index++) {
    if (glyph_clusters[index] == cluster_start) {
      group_glyphs += 1;
      if (glyph_props[index].isDiacritic != 0) {
        has_mark = 1;
      }
    }
  }
  int32_t glyph_id = (int32_t)glyph_ids[glyph_index];
  if (glyph_id != 0 && has_nominal) {
    int32_t matched = 0;
    for (int32_t index = 0; index < nominal_count; index++) {
      if ((int32_t)segment_nominal_ids[index] == glyph_id) {
        matched = 1;
        break;
      }
    }
    if (!matched) {
      substitute = 1;
    }
  }
  int32_t ligature = group_glyphs == 1 && grapheme_count >= 2 ? 1 : 0;
  int32_t contextual =
      ligature ? 0 : ((codepoint_count >= 2 && group_glyphs > 1) || substitute);
  int32_t flags = 0;
  if (ligature) {
    flags |= MOUI_SHAPING_FLAG_LIGATURE;
  }
  if (has_mark) {
    flags |= MOUI_SHAPING_FLAG_MARK;
  }
  if (contextual) {
    flags |= MOUI_SHAPING_FLAG_CONTEXTUAL;
  }
  if (substitute) {
    flags |= MOUI_SHAPING_FLAG_SUBSTITUTE;
  }
  return flags;
}

class MouiDwriteFontStream final : public IDWriteFontFileStream {
 public:
  MouiDwriteFontStream(const uint8_t *bytes, UINT64 length)
      : refs_(1), bytes_(bytes), length_(length) {}

  STDMETHODIMP QueryInterface(REFIID riid, void **out_object) override {
    if (out_object == NULL) {
      return E_POINTER;
    }
    *out_object = NULL;
    if (moui_dwrite_iid_matches(riid, kMouiDwriteIidUnknown) ||
        moui_dwrite_iid_matches(riid, kMouiDwriteIidFontFileStream)) {
      *out_object = static_cast<IDWriteFontFileStream *>(this);
      AddRef();
      return S_OK;
    }
    return E_NOINTERFACE;
  }

  STDMETHODIMP_(ULONG) AddRef() override {
    return (ULONG)InterlockedIncrement(&refs_);
  }

  STDMETHODIMP_(ULONG) Release() override {
    LONG remaining = InterlockedDecrement(&refs_);
    if (remaining == 0) {
      delete this;
      return 0;
    }
    return remaining < 0 ? 0 : (ULONG)remaining;
  }

  STDMETHODIMP ReadFileFragment(const void **fragment_start,
                                UINT64 file_offset, UINT64 fragment_size,
                                void **fragment_context) override {
    if (fragment_start == NULL || fragment_context == NULL) {
      return E_POINTER;
    }
    *fragment_start = NULL;
    *fragment_context = NULL;
    if (bytes_ == NULL || file_offset > length_ ||
        fragment_size > length_ - file_offset) {
      return E_FAIL;
    }
    *fragment_start =
        bytes_ + static_cast<size_t>(file_offset);
    *fragment_context = NULL;
    return S_OK;
  }

  STDMETHODIMP_(void) ReleaseFileFragment(void *fragment_context) override {
    (void)fragment_context;
  }

  STDMETHODIMP GetFileSize(UINT64 *file_size) override {
    if (file_size == NULL) {
      return E_POINTER;
    }
    *file_size = length_;
    return S_OK;
  }

  STDMETHODIMP GetLastWriteTime(UINT64 *last_write_time) override {
    if (last_write_time == NULL) {
      return E_POINTER;
    }
    *last_write_time = 0;
    return E_NOTIMPL;
  }

 private:
  LONG refs_;
  const uint8_t *bytes_;
  UINT64 length_;
};

class MouiDwriteFontLoader final : public IDWriteFontFileLoader {
 public:
  MouiDwriteFontLoader(const uint8_t *bytes, UINT64 length)
      : refs_(1), bytes_(bytes), length_(length) {}

  STDMETHODIMP QueryInterface(REFIID riid, void **out_object) override {
    if (out_object == NULL) {
      return E_POINTER;
    }
    *out_object = NULL;
    if (moui_dwrite_iid_matches(riid, kMouiDwriteIidUnknown) ||
        moui_dwrite_iid_matches(riid, kMouiDwriteIidFontFileLoader)) {
      *out_object = static_cast<IDWriteFontFileLoader *>(this);
      AddRef();
      return S_OK;
    }
    return E_NOINTERFACE;
  }

  STDMETHODIMP_(ULONG) AddRef() override {
    return (ULONG)InterlockedIncrement(&refs_);
  }

  STDMETHODIMP_(ULONG) Release() override {
    LONG remaining = InterlockedDecrement(&refs_);
    if (remaining == 0) {
      delete this;
      return 0;
    }
    return remaining < 0 ? 0 : (ULONG)remaining;
  }

  STDMETHODIMP CreateStreamFromKey(void const *font_file_reference_key,
                                   UINT32 key_size,
                                   IDWriteFontFileStream **font_file_stream)
      override {
    if (font_file_stream == NULL) {
      return E_POINTER;
    }
    *font_file_stream = NULL;
    if (font_file_reference_key == NULL ||
        key_size != static_cast<UINT32>(sizeof(kMouiDwriteBytesKey)) ||
        memcmp(font_file_reference_key, kMouiDwriteBytesKey,
               sizeof(kMouiDwriteBytesKey)) != 0) {
      return E_INVALIDARG;
    }
    MouiDwriteFontStream *stream =
        new (std::nothrow) MouiDwriteFontStream(bytes_, length_);
    if (stream == NULL) {
      return E_OUTOFMEMORY;
    }
    *font_file_stream = stream;
    return S_OK;
  }

 private:
  LONG refs_;
  const uint8_t *bytes_;
  UINT64 length_;
};

class MouiDwriteAnalysisSource final : public IDWriteTextAnalysisSource {
 public:
  MouiDwriteAnalysisSource()
      : text_(NULL),
        text_length_(0),
        locale_(L""),
        is_right_to_left_(FALSE) {}

  void Init(const WCHAR *text, UINT32 text_length, const WCHAR *locale,
            BOOL is_right_to_left) {
    text_ = text;
    text_length_ = text_length;
    locale_ = locale == NULL ? L"" : locale;
    is_right_to_left_ = is_right_to_left;
  }

  STDMETHODIMP QueryInterface(REFIID riid, void **out_object) override {
    if (out_object == NULL) {
      return E_POINTER;
    }
    *out_object = NULL;
    if (moui_dwrite_iid_matches(riid, kMouiDwriteIidUnknown) ||
        moui_dwrite_iid_matches(riid, kMouiDwriteIidAnalysisSource)) {
      *out_object = static_cast<IDWriteTextAnalysisSource *>(this);
      AddRef();
      return S_OK;
    }
    return E_NOINTERFACE;
  }

  STDMETHODIMP_(ULONG) AddRef() override { return 1; }

  STDMETHODIMP_(ULONG) Release() override { return 1; }

  STDMETHODIMP GetTextAtPosition(
      UINT32 text_position, const WCHAR **text_string,
      UINT32 *text_length) override {
    if (text_string == NULL || text_length == NULL) {
      return E_POINTER;
    }
    if (text_ == NULL || text_position >= text_length_) {
      *text_string = NULL;
      *text_length = 0;
      return S_OK;
    }
    *text_string = text_ + text_position;
    *text_length = text_length_ - text_position;
    return S_OK;
  }

  STDMETHODIMP GetTextBeforePosition(
      UINT32 text_position, const WCHAR **text_string,
      UINT32 *text_length) override {
    if (text_string == NULL || text_length == NULL) {
      return E_POINTER;
    }
    if (text_ == NULL || text_position == 0 ||
        text_position > text_length_) {
      *text_string = NULL;
      *text_length = 0;
      return S_OK;
    }
    *text_string = text_;
    *text_length = text_position;
    return S_OK;
  }

  STDMETHODIMP_(DWRITE_READING_DIRECTION) GetParagraphReadingDirection()
      override {
    return is_right_to_left_ ? DWRITE_READING_DIRECTION_RIGHT_TO_LEFT
                             : DWRITE_READING_DIRECTION_LEFT_TO_RIGHT;
  }

  STDMETHODIMP GetLocaleName(UINT32 text_position, UINT32 *text_length,
                             const WCHAR **locale_name) override {
    if (text_length == NULL || locale_name == NULL) {
      return E_POINTER;
    }
    if (text_position >= text_length_) {
      *text_length = 0;
      *locale_name = L"";
      return S_OK;
    }
    *text_length = text_length_ - text_position;
    *locale_name = locale_;
    return S_OK;
  }

  STDMETHODIMP GetNumberSubstitution(
      UINT32 text_position, UINT32 *text_length,
      IDWriteNumberSubstitution **number_substitution) override {
    if (text_length == NULL || number_substitution == NULL) {
      return E_POINTER;
    }
    *number_substitution = NULL;
    *text_length =
        text_position >= text_length_ ? 0 : text_length_ - text_position;
    return S_OK;
  }

 private:
  const WCHAR *text_;
  UINT32 text_length_;
  const WCHAR *locale_;
  BOOL is_right_to_left_;
};

struct MouiDwriteScriptRun {
  UINT32 text_position;
  UINT32 text_length;
  DWRITE_SCRIPT_ANALYSIS analysis;
  UINT32 glyph_base;
  UINT32 glyph_count;
};

class MouiDwriteAnalysisSink final : public IDWriteTextAnalysisSink {
 public:
  MouiDwriteAnalysisSink()
      : runs_(NULL),
        capacity_(0),
        run_count_(0),
        source_length_(0),
        failed_(false) {}

  void Init(MouiDwriteScriptRun *runs, UINT32 capacity, UINT32 source_length) {
    runs_ = runs;
    capacity_ = capacity;
    run_count_ = 0;
    source_length_ = source_length;
    failed_ = false;
  }

  UINT32 RunCount() const { return run_count_; }
  bool Failed() const { return failed_; }

  STDMETHODIMP QueryInterface(REFIID riid, void **out_object) override {
    if (out_object == NULL) {
      return E_POINTER;
    }
    *out_object = NULL;
    if (moui_dwrite_iid_matches(riid, kMouiDwriteIidUnknown) ||
        moui_dwrite_iid_matches(riid, kMouiDwriteIidAnalysisSink)) {
      *out_object = static_cast<IDWriteTextAnalysisSink *>(this);
      AddRef();
      return S_OK;
    }
    return E_NOINTERFACE;
  }

  STDMETHODIMP_(ULONG) AddRef() override { return 1; }

  STDMETHODIMP_(ULONG) Release() override { return 1; }

  STDMETHODIMP SetScriptAnalysis(UINT32 text_position, UINT32 text_length,
                                 const DWRITE_SCRIPT_ANALYSIS *analysis)
      override {
    if (analysis == NULL) {
      failed_ = true;
      return E_INVALIDARG;
    }
    if (text_length == 0) {
      return S_OK;
    }
    if (runs_ == NULL || text_position > source_length_ ||
        text_length > source_length_ - text_position ||
        run_count_ >= capacity_) {
      failed_ = true;
      return E_INVALIDARG;
    }
    MouiDwriteScriptRun *run = &runs_[run_count_];
    run->text_position = text_position;
    run->text_length = text_length;
    run->analysis = *analysis;
    run->glyph_base = 0;
    run->glyph_count = 0;
    run_count_ += 1;
    return S_OK;
  }

  STDMETHODIMP SetLineBreakpoints(
      UINT32 text_position, UINT32 text_length,
      const DWRITE_LINE_BREAKPOINT *line_breakpoints) override {
    (void)text_position;
    (void)text_length;
    (void)line_breakpoints;
    return S_OK;
  }

  STDMETHODIMP SetBidiLevel(UINT32 text_position, UINT32 text_length,
                            UINT8 explicit_level, UINT8 resolved_level)
      override {
    (void)text_position;
    (void)text_length;
    (void)explicit_level;
    (void)resolved_level;
    return S_OK;
  }

  STDMETHODIMP SetNumberSubstitution(
      UINT32 text_position, UINT32 text_length,
      IDWriteNumberSubstitution *number_substitution) override {
    (void)text_position;
    (void)text_length;
    (void)number_substitution;
    return S_OK;
  }

 private:
  MouiDwriteScriptRun *runs_;
  UINT32 capacity_;
  UINT32 run_count_;
  UINT32 source_length_;
  bool failed_;
};

static int32_t moui_dwrite_open_factory(
    IDWriteFactory **out_factory, bool *out_com_initialized, char *reason,
    size_t reason_capacity) {
  *out_factory = NULL;
  *out_com_initialized = false;
  if (reason != NULL && reason_capacity > 0) {
    reason[0] = '\0';
  }
  HRESULT hr = CoInitializeEx(NULL, COINIT_MULTITHREADED);
  bool com_initialized = false;
  if (hr == S_OK || hr == S_FALSE) {
    com_initialized = true;
  } else if (hr == RPC_E_CHANGED_MODE) {
    com_initialized = false;
  } else {
    moui_dwrite_format_hresult(
        reason, reason_capacity,
        "DirectWrite bridge could not initialize COM", hr);
    return MOUI_SHAPING_STATUS_UNAVAILABLE;
  }

  IUnknown *unknown = NULL;
  hr = DWriteCreateFactory(DWRITE_FACTORY_TYPE_ISOLATED,
                           kMouiDwriteIidFactory, &unknown);
  if (FAILED(hr) || unknown == NULL) {
    if (com_initialized) {
      CoUninitialize();
    }
    moui_dwrite_format_hresult(
        reason, reason_capacity,
        "DirectWrite factory creation failed", hr);
    return MOUI_SHAPING_STATUS_UNAVAILABLE;
  }
  IDWriteFactory *factory = NULL;
  hr = unknown->QueryInterface(kMouiDwriteIidFactory,
                               reinterpret_cast<void **>(&factory));
  unknown->Release();
  if (FAILED(hr) || factory == NULL) {
    if (com_initialized) {
      CoUninitialize();
    }
    moui_dwrite_format_hresult(
        reason, reason_capacity,
        "DirectWrite factory interface query failed", hr);
    return MOUI_SHAPING_STATUS_UNAVAILABLE;
  }
  *out_factory = factory;
  *out_com_initialized = com_initialized;
  return MOUI_SHAPING_STATUS_OK;
}

static void moui_dwrite_release_factory(IDWriteFactory *factory,
                                        bool com_initialized) {
  if (factory != NULL) {
    factory->Release();
  }
  if (com_initialized) {
    CoUninitialize();
  }
}

static bool moui_dwrite_observe_version(char *version, size_t version_capacity,
                                        char *reason,
                                        size_t reason_capacity) {
  if (version != NULL && version_capacity > 0) {
    version[0] = '\0';
  }
  if (reason != NULL && reason_capacity > 0) {
    reason[0] = '\0';
  }
  if (version == NULL || version_capacity == 0) {
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite bridge version output buffer was unavailable");
    return false;
  }
  WCHAR system_directory[1024];
  UINT directory_length = GetSystemDirectoryW(system_directory, 1024);
  if (directory_length == 0 ||
      directory_length + sizeof(L"\\dwrite.dll") /
                             sizeof(WCHAR) >
          sizeof(system_directory) / sizeof(WCHAR)) {
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite DLL path could not be observed from the Windows system directory");
    return false;
  }
  memcpy(system_directory + directory_length, L"\\dwrite.dll",
         sizeof(L"\\dwrite.dll"));

  DWORD ignored_handle = 0;
  DWORD version_bytes =
      GetFileVersionInfoSizeW(system_directory, &ignored_handle);
  if (version_bytes == 0) {
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite DLL file version metadata is unavailable in System32\\dwrite.dll");
    return false;
  }
  BYTE *version_block =
      new (std::nothrow) BYTE[static_cast<size_t>(version_bytes)];
  if (version_block == NULL) {
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite bridge could not allocate the DLL version buffer");
    return false;
  }
  if (!GetFileVersionInfoW(system_directory, 0, version_bytes,
                           version_block)) {
    delete[] version_block;
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite DLL file version info could not be read");
    return false;
  }
  VS_FIXEDFILEINFO *fixed = NULL;
  UINT fixed_bytes = 0;
  BOOL queried =
      VerQueryValueW(version_block, L"\\", reinterpret_cast<void **>(&fixed),
                     &fixed_bytes);
  if (!queried || fixed == NULL ||
      fixed_bytes < sizeof(VS_FIXEDFILEINFO) ||
      fixed->dwSignature != MOUI_DWRITE_VS_FIXEDFILEINFO_SIGNATURE) {
    delete[] version_block;
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite DLL file version metadata did not contain a valid fixed file info block");
    return false;
  }
  int written = snprintf(
      version, version_capacity, "DirectWrite DLL %u.%u.%u.%u",
      (unsigned int)HIWORD(fixed->dwFileVersionMS),
      (unsigned int)LOWORD(fixed->dwFileVersionMS),
      (unsigned int)HIWORD(fixed->dwFileVersionLS),
      (unsigned int)LOWORD(fixed->dwFileVersionLS));
  delete[] version_block;
  if (written <= 0 || static_cast<size_t>(written) >= version_capacity) {
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite DLL version string could not be encoded");
    return false;
  }
  return true;
}

static int32_t moui_dwrite_load_font(
    IDWriteFactory *factory, const MouiShapingRequest *request,
    MouiDwriteFontLoader **out_loader, bool *out_registered,
    IDWriteFontFace **out_face, char *reason, size_t reason_capacity) {
  MouiDwriteFontLoader *loader = NULL;
  IDWriteFontFile *font_file = NULL;
  IDWriteFontFace *font_face = NULL;
  HRESULT hr = S_OK;
  int32_t needed = 0;
  BOOL is_supported = FALSE;
  DWRITE_FONT_FILE_TYPE file_type = DWRITE_FONT_FILE_TYPE_UNKNOWN;
  DWRITE_FONT_FACE_TYPE face_type = DWRITE_FONT_FACE_TYPE_UNKNOWN;
  UINT32 face_count = 0;
  HRESULT analyze_result = S_OK;
  bool supported_type = false;
  IDWriteFontFile *font_files[1] = {NULL};
  HRESULT create_result = S_OK;
  bool registered = false;
  int32_t status = MOUI_SHAPING_STATUS_OK;
  WCHAR wide_path[2049];
  wide_path[0] = L'\0';
  *out_loader = NULL;
  *out_registered = false;
  *out_face = NULL;
  if (reason != NULL && reason_capacity > 0) {
    reason[0] = '\0';
  }

  if (request->font_kind == 3) {
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite bridge requires font bytes or a font file path; loaded face reference has no font payload");
    goto cleanup;
  }
  if (request->font_kind == 1) {
    loader = new (std::nothrow) MouiDwriteFontLoader(
        request->font_bytes, static_cast<UINT64>(request->font_bytes_len));
    if (loader == NULL) {
      status = MOUI_SHAPING_STATUS_RUNTIME_ERROR;
      moui_dwrite_copy_reason(
          reason, reason_capacity,
          "DirectWrite bridge could not allocate the bounded font file loader");
      goto cleanup;
    }
    hr = factory->RegisterFontFileLoader(loader);
    if (FAILED(hr)) {
      moui_dwrite_format_hresult(
          reason, reason_capacity,
          "DirectWrite bridge could not register the custom font file loader",
          hr);
      status = MOUI_SHAPING_STATUS_RUNTIME_ERROR;
      goto cleanup;
    }
    registered = true;
    hr = factory->CreateCustomFontFileReference(
        kMouiDwriteBytesKey, static_cast<UINT32>(sizeof(kMouiDwriteBytesKey)),
        loader, &font_file);
    if (FAILED(hr) || font_file == NULL) {
      moui_dwrite_format_hresult(
          reason, reason_capacity,
          "DirectWrite bridge could not create a font file reference for the supplied font bytes",
          hr);
      status = MOUI_SHAPING_STATUS_INVALID_FONT;
      goto cleanup;
    }
  } else if (request->font_kind == 2) {
    needed = MultiByteToWideChar(
        CP_UTF8, MB_ERR_INVALID_CHARS,
        reinterpret_cast<const char *>(request->font_path),
        request->font_path_len, NULL, 0);
    if (needed <= 0 || needed >= 2049) {
      status = MOUI_SHAPING_STATUS_INVALID_FONT;
      moui_dwrite_copy_reason(
          reason, reason_capacity,
          "DirectWrite bridge could not decode the font file path as bounded UTF-16");
      goto cleanup;
    }
    if (MultiByteToWideChar(
            CP_UTF8, MB_ERR_INVALID_CHARS,
            reinterpret_cast<const char *>(request->font_path),
            request->font_path_len, wide_path, needed) != needed) {
      status = MOUI_SHAPING_STATUS_INVALID_FONT;
      moui_dwrite_copy_reason(
          reason, reason_capacity,
          "DirectWrite bridge could not convert the font file path to UTF-16");
      goto cleanup;
    }
    wide_path[needed] = L'\0';
    hr = factory->CreateFontFileReference(wide_path, NULL, &font_file);
    if (FAILED(hr) || font_file == NULL) {
      moui_dwrite_format_hresult(
          reason, reason_capacity,
          "DirectWrite could not create a font file reference for the supplied font path",
          hr);
      status = MOUI_SHAPING_STATUS_INVALID_FONT;
      goto cleanup;
    }
  } else {
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite bridge has no font bytes or font file path for this request");
    goto cleanup;
  }

  analyze_result =
      font_file->Analyze(&is_supported, &file_type, &face_type, &face_count);
  if (FAILED(analyze_result)) {
    moui_dwrite_format_hresult(
        reason, reason_capacity,
        "DirectWrite could not analyze the supplied font data", analyze_result);
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    goto cleanup;
  }
  supported_type =
      face_type == DWRITE_FONT_FACE_TYPE_CFF ||
      face_type == DWRITE_FONT_FACE_TYPE_TRUETYPE ||
      face_type == DWRITE_FONT_FACE_TYPE_OPENTYPE_COLLECTION ||
      face_type == DWRITE_FONT_FACE_TYPE_RAW_CFF;
  if (!is_supported || file_type == DWRITE_FONT_FILE_TYPE_UNKNOWN ||
      !supported_type || face_count == 0 ||
      static_cast<UINT32>(request->font_index) >= face_count) {
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite reported malformed, unsupported, or out-of-range font faces for the supplied data");
    goto cleanup;
  }

  font_files[0] = font_file;
  create_result = factory->CreateFontFace(
      face_type, 1, font_files, static_cast<UINT32>(request->font_index),
      DWRITE_FONT_SIMULATIONS_NONE, &font_face);
  if (FAILED(create_result) || font_face == NULL) {
    moui_dwrite_format_hresult(
        reason, reason_capacity,
        "DirectWrite could not create a font face from the supplied font data",
        create_result);
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    goto cleanup;
  }
  if (font_face->GetGlyphCount() == 0) {
    status = MOUI_SHAPING_STATUS_INVALID_FONT;
    moui_dwrite_copy_reason(
        reason, reason_capacity,
        "DirectWrite reported a font face with no glyphs");
    goto cleanup;
  }
  font_file->Release();
  font_file = NULL;
  *out_loader = loader;
  *out_registered = registered;
  *out_face = font_face;
  loader = NULL;
  font_face = NULL;

cleanup:
  if (font_face != NULL) {
    font_face->Release();
  }
  if (font_file != NULL) {
    font_file->Release();
  }
  if (registered && loader != NULL) {
    factory->UnregisterFontFileLoader(loader);
  }
  if (loader != NULL) {
    loader->Release();
  }
  return status;
}

extern "C" int32_t moui_windows_shaping_probe(uint8_t *out,
                                              int32_t out_bytes) {
  if (out == NULL || out_bytes <= 0) {
    return -1;
  }
  IDWriteFactory *factory = NULL;
  bool com_initialized = false;
  char reason[MOUI_DWRITE_MAX_REASON];
  reason[0] = '\0';
  int32_t open_status = moui_dwrite_open_factory(
      &factory, &com_initialized, reason, sizeof(reason));
  if (open_status != MOUI_SHAPING_STATUS_OK) {
    int32_t reason_len = (int32_t)strlen(reason);
    if (reason_len > MOUI_SHAPING_MAX_REASON_BYTES) {
      reason_len = MOUI_SHAPING_MAX_REASON_BYTES;
    }
    return moui_shaping_write_probe(
        out, out_bytes, 2, MOUI_SHAPING_BACKEND_DIRECTWRITE, "", 0, reason,
        reason_len);
  }

  char version[MOUI_SHAPING_MAX_PROBE_VERSION_BYTES];
  version[0] = '\0';
  char version_reason[MOUI_DWRITE_MAX_REASON];
  version_reason[0] = '\0';
  bool observed =
      moui_dwrite_observe_version(version, sizeof(version), version_reason,
                                  sizeof(version_reason));
  moui_dwrite_release_factory(factory, com_initialized);
  if (!observed) {
    int32_t reason_len = (int32_t)strlen(version_reason);
    if (reason_len > MOUI_SHAPING_MAX_REASON_BYTES) {
      reason_len = MOUI_SHAPING_MAX_REASON_BYTES;
    }
    return moui_shaping_write_probe(
        out, out_bytes, 2, MOUI_SHAPING_BACKEND_DIRECTWRITE, "", 0,
        version_reason, reason_len);
  }
  int32_t version_len = (int32_t)strlen(version);
  if (version_len > MOUI_SHAPING_MAX_PROBE_VERSION_BYTES) {
    version_len = MOUI_SHAPING_MAX_PROBE_VERSION_BYTES;
  }
  return moui_shaping_write_probe(
      out, out_bytes, 1, MOUI_SHAPING_BACKEND_DIRECTWRITE, version,
      version_len, "", 0);
}

extern "C" int32_t moui_windows_shaping_shape(
    const uint8_t *request_packet, int32_t request_len, uint8_t *out,
    int32_t out_bytes) {
  MouiShapingParsedRequest parsed;
  int32_t parse_status =
      moui_shaping_decode_request(request_packet, request_len, &parsed);
  if (parse_status != MOUI_SHAPING_STATUS_OK) {
    return moui_dwrite_write_error(
        out, out_bytes, parsed.status, parsed.request.revision, parsed.arg_a,
        parsed.arg_b, parsed.reason);
  }
  MouiShapingRequest *request = &parsed.request;

  IDWriteFactory *factory = NULL;
  bool com_initialized = false;
  MouiDwriteFontLoader *loader = NULL;
  bool loader_registered = false;
  IDWriteFontFace *font_face = NULL;
  IDWriteTextAnalyzer *analyzer = NULL;
  MouiShapingCodepoint *points = NULL;
  WCHAR *wide_text = NULL;
  WCHAR wide_locale[65];
  MouiDwriteScriptRun *script_runs = NULL;
  MouiShapingGlyphRecord *records = NULL;
  int32_t *glyph_clusters = NULL;
  uint16_t *cluster_map = NULL;
  uint16_t *glyph_indices = NULL;
  uint16_t *nominal_glyph_ids = NULL;
  uint32_t *nominal_codepoints = NULL;
  DWRITE_SHAPING_TEXT_PROPERTIES *text_props = NULL;
  DWRITE_SHAPING_GLYPH_PROPERTIES *glyph_props = NULL;
  FLOAT *glyph_advances = NULL;
  DWRITE_GLYPH_OFFSET *glyph_offsets = NULL;
  DWRITE_FONT_FEATURE *dwrite_features = NULL;
  DWRITE_TYPOGRAPHIC_FEATURES single_features;
  const DWRITE_TYPOGRAPHIC_FEATURES *feature_sets[1];
  UINT32 feature_lengths[1];
  MouiDwriteAnalysisSource source;
  MouiDwriteAnalysisSink sink;
  MouiShapingResponseHeader header;
  DWRITE_FONT_METRICS font_metrics;
  int32_t decode_status = 0;
  const WCHAR *locale_ptr = L"";
  HRESULT analyze_create = S_OK;
  HRESULT script_result = S_OK;
  UINT32 run_count = 0;
  UINT32 expected_position = 0;
  HRESULT nominal_result = S_OK;
  double total_advance = 0.0;
  int32_t glyph_count_i32 = 0;
  char reason[MOUI_DWRITE_MAX_REASON];
  reason[0] = '\0';
  double ascent = 0.0;
  double descent = 0.0;
  const char *metrics_reason = "";
  int32_t metrics_kind = MOUI_SHAPING_METRICS_ABSENT;
  int32_t point_count = 0;
  int32_t text_utf16_len = 0;
  UINT32 glyph_count = 0;
  bool is_right_to_left = request->direction == 1;
  int32_t result = -1;

  memset(&single_features, 0, sizeof(single_features));
  feature_sets[0] = NULL;
  feature_lengths[0] = 0;
  memset(&header, 0, sizeof(header));
  memset(&font_metrics, 0, sizeof(font_metrics));
  wide_locale[0] = L'\0';

  int32_t open_status = moui_dwrite_open_factory(
      &factory, &com_initialized, reason, sizeof(reason));
  if (open_status != MOUI_SHAPING_STATUS_OK) {
    result = moui_dwrite_write_error(
        out, out_bytes, open_status, request->revision, 0, 0, reason);
    return result;
  }
  int32_t font_status = moui_dwrite_load_font(
      factory, request, &loader, &loader_registered, &font_face, reason,
      sizeof(reason));
  if (font_status != MOUI_SHAPING_STATUS_OK) {
    result = moui_dwrite_write_error(
        out, out_bytes, font_status, request->revision, 0, 0, reason);
    goto cleanup;
  }

  font_face->GetMetrics(&font_metrics);
  if (font_metrics.designUnitsPerEm > 0) {
    double calculated_ascent =
        (double)font_metrics.ascent * request->point_size /
        (double)font_metrics.designUnitsPerEm;
    double calculated_descent =
        (double)font_metrics.descent * request->point_size /
        (double)font_metrics.designUnitsPerEm;
    if (isfinite(calculated_ascent) && isfinite(calculated_descent) &&
        calculated_ascent >= 0.0 && calculated_descent >= 0.0) {
      metrics_kind = MOUI_SHAPING_METRICS_PRESENT;
      ascent = calculated_ascent;
      descent = calculated_descent;
      metrics_reason = "";
    } else {
      metrics_reason =
          "DirectWrite font metrics are non-finite or negative after scaling";
    }
  } else {
    metrics_reason =
        "DirectWrite font metrics do not expose a positive design units-per-em";
  }

  if (request->text_len == 0) {
    memset(&header, 0, sizeof(header));
    header.status = MOUI_SHAPING_STATUS_OK;
    header.backend_code = MOUI_SHAPING_BACKEND_DIRECTWRITE;
    header.revision = request->revision;
    header.total_advance = 0.0;
    header.metrics_kind = metrics_kind;
    header.glyph_count = 0;
    header.reason = "";
    header.reason_len = 0;
    header.metrics_reason = metrics_reason;
    header.metrics_reason_len =
        metrics_kind == MOUI_SHAPING_METRICS_ABSENT
            ? (int32_t)strlen(metrics_reason)
            : 0;
    header.ascent = ascent;
    header.descent = descent;
    result = moui_shaping_write_response(out, out_bytes, &header, NULL);
    goto cleanup;
  }

  points = (MouiShapingCodepoint *)malloc(
      sizeof(MouiShapingCodepoint) * MOUI_SHAPING_MAX_TEXT_UTF16);
  if (points == NULL) {
    moui_dwrite_copy_reason(
        reason, sizeof(reason),
        "DirectWrite bridge could not allocate the bounded codepoint buffer");
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, reason);
    goto cleanup;
  }
  decode_status = moui_shaping_decode_utf8_points(
      request->text, request->text_len, points, MOUI_SHAPING_MAX_TEXT_UTF16,
      &point_count, &text_utf16_len);
  if (decode_status != 0 ||
      text_utf16_len != request->text_utf16_len) {
    moui_dwrite_copy_reason(
        reason, sizeof(reason),
        "DirectWrite bridge could not decode the bounded request text");
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_MALFORMED_INPUT,
        request->revision, 0, 0, reason);
    goto cleanup;
  }

  wide_text = (WCHAR *)malloc(
      sizeof(WCHAR) * (static_cast<size_t>(text_utf16_len) + 1));
  if (wide_text == NULL) {
    moui_dwrite_copy_reason(
        reason, sizeof(reason),
        "DirectWrite bridge could not allocate the bounded UTF-16 text buffer");
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, reason);
    goto cleanup;
  }
  if (MultiByteToWideChar(
          CP_UTF8, MB_ERR_INVALID_CHARS,
          reinterpret_cast<const char *>(request->text), request->text_len,
          wide_text, text_utf16_len) != text_utf16_len) {
    moui_dwrite_copy_reason(
        reason, sizeof(reason),
        "DirectWrite bridge could not convert request text to UTF-16");
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_MALFORMED_INPUT,
        request->revision, 0, 0, reason);
    goto cleanup;
  }
  wide_text[text_utf16_len] = L'\0';

  if (request->language_len > 0) {
    int32_t locale_needed = MultiByteToWideChar(
        CP_UTF8, MB_ERR_INVALID_CHARS,
        reinterpret_cast<const char *>(request->language),
        request->language_len, NULL, 0);
    if (locale_needed <= 0 || locale_needed > 64 ||
        MultiByteToWideChar(
            CP_UTF8, MB_ERR_INVALID_CHARS,
            reinterpret_cast<const char *>(request->language),
            request->language_len, wide_locale, locale_needed) !=
            locale_needed) {
      moui_dwrite_copy_reason(
          reason, sizeof(reason),
          "DirectWrite bridge could not convert the request language locale");
      result = moui_dwrite_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_MALFORMED_INPUT,
          request->revision, 0, 0, reason);
      goto cleanup;
    }
    wide_locale[locale_needed] = L'\0';
    locale_ptr = wide_locale;
  }

  analyze_create = factory->CreateTextAnalyzer(&analyzer);
  if (FAILED(analyze_create) || analyzer == NULL) {
    moui_dwrite_format_hresult(
        reason, sizeof(reason),
        "DirectWrite could not create a text analyzer", analyze_create);
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, reason);
    goto cleanup;
  }

  script_runs = (MouiDwriteScriptRun *)malloc(
      sizeof(MouiDwriteScriptRun) * static_cast<size_t>(text_utf16_len));
  if (script_runs == NULL) {
    moui_dwrite_copy_reason(
        reason, sizeof(reason),
        "DirectWrite bridge could not allocate the bounded script-run array");
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, reason);
    goto cleanup;
  }
  source.Init(wide_text, static_cast<UINT32>(text_utf16_len), locale_ptr,
              is_right_to_left ? TRUE : FALSE);
  sink.Init(script_runs, static_cast<UINT32>(text_utf16_len),
            static_cast<UINT32>(text_utf16_len));
  script_result =
      analyzer->AnalyzeScript(&source, 0, static_cast<UINT32>(text_utf16_len),
                              &sink);
  if (FAILED(script_result) || sink.Failed()) {
    moui_dwrite_format_hresult(
        reason, sizeof(reason),
        "DirectWrite script analysis failed", script_result);
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, reason);
    goto cleanup;
  }
  run_count = sink.RunCount();
  expected_position = 0;
  for (UINT32 run_index = 0; run_index < run_count; run_index++) {
    MouiDwriteScriptRun *run = &script_runs[run_index];
    if (run->text_position != expected_position || run->text_length == 0 ||
        run->text_length >
            static_cast<UINT32>(text_utf16_len) - expected_position) {
      moui_dwrite_copy_reason(
          reason, sizeof(reason),
          "DirectWrite script analysis returned non-contiguous script runs");
      result = moui_dwrite_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0, reason);
      goto cleanup;
    }
    expected_position += run->text_length;
  }
  if (expected_position != static_cast<UINT32>(text_utf16_len)) {
    moui_dwrite_copy_reason(
        reason, sizeof(reason),
        "DirectWrite script analysis did not cover the complete source text");
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, reason);
    goto cleanup;
  }

  glyph_clusters = (int32_t *)malloc(
      sizeof(int32_t) * MOUI_SHAPING_MAX_GLYPHS);
  cluster_map = (uint16_t *)malloc(
      sizeof(uint16_t) * static_cast<size_t>(text_utf16_len));
  text_props = (DWRITE_SHAPING_TEXT_PROPERTIES *)malloc(
      sizeof(DWRITE_SHAPING_TEXT_PROPERTIES) *
      static_cast<size_t>(text_utf16_len));
  glyph_indices = (uint16_t *)malloc(
      sizeof(uint16_t) * MOUI_SHAPING_MAX_GLYPHS);
  glyph_props = (DWRITE_SHAPING_GLYPH_PROPERTIES *)malloc(
      sizeof(DWRITE_SHAPING_GLYPH_PROPERTIES) * MOUI_SHAPING_MAX_GLYPHS);
  glyph_advances = (FLOAT *)malloc(
      sizeof(FLOAT) * MOUI_SHAPING_MAX_GLYPHS);
  glyph_offsets = (DWRITE_GLYPH_OFFSET *)malloc(
      sizeof(DWRITE_GLYPH_OFFSET) * MOUI_SHAPING_MAX_GLYPHS);
  records = (MouiShapingGlyphRecord *)malloc(
      sizeof(MouiShapingGlyphRecord) * MOUI_SHAPING_MAX_GLYPHS);
  nominal_glyph_ids = (uint16_t *)malloc(
      sizeof(uint16_t) * static_cast<size_t>(point_count));
  nominal_codepoints = (uint32_t *)malloc(
      sizeof(uint32_t) * static_cast<size_t>(point_count));
  if (glyph_clusters == NULL || cluster_map == NULL || text_props == NULL ||
      glyph_indices == NULL || glyph_props == NULL ||
      glyph_advances == NULL || glyph_offsets == NULL || records == NULL ||
      nominal_glyph_ids == NULL || nominal_codepoints == NULL) {
    moui_dwrite_copy_reason(
        reason, sizeof(reason),
        "DirectWrite bridge could not allocate bounded shaping arrays");
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, reason);
    goto cleanup;
  }
  for (int32_t index = 0; index < point_count; index++) {
    nominal_codepoints[index] = points[index].codepoint;
  }
  nominal_result = font_face->GetGlyphIndices(
      nominal_codepoints, static_cast<UINT32>(point_count),
      nominal_glyph_ids);
  if (FAILED(nominal_result)) {
    moui_dwrite_format_hresult(
        reason, sizeof(reason),
        "DirectWrite nominal glyph mapping failed", nominal_result);
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR, request->revision,
        0, 0, reason);
    goto cleanup;
  }

  if (request->feature_count > 0) {
    dwrite_features = (DWRITE_FONT_FEATURE *)malloc(
        sizeof(DWRITE_FONT_FEATURE) *
        static_cast<size_t>(request->feature_count));
    if (dwrite_features == NULL) {
      moui_dwrite_copy_reason(
          reason, sizeof(reason),
          "DirectWrite bridge could not allocate the bounded feature array");
      result = moui_dwrite_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0, reason);
      goto cleanup;
    }
    for (int32_t index = 0; index < request->feature_count; index++) {
      const MouiShapingFeatureSpec *feature = &request->features[index];
      dwrite_features[index].nameTag =
          static_cast<DWRITE_FONT_FEATURE_TAG>(
              (static_cast<uint32_t>(static_cast<uint8_t>(feature->tag[0])) |
               (static_cast<uint32_t>(static_cast<uint8_t>(feature->tag[1]))
                << 8) |
               (static_cast<uint32_t>(static_cast<uint8_t>(feature->tag[2]))
                << 16) |
               (static_cast<uint32_t>(static_cast<uint8_t>(feature->tag[3]))
                << 24)));
      dwrite_features[index].parameter =
          static_cast<UINT32>(feature->value);
    }
    single_features.features = dwrite_features;
    single_features.featureCount =
        static_cast<UINT32>(request->feature_count);
    feature_sets[0] = &single_features;
  }

  for (UINT32 run_index = 0; run_index < run_count; run_index++) {
    MouiDwriteScriptRun *run = &script_runs[run_index];
    UINT32 remaining =
        static_cast<UINT32>(MOUI_SHAPING_MAX_GLYPHS) - glyph_count;
    if (remaining == 0) {
      result = moui_dwrite_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_OVERSIZED_GLYPHS,
          request->revision,
          static_cast<int32_t>(glyph_count) + 1,
          MOUI_SHAPING_MAX_GLYPHS,
          "DirectWrite produced more glyphs than the bounded response permits");
      goto cleanup;
    }
    const DWRITE_TYPOGRAPHIC_FEATURES **features_arg = NULL;
    const UINT32 *feature_lengths_arg = NULL;
    UINT32 feature_ranges_arg = 0;
    if (request->feature_count > 0) {
      feature_lengths[0] = run->text_length;
      features_arg = feature_sets;
      feature_lengths_arg = feature_lengths;
      feature_ranges_arg = 1;
    }
    UINT32 run_glyph_count = 0;
    HRESULT get_glyphs_result = analyzer->GetGlyphs(
        wide_text + run->text_position, run->text_length, font_face, FALSE,
        is_right_to_left ? TRUE : FALSE, &run->analysis, locale_ptr, NULL,
        features_arg, feature_lengths_arg, feature_ranges_arg, remaining,
        cluster_map + run->text_position, text_props + run->text_position,
        glyph_indices + glyph_count, glyph_props + glyph_count,
        &run_glyph_count);
    if (get_glyphs_result ==
        HRESULT_FROM_WIN32(ERROR_INSUFFICIENT_BUFFER)) {
      int32_t reported =
          static_cast<int32_t>(glyph_count) + static_cast<int32_t>(remaining) +
          1;
      if (reported > MOUI_SHAPING_MAX_GLYPHS + 1) {
        reported = MOUI_SHAPING_MAX_GLYPHS + 1;
      }
      result = moui_dwrite_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_OVERSIZED_GLYPHS,
          request->revision, reported, MOUI_SHAPING_MAX_GLYPHS,
          "DirectWrite produced more glyphs than the bounded response permits");
      goto cleanup;
    }
    if (FAILED(get_glyphs_result)) {
      moui_dwrite_format_hresult(
          reason, sizeof(reason),
          "DirectWrite GetGlyphs failed", get_glyphs_result);
      result = moui_dwrite_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0, reason);
      goto cleanup;
    }
    if (run_glyph_count > remaining) {
      result = moui_dwrite_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_OVERSIZED_GLYPHS,
          request->revision, MOUI_SHAPING_MAX_GLYPHS + 1,
          MOUI_SHAPING_MAX_GLYPHS,
          "DirectWrite returned more glyphs than the bounded output capacity");
      goto cleanup;
    }
    run->glyph_base = glyph_count;
    run->glyph_count = run_glyph_count;
    glyph_count += run_glyph_count;
    if (run_glyph_count == 0) {
      continue;
    }
    HRESULT place_result = analyzer->GetGlyphPlacements(
        wide_text + run->text_position, cluster_map + run->text_position,
        text_props + run->text_position, run->text_length,
        glyph_indices + run->glyph_base, glyph_props + run->glyph_base,
        run_glyph_count, font_face, static_cast<FLOAT>(request->point_size),
        FALSE, is_right_to_left ? TRUE : FALSE, &run->analysis, locale_ptr,
        features_arg, feature_lengths_arg, feature_ranges_arg,
        glyph_advances + run->glyph_base, glyph_offsets + run->glyph_base);
    if (FAILED(place_result)) {
      moui_dwrite_format_hresult(
          reason, sizeof(reason),
          "DirectWrite GetGlyphPlacements failed", place_result);
      result = moui_dwrite_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0, reason);
      goto cleanup;
    }
  }

  for (UINT32 run_index = 0; run_index < run_count; run_index++) {
    MouiDwriteScriptRun *run = &script_runs[run_index];
    UINT32 base = run->glyph_base;
    UINT32 count = run->glyph_count;
    if (count == 0) {
      continue;
    }
    for (UINT32 index = 0; index < count; index++) {
      glyph_clusters[base + index] = -1;
    }
    for (UINT32 index = 0; index < run->text_length; index++) {
      UINT16 mapped = cluster_map[run->text_position + index];
      if (mapped >= count) {
        moui_dwrite_copy_reason(
            reason, sizeof(reason),
            "DirectWrite clusterMap mapped a source position outside its glyph run");
        result = moui_dwrite_write_error(
            out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
            request->revision, 0, 0, reason);
        goto cleanup;
      }
      int32_t source_offset =
          static_cast<int32_t>(run->text_position + index);
      int32_t &slot = glyph_clusters[base + mapped];
      if (slot < 0 || source_offset < slot) {
        slot = source_offset;
      }
    }
    if (glyph_clusters[base] < 0) {
      glyph_clusters[base] = static_cast<int32_t>(run->text_position);
    }
    for (UINT32 index = 1; index < count; index++) {
      if (glyph_clusters[base + index] < 0) {
        glyph_clusters[base + index] = glyph_clusters[base + index - 1];
      }
    }
  }

  total_advance = 0.0;
  glyph_count_i32 = static_cast<int32_t>(glyph_count);
  for (int32_t index = 0; index < glyph_count_i32; index++) {
    int32_t cluster = glyph_clusters[index];
    if (cluster < 0 || cluster > text_utf16_len) {
      moui_dwrite_copy_reason(
          reason, sizeof(reason),
          "DirectWrite glyph cluster fell outside the source text");
      result = moui_dwrite_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0, reason);
      goto cleanup;
    }
    double x_advance = (double)glyph_advances[index];
    double y_advance = 0.0;
    double x_offset =
        is_right_to_left ? -(double)glyph_offsets[index].advanceOffset
                         : (double)glyph_offsets[index].advanceOffset;
    double y_offset = -(double)glyph_offsets[index].ascenderOffset;
    if (!isfinite(x_advance) || !isfinite(y_advance) ||
        !isfinite(x_offset) || !isfinite(y_offset)) {
      moui_dwrite_copy_reason(
          reason, sizeof(reason),
          "DirectWrite returned non-finite glyph positions or advances");
      result = moui_dwrite_write_error(
          out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
          request->revision, 0, 0, reason);
      goto cleanup;
    }
    int32_t flags = moui_dwrite_glyph_flags(
        points, point_count, glyph_clusters, glyph_indices,
        nominal_glyph_ids, glyph_props, glyph_count_i32, index,
        text_utf16_len);
    MouiShapingGlyphRecord *record = &records[index];
    memset(record, 0, sizeof(*record));
    record->glyph_id = (int32_t)glyph_indices[index];
    record->cluster_offset = cluster;
    record->x_advance = x_advance;
    record->y_advance = y_advance;
    record->x_offset = x_offset;
    record->y_offset = y_offset;
    record->flags_mask = flags;
    total_advance += x_advance;
  }
  if (!isfinite(total_advance) || total_advance < 0.0) {
    moui_dwrite_copy_reason(
        reason, sizeof(reason),
        "DirectWrite shaped advances sum to a negative or non-finite width");
    result = moui_dwrite_write_error(
        out, out_bytes, MOUI_SHAPING_STATUS_RUNTIME_ERROR,
        request->revision, 0, 0, reason);
    goto cleanup;
  }
  if (is_right_to_left) {
    for (int32_t index = 0; index < glyph_count_i32 / 2; index++) {
      MouiShapingGlyphRecord temporary = records[index];
      records[index] = records[glyph_count_i32 - 1 - index];
      records[glyph_count_i32 - 1 - index] = temporary;
    }
  }

  memset(&header, 0, sizeof(header));
  header.status = MOUI_SHAPING_STATUS_OK;
  header.backend_code = MOUI_SHAPING_BACKEND_DIRECTWRITE;
  header.revision = request->revision;
  header.total_advance = total_advance;
  header.metrics_kind = metrics_kind;
  header.glyph_count = glyph_count_i32;
  header.reason = "";
  header.reason_len = 0;
  header.metrics_reason = metrics_reason;
  header.metrics_reason_len =
      metrics_kind == MOUI_SHAPING_METRICS_ABSENT
          ? (int32_t)strlen(metrics_reason)
          : 0;
  header.ascent = ascent;
  header.descent = descent;
  result = moui_shaping_write_response(
      out, out_bytes, &header, glyph_count_i32 > 0 ? records : NULL);

cleanup:
  free(dwrite_features);
  free(script_runs);
  free(records);
  free(glyph_clusters);
  free(glyph_indices);
  free(glyph_props);
  free(glyph_advances);
  free(glyph_offsets);
  free(nominal_glyph_ids);
  free(nominal_codepoints);
  free(cluster_map);
  free(text_props);
  free(wide_text);
  free(points);
  if (analyzer != NULL) {
    analyzer->Release();
  }
  if (font_face != NULL) {
    font_face->Release();
  }
  if (loader_registered && loader != NULL && factory != NULL) {
    factory->UnregisterFontFileLoader(loader);
  }
  if (loader != NULL) {
    loader->Release();
  }
  if (factory != NULL) {
    factory->Release();
  }
  if (com_initialized) {
    CoUninitialize();
  }
  return result;
}
