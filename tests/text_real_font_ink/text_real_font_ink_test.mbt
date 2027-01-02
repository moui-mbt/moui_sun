///|
test "mask checksum covers dimensions offsets and coverage bytes" {
  let pixels : FixedArray[Byte] = [3, 0, 255, 128]
  let checksum = @text_real_font_ink.text_real_font_ink_mask_checksum(
    2, 2, -1, 2, pixels,
  )
  assert_eq(checksum.to_string(), "8706985036552271767")
  let changed_offset = @text_real_font_ink.text_real_font_ink_mask_checksum(
    2, 2, -2, 2, pixels,
  )
  assert_true(changed_offset != checksum)
  let changed_pixels : FixedArray[Byte] = [3, 0, 254, 128]
  let changed_coverage = @text_real_font_ink.text_real_font_ink_mask_checksum(
    2, 2, -1, 2, changed_pixels,
  )
  assert_true(changed_coverage != checksum)
}

///|
test "host metadata is explicit and bounded" {
  let platform = @text_real_font_ink.text_real_font_ink_host_platform()
  let arch = @text_real_font_ink.text_real_font_ink_host_arch()
  assert_true(
    platform == "linux" ||
    platform == "macos" ||
    platform == "windows" ||
    platform == "unknown",
  )
  assert_true(
    arch == "x86_64" || arch == "arm64" || arch == "x86" || arch == "unknown",
  )
}

///|
test "missing candidate path yields an honest skip with null observation" {
  let outcome = @text_real_font_ink.text_real_font_ink_probe(
    Some("/definitely-not-present/moui-sun-real-font-fixture.ttf"),
  )
  assert_eq(outcome.status, "skipped")
  assert_true(outcome.observation is None)
  assert_eq(
    outcome.boundary,
    @text_real_font_ink.text_real_font_ink_skip_boundary,
  )
  assert_true(outcome.reason.contains("SKIP:"))
  assert_true(outcome.reason.contains("candidate unavailable"))
}

///|
test "probe JSON is repeat-stable and keeps capability boundaries partial" {
  let outcome = @text_real_font_ink.text_real_font_ink_probe(
    Some("/definitely-not-present/moui-sun-real-font-fixture.ttf"),
  )
  let first = @text_real_font_ink.text_real_font_ink_probe_json(outcome)
  let second = @text_real_font_ink.text_real_font_ink_probe_json(outcome)
  assert_eq(first, second)
  assert_true(first.contains("\"kind\":\"moui-sun-text-real-font-ink-probe\""))
  assert_true(first.contains("\"observation\":null"))
  assert_true(first.contains("\"TextShaping\":\"partial\""))
  assert_true(first.contains("\"EmojiText\":\"partial\""))
  assert_true(first.contains("\"performanceClaimed\":false"))
}
