///|
test "text shaping runner yields deterministic passing scripted cases" {
  let cases = run_text_shaping_cases()
  let (total, passed, failed) = text_shaping_counts(cases)
  assert_eq(total, 16)
  assert_eq(passed, 16)
  assert_eq(failed, 0)
  for case in cases {
    assert_true(case.passed)
  }
}

///|
test "text shaping report and summary are repeat-identical" {
  let cases = run_text_shaping_cases()
  let json = text_shaping_report_json(cases)
  let markdown = text_shaping_report_markdown(cases)
  assert_eq(json, text_shaping_report_json(run_text_shaping_cases()))
  assert_eq(markdown, text_shaping_report_markdown(run_text_shaping_cases()))
  assert_true(json.contains("\"kind\":\"moui-sun-text-shaping-scripted\""))
  assert_true(json.contains("\"runtimeObserved\":false"))
  assert_true(json.contains("\"backend\":\"scripted-fixture\""))
  assert_true(
    json.contains(
      "\"fallbackReason\":\"SKIP: host shaping bridge unavailable\"",
    ),
  )
  assert_false(json.contains("\"backend\":\"harfbuzz\""))
  assert_false(json.contains("\"backend\":\"coretext\""))
  assert_false(json.contains("\"backend\":\"directwrite\""))
  assert_true(markdown.contains("not platform runtime observation"))
}
