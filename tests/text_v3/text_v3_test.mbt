///|
test "text v3 runner cases are deterministic and passing" {
  let result = Ok(@text_v3.text_v3_test_cases()) catch { error => Err(error) }
  let cases = match result {
    Ok(value) => value
    Err(_) => {
      fail("text v3 cases failed to build")
      []
    }
  }
  assert_eq(cases.length(), 23)
  for case in cases {
    assert_true(case.passed)
  }
}

///|
test "text v3 report serialization is stable" {
  let cases = @text_v3.text_v3_test_cases() catch {
    _ => fail("text v3 cases failed to build")
  }
  let first = @text_v3.text_v3_report_json(cases)
  let second = @text_v3.text_v3_report_json(cases)
  assert_eq(first, second)
  assert_true(first.contains("\"kind\":\"moui-sun-text-v3\""))
}
