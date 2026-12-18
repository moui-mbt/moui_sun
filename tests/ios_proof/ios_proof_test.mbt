///|
test "the iOS proof scene is the shared native Sun checksum" {
  assert_eq(@ios_proof.ios_proof_scene_checksum(), @scene.smoke_native_baseline)
}

///|
test "the iOS proof uses the shared 96x64 scene at 2x logical scale" {
  assert_eq(@scene.smoke_scene_width, 96)
  assert_eq(@scene.smoke_scene_height, 64)
}
