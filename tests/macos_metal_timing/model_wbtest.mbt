///|
fn macos_metal_test_write_u64_into(
  bytes : Array[Byte],
  offset : Int32,
  value : UInt64,
) -> Unit {
  for index in 0..<8 {
    bytes[offset + index] = (value >> (index * 8)).land(255UL).to_byte()
  }
}

///|
fn macos_metal_test_write_u32_into(
  bytes : Array[Byte],
  offset : Int32,
  value : UInt32,
) -> Unit {
  for index in 0..<4 {
    bytes[offset + index] = (value >> (index * 8)).land(255U).to_byte()
  }
}

///|
fn macos_metal_test_trace(
  gpu_start : Double,
  gpu_end : Double,
  cpu_ms : Double,
  cpu_start : UInt64,
  cpu_end : UInt64,
  numerator : UInt64,
  denominator : UInt64,
) -> Bytes {
  let trace : Array[Byte] = Array::make(56, 0)
  macos_metal_test_write_u64_into(trace, 0, gpu_start.reinterpret_as_uint64())
  macos_metal_test_write_u64_into(trace, 8, gpu_end.reinterpret_as_uint64())
  macos_metal_test_write_u64_into(trace, 16, cpu_ms.reinterpret_as_uint64())
  macos_metal_test_write_u64_into(trace, 24, cpu_start)
  macos_metal_test_write_u64_into(trace, 32, cpu_end)
  macos_metal_test_write_u64_into(trace, 40, numerator)
  macos_metal_test_write_u64_into(trace, 48, denominator)
  Bytes::from_array(trace)
}

///|
fn macos_metal_test_identity_record(
  status : UInt32,
  name : String,
  os_version : String,
  os_build : String,
) -> Bytes {
  let record : Array[Byte] = Array::make(436, 0)
  macos_metal_test_write_u32_into(record, 0, status)
  macos_metal_test_write_u32_into(record, 12, 1U)
  macos_metal_test_write_u32_into(record, 16, 1U | 1024U)
  macos_metal_test_write_u32_into(record, 20, 1U | 16U)
  macos_metal_test_write_u32_into(record, 24, 150400U)
  macos_metal_test_write_u32_into(record, 28, 130000U)
  macos_metal_test_write_u32_into(record, 32, 17U)
  macos_metal_test_write_u32_into(record, 36, 0U)
  let name_bytes = @utf8.encode(name)
  for index in 0..<name_bytes.length() {
    record[44 + index] = name_bytes[index]
  }
  macos_metal_test_write_u32_into(
    record,
    40,
    name_bytes.length().reinterpret_as_uint(),
  )
  let version_bytes = @utf8.encode(os_version)
  for index in 0..<version_bytes.length() {
    record[304 + index] = version_bytes[index]
  }
  macos_metal_test_write_u32_into(
    record,
    300,
    version_bytes.length().reinterpret_as_uint(),
  )
  let build_bytes = @utf8.encode(os_build)
  for index in 0..<build_bytes.length() {
    record[372 + index] = build_bytes[index]
  }
  macos_metal_test_write_u32_into(
    record,
    368,
    build_bytes.length().reinterpret_as_uint(),
  )
  Bytes::from_array(record)
}

///|
fn macos_metal_test_sample(offset_ms : Double) -> MetalTimingSample {
  {
    gpu_start_seconds: 100.0 + offset_ms / 1000.0,
    gpu_end_seconds: 100.0 + (offset_ms + 1.5) / 1000.0,
    gpu_ms: 1.5,
    cpu_submit_ms: 2.0 + offset_ms,
    cpu_start_ticks: 1000UL + (offset_ms * 1000000.0).to_uint64(),
    cpu_end_ticks: 1000UL + ((offset_ms + 2.0) * 1000000.0).to_uint64(),
    timebase_numerator: 1UL,
    timebase_denominator: 1UL,
  }
}

