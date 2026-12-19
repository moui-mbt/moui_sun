///|
/// Deterministic Sun text-v2 runner.
///
/// Cases cover shared bidi visual order, caret boundary mapping, COLR v0 /
/// CPAL color masks, monochrome fallback, diagnostics, and pixel determinism.
/// The JSON report contains no timestamp, path, or host-specific field, so two
/// runs are byte-identical.

///|
fn v2_out_dir(args : Array[String]) -> String {
  let mut index = 1
  let mut out_dir = "artifacts/text-v2"
  while index < args.length() {
    if args[index] == "--out" && index + 1 < args.length() {
      out_dir = args[index + 1]
      index = index + 2
    } else {
      index = index + 1
    }
  }
  out_dir
}

///|
fn v2_ensure_dir(path : String) -> Unit {
  if path.length() == 0 || @fs.path_exists(path) {
    return
  }
  let chars = path.to_array()
  let mut last_separator = -1
  for index, ch in chars {
    if ch == '/' || ch == '\\' {
      last_separator = index
    }
  }
  if last_separator >= 0 {
    let parent = if last_separator == 0 {
      "/"
    } else {
      path[:last_separator + 1].to_owned()
    }
    if parent != path {
      v2_ensure_dir(parent)
    }
  }
  let _ = try {
    @fs.create_dir(path)
    true
  } catch {
    _ => false
  }
  if !@fs.path_exists(path) {
    abort("cannot create directory: " + path)
  }
}

///|
fn main {
  let out_dir = v2_out_dir(@env.args())
  v2_ensure_dir(out_dir)
  let result = Ok(run_text_v2_cases()) catch { error => Err(error) }
  let cases = match result {
    Ok(value) => value
    Err(error) => {
      println("text v2: fixture setup failed: \{error}")
      @sys.exit(1)
      []
    }
  }
  let (total, passed, failed) = v2_counts(cases)
  let json = v2_report_json(cases)
  let markdown = v2_report_markdown(cases)
  @fs.write_string_to_file(out_dir + "/report.json", json)
  @fs.write_string_to_file(out_dir + "/summary.md", markdown)
  println(
    "text v2: \{total} cases, \{passed} passed, \{failed} failed -> \{out_dir}",
  )
  if failed > 0 {
    for case in cases {
      if !case.passed {
        println("  FAIL \{case.id}: \{case.observed}")
      }
    }
    @sys.exit(1)
  }
}
