///|
test "text v4 runner cases are deterministic and passing" {
  let result = Ok(@text_v4.text_v4_test_cases()) catch { error => Err(error) }
  let cases = match result {
    Ok(value) => value
    Err(_) => {
      fail("text v4 cases failed to build")
      []
    }
  }
  assert_eq(cases.length(), 26)
  for case in cases {
    assert_true(case.passed)
  }
}

///|
test "text v4 report serialization is stable and bounded" {
  let cases = @text_v4.text_v4_test_cases() catch {
    _ => fail("text v4 cases failed to build")
  }
  let result = Ok(@text_v4.text_v4_test_cases()) catch { error => Err(error) }
  let repeated = match result {
    Ok(value) => value
    Err(_) => fail("text v4 cases failed to rebuild")
  }
  let first_json = @text_v4.text_v4_report_json(cases)
  let second_json = @text_v4.text_v4_report_json(repeated)
  assert_eq(first_json, second_json)
  assert_eq(
    @text_v4.text_v4_report_markdown(cases),
    @text_v4.text_v4_report_markdown(repeated),
  )
  assert_true(first_json.contains("\"kind\":\"moui-sun-text-v4\""))
  assert_true(first_json.contains("\"suite\":\"tests/text_v4\""))
  assert_true(first_json.contains("\"schemaVersion\":1"))
  assert_true(
    first_json.contains("\"totals\":{\"cases\":26,\"passed\":26,\"failed\":0}"),
  )
  assert_true(!first_json.contains("\"timestamp\""))
  assert_true(!first_json.contains("\"duration\""))
  assert_true(!first_json.contains("\"host\""))
  assert_true(!first_json.contains("\"path\""))
  assert_true(!first_json.contains("\"random\""))
  let first_markdown = @text_v4.text_v4_report_markdown(cases)
  assert_true(first_markdown.contains("- Cases: 26\n"))
  assert_true(first_markdown.contains("- Passed: 26\n"))
  assert_true(first_markdown.contains("- Failed: 0\n"))
}
