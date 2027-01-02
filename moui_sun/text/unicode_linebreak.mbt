///|
/// Unicode 16.0.0 UAX #14 Line_Break classes (48 official values).
///
/// `EModifier` represents the official `EM` value and keeps the legacy variant
/// name for source compatibility; `Unknown` is only returned for codepoints
/// outside 0..0x10FFFF.
#derive(Eq, Debug)
pub enum LineBreakClass {
  AI // Ambiguous
  AK // Aksara
  AL // Alphabetic
  AP // Aksara Pre-Base
  AS // Aksara Start
  B2 // Break Opportunity Before and After
  BA // Break After
  BB // Break Before
  BK // Mandatory Break
  CB // Contingent Break Opportunity
  CJ // Conditional Japanese Starter
  CL // Closing Punctuation
  CM // Combining Mark
  CP // Closing Parenthesis
  CR // Carriage Return
  EB // Emoji Base
  EModifier // official EM (Emoji Modifier)
  EX // Exclamation/Interrogation
  GL // Non-breaking (Glue)
  H2 // Hangul LV Syllable
  H3 // Hangul LVT Syllable
  HL // Hebrew Letter
  HY // Hyphen
  ID // Ideographic
  IN // Inseparable Characters
  IS // Infix Numeric Separator
  JL // Hangul L Jamo
  JT // Hangul T Jamo
  JV // Hangul V Jamo
  LF // Line Feed
  NL // Next Line
  NS // Nonstarter
  NU // Numeric
  OP // Opening Punctuation
  PO // Postfix Numeric
  PR // Prefix Numeric
  QU // Quotation
  RI // Regional Indicator
  SA // Complex-Context Dependent (South East Asian)
  SG // Surrogate (resolved to AL by LB1)
  SP // Space
  SY // Symbols Allowing Break After
  VF // Virama Final
  VI // Virama
  WJ // Word Joiner
  XX // Unassigned (resolved to AL by LB1)
  ZW // Zero Width Space
  ZWJ // Zero Width Joiner
  Unknown // invalid codepoint outside 0..0x10FFFF only
}

///|
pub extend LineBreakClass with Debug::{to_repr}

///|
pub extend LineBreakClass with Eq::{not_equal, equal}

///|
pub extend LineBreakClass with Show::{output}

///|
pub impl Show for LineBreakClass with fn output(self, logger) {
  logger.write_string(self.to_string())
}

///|
pub fn LineBreakClass::to_string(self : LineBreakClass) -> String {
  match self {
    AI => "AI"
    AK => "AK"
    AL => "AL"
    AP => "AP"
    AS => "AS"
    B2 => "B2"
    BA => "BA"
    BB => "BB"
    BK => "BK"
    CB => "CB"
    CJ => "CJ"
    CL => "CL"
    CM => "CM"
    CP => "CP"
    CR => "CR"
    EB => "EB"
    EModifier => "EModifier"
    EX => "EX"
    GL => "GL"
    H2 => "H2"
    H3 => "H3"
    HL => "HL"
    HY => "HY"
    ID => "ID"
    IN => "IN"
    IS => "IS"
    JL => "JL"
    JT => "JT"
    JV => "JV"
    LF => "LF"
    NL => "NL"
    NS => "NS"
    NU => "NU"
    OP => "OP"
    PO => "PO"
    PR => "PR"
    QU => "QU"
    RI => "RI"
    SA => "SA"
    SG => "SG"
    SP => "SP"
    SY => "SY"
    VF => "VF"
    VI => "VI"
    WJ => "WJ"
    XX => "XX"
    ZW => "ZW"
    ZWJ => "ZWJ"
    Unknown => "Unknown"
  }
}

