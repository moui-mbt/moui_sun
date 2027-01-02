///|
fn ios_ime_fixture_observation_json() -> String {
  "{\"bridge\":{},\"current\":{},\"runtime\":{},\"steps\":[]}"
}

///|
fn ios_ime_fixture_cleanup_json() -> String {
  "{\"bridgeDisposed\":true,\"callbackErrorCount\":0,\"detachObserved\":true,\"disposedHandleCount\":0,\"processCleanupBoundary\":\"simulator-runner-validates-launch-exit-status-and-terminates-uninstalls-bundle\",\"registryRemoved\":true,\"retainedBridgeObjectCount\":0,\"retainedHandleCount\":0,\"retainedResponderObjectCount\":0}"
}

///|
test "iOS IME unavailable host emits an explicit skipped report with null facts" {
  let status = ios_ime_run(4096UL)
  assert_eq(status, 0)
  let report = @utf8.decode_lossy(ios_ime_report_bytes_export())
  assert_true(
    report.has_prefix(
      "{\"schemaVersion\":1,\"kind\":\"moui-sun-ios-ime-proof\",\"status\":\"skipped\",\"reason\":\"SKIP: ",
    ),
  )
  assert_true(
    report.has_suffix(
      "\",\"evidenceBoundary\":\"ios-uikit-text-input-ime-runtime-not-observed-on-host\",\"observation\":null,\"observationChecksum\":null,\"repeatDigest\":null}",
    ),
  )
  assert_true(!report.contains("\"status\":\"passed\""))
  let first_bytes = ios_ime_report_bytes_export()
  assert_eq(ios_ime_run(4096UL), 0)
  assert_eq(ios_ime_report_bytes_export(), first_bytes)
}

///|
test "iOS IME passed report records observation checksum and repeat digest" {
  let observation_raw = ios_ime_fixture_observation_json()
  let cleanup_raw = ios_ime_fixture_cleanup_json()
  assert_true(ios_ime_validate_cleanup(cleanup_raw))
  let report = ios_ime_format_passed_report(observation_raw, cleanup_raw)
  assert_true(
    report.has_prefix(
      "{\"schemaVersion\":1,\"kind\":\"moui-sun-ios-ime-proof\",\"status\":\"passed\",\"reason\":\"\",\"evidenceBoundary\":\"ios-hosted-simulator-sun-uikit-text-input-ime-bridge-in-process-composition-not-system-keyboard-not-external-ime-not-physical-device-L3\",\"observation\":{",
    ),
  )
  assert_true(report.contains("\"anchor\":{"))
  assert_true(report.contains("\"cleanup\":{\"bridgeDisposed\":true"))
  assert_true(report.contains("\"composition\":{"))
  assert_true(report.contains("\"lifecycle\":{"))
  assert_true(report.contains("\"observationChecksum\":\"fnv1a64:"))
  assert_true(report.has_suffix("\"}"))
  let parsed = match ios_ime_json_object(ios_ime_parse_json(report)) {
    Some(fields) => fields
    None => fail("fixture passed report did not parse")
  }
  assert_eq(parsed.length(), 8)
  let checksum = match parsed.get("observationChecksum") {
    Some(@json.Json::String(value)) => value
    _ => fail("fixture passed report has no observation checksum")
  }
  let digest = match parsed.get("repeatDigest") {
    Some(@json.Json::String(value)) => value
    _ => fail("fixture passed report has no repeat digest")
  }
  let observation_start = ",\"observation\":"
  let observation_end = ",\"observationChecksum\":"
  let observation_marker = match report.find(observation_start) {
    Some(index) => index + observation_start.length()
    None => fail("fixture report has no observation marker")
  }
  let checksum_marker = match report.find(observation_end) {
    Some(index) => index
    None => fail("fixture report has no observation checksum marker")
  }
  let observation = report[observation_marker:checksum_marker].to_owned()
  let expected_checksum = ios_ime_fnv1a64(@utf8.encode(observation, bom=false))
  assert_eq(checksum, "fnv1a64:\{expected_checksum}")
  let digest_marker = ",\"repeatDigest\":\"\{digest}\"}"
  let suffix_start = match report.find(digest_marker) {
    Some(index) => index
    None => fail("fixture report did not end with its repeat digest")
  }
  let payload = report[:suffix_start].to_owned() + "}"
  let expected_digest = ios_ime_fnv1a64(@utf8.encode(payload, bom=false))
  assert_eq(digest, "fnv1a64:\{expected_digest}")
}

///|
test "iOS IME failed report is nonzero and never claims passed" {
  assert_eq(ios_ime_set_failed("FAILED: fixture expectation mismatch"), 1)
  let report = @utf8.decode_lossy(ios_ime_report_bytes_export())
  assert_true(report.contains("\"status\":\"failed\""))
  assert_true(report.contains("\"reason\":\"FAILED: fixture"))
  assert_true(report.contains("\"observation\":null"))
  assert_true(!report.contains("\"status\":\"passed\""))
}
