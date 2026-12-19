///|
fn text_v3_add_case(
  cases : Array[TextV3Case],
  id : String,
  category : String,
  input : String,
  expected_invariant : String,
  observed : String,
  passed : Bool,
) -> Unit {
  cases.push({ id, category, input, expected_invariant, observed, passed, })
}

///|
fn text_v3_int_list(values : Array[Int32]) -> String {
  let builder = StringBuilder(capacity=64)
  builder.write_string("[")
  for index in 0..<values.length() {
    if index > 0 {
      builder.write_string(",")
    }
    builder.write_string(values[index].to_string())
  }
  builder.write_string("]")
  builder.to_string()
}

///|
fn text_v3_bool_list(values : Array[Bool]) -> String {
  let builder = StringBuilder(capacity=64)
  builder.write_string("[")
  for index in 0..<values.length() {
    if index > 0 {
      builder.write_string(",")
    }
    builder.write_string(if values[index] { "true" } else { "false" })
  }
  builder.write_string("]")
  builder.to_string()
}

///|
fn text_v3_levels(text : String, plan : @sun_text.BidiPlan) -> Array[Int32] {
  let values = []
  for index in 0..<text.to_array().length() {
    values.push(plan.get_level_for_source(index))
  }
  values
}

///|
fn text_v3_directions(text : String, plan : @sun_text.BidiPlan) -> Array[Int32] {
  let values = []
  for index in 0..<text.to_array().length() {
    if plan.get_resolved_direction_for_source(index) ==
      @sun_text.TextDirection::right_to_left() {
      values.push(1)
    } else {
      values.push(0)
    }
  }
  values
}

///|
fn text_v3_mirrored(text : String, plan : @sun_text.BidiPlan) -> Array[Bool] {
  let values = []
  for index in 0..<text.to_array().length() {
    values.push(plan.get_mirrored_for_source(index))
  }
  values
}

///|
fn text_v3_removed(text : String, plan : @sun_text.BidiPlan) -> Array[Bool] {
  let values = []
  for index in 0..<text.to_array().length() {
    let mut removed = false
    for cluster in plan.get_logical_clusters() {
      if index >= cluster.get_source_start() && index < cluster.get_source_end() {
        removed = cluster.get_removed()
        break
      }
    }
    values.push(removed)
  }
  values
}

