///|
test "text v5 runner cases are deterministic and passing" {
  let result = Ok(@text_v5.text_v5_test_cases()) catch { error => Err(error) }
  let cases = match result {
    Ok(value) => value
    Err(_) => {
      fail("text v5 cases failed to build")
      []
    }
  }
  assert_eq(cases.length(), 18)
  for case in cases {
    assert_true(case.passed)
  }
}

///|
test "text v5 report and summary are byte-stable across repeat cases" {
  let first = @text_v5.text_v5_test_cases() catch {
    _ => fail("text v5 cases failed to build")
  }
  let second = @text_v5.text_v5_test_cases() catch {
    _ => fail("text v5 cases failed to build")
  }
  let first_report = @text_v5.text_v5_report_json(first)
  let second_report = @text_v5.text_v5_report_json(second)
  let first_summary = @text_v5.text_v5_report_markdown(first)
  let second_summary = @text_v5.text_v5_report_markdown(second)
  assert_eq(first_report, second_report)
  assert_eq(first_summary, second_summary)
  assert_eq(@text_v5.text_v5_counts(first), @text_v5.text_v5_counts(second))
  assert_true(first_report.contains("\"kind\":\"moui-sun-text-v5\""))
  assert_true(first_report.contains("\"suite\":\"tests/text_v5\""))
}
