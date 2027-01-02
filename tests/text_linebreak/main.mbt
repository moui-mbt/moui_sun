///|
fn main {
  let cases = linebreak_load_cases()
  let (total, passed, failed) = linebreak_counts(cases)
  if failed == 0 {
    for line in linebreak_canonical_pass_lines(cases) {
      println(line)
    }
  } else {
    for line in linebreak_failure_lines(cases) {
      println(line)
    }
    println(
      "FAILED cases=" +
      total.to_string() +
      " passed=" +
      passed.to_string() +
      " failed=" +
      failed.to_string(),
    )
    @sys.exit(1)
  }
}