///|
fn macos_metal_test_trace_rejected(trace : Bytes) -> Bool {
  match macos_metal_timing_decode_trace(trace) {
    Ok(_) => false
    Err(_) => true
  }
}

///|
fn macos_metal_test_identity() -> MetalDeviceIdentity {
  {
    name: "Test Metal Device",
    registry_id: 123456789UL,
    unified_memory: true,
    low_power: false,
    removable: false,
    headless: true,
    family_mask: 1025,
    supported_families: ["Apple1", "Mac2"],
    feature_set_mask: 17,
    supported_feature_sets: ["macOS_GPUFamily1_v1", "macOS_GPUFamily2_v1"],
    metal_sdk_max_allowed_version: 150400,
    metal_sdk_min_required_version: 130000,
    clang_major_version: 17,
    clang_minor_version: 0,
    os_version: "15.0.0",
    os_build: "24A100",
  }
}

///|
fn macos_metal_test_environment() -> MetalEnvironment {
  {
    runner_image: "macos-15-arm64",
    xcode_version: "Xcode 17.0",
    metal_sdk_version: "15.4",
    uname: "Darwin 24.0.0 arm64",
  }
}

///|
test "Metal timing trace decodes raw GPU timestamps and Mach CPU ticks" {
  let trace = macos_metal_test_trace(
    100.0, 100.001, 1.0, 1000UL, 1001000UL, 1UL, 1UL,
  )
  match macos_metal_timing_decode_trace(trace) {
    Ok(sample) => {
      assert_eq(sample.gpu_start_seconds, 100.0)
      assert_eq(sample.gpu_end_seconds, 100.001)
      assert_true((sample.gpu_ms - 1.0).abs() <= 0.000001)
      assert_eq(sample.cpu_submit_ms, 1.0)
      assert_eq(sample.cpu_start_ticks, 1000UL)
      assert_eq(sample.cpu_end_ticks, 1001000UL)
      assert_eq(sample.timebase_numerator, 1UL)
      assert_eq(sample.timebase_denominator, 1UL)
    }
    Err(message) => fail("valid trace rejected: \{message}")
  }
}

///|
test "Metal timing trace rejects missing, negative, non-finite, or backwards timestamps" {
  let short_trace = Bytes::make(55, 0)
  assert_true(macos_metal_test_trace_rejected(short_trace))
  let negative = macos_metal_test_trace(
    -1.0, 1.0, 1.0, 1000UL, 1001000UL, 1UL, 1UL,
  )
  assert_true(macos_metal_test_trace_rejected(negative))
  let backwards = macos_metal_test_trace(
    1.0, 1.0, 1.0, 1000UL, 1001000UL, 1UL, 1UL,
  )
  assert_true(macos_metal_test_trace_rejected(backwards))
  let nan_start = macos_metal_test_trace(
    0x7FF8000000000001UL.reinterpret_as_double(),
    1.0,
    1.0,
    1000UL,
    1001000UL,
    1UL,
    1UL,
  )
  assert_true(macos_metal_test_trace_rejected(nan_start))
  let infinite_end = macos_metal_test_trace(
    1.0,
    0x7FF0000000000000UL.reinterpret_as_double(),
    1.0,
    1000UL,
    1001000UL,
    1UL,
    1UL,
  )
  assert_true(macos_metal_test_trace_rejected(infinite_end))
}

///|
test "Metal timing trace rejects malformed CPU submit and timebase fields" {
  let bad_timebase = macos_metal_test_trace(
    1.0, 1.001, 1.0, 1000UL, 1001000UL, 0UL, 1UL,
  )
  assert_true(macos_metal_test_trace_rejected(bad_timebase))
  let backwards_cpu = macos_metal_test_trace(
    1.0, 1.001, 1.0, 1001000UL, 1000UL, 1UL, 1UL,
  )
  assert_true(macos_metal_test_trace_rejected(backwards_cpu))
  let negative_cpu = macos_metal_test_trace(
    1.0, 1.001, -1.0, 1000UL, 1001000UL, 1UL, 1UL,
  )
  assert_true(macos_metal_test_trace_rejected(negative_cpu))
  let mismatched = macos_metal_test_trace(
    1.0, 1.001, 2.5, 1000UL, 1001000UL, 1UL, 1UL,
  )
  assert_true(macos_metal_test_trace_rejected(mismatched))
}

