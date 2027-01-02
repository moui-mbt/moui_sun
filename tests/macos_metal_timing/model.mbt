///|
/// Bounded macOS Metal GPU-command timing model and report schema helpers.
///
/// The evidence boundary records only host-runner Metal command timestamps and
/// CPU submit timing from offscreen RGBA8 render targets. It never claims
/// physical hardware, physical-desktop L3, competitor parity, superiority, or a
/// timing/ADR gate pass. Present latency is explicit unobserved in this slice.
let macos_metal_timing_schema_version : Int32 = 1

///|
let macos_metal_timing_kind : String = "moui-sun-macos-metal-timing"

///|
let macos_metal_timing_boundary : String = "macos-hosted-runner-metal-gpu-timestamp-present-latency-not-physical-hardware-not-physical-desktop-L3"

///|
let macos_metal_timing_device_classification : String = "observed-metal-default-device-identity-not-physical-hardware"

///|
let macos_metal_timing_scene_size_px : Int32 = 512

///|
let macos_metal_timing_present_status : String = "present-latency-unobserved"

///|
let macos_metal_timing_present_reason : String = "no CAMetalLayer drawable/addPresentedHandler presentation path in bounded offscreen slice"

///|
let macos_metal_timing_skip_cleanup_reason : String = "no GPU timing resources or drawable/layer/window were created before the skip"

///|
let macos_metal_timing_skip_created_cleanup_reason : String = "Metal timing resources created before the skip were released before reporting"

///|
let macos_metal_timing_failed_cleanup_reason : String = "probe failed; complete resource cleanup was not verified"

///|
let macos_metal_timing_device_unavailable_reason : String = "Metal default device unavailable on this host"

///|
let macos_metal_timing_context_unavailable_reason : String = "Metal offscreen context unavailable on this host"

///|
let macos_metal_timing_timestamps_unavailable_reason : String = "Metal command-buffer gpuStartTime/gpuEndTime unavailable or invalid"

///|
let macos_metal_timing_gpu_timestamp_unit : String = "host-uptime-seconds"

///|
let macos_metal_timing_cpu_clock_unit : String = "mach-continuous-time-ticks"

///|
let macos_metal_timing_cpu_submit_span : String = "command-buffer creation through commit and waitUntilCompleted"

///|
let macos_metal_timing_statistics_definition : String = "sorted median and nearest-rank p95 (rank = ceil(0.95*n), index = rank-1)"

///|
struct MetalDeviceIdentity {
  name : String
  registry_id : UInt64
  unified_memory : Bool
  low_power : Bool
  removable : Bool
  headless : Bool
  family_mask : Int32
  supported_families : Array[String]
  feature_set_mask : Int32
  supported_feature_sets : Array[String]
  metal_sdk_max_allowed_version : Int32
  metal_sdk_min_required_version : Int32
  clang_major_version : Int32
  clang_minor_version : Int32
  os_version : String
  os_build : String
}

///|
struct MetalEnvironment {
  runner_image : String
  xcode_version : String
  metal_sdk_version : String
  uname : String
}

///|
struct MetalTimingOptions {
  mut warmup : Int32
  mut samples : Int32
  mut runs : Int32
  mut iterations : Int32
  mut deadline_ms : Int32
  mut json_out : String?
}

///|
struct MetalTimingSample {
  gpu_start_seconds : Double
  gpu_end_seconds : Double
  gpu_ms : Double
  cpu_submit_ms : Double
  cpu_start_ticks : UInt64
  cpu_end_ticks : UInt64
  timebase_numerator : UInt64
  timebase_denominator : UInt64
}

///|
struct MetalTimingRun {
  run_index : Int32
  scene : String
  samples : Array[MetalTimingSample]
  gpu_median_ms : Double
  gpu_p95_ms : Double
  cpu_median_ms : Double
  cpu_p95_ms : Double
  hash_a : UInt64
  hash_b : UInt64
  hash_final : UInt64
  non_clear_pixels : Int32
  capture_byte_length : Int32
}

///|
struct MetalSceneStatistics {
  scene : String
  run_count : Int32
  pooled_sample_count : Int32
  gpu_median_ms : Double
  gpu_p95_ms : Double
  cpu_median_ms : Double
  cpu_p95_ms : Double
  correctness_hash : UInt64
  non_clear_pixels : Int32
}

