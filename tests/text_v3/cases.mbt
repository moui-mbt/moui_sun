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
fn text_v3_repeat_char(codepoint : Int32, count : Int32) -> String {
  let out = StringBuilder(capacity=count)
  for _ in 0..<count {
    out.write_char(codepoint.unsafe_to_char())
  }
  out.to_string()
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
  let rli_removed : Array[Bool] = [false, false, false, false, false, false]
  let rli_plan = @sun_text.plan_bidi_runs(rli_text)
  let rli_observed_levels = text_v3_levels(rli_text, rli_plan)
  let rli_observed_directions = text_v3_directions(rli_text, rli_plan)
  let rli_observed_removed = text_v3_removed(rli_text, rli_plan)
  let rli_visual = @sun_text.bidi_visual_text(rli_text, rli_plan)
  let rli_ok = text_v3_int_arrays_equal(rli_observed_levels, rli_levels) &&
    text_v3_int_arrays_equal(rli_observed_directions, rli_directions) &&
    text_v3_bool_list(rli_observed_removed) == text_v3_bool_list(rli_removed) &&
    rli_visual == "A\u{0645}\u{0627}B"
  text_v3_add_case(
    cases,
    "uba.isolate.rli",
    "bidi",
    rli_text,
    "RLI raises Arabic to odd level 1, retains isolate controls with numeric levels, and reverses Arabic visual order",
    "levels=" +
    text_v3_int_list(rli_observed_levels) +
    " directions=" +
    text_v3_int_list(rli_observed_directions) +
    " removed=" +
    text_v3_bool_list(rli_observed_removed) +
    " visual=" +
    rli_visual,
    rli_ok,
  )

  let nested_text = "A\u{2067}\u{0627}\u{2066}BC\u{2069}\u{0645}\u{2069}D"
  let nested_levels : Array[Int32] = [0, 0, 1, 1, 2, 2, 1, 1, 0, 0]
  let nested_directions : Array[Int32] = [0, 0, 1, 1, 0, 0, 1, 1, 0, 0]
  let nested_removed : Array[Bool] = [
    false, false, false, false, false, false, false, false, false, false,
  ]
  let nested_plan = @sun_text.plan_bidi_runs(nested_text)
  let nested_observed_levels = text_v3_levels(nested_text, nested_plan)
  let nested_observed_directions = text_v3_directions(nested_text, nested_plan)
  let nested_observed_removed = text_v3_removed(nested_text, nested_plan)
  let nested_visual = @sun_text.bidi_visual_text(nested_text, nested_plan)
  let nested_ok = text_v3_int_arrays_equal(
      nested_observed_levels, nested_levels,
    ) &&
    text_v3_int_arrays_equal(nested_observed_directions, nested_directions) &&
    text_v3_bool_list(nested_observed_removed) ==
    text_v3_bool_list(nested_removed) &&
    nested_visual == "A\u{0645}BC\u{0627}D"
  text_v3_add_case(
    cases,
    "uba.isolate.nested",
    "bidi",
    nested_text,
    "nested RLI/LRI isolates compute numeric levels 1 and 2, retain controls, and reorder each isolating sequence",
    "levels=" +
    text_v3_int_list(nested_observed_levels) +
    " directions=" +
    text_v3_int_list(nested_observed_directions) +
    " removed=" +
    text_v3_bool_list(nested_observed_removed) +
    " visual=" +
    nested_visual,
    nested_ok,
  )

  let fsi_ltr_text = "A\u{2068}BC\u{2069}D"
  let fsi_ltr_levels : Array[Int32] = [0, 0, 2, 2, 0, 0]
  let fsi_ltr_removed : Array[Bool] = [false, false, false, false, false, false]
  let fsi_ltr_plan = @sun_text.plan_bidi_runs(fsi_ltr_text)
  let fsi_ltr_observed = text_v3_levels(fsi_ltr_text, fsi_ltr_plan)
  let fsi_ltr_observed_removed = text_v3_removed(fsi_ltr_text, fsi_ltr_plan)
  let fsi_ltr_visual = @sun_text.bidi_visual_text(fsi_ltr_text, fsi_ltr_plan)
  let fsi_ltr_ok = text_v3_int_arrays_equal(fsi_ltr_observed, fsi_ltr_levels) &&
    text_v3_bool_list(fsi_ltr_observed_removed) ==
    text_v3_bool_list(fsi_ltr_removed) &&
    fsi_ltr_visual == "ABCD"
  text_v3_add_case(
    cases,
    "uba.fsi.ltr",
    "bidi",
    fsi_ltr_text,
    "FSI scans an LTR isolate, retains controls, and assigns even level 2",
    "levels=" +
    text_v3_int_list(fsi_ltr_observed) +
    " removed=" +
    text_v3_bool_list(fsi_ltr_observed_removed) +
    " visual=" +
    fsi_ltr_visual,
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
  let table_ok = brackets.length() == 128 &&
    mirrors.length() == 428 &&
    bracket_sorted &&
    mirror_sorted &&
    bracket_pairs_mapped
  text_v3_add_case(
    cases,
    "bidi.canonical.table",
    "bidi",
    "Unicode 16.0 canonical BidiBrackets and BidiMirroring",
    "128 sorted Unicode 16.0 bracket entries all map through the 428-entry sorted canonical mirror table",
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
fn text_v3_add_bd16_bracket_edge_cases(cases : Array[TextV3Case]) -> Unit {
  let expected_levels : Array[Int32] = [1, 2, 2, 2, 2, 1]
  let expected_directions : Array[Int32] = [1, 0, 0, 0, 0, 1]
  let expected_mirrors : Array[Bool] = [
    false, false, false, false, false, false,
  ]

  let open_2329_close_3009 = "\u{05D0}A\u{2329}B\u{3009}\u{05D1}"
  let plan_2329 = @sun_text.plan_bidi_runs(open_2329_close_3009)
  let levels_2329 = text_v3_levels(open_2329_close_3009, plan_2329)
  let directions_2329 = text_v3_directions(open_2329_close_3009, plan_2329)
  let mirrors_2329 = text_v3_mirrored(open_2329_close_3009, plan_2329)
  let visual_2329 = @sun_text.bidi_visual_text(open_2329_close_3009, plan_2329)
  let ok_2329 = text_v3_int_arrays_equal(levels_2329, expected_levels) &&
    text_v3_int_arrays_equal(directions_2329, expected_directions) &&
    text_v3_bool_list(mirrors_2329) == text_v3_bool_list(expected_mirrors) &&
    visual_2329 == "\u{05D1}A\u{2329}B\u{3009}\u{05D0}"
  text_v3_add_case(
    cases,
    "bidi.brackets.canonical_equiv_open_2329_close_3009",
    "bidi",
    open_2329_close_3009,
    "RTL N0 fixture pairs canonical-equivalent U+2329/U+3009; preceding L and inside L resolve both brackets to L, changing levels, mirroring, and visual order",
    "levels=" +
    text_v3_int_list(levels_2329) +
    " directions=" +
    text_v3_int_list(directions_2329) +
    " mirrored=" +
    text_v3_bool_list(mirrors_2329) +
    " visual=" +
    visual_2329,
    ok_2329,
  )

  let open_3008_close_232A = "\u{05D0}A\u{3008}B\u{232A}\u{05D1}"
  let plan_3008 = @sun_text.plan_bidi_runs(open_3008_close_232A)
  let levels_3008 = text_v3_levels(open_3008_close_232A, plan_3008)
  let directions_3008 = text_v3_directions(open_3008_close_232A, plan_3008)
  let mirrors_3008 = text_v3_mirrored(open_3008_close_232A, plan_3008)
  let visual_3008 = @sun_text.bidi_visual_text(open_3008_close_232A, plan_3008)
  let ok_3008 = text_v3_int_arrays_equal(levels_3008, expected_levels) &&
    text_v3_int_arrays_equal(directions_3008, expected_directions) &&
    text_v3_bool_list(mirrors_3008) == text_v3_bool_list(expected_mirrors) &&
    visual_3008 == "\u{05D1}A\u{3008}B\u{232A}\u{05D0}"
  text_v3_add_case(
    cases,
    "bidi.brackets.canonical_equiv_open_3008_close_232a",
    "bidi",
    open_3008_close_232A,
    "RTL N0 fixture pairs canonical-equivalent U+3008/U+232A; preceding L and inside L resolve both brackets to L, changing levels, mirroring, and visual order",
    "levels=" +
    text_v3_int_list(levels_3008) +
    " directions=" +
    text_v3_int_list(directions_3008) +
    " mirrored=" +
    text_v3_bool_list(mirrors_3008) +
    " visual=" +
    visual_3008,
    ok_3008,
  )

  let accepted = "\u{05D0}A" +
    text_v3_repeat_char(0x3008, 63) +
    "B" +
    text_v3_repeat_char(0x3009, 63) +
    "\u{05D1}"
  let accepted_plan = @sun_text.plan_bidi_runs(accepted)
  let accepted_levels = text_v3_levels(accepted, accepted_plan)
  let accepted_directions = text_v3_directions(accepted, accepted_plan)
  let accepted_mirrors = text_v3_mirrored(accepted, accepted_plan)
  let accepted_visual = @sun_text.bidi_visual_text(accepted, accepted_plan)
  let accepted_expected_visual = "\u{05D1}A" +
    text_v3_repeat_char(0x3008, 63) +
    "B" +
    text_v3_repeat_char(0x3009, 63) +
    "\u{05D0}"
  let mut accepted_interior_levels_two = true
  let mut accepted_interior_ltr = true
  let mut accepted_no_mirrors = true
  for index in 1..<129 {
    if accepted_levels[index] != 2 {
      accepted_interior_levels_two = false
    }
    if accepted_directions[index] != 0 {
      accepted_interior_ltr = false
    }
    if accepted_mirrors[index] {
      accepted_no_mirrors = false
    }
  }
  let accepted_ok = accepted_plan.get_base_direction() ==
    @sun_text.TextDirection::right_to_left() &&
    accepted_levels.length() == 130 &&
    accepted_levels[0] == 1 &&
    accepted_levels[129] == 1 &&
    accepted_interior_levels_two &&
    accepted_interior_ltr &&
    accepted_no_mirrors &&
    accepted_visual == accepted_expected_visual

  let overflow = "\u{05D0}A\u{2329}B\u{3009}\u{05D1}A" +
    text_v3_repeat_char(0x3008, 64) +
    "B" +
    text_v3_repeat_char(0x3009, 64) +
    "\u{05D2}"
  let overflow_plan = @sun_text.plan_bidi_runs(overflow)
  let overflow_levels = text_v3_levels(overflow, overflow_plan)
  let overflow_directions = text_v3_directions(overflow, overflow_plan)
  let overflow_mirrors = text_v3_mirrored(overflow, overflow_plan)
  let overflow_visual = @sun_text.bidi_visual_text(overflow, overflow_plan)
  let overflow_expected_visual = "\u{05D2}" +
    text_v3_repeat_char(0x3008, 64) +
    "A" +
    text_v3_repeat_char(0x3008, 64) +
    "B\u{05D1}\u{3008}A\u{2329}B\u{05D0}"
  let unbounded_expected_visual = "\u{05D2}A" +
    text_v3_repeat_char(0x3008, 64) +
    "B" +
    text_v3_repeat_char(0x3009, 64) +
    "\u{05D1}A\u{2329}B\u{3009}\u{05D0}"
  let mut overflow_open_ok = true
  for index in 7..<71 {
    if overflow_levels[index] != 2 ||
      overflow_directions[index] != 0 ||
      overflow_mirrors[index] {
      overflow_open_ok = false
    }
  }
  let mut overflow_close_ok = true
  for index in 72..<136 {
    if overflow_levels[index] != 1 ||
      overflow_directions[index] != 1 ||
      !overflow_mirrors[index] {
      overflow_close_ok = false
    }
  }
  let overflow_prefix_close_ok = overflow_levels[4] == 1 &&
    overflow_directions[4] == 1 &&
    overflow_mirrors[4]
  let overflow_ok = overflow_plan.get_base_direction() ==
    @sun_text.TextDirection::right_to_left() &&
    overflow_prefix_close_ok &&
    overflow_open_ok &&
    overflow_close_ok &&
    overflow_visual == overflow_expected_visual &&
    overflow_visual != unbounded_expected_visual
  let stack_ok = accepted_ok && overflow_ok
  text_v3_add_case(
    cases,
    "bidi.brackets.bd16_stack_limit_63",
    "bidi",
    accepted + " | " + overflow,
    "63 stacked openings pair and resolve under N0; the 64th opening aborts BD16 for the isolating run, clears the earlier pair, leaves all brackets to neutral rules, and differs from unlimited-stack pairing",
    "acceptedLevels=" +
    text_v3_int_list(accepted_levels) +
    " acceptedDirections=" +
    text_v3_int_list(accepted_directions) +
    " acceptedMirrored=" +
    text_v3_bool_list(accepted_mirrors) +
    " acceptedVisual=" +
    accepted_visual +
    " overflowPrefixCloseLevel=" +
    overflow_levels[4].to_string() +
    " overflowPrefixCloseDirection=" +
    overflow_directions[4].to_string() +
    " overflowPrefixCloseMirrored=" +
    (if overflow_mirrors[4] { "true" } else { "false" }) +
    " overflowOpen64Level=" +
    overflow_levels[7].to_string() +
    " overflowClosingLevels=" +
    (if overflow_close_ok { "1" } else { "mixed" }) +
    " overflowClosingDirections=" +
    (if overflow_close_ok { "1" } else { "mixed" }) +
    " overflowClosingMirroring=" +
    (if overflow_close_ok { "true" } else { "false" }) +
    " overflowVisual=" +
    overflow_visual +
    " unlimitedDiffers=" +
    (if overflow_visual != unbounded_expected_visual {
      "true"
    } else {
      "false"
    }),
    stack_ok,
  )
}

///|
fn text_v3_codepoint_string(codepoint : Int32) -> String {
  let out = StringBuilder(capacity=2)
  out.write_char(codepoint.unsafe_to_char())
  out.to_string()
}

///|
fn text_v3_source_levels(
  text : String,
  plan : @sun_text.BidiPlan,
) -> Array[Int32] {
  let values = []
  for index in 0..<text.length() {
    values.push(plan.get_level_for_source(index))
  }
  values
}

///|
fn text_v3_source_directions(
  text : String,
  plan : @sun_text.BidiPlan,
) -> Array[Int32] {
  let values = []
  for index in 0..<text.length() {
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
fn text_v3_cluster_ok(
  cluster : @sun_text.BidiCluster,
  source_start : Int32,
  source_end : Int32,
  removed : Bool,
  level : Int32,
  direction : @sun_text.TextDirection,
) -> Bool {
  cluster.get_source_start() == source_start &&
  cluster.get_source_end() == source_end &&
  cluster.get_removed() == removed &&
  cluster.get_level() == level &&
  cluster.get_direction() == direction
}

///|
fn text_v3_bn_ranges() -> Array[(Int32, Int32)] {
  let ranges : Array[(Int32, Int32)] = [
    (0x0000, 0x0008),
    (0x000E, 0x001B),
    (0x007F, 0x0084),
    (0x0086, 0x009F),
    (0x00AD, 0x00AD),
    (0x180E, 0x180E),
    (0x200B, 0x200D),
    (0x2060, 0x2065),
    (0x206A, 0x206F),
    (0xFDD0, 0xFDEF),
    (0xFEFF, 0xFEFF),
    (0xFFF0, 0xFFF8),
    (0xFFFE, 0xFFFF),
    (0x1BCA0, 0x1BCA3),
    (0x1D173, 0x1D17A),
    (0x1FFFE, 0x1FFFF),
    (0x2FFFE, 0x2FFFF),
    (0x3FFFE, 0x3FFFF),
    (0x4FFFE, 0x4FFFF),
    (0x5FFFE, 0x5FFFF),
    (0x6FFFE, 0x6FFFF),
    (0x7FFFE, 0x7FFFF),
    (0x8FFFE, 0x8FFFF),
    (0x9FFFE, 0x9FFFF),
    (0xAFFFE, 0xAFFFF),
    (0xBFFFE, 0xBFFFF),
    (0xCFFFE, 0xCFFFF),
    (0xDFFFE, 0xE00FF),
    (0xE01F0, 0xE0FFF),
    (0xEFFFE, 0xEFFFF),
    (0xFFFFE, 0xFFFFF),
    (0x10FFFE, 0x10FFFF),
  ]
  ranges
}

///|
fn text_v3_add_bd16_bn_cases(cases : Array[TextV3Case]) -> Unit {
  let direct_embed = "A\u{3008}BC\u{3009}"
  let cross_embed = "A\u{3008}BC\u{232A}"
  let direct_mixed = "A\u{05D1}\u{3008}He\u{05D2}\u{3009}\u{05D3}"
  let cross_mixed = "A\u{05D1}\u{3008}He\u{05D2}\u{232A}\u{05D3}"
  let direct_opposite = "A\u{05D0}\u{3008}\u{05D1}\u{3009}\u{05D2}"
  let cross_opposite = "A\u{05D0}\u{3008}\u{05D1}\u{232A}\u{05D2}"
  let nested = "AB\u{05D3}\u{3008}\u{05D1}\u{2329}A\u{232A}\u{3009}"
  let nested_levels : Array[Int32] = [0, 0, 1, 0, 1, 0, 0, 0, 0]
  let nested_directions : Array[Int32] = [0, 0, 1, 0, 1, 0, 0, 0, 0]
  let nested_mirrors : Array[Bool] = [
    false, false, false, false, false, false, false, false, false,
  ]
  let mismatch = "A\u{05D1}\u{3008}He\u{05D2}\u{0029}\u{05D3}"
  let valid_cross = "A\u{05D1}\u{3008}He\u{05D2}\u{232A}\u{05D3}"

  let direct_embed_plan = @sun_text.plan_bidi_runs(direct_embed)
  let cross_embed_plan = @sun_text.plan_bidi_runs(cross_embed)
  let direct_mixed_plan = @sun_text.plan_bidi_runs(direct_mixed)
  let cross_mixed_plan = @sun_text.plan_bidi_runs(cross_mixed)
  let direct_opposite_plan = @sun_text.plan_bidi_runs(direct_opposite)
  let cross_opposite_plan = @sun_text.plan_bidi_runs(cross_opposite)
  let nested_plan = @sun_text.plan_bidi_runs(nested)
  let mismatch_plan = @sun_text.plan_bidi_runs(mismatch)
  let valid_cross_plan = @sun_text.plan_bidi_runs(valid_cross)

  let nested_observed_levels = text_v3_levels(nested, nested_plan)
  let nested_observed_directions = text_v3_directions(nested, nested_plan)
  let nested_observed_mirrors = text_v3_mirrored(nested, nested_plan)
  let nested_visual = @sun_text.bidi_visual_text(nested, nested_plan)
  let nested_expected_visual = "AB\u{05D3}\u{3008}\u{05D1}\u{2329}A\u{232A}\u{3009}"
  let mismatch_visual = @sun_text.bidi_visual_text(mismatch, mismatch_plan)
  let cross_mixed_visual = @sun_text.bidi_visual_text(
    cross_mixed, cross_mixed_plan,
  )
  let ok = cross_embed_plan == direct_embed_plan &&
    cross_mixed_plan == direct_mixed_plan &&
    cross_opposite_plan == direct_opposite_plan &&
    cross_mixed_plan.get_level_for_source(6) == 0 &&
    cross_mixed_plan.get_resolved_direction_for_source(6) ==
    @sun_text.TextDirection::left_to_right() &&
    !cross_mixed_plan.get_mirrored_for_source(6) &&
    cross_opposite_plan.get_level_for_source(4) == 1 &&
    cross_opposite_plan.get_resolved_direction_for_source(4) ==
    @sun_text.TextDirection::right_to_left() &&
    cross_opposite_plan.get_mirrored_for_source(4) &&
    text_v3_int_arrays_equal(nested_observed_levels, nested_levels) &&
    text_v3_int_arrays_equal(nested_observed_directions, nested_directions) &&
    text_v3_bool_list(nested_observed_mirrors) ==
    text_v3_bool_list(nested_mirrors) &&
    nested_visual == nested_expected_visual &&
    mismatch_plan != valid_cross_plan &&
    mismatch_plan.get_level_for_source(6) == 1 &&
    mismatch_plan.get_resolved_direction_for_source(6) ==
    @sun_text.TextDirection::right_to_left() &&
    mismatch_plan.get_mirrored_for_source(6) &&
    @sun_text.bidi_mirror_codepoint(0x2329) == 0x232A &&
    @sun_text.bidi_mirror_codepoint(0x232A) == 0x2329 &&
    @sun_text.bidi_mirror_codepoint(0x3008) == 0x3009 &&
    @sun_text.bidi_mirror_codepoint(0x3009) == 0x3008

  text_v3_add_case(
    cases,
    "bidi.bd16.canonical.cross",
    "bidi",
    cross_embed +
    " | " +
    cross_mixed +
    " | " +
    cross_opposite +
    " | " +
    nested +
    " | " +
    mismatch,
    "Unicode 16 canonical-equivalent angle brackets pair in embedding, opposite, preceding, nested, and mismatch contexts without changing N0 order or L4 mirroring",
    "embed_equal=" +
    (if cross_embed_plan == direct_embed_plan { "true" } else { "false" }) +
    " mixed_level=" +
    cross_mixed_plan.get_level_for_source(6).to_string() +
    " mixed_visual=" +
    cross_mixed_visual +
    " opposite_level=" +
    cross_opposite_plan.get_level_for_source(4).to_string() +
    " nested_levels=" +
    text_v3_int_list(nested_observed_levels) +
    " nested_directions=" +
    text_v3_int_list(nested_observed_directions) +
    " nested_mirrors=" +
    text_v3_bool_list(nested_observed_mirrors) +
    " nested_visual=" +
    nested_visual +
    " mismatch_differs=" +
    (if mismatch_plan != valid_cross_plan { "true" } else { "false" }) +
    " mismatch_visual=" +
    mismatch_visual,
    ok,
  )

  let ranges = text_v3_bn_ranges()
  let mut codepoint_count = 0
  let mut all_bn = true
  let mut all_removed = true
  let mut all_levels_zero = true
  let mut all_visual_empty = true
  for (start, end) in ranges {
    for cp in start..<=end {
      codepoint_count = codepoint_count + 1
      if @sun_text.bidi_class_label_for_codepoint(cp) != "BN" {
        all_bn = false
      }
      let text = text_v3_codepoint_string(cp)
      let plan = @sun_text.plan_bidi_runs(text)
      let clusters = plan.get_logical_clusters()
      if clusters.length() != 1 ||
        !clusters[0].get_removed() ||
        clusters[0].get_level() != 0 ||
        plan.get_level_for_source(0) != 0 ||
        @sun_text.bidi_visual_text(text, plan) != "" {
        all_removed = false
        all_levels_zero = false
        all_visual_empty = false
      }
    }
  }

  let probes : Array[Int32] = [
    0x0001, 0x000E, 0x007F, 0x0086, 0x00AD, 0x180E, 0x200B, 0x200C, 0x2060, 0x2061,
    0x2062, 0x2063, 0x2064, 0x2065, 0x206A, 0x206B, 0x206C, 0x206D, 0x206E, 0x206F,
    0xFDD0, 0xFDEF, 0xFEFF, 0xFFF0, 0xFFF8, 0xFFFE, 0xFFFF, 0x1BCA0, 0x1BCA3, 0x1D173,
    0x1D17A, 0x1FFFE, 0x1FFFF, 0xDFFFE, 0xE0000, 0xE0001, 0xE0002, 0xE001F, 0xE0080,
    0xE00FF, 0xE01F0, 0xE0FFF, 0xEFFFE, 0xFFFFE, 0x10FFFE, 0x10FFFF,
  ]
  let mut sequence_ok = true
  for cp in probes {
    let text = "A\u{202B}" + text_v3_codepoint_string(cp) + "B\u{202C}"
    let plan = @sun_text.plan_bidi_runs(text)
    let clusters = plan.get_logical_clusters()
    if clusters.length() != 5 ||
      !clusters[2].get_removed() ||
      clusters[2].get_level() != 1 ||
      clusters[2].get_direction() != @sun_text.TextDirection::right_to_left() ||
      clusters[3].get_level() != 2 ||
      clusters[3].get_direction() != @sun_text.TextDirection::left_to_right() ||
      @sun_text.bidi_visual_text(text, plan) != "AB" {
      sequence_ok = false
    }
  }

  let extend_probes : Array[Int32] = [0x200D, 0xE0020, 0xE007F]
  let mut extend_sequence_ok = true
  let mut extend_base_ok = true
  for cp in extend_probes {
    let embedded = "A\u{202B}" +
      text_v3_codepoint_string(cp) +
      "\u{200B}B\u{202C}"
    let embedded_plan = @sun_text.plan_bidi_runs(embedded)
    let embedded_clusters = embedded_plan.get_logical_clusters()
    let embedded_probe_end = if cp == 0x200D { 3 } else { 4 }
    let embedded_clusters_ok = embedded_clusters.length() == 6 &&
      text_v3_cluster_ok(
        embedded_clusters[0],
        0,
        1,
        false,
        0,
        @sun_text.TextDirection::left_to_right(),
      ) &&
      text_v3_cluster_ok(
        embedded_clusters[1],
        1,
        2,
        true,
        0,
        @sun_text.TextDirection::left_to_right(),
      ) &&
      text_v3_cluster_ok(
        embedded_clusters[2],
        2,
        embedded_probe_end,
        true,
        1,
        @sun_text.TextDirection::right_to_left(),
      ) &&
      text_v3_cluster_ok(
        embedded_clusters[3],
        embedded_probe_end,
        embedded_probe_end + 1,
        true,
        1,
        @sun_text.TextDirection::right_to_left(),
      ) &&
      text_v3_cluster_ok(
        embedded_clusters[4],
        embedded_probe_end + 1,
        embedded_probe_end + 2,
        false,
        2,
        @sun_text.TextDirection::left_to_right(),
      ) &&
      text_v3_cluster_ok(
        embedded_clusters[5],
        embedded_probe_end + 2,
        embedded_probe_end + 3,
        true,
        0,
        @sun_text.TextDirection::left_to_right(),
      )
    let embedded_source_levels = text_v3_source_levels(embedded, embedded_plan)
    let embedded_source_directions = text_v3_source_directions(
      embedded, embedded_plan,
    )
    let embedded_sources_ok = if cp == 0x200D {
      text_v3_int_arrays_equal(embedded_source_levels, [0, 0, 1, 1, 2, 0]) &&
      text_v3_int_arrays_equal(embedded_source_directions, [0, 0, 1, 1, 0, 0])
    } else {
      text_v3_int_arrays_equal(embedded_source_levels, [0, 0, 1, 1, 1, 2, 0]) &&
      text_v3_int_arrays_equal(embedded_source_directions, [0, 0, 1, 1, 1, 0, 0])
    }
    if !embedded_clusters_ok ||
      !embedded_sources_ok ||
      embedded_plan.get_base_direction() !=
      @sun_text.TextDirection::left_to_right() ||
      @sun_text.bidi_visual_text(embedded, embedded_plan) != "AB" {
      extend_sequence_ok = false
    }

    let base_text = text_v3_codepoint_string(cp) +
      (if cp == 0x200D { "\u{200B}" } else { "" }) +
      "\u{05D0}"
    let base_plan = @sun_text.plan_bidi_runs(base_text)
    let base_clusters = base_plan.get_logical_clusters()
    let base_clusters_ok = if cp == 0x200D {
      base_clusters.length() == 3 &&
      text_v3_cluster_ok(
        base_clusters[0],
        0,
        1,
        true,
        1,
        @sun_text.TextDirection::right_to_left(),
      ) &&
      text_v3_cluster_ok(
        base_clusters[1],
        1,
        2,
        true,
        1,
        @sun_text.TextDirection::right_to_left(),
      ) &&
      text_v3_cluster_ok(
        base_clusters[2],
        2,
        3,
        false,
        1,
        @sun_text.TextDirection::right_to_left(),
      )
    } else {
      base_clusters.length() == 2 &&
      text_v3_cluster_ok(
        base_clusters[0],
        0,
        2,
        true,
        1,
        @sun_text.TextDirection::right_to_left(),
      ) &&
      text_v3_cluster_ok(
        base_clusters[1],
        2,
        3,
        false,
        1,
        @sun_text.TextDirection::right_to_left(),
      )
    }
    let base_source_levels = text_v3_source_levels(base_text, base_plan)
    let base_source_directions = text_v3_source_directions(base_text, base_plan)
    let base_sources_ok = text_v3_int_arrays_equal(base_source_levels, [1, 1, 1]) &&
      text_v3_int_arrays_equal(base_source_directions, [1, 1, 1])
    if !base_clusters_ok ||
      !base_sources_ok ||
      base_plan.get_base_direction() != @sun_text.TextDirection::right_to_left() ||
      @sun_text.bidi_visual_text(base_text, base_plan) != "\u{05D0}" {
      extend_base_ok = false
    }
  }

  let w1 = "\u{05D0}A\u{2060}\u{0301}\u{05D1}"
  let w1_plan = @sun_text.plan_bidi_runs(w1)
  let w1_clusters = w1_plan.get_logical_clusters()
  let w1_clusters_ok = w1_clusters.length() == 5 &&
    text_v3_cluster_ok(
      w1_clusters[0],
      0,
      1,
      false,
      1,
      @sun_text.TextDirection::right_to_left(),
    ) &&
    text_v3_cluster_ok(
      w1_clusters[1],
      1,
      2,
      false,
      2,
      @sun_text.TextDirection::left_to_right(),
    ) &&
    text_v3_cluster_ok(
      w1_clusters[2],
      2,
      3,
      true,
      1,
      @sun_text.TextDirection::right_to_left(),
    ) &&
    text_v3_cluster_ok(
      w1_clusters[3],
      3,
      4,
      false,
      2,
      @sun_text.TextDirection::left_to_right(),
    ) &&
    text_v3_cluster_ok(
      w1_clusters[4],
      4,
      5,
      false,
      1,
      @sun_text.TextDirection::right_to_left(),
    )
  let w1_ok = w1_clusters_ok &&
    text_v3_int_arrays_equal(text_v3_source_levels(w1, w1_plan), [1, 2, 1, 2, 1]) &&
    text_v3_int_arrays_equal(text_v3_source_directions(w1, w1_plan), [
      1, 0, 1, 0, 1,
    ]) &&
    w1_plan.get_base_direction() == @sun_text.TextDirection::right_to_left() &&
    @sun_text.bidi_visual_text(w1, w1_plan) == "\u{05D1}\u{0301}A\u{05D0}"

  let w7 = "A\u{2060}1"
  let w7_plan = @sun_text.plan_bidi_runs(w7)
  let w7_clusters = w7_plan.get_logical_clusters()
  let w7_ok = w7_clusters.length() == 3 &&
    text_v3_cluster_ok(
      w7_clusters[0],
      0,
      1,
      false,
      0,
      @sun_text.TextDirection::left_to_right(),
    ) &&
    text_v3_cluster_ok(
      w7_clusters[1],
      1,
      2,
      true,
      0,
      @sun_text.TextDirection::left_to_right(),
    ) &&
    text_v3_cluster_ok(
      w7_clusters[2],
      2,
      3,
      false,
      0,
      @sun_text.TextDirection::left_to_right(),
    ) &&
    text_v3_int_arrays_equal(text_v3_source_levels(w7, w7_plan), [0, 0, 0]) &&
    text_v3_int_arrays_equal(text_v3_source_directions(w7, w7_plan), [0, 0, 0]) &&
    w7_plan.get_base_direction() == @sun_text.TextDirection::left_to_right() &&
    @sun_text.bidi_visual_text(w7, w7_plan) == "A1"

  let n0_bn = "A\u{05D0}\u{3008}\u{05D1}\u{232A}\u{2060}\u{0301}"
  let n0_bn_plan = @sun_text.plan_bidi_runs(n0_bn)
  let n0_bn_clusters = n0_bn_plan.get_logical_clusters()
  let n0_clusters_ok = n0_bn_clusters.length() == 7 &&
    text_v3_cluster_ok(
      n0_bn_clusters[0],
      0,
      1,
      false,
      0,
      @sun_text.TextDirection::left_to_right(),
    ) &&
    text_v3_cluster_ok(
      n0_bn_clusters[1],
      1,
      2,
      false,
      1,
      @sun_text.TextDirection::right_to_left(),
    ) &&
    text_v3_cluster_ok(
      n0_bn_clusters[2],
      2,
      3,
      false,
      1,
      @sun_text.TextDirection::right_to_left(),
    ) &&
    text_v3_cluster_ok(
      n0_bn_clusters[3],
      3,
      4,
      false,
      1,
      @sun_text.TextDirection::right_to_left(),
    ) &&
    text_v3_cluster_ok(
      n0_bn_clusters[4],
      4,
      5,
      false,
      1,
      @sun_text.TextDirection::right_to_left(),
    ) &&
    text_v3_cluster_ok(
      n0_bn_clusters[5],
      5,
      6,
      true,
      0,
      @sun_text.TextDirection::left_to_right(),
    ) &&
    text_v3_cluster_ok(
      n0_bn_clusters[6],
      6,
      7,
      false,
      1,
      @sun_text.TextDirection::right_to_left(),
    )
  let n0_ok = n0_clusters_ok &&
    text_v3_int_arrays_equal(text_v3_source_levels(n0_bn, n0_bn_plan), [
      0, 1, 1, 1, 1, 0, 1,
    ]) &&
    text_v3_int_arrays_equal(text_v3_source_directions(n0_bn, n0_bn_plan), [
      0, 1, 1, 1, 1, 0, 1,
    ]) &&
    n0_bn_plan.get_base_direction() == @sun_text.TextDirection::left_to_right() &&
    n0_bn_plan.get_mirrored_for_source(2) &&
    n0_bn_plan.get_mirrored_for_source(4) &&
    !n0_bn_plan.get_mirrored_for_source(0) &&
    !n0_bn_plan.get_mirrored_for_source(1) &&
    !n0_bn_plan.get_mirrored_for_source(3) &&
    !n0_bn_plan.get_mirrored_for_source(5) &&
    !n0_bn_plan.get_mirrored_for_source(6) &&
    @sun_text.bidi_visual_text(n0_bn, n0_bn_plan) ==
    "A\u{2329}\u{05D1}\u{3009}\u{05D0}\u{0301}"

  let implicit = "A\u{2060}\u{0627}B"
  let implicit_plan = @sun_text.plan_bidi_runs(implicit)
  let implicit_clusters = implicit_plan.get_logical_clusters()
  let implicit_ok = implicit_clusters.length() == 4 &&
    text_v3_cluster_ok(
      implicit_clusters[0],
      0,
      1,
      false,
      0,
      @sun_text.TextDirection::left_to_right(),
    ) &&
    text_v3_cluster_ok(
      implicit_clusters[1],
      1,
      2,
      true,
      0,
      @sun_text.TextDirection::left_to_right(),
    ) &&
    text_v3_cluster_ok(
      implicit_clusters[2],
      2,
      3,
      false,
      1,
      @sun_text.TextDirection::right_to_left(),
    ) &&
    text_v3_cluster_ok(
      implicit_clusters[3],
      3,
      4,
      false,
      0,
      @sun_text.TextDirection::left_to_right(),
    ) &&
    text_v3_int_arrays_equal(text_v3_source_levels(implicit, implicit_plan), [
      0, 0, 1, 0,
    ]) &&
    text_v3_int_arrays_equal(
      text_v3_source_directions(implicit, implicit_plan),
      [0, 0, 1, 0],
    ) &&
    implicit_plan.get_base_direction() ==
    @sun_text.TextDirection::left_to_right() &&
    @sun_text.bidi_visual_text(implicit, implicit_plan) == "A\u{0627}B"

  let bn_ok = ranges.length() == 32 &&
    codepoint_count == 4016 &&
    all_bn &&
    all_removed &&
    all_levels_zero &&
    all_visual_empty &&
    sequence_ok &&
    extend_sequence_ok &&
    extend_base_ok &&
    w1_ok &&
    w7_ok &&
    n0_ok &&
    implicit_ok
  text_v3_add_case(
    cases,
    "bidi.bd16.bn_classes",
    "bidi",
    "Unicode 16 DerivedBidiClass BN rows through U+10FFFE..U+10FFFF; A RLE BN B PDF; Hebrew A BN acute Hebrew; bracket BN acute; A BN 1; A BN Arabic B",
    "every listed BN codepoint is removed at its explicit stack level, and post-X9 W/N/I behavior remains unchanged",
    "ranges=" +
    ranges.length().to_string() +
    " codepoints=" +
    codepoint_count.to_string() +
    " all_bn=" +
    (if all_bn { "true" } else { "false" }) +
    " all_removed=" +
    (if all_removed { "true" } else { "false" }) +
    " all_level0=" +
    (if all_levels_zero { "true" } else { "false" }) +
    " all_visual_empty=" +
    (if all_visual_empty { "true" } else { "false" }) +
    " sequence_probes=" +
    probes.length().to_string() +
    " sequence_ok=" +
    (if sequence_ok { "true" } else { "false" }) +
    " extend_sequence_ok=" +
    (if extend_sequence_ok { "true" } else { "false" }) +
    " extend_base_ok=" +
    (if extend_base_ok { "true" } else { "false" }) +
    " w1=" +
    (if w1_ok { "true" } else { "false" }) +
    " w7=" +
    (if w7_ok { "true" } else { "false" }) +
    " n0_nsm=" +
    (if n0_ok { "true" } else { "false" }) +
    " implicit=" +
    (if implicit_ok { "true" } else { "false" }),
    bn_ok,
  )

  let lrm_class = @sun_text.bidi_class_label_for_codepoint(0x200E)
  let rlm_class = @sun_text.bidi_class_label_for_codepoint(0x200F)
  let alm_class = @sun_text.bidi_class_label_for_codepoint(0x061C)
  let lrm_plan = @sun_text.plan_bidi_runs("\u{200E}")
  let rlm_plan = @sun_text.plan_bidi_runs("\u{200F}")
  let alm_plan = @sun_text.plan_bidi_runs("\u{061C}")
  let base_ok = lrm_plan.get_base_direction() ==
    @sun_text.TextDirection::left_to_right() &&
    rlm_plan.get_base_direction() == @sun_text.TextDirection::right_to_left() &&
    alm_plan.get_base_direction() == @sun_text.TextDirection::right_to_left() &&
    !lrm_plan.get_logical_clusters()[0].get_removed() &&
    !rlm_plan.get_logical_clusters()[0].get_removed() &&
    !alm_plan.get_logical_clusters()[0].get_removed()

  let lrm_w1 = @sun_text.plan_bidi_runs("A\u{200E}\u{0301}")
  let rlm_w1 = @sun_text.plan_bidi_runs("A\u{200F}\u{0301}")
  let alm_w1 = @sun_text.plan_bidi_runs("A\u{061C}\u{0301}")
  let w1_ok = lrm_w1.get_level_for_source(2) == 0 &&
    lrm_w1.get_resolved_direction_for_source(2) ==
    @sun_text.TextDirection::left_to_right() &&
    rlm_w1.get_level_for_source(2) == 1 &&
    rlm_w1.get_resolved_direction_for_source(2) ==
    @sun_text.TextDirection::right_to_left() &&
    alm_w1.get_level_for_source(2) == 1 &&
    alm_w1.get_resolved_direction_for_source(2) ==
    @sun_text.TextDirection::right_to_left()

  let lrm_number = @sun_text.plan_bidi_runs("\u{200E}1")
  let rlm_number = @sun_text.plan_bidi_runs("\u{200F}1")
  let alm_number = @sun_text.plan_bidi_runs("\u{061C}1")
  let numbers_ok = lrm_number.get_base_direction() ==
    @sun_text.TextDirection::left_to_right() &&
    lrm_number.get_level_for_source(1) == 0 &&
    rlm_number.get_base_direction() == @sun_text.TextDirection::right_to_left() &&
    rlm_number.get_level_for_source(1) == 2 &&
    alm_number.get_base_direction() == @sun_text.TextDirection::right_to_left() &&
    alm_number.get_level_for_source(1) == 2

  let rlm_n = @sun_text.plan_bidi_runs("A\u{200F}! \u{05D0}")
  let alm_n = @sun_text.plan_bidi_runs("A\u{061C}! \u{05D0}")
  let lrm_n = @sun_text.plan_bidi_runs("\u{05D0}\u{200E}!ABC")
  let n_rules_ok = rlm_n.get_level_for_source(2) == 1 &&
    rlm_n.get_resolved_direction_for_source(2) ==
    @sun_text.TextDirection::right_to_left() &&
    alm_n.get_level_for_source(2) == 1 &&
    alm_n.get_resolved_direction_for_source(2) ==
    @sun_text.TextDirection::right_to_left() &&
    lrm_n.get_level_for_source(2) == 2 &&
    lrm_n.get_resolved_direction_for_source(2) ==
    @sun_text.TextDirection::left_to_right()

  let fsi_lrm = @sun_text.plan_bidi_runs("A\u{2068}\u{200E}\u{05D0}\u{2069}B")
  let fsi_ok = fsi_lrm.get_level_for_source(2) == 2 &&
    fsi_lrm.get_level_for_source(3) == 3 &&
    fsi_lrm.get_resolved_direction_for_source(3) ==
    @sun_text.TextDirection::right_to_left()

  let marks_ok = lrm_class == "L" &&
    rlm_class == "R" &&
    alm_class == "AL" &&
    base_ok &&
    w1_ok &&
    numbers_ok &&
    n_rules_ok &&
    fsi_ok
  text_v3_add_case(
    cases,
    "bidi.lrm_rlm_alm.classes",
    "bidi",
    "U+200E / U+200F / U+061C; A LRM acute; A RLM acute; A ALM acute; LRM 1; RLM 1; ALM 1; A RLM ! Hebrew; Hebrew LRM ! ABC; A FSI LRM Hebrew PDI B",
    "LRM is L, RLM is R, and ALM is AL under Unicode 16, driving base direction, W1/W2/W3/W7, N rules, and FSI scanning",
    "classes=" +
    lrm_class +
    "," +
    rlm_class +
    "," +
    alm_class +
    " base_ok=" +
    (if base_ok { "true" } else { "false" }) +
    " w1_ok=" +
    (if w1_ok { "true" } else { "false" }) +
    " numbers_ok=" +
    (if numbers_ok { "true" } else { "false" }) +
    " n_rules_ok=" +
    (if n_rules_ok { "true" } else { "false" }) +
    " fsi_ok=" +
    (if fsi_ok { "true" } else { "false" }),
    marks_ok,
  )
}

///|
pub fn run_text_v3_cases() -> Array[TextV3Case] raise {
  let cases = []
  text_v3_add_nested_embedding_cases(cases)
  text_v3_add_isolate_cases(cases)
  text_v3_add_reorder_case(cases)
  text_v3_add_bracket_cases(cases)
  text_v3_add_bd16_bracket_edge_cases(cases)
  text_v3_add_bd16_bn_cases(cases)
  text_v3_add_color_cases(cases)
  cases
}
