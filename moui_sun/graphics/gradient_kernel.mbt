///|
/// Eligibility test for the native gradient kernel, shared by both row
/// callers. The C kernel re-proves the segment-level facts (finite inputs,
/// destination alpha uniform at 255 or 0 for every pixel, raw inside [0, 1]
/// for every pixel)
/// before writing anything; this MoonBit check proves the facts that only
/// the caller knows: Clamp spread, a length-based raw, and fully opaque
/// endpoints. A failure here never reaches the C stub.
fn gradient_kernel_eligible(
  linear : SunLinearGradientSampler,
  use_length : Bool,
  fully_opaque : Bool,
) -> Bool {
  use_length && fully_opaque && linear.spread is Clamp
}

///|
/// Attempt the native kernel over the contiguous covered == 255 run
/// `[first_px, end_px)` of one row. Returns true only when the kernel wrote
/// every pixel in the run, which the caller then records as dirty exactly
/// as the scalar loop would. Returns false (destination untouched) when the
/// run is empty, the caller-level eligibility fails, or the C stub
/// fail-closed for any segment-level reason; the caller then runs the
/// unchanged scalar loop for the run.
///
/// The destination-alpha byte of the run's first pixel selects the distinct
/// opaque or transparent entry point. Both C kernels still re-prove every
/// pixel precondition before writing anything, so a mixed-alpha run always
/// bails closed to the scalar loop; alpha 1..254 never reaches either kernel.
fn Canvas::try_gradient_kernel_segment(
  self : Canvas,
  linear : SunLinearGradientSampler,
  y : Int32,
  first_px : Int32,
  end_px : Int32,
  y_term : Double,
  use_length : Bool,
  length_sq : Double,
  red_start : Double,
  red_delta : Double,
  green_start : Double,
  green_delta : Double,
  blue_start : Double,
  blue_delta : Double,
  fully_opaque : Bool,
) -> Bool {
  guard end_px > first_px else { return false }
  guard gradient_kernel_eligible(linear, use_length, fully_opaque) else {
    return false
  }
  let pixmap = self.pixmap
  guard first_px >= 0 && end_px <= pixmap.width && y >= 0 && y < pixmap.height else {
    return false
  }
  let first_alpha = pixmap.pixels
    .unsafe_get((y * pixmap.width + first_px) * 4 + 3)
    .to_int()
  if first_alpha == 255 {
    gradient_kernel_try(
      pixmap.pixels,
      pixmap.width,
      y,
      first_px,
      end_px - first_px,
      linear.x0,
      linear.dx,
      y_term,
      length_sq,
      red_start,
      red_delta,
      green_start,
      green_delta,
      blue_start,
      blue_delta,
    ) ==
    1
  } else if first_alpha == 0 {
    gradient_kernel_try_transparent(
      pixmap.pixels,
      pixmap.width,
      y,
      first_px,
      end_px - first_px,
      linear.x0,
      linear.dx,
      y_term,
      length_sq,
      red_start,
      red_delta,
      green_start,
      green_delta,
      blue_start,
      blue_delta,
    ) ==
    1
  } else {
    false
  }
}
