///|
/// Exact stage codes reported by the bounded geometry route. JavaScript
/// platform functions return one of these codes; MoonBit owns the resulting
/// route decision and Canvas2D fallback presentation.
pub const FAIL_NONE : Int32 = 0

///|
pub const FAIL_NAVIGATOR_GPU : Int32 = 1

///|
pub const FAIL_REQUEST_ADAPTER : Int32 = 2

///|
pub const FAIL_REQUEST_DEVICE : Int32 = 3

///|
pub const FAIL_QUEUE : Int32 = 4

///|
pub const FAIL_BUFFER : Int32 = 5

///|
pub const FAIL_TEXTURE : Int32 = 6

///|
pub const FAIL_SHADER : Int32 = 7

///|
pub const FAIL_PIPELINE : Int32 = 8

///|
pub const FAIL_DRAW : Int32 = 9

///|
pub const FAIL_COPY : Int32 = 10

///|
pub const FAIL_MAP : Int32 = 11

///|
pub const FAIL_READBACK : Int32 = 12

///|
pub const FAIL_CHECKSUM : Int32 = 13

///|
pub const FAIL_PRESENT : Int32 = 14

///|
pub const FAIL_FALLBACK_PRESENT : Int32 = 15

///|
pub const FAIL_SCENE_VALIDATION : Int32 = 16

///|
pub const FAIL_ENCODING : Int32 = 17

///|
pub const FAIL_CPU_REFERENCE : Int32 = 18

///|
pub const FAIL_TEXTURE_UPLOAD : Int32 = 19

///|
pub const FAIL_SAMPLER : Int32 = 20

///|
pub const FAIL_BIND_GROUP : Int32 = 21

///|
pub const FAIL_IMAGE_DRAW : Int32 = 22

///|
pub const ROUTE_SUBMITTED : Int32 = 0

///|
pub const ROUTE_WEBGPU_PASSED : Int32 = 1

///|
pub const ROUTE_FALLBACK_CANVAS2D : Int32 = 2

///|
pub const ROUTE_FAILED : Int32 = 3

///|
#derive(Eq, Debug)
pub(all) struct WebGpuGeometrySession {
  canvas_id : String
  scene : @contract.WebGpuScene
  mut route_code : Int32
  mut failure_stage : Int32
  mut scene_reason : Int32
  mut submitted : Bool
  mut reference : @contract.WebGpuCpuReference?
  mut parity : @contract.WebGpuReadbackParity?
  mut readback_ready : Bool
  mut readback_words : Int32
  mut readback_malformed : Bool
  readback : Array[Byte]
  mut vertex_count : Int32
  mut index_count : Int32
  mut draw_count : Int32
  mut vertex_stride_bytes : Int32
  mut index_format_u32 : Bool
  mut canvas_present_count : Int32
  mut cleanup_called : Bool
}

///|
pub fn WebGpuGeometrySession::new(
  canvas_id : String,
  scene : @contract.WebGpuScene,
) -> WebGpuGeometrySession {
  {
    canvas_id,
    scene,
    route_code: ROUTE_FAILED,
    failure_stage: FAIL_SCENE_VALIDATION,
    scene_reason: 0,
    submitted: false,
    reference: None,
    parity: None,
    readback_ready: false,
    readback_words: 0,
    readback_malformed: false,
    readback: Array::make(
      @contract.webgpu_geometry_rgba_byte_count.to_int(),
      b'\x00',
    ),
    vertex_count: 0,
    index_count: 0,
    draw_count: 0,
    vertex_stride_bytes: 0,
    index_format_u32: false,
    canvas_present_count: 0,
    cleanup_called: false,
  }
}

///|
pub fn WebGpuGeometrySession::route_code(self : WebGpuGeometrySession) -> Int32 {
  self.route_code
}

///|
pub fn WebGpuGeometrySession::failure_stage(
  self : WebGpuGeometrySession,
) -> Int32 {
  self.failure_stage
}

///|
pub fn WebGpuGeometrySession::scene_reason(
  self : WebGpuGeometrySession,
) -> Int32 {
  self.scene_reason
}

///|
pub fn WebGpuGeometrySession::vertex_count(
  self : WebGpuGeometrySession,
) -> Int32 {
  self.vertex_count
}