///|
fn text_v3_add_nested_embedding_cases(cases : Array[TextV3Case]) -> Unit {
  let text = "A\u{202B}\u{05D0}\u{202A}BC\u{202C}\u{05D1}\u{202C}E"
  let expected_levels : Array[Int32] = [0, 0, 1, 1, 2, 2, 1, 1, 0, 0]
  let expected_directions : Array[Int32] = [0, 0, 1, 1, 0, 0, 1, 1, 0, 0]
  let expected_removed : Array[Bool] = [
    false, true, false, true, false, false, true, false, true, false,
  ]
  let plan = @sun_text.plan_bidi_runs(text)
  let levels = text_v3_levels(text, plan)
  let directions = text_v3_directions(text, plan)
  let removed = text_v3_removed(text, plan)
  let visual = @sun_text.bidi_visual_text(text, plan)
  let expected_visual = "A\u{05D1}BC\u{05D0}E"
  let ok = text_v3_int_arrays_equal(levels, expected_levels) &&
    text_v3_int_arrays_equal(directions, expected_directions) &&
    text_v3_bool_list(removed) == text_v3_bool_list(expected_removed) &&
    visual == expected_visual
  text_v3_add_case(
    cases,
    "uba.nested.embeddings",
    "bidi",
    text,
    "LRE/RLE/PDF nesting exposes levels 0,1,2, removes controls, and reorders by levels",
    "levels=" +
    text_v3_int_list(levels) +
    " directions=" +
    text_v3_int_list(directions) +
    " removed=" +
    text_v3_bool_list(removed) +
    " visual=" +
    visual,
    ok,
  )

  let lro_text = "A\u{202D}\u{05D0}\u{05D1}\u{05D2}\u{202C}B"
  let lro_levels : Array[Int32] = [0, 0, 2, 2, 2, 0, 0]
  let lro_directions : Array[Int32] = [0, 0, 0, 0, 0, 0, 0]
  let lro_plan = @sun_text.plan_bidi_runs(lro_text)
  let lro_observed_levels = text_v3_levels(lro_text, lro_plan)
  let lro_observed_directions = text_v3_directions(lro_text, lro_plan)
  let lro_visual = @sun_text.bidi_visual_text(lro_text, lro_plan)
  let lro_ok = text_v3_int_arrays_equal(lro_observed_levels, lro_levels) &&
    text_v3_int_arrays_equal(lro_observed_directions, lro_directions) &&
    lro_visual == "A\u{05D0}\u{05D1}\u{05D2}B"
  text_v3_add_case(
    cases,
    "uba.override.lro",
    "bidi",
    lro_text,
    "LRO forces odd-base Hebrew to level 2 and resolved LTR while keeping visual logical order",
    "levels=" +
    text_v3_int_list(lro_observed_levels) +
    " directions=" +
    text_v3_int_list(lro_observed_directions) +
    " visual=" +
    lro_visual,
    lro_ok,
  )

  let rlo_text = "A\u{202E}BCD\u{202C}E"
  let rlo_levels : Array[Int32] = [0, 0, 1, 1, 1, 0, 0]
  let rlo_directions : Array[Int32] = [0, 0, 1, 1, 1, 0, 0]
  let rlo_plan = @sun_text.plan_bidi_runs(rlo_text)
  let rlo_observed_levels = text_v3_levels(rlo_text, rlo_plan)
  let rlo_observed_directions = text_v3_directions(rlo_text, rlo_plan)
  let rlo_visual = @sun_text.bidi_visual_text(rlo_text, rlo_plan)
  let rlo_ok = text_v3_int_arrays_equal(rlo_observed_levels, rlo_levels) &&
    text_v3_int_arrays_equal(rlo_observed_directions, rlo_directions) &&
    rlo_visual == "ADCBE"
  text_v3_add_case(
    cases,
    "uba.override.rlo",
    "bidi",
    rlo_text,
    "RLO forces Latin to level 1 and resolved RTL and visually reverses the override run",
    "levels=" +
    text_v3_int_list(rlo_observed_levels) +
    " directions=" +
    text_v3_int_list(rlo_observed_directions) +
    " visual=" +
    rlo_visual,
    rlo_ok,
  )
}