///|
fn line_break_class_from_code(code : Int32) -> LineBreakClass {
  match code {
    0 => AI
    1 => AK
    2 => AL
    3 => AP
    4 => AS
    5 => B2
    6 => BA
    7 => BB
    8 => BK
    9 => CB
    10 => CJ
    11 => CL
    12 => CM
    13 => CP
    14 => CR
    15 => EB
    16 => EModifier
    17 => EX
    18 => GL
    19 => H2
    20 => H3
    21 => HL
    22 => HY
    23 => ID
    24 => IN
    25 => IS
    26 => JL
    27 => JT
    28 => JV
    29 => LF
    30 => NL
    31 => NS
    32 => NU
    33 => OP
    34 => PO
    35 => PR
    36 => QU
    37 => RI
    38 => SA
    39 => SG
    40 => SP
    41 => SY
    42 => VF
    43 => VI
    44 => WJ
    45 => XX
    46 => ZW
    47 => ZWJ
    _ => Unknown
  }
}

///|
/// Return the official Unicode 16.0.0 raw Line_Break class for a valid
/// codepoint. `Unknown` is returned only outside 0..0x10FFFF.
pub fn get_line_break_class(ch : Int32) -> LineBreakClass {
  if ch < 0 || ch > 0x10FFFF {
    Unknown
  } else {
    line_break_class_from_code(raw_line_break_code(ch))
  }
}

///|
fn line_break_is_em(cls : LineBreakClass) -> Bool {
  cls is EModifier
}

///|
fn line_break_is_hard(cls : LineBreakClass) -> Bool {
  cls is BK || cls is CR || cls is LF || cls is NL
}

///|
fn line_break_is_attachment_excluded(cls : LineBreakClass) -> Bool {
  cls is BK || cls is CR || cls is LF || cls is NL || cls is SP || cls is ZW
}

///|
fn line_break_resolve_lb1(
  raw_class : LineBreakClass,
  cp : Int32,
) -> LineBreakClass {
  match raw_class {
    AI => AL
    SG => AL
    XX => AL
    CJ => NS
    SA => if is_general_category_mn_or_mc(cp) { CM } else { AL }
    _ => raw_class
  }
}

///|
priv struct LineBreakUnit {
  start : Int32
  cp : Int32
  cls : LineBreakClass
  source_cls : LineBreakClass
  last_raw : LineBreakClass
  remapped_to_al : Bool
}

///|
fn line_break_is_dotted_circle(unit : LineBreakUnit) -> Bool {
  !unit.remapped_to_al && unit.cp == 0x25CC
}

///|
fn line_break_is_aksara_start(unit : LineBreakUnit) -> Bool {
  unit.cls is AK || unit.cls is AS || line_break_is_dotted_circle(unit)
}

///|
fn line_break_is_aksara_or_circle(unit : LineBreakUnit) -> Bool {
  unit.cls is AK || line_break_is_dotted_circle(unit)
}

///|
fn line_break_is_east_asian(unit : LineBreakUnit) -> Bool {
  !unit.remapped_to_al && is_east_asian_fwh(unit.cp)
}

///|
fn line_break_is_pi_quote(unit : LineBreakUnit) -> Bool {
  unit.cls is QU && !unit.remapped_to_al && is_general_category_pi(unit.cp)
}

///|
fn line_break_is_pf_quote(unit : LineBreakUnit) -> Bool {
  unit.cls is QU && !unit.remapped_to_al && is_general_category_pf(unit.cp)
}

///|
fn line_break_next_char_index(text : String, index : Int32) -> Int32 {
  let mut cursor = index + 1
  let length = text.length()
  while cursor < length {
    match text.get_char(cursor) {
      Some(_) => return cursor
      None => cursor = cursor + 1
    }
  }
  length
}