///|
enum MetalIdentityObservation {
  MetalIdentityUnavailable
  MetalIdentityMalformed(String)
  MetalIdentityObserved(MetalDeviceIdentity)
}

///|
struct MacosMetalTimingStopInfo {
  skipped : Bool
  stage : String
  reason : String
}

///|
suberror MacosMetalTimingStop {
  MacosMetalTimingStop(MacosMetalTimingStopInfo)
}

///|
struct MetalProbeOutcome {
  status : String
  stage : String?
  reason : String?
  identity : MetalDeviceIdentity?
  environment : MetalEnvironment
  runs : Array[MetalTimingRun]
  scene_statistics : Array[MetalSceneStatistics]
}

///|
fn macos_metal_timing_scene_ids() -> Array[String] {
  ["rect", "rounded", "gradient", "shadow", "clip", "transform"]
}

///|
fn macos_metal_timing_read_u32_le(bytes : Bytes, offset : Int32) -> Int32 {
  let mut value = 0
  for index in 0..<4 {
    value = value | (bytes[offset + index].to_int() << (index * 8))
  }
  value
}

///|
fn macos_metal_timing_read_u64_le(bytes : Bytes, offset : Int32) -> UInt64 {
  let mut bits : UInt64 = 0UL
  for index in 0..<8 {
    bits = bits | (bytes[offset + index].to_uint64() << (index * 8))
  }
  bits
}

///|
fn macos_metal_timing_read_f64_le(bytes : Bytes, offset : Int32) -> Double {
  macos_metal_timing_read_u64_le(bytes, offset).reinterpret_as_double()
}

///|
fn macos_metal_timing_utf8_slice(
  bytes : Bytes,
  offset : Int32,
  length : Int32,
) -> String {
  @utf8.decode_lossy(bytes[offset:offset + length], ignore_bom=false)
}

///|
fn macos_metal_timing_supported_family_names(mask : Int32) -> Array[String] {
  let names = [
    (1, "Apple1"),
    (2, "Apple2"),
    (4, "Apple3"),
    (8, "Apple4"),
    (16, "Apple5"),
    (32, "Apple6"),
    (64, "Apple7"),
    (128, "Common1"),
    (256, "Common2"),
    (512, "Common3"),
    (1024, "Mac2"),
  ]
  let supported : Array[String] = []
  for (bit, name) in names {
    if (mask & bit) != 0 {
      supported.push(name)
    }
  }
  supported
}

///|
fn macos_metal_timing_supported_feature_set_names(
  mask : Int32,
) -> Array[String] {
  let names = [
    (1, "macOS_GPUFamily1_v1"),
    (2, "macOS_GPUFamily1_v2"),
    (4, "macOS_GPUFamily1_v3"),
    (8, "macOS_GPUFamily1_v4"),
    (16, "macOS_GPUFamily2_v1"),
  ]
  let supported : Array[String] = []
  for (bit, name) in names {
    if (mask & bit) != 0 {
      supported.push(name)
    }
  }
  supported
}

