///|
test "the Android proof scene is the shared native Sun checksum" {
  assert_eq(
    @android_proof.android_proof_scene_checksum(),
    @scene.smoke_native_baseline,
  )
}

///|
test "the Android offscreen proof presents and reads back the baseline frame" {
  assert_eq(@android_proof.android_proof_run_offscreen(), 0)
  assert_eq(
    @android_proof.android_proof_checksum(),
    @scene.smoke_native_baseline,
  )
  assert_eq(
    @android_proof.android_proof_readback_checksum(),
    @scene.smoke_native_baseline,
  )
}

///|
test "the Android proof uses the shared 96x64 scene at 2x logical scale" {
  assert_eq(@scene.smoke_scene_width, 96)
  assert_eq(@scene.smoke_scene_height, 64)
  assert_eq(@android_proof.android_proof_logical_width_export(), 48)
  assert_eq(@android_proof.android_proof_logical_height_export(), 32)
  assert_eq(@android_proof.android_proof_scale_export(), 2.0)
}

///|
test "Android accessibility provider failure diagnostics retain the concrete stage" {
  assert_eq(
    @android_proof.android_a11y_failure_reason(
      "attach_view", "HostRejected(android-view): host View is not attached to a window",
    ),
    "FAILED: attach_view: HostRejected(android-view): host View is not attached to a window",
  )
}

///|
test "the portable Android text shim reports typed unavailability" {
  assert_true(@android_proof.android_proof_text_check() != 0)
}

///|
test "the Android GLES smoke reports a typed probe and repeats its proof when ready" {
  let probe_status = @android_proof.android_gles_probe_status()
  assert_true(probe_status >= 1 && probe_status <= 6)
  if probe_status != 1 {
    let run_status = @android_proof.android_gles_run_proof()
    assert_eq(run_status, probe_status)
    println(
      "SKIP: Android host GLES smoke skipped: typed probe status \{probe_status}",
    )
    return
  }
  assert_eq(@android_proof.android_gles_run_proof(), 0)
  let first_checksum = @android_proof.android_gles_proof_checksum()
  assert_true(first_checksum != 0UL)
  assert_true(@android_proof.android_gles_proof_non_clear() > 0)
  assert_eq(@android_proof.android_gles_run_proof(), 0)
  assert_eq(@android_proof.android_gles_proof_checksum(), first_checksum)
  println(
    "MoUI Android host-simulated GLES smoke passed: fnv1a64=" +
    first_checksum.to_string() +
    " non_clear=" +
    @android_proof.android_gles_proof_non_clear().to_string(),
  )
}
