///|
fn native_smoke_canvas() -> @graphics.Canvas {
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
  renderer.get_canvas()
}

///|
fn smoke_dump_dir(args : Array[String]) -> String? {
  let mut index = 1
  while index + 1 < args.length() {
    if args[index] == "--dump-assets" {
      return Some(args[index + 1])
    }
    index = index + 1
  }
  None
}

///|
fn smoke_dump_assets(dir : String) -> Unit {
  try {
    @fs.write_bytes_to_file(dir + "/font.ttf", @scene.smoke_font_bytes())
    @fs.write_bytes_to_file(dir + "/image.rgba", @scene.smoke_image_bytes())
  } catch {
    _ => abort("smoke asset dump failed")
  }
}

///|
fn main {
  match smoke_dump_dir(@env.args()) {
    Some(dir) => smoke_dump_assets(dir)
    None => ()
  }
  let canvas = native_smoke_canvas()
  let checksum = @scene.smoke_canvas_checksum(canvas)
  println(
    "{\"target\":\"native\",\"width\":\{@scene.smoke_scene_width},\"height\":\{@scene.smoke_scene_height},\"checksum\":\"\{checksum}\"}",
  )
}