///|
fn macos_metal_timing_decode_identity(
  record : Bytes,
  ffi_code : Int32,
) -> MetalIdentityObservation {
  if record.length() < 436 {
    return MetalIdentityMalformed(
      "device identity record is shorter than 436 bytes",
    )
  }
  if ffi_code != 1 || macos_metal_timing_read_u32_le(record, 0) == 0 {
    return MetalIdentityUnavailable
  }
  if macos_metal_timing_read_u32_le(record, 0) != 1 {
    return MetalIdentityMalformed(
      "device identity record has an invalid status code",
    )
  }
  let registry_id = macos_metal_timing_read_u64_le(record, 4)
  let flags = macos_metal_timing_read_u32_le(record, 12)
  let family_mask = macos_metal_timing_read_u32_le(record, 16)
  let feature_mask = macos_metal_timing_read_u32_le(record, 20)
  let sdk_max = macos_metal_timing_read_u32_le(record, 24)
  let sdk_min = macos_metal_timing_read_u32_le(record, 28)
  let clang_major = macos_metal_timing_read_u32_le(record, 32)
  let clang_minor = macos_metal_timing_read_u32_le(record, 36)
  let name_len = macos_metal_timing_read_u32_le(record, 40)
  let os_version_len = macos_metal_timing_read_u32_le(record, 300)
  let os_build_len = macos_metal_timing_read_u32_le(record, 368)
  if name_len <= 0 ||
    name_len >= 256 ||
    os_version_len <= 0 ||
    os_version_len >= 64 ||
    os_build_len <= 0 ||
    os_build_len >= 64 {
    return MetalIdentityMalformed(
      "device identity text fields have invalid lengths",
    )
  }
  let name = macos_metal_timing_utf8_slice(record, 44, name_len)
  let os_version = macos_metal_timing_utf8_slice(record, 304, os_version_len)
  let os_build = macos_metal_timing_utf8_slice(record, 372, os_build_len)
  if name.is_empty() || os_version.is_empty() || os_build.is_empty() {
    return MetalIdentityMalformed("device identity text fields are empty")
  }
  if sdk_max <= 0 || sdk_min <= 0 || clang_major <= 0 {
    return MetalIdentityMalformed(
      "Metal SDK or clang identity facts are missing",
    )
  }
  if family_mask == 0 || feature_mask == 0 {
    return MetalIdentityMalformed(
      "Metal device exposed no recognized GPU family or feature set",
    )
  }
  let supported_families = macos_metal_timing_supported_family_names(
    family_mask,
  )
  let supported_feature_sets = macos_metal_timing_supported_feature_set_names(
    feature_mask,
  )
  MetalIdentityObserved({
    name,
    registry_id,
    unified_memory: (flags & 1) != 0,
    low_power: (flags & 2) != 0,
    removable: (flags & 4) != 0,
    headless: (flags & 8) != 0,
    family_mask,
    supported_families,
    feature_set_mask: feature_mask,
    supported_feature_sets,
    metal_sdk_max_allowed_version: sdk_max,
    metal_sdk_min_required_version: sdk_min,
    clang_major_version: clang_major,
    clang_minor_version: clang_minor,
    os_version,
    os_build,
  })
}

///|
fn macos_metal_timing_decode_trace(
  trace : Bytes,
) -> Result[MetalTimingSample, String] {
  if trace.length() < 56 {
    return Err("Metal timing trace is shorter than 56 bytes")
  }
  let gpu_start = macos_metal_timing_read_f64_le(trace, 0)
  let gpu_end = macos_metal_timing_read_f64_le(trace, 8)
  let cpu_ms = macos_metal_timing_read_f64_le(trace, 16)
  let cpu_start = macos_metal_timing_read_u64_le(trace, 24)
  let cpu_end = macos_metal_timing_read_u64_le(trace, 32)
  let timebase_num = macos_metal_timing_read_u64_le(trace, 40)
  let timebase_den = macos_metal_timing_read_u64_le(trace, 48)
  if !gpu_start.is_finite() ||
    !gpu_end.is_finite() ||
    gpu_start <= 0.0 ||
    gpu_end <= gpu_start {
    return Err(
      "Metal GPU timestamps are missing, non-finite, or not increasing",
    )
  }
  let gpu_ms = (gpu_end - gpu_start) * 1000.0
  if !gpu_ms.is_finite() || gpu_ms <= 0.0 {
    return Err("Metal GPU duration is non-finite or non-positive")
  }
  let recomputed_gpu_ms = (gpu_end - gpu_start) * 1000.0
  if (gpu_ms - recomputed_gpu_ms).abs() > 0.000001 {
    return Err("Metal GPU duration does not match its raw timestamps")
  }
  if timebase_num == 0UL ||
    timebase_den == 0UL ||
    timebase_num > 4294967295UL ||
    timebase_den > 4294967295UL {
    return Err("Mach timebase numerator/denominator are missing or invalid")
  }
  if cpu_end < cpu_start {
    return Err("Mach CPU submit clock went backwards")
  }
  if !cpu_ms.is_finite() || cpu_ms < 0.0 {
    return Err("CPU submit duration is non-finite or negative")
  }
  let tick_delta = cpu_end - cpu_start
  let expected_cpu_ms = tick_delta.to_double() *
    timebase_num.to_double() /
    timebase_den.to_double() /
    1000000.0
  if !expected_cpu_ms.is_finite() || (cpu_ms - expected_cpu_ms).abs() > 0.001 {
    return Err("CPU submit duration does not match Mach ticks and timebase")
  }
  Ok({
    gpu_start_seconds: gpu_start,
    gpu_end_seconds: gpu_end,
    gpu_ms,
    cpu_submit_ms: cpu_ms,
    cpu_start_ticks: cpu_start,
    cpu_end_ticks: cpu_end,
    timebase_numerator: timebase_num,
    timebase_denominator: timebase_den,
  })
}