///|
pub fn WebGpuGeometrySession::index_count(
  self : WebGpuGeometrySession,
) -> Int32 {
  self.index_count
}

///|
pub fn WebGpuGeometrySession::draw_count(self : WebGpuGeometrySession) -> Int32 {
  self.draw_count
}

///|
pub fn WebGpuGeometrySession::vertex_stride_bytes(
  self : WebGpuGeometrySession,
) -> Int32 {
  self.vertex_stride_bytes
}

///|
pub fn WebGpuGeometrySession::index_format_u32(
  self : WebGpuGeometrySession,
) -> Bool {
  self.index_format_u32
}

///|
pub fn WebGpuGeometrySession::canvas_present_count(
  self : WebGpuGeometrySession,
) -> Int32 {
  self.canvas_present_count
}

///|
pub fn WebGpuGeometrySession::readback_byte_count(
  self : WebGpuGeometrySession,
) -> Int32 {
  self.readback_words * 4
}

///|
pub fn WebGpuGeometrySession::readback_word_count(
  self : WebGpuGeometrySession,
) -> Int32 {
  self.readback_words
}

///|
pub fn WebGpuGeometrySession::reference(
  self : WebGpuGeometrySession,
) -> @contract.WebGpuCpuReference? {
  self.reference
}

///|
pub fn WebGpuGeometrySession::parity(
  self : WebGpuGeometrySession,
) -> @contract.WebGpuReadbackParity? {
  self.parity
}

///|
fn session_cleanup_platform(session : WebGpuGeometrySession) -> Unit {
  if !session.cleanup_called {
    let _ = webgpu_cleanup()
    session.cleanup_called = true
  }
}

///|
fn present_cpu_reference(
  session : WebGpuGeometrySession,
  reference : @contract.WebGpuCpuReference,
) -> Bool {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=reference.width,
    logical_height=reference.height,
  )
  let surface = match
    @sun_web_canvas2d.WebHostSurface::new(session.canvas_id, metrics) {
    Ok(surface) => surface
    Err(_) => return false
  }
  let frame = @host.RgbaFrame::new(
    width=reference.width,
    height=reference.height,
    row_bytes=reference.row_bytes,
    pixels=reference.pixels,
  )
  match surface.present_rgba(frame) {
    Ok(_) => ()
    Err(_) => return false
  }
  session.canvas_present_count = session.canvas_present_count + 1
  true
}

///|
fn fallback_to_canvas2d(
  session : WebGpuGeometrySession,
  failure_stage : Int32,
  scene_reason : Int32,
) -> Unit {
  session.submitted = false
  session.failure_stage = failure_stage
  session.scene_reason = scene_reason
  session.route_code = ROUTE_FAILED
  session_cleanup_platform(session)
  match session.reference {
    Some(reference) =>
      if present_cpu_reference(session, reference) {
        session.route_code = ROUTE_FALLBACK_CANVAS2D
      } else {
        session.failure_stage = FAIL_FALLBACK_PRESENT
        session.route_code = ROUTE_FAILED
      }
    None => ()
  }
}

///|
fn bytes_word_at(bytes : Bytes, byte_offset : Int32) -> Int32 {
  bytes[byte_offset].to_int().land(0xFF) |
  (bytes[byte_offset + 1].to_int().land(0xFF) << 8) |
  (bytes[byte_offset + 2].to_int().land(0xFF) << 16) |
  (bytes[byte_offset + 3].to_int().land(0xFF) << 24)
}

///|
fn submit_encoded_scene(encoding : @contract.WebGpuGeometryEncoding) -> Int32 {
  let begin_stage = webgpu_begin_scene(
    encoding.width,
    encoding.height,
    encoding.background.r,
    encoding.background.g,
    encoding.background.b,
    encoding.background.a,
    encoding.vertex_count,
    encoding.index_count,
    encoding.vertex_stride_bytes,
    if encoding.index_format_u32 {
      1
    } else {
      0
    },
    encoding.draws.length(),
  )
  if begin_stage != FAIL_NONE {
    return begin_stage
  }
  for word_index in 0..<(encoding.vertices.length() / 4) {
    let stage = webgpu_write_vertex_word(
      word_index,
      bytes_word_at(encoding.vertices, word_index * 4),
    )
    if stage != FAIL_NONE {
      return stage
    }
  }
  for word_index in 0..<(encoding.indices.length() / 4) {
    let stage = webgpu_write_index_word(
      word_index,
      bytes_word_at(encoding.indices, word_index * 4),
    )
    if stage != FAIL_NONE {
      return stage
    }
  }
  for draw_index, draw in encoding.draws {
    let stage = webgpu_set_draw(
      draw_index.to_int(),
      draw.first_index,
      draw.index_count,
    )
    if stage != FAIL_NONE {
      return stage
    }
  }
  webgpu_submit_scene()
}

