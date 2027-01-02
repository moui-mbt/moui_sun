///|
fn main {
  let result = bidi_conformance_run()
  if bidi_conformance_passed(result) {
    for line in bidi_conformance_pass_lines(result) {
      println(line)
    }
  } else {
    for failure in result.first_failures {
      println("FAIL " + failure)
    }
    println(bidi_conformance_failure_summary(result))
    @sys.exit(1)
  }
}
