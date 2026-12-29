///|
extern "c" fn rune_paired_host_os_native() -> Bytes = "moui_rune_paired_host_os"

///|
extern "c" fn rune_paired_host_arch_native() -> Bytes = "moui_rune_paired_host_arch"

///|
extern "c" fn rune_paired_git_sha_native() -> Bytes = "moui_rune_paired_git_sha"

///|
fn rune_paired_bytes_text(bytes : Bytes) -> String {
  @utf8.decode_lossy(bytes)
}

///|
fn rune_paired_host_os() -> String {
  rune_paired_bytes_text(rune_paired_host_os_native())
}

///|
fn rune_paired_host_arch() -> String {
  rune_paired_bytes_text(rune_paired_host_arch_native())
}

///|
fn rune_paired_git_sha() -> String {
  let from_git = rune_paired_bytes_text(rune_paired_git_sha_native())
  if from_git != "unknown" && !from_git.is_empty() {
    return from_git
  }
  match @env.get_env_var("GITHUB_SHA") {
    Some(sha) => if !sha.is_empty() { sha } else { "unknown" }
    None => "unknown"
  }
}