///|
fn macos_metal_timing_fnv1a64(bytes : Bytes) -> UInt64 {
  let mut hash : UInt64 = 14695981039346656037UL
  for index in 0..<bytes.length() {
    hash = (hash ^ bytes[index].to_uint64()) * 1099511628211UL
  }
  hash
}

///|
fn macos_metal_timing_bytes_equal(a : Bytes, b : Bytes) -> Bool {
  if a.length() != b.length() {
    return false
  }
  for index in 0..<a.length() {
    if a[index] != b[index] {
      return false
    }
  }
  true
}

///|
fn macos_metal_timing_non_clear_count(
  pixels : Bytes,
  clear : @core.Color,
) -> Int32 {
  let clear_red = (clear.r * 255.0).to_int()
  let clear_green = (clear.g * 255.0).to_int()
  let clear_blue = (clear.b * 255.0).to_int()
  let clear_alpha = (clear.a * 255.0).to_int()
  let mut count = 0
  for index in 0..<(pixels.length() / 4) {
    let offset = index * 4
    if pixels[offset].to_int() != clear_red ||
      pixels[offset + 1].to_int() != clear_green ||
      pixels[offset + 2].to_int() != clear_blue ||
      pixels[offset + 3].to_int() != clear_alpha {
      count = count + 1
    }
  }
  count
}

///|
fn macos_metal_timing_scene_clear(
  scene : GpuTimingScene,
) -> Result[@core.Color, String] {
  match scene.commands.get(0) {
    Some(@core.DrawCommand::Clear(color)) => Ok(color)
    Some(_) => Err("scene \{scene.id} does not start with Clear")
    None => Err("scene \{scene.id} has no commands")
  }
}

///|
fn macos_metal_timing_sorted_copy(values : Array[Double]) -> Array[Double] {
  let sorted = values.copy()
  sorted.sort()
  sorted
}

///|
fn macos_metal_timing_median(values : Array[Double]) -> Double {
  let sorted = macos_metal_timing_sorted_copy(values)
  let count = sorted.length()
  if count == 0 {
    return 0.0
  }
  if count % 2 == 1 {
    sorted[count / 2]
  } else {
    (sorted[count / 2 - 1] + sorted[count / 2]) / 2.0
  }
}

///|
fn macos_metal_timing_p95(values : Array[Double]) -> Double {
  let sorted = macos_metal_timing_sorted_copy(values)
  let count = sorted.length()
  if count == 0 {
    return 0.0
  }
  let rank = (0.95 * count.to_double()).ceil().to_int()
  let clamped = if rank < 1 { 1 } else if rank > count { count } else { rank }
  sorted[clamped - 1]
}

///|
fn macos_metal_timing_double_array(values : Array[Double]) -> @json.Json {
  @json.Json::array(values.map(value => @json.Json::number(value)))
}

///|
fn macos_metal_timing_string_array(values : Array[String]) -> @json.Json {
  @json.Json::array(values.map(value => @json.Json::string(value)))
}

///|
fn macos_metal_timing_u64_string_array(values : Array[UInt64]) -> @json.Json {
  @json.Json::array(values.map(value => @json.Json::string(value.to_string())))
}

///|
fn macos_metal_timing_claims_json() -> @json.Json {
  @json.Json::object({
    "hardwareGpu": @json.Json::boolean(false),
    "physicalDesktopL3": @json.Json::boolean(false),
    "competitorParity": @json.Json::boolean(false),
    "superiority": @json.Json::boolean(false),
    "adrGatePass": @json.Json::boolean(false),
    "timingGatePass": @json.Json::boolean(false),
  })
}

