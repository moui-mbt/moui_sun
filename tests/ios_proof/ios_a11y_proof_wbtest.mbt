///|
fn ios_a11y_fixture_observation_json() -> String {
  "{\"allExpectationsMet\":true,\"errors\":[],\"observation\":{\"activation\":{\"result\":true,\"treeUnchanged\":true},\"container\":{\"elementCount\":6},\"elements\":{},\"focus\":{\"accepted\":true},\"notificationPosting\":{\"posted\":true,\"delivered\":false},\"portableTree\":{\"unchanged\":true},\"runtime\":{\"uikitElementClassAvailable\":true}}}"
}

///|
fn ios_a11y_fixture_cleanup_json() -> String {
  "{\"bridgeDisposed\":true,\"containerDetached\":true,\"containerElementCountAfterDispose\":0,\"leakedProcessesObserved\":false,\"processCleanupBoundary\":\"simulator-runner-validates-launch-exit-status-and-terminates-uninstalls-bundle\",\"registryRemoved\":true,\"retainedBridgeObjectCount\":0,\"retainedElementObjectCount\":0,\"retainedRuntimeObjectCount\":0,\"spawnedProcessCount\":0}"
}

///|
test "iOS accessibility unavailable host emits a deterministic skipped report" {
  let status = ios_a11y_run(4096UL)
  assert_eq(status, 0)
  let report = @utf8.decode_lossy(ios_a11y_report_bytes_export())
  assert_true(
    report.has_prefix(
      "{\"schemaVersion\":1,\"kind\":\"moui-sun-ios-a11y-proof\",\"status\":\"skipped\",\"reason\":\"SKIP: ",
    ),
  )
  assert_true(
    report.has_suffix(
      "\",\"evidenceBoundary\":\"ios-simulator-uikit-runtime-query-action-not-voiceover-not-inspector-not-screen-reader-not-physical-device-L3\"}",
    ),
  )
  assert_true(!report.contains("\"observation\""))
  assert_true(!report.contains("\"repeatDigest\""))
  assert_true(!report.contains("\"status\":\"passed\""))
  let first_bytes = ios_a11y_report_bytes_export()
  assert_eq(ios_a11y_run(4096UL), 0)
  assert_eq(ios_a11y_report_bytes_export(), first_bytes)
}

///|
test "iOS accessibility passed report embeds observation, cleanup, and digest" {
  let extracted = ios_a11y_extract_observation(
    ios_a11y_fixture_observation_json(),
  )
  let observation_raw = match extracted {
    Some((raw, _)) => raw
    None => fail("fixture observation envelope did not validate")
  }
  let cleanup = ios_a11y_fixture_cleanup_json()
  assert_true(ios_a11y_validate_cleanup(cleanup))
  let report = ios_a11y_format_passed_report(observation_raw, cleanup)
  assert_true(
    report.has_prefix(
      "{\"schemaVersion\":1,\"kind\":\"moui-sun-ios-a11y-proof\",\"status\":\"passed\",\"reason\":\"\",\"evidenceBoundary\":\"ios-simulator-uikit-runtime-query-action-not-voiceover-not-inspector-not-screen-reader-not-physical-device-L3\",\"observation\":{",
    ),
  )
  assert_true(report.contains("\"cleanup\":{\"bridgeDisposed\":true"))
  assert_true(report.contains("\"repeatDigest\":\"fnv1a64:"))
  assert_true(report.has_suffix("\"}"))
  let parsed = match ios_a11y_json_object(ios_a11y_parse_json(report)) {
    Some(fields) => fields
    None => fail("fixture passed report did not parse")
  }
  assert_eq(parsed.length(), 7)
  let digest = match parsed.get("repeatDigest") {
    Some(@json.Json::String(value)) => value
    _ => fail("fixture passed report has no repeat digest")
  }
  let digest_value = digest[8:].to_owned()
  let marker = ",\"repeatDigest\":\"fnv1a64:\{digest_value}\"}"
  let suffix_start = report.find(marker)
  let cutoff = match suffix_start {
    Some(index) => index
    None => fail("fixture report did not end with its repeat digest")
  }
  let payload_text = report[:cutoff].to_owned() + "}"
  let expected = ios_a11y_fnv1a64(@utf8.encode(payload_text, bom=false))
  assert_eq(digest_value, expected.to_string())
}

///|
test "iOS accessibility failed report is nonzero and never claims passed" {
  assert_eq(
    ios_a11y_set_report("failed", "FAILED: fixture expectation mismatch"),
    1,
  )
  let report = @utf8.decode_lossy(ios_a11y_report_bytes_export())
  assert_true(report.contains("\"status\":\"failed\""))
  assert_true(report.contains("\"reason\":\"FAILED: fixture"))
  assert_true(!report.contains("\"observation\""))
  assert_true(!report.contains("\"repeatDigest\""))
}