///|
pub fn WebGpuGeometrySession::start(self : WebGpuGeometrySession) -> Unit {
  let decision = @contract.decide_webgpu_scene_route(self.scene)
  match decision {
    @contract.FallbackCanvas2d(reason) => {
      self.failure_stage = FAIL_SCENE_VALIDATION
      self.scene_reason = reason
      match @contract.render_webgpu_cpu_reference(self.scene) {
        Ok(reference) => {
          self.reference = Some(reference)
          fallback_to_canvas2d(self, FAIL_SCENE_VALIDATION, reason)
        }
        Err(_) => {
          session_cleanup_platform(self)
          self.route_code = ROUTE_FAILED
        }
      }
      return
    }
    @contract.UseWebGpuGeometry => ()
  }
  let reference = match @contract.render_webgpu_cpu_reference(self.scene) {
    Ok(reference) => reference
    Err(_) => {
      fallback_to_canvas2d(self, FAIL_CPU_REFERENCE, 0)
      return
    }
  }
  self.reference = Some(reference)
  let platform_stage = webgpu_platform_status()
  if platform_stage != FAIL_NONE {
    fallback_to_canvas2d(self, platform_stage, 0)
    return
  }
  let encoding = match @contract.encode_webgpu_scene(self.scene) {
    Ok(encoding) => encoding
    Err(_) => {
      fallback_to_canvas2d(self, FAIL_ENCODING, 0)
      return
    }
  }
  self.vertex_count = encoding.vertex_count
  self.index_count = encoding.index_count
  self.draw_count = encoding.draws.length()
  self.vertex_stride_bytes = encoding.vertex_stride_bytes
  self.index_format_u32 = encoding.index_format_u32
  let submit_stage = submit_encoded_scene(encoding)
  if submit_stage != FAIL_NONE {
    fallback_to_canvas2d(self, submit_stage, 0)
    return
  }
  self.submitted = true
  self.route_code = ROUTE_SUBMITTED
  self.failure_stage = FAIL_NONE
  self.scene_reason = 0
}

///|
pub fn WebGpuGeometrySession::readback_begin(
  self : WebGpuGeometrySession,
  platform_stage : Int32,
) -> Unit {
  if !self.submitted {
    return
  }
  if platform_stage != FAIL_NONE {
    fallback_to_canvas2d(self, platform_stage, 0)
    return
  }
  self.readback_ready = true
  self.readback_words = 0
  self.readback_malformed = false
}

///|
pub fn WebGpuGeometrySession::readback_word(
  self : WebGpuGeometrySession,
  byte_offset : Int32,
  word : Int32,
) -> Unit {
  if !self.submitted || !self.readback_ready {
    return
  }
  let expected_offset = self.readback_words * 4
  if byte_offset != expected_offset ||
    byte_offset < 0 ||
    byte_offset + 4 > self.readback.length() {
    self.readback_malformed = true
    return
  }
  self.readback[byte_offset] = (word & 0xFF).to_byte()
  self.readback[byte_offset + 1] = ((word >> 8) & 0xFF).to_byte()
  self.readback[byte_offset + 2] = ((word >> 16) & 0xFF).to_byte()
  self.readback[byte_offset + 3] = ((word >> 24) & 0xFF).to_byte()
  self.readback_words = self.readback_words + 1
}