///|
fn macos_metal_timing_present_json() -> @json.Json {
  @json.Json::object({
    "status": @json.Json::string(macos_metal_timing_present_status),
    "reason": @json.Json::string(macos_metal_timing_present_reason),
    "presentMs": @json.Json::null(),
    "layerCreated": @json.Json::boolean(false),
    "windowCreated": @json.Json::boolean(false),
  })
}

///|
fn macos_metal_timing_protocol_json(options : MetalTimingOptions) -> @json.Json {
  @json.Json::object({
    "warmup": @json.Json::number(options.warmup.to_double()),
    "samplesPerRun": @json.Json::number(options.samples.to_double()),
    "runs": @json.Json::number(options.runs.to_double()),
    "iterations": @json.Json::number(options.iterations.to_double()),
    "sceneSizePx": @json.Json::number(
      macos_metal_timing_scene_size_px.to_double(),
    ),
    "scaleFactor": @json.Json::number(1.0),
    "pixelFormat": @json.Json::string("RGBA8Unorm"),
    "sceneOrder": macos_metal_timing_string_array(
      macos_metal_timing_scene_ids(),
    ),
    "correctnessCapturesBeforeTiming": @json.Json::number(2.0),
    "finalCaptureAfterTiming": @json.Json::number(1.0),
    "timeoutBudgetMs": @json.Json::number(options.deadline_ms.to_double()),
    "gpuTimestampUnit": @json.Json::string(
      macos_metal_timing_gpu_timestamp_unit,
    ),
    "cpuClockUnit": @json.Json::string(macos_metal_timing_cpu_clock_unit),
    "cpuSubmitSpan": @json.Json::string(macos_metal_timing_cpu_submit_span),
    "statisticsDefinition": @json.Json::string(
      macos_metal_timing_statistics_definition,
    ),
  })
}

///|
fn macos_metal_timing_identity_json(
  identity : MetalDeviceIdentity,
) -> @json.Json {
  @json.Json::object({
    "name": @json.Json::string(identity.name),
    "registryId": @json.Json::string(identity.registry_id.to_string()),
    "unifiedMemory": @json.Json::boolean(identity.unified_memory),
    "lowPower": @json.Json::boolean(identity.low_power),
    "removable": @json.Json::boolean(identity.removable),
    "headless": @json.Json::boolean(identity.headless),
    "familyMask": @json.Json::number(identity.family_mask.to_double()),
    "supportedFamilies": macos_metal_timing_string_array(
      identity.supported_families,
    ),
    "featureSetMask": @json.Json::number(identity.feature_set_mask.to_double()),
    "supportedFeatureSets": macos_metal_timing_string_array(
      identity.supported_feature_sets,
    ),
    "metalSdkMaxAllowedVersion": @json.Json::number(
      identity.metal_sdk_max_allowed_version.to_double(),
    ),
    "metalSdkMinRequiredVersion": @json.Json::number(
      identity.metal_sdk_min_required_version.to_double(),
    ),
    "clangMajorVersion": @json.Json::number(
      identity.clang_major_version.to_double(),
    ),
    "clangMinorVersion": @json.Json::number(
      identity.clang_minor_version.to_double(),
    ),
    "osVersion": @json.Json::string(identity.os_version),
    "osBuild": @json.Json::string(identity.os_build),
    "classification": @json.Json::string(
      macos_metal_timing_device_classification,
    ),
    "hardwareGpuProven": @json.Json::boolean(false),
  })
}

///|
fn macos_metal_timing_environment_json(
  environment : MetalEnvironment,
) -> @json.Json {
  @json.Json::object({
    "runnerImage": @json.Json::string(environment.runner_image),
    "xcodeVersion": @json.Json::string(environment.xcode_version),
    "metalSdkVersion": @json.Json::string(environment.metal_sdk_version),
    "uname": @json.Json::string(environment.uname),
  })
}

///|
fn macos_metal_timing_timebase_json(sample : MetalTimingSample) -> @json.Json {
  @json.Json::object({
    "numerator": @json.Json::number(sample.timebase_numerator.to_double()),
    "denominator": @json.Json::number(sample.timebase_denominator.to_double()),
    "gpuTimestampUnit": @json.Json::string(
      macos_metal_timing_gpu_timestamp_unit,
    ),
    "cpuClockUnit": @json.Json::string(macos_metal_timing_cpu_clock_unit),
  })
}

