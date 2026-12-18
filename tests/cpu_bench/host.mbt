///|
extern "c" fn cpu_bench_host_os_native() -> Bytes = "moui_cpu_bench_host_os"

///|
extern "c" fn cpu_bench_host_arch_native() -> Bytes = "moui_cpu_bench_host_arch"

///|
extern "c" fn cpu_bench_git_sha_native() -> Bytes = "moui_cpu_bench_git_sha"

///|
fn cpu_bench_bytes_text(bytes : Bytes) -> String {
  @utf8.decode_lossy(bytes)
}

///|
fn cpu_bench_host_os() -> String {
  cpu_bench_bytes_text(cpu_bench_host_os_native())
}

///|
fn cpu_bench_host_arch() -> String {
  cpu_bench_bytes_text(cpu_bench_host_arch_native())
}

///|
fn cpu_bench_git_sha() -> String {
  let from_git = cpu_bench_bytes_text(cpu_bench_git_sha_native())
  if from_git != "unknown" && !from_git.is_empty() {
    return from_git
  }
  match @env.get_env_var("GITHUB_SHA") {
    Some(sha) => if !sha.is_empty() { sha } else { "unknown" }
    None => "unknown"
  }
}
