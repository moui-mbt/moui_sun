///|
test "Metal shared smoke hashes bytes with standard FNV-1a 64" {
  assert_eq(@metal.metal_fnv1a64(Bytes::make(0, 0)), 14695981039346656037UL)
  assert_eq(
    @metal.metal_fnv1a64(Bytes::from_array([97])),
    12638187200555641996UL,
  )
  assert_eq(
    @metal.metal_fnv1a64(Bytes::from_array([0, 1, 255])),
    15657387632538499263UL,
  )
}

///|
test "Metal shared smoke compares repeat pixels byte-exactly" {
  let first = Bytes::from_array([1, 2, 3])
  assert_true(pixels_identical(first, first))
  assert_true(pixels_identical(first, Bytes::from_array([1, 2, 3])))
  assert_false(pixels_identical(first, Bytes::from_array([1, 2, 4])))
  assert_false(pixels_identical(first, Bytes::from_array([1, 2])))
}

///|
test "Metal shared smoke selects exactly the ten geometric fixtures in order" {
  let selected = select_geometric_features(@proof.sun_gpu_proof_features())
  assert_eq(selected.length(), 10)
  let ids = expected_geometric_ids()
  let mut index = 0
  for feature in selected {
    assert_eq(feature.id, ids[index])
    assert_eq(feature.probes.length(), expected_probe_count(feature.id))
    index = index + 1
  }
  let texture = @proof.sun_gpu_texture_proof_fixture()
  assert_eq(texture.probes.length(), 12)
}