///|
fn macos_metal_timing_cleanup_json() -> @json.Json {
  @json.Json::object({
    "contextReleased": @json.Json::boolean(true),
    "commandBufferReleased": @json.Json::boolean(true),
    "textureReleased": @json.Json::boolean(true),
    "deviceReleased": @json.Json::boolean(true),
    "drawableCreated": @json.Json::boolean(false),
    "layerCreated": @json.Json::boolean(false),
    "windowCreated": @json.Json::boolean(false),
    "complete": @json.Json::boolean(true),
  })
}

///|
fn macos_metal_timing_run_json(run : MetalTimingRun) -> @json.Json {
  let gpu_start : Array[Double] = []
  let gpu_end : Array[Double] = []
  let gpu_ms : Array[Double] = []
  let cpu_ms : Array[Double] = []
  let cpu_start : Array[UInt64] = []
  let cpu_end : Array[UInt64] = []
  for sample in run.samples {
    gpu_start.push(sample.gpu_start_seconds)
    gpu_end.push(sample.gpu_end_seconds)
    gpu_ms.push(sample.gpu_ms)
    cpu_ms.push(sample.cpu_submit_ms)
    cpu_start.push(sample.cpu_start_ticks)
    cpu_end.push(sample.cpu_end_ticks)
  }
  let first_sample = match run.samples.get(0) {
    Some(sample) => sample
    None => abort("macos metal timing: run has no samples")
  }
  @json.Json::object({
    "runIndex": @json.Json::number(run.run_index.to_double()),
    "scene": @json.Json::string(run.scene),
    "width": @json.Json::number(macos_metal_timing_scene_size_px.to_double()),
    "height": @json.Json::number(macos_metal_timing_scene_size_px.to_double()),
    "scaleFactor": @json.Json::number(1.0),
    "gpuStartSeconds": macos_metal_timing_double_array(gpu_start),
    "gpuEndSeconds": macos_metal_timing_double_array(gpu_end),
    "gpuMs": macos_metal_timing_double_array(gpu_ms),
    "cpuSubmitMs": macos_metal_timing_double_array(cpu_ms),
    "cpuStartMachTicks": macos_metal_timing_u64_string_array(cpu_start),
    "cpuEndMachTicks": macos_metal_timing_u64_string_array(cpu_end),
    "timebase": macos_metal_timing_timebase_json(first_sample),
    "gpuMedianMs": @json.Json::number(run.gpu_median_ms),
    "gpuP95Ms": @json.Json::number(run.gpu_p95_ms),
    "cpuMedianMs": @json.Json::number(run.cpu_median_ms),
    "cpuP95Ms": @json.Json::number(run.cpu_p95_ms),
    "sampleCount": @json.Json::number(run.samples.length().to_double()),
    "correctness": @json.Json::object({
      "hashA": @json.Json::string(run.hash_a.to_string()),
      "hashB": @json.Json::string(run.hash_b.to_string()),
      "hashFinal": @json.Json::string(run.hash_final.to_string()),
      "nonClearPixelCount": @json.Json::number(run.non_clear_pixels.to_double()),
      "byteIdentical": @json.Json::boolean(true),
      "repeatIdentical": @json.Json::boolean(true),
      "captureByteLength": @json.Json::number(
        run.capture_byte_length.to_double(),
      ),
    }),
    "cleanup": macos_metal_timing_cleanup_json(),
  })
}

///|
fn macos_metal_timing_scene_statistics_json(
  stats : MetalSceneStatistics,
) -> @json.Json {
  @json.Json::object({
    "scene": @json.Json::string(stats.scene),
    "runCount": @json.Json::number(stats.run_count.to_double()),
    "pooledSampleCount": @json.Json::number(
      stats.pooled_sample_count.to_double(),
    ),
    "gpuMedianMs": @json.Json::number(stats.gpu_median_ms),
    "gpuP95Ms": @json.Json::number(stats.gpu_p95_ms),
    "cpuMedianMs": @json.Json::number(stats.cpu_median_ms),
    "cpuP95Ms": @json.Json::number(stats.cpu_p95_ms),
    "correctnessHash": @json.Json::string(stats.correctness_hash.to_string()),
    "nonClearPixelCount": @json.Json::number(stats.non_clear_pixels.to_double()),
    "repeatIdentical": @json.Json::boolean(true),
    "presentLatency": @json.Json::object({
      "status": @json.Json::string(macos_metal_timing_present_status),
      "reason": @json.Json::string(macos_metal_timing_present_reason),
      "presentMs": @json.Json::null(),
      "presentMedianMs": @json.Json::null(),
      "presentP95Ms": @json.Json::null(),
    }),
  })
}