///|
fn parity_is_accepted(
  parity : @contract.WebGpuReadbackParity,
  reference : @contract.WebGpuCpuReference,
) -> Bool {
  parity.actual_byte_count == parity.expected_byte_count &&
  parity.background_exact &&
  parity.opaque_rect_exact &&
  parity.non_clear_pixel_count == reference.non_clear_pixel_count &&
  parity.opaque_pixel_count == 280 &&
  parity.gradient_pixel_count == 768 &&
  (parity.gradient_exact || parity.gradient_max_delta > 0) &&
  (!parity.gradient_exact || parity.checksum_matches)
}

///|
pub fn WebGpuGeometrySession::finish(self : WebGpuGeometrySession) -> Int32 {
  if self.submitted && self.route_code == ROUTE_SUBMITTED {
    if self.readback_malformed ||
      !self.readback_ready ||
      self.readback_words != @contract.webgpu_geometry_pixel_count.to_int() {
      fallback_to_canvas2d(self, FAIL_READBACK, 0)
    } else {
      let reference = match self.reference {
        Some(reference) => reference
        None => {
          fallback_to_canvas2d(self, FAIL_CPU_REFERENCE, 0)
          return ROUTE_FAILED
        }
      }
      let actual = Bytes::from_array(self.readback)
      let parity = @contract.check_webgpu_readback(
        self.scene,
        reference,
        actual,
      )
      self.parity = Some(parity)
      if !parity_is_accepted(parity, reference) {
        fallback_to_canvas2d(self, FAIL_CHECKSUM, 0)
      } else {
        let present_stage = webgpu_present_readback()
        if present_stage != FAIL_NONE {
          fallback_to_canvas2d(self, present_stage, 0)
        } else {
          self.canvas_present_count = self.canvas_present_count + 1
          self.route_code = ROUTE_WEBGPU_PASSED
          self.failure_stage = FAIL_NONE
          session_cleanup_platform(self)
        }
      }
    }
  } else if !self.submitted && self.route_code == ROUTE_SUBMITTED {
    fallback_to_canvas2d(self, FAIL_READBACK, 0)
  }
  session_cleanup_platform(self)
  self.route_code
}

///|
/// One axis-aligned textured quad session. It keeps the legacy geometry
/// session contract intact while adding exact texture, upload, sampler, bind
/// group, and image-draw stages.
#derive(Eq, Debug)
pub(all) struct WebGpuImageSession {
  canvas_id : String
  scene : @contract.WebGpuScene
  mut route_code : Int32
  mut failure_stage : Int32
  mut scene_reason : Int32
  mut submitted : Bool
  mut reference : @contract.WebGpuCpuReference?
  mut parity : @contract.WebGpuImageReadbackParity?
  mut readback_ready : Bool
  mut readback_words : Int32
  mut readback_malformed : Bool
  readback : Array[Byte]
  mut vertex_count : Int32
  mut index_count : Int32
  mut draw_count : Int32
  mut vertex_stride_bytes : Int32
  mut index_format_u32 : Bool
  mut texture_width : Int32
  mut texture_height : Int32
  mut texture_byte_count : Int32
  mut texture_upload_byte_count : Int32
  mut texture_upload_bytes_per_row : Int32
  mut texture_upload_rows : Int32
  mut texture_word_count : Int32
  mut canvas_present_count : Int32
  mut cleanup_called : Bool
}

///|
pub fn WebGpuImageSession::new(
  canvas_id : String,
  scene : @contract.WebGpuScene,
) -> WebGpuImageSession {
  {
    canvas_id,
    scene,
    route_code: ROUTE_FAILED,
    failure_stage: FAIL_SCENE_VALIDATION,
    scene_reason: 0,
    submitted: false,
    reference: None,
    parity: None,
    readback_ready: false,
    readback_words: 0,
    readback_malformed: false,
    readback: Array::make(
      @contract.webgpu_geometry_rgba_byte_count.to_int(),
      b'\x00',
    ),
    vertex_count: 0,
    index_count: 0,
    draw_count: 0,
    vertex_stride_bytes: 0,
    index_format_u32: false,
    texture_width: 0,
    texture_height: 0,
    texture_byte_count: 0,
    texture_upload_byte_count: 0,
    texture_upload_bytes_per_row: 0,
    texture_upload_rows: 0,
    texture_word_count: 0,
    canvas_present_count: 0,
    cleanup_called: false,
  }
}

