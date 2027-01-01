///|
fn main {
  let cases = normalization_load_cases()
  let (total, passed, failed) = normalization_counts(cases)
  if failed == 0 {
    for line in normalization_canonical_pass_lines(cases) {
      println(line)
    }
  } else {
    for line in normalization_failure_lines(cases) {
      println(line)
    }
    println(
      "FAILED cases=" +
      total.to_string() +
      " passed=" +
      passed.to_string() +
      " failed=" +
      failed.to_string() +
      " firstFailures=" +
      normalization_first_failure_ids(cases),
    )
    @sys.exit(1)
  }
}
