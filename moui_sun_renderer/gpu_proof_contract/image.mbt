///|
/// One decoded image ready for a native texture upload. `pixels` is
/// tightly packed top-down RGBA8, exactly `width * height * 4` bytes.
#derive(Eq, Debug)
pub struct SunGpuDecodedImage {
  width : Int32
  height : Int32
  pixels : Bytes
}

///|
/// Construct a decoded image payload without re-running a codec. Callers such
/// as native validation probes use this to supply intentionally malformed
/// payloads that the backend must reject before any pixel write.
pub fn SunGpuDecodedImage::new(
  width : Int32,
  height : Int32,
  pixels : Bytes,
) -> SunGpuDecodedImage {
  SunGpuDecodedImage::{ width, height, pixels, }
}

///|
/// The bounded `DrawImage` frame contract supports one or two distinct decoded
/// textures. The array preserves command order: index zero is native texture
/// slot 0 and index one is slot 1.
#derive(Eq, Debug)
pub struct SunGpuBoundedImageFrame {
  runs : Array[@core.ImageRun]
}

///|
pub fn SunGpuBoundedImageFrame::runs(
  self : SunGpuBoundedImageFrame,
) -> Array[@core.ImageRun] {
  self.runs
}

///|
pub let sun_gpu_bounded_image_frame_limit : Int32 = 2

///|
fn sun_gpu_decoded_image_valid(decoded : SunGpuDecodedImage) -> Bool {
  if decoded.width <= 0 || decoded.height <= 0 {
    return false
  }
  let expected = decoded.width.to_uint64() * decoded.height.to_uint64() * 4UL
  decoded.pixels.length().to_uint64() == expected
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
    Ok(pixmap) => {
      let decoded = SunGpuDecodedImage::{
        width: pixmap.get_width(),
        height: pixmap.get_height(),
        pixels: pixmap.to_rgba_bytes(),
      }
      if sun_gpu_decoded_image_valid(decoded) {
        Some(decoded)
      } else {
        None
      }
    }
    Err(_) => None
  }
}

///|
fn sun_gpu_decode_bmp(data : Bytes) -> SunGpuDecodedImage? {
  match @sun_graphics.Pixmap::from_bmp_bytes(data) {
    Ok(pixmap) => {
      let decoded = SunGpuDecodedImage::{
        width: pixmap.get_width(),
        height: pixmap.get_height(),
        pixels: pixmap.to_rgba_bytes(),
      }
      if sun_gpu_decoded_image_valid(decoded) {
        Some(decoded)
      } else {
        None
      }
    }
    Err(_) => None
  }
}

///|
fn sun_gpu_decode_jpeg(data : Bytes) -> SunGpuDecodedImage? {
  let decoded = @image.decode_jpeg(data) catch { _ => return None }
  let image = SunGpuDecodedImage::{
    width: decoded.width,
    height: decoded.height,
    pixels: decoded.data,
  }
  if !sun_gpu_decoded_image_valid(image) {
    return None
  }
  Some(image)
}

///|
/// Legacy single-image detection used by callers that still require exactly
/// one `DrawImage` run. Bounded frames use `sun_gpu_bounded_image_frame`.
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

///|
/// Extract one or two `DrawImage` runs in command order. Zero runs, three or
/// more runs, or any malformed bounded frame returns `None`, which keeps the
/// caller on the unchanged one-shot CPU fallback. The caller still resolves
/// every source and validates the backend visual gate before device work.
pub fn sun_gpu_bounded_image_frame(
  commands : Array[@core.DrawCommand],
) -> SunGpuBoundedImageFrame? {
  let runs : Array[@core.ImageRun] = []
  for command in commands {
    match command {
      @core.DrawImage(run) => {
        if runs.length() >= sun_gpu_bounded_image_frame_limit {
          return None
        }
        runs.push(run)
      }
      _ => ()
    }
  }
  if runs.length() == 0 {
    None
  } else {
    Some(SunGpuBoundedImageFrame::{ runs, })
  }
}