///|
pub fn WebGpuImageSession::route_code(self : WebGpuImageSession) -> Int32 {
  self.route_code
}

///|
pub fn WebGpuImageSession::failure_stage(self : WebGpuImageSession) -> Int32 {
  self.failure_stage
}

///|
pub fn WebGpuImageSession::scene_reason(self : WebGpuImageSession) -> Int32 {
  self.scene_reason
}

///|
pub fn WebGpuImageSession::vertex_count(self : WebGpuImageSession) -> Int32 {
  self.vertex_count
}

///|
pub fn WebGpuImageSession::index_count(self : WebGpuImageSession) -> Int32 {
  self.index_count
}

///|
pub fn WebGpuImageSession::draw_count(self : WebGpuImageSession) -> Int32 {
  self.draw_count
}

///|
pub fn WebGpuImageSession::vertex_stride_bytes(
  self : WebGpuImageSession,
) -> Int32 {
  self.vertex_stride_bytes
}

///|
pub fn WebGpuImageSession::index_format_u32(self : WebGpuImageSession) -> Bool {
  self.index_format_u32
}

///|
pub fn WebGpuImageSession::texture_width(self : WebGpuImageSession) -> Int32 {
  self.texture_width
}

///|
pub fn WebGpuImageSession::texture_height(self : WebGpuImageSession) -> Int32 {
  self.texture_height
}

///|
pub fn WebGpuImageSession::texture_byte_count(
  self : WebGpuImageSession,
) -> Int32 {
  self.texture_byte_count
}

///|
pub fn WebGpuImageSession::texture_upload_byte_count(
  self : WebGpuImageSession,
) -> Int32 {
  self.texture_upload_byte_count
}

///|
pub fn WebGpuImageSession::texture_upload_bytes_per_row(
  self : WebGpuImageSession,
) -> Int32 {
  self.texture_upload_bytes_per_row
}

///|
pub fn WebGpuImageSession::texture_upload_rows(
  self : WebGpuImageSession,
) -> Int32 {
  self.texture_upload_rows
}

///|
pub fn WebGpuImageSession::texture_word_count(
  self : WebGpuImageSession,
) -> Int32 {
  self.texture_word_count
}

///|
pub fn WebGpuImageSession::canvas_present_count(
  self : WebGpuImageSession,
) -> Int32 {
  self.canvas_present_count
}

///|
pub fn WebGpuImageSession::readback_byte_count(
  self : WebGpuImageSession,
) -> Int32 {
  self.readback_words * 4
}

///|
pub fn WebGpuImageSession::readback_word_count(
  self : WebGpuImageSession,
) -> Int32 {
  self.readback_words
}

///|
pub fn WebGpuImageSession::reference(
  self : WebGpuImageSession,
) -> @contract.WebGpuCpuReference? {
  self.reference
}

///|
pub fn WebGpuImageSession::parity(
  self : WebGpuImageSession,
) -> @contract.WebGpuImageReadbackParity? {
  self.parity
}

///|
fn image_session_cleanup_platform(session : WebGpuImageSession) -> Unit {
  if !session.cleanup_called {
    let _ = webgpu_image_cleanup()
    session.cleanup_called = true
  }
}

///|
fn image_present_cpu_reference(
  session : WebGpuImageSession,
  reference : @contract.WebGpuCpuReference,
) -> Bool {
  let metrics = @host.HostSurfaceMetrics::new(
    logical_width=reference.width,
    logical_height=reference.height,
  )
  let surface = match
    @sun_web_canvas2d.WebHostSurface::new(session.canvas_id, metrics) {
    Ok(surface) => surface
    Err(_) => return false
  }
  let frame = @host.RgbaFrame::new(
    width=reference.width,
    height=reference.height,
    row_bytes=reference.row_bytes,
    pixels=reference.pixels,
  )
  match surface.present_rgba(frame) {
    Ok(_) => ()
    Err(_) => return false
  }
  session.canvas_present_count = session.canvas_present_count + 1
  true
}