///|
fn text_v3_add_isolate_cases(cases : Array[TextV3Case]) -> Unit {
  let rli_text = "A\u{2067}\u{0627}\u{0645}\u{2069}B"
  let rli_levels : Array[Int32] = [0, 0, 1, 1, 0, 0]
  let rli_directions : Array[Int32] = [0, 0, 1, 1, 0, 0]
  let rli_plan = @sun_text.plan_bidi_runs(rli_text)
  let rli_observed_levels = text_v3_levels(rli_text, rli_plan)
  let rli_observed_directions = text_v3_directions(rli_text, rli_plan)
  let rli_visual = @sun_text.bidi_visual_text(rli_text, rli_plan)
  let rli_ok = text_v3_int_arrays_equal(rli_observed_levels, rli_levels) &&
    text_v3_int_arrays_equal(rli_observed_directions, rli_directions) &&
    rli_visual == "A\u{0645}\u{0627}B"
  text_v3_add_case(
    cases,
    "uba.isolate.rli",
    "bidi",
    rli_text,
    "RLI raises Arabic to odd level 1, removes controls, and reverses Arabic visual order",
    "levels=" +
    text_v3_int_list(rli_observed_levels) +
    " directions=" +
    text_v3_int_list(rli_observed_directions) +
    " visual=" +
    rli_visual,
    rli_ok,
  )

  let nested_text = "A\u{2067}\u{0627}\u{2066}BC\u{2069}\u{0645}\u{2069}D"
  let nested_levels : Array[Int32] = [0, 0, 1, 1, 2, 2, 1, 1, 0, 0]
  let nested_directions : Array[Int32] = [0, 0, 1, 1, 0, 0, 1, 1, 0, 0]
  let nested_plan = @sun_text.plan_bidi_runs(nested_text)
  let nested_observed_levels = text_v3_levels(nested_text, nested_plan)
  let nested_observed_directions = text_v3_directions(nested_text, nested_plan)
  let nested_visual = @sun_text.bidi_visual_text(nested_text, nested_plan)
  let nested_ok = text_v3_int_arrays_equal(
      nested_observed_levels, nested_levels,
    ) &&
    text_v3_int_arrays_equal(nested_observed_directions, nested_directions) &&
    nested_visual == "A\u{0645}BC\u{0627}D"
  text_v3_add_case(
    cases,
    "uba.isolate.nested",
    "bidi",
    nested_text,
    "nested RLI/LRI isolates compute levels 1 and 2 and reorder each isolating sequence",
    "levels=" +
    text_v3_int_list(nested_observed_levels) +
    " directions=" +
    text_v3_int_list(nested_observed_directions) +
    " visual=" +
    nested_visual,
    nested_ok,
  )

  let fsi_ltr_text = "A\u{2068}BC\u{2069}D"
  let fsi_ltr_levels : Array[Int32] = [0, 0, 2, 2, 0, 0]
  let fsi_ltr_plan = @sun_text.plan_bidi_runs(fsi_ltr_text)
  let fsi_ltr_observed = text_v3_levels(fsi_ltr_text, fsi_ltr_plan)
  let fsi_ltr_visual = @sun_text.bidi_visual_text(fsi_ltr_text, fsi_ltr_plan)
  let fsi_ltr_ok = text_v3_int_arrays_equal(fsi_ltr_observed, fsi_ltr_levels) &&
    fsi_ltr_visual == "ABCD"
  text_v3_add_case(
    cases,
    "uba.fsi.ltr",
    "bidi",
    fsi_ltr_text,
    "FSI scans an LTR isolate and assigns even level 2",
    "levels=" + text_v3_int_list(fsi_ltr_observed) + " visual=" + fsi_ltr_visual,
    fsi_ltr_ok,
  )

  let fsi_rtl_text = "A\u{2068}\u{05D0}\u{05D1}\u{05D2}\u{2069}B"
  let fsi_rtl_levels : Array[Int32] = [0, 0, 1, 1, 1, 0, 0]
  let fsi_rtl_directions : Array[Int32] = [0, 0, 1, 1, 1, 0, 0]
  let fsi_rtl_plan = @sun_text.plan_bidi_runs(fsi_rtl_text)
  let fsi_rtl_observed = text_v3_levels(fsi_rtl_text, fsi_rtl_plan)
  let fsi_rtl_observed_directions = text_v3_directions(
    fsi_rtl_text, fsi_rtl_plan,
  )
  let fsi_rtl_visual = @sun_text.bidi_visual_text(fsi_rtl_text, fsi_rtl_plan)
  let fsi_rtl_ok = text_v3_int_arrays_equal(fsi_rtl_observed, fsi_rtl_levels) &&
    text_v3_int_arrays_equal(fsi_rtl_observed_directions, fsi_rtl_directions) &&
    fsi_rtl_visual == "A\u{05D2}\u{05D1}\u{05D0}B"
  text_v3_add_case(
    cases,
    "uba.fsi.rtl",
    "bidi",
    fsi_rtl_text,
    "FSI scans Hebrew strong text, assigns odd level 1, and reverses Hebrew visual order",
    "levels=" +
    text_v3_int_list(fsi_rtl_observed) +
    " directions=" +
    text_v3_int_list(fsi_rtl_observed_directions) +
    " visual=" +
    fsi_rtl_visual,
    fsi_rtl_ok,
  )

  let lri_rtl_text = "A\u{2066}\u{05D0}\u{2069}B"
  let lri_rtl_levels : Array[Int32] = [0, 0, 3, 0, 0]
  let lri_rtl_plan = @sun_text.plan_bidi_runs(lri_rtl_text)
  let lri_rtl_observed = text_v3_levels(lri_rtl_text, lri_rtl_plan)
  let lri_rtl_visual = @sun_text.bidi_visual_text(lri_rtl_text, lri_rtl_plan)
  let lri_rtl_ok = text_v3_int_arrays_equal(lri_rtl_observed, lri_rtl_levels) &&
    lri_rtl_plan.get_resolved_direction_for_source(2) ==
    @sun_text.TextDirection::right_to_left() &&
    lri_rtl_visual == "A\u{05D0}B"
  text_v3_add_case(
    cases,
    "uba.lri.rtl_content",
    "bidi",
    lri_rtl_text,
    "LRI keeps Hebrew resolved RTL and implicit I1 raises it from level 2 to level 3",
    "levels=" + text_v3_int_list(lri_rtl_observed) + " visual=" + lri_rtl_visual,
    lri_rtl_ok,
  )
}

