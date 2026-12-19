///|
test "the HarmonyOS proof scene is the shared native Sun checksum" {
  assert_eq(
    @harmonyos_proof.harmonyos_proof_scene_checksum(),
    @scene.smoke_native_baseline,
  )
}

///|
test "the HarmonyOS proof uses the shared 96x64 scene at 2x logical scale" {
  assert_eq(@scene.smoke_scene_width, 96)
  assert_eq(@scene.smoke_scene_height, 64)
}
