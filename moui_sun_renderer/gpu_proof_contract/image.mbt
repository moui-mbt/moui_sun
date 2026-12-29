///|
/// One decoded image ready for a single native texture upload. `pixels` is
/// tightly packed top-down RGBA8, exactly `width * height * 4` bytes.
#derive(Eq, Debug)
pub struct SunGpuDecodedImage {
  width : Int32
  height : Int32
  pixels : Bytes
}

///|
/// Decode the PNG/BMP/JPEG byte payloads the CPU raster route accepts into
/// tightly packed RGBA8. Format detection prefers the payload magic bytes and
/// falls back to trying each decoder in turn, so a source whose extension or
/// media type is missing still decodes. Anything else returns `None` and the
/// caller keeps the frame on the one-shot CPU fallback.
pub fn sun_gpu_decode_image_bytes(data : Bytes) -> SunGpuDecodedImage? {
  if data.length() >= 8 &&
    data[0] == 137 &&
    data[1] == 80 &&
    data[2] == 78 &&
    data[3] == 71 &&
    data[4] == 13 &&
    data[5] == 10 &&
    data[6] == 26 &&
    data[7] == 10 {
    sun_gpu_decode_png(data)
  } else if data.length() >= 2 && data[0] == 66 && data[1] == 77 {
    sun_gpu_decode_bmp(data)
  } else if data.length() >= 2 && data[0] == 255 && data[1] == 216 {
    sun_gpu_decode_jpeg(data)
  } else {
    match sun_gpu_decode_png(data) {
      Some(decoded) => Some(decoded)
      None =>
        match sun_gpu_decode_bmp(data) {
          Some(decoded) => Some(decoded)
          None => sun_gpu_decode_jpeg(data)
        }
    }
  }
}

///|
fn sun_gpu_decode_png(data : Bytes) -> SunGpuDecodedImage? {
  match @sun_graphics.Pixmap::from_png_bytes(data) {
    Ok(pixmap) =>
      Some({
        width: pixmap.get_width(),
        height: pixmap.get_height(),
        pixels: pixmap.to_rgba_bytes(),
      })
    Err(_) => None
  }
}

///|
fn sun_gpu_decode_bmp(data : Bytes) -> SunGpuDecodedImage? {
  match @sun_graphics.Pixmap::from_bmp_bytes(data) {
    Ok(pixmap) =>
      Some({
        width: pixmap.get_width(),
        height: pixmap.get_height(),
        pixels: pixmap.to_rgba_bytes(),
      })
    Err(_) => None
  }
}

///|
fn sun_gpu_decode_jpeg(data : Bytes) -> SunGpuDecodedImage? {
  let decoded = @image.decode_jpeg(data) catch { _ => return None }
  if decoded.width <= 0 ||
    decoded.height <= 0 ||
    decoded.data.length() < decoded.width * decoded.height * 4 {
    return None
  }
  Some({ width: decoded.width, height: decoded.height, pixels: decoded.data, })
}

///|
/// A frame takes the GPU image path only when it carries exactly one
/// `DrawImage` run. Two images would need a second texture upload the native
/// proof draw does not have, and a frame with none has no texture to upload.
/// Every other command must already pass the backend's visual gate.
pub fn sun_gpu_single_image_frame(
  commands : Array[@core.DrawCommand],
) -> @core.ImageRun? {
  let mut found : @core.ImageRun? = None
  for command in commands {
    match command {
      @core.DrawImage(run) =>
        match found {
          Some(_) => return None
          None => found = Some(run)
        }
      _ => ()
    }
  }
  found
}
