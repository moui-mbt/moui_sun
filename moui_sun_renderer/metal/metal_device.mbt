///|
/// Offscreen proof pass: renders into a host-readable texture and copies the
/// pixels back. Tests and smoke gates use it; no presentation path calls it.

///|
/// Upload one glyph coverage atlas page. The texture is created on first use, so
/// an offscreen proof pass needs no host layer. `page` is the index a text item's
/// `texture_key` names, and pages arrive in growing order.

///|
/// Decode one encoded image with ImageIO into premultiplied RGBA8. Returns 1 on
/// success, 2 when `out_pixels` is too small (retry with the size reported
/// through `out_size`), 0 when the bytes do not decode.

///|
/// Install decoded RGBA8 as the texture one `ImageRun` samples.

///|
/// Release the texture installed under `key`. Returns 0 when there is no context
/// or nothing was installed, which is what the CPU-only report path hits.
