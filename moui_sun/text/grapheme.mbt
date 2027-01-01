///|
/// One Unicode text segmentation (UAX #29) grapheme cluster.
///
/// Indices are UTF-16 code-unit offsets into the source `String`, matching the
/// caret and selection indices used by `TextSystem`.
#derive(Eq, Debug)
pub struct GraphemeCluster {
  start_index : Int32
  end_index : Int32
}

///|
pub extend GraphemeCluster with Debug::{to_repr}

///|
pub extend GraphemeCluster with Eq::{not_equal, equal}

///|
/// Return the inclusive source start of this cluster.
pub fn GraphemeCluster::get_start_index(self : GraphemeCluster) -> Int32 {
  self.start_index
}

///|
/// Return the exclusive source end of this cluster.
pub fn GraphemeCluster::get_end_index(self : GraphemeCluster) -> Int32 {
  self.end_index
}

///|
/// Return the source length of this cluster in UTF-16 code units.
pub fn GraphemeCluster::get_length(self : GraphemeCluster) -> Int32 {
  self.end_index - self.start_index
}

///|
/// Copy the source text covered by this cluster.
pub fn GraphemeCluster::get_text(
  self : GraphemeCluster,
  text : String,
) -> String {
  let builder = StringBuilder(
    capacity=self.end_index.max(0) - self.start_index.max(0),
  )
  let mut cursor = self.start_index.max(0)
  let end = self.end_index.min(text.length())
  while cursor < end {
    match text.get_char(cursor) {
      Some(ch) => {
        builder.write_char(ch)
        cursor = next_text_char_index(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }
  builder.to_string()
}

///|
priv struct GraphemeCodepoint {
  index : Int32
  codepoint : Int32
}

///|
fn grapheme_codepoints(text : String) -> Array[GraphemeCodepoint] {
  let points = []
  let mut cursor = 0
  let length = text.length()
  while cursor < length {
    match text.get_char(cursor) {
      Some(ch) => {
        points.push({ index: cursor, codepoint: ch.to_int(), })
        cursor = next_text_char_index(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }
  points
}

///|
priv enum GraphemeIncbState {
  IncbStateNone
  IncbStateConsonant
  IncbStateLinker
}

///|
priv enum GraphemeEmojiState {
  EmojiNone
  EmojiExtend
  EmojiReady
}

///|
/// Segment text into grapheme clusters with the Unicode 16.0.0 UAX #29
/// extended grapheme cluster boundary rules. Property classes come from
/// generated Unicode 16 tables, and GB9c/GB11/GB12-GB13 context is tracked
/// across each scalar boundary.
pub fn segment_graphemes(text : String) -> Array[GraphemeCluster] {
  let clusters = []
  let points = grapheme_codepoints(text)
  guard points.length() > 0 else { return clusters }

  let mut start = points[0].index
  let mut previous_class = grapheme_gcb_class_of(points[0].codepoint)
  let mut incb_state = match grapheme_incb_class_of(points[0].codepoint) {
    IncbConsonant => IncbStateConsonant
    _ => IncbStateNone
  }
  let mut emoji_state = if grapheme_is_extended_pictographic(
      points[0].codepoint,
    ) {
    EmojiExtend
  } else {
    EmojiNone
  }
  let mut ri_run = if grapheme_class_is_regional_indicator(previous_class) {
    1
  } else {
    0
  }
  let mut index = 1
  while index < points.length() {
    let current_codepoint = points[index].codepoint
    let current_class = grapheme_gcb_class_of(current_codepoint)
    let current_incb = grapheme_incb_class_of(current_codepoint)
    let current_is_ep = grapheme_is_extended_pictographic(current_codepoint)
    if !grapheme_join(
        previous_class, current_class, current_incb, current_is_ep, incb_state, emoji_state,
        ri_run,
      ) {
      clusters.push({ start_index: start, end_index: points[index].index, })
      start = points[index].index
    }

    incb_state = match current_incb {
      IncbConsonant => IncbStateConsonant
      IncbLinker =>
        if grapheme_incb_state_is_active(incb_state) {
          IncbStateLinker
        } else {
          IncbStateNone
        }
      IncbExtend =>
        if grapheme_incb_state_is_active(incb_state) {
          incb_state
        } else {
          IncbStateNone
        }
      IncbNone => IncbStateNone
    }
    emoji_state = if current_is_ep {
      EmojiExtend
    } else {
      match current_class {
        GcbExtend =>
          match emoji_state {
            EmojiExtend => EmojiExtend
            _ => EmojiNone
          }
        GcbZWJ =>
          match emoji_state {
            EmojiExtend => EmojiReady
            _ => EmojiNone
          }
        _ => EmojiNone
      }
    }
    if grapheme_class_is_regional_indicator(current_class) {
      ri_run = if grapheme_class_is_regional_indicator(previous_class) {
        ri_run + 1
      } else {
        1
      }
    } else {
      ri_run = 0
    }
    previous_class = current_class
    index = index + 1
  }
  clusters.push({ start_index: start, end_index: text.length(), })
  clusters
}

///|
/// Return the number of grapheme clusters in text.
pub fn grapheme_cluster_count(text : String) -> Int32 {
  segment_graphemes(text).length()
}

///|
/// Return whether an index is a valid insertion caret position that does not
/// split a grapheme cluster.
pub fn is_grapheme_boundary(text : String, index : Int32) -> Bool {
  guard index >= 0 && index <= text.length() else { return false }
  for cluster in segment_graphemes(text) {
    if index == cluster.start_index || index == cluster.end_index {
      return true
    }
  }
  false
}

///|
/// Return whether a Unicode scalar is covered by the grapheme engine's
/// legacy broad combining-mark table. This compatibility helper is not the
/// generated Unicode 16 Grapheme_Cluster_Break=Extend predicate; grapheme
/// segmentation uses the generated property tables.
pub fn is_combining_mark_codepoint(codepoint : Int32) -> Bool {
  is_combining_mark(codepoint)
}

///|
/// Snap an insertion index to the nearest preceding grapheme boundary.
///
/// Carets never enter a cluster. Ties between the cluster start and end prefer
/// the start, so an index supplied from the left does not jump over the mark or
/// ZWJ sequence it landed in.
pub fn snap_grapheme_index(text : String, index : Int32) -> Int32 {
  let clamped = index.max(0).min(text.length())
  guard clamped > 0 && clamped < text.length() else { return clamped }
  for cluster in segment_graphemes(text) {
    if clamped > cluster.start_index && clamped < cluster.end_index {
      return cluster.start_index
    }
  }
  clamped
}

///|
/// Snap an insertion index to the nearest grapheme boundary. Ties prefer the
/// cluster start, which keeps combining-mark carets on the base character.
pub fn nearest_grapheme_index(text : String, index : Int32) -> Int32 {
  let clamped = index.max(0).min(text.length())
  guard clamped > 0 && clamped < text.length() else { return clamped }
  for cluster in segment_graphemes(text) {
    if clamped <= cluster.start_index {
      return cluster.start_index
    }
    if clamped < cluster.end_index {
      let to_start = clamped - cluster.start_index
      let to_end = cluster.end_index - clamped
      if to_end < to_start {
        return cluster.end_index
      }
      return cluster.start_index
    }
  }
  clamped
}

///|
/// Return the first grapheme boundary at or after an index.
pub fn ceil_grapheme_index(text : String, index : Int32) -> Int32 {
  let clamped = index.max(0).min(text.length())
  for cluster in segment_graphemes(text) {
    if cluster.start_index >= clamped {
      return cluster.start_index
    }
    if clamped > cluster.start_index && clamped < cluster.end_index {
      return cluster.end_index
    }
  }
  text.length()
}

///|
/// Return the next grapheme boundary strictly after an index, or text length.
pub fn next_grapheme_boundary(text : String, index : Int32) -> Int32 {
  let clamped = index.max(0).min(text.length())
  for cluster in segment_graphemes(text) {
    if cluster.end_index > clamped {
      return cluster.end_index
    }
  }
  text.length()
}

///|
/// Return the nearest preceding grapheme boundary strictly before an index.
pub fn previous_grapheme_boundary(text : String, index : Int32) -> Int32 {
  let clamped = index.max(0).min(text.length())
  let mut previous = 0
  for cluster in segment_graphemes(text) {
    if cluster.start_index >= clamped {
      return previous
    }
    if cluster.end_index <= clamped {
      previous = cluster.end_index
    }
  }
  previous
}

///|
fn grapheme_class_is_control(class : GraphemeClass) -> Bool {
  match class {
    GcbControl => true
    GcbCR => true
    GcbLF => true
    _ => false
  }
}

///|
fn grapheme_class_is_regional_indicator(class : GraphemeClass) -> Bool {
  match class {
    GcbRegionalIndicator => true
    _ => false
  }
}

///|
fn grapheme_class_is_hangul_l(class : GraphemeClass) -> Bool {
  match class {
    GcbHangulL => true
    _ => false
  }
}

///|
fn grapheme_class_is_hangul_v(class : GraphemeClass) -> Bool {
  match class {
    GcbHangulV => true
    _ => false
  }
}

///|
fn grapheme_class_is_hangul_t(class : GraphemeClass) -> Bool {
  match class {
    GcbHangulT => true
    _ => false
  }
}

///|
fn grapheme_class_is_hangul_lv(class : GraphemeClass) -> Bool {
  match class {
    GcbHangulLV => true
    _ => false
  }
}

///|
fn grapheme_class_is_hangul_lvt(class : GraphemeClass) -> Bool {
  match class {
    GcbHangulLVT => true
    _ => false
  }
}

///|
fn grapheme_incb_state_is_active(state : GraphemeIncbState) -> Bool {
  match state {
    IncbStateNone => false
    _ => true
  }
}

///|
fn grapheme_emoji_state_is_ready(state : GraphemeEmojiState) -> Bool {
  match state {
    EmojiReady => true
    _ => false
  }
}

///|
fn grapheme_hangul_joins(
  previous : GraphemeClass,
  current : GraphemeClass,
) -> Bool {
  if grapheme_class_is_hangul_l(previous) &&
    (
      grapheme_class_is_hangul_l(current) ||
      grapheme_class_is_hangul_v(current) ||
      grapheme_class_is_hangul_lv(current) ||
      grapheme_class_is_hangul_lvt(current)
    ) {
    return true
  }
  if (
      grapheme_class_is_hangul_lv(previous) ||
      grapheme_class_is_hangul_v(previous)
    ) &&
    (grapheme_class_is_hangul_v(current) || grapheme_class_is_hangul_t(current)) {
    return true
  }
  if (
      grapheme_class_is_hangul_lvt(previous) ||
      grapheme_class_is_hangul_t(previous)
    ) &&
    grapheme_class_is_hangul_t(current) {
    return true
  }
  false
}

///|
fn grapheme_join(
  previous : GraphemeClass,
  current : GraphemeClass,
  current_incb : IndicConjunctBreak,
  current_is_ep : Bool,
  incb_state : GraphemeIncbState,
  emoji_state : GraphemeEmojiState,
  ri_run : Int32,
) -> Bool {
  match (previous, current) {
    (GcbCR, GcbLF) => return true
    _ => ()
  }
  if grapheme_class_is_control(previous) || grapheme_class_is_control(current) {
    return false
  }
  if grapheme_hangul_joins(previous, current) {
    return true
  }
  match current {
    GcbExtend => return true
    GcbZWJ => return true
    GcbSpacingMark => return true
    _ => ()
  }
  match previous {
    GcbPrepend => return true
    _ => ()
  }
  match (incb_state, current_incb) {
    (IncbStateLinker, IncbConsonant) => return true
    _ => ()
  }
  if grapheme_emoji_state_is_ready(emoji_state) && current_is_ep {
    return true
  }
  if grapheme_class_is_regional_indicator(previous) &&
    grapheme_class_is_regional_indicator(current) &&
    ri_run % 2 == 1 {
    return true
  }
  false
}

///|
fn is_combining_mark(cp : Int32) -> Bool {
  match cp {
    0x0300..<=0x036F => true
    0x0483..<=0x0489 => true
    0x0591..<=0x05BD => true
    0x05BF..<=0x05BF => true
    0x05C1..<=0x05C2 => true
    0x05C4..<=0x05C5 => true
    0x05C7..<=0x05C7 => true
    0x0610..<=0x061A => true
    0x064B..<=0x065F => true
    0x0670..<=0x0670 => true
    0x06D6..<=0x06DC => true
    0x06DF..<=0x06E4 => true
    0x06E7..<=0x06E8 => true
    0x06EA..<=0x06ED => true
    0x0711..<=0x0711 => true
    0x0730..<=0x074A => true
    0x07A6..<=0x07B0 => true
    0x07EB..<=0x07F3 => true
    0x0816..<=0x0819 => true
    0x081B..<=0x0823 => true
    0x0825..<=0x0827 => true
    0x0829..<=0x082D => true
    0x0859..<=0x085B => true
    0x08E3..<=0x0903 => true
    0x093A..<=0x093C => true
    0x093E..<=0x094F => true
    0x0951..<=0x0957 => true
    0x0962..<=0x0963 => true
    0x0981..<=0x0983 => true
    0x09BC..<=0x09BC => true
    0x09BE..<=0x09C4 => true
    0x09C7..<=0x09C8 => true
    0x09CB..<=0x09CD => true
    0x09D7..<=0x09D7 => true
    0x09E2..<=0x09E3 => true
    0x0A01..<=0x0A03 => true
    0x0A3C..<=0x0A3C => true
    0x0A3E..<=0x0A42 => true
    0x0A47..<=0x0A48 => true
    0x0A4B..<=0x0A4D => true
    0x0A51..<=0x0A51 => true
    0x0A70..<=0x0A71 => true
    0x0A75..<=0x0A75 => true
    0x0A81..<=0x0A83 => true
    0x0ABC..<=0x0ABC => true
    0x0ABE..<=0x0AC5 => true
    0x0AC7..<=0x0AC9 => true
    0x0ACB..<=0x0ACD => true
    0x0AE2..<=0x0AE3 => true
    0x0B01..<=0x0B03 => true
    0x0B3C..<=0x0B3C => true
    0x0B3E..<=0x0B44 => true
    0x0B47..<=0x0B48 => true
    0x0B4B..<=0x0B4D => true
    0x0B56..<=0x0B57 => true
    0x0B62..<=0x0B63 => true
    0x0B82..<=0x0B82 => true
    0x0BBE..<=0x0BC2 => true
    0x0BC6..<=0x0BC8 => true
    0x0BCA..<=0x0BCD => true
    0x0BD7..<=0x0BD7 => true
    0x0C00..<=0x0C03 => true
    0x0C3E..<=0x0C44 => true
    0x0C46..<=0x0C48 => true
    0x0C4A..<=0x0C4D => true
    0x0C55..<=0x0C56 => true
    0x0C62..<=0x0C63 => true
    0x0C81..<=0x0C83 => true
    0x0CBC..<=0x0CBC => true
    0x0CBE..<=0x0CC4 => true
    0x0CC6..<=0x0CC8 => true
    0x0CCA..<=0x0CCD => true
    0x0CD5..<=0x0CD6 => true
    0x0CE2..<=0x0CE3 => true
    0x0D01..<=0x0D03 => true
    0x0D3E..<=0x0D44 => true
    0x0D46..<=0x0D48 => true
    0x0D4A..<=0x0D4D => true
    0x0D57..<=0x0D57 => true
    0x0D62..<=0x0D63 => true
    0x0D81..<=0x0D83 => true
    0x0DCA..<=0x0DCA => true
    0x0DCF..<=0x0DD4 => true
    0x0DD6..<=0x0DD6 => true
    0x0DD8..<=0x0DDF => true
    0x0DF2..<=0x0DF3 => true
    0x0E31..<=0x0E31 => true
    0x0E34..<=0x0E3A => true
    0x0E47..<=0x0E4E => true
    0x0EB1..<=0x0EB1 => true
    0x0EB4..<=0x0EB9 => true
    0x0EBB..<=0x0EBC => true
    0x0EC8..<=0x0ECD => true
    0x0F18..<=0x0F19 => true
    0x0F35..<=0x0F35 => true
    0x0F37..<=0x0F37 => true
    0x0F39..<=0x0F39 => true
    0x0F3E..<=0x0F3F => true
    0x0F71..<=0x0F84 => true
    0x0F86..<=0x0F87 => true
    0x0F8D..<=0x0F97 => true
    0x0F99..<=0x0FBC => true
    0x0FC6..<=0x0FC6 => true
    0x102B..<=0x103E => true
    0x1056..<=0x1059 => true
    0x105E..<=0x1060 => true
    0x1062..<=0x1064 => true
    0x1067..<=0x106D => true
    0x1071..<=0x1074 => true
    0x1082..<=0x108D => true
    0x108F..<=0x108F => true
    0x109A..<=0x109D => true
    0x135D..<=0x135F => true
    0x1712..<=0x1714 => true
    0x1732..<=0x1734 => true
    0x1752..<=0x1753 => true
    0x1772..<=0x1773 => true
    0x17B4..<=0x17D3 => true
    0x17DD..<=0x17DD => true
    0x180B..<=0x180D => true
    0x18A9..<=0x18A9 => true
    0x1920..<=0x192B => true
    0x1930..<=0x193B => true
    0x1A17..<=0x1A1B => true
    0x1A55..<=0x1A5E => true
    0x1A60..<=0x1A7C => true
    0x1A7F..<=0x1A7F => true
    0x1AB0..<=0x1AFF => true
    0x1B00..<=0x1B04 => true
    0x1B34..<=0x1B44 => true
    0x1B6B..<=0x1B73 => true
    0x1B80..<=0x1B82 => true
    0x1BA1..<=0x1BAD => true
    0x1BE6..<=0x1BF3 => true
    0x1C24..<=0x1C37 => true
    0x1CD0..<=0x1CD2 => true
    0x1CD4..<=0x1CE8 => true
    0x1CED..<=0x1CED => true
    0x1CF2..<=0x1CF4 => true
    0x1CF7..<=0x1CF9 => true
    0x1DC0..<=0x1DFF => true
    0x20D0..<=0x20FF => true
    0x2CEF..<=0x2CF1 => true
    0x2D7F..<=0x2D7F => true
    0x2DE0..<=0x2DFF => true
    0x302A..<=0x302F => true
    0x3099..<=0x309A => true
    0xA66F..<=0xA672 => true
    0xA674..<=0xA67D => true
    0xA69E..<=0xA69F => true
    0xA6F0..<=0xA6F1 => true
    0xA802..<=0xA802 => true
    0xA806..<=0xA806 => true
    0xA80B..<=0xA80B => true
    0xA823..<=0xA827 => true
    0xA880..<=0xA881 => true
    0xA8B4..<=0xA8C5 => true
    0xA8E0..<=0xA8F1 => true
    0xA926..<=0xA92D => true
    0xA947..<=0xA953 => true
    0xA980..<=0xA983 => true
    0xA9B3..<=0xA9C0 => true
    0xA9E5..<=0xA9E5 => true
    0xAA29..<=0xAA36 => true
    0xAA43..<=0xAA43 => true
    0xAA4C..<=0xAA4D => true
    0xAA7B..<=0xAA7D => true
    0xAAB0..<=0xAAB0 => true
    0xAAB2..<=0xAAB4 => true
    0xAAB7..<=0xAAB8 => true
    0xAABE..<=0xAABF => true
    0xAAC1..<=0xAAC1 => true
    0xAAEB..<=0xAAEF => true
    0xAAF5..<=0xAAF6 => true
    0xABE3..<=0xABEA => true
    0xABEC..<=0xABED => true
    0xFB1E..<=0xFB1E => true
    0xFE00..<=0xFE0F => true
    0xFE20..<=0xFE2F => true
    0x101FD..<=0x101FD => true
    0x102E0..<=0x102E0 => true
    0x10376..<=0x1037A => true
    0x10A01..<=0x10A0F => true
    0x10A38..<=0x10A3F => true
    0x10AE5..<=0x10AE6 => true
    0x11000..<=0x11002 => true
    0x11038..<=0x11046 => true
    0x1107F..<=0x11082 => true
    0x110B0..<=0x110BA => true
    0x11100..<=0x11102 => true
    0x11127..<=0x11134 => true
    0x11173..<=0x11173 => true
    0x11180..<=0x11182 => true
    0x111B3..<=0x111C0 => true
    0x1122C..<=0x11237 => true
    0x112DF..<=0x112EA => true
    0x11300..<=0x11303 => true
    0x1133C..<=0x1133C => true
    0x1133E..<=0x11344 => true
    0x11347..<=0x11348 => true
    0x1134B..<=0x1134D => true
    0x11357..<=0x11357 => true
    0x11362..<=0x11363 => true
    0x114B0..<=0x114C3 => true
    0x115AF..<=0x115B5 => true
    0x115B8..<=0x115C0 => true
    0x11630..<=0x11640 => true
    0x116AB..<=0x116B7 => true
    0x1171D..<=0x1172B => true
    0x11C2F..<=0x11C36 => true
    0x11C38..<=0x11C3F => true
    0x11C92..<=0x11CA7 => true
    0x11CA9..<=0x11CB6 => true
    0x16AF0..<=0x16AF4 => true
    0x16B30..<=0x16B36 => true
    0x16F51..<=0x16F7E => true
    0x16F8F..<=0x16F92 => true
    0x1BC9D..<=0x1BC9E => true
    0x1D165..<=0x1D169 => true
    0x1D16D..<=0x1D172 => true
    0x1D17B..<=0x1D182 => true
    0x1D185..<=0x1D18B => true
    0x1D1AA..<=0x1D1AD => true
    0x1D242..<=0x1D244 => true
    0x1DA00..<=0x1DA36 => true
    0x1DA3B..<=0x1DA6C => true
    0x1DA75..<=0x1DA75 => true
    0x1DA84..<=0x1DA84 => true
    0x1DA9B..<=0x1DA9F => true
    0x1DAA1..<=0x1DAAF => true
    0x1E000..<=0x1E006 => true
    0x1E008..<=0x1E018 => true
    0x1E01B..<=0x1E021 => true
    0x1E023..<=0x1E024 => true
    0x1E026..<=0x1E02A => true
    0x1E8D0..<=0x1E8D6 => true
    0x1E944..<=0x1E94A => true
    _ => false
  }
}
