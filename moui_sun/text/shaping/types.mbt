///|
/// Platform shaping backend identity reported by a shaped run.
#derive(Eq, Debug)
pub(all) enum ShapingBackend {
  Simplified
  HarfBuzz
  CoreText
  DirectWrite
}

///|
pub extend ShapingBackend with Debug::{to_repr}

///|
pub extend ShapingBackend with Eq::{not_equal, equal}

///|
pub fn ShapingBackend::label(self : ShapingBackend) -> String {
  match self {
    Simplified => "simplified"
    HarfBuzz => "harfbuzz"
    CoreText => "coretext"
    DirectWrite => "directwrite"
  }
}

///|
pub fn ShapingBackend::code(self : ShapingBackend) -> Int32 {
  match self {
    Simplified => 1
    HarfBuzz => 2
    CoreText => 3
    DirectWrite => 4
  }
}

///|
pub fn ShapingBackend::from_code(code : Int32) -> ShapingBackend? {
  match code {
    1 => Some(Simplified)
    2 => Some(HarfBuzz)
    3 => Some(CoreText)
    4 => Some(DirectWrite)
    _ => None
  }
}

///|
/// Typed shaping failures. Adapters never relabel a fallback as a native
/// backend.
#derive(Eq, Debug)
pub(all) enum ShapingError {
  Unavailable(String)
  InvalidFont(String)
  MalformedInput(String)
  OversizedText(Int32, Int32)
  OversizedGlyphs(Int32, Int32)
  OversizedFeatures(Int32, Int32)
  BackendRuntimeError(String)
  StaleRevision(Int32, Int32)
}

///|
pub extend ShapingError with Debug::{to_repr}

///|
pub extend ShapingError with Eq::{not_equal, equal}

///|
pub fn ShapingError::message(self : ShapingError) -> String {
  match self {
    Unavailable(reason) => "shaping backend unavailable: \{reason}"
    InvalidFont(reason) => "invalid or missing shaping font: \{reason}"
    MalformedInput(reason) => "malformed shaping input: \{reason}"
    OversizedText(actual, limit) =>
      "shaping text has \{actual} UTF-16 units; limit is \{limit}"
    OversizedGlyphs(actual, limit) =>
      "shaping produced \{actual} glyphs; limit is \{limit}"
    OversizedFeatures(actual, limit) =>
      "shaping feature list has \{actual} entries; limit is \{limit}"
    BackendRuntimeError(reason) => "shaping backend runtime error: \{reason}"
    StaleRevision(expected, actual) =>
      "stale shaping revision: expected \{expected}, run has \{actual}"
  }
}

///|
pub fn ShapingError::kind(self : ShapingError) -> String {
  match self {
    Unavailable(_) => "unavailable"
    InvalidFont(_) => "invalid-font"
    MalformedInput(_) => "malformed-input"
    OversizedText(_, _) => "oversized-text"
    OversizedGlyphs(_, _) => "oversized-glyphs"
    OversizedFeatures(_, _) => "oversized-features"
    BackendRuntimeError(_) => "backend-runtime-error"
    StaleRevision(_, _) => "stale-revision"
  }
}

///|
/// OpenType feature flags inferred from the shaped run. These are observations
/// of glyph/cluster relationships, not a claim that the backend exposed exact
/// OpenType feature provenance.
#derive(Eq, Debug)
pub(all) struct ShapingGlyphFlags {
  ligature : Bool
  mark : Bool
  contextual : Bool
  substitute : Bool
}

///|
pub fn ShapingGlyphFlags::none() -> ShapingGlyphFlags {
  { ligature: false, mark: false, contextual: false, substitute: false, }
}

///|
pub fn ShapingGlyphFlags::bitmask(self : ShapingGlyphFlags) -> Int32 {
  let mut mask = 0
  if self.ligature {
    mask = mask | 1
  }
  if self.mark {
    mask = mask | 2
  }
  if self.contextual {
    mask = mask | 4
  }
  if self.substitute {
    mask = mask | 8
  }
  mask
}

///|
pub fn ShapingGlyphFlags::from_bitmask(mask : Int32) -> ShapingGlyphFlags {
  {
    ligature: (mask & 1) != 0,
    mark: (mask & 2) != 0,
    contextual: (mask & 4) != 0,
    substitute: (mask & 8) != 0,
  }
}

///|
/// Where a shaping request gets its font bytes or already-loaded face metrics.
#derive(Eq, Debug)
pub(all) enum ShapingFontSource {
  FontBytes(Bytes, Int32)
  FontFile(String, Int32)
  LoadedFace(String, Int32, Int32, Int32, Int32)
}

