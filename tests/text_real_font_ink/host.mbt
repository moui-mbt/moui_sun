///|
extern "c" fn text_real_font_ink_host_os_native() -> Bytes = "moui_text_real_font_ink_host_os"

///|
extern "c" fn text_real_font_ink_host_arch_native() -> Bytes = "moui_text_real_font_ink_host_arch"

///|
pub fn text_real_font_ink_host_platform() -> String {
  @utf8.decode_lossy(text_real_font_ink_host_os_native())
}

///|
pub fn text_real_font_ink_host_arch() -> String {
  @utf8.decode_lossy(text_real_font_ink_host_arch_native())
}
