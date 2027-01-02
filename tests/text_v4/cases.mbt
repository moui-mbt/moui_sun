///|
fn v4_add_case(
  cases : Array[TextV4Case],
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
pub fn run_text_v4_cases() -> Array[TextV4Case] raise {
  let cases : Array[TextV4Case] = []
  v4_add_color_cases(cases)
  cases
}