///|
pub extend ShapingFontSource with Debug::{to_repr}

///|
pub extend ShapingFontSource with Eq::{not_equal, equal}

///|
pub fn ShapingFontSource::font_index(self : ShapingFontSource) -> Int32 {
  match self {
    FontBytes(_, index) => index
    FontFile(_, index) => index
    LoadedFace(_, index, _, _, _) => index
  }
}

///|
/// One bounded OpenType feature request.
#derive(Eq, Debug)
pub(all) struct ShapingFeature {
  tag : String
  value : Int32
}

///|
pub fn ShapingFeature::new(tag~ : String, value~ : Int32 = 1) -> ShapingFeature {
  { tag, value, }
}

///|
pub fn ShapingFeature::get_tag(self : ShapingFeature) -> String {
  self.tag
}

///|
pub fn ShapingFeature::get_value(self : ShapingFeature) -> Int32 {
  self.value
}

///|
/// Bounded shaping request. Text and cluster offsets are UTF-16 code-unit
/// indices, matching MoonBit `String` and existing caret/selection offsets.
#derive(Eq, Debug)
pub(all) struct ShapingRequest {
  text : String
  script : String
  language : String
  direction : @text.TextDirection
  font_source : ShapingFontSource
  point_size : Double
  features : Array[ShapingFeature]
  revision : Int32
}

///|
pub extend ShapingRequest with Debug::{to_repr}

///|
pub extend ShapingRequest with Eq::{not_equal, equal}

///|
pub fn ShapingRequest::new(
  text~ : String,
  font_source~ : ShapingFontSource,
  script~ : String = "Latn",
  language~ : String = "",
  direction~ : @text.TextDirection = @text.TextDirection::left_to_right(),
  point_size~ : Double = 16.0,
  features~ : Array[ShapingFeature] = [],
  revision~ : Int32 = 0,
) -> ShapingRequest {
  {
    text,
    script,
    language,
    direction,
    font_source,
    point_size,
    features,
    revision,
  }
}

///|
pub fn ShapingRequest::get_text(self : ShapingRequest) -> String {
  self.text
}

///|
pub fn ShapingRequest::get_script(self : ShapingRequest) -> String {
  self.script
}

///|
pub fn ShapingRequest::get_language(self : ShapingRequest) -> String {
  self.language
}

///|
pub fn ShapingRequest::get_direction(
  self : ShapingRequest,
) -> @text.TextDirection {
  self.direction
}

///|
pub fn ShapingRequest::get_font_source(
  self : ShapingRequest,
) -> ShapingFontSource {
  self.font_source
}

///|
pub fn ShapingRequest::get_point_size(self : ShapingRequest) -> Double {
  self.point_size
}

///|
pub fn ShapingRequest::get_features(
  self : ShapingRequest,
) -> Array[ShapingFeature] {
  copy_shaping_features(self.features)
}

///|
pub fn ShapingRequest::get_revision(self : ShapingRequest) -> Int32 {
  self.revision
}

///|
fn copy_shaping_features(
  features : Array[ShapingFeature],
) -> Array[ShapingFeature] {
  let copied = []
  for feature in features {
    copied.push(feature)
  }
  copied
}

///|
/// One shaped glyph with UTF-16 source cluster, advance and offset in points.
#derive(Eq, Debug)
pub(all) struct ShapingGlyph {
  glyph_id : Int32
  cluster_offset : Int32
  x_advance : Double
  y_advance : Double
  x_offset : Double
  y_offset : Double
  flags : ShapingGlyphFlags
}

///|
pub fn ShapingGlyph::new(
  glyph_id~ : Int32,
  cluster_offset~ : Int32,
  x_advance~ : Double = 0.0,
  y_advance~ : Double = 0.0,
  x_offset~ : Double = 0.0,
  y_offset~ : Double = 0.0,
  flags~ : ShapingGlyphFlags = ShapingGlyphFlags::none(),
) -> ShapingGlyph {
  { glyph_id, cluster_offset, x_advance, y_advance, x_offset, y_offset, flags, }
}

///|
pub fn ShapingGlyph::get_glyph_id(self : ShapingGlyph) -> Int32 {
  self.glyph_id
}

///|
pub fn ShapingGlyph::get_cluster_offset(self : ShapingGlyph) -> Int32 {
  self.cluster_offset
}