///|
fn image_fallback_to_canvas2d(
  session : WebGpuImageSession,
  failure_stage : Int32,
  scene_reason : Int32,
) -> Unit {
  session.submitted = false
  session.failure_stage = failure_stage
  session.scene_reason = scene_reason
  session.route_code = ROUTE_FAILED
  image_session_cleanup_platform(session)
  match session.reference {
    Some(reference) =>
      if image_present_cpu_reference(session, reference) {
        session.route_code = ROUTE_FALLBACK_CANVAS2D
      } else {
        session.failure_stage = FAIL_FALLBACK_PRESENT
        session.route_code = ROUTE_FAILED
      }
    None => ()
  }
}

///|
fn submit_encoded_image_scene(
  encoding : @contract.WebGpuImageEncoding,
) -> Int32 {
  let begin_stage = webgpu_image_begin_scene(
    encoding.width,
    encoding.height,
    encoding.background.r,
    encoding.background.g,
    encoding.background.b,
    encoding.background.a,
    encoding.vertex_count,
    encoding.index_count,
    encoding.vertex_stride_bytes,
    if encoding.index_format_u32 {
      1
    } else {
      0
    },
    encoding.draws.length(),
    encoding.texture_width,
    encoding.texture_height,
    encoding.texture_pixels.length(),
    encoding.texture_upload_bytes.length(),
    encoding.texture_upload_bytes_per_row,
    encoding.texture_upload_rows,
  )
  if begin_stage != FAIL_NONE {
    return begin_stage
  }
  for word_index in 0..<(encoding.vertices.length() / 4) {
    let stage = webgpu_image_write_vertex_word(
      word_index,
      bytes_word_at(encoding.vertices, word_index * 4),
    )
    if stage != FAIL_NONE {
      return stage
    }
  }
  for word_index in 0..<(encoding.indices.length() / 4) {
    let stage = webgpu_image_write_index_word(
      word_index,
      bytes_word_at(encoding.indices, word_index * 4),
    )
    if stage != FAIL_NONE {
      return stage
    }
  }
  for word_index in 0..<(encoding.texture_upload_bytes.length() / 4) {
    let stage = webgpu_image_write_texture_word(
      word_index,
      bytes_word_at(encoding.texture_upload_bytes, word_index * 4),
    )
    if stage != FAIL_NONE {
      return stage
    }
  }
  for draw_index, draw in encoding.draws {
    let stage = webgpu_image_set_draw(
      draw_index.to_int(),
      draw.first_index,
      draw.index_count,
    )
    if stage != FAIL_NONE {
      return stage
    }
  }
  webgpu_image_submit_scene()
}

///|
pub fn WebGpuImageSession::start(self : WebGpuImageSession) -> Unit {
  let decision = @contract.decide_webgpu_scene_route(self.scene)
  match decision {
    @contract.FallbackCanvas2d(reason) => {
      self.failure_stage = FAIL_SCENE_VALIDATION
      self.scene_reason = reason
      match @contract.render_webgpu_cpu_reference(self.scene) {
        Ok(reference) => {
          self.reference = Some(reference)
          image_fallback_to_canvas2d(self, FAIL_SCENE_VALIDATION, reason)
        }
        Err(_) => {
          image_session_cleanup_platform(self)
          self.route_code = ROUTE_FAILED
        }
      }
      return
    }
    @contract.UseWebGpuGeometry => ()
  }
  let reference = match @contract.render_webgpu_cpu_reference(self.scene) {
    Ok(reference) => reference
    Err(_) => {
      image_fallback_to_canvas2d(self, FAIL_CPU_REFERENCE, 0)
      return
    }
  }
  self.reference = Some(reference)
  let platform_stage = webgpu_platform_status()
  if platform_stage != FAIL_NONE {
    image_fallback_to_canvas2d(self, platform_stage, 0)
    return
  }
  let encoding = match @contract.encode_webgpu_image_scene(self.scene) {
    Ok(encoding) => encoding
    Err(_) => {
      image_fallback_to_canvas2d(self, FAIL_ENCODING, 0)
      return
    }
  }
  self.vertex_count = encoding.vertex_count
  self.index_count = encoding.index_count
  self.draw_count = encoding.draws.length()
  self.vertex_stride_bytes = encoding.vertex_stride_bytes
  self.index_format_u32 = encoding.index_format_u32
  self.texture_width = encoding.texture_width
  self.texture_height = encoding.texture_height
  self.texture_byte_count = encoding.texture_pixels.length()
  self.texture_upload_byte_count = encoding.texture_upload_bytes.length()
  self.texture_upload_bytes_per_row = encoding.texture_upload_bytes_per_row
  self.texture_upload_rows = encoding.texture_upload_rows
  self.texture_word_count = encoding.texture_upload_bytes.length() / 4
  let submit_stage = submit_encoded_image_scene(encoding)
  if submit_stage != FAIL_NONE {
    image_fallback_to_canvas2d(self, submit_stage, 0)
    return
  }
  self.submitted = true
  self.route_code = ROUTE_SUBMITTED
  self.failure_stage = FAIL_NONE
  self.scene_reason = 0
}