///|
fn line_break_units(text : String) -> Array[LineBreakUnit] {
  let units : Array[LineBreakUnit] = []
  let length = text.length()
  let mut cursor = 0

  while cursor < length {
    match text.get_char(cursor) {
      Some(ch) => {
        let cp = ch.to_int()
        let raw = line_break_class_from_code(raw_line_break_code(cp))
        let resolved = line_break_resolve_lb1(raw, cp)
        let is_mark = resolved is CM || resolved is ZWJ
        if is_mark && units.length() > 0 {
          let last_index = units.length() - 1
          let last = units[last_index]
          if !line_break_is_attachment_excluded(last.source_cls) {
            units[last_index] = {
              start: last.start,
              cp: last.cp,
              cls: last.cls,
              source_cls: last.source_cls,
              last_raw: resolved,
              remapped_to_al: last.remapped_to_al,
            }
            cursor = line_break_next_char_index(text, cursor)
            continue
          }
        }
        units.push({
          start: cursor,
          cp,
          cls: resolved,
          source_cls: resolved,
          last_raw: resolved,
          remapped_to_al: false,
        })
        cursor = line_break_next_char_index(text, cursor)
      }
      None => cursor = cursor + 1
    }
  }

  // LB10: remaining CM/ZWJ units behave as U+0041 (AL, Lu, Na, not ExtPict).
  let mut index = 0
  while index < units.length() {
    let unit = units[index]
    if unit.source_cls is CM || unit.source_cls is ZWJ {
      units[index] = {
        start: unit.start,
        cp: unit.cp,
        cls: AL,
        source_cls: unit.source_cls,
        last_raw: unit.last_raw,
        remapped_to_al: true,
      }
    }
    index = index + 1
  }
  units
}

///|
fn line_break_scan_left_without_spaces(
  units : Array[LineBreakUnit],
  start : Int32,
) -> Int32 {
  let mut index = start
  while index >= 0 && units[index].cls is SP {
    index = index - 1
  }
  index
}

///|
fn line_break_scan_left_without_sy_is(
  units : Array[LineBreakUnit],
  start : Int32,
) -> Int32 {
  let mut index = start
  while index >= 0 && (units[index].cls is SY || units[index].cls is IS) {
    index = index - 1
  }
  index
}

///|
fn line_break_unit_is_letter(cls : LineBreakClass) -> Bool {
  cls is AL || cls is HL
}

///|
fn line_break_is_hangul_set(cls : LineBreakClass) -> Bool {
  cls is JL || cls is JV || cls is JT || cls is H2 || cls is H3
}

