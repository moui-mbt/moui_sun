///|
extern "c" fn current_rss_bytes_native() -> Double = "moui_soak_current_rss_bytes"

///|
let max_safe_rss_bytes : Double = 9007199254740991.0

///|
fn current_rss_bytes() -> Int64 raise SoakError {
  let value = current_rss_bytes_native()
  if value.is_nan() ||
    value.is_inf() ||
    value <= 0.0 ||
    value.floor() != value ||
    value > max_safe_rss_bytes {
    raise SoakError(
      "real process RSS measurement returned invalid value \{value}",
    )
  }
  value.to_int64()
}
