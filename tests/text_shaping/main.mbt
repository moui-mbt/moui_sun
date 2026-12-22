///|
fn text_shaping_out_dir(args : Array[String]) -> String {
  let mut index = 1
  let mut out_dir = "artifacts/text-shaping"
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
fn text_shaping_ensure_dir(path : String) -> Unit {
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
      text_shaping_ensure_dir(parent)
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
  let out_dir = text_shaping_out_dir(@env.args())
  text_shaping_ensure_dir(out_dir)
  let cases = run_text_shaping_cases()
  let (total, passed, failed) = text_shaping_counts(cases)
  let json = text_shaping_report_json(cases)
  let markdown = text_shaping_report_markdown(cases)
  @fs.write_string_to_file(out_dir + "/report.json", json)
  @fs.write_string_to_file(out_dir + "/summary.md", markdown)
  println(
    "text shaping: \{total} cases, \{passed} passed, \{failed} failed -> \{out_dir}",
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