///|
fn line_break_is_opportunity_at(
  units : Array[LineBreakUnit],
  right_index : Int32,
) -> Bool {
  let left_index = right_index - 1
  let left = units[left_index]
  let right = units[right_index]
  let count = units.length()

  // LB4/LB5 mandatory breaks after hard line breaks.
  if left.cls is BK {
    return true
  }
  if left.cls is CR {
    return !(right.cls is LF)
  }
  if left.cls is LF || left.cls is NL {
    return true
  }

  // LB6: no break before hard line breaks.
  if line_break_is_hard(right.cls) {
    return false
  }

  // LB7: no break before spaces or ZW.
  if right.cls is SP || right.cls is ZW {
    return false
  }

  // LB8: break after ZW, even after intervening spaces.
  let after_spaces = line_break_scan_left_without_spaces(units, left_index)
  if after_spaces >= 0 && units[after_spaces].cls is ZW {
    return true
  }

  // LB8a: no break after a raw ZWJ.
  if left.last_raw is ZWJ {
    return false
  }

  // LB11: word joiner on either side.
  if left.cls is WJ || right.cls is WJ {
    return false
  }

  // LB12: no break after GL.
  if left.cls is GL {
    return false
  }

  // LB12a: no break before GL except after SP/BA/HY.
  if right.cls is GL && !(left.cls is SP || left.cls is BA || left.cls is HY) {
    return false
  }

  // LB13: no break before closing punctuation, exclamation, or SY.
  if right.cls is CL || right.cls is CP || right.cls is EX || right.cls is SY {
    return false
  }

  // LB14: no break after OP, even after spaces.
  let after_op_spaces = line_break_scan_left_without_spaces(units, left_index)
  if after_op_spaces >= 0 && units[after_op_spaces].cls is OP {
    return false
  }

  // LB15a: unresolved initial punctuation, even after spaces.
  let initial_quote_index = line_break_scan_left_without_spaces(
    units, left_index,
  )
  if initial_quote_index >= 0 &&
    line_break_is_pi_quote(units[initial_quote_index]) {
    let before_quote = initial_quote_index - 1
    let qualifies = before_quote < 0 ||
      units[before_quote].cls is BK ||
      units[before_quote].cls is CR ||
      units[before_quote].cls is LF ||
      units[before_quote].cls is NL ||
      units[before_quote].cls is OP ||
      units[before_quote].cls is QU ||
      units[before_quote].cls is GL ||
      units[before_quote].cls is SP ||
      units[before_quote].cls is ZW
    if qualifies {
      return false
    }
  }

  // LB15b: unresolved final punctuation at line end or before a prohibited
  // break.
  if line_break_is_pf_quote(right) {
    let after_quote = right_index + 1
    let qualifies = after_quote >= count ||
      units[after_quote].cls is SP ||
      units[after_quote].cls is GL ||
      units[after_quote].cls is WJ ||
      units[after_quote].cls is CL ||
      units[after_quote].cls is QU ||
      units[after_quote].cls is CP ||
      units[after_quote].cls is EX ||
      units[after_quote].cls is IS ||
      units[after_quote].cls is SY ||
      line_break_is_hard(units[after_quote].cls) ||
      units[after_quote].cls is ZW
    if qualifies {
      return false
    }
  }

  // LB15c: break before a decimal mark following a space when NU follows.
  if left.cls is SP &&
    right.cls is IS &&
    right_index + 1 < count &&
    units[right_index + 1].cls is NU {
    return true
  }

  // LB15d: otherwise no break before IS.
  if right.cls is IS {
    return false
  }

  // LB16: no break between closing punctuation and NS after spaces.
  if right.cls is NS {
    let closing = line_break_scan_left_without_spaces(units, left_index)
    if closing >= 0 && (units[closing].cls is CL || units[closing].cls is CP) {
      return false
    }
  }

  // LB17: no break within a pair of B2, even after spaces.
  if right.cls is B2 {
    let prior_b2 = line_break_scan_left_without_spaces(units, left_index)
    if prior_b2 >= 0 && units[prior_b2].cls is B2 {
      return false
    }
  }

  // LB18: break after spaces.
  if left.cls is SP {
    return true
  }

  // LB19: unresolved quotation restrictions.
  if right.cls is QU && !line_break_is_pi_quote(right) {
    return false
  }
  if left.cls is QU && !line_break_is_pf_quote(left) {
    return false
  }

  // LB19a: unresolved quotation marks surrounded by non-East-Asian chars or
  // text boundaries prohibit breaks on the adjacent side.
  if right.cls is QU &&
    (
      !line_break_is_east_asian(left) ||
      right_index + 1 >= count ||
      !line_break_is_east_asian(units[right_index + 1])
    ) {
    return false
  }
  if left.cls is QU &&
    (
      !line_break_is_east_asian(right) ||
      left_index == 0 ||
      !line_break_is_east_asian(units[left_index - 1])
    ) {
    return false
  }

  // LB20: break before and after unresolved CB.
  if left.cls is CB || right.cls is CB {
    return true
  }

  // LB20a: no break after a word-initial hyphen before AL.
  if right.cls is AL &&
    (left.cls is HY || (!left.remapped_to_al && left.cp == 0x2010)) {
    let before_hyphen = left_index - 1
    let qualifies = before_hyphen < 0 ||
      units[before_hyphen].cls is BK ||
      units[before_hyphen].cls is CR ||
      units[before_hyphen].cls is LF ||
      units[before_hyphen].cls is NL ||
      units[before_hyphen].cls is SP ||
      units[before_hyphen].cls is ZW ||
      units[before_hyphen].cls is CB ||
      units[before_hyphen].cls is GL
    if qualifies {
      return false
    }
  }

  // LB21: no break before BA/HY/NS, or after BB.
  if right.cls is BA || right.cls is HY || right.cls is NS || left.cls is BB {
    return false
  }

  // LB21a: Hebrew + hyphen/non-East-Asian BA + non-Hebrew.
  if (left.cls is HY || (left.cls is BA && !line_break_is_east_asian(left))) &&
    !(right.cls is HL) &&
    left_index > 0 &&
    units[left_index - 1].cls is HL {
    return false
  }

  // LB21b: no break between SY and HL.
  if left.cls is SY && right.cls is HL {
    return false
  }

  // LB22: no break before IN.
  if right.cls is IN {
    return false
  }

  // LB23: no break between digits and letters.
  if (line_break_unit_is_letter(left.cls) && right.cls is NU) ||
    (left.cls is NU && line_break_unit_is_letter(right.cls)) {
    return false
  }

  // LB23a: numeric prefix and ideographs / emoji.
  if (
      left.cls is PR &&
      (right.cls is ID || right.cls is EB || line_break_is_em(right.cls))
    ) ||
    (
      (left.cls is ID || left.cls is EB || line_break_is_em(left.cls)) &&
      right.cls is PO
    ) {
    return false
  }

  // LB24: numeric prefix/postfix and letters.
  if (
      (left.cls is PR || left.cls is PO) && line_break_unit_is_letter(right.cls)
    ) ||
    (
      line_break_unit_is_letter(left.cls) &&
      (right.cls is PR || right.cls is PO)
    ) {
    return false
  }

  // LB25: complex numbered sequences.
  if right.cls is PO || right.cls is PR {
    if left.cls is CL || left.cls is CP {
      let before_closing = line_break_scan_left_without_sy_is(
        units,
        left_index - 1,
      )
      if before_closing >= 0 && units[before_closing].cls is NU {
        return false
      }
    } else {
      let before_chain = line_break_scan_left_without_sy_is(units, left_index)
      if before_chain >= 0 && units[before_chain].cls is NU {
        return false
      }
    }
  }
  if (left.cls is PO || left.cls is PR) && right.cls is NU {
    return false
  }
  if (left.cls is PO || left.cls is PR) && right.cls is OP {
    if right_index + 1 < count && units[right_index + 1].cls is NU {
      return false
    }
    if right_index + 2 < count &&
      units[right_index + 1].cls is IS &&
      units[right_index + 2].cls is NU {
      return false
    }
  }
  if (left.cls is HY || left.cls is IS) && right.cls is NU {
    return false
  }
  if right.cls is NU {
    let before_number = line_break_scan_left_without_sy_is(units, left_index)
    if before_number >= 0 && units[before_number].cls is NU {
      return false
    }
  }

  // LB26/LB27: Korean syllable blocks.
  if left.cls is JL &&
    (right.cls is JL || right.cls is JV || right.cls is H2 || right.cls is H3) {
    return false
  }
  if (left.cls is JV || left.cls is H2) && (right.cls is JV || right.cls is JT) {
    return false
  }
  if (left.cls is JT || left.cls is H3) && right.cls is JT {
    return false
  }
  if line_break_is_hangul_set(left.cls) && right.cls is PO {
    return false
  }
  if left.cls is PR && line_break_is_hangul_set(right.cls) {
    return false
  }

  // LB28: no break between alphabetics.
  if line_break_unit_is_letter(left.cls) && line_break_unit_is_letter(right.cls) {
    return false
  }

  // LB28a: Brahmic orthographic syllables.
  if left.cls is AP && line_break_is_aksara_start(right) {
    return false
  }
  if line_break_is_aksara_start(left) && (right.cls is VF || right.cls is VI) {
    return false
  }
  if left.cls is VI &&
    line_break_is_aksara_or_circle(right) &&
    left_index > 0 &&
    line_break_is_aksara_start(units[left_index - 1]) {
    return false
  }
  if line_break_is_aksara_start(left) &&
    line_break_is_aksara_start(right) &&
    right_index + 1 < count &&
    units[right_index + 1].cls is VF {
    return false
  }

  // LB29: no break between IS and letters.
  if left.cls is IS && line_break_unit_is_letter(right.cls) {
    return false
  }

  // LB30: East Asian width-sensitive parentheses.
  if (line_break_unit_is_letter(left.cls) || left.cls is NU) &&
    right.cls is OP &&
    !line_break_is_east_asian(right) {
    return false
  }
  if left.cls is CP &&
    !line_break_is_east_asian(left) &&
    (line_break_unit_is_letter(right.cls) || right.cls is NU) {
    return false
  }

  // LB30a: regional indicator parity.
  if left.cls is RI && right.cls is RI {
    let mut index = left_index
    let mut count_ri = 0
    while index >= 0 && units[index].cls is RI {
      count_ri = count_ri + 1
      index = index - 1
    }
    if count_ri % 2 == 1 {
      return false
    }
  }

  // LB30b: emoji base or unassigned extended pictographic before EM.
  if line_break_is_em(right.cls) &&
    (
      left.cls is EB ||
      (!left.remapped_to_al && is_extended_pictographic_unassigned(left.cp))
    ) {
    return false
  }

  // LB31: break everywhere else.
  true
}