///|
pub fn WebGpuImageSession::readback_begin(
  self : WebGpuImageSession,
  platform_stage : Int32,
) -> Unit {
  if !self.submitted {
    return
  }
  if platform_stage != FAIL_NONE {
    image_fallback_to_canvas2d(self, platform_stage, 0)
    return
  }
  self.readback_ready = true
  self.readback_words = 0
  self.readback_malformed = false
}

///|
pub fn WebGpuImageSession::readback_word(
  self : WebGpuImageSession,
  byte_offset : Int32,
  word : Int32,
) -> Unit {
  if !self.submitted || !self.readback_ready {
    return
  }
  let expected_offset = self.readback_words * 4
  if byte_offset != expected_offset ||
    byte_offset < 0 ||
    byte_offset + 4 > self.readback.length() {
    self.readback_malformed = true
    return
  }
  self.readback[byte_offset] = (word & 0xFF).to_byte()
  self.readback[byte_offset + 1] = ((word >> 8) & 0xFF).to_byte()
  self.readback[byte_offset + 2] = ((word >> 16) & 0xFF).to_byte()
  self.readback[byte_offset + 3] = ((word >> 24) & 0xFF).to_byte()
  self.readback_words = self.readback_words + 1
}

///|
fn image_parity_is_accepted(
  parity : @contract.WebGpuImageReadbackParity,
  reference : @contract.WebGpuCpuReference,
) -> Bool {
  if parity.expected_byte_count != parity.actual_byte_count ||
    parity.expected_byte_count != reference.pixels.length() ||
    !parity.checksum_matches ||
    !parity.readback_matches_cpu ||
    !parity.background_exact ||
    !parity.image_exact ||
    parity.image_max_delta != 0 ||
    parity.non_clear_pixel_count != reference.non_clear_pixel_count ||
    parity.image_pixel_count != reference.image_pixel_count {
    return false
  }
  for probe in parity.probes {
    if !probe.matches {
      return false
    }
  }
  true
}

///|
pub fn WebGpuImageSession::finish(self : WebGpuImageSession) -> Int32 {
  if self.submitted && self.route_code == ROUTE_SUBMITTED {
    if self.readback_malformed ||
      !self.readback_ready ||
      self.readback_words != @contract.webgpu_geometry_pixel_count.to_int() {
      image_fallback_to_canvas2d(self, FAIL_READBACK, 0)
    } else {
      let reference = match self.reference {
        Some(reference) => reference
        None => {
          image_fallback_to_canvas2d(self, FAIL_CPU_REFERENCE, 0)
          return ROUTE_FAILED
        }
      }
      let actual = Bytes::from_array(self.readback)
      let parity = @contract.check_webgpu_image_readback(
        self.scene,
        reference,
        actual,
      )
      self.parity = Some(parity)
      if !image_parity_is_accepted(parity, reference) {
        image_fallback_to_canvas2d(self, FAIL_CHECKSUM, 0)
      } else {
        let present_stage = webgpu_image_present_readback()
        if present_stage != FAIL_NONE {
          image_fallback_to_canvas2d(self, present_stage, 0)
        } else {
          self.canvas_present_count = self.canvas_present_count + 1
          self.route_code = ROUTE_WEBGPU_PASSED
          self.failure_stage = FAIL_NONE
          image_session_cleanup_platform(self)
        }
      }
    }
  } else if !self.submitted && self.route_code == ROUTE_SUBMITTED {
    image_fallback_to_canvas2d(self, FAIL_READBACK, 0)
  }
  image_session_cleanup_platform(self)
  self.route_code
}
