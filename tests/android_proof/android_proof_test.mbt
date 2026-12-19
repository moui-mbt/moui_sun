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
test "the portable Android text shim reports typed unavailability" {
  assert_true(@android_proof.android_proof_text_check() != 0)
}
