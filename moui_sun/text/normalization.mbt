///|
const NORMALIZATION_SBASE : Int32 = 0xAC00

///|
const NORMALIZATION_LBASE : Int32 = 0x1100

///|
const NORMALIZATION_VBASE : Int32 = 0x1161

///|
const NORMALIZATION_TBASE : Int32 = 0x11A7

///|
const NORMALIZATION_LCOUNT : Int32 = 19

///|
const NORMALIZATION_VCOUNT : Int32 = 21

///|
const NORMALIZATION_TCOUNT : Int32 = 28

///|
const NORMALIZATION_NCOUNT : Int32 = 588

///|
const NORMALIZATION_SCOUNT : Int32 = 11172

///|
fn normalization_is_surrogate(cp : Int32) -> Bool {
  cp >= 0xD800 && cp <= 0xDFFF
}

///|
fn normalization_decode_scalars(text : String) -> Array[Int32] {
  let units = text.to_array()
  let scalars : Array[Int32] = []
  let mut index = 0
  while index < units.length() {
    let unit = units[index].to_int()
    if unit >= 0xD800 && unit <= 0xDBFF && index + 1 < units.length() {
      let next = units[index + 1].to_int()
      if next >= 0xDC00 && next <= 0xDFFF {
        scalars.push(0x10000 + ((unit - 0xD800) << 10) + (next - 0xDC00))
        index = index + 2
      } else {
        scalars.push(unit)
        index = index + 1
      }
    } else {
      scalars.push(unit)
      index = index + 1
    }
  }
  scalars
}

///|
fn normalization_encode_scalars(scalars : Array[Int32]) -> String {
  let builder = StringBuilder()
  for scalar in scalars {
    builder.write_char(scalar.unsafe_to_char())
  }
  builder.to_string()
}

///|
fn normalization_combining_class(cp : Int32) -> Int32 {
  let mut low = 0
  let mut high = normalization_ccc.length() - 1
  while low <= high {
    let mid = (low + high) >> 1
    let (key, value) = normalization_ccc[mid]
    if cp < key {
      high = mid - 1
    } else if cp > key {
      low = mid + 1
    } else {
      return value
    }
  }
  0
}

///|
fn normalization_canonical_decomposition(cp : Int32) -> Array[Int32]? {
  let mut low = 0
  let mut high = normalization_canonical_decompositions.length() - 1
  while low <= high {
    let mid = (low + high) >> 1
    let (key, sequence) = normalization_canonical_decompositions[mid]
    if cp < key {
      high = mid - 1
    } else if cp > key {
      low = mid + 1
    } else {
      return Some(sequence)
    }
  }
  None
}

///|
fn normalization_compatibility_decomposition(cp : Int32) -> Array[Int32]? {
  let mut low = 0
  let mut high = normalization_compatibility_decompositions.length() - 1
  while low <= high {
    let mid = (low + high) >> 1
    let (key, _tag, sequence) = normalization_compatibility_decompositions[mid]
    if cp < key {
      high = mid - 1
    } else if cp > key {
      low = mid + 1
    } else {
      return Some(sequence)
    }
  }
  None
}

///|
fn normalization_decomposition_for(
  cp : Int32,
  compatibility : Bool,
) -> Array[Int32]? {
  if compatibility {
    match normalization_compatibility_decomposition(cp) {
      Some(sequence) => Some(sequence)
      None => normalization_canonical_decomposition(cp)
    }
  } else {
    normalization_canonical_decomposition(cp)
  }
}

///|
fn normalization_decompose_scalar(
  cp : Int32,
  compatibility : Bool,
  result : Array[Int32],
) -> Unit {
  if cp >= NORMALIZATION_SBASE &&
    cp <= NORMALIZATION_SBASE + NORMALIZATION_SCOUNT - 1 {
    let syllable_index = cp - NORMALIZATION_SBASE
    let l_index = syllable_index / NORMALIZATION_NCOUNT
    let v_index = syllable_index % NORMALIZATION_NCOUNT / NORMALIZATION_TCOUNT
    let t_index = syllable_index % NORMALIZATION_TCOUNT
    result.push(NORMALIZATION_LBASE + l_index)
    result.push(NORMALIZATION_VBASE + v_index)
    if t_index != 0 {
      result.push(NORMALIZATION_TBASE + t_index)
    }
  } else if normalization_is_surrogate(cp) {
    result.push(cp)
  } else {
    match normalization_decomposition_for(cp, compatibility) {
      Some(sequence) =>
        for item in sequence {
          normalization_decompose_scalar(item, compatibility, result)
        }
      None => result.push(cp)
    }
  }
}