///|
fn macos_metal_timing_passed_report_json(
  options : MetalTimingOptions,
  identity : MetalDeviceIdentity,
  environment : MetalEnvironment,
  runs : Array[MetalTimingRun],
  scene_statistics : Array[MetalSceneStatistics],
) -> String {
  @json.Json::object({
    "schemaVersion": @json.Json::number(
      macos_metal_timing_schema_version.to_double(),
    ),
    "kind": @json.Json::string(macos_metal_timing_kind),
    "status": @json.Json::string("passed"),
    "backend": @json.Json::string("metal"),
    "evidenceBoundary": @json.Json::string(macos_metal_timing_boundary),
    "deviceIdentity": macos_metal_timing_identity_json(identity),
    "environment": macos_metal_timing_environment_json(environment),
    "protocol": macos_metal_timing_protocol_json(options),
    "claims": macos_metal_timing_claims_json(),
    "pairedRatio": @json.Json::null(),
    "presentLatency": macos_metal_timing_present_json(),
    "scenes": macos_metal_timing_string_array(macos_metal_timing_scene_ids()),
    "runs": @json.Json::array(runs.map(run => macos_metal_timing_run_json(run))),
    "sceneStatistics": @json.Json::array(
      scene_statistics.map(stats => {
        macos_metal_timing_scene_statistics_json(stats)
      }),
    ),
    "cleanup": macos_metal_timing_cleanup_json(),
  }).stringify(indent=2) +
  "\n"
}

///|
fn macos_metal_timing_terminal_report_json(
  options : MetalTimingOptions,
  outcome : MetalProbeOutcome,
) -> String {
  let status = outcome.status
  let stage = match outcome.stage {
    Some(value) => value
    None => "internal"
  }
  let reason = match outcome.reason {
    Some(value) => value
    None => "probe did not supply a terminal reason"
  }
  let identity_json = match outcome.identity {
    Some(identity) => macos_metal_timing_identity_json(identity)
    None => @json.Json::null()
  }
  let cleanup_json = if status == "skipped" {
    let resources_created = stage != "metal-device"
    @json.Json::object({
      "complete": @json.Json::boolean(true),
      "resourcesCreated": @json.Json::boolean(resources_created),
      "reason": @json.Json::string(
        if resources_created {
          macos_metal_timing_skip_created_cleanup_reason
        } else {
          macos_metal_timing_skip_cleanup_reason
        },
      ),
    })
  } else {
    @json.Json::object({
      "complete": @json.Json::boolean(false),
      "reason": @json.Json::string(macos_metal_timing_failed_cleanup_reason),
    })
  }
  @json.Json::object({
    "schemaVersion": @json.Json::number(
      macos_metal_timing_schema_version.to_double(),
    ),
    "kind": @json.Json::string(macos_metal_timing_kind),
    "status": @json.Json::string(status),
    "backend": @json.Json::string("metal"),
    "evidenceBoundary": @json.Json::string(macos_metal_timing_boundary),
    "stage": @json.Json::string(stage),
    "reason": @json.Json::string(reason),
    "deviceIdentity": identity_json,
    "environment": macos_metal_timing_environment_json(outcome.environment),
    "protocol": macos_metal_timing_protocol_json(options),
    "claims": macos_metal_timing_claims_json(),
    "pairedRatio": @json.Json::null(),
    "presentLatency": macos_metal_timing_present_json(),
    "scenes": macos_metal_timing_string_array(macos_metal_timing_scene_ids()),
    "runs": @json.Json::array([]),
    "sceneStatistics": @json.Json::array([]),
    "cleanup": cleanup_json,
  }).stringify(indent=2) +
  "\n"
}
