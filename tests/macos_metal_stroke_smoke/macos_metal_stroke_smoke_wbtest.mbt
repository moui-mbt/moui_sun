///|
test "Metal stroke smoke hashes bytes with standard FNV-1a 64" {
  assert_eq(fnv1a64(Bytes::make(0, 0)), 14695981039346656037UL)
  assert_eq(fnv1a64(Bytes::from_array([97])), 12638187200555641996UL)
  assert_eq(fnv1a64(Bytes::from_array([0, 1, 255])), 15657387632538499263UL)
}

///|
test "Metal stroke smoke compares repeat pixels byte-exactly" {
  let first = Bytes::from_array([1, 2, 3])
  assert_true(pixels_identical(first, first))
  assert_true(pixels_identical(first, Bytes::from_array([1, 2, 3])))
  assert_false(pixels_identical(first, Bytes::from_array([1, 2, 4])))
  assert_false(pixels_identical(first, Bytes::from_array([1, 2])))
}

///|
test "Metal stroke smoke selects exactly the five shared stroke fixtures" {
  let strokes = select_shared_strokes(@proof.sun_gpu_proof_features())
  assert_eq(strokes.length(), 5)
  let ids = shared_stroke_ids()
  let mut index = 0
  for feature in strokes {
    assert_eq(feature.id, ids[index])
    index = index + 1
  }
}