///|
fn text_v3_add_reorder_case(cases : Array[TextV3Case]) -> Unit {
  let text = "\u{05D0}\u{05D1}ABC\u{05D2}\u{05D3}123\u{05D4}\u{05D5}"
  let expected_levels : Array[Int32] = [1, 1, 2, 2, 2, 1, 1, 2, 2, 2, 1, 1]
  let expected_directions : Array[Int32] = [1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 1]
  let expected_visual = "\u{05D5}\u{05D4}123\u{05D3}\u{05D2}ABC\u{05D1}\u{05D0}"
  let plan = @sun_text.plan_bidi_runs(text)
  let levels = text_v3_levels(text, plan)
  let directions = text_v3_directions(text, plan)
  let visual = @sun_text.bidi_visual_text(text, plan)
  let ok = text_v3_int_arrays_equal(levels, expected_levels) &&
    text_v3_int_arrays_equal(directions, expected_directions) &&
    plan.visual_order_differs() &&
    visual == expected_visual
  text_v3_add_case(
    cases,
    "uba.reorder.level_sample",
    "bidi",
    text,
    "RTL base assigns odd/even levels 1 and 2, reorders five level blocks, and keeps grapheme clusters atomic",
    "levels=" +
    text_v3_int_list(levels) +
    " directions=" +
    text_v3_int_list(directions) +
    " differs=" +
    (if plan.visual_order_differs() { "true" } else { "false" }) +
    " visual=" +
    visual,
    ok,
  )
}

