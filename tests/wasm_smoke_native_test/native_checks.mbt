///|
test "native smoke scene matches the checked-in reference checksum" {
  let renderer = @renderer.Renderer::new(
    @graphics.Canvas::new(@scene.smoke_scene_width, @scene.smoke_scene_height),
  )
  let face = match @text.FontFace::from_bytes(@scene.smoke_font_bytes()) {
    Ok(face) => face
    Err(_) => abort("smoke font fixture failed to parse")
  }
  match @scene.draw_smoke_scene(renderer, face, @scene.smoke_image_bytes()) {
    Ok(_) => ()
    Err(_) => abort("smoke scene failed to render")
  }
  assert_eq(
    @scene.smoke_canvas_checksum(renderer.get_canvas()),
    @scene.smoke_native_baseline,
  )
}