///|
/// Return the UTF-16 offsets of UAX #14 break opportunities in `text`.
///
/// The start-of-text boundary is never returned (LB2); the end-of-text offset is
/// always returned (LB3). Combining marks and ZWJ follow their base per LB9 and
/// standalone marks behave as AL per LB10, so offsets only fall between
/// effective LB units.
pub fn line_break_opportunities(text : String) -> Array[Int32] {
  let units = line_break_units(text)
  let opportunities : Array[Int32] = []
  if units.length() == 0 {
    opportunities.push(text.length())
    return opportunities
  }
  let mut index = 1
  while index < units.length() {
    if line_break_is_opportunity_at(units, index) {
      opportunities.push(units[index].start)
    }
    index = index + 1
  }
  opportunities.push(text.length())
  opportunities
}

///|
/// Legacy pairwise compatibility helper. This is not the full UAX #14 stateful
/// scanner; use `line_break_opportunities` for conformance behavior.
pub fn is_line_break_allowed(
  prev_class : LineBreakClass,
  curr_class : LineBreakClass,
) -> Bool {
  // Simplified UAX #14 rules kept for source-level compatibility.
  match (prev_class, curr_class) {
    // Always break after mandatory breaks
    (BK, _) => true
    (CR, LF) => false
    (CR, _) => true
    (LF, _) => true

    // Keep glue, word joiner, combining marks, and ZWJ sequences intact.
    (_, GL) => false
    (GL, _) => false
    (_, WJ) => false
    (WJ, _) => false
    (_, CM) => false
    (_, ZWJ) => false
    (ZWJ, _) => false
    (_, EModifier) => false

    // Keep regional-indicator flag pairs together.
    (RI, RI) => false

    // Break after spaces
    (SP, _) => true

    // Don't break before closing punctuation
    (_, CL) => false
    (_, CP) => false

    // Don't break after opening punctuation
    (OP, _) => false

    // Break between ideographic characters
    (ID, ID) => true
    (ID, _) => true
    (_, ID) => true

    // Keep Hangul jamo/syllable clusters together.
    (JL, JL) => false
    (JL, JV) => false
    (JL, H2) => false
    (JL, H3) => false
    (JV, JV) => false
    (JV, JT) => false
    (H2, JV) => false
    (H2, JT) => false
    (JT, JT) => false
    (H3, JT) => false

    // Break before classes that explicitly prefer a preceding break.
    (_, BB) => true

    // Don't break within numbers
    (NU, NU) => false
    (NU, IS) => false
    (IS, NU) => false

    // Don't break between alphabetic characters
    (AL, AL) => false
    (AL, NU) => false
    (NU, AL) => false

    // Break after hyphens
    (HY, _) => true
    (BA, _) => true

    // Default: allow break
    _ => true
  }
}