///|
fn text_v3_add_bracket_cases(cases : Array[TextV3Case]) -> Unit {
  let brackets = @sun_text.bidi_bracket_entries()
  let mirrors = @sun_text.bidi_mirror_entries()
  let mut bracket_sorted = true
  let mut previous_bracket = -1
  let mut bracket_pairs_mapped = true
  for entry in brackets {
    let (codepoint, paired, _) = entry
    if codepoint <= previous_bracket {
      bracket_sorted = false
    }
    previous_bracket = codepoint
    if @sun_text.bidi_mirror_codepoint(codepoint) != paired {
      bracket_pairs_mapped = false
    }
  }
  let mut mirror_sorted = true
  let mut previous_mirror = -1
  for entry in mirrors {
    let (codepoint, _) = entry
    if codepoint <= previous_mirror {
      mirror_sorted = false
    }
    previous_mirror = codepoint
  }
  let table_ok = brackets.length() == 130 &&
    mirrors.length() == 438 &&
    bracket_sorted &&
    mirror_sorted &&
    bracket_pairs_mapped
  text_v3_add_case(
    cases,
    "bidi.canonical.table",
    "bidi",
    "Unicode 16.0 canonical BidiBrackets and BidiMirroring",
    "130 sorted bracket entries all map through the 438-entry sorted canonical mirror table",
    "brackets=" +
    brackets.length().to_string() +
    " mirrors=" +
    mirrors.length().to_string() +
    " bracketSorted=" +
    (if bracket_sorted { "true" } else { "false" }) +
    " mirrorSorted=" +
    (if mirror_sorted { "true" } else { "false" }) +
    " pairedMirrored=" +
    (if bracket_pairs_mapped { "true" } else { "false" }),
    table_ok,
  )

  let ornate_text = "\u{05D0}\u{2045}\u{05D1}\u{2046}"
  let ornate_levels : Array[Int32] = [1, 1, 1, 1]
  let ornate_mirrors : Array[Bool] = [false, true, false, true]
  let ornate_plan = @sun_text.plan_bidi_runs(ornate_text)
  let ornate_observed_levels = text_v3_levels(ornate_text, ornate_plan)
  let ornate_observed_mirrors = text_v3_mirrored(ornate_text, ornate_plan)
  let ornate_visual = @sun_text.bidi_visual_text(ornate_text, ornate_plan)
  let ornate_ok = text_v3_int_arrays_equal(
      ornate_observed_levels, ornate_levels,
    ) &&
    text_v3_bool_list(ornate_observed_mirrors) ==
    text_v3_bool_list(ornate_mirrors) &&
    ornate_visual == "\u{2045}\u{05D1}\u{2046}\u{05D0}"
  text_v3_add_case(
    cases,
    "bidi.brackets.ornate",
    "bidi",
    ornate_text,
    "U+2045/U+2046 canonical pair mirrors in RTL visual text",
    "levels=" +
    text_v3_int_list(ornate_observed_levels) +
    " mirrored=" +
    text_v3_bool_list(ornate_observed_mirrors) +
    " visual=" +
    ornate_visual,
    ornate_ok,
  )

  let nested_text = "\u{05D0}\u{3008}\u{2045}\u{2329}\u{05D1}\u{232A}\u{2046}\u{3009}"
  let nested_levels : Array[Int32] = [1, 1, 1, 1, 1, 1, 1, 1]
  let nested_mirrors : Array[Bool] = [
    false, true, true, true, false, true, true, true,
  ]
  let nested_plan = @sun_text.plan_bidi_runs(nested_text)
  let nested_observed_levels = text_v3_levels(nested_text, nested_plan)
  let nested_observed_mirrors = text_v3_mirrored(nested_text, nested_plan)
  let nested_visual = @sun_text.bidi_visual_text(nested_text, nested_plan)
  let expected_nested_visual = "\u{3008}\u{2045}\u{2329}\u{05D1}\u{232A}\u{2046}\u{3009}\u{05D0}"
  let nested_ok = text_v3_int_arrays_equal(
      nested_observed_levels, nested_levels,
    ) &&
    text_v3_bool_list(nested_observed_mirrors) ==
    text_v3_bool_list(nested_mirrors) &&
    nested_visual == expected_nested_visual
  text_v3_add_case(
    cases,
    "bidi.brackets.nested_canonical",
    "bidi",
    nested_text,
    "nested CJK and ornate bracket pairs resolve N0 and each mirrors at odd level",
    "levels=" +
    text_v3_int_list(nested_observed_levels) +
    " mirrored=" +
    text_v3_bool_list(nested_observed_mirrors) +
    " visual=" +
    nested_visual,
    nested_ok,
  )

  let opposite_text = "\u{05D0}\u{2045}ABC\u{2046}\u{05D1}"
  let opposite_levels : Array[Int32] = [1, 1, 2, 2, 2, 1, 1]
  let opposite_directions : Array[Int32] = [1, 1, 0, 0, 0, 1, 1]
  let opposite_mirrors : Array[Bool] = [
    false, true, false, false, false, true, false,
  ]
  let opposite_plan = @sun_text.plan_bidi_runs(opposite_text)
  let opposite_observed_levels = text_v3_levels(opposite_text, opposite_plan)
  let opposite_observed_directions = text_v3_directions(
    opposite_text, opposite_plan,
  )
  let opposite_observed_mirrors = text_v3_mirrored(opposite_text, opposite_plan)
  let opposite_visual = @sun_text.bidi_visual_text(opposite_text, opposite_plan)
  let opposite_ok = text_v3_int_arrays_equal(
      opposite_observed_levels, opposite_levels,
    ) &&
    text_v3_int_arrays_equal(opposite_observed_directions, opposite_directions) &&
    text_v3_bool_list(opposite_observed_mirrors) ==
    text_v3_bool_list(opposite_mirrors) &&
    opposite_visual == "\u{05D1}\u{2045}ABC\u{2046}\u{05D0}"
  text_v3_add_case(
    cases,
    "bidi.brackets.opposite_direction",
    "bidi",
    opposite_text,
    "brackets around an opposite LTR run resolve to embedding RTL, mirror, and surround the LTR run visually",
    "levels=" +
    text_v3_int_list(opposite_observed_levels) +
    " directions=" +
    text_v3_int_list(opposite_observed_directions) +
    " mirrored=" +
    text_v3_bool_list(opposite_observed_mirrors) +
    " visual=" +
    opposite_visual,
    opposite_ok,
  )

  let isolate_text = "A\u{2067}\u{2045}\u{05D1}\u{2046}\u{2069}B"
  let isolate_levels : Array[Int32] = [0, 0, 1, 1, 1, 0, 0]
  let isolate_directions : Array[Int32] = [0, 0, 1, 1, 1, 0, 0]
  let isolate_mirrors : Array[Bool] = [
    false, false, true, false, true, false, false,
  ]
  let isolate_plan = @sun_text.plan_bidi_runs(isolate_text)
  let isolate_observed_levels = text_v3_levels(isolate_text, isolate_plan)
  let isolate_observed_directions = text_v3_directions(
    isolate_text, isolate_plan,
  )
  let isolate_observed_mirrors = text_v3_mirrored(isolate_text, isolate_plan)
  let isolate_visual = @sun_text.bidi_visual_text(isolate_text, isolate_plan)
  let isolate_ok = text_v3_int_arrays_equal(
      isolate_observed_levels, isolate_levels,
    ) &&
    text_v3_int_arrays_equal(isolate_observed_directions, isolate_directions) &&
    text_v3_bool_list(isolate_observed_mirrors) ==
    text_v3_bool_list(isolate_mirrors) &&
    isolate_visual == "A\u{2045}\u{05D1}\u{2046}B"
  text_v3_add_case(
    cases,
    "bidi.brackets.isolate",
    "bidi",
    isolate_text,
    "RLI-isolated ornate bracket pair resolves at level 1 and mirrors around Hebrew",
    "levels=" +
    text_v3_int_list(isolate_observed_levels) +
    " directions=" +
    text_v3_int_list(isolate_observed_directions) +
    " mirrored=" +
    text_v3_bool_list(isolate_observed_mirrors) +
    " visual=" +
    isolate_visual,
    isolate_ok,
  )

  let symbol_text = "\u{05D0}\u{2208}\u{05D1}"
  let symbol_plan = @sun_text.plan_bidi_runs(symbol_text)
  let symbol_levels = text_v3_levels(symbol_text, symbol_plan)
  let symbol_mirrors = text_v3_mirrored(symbol_text, symbol_plan)
  let symbol_visual = @sun_text.bidi_visual_text(symbol_text, symbol_plan)
  let symbol_ok = text_v3_int_arrays_equal(symbol_levels, [1, 1, 1]) &&
    text_v3_bool_list(symbol_mirrors) == text_v3_bool_list([false, true, false]) &&
    symbol_visual == "\u{05D1}\u{220B}\u{05D0}"
  text_v3_add_case(
    cases,
    "bidi.mirror.non_bracket_symbol",
    "bidi",
    symbol_text,
    "U+2208 maps to U+220B through full BidiMirroring at odd level",
    "levels=" +
    text_v3_int_list(symbol_levels) +
    " mirrored=" +
    text_v3_bool_list(symbol_mirrors) +
    " visual=" +
    symbol_visual,
    symbol_ok,
  )

  let ornate_exception = "\u{05D0}\u{FD3E}\u{05D1}\u{FD3F}"
  let exception_plan = @sun_text.plan_bidi_runs(ornate_exception)
  let exception_visual = @sun_text.bidi_visual_text(
    ornate_exception, exception_plan,
  )
  let exception_mirrors = text_v3_mirrored(ornate_exception, exception_plan)
  let exception_ok = exception_visual == "\u{FD3F}\u{05D1}\u{FD3E}\u{05D0}" &&
    text_v3_bool_list(exception_mirrors) ==
    text_v3_bool_list([false, false, false, false])
  text_v3_add_case(
    cases,
    "bidi.mirror.fd3e_exception",
    "bidi",
    ornate_exception,
    "canonical Unicode 16 data excludes U+FD3E/U+FD3F from bracket and mirror tables",
    "mirrored=" +
    text_v3_bool_list(exception_mirrors) +
    " visual=" +
    exception_visual,
    exception_ok,
  )
}

///|
pub fn run_text_v3_cases() -> Array[TextV3Case] raise {
  let cases = []
  text_v3_add_nested_embedding_cases(cases)
  text_v3_add_isolate_cases(cases)
  text_v3_add_reorder_case(cases)
  text_v3_add_bracket_cases(cases)
  text_v3_add_color_cases(cases)
  cases
}