///|
test "Metal timing statistics use sorted median and nearest-rank p95" {
  let values = [5.0, 1.0, 4.0, 2.0, 3.0, 7.0, 6.0]
  assert_eq(macos_metal_timing_median(values), 4.0)
  assert_eq(macos_metal_timing_p95(values), 7.0)
  assert_eq(macos_metal_timing_median([10.0, 2.0]), 6.0)
  assert_eq(macos_metal_timing_median([]), 0.0)
  let sorted = macos_metal_timing_sorted_copy(values)
  assert_eq(sorted[0], 1.0)
  assert_eq(values[0], 5.0)
  let twenty : Array[Double] = []
  for index in 0..<20 {
    twenty.push((index + 1).to_double())
  }
  assert_eq(macos_metal_timing_p95(twenty), 19.0)
}

///|
test "Metal timing checksum and non-clear readback facts are invariant" {
  assert_eq(macos_metal_timing_fnv1a64(b""), 14695981039346656037UL)
  assert_eq(macos_metal_timing_fnv1a64(b"abc"), 16654208175385433931UL)
  let capture_a = Bytes::from_array([0, 0, 0, 0, 10, 0, 0, 0])
  let capture_b = Bytes::from_array([0, 0, 0, 0, 10, 0, 0, 0])
  assert_true(macos_metal_timing_bytes_equal(capture_a, capture_b))
  assert_eq(
    macos_metal_timing_fnv1a64(capture_a),
    macos_metal_timing_fnv1a64(capture_b),
  )
  let clear = @core.Color::rgba(r=0.0, g=0.0, b=0.0, a=0.0)
  assert_eq(macos_metal_timing_non_clear_count(capture_a, clear), 1)
  let blank = Bytes::from_array([0, 0, 0, 0, 0, 0, 0, 0])
  assert_eq(macos_metal_timing_non_clear_count(blank, clear), 0)
}

///|
test "Metal device identity decodes observed metadata and rejects malformed records" {
  let record = macos_metal_test_identity_record(
    1U, "Test Metal Device", "15.0.0", "24A100",
  )
  match macos_metal_timing_decode_identity(record, 1) {
    MetalIdentityObserved(identity) => {
      assert_eq(identity.name, "Test Metal Device")
      assert_eq(identity.registry_id, 0UL)
      assert_true(identity.unified_memory)
      assert_eq(identity.family_mask, 1025)
      assert_eq(identity.supported_families, ["Apple1", "Mac2"])
      assert_eq(identity.feature_set_mask, 17)
      assert_eq(identity.supported_feature_sets, [
        "macOS_GPUFamily1_v1", "macOS_GPUFamily2_v1",
      ])
      assert_eq(identity.metal_sdk_max_allowed_version, 150400)
      assert_eq(identity.os_version, "15.0.0")
      assert_eq(identity.os_build, "24A100")
    }
    _ => fail("valid identity record rejected")
  }
  let unavailable = macos_metal_timing_decode_identity(Bytes::make(436, 0), 0)
  match unavailable {
    MetalIdentityUnavailable => ()
    _ => fail("FFI zero must decode as device unavailable")
  }
  let bad_status = macos_metal_test_identity_record(
    2U, "Test Metal Device", "15.0.0", "24A100",
  )
  match macos_metal_timing_decode_identity(bad_status, 1) {
    MetalIdentityMalformed(_) => ()
    _ => fail("non-one status must decode as malformed")
  }
  let short_record = Bytes::make(435, 0)
  match macos_metal_timing_decode_identity(short_record, 1) {
    MetalIdentityMalformed(_) => ()
    _ => fail("short identity record must decode as malformed")
  }
}

