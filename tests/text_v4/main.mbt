///|
/// Deterministic Sun text-v4 runner.
///
/// Cases cover bounded COLR v1 PaintColrGlyph graph reuse and PaintComposite
/// Porter-Duff/Plus composition modes 0..12, typed malformed/unsupported
/// failures with monochrome fallback, and two-run pixel/report determinism.
/// The JSON report contains no timestamp, path, or host-specific field, so two
/// runs are byte-identical.

///|
fn text_v4_out_dir(args : Array[String]) -> String {
  let mut index = 1
  let mut out_dir = "artifacts/text-v4"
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
fn text_v4_ensure_dir(path : String) -> Unit {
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
      text_v4_ensure_dir(parent)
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
  let out_dir = text_v4_out_dir(@env.args())
  text_v4_ensure_dir(out_dir)
  let result = Ok(run_text_v4_cases()) catch { error => Err(error) }
  let cases = match result {
    Ok(value) => value
    Err(error) => {
      println("text v4: fixture setup failed: \{error}")
      @sys.exit(1)
      []
    }
  }
  let (total, passed, failed) = text_v4_counts(cases)
  let json = text_v4_report_json(cases)
  let markdown = text_v4_report_markdown(cases)
  @fs.write_string_to_file(out_dir + "/report.json", json)
  @fs.write_string_to_file(out_dir + "/summary.md", markdown)
  println(
    "text v4: \{total} cases, \{passed} passed, \{failed} failed -> \{out_dir}",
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