///|
pub fn ShapingGlyph::get_x_advance(self : ShapingGlyph) -> Double {
  self.x_advance
}

///|
pub fn ShapingGlyph::get_y_advance(self : ShapingGlyph) -> Double {
  self.y_advance
}

///|
pub fn ShapingGlyph::get_x_offset(self : ShapingGlyph) -> Double {
  self.x_offset
}

///|
pub fn ShapingGlyph::get_y_offset(self : ShapingGlyph) -> Double {
  self.y_offset
}

///|
pub fn ShapingGlyph::get_flags(self : ShapingGlyph) -> ShapingGlyphFlags {
  self.flags
}

///|
/// Typed run ascent/descent metrics or an explicit absent reason.
#derive(Eq, Debug)
pub(all) enum ShapingMetrics {
  Present(Double, Double)
  Absent(String)
}

///|
pub fn ShapingMetrics::ascent(self : ShapingMetrics) -> Double? {
  match self {
    Present(ascent, _) => Some(ascent)
    Absent(_) => None
  }
}

///|
pub fn ShapingMetrics::descent(self : ShapingMetrics) -> Double? {
  match self {
    Present(_, descent) => Some(descent)
    Absent(_) => None
  }
}

///|
pub fn ShapingMetrics::reason(self : ShapingMetrics) -> String {
  match self {
    Present(_, _) => ""
    Absent(reason) => reason
  }
}

///|
/// Deterministic shaped run result. Glyphs are in backend/report order.
#derive(Eq, Debug)
pub(all) struct ShapedRun {
  backend : ShapingBackend
  glyphs : Array[ShapingGlyph]
  total_advance : Double
  metrics : ShapingMetrics
  revision : Int32
  deterministic : Bool
  digest : String
}

///|
pub fn ShapedRun::get_backend(self : ShapedRun) -> ShapingBackend {
  self.backend
}

///|
pub fn ShapedRun::get_glyphs(self : ShapedRun) -> Array[ShapingGlyph] {
  copy_shaping_glyphs(self.glyphs)
}

///|
pub fn ShapedRun::get_total_advance(self : ShapedRun) -> Double {
  self.total_advance
}

///|
pub fn ShapedRun::get_metrics(self : ShapedRun) -> ShapingMetrics {
  self.metrics
}

///|
pub fn ShapedRun::get_revision(self : ShapedRun) -> Int32 {
  self.revision
}

///|
pub fn ShapedRun::is_deterministic(self : ShapedRun) -> Bool {
  self.deterministic
}

///|
pub fn ShapedRun::get_digest(self : ShapedRun) -> String {
  self.digest
}

///|
pub fn ShapedRun::glyph_count(self : ShapedRun) -> Int32 {
  self.glyphs.length()
}

///|
fn copy_shaping_glyphs(glyphs : Array[ShapingGlyph]) -> Array[ShapingGlyph] {
  let copied = []
  for glyph in glyphs {
    copied.push(glyph)
  }
  copied
}

///|
/// Result of asking a platform adapter to shape text: a native run or an
/// explicit simplified fallback carrying the backend-unavailable reason.
#derive(Eq, Debug)
pub(all) enum ShapingOutcome {
  Native(ShapedRun)
  Fallback(ShapedRun, String)
  Failed(ShapingError)
}

///|
pub fn ShapingOutcome::backend(self : ShapingOutcome) -> ShapingBackend? {
  match self {
    Native(run) => Some(run.backend)
    Fallback(run, _) => Some(run.backend)
    Failed(_) => None
  }
}

///|
pub fn ShapingOutcome::run(self : ShapingOutcome) -> ShapedRun? {
  match self {
    Native(run) => Some(run)
    Fallback(run, _) => Some(run)
    Failed(_) => None
  }
}

///|
pub fn ShapingOutcome::fallback_reason(self : ShapingOutcome) -> String {
  match self {
    Native(_) => ""
    Fallback(_, reason) => reason
    Failed(_) => ""
  }
}

///|
pub fn ShapingOutcome::status(self : ShapingOutcome) -> String {
  match self {
    Native(_) => "native"
    Fallback(_, _) => "fallback"
    Failed(_) => "failed"
  }
}

///|
/// Hard request bounds applied before encoding or shaping.
pub let max_shaping_text_utf16 : Int32 = 4096

///|
pub let max_shaping_glyphs : Int32 = 4096

///|
pub let max_shaping_features : Int32 = 64

///|
pub let max_shaping_point_size : Double = 1024.0

///|
pub let max_shaping_font_bytes : Int32 = 8388608