///|
test "Metal timing report builders keep honest boundary, claims, and cleanup" {
  let options = {
    warmup: 1,
    samples: 7,
    runs: 2,
    iterations: 1,
    deadline_ms: 90000,
    json_out: None,
  }
  let identity = macos_metal_test_identity()
  let environment = macos_metal_test_environment()
  let runs : Array[MetalTimingRun] = []
  for run_index in 0..<2 {
    // The test report builder only checks JSON shape; values are synthetic.
    let samples : Array[MetalTimingSample] = []
    for sample_index in 0..<7 {
      samples.push(macos_metal_test_sample(sample_index.to_double()))
    }
    for scene in macos_metal_timing_scene_ids() {
      runs.push({
        run_index: run_index + 1,
        scene,
        samples,
        gpu_median_ms: 1.5,
        gpu_p95_ms: 1.5,
        cpu_median_ms: 5.0,
        cpu_p95_ms: 9.0,
        hash_a: 16654208175385433931UL,
        hash_b: 16654208175385433931UL,
        hash_final: 16654208175385433931UL,
        non_clear_pixels: 20000,
        capture_byte_length: 1048576,
      })
    }
  }
  let stats : Array[MetalSceneStatistics] = macos_metal_timing_scene_ids().map(scene => {
    scene,
    run_count: 2,
    pooled_sample_count: 14,
    gpu_median_ms: 1.5,
    gpu_p95_ms: 1.5,
    cpu_median_ms: 5.0,
    cpu_p95_ms: 9.0,
    correctness_hash: 16654208175385433931UL,
    non_clear_pixels: 20000,
  })
  let passed = macos_metal_timing_passed_report_json(
    options, identity, environment, runs, stats,
  )
  assert_true(passed.contains(macos_metal_timing_boundary))
  assert_true(passed.contains("\"status\": \"passed\""))
  assert_true(passed.contains("\"presentMs\": null"))
  assert_true(passed.contains("\"hardwareGpu\": false"))
  assert_true(passed.contains("\"timingGatePass\": false"))
  let skipped_outcome : MetalProbeOutcome = {
    status: "skipped",
    stage: Some("metal-device"),
    reason: Some(macos_metal_timing_device_unavailable_reason),
    identity: None,
    environment,
    runs: [],
    scene_statistics: [],
  }
  let skipped = macos_metal_timing_terminal_report_json(
    options, skipped_outcome,
  )
  assert_true(skipped.contains("\"status\": \"skipped\""))
  assert_true(skipped.contains("\"resourcesCreated\": false"))
  assert_true(skipped.contains("\"presentMs\": null"))
  assert_true(skipped.contains("\"runs\": []"))
  let timestamp_skip_outcome : MetalProbeOutcome = {
    status: "skipped",
    stage: Some("metal-command-timestamps"),
    reason: Some(macos_metal_timing_timestamps_unavailable_reason),
    identity: Some(identity),
    environment,
    runs: [],
    scene_statistics: [],
  }
  let timestamp_skip = macos_metal_timing_terminal_report_json(
    options, timestamp_skip_outcome,
  )
  assert_true(timestamp_skip.contains("\"resourcesCreated\": true"))
  let failed_outcome : MetalProbeOutcome = {
    status: "failed",
    stage: Some("timed-draw"),
    reason: Some("Metal timed draw failed"),
    identity: Some(identity),
    environment,
    runs: [],
    scene_statistics: [],
  }
  let failed = macos_metal_timing_terminal_report_json(options, failed_outcome)
  assert_true(failed.contains("\"status\": \"failed\""))
  assert_true(failed.contains(macos_metal_timing_failed_cleanup_reason))
  assert_true(failed.contains("\"complete\": false"))
}