///|
fn normalization_canonical_order(scalars : Array[Int32]) -> Unit {
  let mut index = 1
  while index < scalars.length() {
    let scalar = scalars[index]
    let scalar_ccc = normalization_combining_class(scalar)
    if scalar_ccc != 0 {
      let mut cursor = index
      while cursor > 0 &&
            normalization_combining_class(scalars[cursor - 1]) > scalar_ccc {
        scalars[cursor] = scalars[cursor - 1]
        cursor = cursor - 1
      }
      scalars[cursor] = scalar
    }
    index = index + 1
  }
}

///|
fn normalization_hangul_composite(starter : Int32, candidate : Int32) -> Int32? {
  if starter >= NORMALIZATION_LBASE &&
    starter <= NORMALIZATION_LBASE + NORMALIZATION_LCOUNT - 1 &&
    candidate >= NORMALIZATION_VBASE &&
    candidate <= NORMALIZATION_VBASE + NORMALIZATION_VCOUNT - 1 {
    Some(
      NORMALIZATION_SBASE +
      (
        (starter - NORMALIZATION_LBASE) * NORMALIZATION_VCOUNT +
        (candidate - NORMALIZATION_VBASE)
      ) *
      NORMALIZATION_TCOUNT,
    )
  } else if starter >= NORMALIZATION_SBASE &&
    starter <= NORMALIZATION_SBASE + NORMALIZATION_SCOUNT - 1 &&
    (starter - NORMALIZATION_SBASE) % NORMALIZATION_TCOUNT == 0 &&
    candidate > NORMALIZATION_TBASE &&
    candidate <= NORMALIZATION_TBASE + NORMALIZATION_TCOUNT - 1 {
    Some(starter + (candidate - NORMALIZATION_TBASE))
  } else {
    None
  }
}

///|
fn normalization_is_composition_excluded(cp : Int32) -> Bool {
  let mut low = 0
  let mut high = normalization_composition_exclusion_ranges.length() - 1
  while low <= high {
    let mid = (low + high) >> 1
    let (start, end) = normalization_composition_exclusion_ranges[mid]
    if cp < start {
      high = mid - 1
    } else if cp > end {
      low = mid + 1
    } else {
      return true
    }
  }
  false
}

///|
fn normalization_primary_composite(
  starter : Int32,
  candidate : Int32,
) -> Int32? {
  match normalization_hangul_composite(starter, candidate) {
    Some(composite) => Some(composite)
    None => {
      let mut low = 0
      let mut high = normalization_compositions.length() - 1
      while low <= high {
        let mid = (low + high) >> 1
        let (first, second, composite) = normalization_compositions[mid]
        if starter < first || (starter == first && candidate < second) {
          high = mid - 1
        } else if starter > first || (starter == first && candidate > second) {
          low = mid + 1
        } else {
          if normalization_is_composition_excluded(composite) {
            return None
          }
          return Some(composite)
        }
      }
      None
    }
  }
}

///|
fn normalization_compose(scalars : Array[Int32]) -> Array[Int32] {
  let composed : Array[Int32] = []
  let mut has_starter = false
  let mut starter_index = 0
  let mut starter = 0
  let mut last_ccc = 0
  for scalar in scalars {
    let scalar_ccc = normalization_combining_class(scalar)
    let mut was_composed = false
    if has_starter {
      let allowed = if scalar_ccc == 0 {
        last_ccc == 0
      } else {
        last_ccc < scalar_ccc
      }
      if allowed {
        match normalization_primary_composite(starter, scalar) {
          Some(composite) => {
            composed[starter_index] = composite
            starter = composite
            was_composed = true
          }
          None => ()
        }
      }
    }
    if !was_composed {
      composed.push(scalar)
      if scalar_ccc == 0 {
        starter_index = composed.length() - 1
        starter = scalar
        has_starter = true
        last_ccc = 0
      } else if has_starter {
        last_ccc = scalar_ccc
      }
    }
  }
  composed
}

///|
fn normalization_with_form(
  text : String,
  compatibility : Bool,
  compose : Bool,
) -> String {
  let scalars = normalization_decode_scalars(text)
  let decomposed : Array[Int32] = []
  for scalar in scalars {
    normalization_decompose_scalar(scalar, compatibility, decomposed)
  }
  normalization_canonical_order(decomposed)
  let ordered = if compose {
    normalization_compose(decomposed)
  } else {
    decomposed
  }
  normalization_encode_scalars(ordered)
}

///|
/// Normalize text to Unicode NFC (Canonical Composition).
pub fn normalize_nfc(text : String) -> String {
  normalization_with_form(text, false, true)
}

///|
/// Normalize text to Unicode NFD (Canonical Decomposition).
pub fn normalize_nfd(text : String) -> String {
  normalization_with_form(text, false, false)
}

///|
/// Normalize text to Unicode NFKC (Compatibility Composition).
pub fn normalize_nfkc(text : String) -> String {
  normalization_with_form(text, true, true)
}

///|
/// Normalize text to Unicode NFKD (Compatibility Decomposition).
pub fn normalize_nfkd(text : String) -> String {
  normalization_with_form(text, true, false)
}
