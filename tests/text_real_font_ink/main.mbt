///|
fn text_real_font_ink_out_dir(args : Array[String]) -> String {
  let mut index = 1
  let mut out_dir = "artifacts/text-real-font-ink"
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
fn text_real_font_ink_font_override(args : Array[String]) -> String? {
  let mut index = 1
  let mut font_path_arg : String? = None
  while index < args.length() {
    if args[index] == "--font" && index + 1 < args.length() {
      font_path_arg = Some(args[index + 1])
      index = index + 2
    } else {
      index = index + 1
    }
  }
  font_path_arg
}

///|
fn text_real_font_ink_ensure_dir(path : String) -> Unit {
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
      text_real_font_ink_ensure_dir(parent)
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
  let args = @env.args()
  let out_dir = text_real_font_ink_out_dir(args)
  let font_override = text_real_font_ink_font_override(args)
  text_real_font_ink_ensure_dir(out_dir)
  let outcome = text_real_font_ink_probe(font_override)
  let json = text_real_font_ink_probe_json(outcome)
  let markdown = text_real_font_ink_summary_markdown(outcome)
  @fs.write_string_to_file(out_dir + "/probe.json", json)
  @fs.write_string_to_file(out_dir + "/summary.md", markdown)
  println(text_real_font_ink_cli_summary_line(outcome))
  println("probe output: \{out_dir}/probe.json")
  if outcome.status == "failed" {
    @sys.exit(1)
  }
}
