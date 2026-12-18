///|
/// Opaque string handle understood by the checked-in `sun_web` JavaScript
/// runtime. wasm-gc strings are GC references, so the bridge appends UTF-16
/// code units into a JS-side handle before calling asset or canvas functions.
#external
pub type WebBridgeString

///|
extern "wasm" fn web_bridge_begin_string() -> WebBridgeString = "sun_web" "begin_string"

///|
extern "wasm" fn web_bridge_append_char(
  handle : WebBridgeString,
  ch : Char,
) -> Unit = "sun_web" "string_append_char"

///|
extern "wasm" fn web_bridge_finish_string(
  handle : WebBridgeString,
) -> WebBridgeString = "sun_web" "finish_string"

///|
/// Copy a MoonBit string into a JavaScript bridge handle.
pub fn string_to_web(value : String) -> WebBridgeString {
  let handle = web_bridge_begin_string()
  for i in 0..<value.length() {
    web_bridge_append_char(handle, value.code_unit_at(i).unsafe_to_char())
  }
  web_bridge_finish_string(handle)
}
