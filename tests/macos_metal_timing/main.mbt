///|
fn macos_metal_timing_ensure_dir(path : String) -> Unit {
  let mut last_separator = -1
  for index in 0..<path.length() {
    if path[index] == '/' || path[index] == '\\' {
      last_separator = index
    }
  }
  if last_separator < 0 {
    return
  }
  let parent = if last_separator == 0 {
    "/"
  } else {
    path[:last_separator].to_owned()
  }
  if parent != path {
    let _ = @fs.create_dir(parent) catch { _ => () }
  }
}

///|
fn main {
  let options = match macos_metal_timing_parse_options(@env.args()) {
    Ok(options) => options
    Err(message) => {
      println("macos metal timing: \{message}")
      println(macos_metal_timing_usage())
      @env.exit(1)
      abort("macos metal timing: invalid options")
    }
  }
  let outcome = macos_metal_timing_execute(options)
  let report = match outcome.status {
    "passed" => {
      let identity = match outcome.identity {
        Some(identity) => identity
        None => {
          println("FAIL: internal: passed outcome has no device identity")
          @env.exit(1)
          abort("macos metal timing: missing identity")
        }
      }
      macos_metal_timing_passed_report_json(
        options,
        identity,
        outcome.environment,
        outcome.runs,
        outcome.scene_statistics,
      )
    }
    _ => macos_metal_timing_terminal_report_json(options, outcome)
  }
  match options.json_out {
    Some(path) => {
      macos_metal_timing_ensure_dir(path)
      @fs.write_string_to_file(path, report) catch {
        _ => {
          println("FAIL: report-write: cannot write report to \{path}")
          @env.exit(1)
        }
      }
    }
    None => ()
  }
  match outcome.status {
    "passed" => {
      println(
        "MoUI Metal timing passed: scenes=\{outcome.runs.length() / options.runs} " +
        "runs=\{options.runs} samples_per_run=\{options.samples} present=unobserved",
      )
      ()
    }
    "skipped" => {
      let stage = match outcome.stage {
        Some(value) => value
        None => "unknown"
      }
      let reason = match outcome.reason {
        Some(value) => value
        None => "no reason supplied"
      }
      println("SKIP: \{stage}: \{reason}")
      ()
    }
    _ => {
      let stage = match outcome.stage {
        Some(value) => value
        None => "internal"
      }
      let reason = match outcome.reason {
        Some(value) => value
        None => "no reason supplied"
      }
      println("FAIL: \{stage}: \{reason}")
      @env.exit(1)
    }
  }
}
