///|
test "smoke scene matches the native reference checksum on every CPU target" {
  let renderer = @renderer.Renderer::new(
    @graphics.Canvas::new(smoke_scene_width, smoke_scene_height),
  )
  let face = match @text.FontFace::from_bytes(smoke_font_bytes()) {
    Ok(face) => face
    Err(_) => abort("smoke font fixture failed to parse")
  }
  match draw_smoke_scene(renderer, face, smoke_image_bytes()) {
    Ok(_) => ()
    Err(_) => abort("smoke scene failed to render")
  }
  assert_eq(smoke_canvas_checksum(renderer.get_canvas()), smoke_native_baseline)
}

///|
test "smoke font and image fixtures stay deterministic" {
  let font = smoke_font_bytes()
  let image = smoke_image_bytes()
  assert_eq(font.length(), 556)
  assert_eq(image.length(), 144)
  assert_eq(smoke_asset_hash(font), 17054764229525682838UL)
  assert_eq(smoke_asset_hash(image), 5414543918483125521UL)
}
